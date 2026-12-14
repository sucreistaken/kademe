import { nextOpenTurn } from "./dialog-answer";
import { playsAllowed } from "./listening-plays";
import { buildCTestPool, buildWordBankPool, seedFromText } from "./ctest-pool";
import { FORM_SKILL_TAG, textGapKindOf, type ImageRef, type ItemAnswer, type ItemSnapshot, type Presentation, type Section, type ItemType, type StimulusImageRef } from "./types";
import { writingLengthFields } from "./writing-length";
import { candidateStimulusTitle } from "./teil/display-title";
import { liveDialogEligible, liveNextOpenMove } from "./teil/live-dialog";

/**
 * The only way an item reaches the student's browser.
 *
 * It is a whitelist, built field by field per item type, so a new column on
 * `items` (a key, a rubric, a difficulty) can never ride along by accident.
 * Keys, rubrics, difficulty, skill tags, item and stimulus ids, and the
 * listening transcript are never copied. The student's own draft answer is,
 * and so are a writing or speaking task's `studentPoints`, the one rubric
 * field written for the student.
 *
 * `candidateSafe` in `src/lib/candidate-safe.ts` still strips known internal
 * field names from every candidate response as a second line of defence.
 */

/**
 * A picture as the student's browser knows it: never a storage key, only an
 * opaque slot to ask the image route for ("o3k9x1" for an option or target,
 * "p0" for a task picture), its size and the alt text. A text's picture may
 * also name the card of the text it is drawn in (`card`, its heading line).
 */
export type CandidateImage = { slot: string; w: number; h: number; alt: string; card?: string };

export type CandidateContent =
  | {
      kind: "CHOICE";
      multiple: boolean;
      options: Array<{ id: string; text: string; image?: CandidateImage }>;
      /** Multiple choice: exactly this many boxes are to be ticked ("Kreuzen Sie 4 Antworten an"). */
      pick?: number;
    }
  | { kind: "TFNG"; statements: Array<{ id: string; text: string }>; twoWay?: boolean; wording?: "JA_NEIN" }
  | {
      kind: "GAP";
      gaps: Array<{ id: string; choices: string[] | null }>;
      /** C-test: each input continues the word stem right before it. */
      attached?: true;
      /** MC cloze: every gap is an empty slot answered from its four choices in a side panel. */
      cloze?: true;
      /** Open cloze: running text with one typed word per gap, no side panel and no pool. */
      open?: true;
      /**
       * C-test (with `attached`): shuffled word parts to place, the missing parts plus decoys.
       * Word bank (without `attached`): shuffled whole words, the answers plus distractors.
       * Never says which fits where.
       */
      pool?: string[];
      /** A form (Teil format FORM): each prompt line with a marker is a labelled field row, see formLayout. */
      layout?: "FORM";
    }
  | {
      kind: "MATCHING";
      left: Array<{ id: string; text: string }>;
      right: Array<{ id: string; text: string; image?: CandidateImage }>;
    }
  | { kind: "SHORT_TEXT"; maxChars: number }
  /** Length as the task gives it (writing-length.ts): a range, `minWords` alone, `aboutWords` alone or none. */
  | { kind: "WRITING"; minWords?: number; maxWords?: number; aboutWords?: number; studentPoints?: string[]; images?: CandidateImage[] }
  | {
      kind: "SPEAKING";
      thinkSeconds: number;
      answerSeconds: number;
      maxTakes: number;
      studentPoints?: string[];
      images?: CandidateImage[];
      /** Sub-questions of one recording (Teil exams, plan D12), each with its own answer time; they add up to `answerSeconds`. */
      steps?: Array<{ text: string; answerSeconds: number }>;
      /**
       * A dialogue with a scripted partner (plan 2026-12-04 step 6, D1): the partner's name, each turn's answer time and
       * the first turn not closed yet (`next`, null when every turn is). Nothing of the script: no line, rule, voice,
       * audio key or decision.
       */
      dialog?: CandidateDialog;
    };

/**
 * What the candidate may know of a dialogue (P3.1). `live`: the partner reacts to the answers (spec 2026-12-11); then
 * `next` counts moves (a step may have two), and the steps are `turns`.
 */
