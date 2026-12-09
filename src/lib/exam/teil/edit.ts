import { passageBlocks } from "../passage-blocks";
import type { ImageRef, ItemContent, ItemKey, ItemRubric, ItemType } from "../types";
import { gapMarkers, itemProblems, type ItemProblem, type ItemProblemCode } from "../validate";
import { checkTeilSet, type CheckableSet, type TeilIssue } from "./check";

/*
 * The panel's Teil set editor as plain data (spec 2026-12-10-teil-set-editor): what may change in a stored set
 * version, and why an edited version is refused, in codes the page turns into the owner's language. Pure and free of
 * node modules, so the page checks as the owner types and the server checks the same way before its import decision
 * (src/server/teil-edit.ts), which stays the final word.
 */

/** A picture of a text; `card` is the heading line of the card it is drawn in (passage syntax), absent: above the text. */
export type StimulusImage = ImageRef & { card?: string };

export type EditStimulus = {
  id: string;
  title: string;
  body: string;
  /** A recording or a script with speakers: its body is the transcript and stays as it is (voicing needs the TTS pipeline). */
  spoken: boolean;
  images: StimulusImage[];
  /** Read only, for the template checker. */
  maxPlays: number | null;
  hasAudio: boolean;
  speakers: number;
  audioDurationMs: number | null;
};

export type EditItem = {
  id: string;
  stimulusId: string | null;
  type: ItemType;
  skillTag: string;
  prompt: string;
  content: ItemContent;
  key: ItemKey;
  rubric: ItemRubric | null;
};

export type EditSet = {
  id: string;
  key: string;
  version: number;
  level: string;
  part: string;
  format: string;
  source: "OFFICIAL" | "PUBLISHER" | "SCHOOL" | "AI";
  instruction: string;
  stimuli: EditStimulus[];
  items: EditItem[];
};

/** What the page sends: the editable fields of every stimulus and item, by id, in set order. */
export type EditDraft = {
  instruction: string;
  stimuli: Array<{ id: string; title: string; body: string; images: StimulusImage[] }>;
  items: Array<{ id: string; prompt: string; content: ItemContent; key: ItemKey }>;
};

/** Where a problem belongs on the page: the set, a stimulus (and one of its pictures), or an item. */
export type EditPlace = { stimulus?: string; image?: string; item?: string };

export type EditProblem =
  /** A field the editor does not change was changed (a hand-made request, or a stale page). */
  | { code: "LOCKED"; at: EditPlace }
  /** A gap text's markers ({{g1}} ...) must stay as they were. */
  | { code: "GAP_MARKERS"; at: EditPlace }
  /** A reading text or info card was emptied. */
  | { code: "TEXT_EMPTY"; at: EditPlace }
  /** A picture names a card heading the text does not have. */
  | { code: "PICTURE_CARD"; at: EditPlace; card: string }
  /** A picture without alt text. */
  | { code: "PICTURE_ALT"; at: EditPlace }
  /** A new picture that did not come from the editor's upload. */
  | { code: "PICTURE_UPLOAD"; at: EditPlace }
  /** The template's word range for a text (AI and school sets). `label`: the labelled text inside the stimulus. */
  | { code: "WORDS"; at: EditPlace; n: number; min: number; max: number; label: string | null; total: boolean }
  /** Any other refusal of the template checker or of the import's decision, in the checker's own words. */
  | { code: "TEMPLATE"; at: EditPlace; message: string }
  /** An item rule (validate.ts), said with the bank's `bankTools.p_*` sentence. */
  | { code: "ITEM"; at: EditPlace; problem: ItemProblem };

/** Longest texts the editor takes (the bank editor's limits, a little more for official texts). */
export const EDIT_LIMITS = { instruction: 4000, title: 300, body: 20000, prompt: 8000, text: 2000, alt: 500 } as const;

const INTAKE = (source: EditSet["source"]) => source === "OFFICIAL" || source === "PUBLISHER";

/** JSON with object keys sorted, arrays in order, undefined fields dropped: compares what Postgres stored with what came back. */
export function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableJson(v)}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

const same = (a: unknown, b: unknown) => stableJson(a) === stableJson(b);

// ---------------------------------------------------------------- what may change in an item

const TEXT = "<text>";
const BAD = (v: unknown) => ({ "<bad>": v ?? null });
const text = (v: unknown) => (typeof v === "string" ? TEXT : BAD(v));
const texts = (v: unknown) => (Array.isArray(v) && v.every((x) => typeof x === "string") ? `<texts:${v.length}>` : BAD(v));
const anyTexts = (v: unknown) => (Array.isArray(v) && v.every((x) => typeof x === "string") ? "<texts>" : BAD(v));

