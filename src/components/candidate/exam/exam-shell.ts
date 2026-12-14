import { progressState, type AnswerProgress, type ProgressState } from "@/components/candidate/exam/answer-progress";
import type { NavEntry } from "@/lib/exam/navigation";
import type { CandidateContent } from "@/lib/exam/safe";
import { teilPartLabelOf } from "@/lib/exam/safe";
import type { ItemAnswer } from "@/lib/exam/types";
import { TEXT_SIZES, type TextSize } from "./question-pages";

/**
 * Pure choices of the exam shell (the 2026-12-14 redesign): the top bar's title, the item cards under it, the Teil
 * chips and the next-step label of the bottom bar. Kept apart from the markup so they can be tested. Nothing here
 * ever says whether an answer is right: only empty, partly filled or answered.
 */

/** "German B1 level exam": the level of a Teil exam, else the level the candidate claimed, else none. */
export function examLevel(teilLevel: string | null | undefined, claimed: string | null | undefined): string | null {
  return teilLevel || claimed || null;
}

/** The "A+" button steps through the three reading sizes and starts again at the smallest. */
export function nextTextSize(size: TextSize): TextSize {
  const at = TEXT_SIZES.indexOf(size);
  return TEXT_SIZES[(at + 1) % TEXT_SIZES.length];
}

const TFNG_WORD: Record<"R" | "F", { plain: string; jaNein: string }> = {
  R: { plain: "Richtig", jaNein: "Ja" },
  F: { plain: "Falsch", jaNein: "Nein" },
};

const filled = (v: unknown): v is string => typeof v === "string" && v.trim().length > 0;

/**
 * The answer an item card shows under its number, when it is one short thing that is cheap to name: the chosen
 * option, the picked match, the word in a single gap, a true/false word. Null for anything with several parts or
 * nothing chosen (the card then says "answered" or how much is filled). German, as the exam content is.
 */
export function answerPreview(content: CandidateContent | undefined, answer: ItemAnswer | null | undefined): string | null {
  if (!content || !answer) return null;
  switch (content.kind) {
    case "CHOICE": {
      if (content.multiple) return null;
      const id = answer.choiceIds?.[0];
      const text = content.options.find((o) => o.id === id)?.text;
      return filled(text) ? text.trim() : null;
    }
    case "MATCHING": {
      if (content.left.length !== 1) return null;
      const id = answer.matches?.[content.left[0].id];
      const text = content.right.find((r) => r.id === id)?.text;
      return filled(text) ? text.trim() : null;
    }
    case "GAP": {
      if (content.gaps.length !== 1) return null;
      const v = answer.gaps?.[content.gaps[0].id];
      return filled(v) ? v.trim() : null;
    }
    case "TFNG": {
      if (content.statements.length !== 1) return null;
      const v = answer.tfng?.[content.statements[0].id];
      if (v !== "R" && v !== "F") return null;
      return content.wording === "JA_NEIN" ? TFNG_WORD[v].jaNein : TFNG_WORD[v].plain;
    }
    case "SHORT_TEXT":
      return filled(answer.text) ? answer.text.trim() : null;
    default:
      return null;
  }
}

export type ItemCard = {
  sequence: number;
  /** The number the card is shown with (the question's number in the section). */
  number: number;
  state: ProgressState;
  progress: AnswerProgress;
  /** The chosen answer, when it is one short thing (answerPreview). */
  preview: string | null;
  flagged: boolean;
  current: boolean;
  /** The question's recording is playing now (a Teil listening page, user 2026-12-15): a small ink sound mark. */
  playing?: boolean;
};

/**
 * The item cards under the top bar: the questions of the part on screen (a Teil part's entries, else the questions of
 * the group page), each with what is filled in. None when there is only one question to show.
 */
export function itemCards(o: {
  /** The section's entries (navigable sections); empty in a one-way section. */
  entries: readonly NavEntry[];
  /** The question the screen was opened on. */
  sequence: number | null;
  /** The questions of the group page on screen (empty off a group page). */
  members: readonly number[];
  /** The questions the screen shows now (a reading page's question page, a listening part's text). */
  current: readonly number[];
  progressOf: (sequence: number) => AnswerProgress | undefined;
  previewOf: (sequence: number) => string | null;
  numberOf: (sequence: number) => number;
  /** The questions whose recording is playing now (a Teil listening page). */
  playing?: readonly number[];
}): ItemCard[] {
  const here = o.entries.find((e) => e.sequence === o.sequence);
  let sequences: number[];
  if (here?.part) sequences = o.entries.filter((e) => e.part === here.part).map((e) => e.sequence);
  else sequences = [...o.members];
  if (sequences.length < 2) return [];
  return sequences.map((sequence) => {
    const entry = o.entries.find((e) => e.sequence === sequence);
    const progress = o.progressOf(sequence) ?? (entry ? { filled: entry.filled, total: entry.total } : { filled: 0, total: 1 });
    const state = progressState(progress);
    return {
      sequence,
      number: o.numberOf(sequence),
      state,
      progress,
      preview: state === "EMPTY" ? null : o.previewOf(sequence),
      flagged: !!entry?.flagged,
      current: o.current.includes(sequence),
      ...(o.playing?.includes(sequence) ? { playing: true } : {}),
    };
  });
}

