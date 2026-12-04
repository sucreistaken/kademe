import { eap, type Observation, type Posterior } from "../adaptive";
import { medianLevel } from "../cefr";
import { chanceUnitsOf } from "../chance";
import type { ComputedResult, SkillResult } from "../result";
import { isTextGap, type ItemSnapshot, type ResultLevel, type Section } from "../types";
import { teilUnits } from "./format";

/*
 * The estimate and the C1 cap of a placement on Teil sets (plan 2026-12-04-teil-placement, FOUNDATION F2, T6 and T8).
 * Pure; the engine (closeSectionRun, reestimateRun, recomputeResult) and the simulation (placement-simulation.ts) read
 * the same rule.
 */

/**
 * Gaps of one text (cloze, word bank) per unit of weight in a Teil placement's estimate: a 12-gap word bank weighs 6.
 * The plan had today's `itemWeight` (C_TEST_GAPS_PER_WEIGHT, 4: weight 3); with 2 the simulation (P2,
 * docs/EXAM-ENGINE.md "Teil setleriyle yerleştirme") placed as many or more students exactly at every level A0 to C1,
 * at both seeds, for students who guess and for students who leave blanks, in the same minutes. Still an uncalibrated
 * choice: the gaps of one text are not independent, so a text counts less than its gaps.
 */
export const TEIL_PLACEMENT_GAPS_PER_WEIGHT = 2;

/**
 * The observation one scored Teil item adds to a placement section's estimate (T6): `b` the item's difficulty (the
 * import writes its set level's band centre); weight its units (a 10-row matching item counts 10, a statement block its
 * statements), but a gap text max(1, gaps / TEIL_PLACEMENT_GAPS_PER_WEIGHT); the guessing floor the per-unit chance the
 * chance rule uses (`chanceUnitsOf`: one over the options, a half or a third per statement, one over the targets of a
 * matching row, a gap text's `guessOf`, nothing for a typed answer).
 */
export function teilPlacementObservation(snapshot: Pick<ItemSnapshot, "difficulty" | "type" | "skillTag" | "content" | "key">, score: number): Observation {
  const units = chanceUnitsOf(snapshot, score);
  const guess = units && units.answered > 0 ? units.expected / units.answered : 0;
  const gaps = snapshot.content.kind === "GAP" ? snapshot.content.gaps.length : 0;
  const weight = isTextGap(snapshot) ? Math.max(1, gaps / TEIL_PLACEMENT_GAPS_PER_WEIGHT) : Math.max(1, teilUnits(snapshot));
  return { b: snapshot.difficulty, score, weight, ...(guess > 0 ? { guess } : {}) };
}

/** A placement section's posterior: `eap` over the rows with a score, from `prior` (B1 centre, sd 1.5 for PLACEMENT). */
export function teilPlacementPosterior(rows: ReadonlyArray<{ itemSnapshot: ItemSnapshot; score: number | null }>, prior: Posterior): Posterior {
  const observations = rows.flatMap((r) => (r.score === null ? [] : [teilPlacementObservation(r.itemSnapshot, r.score)]));
  return eap(observations, prior);
}

/**
 * The pooled estimate of a Teil placement's objective sections with their shared prior counted once (FOUNDATION F2).
 * Each section's posterior is `eap` from the same `prior`; taken as normal, a section's own evidence is its posterior
 * over the prior (precision 1/sd^2 - 1/prior.sd^2, natural mean m/sd^2 - prior.mean/prior.sd^2), and the pooled
 * posterior is the prior times every section's evidence. `poolPosteriors` multiplies the posteriors and so counts the
 * prior once per section, which pulls a strong or weak student toward the prior's centre. A section whose posterior is
 * not narrower than the prior adds nothing. Null without a section.
 */
export function poolTeilPlacementPosteriors(ps: readonly Posterior[], prior: Posterior): Posterior | null {
  const usable = ps.filter((p) => p.sd > 0);
  if (usable.length === 0) return null;
  const priorPrecision = 1 / (prior.sd * prior.sd);
  let precision = priorPrecision;
  let natural = prior.mean * priorPrecision;
  for (const p of usable) {
    const own = 1 / (p.sd * p.sd) - priorPrecision;
    if (own <= 0) continue;
    precision += own;
    natural += p.mean / (p.sd * p.sd) - prior.mean * priorPrecision;
  }
  return { mean: natural / precision, sd: Math.sqrt(1 / precision) };
}

/** One component's answers for `guessingShare`: its guessing floor, its wrong answered units and its blank units. */
export type GuessTally = { guess: number; wrong: number; blank: number };

/**
 * The share of the units a student did not know that they guessed rather than left blank, over a section's components
 * (a what-if of the placement simulation, not wired into the engine). A unit not known is guessed with share g and
 * then wrong with 1 - floor, or left blank with 1 - g; so g = W / (W + B) with W = sum of wrong / (1 - floor) and B
 * the blank units. Nothing blank (or nothing unknown): 1, the engine's assumption that every unknown unit is guessed.
 * Scaling a section's floors by it keeps a student who leaves blanks from being read as guessing badly.
 */
export function guessingShare(tallies: readonly GuessTally[]): number {
  const blank = tallies.reduce((sum, t) => sum + t.blank, 0);
  if (blank === 0) return 1;
  const wrong = tallies.reduce((sum, t) => sum + t.wrong / Math.max(1e-9, 1 - t.guess), 0);
  return wrong / (wrong + blank);
}

const capped = (level: ResultLevel | null): ResultLevel | null => (level === "C2" ? "C1" : level);

/**
 * Nothing is measured above C1 on Teil sets (T8): every engine or AI level above C1 reads C1, the overall level (the
 * lower median of the skills as computeResult takes it, unless a teacher set it) is taken again from the capped skills,
 * so it stays C2 only where teachers' C2 skills carry the median, and the sublevel "C2" reads "C1.2"; the placement is
 * marked `cappedAtC1`. A teacher's skill level and a teacher's overall level are never capped. A result with nothing
 * above C1 is returned as it is.
 */
export function capPlacementAtC1(computed: ComputedResult, kept: { overallOverridden: boolean }): ComputedResult {
  let changed = false;
  const skills: Partial<Record<Section, SkillResult>> = {};
  for (const [section, s] of Object.entries(computed.skills) as Array<[Section, SkillResult | undefined]>) {
    if (!s) continue;
    if (s.decider !== "TEACHER" && s.level === "C2") {
      skills[section] = { ...s, level: "C1" };
      changed = true;
    } else {
      skills[section] = s;
    }
  }
  let overall = computed.overall;
  if (!kept.overallOverridden && overall !== null && (changed || overall === "C2")) {
    const levels = Object.values(skills).flatMap((s) => (s?.level ? [s.level] : []));
    overall = medianLevel(levels) ?? capped(overall);
    if (overall !== computed.overall) changed = true;
  }
  let placement = computed.placement;
  if (placement) {
    const sublevel = placement.sublevel === "C2" ? "C1.2" : placement.sublevel;
    const recommended = capped(placement.recommended);
    if (sublevel !== placement.sublevel || recommended !== placement.recommended) changed = true;
    placement = { ...placement, sublevel, recommended };
  }
  if (!changed) return computed;
  return { ...computed, skills, overall, ...(placement ? { placement: { ...placement, cappedAtC1: true as const } } : {}) };
}
