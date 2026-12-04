import type { PanelLocale } from "@/i18n/locale";
import type { ChecklistTask } from "@/lib/exam/finalize-blockers";
import type { ComputedResult } from "@/lib/exam/result";
import { teilUnmatchedAnswers } from "@/lib/exam/teil/computed";
import { SITTING_OF, TEIL_MODULE_ORDER, type ResolvedTeilConfig, type TeilPurpose } from "@/lib/exam/teil/config";
import { TEIL_MODULE_DE, teilFocusLabel, teilPartLabel } from "@/lib/exam/teil/labels";
import { TEIL_CRITERION_LABEL_DE } from "@/lib/exam/teil/rubric";
import {
  TEIL_GOOD_SHARE,
  TEIL_MINIMUMS,
  TEIL_PASS_SHARE,
  TEIL_VERY_GOOD_SHARE,
  TEIL_WEIGHTS,
  type TeilBand,
  type TeilEvidence,
  type TeilFeedback,
  type TeilResult,
  type TeilShortCheck,
} from "@/lib/exam/teil/scoring";
import { TEIL_SECTION, type TeilLevel, type TeilSkill } from "@/lib/exam/teil/types";
import type { ItemAnswer, ItemSnapshot, Section } from "@/lib/exam/types";
import { teilPointsText, teilScoreText } from "./numbers";

/*
 * The Teil result screen as data (plan 2026-12-04, P4.1): the decision line, one row per module with raw points, the
 * weighted score, the minimum and whether it was reached, the total, the band, the open / pending / closed states,
 * the next course for an Abschlusstest, and one row per part with its diagnostic. Pure, so the page holds no rule
 * of its own and the tests read exactly what the teacher reads. Every number is floored to one decimal (D8).
 */

/** The module's German name in every panel language, like the official part names ("Lesen 2"). */
export const teilModuleName = (skill: TeilSkill): string => TEIL_MODULE_DE[skill];
export const teilModuleNames = (skills: readonly TeilSkill[]): string => skills.map(teilModuleName).join(", ");

export type TeilHeadline = "PASS" | "FAIL" | "OPEN" | "PENDING" | "RUNNING" | "SITTING2";

export type TeilSkillState = "SCORED" | "PENDING" | "NOT_SAT" | "RUNNING";

export type TeilSkillRow = {
  skill: TeilSkill;
  section: Section;
  name: string;
  state: TeilSkillState;
  /** Raw points and their maximum (served parts only), e.g. "20" / "30". */
  raw: string | null;
  rawMax: string;
  /** The weighted score with one decimal, e.g. "26,6"; null until scored. */
  score: string | null;
  weight: number;
  minimum: number;
  reached: boolean | null;
};

export type TeilPartState = "SCORED" | "PENDING" | "MISSING" | "NOT_SAT" | "RUNNING";

export type TeilPartRow = {
  part: string;
  label: string;
  skill: TeilSkill;
  /** What the part measures, in the panel's language. */
  focus: string;
  kind: "OBJECTIVE" | "PRODUCTIVE";
  state: TeilPartState;
  right: number;
  wrong: number;
  blank: number;
  units: number;
  points: string | null;
  max: string;
  pct: string | null;
  feedback: TeilFeedback | null;
  evidence: TeilEvidence;
  /** Productive parts: each criterion's band and points. */
  criteria: Array<{ id: string; label: string; band: number | null; points: string | null; max: string }>;
};

export type TeilReasonRow =
  | { code: "BELOW_TOTAL"; total: string; need: string }
  | { code: "BELOW_MINIMUM"; skill: TeilSkill; module: string; score: string; minimum: number }
  | { code: "NOT_SAT"; modules: string };

