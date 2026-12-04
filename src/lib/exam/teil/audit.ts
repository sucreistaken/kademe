/**
 * Audit of the school's own bank against the Teil template (spec 2026-12-04, "Existing bank"): which existing
 * stimuli and items can be tagged into a SCHOOL Teil set, for which level, part and format, or why not.
 *
 * Pure: the caller loads the rows and writes the sets. Tagging changes nothing about an item but its set id and
 * order; the old engines keep drawing it (src/db/bank-pool.ts lets SCHOOL sets through).
 *
 * Rules, in the words a teacher would check them by:
 * - A set is one format of one part, bound by the template in every field (units, word range, plays, clip
 *   seconds); every proposal passes `checkTeilSet` with source SCHOOL.
 * - A piece is one stimulus with its items of one format, or one item without a stimulus (a grammar text, a
 *   writing or speaking task). A set joins whole pieces: one, two for a part made of two texts or recordings, or up
 *   to the unit count for a part made of short single-question signs or clips (ROW_PARTS, MAX_PIECES). A
 *   stimulus serves one set.
 * - Pieces are taken in a stable order (bank rows by seed key, then course forms in form and question order) and
 *   joined first-fit: a piece goes into the first open set it completes or fits, never past the unit count or the
 *   part's total word range.
 * - A piece with more questions than the part needs serves its first questions in their order when every
 *   question is one unit (choice and short-answer items); a question is never cut (a true/false item's
 *   statements, a matching item's rows and a text's gaps stay whole). The cut questions stay in the bank.
 * - A text or clip shorter than every part of its format at its level that has a length moves one level down, where
 *   it joins after that level's own pieces. Never more than one level, never up: a C1 text is not an A2 text.
 * - The part's task, beyond its format: picture matching only where the part matches pictures (A2 H2); no "which
 *   text says ..." questions and no collections of adverts or notices in the detailed-reading parts (L3); speaking
 *   only the monologue part's own task (SPEAKING_TASKS); a form to fill in waits for A1 W1 (FORM).
 * - Not tagged: C2 (no Teil parts), single-sentence grammar, formats the template has no part for (four-option
 *   choice, C-test, open gaps, note-taking gaps), items that are not approved.
 */
import type { Cefr, ItemContent, ItemKey, ItemType, Section } from "../types";
import { checkTeilSet, labelledTexts, wordCount, type CheckableSet, type TeilIssueCode } from "./check";
import { teilFormatOf, teilUnits } from "./format";
import { teilParts } from "./template";
import { TEIL_LEVELS, type TeilFormat, type TeilLevel, type TeilPart, type TeilSkill } from "./types";

/** Keys of the sets this audit writes start with this, so a second run recognises its own sets. */
export const AUDIT_KEY_PREFIX = "school/audit/";

export type AuditStimulus = {
  id: string;
  section: Section;
  level: Cefr;
  title: string;
  body: string;
  maxPlays: number | null;
  /** Length of the recording, null when unknown. */
  seconds: number | null;
  hasRecording: boolean;
  hasScript: boolean;
  courseForm: string | null;
  seedKey: string | null;
};

export type AuditItem = {
  id: string;
  section: Section;
  level: Cefr;
  type: ItemType;
  skillTag: string;
  prompt: string;
  content: ItemContent;
  key: ItemKey;
  stimulusId: string | null;
  orderInStimulus: number;
  courseForm: string | null;
  courseOrder: number | null;
  status: string;
  seedKey: string | null;
};

export type AuditInput = { items: AuditItem[]; stimuli: AuditStimulus[] };

export type AuditReason =
  | "C2_NOT_IN_TEIL"
  | "NOT_APPROVED"
  | "SINGLE_SENTENCE_GRAMMAR"
  | "FORMAT_MC4"
  | "FORMAT_CTEST"
  | "FORMAT_OPEN_GAP"
  | "FORMAT_NOTE_GAP"
  | "FORMAT_OTHER"
  | "FORMAT_NOT_AT_LEVEL"
  | "FORMAT_NOT_BUILT"
  | "TASK_TYPE"
  | "UNITS"
  | "WORDS"
  | "PLAYS"
  | "CLIP_SECONDS"
  | "CLIP_LENGTH_UNKNOWN"
  | "NO_AUDIO_SOURCE"
  | "NO_PARTNER"
  | "REMAINDER"
  | "OVER_PART_COUNT"
  | "STIMULUS_IN_OTHER_SET"
  | "CHECK_FAILED"
  | "FITS"
  | "FITS_MOVED";

