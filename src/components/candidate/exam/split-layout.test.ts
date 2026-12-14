import { describe, expect, it } from "vitest";
import { fillHeight, STICK_GAP, stickRoom, stickTop, stickySide } from "./split-layout";

describe("which column of a split row sticks (one page scroll, the short column stays in view)", () => {
  const room = 560;

  it("sticks the column that fits while the other is taller than the view", () => {
    // A short text beside a long list of questions: the text stays in view.
    expect(stickySide({ start: 420, end: 1400 }, room)).toBe("start");
    // A long text beside a few questions (or a writing box, a recorder): the questions stay in view.
    expect(stickySide({ start: 2600, end: 380 }, room)).toBe("end");
  });

  it("sticks nothing when both are taller than the view: a stuck column would hide its own end", () => {
    expect(stickySide({ start: 900, end: 1200 }, room)).toBeNull();
    expect(stickySide({ start: 561, end: 561 }, room)).toBeNull();
  });

  it("sticks nothing when both fit: the whole row is in view", () => {
    expect(stickySide({ start: 300, end: 500 }, room)).toBeNull();
    expect(stickySide({ start: room, end: 200 }, room)).toBeNull();
  });

  it("counts a column exactly as tall as the room as fitting", () => {
    expect(stickySide({ start: room, end: room + 1 }, room)).toBe("start");
    expect(stickySide({ start: room + 1, end: room }, room)).toBe("end");
  });

  it("never sticks a column that is not drawn yet, nor anything without room", () => {
    expect(stickySide({ start: 0, end: 1400 }, room)).toBeNull();
    expect(stickySide({ start: 400, end: 1400 }, 0)).toBeNull();
    expect(stickySide({ start: 400, end: 1400 }, -20)).toBeNull();
    expect(stickySide({ start: 400, end: 1400 }, Number.NaN)).toBeNull();
  });
});

describe("the room a stuck column has", () => {
  it("is the window between the bars, less a gap at each end", () => {
    // 1366 x 768 in fullscreen: the 57px top bar, a 140px bottom bar with its gap.
    expect(stickRoom({ windowHeight: 768, topBar: 57, bottomSpace: 140 })).toBe(768 - 57 - 140 - 2 * STICK_GAP);
    // 1512 x 805 and 1920 x 1080 windows give more.
    expect(stickRoom({ windowHeight: 805, topBar: 57, bottomSpace: 140 })).toBe(576);
    expect(stickRoom({ windowHeight: 1080, topBar: 57, bottomSpace: 140 })).toBe(851);
  });

  it("is never below zero", () => {
    expect(stickRoom({ windowHeight: 150, topBar: 57, bottomSpace: 140 })).toBe(0);
  });

  it("puts a stuck column's top just under the top bar, whatever the bar holds (a proctor notice makes it taller)", () => {
    expect(stickTop(57)).toBe(57 + STICK_GAP);
    expect(stickTop(96.6)).toBe(113);
  });
});

describe("the height of a page that fills the window between the bars", () => {
  it("is the window less the top bar and the bottom bar (the 24px gap of --step-footer-space given back)", () => {
    expect(fillHeight(121)).toBe("calc(100dvh - 121px - var(--step-footer-space, 112px) + 24px)");
  });

  it("rounds the top bar up, so a fraction of a pixel never makes the document scroll", () => {
    expect(fillHeight(121.2)).toBe("calc(100dvh - 122px - var(--step-footer-space, 112px) + 24px)");
  });
});