export type TeilResultView = {
  purpose: TeilPurpose | null;
  level: TeilLevel | null;
  modules: TeilSkill[];
  headline: TeilHeadline;
  /** The `teilPanel.head*` key of the decision line. */
  headlineKey: `head${"PASS_SEHR_GUT" | "PASS_GUT" | "PASS_BESTANDEN" | "FAIL" | "OPEN" | "PENDING" | "RUNNING" | "SITTING2"}`;
  /** The decision is frozen (the teacher finalized). */
  final: boolean;
  band: TeilBand | null;
  total: string | null;
  /** The maximum of the counted modules (200 with all five). */
  max: number;
  pct: string | null;
  /** The cut scores on the counted maximum: 70 %, 80 %, 90 %; null with nothing counted. */
  thresholds: { pass: string; good: string; veryGood: string } | null;
  skills: TeilSkillRow[];
  reasons: TeilReasonRow[];
  open: boolean;
  notSat: TeilSkill[];
  closedAs: "PARTIAL" | "NOT_PASSED" | null;
  /** Counted modules of a result closed as partial. */
  counted: TeilSkill[];
  recommendation: string | null;
  focus: TeilSkill[];
  parts: TeilPartRow[];
  /** Part labels not part of this exam (dialogue until step 6). */
  omittedParts: string[];
  /** Part labels with no set at section start (plan D6). */
  missingParts: string[];
  shortCheck: TeilShortCheck;
};

const panelLang = (locale: PanelLocale): "de" | "en" | "tr" => locale;

function skillState(teil: TeilResult, skill: TeilResult["skills"][number]): TeilSkillState {
  if (skill.sat) return skill.pending ? "PENDING" : "SCORED";
  return teil.notSat.includes(skill.skill) ? "NOT_SAT" : "RUNNING";
}

function headlineOf(input: { outcome: "PASS" | "FAIL" | null; teil: TeilResult | null; skills: TeilSkillRow[]; sitting2Awaited: boolean }): TeilHeadline {
  if (input.outcome) return input.outcome;
  if (input.teil?.open) return "OPEN";
  if (!input.teil || input.skills.some((s) => s.state === "RUNNING")) return input.sitting2Awaited ? "SITTING2" : "RUNNING";
  return "PENDING";
}

/**
 * The Teil result for the teacher's screen. `finalOutcome` (the frozen PASS / FAIL) wins once `final`; the band, the
 * next course and the reasons were worked out for the computed outcome and are shown only while the two agree.
 * Without a computed Teil result yet, `config` gives the module rows (all still running).
 */
