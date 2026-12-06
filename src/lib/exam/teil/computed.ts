import { itemTally } from "../answer-tally";
import type { CourseResponseView, CourseRunView } from "../course/computed";
import type { OverrideEntry } from "../course/decisions";
import { hasAnswer } from "../item-scoring";
import type { ComputedResult, SkillResult } from "../result";
import { canAcceptAsCorrect, canAcceptGap, reviewRows } from "../review-rows";
import type { Section } from "../types";
import type { ResolvedTeilConfig, TeilFrozenPart } from "./config";
import { teilUnits } from "./format";
import { teilCloseOf, teilShortsCheckedOf } from "./overrides";
import { bandPoints, isTeilProductiveScoring, resolveTeilTask, taskPoints, TEIL_RUBRIC_CRITERIA, type TeilGradingView, type TeilProductiveScoring } from "./rubric";
import { computeTeilResult, type TeilCriterionScore, type TeilModuleState, type TeilPartInput, type TeilResult, type TeilResultInput } from "./scoring";
import { TEIL_SECTION, type TeilSkill } from "./types";

/*
 * A Teil exam's `ComputedResult` from the rows the database holds (plan 2026-12-04, P2.1). Pure, so
 * `recomputeResult` only reads rows and writes the answer, and every rule about what counts is testable without a
 * database. The 200-point rule itself is `computeTeilResult` (scoring.ts); this file turns rows into its per-part
 * tallies.
 *
 * - A part's rows are the served responses whose snapshot carries that part (`itemSnapshot.teil.part`).
 * - Objective parts (the A1 form included): right / wrong / blank per unit, a teacher's acceptance counts as right,
 *   a not reached item is blank; points = right x the part's points per unit, maximum = served units x the same
 *   (plan D7: ratios use the served units). A partner's units (the unserved half of a split official task served
 *   with its drawn half, partner.ts) count like the others, but never lift the part above its template maximum
 *   (`countedUnits`).
 * - Productive parts: the task's bands (the teacher's where set, else the proposal's) through the part's criterion
 *   maxima; no band, no points (pending), so a failed AI call or upload is never a zero.
 * - A module is SAT once its run was handed in, NOT_SAT when the system skipped it or the attempt ended without it,
 *   RUNNING otherwise.
 */

export type TeilResponseView = CourseResponseView & { notReached: boolean };
export type TeilGradingRow = TeilGradingView & { itemResponseId: string };

export type TeilComputedInput = {
  teil: ResolvedTeilConfig;
  runs: readonly CourseRunView[];
  responses: readonly TeilResponseView[];
  gradings: readonly TeilGradingRow[];
  /** Teacher acceptances by response id (`gapIds` empty: the whole short answer). */
  acceptances: Readonly<Record<string, { gapIds: string[] }>>;
  /** `exam_results.skill_overrides`: the teacher's close and "short answers checked" decisions. */
  skillOverrides: Record<string, OverrideEntry> | null;
  /** The attempt is over (completed or terminated): nothing more will be sat. */
  ended: boolean;
};

/** A typed answer the key does not take and the teacher has not accepted: one listed short answer (plan D11). */
export type TeilUnmatchedAnswer = { gapId: string | null; given: string };

/**
 * The typed answers of one response that match no accepted spelling and were not accepted: a short answer as a whole
 * (`gapId` null), or a typed gap of a form. Exactly the answers the teacher's "accept as correct" offers
 * (`canAcceptAsCorrect`, `canAcceptGap`), so the list on screen and the count here never disagree. A not reached item
 * has none.
 */
export function teilUnmatchedAnswers(
  r: Pick<TeilResponseView, "itemSnapshot" | "answer" | "score" | "notReached">,
  acceptance: { gapIds: string[] } | undefined,
): TeilUnmatchedAnswer[] {
  if (r.notReached) return [];
  const s = r.itemSnapshot;
  if (s.type === "SHORT_TEXT") {
    const wholeAccepted = !!acceptance && acceptance.gapIds.length === 0;
    return canAcceptAsCorrect(r) && !wholeAccepted ? [{ gapId: null, given: (r.answer?.text ?? "").trim() }] : [];
  }
  if (s.type !== "GAP_FILL" || s.key.kind !== "GAP") return [];
  const accepted = acceptance?.gapIds ?? [];
  return Object.keys(s.key.answers)
    .filter((gapId) => canAcceptGap(s, r.answer, gapId, accepted))
    .map((gapId) => ({ gapId, given: (r.answer?.gaps?.[gapId] ?? "").trim() }));
}

type UnitMarks = { right: number; wrong: number; blank: number; unmatched: number };

