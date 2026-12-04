import { BANK_IMAGE_KEY, imageRefsOf } from "./image-refs";
import { typedMatches } from "./item-scoring";
import { targetLetter } from "./safe";
import { normalizeDialogText } from "./teil/dialog";
import { FORM_SKILL_TAG, textGapKindOf, type ImageRef, type ItemContent, type ItemKey, type ItemRubric, type ItemType } from "./types";
import { writingLengthSensible } from "./writing-length";

/**
 * Structural checks every item passes before it may enter the bank, whether a
 * person wrote it, the seed ships it or a model generated it.
 *
 * The checks are about the item being answerable and scoreable, not about it
 * being good German. That part is the teacher's approval.
 *
 * `itemProblems` answers with codes, so the panel can say each problem in the
 * teacher's language (the `bankTools.p_*` messages). `validateItem` keeps the
 * English sentences the engine, the AI repair prompt and the seed tests read.
 */

export type ValidatableItem = {
  type: ItemType;
  prompt: string;
  content: ItemContent;
  key: ItemKey;
  rubric?: ItemRubric | null;
  /** Turns on the MC cloze and word-bank rules (`grammar.cloze`, `grammar.wordbank`). Missing: no text rules. */
  skillTag?: string | null;
};

export const ITEM_PROBLEM_CODES = [
  "TYPE_UNKNOWN",
  "PROMPT_EMPTY",
  "CONTENT_KIND",
  "KEY_KIND",
  "CHOICE_TOO_FEW",
  "CHOICE_ID_REPEAT",
  "CHOICE_TEXT_REPEAT",
  "CHOICE_EMPTY",
  "CHOICE_KEY_UNKNOWN",
  "SINGLE_KEY_COUNT",
  "MULTI_KEY_COUNT",
  "TFNG_NONE",
  "TFNG_NO_ANSWER",
  "TFNG_ID_REPEAT",
  "TFNG_EMPTY",
  "TFNG_KEY_UNKNOWN",
  "TFNG_TWO_WAY_NG",
  "WORDING_KIND",
  "PICK_KIND",
  "PICK_RANGE",
  "PICK_KEY_COUNT",
  "IMAGES_KIND",
  "IMAGES_COUNT",
  "IMAGE_ALT_EMPTY",
  "IMAGE_KEY",
  "MATCH_IMAGE_NOT_LETTERED",
  "GAP_NONE",
  "GAP_MARKER_REPEAT",
  "GAP_NO_MARKER",
  "GAP_STRAY_MARKER",
  "GAP_NO_ANSWER",
  "GAP_FEW_CHOICES",
  "GAP_CHOICE_REPEAT",
  "GAP_CHOICE_EMPTY",
  "GAP_ANSWER_NOT_CHOICE",
  "GAP_KEY_UNKNOWN",
  "GAP_ONE_ANSWER",
  "CLOZE_CHOICE_COUNT",
  "WORDBANK_CHOICES",
  "WORDBANK_ANSWER_NOT_WORD",
  "WORDBANK_DISTRACTOR_NOT_WORD",
  "WORDBANK_FEW_DISTRACTORS",
  "WORDBANK_DISTRACTOR_IS_ANSWER",
  "WORDBANK_DISTRACTOR_REPEAT",
  "WORDBANK_ANSWER_VARIANT",
  "OPEN_CHOICES",
  "OPEN_ANSWER_NOT_WORD",
  "MATCH_FEW_ROWS",
  "MATCH_FEW_TARGETS",
  "MATCH_ROW_NO_TARGET",
  "MATCH_ID_REPEAT",
  "MATCH_ROW_EMPTY",
  "MATCH_TARGET_EMPTY",
  "MATCH_ROW_TEXT_REPEAT",
  "MATCH_TARGET_TEXT_REPEAT",
  "MATCH_KEY_UNKNOWN_ROW",
  "SHORT_NO_ANSWER",
  "SHORT_LENGTH",
  "WRITING_RANGE",
  "WRITING_POINTS",
  "SPEAKING_ANSWER_TIME",
  "SPEAKING_THINK_TIME",
  "SPEAKING_TAKES",
  "SPEAKING_POINTS",
  "SPEAKING_STEPS_COUNT",
  "SPEAKING_STEP_TEXT",
  "SPEAKING_STEP_TIME",
  "SPEAKING_STEPS_SUM",
  "FORM_GAP_CHOICES",
  "FORM_GAP_COUNT",
  "STUDENT_POINTS_COUNT",
  "STUDENT_POINT_TEXT",
  "DIALOG_TURNS_COUNT",
  "DIALOG_TURN_TIME",
  "DIALOG_TURNS_SUM",
  "DIALOG_KEY",
  "DIALOG_PARTNER",
  "DIALOG_LINE",
  "DIALOG_RULE",
  "DIALOG_WITH_STEPS",
  "DIALOG_TAKES",
] as const;
export type ItemProblemCode = (typeof ITEM_PROBLEM_CODES)[number];

