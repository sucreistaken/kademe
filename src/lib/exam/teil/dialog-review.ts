import { z } from "zod";
import type { DialogKey, ItemKey } from "../types";
import { chooseDialogLine, dialogLine, dialogShape } from "./dialog";
import { setContentHash, type TeilSetFile } from "./set-file";

/*
 * The blind review of a dialogue set (plan 2026-12-04 step 6, P5.4) and the state of its partner audio (P5.2).
 *
 * A dialogue has no key a solver could find, so "blind" means here: a reviewer who has not seen the writer's notes
 * reads the card and the default lines only (`blindDialogFile`), writes answers a candidate at the level might give
 * (for every turn but the last one cooperative and one contrary answer; for a follow-up part answers about at least
 * three different presentation topics), and only then sees which line each answer leads to (`routeSamples`). They
 * judge every routed line (does it fit after that answer?) and the card and lines as a whole. The review is agreed
 * when every answer is judged, every line that can play was reached by some answer and judged to fit, and the whole
 * fits. `recordDialogReview` turns that into the review file next to the set (`dialogReviewPath`), stamped with the
 * set's content hash, and the `blind` block of the set file; the import accepts a DIALOG set only with both
 * (`dialogReviewProblems`). Turns of samples are counted from 1, as the docs and the problem texts count them.
 */

export const DIALOG_SAMPLE_KINDS = ["COOPERATIVE", "CONTRARY"] as const;
export type DialogSampleKind = (typeof DIALOG_SAMPLE_KINDS)[number];

/**
 * An answer a candidate might give to the line of turn `turn` (counted from 1). `topic`: for a follow-up part, the
 * presentation topic the reviewer imagines.
 */
export type DialogSample = { turn: number; kind: DialogSampleKind; answer: string; topic?: string };

/** Where a sample leads: the turn whose line plays next (null after the last turn), which line and its text. */
export type RoutedSample = DialogSample & { next: number | null; line: "DEFAULT" | "ALT"; say: string | null };

/** What a reviewer writes: answers first, then for each `fits` (and why not in `note`), and the verdict on the whole. */
export type JudgedSample = DialogSample & { fits?: boolean; note?: string };
export type DialogReviewInput = { solver?: string; overall?: { fits?: boolean; note?: string }; samples: JudgedSample[] };

/** The review file next to the set (written by `teil:dialog-check --record`, read by the import). */
export type DialogReview = {
  schema: 1;
  set: string;
  contentHash: string;
  solver: string;
  overall: { fits: boolean; note?: string };
  samples: Array<RoutedSample & { fits: boolean; note?: string }>;
};

/** What a follow-up part's samples must cover per turn: answers about this many different presentation topics. */
export const FOLLOW_UP_REVIEW_TOPICS = 3;

const SET_SUFFIX = ".set.json";
export const DIALOG_REVIEW_SUFFIX = ".dialog-review.json";

/** The review file of a set file: `<name>.dialog-review.json` next to `<name>.set.json`. */
export function dialogReviewPath(setFilePath: string): string {
  if (!setFilePath.endsWith(SET_SUFFIX)) throw new Error(`${setFilePath} is not a *${SET_SUFFIX} file`);
  return setFilePath.slice(0, -SET_SUFFIX.length) + DIALOG_REVIEW_SUFFIX;
}

type DialogParts = {
  key: DialogKey;
  partner: string;
  prompt: string;
  thinkSeconds: number;
  answerSeconds: number[];
  studentPoints: string[];
};

/** The dialogue of a DIALOG set file (its single item), or null when the file holds none. */
function dialogOf(file: TeilSetFile): DialogParts | null {
  if (file.format !== "DIALOG" || file.items.length !== 1) return null;
  const item = file.items[0];
  const key = item.key as ItemKey;
  const content = item.content as { kind?: string; thinkSeconds?: number; dialog?: { partner?: string; turns?: Array<{ answerSeconds?: number }> } };
  if (key.kind !== "DIALOG" || content.kind !== "SPEAKING" || !content.dialog || !Array.isArray(key.turns)) return null;
  const rubric = item.rubric as { studentPoints?: string[] } | undefined;
  return {
    key,
    partner: content.dialog.partner ?? "",
    prompt: item.prompt,
    thinkSeconds: content.thinkSeconds ?? 0,
    answerSeconds: (content.dialog.turns ?? []).map((t) => t?.answerSeconds ?? 0),
    studentPoints: rubric?.studentPoints ?? [],
  };
}

