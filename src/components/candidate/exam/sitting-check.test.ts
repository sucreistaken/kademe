import { describe, expect, it, vi } from "vitest";
import { captureReference, sittingTwoCheckPath, skipsBreak } from "./sitting-check";

const noWait = () => Promise.resolve();

describe("the reference photo of a device check", () => {
  it("is taken on every run of the check, never skipped because one was taken before", async () => {
    const capture = vi.fn(async () => true);
    expect(await captureReference(capture, { sleep: noWait })).toBe(true);
    expect(await captureReference(capture, { sleep: noWait })).toBe(true);
    expect(capture).toHaveBeenCalledTimes(2);
  });

  it("is tried again a moment later while the camera has no picture yet", async () => {
    const results = [false, false, true];
    const capture = vi.fn(async () => results.shift() ?? false);
    const sleep = vi.fn(noWait);
    expect(await captureReference(capture, { sleep, waitMs: 700 })).toBe(true);
    expect(capture).toHaveBeenCalledTimes(3);
    expect(sleep).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenCalledWith(700);
  });

  it("gives up after its tries and says so (the server then decides)", async () => {
    const capture = vi.fn(async () => false);
    const sleep = vi.fn(noWait);
    expect(await captureReference(capture, { sleep, tries: 3 })).toBe(false);
    expect(capture).toHaveBeenCalledTimes(3);
    expect(sleep).toHaveBeenCalledTimes(2);
  });
});

describe("the second sitting's check address", () => {
  it("opens the device check without the break screen, and only that query does", () => {
    const path = sittingTwoCheckPath("ab c");
    expect(path).toBe("/a/ab%20c/check?sitting=2");
    expect(skipsBreak({ sitting: "2" })).toBe(true);
    expect(skipsBreak({ sitting: ["2", "1"] })).toBe(true);
    expect(skipsBreak({ sitting: "1" })).toBe(false);
    expect(skipsBreak({})).toBe(false);
  });
});