export type ProposedSet = {
  key: string;
  level: TeilLevel;
  part: string;
  format: TeilFormat;
  /** The current levels of the rows in the set; a moved set comes from the level above. */
  fromLevels: Cefr[];
  moved: boolean;
  /** Where the rows come from: "bank", or "course <form>" for Halil Bey's course-test forms. */
  origins: string[];
  title: string;
  /** In serving order; `order` is the teil_order to write. */
  stimuli: Array<{ id: string; order: number }>;
  items: Array<{ id: string; order: number }>;
  units: number;
  /** Words of the set's texts (stimuli, or the prompts of text items). */
  words: number;
};

export type ItemVerdict = {
  itemId: string;
  stimulusId: string | null;
  verdict: "TAG" | "MOVE" | "LEAVE";
  reason: AuditReason;
  detail: string;
  setKey: string | null;
  /** Where the item goes, or for LEAVE the part it came closest to (null when there is none). */
  toLevel: TeilLevel | null;
  toPart: string | null;
  toFormat: TeilFormat | null;
  format: TeilFormat | null;
  units: number;
  /** Words of the item's text: its stimulus, or its own prompt when it has none. */
  words: number;
};

export type AuditPlan = { sets: ProposedSet[]; verdicts: ItemVerdict[] };

/**
 * Parts that are a row of short signs or clips with one question each (template input spec, official shape): a
 * set joins as many one-question pieces as the part has units.
 */
export const ROW_PARTS: ReadonlySet<string> = new Set(["A1 L1", "A1 H1", "A1 H3", "A2 H1", "B1 H1"]);

/**
 * How many pieces one school set of any other part may join. Parts not listed take one piece: one text, one
 * matching task, one writing or speaking task. Two: the part has two texts or recordings (template input spec).
 */
export const MAX_PIECES: Readonly<Record<string, number>> = {
  "A1 L3": 2,
  "A1 H2": 2,
  "A1 SB1": 2,
  "A1 SB2": 2,
  "A2 L3": 2,
  "A2 H2": 2,
  "A2 H3": 2,
  "A2 SB1": 2,
  "A2 SB2": 2,
  "B1 L3": 2,
  "B1 H2": 2,
  "B1 H3": 2,
  "B1 SB1": 2,
  "B1 SB2": 2,
  "B2 L3": 2,
  "B2 H2": 2,
  "B2 H3": 2,
  "C1 H2": 2,
  "C1 H3": 2,
  "C1 SB1": 2,
};

/**
 * The speaking tasks (skill tags) a monologue part takes, read from the part's input spec and sources: an
 * introduction for the personal questions, a picture for A1 S2 and the ÖSD-style B2 S2, a narration for A2 S2, a
 * presentation for B1 S2, B2 S2 and C1 S3. Every other speaking task is a dialogue (not built yet) or has no part.
 */
export const SPEAKING_TASKS: Readonly<Record<string, readonly string[]>> = {
  "A1 S1": ["speaking.introduction"],
  "A1 S2": ["speaking.picture"],
  "A2 S1": ["speaking.introduction"],
  "A2 S2": ["speaking.monologue"],
  "B1 S1": ["speaking.introduction"],
  "B1 S2": ["speaking.presentation", "speaking.slidetalk"],
  "B2 S2": ["speaking.presentation", "speaking.picture"],
  "C1 S3": ["speaking.presentation", "speaking.handout"],
};

/** Matching to pictures is the task of this part only; Teil reading has no picture matching (A1 L1 correction). */
const PICTURE_MATCHING_PARTS = new Set(["A2 H2"]);

/**
 * Detailed reading of whole texts (two texts, or C1's three tasks): a collection of labelled short texts (adverts,
 * notices) is selective-reading material for the matching parts, and a question whose options only name a text or a
 * picture ("Text A", "Text C") asks where something stands, not what a text says.
 */
const DETAIL_READING_PART = "L3";

