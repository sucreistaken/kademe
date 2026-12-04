import { z } from "zod";
import type { BlueprintConfig, SectionConfig } from "../blueprint";
import { BAND_CENTER, levelFromTheta } from "../cefr";
import type { ItemSnapshot, Section } from "../types";
import { freezePart, isDeferredPart, skillOfSection, teilFrozenPartSchema, teilSpeakingMinutes, type TeilFrozenPart } from "./config";
import { TEIL_TEMPLATE, teilPart } from "./template";
import { TEIL_LEVELS, type TeilFormat, type TeilLevel, type TeilPart, type TeilSkill, type TeilStockCount } from "./types";

/*
 * Placement on Teil sets (plan 2026-12-04-teil-placement, FOUNDATION F1): which short parts a placement serves, the
 * route through them, the snapshot field `BlueprintConfig.teilPlacement`, the stock rule and the switch per invitation.
 * Pure. A snapshot without `teilPlacement` runs today's placement unchanged; `resolvedTeil` stays null for a placement,
 * so the result stays CEFR (T1).
 *
 * Kept free of runtime imports from blueprint.ts (types only), because blueprint.ts imports the schema from here.
 */

/** Section order of a Teil placement (T2): grammar routes, every later section is planned from the pooled estimate. */
export const TEIL_PLACEMENT_SECTIONS: readonly Section[] = ["GRAMMAR", "READING", "LISTENING", "WRITING", "SPEAKING"];

/** The short part per level and skill (T3); `placementPartsByRule` re-derives it from the template. */
export type TeilPlacementParts = {
  SB: Record<TeilLevel, string>;
  L: Record<TeilLevel, string>;
  H: Record<TeilLevel, string>;
  W: Record<TeilLevel, string>;
  S: Record<TeilLevel, readonly string[]>;
};

export const TEIL_PLACEMENT_PARTS: TeilPlacementParts = {
  SB: { A1: "SB2", A2: "SB2", B1: "SB2", B2: "SB2", C1: "SB1" },
  L: { A1: "L2", A2: "L2", B1: "L1", B2: "L2", C1: "L1" },
  H: { A1: "H1", A2: "H2", B1: "H2", B2: "H1", C1: "H1" },
  W: { A1: "W2", A2: "W1", B1: "W3", B2: "W1", C1: "W1" },
  S: { A1: ["S1", "S2"], A2: ["S1", "S2"], B1: ["S1", "S2"], B2: ["S2"], C1: ["S3"] },
};

/** Grammar is the routing stage (T4): these levels' SB parts, easy first, for every candidate. */
export const TEIL_PLACEMENT_GRAMMAR_LEVELS: readonly TeilLevel[] = ["A1", "B1"];

/** An objective part longer than this is not short (T3). */
export const TEIL_PLACEMENT_SHORT_MINUTES = 17;

/**
 * The chance of a right unit by guessing alone, as the rule ranks parts (T3). A format missing here (SHORT, FORM: a
 * typed answer needs a teacher's spelling check, while the estimate is written at section close) is never short.
 */
const NOMINAL_GUESS: Partial<Record<TeilFormat, number>> = {
  TF: 1 / 2,
  MC2: 1 / 2,
  MC3: 1 / 3,
  MC4: 1 / 4,
  TFN: 1 / 3,
  CLOZE_MC3: 1 / 3,
  CLOZE_MC4: 1 / 4,
  MATCH: 1 / 6,
  SENTENCE_GAP: 1 / 6,
  WORDBANK: 1 / 12,
};

/** Information per minute as the rule counts it: units above guessing over the part's minutes. */
const valuePerMinute = (p: TeilPart): number => p.components.reduce((sum, c) => sum + c.units * (1 - NOMINAL_GUESS[c.format]!), 0) / p.minutes;

/** Ties in value are equal up to float rounding (B1 Lesen: 8 units in 12 minutes against 10 in 15). */
const SAME = 1e-9;

