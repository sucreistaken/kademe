import { createContext } from "react";
import type { CandidateItem } from "@/lib/exam/safe";

/*
 * "Choose one option" said once (user 2026-12-15: "bir yerde yazsın yukarda"): when every question on a page is a
 * one-answer choice, the page says the note once above them, like the one line over a heading list ("Which one fits
 * Text 3?"), and the questions leave their own note out. A page that mixes kinds keeps the note per question.
 */

/** True inside a page that already says "Choose one option" above its questions. */
export const PickNoteAbove = createContext(false);

/** Whether a page's questions are all one-answer choices, so the note is said once above them. */
export function onePickNote(items: ReadonlyArray<Pick<CandidateItem, "content">>): boolean {
  return items.length > 0 && items.every((it) => it.content.kind === "CHOICE" && !it.content.multiple);
}
