import {
  DIALOG_CLOSE_PATH,
  DIALOG_TEXT_PATH,
  DIALOG_TURN_PATH,
  type DialogCloseRequest,
  type DialogLiveTurn,
  type DialogTextRequest,
  type DialogTextResponse,
  type DialogTurnRequest,
  type DialogTurnResponse,
} from "@/lib/exam/dialog-answer";
import { dialogOpenTurn } from "./answer-progress";
import { DIALOG_EARLIEST_STOP_MS } from "@/lib/exam/teil/dialog";
import type { DialogTurnAnswer, ItemAnswer } from "@/lib/exam/types";
import type { SpeakingPhase } from "./speaking-flow";

/*
 * The pure side of a dialogue task on the candidate's screen (plan 2026-12-04 step 6, P3.2): where the candidate is in
 * the conversation and what each event does to it. DialogTask.tsx drives it with the turn route's answers, the line's
 * audio and the recorder. Nothing here touches the DOM; the three route calls take their `send` and clock as arguments,
 * so every path, the route contract included, is tested offline with a fake fetch.
 *
 * One turn: LOADING (the server decides and serves the partner's line), LISTENING (the line plays once by itself),
 * ANSWERING (the recorder starts, then the turn's clock runs), SAVING (the recording is uploaded), then the next turn's
 * LOADING, or DONE after the last one. FAILED holds a failed save (typed answer or an empty close) or a request that
 * did not get through (retry).
 */

export type DialogPhase = "PREPARE" | "LOADING" | "LISTENING" | "ANSWERING" | "SAVING" | "FAILED" | "DONE";

/** LINE: the line could not be played (loading again); SAVE: the answer could not be recorded or sent; NETWORK: the line could not be asked for. */
export type DialogError = "LINE" | "SAVE" | "NETWORK";

export type DialogFlow = {
  phase: DialogPhase;
  /** The turn in progress, 0 based; `turns` once the dialogue is over. */
  turn: number;
  turns: number;
  /** When the phase began (ms since the epoch); while answering, when the recorder started (`live`). */
  since: number;
  /** The partner's line as text: only when its audio failed to play twice (D7). Never anything else. */
  lineText: string | null;
  /** The line of this turn was already served twice and is not played again (a reload): the candidate answers at once. */
  heard: boolean;
  /** Answering: the recorder runs, so the turn's clock runs. */
  live: boolean;
  /** A line of this turn failed to play: every further request of the turn says so (`failedLoad`). */
  failedLoad: boolean;
  error: DialogError | null;
  /**
   * A live partner (spec 2026-12-11): `turn` counts moves, the server says when the conversation is over (`live.end`),
   * and `move` is what the screen shows of the move being played or answered (step, "Now: ...", the line's text).
   */
  liveMode: boolean;
  move: DialogLiveTurn | null;
};

export type DialogEvent =
  /** Begin the conversation (the button or the end of the preparation), or ask again after a failed request. */
  | { type: "START"; at: number }
  /** The turn route's answer: the line's audio, or its text after two failed plays, or neither (already heard). */
  | { type: "LINE"; src: string | null; text: string | null; at: number; live?: DialogLiveTurn }
  | { type: "LINE_ENDED"; at: number }
  | { type: "LINE_FAILED"; at: number }
  /** The recorder of the answer has started. */
  | { type: "RECORDING"; at: number }
  /** "End answer", from DIALOG_EARLIEST_STOP_MS on. */
  | { type: "STOP"; at: number }
  | { type: "TIME_UP"; at: number }
  | { type: "SAVED"; at: number }
  | { type: "SAVE_FAILED"; at: number }
  /** The turn was closed without a recording (typed answer or "go on without an answer"). */
  | { type: "CLOSED"; at: number }
  /** The turn request failed; `line` when the server had no audio to play (the next request says the line failed). */
  | { type: "NETWORK_FAILED"; at: number; line?: boolean };

const TURN_RESET = { lineText: null, heard: false, live: false, failedLoad: false, error: null } as const;

/** The flow after a reload or on first arrival: the preparation, the open turn (resume), or the end. */
export function initialDialogFlow(view: { turns: number; next: number | null; live?: boolean }, now: number): DialogFlow {
  const base: DialogFlow = { phase: "PREPARE", turn: 0, turns: view.turns, since: now, ...TURN_RESET, liveMode: !!view.live, move: null };
  if (view.next === null) return { ...base, phase: "DONE", turn: view.turns };
  if (view.next > 0) return { ...base, phase: "LOADING", turn: view.next };
  return base;
}

