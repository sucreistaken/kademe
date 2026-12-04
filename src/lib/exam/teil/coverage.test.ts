import { describe, expect, it } from "vitest";
import { objectiveShare, productiveShare, teilCoverage, TEIL_STOCK_TARGET, type TeilCoverageInput } from "./coverage";
import { teilPart } from "./template";

const input = (over: Partial<TeilCoverageInput>): TeilCoverageInput => ({
  key: "official/x/lesen-1",
  version: 1,
  level: "B1",
  part: "L1",
  format: "MATCH",
  source: "OFFICIAL",
  status: "APPROVED",
  servability: "SERVABLE",
  verdict: null,
  sittings: 2,
  ...over,
});

const sets: TeilCoverageInput[] = [
  input({ key: "official/a/lesen-1" }),
  input({ key: "ai/b1/lesen-1-a", source: "AI", sittings: 0 }),
  input({ key: "ai/b1/lesen-1-b", source: "AI", status: "RETIRED", servability: "NOT_APPROVED", verdict: "RETIRED" }),
  input({ key: "official/a/a1-lesen-1", level: "A1", part: "L1", format: "MC2", servability: "FORMAT_NOT_IN_PART" }),
  input({ key: "official/a/hoeren-1", part: "H1", format: "TF", servability: "NO_AUDIO" }),
];

const row = (rows: ReturnType<typeof teilCoverage>, level: string, part: string) => rows.find((r) => r.level === level && r.part === part)!;

describe("teilCoverage", () => {
  it("has one row per template part, by level then template order", () => {
    const rows = teilCoverage([]);
    expect(rows).toHaveLength(71);
    expect(`${rows[0].level} ${rows[0].part}`).toBe("A1 L1");
    expect(`${rows[70].level} ${rows[70].part}`).toBe("C1 S5");
    expect(rows[0].label).toBe("Lesen 1");
    expect(TEIL_STOCK_TARGET).toBe(3);
  });

  it("counts servable sets by source, never served, retired by the teacher and the open review", () => {
    const b1l1 = row(teilCoverage(sets), "B1", "L1");
    expect(b1l1.servable).toBe(2);
    expect(b1l1.components).toEqual([{ format: "MATCH", units: teilPart("B1", "L1")!.components[0].units, servable: 2, bySource: { OFFICIAL: 1, AI: 1 } }]);
    expect(b1l1.neverServed).toBe(1);
    expect(b1l1.retiredByTeacher).toBe(1);
    expect(b1l1.toReview).toBe(1);
    expect(b1l1.unserved).toEqual({});
  });

  it("puts approved sets the draw cannot serve apart, by reason", () => {
    const rows = teilCoverage(sets);
    expect(row(rows, "A1", "L1")).toMatchObject({ servable: 0, unserved: { FORMAT_NOT_IN_PART: 1 } });
    expect(row(rows, "B1", "H1")).toMatchObject({ servable: 0, unserved: { NO_AUDIO: 1 } });
  });

  it("counts an official four-option (MC4) set as unserved, never as a component of its part", () => {
    const b2l3 = row(teilCoverage([input({ key: "official/x/b2-lesen-3", level: "B2", part: "L3", format: "MC4", servability: "FORMAT_NOT_IN_PART" })]), "B2", "L3");
    expect(b2l3).toMatchObject({ servable: 0, unserved: { FORMAT_NOT_IN_PART: 1 } });
    expect(b2l3.components.map((c) => c.format)).not.toContain("MC4");
    expect(b2l3.components.every((c) => c.servable === 0)).toBe(true);
  });

  it("serves nothing from a deferred dialogue part", () => {
    expect(row(teilCoverage([]), "A1", "S3")).toMatchObject({ deferred: true, servable: 0 });
    expect(row(teilCoverage([]), "A1", "S2").deferred).toBe(false);
  });

  it("counts a part of several components by its smallest component", () => {
    const c1l3 = row(teilCoverage([input({ level: "C1", part: "L3", format: "TFN" })]), "C1", "L3");
    expect(c1l3.components.map((c) => [c.format, c.servable])).toEqual([
      ["TFN", 1],
      ["SENTENCE_GAP", 0],
      ["MC3", 0],
    ]);
    expect(c1l3.servable).toBe(0);
  });

  it("reads only the newest version of a key", () => {
    const versions = [
      input({ key: "ai/b1/x", version: 1, source: "AI", status: "RETIRED", servability: "NOT_APPROVED" }),
      input({ key: "ai/b1/x", version: 2, source: "AI" }),
    ];
    const b1l1 = row(teilCoverage(versions), "B1", "L1");
    expect(b1l1.servable).toBe(1);
    expect(b1l1.toReview).toBe(1);
    // An older retired version never hides the newer one.
    expect(row(teilCoverage([...versions].reverse()), "B1", "L1").servable).toBe(1);
  });

  it("leaves out sets of a part the template does not have", () => {
    const rows = teilCoverage([input({ level: "C2", part: "L1" }), input({ part: "L9" })]);
    expect(rows.reduce((n, r) => n + r.servable + r.toReview, 0)).toBe(0);
  });
});

describe("objectiveShare", () => {
  it("is right units over served units", () => {
    const r = objectiveShare([
      { units: 5, score: 0.6, notReached: false },
      { units: 5, score: 1, notReached: false },
      { units: 8, score: 0.5, notReached: false },
    ]);
    expect(r.units).toBe(18);
    expect(r.share).toBeCloseTo(12 / 18, 4);
  });

  it("counts a not reached item's units with none right", () => {
    expect(objectiveShare([{ units: 5, score: 0, notReached: true }])).toEqual({ share: 0, units: 5 });
    expect(objectiveShare([{ units: 5, score: 1, notReached: true }, { units: 5, score: 1, notReached: false }])).toEqual({ share: 0.5, units: 10 });
  });

  it("has no share without units", () => {
    expect(objectiveShare([])).toEqual({ share: null, units: 0 });
  });
});

describe("productiveShare", () => {
  const w2 = teilPart("A1", "W2")!;
  const all = (band: number) => Object.fromEntries(Object.keys(w2.criteria!).map((id) => [id, band]));

  it("is the mean points share of the part maximum over decided gradings", () => {
    expect(productiveShare(w2, [all(4)])).toEqual({ graded: 1, share: 1 });
    expect(productiveShare(w2, [all(4), all(2)])).toEqual({ graded: 2, share: 0.75 });
  });

  it("leaves out an undecided grading", () => {
    expect(productiveShare(w2, [null])).toEqual({ graded: 0, share: null });
  });

  it("counts a grading without Teil bands (the old engine's levels) as graded only", () => {
    expect(productiveShare(w2, [{}])).toEqual({ graded: 1, share: null });
    expect(productiveShare(w2, [{}, all(4)])).toEqual({ graded: 2, share: 1 });
  });
});
