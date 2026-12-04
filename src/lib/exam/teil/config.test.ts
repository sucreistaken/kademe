import { describe, expect, it } from "vitest";
import { blueprintConfigSchema, defaultBlueprint, type BlueprintConfig } from "../blueprint";
import { courseBlueprint } from "../course/config";
import { SECTIONS } from "../types";
import {
  freezeTeil,
  isDeferredPart,
  resolvedTeil,
  sittingOfSection,
  skillOfSection,
  teilConfigSchema,
  teilModuleMinutes,
  teilSections,
  teilSittings,
  teilSnapshot,
  teilSpeakingMinutes,
  TEIL_MODULE_ORDER,
  type ResolvedTeilConfig,
} from "./config";
import { TEIL_TEMPLATE } from "./template";
import { TEIL_LEVELS, TEIL_SECTION, type TeilLevel, type TeilSkill } from "./types";

const ALL: TeilSkill[] = ["L", "H", "SB", "W", "S"];

/** As if every format were built: no part deferred (step 6). */
const undeferred = (teil: ResolvedTeilConfig): ResolvedTeilConfig => ({ ...teil, parts: teil.parts.map((p) => ({ ...p, deferred: false })) });

const total = (teil: ResolvedTeilConfig) => TEIL_MODULE_ORDER.reduce((sum, m) => sum + teilModuleMinutes(teil, m), 0);

describe("freezeTeil", () => {
  it("orders and dedupes the modules and freezes their parts in template order", () => {
    const teil = freezeTeil("FINAL", "B2", ["S", "L", "H", "SB", "W", "L"]);
    expect(teil.modules).toEqual(["L", "SB", "H", "W", "S"]);
    expect(teil.sittings).toBe(2);
    expect(teil.parts.map((p) => p.id)).toEqual(TEIL_TEMPLATE.filter((p) => p.level === "B2").map((p) => p.id));
    expect(teil.parts[0]).toEqual({
      level: "B2",
      id: "L1",
      skill: "L",
      components: [{ format: "MATCH", units: 5 }],
      rawMax: 5,
      minutes: 12,
      pointsPerUnit: 1,
      plays: null,
      scoring: "OBJECTIVE_KEY",
      criteria: null,
      deferred: false,
    });
  });

  it("keeps only the chosen modules' parts and refuses none", () => {
    const teil = freezeTeil("VERIFICATION", "B1", ["H", "L"]);
    expect(teil.modules).toEqual(["L", "H"]);
    expect(new Set(teil.parts.map((p) => p.skill))).toEqual(new Set(["L", "H"]));
    expect(() => freezeTeil("VERIFICATION", "B1", [])).toThrow();
  });

  it("copies the template, so a later change to the template never reaches a frozen part", () => {
    const teil = freezeTeil("FINAL", "A1", ["W"]);
    const w2 = teil.parts.find((p) => p.id === "W2")!;
    w2.criteria!.task_content = 99;
    expect(TEIL_TEMPLATE.find((p) => p.level === "A1" && p.id === "W2")!.criteria!.task_content).toBe(12);
  });
});

describe("teilSittings", () => {
  it("splits only B2 and C1 and only when both sittings have a module", () => {
    expect(teilSittings("B1", ALL)).toBe(1);
    expect(teilSittings("B2", ALL)).toBe(2);
    expect(teilSittings("B2", ["W", "S"])).toBe(1);
    expect(teilSittings("B2", ["L", "H"])).toBe(1);
    expect(teilSittings("C1", ["L", "S"])).toBe(2);
    expect(teilSittings("A1", ["L", "S"])).toBe(1);
  });

  it("sittingOfSection follows the split, and is always 1 in a one-sitting exam", () => {
    const b2 = freezeTeil("FINAL", "B2", ALL);
    expect(SECTIONS.map((s) => sittingOfSection(b2, s))).toEqual(SECTIONS.map((s) => (s === "WRITING" || s === "SPEAKING" ? 2 : 1)));
    const b1 = freezeTeil("FINAL", "B1", ALL);
    expect(SECTIONS.map((s) => sittingOfSection(b1, s))).toEqual([1, 1, 1, 1, 1]);
  });

  it("skillOfSection inverts TEIL_SECTION", () => {
    for (const skill of ALL) expect(skillOfSection(TEIL_SECTION[skill])).toBe(skill);
  });
});