export type CandidateDialog = { partner: string; turns: Array<{ answerSeconds: number }>; next: number | null; live?: boolean };

/** `images`: the pictures of the text (signs, notices, charts), in reading order, slots "s0", "s1", ... */
export type CandidateStimulus =
  | { kind: "READING"; title: string; text: string; images?: CandidateImage[] }
  | { kind: "LISTENING"; title: string; durationMs: number | null; playsLeft: number; maxPlays: number; images?: CandidateImage[] };

/**
 * The part of a Teil exam an item belongs to: the part id ("L2"), its German label ("Lesen 2") and the set's German
 * title and instruction. Never the set's id, key or source.
 */
export type CandidatePart = { id: string; label: string; title: string; instruction: string; level?: string };

export type CandidateItem = {
  sequence: number;
  section: Section;
  type: ItemType;
  prompt: string;
  content: CandidateContent;
  stimulus: CandidateStimulus | null;
  /** The student's own saved draft, so a reload shows what they typed. */
  answer: ItemAnswer | null;
  /** Speaking: recordings already made for this task. */
  takesUsed?: number;
  /** A Teil exam's item: its part. Absent on every other exam. */
  part?: CandidatePart;
};

/**
 * The letter a matching target names itself by: "Anzeige A", "Abschnitt C", "B: Tobias Hahn", also with the writer's
 * name after it ("Äußerung B (Ravi, Genf)"). Without that last form such a column got A, B, C by position, so with the
 * worked example's text "a" left out every letter pointed at the next text (B2 Lesen 2, found 2026-12-15).
 */
function ownLetter(text: string): { letter: string; label: string } | null {
  const t = text.trim();
  const prefixed = t.match(/^([A-Z])\s*[:)]\s+(\S[\s\S]*)$/u);
  if (prefixed) return { letter: prefixed[1], label: prefixed[2] };
  const suffixed = t.match(/^(?:\p{L}+\s+)?([A-Z])(?:\s*\([^()]*\))?$/u);
  if (suffixed) return { letter: suffixed[1], label: t };
  return null;
}

/** The letter a matching target names itself by ("Bild A" gives "A"), or null when it names none. */
export const targetLetter = (text: string): string | null => ownLetter(text)?.letter ?? null;

/**
 * The number a picture target names itself by ("Bild 3"). The school's own picture targets are lettered (the bank
 * rule MATCH_IMAGE_NOT_LETTERED); an official task that numbers its pictures keeps the numbers (it waives the rule),
 * and they are shown as printed. Text targets never name themselves by a number: "Person 1" stays a plain target.
 */
function ownPictureNumber(x: { text: string; image?: unknown }): { letter: string; label: string } | null {
  if (!x.image) return null;
  const t = x.text.trim();
  const m = t.match(/^(?:\p{L}+\s+)?(\d{1,2})$/u);
  return m ? { letter: m[1], label: t } : null;
}

/**
 * A lowercase letter as the publisher books print their adverts ("Anzeige a", a lone "a", "x: keine Lösung"), kept as
 * printed so it matches the card in the text. Only for the order and badges of a matching column; the bank's picture
 * rule (`targetLetter`) still asks for a capital.
 */
function ownLowerLetter(text: string): { letter: string; label: string } | null {
  const t = text.trim();
  const prefixed = t.match(/^([a-z])\s*:\s+(\S[\s\S]*)$/u);
  if (prefixed) return { letter: prefixed[1], label: prefixed[2] };
  const suffixed = t.match(/^(?:\p{L}+\s+)?([a-z])(?:\s*\([^()]*\))?$/u);
  return suffixed ? { letter: suffixed[1], label: t } : null;
}

export type LetteredTarget<T> = T & { badge: string; label: string };

/**
 * A matching column whose targets carry their own letters (Anzeige A to H,
 * "B: Tobias Hahn"), or whose pictures carry their own numbers (Bild 1 to 6),
 * in that order, or null for any other column.
 *
 * The reading text refers to such targets by their letter, so they are shown
 * in that order instead of shuffled: the letter is visible anyway, so the
 * order gives nothing away. At most one target without a letter is allowed
 * ("Keine Anzeige passt"); it goes last with the badge 0, as in the Goethe
 * format.
 */
