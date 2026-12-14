import { describe, expect, it } from "vitest";
import { instructionsAbove, leaveListening, leavesGroup, memberRange, memberSequences, nextAfterGroup, prevBeforeGroup, questionsCaption } from "./groups";

describe("a Teil part page (one page per part)", () => {
  // B1 Lesen 3: a true/false set (questions 11-13) and a choice set (14-18) on one page.
  const part = [11, 12, 13, 14, 15, 16, 17, 18];
  const section = [...Array(18).keys()].map((i) => i + 1);

  it("moves over the whole part: Back before its first question, Next after its last", () => {
    expect(prevBeforeGroup(section, part)).toBe(10);
    expect(nextAfterGroup(section, part)).toBeNull();
    expect(nextAfterGroup([...section, 19], part)).toBe(19);
    expect(memberRange(part)).toEqual({ from: 11, to: 18 });
  });

  it("stays on the page for a jump to any of its questions, and leaves it for another part or the review", () => {
    expect(leavesGroup(part, 14)).toBe(false);
    expect(leavesGroup(part, 10)).toBe(true);
    expect(leavesGroup(part, "REVIEW")).toBe(true);
  });
});

describe("leaveListening (user 2026-12-15: no leaving before the audio has finished)", () => {
  it("holds while a recording plays, and while a Teil part's recording is waiting to start, under way or stopped by a reload", () => {
    expect(leaveListening(true, null)).toBe("hold");
    expect(leaveListening(true, "waiting")).toBe("hold");
    expect(leaveListening(false, "waiting")).toBe("hold");
    expect(leaveListening(false, "stopped")).toBe("hold");
  });

  it("asks only when the part's recording is broken, so a file that cannot play never traps the student", () => {
    expect(leaveListening(false, "broken")).toBe("ask");
  });

  it("lets the move go once the recording has ended, or on a page with no recording running", () => {
    expect(leaveListening(false, "ended")).toBe("go");
    expect(leaveListening(false, null)).toBe("go");
  });
});

describe("questionsCaption", () => {
  it("names one question, a run of questions, or a list when two sets share a text", () => {
    expect(questionsCaption([6])).toEqual({ kind: "one", n: 6 });
    expect(questionsCaption([5, 3, 4])).toEqual({ kind: "range", from: 3, to: 5 });
    expect(questionsCaption([6, 1])).toEqual({ kind: "list", list: "1, 6" });
    expect(questionsCaption([2, 2])).toEqual({ kind: "one", n: 2 });
    expect(questionsCaption([])).toBeNull();
  });
});

describe("instructionsAbove", () => {
  const q = (sequence: number, prompt: string, instruction?: string) => ({ sequence, prompt, ...(instruction !== undefined ? { part: { instruction } } : {}) });

  it("puts one set's instruction once, above its first question", () => {
    expect([...instructionsAbove([q(3, "Richtig?", "Lesen Sie."), q(4, "Richtig?", "Lesen Sie.")])]).toEqual([[3, { instruction: "Lesen Sie.", prompt: "Richtig?" }]]);
  });

  it("puts each set's own instruction above that set's first question, in page order", () => {
    // B1 Lesen 3 as served: a true/false set (questions 7-9), then a choice set (10-12).
    const items = [q(7, "a", "Aufgaben 7 bis 9: Richtig oder falsch?"), q(8, "a", "Aufgaben 7 bis 9: Richtig oder falsch?"), q(10, "b", "Wählen Sie a, b oder c.")];
    expect([...instructionsAbove(items)]).toEqual([
      [7, { instruction: "Aufgaben 7 bis 9: Richtig oder falsch?", prompt: "a" }],
      [10, { instruction: "Wählen Sie a, b oder c.", prompt: "b" }],
    ]);
  });

  it("says the instruction two halves of one task share once, and nothing for a question without one", () => {
    const shared = "Zu jedem Text lösen Sie zwei Aufgaben.";
    expect([...instructionsAbove([q(1, "R/F", shared), q(2, "abc", shared), q(3, "R/F", shared)]).keys()]).toEqual([1]);
    expect(instructionsAbove([q(1, "x"), q(2, "y", "  ")]).size).toBe(0);
  });
});

const seqs = [1, 2, 3, 4, 5, 6, 7, 8];

describe("memberSequences", () => {
  it("lists the group ascending, or the anchor alone without one", () => {
    expect(memberSequences([{ sequence: 5 }, { sequence: 3 }, { sequence: 4 }], 4)).toEqual([3, 4, 5]);
    expect(memberSequences(null, 2)).toEqual([2]);
    expect(memberSequences([], 2)).toEqual([2]);
    expect(memberSequences([{ sequence: 6 }, { sequence: 6 }], 6)).toEqual([6]);
  });
});

describe("next and previous around a group", () => {
  it("skip over the whole group", () => {
    expect(nextAfterGroup(seqs, [3, 4, 5])).toBe(6);
    expect(prevBeforeGroup(seqs, [3, 4, 5])).toBe(2);
  });

  it("a single-item stimulus or an item without a stimulus moves by one", () => {
    expect(nextAfterGroup(seqs, [4])).toBe(5);
    expect(prevBeforeGroup(seqs, [4])).toBe(3);
  });

  it("end the section: no next after the last group (the review follows), no previous before the first", () => {
    expect(nextAfterGroup(seqs, [6, 7, 8])).toBeNull();
    expect(prevBeforeGroup(seqs, [1, 2])).toBeNull();
  });

  it("do not depend on the order of the members", () => {
    expect(nextAfterGroup(seqs, [5, 3, 4])).toBe(6);
    expect(prevBeforeGroup(seqs, [5, 3, 4])).toBe(2);
  });

  it("never return a member even if the group is not contiguous", () => {
    expect(nextAfterGroup([1, 2, 3, 4, 5], [2, 4])).toBe(5);
    expect(prevBeforeGroup([1, 2, 3, 4, 5], [2, 4])).toBe(1);
  });

  it("an empty group has no neighbours", () => {
    expect(nextAfterGroup(seqs, [])).toBeNull();
    expect(prevBeforeGroup(seqs, [])).toBeNull();
  });
});

describe("leavesGroup", () => {
  it("a jump into the middle of the same group stays on the page", () => {
    expect(leavesGroup([3, 4, 5], 4)).toBe(false);
    expect(leavesGroup([3, 4, 5], 5)).toBe(false);
  });

  it("another item or the review leaves it", () => {
    expect(leavesGroup([3, 4, 5], 6)).toBe(true);
    expect(leavesGroup([3, 4, 5], 2)).toBe(true);
    expect(leavesGroup([3, 4, 5], "REVIEW")).toBe(true);
  });
});

describe("memberRange", () => {
  it("names the first and last question of the page", () => {
    expect(memberRange([3, 4, 5])).toEqual({ from: 3, to: 5 });
    expect(memberRange([7])).toEqual({ from: 7, to: 7 });
  });
});