/**
 * Rules that differ for the items of a Teil set. Only the Teil import passes them; every other caller (the bank, the
 * old engines, the editor) checks with the defaults.
 */
export type ItemCheckOptions = {
  /** A Teil set of format MC2 (official tasks with two options, a / b): a choice item may have two options. */
  twoOptions?: boolean;
};

/**
 * One structural problem. `n` is the 1-based position of the option,
 * statement, gap, row or target it is about, for a sentence a teacher can
 * follow ("2. boşluk"); `ids` names the bank ids for the English sentence.
 */
export type ItemProblem = { code: ItemProblemCode; n?: number; ids?: string[]; detail?: string };

const EXPECTED: Record<ItemType, { content: ItemContent["kind"]; key: ItemKey["kind"] }> = {
  SINGLE_CHOICE: { content: "CHOICE", key: "CHOICE" },
  MULTI_CHOICE: { content: "CHOICE", key: "CHOICE" },
  TRUE_FALSE_NG: { content: "TFNG", key: "TFNG" },
  GAP_FILL: { content: "GAP", key: "GAP" },
  MATCHING: { content: "MATCHING", key: "MATCHING" },
  SHORT_TEXT: { content: "SHORT_TEXT", key: "SHORT_TEXT" },
  WRITING_PROMPT: { content: "WRITING", key: "NONE" },
  SPEAKING_PROMPT: { content: "SPEAKING", key: "NONE" },
};

const GAP_MARKER = /\{\{([A-Za-z0-9_-]+)\}\}/g;

export function gapMarkers(prompt: string): string[] {
  return [...prompt.matchAll(GAP_MARKER)].map((m) => m[1]);
}

function duplicates(values: string[]): string[] {
  const seen = new Set<string>();
  const dup = new Set<string>();
  for (const v of values) {
    const k = v.trim().toLowerCase();
    if (seen.has(k)) dup.add(v);
    seen.add(k);
  }
  return [...dup];
}

const filled = (texts: string[]) => texts.filter((t) => t.trim());

/** Fewest distractors a word bank needs, so the last gap is never a giveaway. */
export const WORD_BANK_MIN_DISTRACTORS = 3;

/** One whole word: no inner space. */
const isWholeWord = (w: string) => /^\S+$/u.test(w.trim());

/** At most this many "cover these points" lines are shown to the student. */
export const STUDENT_POINTS_MAX = 6;
/** Each of them stays one short line. */
export const STUDENT_POINT_MAX_CHARS = 80;

/** The longest typed answer a short text item may allow. */
export const SHORT_TEXT_MAX_CHARS = 2000;

/** Sub-questions of one speaking task (`steps`): how many, and each one's answer time in seconds. */
export const SPEAKING_STEPS_MIN = 2;
export const SPEAKING_STEPS_MAX = 6;
export const SPEAKING_STEP_SECONDS = { min: 10, max: 180 } as const;

/** Fields of a form (FORM_SKILL_TAG). */
export const FORM_FIELDS = { min: 3, max: 8 } as const;