/**
 * The item with every field the editor may change replaced by a placeholder of its shape: two items whose masks are
 * equal differ only where the owner may write. Option, statement, row and target texts and a cloze gap's choices are
 * texts; the key's correct options, R / F / N answers, pairs, gap answers, spare words and accepted answers are values
 * of their shape. Ids, counts, pictures, types and everything else stay part of the mask.
 */
function editMask(content: ItemContent, key: ItemKey): unknown {
  const c = content as Record<string, unknown> & ItemContent;
  const k = key as Record<string, unknown> & ItemKey;
  const rows = (list: unknown, field = "text") =>
    Array.isArray(list) ? list.map((r) => (r && typeof r === "object" ? { ...(r as object), [field]: text((r as Record<string, unknown>)[field]) } : BAD(r))) : BAD(list);
  const values = (record: unknown, value: (v: unknown) => unknown) =>
    record && typeof record === "object" && !Array.isArray(record)
      ? Object.fromEntries(Object.entries(record as Record<string, unknown>).map(([id, v]) => [id, value(v)]))
      : BAD(record);
  let maskedContent: unknown = c;
  let maskedKey: unknown = k;
  if (c.kind === "CHOICE" && k.kind === "CHOICE") {
    maskedContent = { ...c, options: rows(c.options) };
    maskedKey = { ...k, correct: anyTexts(k.correct) };
  } else if (c.kind === "TFNG" && k.kind === "TFNG") {
    maskedContent = { ...c, statements: rows(c.statements) };
    maskedKey = { ...k, answers: values(k.answers, (v) => (v === "R" || v === "F" || v === "NG" ? "<rfn>" : BAD(v))) };
  } else if (c.kind === "GAP" && k.kind === "GAP") {
    maskedContent = {
      ...c,
      gaps: Array.isArray(c.gaps) ? c.gaps.map((g) => (g && typeof g === "object" && g.choices !== undefined ? { ...g, choices: texts(g.choices) } : g)) : BAD(c.gaps),
    };
    maskedKey = { ...k, answers: values(k.answers, anyTexts), ...(k.distractors !== undefined ? { distractors: texts(k.distractors) } : {}) };
  } else if (c.kind === "MATCHING" && k.kind === "MATCHING") {
    maskedContent = { ...c, left: rows(c.left), right: rows(c.right) };
    maskedKey = { ...k, pairs: values(k.pairs, text) };
  } else if (c.kind === "SHORT_TEXT" && k.kind === "SHORT_TEXT") {
    maskedKey = { ...k, accepted: anyTexts(k.accepted) };
  }
  return { content: maskedContent, key: maskedKey };
}

/** True when the edited content and key differ from the stored ones only where the editor may write. */
export function onlyEditableChanged(stored: Pick<EditItem, "content" | "key">, edited: Pick<EditItem, "content" | "key">): boolean {
  return same(editMask(stored.content, stored.key), editMask(edited.content, edited.key));
}

/** Writing and speaking tasks: only the prompt changes (rubric, length, times and pictures stay). A dialogue: nothing. */
export const keyEditable = (item: Pick<EditItem, "content">): boolean => {
  const kind = item.content.kind;
  return kind === "CHOICE" || kind === "TFNG" || kind === "GAP" || kind === "MATCHING" || kind === "SHORT_TEXT";
};

// ---------------------------------------------------------------- the passage's cards

const HASH_HEADING = /^###\s+\S/;
const EXAMPLE_HEADING = /^Beispiel(?::.*)?$/;

/**
 * The heading lines of the cards of a reading text, as written: what a picture's `card` may name (passage syntax in
 * the round brief). The cards `passageBlocks` draws, plus a block opened by `### <title>` or `Beispiel`.
 */
export function cardHeadings(body: string): string[] {
  const out = new Set<string>();
  for (const b of passageBlocks(body)) if (b.kind === "card") out.add(b.heading);
  for (const block of body.replace(/\r\n?/g, "\n").split(/\n\s*\n/)) {
    const first = block.split("\n").map((l) => l.trim()).find((l) => l !== "");
    if (first && (HASH_HEADING.test(first) || EXAMPLE_HEADING.test(first))) out.add(first);
  }
  return [...out];
}

// ---------------------------------------------------------------- merging the page's draft

