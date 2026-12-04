import { describe, expect, it } from "vitest";
import {
  answerMediaIds,
  DIALOG_ERROR_CODES,
  dialogTurnClosed,
  hasDialogAnswer,
  nextOpenTurn,
  withTurnClosed,
  withTurnPartner,
  withTurnRecording,
} from "./dialog-answer";
import { hasAnswer } from "./item-scoring";
import type { DialogPartnerTurn, ItemAnswer } from "./types";

const partner = (over: Partial<DialogPartnerTurn> = {}): DialogPartnerTurn => ({
  line: "DEFAULT",
  reason: "NO_ALT",
  from: null,
  ms: 0,
  at: "2026-12-04T10:00:00Z",
  serves: 1,
  ...over,
});

describe("answerMediaIds", () => {
  it("lists the monologue recording and every turn's, in order, without repeats", () => {
    expect(answerMediaIds(null)).toEqual([]);
    expect(answerMediaIds({ mediaAssetId: "m" })).toEqual(["m"]);
    expect(answerMediaIds({ turns: [{ mediaAssetId: "a" }, {}, { text: "x" }, { mediaAssetId: "b" }, { mediaAssetId: "a" }] })).toEqual(["a", "b"]);
    expect(answerMediaIds({ mediaAssetId: "m", turns: [{ mediaAssetId: "a" }] })).toEqual(["m", "a"]);
  });
});

describe("dialogTurnClosed, nextOpenTurn, hasDialogAnswer", () => {
  it("a turn is closed by a recording, a text or an empty close", () => {
    expect(dialogTurnClosed(undefined)).toBe(false);
    expect(dialogTurnClosed({ partner: partner() })).toBe(false);
    expect(dialogTurnClosed({ text: "  " })).toBe(false);
    expect(dialogTurnClosed({ mediaAssetId: "m" })).toBe(true);
    expect(dialogTurnClosed({ text: "Ja" })).toBe(true);
    expect(dialogTurnClosed({ closedEmpty: true })).toBe(true);
  });

  it("finds the first open turn after mixed closures, null when all are closed", () => {
    const answer: ItemAnswer = { turns: [{ mediaAssetId: "m0" }, { closedEmpty: true }, { text: "Ja" }, { partner: partner() }] };
    expect(nextOpenTurn(answer, 5)).toBe(3);
    expect(nextOpenTurn(answer, 3)).toBeNull();
    expect(nextOpenTurn(null, 4)).toBe(0);
    expect(nextOpenTurn({ turns: [{ text: "a" }, { text: "b" }] }, 2)).toBeNull();
    // `from`: the turns before it are known closed and are not looked at.
    expect(nextOpenTurn({ turns: [{}, { text: "b" }] }, 3, 1)).toBe(2);
    expect(nextOpenTurn({ turns: [{}, { text: "b" }, { closedEmpty: true }] }, 3, 1)).toBeNull();
    expect(nextOpenTurn(null, 3, 3)).toBeNull();
  });

  it("an answer counts only with a recording or a typed text, also for hasAnswer", () => {
    expect(hasDialogAnswer({ turns: [{ closedEmpty: true }, { partner: partner() }] })).toBe(false);
    expect(hasDialogAnswer({ turns: [{ closedEmpty: true }, { text: "Gern" }] })).toBe(true);
    expect(hasDialogAnswer({ turns: [{ mediaAssetId: "m" }] })).toBe(true);
    expect(hasAnswer("SPEAKING_PROMPT", { turns: [{ closedEmpty: true }] })).toBe(false);
    expect(hasAnswer("SPEAKING_PROMPT", { turns: [{ mediaAssetId: "m" }] })).toBe(true);
    expect(hasAnswer("SPEAKING_PROMPT", { mediaAssetId: "m" })).toBe(true);
  });
});