export function teilResultView(input: {
  computed: ComputedResult | null;
  final: boolean;
  finalOutcome: string | null;
  locale: PanelLocale;
  config?: ResolvedTeilConfig | null;
  /** A two-sitting exam whose first sitting is done and whose second has not started. */
  sitting2Awaited?: boolean;
}): TeilResultView {
  const { locale } = input;
  const teil = input.computed?.teil ?? null;
  const frozen = input.final && (input.finalOutcome === "PASS" || input.finalOutcome === "FAIL") ? input.finalOutcome : null;
  const outcome = frozen ?? teil?.outcome ?? null;
  const agrees = !!teil && outcome !== null && outcome === teil.outcome;
  const level = teil?.level ?? input.config?.level ?? null;
  const modules = teil?.modules ?? (input.config ? TEIL_MODULE_ORDER.filter((m) => input.config!.modules.includes(m)) : []);

  const skills: TeilSkillRow[] = teil
    ? teil.skills.map((s) => {
        const state = skillState(teil, s);
        return {
          skill: s.skill,
          section: TEIL_SECTION[s.skill],
          name: teilModuleName(s.skill),
          state,
          raw: s.raw === null ? null : teilPointsText(s.raw, locale),
          rawMax: teilPointsText(s.rawMax, locale),
          score: s.score === null ? null : teilScoreText(s.score, locale),
          weight: s.weight,
          minimum: s.minimum,
          reached: s.reached,
        };
      })
    : modules.map((skill) => ({
        skill,
        section: TEIL_SECTION[skill],
        name: teilModuleName(skill),
        state: "RUNNING" as const,
        raw: null,
        rawMax: teilPointsText(
          (input.config?.parts ?? []).filter((p) => p.skill === skill && !p.deferred).reduce((sum, p) => sum + p.rawMax, 0),
          locale,
        ),
        score: null,
        weight: TEIL_WEIGHTS[skill],
        minimum: TEIL_MINIMUMS[skill],
        reached: null,
      }));

  const headline = headlineOf({ outcome, teil, skills, sitting2Awaited: !!input.sitting2Awaited });
  const band = outcome === "PASS" && agrees ? (teil?.band ?? null) : null;
  const headlineKey: TeilResultView["headlineKey"] = headline === "PASS" ? `headPASS_${band ?? "BESTANDEN"}` : `head${headline}`;
  const max = teil?.max ?? 0;

  const reasons: TeilReasonRow[] =
    teil && agrees && outcome === "FAIL"
      ? teil.reasons.map((r): TeilReasonRow => {
          if (r.code === "BELOW_TOTAL") return { code: "BELOW_TOTAL", total: teilScoreText(teil.total ?? 0, locale), need: teilPointsText(TEIL_PASS_SHARE * teil.max, locale) };
          if (r.code === "BELOW_MINIMUM") {
            const s = teil.skills.find((x) => x.skill === r.skill);
            return { code: "BELOW_MINIMUM", skill: r.skill, module: teilModuleName(r.skill), score: teilScoreText(s?.score ?? 0, locale), minimum: TEIL_MINIMUMS[r.skill] };
          }
          return { code: "NOT_SAT", modules: teilModuleNames(r.skills) };
        })
      : [];

  const stateOfSkill = (skill: TeilSkill): TeilSkillState => skills.find((s) => s.skill === skill)?.state ?? "RUNNING";
  const parts: TeilPartRow[] = (teil?.parts ?? [])
    .filter((p) => !p.deferred)
    .map((p) => {
      const moduleState = stateOfSkill(p.skill);
      const state: TeilPartState = !p.served
        ? moduleState === "NOT_SAT"
          ? "NOT_SAT"
          : moduleState === "RUNNING"
            ? "RUNNING"
            : "MISSING"
        : p.points === null
          ? "PENDING"
          : "SCORED";
      return {
        part: p.part,
        label: teilPartLabel(p.part),
        skill: p.skill,
        focus: level ? teilFocusLabel(level, p.part, panelLang(locale)) : teilPartLabel(p.part),
        kind: p.kind,
        state,
        right: p.right,
        wrong: p.wrong,
        blank: p.blank,
        units: p.units,
        points: p.points === null ? null : teilPointsText(p.points, locale),
        max: teilPointsText(p.max, locale),
        pct: p.pct === null ? null : teilScoreText(p.pct, locale),
        feedback: p.feedback,
        evidence: p.evidence,
        criteria: (p.criteria ?? []).map((c) => ({
          id: c.id,
          label: TEIL_CRITERION_LABEL_DE[c.id] ?? c.id,
          band: c.band,
          points: c.points === null ? null : teilPointsText(c.points, locale),
          max: teilPointsText(c.max, locale),
        })),
      };
    });

  return {
    purpose: teil?.purpose ?? input.config?.purpose ?? null,
    level,
    modules: [...modules],
    headline,
    headlineKey,
    final: frozen !== null,
    band,
    total: teil && teil.total !== null ? teilScoreText(teil.total, locale) : null,
    max,
    pct: teil && teil.share !== null ? teilScoreText(teil.share * 100, locale) : null,
    thresholds:
      max > 0
        ? {
            pass: teilPointsText(TEIL_PASS_SHARE * max, locale),
            good: teilPointsText(TEIL_GOOD_SHARE * max, locale),
            veryGood: teilPointsText(TEIL_VERY_GOOD_SHARE * max, locale),
          }
        : null,
    skills,
    reasons,
    open: !!teil?.open,
    notSat: [...(teil?.notSat ?? [])],
    closedAs: teil?.closedAs ?? null,
    counted: teil?.closedAs === "PARTIAL" ? teil.skills.filter((s) => s.sat).map((s) => s.skill) : [],
    recommendation: agrees ? (teil?.recommendation ?? null) : null,
    focus: agrees ? [...(teil?.focus ?? [])] : [],
    parts,
    omittedParts: (teil?.deferredParts ?? input.config?.parts.filter((p) => p.deferred).map((p) => p.id) ?? []).map(teilPartLabel),
    missingParts: (teil?.missingParts ?? []).map(teilPartLabel),
    shortCheck: teil?.shortCheck ?? { unmatched: 0, decisive: false, checked: false },
  };
}

