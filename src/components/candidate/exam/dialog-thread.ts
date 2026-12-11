import type { DialogFlow } from "./dialog-flow";

/*
 * The dialogue as a chat thread (user 2026-12-11: "is it really a two-way conversation?"): the partner's lines on the
 * start side, the candidate's answers on the end side, newest at the bottom. Pure: built from the flow and the page's own
 * log of this visit (what each line said when the page was allowed to show it, and how each answer was closed).
 *
 * Nothing here shows more than the page already knew: a scripted line's text is never in the log (the server never
 * sends it, except as text after two failed plays); a live line's text only when the server sent it (A1 to B1, or
 * "Show text" at B2 and C1). The candidate's words are not transcribed on this page: a recorded answer is drawn as
 * "Answer recorded" with its length, a typed one with its text.
 */

export type ThreadAnswer = { kind: "recorded"; ms: number | null } | { kind: "typed"; text: string } | { kind: "empty" };

/** What this page saw of each turn (move) during this visit. */
export type ThreadLog = Record<number, { line?: string; lineIsFallback?: boolean; answer?: ThreadAnswer }>;

export type PartnerState = "thinking" | "speaking" | "heard";
export type AnswerState = "speaking" | "saving" | "done";

export type ThreadEntry =
  /** Turns answered before this page was opened (a reload): their answers are saved, their contents not on this page. */
  | { kind: "earlier" }
  | { kind: "partner"; turn: number; state: PartnerState; text: string | null; fallback: boolean; current: boolean }
  | { kind: "you"; turn: number; state: AnswerState; answer: ThreadAnswer | null };

/** The text of the line being played or answered, as far as the page may show it. */
export function currentLineText(flow: DialogFlow, shown: string | null): { text: string | null; fallback: boolean } {
  if (flow.lineText) return { text: flow.lineText, fallback: true };
  if (flow.liveMode && flow.move) return { text: flow.move.say ?? shown, fallback: false };
  return { text: null, fallback: false };
}

/**
 * The thread: the turns closed during this visit (from `firstTurn`, where the page opened), then the turn in progress.
 * `shown`: the text asked for with "Show text" for the move on screen.
 */
export function dialogThread(flow: DialogFlow, log: ThreadLog, firstTurn: number, shown: string | null = null): ThreadEntry[] {
  const out: ThreadEntry[] = [];
  if (firstTurn > 0) out.push({ kind: "earlier" });
  const { phase } = flow;
  // Every turn before the one in progress is closed (at the end, `turn` is past the last one).
  for (let k = firstTurn; k < flow.turn; k++) {
    const entry = log[k] ?? {};
    out.push({ kind: "partner", turn: k, state: "heard", text: entry.line ?? null, fallback: !!entry.lineIsFallback, current: false });
    out.push({ kind: "you", turn: k, state: "done", answer: entry.answer ?? { kind: "recorded", ms: null } });
  }
  if (phase === "PREPARE" || phase === "DONE") return out;
  const turn = flow.turn;
  if (phase === "LOADING" || (phase === "FAILED" && flow.error === "NETWORK")) {
    out.push({ kind: "partner", turn, state: "thinking", text: null, fallback: false, current: true });
    return out;
  }
  const line = currentLineText(flow, shown);
  const text = line.text ?? log[turn]?.line ?? null;
  out.push({ kind: "partner", turn, state: phase === "LISTENING" ? "speaking" : "heard", text, fallback: line.fallback, current: true });
  if (phase === "ANSWERING" && flow.live) out.push({ kind: "you", turn, state: "speaking", answer: null });
  if (phase === "SAVING") out.push({ kind: "you", turn, state: "saving", answer: null });
  return out;
}

/** "0:12": an answer's length for its bubble. */
export function answerLength(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
