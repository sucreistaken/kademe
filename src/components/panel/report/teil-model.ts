import type { OverrideEntry } from "@/lib/exam/course/decisions";
import type { TeilPurpose } from "@/lib/exam/teil/config";
import { teilFocusLabel, teilPartLabel, TEIL_MODULE_DE } from "@/lib/exam/teil/labels";
import { teilCloseOf } from "@/lib/exam/teil/overrides";
import { displayScore, type TeilBand, type TeilEvidence, type TeilFeedback, type TeilResult } from "@/lib/exam/teil/scoring";
import type { TeilLevel, TeilSkill } from "@/lib/exam/teil/types";
import { reportAllowed, verificationCode } from "./model";

/**
 * The printed teacher copy of a Teil exam, as data (plan 2026-12-04, P5.1). Pure: the page loads the rows, this decides
 * what the sheet may print. German only like every teacher copy.
 *
 * Nothing is recomputed. Points, total, outcome, band, recommendation and the part diagnostics are `computed.teil` as the
 * engine stored it; the frozen `final_outcome` wins over the computed one (D16: a signed result never drifts), and the
 * band, recommendation and focus, worked out for the computed outcome, are left out when the two differ. Every number is
 * floored to one decimal (`displayScore`) and written with a decimal comma, so a shown value never reaches a threshold
 * the decision missed (139.96 prints "139,9", never "140,0"). The exam's own name is not printed (a school may have
 * typed it in another language): the sheet names the exam from its purpose and level.
 */

export type TeilReportInput = {
  /** `exam_results.status`: the sheet exists for a FINAL result only. */
  status: string | null | undefined;
  schoolName: string;
  studentName: string;
  examDate: Date | null;
  teacherName: string | null;
  finalizedAt: Date | null;
  attemptId: string;
  /** `exam_results.computed.teil`. */
  teil: TeilResult | null | undefined;
  /** `exam_results.final_outcome`, frozen when the teacher finalized. */
  finalOutcome: string | null | undefined;
  /** `exam_results.skill_overrides`: the teacher's closing of an open result (reason) is read from there. */
  skillOverrides?: Record<string, OverrideEntry> | null;
};

/** One printed number: a score on the weighted scale or a percentage, one decimal, decimal comma. */
export function teilNumber(n: number): string {
  return displayScore(n).toFixed(1).replace(".", ",");
}

/** A raw point count: whole numbers stay whole, a productive half or quarter point gets its decimal. */
export function teilRaw(n: number): string {
  return Number.isInteger(n) ? String(n) : teilNumber(n);
}

export type TeilSheetSkill = {
  skill: TeilSkill;
  name: string;
  sat: boolean;
  /** "20 / 30"-style pieces; null while the module was not sat. */
  raw: string | null;
  rawMax: string;
  points: string | null;
  weight: string;
  minimum: string;
  reached: boolean | null;
};

export type TeilSheetReason = { code: "BELOW_TOTAL" } | { code: "BELOW_MINIMUM"; skill: string } | { code: "NOT_SAT"; skills: string[] };

export type TeilSheetPart = {
  part: string;
  label: string;
  focus: string;
  /** "right / units" for an objective part, null for a productive one. */
  tasks: string | null;
  points: string;
  max: string;
  pct: string | null;
  feedback: TeilFeedback | null;
  evidence: TeilEvidence;
};

export type TeilReportModel = {
  header: {
    schoolName: string;
    studentName: string;
    purpose: TeilPurpose;
    level: TeilLevel;
    /** German module names in module order. */
    modules: string[];
    examDate: Date | null;
    teacherName: string | null;
  };
  skills: TeilSheetSkill[];
  total: { points: string; max: string; pct: string | null };
  evaluation: {
    outcome: "PASS" | "FAIL";
    band: TeilBand | null;
    /** German names of the modules that count when the teacher closed the result as a partial exam; null otherwise. */
    partialModules: string[] | null;
    /** The teacher closed an open result (as and why); null when nothing was open. */
    closed: { as: "PARTIAL" | "NOT_PASSED"; reason: string } | null;
    recommendation: string | null;
    /** German names of the skills to practise (Schwerpunkt). */
    focus: string[];
    reasons: TeilSheetReason[];
  };
  parts: TeilSheetPart[];
  /** German part labels left out of this exam (dialogue parts until step 6) and parts whose set was missing. */
  omittedParts: string[];
  missingParts: string[];
  finalizedAt: Date | null;
  verificationCode: string;
};

