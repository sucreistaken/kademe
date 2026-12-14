import { describe, expect, it } from "vitest";
import {
  pageIndexOf,
  pagesByBlock,
  pagesFit,
  paginateQuestions,
  pagingRoom,
  readTextSize,
  samePages,
  stackedBand,
  textLetter,
  numbersText,
  unseenPages,
  type QuestionBox,
} from "./question-pages";

const box = (sequence: number, height: number, block = "A"): QuestionBox => ({ sequence, block, height });

describe("paginateQuestions: one page per text, all its questions one under the other (user 2026-12-15)", () => {
  it("keeps every question of a text on one page, however tall", () => {
    const boxes = [box(1, 300), box(2, 400), box(3, 500), box(4, 100)];
    expect(paginateQuestions(boxes)).toEqual([[1, 2, 3, 4]]);
  });

  it("starts a new page with each new text", () => {
    const boxes = [box(1, 50, "A"), box(2, 50, "A"), box(3, 50, "A"), box(4, 50, "B"), box(5, 50, "B")];
    expect(paginateQuestions(boxes)).toEqual([[1, 2, 3], [4, 5]]);
  });

  it("keeps page order when a text's questions are not consecutive (two sets sharing one text)", () => {
    const boxes = [box(1, 50, "A"), box(6, 50, "A"), box(2, 50, "B")];
    expect(paginateQuestions(boxes)).toEqual([[1, 6], [2]]);
  });

  it("returns no pages for no questions", () => {
    expect(paginateQuestions([])).toEqual([]);
  });
});

describe("pagesFit", () => {
  const boxes = [box(1, 100), box(2, 100), box(3, 100, "B")];
  it("keeps pages that are one per text", () => {
    expect(pagesFit([[1, 2], [3]], boxes)).toBe(true);
    expect(pagesFit([[1, 2], [3]], [box(1, 900), box(2, 900), box(3, 10, "B")])).toBe(true);
  });
  it("drops pages that mix texts, split a text or miss a question", () => {
    expect(pagesFit([[1, 2, 3]], boxes)).toBe(false);
    expect(pagesFit([[1], [2], [3]], boxes)).toBe(false);
    expect(pagesFit([[1, 2]], boxes)).toBe(false);
  });
});

describe("page helpers", () => {
  it("finds the page of a question, the first page when none has it", () => {
    expect(pageIndexOf([[1, 2], [3, 4]], 4)).toBe(1);
    expect(pageIndexOf([[1, 2], [3, 4]], 9)).toBe(0);
  });
  it("compares paginations", () => {
    expect(samePages([[1, 2], [3]], [[1, 2], [3]])).toBe(true);
    expect(samePages([[1, 2], [3]], [[1], [2, 3]])).toBe(false);
  });
  it("starts with one page per text before anything is measured", () => {
    expect(pagesByBlock([box(1, 0, "A"), box(2, 0, "A"), box(3, 0, "B")])).toEqual([[1, 2], [3]]);
  });
  it("paginates in the whole pane on a wide screen and in half the middle on a narrow one", () => {
    expect(pagingRoom({ middle: 600, chrome: 60, stacked: false })).toBe(540);
    expect(pagingRoom({ middle: 600, chrome: 60, stacked: true })).toBe(240);
  });
  it("makes the narrow question band as tall as its tallest page, between 35 % and half of the middle", () => {
    const boxes = [box(1, 100), box(2, 120), box(3, 30)];
    // Tallest page 100 + 12 + 120 = 232, with 60 of chrome: 292 of 1000.
    expect(stackedBand({ pages: [[1, 2], [3]], boxes, gap: 12, chrome: 60, middle: 1000 })).toBe(350);
    expect(stackedBand({ pages: [[1, 2], [3]], boxes, gap: 12, chrome: 60, middle: 700 })).toBe(292);
    expect(stackedBand({ pages: [[1, 2, 3]], boxes: [box(1, 400), box(2, 400), box(3, 400)], gap: 0, chrome: 0, middle: 600 })).toBe(300);
  });
  it("reads the stored text size, falling back to the normal one", () => {
    expect(readTextSize("19")).toBe(19);
    expect(readTextSize("21")).toBe(21);
    expect(readTextSize("18")).toBe(17);
    expect(readTextSize(null)).toBe(17);
    expect(readTextSize("big")).toBe(17);
  });
  it("lists the pages not seen yet", () => {
    expect(unseenPages([[1, 2], [3, 4], [5]], new Set([1, 2, 5]))).toEqual([[3, 4]]);
    expect(unseenPages([[1, 2], [3]], new Set([1, 2, 3]))).toEqual([]);
    // A page re-made after a resize that still holds an unseen question counts as unseen.
    expect(unseenPages([[1, 2, 3]], new Set([1, 2]))).toEqual([[1, 2, 3]]);
  });
  it("says question numbers as a run, one number or a list", () => {
    expect(numbersText([3, 1, 2])).toBe("1-3");
    expect(numbersText([4])).toBe("4");
    expect(numbersText([1, 6])).toBe("1, 6");
  });
  it("names texts by letter", () => {
    expect([0, 1, 2].map(textLetter)).toEqual(["A", "B", "C"]);
  });
});