export function letteredTargets<T extends { text: string; image?: unknown }>(xs: T[]): Array<LetteredTarget<T>> | null {
  const own = xs.map((x) => ownLetter(x.text) ?? ownLowerLetter(x.text) ?? ownPictureNumber(x));
  const letters = own.flatMap((o) => (o ? [o.letter] : []));
  if (letters.length < 2 || xs.length - letters.length > 1 || new Set(letters).size !== letters.length) return null;
  const withLetter = xs
    .flatMap((x, i) => {
      const o = own[i];
      return o ? [{ ...x, badge: o.letter, label: o.label }] : [];
    })
    .sort((a, b) => a.badge.localeCompare(b.badge, "en", { numeric: true }));
  const rest = xs.filter((_, i) => !own[i]).map((x) => ({ ...x, badge: "0", label: x.text.trim() }));
  return [...withLetter, ...rest];
}

/** The right column as the student sees it: its own letters (or picture numbers), or A, B, C by position. */
export function matchingTargets<T extends { text: string; image?: unknown }>(xs: T[]): Array<LetteredTarget<T>> {
  return (
    letteredTargets(xs) ??
    xs.map((x, i) => ({ ...x, badge: i < 26 ? String.fromCharCode(65 + i) : String(i + 1), label: x.text }))
  );
}

/** Drop-down choices in their presented order; indexes the order does not name are appended. */
function orderedChoices(choices: string[], order: number[] | undefined): string[] {
  if (!order) return [...choices];
  const seen = new Set<number>();
  const out: string[] = [];
  for (const i of order) {
    if (!Number.isInteger(i) || i < 0 || i >= choices.length || seen.has(i)) continue;
    seen.add(i);
    out.push(choices[i]);
  }
  choices.forEach((c, i) => {
    if (!seen.has(i)) out.push(c);
  });
  return out;
}

function ordered<T extends { id: string }>(xs: T[], order: string[] | undefined): T[] {
  if (!order) return xs;
  const byId = new Map(xs.map((x) => [x.id, x]));
  const out = order.map((id) => byId.get(id)).filter((x): x is T => !!x);
  // Anything the order does not name (should not happen) is appended, never dropped.
  for (const x of xs) if (!order.includes(x.id)) out.push(x);
  return out;
}

/**
 * Writing and speaking: the rubric's `studentPoints` and nothing else from the
 * rubric (its content points can hold answers and grader notes). Copied as
 * plain strings, and only when there is at least one.
 */
function studentPointsOf(snapshot: ItemSnapshot): { studentPoints: string[] } | Record<string, never> {
  if (snapshot.type !== "WRITING_PROMPT" && snapshot.type !== "SPEAKING_PROMPT") return {};
  const points = (snapshot.rubric?.studentPoints ?? []).filter((p): p is string => typeof p === "string" && p.trim() !== "").map((p) => p.trim());
  return points.length ? { studentPoints: points } : {};
}

/** The slot of a task picture: its position in the task's `images`. */
export const taskImageSlot = (index: number) => `p${index}`;

/** The slot of a stimulus picture: its position in the stimulus's `images`. Never an alias ("o...") or a task slot. */
export const stimulusImageSlot = (index: number) => `s${index}`;

const STIMULUS_SLOT = /^s(\d{1,3})$/;

/*
 * The German name of a Teil part ("L2" -> "Lesen 2"). The same words as `teilPartLabel` (teil/labels.ts), written
 * here because that module reads the whole Teil template, and this file is also bundled for the browser
 * (safe.teil.test.ts pins the two together for every template part).
 */
const TEIL_PART_MODULE: Record<string, string> = { L: "Lesen", H: "Hören", SB: "Sprachbausteine", W: "Schreiben", S: "Sprechen" };

/** "L2" -> "Lesen 2", "SB1" -> "Sprachbausteine 1"; anything else comes back unchanged. */
export function teilPartLabelOf(partId: string): string {
  const m = /^(SB|L|H|W|S)(\d+)$/.exec(partId);
  return m ? `${TEIL_PART_MODULE[m[1]]} ${m[2]}` : partId;
}