/** One objective response unit by unit: the same marks as the teacher's item table (`reviewRows`, `itemTally`). */
function unitMarks(r: TeilResponseView, acceptance: { gapIds: string[] } | undefined): UnitMarks {
  const s = r.itemSnapshot;
  // Never reached: every unit is blank, whatever a draft might hold.
  if (r.notReached) return { right: 0, wrong: 0, blank: teilUnits(s), unmatched: 0 };
  const unmatched = teilUnmatchedAnswers(r, acceptance).length;
  const rows = reviewRows(s, r.answer, acceptance?.gapIds ?? []);
  if (rows) {
    const right = rows.rows.filter((x) => x.mark === "correct" || x.mark === "accepted").length;
    const blank = rows.rows.filter((x) => x.mark === "blank").length;
    return { right, wrong: rows.rows.length - right - blank, blank, unmatched };
  }
  const tally = itemTally(r, acceptance);
  if (!tally) return { right: 0, wrong: 0, blank: 0, unmatched: 0 };
  const blank = hasAnswer(s.type, r.answer) ? 0 : 1;
  return { right: tally.correct, wrong: tally.total - tally.correct - blank, blank, unmatched };
}

/** SAT once handed in; NOT_SAT when skipped, or never started by an attempt that is over; else still RUNNING. */
function moduleState(run: CourseRunView | undefined, ended: boolean): TeilModuleState {
  if (run?.completion === "SKIPPED") return "NOT_SAT";
  if (run?.submittedAt) return "SAT";
  if (!run && ended) return "NOT_SAT";
  return "RUNNING";
}

const templateUnits = (part: TeilFrozenPart): number => part.components.reduce((n, c) => n + c.units, 0);
const pointsPerUnit = (part: TeilFrozenPart): number => part.pointsPerUnit ?? 1;
const mean = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;
const isNumber = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

type ResolvedTask = ReturnType<typeof resolveTeilTask>;

/**
 * The units a part's maximum counts. The drawn sets' own units count as served (D7, even above the template); a
 * partner's units join them only up to the template's units, so a partner never makes its part weigh more than the
 * template says. B2 Hören 2 (template 10 choice questions) with a five-question choice half and its five-question
 * true/false partner counts 10, all of them; B1 Hören 1 (template 5 true/false) with a five-statement half and its
 * five choice questions counts 5 for the 10 served, each worth half a point. Without a partner it is the served units.
 */
export function countedUnits(served: number, partner: number, template: number): number {
  const own = served - partner;
  return Math.min(served, Math.max(own, template));
}

/** An objective part's tally, and what one more right unit adds to its points (the short-answer check, D11). */
function objectivePart(part: TeilFrozenPart, rows: readonly TeilResponseView[], acceptances: TeilComputedInput["acceptances"]): { input: TeilPartInput; unitPoints: number } {
  const served = !part.deferred && rows.length > 0;
  const ppu = pointsPerUnit(part);
  const formats = new Set<string>(part.components.map((c) => c.format));
  const sum: UnitMarks = { right: 0, wrong: 0, blank: 0, unmatched: 0 };
  let partnerUnits = 0;
  if (served) {
    for (const r of rows) {
      const m = unitMarks(r, acceptances[r.id]);
      sum.right += m.right;
      sum.wrong += m.wrong;
      sum.blank += m.blank;
      sum.unmatched += m.unmatched;
      // A row of a format the part does not serve is a drawn set's partner (partner.ts).
      if (r.itemSnapshot.teil && !formats.has(r.itemSnapshot.teil.format)) partnerUnits += m.right + m.wrong + m.blank;
    }
  }
  const units = served ? sum.right + sum.wrong + sum.blank : templateUnits(part);
  const counted = served ? countedUnits(units, partnerUnits, templateUnits(part)) : units;
  // Every served unit weighs the same: the counted units' points spread over all of them.
  const unitPoints = units > 0 ? (ppu * counted) / units : ppu;
  return {
    input: {
      part: part.id,
      skill: part.skill,
      kind: "OBJECTIVE",
      deferred: part.deferred,
      served,
      right: sum.right,
      wrong: sum.wrong,
      blank: sum.blank,
      units,
      points: served ? (counted === units ? sum.right * ppu : (sum.right * ppu * counted) / units) : null,
      max: served ? counted * ppu : part.rawMax,
      unmatchedShort: sum.unmatched,
    },
    unitPoints,
  };
}

/**
 * A productive part: its task's points on the part's criterion maxima. A part is one task in the template; should an
 * official set ever bring two, the part stands at their mean, so its maximum stays the template's.
 */
function productivePart(part: TeilFrozenPart, scoring: TeilProductiveScoring, rows: readonly TeilResponseView[], tasks: readonly ResolvedTask[]): TeilPartInput {
  const served = !part.deferred && rows.length > 0;
  const criteria = part.criteria ?? {};
  const scorable = Object.keys(criteria).length > 0;
  const perTask = tasks.map((t) => taskPoints(criteria, t.bands));
  const points = served && scorable && perTask.every(isNumber) ? mean(perTask as number[]) : null;
  const rowsOfCriteria: TeilCriterionScore[] | undefined = served
    ? TEIL_RUBRIC_CRITERIA[scoring].map((id) => {
        const bands = tasks.map((t) => t.bands[id]);
        const band = bands.length > 0 && bands.every(isNumber) ? mean(bands as number[]) : null;
        const max = criteria[id] ?? 0;
        return { id, band, points: band === null ? null : bandPoints(band, max), max };
      })
    : undefined;
  return {
    part: part.id,
    skill: part.skill,
    kind: "PRODUCTIVE",
    deferred: part.deferred,
    served,
    right: 0,
    wrong: 0,
    blank: served ? rows.filter((r) => !hasAnswer(r.itemSnapshot.type, r.answer)).length : 0,
    units: served ? rows.length : templateUnits(part),
    points,
    max: part.rawMax,
    ...(rowsOfCriteria ? { criteria: rowsOfCriteria } : {}),
    unmatchedShort: 0,
  };
}

