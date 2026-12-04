import { describe, expect, it } from "vitest";
import {
  describeWritingLength,
  lengthReference,
  writingLength,
  writingLengthFields,
  writingLengthLabel,
  writingLengthSensible,
} from "./writing-length";

describe("writingLength", () => {
  it("reads the four shapes", () => {
    expect(writingLength({ minWords: 40, maxWords: 60 })).toEqual({ kind: "RANGE", min: 40, max: 60 });
    expect(writingLength({ minWords: 150 })).toEqual({ kind: "MIN", min: 150 });
    expect(writingLength({ aboutWords: 80 })).toEqual({ kind: "ABOUT", about: 80 });
    expect(writingLength({})).toEqual({ kind: "NONE" });
  });

  it("measures against the minimum or the approximate length, and nothing without a length", () => {
    expect(lengthReference(writingLength({ minWords: 40, maxWords: 60 }))).toBe(40);
    expect(lengthReference(writingLength({ minWords: 150 }))).toBe(150);
    expect(lengthReference(writingLength({ aboutWords: 80 }))).toBe(80);
    expect(lengthReference(writingLength({}))).toBeUndefined();
  });

  it("says each shape in English and as a short label", () => {
    expect(describeWritingLength({ kind: "RANGE", min: 40, max: 60 })).toBe("40-60 words");
    expect(describeWritingLength({ kind: "MIN", min: 150 })).toBe("at least 150 words");
    expect(describeWritingLength({ kind: "ABOUT", about: 80 })).toBe("about 80 words");
    expect(describeWritingLength({ kind: "NONE" })).toBe("no word count");
    expect(writingLengthLabel({ kind: "RANGE", min: 40, max: 60 })).toBe("40-60");
    expect(writingLengthLabel({ kind: "MIN", min: 150 })).toBe("≥ 150");
    expect(writingLengthLabel({ kind: "ABOUT", about: 80 })).toBe("≈ 80");
    expect(writingLengthLabel({ kind: "NONE" })).toBeNull();
  });

  it("copies only the fields that are set", () => {
    expect(writingLengthFields({ minWords: 40, maxWords: 60 })).toEqual({ minWords: 40, maxWords: 60 });
    expect(writingLengthFields({ aboutWords: 80 })).toEqual({ aboutWords: 80 });
    expect(Object.keys(writingLengthFields({}))).toEqual([]);
  });
});

describe("writingLengthSensible", () => {
  it("keeps the range rule it always had", () => {
    expect(writingLengthSensible({ minWords: 10, maxWords: 11 })).toBe(true);
    expect(writingLengthSensible({ minWords: 9, maxWords: 40 })).toBe(false);
    expect(writingLengthSensible({ minWords: 40, maxWords: 40 })).toBe(false);
    expect(writingLengthSensible({ minWords: 60, maxWords: 40 })).toBe(false);
  });

  it("accepts a whole minimum or approximate length of at least 10, and no length at all", () => {
    expect(writingLengthSensible({ minWords: 150 })).toBe(true);
    expect(writingLengthSensible({ aboutWords: 80 })).toBe(true);
    expect(writingLengthSensible({})).toBe(true);
    expect(writingLengthSensible({ minWords: 5 })).toBe(false);
    expect(writingLengthSensible({ aboutWords: 7.5 })).toBe(false);
    expect(writingLengthSensible({ aboutWords: 0 })).toBe(false);
  });

  it("refuses a maximum alone, an approximate length mixed with a minimum or maximum, and values that are not numbers", () => {
    expect(writingLengthSensible({ maxWords: 80 })).toBe(false);
    expect(writingLengthSensible({ minWords: 60, aboutWords: 80 })).toBe(false);
    expect(writingLengthSensible({ minWords: 60, maxWords: 100, aboutWords: 80 })).toBe(false);
    expect(writingLengthSensible({ aboutWords: "80" as unknown as number })).toBe(false);
    expect(writingLengthSensible({ minWords: null as unknown as number })).toBe(false);
  });
});
