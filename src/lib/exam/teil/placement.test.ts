import { afterEach, describe, expect, it, vi } from "vitest";
import { bankCoverage, blueprintConfigSchema, type BlueprintConfig } from "../blueprint";
import { examTemplateByKey } from "../templates";
import type { ItemSnapshot } from "../types";
import { freezeTeil, resolvedTeil } from "./config";
import {
  bracketLevels,
  freezeTeilPlacement,
  placementLevelOf,
  placementPartsByRule,
  preferFittingSets,
  resolvedTeilPlacement,
  setFitsPart,
  teilPlacementEnabled,
  teilPlacementMinutes,
  teilPlacementRoute,
  teilPlacementSections,
  teilPlacementSnapshot,
  teilPlacementStage,
  teilPlacementStock,
  TEIL_PLACEMENT_GRAMMAR_LEVELS,
  TEIL_PLACEMENT_PARTS,
  TEIL_PLACEMENT_SECTIONS,
  withPlacementLabels,
} from "./placement";
import { TEIL_TEMPLATE } from "./template";
import type { TeilFormat, TeilLevel, TeilStockCount } from "./types";

const tp = freezeTeilPlacement();
const ids = (parts: ReadonlyArray<{ level: string; id: string }>) => parts.map((p) => `${p.level} ${p.id}`);
const unstocked =
  (...missing: string[]) =>
  (level: TeilLevel, part: string) =>
    !missing.includes(`${level} ${part}`);

/** One servable set for every component of every placement part. */
const fullCounts = (): TeilStockCount[] =>
  tp.parts.flatMap((p) => p.components.map((c) => ({ level: p.level, part: p.id, format: c.format, sets: 1, bySource: { SCHOOL: 1 } })));

describe("the placement parts (T3)", () => {
  it("are what the rule picks from the template as it is now", () => {
    expect(placementPartsByRule()).toEqual(TEIL_PLACEMENT_PARTS);
  });

  it("follow the template: a part that becomes long or typed drops out of the rule", () => {
    // B1 Lesen 1 and 2 tie on value per minute; the shorter wins. Make L1 typed and L2 wins.
    const template = TEIL_TEMPLATE.map((p) => (p.level === "B1" && p.id === "L1" ? { ...p, components: [{ format: "SHORT" as TeilFormat, units: 8 }] } : p));
    expect(placementPartsByRule(template).L.B1).toBe("L2");
    const long = TEIL_TEMPLATE.map((p) => (p.level === "C1" && p.id === "L1" ? { ...p, minutes: 18 } : p));
    expect(() => placementPartsByRule(long)).toThrow(/no short L part at C1/);
  });

  it("never holds a four-option (MC4) part, though the rule could rank one (nominal guess a quarter)", () => {
    expect(tp.parts.flatMap((p) => p.components.map((c) => c.format))).not.toContain("MC4");
    // C1 Lesen 1 is the level's only short reading part: it stays eligible if its format were MC4.
    const template = TEIL_TEMPLATE.map((p) => (p.level === "C1" && p.id === "L1" ? { ...p, components: [{ format: "MC4" as TeilFormat, units: 10 }] } : p));
    expect(placementPartsByRule(template).L.C1).toBe("L1");
  });

  it("freezes 25 parts in section order, then level, none deferred", () => {
    expect(tp.parts.map((p) => p.level + p.id)).toEqual([
      "A1SB2", "B1SB2",
      "A1L2", "A2L2", "B1L1", "B2L2", "C1L1",
      "A1H1", "A2H2", "B1H2", "B2H1", "C1H1",
      "A1W2", "A2W1", "B1W3", "B2W1", "C1W1",
      "A1S1", "A1S2", "A2S1", "A2S2", "B1S1", "B1S2", "B2S2", "C1S3",
    ]);
    expect(tp.parts.every((p) => !p.deferred)).toBe(true);
    expect(TEIL_PLACEMENT_SECTIONS).toEqual(["GRAMMAR", "READING", "LISTENING", "WRITING", "SPEAKING"]);
    expect(TEIL_PLACEMENT_GRAMMAR_LEVELS).toEqual(["A1", "B1"]);
  });
});