function requireDialog(file: TeilSetFile): DialogParts {
  const d = dialogOf(file);
  if (!d) throw new Error(`${file.key} is not a dialogue set (format DIALOG, one SPEAKING_PROMPT item with a DIALOG key)`);
  return d;
}

export type BlindDialog = {
  key: string;
  level: string;
  part: string;
  title: string;
  /** The card: the item's prompt, as the candidate reads it. */
  card: string;
  instruction: string;
  studentPoints: string[];
  partner: string;
  preparationSeconds: number;
  /** For a follow-up part, the presentation part it asks about. */
  followUpOf: string | null;
  /** The default line of each turn; `branches`: the line may be replaced by another one, chosen from the answer before. */
  turns: Array<{ turn: number; say: string; answerSeconds: number; branches: boolean }>;
};

/** What the reviewer sees: the card and the default lines, never an alternative line, a rule or the grader's points. */
export function blindDialogFile(file: TeilSetFile): BlindDialog {
  const d = requireDialog(file);
  return {
    key: file.key,
    level: file.level,
    part: file.part,
    title: file.title,
    card: d.prompt,
    instruction: file.instruction,
    studentPoints: d.studentPoints,
    partner: d.partner,
    preparationSeconds: d.thinkSeconds,
    followUpOf: dialogShape(file.level, file.part)?.followUpOf ?? null,
    turns: d.key.turns.map((t, k) => ({ turn: k + 1, say: t.line.say, answerSeconds: d.answerSeconds[k] ?? 0, branches: !!t.alt })),
  };
}

function route(d: DialogParts, sample: DialogSample): RoutedSample {
  const count = d.key.turns.length;
  if (!Number.isInteger(sample.turn) || sample.turn < 1 || sample.turn > count) throw new RangeError(`turn ${sample.turn} is not a turn of this dialogue (1 to ${count})`);
  if (sample.turn === count) return { ...sample, next: null, line: "DEFAULT", say: null };
  const nextIndex = sample.turn; // the next turn's index, counted from 0
  const line = chooseDialogLine(d.key.turns[nextIndex], sample.answer);
  return { ...sample, next: sample.turn + 1, line, say: dialogLine(d.key, nextIndex, line).say };
}

/** Per sample, the line that would play next (the F2 rule on the answer). Throws on a turn the dialogue lacks. */
export function routeSamples(file: TeilSetFile, samples: readonly DialogSample[]): RoutedSample[] {
  const d = requireDialog(file);
  return samples.map((x) => route(d, x));
}

/**
 * What a sample list still lacks before it can be judged complete: an empty answer or a turn out of range; for every
 * turn but the last a cooperative and a contrary answer (a follow-up part: answers about three presentation topics);
 * the default line and the alternative line of every next turn reached by some answer.
 */
export function dialogSampleGaps(file: TeilSetFile, samples: readonly DialogSample[]): string[] {
  const d = requireDialog(file);
  const count = d.key.turns.length;
  const gaps: string[] = [];
  const valid: RoutedSample[] = [];
  samples.forEach((x, i) => {
    if (!Number.isInteger(x.turn) || x.turn < 1 || x.turn > count) gaps.push(`sample ${i + 1}: turn ${x.turn} is not a turn of this dialogue (1 to ${count})`);
    else if (!x.answer.trim()) gaps.push(`sample ${i + 1}: the answer is empty`);
    else valid.push(route(d, x));
  });
  const followUp = !!dialogShape(file.level, file.part)?.followUpOf;
  for (let turn = 1; turn < count; turn++) {
    const here = valid.filter((x) => x.turn === turn);
    if (!here.some((x) => x.kind === "COOPERATIVE")) gaps.push(`turn ${turn}: no cooperative answer`);
    if (!here.some((x) => x.kind === "CONTRARY")) gaps.push(`turn ${turn}: no contrary answer`);
    if (followUp) {
      const topics = new Set(here.map((x) => x.topic?.trim().toLowerCase()).filter((t): t is string => !!t));
      if (topics.size < FOLLOW_UP_REVIEW_TOPICS) gaps.push(`turn ${turn}: answers about ${topics.size} presentation topics, a follow-up needs ${FOLLOW_UP_REVIEW_TOPICS}`);
    }
    if (here.length && !here.some((x) => x.line === "DEFAULT")) gaps.push(`turn ${turn + 1}: no answer to turn ${turn} leads to the default line`);
    if (d.key.turns[turn].alt && !here.some((x) => x.line === "ALT")) {
      gaps.push(`turn ${turn + 1}: no answer to turn ${turn} leads to the alternative line (add one that should, or widen the rule)`);
    }
  }
  return gaps;
}