export function itemProblems(item: ValidatableItem, opts: ItemCheckOptions = {}): ItemProblem[] {
  const out: ItemProblem[] = [];
  const add = (code: ItemProblemCode, extra: Omit<ItemProblem, "code"> = {}) => {
    out.push({ code, ...extra });
  };
  const expected = EXPECTED[item.type];
  if (!expected) return [{ code: "TYPE_UNKNOWN", detail: String(item.type) }];
  if (!item.prompt || item.prompt.trim().length < 3) add("PROMPT_EMPTY");
  if (item.content.kind !== expected.content) add("CONTENT_KIND", { detail: `${item.content.kind} does not fit ${item.type}` });
  // A speaking task's key is NONE, or a dialogue's script (DIALOG); which one fits its content is DIALOG_KEY's rule.
  const keyFits = item.key.kind === expected.key || (item.type === "SPEAKING_PROMPT" && item.key.kind === "DIALOG");
  if (!keyFits) add("KEY_KIND", { detail: `${item.key.kind} does not fit ${item.type}` });
  if (out.length > 0) return out;

  const content = item.content;
  const key = item.key;

  if (content.kind === "CHOICE" && key.kind === "CHOICE") {
    const ids = content.options.map((o) => o.id);
    if (content.options.length < (opts.twoOptions ? 2 : 3)) add("CHOICE_TOO_FEW", opts.twoOptions ? { detail: "2" } : {});
    if (duplicates(ids).length) add("CHOICE_ID_REPEAT");
    if (duplicates(filled(content.options.map((o) => o.text))).length) add("CHOICE_TEXT_REPEAT");
    // A picture option may have no text: its alt text (checked below) is what names it.
    const empty = content.options.findIndex((o) => !o.text.trim() && !o.image);
    if (empty >= 0) add("CHOICE_EMPTY", { n: empty + 1 });
    const unknown = key.correct.filter((c) => !ids.includes(c));
    if (unknown.length) add("CHOICE_KEY_UNKNOWN", { ids: unknown });
    if (item.type === "SINGLE_CHOICE" && key.correct.length !== 1) add("SINGLE_KEY_COUNT");
    if (item.type === "MULTI_CHOICE" && (key.correct.length < 1 || key.correct.length >= ids.length)) add("MULTI_KEY_COUNT");
  }

  // `wording` belongs to true/false items and `pick` to multi choice ones; elsewhere they would be silently ignored.
  const loose = content as { wording?: unknown; pick?: unknown };
  if (loose.wording !== undefined && !(content.kind === "TFNG" && loose.wording === "JA_NEIN")) add("WORDING_KIND");

  if (content.kind === "CHOICE" && key.kind === "CHOICE" && content.pick !== undefined) {
    if (item.type !== "MULTI_CHOICE") add("PICK_KIND");
    else {
      const max = content.options.length - 1;
      if (!Number.isInteger(content.pick) || content.pick < 2 || content.pick > max) add("PICK_RANGE", { detail: String(max) });
      else if (key.correct.length !== content.pick) add("PICK_KEY_COUNT", { detail: `${content.pick}/${key.correct.length}` });
    }
  } else if (loose.pick !== undefined) add("PICK_KIND");

  pictureProblems(content, add);

  if (content.kind === "TFNG" && key.kind === "TFNG") {
    const ids = content.statements.map((s) => s.id);
    if (content.statements.length < 1) add("TFNG_NONE");
    content.statements.forEach((s, i) => {
      if (!s.text.trim()) add("TFNG_EMPTY", { n: i + 1 });
      const v = key.answers[s.id];
      if (v !== "R" && v !== "F" && v !== "NG") add("TFNG_NO_ANSWER", { n: i + 1, ids: [s.id] });
    });
    if (duplicates(ids).length) add("TFNG_ID_REPEAT");
    const unknown = Object.keys(key.answers).filter((id) => !ids.includes(id));
    if (unknown.length) add("TFNG_KEY_UNKNOWN", { ids: unknown });
    const ng = content.statements.filter((s) => key.answers[s.id] === "NG").map((s) => s.id);
    if (content.twoWay && ng.length) add("TFNG_TWO_WAY_NG", { ids: ng });
  }

  if (content.kind === "GAP" && key.kind === "GAP") {
    const markers = gapMarkers(item.prompt);
    const ids = content.gaps.map((g) => g.id);
    if (ids.length === 0) add("GAP_NONE");
    if (duplicates(markers).length) add("GAP_MARKER_REPEAT");
    const missingMarker = ids.filter((id) => !markers.includes(id));
    const strayMarker = markers.filter((m) => !ids.includes(m));
    if (missingMarker.length) add("GAP_NO_MARKER", { ids: missingMarker });
    if (strayMarker.length) add("GAP_STRAY_MARKER", { ids: strayMarker });
    content.gaps.forEach((g, i) => {
      const at = { n: i + 1, ids: [g.id] };
      const accepted = key.answers[g.id];
      if (!accepted || accepted.length === 0 || accepted.some((a) => !a.trim())) add("GAP_NO_ANSWER", at);
      else if (g.choices) {
        if (g.choices.length < 3) add("GAP_FEW_CHOICES", at);
        if (g.choices.some((c) => !c.trim())) add("GAP_CHOICE_EMPTY", at);
        if (duplicates(filled(g.choices)).length) add("GAP_CHOICE_REPEAT", at);
        if (!accepted.some((a) => g.choices!.includes(a))) add("GAP_ANSWER_NOT_CHOICE", at);
      }
    });
    const unknown = Object.keys(key.answers).filter((id) => !ids.includes(id));
    if (unknown.length) add("GAP_KEY_UNKNOWN", { ids: unknown });
    // A form is typed fields only; it is no text kind, so none of the cloze, word-bank or open-text rules apply.
    if (item.skillTag === FORM_SKILL_TAG) formProblems(content, add);
    else textGapProblems(textGapKindOf({ skillTag: item.skillTag ?? "" }), content, key, add);
  }

  if (content.kind === "MATCHING" && key.kind === "MATCHING") {
    const left = content.left.map((l) => l.id);
    const right = content.right.map((r) => r.id);
    if (left.length < 2) add("MATCH_FEW_ROWS");
    if (right.length < left.length) add("MATCH_FEW_TARGETS");
    content.left.forEach((l, i) => {
      if (!l.text.trim()) add("MATCH_ROW_EMPTY", { n: i + 1 });
      const target = key.pairs[l.id];
      if (!target || !right.includes(target)) add("MATCH_ROW_NO_TARGET", { n: i + 1, ids: [l.id] });
    });
    const emptyTarget = content.right.findIndex((r) => !r.text.trim() && !r.image);
    if (emptyTarget >= 0) add("MATCH_TARGET_EMPTY", { n: emptyTarget + 1 });
    if (duplicates([...left, ...right]).length) add("MATCH_ID_REPEAT");
    if (duplicates(filled(content.left.map((l) => l.text))).length) add("MATCH_ROW_TEXT_REPEAT");
    if (duplicates(filled(content.right.map((r) => r.text))).length) add("MATCH_TARGET_TEXT_REPEAT");
    const unknown = Object.keys(key.pairs).filter((id) => !left.includes(id));
    if (unknown.length) add("MATCH_KEY_UNKNOWN_ROW", { ids: unknown });
  }

  if (content.kind === "SHORT_TEXT" && key.kind === "SHORT_TEXT") {
    if (key.accepted.length === 0 || key.accepted.some((a) => !a.trim())) add("SHORT_NO_ANSWER");
    if (!(content.maxChars >= 1 && content.maxChars <= SHORT_TEXT_MAX_CHARS)) add("SHORT_LENGTH");
  }

  if (content.kind === "WRITING") {
    // A range keeps its rule; an official task may give a minimum only, an approximate length or none (writing-length.ts).
    if (!writingLengthSensible(content)) add("WRITING_RANGE");
    if (!item.rubric || item.rubric.contentPoints.length === 0) add("WRITING_POINTS");
  }

  if (content.kind === "SPEAKING") {
    if (content.answerSeconds < 20 || content.answerSeconds > 600) add("SPEAKING_ANSWER_TIME");
    if (content.thinkSeconds < 0 || content.thinkSeconds > 300) add("SPEAKING_THINK_TIME");
    if (content.maxTakes < 1 || content.maxTakes > 3) add("SPEAKING_TAKES");
    if (!item.rubric || item.rubric.contentPoints.length === 0) add("SPEAKING_POINTS");
    if (content.steps !== undefined) stepProblems(content.steps, content.answerSeconds, add);
    dialogProblems(content, key, add);
  }

  // Optional, but when a writing or speaking task names points for the student they stay short.
  const studentPoints = content.kind === "WRITING" || content.kind === "SPEAKING" ? item.rubric?.studentPoints : undefined;
  if (studentPoints) {
    if (studentPoints.length > STUDENT_POINTS_MAX) add("STUDENT_POINTS_COUNT");
    studentPoints.forEach((p, i) => {
      if (!p.trim() || p.trim().length > STUDENT_POINT_MAX_CHARS) add("STUDENT_POINT_TEXT", { n: i + 1 });
    });
  }

  return out;
}