/** A body made of three or more labelled short texts (`labelledTexts`): adverts, notices, short news, signs. */
export function isLabelledCollection(body: string): boolean {
  return new Set(labelledTexts(body).map((t) => t.label)).size >= 3;
}

/** Word counts of the texts of a body: each labelled text, or the whole body as one text. */
function textLengths(body: string): number[] {
  const texts = labelledTexts(body);
  return texts.length ? texts.map((t) => wordCount(t.text)) : [wordCount(body)];
}

/** A choice item whose options are only labels ("Text A", "Anzeige B", "Bild C", "Text 2"). */
const optionsAreLabels = (c: ItemContent): boolean =>
  c.kind === "CHOICE" && c.options.length > 0 && c.options.every((o) => /^\p{L}+\s+[A-H1-9]$/u.test(o.text.trim()));

const FORM_FILLING_TAG = "writing.form";

const SKILL_OF: Record<Section, TeilSkill> = { READING: "L", LISTENING: "H", GRAMMAR: "SB", WRITING: "W", SPEAKING: "S" };

const TEXT_GAP_TAGS = new Set(["grammar.cloze", "grammar.wordbank"]);

type Piece = {
  id: string;
  level: TeilLevel;
  section: Section;
  format: TeilFormat;
  stimulus: AuditStimulus | null;
  items: AuditItem[];
  units: number;
  words: number;
  sortKey: string;
};

type Problem = { code: AuditReason; message: string };

/** `distance`: how far the piece's length or word range is from the part's (0 when it is inside), to name the nearest part. */
type Attempt = { level: TeilLevel; part: TeilPart; format: TeilFormat; problems: Problem[]; distance: number; moved: boolean };

const outside = (n: number, r: { min: number; max: number }) => (n < r.min ? r.min - n : n > r.max ? n - r.max : 0);

const partKey = (p: { level: string; id: string }) => `${p.level} ${p.id}`;

const pad = (n: number) => String(n).padStart(4, "0");

/** Code-point order: the same on every machine, unlike localeCompare. */
const cmp = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** Why an item has no Teil format, or null when it has one. */
function formatlessReason(item: AuditItem): Problem | null {
  const format = teilFormatOf(item);
  if (format !== null) {
    // A grammar item with a Teil format is still a single sentence unless it is a gap text.
    if (item.section === "GRAMMAR" && !(item.type === "GAP_FILL" && TEXT_GAP_TAGS.has(item.skillTag))) {
      return { code: "SINGLE_SENTENCE_GRAMMAR", message: "a single grammar sentence; Teil exams serve grammar only as texts (SB1/SB2)" };
    }
    // MC4 is a format only for official sets kept unserved; no part takes it.
    if (format === "MC4") return { code: "FORMAT_MC4", message: "four options; Teil choice items have three (MC3)" };
    return null;
  }
  const c = item.content;
  if (item.section === "GRAMMAR") {
    if (item.skillTag === "grammar.ctest") return { code: "FORMAT_CTEST", message: "a C-test; the template has no C-test part" };
    if (item.skillTag === "grammar.open") return { code: "FORMAT_OPEN_GAP", message: "an open cloze (typed gaps); the template has no open-gap part" };
    if (item.type === "GAP_FILL" && TEXT_GAP_TAGS.has(item.skillTag) && c.kind === "GAP") {
      const counts = [...new Set(c.gaps.map((g) => g.choices?.length ?? 0))].join("/");
      return { code: "FORMAT_OTHER", message: `a cloze whose gaps have ${counts} choices; the template has three or four` };
    }
    return { code: "SINGLE_SENTENCE_GRAMMAR", message: "a single grammar sentence; Teil exams serve grammar only as texts (SB1/SB2)" };
  }
  if (item.type === "GAP_FILL") return { code: "FORMAT_NOTE_GAP", message: "typed gaps in a reading or listening text; the template has no such part" };
  return { code: "FORMAT_OTHER", message: `${item.type}${c.kind === "CHOICE" ? ` with ${c.options.length} options` : ""} has no Teil format` };
}

function itemOrder(a: AuditItem, b: AuditItem): number {
  return a.orderInStimulus - b.orderInStimulus || (a.courseOrder ?? 0) - (b.courseOrder ?? 0) || cmp(a.seedKey ?? a.id, b.seedKey ?? b.id) || cmp(a.id, b.id);
}

