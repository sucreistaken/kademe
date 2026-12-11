import { afterEach, describe, expect, it, vi } from "vitest";
import { apiSend } from "@/lib/client/api";
import { ChunkedUploader, pickChunkedRecorderMime } from "@/lib/client/recorder";
import { DIALOG_CLOSE_PATH, DIALOG_TURN_PATH, type DialogTurnRequest, type DialogTurnResponse } from "@/lib/exam/dialog-answer";
import { DIALOG_EARLIEST_STOP_MS } from "@/lib/exam/teil/dialog";
import {
  answerLeftMs,
  canEndAnswer,
  closeTurn,
  DIALOG_MEDIA_INIT_PATH,
  dialogBarPhase,
  dialogReducer,
  dialogResumeTurn,
  initialDialogFlow,
  mediaInitBody,
  prepareLeftMs,
  requestLine,
  turnRequest,
  type DialogEvent,
  type DialogFlow,
  type DialogSend,
  withClosedTurn,
} from "./dialog-flow";
import { answerProgress } from "./answer-progress";
import { speakingBarMode, speakingFooter } from "./exam-bar";
import type { TypedT } from "@/i18n/candidate-client";
import type { ItemAnswer } from "@/lib/exam/types";

const run = (flow: DialogFlow, events: DialogEvent[]) => events.reduce(dialogReducer, flow);

/** One turn that plays its line, records and saves, starting at `at`. */
const turnEvents = (at: number): DialogEvent[] => [
  { type: "LINE", src: "/audio/line.mp3", text: null, at },
  { type: "LINE_ENDED", at: at + 4000 },
  { type: "RECORDING", at: at + 4300 },
  { type: "STOP", at: at + 20_000 },
  { type: "SAVED", at: at + 21_000 },
];