const names = (skills: readonly TeilSkill[]): string[] => skills.map((s) => TEIL_MODULE_DE[s]);

export function buildTeilReport(input: TeilReportInput, secret: string): { ok: true; model: TeilReportModel } | { ok: false } {
  const teil = input.teil;
  if (!reportAllowed(input.status) || !teil || teil.pending || teil.open) return { ok: false };
  const outcome = input.finalOutcome === "PASS" || input.finalOutcome === "FAIL" ? input.finalOutcome : teil.outcome;
  if (outcome !== "PASS" && outcome !== "FAIL") return { ok: false };
  const agrees = outcome === teil.outcome;

  const skills: TeilSheetSkill[] = teil.skills.map((s) => {
    const counted = s.sat && s.score !== null && s.raw !== null;
    return {
      skill: s.skill,
      name: TEIL_MODULE_DE[s.skill],
      sat: counted,
      raw: counted ? teilRaw(s.raw!) : null,
      rawMax: teilRaw(s.rawMax),
      points: counted ? teilNumber(s.score!) : null,
      weight: String(s.weight),
      minimum: String(s.minimum),
      reached: counted ? s.reached === true : null,
    };
  });

  const closedBy = teilCloseOf(input.skillOverrides);
  const closed = teil.closedAs ? { as: teil.closedAs, reason: closedBy?.as === teil.closedAs ? closedBy.reason : "" } : null;

  const reasons: TeilSheetReason[] = agrees && outcome === "FAIL"
    ? teil.reasons.map((r): TeilSheetReason => {
        if (r.code === "BELOW_MINIMUM") return { code: "BELOW_MINIMUM", skill: TEIL_MODULE_DE[r.skill] };
        if (r.code === "NOT_SAT") return { code: "NOT_SAT", skills: names(r.skills) };
        return { code: "BELOW_TOTAL" };
      })
    : [];

  const parts: TeilSheetPart[] = teil.parts
    .filter((p) => p.served && !p.deferred && p.points !== null)
    .map((p) => ({
      part: p.part,
      label: teilPartLabel(p.part),
      focus: teilFocusLabel(teil.level, p.part, "de"),
      tasks: p.kind === "OBJECTIVE" ? `${p.right} / ${p.units}` : null,
      points: teilRaw(p.points!),
      max: teilRaw(p.max),
      pct: p.pct === null ? null : teilNumber(p.pct),
      feedback: p.feedback,
      evidence: p.evidence,
    }));

  return {
    ok: true,
    model: {
      header: {
        schoolName: input.schoolName,
        studentName: input.studentName,
        purpose: teil.purpose,
        level: teil.level,
        modules: names(teil.modules),
        examDate: input.examDate,
        teacherName: input.teacherName,
      },
      skills,
      total: { points: teilNumber(teil.total ?? 0), max: String(teil.max), pct: teil.share === null ? null : teilNumber(teil.share * 100) },
      evaluation: {
        outcome,
        band: agrees && outcome === "PASS" ? teil.band : null,
        partialModules: teil.closedAs === "PARTIAL" ? names(teil.skills.filter((s) => s.sat).map((s) => s.skill)) : null,
        closed,
        recommendation: agrees && teil.purpose === "FINAL" ? teil.recommendation : null,
        focus: agrees && teil.purpose === "FINAL" ? names(teil.focus) : [],
        reasons,
      },
      parts,
      omittedParts: teil.deferredParts.map(teilPartLabel),
      missingParts: teil.missingParts.map(teilPartLabel),
      finalizedAt: input.finalizedAt,
      verificationCode: verificationCode(input.attemptId, secret),
    },
  };
}