function shortestObjective(parts: readonly TeilPart[], order: (p: TeilPart) => number): TeilPart | undefined {
  const eligible = parts.filter(
    (p) => p.scoring === "OBJECTIVE_KEY" && p.minutes > 0 && p.minutes <= TEIL_PLACEMENT_SHORT_MINUTES && p.components.every((c) => NOMINAL_GUESS[c.format] !== undefined),
  );
  return [...eligible].sort((a, b) => {
    const dv = valuePerMinute(b) - valuePerMinute(a);
    if (Math.abs(dv) > SAME) return dv;
    return a.minutes - b.minutes || order(a) - order(b);
  })[0];
}

/**
 * The T3 rule over a template: per level, the objective part (L, H, SB) of at most 17 minutes without a typed format
 * with the most `units x (1 - nominal guess)` per minute (tie: fewer minutes, then template order); writing: the
 * level's shortest W_TEXT part (FORM and source summaries left out); speaking: every non-deferred S_MONOLOGUE part
 * (dialogue and source-summary parts left out). Throws when a level has no such part.
 */
export function placementPartsByRule(template: readonly TeilPart[] = TEIL_TEMPLATE): TeilPlacementParts {
  const order = (p: TeilPart) => template.indexOf(p);
  const out = { SB: {}, L: {}, H: {}, W: {}, S: {} } as { [K in keyof TeilPlacementParts]: Partial<TeilPlacementParts[K]> };
  for (const level of TEIL_LEVELS) {
    const at = (skill: TeilSkill) => template.filter((p) => p.level === level && p.skill === skill);
    const pick = (skill: "SB" | "L" | "H") => {
      const part = shortestObjective(at(skill), order);
      if (!part) throw new Error(`no short ${skill} part at ${level}`);
      return part.id;
    };
    out.SB[level] = pick("SB");
    out.L[level] = pick("L");
    out.H[level] = pick("H");
    const writing = [...at("W").filter((p) => p.scoring === "W_TEXT")].sort((a, b) => a.minutes - b.minutes || order(a) - order(b))[0];
    if (!writing) throw new Error(`no writing task at ${level}`);
    out.W[level] = writing.id;
    const speaking = at("S").filter((p) => p.scoring === "S_MONOLOGUE" && !isDeferredPart(p));
    if (speaking.length === 0) throw new Error(`no monologue at ${level}`);
    out.S[level] = speaking.map((p) => p.id);
  }
  return out as TeilPlacementParts;
}

/** `BlueprintConfig.teilPlacement`. The published placement holds `parts: null`; an invitation freezes the parts. */
export type TeilPlacementConfig = { version: 1; parts: TeilFrozenPart[] | null };

export const teilPlacementConfigSchema: z.ZodType<TeilPlacementConfig> = z.object({
  version: z.literal(1),
  parts: z.array(teilFrozenPartSchema).nullable(),
});

export type ResolvedTeilPlacement = { version: 1; parts: TeilFrozenPart[] };

/** The frozen placement parts of a snapshot, or null: without `teilPlacement`, or on the published exam (parts null). */
export function resolvedTeilPlacement(cfg: { teilPlacement?: TeilPlacementConfig | null } | null | undefined): ResolvedTeilPlacement | null {
  const tp = cfg?.teilPlacement;
  if (!tp || tp.parts === null) return null;
  return { version: 1, parts: tp.parts };
}

/** The part ids a placement section may serve at a level, from a parts table. */
function partIdsOf(table: TeilPlacementParts, section: Section, level: TeilLevel, grammarLevels: readonly TeilLevel[]): readonly string[] {
  switch (section) {
    case "GRAMMAR":
      return grammarLevels.includes(level) ? [table.SB[level]] : [];
    case "READING":
      return [table.L[level]];
    case "LISTENING":
      return [table.H[level]];
    case "WRITING":
      return [table.W[level]];
    case "SPEAKING":
      return table.S[level];
  }
}

/**
 * What an invitation freezes: the 25 parts (SB at the grammar levels; L, H, W at A1 to C1; the monologue parts), in
 * TEIL_PLACEMENT_SECTIONS order then level, none deferred. `table` and `grammarLevels` default to the constants
 * (the simulation passes variants).
 */
