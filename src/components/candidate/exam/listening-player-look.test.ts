import { describe, expect, it } from "vitest";
import { clipClock, clock, countdownClock, isLowVolume, litBars, playFraction, playerControls, recordingTrack } from "./listening-player-look";
import { buildTimeline, trackAt } from "./listening-sequence";

describe("clock", () => {
  it("says minutes and seconds, rounded down", () => {
    expect(clock(0)).toBe("0:00");
    expect(clock(23_900)).toBe("0:23");
    expect(clock(48_000)).toBe("0:48");
    expect(clock(125_000)).toBe("2:05");
    expect(clock(-5)).toBe("0:00");
    expect(clock(Number.NaN)).toBe("0:00");
  });

  it("counts a countdown up to the next second", () => {
    expect(countdownClock(7_100)).toBe("0:08");
    expect(countdownClock(8_000)).toBe("0:08");
    expect(countdownClock(1)).toBe("0:01");
    expect(countdownClock(0)).toBe("0:00");
    expect(countdownClock(-200)).toBe("0:00");
  });

  it("says heard and total for a play, nothing while the length is unknown", () => {
    expect(clipClock(23_400, 48_000)).toBe("0:23 / 0:48");
    expect(clipClock(60_000, 48_000)).toBe("0:48 / 0:48");
    expect(clipClock(0, null)).toBeNull();
    expect(clipClock(0, 0)).toBeNull();
  });
});

describe("wave progress", () => {
  it("is the share of the play heard", () => {
    expect(playFraction(12_000, 48_000)).toBe(0.25);
    expect(playFraction(99_000, 48_000)).toBe(1);
    expect(playFraction(-1, 48_000)).toBe(0);
    expect(playFraction(5_000, null)).toBe(0);
  });

  it("lights the bars up to the playhead", () => {
    expect(litBars(0, 30)).toBe(0);
    expect(litBars(0.5, 30)).toBe(15);
    expect(litBars(0.099, 30)).toBe(2);
    expect(litBars(1, 30)).toBe(30);
    expect(litBars(1.4, 30)).toBe(30);
    expect(litBars(Number.NaN, 30)).toBe(0);
  });
});

describe("recordingTrack", () => {
  // Text 1: 20 s twice (0 to 45 s, then 8 s pause); Text 2: 30 s once (53 s to 83 s, then 8 s pause).
  const tl = buildTimeline([
    { durationMs: 20_000, maxPlays: 2 },
    { durationMs: 30_000, maxPlays: 1 },
  ]);

  it("weighs each text by its plays and the pauses between them, not the pause after", () => {
    expect(recordingTrack(tl, 0, null).map((p) => p.weight)).toEqual([45_000, 30_000]);
  });

  it("is all grey before the start and fills each text as it is heard", () => {
    expect(recordingTrack(tl, 0, null).map((p) => p.fill)).toEqual([0, 0]);
    // Second play of Text 1, 10 s in: 35 s of 45 s.
    const mid = recordingTrack(tl, trackAt(tl, 2, 10_000), 0);
    expect(mid.map((p) => p.fill)).toEqual([35 / 45, 0]);
    expect(mid.map((p) => p.current)).toEqual([true, false]);
  });

  it("keeps a text full through the pause after it, then fills the next one", () => {
    // The 8 s pause after Text 1: Text 1 full, Text 2 not started.
    expect(recordingTrack(tl, trackAt(tl, 3, 4_000), 0).map((p) => p.fill)).toEqual([1, 0]);
    expect(recordingTrack(tl, trackAt(tl, 4, 15_000), 1).map((p) => p.fill)).toEqual([1, 0.5]);
    expect(recordingTrack(tl, tl.totalMs, null).map((p) => p.fill)).toEqual([1, 1]);
  });

  it("leaves out a clip with no play", () => {
    const none = buildTimeline([
      { durationMs: 10_000, maxPlays: 0 },
      { durationMs: 10_000, maxPlays: 1 },
    ]);
    expect(recordingTrack(none, 0, 1).map((p) => [p.clip, p.current])).toEqual([[1, true]]);
  });
});

describe("playerControls", () => {
  it("offers the sound check and the start button in the reading time", () => {
    expect(playerControls("reading")).toEqual({ soundCheck: true, start: true, goOn: false, wave: true, progress: false, volume: true });
  });

  it("keeps the sound check but not the start button during the countdown", () => {
    expect(playerControls("countdown")).toEqual({ soundCheck: true, start: false, goOn: false, wave: true, progress: false, volume: true });
  });

  it("shows the wave, the progress and the volume while the recording runs", () => {
    expect(playerControls("run")).toEqual({ soundCheck: false, start: false, goOn: false, wave: true, progress: true, volume: true });
  });

  it("offers Continue after a stop, without the sound check", () => {
    expect(playerControls("halted")).toEqual({ soundCheck: false, start: false, goOn: true, wave: true, progress: true, volume: true });
  });

  it("drops the wave, the volume and the sound check once the recording has ended", () => {
    expect(playerControls("ended")).toEqual({ soundCheck: false, start: false, goOn: false, wave: false, progress: false, volume: false });
  });
});

describe("isLowVolume", () => {
  it("is low below 40 % of the slider and not from 40 % up", () => {
    expect(isLowVolume(0)).toBe(true);
    expect(isLowVolume(0.1 + 0.2)).toBe(true);
    expect(isLowVolume(0.3)).toBe(true);
    expect(isLowVolume(0.4)).toBe(false);
    // The slider's steps of 0.1 can land a hair under 0.4.
    expect(isLowVolume(0.1 * 4)).toBe(false);
    expect(isLowVolume(0.39999999999)).toBe(false);
    expect(isLowVolume(1)).toBe(false);
  });
});
