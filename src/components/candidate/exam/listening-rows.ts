import type { CandidateItem } from "@/lib/exam/safe";
import { gapRowNumber } from "@/lib/exam/insertion-gaps";
import { promptSaidByPart } from "./part-instruction";

/*
 * The plain question rows of a Teil listening page (prototype 2026-12-14, `.box.lq`): one row per statement or
 * question, coloured by its state (yellow open, blue answered), the stem on the start side, a small state word, the
 * options as white buttons on the end side (under the stem when the row is narrow). Pure helpers, so the row look can be
 * tested without a browser.
 */

/**
 * How a listening question is drawn: true/false rows, a one-answer choice row, "who says what" rows (matching whose
 * targets are words, every target a button), picture matching (a strip of the pictures and a row of letters per person,
 * ListeningPictureMatch), or the full question view.
 */
export type ListenRowKind = "tf" | "choice" | "match" | "picture" | "other";

export function listenRowKind(item: Pick<CandidateItem, "content">): ListenRowKind {
  const c = item.content;
  if (c.kind === "TFNG") return "tf";
  if (c.kind === "CHOICE" && !c.multiple && !c.options.some((o) => o.image)) return "choice";
  // Pictures keep their gallery; gap rows ("Lücke 1") are a text insertion, which uses each sentence once.
  if (c.kind === "MATCHING" && c.left.length > 0 && c.right.length > 0 && !c.right.some((r) => r.image) && !c.left.every((l) => gapRowNumber(l.text) !== null))
    return "match";
  // Pictures to people (A2 Hören "Gespräch"): every target a picture, rows that are not gaps.
  if (c.kind === "MATCHING" && c.left.length > 0 && c.right.length > 0 && c.right.every((r) => r.image) && !c.left.every((l) => gapRowNumber(l.text) !== null))
    return "picture";
  return "other";
}

/** Options short enough (up to four, each 20 letters or fewer) to stand side by side; longer ones are stacked. */
export function sideBySide(texts: readonly string[]): boolean {
  return texts.length > 0 && texts.length <= 4 && texts.every((t) => t.trim().length <= 20);
}

/** Prompts that only say how to answer a true/false row ("Richtig oder falsch?"): the buttons say it already. */
const ANSWER_HOW = /^(richtig\s+oder\s+falsch|ja\s+oder\s+nein|stimmt\s+das)\s*[?.!]?$/iu;

/**
 * Whether a true/false or "who says what" question's own prompt is shown above its statement rows: only when it adds something, not when
 * it just says "Richtig oder falsch?" or the part's instruction over the page says it already.
 */
export function tfPromptShown(item: Pick<CandidateItem, "part" | "prompt">): boolean {
  const p = item.prompt.replace(/\s+/gu, " ").trim();
  if (!p || ANSWER_HOW.test(p)) return false;
  return !promptSaidByPart(item);
}

/** The label before a statement: the question's number, and for a question of several statements its place in it. */
export function statementLabel(number: number, index: number, count: number): string {
  return count > 1 ? `${number}.${index + 1}` : String(number);
}

/**
 * The number a row of a listening matching question shows (row `index`, 0-based), so the card row of a part of one
 * matching question names its cards as the rows are numbered: a person of picture matching by their place ("2",
 * ListeningPictureMatch), a "who says what" statement as statementLabel ("1.2"). Null for a question drawn otherwise.
 */
export function matchRowLabel(item: Pick<CandidateItem, "content">, number: number, index: number): string | null {
  const kind = listenRowKind(item);
  if (item.content.kind !== "MATCHING" || (kind !== "match" && kind !== "picture")) return null;
  return kind === "picture" ? String(index + 1) : statementLabel(number, index, item.content.left.length);
}