/** Bank rows first by seed key, then course forms by form and question order. */
function sortKeyOf(items: AuditItem[], stimulus: AuditStimulus | null): string {
  const first = items[0];
  const form = stimulus?.courseForm ?? first.courseForm;
  if (form !== null) return `1|${form}|${pad(Math.min(...items.map((i) => i.courseOrder ?? 0)))}|${first.id}`;
  return `0|${stimulus?.seedKey ?? first.seedKey ?? ""}|${stimulus?.id ?? first.id}`;
}

function toCheckStimulus(s: AuditStimulus): CheckableSet["stimuli"][number] {
  return { ref: s.id, body: s.body, maxPlays: s.maxPlays, hasRecording: s.hasRecording, hasScript: s.hasScript, seconds: s.seconds };
}

function toCheckItem(i: AuditItem): CheckableSet["items"][number] {
  return { type: i.type, skillTag: i.skillTag, content: i.content, key: i.key, stimulus: i.stimulusId };
}

function checkable(level: TeilLevel, part: string, format: TeilFormat, pieces: Piece[]): CheckableSet {
  return {
    level,
    part,
    format,
    source: "SCHOOL",
    stimuli: pieces.flatMap((p) => (p.stimulus ? [toCheckStimulus(p.stimulus)] : [])),
    items: pieces.flatMap((p) => p.items.map(toCheckItem)),
  };
}

const issueReason = (code: TeilIssueCode): AuditReason => {
  switch (code) {
    case "WORDS":
    case "PLAYS":
    case "CLIP_SECONDS":
    case "NO_AUDIO_SOURCE":
    case "UNITS":
    case "FORMAT_NOT_BUILT":
      return code;
    default:
      return "CHECK_FAILED";
  }
};

/** The piece as the part would serve it: its first questions when it has more one-unit questions than the part needs. */
function fitToCount(piece: Piece, units: number): { piece: Piece; cut: AuditItem[] } {
  if (piece.units <= units || piece.items.length <= 1) return { piece, cut: [] };
  if (!piece.items.every((i) => teilUnits(i) === 1)) return { piece, cut: [] };
  const kept = piece.items.slice(0, units);
  return { piece: { ...piece, items: kept, units }, cut: piece.items.slice(units) };
}

/**
 * What stops one piece from joining a set of this part and format, the set's own count and total aside. In the
 * order a reviewer reads them: the task, the count, then the template checker's fields.
 */
