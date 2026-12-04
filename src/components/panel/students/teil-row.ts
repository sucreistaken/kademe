import { teilScoreText } from "@/components/panel/teil/numbers";
import type { managerT } from "@/i18n/manager";
import { TEIL_MODULE_ORDER, resolvedTeil, type TeilConfig, type TeilPurpose } from "@/lib/exam/teil/config";
import { TEIL_MODULE_DE } from "@/lib/exam/teil/labels";
import { displayScore, TEIL_WEIGHTS, type TeilBand } from "@/lib/exam/teil/scoring";
import type { TeilLevel, TeilSkill } from "@/lib/exam/teil/types";
import type { ComputedResult } from "@/lib/exam/result";
import type { ExamMode } from "@/lib/exam/types";

/**
 * What the student list shows for a Teil exam instead of a CEFR level (plan 2026-12-04, P4.5): the level and modules
 * sat, and once the result can say, the outcome and the points out of the counted maximum ("Bestanden", 145.6 of
 * 200). Pure, so the list, its search, Today and the CSV agree. The points are floored to one decimal here
 * (`displayScore`), so no reader of a row ever gets an unrounded score; the decision is the engine's, made before.
 */
export type StudentTeil = {
  purpose: TeilPurpose;
  level: TeilLevel;
  modules: TeilSkill[];
  /** The total once every counted module is scored, floored to one decimal; null while pending or before any result. */
  total: number | null;
  /** The counted maximum (200 with all five modules); before a result, the invited modules' weights. */
  max: number;
  outcome: "PASS" | "FAIL" | null;
  band: TeilBand | null;
  /** Invited modules were never sat and the teacher has not closed the result. */
  open: boolean;
  /** The outcome is the frozen one (the teacher finalized). */
  final: boolean;
  /** Each invited module's weighted score, floored to one decimal; null until it is scored. */
  skills: Partial<Record<TeilSkill, number | null>>;
  /** An Abschlusstest's next course ("B2.1"), once the result can say. */
  recommendation: string | null;
};

export function studentTeilOf(input: {
  /** `blueprintSnapshot` of the invitation. */
  config: { teil?: TeilConfig | null } | null | undefined;
  computed: ComputedResult | null | undefined;
  /** `exam_results.final_outcome` once finalized. */
  finalOutcome: string | null | undefined;
  final: boolean;
}): StudentTeil | null {
  const teil = resolvedTeil(input.config);
  if (!teil) return null;
  const result = input.computed?.teil ?? null;
  const modules = TEIL_MODULE_ORDER.filter((m) => teil.modules.includes(m));
  // The frozen outcome wins once the result is final; the band was worked out for the computed outcome only.
  const frozen = input.final && (input.finalOutcome === "PASS" || input.finalOutcome === "FAIL") ? input.finalOutcome : null;
  const outcome = frozen ?? result?.outcome ?? null;
  return {
    purpose: teil.purpose,
    level: teil.level,
    modules,
    total: result && result.total !== null ? displayScore(result.total) : null,
    max: result && result.max > 0 ? result.max : modules.reduce((sum, m) => sum + TEIL_WEIGHTS[m], 0),
    outcome,
    band: outcome === "PASS" && result?.outcome === "PASS" ? result.band : null,
    open: !!result?.open,
    final: input.final,
    skills: Object.fromEntries((result?.skills ?? []).map((s) => [s.skill, s.score === null ? null : displayScore(s.score)])),
    recommendation: outcome !== null && outcome === result?.outcome ? result.recommendation : null,
  };
}

/**
 * A Teil row's result as one short text, for Today and the CSV: "Open" while modules were not sat, else the outcome
 * with its points floored to one decimal ("Bestanden 145,6/200"), or "" before anything is decided.
 */
export function teilResultText(teil: StudentTeil, t: ReturnType<typeof managerT>, locale: string): string {
  if (teil.open) return t("teilPanel.cellOpen");
  if (!teil.outcome) return "";
  return `${t(`courseStudents.outcome${teil.outcome}`)}${teil.total !== null ? ` ${teilScoreText(teil.total, locale)}/${teil.max}` : ""}`;
}

/**
 * The exam's kind under its name on the list and on Today. A Teil Abschlusstest is stored as a COURSE_TEST, but it is
 * not the course test that label names (the student reads "Abschlusstest B2"): it reads as the Teil exam. Every other
 * exam keeps its mode's label, a Teil verification included (it is a level verification).
 */
export function examModeLabel(mode: ExamMode, teil: Pick<StudentTeil, "purpose"> | null | undefined, t: ReturnType<typeof managerT>): string {
  return teil?.purpose === "FINAL" ? t("mode.TEIL_FINAL") : t(`mode.${mode}`);
}

/** What the list's search also looks through for a Teil exam, so "B2" or "Hören" finds it: "B2 Lesen Sprachbausteine Hören". */
export function teilSearchText(teil: StudentTeil | null | undefined): string {
  return teil ? `${teil.level} ${teil.modules.map((m) => TEIL_MODULE_DE[m]).join(" ")}` : "";
}