describe("the dialogue flow", () => {
  it("starts with the preparation, resumes at an open turn after a reload, and is done when no turn is open", () => {
    expect(initialDialogFlow({ turns: 5, next: 0 }, 10)).toMatchObject({ phase: "PREPARE", turn: 0, turns: 5, since: 10, error: null });
    expect(initialDialogFlow({ turns: 5, next: 2 }, 10)).toMatchObject({ phase: "LOADING", turn: 2, since: 10 });
    expect(initialDialogFlow({ turns: 5, next: null }, 10)).toMatchObject({ phase: "DONE", turn: 5 });
  });

  it("walks five turns from the preparation to the end", () => {
    let flow = dialogReducer(initialDialogFlow({ turns: 5, next: 0 }, 0), { type: "START", at: 1000 });
    expect(flow).toMatchObject({ phase: "LOADING", turn: 0 });
    for (let k = 0; k < 5; k++) {
      expect(flow).toMatchObject({ phase: "LOADING", turn: k });
      const at = 2000 + k * 30_000;
      flow = dialogReducer(flow, turnEvents(at)[0]);
      expect(flow.phase).toBe("LISTENING");
      flow = dialogReducer(flow, turnEvents(at)[1]);
      expect(flow).toMatchObject({ phase: "ANSWERING", live: false });
      flow = dialogReducer(flow, turnEvents(at)[2]);
      expect(flow).toMatchObject({ phase: "ANSWERING", live: true, since: at + 4300 });
      flow = run(flow, turnEvents(at).slice(3));
    }
    expect(flow).toMatchObject({ phase: "DONE", turn: 5, error: null });
  });

  it("goes straight to answering when the line comes without audio and without text (already heard twice)", () => {
    const flow = run(initialDialogFlow({ turns: 4, next: 1 }, 0), [{ type: "LINE", src: null, text: null, at: 50 }]);
    expect(flow).toMatchObject({ phase: "ANSWERING", heard: true, lineText: null, live: false });
  });

  it("shows the line as text when the server sends it as text, and answers right away", () => {
    const flow = run(initialDialogFlow({ turns: 4, next: 1 }, 0), [{ type: "LINE", src: null, text: "Wann hast du Zeit?", at: 50 }]);
    expect(flow).toMatchObject({ phase: "ANSWERING", heard: false, lineText: "Wann hast du Zeit?" });
  });

  it("loads the line again, flagged as failed, when it could not be played", () => {
    const flow = run(initialDialogFlow({ turns: 4, next: 1 }, 0), [
      { type: "LINE", src: "/a.mp3", text: null, at: 50 },
      { type: "LINE_FAILED", at: 60 },
    ]);
    expect(flow).toMatchObject({ phase: "LOADING", turn: 1, failedLoad: true, error: "LINE", since: 60 });
    expect(turnRequest(flow, { sectionPosition: 5, sequence: 3 })).toEqual({ sectionPosition: 5, sequence: 3, turn: 1, failedLoad: true });
    // The flag stays for the rest of the turn, so a retry after a dropped request still asks for the text.
    const retried = run(flow, [{ type: "NETWORK_FAILED", at: 70 }, { type: "START", at: 80 }]);
    expect(turnRequest(retried, { sectionPosition: 5, sequence: 3 })).toEqual({ sectionPosition: 5, sequence: 3, turn: 1, failedLoad: true });
  });

  it("asks without the failure flag while nothing has failed", () => {
    const flow = run(initialDialogFlow({ turns: 4, next: 0 }, 0), [{ type: "START", at: 5 }]);
    expect(turnRequest(flow, { sectionPosition: 2, sequence: 9 })).toEqual({ sectionPosition: 2, sequence: 9, turn: 0 });
  });

  it("treats the end of the answer time like a stop, but only once the recorder runs", () => {
    const answering = run(initialDialogFlow({ turns: 4, next: 1 }, 0), [
      { type: "LINE", src: "/a.mp3", text: null, at: 0 },
      { type: "LINE_ENDED", at: 1000 },
    ]);
    expect(dialogReducer(answering, { type: "TIME_UP", at: 99_000 }).phase).toBe("ANSWERING");
    const live = dialogReducer(answering, { type: "RECORDING", at: 1200 });
    expect(dialogReducer(live, { type: "TIME_UP", at: 26_200 })).toMatchObject({ phase: "SAVING", turn: 1 });
  });

  it("ignores a stop in the first seconds of an answer", () => {
    const live = run(initialDialogFlow({ turns: 4, next: 1 }, 0), [
      { type: "LINE", src: null, text: null, at: 0 },
      { type: "RECORDING", at: 1000 },
    ]);
    expect(canEndAnswer(live, 1000 + DIALOG_EARLIEST_STOP_MS - 1)).toBe(false);
    expect(dialogReducer(live, { type: "STOP", at: 1000 + DIALOG_EARLIEST_STOP_MS - 1 }).phase).toBe("ANSWERING");
    expect(canEndAnswer(live, 1000 + DIALOG_EARLIEST_STOP_MS)).toBe(true);
    expect(dialogReducer(live, { type: "STOP", at: 1000 + DIALOG_EARLIEST_STOP_MS }).phase).toBe("SAVING");
  });

  it("offers the typed answer after a failed save, and moves on once the turn is closed", () => {
    const failed = run(initialDialogFlow({ turns: 2, next: 1 }, 0), [
      { type: "LINE", src: null, text: null, at: 0 },
      { type: "RECORDING", at: 100 },
      { type: "STOP", at: 9000 },
      { type: "SAVE_FAILED", at: 9500 },
    ]);
    expect(failed).toMatchObject({ phase: "FAILED", error: "SAVE", turn: 1 });
    expect(dialogReducer(failed, { type: "CLOSED", at: 12_000 })).toMatchObject({ phase: "DONE", turn: 2, error: null });
    // A recorder that never starts fails the same way.
    const notStarted = run(initialDialogFlow({ turns: 2, next: 0 }, 0), [
      { type: "START", at: 1 },
      { type: "LINE", src: "/a.mp3", text: null, at: 2 },
      { type: "LINE_ENDED", at: 3 },
      { type: "SAVE_FAILED", at: 4 },
    ]);
    expect(notStarted).toMatchObject({ phase: "FAILED", error: "SAVE", turn: 0 });
    expect(dialogReducer(notStarted, { type: "CLOSED", at: 5 })).toMatchObject({ phase: "LOADING", turn: 1, failedLoad: false, heard: false, lineText: null });
  });

  it("offers a retry when the line could not be asked for", () => {
    const failed = run(initialDialogFlow({ turns: 3, next: 2 }, 0), [{ type: "NETWORK_FAILED", at: 10 }]);
    expect(failed).toMatchObject({ phase: "FAILED", error: "NETWORK", turn: 2 });
    expect(dialogReducer(failed, { type: "START", at: 20 })).toMatchObject({ phase: "LOADING", turn: 2, error: null, since: 20 });
    // A failed save is not retried by a new request: it is closed by a typed answer or an empty close.
    const saveFailed: DialogFlow = { ...failed, error: "SAVE" };
    expect(dialogReducer(saveFailed, { type: "START", at: 20 })).toBe(saveFailed);
  });

  it("marks the next request as failed when the server had no audio for the line", () => {
    const failed = run(initialDialogFlow({ turns: 3, next: 1 }, 0), [{ type: "NETWORK_FAILED", at: 10, line: true }]);
    expect(failed).toMatchObject({ phase: "FAILED", error: "NETWORK", failedLoad: true });
  });

  it("resumes at turn 3 after a reload", () => {
    let flow = initialDialogFlow({ turns: 5, next: 3 }, 0);
    expect(flow).toMatchObject({ phase: "LOADING", turn: 3 });
    flow = run(flow, [...turnEvents(100), ...turnEvents(40_000)]);
    expect(flow.phase).toBe("DONE");
  });

  it("leaves the flow unchanged for an event that does not fit the phase", () => {
    const prepare = initialDialogFlow({ turns: 4, next: 0 }, 0);
    for (const event of [
      { type: "LINE", src: "/a.mp3", text: null, at: 1 },
      { type: "LINE_ENDED", at: 1 },
      { type: "STOP", at: 1 },
      { type: "SAVED", at: 1 },
      { type: "CLOSED", at: 1 },
      { type: "RECORDING", at: 1 },
    ] as DialogEvent[])
      expect(dialogReducer(prepare, event)).toBe(prepare);
    const done = initialDialogFlow({ turns: 4, next: null }, 0);
    expect(dialogReducer(done, { type: "START", at: 1 })).toBe(done);
  });
});

