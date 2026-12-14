import { describe, expect, it } from "vitest";
import type { NavEntry } from "@/lib/exam/navigation";
import { answerPreview, examLevel, itemCards, matchRowCards, nextStep, nextTextSize, partNumber, teilChips } from "./exam-shell";

const entry = (sequence: number, part: string | undefined, filled = 0, total = 1, flagged = false): NavEntry => ({
  sequence,
  filled,
  total,
  flagged,
  ...(part ? { part } : {}),
});

describe("examLevel", () => {
  it("prefers the Teil level, then the claimed one, else none", () => {
    expect(examLevel("B1", "A2")).toBe("B1");
    expect(examLevel(null, "A2")).toBe("A2");
    expect(examLevel(undefined, null)).toBeNull();
  });
});

describe("nextTextSize", () => {
  it("steps through the three sizes and starts again", () => {
    expect(nextTextSize(17)).toBe(19);
    expect(nextTextSize(19)).toBe(21);
    expect(nextTextSize(21)).toBe(17);
  });
});

describe("answerPreview", () => {
  it("names a single chosen option, a single match, a single gap and a true/false word", () => {
    const choice = { kind: "CHOICE" as const, multiple: false, options: [{ id: "a", text: " Im Park " }, { id: "b", text: "Zu Hause" }] };
    expect(answerPreview(choice, { choiceIds: ["a"] })).toBe("Im Park");
    expect(answerPreview({ ...choice, multiple: true }, { choiceIds: ["a"] })).toBeNull();
    const match = { kind: "MATCHING" as const, left: [{ id: "l", text: "Text 1" }], right: [{ id: "r", text: "Ein neues Café" }] };
    expect(answerPreview(match, { matches: { l: "r" } })).toBe("Ein neues Café");
    expect(answerPreview({ kind: "GAP", gaps: [{ id: "g", choices: null }] }, { gaps: { g: "weil" } })).toBe("weil");
    expect(answerPreview({ kind: "TFNG", statements: [{ id: "s", text: "x" }] }, { tfng: { s: "R" } })).toBe("Richtig");
    expect(answerPreview({ kind: "TFNG", statements: [{ id: "s", text: "x" }], wording: "JA_NEIN" }, { tfng: { s: "F" } })).toBe("Nein");
  });

  it("says nothing for several parts, nothing chosen or a long task", () => {
    expect(answerPreview({ kind: "GAP", gaps: [{ id: "a", choices: null }, { id: "b", choices: null }] }, { gaps: { a: "x" } })).toBeNull();
    expect(answerPreview({ kind: "CHOICE", multiple: false, options: [] }, {})).toBeNull();
    expect(answerPreview({ kind: "WRITING" }, { text: "Hallo" })).toBeNull();
    expect(answerPreview(undefined, { text: "x" })).toBeNull();
  });
});

describe("itemCards", () => {
  const base = {
    progressOf: () => undefined,
    previewOf: (s: number) => (s === 2 ? "Im Park" : null),
    numberOf: (s: number) => s,
  };

  it("shows the questions of the current Teil with their state, mark and the ones on screen", () => {
    const entries = [entry(1, "L1", 1), entry(2, "L1", 1, 1, true), entry(3, "L1", 0), entry(4, "L2", 0)];
    const cards = itemCards({ ...base, entries, sequence: 1, members: [1, 2, 3], current: [1, 2] });
    expect(cards.map((c) => c.sequence)).toEqual([1, 2, 3]);
    expect(cards.map((c) => c.state)).toEqual(["COMPLETE", "COMPLETE", "EMPTY"]);
    expect(cards[1]).toMatchObject({ preview: "Im Park", flagged: true, current: true });
    expect(cards[2]).toMatchObject({ preview: null, current: false });
  });

  it("falls back to the group page's questions without parts, and shows nothing for one question", () => {
    expect(itemCards({ ...base, entries: [], sequence: 5, members: [5, 6], current: [5] }).map((c) => c.sequence)).toEqual([5, 6]);
    expect(itemCards({ ...base, entries: [entry(1, "W1")], sequence: 1, members: [1], current: [1] })).toEqual([]);
  });

  it("marks the cards whose recording is playing, and only those (a Teil listening page, user 2026-12-15)", () => {
    const entries = [entry(1, "H1"), entry(2, "H1"), entry(3, "H1")];
    const cards = itemCards({ ...base, entries, sequence: 1, members: [1, 2, 3], current: [1], playing: [2, 3] });
    expect(cards.map((c) => !!c.playing)).toEqual([false, true, true]);
    expect(cards[0]).not.toHaveProperty("playing");
    expect(itemCards({ ...base, entries, sequence: 1, members: [1, 2, 3], current: [1] }).some((c) => c.playing)).toBe(false);
  });

  it("never shows an answer on an empty card", () => {
    const cards = itemCards({ ...base, entries: [entry(1, "L1"), entry(2, "L1")], sequence: 1, members: [1, 2], current: [1] });
    expect(cards[1].preview).toBeNull();
  });
});

