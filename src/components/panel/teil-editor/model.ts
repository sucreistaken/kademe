import type { EditDraft, EditItem, EditPlace, EditProblem, EditSet, StimulusImage } from "@/lib/exam/teil/edit";
import { tfngChoices } from "@/lib/exam/tfng-labels";
import { FORM_SKILL_TAG, textGapKindOf, type ItemContent, type ItemKey, type TfngValue } from "@/lib/exam/types";
import { problemSentence, type BankT } from "@/components/panel/bank-copy";

/*
 * The set editor page as plain data (spec 2026-12-10-teil-set-editor): what the server hands the page, the page's
 * draft, which fields each item shows, the key edits per format, and each problem's place and sentence. Pure, so every
 * rule has a test; the page (teil-editor.tsx) only draws it.
 */

/** A stored picture with its signed URL, or a new one with its upload proof. */
export type PictureView = { url: string; token?: string };

/** What the server hands the page: the version as the editor reads it, the pictures' URLs and the facts above the form. */
export type EditorProps = {
  base: EditSet;
  /** "B1 · Lesen 3". */
  heading: string;
  /** "Richtig / falsch · official · telc · Version 2". */
  sub: string;
  /** The set's German title, shown as the candidate sees it. */
  title: string;
  /** Signed URLs of every picture of the version (texts and items), by storage key. */
  pictures: Record<string, string>;
  /** The set page this editor came from. */
  backHref: string;
  nextVersion: number;
};

/** How an item's key and texts are edited. */
export type ItemFields = "CHOICE" | "MULTI_CHOICE" | "TFNG" | "CLOZE" | "WORDBANK" | "TYPED_GAPS" | "MATCHING" | "SHORT" | "TASK";

export function itemFields(item: Pick<EditItem, "type" | "skillTag" | "content">): ItemFields {
  const c = item.content;
  switch (c.kind) {
    case "CHOICE":
      return item.type === "MULTI_CHOICE" ? "MULTI_CHOICE" : "CHOICE";
    case "TFNG":
      return "TFNG";
    case "GAP": {
      if (item.skillTag === FORM_SKILL_TAG) return "TYPED_GAPS";
      if (textGapKindOf(item) === "WORDBANK") return "WORDBANK";
      return c.gaps.some((g) => g.choices) ? "CLOZE" : "TYPED_GAPS";
    }
    case "MATCHING":
      return "MATCHING";
    case "SHORT_TEXT":
      return "SHORT";
    default:
      return "TASK";
  }
}

/** The page's first draft: the stored version's editable fields, copied. */
export function draftOf(base: EditSet): EditDraft {
  return {
    instruction: base.instruction,
    stimuli: base.stimuli.map((s) => ({ id: s.id, title: s.title, body: s.body, images: s.images.map((i) => ({ ...i })) })),
    items: base.items.map((i) => ({ id: i.id, prompt: i.prompt, content: structuredClone(i.content), key: structuredClone(i.key) })),
  };
}

/** The draft as an EditSet over the base, for the live check (`editProblems`). */
export function draftSet(base: EditSet, draft: EditDraft): EditSet {
  return {
    ...base,
    instruction: draft.instruction,
    stimuli: base.stimuli.map((s, i) => ({ ...s, title: draft.stimuli[i].title, body: draft.stimuli[i].body, images: draft.stimuli[i].images })),
    items: base.items.map((it, i) => ({ ...it, prompt: draft.items[i].prompt, content: draft.items[i].content, key: draft.items[i].key })),
  };
}

/** The stimuli in set order, each with the items that read it; items without a stimulus get a group of their own. */
export function groupsOf(base: EditSet): Array<{ stimulus: number | null; items: number[]; again?: true }> {
  const groups: Array<{ stimulus: number | null; items: number[]; again?: true }> = [];
  const seen = new Set<number>();
  base.items.forEach((it, i) => {
    const s = it.stimulusId === null ? -1 : base.stimuli.findIndex((x) => x.id === it.stimulusId);
    const last = groups.at(-1);
    if (s >= 0 && last && last.stimulus === s) {
      last.items.push(i);
      return;
    }
    // A text whose questions come back after another text's: its fields stay with its first group (`again`).
    groups.push({ stimulus: s >= 0 ? s : null, items: [i], ...(s >= 0 && seen.has(s) ? { again: true as const } : {}) });
    if (s >= 0) seen.add(s);
  });
  // A stimulus no item reads (rare: a second clip of a pair) still gets its fields.
  base.stimuli.forEach((_, s) => {
    if (!seen.has(s)) groups.push({ stimulus: s, items: [] });
  });
  return groups;
}

// ---------------------------------------------------------------- key edits per format

/** "Bahnhofstraße | Bahnhofstrasse": accepted spellings, trimmed, empty parts dropped. */
export const splitBar = (s: string): string[] =>
  s
    .split("|")
    .map((x) => x.trim())
    .filter(Boolean);
export const joinBar = (xs: readonly string[] | undefined): string => (xs ?? []).join(" | ");

/** A choice item's correct option: one id for a single choice, toggled in or out for a multi choice. */
export function choiceKey(key: ItemKey, id: string, multi: boolean): ItemKey {
  if (key.kind !== "CHOICE") return key;
  if (!multi) return { ...key, correct: [id] };
  return { ...key, correct: key.correct.includes(id) ? key.correct.filter((c) => c !== id) : [...key.correct, id] };
}

/** A statement's answer. */
export function tfngKey(key: ItemKey, id: string, value: TfngValue): ItemKey {
  return key.kind === "TFNG" ? { ...key, answers: { ...key.answers, [id]: value } } : key;
}

