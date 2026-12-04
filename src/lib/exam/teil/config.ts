import { z } from "zod";
import type { BlueprintConfig, PassRules, SectionConfig } from "../blueprint";
import type { Section } from "../types";
import { TEIL_FORMATS_NOT_BUILT } from "./format";
import { teilParts } from "./template";
import { TEIL_FORMATS, TEIL_LEVELS, TEIL_SCORING, TEIL_SECTION, TEIL_SKILLS, type TeilLevel, type TeilPart, type TeilSkill } from "./types";

/*
 * A Teil exam's configuration (plan 2026-12-04, F1): `BlueprintConfig.teil`. The published exam carries the purpose
 * with nulls; an invitation freezes the level, the modules, the template parts of those modules and the number of
 * sittings into its snapshot (`freezeTeil` + `teilSnapshot`). A snapshot with a resolved `teil` runs the Teil engine at
 * every dispatch point; one without it runs the old code unchanged.
 *
 * Kept free of runtime imports from blueprint.ts (types only), because blueprint.ts imports the schema from here.
 */

export const TEIL_PURPOSES = ["VERIFICATION", "FINAL"] as const;
export type TeilPurpose = (typeof TEIL_PURPOSES)[number];

/** Module order in every exam, table and report (telc order; it is also the sitting split). */
export const TEIL_MODULE_ORDER: readonly TeilSkill[] = ["L", "SB", "H", "W", "S"];

/** B2 and C1 sit L, SB and H first and W and S in a second sitting, when an invitation has modules of both. */
export const SITTING_OF: Record<TeilSkill, 1 | 2> = { L: 1, SB: 1, H: 1, W: 2, S: 2 };
export const TWO_SITTING_LEVELS: readonly TeilLevel[] = ["B2", "C1"];

/**
 * A template part as frozen into an invitation's snapshot; `deferred` parts are not drawn, timed or counted (a format
 * not built when the invitation was made, or a dialogue part without stock then, D10).
 */
export type TeilFrozenPart = Pick<TeilPart, "level" | "id" | "skill" | "components" | "rawMax" | "minutes" | "pointsPerUnit" | "plays" | "scoring" | "criteria"> & {
  deferred: boolean;
};

export const teilFrozenPartSchema: z.ZodType<TeilFrozenPart> = z.object({
  level: z.enum(TEIL_LEVELS),
  id: z.string().min(1),
  skill: z.enum(TEIL_SKILLS),
  components: z.array(z.object({ format: z.enum(TEIL_FORMATS), units: z.number().int().min(1) })).min(1),
  rawMax: z.number().min(0),
  minutes: z.number().min(0),
  pointsPerUnit: z.number().min(0).nullable(),
  plays: z.union([z.literal(1), z.literal(2)]).nullable(),
  scoring: z.enum(TEIL_SCORING),
  criteria: z.record(z.string(), z.number().min(0)).nullable(),
  deferred: z.boolean(),
});

/** `BlueprintConfig.teil`. The published template holds the purpose and nulls; an invitation fills the rest. */
export const teilConfigSchema = z.object({
  purpose: z.enum(TEIL_PURPOSES),
  level: z.enum(TEIL_LEVELS).nullable(),
  modules: z.array(z.enum(TEIL_SKILLS)).min(1).nullable(),
  parts: z.array(teilFrozenPartSchema).nullable(),
  sittings: z.union([z.literal(1), z.literal(2)]).nullable(),
});
export type TeilConfig = z.infer<typeof teilConfigSchema>;

export type ResolvedTeilConfig = { purpose: TeilPurpose; level: TeilLevel; modules: TeilSkill[]; parts: TeilFrozenPart[]; sittings: 1 | 2 };

/** The frozen Teil configuration of a snapshot, or null: without `teil`, or on a published template (nulls). */
export function resolvedTeil(cfg: { teil?: TeilConfig | null } | null | undefined): ResolvedTeilConfig | null {
  const t = cfg?.teil;
  if (!t || t.level === null || t.modules === null || t.parts === null || t.sittings === null) return null;
  return { purpose: t.purpose, level: t.level, modules: t.modules, parts: t.parts, sittings: t.sittings };
}

/** A part made only of formats the engine does not build yet (TEIL_FORMATS_NOT_BUILT; none since step 6). */
export function isDeferredPart(part: Pick<TeilPart, "components">): boolean {
  return part.components.length > 0 && part.components.every((c) => TEIL_FORMATS_NOT_BUILT.includes(c.format));
}

/** Two sittings only at B2 and C1, and only when the modules include both a sitting-1 and a sitting-2 module. */
export function teilSittings(level: TeilLevel, modules: readonly TeilSkill[]): 1 | 2 {
  if (!TWO_SITTING_LEVELS.includes(level)) return 1;
  const sittings = new Set(modules.map((m) => SITTING_OF[m]));
  return sittings.size === 2 ? 2 : 1;
}

/** The modules once each, in TEIL_MODULE_ORDER. */
const orderedModules = (modules: readonly TeilSkill[]): TeilSkill[] => TEIL_MODULE_ORDER.filter((m) => modules.includes(m));

/**
 * A template part as an invitation freezes it: a copy of the fields the engine reads, `deferred` when its format is
 * not built or its id is in `defer`. Exported for the Teil placement's freeze (placement.ts).
 */