describe("the clocks of the dialogue", () => {
  it("count the preparation down from its start", () => {
    const flow = initialDialogFlow({ turns: 5, next: 0 }, 1000);
    expect(prepareLeftMs(flow, 60, 1000)).toBe(60_000);
    expect(prepareLeftMs(flow, 60, 31_000)).toBe(30_000);
    expect(prepareLeftMs(flow, 60, 90_000)).toBe(0);
  });

  it("count a turn's answer time from the moment the recorder runs", () => {
    const waiting = run(initialDialogFlow({ turns: 5, next: 1 }, 0), [{ type: "LINE", src: null, text: null, at: 0 }]);
    expect(answerLeftMs(waiting, 30, 50_000)).toBe(30_000);
    const live = dialogReducer(waiting, { type: "RECORDING", at: 2000 });
    expect(answerLeftMs(live, 30, 12_000)).toBe(20_000);
    expect(answerLeftMs(live, 30, 90_000)).toBe(0);
    // A clock last read before the recorder started never shows more than the whole time.
    expect(answerLeftMs(live, 30, 1000)).toBe(30_000);
    expect(prepareLeftMs(initialDialogFlow({ turns: 5, next: 0 }, 5000), 60, 0)).toBe(60_000);
  });
});

describe("the bottom bar during a dialogue", () => {
  const at = (phase: DialogFlow["phase"], extra: Partial<DialogFlow> = {}): DialogFlow => ({ ...initialDialogFlow({ turns: 3, next: 0 }, 0), phase, ...extra });

  it("waits while the candidate prepares or talks, so the dialogue cannot be skipped by accident", () => {
    expect(dialogBarPhase(at("PREPARE"))).toBe("THINKING");
    for (const phase of ["LOADING", "LISTENING", "ANSWERING", "SAVING"] as const) expect(dialogBarPhase(at(phase, { turn: 1 }))).toBe("RECORDING");
    expect(dialogBarPhase(at("FAILED", { error: "SAVE", turn: 1 }))).toBe("RECORDING");
  });

  it("says it is saving after the last answer and offers the way on when the dialogue is over", () => {
    expect(dialogBarPhase(at("SAVING", { turn: 2 }))).toBe("UPLOADING");
    expect(dialogBarPhase(at("DONE", { turn: 3 }))).toBe("DONE");
  });

  it("keeps a way out when the server cannot be reached", () => {
    expect(dialogBarPhase(at("FAILED", { error: "NETWORK", turn: 1 }))).toBe("FAILED");
  });
});

