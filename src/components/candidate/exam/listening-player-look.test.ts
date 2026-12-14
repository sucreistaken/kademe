import { describe, expect, it } from "vitest";
import { isLowVolume, playerControls } from "./listening-player-look";

describe("playerControls", () => {
  it("offers the sound check and the start button in the reading time", () => {
    expect(playerControls("reading")).toEqual({ soundCheck: true, start: true, goOn: false, wave: true, volume: true });
  });

  it("keeps the sound check but not the start button during the countdown", () => {
    expect(playerControls("countdown")).toEqual({ soundCheck: true, start: false, goOn: false, wave: true, volume: true });
  });

  it("shows only the wave and the volume while the recording runs", () => {
    expect(playerControls("run")).toEqual({ soundCheck: false, start: false, goOn: false, wave: true, volume: true });
  });

  it("offers Continue after a stop, without the sound check", () => {
    expect(playerControls("halted")).toEqual({ soundCheck: false, start: false, goOn: true, wave: true, volume: true });
  });

  it("drops the wave, the volume and the sound check once the recording has ended", () => {
    expect(playerControls("ended")).toEqual({ soundCheck: false, start: false, goOn: false, wave: false, volume: false });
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
