import { describe, expect, it } from "vitest";
import { teilLevelsStock } from "@/lib/exam/teil/stock";
import { teilParts } from "@/lib/exam/teil/template";
import type { TeilFormat, TeilLevel, TeilStockCount } from "@/lib/exam/teil/types";
import { cleanTeilRequest, teilApplies, teilDefaultModules, teilLevelPlans, teilListLevels, teilTargetOf } from "./teil-plan";

const sets = (level: TeilLevel, pairs: Array<[string, TeilFormat]>): TeilStockCount[] => pairs.map(([part, format]) => ({ level, part, format, sets: 1, bySource: { OFFICIAL: 1 } }));
const full = (level: TeilLevel): TeilStockCount[] =>
  sets(level, teilParts(level).flatMap((p) => p.components.filter((c) => c.format !== "DIALOG").map((c) => [p.id, c.format] as [string, TeilFormat])));
/** B1 Lesen and Sprachbausteine stocked, nothing else anywhere. */
const B1_L_SB = sets("B1", [["L1", "MATCH"], ["L2", "MATCH"], ["L3", "TF"], ["L3", "MC3"], ["SB1", "CLOZE_MC3"], ["SB2", "WORDBANK"]]);

describe("cleanTeilRequest", () => {
  it("keeps known modules in module order, a Teil level and a true preferOld only", () => {
    expect(cleanTeilRequest({ modules: ["S", "L", "X", "L", 3], preferOld: "yes", level: "C2" })).toEqual({ modules: ["L", "S"], preferOld: false });
    expect(cleanTeilRequest({ modules: ["SB"], preferOld: true, level: "C1" })).toEqual({ level: "C1", modules: ["SB"], preferOld: true });
    expect(cleanTeilRequest({})).toEqual({ modules: [], preferOld: false });
    expect(cleanTeilRequest(null)).toBeNull();
    expect(cleanTeilRequest("L")).toBeNull();
  });
});

describe("teilTargetOf", () => {
  it("the level check opens a verification at each row's claim", () => {
    expect(teilTargetOf("level-check", null)).toEqual({ purpose: "VERIFICATION", level: null, oldTemplate: "level-check" });
    expect(teilTargetOf("teil-verification", null)).toEqual({ purpose: "VERIFICATION", level: null, oldTemplate: "level-check" });
  });

  it("an Abschlusstest course opens a final exam at its level, the course test as the previous exam", () => {
    expect(teilTargetOf("course-b1", null)).toEqual({ purpose: "FINAL", level: "B1", oldTemplate: "course-b1" });
    expect(teilTargetOf("course-a1", { level: "C1" })).toEqual({ purpose: "FINAL", level: "A1", oldTemplate: "course-a1" });
  });

  it("the Teil final exam takes the request's level; C1 has no previous exam", () => {
    expect(teilTargetOf("teil-final", { level: "C1" })).toEqual({ purpose: "FINAL", level: "C1", oldTemplate: null });
    expect(teilTargetOf("teil-final", { level: "B2" })).toEqual({ purpose: "FINAL", level: "B2", oldTemplate: "course-b2" });
    expect(teilTargetOf("teil-final", null)).toBeNull();
    expect(teilTargetOf("teil-final", {})).toBeNull();
  });

  it("other exams have no Teil path: the interim tests, placement, the quick screen", () => {
    for (const key of ["course-b1-1", "placement", "quick-screen", "nope"]) expect(teilTargetOf(key, { level: "B1" })).toBeNull();
  });
});

describe("the wizard's defaults", () => {
  const stock = teilLevelsStock([...B1_L_SB, ...sets("B2", [["S2", "AUDIO"]])]);

  it("checks the modules stocked at any level of the list", () => {
    expect(teilDefaultModules(["B1"], stock)).toEqual(["L", "SB"]);
    expect(teilDefaultModules(["B1", "B2"], stock)).toEqual(["L", "SB", "S"]);
    expect(teilDefaultModules(["A2", "C2"], stock)).toEqual([]);
  });

  it("asks about Teil only where a module is stocked or no previous exam exists", () => {
    const verification = teilTargetOf("level-check", null)!;
    expect(teilApplies(verification, ["B1"], stock)).toBe(true);
    expect(teilApplies(verification, ["A2", "C2"], stock)).toBe(false);
    expect(teilApplies(teilTargetOf("teil-final", { level: "C1" })!, ["C1"], teilLevelsStock([]))).toBe(true);
  });

  it("lists the list's levels once each, in CEFR order", () => {
    expect(teilListLevels(["B2", null, "A1", "B2", "C2"])).toEqual(["A1", "B2", "C2"]);
  });
});

describe("teilLevelPlans", () => {
  const verification = teilTargetOf("level-check", null)!;

  it("splits a list by level: Teil where the chosen modules are stocked, the previous exam elsewhere", () => {
    const plans = teilLevelPlans({ target: verification, levels: ["B1", "B2", "B1", "C2"], request: { modules: ["L", "SB"], preferOld: false }, stock: teilLevelsStock(B1_L_SB) });
    expect(plans).toEqual([
      { level: "B1", count: 2, route: { engine: "TEIL", modules: ["L", "SB"] }, minutes: 80, sittings: null },
      { level: "B2", count: 1, route: { engine: "OLD", reason: "STOCK", emptyParts: ["L1", "L2", "L3", "SB1", "SB2"] }, minutes: null, sittings: null },
      { level: "C2", count: 1, route: { engine: "OLD", reason: "NOT_TEIL_LEVEL", emptyParts: [] }, minutes: null, sittings: null },
    ]);
  });

  it("gives B2 and C1 the minutes of each sitting when both sittings have modules", () => {
    const [b2] = teilLevelPlans({ target: teilTargetOf("course-b2", null)!, levels: ["B2"], request: { modules: ["L", "SB", "H", "W", "S"], preferOld: false }, stock: teilLevelsStock(full("B2")) });
    expect(b2).toMatchObject({ route: { engine: "TEIL" }, minutes: 205, sittings: [132, 73] });
    const [only1] = teilLevelPlans({ target: teilTargetOf("course-b2", null)!, levels: ["B2"], request: { modules: ["L", "H"], preferOld: false }, stock: teilLevelsStock(full("B2")) });
    expect(only1).toMatchObject({ minutes: 102, sittings: null });
  });

  it("a C1 final exam without stock cannot be invited", () => {
    const [c1] = teilLevelPlans({ target: teilTargetOf("teil-final", { level: "C1" })!, levels: ["C1", "C1"], request: { level: "C1", modules: [], preferOld: false }, stock: teilLevelsStock([]) });
    expect(c1).toMatchObject({ level: "C1", count: 2, route: { engine: "NONE" } });
  });

  it("the previous exam by the teacher's choice", () => {
    const [b1] = teilLevelPlans({ target: verification, levels: ["B1"], request: { modules: ["L"], preferOld: true }, stock: teilLevelsStock(B1_L_SB) });
    expect(b1.route).toEqual({ engine: "OLD", reason: "TEACHER_CHOICE", emptyParts: [] });
  });
});