describe("deferred parts (dialogue until step 6)", () => {
  it("are exactly the DIALOG parts", () => {
    const deferred = TEIL_TEMPLATE.filter(isDeferredPart).map((p) => `${p.level} ${p.id}`);
    expect(deferred).toEqual(["A1 S3", "A2 S3", "B1 S3", "B1 S4", "B2 S1", "B2 S3", "B2 S4", "C1 S1", "C1 S4"]);
    const frozen = TEIL_LEVELS.flatMap((l) => freezeTeil("FINAL", l, ALL).parts.filter((p) => p.deferred).map((p) => `${p.level} ${p.id}`));
    expect(frozen).toEqual(deferred);
  });
});

describe("module minutes", () => {
  const minutes = (level: TeilLevel) => Object.fromEntries(TEIL_MODULE_ORDER.map((m) => [m, teilModuleMinutes(freezeTeil("FINAL", level, ALL), m)]));

  it("are the non-deferred parts' template minutes", () => {
    expect(minutes("A1")).toEqual({ L: 27, SB: 16, H: 24, W: 25, S: 7 });
    expect(minutes("A2")).toEqual({ L: 35, SB: 20, H: 32, W: 35, S: 9 });
    expect(minutes("B1")).toEqual({ L: 50, SB: 30, H: 40, W: 55, S: 10 });
    expect(minutes("B2")).toEqual({ L: 57, SB: 30, H: 45, W: 65, S: 8 });
    expect(minutes("C1")).toEqual({ L: 65, SB: 34, H: 47, W: 85, S: 19 });
  });

  it("add up to 99/131/185/205/250 now and to 105/138/196/221/263 with every part built", () => {
    expect(TEIL_LEVELS.map((l) => total(freezeTeil("FINAL", l, ALL)))).toEqual([99, 131, 185, 205, 250]);
    expect(TEIL_LEVELS.map((l) => total(undeferred(freezeTeil("FINAL", l, ALL))))).toEqual([105, 138, 196, 221, 263]);
  });
});

describe("teilSpeakingMinutes", () => {
  it("never cuts a task whose own timers are longer than the template minutes", () => {
    expect(teilSpeakingMinutes(8, [{ thinkSeconds: 1200, answerSeconds: 300 }])).toBe(26);
  });

  it("keeps the template minutes when the tasks fit", () => {
    expect(teilSpeakingMinutes(7, [{ thinkSeconds: 30, answerSeconds: 60 }, { thinkSeconds: 60, answerSeconds: 90 }])).toBe(7);
    expect(teilSpeakingMinutes(5, [])).toBe(5);
  });

  it("rounds a partial minute up", () => {
    expect(teilSpeakingMinutes(1, [{ thinkSeconds: 30, answerSeconds: 31 }])).toBe(3);
  });
});

describe("teilSections", () => {
  it("one fixed section per module in module order, with its minutes and its productive tasks", () => {
    const c1 = freezeTeil("FINAL", "C1", ALL);
    const sections = teilSections(c1);
    expect(sections.map((s) => s.section)).toEqual(["READING", "GRAMMAR", "LISTENING", "WRITING", "SPEAKING"]);
    expect(sections.map((s) => s.durationMinutes)).toEqual([65, 34, 47, 85, 19]);
    expect(sections.map((s) => s.tasks)).toEqual([1, 1, 1, 3, 3]);
    expect(sections.every((s) => s.enabled && !s.adaptive && s.minItems === 1 && s.maxItems === 80 && s.targetSe === 0.45)).toBe(true);
    expect(sections.map((s) => s.maxTakes)).toEqual([null, null, null, null, 1]);
    expect(sections.every((s) => s.thinkSeconds === null && s.answerSeconds === null)).toBe(true);
    expect(sections[0].distribution).toEqual({ kind: "ABSOLUTE", perLevel: { A1: 0, A2: 0, B1: 0, B2: 0, C1: 0, C2: 0 } });
  });

  it("counts the A1 form as objective: one writing task (W2)", () => {
    expect(teilSections(freezeTeil("VERIFICATION", "A1", ["W"])).map((s) => s.tasks)).toEqual([1]);
  });

  it("C1 Sprechen has five tasks once dialogue is built, which the schema accepts", () => {
    const speaking = teilSections(undeferred(freezeTeil("FINAL", "C1", ["S"])))[0];
    expect(speaking.tasks).toBe(5);
  });
});