// ---------------------------------------------------------------------------
// Sittings, tasks, short answers, history
// ---------------------------------------------------------------------------

type RunLike = { section: string; startedAt: Date | null; submittedAt: Date | null; completion?: string | null };

/** A run counts as handed in once submitted; a module skipped for want of sets is handed in too. */
const handedIn = (run: RunLike | undefined): boolean => !!run && (!!run.submittedAt || run.completion === "SKIPPED");

/**
 * Where a Teil attempt stands between its sittings. `awaiting`: a two-sitting exam, still open, every sitting-1
 * module handed in and no sitting-2 module started; `waiting` lists those sitting-2 modules. `running`: a module's
 * clock is going now (the teacher may not end the attempt then).
 */
export function teilSittingState(input: { teil: ResolvedTeilConfig; runs: readonly RunLike[]; ended: boolean }): {
  awaiting: boolean;
  waiting: TeilSkill[];
  running: boolean;
} {
  const runOf = (skill: TeilSkill) => input.runs.find((r) => r.section === TEIL_SECTION[skill]);
  const running = input.runs.some((r) => !!r.startedAt && !r.submittedAt && r.completion !== "SKIPPED");
  const modules = TEIL_MODULE_ORDER.filter((m) => input.teil.modules.includes(m));
  const first = modules.filter((m) => SITTING_OF[m] === 1);
  const second = modules.filter((m) => SITTING_OF[m] === 2);
  const awaiting =
    !input.ended &&
    input.teil.sittings === 2 &&
    first.length > 0 &&
    second.length > 0 &&
    first.every((m) => handedIn(runOf(m))) &&
    second.every((m) => !runOf(m)?.startedAt && !handedIn(runOf(m)));
  return { awaiting, waiting: awaiting ? second : [], running };
}

type GradingLike = { id: string; itemResponseId: string; status: ChecklistTask["status"]; teilBands?: { bands: Record<string, number> } | null };

/** A Teil task is decided once a teacher confirmed or changed it and its bands are stored. */
export const isTeilTaskDecided = (g: Pick<GradingLike, "status" | "teilBands">): boolean =>
  (g.status === "CONFIRMED" || g.status === "OVERRIDDEN") && !!g.teilBands;

/** The graded tasks of each writing or speaking section, for `finalizeChecklist`. */
export function teilChecklistTasks(
  sections: readonly string[],
  responses: ReadonlyArray<{ id: string; sectionRunId: string }>,
  runs: ReadonlyArray<{ id: string; section: string }>,
  gradings: readonly GradingLike[],
): Partial<Record<string, ChecklistTask[]>> {
  const out: Partial<Record<string, ChecklistTask[]>> = {};
  for (const section of sections) {
    if (section !== "WRITING" && section !== "SPEAKING") continue;
    const run = runs.find((r) => r.section === section);
    const rs = run ? responses.filter((r) => r.sectionRunId === run.id) : [];
    out[section] = rs.flatMap((r) => {
      const g = gradings.find((x) => x.itemResponseId === r.id);
      return g ? [{ id: r.id, status: g.status, decided: isTeilTaskDecided(g) }] : [];
    });
  }
  return out;
}

