import { describe, expect, it } from "vitest";
import { TEIL_MODULE_ORDER } from "./config";
import { DEFER_UNSTOCKED_DIALOG, teilDeferredParts, teilLevelsStock, teilLevelStock, teilOldExamExists, teilRoute, type TeilModuleStock } from "./stock";
import { teilParts } from "./template";
import type { TeilFormat, TeilLevel, TeilStockCount } from "./types";

/** One servable set for each (part, format) given, at `level`. */
const sets = (level: TeilLevel, pairs: Array<[string, TeilFormat]>): TeilStockCount[] =>
  pairs.map(([part, format]) => ({ level, part, format, sets: 1, bySource: { OFFICIAL: 1 } }));

/** A set for every component of every part of the level except the dialogue parts (deferred while they have no stock). */
const full = (level: TeilLevel): TeilStockCount[] =>
  sets(
    level,
    teilParts(level).flatMap((p) => p.components.filter((c) => c.format !== "DIALOG").map((c) => [p.id, c.format] as [string, TeilFormat])),
  );

const moduleOf = (stock: TeilModuleStock[], skill: string) => stock.find((m) => m.skill === skill)!;

describe("teilLevelStock", () => {
  it("lists the five modules in module order", () => {
    expect(teilLevelStock([], "B1").map((m) => m.skill)).toEqual(TEIL_MODULE_ORDER);
  });

  it("offers B2 Sprechen with only Sprechen 2 stocked: its dialogue parts are deferred", () => {
    const s = moduleOf(teilLevelStock(sets("B2", [["S2", "AUDIO"]]), "B2"), "S");
    expect(s).toEqual({ skill: "S", offered: true, emptyParts: [], deferredParts: ["S1", "S3", "S4"], minutes: 8 });
  });

  it("does not offer A1 Schreiben while Schreiben 1 is empty", () => {
    const w = moduleOf(teilLevelStock(sets("A1", [["W2", "TEXT"]]), "A1"), "W");
    expect(w).toMatchObject({ offered: false, emptyParts: ["W1"], deferredParts: [] });
    expect(moduleOf(teilLevelStock(sets("A1", [["W1", "FORM"], ["W2", "TEXT"]]), "A1"), "W").offered).toBe(true);
  });

  it("needs every component of C1 Lesen 3 (TFN, sentence gaps, multiple choice)", () => {
    const base: Array<[string, TeilFormat]> = [["L1", "MATCH"], ["L2", "MATCH"]];
    const two = sets("C1", [...base, ["L3", "TFN"], ["L3", "SENTENCE_GAP"]]);
    expect(moduleOf(teilLevelStock(two, "C1"), "L")).toMatchObject({ offered: false, emptyParts: ["L3"] });
    const three = sets("C1", [...base, ["L3", "TFN"], ["L3", "SENTENCE_GAP"], ["L3", "MC3"]]);
    expect(moduleOf(teilLevelStock(three, "C1"), "L")).toMatchObject({ offered: true, emptyParts: [], minutes: 65 });
  });

  it("counts only sets of its own level, part and format", () => {
    const other = [...sets("B2", [["L1", "MATCH"], ["L2", "MATCH"]]), ...sets("B1", [["L3", "TF"], ["L3", "MC3"]]), ...sets("B2", [["L3", "TF"], ["L3", "MC3"]])];
    // B2 L3 is MC3 + SENTENCE_GAP: a TF set is not one of its formats.
    expect(moduleOf(teilLevelStock(other, "B2"), "L")).toMatchObject({ offered: false, emptyParts: ["L3"] });
    expect(moduleOf(teilLevelStock([{ level: "B2", part: "L1", format: "MATCH", sets: 0, bySource: {} }], "B2"), "L").emptyParts).toEqual(["L1", "L2", "L3"]);
  });

  it("a stocked level offers all five modules, with this step's module minutes", () => {
    const stock = teilLevelStock(full("B1"), "B1");
    expect(stock.every((m) => m.offered)).toBe(true);
    expect(stock.map((m) => m.minutes)).toEqual([50, 30, 40, 55, 10]);
  });

  describe("dialogue parts without stock (D10)", () => {
    const a2 = (extra: Array<[string, TeilFormat]> = []) => sets("A2", [["S1", "AUDIO"], ["S2", "AUDIO"], ...extra]);

    it("are deferred while DEFER_UNSTOCKED_DIALOG is true, so Sprechen stays offered", () => {
      expect(DEFER_UNSTOCKED_DIALOG).toBe(true);
      expect(moduleOf(teilLevelStock(a2(), "A2"), "S")).toEqual({ skill: "S", offered: true, emptyParts: [], deferredParts: ["S3"], minutes: 9 });
    });

    it("a stocked dialogue part is included, with its minutes", () => {
      expect(moduleOf(teilLevelStock(a2([["S3", "DIALOG"]]), "A2"), "S")).toEqual({ skill: "S", offered: true, emptyParts: [], deferredParts: [], minutes: 16 });
    });

    it("with the switch off, an unstocked dialogue part keeps Sprechen from being offered", () => {
      expect(moduleOf(teilLevelStock(a2(), "A2", { deferUnstockedDialog: false }), "S")).toEqual({ skill: "S", offered: false, emptyParts: ["S3"], deferredParts: [], minutes: 16 });
      expect(moduleOf(teilLevelStock(a2([["S3", "DIALOG"]]), "A2", { deferUnstockedDialog: false }), "S").offered).toBe(true);
    });

    it("a monologue part without stock is never deferred: Sprechen is not offered", () => {
      expect(moduleOf(teilLevelStock(sets("A2", [["S1", "AUDIO"]]), "A2"), "S")).toMatchObject({ offered: false, emptyParts: ["S2"], deferredParts: ["S3"] });
    });

    it("teilDeferredParts lists every module's deferred parts in module order", () => {
      expect(teilDeferredParts(teilLevelStock(sets("B2", [["S2", "AUDIO"], ["S3", "DIALOG"]]), "B2"))).toEqual(["S1", "S4"]);
      expect(teilDeferredParts(teilLevelStock(full("B1"), "B1"))).toEqual(["S3", "S4"]);
      expect(teilDeferredParts([])).toEqual([]);
    });
  });

  it("teilLevelsStock covers every Teil level", () => {
    const all = teilLevelsStock(full("A2"));
    expect(Object.keys(all).sort()).toEqual(["A1", "A2", "B1", "B2", "C1"]);
    expect(all.A2.every((m) => m.offered)).toBe(true);
    expect(all.A1.some((m) => m.offered)).toBe(false);
  });
});

