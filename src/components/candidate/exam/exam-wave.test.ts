import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { playWave, waveWhenSettled, WAVE_FALLBACK_MS, WAVE_MS } from "./exam-wave";

/** The little of a DOM the wave touches: a class list that remembers every change, and a layout read. */
function fakeBox() {
  const classes = new Set<string>();
  const log: string[] = [];
  const box = {
    offsetWidth: 1,
    classList: {
      add: (c: string) => {
        classes.add(c);
        log.push(`+${c}`);
      },
      remove: (c: string) => {
        classes.delete(c);
        log.push(`-${c}`);
      },
    },
  };
  return { box: box as unknown as HTMLElement, classes, log };
}

function fakeScroller() {
  const handlers = new Set<() => void>();
  const scroller = {
    addEventListener: (_: string, h: () => void) => handlers.add(h),
    removeEventListener: (_: string, h: () => void) => handlers.delete(h),
  };
  return { scroller: scroller as unknown as HTMLElement, fire: () => [...handlers].forEach((h) => h()), handlers };
}

describe("exam wave", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("window", globalThis);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("waves for half a second and then takes the class off", () => {
    const { box, classes } = fakeBox();
    playWave(box);
    expect(classes.has("exam-wave")).toBe(true);
    vi.advanceTimersByTime(WAVE_MS - 1);
    expect(classes.has("exam-wave")).toBe(true);
    vi.advanceTimersByTime(1);
    expect(classes.has("exam-wave")).toBe(false);
  });

  it("a second wave on the same box restarts it: the class goes off and on again, and lasts a full half second", () => {
    const { box, classes, log } = fakeBox();
    playWave(box);
    vi.advanceTimersByTime(300);
    playWave(box);
    expect(log.slice(-2)).toEqual(["-exam-wave", "+exam-wave"]);
    vi.advanceTimersByTime(300);
    expect(classes.has("exam-wave")).toBe(true);
    vi.advanceTimersByTime(200);
    expect(classes.has("exam-wave")).toBe(false);
  });

  it("waves at once when no glide is needed", () => {
    const { box, classes } = fakeBox();
    const { scroller } = fakeScroller();
    waveWhenSettled(box, scroller, false);
    expect(classes.has("exam-wave")).toBe(true);
  });

  it("waits for the end of the glide, then waves once", () => {
    const { box, classes, log } = fakeBox();
    const { scroller, fire, handlers } = fakeScroller();
    waveWhenSettled(box, scroller, true);
    expect(classes.has("exam-wave")).toBe(false);
    fire();
    expect(classes.has("exam-wave")).toBe(true);
    expect(handlers.size).toBe(0);
    vi.advanceTimersByTime(WAVE_FALLBACK_MS);
    // The fallback timer was cancelled by the event: still one wave.
    expect(log.filter((l) => l === "+exam-wave")).toHaveLength(1);
  });

  it("waves after the fallback time when the browser never says the glide ended", () => {
    const { box, classes } = fakeBox();
    const { scroller, handlers } = fakeScroller();
    waveWhenSettled(box, scroller, true);
    vi.advanceTimersByTime(WAVE_FALLBACK_MS - 1);
    expect(classes.has("exam-wave")).toBe(false);
    vi.advanceTimersByTime(1);
    expect(classes.has("exam-wave")).toBe(true);
    expect(handlers.size).toBe(0);
  });

  it("the cleanup cancels a wave that has not started", () => {
    const { box, classes } = fakeBox();
    const { scroller, handlers } = fakeScroller();
    const cancel = waveWhenSettled(box, scroller, true);
    cancel();
    vi.advanceTimersByTime(WAVE_FALLBACK_MS + 10);
    expect(classes.has("exam-wave")).toBe(false);
    expect(handlers.size).toBe(0);
  });
});
