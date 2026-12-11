import { describe, expect, it } from "vitest";
import type { DialogLiveTurn } from "@/lib/exam/dialog-answer";
import { initialDialogFlow, type DialogFlow } from "./dialog-flow";
import { answerLength, dialogThread } from "./dialog-thread";

const at = (phase: DialogFlow["phase"], extra: Partial<DialogFlow> = {}): DialogFlow => ({ ...initialDialogFlow({ turns: 4, next: 0 }, 0), phase, ...extra });
const move = (extra: Partial<DialogLiveTurn> = {}): DialogLiveTurn => ({ step: 1, steps: 4, doNow: "Einen Termin finden", say: "Wann hast du Zeit?", showText: true, endSilenceMs: 2200, end: false, ...extra });
const shape = (entries: ReturnType<typeof dialogThread>) => entries.map((e) => (e.kind === "earlier" ? "earlier" : `${e.kind}:${e.turn}:${e.state}`));

describe("the dialogue as a chat thread", () => {
  it("is empty while preparing, and shows the partner thinking first", () => {
    expect(dialogThread(at("PREPARE"), {}, 0)).toEqual([]);
    expect(shape(dialogThread(at("LOADING", { turn: 0 }), {}, 0))).toEqual(["partner:0:thinking"]);
  });

  it("alternates partner and candidate, newest last, with the current turn's state", () => {
    const log = { 0: { answer: { kind: "recorded" as const, ms: 12_400 } }, 1: { answer: { kind: "typed" as const, text: "Am Sonntag." } } };
    const listening = dialogThread(at("LISTENING", { turn: 2 }), log, 0);
    expect(shape(listening)).toEqual(["partner:0:heard", "you:0:done", "partner:1:heard", "you:1:done", "partner:2:speaking"]);
    expect(listening[1]).toMatchObject({ answer: { kind: "recorded", ms: 12_400 } });
    expect(listening[3]).toMatchObject({ answer: { kind: "typed", text: "Am Sonntag." } });
    expect(shape(dialogThread(at("ANSWERING", { turn: 2 }), log, 0)).slice(-1)).toEqual(["partner:2:heard"]);
    expect(shape(dialogThread(at("ANSWERING", { turn: 2, live: true }), log, 0)).slice(-2)).toEqual(["partner:2:heard", "you:2:speaking"]);
    expect(shape(dialogThread(at("SAVING", { turn: 2 }), log, 0)).slice(-2)).toEqual(["partner:2:heard", "you:2:saving"]);
  });

  it("puts the turns closed before a reload into one 'saved' line, never invented bubbles", () => {
    expect(shape(dialogThread(at("LOADING", { turn: 2 }), {}, 2))).toEqual(["earlier", "partner:2:thinking"]);
    expect(shape(dialogThread(at("DONE", { turn: 4 }), {}, 4))).toEqual(["earlier"]);
  });

  it("shows a line's words only when the page had them: a live line, 'Show text', or the line sent as text", () => {
    const scripted = dialogThread(at("LISTENING", { turn: 0 }), {}, 0);
    expect(scripted[0]).toMatchObject({ text: null, fallback: false });
    const asText = dialogThread(at("ANSWERING", { turn: 0, lineText: "Wann hast du Zeit?" }), {}, 0);
    expect(asText[0]).toMatchObject({ text: "Wann hast du Zeit?", fallback: true });
    const live = dialogThread(at("LISTENING", { turn: 1, liveMode: true, move: move() }), { 0: { line: "Hallo!" } }, 0);
    expect(live[0]).toMatchObject({ kind: "partner", text: "Hallo!" });
    expect(live.at(-1)).toMatchObject({ text: "Wann hast du Zeit?", current: true });
    const hidden = dialogThread(at("LISTENING", { turn: 0, liveMode: true, move: move({ say: null, showText: false }) }), {}, 0);
    expect(hidden[0]).toMatchObject({ text: null });
    const shown = dialogThread(at("ANSWERING", { turn: 0, liveMode: true, move: move({ say: null, showText: false }) }), {}, 0, "Was meinst du?");
    expect(shown[0]).toMatchObject({ text: "Was meinst du?" });
  });

  it("ends with every turn of this visit closed", () => {
    const done = dialogThread(at("DONE", { turn: 2, liveMode: true }), { 0: { answer: { kind: "empty" } } }, 0);
    expect(shape(done)).toEqual(["partner:0:heard", "you:0:done", "partner:1:heard", "you:1:done"]);
    expect(done[1]).toMatchObject({ answer: { kind: "empty" } });
  });

  it("writes an answer's length as m:ss", () => {
    expect(answerLength(12_400)).toBe("0:12");
    expect(answerLength(65_000)).toBe("1:05");
    expect(answerLength(-5)).toBe("0:00");
  });
});