describe("where a dialogue resumes", () => {
  const dialog = (next: number | null) => ({ turns: [{ answerSeconds: 30 }, { answerSeconds: 30 }, { answerSeconds: 30 }], next });

  it("resumes at the server's open turn, or past it at the first turn this page has not closed", () => {
    expect(dialogResumeTurn(dialog(0), {})).toBe(0);
    expect(dialogResumeTurn(dialog(1), {})).toBe(1);
    expect(dialogResumeTurn(dialog(0), { turns: [{ mediaAssetId: "m1" }, { closedEmpty: true }] })).toBe(2);
    expect(dialogResumeTurn(dialog(2), { turns: [{ mediaAssetId: "m1" }] })).toBe(2);
  });

  it("counts the turns before the server's open turn as closed, and the page's own record from there on", () => {
    // After a reload at turn 1 the page holds no record of turn 0 (the server keeps the turns to itself).
    expect(dialogResumeTurn(dialog(1), { turns: [{}, { text: "Ja, gern." }] })).toBe(2);
    expect(dialogResumeTurn(dialog(1), { turns: [{}, { closedEmpty: true }, { mediaAssetId: "m2" }] })).toBeNull();
  });

  it("is over when the server says so, or every turn from its open turn on is closed on this page", () => {
    expect(dialogResumeTurn(dialog(null), {})).toBeNull();
    expect(dialogResumeTurn(dialog(1), { turns: [{ text: "Ja." }, { mediaAssetId: "m2" }, { closedEmpty: true }] })).toBeNull();
  });
});

/*
 * The conversation against the routes' contract (plan P1.1 to P1.3, dialog-answer.ts), with a fake fetch behind the
 * real `apiSend` and the real `ChunkedUploader.open`: the same calls DialogTask makes, in the same order, without a
 * browser. The fake server keeps the rules the plan gives the routes: a turn is served at most twice, then as text for
 * a request flagged `failedLoad`, else as nothing; a later turn waits until the earlier ones are closed; a turn with a
 * recording refuses a typed close.
 */
const LINE_TEXT = "Am Samstag arbeite ich. Wann hast du Zeit?";
const WHERE = { sectionPosition: 5, sequence: 6 };

type Call = { path: string; body: Record<string, unknown> };

