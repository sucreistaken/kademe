import { displayScore, type TeilBand, type TeilResult } from "./scoring";
import type { TeilSkill } from "./types";

/*
 * A released Teil result as the student gets it (plan 2026-12-04, F5). Pure and safe for client code. No question, no
 * key, no raw tally; numbers floored to one decimal (`displayScore`). The field names avoid the ones `candidateSafe`
 * strips from a student body (`score`, `weights`, ...): a skill's value is `points`.
 */

export type StudentTeilResult = {
  outcome: "PASS" | "FAIL";
  band: TeilBand | null;
  /** The teacher closed the result as a partial exam: only the sat modules count. */
  partial: boolean;
  /** Counted modules in module order; empty when the exam shows the overall result only. */
  skills: Array<{ skill: TeilSkill; points: number; max: number; minimum: number; reached: boolean }>;
  total: number;
  max: number;
  /** FINAL only: the course to continue in. */
  recommendation: string | null;
  /** FINAL only: skills to practise (Schwerpunkt). */
  focus: TeilSkill[];
  /** Part ids (render with `teilPartLabel`) whose diagnostic says DEVELOP or PRIORITY on enough evidence. */
  weakParts: string[];
  /** Part ids not part of this exam yet (dialogue until step 6). */
  omittedParts: string[];
};

/**
 * `computed.teil` of a finished result, shaped for the student, or null: without a result, while it is pending or open,
 * or when the exam shows nothing (visibility NONE). `finalOutcome` (the frozen PASS / FAIL) wins over the computed one;
 * band, recommendation and focus were worked out for the computed outcome and are left out when the two differ.
 * OVERALL shows the decision and the total only: no skill rows and no part diagnostics.
 */
export function studentTeilResult(
  teil: TeilResult | null | undefined,
  finalOutcome: string | null | undefined,
  visibility: "NONE" | "OVERALL" | "FULL",
): StudentTeilResult | null {
  if (!teil || visibility === "NONE" || teil.pending || teil.open) return null;
  const outcome = finalOutcome === "PASS" || finalOutcome === "FAIL" ? finalOutcome : teil.outcome;
  if (outcome !== "PASS" && outcome !== "FAIL") return null;
  const agrees = outcome === teil.outcome;
  const full = visibility === "FULL";
  return {
    outcome,
    band: agrees && outcome === "PASS" ? teil.band : null,
    partial: teil.closedAs === "PARTIAL",
    skills: full
      ? teil.skills
          .filter((s) => s.sat && s.score !== null)
          .map((s) => ({ skill: s.skill, points: displayScore(s.score!), max: s.weight, minimum: s.minimum, reached: s.reached === true }))
      : [],
    total: displayScore(teil.total ?? 0),
    max: teil.max,
    recommendation: agrees ? teil.recommendation : null,
    focus: agrees ? [...teil.focus] : [],
    weakParts: full ? teil.parts.filter((p) => (p.feedback === "PRIORITY" || p.feedback === "DEVELOP") && p.evidence !== "TOO_FEW").map((p) => p.part) : [],
    omittedParts: [...teil.deferredParts],
  };
}
