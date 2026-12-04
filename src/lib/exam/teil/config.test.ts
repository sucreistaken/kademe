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

/** The dialogue parts, as an invitation made before step 6 froze them (deferred by format). */
const DIALOG_PARTS: Record<TeilLevel, string[]> = { A1: ["S3"], A2: ["S3"], B1: ["S3", "S4"], B2: ["S1", "S3", "S4"], C1: ["S1", "S4"] };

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

describe("deferred parts (step 6: by stock, never by format)", () => {
  it("nothing is deferred by format", () => {
    expect(TEIL_TEMPLATE.filter(isDeferredPart)).toEqual([]);
    expect(TEIL_LEVELS.flatMap((l) => freezeTeil("FINAL", l, ALL).parts.filter((p) => p.deferred))).toEqual([]);
  });

  it("opts.defer marks exactly the named parts (a dialogue part without stock, D10)", () => {
    const a2 = freezeTeil("FINAL", "A2", ALL, { defer: ["S3"] });
    expect(a2.parts.filter((p) => p.deferred).map((p) => p.id)).toEqual(["S3"]);
    // A named part outside the chosen modules changes nothing.
    expect(freezeTeil("FINAL", "A2", ["L"], { defer: ["S3"] })).toEqual(freezeTeil("FINAL", "A2", ["L"]));
  });
});

describe("module minutes", () => {
  const minutes = (level: TeilLevel, defer?: string[]) => Object.fromEntries(TEIL_MODULE_ORDER.map((m) => [m, teilModuleMinutes(freezeTeil("FINAL", level, ALL, { defer }), m)]));

  it("are the non-deferred parts' template minutes: every part, Sprechen included", () => {
    expect(minutes("A1")).toEqual({ L: 27, SB: 16, H: 24, W: 25, S: 13 });
    expect(minutes("A2")).toEqual({ L: 35, SB: 20, H: 32, W: 35, S: 16 });
    expect(minutes("B1")).toEqual({ L: 50, SB: 30, H: 40, W: 55, S: 21 });
    expect(minutes("B2")).toEqual({ L: 57, SB: 30, H: 45, W: 65, S: 24 });
    expect(minutes("C1")).toEqual({ L: 65, SB: 34, H: 47, W: 85, S: 32 });
  });

  it("add up to 105/138/196/221/263, and to the old 99/131/185/205/250 with the dialogue parts deferred", () => {
    expect(TEIL_LEVELS.map((l) => total(freezeTeil("FINAL", l, ALL)))).toEqual([105, 138, 196, 221, 263]);
    expect(TEIL_LEVELS.map((l) => total(freezeTeil("FINAL", l, ALL, { defer: DIALOG_PARTS[l] })))).toEqual([99, 131, 185, 205, 250]);
    expect(minutes("A2", ["S3"]).S).toBe(9);
  });
});

describe("teilSpeakingMinutes", () => {
  it("a dialogue's extra seconds replace the minute per task", () => {
    // 120 + 150 + 90 = 360 s = 6 minutes: the template's 16 stand.
    expect(teilSpeakingMinutes(16, [{ thinkSeconds: 120, answerSeconds: 150, extraSeconds: 90 }])).toBe(16);
    // 60 + 150 + 90 = 300 s = 5 minutes; 60 + 150 + 151 = 361 s, rounded up to 7.
    expect(teilSpeakingMinutes(1, [{ thinkSeconds: 60, answerSeconds: 150, extraSeconds: 90 }])).toBe(5);
    expect(teilSpeakingMinutes(1, [{ thinkSeconds: 60, answerSeconds: 150, extraSeconds: 151 }])).toBe(7);
    // A monologue keeps its minute next to a dialogue: (60 + 150 + 60) + (30 + 60 + 0) = 360 s.
    expect(teilSpeakingMinutes(1, [{ thinkSeconds: 60, answerSeconds: 150 }, { thinkSeconds: 30, answerSeconds: 60, extraSeconds: 0 }])).toBe(6);
  });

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
    expect(sections.map((s) => s.durationMinutes)).toEqual([65, 34, 47, 85, 32]);
    expect(sections.map((s) => s.tasks)).toEqual([1, 1, 1, 3, 5]);
    expect(sections.every((s) => s.enabled && !s.adaptive && s.minItems === 1 && s.maxItems === 80 && s.targetSe === 0.45)).toBe(true);
    expect(sections.map((s) => s.maxTakes)).toEqual([null, null, null, null, 1]);
    expect(sections.every((s) => s.thinkSeconds === null && s.answerSeconds === null)).toBe(true);
    expect(sections[0].distribution).toEqual({ kind: "ABSOLUTE", perLevel: { A1: 0, A2: 0, B1: 0, B2: 0, C1: 0, C2: 0 } });
  });

  it("counts the A1 form as objective: one writing task (W2)", () => {
    expect(teilSections(freezeTeil("VERIFICATION", "A1", ["W"])).map((s) => s.tasks)).toEqual([1]);
  });

  it("C1 Sprechen has three tasks with its dialogue parts deferred (an invitation before step 6)", () => {
    const speaking = teilSections(freezeTeil("FINAL", "C1", ["S"], { defer: DIALOG_PARTS.C1 }))[0];
    expect(speaking.tasks).toBe(3);
    expect(speaking.durationMinutes).toBe(19);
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

  it("an invitation made before step 6 (dialogue parts deferred) still parses", () => {
    const snap = teilSnapshot(defaultBlueprint("LEVEL_VERIFICATION"), freezeTeil("VERIFICATION", "C1", ALL, { defer: DIALOG_PARTS.C1 }));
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