function fakeServer(turns: number, opts: { dropFirstTurnRequestOf?: number; noAudio?: boolean } = {}) {
  const calls: Call[] = [];
  const serves = Array.from({ length: turns }, () => 0);
  const closed = Array.from({ length: turns }, () => false);
  const recorded = Array.from({ length: turns }, () => false);
  let dropped = false;
  const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  const refuse = (code: string) => json(409, { error: code, message: code });
  const fetchMock = vi.fn(async (url: string, init: RequestInit) => {
    expect(url.startsWith("/api/c/tok/")).toBe(true);
    const path = url.slice("/api/c/tok".length);
    const body = JSON.parse(String(init.body)) as Record<string, unknown>;
    calls.push({ path, body });
    const k = Number(body.turn);
    if (path === DIALOG_TURN_PATH) {
      if (opts.dropFirstTurnRequestOf === k && !dropped) {
        dropped = true;
        throw new TypeError("Failed to fetch");
      }
      if (!(k >= 0 && k < turns)) return refuse("TURN_OUT_OF_RANGE");
      if (closed.slice(0, k).some((c) => !c)) return refuse("TURN_NOT_READY");
      if (opts.noAudio) return refuse("NO_AUDIO");
      const base = { turn: k, turns, answerSeconds: 30 };
      if (serves[k] < 2) {
        serves[k] += 1;
        return json(200, { ...base, src: `/signed/line-${k}-${serves[k]}.mp3`, text: null, servesLeft: 2 - serves[k] } satisfies DialogTurnResponse);
      }
      return json(200, { ...base, src: null, text: body.failedLoad ? LINE_TEXT : null, servesLeft: 0 } satisfies DialogTurnResponse);
    }
    if (path === DIALOG_CLOSE_PATH) {
      if (serves[k] === 0) return refuse("TURN_NOT_SERVED");
      if (recorded[k]) return refuse("TURN_HAS_RECORDING");
      closed[k] = true;
      return json(200, { ok: true });
    }
    if (path === DIALOG_MEDIA_INIT_PATH) {
      if (serves[k] === 0) return refuse("TURN_NOT_SERVED");
      if (!String(body.mime).startsWith("audio/")) return refuse("NOT_AUDIO");
      return json(200, { uploadRef: `asset-${k}`, mime: body.mime, minPartBytes: 0, proxy: false, partTargets: [] });
    }
    return refuse("UNKNOWN_PATH");
  });
  vi.stubGlobal("fetch", fetchMock);
  /** The media completion attaches the recording to its turn (P1.3). */
  const complete = (turn: number) => {
    recorded[turn] = true;
    closed[turn] = true;
  };
  return { calls, serves, closed, complete };
}

const send: DialogSend = (path, body) => apiSend("tok", path, body);

/** One recorded answer, as DialogTask records it: open the turn's recording, run it, stop it, upload it. */
async function recordTurn(flow: DialogFlow, server: ReturnType<typeof fakeServer>, clock: { at: number }): Promise<DialogFlow> {
  const uploader = await ChunkedUploader.open("tok", DIALOG_MEDIA_INIT_PATH, mediaInitBody(WHERE, flow.turn), pickChunkedRecorderMime("audio") || "audio/webm");
  expect(uploader.uploadRef).toBe(`asset-${flow.turn}`);
  let next = dialogReducer(flow, { type: "RECORDING", at: (clock.at += 300) });
  next = dialogReducer(next, { type: "STOP", at: (clock.at += 12_000) });
  expect(next.phase).toBe("SAVING");
  server.complete(flow.turn);
  return dialogReducer(next, { type: "SAVED", at: (clock.at += 700) });
}