/**
 * The stored set with the page's draft written over it, field by field: the instruction, each stimulus's title, body
 * and pictures, each item's prompt, content and key (checked by `editProblems`). Line breaks are stored as "\n".
 * A draft that names other stimuli or items than the set's, or another order, is LOCKED.
 */
export function mergeDraft(base: EditSet, draft: EditDraft): { set: EditSet; problems: EditProblem[] } {
  const problems: EditProblem[] = [];
  const lf = (s: string) => s.replace(/\r\n?/g, "\n");
  const sameIds = (a: Array<{ id: string }>, b: Array<{ id: string }>) => a.length === b.length && a.every((x, i) => x.id === b[i].id);
  if (!sameIds(base.stimuli, draft.stimuli) || !sameIds(base.items, draft.items)) {
    return { set: base, problems: [{ code: "LOCKED", at: {} }] };
  }
  const set: EditSet = {
    ...base,
    instruction: lf(draft.instruction),
    stimuli: base.stimuli.map((s, i) => {
      const d = draft.stimuli[i];
      const stored = new Map(s.images.map((img) => [img.storageKey, img]));
      return {
        ...s,
        title: lf(d.title),
        body: lf(d.body),
        // A kept picture keeps every stored field but its alt text and card; a new one is what the upload measured.
        images: d.images.map((img) => {
          const { card: _card, ...before } = stored.get(img.storageKey) ?? { storageKey: img.storageKey, w: img.w, h: img.h, alt: "" };
          void _card;
          return { ...before, alt: img.alt, ...(img.card ? { card: img.card } : {}) };
        }),
      };
    }),
    items: base.items.map((it, i) => {
      const d = draft.items[i];
      return { ...it, prompt: lf(d.prompt), content: d.content, key: d.key };
    }),
  };
  return { set, problems };
}

// ---------------------------------------------------------------- why an edited version is refused

/** The item rule problems of an item, as the import checks it (MC2 sets allow two options). */
const problemsOf = (set: Pick<EditSet, "format">, item: EditItem): ItemProblem[] =>
  itemProblems({ type: item.type, prompt: item.prompt, content: item.content, key: item.key, rubric: item.rubric, skillTag: item.skillTag }, { twoOptions: set.format === "MC2" });

/**
 * The item problem codes the stored version already has, which an edit may keep: the import accepted them through the
 * set file's `waive`, so this is never more than the file waived. None for an AI set (it waives nothing).
 */
export function keptProblemCodes(base: EditSet): ItemProblemCode[] {
  if (base.source === "AI") return [];
  return [...new Set(base.items.flatMap((i) => problemsOf(base, i).map((p) => p.code)))];
}

/** The set as the template checker reads it: stimulus ids as refs, recording lengths from the stored audio. */
export function checkableOf(set: EditSet): CheckableSet {
  return {
    level: set.level,
    part: set.part,
    format: set.format,
    source: set.source,
    card: false,
    stimuli: set.stimuli.map((s) => ({
      ref: s.id,
      body: s.body,
      maxPlays: s.maxPlays,
      hasRecording: s.hasAudio,
      hasScript: s.body.trim().length > 0 && s.speakers > 0,
      seconds: s.audioDurationMs === null ? null : s.audioDurationMs / 1000,
    })),
    items: set.items.map((i) => ({ type: i.type, skillTag: i.skillTag, content: i.content, key: i.key, stimulus: i.stimulusId })),
  };
}

const WORDS_TEXT = /^Text "([^"]+)"(?:, (.+),)? has (\d+) words, the range is (\d+)-(\d+)$/;
const WORDS_TOTAL = /^The texts have (\d+) words in total, the range is (\d+)-(\d+)$/;

/** A template issue placed on the page: a text's word count next to its text, anything else on the set. */
function issueProblem(issue: TeilIssue): EditProblem {
  if (issue.code === "WORDS") {
    const t = WORDS_TEXT.exec(issue.message);
    if (t) return { code: "WORDS", at: { stimulus: t[1] }, n: Number(t[3]), min: Number(t[4]), max: Number(t[5]), label: t[2] ?? null, total: false };
    const total = WORDS_TOTAL.exec(issue.message);
    if (total) return { code: "WORDS", at: {}, n: Number(total[1]), min: Number(total[2]), max: Number(total[3]), label: null, total: true };
  }
  return { code: "TEMPLATE", at: {}, message: `${issue.code}: ${issue.message}` };
}

/** Template issues the edit may keep: FORMAT_NOT_IN_PART of an official or publisher set kept unserved. */
function keptIssue(base: EditSet, baseIssues: TeilIssue[], issue: TeilIssue): boolean {
  return issue.code === "FORMAT_NOT_IN_PART" && INTAKE(base.source) && baseIssues.some((i) => i.code === issue.code);
}