export function freezeTeilPlacement(
  table: TeilPlacementParts = TEIL_PLACEMENT_PARTS,
  grammarLevels: readonly TeilLevel[] = TEIL_PLACEMENT_GRAMMAR_LEVELS,
): ResolvedTeilPlacement {
  const parts = TEIL_PLACEMENT_SECTIONS.flatMap((section) =>
    TEIL_LEVELS.flatMap((level) =>
      partIdsOf(table, section, level, grammarLevels).map((id) => {
        const part = teilPart(level, id);
        if (!part) throw new Error(`no template part ${level} ${id}`);
        return freezePart(part);
      }),
    ),
  );
  return { version: 1, parts };
}

/**
 * The two levels a reading or listening section serves (T4): the highest of A1 to B2 whose band centre is at or below
 * the pooled mean (A1 below every centre), and the level above it.
 */
export function bracketLevels(mean: number): [TeilLevel, TeilLevel] {
  const lowerOptions = TEIL_LEVELS.slice(0, -1);
  let lower: TeilLevel = lowerOptions[0];
  for (const level of lowerOptions) if (BAND_CENTER[level] <= mean) lower = level;
  return [lower, TEIL_LEVELS[TEIL_LEVELS.indexOf(lower) + 1]];
}

/** The level writing and speaking are served at (T4): the band level of the pooled mean, C2 read as C1, B1 without one. */
export function placementLevelOf(mean: number | null): TeilLevel {
  if (mean === null) return "B1";
  const { level } = levelFromTheta(mean);
  return level === "C2" ? "C1" : level;
}

/** One section's routed plan: its levels (easy first), its parts in that order, their template minutes and units. */
export type PlacementStage = { levels: TeilLevel[]; parts: TeilFrozenPart[]; minutes: number; units: number };

const partUnits = (p: Pick<TeilFrozenPart, "components">): number => p.components.reduce((sum, c) => sum + c.units, 0);
const levelAt = (index: number): TeilLevel | null => TEIL_LEVELS[index] ?? null;

/**
 * The plan of one placement section (T4 + T9). GRAMMAR: every frozen grammar part, easy first, whatever the estimate.
 * READING, LISTENING: `bracketLevels` of the pooled mean (B1 and B2 without one); a level with nothing stocked is
 * replaced by the next level outward (below the lower, above the upper) when that one is stocked, else left out.
 * WRITING, SPEAKING: `placementLevelOf` the pooled mean; nothing stocked there: the nearest stocked level, lower first.
 * Only stocked parts are served; nothing stocked gives no levels, no parts and 0 minutes. `stocked` defaults to always.
 */
export function teilPlacementStage(
  tp: ResolvedTeilPlacement,
  section: Section,
  pooledMean: number | null,
  stocked: (level: TeilLevel, partId: string) => boolean = () => true,
): PlacementStage {
  const skill = skillOfSection(section);
  const ready = tp.parts.filter((p) => p.skill === skill && !p.deferred && stocked(p.level, p.id));
  const has = (level: TeilLevel | null): level is TeilLevel => level !== null && ready.some((p) => p.level === level);
  let levels: TeilLevel[];
  if (section === "GRAMMAR") {
    levels = TEIL_LEVELS.filter(has);
  } else if (section === "READING" || section === "LISTENING") {
    const [lo, hi] = bracketLevels(pooledMean ?? BAND_CENTER.B1);
    const below = levelAt(TEIL_LEVELS.indexOf(lo) - 1);
    const above = levelAt(TEIL_LEVELS.indexOf(hi) + 1);
    const lower = has(lo) ? lo : has(below) ? below : null;
    const upper = has(hi) ? hi : has(above) ? above : null;
    levels = TEIL_LEVELS.filter((l) => l === lower || l === upper);
  } else {
    const target = TEIL_LEVELS.indexOf(placementLevelOf(pooledMean));
    const byDistance = TEIL_LEVELS.map((_, i) => i).sort((a, b) => Math.abs(a - target) - Math.abs(b - target) || a - b);
    const nearest = byDistance.map((i) => TEIL_LEVELS[i]).find(has);
    levels = nearest ? [nearest] : [];
  }
  const parts = levels.flatMap((level) => ready.filter((p) => p.level === level));
  return { levels, parts, minutes: parts.reduce((sum, p) => sum + p.minutes, 0), units: parts.reduce((sum, p) => sum + partUnits(p), 0) };
}

