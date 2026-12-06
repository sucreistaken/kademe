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
 * Where a Teil part page says each of its sets' instructions (lead 2026-12-07): directly above the first question
 * that carries it, in page order, said once (two halves of one task share theirs). Keyed by that question's
 * sequence, with its prompt (so the page can leave out an instruction the prompt already says). A question without an
 * instruction gets none.
 */
export function instructionsAbove<T extends { sequence: number; prompt: string; part?: { instruction: string } }>(
  items: readonly T[],
): Map<number, { instruction: string; prompt: string }> {
  const out = new Map<number, { instruction: string; prompt: string }>();
  const said = new Set<string>();
  for (const it of items) {
    const instruction = it.part?.instruction ?? "";
    if (!instruction.trim() || said.has(instruction)) continue;
    said.add(instruction);
    out.set(it.sequence, { instruction, prompt: it.prompt });
  }
  return out;
}

/**
 * The text chips of a Teil reading part page (lead 2026-12-07): over each run of questions, in page order, that share
 * one text, the number of that text within the part (1, 2, 3 as the pane shows them). Keyed by the run's first
 * question. A question under no text starts no run.
 */
export function textRuns(order: readonly number[], texts: ReadonlyArray<{ sequences: readonly number[] }>): Map<number, number> {
  const out = new Map<number, number>();
  let previous: number | null = null;
  for (const sequence of order) {
    const index = texts.findIndex((x) => x.sequences.includes(sequence));
    const n = index === -1 ? null : index + 1;
    if (n !== null && n !== previous) out.set(sequence, n);
    previous = n;
  }
  return out;
}
