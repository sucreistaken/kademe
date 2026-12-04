import { TEIL_MODULE_ORDER, type TeilPurpose } from "./config";
import type { TeilLevel, TeilSkill } from "./types";

/*
 * The owner's 200-point rule for a Teil exam (plan 2026-12-04, F3; JSON `scoring` and `diagnostic_reporting`). Pure:
 * per-part tallies in, the result out. P2 builds the tallies from the database rows (`buildTeilComputed`).
 *
 * Per skill: score = raw / raw max x weight (L 40, H 40, SB 20, W 50, S 50 = 200). Pass: every counted skill at its
 * minimum and the total at 70 % of the counted maximum; bands at 80 % and 90 %. Decisions on unrounded values; one
 * decimal on screen, floored (`displayScore`), so a shown value never reaches a threshold the decision missed.
 */

export const TEIL_WEIGHTS = { L: 40, H: 40, SB: 20, W: 50, S: 50 } as const;
export const TEIL_MINIMUMS = { L: 24, H: 24, SB: 10, W: 30, S: 30 } as const;
export const TEIL_PASS_SHARE = 0.7;
export const TEIL_GOOD_SHARE = 0.8;
export const TEIL_VERY_GOOD_SHARE = 0.9;

/** `value` reaches `threshold`, forgiving only floating-point noise. */
export const atLeast = (value: number, threshold: number): boolean => value >= threshold - 1e-9;

/** A skill's score on its weighted scale. */
export function teilWeighted(raw: number, rawMax: number, weight: number): number {
  return (raw * weight) / rawMax;
}

/** One decimal for the screen, floored ("kein Aufrunden"): 139.96 shows 139.9, never 140.0. */
export function displayScore(n: number): number {
  return Math.floor(n * 10 + 1e-6) / 10;
}

export type TeilBand = "SEHR_GUT" | "GUT" | "BESTANDEN";
export type TeilModuleState = "SAT" | "NOT_SAT" | "RUNNING";
export type TeilCriterionScore = { id: string; band: number | null; points: number | null; max: number };

/**
 * One frozen part's tally. `served`: a set was drawn for it (false: missing at section start, or the module was not
 * sat). `points` null while a productive task waits for its bands. `unmatchedShort`: non-empty short answers that
 * match no accepted variant and were not accepted by the teacher.
 */
export type TeilPartInput = {
  part: string;
  skill: TeilSkill;
  kind: "OBJECTIVE" | "PRODUCTIVE";
  deferred: boolean;
  served: boolean;
  right: number;
  wrong: number;
  blank: number;
  units: number;
  points: number | null;
  max: number;
  criteria?: TeilCriterionScore[];
  unmatchedShort: number;
};

export type TeilResultInput = {
  purpose: TeilPurpose;
  level: TeilLevel;
  modules: TeilSkill[];
  /** A module left out counts as NOT_SAT once `ended`, else as RUNNING. */
  states: Partial<Record<TeilSkill, TeilModuleState>>;
  parts: TeilPartInput[];
  /** The teacher closed an open result (`teilCloseOf`). */
  close: "PARTIAL" | "NOT_PASSED" | null;
  /** The attempt is over: nothing more will be sat. */
  ended: boolean;
};

export type TeilSkillResult = {
  skill: TeilSkill;
  /** Counted: sat with something served. */
  sat: boolean;
  /** Counted and a part still has no points. */
  pending: boolean;
  raw: number | null;
  rawMax: number;
  score: number | null;
  weight: number;
  minimum: number;
  reached: boolean | null;
};

export type TeilReason = { code: "BELOW_TOTAL" } | { code: "BELOW_MINIMUM"; skill: TeilSkill } | { code: "NOT_SAT"; skills: TeilSkill[] };
export type TeilFeedback = "STRONG" | "ADEQUATE" | "DEVELOP" | "PRIORITY";
export type TeilEvidence = "TOO_FEW" | "PRELIMINARY" | "STRONGER";
export type TeilPartResult = TeilPartInput & { pct: number | null; feedback: TeilFeedback | null; evidence: TeilEvidence };
export type TeilShortCheck = { unmatched: number; decisive: boolean; checked: boolean };