/**
 * Why the edited set cannot be saved, each problem at its place on the page; empty when it can. The same rules as an
 * import of a changed file: the template checker and the item rules, keeping what the stored version already had
 * (`keptProblemCodes`, FORMAT_NOT_IN_PART); plus what the editor itself keeps fixed: the structure of every item (only
 * texts and the key change), a gap text's markers, a recording's transcript, a picture that is neither the stored one
 * nor new. `newPictures` are storage keys the server vouches for (uploaded through the editor); on the page every
 * picture the owner added counts as one.
 */
export function editProblems(base: EditSet, edited: EditSet, opts: { newPictures?: ReadonlySet<string> } = {}): EditProblem[] {
  const out: EditProblem[] = [];
  if (edited.stimuli.length !== base.stimuli.length || edited.items.length !== base.items.length) return [{ code: "LOCKED", at: {} }];
  if (edited.instruction.length > EDIT_LIMITS.instruction) out.push({ code: "LOCKED", at: {} });

  base.stimuli.forEach((b, i) => {
    const s = edited.stimuli[i];
    const at = { stimulus: s.id };
    if (s.id !== b.id || s.title.length > EDIT_LIMITS.title || s.body.length > EDIT_LIMITS.body) out.push({ code: "LOCKED", at });
    if (b.spoken && s.body !== b.body) out.push({ code: "LOCKED", at });
    if (!b.spoken && b.body.trim() && !s.body.trim()) out.push({ code: "TEXT_EMPTY", at });
    const stored = new Map(b.images.map((img) => [img.storageKey, img]));
    // A transcript has no cards: a picture of a recording sits above it.
    const headings = b.spoken ? [] : cardHeadings(s.body);
    const seen = new Set<string>();
    for (const img of s.images) {
      const where = { stimulus: s.id, image: img.storageKey };
      const before = stored.get(img.storageKey);
      if (seen.has(img.storageKey)) out.push({ code: "LOCKED", at: where });
      seen.add(img.storageKey);
      if (before ? before.w !== img.w || before.h !== img.h : !opts.newPictures?.has(img.storageKey)) {
        out.push(before ? { code: "LOCKED", at: where } : { code: "PICTURE_UPLOAD", at: where });
      }
      if (img.alt.length > EDIT_LIMITS.alt) out.push({ code: "LOCKED", at: where });
      if (!img.alt.trim() && (!before || before.alt !== img.alt)) out.push({ code: "PICTURE_ALT", at: where });
      // A heading that is gone only counts when the owner moved the picture or changed the text.
      if (img.card && !headings.includes(img.card) && (!before || before.card !== img.card || b.body !== s.body)) out.push({ code: "PICTURE_CARD", at: where, card: img.card });
    }
  });

  const kept = new Set<string>(keptProblemCodes(base));
  base.items.forEach((b, i) => {
    const it = edited.items[i];
    const at = { item: it.id };
    const unchangedOutsideText = it.id === b.id && it.type === b.type && it.skillTag === b.skillTag && it.stimulusId === b.stimulusId && same(it.rubric, b.rubric);
    if (!unchangedOutsideText || it.prompt.length > EDIT_LIMITS.prompt || !onlyEditableChanged(b, it) || (!keyEditable(b) && !same([b.content, b.key], [it.content, it.key]))) {
      out.push({ code: "LOCKED", at });
      return;
    }
    if (b.content.kind === "GAP" && gapMarkers(b.prompt).join("|") !== gapMarkers(it.prompt).join("|")) out.push({ code: "GAP_MARKERS", at });
    for (const p of problemsOf(edited, it)) if (!kept.has(p.code)) out.push({ code: "ITEM", at, problem: p });
  });

  // A changed structure is answered alone: the template checker reads shapes the editor never sends.
  if (out.some((p) => p.code === "LOCKED")) return out;
  const baseIssues = checkTeilSet(checkableOf(base));
  for (const issue of checkTeilSet(checkableOf(edited))) if (!keptIssue(base, baseIssues, issue)) out.push(issueProblem(issue));
  return out;
}

/** True when the draft changes nothing the editor writes. */
export function unchanged(base: EditSet, edited: EditSet): boolean {
  const view = (s: EditSet) => ({
    instruction: s.instruction,
    stimuli: s.stimuli.map((x) => [x.title, x.body, x.images]),
    items: s.items.map((x) => [x.prompt, x.content, x.key]),
  });
  return same(view(base), view(edited));
}