const sampleName = (x: DialogSample, i: number) => `sample ${i + 1} (turn ${x.turn}, ${x.kind.toLowerCase()})`;

/** Why the judged samples are not an agreed review yet (gaps first, then the verdicts). Empty when agreed. */
function verdictProblems(file: TeilSetFile, overall: DialogReviewInput["overall"], samples: readonly JudgedSample[]): string[] {
  const problems = dialogSampleGaps(file, samples);
  if (overall?.fits !== true) {
    problems.push(overall?.fits === false ? `the reviewer found the card or the lines unfit${overall.note ? `: ${overall.note}` : ""}` : "the card and the lines are not judged (overall.fits true or false)");
  }
  samples.forEach((x, i) => {
    if (x.fits === false) problems.push(`${sampleName(x, i)}: the next line does not fit${x.note ? `: ${x.note}` : ""}`);
    else if (x.fits !== true) problems.push(`${sampleName(x, i)}: not judged (fits true or false)`);
  });
  return problems;
}

/**
 * The agreed review of a set, or why it is not agreed. On success also the `blind` block for the set file: the import
 * reads both and compares them (`dialogReviewProblems`).
 */
export function recordDialogReview(
  file: TeilSetFile,
  input: DialogReviewInput,
): { ok: true; review: DialogReview; blind: { agreed: true; solver: string; notes: string } } | { ok: false; problems: string[] } {
  const solver = input.solver?.trim() ?? "";
  if (!solver) return { ok: false, problems: ["no solver: name the reviewer"] };
  const problems = verdictProblems(file, input.overall, input.samples);
  if (problems.length) return { ok: false, problems };
  const routed = routeSamples(file, input.samples);
  const samples = routed.map((r, i) => ({ ...r, fits: true, ...(input.samples[i].note ? { note: input.samples[i].note } : {}) }));
  const cooperative = samples.filter((x) => x.kind === "COOPERATIVE").length;
  const note = input.overall?.note?.trim();
  return {
    ok: true,
    review: { schema: 1, set: file.key, contentHash: setContentHash(file), solver, overall: { fits: true, ...(note ? { note } : {}) }, samples },
    blind: {
      agreed: true,
      solver,
      notes: `Dialogue review: ${samples.length} answers routed (${cooperative} cooperative, ${samples.length - cooperative} contrary), every next line fits.${note ? ` ${note}` : ""}`,
    },
  };
}

const sampleSchema = z.strictObject({
  turn: z.number().int(),
  kind: z.enum(DIALOG_SAMPLE_KINDS),
  answer: z.string(),
  topic: z.string().optional(),
});

const inputSchema = z.strictObject({
  solver: z.string().optional(),
  overall: z.strictObject({ fits: z.boolean().optional(), note: z.string().optional() }).optional(),
  samples: z.array(sampleSchema.extend({ fits: z.boolean().optional(), note: z.string().optional() })),
});

const reviewSchema = z.strictObject({
  schema: z.literal(1),
  set: z.string().min(1),
  contentHash: z.string().min(1),
  solver: z.string().min(1),
  overall: z.strictObject({ fits: z.boolean(), note: z.string().optional() }),
  samples: z.array(
    sampleSchema.extend({
      next: z.number().int().nullable(),
      line: z.enum(["DEFAULT", "ALT"]),
      say: z.string().nullable(),
      fits: z.boolean(),
      note: z.string().optional(),
    }),
  ),
});

const issues = (error: z.ZodError) => error.issues.map((i) => `${i.path.length ? i.path.join(".") : "(file)"}: ${i.message}`);

/** The reviewer's samples file (answers, then verdicts). */
export function parseDialogReviewInput(json: unknown): { ok: true; input: DialogReviewInput } | { ok: false; errors: string[] } {
  const r = inputSchema.safeParse(json);
  return r.success ? { ok: true, input: r.data } : { ok: false, errors: issues(r.error) };
}