function pieceProblems(piece: Piece, part: TeilPart, format: TeilFormat, maxPieces: number, units: number): { problems: Problem[]; distance: number } {
  const key = partKey(part);
  const task: Problem[] = [];
  for (const item of piece.items) {
    const c = item.content;
    if (c.kind === "MATCHING" && c.right.some((r) => r.image) && !PICTURE_MATCHING_PARTS.has(key)) {
      task.push({ code: "TASK_TYPE", message: `matching to pictures; ${key} matches texts` });
    }
    if (item.type === "SPEAKING_PROMPT" && !(SPEAKING_TASKS[key] ?? []).includes(item.skillTag)) {
      task.push({ code: "TASK_TYPE", message: `${item.skillTag} is not the task of ${key} (${(SPEAKING_TASKS[key] ?? ["none"]).join(", ")})` });
    }
    if (item.type === "WRITING_PROMPT" && item.skillTag === FORM_FILLING_TAG) {
      task.push({ code: "FORMAT_NOT_BUILT", message: "a form to fill in: A1 W1 (FORM), which has no item type yet" });
    }
    if (part.id === DETAIL_READING_PART && item.section === "READING" && optionsAreLabels(c)) {
      task.push({ code: "TASK_TYPE", message: `asks which text says something (the options name texts); ${key} asks what one text says` });
    }
  }
  if (part.id === DETAIL_READING_PART && piece.section === "READING" && piece.stimulus && isLabelledCollection(piece.stimulus.body)) {
    task.push({ code: "TASK_TYPE", message: `a collection of labelled short texts (adverts, notices); ${key} reads whole texts` });
  }
  const unique = (list: Problem[]) => list.filter((p, i) => list.findIndex((q) => q.message === p.message) === i);

  const count: Problem[] = [];
  if (ROW_PARTS.has(key) && piece.units !== 1) count.push({ code: "UNITS", message: `${piece.units} questions on one text or clip; ${key} has one question per sign or clip` });
  else if (piece.units > units) count.push({ code: "UNITS", message: `${piece.units} units, the part needs ${units}` });
  else if (maxPieces === 1 && piece.units !== units) count.push({ code: "UNITS", message: `${piece.units} units, the part needs ${units} in one piece` });

  const fields: Problem[] = [];
  let distance = 0;
  const total = part.words?.per === "TOTAL" ? part.words : null;
  for (const issue of checkTeilSet(checkable(part.level, part.id, format, [piece]))) {
    if (issue.code === "UNITS") continue;
    if (issue.code === "WORDS" && total) continue;
    fields.push({ code: issueReason(issue.code), message: issue.message });
  }
  if (total && piece.words > total.max) fields.push({ code: "WORDS", message: `${piece.words} words, more than the part's ${total.min}-${total.max} in total` });
  if (total && piece.units === units && piece.words < total.min) {
    fields.push({ code: "WORDS", message: `${piece.words} words, the part needs ${total.min}-${total.max} in total` });
  }
  if (part.clipSeconds && piece.stimulus && piece.stimulus.seconds === null) {
    fields.push({ code: "CLIP_LENGTH_UNKNOWN", message: `the recording's length is not stored; the part needs ${part.clipSeconds.min}-${part.clipSeconds.max} s` });
  }
  if (part.words?.per === "ANSWER") {
    for (const item of piece.items) {
      if (item.content.kind === "WRITING") distance += Math.abs((item.content.minWords ?? 0) - part.words.min) + Math.abs((item.content.maxWords ?? 0) - part.words.max);
    }
  } else if (part.words?.per === "TEXT") {
    const range = part.words;
    distance += Math.max(...textLengths(piece.stimulus ? piece.stimulus.body : piece.items[0].prompt).map((n) => outside(n, range)));
  }
  else if (total && piece.units === units) distance += outside(piece.words, total);
  if (part.clipSeconds && piece.stimulus?.seconds != null) distance += outside(piece.stimulus.seconds, part.clipSeconds);

  return { problems: [...unique(task), ...count, ...fields], distance };
}

type Group = { pieces: Piece[]; units: number; words: number };

/**
 * First-fit in the given order: a piece joins the first open group it fits without passing the unit count, the
 * piece limit or the total word maximum, and completes a group only within the total word range.
 */
function formGroups(candidates: Piece[], units: number, maxPieces: number, total: { min: number; max: number } | null): { done: Group[]; open: Group[] } {
  const done: Group[] = [];
  const open: Group[] = [];
  for (const piece of candidates) {
    const fits = (g: Group) => {
      const u = g.units + piece.units;
      const w = g.words + piece.words;
      if (g.pieces.length + 1 > maxPieces || u > units) return false;
      if (total && w > total.max) return false;
      if (u === units && total && w < total.min) return false;
      return true;
    };
    let group = open.find(fits);
    if (!group) {
      group = { pieces: [], units: 0, words: 0 };
      if (!fits(group)) continue;
      open.push(group);
    }
    group.pieces.push(piece);
    group.units += piece.units;
    group.words += piece.words;
    if (group.units === units) {
      open.splice(open.indexOf(group), 1);
      done.push(group);
    }
  }
  return { done, open };
}

function setKey(level: TeilLevel, part: string, format: TeilFormat, first: AuditItem): string {
  const tail = (first.seedKey ?? first.id).toLowerCase().replace(/[^a-z0-9/-]+/g, "-");
  return `${AUDIT_KEY_PREFIX}${level.toLowerCase()}-${part.toLowerCase()}-${format.toLowerCase().replace(/_/g, "-")}/${tail}`;
}

const originOf = (p: Piece): string => {
  const form = p.stimulus?.courseForm ?? p.items[0].courseForm;
  return form === null ? "bank" : `course ${form}`;
};

function setTitle(level: TeilLevel, part: string, pieces: Piece[]): string {
  const titles = pieces.flatMap((p) => (p.stimulus ? [p.stimulus.title] : []));
  if (titles.length) return titles.join(" / ");
  return `${level} ${part}: ${pieces[0].items[0].skillTag} (${[...new Set(pieces.map(originOf))].join(", ")})`;
}