/** After turn `turn` closed: the next turn's line, or the end (a live dialogue asks the server, which knows). */
function nextTurn(flow: DialogFlow, at: number): DialogFlow {
  const turn = flow.turn + 1;
  if (!flow.liveMode && turn >= flow.turns) return { ...flow, phase: "DONE", turn: flow.turns, since: at, ...TURN_RESET };
  return { ...flow, phase: "LOADING", turn, since: at, ...TURN_RESET };
}

export function dialogReducer(flow: DialogFlow, event: DialogEvent): DialogFlow {
  const { phase } = flow;
  switch (event.type) {
    case "START":
      if (phase === "PREPARE") return { ...flow, phase: "LOADING", since: event.at, error: null };
      if (phase === "FAILED" && flow.error === "NETWORK") return { ...flow, phase: "LOADING", since: event.at, error: null };
      return flow;
    case "LINE": {
      if (phase !== "LOADING") return flow;
      const move = event.live ?? null;
      if (move?.end) return { ...flow, phase: "DONE", since: event.at, ...TURN_RESET, move: null };
      if (event.src) return { ...flow, phase: "LISTENING", since: event.at, lineText: null, heard: false, live: false, error: null, move };
      return { ...flow, phase: "ANSWERING", since: event.at, lineText: event.text, heard: event.text === null, live: false, error: null, move };
    }
    case "LINE_ENDED":
      return phase === "LISTENING" ? { ...flow, phase: "ANSWERING", since: event.at, live: false } : flow;
    case "LINE_FAILED":
      return phase === "LISTENING" ? { ...flow, phase: "LOADING", since: event.at, failedLoad: true, error: "LINE" } : flow;
    case "RECORDING":
      return phase === "ANSWERING" && !flow.live ? { ...flow, since: event.at, live: true } : flow;
    case "STOP":
      return canEndAnswer(flow, event.at) ? { ...flow, phase: "SAVING", since: event.at } : flow;
    case "TIME_UP":
      return phase === "ANSWERING" && flow.live ? { ...flow, phase: "SAVING", since: event.at } : flow;
    case "SAVED":
      return phase === "SAVING" ? nextTurn(flow, event.at) : flow;
    case "SAVE_FAILED":
      return phase === "LISTENING" || phase === "ANSWERING" || phase === "SAVING" ? { ...flow, phase: "FAILED", since: event.at, live: false, error: "SAVE" } : flow;
    case "CLOSED":
      return phase === "FAILED" ? nextTurn(flow, event.at) : flow;
    case "NETWORK_FAILED":
      return phase === "LOADING" ? { ...flow, phase: "FAILED", since: event.at, error: "NETWORK", failedLoad: flow.failedLoad || !!event.line } : flow;
  }
}

/** `total` minus the time since `since`, never below 0 nor above `total` (a clock read before the phase began). */
const leftOf = (since: number, totalMs: number, now: number) => Math.min(totalMs, Math.max(0, since + totalMs - now));

/** The preparation time left (ms). */
export function prepareLeftMs(flow: DialogFlow, thinkSeconds: number, now: number): number {
  return flow.phase === "PREPARE" ? leftOf(flow.since, thinkSeconds * 1000, now) : 0;
}

/** The turn's answer time left (ms): the whole time until the recorder runs, then counted from its start. */
export function answerLeftMs(flow: DialogFlow, answerSeconds: number, now: number): number {
  if (flow.phase !== "ANSWERING") return 0;
  if (!flow.live) return answerSeconds * 1000;
  return leftOf(flow.since, answerSeconds * 1000, now);
}

/** "End answer" may be pressed: the recorder runs and has run for DIALOG_EARLIEST_STOP_MS (D16). */
export function canEndAnswer(flow: DialogFlow, now: number): boolean {
  return flow.phase === "ANSWERING" && flow.live && now - flow.since >= DIALOG_EARLIEST_STOP_MS;
}

/** The turn route's request body for the turn being loaded. */
export function turnRequest(flow: DialogFlow, where: { sectionPosition: number; sequence: number }): DialogTurnRequest {
  return { sectionPosition: where.sectionPosition, sequence: where.sequence, turn: flow.turn, ...(flow.failedLoad ? { failedLoad: true } : {}) };
}

/**
 * The phase the exam's bottom bar follows (exam-bar.ts `speakingBarMode`). It waits through the whole conversation,
 * so the dialogue is never skipped by accident (D16): preparing reads as preparing, every turn and a failed answer
 * (closed in the panel) as recording. Saving the last answer reads as saving; the end offers the way on. Only a turn
 * that could not be asked for gives the usual pair back (skip or continue), so a lost connection is never a dead end.
 */
export function dialogBarPhase(flow: DialogFlow): SpeakingPhase {
  switch (flow.phase) {
    case "PREPARE":
      return "THINKING";
    case "SAVING":
      // A live dialogue does not know its last move until the server says so: it keeps waiting.
      return !flow.liveMode && flow.turn >= flow.turns - 1 ? "UPLOADING" : "RECORDING";
    case "DONE":
      return "DONE";
    case "FAILED":
      return flow.error === "NETWORK" ? "FAILED" : "RECORDING";
    default:
      return "RECORDING";
  }
}