describe("withTurnPartner", () => {
  it("stores the decision on its turn, filling earlier turns, without touching the input", () => {
    const before: ItemAnswer = {};
    const after = withTurnPartner(before, 2, partner({ line: "ALT", reason: "MATCH", from: "TRANSCRIPT", ms: 1800 }));
    expect(before).toEqual({});
    expect(after.turns).toEqual([{}, {}, { partner: partner({ line: "ALT", reason: "MATCH", from: "TRANSCRIPT", ms: 1800 }) }]);
  });

  it("keeps the first decision under a second call; only serves and shownAsText move", () => {
    const first = withTurnPartner({}, 0, partner({ line: "ALT", reason: "MATCH", from: "TRANSCRIPT", ms: 1200 }));
    const second = withTurnPartner(first, 0, partner({ line: "DEFAULT", reason: "TIMEOUT", ms: 4000, serves: 2 }));
    expect(second.turns![0].partner).toEqual(partner({ line: "ALT", reason: "MATCH", from: "TRANSCRIPT", ms: 1200, serves: 2 }));
    const third = withTurnPartner(second, 0, partner({ serves: 2, shownAsText: true }));
    expect(third.turns![0].partner).toMatchObject({ line: "ALT", serves: 2, shownAsText: true });
    // A stale caller never lowers the count or clears the flag; with nothing to move the answer is the same object.
    expect(withTurnPartner(third, 0, partner({ serves: 1 }))).toBe(third);
  });

  it("keeps the turn's recording and text", () => {
    const a = withTurnPartner({ turns: [{ mediaAssetId: "m0" }] }, 0, partner());
    expect(a.turns![0]).toEqual({ mediaAssetId: "m0", partner: partner() });
  });
});

describe("withTurnRecording", () => {
  it("attaches the recording and clears closedEmpty", () => {
    const a = withTurnRecording({ turns: [{ partner: partner(), closedEmpty: true }] }, 0, "m0");
    expect(a.turns).toEqual([{ partner: partner(), mediaAssetId: "m0" }]);
    expect(a.mediaAssetId).toBeUndefined();
  });

  it("keeps the first recording of a turn", () => {
    const a: ItemAnswer = { turns: [{ partner: partner(), mediaAssetId: "m0" }] };
    expect(withTurnRecording(a, 0, "m9")).toBe(a);
    expect(withTurnRecording(a, 0, "m0")).toBe(a);
  });

  it("lands on the given turn", () => {
    const a = withTurnRecording({ turns: [{ mediaAssetId: "m0" }, { partner: partner() }, { partner: partner() }] }, 2, "m2");
    expect(answerMediaIds(a)).toEqual(["m0", "m2"]);
    expect(a.turns![2].mediaAssetId).toBe("m2");
  });
});

describe("withTurnClosed", () => {
  it("closes with the typed text, or as empty without one", () => {
    expect(withTurnClosed({ turns: [{ partner: partner() }] }, 0, "Ja, gern.").turns).toEqual([{ partner: partner(), text: "Ja, gern." }]);
    expect(withTurnClosed({ turns: [{ partner: partner() }] }, 0, null).turns).toEqual([{ partner: partner(), closedEmpty: true }]);
    expect(withTurnClosed({ turns: [{ partner: partner() }] }, 0, "   ").turns).toEqual([{ partner: partner(), closedEmpty: true }]);
  });

  it("refuses over a recording, and never overwrites a closed turn", () => {
    const recorded: ItemAnswer = { turns: [{ partner: partner(), mediaAssetId: "m0" }] };
    expect(withTurnClosed(recorded, 0, "getippt")).toBe(recorded);
    const typed = withTurnClosed({ turns: [{ partner: partner() }] }, 0, "Ja");
    expect(withTurnClosed(typed, 0, null)).toBe(typed);
    expect(withTurnClosed(typed, 0, "Nein")).toBe(typed);
  });

  it("a recording that arrives after an empty close still lands", () => {
    const closed = withTurnClosed({ turns: [{ partner: partner() }] }, 0, null);
    expect(withTurnRecording(closed, 0, "m0").turns).toEqual([{ partner: partner(), mediaAssetId: "m0" }]);
  });
});

describe("DIALOG_ERROR_CODES", () => {
  it("are the plan's codes", () => {
    expect(DIALOG_ERROR_CODES).toEqual(["NOT_A_DIALOG", "TURN_OUT_OF_RANGE", "TURN_NOT_READY", "TURN_NOT_SERVED", "TURN_HAS_RECORDING", "NO_AUDIO", "NOT_AUDIO"]);
  });
});