export type TeilChip = {
  part: string;
  label: string;
  /** Questions of the part with every sub-answer filled in. */
  answered: number;
  total: number;
  /** The first question of the part: a click on the chip goes there. */
  first: number;
  current: boolean;
};

/**
 * One chip per Teil of the section for the bottom bar ("Lesen 1 2/5"), in section order. Empty when the entries carry
 * no parts (an exam that is not a Teil exam keeps its number strip).
 */
export function teilChips(entries: readonly NavEntry[], currentSequence: number | null, labels?: ReadonlyArray<{ id: string; label: string }>): TeilChip[] {
  if (entries.length === 0 || entries.some((e) => !e.part)) return [];
  const currentPart = entries.find((e) => e.sequence === currentSequence)?.part ?? null;
  const chips: TeilChip[] = [];
  for (const e of entries) {
    const part = e.part as string;
    let chip = chips.find((c) => c.part === part);
    if (!chip) {
      chip = { part, label: labels?.find((l) => l.id === part)?.label ?? teilPartLabelOf(part), answered: 0, total: 0, first: e.sequence, current: part === currentPart };
      chips.push(chip);
    }
    chip.total += 1;
    if (progressState(e) === "COMPLETE") chip.answered += 1;
  }
  return chips;
}

/**
 * A question's number as the student sees it. In a section of Teile it counts within its own part, every part like an
 * exam of its own (user 2026-12-15: Lesen 3 starts at Question 1, not at 7 after Lesen 1 and 2). Without parts, or for a
 * question the entries do not hold, it is its place in the section.
 */
export function partNumber(entries: readonly NavEntry[], sequence: number): number {
  const part = entries.find((e) => e.sequence === sequence)?.part;
  if (!part) return sequence;
  return entries.filter((e) => e.part === part && e.sequence <= sequence).length;
}

/** What the bottom bar's yellow button names: the next text, question or part, or finishing the section. */
export type NextStep = { kind: "text"; letter: string } | { kind: "question"; number: number } | { kind: "part"; label: string } | { kind: "finish" };

export function nextStep(o: {
  /** The first question of the next question page of a reading page, if one follows. */
  pageAfter: number | null;
  /** The text letter of the page shown and of the next one (reading pages with several texts). */
  letterNow: string | null;
  letterAfter: string | null;
  /** The question the section goes to after this page; null when the page is the section's last. */
  next: number | null;
  /** The Teil of the question on screen and of the next one. */
  partNow: string | null;
  partNext: { id: string; label: string } | null;
  numberOf: (sequence: number) => number;
}): NextStep {
  if (o.pageAfter !== null) {
    if (o.letterAfter && o.letterAfter !== o.letterNow) return { kind: "text", letter: o.letterAfter };
    return { kind: "question", number: o.numberOf(o.pageAfter) };
  }
  if (o.next === null) return { kind: "finish" };
  if (o.partNext && o.partNext.id !== o.partNow) return { kind: "part", label: o.partNext.label };
  return { kind: "question", number: o.numberOf(o.next) };
}

/** One card of the item card row of a single matching question: a text (headings to texts) or a situation (adverts). */
export type MatchRowCard = {
  rowId: string;
  /** The row's place, from 1. */
  number: number;
  /** The row's own words when they name it ("Text 3", German exam content); null: it is named by its number ("Situation 3"). */
  label: string | null;
  /** The chosen target's words, cut short by the card; null while the row is empty. */
  preview: string | null;
  current: boolean;
};

/**
 * The item card row of a Teil that is one matching question (lead review 2026-12-14): one card per row, the current one
 * the row the list answers now (`currentRow`). Headings to texts name a card by the row's words ("Text 1"), situations
 * to adverts by its number. The preview is the chosen heading, or the advert's letter and title.
 */
export function matchRowCards(o: {
  rows: ReadonlyArray<{ id: string; text: string }>;
  /** "rows": situations or statements each with a list of their own (rowsMatch), named by their number like "ads". */
  layout: "cards" | "ads" | "rows";
  targets: ReadonlyArray<{ id: string; badge: string; label: string }>;
  matches: Readonly<Record<string, string>>;
  current: string | null;
}): MatchRowCard[] {
  return o.rows.map((row, i) => {
    const chosen = o.targets.find((t) => t.id === o.matches[row.id]);
    // An ad reads "C: Partyservice" (a numbered one "3: Buchhandlung Steiner"); the "no ad fits" choice carries its own
    // wording ("–: keine passende Anzeige") and a placeholder badge, so it is shown as it is.
    const ownWording = /^[\p{L}\p{N}–-]\s*[:).]/u.test(chosen?.label.trim() ?? "");
    const preview =
      !chosen
        ? null
        : o.layout === "ads" && chosen.label.trim() !== chosen.badge && !ownWording && (/\p{L}/u.test(chosen.badge) || /^[1-9]\d?$/.test(chosen.badge))
          ? `${chosen.badge}: ${chosen.label}`
          : chosen.label;
    return {
      rowId: row.id,
      number: i + 1,
      label: o.layout === "cards" ? row.text.trim() : null,
      preview: preview?.trim() || null,
      current: row.id === o.current,
    };
  });
}
