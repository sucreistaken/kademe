import type { MoveTo } from "@/lib/exam/navigation";

/**
 * Moving around when several questions share a page: one recording and its questions, or a Teil part with its texts
 * or recordings and all its questions. Pure, so it is tested without a browser. The server decides what a group is
 * (src/lib/exam/page-group.ts); the screen only knows the sequences.
 */

/** The sequences on screen, ascending: the group, or just the one item. */
export function memberSequences(group: ReadonlyArray<{ sequence: number }> | null | undefined, anchor: number): number[] {
  const own = group && group.length > 0 ? group.map((g) => g.sequence) : [anchor];
  return [...new Set(own)].sort((a, b) => a - b);
}

/** The first item after the group, or null when the group ends the section ("Next" then opens the review). */
export function nextAfterGroup(sequences: readonly number[], members: readonly number[]): number | null {
  if (members.length === 0) return null;
  const last = Math.max(...members);
  const inGroup = new Set(members);
  const after = sequences.filter((s) => s > last && !inGroup.has(s));
  return after.length ? Math.min(...after) : null;
}

/** The item before the group, or null at the start of the section. */
export function prevBeforeGroup(sequences: readonly number[], members: readonly number[]): number | null {
  if (members.length === 0) return null;
  const first = Math.min(...members);
  const inGroup = new Set(members);
  const before = sequences.filter((s) => s < first && !inGroup.has(s));
  return before.length ? Math.max(...before) : null;
}

/** Whether a move leaves the page the student is on (a jump inside the group does not). */
export function leavesGroup(members: readonly number[], to: MoveTo): boolean {
  return to === "REVIEW" || !members.includes(to);
}

/** The first and last number shown in the header, e.g. questions 5 to 8. */
export function memberRange(members: readonly number[]): { from: number; to: number } {
  return { from: Math.min(...members), to: Math.max(...members) };
}

/**
 * How the questions under one text of a Teil part page are named above it: one number, a run ("Questions 3-5"), or a
 * list when two sets share the text and their questions are not consecutive ("Questions 1, 6").
 */
export type QuestionsCaption = { kind: "one"; n: number } | { kind: "range"; from: number; to: number } | { kind: "list"; list: string };

export function questionsCaption(numbers: readonly number[]): QuestionsCaption | null {
  const sorted = [...new Set(numbers)].sort((a, b) => a - b);
  if (sorted.length === 0) return null;
  if (sorted.length === 1) return { kind: "one", n: sorted[0] };
  const consecutive = sorted.every((n, i) => i === 0 || n === sorted[i - 1] + 1);
  return consecutive ? { kind: "range", from: sorted[0], to: sorted[sorted.length - 1] } : { kind: "list", list: sorted.join(", ") };
}

/**
 * The instructions a Teil part page shows once under the part's name: each distinct one, in page order, with the
 * prompt of the first question it stands over (so PartHeader can leave out one the prompt already says). One set: one
 * instruction; a part of two sets with different instructions: both.
 */
export function partInstructions<T extends { prompt: string; part?: { instruction: string } }>(items: readonly T[]): Array<{ instruction: string; prompt: string }> {
  const out: Array<{ instruction: string; prompt: string }> = [];
  for (const it of items) {
    const instruction = it.part?.instruction ?? "";
    if (!out.some((o) => o.instruction === instruction)) out.push({ instruction, prompt: it.prompt });
  }
  return out;
}
