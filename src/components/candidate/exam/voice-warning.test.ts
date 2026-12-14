import { describe, expect, it } from "vitest";
import { LOW_AFTER_MS, SILENT_AFTER_MS, startVoiceWatch, watchVoice, type VoiceWatch } from "./voice-warning";

const feed = (levels: number[], step = 250, from: VoiceWatch = startVoiceWatch()) => levels.reduce((w, l) => watchVoice(w, l, step), from);
const times = (level: number, ms: number, step = 250) => Array.from({ length: Math.ceil(ms / step) }, () => level);

describe("the voice note while recording", () => {
  it("stays away while the voice is clear", () => {
    expect(feed(times(0.3, 20_000)).warning).toBeNull();
  });

  it("asks for a louder voice after a few seconds of a quiet one", () => {
    expect(feed(times(0.05, LOW_AFTER_MS - 250)).warning).toBeNull();
    expect(feed(times(0.05, LOW_AFTER_MS)).warning).toBe("low");
  });

  it("says it cannot hear after a long silence, not after a short pause", () => {
    expect(feed(times(0, 2000)).warning).toBeNull();
    expect(feed(times(0, SILENT_AFTER_MS)).warning).toBe("silent");
  });

  it("goes away at once when the voice is clear again", () => {
    const low = feed(times(0.05, LOW_AFTER_MS));
    expect(watchVoice(low, 0.3, 250).warning).toBeNull();
    const silent = feed(times(0, SILENT_AFTER_MS));
    expect(watchVoice(silent, 0.3, 250).warning).toBeNull();
  });

  it("counts a frozen tab as one short tick and reads a broken level as silence", () => {
    expect(watchVoice(startVoiceWatch(), 0.05, 60_000).warning).toBeNull();
    expect(watchVoice(startVoiceWatch(), Number.NaN, 250).silentMs).toBe(250);
  });
});
