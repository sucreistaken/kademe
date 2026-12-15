import { describe, expect, it } from "vitest";
import {
  PAUSE_AFTER_MS,
  PAUSE_BETWEEN_MS,
  UNKNOWN_CLIP_MS,
  buildTimeline,
  clipAt,
  clipFill,
  clipKind,
  clipStates,
  nextClipPlay,
  peekAt,
  peekShown,
  playIndex,
  readingMs,
  resumePoint,
  segmentAt,
  trackAt,
} from "./listening-sequence";

describe("buildTimeline", () => {
  it("plays each clip maxPlays times, 5 s between two plays, 8 s after the clip", () => {
    const tl = buildTimeline([
      { durationMs: 20_000, maxPlays: 2 },
      { durationMs: 30_000, maxPlays: 1 },
    ]);
    expect(tl.segments.map((s) => [s.kind, s.clip, s.pass, s.startMs, s.durationMs])).toEqual([
      ["play", 0, 1, 0, 20_000],
      ["pause", 0, 1, 20_000, PAUSE_BETWEEN_MS],
      ["play", 0, 2, 25_000, 20_000],
      ["pause", 0, 2, 45_000, PAUSE_AFTER_MS],
      ["play", 1, 1, 53_000, 30_000],
      ["pause", 1, 1, 83_000, PAUSE_AFTER_MS],
    ]);
    expect(tl.totalMs).toBe(91_000);
    expect(tl.windows).toEqual([
      { startMs: 0, endMs: 53_000, first: 0, last: 3 },
      { startMs: 53_000, endMs: 91_000, first: 4, last: 5 },
    ]);
  });

  it("draws a clip of unknown length with a stand-in length and leaves out a clip with no play", () => {
    const tl = buildTimeline([
      { durationMs: null, maxPlays: 1 },
      { durationMs: 10_000, maxPlays: 0 },
      { durationMs: 10_000, maxPlays: 1 },
    ]);
    expect(tl.segments[0].durationMs).toBe(UNKNOWN_CLIP_MS);
    expect(tl.windows[1]).toBeNull();
    expect(tl.segments.filter((s) => s.kind === "play").map((s) => s.clip)).toEqual([0, 2]);
  });
});

describe("segmentAt and clipAt", () => {
  const tl = buildTimeline([
    { durationMs: 20_000, maxPlays: 2 },
    { durationMs: 30_000, maxPlays: 1 },
  ]);

  it("finds the clip and the pass at any time", () => {
    const at = (t: number) => {
      const p = segmentAt(tl, t);
      return p.segment ? [p.segment.kind, p.segment.clip, p.segment.pass, p.intoMs] : ["end"];
    };
    expect(at(0)).toEqual(["play", 0, 1, 0]);
    expect(at(19_999)).toEqual(["play", 0, 1, 19_999]);
    expect(at(20_000)).toEqual(["pause", 0, 1, 0]);
    expect(at(26_000)).toEqual(["play", 0, 2, 1_000]);
    expect(at(50_000)).toEqual(["pause", 0, 2, 5_000]);
    expect(at(53_000)).toEqual(["play", 1, 1, 0]);
    expect(at(90_999)).toEqual(["pause", 1, 1, 7_999]);
    expect(at(91_000)).toEqual(["end"]);
    expect(at(-5)).toEqual(["play", 0, 1, 0]);
  });

  it("says which clip is heard (or paused after) and which time", () => {
    expect(clipAt(tl, 2)).toEqual({ clip: 0, pass: 2, playing: true });
    expect(clipAt(tl, 3)).toEqual({ clip: 0, pass: 2, playing: false });
    expect(clipAt(tl, 6)).toBeNull();
  });

  it("puts the track head inside the segment, never past its end", () => {
    expect(trackAt(tl, 2, 1_000)).toBe(26_000);
    expect(trackAt(tl, 2, 99_000)).toBe(45_000);
    expect(trackAt(tl, 6, 0)).toBe(91_000);
  });

  it("marks the clip heard as current, the ones before as past", () => {
    expect(clipStates(tl, -1)).toEqual(["ahead", "ahead"]);
    expect(clipStates(tl, 0)).toEqual(["current", "ahead"]);
    expect(clipStates(tl, 3)).toEqual(["current", "ahead"]);
    expect(clipStates(tl, 4)).toEqual(["past", "current"]);
    expect(clipStates(tl, 6)).toEqual(["past", "past"]);
  });

  it("skips to the first play of the next clip", () => {
    expect(nextClipPlay(tl, 0)).toBe(4);
    expect(nextClipPlay(tl, 4)).toBe(6);
    expect(playIndex(tl, 0, 2)).toBe(2);
    expect(playIndex(tl, 1, 2)).toBe(-1);
  });
});

