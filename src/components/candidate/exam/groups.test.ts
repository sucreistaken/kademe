import { describe, expect, it } from "vitest";
import { leavesGroup, memberRange, memberSequences, nextAfterGroup, partInstructions, prevBeforeGroup, questionsCaption } from "./groups";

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

describe("questionsCaption", () => {
  it("names one question, a run of questions, or a list when two sets share a text", () => {
    expect(questionsCaption([6])).toEqual({ kind: "one", n: 6 });
    expect(questionsCaption([5, 3, 4])).toEqual({ kind: "range", from: 3, to: 5 });
    expect(questionsCaption([6, 1])).toEqual({ kind: "list", list: "1, 6" });
    expect(questionsCaption([2, 2])).toEqual({ kind: "one", n: 2 });
    expect(questionsCaption([])).toBeNull();
  });
});

describe("partInstructions", () => {
  const q = (prompt: string, instruction?: string) => ({ prompt, ...(instruction !== undefined ? { part: { instruction } } : {}) });

  it("gives one set's instruction once, with the prompt of its first question", () => {
    expect(partInstructions([q("Richtig?", "Lesen Sie."), q("Richtig?", "Lesen Sie.")])).toEqual([{ instruction: "Lesen Sie.", prompt: "Richtig?" }]);
  });

  it("gives each set's own instruction once, in page order, when a part has two sets", () => {
    expect(partInstructions([q("a", "Richtig oder falsch?"), q("b", "Wählen Sie a, b oder c."), q("c", "Richtig oder falsch?")])).toEqual([
      { instruction: "Richtig oder falsch?", prompt: "a" },
      { instruction: "Wählen Sie a, b oder c.", prompt: "b" },
    ]);
  });

  it("gives an empty instruction for questions without a part (the header leaves it out)", () => {
    expect(partInstructions([q("x")])).toEqual([{ instruction: "", prompt: "x" }]);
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
