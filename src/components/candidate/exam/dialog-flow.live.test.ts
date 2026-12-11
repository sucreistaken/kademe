import { describe, expect, it, vi } from "vitest";
import type { DialogLiveTurn } from "@/lib/exam/dialog-answer";
import { dialogOpenTurn } from "./answer-progress";
import { dialogBarPhase, dialogReducer, dialogStep, initialDialogFlow, requestLine, requestMoveText, type DialogFlow } from "./dialog-flow";
import { startSilence, trackSilence } from "./live-silence";

/* The candidate's side of a live dialogue (spec 2026-12-11): moves, the server's end, the step bar, "Show text", the bar. */

const move = (step: number, extra: Partial<DialogLiveTurn> = {}): DialogLiveTurn => ({ step, steps: 5, doNow: `Schritt ${step + 1}`, say: "Wann hast du Zeit?", showText: true, endSilenceMs: 2200, end: false, ...extra });

function answered(flow: DialogFlow, at: number): DialogFlow {
  let f = dialogReducer(flow, { type: "LINE_ENDED", at });
  f = dialogReducer(f, { type: "RECORDING", at });
  f = dialogReducer(f, { type: "STOP", at: at + 4000 });
  return dialogReducer(f, { type: "SAVED", at: at + 5000 });
}

describe("live dialogue flow", () => {
  it("asks the server after every move, also past the number of steps, until it says the end", () => {
    let f = initialDialogFlow({ turns: 2, next: 0, live: true }, 0);
    f = dialogReducer(f, { type: "START", at: 1 });
    const steps: number[] = [];
    // Step 0, step 0 again (an extra move), step 1: three moves for two steps.
    for (const [k, s] of [[0, 0], [1, 0], [2, 1]] as const) {
      expect(f).toMatchObject({ phase: "LOADING", turn: k });
      f = dialogReducer(f, { type: "LINE", src: "/a.mp3", text: null, at: 10, live: move(s, { steps: 2 }) });
      steps.push(dialogStep(f).step);
      f = answered(f, 20);
    }
    expect(steps).toEqual([0, 0, 1]);
    expect(f).toMatchObject({ phase: "LOADING", turn: 3 });
    expect(dialogBarPhase(f)).toBe("RECORDING");
    f = dialogReducer(f, { type: "LINE", src: null, text: null, at: 30, live: move(2, { steps: 2, end: true }) });
    expect(f.phase).toBe("DONE");
    expect(dialogStep(f)).toEqual({ step: 2, steps: 2 });
    expect(dialogBarPhase(f)).toBe("DONE");
  });

  it("keeps the scripted dialogue as it was", () => {
    let f = initialDialogFlow({ turns: 1, next: 0 }, 0);
    f = dialogReducer(f, { type: "START", at: 1 });
    f = dialogReducer(f, { type: "LINE", src: "/a.mp3", text: null, at: 2 });
    expect(f.move).toBeNull();
    f = answered(f, 3);
    expect(f.phase).toBe("DONE");
  });

  it("never waits for a saving move to be the last one", () => {
    let f = initialDialogFlow({ turns: 1, next: 0, live: true }, 0);
    f = dialogReducer(f, { type: "START", at: 1 });
    f = dialogReducer(f, { type: "LINE", src: "/a.mp3", text: null, at: 2, live: move(0, { steps: 1 }) });
    f = dialogReducer(f, { type: "LINE_ENDED", at: 3 });
    f = dialogReducer(f, { type: "RECORDING", at: 3 });
    f = dialogReducer(f, { type: "STOP", at: 9000 });
    expect(f.phase).toBe("SAVING");
    expect(dialogBarPhase(f)).toBe("RECORDING");
  });

  it("passes the move from the turn route and asks for the text of a move", async () => {
    const send = vi.fn(async (path: string) => (path.endsWith("/turn") ? { turn: 0, turns: 5, answerSeconds: 30, src: "/a.mp3", text: null, servesLeft: 1, live: move(0) } : { text: "Wann?" }));
    const f = dialogReducer(initialDialogFlow({ turns: 5, next: 0, live: true }, 0), { type: "START", at: 1 });
    const event = await requestLine(send as never, f, { sectionPosition: 1, sequence: 2 }, () => 5);
    expect(event).toMatchObject({ type: "LINE", live: { step: 0, doNow: "Schritt 1" } });
    expect(await requestMoveText(send as never, f, { sectionPosition: 1, sequence: 2 })).toBe("Wann?");
    expect(send).toHaveBeenLastCalledWith("/exam/dialog/text", { sectionPosition: 1, sequence: 2, turn: 0 });
    const failing = vi.fn(async () => Promise.reject(new Error("x")));
    expect(await requestMoveText(failing as never, f, { sectionPosition: 1, sequence: 2 })).toBeNull();
  });

  it("counts a live dialogue as answered only once the page recorded the end", () => {
    const dialog = { turns: [{}, {}], next: 1, live: true };
    expect(dialogOpenTurn(dialog, { turns: [{ closedEmpty: true }, { closedEmpty: true }] })).toBe(2);
    expect(dialogOpenTurn(dialog, { turns: [{ closedEmpty: true }, { closedEmpty: true }], dialogLive: { on: true, at: "", ended: true } })).toBeNull();
    expect(dialogOpenTurn({ ...dialog, next: null }, {})).toBeNull();
  });
});

describe("automatic end after silence", () => {
  it("ends after the level's silence once the candidate has spoken, never before", () => {
    let t = startSilence(0);
    let end = false;
    // Room noise for a second: no speech, no end however long.
    for (let at = 200; at <= 6000; at += 200) ({ tracker: t, end } = trackSilence(t, 0.02, at, 2200));
    expect(end).toBe(false);
    // Speech for 1.4 s, then quiet: the end comes 2.2 s after the last loud reading.
    for (let at = 6200; at <= 7600; at += 200) ({ tracker: t, end } = trackSilence(t, 0.3, at, 2200));
    expect(end).toBe(false);
    ({ tracker: t, end } = trackSilence(t, 0.02, 9600, 2200));
    expect(end).toBe(false);
    ({ tracker: t, end } = trackSilence(t, 0.02, 9800, 2200));
    expect(end).toBe(true);
  });

  it("does not take a noisy room for speech", () => {
    let t = startSilence(0);
    let end = false;
    for (let at = 200; at <= 1000; at += 200) ({ tracker: t, end } = trackSilence(t, 0.05, at, 1200));
    for (let at = 1200; at <= 8000; at += 200) ({ tracker: t, end } = trackSilence(t, 0.1, at, 1200));
    expect(t.spokeMs).toBe(0);
    expect(end).toBe(false);
  });
});