describe("sections, minutes and the snapshot", () => {
  it("sizes each section by its longest route", () => {
    const sections = teilPlacementSections();
    expect(sections.map((s) => s.durationMinutes)).toEqual([23, 30, 22, 25, 10]);
    expect(sections.reduce((sum, s) => sum + s.durationMinutes, 0)).toBe(110);
    expect(sections.find((s) => s.section === "WRITING")).toMatchObject({ tasks: 1, maxTakes: null });
    expect(sections.find((s) => s.section === "SPEAKING")).toMatchObject({ tasks: 2, maxTakes: 1 });
    for (const s of sections.slice(0, 3)) {
      expect(s).toMatchObject({ adaptive: false, minItems: 1, maxItems: 80, targetSe: 0.45, tasks: 1 });
      expect(s.distribution).toEqual({ kind: "ABSOLUTE", perLevel: { A1: 0, A2: 0, B1: 0, B2: 0, C1: 0, C2: 0 } });
    }
    expect(teilPlacementMinutes()).toEqual({ min: 76, max: 108 });
  });

  it("builds a snapshot that parses, is no Teil exam and carries the 25 parts", () => {
    const base: BlueprintConfig = { ...examTemplateByKey("placement")!.config, difficultyOffset: 1, resultVisibility: "FULL", autoRelease: true };
    const snapshot = teilPlacementSnapshot(base, tp);
    expect(() => blueprintConfigSchema.parse(snapshot)).not.toThrow();
    expect(resolvedTeil(snapshot)).toBeNull();
    expect(resolvedTeilPlacement(snapshot)?.parts).toHaveLength(25);
    expect(snapshot.teil).toBeUndefined();
    expect(snapshot.course).toBeUndefined();
    expect(snapshot).toMatchObject({ difficultyOffset: 0, listening: { maxPlays: 2 }, resultVisibility: "FULL", autoRelease: true, passRules: base.passRules, proctoring: base.proctoring });
    expect(snapshot.sections.map((s) => s.durationMinutes)).toEqual([23, 30, 22, 25, 10]);
    // A copy: changing the snapshot never reaches the frozen parts.
    snapshot.teilPlacement!.parts![0].minutes = 99;
    expect(tp.parts[0].minutes).toBe(8);
  });

  it("drops a base's teil and course", () => {
    const teilBase = teilPlacementSnapshot({ ...examTemplateByKey("placement")!.config, teil: { purpose: "VERIFICATION", level: null, modules: null, parts: null, sittings: null } }, tp);
    expect(teilBase.teil).toBeUndefined();
    expect(() => blueprintConfigSchema.parse(teilBase)).not.toThrow();
  });

  it("resolves only frozen parts", () => {
    expect(resolvedTeilPlacement(null)).toBeNull();
    expect(resolvedTeilPlacement({})).toBeNull();
    expect(resolvedTeilPlacement({ teilPlacement: { version: 1, parts: null } })).toBeNull();
    expect(resolvedTeilPlacement({ teilPlacement: { version: 1, parts: tp.parts } })).toEqual(tp);
  });

  it("the blueprint refuses teil and teilPlacement together, and coverage passes a placement on Teil sets", () => {
    const snapshot = teilPlacementSnapshot(examTemplateByKey("placement")!.config, tp);
    const both = { ...snapshot, teil: { ...freezeTeil("VERIFICATION", "B1", ["L"]) } };
    expect(blueprintConfigSchema.safeParse(both).success).toBe(false);
    expect(bankCoverage([], snapshot, "PLACEMENT", null)).toEqual({ ok: true, rows: [] });
  });
});

