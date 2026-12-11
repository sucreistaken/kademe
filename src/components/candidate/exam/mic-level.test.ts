import { describe, expect, it } from "vitest";
import { peakOf } from "./mic-level";

describe("peakOf", () => {
  it("is 0 for silence and follows the loudest sample", () => {
    expect(peakOf([128, 128, 128])).toBe(0);
    expect(peakOf([128, 160, 100])).toBeCloseTo(32 / 128);
    expect(peakOf([0, 255])).toBe(1);
  });
});