/**
 * Pictures (option, target and task images). Every picture needs alt text (the
 * grader and a screen reader get nothing else), a picture option or target
 * may then have no text, a picture target in a matching item names itself by a
 * letter ("Bild A"), `images` belongs to writing and speaking tasks only and a
 * task has at most two. The storage key must be a bank picture's, never a path.
 */
export const TASK_IMAGES_MAX = 2;

function pictureProblems(content: ItemContent, add: (code: ItemProblemCode, extra?: Omit<ItemProblem, "code">) => void) {
  const loose = content as { images?: unknown[] };
  const isTask = content.kind === "WRITING" || content.kind === "SPEAKING";
  if (loose.images !== undefined && !isTask) add("IMAGES_KIND");
  if (isTask && (content.images?.length ?? 0) > TASK_IMAGES_MAX) add("IMAGES_COUNT", { detail: String(TASK_IMAGES_MAX) });
  const refs: Array<{ image: ImageRef; n: number }> = [];
  if (content.kind === "CHOICE") content.options.forEach((o, i) => o.image && refs.push({ image: o.image, n: i + 1 }));
  else if (content.kind === "MATCHING") content.right.forEach((r, i) => r.image && refs.push({ image: r.image, n: i + 1 }));
  else imageRefsOf(content).forEach((image, i) => refs.push({ image, n: i + 1 }));
  for (const { image, n } of refs) {
    if (!image.alt || !image.alt.trim()) add("IMAGE_ALT_EMPTY", { n });
    if (!BANK_IMAGE_KEY.test(image.storageKey ?? "")) add("IMAGE_KEY", { n });
  }
  if (content.kind === "MATCHING") {
    content.right.forEach((r, i) => {
      if (r.image && targetLetter(r.text) === null) add("MATCH_IMAGE_NOT_LETTERED", { n: i + 1 });
    });
  }
}

/**
 * Sub-questions of a speaking task (plan D12): two to six, each a question of at least three characters with a whole
 * number of seconds from 10 to 180, and the step times add up to the task's answer time (one recording, cut at it).
 */