describe("bracketLevels and placementLevelOf", () => {
  it.each([
    [-0.5, ["B1", "B2"]],
    [-0.51, ["A2", "B1"]],
    [-1.5, ["A2", "B1"]],
    [-2.5, ["A1", "A2"]],
    [-3.4, ["A1", "A2"]],
    [0.5, ["B2", "C1"]],
    [3, ["B2", "C1"]],
  ] as const)("brackets %s as %j", (mean, levels) => {
    expect(bracketLevels(mean)).toEqual(levels);
  });

  it.each([
    [-1, "B1"],
    [-1.01, "A2"],
    [2, "C1"],
    [-3.6, "A1"],
    [null, "B1"],
  ] as const)("places writing and speaking at %s as %s", (mean, level) => {
    expect(placementLevelOf(mean)).toBe(level);
  });
});

describe("teilPlacementStage", () => {
  it("serves both grammar parts whatever the estimate", () => {
    for (const mean of [null, -3, 0, 2.5]) {
      const st = teilPlacementStage(tp, "GRAMMAR", mean);
      expect(ids(st.parts)).toEqual(["A1 SB2", "B1 SB2"]);
      expect(st).toMatchObject({ levels: ["A1", "B1"], minutes: 23, units: 20 });
    }
  });

  it("brackets reading and listening around the pooled mean", () => {
    expect(teilPlacementStage(tp, "READING", -0.3)).toMatchObject({ levels: ["B1", "B2"], minutes: 27, units: 18 });
    expect(ids(teilPlacementStage(tp, "READING", -0.3).parts)).toEqual(["B1 L1", "B2 L2"]);
    expect(teilPlacementStage(tp, "READING", null).levels).toEqual(["B1", "B2"]);
    expect(ids(teilPlacementStage(tp, "READING", -3.4).parts)).toEqual(["A1 L2", "A2 L2"]);
    expect(teilPlacementStage(tp, "READING", -3.4)).toMatchObject({ minutes: 18, units: 13 });
    expect(ids(teilPlacementStage(tp, "LISTENING", 1.8).parts)).toEqual(["B2 H1", "C1 H1"]);
    expect(teilPlacementStage(tp, "LISTENING", 1.8)).toMatchObject({ minutes: 20, units: 16 });
  });

  it("replaces an unstocked bracket level by the next level outward, else serves the other one", () => {
    const outward = teilPlacementStage(tp, "READING", -0.3, unstocked("B2 L2"));
    expect(ids(outward.parts)).toEqual(["B1 L1", "C1 L1"]);
    expect(outward.minutes).toBe(27);
    const one = teilPlacementStage(tp, "READING", -0.3, unstocked("B2 L2", "C1 L1"));
    expect(ids(one.parts)).toEqual(["B1 L1"]);
    expect(one.minutes).toBe(12);
    expect(ids(teilPlacementStage(tp, "LISTENING", -1.5, unstocked("A2 H2")).parts)).toEqual(["A1 H1", "B1 H2"]);
    expect(ids(teilPlacementStage(tp, "LISTENING", -2.5, unstocked("A1 H1")).parts)).toEqual(["A2 H2"]);
  });

  it("serves writing and speaking at the placed level, else the nearest stocked one, lower first", () => {
    expect(ids(teilPlacementStage(tp, "WRITING", 0.2).parts)).toEqual(["B2 W1"]);
    expect(teilPlacementStage(tp, "WRITING", 0.2)).toMatchObject({ levels: ["B2"], minutes: 25, units: 1 });
    expect(teilPlacementStage(tp, "WRITING", -1.2)).toMatchObject({ levels: ["A2"], minutes: 10 });
    expect(ids(teilPlacementStage(tp, "WRITING", -1.2, unstocked("A2 W1")).parts)).toEqual(["A1 W2"]);
    expect(teilPlacementStage(tp, "WRITING", -1.2, unstocked("A2 W1")).minutes).toBe(20);
    expect(ids(teilPlacementStage(tp, "WRITING", -1.2, unstocked("A2 W1", "A1 W2")).parts)).toEqual(["B1 W3"]);
    expect(ids(teilPlacementStage(tp, "SPEAKING", -2.6).parts)).toEqual(["A1 S1", "A1 S2"]);
    expect(teilPlacementStage(tp, "SPEAKING", -2.6)).toMatchObject({ minutes: 7, units: 2 });
    expect(ids(teilPlacementStage(tp, "SPEAKING", 0.7).parts)).toEqual(["B2 S2"]);
    expect(teilPlacementStage(tp, "SPEAKING", 0.7).minutes).toBe(8);
    expect(ids(teilPlacementStage(tp, "SPEAKING", 2.6).parts)).toEqual(["C1 S3"]);
  });

  it("serves nothing when nothing is stocked", () => {
    expect(teilPlacementStage(tp, "READING", -0.3, () => false)).toEqual({ levels: [], parts: [], minutes: 0, units: 0 });
    expect(teilPlacementStage(tp, "WRITING", -0.3, () => false)).toEqual({ levels: [], parts: [], minutes: 0, units: 0 });
  });
});