describe("teilSnapshot", () => {
  const bases: Array<[string, BlueprintConfig]> = [
    ["verification", defaultBlueprint("LEVEL_VERIFICATION")],
    ["course test", courseBlueprint("B1")],
  ];

  it.each(bases)("every level with all five modules parses from a %s base, without course, within 180 minutes per section", (_, base) => {
    for (const level of TEIL_LEVELS) {
      const teil = freezeTeil("FINAL", level, ALL);
      const snap = teilSnapshot(base, teil);
      const parsed = blueprintConfigSchema.parse(snap);
      expect(parsed.course).toBeUndefined();
      expect("course" in snap).toBe(false);
      expect(parsed.teil).toEqual({ purpose: "FINAL", level, modules: ["L", "SB", "H", "W", "S"], parts: teil.parts, sittings: teil.sittings });
      expect(parsed.sections.every((s) => s.durationMinutes <= 180)).toBe(true);
      expect(resolvedTeil(parsed)).toEqual(teil);
    }
  });

  it("with every part built (C1: five speaking tasks) still parses", () => {
    const snap = teilSnapshot(defaultBlueprint("LEVEL_VERIFICATION"), undeferred(freezeTeil("VERIFICATION", "C1", ALL)));
    expect(blueprintConfigSchema.safeParse(snap).success).toBe(true);
  });

  it("takes proctoring, visibility and release from the base and sets plays, offset and pass rules", () => {
    const base: BlueprintConfig = { ...courseBlueprint("B1"), resultVisibility: "OVERALL", autoRelease: true, difficultyOffset: 1, listening: { maxPlays: 3 } };
    const snap = teilSnapshot(base, freezeTeil("FINAL", "B1", ["L", "H"]));
    expect(snap.proctoring).toEqual(base.proctoring);
    expect(snap.resultVisibility).toBe("OVERALL");
    expect(snap.autoRelease).toBe(true);
    expect(snap.difficultyOffset).toBe(0);
    expect(snap.listening).toEqual({ maxPlays: 2 });
    expect(snap.passRules).toEqual({ overallAtLeastClaimed: false, minSkillOffset: null, requiredSkills: [], minHoldProbability: null });
    expect(snap.sections.map((s) => s.section)).toEqual(["READING", "LISTENING"]);
  });
});

describe("resolvedTeil", () => {
  it("is null without teil and on a published template with nulls", () => {
    expect(resolvedTeil(defaultBlueprint("LEVEL_VERIFICATION"))).toBeNull();
    expect(resolvedTeil(courseBlueprint("B1"))).toBeNull();
    expect(resolvedTeil(null)).toBeNull();
    expect(resolvedTeil(undefined)).toBeNull();
    const published = teilConfigSchema.parse({ purpose: "FINAL", level: null, modules: null, parts: null, sittings: null });
    expect(resolvedTeil({ teil: published })).toBeNull();
    expect(resolvedTeil({ teil: { ...published, level: "B1", modules: ["L"], parts: [] } })).toBeNull();
  });

  it("refuses an empty module list and an unknown format in the schema", () => {
    expect(teilConfigSchema.safeParse({ purpose: "FINAL", level: "B1", modules: [], parts: [], sittings: 1 }).success).toBe(false);
    const part = freezeTeil("FINAL", "B1", ["L"]).parts[0];
    const bad = { ...part, components: [{ format: "ESSAY", units: 1 }] };
    expect(teilConfigSchema.safeParse({ purpose: "FINAL", level: "B1", modules: ["L"], parts: [bad], sittings: 1 }).success).toBe(false);
  });
});