/** True when the piece is shorter than every own-level part of its format that has a length (words or seconds). */
function isShort(piece: Piece, level: TeilLevel): boolean {
  const skill = SKILL_OF[piece.section];
  const parts = teilParts(level, skill).filter((p) => p.components.some((c) => c.format === piece.format));
  const lengths = parts.flatMap((p) => {
    const out: boolean[] = [];
    if (p.words?.per === "TOTAL") out.push(piece.words < p.words.min);
    if (p.words?.per === "TEXT") out.push(Math.max(...textLengths(piece.stimulus ? piece.stimulus.body : piece.items[0].prompt)) < p.words.min);
    if (p.clipSeconds && piece.stimulus?.seconds != null) out.push(piece.stimulus.seconds < p.clipSeconds.min);
    return out;
  });
  return lengths.length > 0 && lengths.every(Boolean);
}

const LEVEL_BELOW: Partial<Record<TeilLevel, TeilLevel>> = { C1: "B2", B2: "B1", B1: "A2", A2: "A1" };

const HARD_PROBLEMS: ReadonlySet<AuditReason> = new Set(["TASK_TYPE", "FORMAT_NOT_BUILT", "UNITS"]);

export function planAudit(input: AuditInput): AuditPlan {
  const stimuli = new Map(input.stimuli.map((s) => [s.id, s]));
  const verdicts = new Map<string, ItemVerdict>();
  const wordsOf = (item: AuditItem) => {
    const s = item.stimulusId ? stimuli.get(item.stimulusId) : undefined;
    return wordCount(s ? s.body : item.prompt);
  };
  const leave = (item: AuditItem, reason: AuditReason, detail: string, closest?: { level: TeilLevel; part: string; format: TeilFormat } | null) => {
    verdicts.set(item.id, {
      itemId: item.id,
      stimulusId: item.stimulusId,
      verdict: "LEAVE",
      reason,
      detail,
      setKey: null,
      toLevel: closest?.level ?? null,
      toPart: closest?.part ?? null,
      toFormat: closest?.format ?? null,
      format: teilFormatOf(item),
      units: teilUnits(item),
      words: wordsOf(item),
    });
  };

  // Pieces: one per stimulus and format, one per item without a stimulus.
  const byStimulus = new Map<string, AuditItem[]>();
  const pieces: Piece[] = [];
  for (const item of input.items) {
    if (item.level === "C2") {
      leave(item, "C2_NOT_IN_TEIL", "C2 has no Teil parts (the Teil system covers A1-C1)");
      continue;
    }
    if (item.status !== "APPROVED") {
      leave(item, "NOT_APPROVED", `status ${item.status}`);
      continue;
    }
    if (item.stimulusId && !stimuli.has(item.stimulusId)) {
      leave(item, "CHECK_FAILED", "its stimulus is not among the audited rows");
      continue;
    }
    const why = formatlessReason(item);
    if (why) {
      leave(item, why.code, why.message);
      continue;
    }
    if (item.stimulusId) {
      const list = byStimulus.get(item.stimulusId) ?? [];
      list.push(item);
      byStimulus.set(item.stimulusId, list);
    } else {
      pieces.push(makePiece([item], null));
    }
  }
  for (const [stimulusId, items] of byStimulus) {
    const stimulus = stimuli.get(stimulusId)!;
    const formats = new Map<TeilFormat, AuditItem[]>();
    for (const item of items) {
      const f = teilFormatOf(item)!;
      formats.set(f, [...(formats.get(f) ?? []), item]);
    }
    for (const list of formats.values()) pieces.push(makePiece(list.sort(itemOrder), stimulus));
  }
  pieces.sort((a, b) => cmp(a.sortKey, b.sortKey) || cmp(a.id, b.id));

  function makePiece(items: AuditItem[], stimulus: AuditStimulus | null): Piece {
    const format = teilFormatOf(items[0])!;
    return {
      id: stimulus ? `${stimulus.id}:${format}` : items[0].id,
      level: items[0].level as TeilLevel,
      section: items[0].section,
      format,
      stimulus,
      items,
      units: items.reduce((n, i) => n + teilUnits(i), 0),
      words: wordCount(stimulus ? stimulus.body : items[0].prompt),
      sortKey: sortKeyOf(items, stimulus),
    };
  }

  const sets: ProposedSet[] = [];
  const placed = new Set<string>();
  const usedStimuli = new Set<string>();
  const attempts = new Map<string, Attempt[]>();
  const notedCuts = new Map<string, { item: AuditItem; attempt: Attempt }>();
  const leftover = new Map<string, Problem>();
  let carry: Piece[] = [];

  for (const level of [...TEIL_LEVELS].reverse()) {
    const own = pieces.filter((p) => p.level === level);
    const pool = [...own, ...carry];
    const moved = new Set(carry.map((p) => p.id));
    for (const part of teilParts(level)) {
      const key = partKey(part);
      for (const component of part.components) {
        const format = component.format;
        const units = component.units;
        const maxPieces = ROW_PARTS.has(key) ? units : (MAX_PIECES[key] ?? 1);
        const eligible: Piece[] = [];
        const cutsOf = new Map<string, AuditItem[]>();
        for (const piece of pool) {
          if (placed.has(piece.id) || piece.format !== format || SKILL_OF[piece.section] !== part.skill) continue;
          if (piece.stimulus && usedStimuli.has(piece.stimulus.id)) continue;
          const { piece: fitted, cut } = fitToCount(piece, units);
          const { problems, distance } = pieceProblems(fitted, part, format, maxPieces, units);
          const attempt: Attempt = { level, part, format, problems, distance, moved: moved.has(piece.id) };
          attempts.set(piece.id, [...(attempts.get(piece.id) ?? []), attempt]);
          if (problems.length === 0) {
            eligible.push(fitted);
            if (cut.length) cutsOf.set(piece.id, cut);
          }
        }
        const total = part.words?.per === "TOTAL" ? part.words : null;
        const { done, open } = formGroups(eligible, units, maxPieces, total);
        for (const group of done) {
          const issues = checkTeilSet(checkable(level, part.id, format, group.pieces));
          if (issues.length) {
            for (const p of group.pieces) leftover.set(p.id, { code: "CHECK_FAILED", message: issues.map((i) => `${i.code}: ${i.message}`).join("; ") });
            continue;
          }
          const groupItems = group.pieces.flatMap((p) => p.items);
          const isMoved = group.pieces.some((p) => moved.has(p.id));
          const proposed: ProposedSet = {
            key: setKey(level, part.id, format, groupItems[0]),
            level,
            part: part.id,
            format,
            fromLevels: [...new Set(groupItems.map((i) => i.level))],
            moved: isMoved,
            origins: [...new Set(group.pieces.map((p) => originOf(p)))],
            title: setTitle(level, part.id, group.pieces),
            stimuli: group.pieces.flatMap((p) => (p.stimulus ? [p.stimulus] : [])).map((s, order) => ({ id: s.id, order })),
            items: groupItems.map((i, order) => ({ id: i.id, order })),
            units: group.units,
            words: group.words,
          };
          sets.push(proposed);
          for (const p of group.pieces) {
            placed.add(p.id);
            if (p.stimulus) usedStimuli.add(p.stimulus.id);
            for (const item of p.items) {
              verdicts.set(item.id, {
                itemId: item.id,
                stimulusId: item.stimulusId,
                verdict: moved.has(p.id) ? "MOVE" : "TAG",
                reason: moved.has(p.id) ? "FITS_MOVED" : "FITS",
                detail: moved.has(p.id)
                  ? `${item.level} text shorter than every ${p.format} part at ${item.level}; fits ${level} ${part.id}`
                  : `${group.pieces.length} piece(s), ${group.units} units`,
                setKey: proposed.key,
                toLevel: level,
                toPart: part.id,
                toFormat: format,
                format,
                units: teilUnits(item),
                words: wordsOf(item),
              });
            }
            for (const item of cutsOf.get(p.id) ?? []) {
              notedCuts.set(item.id, { item, attempt: { level, part, format, problems: [], distance: 0, moved: moved.has(p.id) } });
            }
          }
        }
        for (const group of open) {
          for (const p of group.pieces) {
            if (leftover.has(p.id)) continue;
            leftover.set(
              p.id,
              ROW_PARTS.has(key)
                ? { code: "REMAINDER", message: `${level} ${part.id} needs ${units} units; ${group.units} were left after the complete sets` }
                : { code: "NO_PARTNER", message: `${p.units} of ${units} units; no other ${format} piece at ${level} makes up the rest within the part's limits` },
            );
          }
        }
      }
    }
    // Short own pieces that found no set move one level down; moved pieces do not move again.
    const below = LEVEL_BELOW[level];
    carry = below ? own.filter((p) => !placed.has(p.id) && isShort(p, level)) : [];
  }

  // Verdicts for the pieces that found no set.
  for (const piece of pieces) {
    if (placed.has(piece.id)) continue;
    const tried = attempts.get(piece.id) ?? [];
    let reason: Problem;
    let closest: Attempt | null = null;
    const formatAtLevel = teilParts(piece.level, SKILL_OF[piece.section]).some((p) => p.components.some((c) => c.format === piece.format));
    if (piece.stimulus && usedStimuli.has(piece.stimulus.id) && formatAtLevel) {
      reason = { code: "STIMULUS_IN_OTHER_SET", message: "its text or clip serves another set of the audit (a stimulus belongs to one set)" };
    } else if (tried.length === 0) {
      reason = { code: "FORMAT_NOT_AT_LEVEL", message: `no ${piece.format} part in ${piece.level} ${SKILL_OF[piece.section]}` };
    } else if (piece.section === "SPEAKING" && tried.every((a) => a.problems.some((p) => p.code === "TASK_TYPE"))) {
      const parts = Object.entries(SPEAKING_TASKS)
        .filter(([k]) => k.startsWith(`${piece.level} `))
        .map(([k, tags]) => `${k.slice(3)} ${tags.map((t) => t.replace("speaking.", "")).join("/")}`);
      reason = {
        code: "TASK_TYPE",
        message: `${piece.items[0].skillTag}: no monologue part at ${piece.level} takes it (${parts.join(", ") || "none"}); dialogue parts are not built yet`,
      };
    } else {
      // Nearest part: the fewest task and count problems first (a wrong task or count cannot be read around), then
      // the fewest problems, then the smallest length distance, own level before a move.
      const hard = (a: Attempt) => a.problems.filter((p) => HARD_PROBLEMS.has(p.code)).length;
      closest = [...tried].sort(
        (a, b) => hard(a) - hard(b) || a.problems.length - b.problems.length || a.distance - b.distance || Number(a.moved) - Number(b.moved),
      )[0];
      const first = closest.problems[0] ?? leftover.get(piece.id) ?? { code: "CHECK_FAILED" as const, message: "no set" };
      const all = closest.problems.length ? closest.problems.map((p) => p.message).join("; ") : first.message;
      reason = { code: first.code, message: closest.moved && closest.problems.length ? `too short for ${piece.level}; at ${closest.level}: ${all}` : all };
    }
    for (const item of piece.items) {
      if (verdicts.has(item.id)) continue;
      leave(item, reason.code, reason.message, closest ? { level: closest.level, part: closest.part.id, format: closest.format } : null);
    }
  }
  for (const { item, attempt } of notedCuts.values()) {
    if (verdicts.get(item.id)?.verdict === "TAG" || verdicts.get(item.id)?.verdict === "MOVE") continue;
    leave(item, "OVER_PART_COUNT", `the set serves the first ${attempt.part.components.find((c) => c.format === attempt.format)?.units} questions of this text; this one stays in the bank`, {
      level: attempt.level,
      part: attempt.part.id,
      format: attempt.format,
    });
  }

  // Rows in a stable order whatever order the input came in: level, section, then as the pieces are taken.
  const itemsById = new Map(input.items.map((i) => [i.id, i]));
  const rowKey = (v: ItemVerdict) => {
    const item = itemsById.get(v.itemId)!;
    const stimulus = item.stimulusId ? stimuli.get(item.stimulusId) ?? null : null;
    return `${item.level}|${SECTION_ORDER.indexOf(item.section)}|${sortKeyOf([item], stimulus)}|${pad(item.orderInStimulus)}|${item.id}`;
  };
  const sortedVerdicts = [...verdicts.values()].sort((a, b) => cmp(rowKey(a), rowKey(b)));
  return { sets, verdicts: sortedVerdicts };
}

const SECTION_ORDER: readonly Section[] = ["READING", "LISTENING", "GRAMMAR", "WRITING", "SPEAKING"];