export type TeilResult = {
  purpose: TeilPurpose;
  level: TeilLevel;
  modules: TeilSkill[];
  /** Invited modules, TEIL_MODULE_ORDER. */
  skills: TeilSkillResult[];
  /** Sum of the counted skills' scores; null while pending or with nothing counted. */
  total: number | null;
  /** Sum of the weights of the skills counted. */
  max: number;
  share: number | null;
  pending: boolean;
  outcome: "PASS" | "FAIL" | null;
  band: TeilBand | null;
  reasons: TeilReason[];
  /** An invited module was never sat and the teacher has not closed the result yet. */
  open: boolean;
  notSat: TeilSkill[];
  closedAs: "PARTIAL" | "NOT_PASSED" | null;
  /** FINAL only: the course to continue in, e.g. "B2.1". */
  recommendation: string | null;
  /** FINAL only: not passed only by skill minimums (total at 70 %): the skills to practise (Schwerpunkt). */
  focus: TeilSkill[];
  parts: TeilPartResult[];
  deferredParts: string[];
  /** Parts of a sat module that had no set at section start (plan D6). */
  missingParts: string[];
  /** Filled by P2; here { unmatched: sum, decisive: false, checked: false }. */
  shortCheck: TeilShortCheck;
};

/** JSON feedback_bands, on a part's percentage. */
export function teilFeedback(pct: number): TeilFeedback {
  if (atLeast(pct, 85)) return "STRONG";
  if (atLeast(pct, 70)) return "ADEQUATE";
  if (atLeast(pct, 50)) return "DEVELOP";
  return "PRIORITY";
}

/** JSON feedback_rule: how much a part's percentage says. Writing and speaking tasks are one sample each. */
export function teilEvidence(part: Pick<TeilPartInput, "kind" | "units">): TeilEvidence {
  if (part.kind === "PRODUCTIVE") return "PRELIMINARY";
  if (part.units < 5) return "TOO_FEW";
  if (part.units < 10) return "PRELIMINARY";
  return "STRONGER";
}

const NEXT_LEVEL: Record<TeilLevel, string> = { A1: "A2.1", A2: "B1.1", B1: "B2.1", B2: "C1.1", C1: "C2" };
const LEVEL_BELOW: Record<TeilLevel, string> = { A1: "A1.1", A2: "A1.2", B1: "A2.2", B2: "B1.2", C1: "B2.2" };

/**
 * The Abschlusstest's next course (today's bands on the total percentage): passed -> the next level's first half (C1:
 * "C2"); not passed only by skill minimums with the total at 70 % -> this level's second half; else from 59 % this
 * level's second half, from 43.75 % its first half, below that the level below's second half (A1: "A1.1").
 */
export function teilRecommendation(level: TeilLevel, outcome: "PASS" | "FAIL", share: number, focus: readonly TeilSkill[]): string {
  if (outcome === "PASS") return NEXT_LEVEL[level];
  if (focus.length > 0 && atLeast(share, TEIL_PASS_SHARE)) return `${level}.2`;
  if (atLeast(share, 0.59)) return `${level}.2`;
  if (atLeast(share, 0.4375)) return `${level}.1`;
  return LEVEL_BELOW[level];
}

const sum = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0);