/*
 * A Teil placement item (`candidateLabel` set, plan 2026-12-04 placement T4): the candidate sees "Teil 1", "Teil 2"
 * and the set's instruction; the part id, the official part name and the set's title (which can name the level or the
 * part) stay out of the payload.
 */
const partOf = (snapshot: ItemSnapshot): { part: CandidatePart } | Record<string, never> => {
  const teil = snapshot.teil;
  if (!teil) return {};
  if (teil.candidateLabel) return { part: { id: teil.candidateLabel, label: teil.candidateLabel, title: "", instruction: teil.instruction } };
  // The set's title names the source book's part ("Lesen Teil 3: ..."), so it stays out of the payload like the placement view.
  const base = { id: teil.part, label: teilPartLabelOf(teil.part), title: "", instruction: teil.instruction };
  // A dialogue part also names its level (never in a placement exam, which returned above): the Redemittel card keys on it.
  return { part: teil.format === "DIALOG" ? { ...base, level: teil.level ?? snapshot.level } : base };
};

/** The student's view of a picture: the slot instead of the key. Nothing else of the reference is copied. */
const candidateImage = (image: ImageRef | undefined, slot: string): { image: CandidateImage } | Record<string, never> =>
  image ? { image: { slot, w: image.w, h: image.h, alt: image.alt } } : {};

const taskImages = (images: ImageRef[] | undefined): { images: CandidateImage[] } | Record<string, never> =>
  images?.length ? { images: images.map((im, i) => ({ slot: taskImageSlot(i), w: im.w, h: im.h, alt: im.alt })) } : {};

/** A text's pictures; `card` (the heading line of the card a picture is drawn in) is presentation and goes along. */
const stimulusImages = (images: StimulusImageRef[] | undefined): { images: CandidateImage[] } | Record<string, never> =>
  images?.length
    ? { images: images.map((im, i) => ({ slot: stimulusImageSlot(i), w: im.w, h: im.h, alt: im.alt, ...(typeof im.card === "string" && im.card ? { card: im.card } : {}) })) }
    : {};

/** Speaking sub-questions, copied field by field (text and answer time only). */
const speakingSteps = (steps: Array<{ text: string; answerSeconds: number }> | undefined) =>
  steps?.length ? { steps: steps.map((st) => ({ text: st.text, answerSeconds: st.answerSeconds })) } : {};

/**
 * A dialogue, copied field by field: the partner's name and each turn's answer time from the content, and the open turn
 * from the stored answer. The answer's turns themselves (decisions, recordings, typed text) never leave the server.
 */
const candidateDialog = (dialog: { partner: string; turns: Array<{ answerSeconds: number }> } | undefined, answer: ItemAnswer | null, live: boolean) =>
  dialog
    ? {
        dialog: {
          partner: dialog.partner,
          turns: dialog.turns.map((t) => ({ answerSeconds: t.answerSeconds })),
          next: live ? liveNextOpenMove(answer, dialog.turns.length) : nextOpenTurn(answer, dialog.turns.length),
          ...(live ? { live: true } : {}),
        },
      }
    : {};

/**
 * A dialogue runs with the live partner: its stored mode, else (not started) whether it would start live now. Read on
 * the server only (the flag is a server environment variable).
 */
const dialogLive = (snapshot: ItemSnapshot, answer: ItemAnswer | null): boolean => {
  if (answer?.dialogLive) return answer.dialogLive.on;
  if (answer?.turns?.[0]?.partner) return false;
  return typeof process !== "undefined" && !!process.env && liveDialogEligible(snapshot, process.env);
};

const pickAnswer = (a: ItemAnswer | null, al: (id: string) => string): ItemAnswer | null =>
  a
    ? {
        ...(a.choiceIds ? { choiceIds: a.choiceIds.map(al) } : {}),
        ...(a.gaps ? { gaps: { ...a.gaps } } : {}),
        ...(a.matches ? { matches: Object.fromEntries(Object.entries(a.matches).map(([k, v]) => [k, al(v)])) } : {}),
        ...(a.tfng ? { tfng: { ...a.tfng } } : {}),
        ...(a.text !== undefined ? { text: a.text } : {}),
        ...(a.usedTextAlternative ? { usedTextAlternative: true } : {}),
      }
    : null;

