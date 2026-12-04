import { describe, expect, it } from "vitest";
import { answerProgress, dialogDone, progressState, type ProgressContent } from "./answer-progress";

const tfng: ProgressContent = { kind: "TFNG", statements: [{ id: "s1" }, { id: "s2" }, { id: "s3" }] };
const gap: ProgressContent = { kind: "GAP", gaps: [{ id: "g1" }, { id: "g2" }] };
const matching: ProgressContent = { kind: "MATCHING", left: [{ id: "l1" }, { id: "l2" }, { id: "l3" }] };

describe("answerProgress", () => {
  it("counts a choice as one sub-answer, single or multiple", () => {
    expect(answerProgress({ kind: "CHOICE" }, null)).toEqual({ filled: 0, total: 1 });
    expect(answerProgress({ kind: "CHOICE" }, { choiceIds: [] })).toEqual({ filled: 0, total: 1 });
    expect(answerProgress({ kind: "CHOICE" }, { choiceIds: ["a", "b"] })).toEqual({ filled: 1, total: 1 });
  });

  it("counts every true/false statement, ignoring unknown values and ids", () => {
    expect(answerProgress(tfng, { tfng: { s1: "R", s3: "NG" } })).toEqual({ filled: 2, total: 3 });
    expect(answerProgress(tfng, { tfng: { s1: "X" as "R", other: "F" } })).toEqual({ filled: 0, total: 3 });
  });

  it("counts gaps with text in them; spaces are empty", () => {
    expect(answerProgress(gap, { gaps: { g1: "ging", g2: "   " } })).toEqual({ filled: 1, total: 2 });
    expect(answerProgress(gap, {})).toEqual({ filled: 0, total: 2 });
  });

  it("treats a matching row set back to the empty option as empty", () => {
    expect(answerProgress(matching, { matches: { l1: "r1", l2: "", l3: "r3" } })).toEqual({ filled: 2, total: 3 });
    expect(answerProgress(matching, { matches: { l1: "", l2: "", l3: "" } })).toEqual({ filled: 0, total: 3 });
  });

  it("counts a text or a recording once", () => {
    for (const kind of ["SHORT_TEXT", "WRITING", "SPEAKING"] as const) {
      expect(answerProgress({ kind }, { text: "  " })).toEqual({ filled: 0, total: 1 });
      expect(answerProgress({ kind }, { text: "Hallo" })).toEqual({ filled: 1, total: 1 });
      expect(answerProgress({ kind }, { mediaAssetId: "m1" })).toEqual({ filled: 1, total: 1 });
    }
  });

  it("counts a dialogue as filled only once every turn is closed (P3.4)", () => {
    const turns = [{ answerSeconds: 30 }, { answerSeconds: 30 }, { answerSeconds: 30 }];
    // In the browser: the payload's open turn, or the turns this page closed since.
    // The payload's content (CandidateContent) and the snapshot's (ItemContent) both fit ProgressContent.
    const sent = (next: number | null): ProgressContent => {
      const content = { kind: "SPEAKING" as const, thinkSeconds: 60, answerSeconds: 90, maxTakes: 1, dialog: { partner: "Jonas", turns, next } };
      return content;
    };
    expect(answerProgress(sent(0), {})).toEqual({ filled: 0, total: 1 });
    expect(answerProgress(sent(2), {})).toEqual({ filled: 0, total: 1 });
    expect(answerProgress(sent(null), {})).toEqual({ filled: 1, total: 1 });
    expect(answerProgress(sent(1), { turns: [{ mediaAssetId: "m0" }, { closedEmpty: true }] })).toEqual({ filled: 0, total: 1 });
    expect(answerProgress(sent(1), { turns: [{ mediaAssetId: "m0" }, { closedEmpty: true }, { text: "Ja, gern." }] })).toEqual({ filled: 1, total: 1 });
    // After a reload at turn 1 the page has no record of turn 0: the payload's `next` vouches for it.
    expect(answerProgress(sent(1), { turns: [{}, { text: "Ja, gern." }, { mediaAssetId: "m2" }] })).toEqual({ filled: 1, total: 1 });
    expect(answerProgress(sent(1), { turns: [{}, { text: "Ja, gern." }] })).toEqual({ filled: 0, total: 1 });
    expect(answerProgress(sent(1), { turns: [{}, {}, { mediaAssetId: "m2" }] })).toEqual({ filled: 0, total: 1 });
    // On the server: the snapshot's content (no `next`) and the stored turns.
    const snapshotContent = { kind: "SPEAKING" as const, thinkSeconds: 60, answerSeconds: 90, maxTakes: 1, dialog: { partner: "Jonas", turns } };
    const stored: ProgressContent = snapshotContent;
    expect(answerProgress(stored, { turns: [{ mediaAssetId: "m0" }] })).toEqual({ filled: 0, total: 1 });
    expect(answerProgress(stored, { turns: [{ mediaAssetId: "m0" }, { mediaAssetId: "m1" }, { closedEmpty: true }] })).toEqual({ filled: 1, total: 1 });
    // A typed text on the answer itself does not fill a dialogue: only closed turns do.
    expect(answerProgress(stored, { text: "Hallo", usedTextAlternative: true })).toEqual({ filled: 0, total: 1 });
    expect(dialogDone({ turns, next: 0 }, null)).toBe(false);
  });

  it("accepts the student's item content as it is sent", () => {
    // The CandidateContent shape (with options, texts and aliases) fits ProgressContent.
    const content = { kind: "MATCHING" as const, left: [{ id: "l1", text: "A" }], right: [{ id: "o1", text: "B" }] };
    expect(answerProgress(content, { matches: { l1: "o1" } })).toEqual({ filled: 1, total: 1 });
  });
});

describe("progressState", () => {
  it("is empty, partial or complete", () => {
    expect(progressState({ filled: 0, total: 3 })).toBe("EMPTY");
    expect(progressState({ filled: 2, total: 3 })).toBe("PARTIAL");
    expect(progressState({ filled: 3, total: 3 })).toBe("COMPLETE");
    expect(progressState({ filled: 1, total: 1 })).toBe("COMPLETE");
  });
});