export const freezePart = (p: TeilPart, defer: readonly string[] = []): TeilFrozenPart => ({
  level: p.level,
  id: p.id,
  skill: p.skill,
  components: p.components.map((c) => ({ format: c.format, units: c.units })),
  rawMax: p.rawMax,
  minutes: p.minutes,
  pointsPerUnit: p.pointsPerUnit,
  plays: p.plays,
  scoring: p.scoring,
  criteria: p.criteria ? { ...p.criteria } : null,
  deferred: isDeferredPart(p) || defer.includes(p.id),
});

/**
 * What an invitation freezes: the modules deduplicated and in module order, the template parts of those modules in
 * template order (each with its `deferred` flag as of today) and the sittings. A part is frozen deferred when its format
 * is not built (`isDeferredPart`) or its id is in `opts.defer` (a dialogue part without stock at invite time, D10:
 * `teilDeferredParts` of the level's stock). Throws without a module.
 */
export function freezeTeil(purpose: TeilPurpose, level: TeilLevel, modules: readonly TeilSkill[], opts: { defer?: readonly string[] } = {}): ResolvedTeilConfig {
  const ordered = orderedModules(modules);
  if (ordered.length === 0) throw new Error("freezeTeil needs at least one module");
  const defer = opts.defer ?? [];
  const parts = teilParts(level).filter((p) => ordered.includes(p.skill)).map((p) => freezePart(p, defer));
  return { purpose, level, modules: ordered, parts, sittings: teilSittings(level, ordered) };
}

const SKILL_OF_SECTION = Object.fromEntries(Object.entries(TEIL_SECTION).map(([skill, section]) => [section, skill])) as Record<Section, TeilSkill>;

/** The module a section is (the inverse of TEIL_SECTION). */
export function skillOfSection(section: Section): TeilSkill {
  return SKILL_OF_SECTION[section];
}

/** The sitting a section belongs to; always 1 for a one-sitting exam. */
export function sittingOfSection(teil: ResolvedTeilConfig, section: Section): 1 | 2 {
  return teil.sittings === 1 ? 1 : SITTING_OF[skillOfSection(section)];
}

/** The module's clock: its non-deferred parts' template minutes. */
export function teilModuleMinutes(teil: ResolvedTeilConfig, skill: TeilSkill): number {
  return teil.parts.filter((p) => p.skill === skill && !p.deferred).reduce((sum, p) => sum + p.minutes, 0);
}

/**
 * A speaking module's clock at section start (lead addition to F1): never shorter than the drawn tasks' own timers,
 * so an official talk with a long printed preparation (C1: up to 20 minutes) is never cut by the template minutes.
 * The tasks' think and answer seconds plus one minute per task for moving between them, in whole minutes. A dialogue
 * passes `extraSeconds` (`dialogExtraSeconds`: partner audio and the per-turn overhead, D12), which replace that minute.
 */
export function teilSpeakingMinutes(templateMinutes: number, tasks: ReadonlyArray<{ thinkSeconds: number; answerSeconds: number; extraSeconds?: number }>): number {
  const seconds = tasks.reduce((sum, t) => sum + t.thinkSeconds + t.answerSeconds + (t.extraSeconds ?? 60), 0);
  return Math.max(templateMinutes, Math.ceil(seconds / 60));
}

const isProductive = (p: Pick<TeilFrozenPart, "scoring">): boolean => p.scoring !== "OBJECTIVE_KEY" && p.scoring !== "FORM_KEY";

const NO_ITEMS: SectionConfig["distribution"] = { kind: "ABSOLUTE", perLevel: { A1: 0, A2: 0, B1: 0, B2: 0, C1: 0, C2: 0 } };

/** One enabled section per module in module order: the module's minutes, a fixed plan drawn per part at section start. */
export function teilSections(teil: ResolvedTeilConfig): SectionConfig[] {
  return orderedModules(teil.modules).map((skill) => {
    const parts = teil.parts.filter((p) => p.skill === skill && !p.deferred);
    return {
      section: TEIL_SECTION[skill],
      enabled: true,
      // A module always has a non-deferred part when it is offered (stock rule, P6); 1 keeps the schema's minimum.
      durationMinutes: Math.max(1, teilModuleMinutes(teil, skill)),
      adaptive: false,
      distribution: structuredClone(NO_ITEMS),
      minItems: 1,
      maxItems: 80,
      targetSe: 0.45,
      tasks: Math.max(1, parts.filter(isProductive).length),
      thinkSeconds: null,
      answerSeconds: null,
      maxTakes: skill === "S" ? 1 : null,
    };
  });
}

/** Teil exams decide by the 200-point rule (scoring.ts); the old engine's switches are all off (as course/config.ts). */
const NEUTRAL_PASS_RULES: PassRules = { overallAtLeastClaimed: false, minSkillOffset: null, requiredSkills: [], minHoldProbability: null };

/**
 * The snapshot of a Teil invitation: the published exam's proctoring, visibility and release setting, the modules as
 * sections, `teil` frozen, no `course`, the exam default of 2 plays (a part's own plays come from the frozen part, P1.4),
 * no level shift and neutral pass rules.
 */
export function teilSnapshot(base: BlueprintConfig, teil: ResolvedTeilConfig): BlueprintConfig {
  const { course: _course, ...rest } = base;
  void _course;
  return {
    ...rest,
    version: 1,
    sections: teilSections(teil),
    difficultyOffset: 0,
    passRules: structuredClone(NEUTRAL_PASS_RULES),
    proctoring: structuredClone(base.proctoring),
    listening: { maxPlays: 2 },
    teil: structuredClone({ purpose: teil.purpose, level: teil.level, modules: teil.modules, parts: teil.parts, sittings: teil.sittings }),
  };
}