export function toCandidateItem(
  snapshot: ItemSnapshot,
  presentation: Presentation,
  answer: ItemAnswer | null,
  sequence: number,
  extras: { maxPlays: number; playsUsed?: number; takesUsed?: number },
): CandidateItem {
  const c = snapshot.content;
  const al = (id: string) => presentation.alias?.[id] ?? id;
  let content: CandidateContent;
  switch (c.kind) {
    case "CHOICE":
      content = {
        kind: "CHOICE",
        multiple: snapshot.type === "MULTI_CHOICE",
        options: ordered(c.options, presentation.order).map((o) => ({ id: al(o.id), text: o.text, ...candidateImage(o.image, al(o.id)) })),
        ...(snapshot.type === "MULTI_CHOICE" && c.pick !== undefined ? { pick: c.pick } : {}),
      };
      break;
    case "TFNG":
      content = {
        kind: "TFNG",
        statements: c.statements.map((s) => ({ id: s.id, text: s.text })),
        ...(c.twoWay ? { twoWay: true } : {}),
        ...(c.wording === "JA_NEIN" ? { wording: "JA_NEIN" as const } : {}),
      };
      break;
    case "GAP": {
      const kind = textGapKindOf(snapshot);
      const gapIds = c.gaps.map((g) => g.id);
      const seed = presentation.poolSeed ?? seedFromText(snapshot.prompt);
      content = {
        kind: "GAP",
        gaps: c.gaps.map((g) => ({
          id: g.id,
          choices: g.choices ? orderedChoices(g.choices, presentation.choiceOrder?.[g.id]) : null,
        })),
        // Only the rendering hints leave the server, never the skill tag itself.
        ...(snapshot.skillTag === FORM_SKILL_TAG ? { layout: "FORM" as const } : {}),
        ...(kind === "CTEST" ? { attached: true as const } : {}),
        ...(kind === "CLOZE" ? { cloze: true as const } : {}),
        ...(kind === "OPEN" ? { open: true as const } : {}),
        ...(kind === "CTEST" && snapshot.key.kind === "GAP"
          ? { pool: buildCTestPool(gapIds, snapshot.key.answers, seed, snapshot.key.distractors) }
          : {}),
        ...(kind === "WORDBANK" && snapshot.key.kind === "GAP"
          ? { pool: buildWordBankPool(gapIds, snapshot.key.answers, seed, snapshot.key.distractors) }
          : {}),
      };
      break;
    }
    case "MATCHING":
      content = {
        kind: "MATCHING",
        left: c.left.map((l) => ({ id: l.id, text: l.text })),
        // Lettered targets are shown in letter order even where an older
        // presentation stored a shuffle for them.
        right: ordered(c.right, letteredTargets(c.right)?.map((r) => r.id) ?? presentation.order).map((r) => ({
          id: al(r.id),
          text: r.text,
          ...candidateImage(r.image, al(r.id)),
        })),
      };
      break;
    case "SHORT_TEXT":
      content = { kind: "SHORT_TEXT", maxChars: c.maxChars };
      break;
    case "WRITING":
      content = { kind: "WRITING", ...writingLengthFields(c), ...studentPointsOf(snapshot), ...taskImages(c.images) };
      break;
    case "SPEAKING":
      content = {
        kind: "SPEAKING",
        thinkSeconds: c.thinkSeconds,
        answerSeconds: c.answerSeconds,
        maxTakes: c.maxTakes,
        ...studentPointsOf(snapshot),
        ...taskImages(c.images),
        ...speakingSteps(c.steps),
        ...candidateDialog(c.dialog, answer, !!c.dialog && dialogLive(snapshot, answer)),
      };
      break;
  }

  // A Teil item shows its text's title without the source book's own part label (the exam names the part itself).
  const stimulusTitle = snapshot.stimulus ? (snapshot.teil ? candidateStimulusTitle(snapshot.stimulus.title) : snapshot.stimulus.title) : "";
  let stimulus: CandidateStimulus | null = null;
  if (snapshot.stimulus?.section === "READING") {
    stimulus = { kind: "READING", title: stimulusTitle, text: snapshot.stimulus.body, ...stimulusImages(snapshot.stimulus.images) };
  } else if (snapshot.stimulus?.section === "LISTENING") {
    // maxPlays 0 marks a practice item with no play limit to show; keep it 0.
    const allowed = extras.maxPlays <= 0 ? 0 : playsAllowed(extras.maxPlays, snapshot.stimulus.maxPlays);
    stimulus = {
      kind: "LISTENING",
      title: stimulusTitle,
      durationMs: snapshot.stimulus.audioDurationMs,
      playsLeft: Math.max(0, allowed - (extras.playsUsed ?? 0)),
      maxPlays: allowed,
      ...stimulusImages(snapshot.stimulus.images),
    };
  }

  return {
    sequence,
    section: snapshot.section,
    type: snapshot.type,
    prompt: snapshot.prompt,
    content,
    stimulus,
    answer: pickAnswer(answer, al),
    ...(extras.takesUsed !== undefined ? { takesUsed: extras.takesUsed } : {}),
    ...partOf(snapshot),
  };
}