function stepProblems(
  steps: NonNullable<Extract<ItemContent, { kind: "SPEAKING" }>["steps"]>,
  answerSeconds: number,
  add: (code: ItemProblemCode, extra?: Omit<ItemProblem, "code">) => void,
) {
  if (steps.length < SPEAKING_STEPS_MIN || steps.length > SPEAKING_STEPS_MAX) add("SPEAKING_STEPS_COUNT", { detail: String(steps.length) });
  steps.forEach((step, i) => {
    if (typeof step.text !== "string" || step.text.trim().length < 3) add("SPEAKING_STEP_TEXT", { n: i + 1 });
    const t = step.answerSeconds;
    if (!Number.isInteger(t) || t < SPEAKING_STEP_SECONDS.min || t > SPEAKING_STEP_SECONDS.max) add("SPEAKING_STEP_TIME", { n: i + 1 });
  });
  const sum = steps.reduce((n, step) => n + (Number.isFinite(step.answerSeconds) ? step.answerSeconds : 0), 0);
  if (sum !== answerSeconds) add("SPEAKING_STEPS_SUM", { detail: `${sum}/${answerSeconds}` });
}

/** A dialogue (plan 2026-12-04 step 6, F4): turns, each turn's answer time, partner name and line lengths. */
export const DIALOG_TURNS = { min: 2, max: 6 } as const;
export const DIALOG_TURN_SECONDS = { min: 10, max: 120 } as const;
export const DIALOG_PARTNER_MAX_CHARS = 40;
export const DIALOG_LINE_CHARS = { min: 3, max: 400 } as const;
/** Shortest rule phrase, after normalising (`normalizeDialogText`, a trailing `*` left out). */
export const DIALOG_PHRASE_MIN_CHARS = 2;
const DIALOG_VOICES: readonly string[] = ["A", "B", "C", "D"];

/**
 * A dialogue: `content.dialog` (what the candidate may know) and the DIALOG key (the script) come together and have
 * the same number of turns; two to six turns of 10 to 120 whole seconds that add up to `answerSeconds`; one take; no
 * `steps`; a partner name of 1 to 40 characters; every line (default and alternative) 3 to 400 characters; an
 * alternative never on turn 1 and only with a rule whose `any` phrases exist and, like its `none` phrases, have at
 * least two characters after normalising. Nothing is checked on a speaking task that is no dialogue.
 */
function dialogProblems(
  content: Extract<ItemContent, { kind: "SPEAKING" }>,
  key: ItemKey,
  add: (code: ItemProblemCode, extra?: Omit<ItemProblem, "code">) => void,
) {
  const dialog = content.dialog;
  const script = key.kind === "DIALOG" ? key : null;
  if (!dialog && !script) return;
  if (!dialog || !script) {
    add("DIALOG_KEY", { detail: dialog ? "content.dialog without a DIALOG key" : "a DIALOG key without content.dialog" });
    return;
  }
  if (content.steps !== undefined) add("DIALOG_WITH_STEPS");
  if (content.maxTakes !== 1) add("DIALOG_TAKES");
  const partner = typeof dialog.partner === "string" ? dialog.partner.trim() : "";
  if (partner.length < 1 || partner.length > DIALOG_PARTNER_MAX_CHARS) add("DIALOG_PARTNER");

  const turns = Array.isArray(dialog.turns) ? dialog.turns : [];
  if (turns.length < DIALOG_TURNS.min || turns.length > DIALOG_TURNS.max) add("DIALOG_TURNS_COUNT", { detail: String(turns.length) });
  turns.forEach((t, i) => {
    const s = t?.answerSeconds;
    if (!Number.isInteger(s) || s < DIALOG_TURN_SECONDS.min || s > DIALOG_TURN_SECONDS.max) add("DIALOG_TURN_TIME", { n: i + 1 });
  });
  const sum = turns.reduce((n, t) => n + (Number.isFinite(t?.answerSeconds) ? t.answerSeconds : 0), 0);
  if (sum !== content.answerSeconds) add("DIALOG_TURNS_SUM", { detail: `${sum}/${content.answerSeconds}` });

  const lines = Array.isArray(script.turns) ? script.turns : [];
  if (!DIALOG_VOICES.includes(script.voice)) add("DIALOG_KEY", { detail: `unknown voice ${String(script.voice)}` });
  if (lines.length !== turns.length) add("DIALOG_KEY", { detail: `turns differ (${turns.length}/${lines.length})` });
  const lineOk = (line: unknown) => {
    const say = (line as { say?: unknown } | undefined)?.say;
    return typeof say === "string" && say.trim().length >= DIALOG_LINE_CHARS.min && say.trim().length <= DIALOG_LINE_CHARS.max;
  };
  const phraseOk = (p: unknown) => typeof p === "string" && normalizeDialogText(p.trim().replace(/\*$/, "")).trim().length >= DIALOG_PHRASE_MIN_CHARS;
  lines.forEach((t, i) => {
    if (!lineOk(t?.line) || (t?.alt && !lineOk(t.alt.line))) add("DIALOG_LINE", { n: i + 1 });
    if (!t?.alt) return;
    const any = Array.isArray(t.alt.when?.any) ? t.alt.when.any : [];
    const none = Array.isArray(t.alt.when?.none) ? t.alt.when.none : [];
    if (i === 0) add("DIALOG_RULE", { n: 1, detail: "turn 1 never branches" });
    else if (any.length === 0 || ![...any, ...none].every(phraseOk)) add("DIALOG_RULE", { n: i + 1, detail: "a rule needs phrases of at least 2 characters" });
  });
}