describe("teilChips", () => {
  it("makes one chip per Teil in order with fully answered counts and the current Teil", () => {
    const entries = [entry(1, "L1", 1), entry(2, "L1", 0), entry(3, "L2", 1, 2), entry(4, "L2", 2, 2)];
    const chips = teilChips(entries, 3, [{ id: "L1", label: "Teil 1" }]);
    expect(chips).toEqual([
      { part: "L1", label: "Teil 1", answered: 1, total: 2, first: 1, current: false },
      { part: "L2", label: "Lesen 2", answered: 1, total: 2, first: 3, current: true },
    ]);
  });

  it("is empty when the entries carry no parts", () => {
    expect(teilChips([entry(1, undefined), entry(2, undefined)], 1)).toEqual([]);
    expect(teilChips([], null)).toEqual([]);
  });
});

describe("nextStep", () => {
  const o = { pageAfter: null, letterNow: null, letterAfter: null, next: null, partNow: "L1", partNext: null, numberOf: (s: number) => s };
  it("names the next text, the next question page, the next Teil, the next question or the finish", () => {
    expect(nextStep({ ...o, pageAfter: 3, letterNow: "A", letterAfter: "B" })).toEqual({ kind: "text", letter: "B" });
    expect(nextStep({ ...o, pageAfter: 3, letterNow: "A", letterAfter: "A" })).toEqual({ kind: "question", number: 3 });
    expect(nextStep({ ...o, next: 7, partNext: { id: "L2", label: "Lesen 2" } })).toEqual({ kind: "part", label: "Lesen 2" });
    expect(nextStep({ ...o, next: 7, partNext: { id: "L1", label: "Lesen 1" } })).toEqual({ kind: "question", number: 7 });
    expect(nextStep(o)).toEqual({ kind: "finish" });
  });
});

describe("partNumber: every Teil counts its questions from 1", () => {
  const e = (sequence: number, part?: string): NavEntry => ({ sequence, filled: 0, total: 1, flagged: false, ...(part ? { part } : {}) });
  const entries = [e(1, "L1"), e(2, "L1"), e(3, "L1"), e(4, "L1"), e(5, "L1"), e(6, "L2"), e(7, "L3"), e(8, "L3")];

  it("starts each part at 1", () => {
    expect(entries.map((x) => partNumber(entries, x.sequence))).toEqual([1, 2, 3, 4, 5, 1, 1, 2]);
  });

  it("keeps the place in the section without parts, or for a question the entries do not hold", () => {
    const plain = [e(1), e(2), e(3)];
    expect(plain.map((x) => partNumber(plain, x.sequence))).toEqual([1, 2, 3]);
    expect(partNumber(entries, 42)).toBe(42);
  });
});

describe("matchRowCards: numbered adverts", () => {
  it("previews a numbered advert as its number and title", () => {
    const cards = matchRowCards({
      rows: [{ id: "a", text: "A: Sie suchen einen Job." }],
      layout: "ads",
      targets: [{ id: "t3", badge: "3", label: "Buchhandlung Steiner" }],
      matches: { a: "t3" },
      current: "a",
    });
    expect(cards[0].preview).toBe("3: Buchhandlung Steiner");
  });
});
