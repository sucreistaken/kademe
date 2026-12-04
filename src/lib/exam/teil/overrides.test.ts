import { describe, expect, it } from "vitest";
import { COURSE_OUTCOME_OVERRIDE_KEY, courseOutcomeOverrideEntry } from "../course/decisions";
import { teilCloseEntry, teilCloseOf, teilShortsCheckedEntry, teilShortsCheckedOf, TEIL_CLOSE_KEY, TEIL_SHORT_CHECKED_KEY } from "./overrides";

const at = new Date("2026-12-04T10:00:00.000Z");

describe("Teil overrides", () => {
  it("round trip: closing an open result", () => {
    const entry = teilCloseEntry({ as: "NOT_PASSED", reason: "did not come back", userId: "u1", at });
    expect(entry).toEqual({ level: "NOT_PASSED", decider: "TEACHER", userId: "u1", reason: "did not come back", at: at.toISOString() });
    expect(teilCloseOf({ [TEIL_CLOSE_KEY]: entry })).toEqual({ as: "NOT_PASSED", reason: "did not come back", userId: "u1", at: at.toISOString() });
    expect(teilCloseOf({ [TEIL_CLOSE_KEY]: teilCloseEntry({ as: "PARTIAL", reason: "ill", userId: "u2", at }) })?.as).toBe("PARTIAL");
  });

  it("round trip: short answers checked", () => {
    const entry = teilShortsCheckedEntry({ userId: "u1", at });
    expect(entry.level).toBe("CHECKED");
    expect(teilShortsCheckedOf({ [TEIL_SHORT_CHECKED_KEY]: entry })).toEqual({ userId: "u1", at: at.toISOString() });
  });

  it("ignores foreign keys, other values and an empty map", () => {
    const foreign = { [COURSE_OUTCOME_OVERRIDE_KEY]: courseOutcomeOverrideEntry({ outcome: "PASS", reason: "r", userId: "u", at }) };
    expect(teilCloseOf(foreign)).toBeNull();
    expect(teilShortsCheckedOf(foreign)).toBeNull();
    expect(teilCloseOf({ [TEIL_CLOSE_KEY]: { ...teilCloseEntry({ as: "PARTIAL", reason: "r", userId: "u", at }), level: "PASS" } })).toBeNull();
    expect(teilShortsCheckedOf({ [TEIL_SHORT_CHECKED_KEY]: { ...teilShortsCheckedEntry({ userId: "u", at }), level: "PARTIAL" } })).toBeNull();
    expect(teilCloseOf(null)).toBeNull();
    expect(teilShortsCheckedOf(undefined)).toBeNull();
    expect(teilCloseOf({})).toBeNull();
  });
});
