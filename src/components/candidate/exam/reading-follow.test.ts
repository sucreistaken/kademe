import { describe, expect, it } from "vitest";
import { blockInView, readingBlockOf, scrollTopFor } from "./reading-follow";

describe("readingBlockOf", () => {
  const blocks = [
    { key: "3", sequences: [3] },
    { key: "4", sequences: [4, 5, 6] },
    { key: "7", sequences: [7, 9] },
  ];
  it("names the text a question is asked under", () => {
    expect(readingBlockOf(blocks, 3)).toBe("3");
    expect(readingBlockOf(blocks, 5)).toBe("4");
    expect(readingBlockOf(blocks, 9)).toBe("7");
  });

  it("is null for a question under no text of the page", () => {
    expect(readingBlockOf(blocks, 8)).toBeNull();
    expect(readingBlockOf([], 1)).toBeNull();
  });
});

describe("blockInView", () => {
  // The pane's view below its note tools: 100 to 700 on screen.
  const view = { top: 100, bottom: 700 };

  it("is in view when the whole block shows", () => {
    expect(blockInView({ top: 100, bottom: 400 }, view)).toBe(true);
    expect(blockInView({ top: 450, bottom: 700 }, view)).toBe(true);
  });

  it("is in view when a long block fills the view or at least half of it", () => {
    expect(blockInView({ top: -500, bottom: 1500 }, view)).toBe(true);
    expect(blockInView({ top: -500, bottom: 400 }, view)).toBe(true);
    expect(blockInView({ top: 380, bottom: 2000 }, view)).toBe(true);
  });

  it("is not in view when it is out of the view or only a few lines of it show", () => {
    expect(blockInView({ top: 800, bottom: 1200 }, view)).toBe(false);
    expect(blockInView({ top: -400, bottom: 90 }, view)).toBe(false);
    expect(blockInView({ top: 640, bottom: 1400 }, view)).toBe(false);
    expect(blockInView({ top: -900, bottom: 160 }, view)).toBe(false);
  });

  it("never asks to scroll a pane that has no room", () => {
    expect(blockInView({ top: 800, bottom: 900 }, { top: 300, bottom: 300 })).toBe(true);
  });
});

describe("scrollTopFor", () => {
  it("puts the block's top at the top of the view", () => {
    expect(scrollTopFor(200, { top: 850, bottom: 1200 }, { top: 100, bottom: 700 })).toBe(950);
    expect(scrollTopFor(950, { top: -650, bottom: -300 }, { top: 100, bottom: 700 })).toBe(200);
  });

  it("never scrolls above the start", () => {
    expect(scrollTopFor(20, { top: 40, bottom: 300 }, { top: 100, bottom: 700 })).toBe(0);
  });
});