/** Where the dialogue is, as every candidate route names it. */
export type DialogWhere = { sectionPosition: number; sequence: number };

/** A candidate route call (`apiSend` with the token bound): resolves with the body, throws an error carrying the route's `code`. */
export type DialogSend = <T>(path: string, body: unknown) => Promise<T>;

/** The route that opens a recording (the speaking task's), here with the turn it answers (P1.3). */
export const DIALOG_MEDIA_INIT_PATH = "/exam/media/init";

const codeOf = (err: unknown): string | undefined => (err as { code?: string } | null)?.code;

/**
 * Asks the turn route for the line of the turn being loaded; the answer comes back as the flow's next event: the line
 * (its audio, its text after two failed plays, or neither), or a failed request (`line` when the server had no audio).
 */
export async function requestLine(send: DialogSend, flow: DialogFlow, where: DialogWhere, now: () => number): Promise<DialogEvent> {
  try {
    const res = await send<DialogTurnResponse>(DIALOG_TURN_PATH, turnRequest(flow, where));
    return { type: "LINE", src: res.src, text: res.text, at: now(), ...(res.live ? { live: res.live } : {}) };
  } catch (err) {
    return { type: "NETWORK_FAILED", at: now(), line: codeOf(err) === "NO_AUDIO" };
  }
}

/**
 * Closes the open turn without a recording, with the typed answer (trimmed) or without one. A turn the server already
 * holds a recording for is closed too (TURN_HAS_RECORDING). On success: the page's own record of the turn and the
 * flow's CLOSED event; null when the request did not get through (the candidate tries again).
 */
export async function closeTurn(
  send: DialogSend,
  flow: DialogFlow,
  where: DialogWhere,
  text: string | null,
  now: () => number,
): Promise<{ entry: DialogTurnAnswer; event: DialogEvent } | null> {
  const clean = text?.trim() ?? "";
  const body: DialogCloseRequest = { sectionPosition: where.sectionPosition, sequence: where.sequence, turn: flow.turn, ...(clean ? { text: clean } : {}) };
  try {
    await send(DIALOG_CLOSE_PATH, body);
  } catch (err) {
    if (codeOf(err) !== "TURN_HAS_RECORDING") return null;
  }
  return { entry: clean ? { text: clean } : { closedEmpty: true }, event: { type: "CLOSED", at: now() } };
}

/** The body that opens the recording of a turn's answer (the recorder adds its `mime`). */
export function mediaInitBody(where: DialogWhere, turn: number): { sectionPosition: number; sequence: number; turn: number } {
  return { sectionPosition: where.sectionPosition, sequence: where.sequence, turn };
}

/**
 * The turn to resume at when the task opens: the dialogue's open turn as the bottom bar counts it (`dialogOpenTurn`:
 * the server's open turn from the payload, then the page's own record of the turns the server confirmed since). Null
 * when every turn is closed.
 */
export function dialogResumeTurn(dialog: { turns: ReadonlyArray<unknown>; next: number | null }, answer: ItemAnswer | null | undefined): number | null {
  return dialogOpenTurn(dialog, answer);
}

/** A copy of the answer with turn `turn` recorded as closed (this page's own record; the server ignores it). */
export function withClosedTurn(answer: ItemAnswer, turn: number, entry: DialogTurnAnswer): ItemAnswer {
  const turns: DialogTurnAnswer[] = Array.from({ length: Math.max(answer.turns?.length ?? 0, turn + 1) }, (_, k) => answer.turns?.[k] ?? {});
  turns[turn] = entry;
  return { ...answer, turns };
}

/** The step bar of a dialogue: the step in progress (0 based) and how many there are, for the scripted and the live partner. */
export function dialogStep(flow: DialogFlow): { step: number; steps: number } {
  if (!flow.liveMode) return { step: flow.turn, steps: flow.turns };
  if (flow.phase === "DONE") return { step: flow.turns, steps: flow.turns };
  return { step: flow.move?.step ?? Math.min(flow.turn, flow.turns - 1), steps: flow.move?.steps ?? flow.turns };
}

/** "Show text" of the live move being played or answered (B2 and C1): its text, or null when the request failed. */
export async function requestMoveText(send: DialogSend, flow: DialogFlow, where: DialogWhere): Promise<string | null> {
  const body: DialogTextRequest = { sectionPosition: where.sectionPosition, sequence: where.sequence, turn: flow.turn };
  try {
    return (await send<DialogTextResponse>(DIALOG_TEXT_PATH, body)).text;
  } catch {
    return null;
  }
}