/**
 * Whether the listed short answers decide something: counted as right, would the outcome, the band or (Abschlusstest)
 * the recommended course change? Only then does finalize wait for the teacher to look at them (plan D11).
 */
function decidesShorts(input: TeilResultInput, result: TeilResult, unitPoints: ReadonlyMap<string, number>): boolean {
  if (result.shortCheck.unmatched === 0) return false;
  const lifted = computeTeilResult({
    ...input,
    parts: input.parts.map((p) =>
      p.unmatchedShort > 0 && p.points !== null
        ? { ...p, right: p.right + p.unmatchedShort, wrong: p.wrong - p.unmatchedShort, points: p.points + p.unmatchedShort * (unitPoints.get(p.part) ?? 1) }
        : p,
    ),
  });
  return lifted.outcome !== result.outcome || lifted.band !== result.band || lifted.recommendation !== result.recommendation;
}

export function buildTeilComputed(input: TeilComputedInput): ComputedResult {
  const { teil, ended } = input;
  const gradingOf = new Map(input.gradings.map((g) => [g.itemResponseId, g]));
  const runOf = (skill: TeilSkill) => input.runs.find((r) => r.section === TEIL_SECTION[skill]);

  const states: Partial<Record<TeilSkill, TeilModuleState>> = {};
  for (const skill of teil.modules) states[skill] = moduleState(runOf(skill), ended);

  const parts: TeilPartInput[] = [];
  const unitPoints = new Map<string, number>();
  const tasksOf: Partial<Record<TeilSkill, ResolvedTask[]>> = {};
  for (const part of teil.parts) {
    const run = runOf(part.skill);
    const rows = run && !part.deferred ? input.responses.filter((r) => r.sectionRunId === run.id && r.itemSnapshot.teil?.part === part.id) : [];
    if (!isTeilProductiveScoring(part.scoring)) {
      const objective = objectivePart(part, rows, input.acceptances);
      parts.push(objective.input);
      unitPoints.set(part.id, objective.unitPoints);
      continue;
    }
    const scoring = part.scoring;
    const ordered = [...rows].sort((a, b) => a.sequence - b.sequence);
    const tasks = ordered.map((r) => resolveTeilTask(scoring, gradingOf.get(r.id)));
    (tasksOf[part.skill] ??= []).push(...tasks);
    parts.push(productivePart(part, scoring, ordered, tasks));
  }

  const close = teilCloseOf(input.skillOverrides)?.as ?? null;
  const resultInput: TeilResultInput = { purpose: teil.purpose, level: teil.level, modules: teil.modules, states, parts, close, ended };
  const result = computeTeilResult(resultInput);
  const shortCheck = {
    unmatched: result.shortCheck.unmatched,
    decisive: decidesShorts(resultInput, result, unitPoints),
    checked: teilShortsCheckedOf(input.skillOverrides) !== null,
  };
  const teilResult: TeilResult = { ...result, shortCheck };

  // Who stands behind writing and speaking, in the shape the blockers and the checklist read (as course/computed.ts):
  // no CEFR level, the decider, and pending while a task has neither a proposal nor a decision (the AI is working, it
  // failed, or there is no grading row yet). A proposal still missing a teacher-only band is the teacher's to
  // complete: "AI", not pending, while the skill's points in `teil` stay pending. A module not sat, or sat without a
  // writing or speaking task (the A1 form alone), has nothing for the teacher and no entry.
  const skills: Partial<Record<Section, SkillResult>> = {};
  for (const skill of ["W", "S"] as const) {
    if (!teil.modules.includes(skill)) continue;
    const state = states[skill];
    const tasks = tasksOf[skill] ?? [];
    if (state === "NOT_SAT" || (state === "SAT" && tasks.length === 0)) continue;
    const proposed = tasks.length > 0 && tasks.every((t) => t.proposed);
    const decided = proposed && tasks.every((t) => t.decided);
    skills[TEIL_SECTION[skill]] = { level: null, decider: decided ? "TEACHER" : proposed ? "AI" : null, pending: !proposed, insufficient: false };
  }

  const entries = Object.values(skills);
  const waitingForProposal = entries.some((s) => s.pending);
  const teacherOpen =
    entries.some((s) => s.decider === "AI") || teilResult.open || teilResult.pending || teilResult.outcome === null || (shortCheck.decisive && !shortCheck.checked);
  return {
    skills,
    overall: null,
    pooled: null,
    status: waitingForProposal ? "AWAITING_GRADING" : teacherOpen ? "AWAITING_REVIEW" : "READY",
    verification: null,
    placement: null,
    teil: teilResult,
  };
}