describe("resumePoint after a reload", () => {
  const clips = [
    { durationMs: 20_000, maxPlays: 2 },
    { durationMs: 30_000, maxPlays: 1 },
    { durationMs: 25_000, maxPlays: 2 },
  ];
  const tl = buildTimeline(clips);
  const with_ = (used: number[]) => clips.map((c, i) => ({ ...c, playsUsed: used[i] }));

  it("starts with reading time when nothing was played", () => {
    expect(resumePoint(tl, with_([0, 0, 0]))).toEqual({ kind: "start" });
  });

  it("goes on at the start of the current clip, at its next play", () => {
    // Cut off during the first play of clip 0: that play is counted, the second play comes next.
    expect(resumePoint(tl, with_([1, 0, 0]))).toEqual({ kind: "resume", index: playIndex(tl, 0, 2) });
    // Clip 1 (one play) was cut off: it is used up, the part goes on with clip 2.
    expect(resumePoint(tl, with_([2, 1, 0]))).toEqual({ kind: "resume", index: playIndex(tl, 2, 1) });
  });

  it("never grants a play beyond maxPlays", () => {
    expect(resumePoint(tl, with_([2, 1, 2]))).toEqual({ kind: "ended" });
    expect(resumePoint(tl, with_([5, 3, 9]))).toEqual({ kind: "ended" });
    const r = resumePoint(tl, with_([2, 0, 1]));
    expect(r).toEqual({ kind: "resume", index: playIndex(tl, 1, 1) });
  });
});

describe("reading time and clip kinds", () => {
  it("gives 10 s per question, between 30 s and 90 s", () => {
    expect(readingMs(1)).toBe(30_000);
    expect(readingMs(5)).toBe(50_000);
    expect(readingMs(20)).toBe(90_000);
  });

  it("keeps the descriptive part of a clip's title", () => {
    expect(clipKind("Text 1: Sie hören eine Information im Radio.")).toBe("Sie hören eine Information im Radio.");
    expect(clipKind("Durchsage am Bahnhof")).toBe("Durchsage am Bahnhof");
    expect(clipKind("Text 2")).toBeNull();
    expect(clipKind("Text 1 (Aufgaben 1 und 2)")).toBeNull();
    expect(clipKind("Nummer 10")).toBeNull();
    expect(clipKind("Aufgabe 6")).toBeNull();
  });
});

describe("clipFill", () => {
  const tl = buildTimeline([
    { durationMs: 20_000, maxPlays: 2 },
    { durationMs: 30_000, maxPlays: 1 },
  ]);
  // Clip 0: 0 to 53 s (two plays, 5 s, 8 s); clip 1: 53 to 91 s.
  it("fills each clip's window as the recording goes through it", () => {
    expect(clipFill(tl, 0)).toEqual([0, 0]);
    expect(clipFill(tl, 26_500)).toEqual([0.5, 0]);
    expect(clipFill(tl, 53_000)).toEqual([1, 0]);
    expect(clipFill(tl, 72_000)).toEqual([1, 0.5]);
    expect(clipFill(tl, tl.totalMs)).toEqual([1, 1]);
  });
  it("leaves a clip with no play empty", () => {
    const none = buildTimeline([
      { durationMs: 10_000, maxPlays: 0 },
      { durationMs: 10_000, maxPlays: 1 },
    ]);
    expect(clipFill(none, none.totalMs)).toEqual([0, 1]);
  });
});

describe("peekAt and peekShown (read ahead, owner 2026-12-15)", () => {
  it("opens any text while the recording runs, the ones ahead too, as a peek tied to the clip heard", () => {
    // Text 2 (block 1, clip 1) is heard: text 4 ahead and text 1 behind are both peeks while clip 1 is heard.
    expect(peekAt(3, 1, 1)).toEqual({ block: 3, clip: 1 });
    expect(peekAt(0, 1, 1)).toEqual({ block: 0, clip: 1 });
  });
  it("ends the peek when the text heard is opened, or when nothing is heard", () => {
    expect(peekAt(1, 1, 1)).toBeNull();
    expect(peekAt(2, 0, null)).toBeNull();
  });
  it("keeps the peeked text on screen only while the same clip is heard: the screen follows the recording on", () => {
    const peek = { block: 3, clip: 1 };
    expect(peekShown(peek, 1, true)).toBe(3);
    // The recording moved on to clip 2: back to the text heard.
    expect(peekShown(peek, 2, true)).toBeNull();
    // Not running (reading time, after the end): no peek.
    expect(peekShown(peek, 1, false)).toBeNull();
    expect(peekShown(null, 1, true)).toBeNull();
  });
});