describe("withPlacementLabels", () => {
  const snap = (setId: string | null, id: string): ItemSnapshot =>
    ({
      id,
      section: "READING",
      level: "B1",
      difficulty: -0.5,
      type: "MATCHING",
      skillTag: "reading.detail",
      stimulusId: null,
      orderInStimulus: 0,
      prompt: "",
      content: { kind: "MATCHING", left: [], right: [] },
      key: { kind: "MATCHING", pairs: {} },
      rubric: null,
      points: 1,
      stimulus: null,
      ...(setId ? { teil: { setId, setKey: `k-${setId}`, source: "SCHOOL", part: "L1", format: "MATCH", title: "T", instruction: "I", order: 1 } } : {}),
    }) as ItemSnapshot;

  it("labels each set Teil n by its first appearance", () => {
    const out = withPlacementLabels([snap("x", "1"), snap("x", "2"), snap("y", "3")]);
    expect(out.map((s) => s.teil?.candidateLabel)).toEqual(["Teil 1", "Teil 1", "Teil 2"]);
    expect(out[0].teil?.part).toBe("L1");
  });

  it("leaves snapshots without a Teil tag untouched and copies the rest", () => {
    const plain = snap(null, "1");
    const tagged = snap("x", "2");
    const out = withPlacementLabels([plain, tagged]);
    expect(out[0]).toBe(plain);
    expect(tagged.teil?.candidateLabel).toBeUndefined();
  });
});

describe("sets whose own timers fit their part (lead decision 2026-12-04)", () => {
  const part = (level: TeilLevel, id: string) => tp.parts.find((p) => p.level === level && p.id === id)!;
  const set = (id: string, level: TeilLevel, partId: string) => ({ id, level, part: partId });
  const talk = (thinkSeconds: number, answerSeconds: number) => ({ thinkSeconds, answerSeconds });

  it("fits when think, answer and the minute per task stay within the part's minutes", () => {
    // B2 Sprechen 2: 8 minutes.
    expect(part("B2", "S2").minutes).toBe(8);
    expect(setFitsPart(part("B2", "S2"), [talk(120, 300)])).toBe(true);
    expect(setFitsPart(part("B2", "S2"), [talk(180, 300)])).toBe(false);
    // A printed preparation of 15 minutes never fits an 8-minute part.
    expect(setFitsPart(part("B2", "S2"), [talk(900, 240)])).toBe(false);
    // A writing task carries no timer and always fits.
    expect(setFitsPart(part("B1", "W3"), [])).toBe(true);
  });

  it("keeps only the fitting sets of a part that has one, every set of a part that has none, other parts untouched", () => {
    const timers: Record<string, ReturnType<typeof talk>[]> = {
      "b1-s1-short": [talk(30, 60)],
      "b1-s2-long": [talk(900, 180)],
      "b1-s2-short": [talk(60, 240)],
      "b1-s2-long2": [talk(600, 240)],
      "c1-s3-long": [talk(900, 240)],
      "c1-s3-longer": [talk(1200, 300)],
    };
    const sets = [
      set("b1-s1-short", "B1", "S1"),
      set("b1-s2-long", "B1", "S2"),
      set("b1-s2-short", "B1", "S2"),
      set("b1-s2-long2", "B1", "S2"),
      set("c1-s3-long", "C1", "S3"),
      set("c1-s3-longer", "C1", "S3"),
      set("a2-l2", "A2", "L2"),
    ];
    const kept = preferFittingSets([part("B1", "S1"), part("B1", "S2"), part("C1", "S3")], sets, (id) => timers[id] ?? []);
    expect(kept.map((s) => s.id)).toEqual(["b1-s1-short", "b1-s2-short", "c1-s3-long", "c1-s3-longer", "a2-l2"]);
  });
});