/** A form (FORM_SKILL_TAG): three to eight fields, every one typed (no drop-down). */
function formProblems(content: Extract<ItemContent, { kind: "GAP" }>, add: (code: ItemProblemCode, extra?: Omit<ItemProblem, "code">) => void) {
  if (content.gaps.length < FORM_FIELDS.min || content.gaps.length > FORM_FIELDS.max) add("FORM_GAP_COUNT", { detail: String(content.gaps.length) });
  content.gaps.forEach((g, i) => {
    if (g.choices) add("FORM_GAP_CHOICES", { n: i + 1, ids: [g.id] });
  });
}

/**
 * MC cloze and word bank rules (spec 2026-10-18), on top of the gap rules.
 * Cloze: one answer per gap and exactly four choices that differ even when
 * read as the scorer reads them (`typedMatches`). Word bank: one whole-word
 * answer per gap, no choices, at least three whole-word distractors, none
 * equal to an answer or to another distractor (all read as the scorer reads
 * them, so case, spacing and ß do not make a new word: a pool word shown in
 * two spellings would mark itself as an answer). Two gaps may share an answer
 * only when it is spelled exactly alike: the pool then holds that word twice,
 * as two identical chips (see `wordBankWords`). Open (typed) gaps: no choices and
 * every accepted answer one whole word; several accepted spellings are allowed.
 */
function textGapProblems(
  kind: ReturnType<typeof textGapKindOf>,
  content: Extract<ItemContent, { kind: "GAP" }>,
  key: Extract<ItemKey, { kind: "GAP" }>,
  add: (code: ItemProblemCode, extra?: Omit<ItemProblem, "code">) => void,
) {
  if (kind === "OPEN") {
    // Typed gaps: no dropdown, and each accepted answer is one whole word (several spellings may be accepted).
    content.gaps.forEach((g, i) => {
      const at = { n: i + 1, ids: [g.id] };
      if (g.choices) add("OPEN_CHOICES", at);
      if ((key.answers[g.id] ?? []).some((a) => a.trim() && !isWholeWord(a))) add("OPEN_ANSWER_NOT_WORD", at);
    });
    return;
  }
  if (kind !== "CLOZE" && kind !== "WORDBANK") return;
  content.gaps.forEach((g, i) => {
    const at = { n: i + 1, ids: [g.id] };
    const accepted = key.answers[g.id] ?? [];
    if (accepted.length > 1) add("GAP_ONE_ANSWER", at);
    if (kind === "CLOZE") {
      const choices = g.choices ?? [];
      // Three (a/b/c, course tests) or four (the bank) choices per gap.
      if (choices.length < 3 || choices.length > 4) add("CLOZE_CHOICE_COUNT", at);
      // The plain repeat check already reports texts equal up to case and spaces.
      else if (!duplicates(filled(choices)).length && choices.some((c, j) => choices.some((d, k) => k > j && typedMatches(c, [d]))))
        add("GAP_CHOICE_REPEAT", at);
    } else {
      if (g.choices) add("WORDBANK_CHOICES", at);
      if (accepted.some((a) => a.trim() && !isWholeWord(a))) add("WORDBANK_ANSWER_NOT_WORD", at);
    }
  });
  if (kind !== "WORDBANK") return;
  const distractors = (key.distractors ?? []).filter((d) => d.trim());
  if (distractors.length < WORD_BANK_MIN_DISTRACTORS) add("WORDBANK_FEW_DISTRACTORS", { detail: String(distractors.length) });
  const notWords = distractors.filter((d) => !isWholeWord(d));
  if (notWords.length) add("WORDBANK_DISTRACTOR_NOT_WORD", { ids: notWords });
  const answers = content.gaps.flatMap((g) => key.answers[g.id] ?? []);
  const taken = distractors.filter((d) => typedMatches(d, answers));
  if (taken.length) add("WORDBANK_DISTRACTOR_IS_ANSWER", { ids: taken });
  if (distractors.some((d, j) => distractors.some((e, k) => k > j && typedMatches(d, [e])))) add("WORDBANK_DISTRACTOR_REPEAT");
  // The pool words of the answers (first accepted per gap): equal for the scorer but spelled differently is refused.
  const poolAnswers = content.gaps.map((g) => ({ id: g.id, word: (key.answers[g.id]?.[0] ?? "").trim() })).filter((a) => a.word);
  const variants = poolAnswers.filter((a, j) => poolAnswers.some((b, k) => k !== j && b.word !== a.word && typedMatches(a.word, [b.word])));
  if (variants.length) add("WORDBANK_ANSWER_VARIANT", { ids: variants.map((a) => a.id) });
}