describe("a conversation against the dialogue routes (fake fetch)", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("serves every turn once, in order, records each answer as audio with its turn, and ends after the last", async () => {
    const server = fakeServer(5);
    const clock = { at: 1000 };
    let flow = dialogReducer(initialDialogFlow({ turns: 5, next: 0 }, 0), { type: "START", at: clock.at });
    const seen: DialogFlow[] = [];
    while (flow.phase !== "DONE") {
      expect(flow.phase).toBe("LOADING");
      flow = dialogReducer(flow, await requestLine(send, flow, WHERE, () => (clock.at += 900)));
      seen.push(flow);
      expect(flow.phase).toBe("LISTENING");
      flow = dialogReducer(flow, { type: "LINE_ENDED", at: (clock.at += 5000) });
      flow = await recordTurn(flow, server, clock);
    }
    const turnCalls = server.calls.filter((c) => c.path === DIALOG_TURN_PATH);
    expect(turnCalls.map((c) => c.body)).toEqual([0, 1, 2, 3, 4].map((turn) => ({ ...WHERE, turn }) satisfies DialogTurnRequest));
    const inits = server.calls.filter((c) => c.path === DIALOG_MEDIA_INIT_PATH);
    expect(inits.map((c) => c.body)).toEqual([0, 1, 2, 3, 4].map((turn) => ({ ...WHERE, turn, mime: "audio/webm" })));
    expect(server.serves).toEqual([1, 1, 1, 1, 1]);
    expect(server.closed.every(Boolean)).toBe(true);
    expect(seen.every((f) => f.lineText === null)).toBe(true);
    expect(flow).toMatchObject({ phase: "DONE", turn: 5 });
    expect(server.calls.some((c) => c.path === DIALOG_CLOSE_PATH)).toBe(false);
  });

  it("gets a line twice when it fails to play, then as text; closes a lost answer typed or empty; retries a dropped request", async () => {
    const server = fakeServer(5, { dropFirstTurnRequestOf: 4 });
    const clock = { at: 0 };
    const now = () => (clock.at += 100);
    let flow = initialDialogFlow({ turns: 5, next: 1 }, 0);
    server.closed[0] = true;

    // Turn 1: the audio fails twice; the third request says so and gets the line as text.
    for (let attempt = 0; attempt < 2; attempt++) {
      flow = dialogReducer(flow, await requestLine(send, flow, WHERE, now));
      expect(flow.phase).toBe("LISTENING");
      flow = dialogReducer(flow, { type: "LINE_FAILED", at: now() });
      expect(flow).toMatchObject({ phase: "LOADING", failedLoad: true });
    }
    flow = dialogReducer(flow, await requestLine(send, flow, WHERE, now));
    expect(flow).toMatchObject({ phase: "ANSWERING", lineText: LINE_TEXT, heard: false });
    const turn1 = server.calls.filter((c) => c.path === DIALOG_TURN_PATH && c.body.turn === 1).map((c) => c.body.failedLoad ?? false);
    expect(turn1).toEqual([false, true, true]);
    flow = await recordTurn(flow, server, clock);

    // Turn 2: the recording is lost; the typed answer closes the turn (trimmed).
    flow = dialogReducer(flow, await requestLine(send, flow, WHERE, now));
    flow = dialogReducer(flow, { type: "LINE_ENDED", at: now() });
    flow = dialogReducer(flow, { type: "SAVE_FAILED", at: now() });
    expect(flow).toMatchObject({ phase: "FAILED", error: "SAVE", turn: 2 });
    const typed = await closeTurn(send, flow, WHERE, "  Am Sonntag passt es mir.  ", now);
    expect(typed?.entry).toEqual({ text: "Am Sonntag passt es mir." });
    flow = dialogReducer(flow, typed!.event);

    // Turn 3: lost again; the candidate goes on without an answer.
    flow = dialogReducer(flow, await requestLine(send, flow, WHERE, now));
    flow = dialogReducer(flow, { type: "LINE_ENDED", at: now() });
    flow = dialogReducer(flow, { type: "SAVE_FAILED", at: now() });
    const empty = await closeTurn(send, flow, WHERE, "   ", now);
    expect(empty?.entry).toEqual({ closedEmpty: true });
    flow = dialogReducer(flow, empty!.event);
    expect(server.calls.filter((c) => c.path === DIALOG_CLOSE_PATH).map((c) => c.body)).toEqual([
      { ...WHERE, turn: 2, text: "Am Sonntag passt es mir." },
      { ...WHERE, turn: 3 },
    ]);

    // Turn 4: the first request never reaches the server; the retry does.
    flow = dialogReducer(flow, await requestLine(send, flow, WHERE, now));
    expect(flow).toMatchObject({ phase: "FAILED", error: "NETWORK", turn: 4, failedLoad: false });
    expect(dialogBarPhase(flow)).toBe("FAILED");
    flow = dialogReducer(flow, { type: "START", at: now() });
    flow = dialogReducer(flow, await requestLine(send, flow, WHERE, now));
    expect(flow.phase).toBe("LISTENING");
    flow = dialogReducer(flow, { type: "LINE_ENDED", at: now() });
    flow = await recordTurn(flow, server, clock);

    expect(flow).toMatchObject({ phase: "DONE", turn: 5 });
    expect(server.closed.every(Boolean)).toBe(true);
  });

  it("goes straight to answering after a reload when the line was already served twice", async () => {
    const server = fakeServer(4);
    server.closed[0] = true;
    server.serves[1] = 2;
    const resumed = initialDialogFlow({ turns: 4, next: 1 }, 0);
    const flow = dialogReducer(resumed, await requestLine(send, resumed, WHERE, () => 5));
    expect(flow).toMatchObject({ phase: "ANSWERING", heard: true, lineText: null, turn: 1 });
  });

  it("asks for the line as failed after the server had no audio for it", async () => {
    const server = fakeServer(3, { noAudio: true });
    server.closed[0] = true;
    const event = await requestLine(send, initialDialogFlow({ turns: 3, next: 1 }, 0), WHERE, () => 9);
    expect(event).toEqual({ type: "NETWORK_FAILED", at: 9, line: true });
  });

  it("takes a turn the server already holds a recording for as closed, and reports a close that did not get through", async () => {
    const server = fakeServer(3);
    server.serves[1] = 1;
    server.closed[0] = true;
    server.complete(1);
    const failed: DialogFlow = { ...initialDialogFlow({ turns: 3, next: 1 }, 0), phase: "FAILED", error: "SAVE" };
    expect(await closeTurn(send, failed, WHERE, "Ja.", () => 1)).toEqual({ entry: { text: "Ja." }, event: { type: "CLOSED", at: 1 } });
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("Failed to fetch"))));
    expect(await closeTurn(send, { ...failed, turn: 2 }, WHERE, "Nein.", () => 1)).toBeNull();
  });
});