/** A task's own timer as a speaking set carries it (think, then answer). */
export type PlacementTaskTimer = { thinkSeconds: number; answerSeconds: number };

/**
 * Whether a set's own timers fit its part's template minutes (lead decision 2026-12-04): its tasks, counted the way a
 * speaking clock counts them (`teilSpeakingMinutes`: think + answer + the minute per task), need no more than the part's
 * minutes, so the section's clock stays the template's. A set without timers (writing: a text has no timer) fits.
 */
export function setFitsPart(part: Pick<TeilFrozenPart, "minutes">, timers: readonly PlacementTaskTimer[]): boolean {
  return teilSpeakingMinutes(part.minutes, timers) <= part.minutes;
}

/**
 * The sets a placement section draws from (lead decision 2026-12-04): per part, its sets whose own timers fit the part
 * (`setFitsPart`); a part without any such set keeps every servable set, and the section's clock then follows the drawn
 * task (`teilSpeakingMinutes`). Sets of other parts pass unchanged; the order is kept.
 */
export function preferFittingSets<S extends { id: string; level: string; part: string }>(
  parts: readonly Pick<TeilFrozenPart, "level" | "id" | "minutes">[],
  sets: readonly S[],
  timersOf: (setId: string) => readonly PlacementTaskTimer[],
): S[] {
  const dropped = new Set<string>();
  for (const part of parts) {
    const own = sets.filter((s) => s.level === part.level && s.part === part.id);
    const fitting = own.filter((s) => setFitsPart(part, timersOf(s.id)));
    if (fitting.length > 0) for (const s of own) if (!fitting.includes(s)) dropped.add(s.id);
  }
  return sets.filter((s) => !dropped.has(s.id));
}

/** Every plan a section can get with everything stocked: one per bracket (reading, listening) or per level (W, S). */
function possibleStages(tp: ResolvedTeilPlacement, section: Section): PlacementStage[] {
  if (section === "GRAMMAR") return [teilPlacementStage(tp, section, null)];
  const levels = section === "READING" || section === "LISTENING" ? TEIL_LEVELS.slice(0, -1) : TEIL_LEVELS;
  return levels.map((level) => teilPlacementStage(tp, section, BAND_CENTER[level]));
}

/** Writing and speaking are served at the same level (no objective section between them), so they add up per level. */
function productiveMinutes(tp: ResolvedTeilPlacement): number[] {
  return TEIL_LEVELS.map((level) => teilPlacementStage(tp, "WRITING", BAND_CENTER[level]).minutes + teilPlacementStage(tp, "SPEAKING", BAND_CENTER[level]).minutes);
}

/** The whole placement's template minutes over every route (T5): 76 to 108 with the default parts. */
export function teilPlacementMinutes(tp: ResolvedTeilPlacement = freezeTeilPlacement()): { min: number; max: number } {
  const objective = (["GRAMMAR", "READING", "LISTENING"] as const).map((s) => possibleStages(tp, s).map((st) => st.minutes));
  const productive = productiveMinutes(tp);
  const sum = (pick: (xs: number[]) => number) => objective.reduce((acc, xs) => acc + pick(xs), 0) + pick(productive);
  return { min: sum((xs) => Math.min(...xs)), max: sum((xs) => Math.max(...xs)) };
}

const NO_ITEMS: SectionConfig["distribution"] = { kind: "ABSOLUTE", perLevel: { A1: 0, A2: 0, B1: 0, B2: 0, C1: 0, C2: 0 } };

/**
 * The five sections of a Teil placement, each as long as its longest route (GRAMMAR 23, READING 30, LISTENING 22,
 * WRITING 25, SPEAKING 10 with the default parts) and with as many writing or speaking tasks as its largest level; a
 * started section's clock is its routed parts' minutes (P1). Objective sections are fixed forms planned at start.
 */
export function teilPlacementSections(tp: ResolvedTeilPlacement = freezeTeilPlacement()): SectionConfig[] {
  return TEIL_PLACEMENT_SECTIONS.map((section) => {
    const stages = possibleStages(tp, section);
    return {
      section,
      enabled: true,
      durationMinutes: Math.max(1, ...stages.map((st) => st.minutes)),
      adaptive: false,
      distribution: structuredClone(NO_ITEMS),
      minItems: 1,
      maxItems: 80,
      targetSe: 0.45,
      tasks: section === "WRITING" || section === "SPEAKING" ? Math.max(1, ...stages.map((st) => st.parts.length)) : 1,
      thinkSeconds: null,
      answerSeconds: null,
      maxTakes: section === "SPEAKING" ? 1 : null,
    };
  });
}