/** One listed answer: a short answer as a whole (`gapId` null) or one typed field of a form or gap text. */
export type TeilShortAnswer = { responseId: string; gapId: string | null; part: string; label: string; text: string; sequence: number };

/**
 * The typed answers the teacher should look at (plan D11): every answer of a Teil item that matches none of the key's
 * accepted spellings and that no teacher accepted yet, a short answer whole or a form's field one by one. The very
 * list P2 counts (`teilUnmatchedAnswers`, the result's `shortCheck.unmatched`), so the blocker's number and the list
 * on screen never disagree. "Accept as correct" (the existing action, per field for a form) or "checked" clears them.
 */
export function unmatchedShortAnswers(
  responses: ReadonlyArray<{ id: string; sequence: number; answer: ItemAnswer | null; score: number | null; itemSnapshot: ItemSnapshot; notReached?: boolean }>,
  acceptances: Readonly<Record<string, { gapIds: string[] } | undefined>>,
): TeilShortAnswer[] {
  return responses
    .flatMap((r) => {
      const part = r.itemSnapshot.teil?.part;
      if (!part) return [];
      return teilUnmatchedAnswers({ ...r, notReached: r.notReached ?? false }, acceptances[r.id]).map((u) => ({
        responseId: r.id,
        gapId: u.gapId,
        part,
        label: teilPartLabel(part),
        text: u.given,
        sequence: r.sequence,
      }));
    })
    .sort((a, b) => a.sequence - b.sequence);
}

export type TeilHistoryEntry =
  | { kind: "bands"; at: Date; who: string | null; part: string; from: number | null; to: number | null; reason: string }
  | { kind: "close"; at: Date; who: string | null; as: "PARTIAL" | "NOT_PASSED"; reason: string }
  | { kind: "shorts"; at: Date; who: string | null }
  | { kind: "other"; at: Date; who: string | null; text: string };

type GradingRevision = { gradingId: string; at: Date; changedBy: string | null; before: Record<string, unknown> | null; after: Record<string, unknown>; reason: string };
type ResultRevision = { at: Date; changedBy: string | null; field: string; before: unknown; after: unknown; reason: string | null };

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** Revision fields written by the Teil actions (teil-actions.ts). */
export const TEIL_CLOSE_FIELD = "teil_close";
export const TEIL_SHORTS_FIELD = "teil_shorts_checked";

/**
 * The "history" list of a Teil result, newest first: band decisions per task (points before and after), the closing
 * of an open result, the short-answer check, and the other result steps (finalize, release).
 */
export function teilHistory(
  gradingRevs: readonly GradingRevision[],
  resultRevs: readonly ResultRevision[],
  partOfGrading: (gradingId: string) => string | null,
): TeilHistoryEntry[] {
  const fromGradings = gradingRevs.map(
    (r): TeilHistoryEntry => ({
      kind: "bands",
      at: r.at,
      who: r.changedBy,
      part: partOfGrading(r.gradingId) ?? "",
      from: num(r.before?.points),
      to: num(r.after.points),
      reason: r.reason,
    }),
  );
  const fromResult = resultRevs.map((r): TeilHistoryEntry => {
    if (r.field === TEIL_CLOSE_FIELD && (r.after === "PARTIAL" || r.after === "NOT_PASSED")) return { kind: "close", at: r.at, who: r.changedBy, as: r.after, reason: r.reason ?? "" };
    if (r.field === TEIL_SHORTS_FIELD) return { kind: "shorts", at: r.at, who: r.changedBy };
    return { kind: "other", at: r.at, who: r.changedBy, text: `${r.field}: ${r.after ?? ""}${r.reason ? ` (${r.reason})` : ""}` };
  });
  return [...fromGradings, ...fromResult].sort((a, b) => b.at.getTime() - a.at.getTime());
}