const REVIEW = "DIALOG_REVIEW";

/**
 * The import's gate for a DIALOG set (any source): its review file (null when there is none, an Error when it cannot
 * be read) must be an agreed review of exactly this content (same key, same content hash, every sample still routed to
 * the line that was judged), by the solver the set's `blind` names, and `blind.agreed` must be true. An AI set
 * without `blind.agreed` is already refused by the import plan's AI gate, so that line is added for other sources
 * only (an official card's dialogue, also under --allow-unverified). Lines start with "DIALOG_REVIEW: ".
 */
export function dialogReviewProblems(file: TeilSetFile, review: unknown): string[] {
  if (review === null || review === undefined) {
    return [`${REVIEW}: no review file next to the set: run the blind review and pnpm teil:dialog-check <set> --samples <file> --record`];
  }
  if (review instanceof Error) return [`${REVIEW}: the review file cannot be read: ${review.message}`];
  const parsed = reviewSchema.safeParse(review);
  if (!parsed.success) return [`${REVIEW}: the review file is malformed: ${issues(parsed.error).slice(0, 3).join("; ")}`];
  const r = parsed.data;
  if (r.set !== file.key) return [`${REVIEW}: the review is of ${r.set}, not of ${file.key}`];
  if (r.contentHash !== setContentHash(file)) return [`${REVIEW}: the set changed after its review: review it again`];
  const out: string[] = [];
  if (file.blind?.agreed !== true) {
    if (file.source !== "AI") out.push(`${REVIEW}: no agreed blind review: a DIALOG set always needs blind.agreed true (written by teil:dialog-check --record)`);
  } else if (file.blind.solver !== r.solver) {
    out.push(`${REVIEW}: blind.solver "${file.blind.solver}" is not the review's solver "${r.solver}"`);
  }
  out.push(...verdictProblems(file, r.overall, r.samples).map((p) => `${REVIEW}: ${p}`));
  r.samples.forEach((x, i) => {
    let now: RoutedSample | null = null;
    try {
      now = routeSamples(file, [x])[0];
    } catch {
      return; // reported as a gap above
    }
    if (now.next !== x.next || now.line !== x.line || now.say !== x.say) out.push(`${REVIEW}: sample ${i + 1} now leads to another line than the one judged: review it again`);
  });
  return out;
}

// ---------------------------------------------------------------- partner audio (P5.2)

/** A partner line of a script; `turn` is the index in the script (from 0), as the exam and the audio writer count it. */
export type MissingDialogLine = { turn: number; which: "DEFAULT" | "ALT"; say: string };

/** Every default and alternative line of a DIALOG key that has no `audioKey` yet, in script order. */
export function missingDialogLines(key: ItemKey | null | undefined): MissingDialogLine[] {
  if (key?.kind !== "DIALOG" || !Array.isArray(key.turns)) return [];
  return key.turns.flatMap((t, turn) => [
    ...(t?.line && !t.line.audioKey ? [{ turn, which: "DEFAULT" as const, say: t.line.say }] : []),
    ...(t?.alt?.line && !t.alt.line.audioKey ? [{ turn, which: "ALT" as const, say: t.alt.line.say }] : []),
  ]);
}

/**
 * The key with one line's audio written (`audioKey`, and `audioMs` when the length is known), every other field as it
 * was; null when there is nothing to write: no DIALOG key, no such turn or alternative, or the line already has audio
 * (the first audio stays, so a second run changes nothing).
 */
export function withDialogLineAudio(
  key: ItemKey | null | undefined,
  turn: number,
  which: "DEFAULT" | "ALT",
  audio: { key: string; durationMs: number | null },
): DialogKey | null {
  if (key?.kind !== "DIALOG" || !Array.isArray(key.turns)) return null;
  const t = key.turns[turn];
  const line = which === "ALT" ? t?.alt?.line : t?.line;
  if (!t || !line || line.audioKey) return null;
  const voiced = { ...line, audioKey: audio.key, ...(audio.durationMs !== null ? { audioMs: audio.durationMs } : {}) };
  const turns = key.turns.map((x, k) => (k !== turn ? x : which === "ALT" ? { ...x, alt: { ...x.alt!, line: voiced } } : { ...x, line: voiced }));
  return { ...key, turns };
}
