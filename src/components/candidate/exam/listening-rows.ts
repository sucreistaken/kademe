import type { CandidateItem } from "@/lib/exam/safe";
import { promptSaidByPart } from "./part-instruction";

/*
 * The compact question rows of a Teil listening page (prototype 2026-12-14, `.lq`): one white row per question, the
 * statement or question stem on the start side, a small state mark, the options on the end side (under the stem when
 * the row is narrow). Pure helpers, so the row look can be tested without a browser.
 */

/** How a listening question is drawn: a true/false row, a one-answer choice row, or the full question view. */
export type ListenRowKind = "tf" | "choice" | "other";

export function listenRowKind(item: Pick<CandidateItem, "content">): ListenRowKind {
  const c = item.content;
  if (c.kind === "TFNG") return "tf";
  if (c.kind === "CHOICE" && !c.multiple && !c.options.some((o) => o.image)) return "choice";
  return "other";
}

/** Options short enough (up to four, each 20 letters or fewer) to stand side by side; longer ones are stacked. */
export function sideBySide(texts: readonly string[]): boolean {
  return texts.length > 0 && texts.length <= 4 && texts.every((t) => t.trim().length <= 20);
}

/**
 * The look of one option: `open` (yellow, the question has no answer yet), `on` (blue with a check, the one picked) or
 * `idle` (white, another option of an answered question). It says answered or not, never right or wrong.
 */
export type OptionTone = "open" | "on" | "idle";

export function optionTone(picked: boolean, answered: boolean): OptionTone {
  return picked ? "on" : answered ? "idle" : "open";
}

/** Prompts that only say how to answer a true/false row ("Richtig oder falsch?"): the buttons say it already. */
const ANSWER_HOW = /^(richtig\s+oder\s+falsch|ja\s+oder\s+nein|stimmt\s+das)\s*[?.!]?$/iu;

/**
 * Whether a true/false question's own prompt is shown above its statement rows: only when it adds something, not when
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