/**
 * The snapshot of a Teil placement invitation: the placement sections, `teilPlacement` frozen, no `teil`, no `course`,
 * the exam default of 2 plays (a part's own plays come from the frozen part), no level shift; pass rules, proctoring,
 * result visibility and release from the published exam.
 */
export function teilPlacementSnapshot(base: BlueprintConfig, tp: ResolvedTeilPlacement): BlueprintConfig {
  const { course: _course, teil: _teil, ...rest } = base;
  void _course;
  void _teil;
  return {
    ...rest,
    version: 1,
    sections: teilPlacementSections(tp),
    difficultyOffset: 0,
    passRules: structuredClone(base.passRules),
    proctoring: structuredClone(base.proctoring),
    listening: { maxPlays: 2 },
    teilPlacement: structuredClone({ version: 1 as const, parts: tp.parts }),
  };
}

/**
 * The served snapshots of one placement section with the label the candidate sees (T4, conflict 7): "Teil 1", "Teil 2"
 * by the first appearance of each set, in order. Snapshots without a Teil tag are returned unchanged.
 */
export function withPlacementLabels(snapshots: readonly ItemSnapshot[]): ItemSnapshot[] {
  const order: string[] = [];
  return snapshots.map((s) => {
    if (!s.teil) return s;
    if (!order.includes(s.teil.setId)) order.push(s.teil.setId);
    return { ...s, teil: { ...s.teil, candidateLabel: `Teil ${order.indexOf(s.teil.setId) + 1}` } };
  });
}

export type PlacementEmptyPart = { level: TeilLevel; part: string };

/**
 * The stock rule (T10): the placement is stocked when each frozen part has a servable set for every one of its
 * components. `emptyParts` in freeze order.
 */
export function teilPlacementStock(counts: readonly TeilStockCount[], tp: ResolvedTeilPlacement = freezeTeilPlacement()): { stocked: boolean; emptyParts: PlacementEmptyPart[] } {
  const has = (p: TeilFrozenPart) => p.components.every((c) => counts.some((n) => n.level === p.level && n.part === p.id && n.format === c.format && n.sets > 0));
  const emptyParts = tp.parts.filter((p) => !has(p)).map((p) => ({ level: p.level, part: p.id }));
  return { stocked: emptyParts.length === 0, emptyParts };
}

/**
 * The global switch (lead decision 2026-12-04): Teil placement is routed only while the server's environment has
 * `TEIL_PLACEMENT=on`; default off. The only reader of the variable. Server side only (a browser has no such
 * variable and always reads off).
 */
export function teilPlacementEnabled(): boolean {
  return process.env.TEIL_PLACEMENT === "on";
}

/**
 * OLD reasons: SWITCH_OFF (the switch is off: today's placement, nothing new shown, no empty parts named), STOCK (a
 * placement part has no servable set), TEACHER_CHOICE (stocked, but the teacher asked for the previous placement).
 */
export type TeilPlacementRoute = { engine: "TEIL" } | { engine: "OLD"; reason: "SWITCH_OFF" | "STOCK" | "TEACHER_CHOICE"; emptyParts: PlacementEmptyPart[] };

/** Which placement one invitation gets (T10 and the switch). The CRM passes `preferOld: false`. */
export function teilPlacementRoute(input: { counts: readonly TeilStockCount[]; preferOld: boolean }): TeilPlacementRoute {
  if (!teilPlacementEnabled()) return { engine: "OLD", reason: "SWITCH_OFF", emptyParts: [] };
  const stock = teilPlacementStock(input.counts);
  if (!stock.stocked) return { engine: "OLD", reason: "STOCK", emptyParts: stock.emptyParts };
  if (input.preferOld) return { engine: "OLD", reason: "TEACHER_CHOICE", emptyParts: [] };
  return { engine: "TEIL" };
}