/*
 * The bottom bar of a dialogue as the exam page computes it: the payload's open turn (`dialog.next`, from the item
 * state the server returned at load), the turns the page recorded as closed since (each after a server success), and
 * the flow's phase. A reload replaces the page's record with the payload, whose answer never carries the turns.
 */
describe("the bottom bar of a dialogue across a reload (fake fetch)", () => {
  afterEach(() => vi.unstubAllGlobals());

  const t = ((key: string) => key) as unknown as TypedT<"exam">;
  const TURNS = [{ answerSeconds: 30 }, { answerSeconds: 30 }, { answerSeconds: 30 }];
  type Page = { dialog: { turns: typeof TURNS; next: number | null }; answer: ItemAnswer; flow: DialogFlow };

  /** The item state the server returns (CandidateDialog's `next`): its first open turn; the answer comes without turns. */
  const load = (server: ReturnType<typeof fakeServer>): Page => {
    const open = server.closed.indexOf(false);
    const dialog = { turns: TURNS, next: open < 0 ? null : open };
    const answer: ItemAnswer = {};
    return { dialog, answer, flow: initialDialogFlow({ turns: TURNS.length, next: dialogResumeTurn(dialog, answer) }, 0) };
  };
  const filled = (p: Page) => answerProgress({ kind: "SPEAKING", dialog: p.dialog }, p.answer).filled > 0;
  const bar = (p: Page) => {
    const footer = speakingFooter({ mode: speakingBarMode(dialogBarPhase(p.flow)), filled: filled(p), hasNext: true, busy: false, t, onSkip: () => {}, onSave: () => {} });
    if (!footer.primary || footer.primary.kind !== "button") throw new Error("the bar's primary action is a button");
    return { next: footer.primary.waitReason === null ? "enabled" : footer.primary.waitReason, skip: footer.secondary !== null };
  };
  const now = () => 1;
  const listen = async (p: Page) => {
    p.flow = dialogReducer(p.flow, await requestLine(send, p.flow, WHERE, now));
    p.flow = dialogReducer(p.flow, { type: "LINE_ENDED", at: now() });
  };
  const record = async (p: Page, server: ReturnType<typeof fakeServer>) => {
    const turn = p.flow.turn;
    p.flow = await recordTurn(p.flow, server, { at: 0 });
    p.answer = withClosedTurn(p.answer, turn, { mediaAssetId: `asset-${turn}` });
  };
  const type = async (p: Page, text: string) => {
    const turn = p.flow.turn;
    p.flow = dialogReducer(p.flow, { type: "SAVE_FAILED", at: now() });
    const closed = await closeTurn(send, p.flow, WHERE, text, now);
    p.answer = withClosedTurn(p.answer, turn, closed!.entry);
    p.flow = dialogReducer(p.flow, closed!.event);
  };

  it("offers the next task after turn 1 recorded, a reload during turn 2, turn 2 typed and turn 3 recorded", async () => {
    const server = fakeServer(3);
    let page = load(server);
    page.flow = dialogReducer(page.flow, { type: "START", at: now() });
    await listen(page);
    await record(page, server);
    expect(page.flow).toMatchObject({ phase: "LOADING", turn: 1 });
    expect(bar(page).next).toBe("speakingWaitRecording");

    // The page reloads while turn 1 (the second turn) is open.
    page = load(server);
    expect(page.dialog.next).toBe(1);
    expect(page.flow).toMatchObject({ phase: "LOADING", turn: 1 });
    expect(bar(page).next).toBe("speakingWaitRecording");
    await listen(page);
    await type(page, "Am Sonntag passt es mir.");
    // Turn 2 (the third) is still open: no way on yet.
    expect(page.flow).toMatchObject({ phase: "LOADING", turn: 2 });
    expect(filled(page)).toBe(false);
    expect(bar(page).next).toBe("speakingWaitRecording");

    await listen(page);
    await record(page, server);
    expect(server.closed).toEqual([true, true, true]);
    expect(page.flow).toMatchObject({ phase: "DONE", turn: 3 });
    expect(filled(page)).toBe(true);
    expect(bar(page)).toEqual({ next: "enabled", skip: false });
  });

  it("offers the next task after every turn was closed before a reload at the finished screen", async () => {
    const server = fakeServer(3);
    let page = load(server);
    page.flow = dialogReducer(page.flow, { type: "START", at: now() });
    await listen(page);
    await record(page, server);
    await listen(page);
    await type(page, "Ja.");
    await listen(page);
    await type(page, "  ");
    expect(page.flow.phase).toBe("DONE");
    expect(bar(page)).toEqual({ next: "enabled", skip: false });

    page = load(server);
    expect(page.dialog.next).toBeNull();
    expect(page.flow).toMatchObject({ phase: "DONE", turn: 3 });
    expect(bar(page)).toEqual({ next: "enabled", skip: false });
    // A draft of the page's record restored from the tab's storage changes nothing.
    expect(filled({ ...page, answer: { turns: [{}, {}, { closedEmpty: true }] } })).toBe(true);
  });

  it("never offers the next task while a turn is open, after a reload or not", async () => {
    const server = fakeServer(3);
    server.serves[0] = 1;
    server.complete(0);
    const page = load(server);
    expect(filled(page)).toBe(false);
    // Each phase of the open turn: waiting, never the way on.
    expect(bar(page).next).toBe("speakingWaitRecording");
    await listen(page);
    expect(page.flow).toMatchObject({ phase: "ANSWERING", turn: 1 });
    expect(bar(page).next).toBe("speakingWaitRecording");
    page.flow = dialogReducer(page.flow, { type: "SAVE_FAILED", at: now() });
    expect(bar(page).next).toBe("speakingWaitRecording");
    // A lost connection gives "skip" back, but "next task" still waits for an answer.
    expect(bar({ ...page, flow: { ...page.flow, phase: "FAILED", error: "NETWORK" } })).toEqual({ next: "answerFirst", skip: true });
    // The page's record of a later turn never stands in for the open one.
    expect(filled({ ...page, answer: { turns: [{}, {}, { mediaAssetId: "asset-2" }] } })).toBe(false);
  });
});