/** The R / F / N choices of a true / false item, with the German words the candidate sees. */
export const tfngOptions = (content: ItemContent): Array<[TfngValue, string]> =>
  content.kind === "TFNG" ? tfngChoices({ twoWay: content.twoWay, wording: content.wording }) : [];

/**
 * A cloze gap's choice text. When it was the gap's answer, the answer follows the new text, so changing the word of
 * the right choice never leaves the key pointing at a word that is gone.
 */
export function clozeChoiceText(content: ItemContent, key: ItemKey, gapId: string, index: number, text: string): { content: ItemContent; key: ItemKey } {
  if (content.kind !== "GAP" || key.kind !== "GAP") return { content, key };
  const gap = content.gaps.find((g) => g.id === gapId);
  const before = gap?.choices?.[index];
  if (!gap?.choices || before === undefined) return { content, key };
  const gaps = content.gaps.map((g) => (g.id === gapId ? { ...g, choices: g.choices!.map((c, i) => (i === index ? text : c)) } : g));
  const answers = key.answers[gapId]?.includes(before) ? { ...key.answers, [gapId]: key.answers[gapId].map((a) => (a === before ? text : a)) } : key.answers;
  return { content: { ...content, gaps }, key: { ...key, answers } };
}

/** The cloze gap's right choice: its text becomes the gap's one answer. */
export function clozeAnswer(content: ItemContent, key: ItemKey, gapId: string, index: number): ItemKey {
  if (content.kind !== "GAP" || key.kind !== "GAP") return key;
  const choice = content.gaps.find((g) => g.id === gapId)?.choices?.[index];
  return choice === undefined ? key : { ...key, answers: { ...key.answers, [gapId]: [choice] } };
}

/** The index of a cloze gap's right choice, or -1. */
export function clozeAnswerIndex(content: ItemContent, key: ItemKey, gapId: string): number {
  if (content.kind !== "GAP" || key.kind !== "GAP") return -1;
  const gap = content.gaps.find((g) => g.id === gapId);
  return gap?.choices?.findIndex((c) => key.answers[gapId]?.includes(c)) ?? -1;
}

/** A typed gap's or a short answer's accepted spellings, written "a | b". */
export function gapAccepted(key: ItemKey, gapId: string, written: string): ItemKey {
  return key.kind === "GAP" ? { ...key, answers: { ...key.answers, [gapId]: splitBar(written) } } : key;
}

export function shortAccepted(key: ItemKey, written: string): ItemKey {
  return key.kind === "SHORT_TEXT" ? { ...key, accepted: splitBar(written) } : key;
}

/** A word bank's spare word (the count stays: the template counts the pool). */
export function spareWord(key: ItemKey, index: number, word: string): ItemKey {
  if (key.kind !== "GAP" || !key.distractors || index >= key.distractors.length) return key;
  return { ...key, distractors: key.distractors.map((d, i) => (i === index ? word : d)) };
}

/** A matching row's target. */
export function matchKey(key: ItemKey, rowId: string, targetId: string): ItemKey {
  return key.kind === "MATCHING" ? { ...key, pairs: { ...key.pairs, [rowId]: targetId } } : key;
}

/** The text of a choice option, a statement, a matching row or a matching target, by id. */
export function rowText(content: ItemContent, list: "options" | "statements" | "left" | "right", id: string, text: string): ItemContent {
  const rows = (content as Record<string, unknown>)[list];
  if (!Array.isArray(rows)) return content;
  return { ...content, [list]: rows.map((r: { id: string }) => (r.id === id ? { ...r, text } : r)) } as ItemContent;
}

// ---------------------------------------------------------------- pictures

/** A picture's card: a heading of its text, or none (the picture sits above the text). */
export function withCard(img: StimulusImage, card: string): StimulusImage {
  const { card: _old, ...rest } = img;
  void _old;
  return card ? { ...rest, card } : rest;
}

// ---------------------------------------------------------------- problems

/** The key a problem is filed under on the page: the set, a stimulus, one of its pictures, or an item. */
export const placeKey = (at: EditPlace): string => (at.item ? `item:${at.item}` : at.image ? `image:${at.stimulus}:${at.image}` : at.stimulus ? `stimulus:${at.stimulus}` : "set");

export function problemsByPlace(problems: readonly EditProblem[]): Map<string, EditProblem[]> {
  const out = new Map<string, EditProblem[]>();
  for (const p of problems) out.set(placeKey(p.at), [...(out.get(placeKey(p.at)) ?? []), p]);
  return out;
}

/** A translator for the `teilEditor` namespace (server or client). */
export type EditorT = (key: string, values?: Record<string, string | number>) => string;

/** The owner's sentence for a problem: the editor's own words, the bank's for an item rule. */
export function problemLine(t: EditorT, bank: BankT, p: EditProblem): string {
  switch (p.code) {
    case "ITEM":
      return problemSentence(bank, p.problem);
    case "WORDS":
      return p.total
        ? t("problemWordsTotal", { n: p.n, min: p.min, max: p.max })
        : p.label
          ? t("problemWordsLabel", { label: p.label, n: p.n, min: p.min, max: p.max })
          : t("problemWords", { n: p.n, min: p.min, max: p.max });
    case "PICTURE_CARD":
      return t("problemPictureCard", { card: p.card });
    case "TEMPLATE":
      return t("problemTemplate", { message: p.message });
    default:
      return t(`problem${p.code}`);
  }
}
