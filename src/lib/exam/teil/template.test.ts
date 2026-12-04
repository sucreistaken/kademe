import { describe, expect, it } from "vitest";
import { TEIL_TEMPLATE, isTeilLevel, teilPart, teilParts } from "./template";
import { TEIL_LEVELS, TEIL_SKILLS, type TeilLevel, type TeilSkill } from "./types";

const PARTS_PER_LEVEL: Record<TeilLevel, number> = { A1: 13, A2: 13, B1: 15, B2: 14, C1: 16 };
const MINUTES_PER_LEVEL: Record<TeilLevel, number> = { A1: 105, A2: 138, B1: 196, B2: 221, C1: 263 };
// [parts, units, rawMax, minutes] per level and skill
const SKILL_TOTALS: Record<TeilLevel, Record<TeilSkill, number[]>> = {
  // Rows carry the corrections of docs/superpowers/specs/2026-12-04-teil-corrections.md (the template bends to the official exam).
  A1: { L: [3, 15, 15, 27], H: [3, 17, 17, 24], SB: [2, 16, 16, 16], W: [2, 6, 50, 25], S: [3, 3, 50, 13] },
  A2: { L: [3, 21, 21, 35], H: [3, 24, 24, 32], SB: [2, 20, 20, 20], W: [2, 2, 50, 35], S: [3, 3, 50, 16] },
  B1: { L: [3, 30, 30, 50], H: [3, 30, 30, 40], SB: [2, 24, 24, 30], W: [3, 3, 50, 55], S: [4, 4, 50, 21] },
  // B2 L and SB carry the corrections of 2026-12-04 (official telc B2: Lesen 1 has 5 texts, both Sprachbausteine 10 gaps).
  B2: { L: [3, 29, 29, 57], H: [3, 32, 32, 45], SB: [2, 20, 20, 30], W: [2, 2, 50, 65], S: [4, 4, 50, 24] },
  C1: { L: [3, 33, 33, 65], H: [3, 34, 34, 47], SB: [2, 21, 21, 34], W: [3, 3, 50, 85], S: [5, 5, 50, 32] },
};

describe("Teil template", () => {
  it("has 71 parts and the pinned count per level", () => {
    expect(TEIL_TEMPLATE).toHaveLength(71);
    for (const level of TEIL_LEVELS) expect(teilParts(level)).toHaveLength(PARTS_PER_LEVEL[level]);
  });

  it("has unique ids per level that match the id pattern", () => {
    for (const level of TEIL_LEVELS) {
      const ids = teilParts(level).map((p) => p.id);
      expect(new Set(ids).size).toBe(ids.length);
      for (const id of ids) expect(id).toMatch(/^(L|H|SB|W|S)\d$/);
    }
  });

  it("sums minutes per level", () => {
    for (const level of TEIL_LEVELS) {
      expect(teilParts(level).reduce((n, p) => n + p.minutes, 0)).toBe(MINUTES_PER_LEVEL[level]);
    }
  });

  it("sums parts, units, raw max and minutes per level and skill", () => {
    for (const level of TEIL_LEVELS) {
      for (const skill of TEIL_SKILLS) {
        const parts = teilParts(level, skill);
        const sum = (f: (p: (typeof parts)[number]) => number) => parts.reduce((n, p) => n + f(p), 0);
        expect([parts.length, sum((p) => p.units), sum((p) => p.rawMax), sum((p) => p.minutes)], `${level} ${skill}`).toEqual(
          SKILL_TOTALS[level][skill],
        );
      }
    }
  });

  it("keeps every part consistent with its components, skill and plays", () => {
    for (const p of TEIL_TEMPLATE) {
      const where = `${p.level} ${p.id}`;
      expect(p.components.reduce((n, c) => n + c.units, 0), where).toBe(p.units);
      expect(p.id.replace(/\d$/, ""), where).toBe(p.skill);
      expect(p.plays !== null, where).toBe(p.skill === "H");
    }
  });

  it("matches the spot checks", () => {
    const b1l3 = teilPart("B1", "L3")!;
    expect(b1l3.components).toEqual([
      { format: "TF", units: 6 },
      { format: "MC3", units: 6 },
    ]);
    expect(b1l3.words).toEqual({ min: 400, max: 650, per: "TOTAL" });
    expect(b1l3.sources[0]).toEqual({ sourceId: "G_B1", part: "Lesen 1/2/5", role: "primary" });

    const c1l3 = teilPart("C1", "L3")!;
    expect(c1l3.components).toEqual([
      { format: "TFN", units: 6 },
      { format: "SENTENCE_GAP", units: 6 },
      { format: "MC3", units: 4 },
    ]);
    expect(c1l3.words).toEqual({ min: 750, max: 1000, per: "TOTAL" });

    const a1h1 = teilPart("A1", "H1")!;
    expect(a1h1.plays).toBe(2);
    expect(a1h1.clipSeconds).toEqual({ min: 10, max: 20 });

    const b1h3 = teilPart("B1", "H3")!;
    expect(b1h3.clipSeconds).toEqual({ min: 120, max: 180 });
    expect(b1h3.plays).toBe(1);

    expect(teilPart("B1", "L1")!.words).toEqual({ min: 50, max: 90, per: "TEXT" });

    const b1w1 = teilPart("B1", "W1")!;
    expect(b1w1.words).toEqual({ min: 70, max: 100, per: "ANSWER" });
    expect(b1w1.scoring).toBe("W_TEXT");
    expect(b1w1.criteria?.task_content).toBe(6);

    const a1w1 = teilPart("A1", "W1")!;
    expect(a1w1.scoring).toBe("FORM_KEY");
    expect(a1w1.pointsPerUnit).toBe(2);
    expect(a1w1.rawMax).toBe(10);
  });

  it("looks parts up", () => {
    expect(teilPart("B1", "Z9")).toBeUndefined();
    expect(teilParts("B1", "H").map((p) => p.id)).toEqual(["H1", "H2", "H3"]);
    expect(isTeilLevel("C1")).toBe(true);
    expect(isTeilLevel("C2")).toBe(false);
  });
});
