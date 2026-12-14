import { describe, expect, it } from "vitest";
import { TEIL_DIALOG_SHAPES } from "./dialog";
import { redemittelFor, TEIL_REDEMITTEL } from "./redemittel";

describe("Redemittel lists", () => {
  it("every B1 and B2 dialogue part has a list, no other part does", () => {
    for (const key of Object.keys(TEIL_DIALOG_SHAPES)) {
      const [level, part] = key.split(":");
      const groups = redemittelFor(level, part);
      if (level === "B1" || level === "B2") expect(groups, key).not.toBeNull();
      else expect(groups, key).toBeNull();
    }
    for (const key of Object.keys(TEIL_REDEMITTEL)) expect(TEIL_DIALOG_SHAPES[key], key).toBeDefined();
    expect(redemittelFor("B1", "L1")).toBeNull();
    expect(redemittelFor(undefined, "S3")).toBeNull();
  });

  it("each list has 2 to 4 groups and 6 to 9 phrases, without an em dash", () => {
    for (const [key, groups] of Object.entries(TEIL_REDEMITTEL)) {
      const phrases = groups.flatMap((g) => g.phrases);
      expect(groups.length, key).toBeGreaterThanOrEqual(2);
      expect(groups.length, key).toBeLessThanOrEqual(4);
      expect(phrases.length, key).toBeGreaterThanOrEqual(6);
      expect(phrases.length, key).toBeLessThanOrEqual(9);
      expect(JSON.stringify(groups), key).not.toContain("—");
    }
  });
});
