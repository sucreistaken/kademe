import { nextOpenTurn } from "@/lib/exam/dialog-answer";
import type { ItemAnswer } from "@/lib/exam/types";

/**
 * How much of one item the student has filled in, counted in sub-answers: one
 * per true/false statement, gap or matching row, and one for a choice, a text
 * or a recording. Pure and shared, so the question screen, the review step
 * and the server's progress strip count the same way.
 *
 * Takes the item's content shape only (the student's `CandidateContent` and
 * the server's snapshot content both fit); keys never come into it.
 */
export type ProgressContent =
  | { kind: "CHOICE" }
  | { kind: "TFNG"; statements: ReadonlyArray<{ id: string }> }
  | { kind: "GAP"; gaps: ReadonlyArray<{ id: string }> }
  | { kind: "MATCHING"; left: ReadonlyArray<{ id: string }> }
  | { kind: "SHORT_TEXT" | "WRITING" }
  /** `dialog`: a dialogue (plan 2026-12-04 step 6); `next` only in the browser's payload, absent on the server's snapshot. */
  | { kind: "SPEAKING"; dialog?: { turns: ReadonlyArray<unknown>; next?: number | null } };

export type AnswerProgress = { filled: number; total: number };

export type ProgressState = "EMPTY" | "PARTIAL" | "COMPLETE";

const TFNG_VALUES: ReadonlySet<string> = new Set(["R", "F", "NG"]);

const filledText = (value: unknown): boolean => typeof value === "string" && value.trim().length > 0;

/**
 * The open turn of a dialogue, or null once every turn is closed. In the browser: the server's open turn from the
 * payload (`next`, the item state at load; the payload's answer never carries the turns), then the first turn from
 * there on that the page has not recorded as closed since (`answer.turns`, written only after the server confirmed
 * the turn). The two halves add up: after a reload the page's record starts empty, and the turns before `next` are
 * closed by the server's word. On the server (no `next`): the stored answer's first open turn.
 */
export function dialogOpenTurn(dialog: { turns: ReadonlyArray<unknown>; next?: number | null; live?: boolean }, answer: ItemAnswer | null | undefined): number | null {
  if (dialog.next === null) return null;
  // A live dialogue's moves are not its steps: it is over only when the server said so (the page records the end).
  if (dialog.live) return answer?.dialogLive?.ended ? null : liveOpenMove(answer, dialog.next ?? 0);
  return nextOpenTurn(answer, dialog.turns.length, dialog.next ?? 0);
}

/** The first move from `from` on that the page has not recorded as closed (the next one to ask for when all are). */
function liveOpenMove(answer: ItemAnswer | null | undefined, from: number): number {
  let m = Math.max(0, from);
  while (answer?.turns?.[m] && (answer.turns[m].mediaAssetId || answer.turns[m].text?.trim() || answer.turns[m].closedEmpty)) m++;
  return m;
}

/** A dialogue is answered once every turn is closed (P3.4), with any mix of recorded, typed and empty turns. */
export function dialogDone(dialog: { turns: ReadonlyArray<unknown>; next?: number | null }, answer: ItemAnswer | null | undefined): boolean {
  return dialogOpenTurn(dialog, answer) === null;
}

export function answerProgress(content: ProgressContent, answer: ItemAnswer | null | undefined): AnswerProgress {
  const a = answer ?? {};
  switch (content.kind) {
    case "CHOICE":
      return { filled: (a.choiceIds?.length ?? 0) > 0 ? 1 : 0, total: 1 };
    case "TFNG":
      return {
        filled: content.statements.filter((s) => TFNG_VALUES.has(a.tfng?.[s.id] ?? "")).length,
        total: content.statements.length,
      };
    case "GAP":
      return { filled: content.gaps.filter((g) => filledText(a.gaps?.[g.id])).length, total: content.gaps.length };
    case "MATCHING":
      // A row set back to "Seçin" is stored as "": it is empty, not answered.
      return { filled: content.left.filter((l) => filledText(a.matches?.[l.id])).length, total: content.left.length };
    case "SPEAKING":
      if (content.dialog) return { filled: dialogDone(content.dialog, a) ? 1 : 0, total: 1 };
      return { filled: filledText(a.text) || !!a.mediaAssetId ? 1 : 0, total: 1 };
    default:
      return { filled: filledText(a.text) || !!a.mediaAssetId ? 1 : 0, total: 1 };
  }
}

export function progressState({ filled, total }: AnswerProgress): ProgressState {
  if (filled <= 0) return "EMPTY";
  return filled >= total ? "COMPLETE" : "PARTIAL";
}
