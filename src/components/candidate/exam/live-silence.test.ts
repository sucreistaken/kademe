import { describe, expect, it } from "vitest";
import { startSilence, trackSilence, type SilenceTracker } from "./live-silence";

/*
 * The automatic end of a live answer, read at the page's 200 ms tick. The browser test of 2026-12-11 saw an answer run
 * to its clock: the dev camera's microphone is a constant tone at 0.001 (never speech, so never ended, by design), and a
 * real room has single loud readings and a meter that only moves by more than 0.02. These cases pin the end down.
 */

const TICK = 200;

/** Feeds `levels` one tick apart from `from`; returns the tracker and the first time the answer ended (or null). */
function feed(t: SilenceTracker, from: number, levels: number[], endSilenceMs: number): { t: SilenceTracker; endedAt: number | null; at: number } {
  let endedAt: number | null = null;
  let at = from;
  for (const lvl of levels) {
    at += TICK;
    const r = trackSilence(t, lvl, at, endSilenceMs);
    t = r.tracker;
    if (r.end && endedAt === null) endedAt = at;
  }
  return { t, endedAt, at };
}

const times = (n: number, lvl: number) => Array.from({ length: n }, () => lvl);

describe("the automatic end of a live answer", () => {
  it("ends about the level's silence after the candidate stops (B1, 1.8 s)", () => {
    const start = startSilence(0);
    const spoke = feed(start, 0, [0.01, 0.01, ...times(15, 0.3)], 1800);
    expect(spoke.endedAt).toBeNull();
    const stopped = spoke.at;
    const quiet = feed(spoke.t, stopped, times(20, 0.01), 1800);
    expect(quiet.endedAt).not.toBeNull();
    expect(quiet.endedAt! - stopped).toBeLessThanOrEqual(1800 + TICK);
    expect(quiet.endedAt! - stopped).toBeGreaterThanOrEqual(1800);
  });

  it("never ends an answer with no speech (the dev microphone's quiet tone)", () => {
    const r = feed(startSilence(0), 0, times(150, 0.001), 2500);
    expect(r.endedAt).toBeNull();
    expect(r.t.spokeMs).toBe(0);
  });

  it("does not take single loud readings (a click, a beep once a second) for speech", () => {
    const beeps = Array.from({ length: 60 }, (_, i) => (i % 5 === 0 ? 0.5 : 0.01));
    const r = feed(startSilence(0), 0, beeps, 1800);
    expect(r.t.spokeMs).toBe(0);
    expect(r.endedAt).toBeNull();
  });

  it("is not held open by single peaks of the room after speech", () => {
    const spoke = feed(startSilence(0), 0, [0.01, ...times(10, 0.3)], 2200);
    const room = Array.from({ length: 30 }, (_, i) => (i % 4 === 1 ? 0.08 : 0.02));
    const r = feed(spoke.t, spoke.at, room, 2200);
    expect(r.endedAt).not.toBeNull();
    expect(r.endedAt! - spoke.at).toBeLessThanOrEqual(2200 + TICK);
  });

  it("is not held open by a meter that stays just over the fixed minimum after speech", () => {
    // The meter only changes by more than 0.02: after loud speech it can rest at 0.07 in a quiet room.
    const spoke = feed(startSilence(0), 0, [0.02, ...times(10, 0.35)], 1500);
    const r = feed(spoke.t, spoke.at, times(20, 0.07), 1500);
    expect(r.endedAt).not.toBeNull();
  });

  it("keeps a quiet speaker's answer open while they speak", () => {
    const quietVoice = Array.from({ length: 40 }, (_, i) => (i % 3 === 2 ? 0.07 : 0.1));
    const r = feed(startSilence(0), 0, [0.01, ...quietVoice], 1200);
    expect(r.t.spokeMs).toBeGreaterThan(700);
    expect(r.endedAt).toBeNull();
  });

  it("waits through a short pause in the middle of an answer", () => {
    const spoke = feed(startSilence(0), 0, [0.01, ...times(8, 0.3)], 2200);
    const pause = feed(spoke.t, spoke.at, times(8, 0.01), 2200); // 1.6 s, under 2.2 s
    expect(pause.endedAt).toBeNull();
    const again = feed(pause.t, pause.at, times(5, 0.3), 2200);
    expect(again.endedAt).toBeNull();
  });
});