const list = (p: ItemProblem) => (p.ids ?? []).join(",");
const one = (p: ItemProblem) => p.ids?.[0] ?? String(p.n ?? "");

/** The English sentence of a problem, as the engine and its tests have always read it. */
export function problemText(p: ItemProblem): string {
  switch (p.code) {
    case "TYPE_UNKNOWN":
      return `unknown item type ${p.detail ?? ""}`;
    case "PROMPT_EMPTY":
      return "prompt is empty";
    case "CONTENT_KIND":
      return `content kind ${p.detail ?? ""}`;
    case "KEY_KIND":
      return `key kind ${p.detail ?? ""}`;
    case "CHOICE_TOO_FEW":
      return `a choice item needs at least ${p.detail === "2" ? "two" : "three"} options`;
    case "CHOICE_ID_REPEAT":
      return "option ids repeat";
    case "CHOICE_TEXT_REPEAT":
      return "option texts repeat";
    case "CHOICE_EMPTY":
      return "an option is empty";
    case "CHOICE_KEY_UNKNOWN":
      return `key names unknown options ${list(p)}`;
    case "SINGLE_KEY_COUNT":
      return "a single choice item has exactly one correct option";
    case "MULTI_KEY_COUNT":
      return "a multi choice item has at least one correct and one wrong option";
    case "TFNG_NONE":
      return "no statements";
    case "TFNG_NO_ANSWER":
      return `statement ${one(p)} has no answer`;
    case "TFNG_ID_REPEAT":
      return "statement ids repeat";
    case "TFNG_EMPTY":
      return "a statement is empty";
    case "TFNG_KEY_UNKNOWN":
      return `key names unknown statements ${list(p)}`;
    case "TFNG_TWO_WAY_NG":
      return `a Richtig/Falsch item keys "nicht im Text" for ${list(p)}`;
    case "WORDING_KIND":
      return "wording is only for true/false items and only JA_NEIN";
    case "PICK_KIND":
      return "pick is only for multi choice items";
    case "PICK_RANGE":
      return `pick must be a whole number from 2 to ${p.detail ?? "the number of options minus one"}`;
    case "PICK_KEY_COUNT":
      return `pick and the number of correct options differ (${p.detail ?? ""})`;
    case "IMAGES_KIND":
      return "images are only for writing and speaking tasks";
    case "IMAGES_COUNT":
      return `a task has at most ${p.detail ?? TASK_IMAGES_MAX} images`;
    case "IMAGE_ALT_EMPTY":
      return `picture ${one(p)} has no alt text`;
    case "IMAGE_KEY":
      return `picture ${one(p)} does not point at a bank picture`;
    case "MATCH_IMAGE_NOT_LETTERED":
      return `picture target ${one(p)} needs a letter in its text, like "Bild A"`;
    case "GAP_NONE":
      return "no gaps";
    case "GAP_MARKER_REPEAT":
      return "a gap marker repeats in the prompt";
    case "GAP_NO_MARKER":
      return `gaps without a marker: ${list(p)}`;
    case "GAP_STRAY_MARKER":
      return `markers without a gap: ${list(p)}`;
    case "GAP_NO_ANSWER":
      return `gap ${one(p)} has no accepted answer`;
    case "GAP_FEW_CHOICES":
      return `gap ${one(p)} needs at least three choices`;
    case "GAP_CHOICE_REPEAT":
      return `gap ${one(p)} choices repeat`;
    case "GAP_CHOICE_EMPTY":
      return `gap ${one(p)} has an empty choice`;
    case "GAP_ANSWER_NOT_CHOICE":
      return `gap ${one(p)} answer is not among its choices`;
    case "GAP_KEY_UNKNOWN":
      return `key names unknown gaps ${list(p)}`;
    case "GAP_ONE_ANSWER":
      return `gap ${one(p)} needs exactly one answer`;
    case "CLOZE_CHOICE_COUNT":
      return `cloze gap ${one(p)} needs exactly four choices`;
    case "WORDBANK_CHOICES":
      return `word bank gap ${one(p)} has choices`;
    case "WORDBANK_ANSWER_NOT_WORD":
      return `word bank gap ${one(p)} answer is not one whole word`;
    case "OPEN_CHOICES":
      return `open gap ${one(p)} has choices`;
    case "OPEN_ANSWER_NOT_WORD":
      return `open gap ${one(p)} has an accepted answer that is not one whole word`;
    case "WORDBANK_DISTRACTOR_NOT_WORD":
      return `word bank distractors are not whole words: ${list(p)}`;
    case "WORDBANK_FEW_DISTRACTORS":
      return `a word bank needs at least ${WORD_BANK_MIN_DISTRACTORS} distractors`;
    case "WORDBANK_DISTRACTOR_IS_ANSWER":
      return `word bank distractors equal an answer: ${list(p)}`;
    case "WORDBANK_DISTRACTOR_REPEAT":
      return "word bank distractors repeat";
    case "WORDBANK_ANSWER_VARIANT":
      return `word bank answers differ only in spelling or case: ${list(p)}`;
    case "MATCH_FEW_ROWS":
      return "matching needs at least two rows";
    case "MATCH_FEW_TARGETS":
      return "matching needs at least as many targets as rows";
    case "MATCH_ROW_NO_TARGET":
      return `row ${one(p)} has no valid target`;
    case "MATCH_ID_REPEAT":
      return "matching ids repeat";
    case "MATCH_ROW_EMPTY":
      return "a matching row is empty";
    case "MATCH_TARGET_EMPTY":
      return "a matching target is empty";
    case "MATCH_ROW_TEXT_REPEAT":
      return "matching row texts repeat";
    case "MATCH_TARGET_TEXT_REPEAT":
      return "matching target texts repeat";
    case "MATCH_KEY_UNKNOWN_ROW":
      return `key pairs unknown rows ${list(p)}`;
    case "SHORT_NO_ANSWER":
      return "short text needs accepted answers";
    case "SHORT_LENGTH":
      return `short text length must be 1 to ${SHORT_TEXT_MAX_CHARS} characters`;
    case "WRITING_RANGE":
      return "writing word range is not sensible (minWords at least 10 and maxWords above it; minWords or aboutWords alone: a whole number of at least 10)";
    case "WRITING_POINTS":
      return "writing needs content points";
    case "SPEAKING_ANSWER_TIME":
      return "speaking answer time must be 20 to 600 seconds";
    case "SPEAKING_THINK_TIME":
      return "speaking think time must be 0 to 300 seconds";
    case "SPEAKING_TAKES":
      return "speaking takes must be 1 to 3";
    case "SPEAKING_POINTS":
      return "speaking needs content points";
    case "SPEAKING_STEPS_COUNT":
      return `a speaking task has ${SPEAKING_STEPS_MIN} to ${SPEAKING_STEPS_MAX} sub-questions`;
    case "SPEAKING_STEP_TEXT":
      return `sub-question ${p.n ?? 0} needs a text of at least 3 characters`;
    case "SPEAKING_STEP_TIME":
      return `sub-question ${p.n ?? 0} answer time must be a whole number from ${SPEAKING_STEP_SECONDS.min} to ${SPEAKING_STEP_SECONDS.max} seconds`;
    case "SPEAKING_STEPS_SUM":
      return `the sub-questions' answer times must add up to the task's answer time (${p.detail ?? ""})`;
    case "FORM_GAP_CHOICES":
      return `form field ${one(p)} has choices; form fields are typed`;
    case "FORM_GAP_COUNT":
      return `a form has ${FORM_FIELDS.min} to ${FORM_FIELDS.max} fields`;
    case "STUDENT_POINTS_COUNT":
      return `at most ${STUDENT_POINTS_MAX} points for the student`;
    case "STUDENT_POINT_TEXT":
      return `point ${p.n ?? 0} for the student must be 1 to ${STUDENT_POINT_MAX_CHARS} characters`;
    case "DIALOG_TURNS_COUNT":
      return `a dialogue has ${DIALOG_TURNS.min} to ${DIALOG_TURNS.max} turns`;
    case "DIALOG_TURN_TIME":
      return `turn ${p.n ?? 0} answer time must be a whole number from ${DIALOG_TURN_SECONDS.min} to ${DIALOG_TURN_SECONDS.max} seconds`;
    case "DIALOG_TURNS_SUM":
      return `the turns' answer times must add up to the task's answer time (${p.detail ?? ""})`;
    case "DIALOG_KEY":
      return `the dialogue and its DIALOG key do not fit (${p.detail ?? ""})`;
    case "DIALOG_PARTNER":
      return `the dialogue partner needs a name of 1 to ${DIALOG_PARTNER_MAX_CHARS} characters`;
    case "DIALOG_LINE":
      return `a partner line of turn ${p.n ?? 0} must be ${DIALOG_LINE_CHARS.min} to ${DIALOG_LINE_CHARS.max} characters`;
    case "DIALOG_RULE":
      return `the alternative of turn ${p.n ?? 0} is not allowed (${p.detail ?? ""})`;
    case "DIALOG_WITH_STEPS":
      return "a dialogue has no sub-questions (steps)";
    case "DIALOG_TAKES":
      return "a dialogue has exactly one take";
  }
}

export function validateItem(item: ValidatableItem, opts: ItemCheckOptions = {}): string[] {
  return itemProblems(item, opts).map(problemText);
}