export function computeTeilResult(input: TeilResultInput): TeilResult {
  const modules = TEIL_MODULE_ORDER.filter((m) => input.modules.includes(m));
  const invitedParts = input.parts.filter((p) => modules.includes(p.skill));
  const stateOf = (skill: TeilSkill): TeilModuleState => input.states[skill] ?? (input.ended ? "NOT_SAT" : "RUNNING");

  const skills: TeilSkillResult[] = modules.map((skill) => {
    const parts = invitedParts.filter((p) => p.skill === skill && !p.deferred && p.served);
    const rawMax = sum(parts.map((p) => p.max));
    const sat = stateOf(skill) === "SAT" && rawMax > 0;
    const pending = sat && parts.some((p) => p.points === null);
    const raw = sat && !pending ? sum(parts.map((p) => p.points ?? 0)) : null;
    const weight = TEIL_WEIGHTS[skill];
    const minimum = TEIL_MINIMUMS[skill];
    const score = raw === null ? null : teilWeighted(raw, rawMax, weight);
    return { skill, sat, pending, raw, rawMax, score, weight, minimum, reached: score === null ? null : atLeast(score, minimum) };
  });

  const counted = skills.filter((s) => s.sat);
  const notSat = skills.filter((s) => !s.sat && stateOf(s.skill) !== "RUNNING").map((s) => s.skill);
  const running = skills.some((s) => stateOf(s.skill) === "RUNNING");
  const pending = counted.some((s) => s.pending);
  const max = sum(counted.map((s) => s.weight));
  const total = !pending && counted.length > 0 ? sum(counted.map((s) => s.score ?? 0)) : null;
  const share = total !== null && max > 0 ? total / max : null;

  let outcome: TeilResult["outcome"] = null;
  let band: TeilBand | null = null;
  let open = false;
  const reasons: TeilReason[] = [];
  let focus: TeilSkill[] = [];

  if (input.close === "NOT_PASSED") {
    outcome = "FAIL";
    reasons.push({ code: "NOT_SAT", skills: notSat });
  } else if (running) {
    // Still being sat: nothing to decide yet.
  } else if (notSat.length > 0 && input.close !== "PARTIAL") {
    open = input.ended;
  } else if (total !== null && share !== null) {
    const below = counted.filter((s) => s.reached === false).map((s) => s.skill);
    const totalOk = atLeast(total, TEIL_PASS_SHARE * max);
    if (!totalOk) reasons.push({ code: "BELOW_TOTAL" });
    for (const skill of below) reasons.push({ code: "BELOW_MINIMUM", skill });
    outcome = reasons.length === 0 ? "PASS" : "FAIL";
    if (outcome === "PASS") band = atLeast(total, TEIL_VERY_GOOD_SHARE * max) ? "SEHR_GUT" : atLeast(total, TEIL_GOOD_SHARE * max) ? "GUT" : "BESTANDEN";
    if (outcome === "FAIL" && totalOk) focus = below;
  }

  // The next course is worked out for a decision by the rule; a result the teacher closed as not passed has none.
  const recommendation =
    input.purpose === "FINAL" && outcome !== null && share !== null && input.close !== "NOT_PASSED" ? teilRecommendation(input.level, outcome, share, focus) : null;

  const parts: TeilPartResult[] = invitedParts.map((p) => {
    const pct = !p.deferred && p.served && p.points !== null && p.max > 0 ? (p.points / p.max) * 100 : null;
    return { ...p, pct, feedback: pct === null ? null : teilFeedback(pct), evidence: teilEvidence(p) };
  });

  return {
    purpose: input.purpose,
    level: input.level,
    modules,
    skills,
    total,
    max,
    share,
    pending,
    outcome,
    band,
    reasons,
    open,
    notSat,
    closedAs: input.close,
    recommendation,
    focus: input.purpose === "FINAL" ? focus : [],
    parts,
    deferredParts: invitedParts.filter((p) => p.deferred).map((p) => p.part),
    missingParts: invitedParts.filter((p) => !p.deferred && !p.served && stateOf(p.skill) === "SAT").map((p) => p.part),
    shortCheck: { unmatched: sum(invitedParts.map((p) => p.unmatchedShort)), decisive: false, checked: false },
  };
}
