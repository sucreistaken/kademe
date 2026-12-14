import { describe, expect, it } from "vitest";
import { HIDE_AFTER_MS, SPEECH_NEEDED_MS, startPrepareSpeech, watchPrepareSpeech, type PrepareSpeechWatch } from "./prepare-speech";

const feed = (levels: number[], step = 100, from: PrepareSpeechWatch = startPrepareSpeech()) => levels.reduce((w, l) => watchPrepareSpeech(w, l, step), from);
const times = (level: number, ms: number, step = 100) => Array.from({ length: Math.ceil(ms / step) }, () => level);

describe("the note that nothing is recorded yet", () => {
  it("stays away in silence and for a short noise", () => {
    expect(feed(times(0.01, 30_000)).showing).toBe(false);
    expect(feed([...times(0, 1000), ...times(0.4, 400), ...times(0, 2000)]).showing).toBe(false);
  });

  it("shows once speech has lasted long enough", () => {
    expect(feed(times(0.2, SPEECH_NEEDED_MS - 100)).showing).toBe(false);
    expect(feed(times(0.2, SPEECH_NEEDED_MS)).showing).toBe(true);
  });

  it("counts speech with small pauses between words", () => {
    const talk = [...times(0.2, 300), ...times(0.01, 100)];
    expect(feed([...talk, ...talk, ...talk, ...talk]).showing).toBe(true);
  });

  it("does not add up speech spread over a long time", () => {
    const sparse = [...times(0.2, 300), ...times(0, 1700)];
    expect(feed(Array.from({ length: 6 }, () => sparse).flat()).showing).toBe(false);
  });

  it("goes away after a few seconds of quiet, not before", () => {
    const talking = feed(times(0.2, 2000));
    expect(talking.showing).toBe(true);
    expect(feed(times(0, HIDE_AFTER_MS - 100), 100, talking).showing).toBe(true);
    expect(feed(times(0, HIDE_AFTER_MS), 100, talking).showing).toBe(false);
  });

  it("keeps showing while the student keeps talking, and restarts the quiet count after a word", () => {
    const talking = feed(times(0.2, 2000));
    expect(feed(times(0.2, 10_000), 100, talking).showing).toBe(true);
    const paused = feed([...times(0, 3000), ...times(0.2, 100), ...times(0, 3000)], 100, talking);
    expect(paused.showing).toBe(true);
  });

  it("ignores a broken level", () => {
    expect(feed(times(Number.NaN, 5000)).showing).toBe(false);
  });
});