describe("stock and route", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("is stocked when every part has a set of each component's format", () => {
    expect(teilPlacementStock(fullCounts())).toEqual({ stocked: true, emptyParts: [] });
    const noB2L2 = fullCounts().filter((c) => !(c.level === "B2" && c.part === "L2"));
    expect(teilPlacementStock(noB2L2)).toEqual({ stocked: false, emptyParts: [{ level: "B2", part: "L2" }] });
    const otherFormat = [...noB2L2, { level: "B2" as const, part: "L2", format: "MC2" as const, sets: 3, bySource: {} }];
    expect(teilPlacementStock(otherFormat).emptyParts).toEqual([{ level: "B2", part: "L2" }]);
    const fourOptions = [...noB2L2, { level: "B2" as const, part: "L2", format: "MC4" as const, sets: 3, bySource: {} }];
    expect(teilPlacementStock(fourOptions).emptyParts).toEqual([{ level: "B2", part: "L2" }]);
    const zero = fullCounts().map((c) => (c.level === "A1" && c.part === "SB2" ? { ...c, sets: 0 } : c));
    expect(teilPlacementStock(zero).emptyParts).toEqual([{ level: "A1", part: "SB2" }]);
  });

  it("reads the switch from TEIL_PLACEMENT, off unless it is exactly on", () => {
    vi.stubEnv("TEIL_PLACEMENT", "");
    expect(teilPlacementEnabled()).toBe(false);
    vi.stubEnv("TEIL_PLACEMENT", "ON");
    expect(teilPlacementEnabled()).toBe(false);
    vi.stubEnv("TEIL_PLACEMENT", "on");
    expect(teilPlacementEnabled()).toBe(true);
  });

  it("routes today's placement while the switch is off, whatever the stock and the teacher", () => {
    vi.stubEnv("TEIL_PLACEMENT", "");
    for (const preferOld of [false, true]) {
      expect(teilPlacementRoute({ counts: fullCounts(), preferOld })).toEqual({ engine: "OLD", reason: "SWITCH_OFF", emptyParts: [] });
      expect(teilPlacementRoute({ counts: [], preferOld })).toEqual({ engine: "OLD", reason: "SWITCH_OFF", emptyParts: [] });
    }
  });

  it("routes Teil when on and stocked, the old placement on the teacher's choice or an empty part", () => {
    vi.stubEnv("TEIL_PLACEMENT", "on");
    expect(teilPlacementRoute({ counts: fullCounts(), preferOld: false })).toEqual({ engine: "TEIL" });
    expect(teilPlacementRoute({ counts: fullCounts(), preferOld: true })).toEqual({ engine: "OLD", reason: "TEACHER_CHOICE", emptyParts: [] });
    const noB2L2 = fullCounts().filter((c) => !(c.level === "B2" && c.part === "L2"));
    expect(teilPlacementRoute({ counts: noB2L2, preferOld: false })).toEqual({ engine: "OLD", reason: "STOCK", emptyParts: [{ level: "B2", part: "L2" }] });
  });
});