/**
 * Fixed once, when the item is first served. Options, matching targets and
 * the choices of a drop-down or cloze gap are shuffled so the key's position says
 * nothing; statements and gaps keep their order because they follow the text,
 * and matching targets that carry their own letter keep letter order (see
 * `letteredTargets`).
 */
export function makePresentation(snapshot: ItemSnapshot, rng: () => number): Presentation {
  const shuffle = <T>(xs: T[]): T[] => {
    const a = [...xs];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  const c = snapshot.content;
  const aliasFor = (ids: string[]) => {
    const used = new Set<string>();
    const out: Record<string, string> = {};
    for (const id of ids) {
      let a = "";
      do a = `o${Math.floor(rng() * 36 ** 5).toString(36).padStart(5, "0")}`;
      while (used.has(a));
      used.add(a);
      out[id] = a;
    }
    return out;
  };
  if (c.kind === "CHOICE") {
    const ids = c.options.map((o) => o.id);
    return { order: shuffle(ids), alias: aliasFor(ids) };
  }
  if (c.kind === "MATCHING") {
    const ids = c.right.map((r) => r.id);
    return { order: letteredTargets(c.right)?.map((r) => r.id) ?? shuffle(ids), alias: aliasFor(ids) };
  }
  if (c.kind === "GAP") {
    const choiceOrder: Record<string, number[]> = {};
    for (const g of c.gaps) {
      if (g.choices && g.choices.length > 1) choiceOrder[g.id] = shuffle(g.choices.map((_, i) => i));
    }
    const kind = textGapKindOf(snapshot);
    return {
      ...(Object.keys(choiceOrder).length ? { choiceOrder } : {}),
      ...(kind === "CTEST" || kind === "WORDBANK" ? { poolSeed: Math.floor(rng() * 2 ** 31) } : {}),
    };
  }
  return {};
}

/** Turns the student's aliased ids back into the bank's own. Unknown ids are dropped. */
export function unalias(presentation: Presentation, id: string): string | null {
  if (!presentation.alias) return id;
  for (const [orig, a] of Object.entries(presentation.alias)) if (a === id) return orig;
  return null;
}

/**
 * Which picture of a snapshot a slot names, or null. Option and target slots
 * are the presentation's aliases (the ids the student already sees), task
 * slots are "p0", "p1", ..., the pictures of the item's text "s0", "s1", ...
 * Used by the image route; the key never leaves it.
 */
export function imageForSlot(snapshot: ItemSnapshot, presentation: Presentation, slot: string): ImageRef | null {
  const fromText = STIMULUS_SLOT.exec(slot);
  if (fromText) return snapshot.stimulus?.images?.[Number(fromText[1])] ?? null;
  const c = snapshot.content;
  if (c.kind === "CHOICE" || c.kind === "MATCHING") {
    const list: Array<{ id: string; image?: ImageRef }> = c.kind === "CHOICE" ? c.options : c.right;
    const orig = unalias(presentation, slot);
    if (orig === null) return null;
    return list.find((x) => x.id === orig)?.image ?? null;
  }
  if (c.kind === "WRITING" || c.kind === "SPEAKING") {
    const m = /^p(\d+)$/.exec(slot);
    if (!m) return null;
    return c.images?.[Number(m[1])] ?? null;
  }
  return null;
}
