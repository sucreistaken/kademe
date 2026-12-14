import { describe, expect, it } from "vitest";
import { clipClock, clock, countdownClock, isLowVolume, litBars, playFraction, playerControls, recordingTrack, soundingClip, totalClock } from "./listening-player-look";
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

describe("totalClock (user 2026-12-15: the whole part as one track)", () => {
  // Text 1: 20 s twice (45 s, then 8 s pause); Text 2: 30 s once (then 8 s pause): 91 s in all.
  const lengths = [
    { durationMs: 20_000, maxPlays: 2 },
    { durationMs: 30_000, maxPlays: 1 },
  ];
  const tl = buildTimeline(lengths);

  it("counts every text with its repeats and the pauses, the pause after the last one included", () => {
    expect(tl.totalMs).toBe(91_000);
    expect(totalClock(0, tl.totalMs, lengths)).toBe("0:00 / 1:31");
    // Second play of Text 1, 10 s in: 35 s into the part.
    expect(totalClock(trackAt(tl, 2, 10_000), tl.totalMs, lengths)).toBe("0:35 / 1:31");
    expect(totalClock(tl.totalMs + 5_000, tl.totalMs, lengths)).toBe("1:31 / 1:31");
  });

  it("shows nothing while the length of a text that plays is unknown, never a made-up total", () => {
    const unknown = [lengths[0], { durationMs: null, maxPlays: 1 }];
    expect(totalClock(0, buildTimeline(unknown).totalMs, unknown)).toBeNull();
    // A clip with no play does not count, known or not.
    const skipped = [...lengths, { durationMs: null, maxPlays: 0 }];
    expect(totalClock(0, buildTimeline(skipped).totalMs, skipped)).toBe("0:00 / 1:31");
    expect(totalClock(0, 0, [])).toBeNull();
  });
});

describe("soundingClip", () => {
  it("is the clip of a play segment while the recording runs, loading or playing", () => {
    expect(soundingClip("run", { kind: "play", clip: 2 })).toBe(2);
  });

  it("is none in a pause, before the start, when stopped and after the end", () => {
    expect(soundingClip("run", { kind: "pause", clip: 2 })).toBeNull();
    expect(soundingClip("reading", null)).toBeNull();
    expect(soundingClip("countdown", null)).toBeNull();
    expect(soundingClip("halted", { kind: "play", clip: 1 })).toBeNull();
    expect(soundingClip("ended", null)).toBeNull();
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