describe("teilOldExamExists", () => {
  it("a verification always has the level check; a final exam has a course test A1 to B2 only", () => {
    for (const level of ["A1", "A2", "B1", "B2", "C1", "C2"] as const) expect(teilOldExamExists("VERIFICATION", level)).toBe(true);
    expect(["A1", "A2", "B1", "B2", "C1", "C2"].map((l) => teilOldExamExists("FINAL", l as never))).toEqual([true, true, true, true, false, false]);
  });
});

describe("teilRoute", () => {
  const b1 = teilLevelStock([...sets("B1", [["L1", "MATCH"], ["L2", "MATCH"], ["L3", "TF"], ["L3", "MC3"], ["SB1", "CLOZE_MC3"], ["SB2", "WORDBANK"]])], "B1");

  it("routes to the Teil exam when every chosen module is stocked", () => {
    expect(teilRoute({ purpose: "VERIFICATION", level: "B1", modules: ["SB", "L", "L"], stock: b1, preferOld: false })).toEqual({ engine: "TEIL", modules: ["L", "SB"] });
  });

  it("keeps the previous exam, whole, when a chosen module is not stocked, and names its empty parts", () => {
    expect(teilRoute({ purpose: "VERIFICATION", level: "B1", modules: ["L", "H"], stock: b1, preferOld: false })).toEqual({ engine: "OLD", reason: "STOCK", emptyParts: ["H1", "H2", "H3"] });
    expect(teilRoute({ purpose: "FINAL", level: "B1", modules: ["L", "W"], stock: b1, preferOld: false })).toEqual({ engine: "OLD", reason: "STOCK", emptyParts: ["W1", "W2", "W3"] });
  });

  it("C2 has no Teil exam: the previous one", () => {
    expect(teilRoute({ purpose: "VERIFICATION", level: "C2", modules: ["L"], stock: [], preferOld: false })).toEqual({ engine: "OLD", reason: "NOT_TEIL_LEVEL", emptyParts: [] });
  });

  it("a C1 final exam has no previous exam: refused while unstocked", () => {
    const c1 = teilLevelStock([], "C1");
    expect(teilRoute({ purpose: "FINAL", level: "C1", modules: ["L"], stock: c1, preferOld: false })).toEqual({ engine: "NONE", emptyParts: ["L1", "L2", "L3"] });
    expect(teilRoute({ purpose: "FINAL", level: "C1", modules: ["L"], stock: c1, preferOld: true })).toMatchObject({ engine: "NONE" });
    const stocked = teilLevelStock(full("C1"), "C1");
    expect(teilRoute({ purpose: "FINAL", level: "C1", modules: ["L", "S"], stock: stocked, preferOld: false })).toEqual({ engine: "TEIL", modules: ["L", "S"] });
  });

  it("honours the teacher's choice of the previous exam while the level is not fully stocked", () => {
    expect(teilRoute({ purpose: "VERIFICATION", level: "B1", modules: ["L", "SB"], stock: b1, preferOld: true })).toEqual({ engine: "OLD", reason: "TEACHER_CHOICE", emptyParts: [] });
    expect(teilRoute({ purpose: "FINAL", level: "B1", modules: ["L", "H"], stock: b1, preferOld: true })).toEqual({ engine: "OLD", reason: "TEACHER_CHOICE", emptyParts: ["H1", "H2", "H3"] });
  });

  it("no longer offers the previous exam once all five modules are stocked at the level", () => {
    const stocked = teilLevelStock(full("B1"), "B1");
    expect(teilRoute({ purpose: "VERIFICATION", level: "B1", modules: TEIL_MODULE_ORDER, stock: stocked, preferOld: true })).toEqual({ engine: "TEIL", modules: [...TEIL_MODULE_ORDER] });
  });

  it("with no module chosen: the previous exam, as the teacher's choice when something was offered, else for the stock", () => {
    expect(teilRoute({ purpose: "VERIFICATION", level: "B1", modules: [], stock: b1, preferOld: false })).toMatchObject({ engine: "OLD", reason: "TEACHER_CHOICE" });
    expect(teilRoute({ purpose: "VERIFICATION", level: "B2", modules: [], stock: teilLevelStock([], "B2"), preferOld: false })).toMatchObject({ engine: "OLD", reason: "STOCK" });
    expect(teilRoute({ purpose: "FINAL", level: "C1", modules: [], stock: teilLevelStock([], "C1"), preferOld: false })).toMatchObject({ engine: "NONE" });
  });

  it("never routes to Teil without the level's stock", () => {
    expect(teilRoute({ purpose: "VERIFICATION", level: "B1", modules: ["L"], stock: [], preferOld: false })).toEqual({ engine: "OLD", reason: "STOCK", emptyParts: [] });
  });
});
