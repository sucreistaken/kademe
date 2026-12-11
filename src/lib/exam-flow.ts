import { and, asc, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { inBankPool, stimulusInBankPool } from "@/db/bank-pool";
import { db } from "@/db";
import type { Executor } from "@/db/executor";
import {
  assessmentLinks,
  attempts,
  examAssessments,
  examResults,
  itemResponses,
  items,
  sectionRuns,
  stimuli,
  teilSets,
} from "@/db/schema";
import { eap, mulberry32, observationOf, poolLeft, replay, replayResponseOf, shouldStop, type Observation, type Posterior } from "@/lib/exam/adaptive";
import {
  adaptiveConfigFor,
  enabledSections,
  estimatedMinutes,
  isTextOnly,
  nextAdaptiveItems,
  pickProductive,
  planFixedSection,
  productiveTaskLevels,
  resolveDistribution,
  textKindsOf,
  textPlanOf,
  weighsTexts,
  type BankItem,
  type BlueprintConfig,
  type SectionConfig,
} from "@/lib/exam/blueprint";
import { candidateExamName } from "@/lib/exam/candidate-exam-name";
import { levelFromTheta } from "@/lib/exam/cefr";
import { studentVerificationSkills, verificationSkillStates } from "@/lib/exam/verification-view";
import { COURSE_TESTS, courseSections } from "@/lib/exam/course/catalog";
import { singleInviteForm } from "@/lib/exam/course/forms";
import { coursePlanOf, type CoursePlanRow } from "@/lib/exam/course/plan";
import { courseFormKey, type CourseForm, type CourseKey } from "@/lib/exam/course/types";
import { studentCourseResult, type StudentCourseResult } from "@/lib/exam/course/student-view";
import { resolvedTeil, sittingOfSection, skillOfSection, teilSpeakingMinutes, type ResolvedTeilConfig, type TeilFrozenPart, type TeilPurpose } from "@/lib/exam/teil/config";
import { preferFittingSets, resolvedTeilPlacement, teilPlacementSections, teilPlacementStage, withPlacementLabels, type PlacementTaskTimer, type ResolvedTeilPlacement } from "@/lib/exam/teil/placement";
import { teilPlacementRunEstimate } from "@/lib/exam/reestimate-run";
import { dialogExtraSeconds } from "@/lib/exam/teil/dialog";
import { liveDialogFlagOn, liveReserveSeconds } from "@/lib/exam/teil/live-dialog";
import { drawTeilSets, teilItemPlan } from "@/lib/exam/teil/draw";
import { teilPartLabel } from "@/lib/exam/teil/labels";
import { studentTeilResult, type StudentTeilResult } from "@/lib/exam/teil/student-view";
import type { TeilItemTag, TeilLevel, TeilPlanRow } from "@/lib/exam/teil/types";
import { countPlay, playsAllowed } from "@/lib/exam/listening-plays";
import { drawFormatOf } from "@/lib/exam/item-format";
import { hasAnswer, scoreItem } from "@/lib/exam/item-scoring";
import { examDateOf, studentSheetDate } from "@/lib/exam/sheet-date";
import { studentFacingFeedback, type StudentNote } from "@/lib/exam/student-feedback";
import type { StudentAnalysis } from "@/lib/exam/student-analysis";
import { loadStudentAnalysis } from "@/server/student-analysis";
import {
  canFlag,
  canWrite,
  currentSequence,
  decideMove,
  isNavigableConfig,
  isNavigableRun,
  listeningPosition,
  navEntries,
  neighbour,
  type ListeningPosition,
  type NavEntry,
  type NavTarget,
} from "@/lib/exam/navigation";
import { pageBlocks, pageGroupOf, recordingRows, sharesPage, twinStimulusIds, type PageBlock } from "@/lib/exam/page-group";
import { poolPosteriors, studentWaitingFor } from "@/lib/exam/result";
import { makePresentation, toCandidateItem, unalias, type CandidateItem } from "@/lib/exam/safe";
import {
  isObjectiveSection,
  type Cefr,
  type ExamMode,
  type ItemAnswer,
  type ItemSnapshot,
  type Presentation,
  type ResultLevel,
  type Section,
  type TextGapKind,
} from "@/lib/exam/types";
import { isProctored, type ProctoringPolicy } from "@/lib/proctor/policy";
import { SUBMIT_SLACK_MS } from "@/lib/timer";
import { courseFormsSeenBy, seenBy, teilSetsSeenBy } from "@/server/exam-exposure";
import { loadServableSets } from "@/server/teil-sets";

/**
 * The student side of an exam, server only.
 *
 * The rules this file keeps:
 *  - The token is the only credential. Every id used below is derived from it.
 *  - The server owns the clock. A section's deadline is written once, when it
 *    starts, and nothing the browser says moves it.
 *  - The server owns the item sequence. Which item comes next is decided here,
 *    under a row lock, and a reload returns the same item in the same order.
 *    In a navigable section (a fixed form) the whole plan is served at the
 *    start and the student moves around it; the rules are in exam/navigation.ts.
 *  - Nothing the student receives carries a key, a rubric, a difficulty or a
 *    listening transcript. Items go out only through `toCandidateItem`.
 *  - One attempt per invitation. A second try is a new invitation.
 */

import {
  currentAttempt,
  hasConsented,
  resolveToken,
  type CandidateContext,
  type ResolveResult,
} from "@/lib/candidate-context";

// Core helpers the exam flow used to own. Re-exported so existing imports keep
// working; new code imports them from @/lib/candidate-context.
export {
  getConsentText,
  hasConsented,
  recordConsent,
  recordDeviceCheck,
  recordFirstSeen,
  setAssessmentLocale,
  supportedLocales,
  type LinkProblem,
} from "@/lib/candidate-context";

/** What the language exam froze onto the invitation (exam_assessments). */
export type ExamTerms = {
  blueprintId: string;
  examName: string;
  mode: ExamMode;
  claimedLevel: Cefr | null;
  config: BlueprintConfig;
};

/** The core candidate context plus the exam's terms. Every exam function takes this. */
export type ExamCandidateContext = Omit<CandidateContext, "assessment"> & {
  assessment: CandidateContext["assessment"] & ExamTerms;
};

/**
 * The exam's view of an invitation, or null when it is not a language exam.
 * Null is answered with the same 404 as an unknown token, so an exam endpoint
 * never reveals that a hiring invitation exists.
 */
export async function loadExamContext(ctx: CandidateContext): Promise<ExamCandidateContext | null> {
  if (ctx.assessment.solution !== "LANGUAGE_EXAM") return null;
  const [exam] = await db.select().from(examAssessments).where(eq(examAssessments.assessmentId, ctx.assessment.id)).limit(1);
  if (!exam) return null;
  return {
    ...ctx,
    assessment: {
      ...ctx.assessment,
      blueprintId: exam.blueprintId,
      examName: exam.blueprintName,
      mode: exam.mode,
      claimedLevel: exam.claimedLevel,
      config: exam.blueprintSnapshot,
    },
  };
}

/** resolveToken for exam pages and scripts: a non-exam invitation is INVALID here. */
export async function resolveExamToken(rawToken: string): Promise<ResolveResult<ExamCandidateContext>> {
  const resolved = await resolveToken(rawToken);
  if (!resolved.ok && !resolved.ctx) return { ok: false, problem: resolved.problem };
  const exam = await loadExamContext(resolved.ctx!);
  if (!exam) return { ok: false, problem: "INVALID" };
  return resolved.ok ? { ok: true, ctx: exam } : { ok: false, problem: resolved.problem, ctx: exam };
}

/** The single attempt of this exam invitation, created on first need. */
export async function workingAttempt(assessmentId: string) {
  return currentAttempt({ id: assessmentId, solution: "LANGUAGE_EXAM" });
}

export const policyOf = (ctx: ExamCandidateContext): ProctoringPolicy => ctx.assessment.config.proctoring;

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

export type ExamStep = "CONSENT" | "INFO" | "CHECK" | "SECTION_INTRO" | "ITEM" | "DONE";

export type SectionSummary = {
  section: Section;
  position: number;
  minutes: number;
  /** "12" for fixed forms, "8-15" for adaptive, tasks for writing/speaking. */
  itemsLabel: string;
  /** The student can go back, flag items and review before finishing this section. */
  navigable: boolean;
  /** GRAMMAR made only of texts (C-test, cloze, word bank): the intro counts texts, not questions. */
  textOnly: boolean;
  /** The kinds of text the section opens with (empty when it has none), so the intro and the warm-up can say how to answer. */
  textKinds: TextGapKind[];
  done: boolean;
  /** Closed without a question because the bank had none left (BANK_EMPTY); the student is told. */
  skipped?: boolean;
  /**
   * A Teil module: its parts in order, with their German labels ("Lesen 1"). A Teil placement's objective section: its
   * route's parts as the candidate sees them ("Teil 1", "Teil 2"), so the screens count parts, not questions. Absent
   * for every other exam.
   */
  parts?: Array<{ id: string; label: string }>;
  /** A Teil module: labels of its parts not part of this exam (dialogue until step 6). */
  omittedParts?: string[];
};

/** Navigable sections: the progress strip, and whether the review step is open. */
export type SectionNav = { entries: NavEntry[]; review: boolean };

export type StudentResult = {
  visibility: "NONE" | "OVERALL" | "FULL";
  released: boolean;
  /** Present only once the teacher released it and visibility allows. A0 is Pre-A1 (see `levelLabel`). */
  overall?: ResultLevel | null;
  skills?: Array<{ section: Section; level: ResultLevel | null }>;
  outcome?: "PASS" | "FAIL" | "INCONCLUSIVE" | null;
  /**
   * A level verification (spec 2026-11-24): the student sees whether each skill reached the claim, never a
   * letter or a point, and `overall` / `skills` stay empty. A skill that waits for a teacher is left out.
   */
  verification?: { skills: Array<{ section: Section; reached: boolean }> };
  /** True when a teacher still has to decide: writing or speaking, or an uncertain objective result. */
  awaitingTeacher: boolean;
  /**
   * Why: "PRODUCTIVE" (writing or speaking), "REVIEW" (an uncertain result only), or "NOT_SAT" (a Teil exam: writing or
   * speaking was invited but never sat, so there is nothing to grade); null when not waiting.
   */
  waitingFor?: "PRODUCTIVE" | "REVIEW" | "NOT_SAT" | null;
  /**
   * Whether the CEFR level (overall and per section) is shown: the teacher's choice at release
   * (`exam_results.level_shown`), else the exam's visibility setting.
   */
  levelShown: boolean;
  /** Present only once the result is released: counts and topics, never the questions. */
  analysis?: StudentAnalysis;
  /** The teacher-approved note, in the student's language, or null. */
  feedback?: StudentNote | null;
  /** A course test, once the teacher released it: outcome, points per section, the course to continue in. No level. */
  course?: StudentCourseResult;
  /** A Teil exam, once the teacher released it (studentTeilResult). No level. */
  teil?: StudentTeilResult;
};

export type CandidateState = {
  step: ExamStep;
  examName: string;
  orgName: string;
  mode: ExamMode;
  claimedLevel: Cefr | null;
  estimatedMinutes: number;
  expiresAt: string;
  sections: SectionSummary[];
  proctoring: ProctoringPolicy;
  maxPlays: number;
  current?: {
    section: Section;
    position: number;
    total: number;
    serverNow: string;
    deadlineAt: string | null;
    remainingMs: number | null;
    answered: number;
    /** Null for adaptive sections, where the count depends on the answers. */
    itemTotal: number | null;
    /** Null on the review step of a navigable section. */
    item: CandidateItem | null;
    /**
     * The questions shown on one page with `item`, in order, `item` among them (page-group.ts): every question of a
     * Teil exam's reading or listening part (all its drawn sets), else every question of one listening recording. Null
     * for any other item. One-way sections list only the page's open items.
     */
    group: CandidateItem[] | null;
    /**
     * A Teil part page: its texts or recordings in order (one two sets share once), each with the sequences of its
     * questions (and a recording's place among the section's recordings). Absent or null on every other page.
     */
    blocks?: PageBlock[] | null;
    /**
     * Which recording of the section the listening page shows ("text 2 of 3").
     * Null off a listening page, and in one-way sections, where the number of
     * recordings is not known up front.
     */
    listening: ListeningPosition | null;
    /** Null in one-way sections (adaptive, speaking) and before a section starts. */
    nav: SectionNav | null;
  };
  finished?: { terminated: boolean; terminationReason: string | null; result: StudentResult };
  /**
   * A Teil exam: its purpose, level and sittings, and the sitting of the current section (null before consent).
   * Absent for every other exam; the screens test it instead of `mode` (a Teil Abschlusstest is a COURSE_TEST).
   */
  teil?: { purpose: TeilPurpose; level: TeilLevel; sittings: 1 | 2; sitting: 1 | 2 | null };
};

/** A Teil module's frozen parts: the ones it serves (template order), or with `deferred` the ones it leaves out. */
function teilModuleParts(teil: ResolvedTeilConfig, section: Section, deferred = false) {
  const skill = skillOfSection(section);
  return teil.parts.filter((p) => p.skill === skill && p.deferred === deferred);
}

function itemsLabel(s: SectionConfig, mode: ExamMode, claimed: Cefr | null, offset: number, course?: CourseKey, teil?: ResolvedTeilConfig | null): string {
  // A Teil module is announced by its parts (the intro lists them), not by questions.
  if (teil) return String(teilModuleParts(teil, s.section).length);
  if (!isObjectiveSection(s.section)) return String(s.tasks);
  // A course form is fixed and holds the catalog's scored units: a gap, a statement or a question each.
  const units = mode === "COURSE_TEST" && course ? courseSections(course).find((p) => p.section === s.section)?.units : undefined;
  if (units !== undefined) return String(units);
  if (s.adaptive) return `${s.minItems}-${s.maxItems}`;
  const dist = resolveDistribution(s, mode, claimed, offset);
  const openings = textPlanOf(s, mode, claimed).length;
  return String(Object.values(dist).reduce((a, b) => a + b, 0) + openings);
}

async function runsOf(attemptId: string) {
  return db.select().from(sectionRuns).where(eq(sectionRuns.attemptId, attemptId)).orderBy(asc(sectionRuns.orderIndex));
}

export async function progressSummary(ctx: ExamCandidateContext) {
  const [attempt] = await db.select().from(attempts).where(eq(attempts.assessmentId, ctx.assessment.id)).limit(1);
  const total = enabledSections(ctx.assessment.config).length;
  if (!attempt) return { done: 0, total };
  const runs = await runsOf(attempt.id);
  return { done: runs.filter((r) => r.submittedAt).length, total };
}

/**
 * A Teil placement section's clock and amount as the candidate is told them (plan 2026-12-04-teil-placement, P1.4):
 * a started section its run's own minutes, a section not started yet the minutes and parts (writing, speaking: tasks)
 * of the route the pooled estimate of the finished objective sections gives it now. A section's config duration is the
 * longest route, so it is never shown. An objective section is announced by its parts ("Teil 1", "Teil 2"), never by a
 * number of questions: a drawn set can hold fewer units than its part's template, and nothing is drawn before the
 * section starts. The amount of a started section is its route at the estimate it started from (every part stocked);
 * nothing reads it once the section runs, the screens count the served items then.
 */
async function placementSectionViews(assessmentId: string, tp: ResolvedTeilPlacement, sections: readonly SectionConfig[], welcome = false): Promise<Map<Section, PlacementSectionView>> {
  const [attempt] = await db.select().from(attempts).where(eq(attempts.assessmentId, assessmentId)).limit(1);
  const runs = attempt ? await runsOf(attempt.id) : [];
  const views = new Map<Section, PlacementSectionView>();
  // The welcome page (before consent, nothing run): nothing is routed yet, so each section is told by its longest route,
  // the list never under-states and the header total is exactly their sum.
  const longest = welcome && runs.length === 0 ? new Map(teilPlacementSections(tp).map((x) => [x.section, x.durationMinutes])) : null;
  for (const s of sections) {
    const run = runs.find((r) => r.section === s.section && r.startedAt);
    const before = run ? runs.filter((r) => r.orderIndex < run.orderIndex) : runs;
    const stage = teilPlacementStage(tp, s.section, pooledOf(before)?.mean ?? null);
    const minutes = run?.startedAt && run.deadlineAt ? Math.round((run.deadlineAt.getTime() - run.startedAt.getTime()) / 60_000) : (longest?.get(s.section) ?? stage.minutes);
    const parts = stage.parts.map((_, i) => ({ id: `Teil ${i + 1}`, label: `Teil ${i + 1}` }));
    views.set(s.section, { minutes, itemsLabel: String(stage.parts.length), ...(isObjectiveSection(s.section) ? { parts } : {}) });
  }
  return views;
}

/** The welcome header's total: the sum of the section list's minutes (each section's longest route). */
export const placementOverviewMinutes = (tp: ResolvedTeilPlacement): number => teilPlacementSections(tp).reduce((sum, s) => sum + s.durationMinutes, 0);

type PlacementSectionView = { minutes: number; itemsLabel: string; parts?: Array<{ id: string; label: string }> };

export async function loadState(ctx: ExamCandidateContext): Promise<CandidateState> {
  const cfg = ctx.assessment.config;
  const sections = enabledSections(cfg);
  const teil = resolvedTeil(cfg);
  const placement = teil ? null : resolvedTeilPlacement(cfg);
  const consented = await hasConsented(ctx.assessment.id);
  const placed = placement ? await placementSectionViews(ctx.assessment.id, placement, sections, !consented) : null;
  const base: CandidateState = {
    step: "CONSENT",
    examName: candidateExamName(ctx.assessment.examName, ctx.locale),
    orgName: ctx.orgName,
    mode: ctx.assessment.mode,
    claimedLevel: ctx.assessment.claimedLevel,
    // A Teil placement's length depends on the route: the overview names the longest (conflict 10, "up to").
    estimatedMinutes: placement ? placementOverviewMinutes(placement) : estimatedMinutes(cfg),
    expiresAt: ctx.link.expiresAt.toISOString(),
    sections: sections.map((s, i) => {
      const textOnly = isTextOnly(s, ctx.assessment.mode, ctx.assessment.claimedLevel, cfg.difficultyOffset);
      return {
        section: s.section,
        position: i + 1,
        minutes: placed?.get(s.section)?.minutes ?? s.durationMinutes,
        itemsLabel: placed?.get(s.section)?.itemsLabel ?? itemsLabel(s, ctx.assessment.mode, ctx.assessment.claimedLevel, cfg.difficultyOffset, cfg.course?.key, teil),
        navigable: isNavigableConfig(s),
        textOnly,
        textKinds: textKindsOf(s, ctx.assessment.mode, ctx.assessment.claimedLevel),
        done: false,
        ...(teil
          ? {
              parts: teilModuleParts(teil, s.section).map((p) => ({ id: p.id, label: teilPartLabel(p.id) })),
              omittedParts: teilModuleParts(teil, s.section, true).map((p) => teilPartLabel(p.id)),
            }
          : {}),
        // A Teil placement's objective section: its route's parts as the candidate sees them, so it is announced by parts.
        ...(placed?.get(s.section)?.parts ? { parts: placed.get(s.section)!.parts } : {}),
      };
    }),
    proctoring: cfg.proctoring,
    maxPlays: cfg.listening.maxPlays,
    ...(teil ? { teil: { purpose: teil.purpose, level: teil.level, sittings: teil.sittings, sitting: null } } : {}),
  };
  /** A Teil exam's state names the sitting it is in; every other exam's state is returned as it is. */
  const inSitting = (state: CandidateState, sitting: 1 | 2 | null): CandidateState => (state.teil ? { ...state, teil: { ...state.teil, sitting } } : state);

  if (!consented) return base;
  // The name is required, the e-mail is not: a nameless link's student types the name before consent and may leave the e-mail empty.
  if (!ctx.candidate.fullName?.trim()) return inSitting({ ...base, step: "INFO" }, 1);

  const { attempt } = await workingAttempt(ctx.assessment.id);
  if (attempt.completedAt || attempt.terminatedAt) return finishedState(ctx, base, attempt);
  if (isProctored(cfg.proctoring) && !attempt.deviceCheckedAt) return inSitting({ ...base, step: "CHECK" }, 1);

  // A two-sitting Teil exam: whether a module of the second sitting has started (the second sitting is under way).
  let sittingTwoBegun = false;
  // Walk the sections in order; close any whose clock ran out on the way.
  for (let i = 0; i < sections.length; i++) {
    const s = sections[i];
    let [run] = await db
      .select()
      .from(sectionRuns)
      .where(and(eq(sectionRuns.attemptId, attempt.id), eq(sectionRuns.section, s.section)))
      .limit(1);
    const sitting = teil ? sittingOfSection(teil, s.section) : 1;
    if (sitting === 2 && run?.startedAt) sittingTwoBegun = true;
    if (run?.submittedAt) {
      base.sections[i].done = true;
      if (run.completion === "SKIPPED") base.sections[i].skipped = true;
      continue;
    }
    if (run?.deadlineAt && Date.now() > run.deadlineAt.getTime() + SUBMIT_SLACK_MS) {
      await closeSectionRun(run.id, "EXPIRED");
      base.sections[i].done = true;
      continue;
    }
    if (!run || !run.startedAt) {
      if (teil && sitting === 2 && !sittingTwoBegun) {
        // The second sitting of a B2 / C1 exam (plan P1.5, D13) opens on the same link until the link's last day;
        // after that the modules not started stay not sat and the attempt ends. A proctored exam repeats the device
        // check, with a reference photo taken after the first sitting, before the first module of the second.
        if (Date.now() > ctx.link.expiresAt.getTime()) {
          await finishAttempt(attempt.id);
          const [ended] = await db.select().from(attempts).where(eq(attempts.id, attempt.id));
          return finishedState(ctx, base, ended ?? attempt);
        }
        if (isProctored(cfg.proctoring) && !attempt.secondSittingCheckedAt) return inSitting({ ...base, step: "CHECK" }, 2);
      }
      return inSitting(
        {
          ...base,
          step: "SECTION_INTRO",
          current: {
            section: s.section,
            position: i + 1,
            total: sections.length,
            serverNow: new Date().toISOString(),
            deadlineAt: null,
            remainingMs: null,
            answered: 0,
            itemTotal: null,
            item: null,
            group: null,
            blocks: null,
            listening: null,
            nav: null,
          },
        },
        sitting,
      );
    }
    if (run.navigable) {
      const view = await navigableView(ctx, run.id);
      if (!view) {
        // A navigable run with nothing served (should not happen: an empty plan is skipped at the start).
        await closeSectionRun(run.id, "DONE");
        base.sections[i].done = true;
        continue;
      }
      return inSitting(
        {
          ...base,
          step: "ITEM",
          current: {
            section: s.section,
            position: i + 1,
            total: sections.length,
            serverNow: new Date().toISOString(),
            deadlineAt: run.deadlineAt?.toISOString() ?? null,
            remainingMs: run.deadlineAt ? Math.max(0, run.deadlineAt.getTime() - Date.now()) : null,
            answered: view.entries.filter((e) => e.filled > 0).length,
            itemTotal: view.entries.length,
            item: view.item,
            group: view.group,
            blocks: view.blocks,
            listening: view.listening,
            nav: { entries: view.entries, review: view.review },
          },
        },
        sitting,
      );
    }
    const item = await ensureCurrentItem(ctx, run.id);
    if (!item) {
      // Nothing left to serve: the section is complete.
      await closeSectionRun(run.id, "DONE");
      base.sections[i].done = true;
      continue;
    }
    [run] = await db.select().from(sectionRuns).where(eq(sectionRuns.id, run.id));
    const answered = await countAnswered(run.id);
    const page = await pageGroup(ctx, run.id, item.sequence, true);
    return inSitting(
      {
        ...base,
        step: "ITEM",
        current: {
          section: s.section,
          position: i + 1,
          total: sections.length,
          serverNow: new Date().toISOString(),
          deadlineAt: run.deadlineAt?.toISOString() ?? null,
          remainingMs: run.deadlineAt ? Math.max(0, run.deadlineAt.getTime() - Date.now()) : null,
          answered,
          itemTotal: run.itemPlan ? run.itemPlan.length : null,
          item,
          group: page.group,
          blocks: page.blocks,
          listening: null,
          nav: null,
        },
      },
      sitting,
    );
  }

  await finishAttempt(attempt.id);
  const [done] = await db.select().from(attempts).where(eq(attempts.id, attempt.id));
  return finishedState(ctx, { ...base, sections: base.sections.map((s) => ({ ...s, done: true })) }, done);
}

async function countAnswered(runId: string) {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(itemResponses)
    .where(and(eq(itemResponses.sectionRunId, runId), isNotNull(itemResponses.answeredAt)));
  return row?.n ?? 0;
}

/**
 * The date on the student's printed result: the same source as the panel's
 * student copy (the finalized day, else the exam day), see studentSheetDate.
 * Only for a finished exam.
 */
export async function finishedSheetDate(ctx: ExamCandidateContext): Promise<Date | null> {
  const { attempt } = await workingAttempt(ctx.assessment.id);
  const [result] = await db.select({ finalizedAt: examResults.finalizedAt }).from(examResults).where(eq(examResults.attemptId, attempt.id)).limit(1);
  return studentSheetDate({ finalizedAt: result?.finalizedAt, examDate: examDateOf(attempt) });
}

async function finishedState(
  ctx: ExamCandidateContext,
  base: CandidateState,
  attempt: typeof attempts.$inferSelect,
): Promise<CandidateState> {
  const cfg = ctx.assessment.config;
  const [result] = await db.select().from(examResults).where(eq(examResults.attemptId, attempt.id)).limit(1);
  const teil = resolvedTeil(cfg);
  if (teil) return finishedTeilState(ctx, base, attempt, teil, result);
  const hasProductive = enabledSections(cfg).some((s) => !isObjectiveSection(s.section));
  const released = !!result?.releasedAt;
  const waitingFor = studentWaitingFor({ hasProductive, final: result?.status === "FINAL", computed: result?.computed });
  // Only a released result says anything about the level, and a course test has no level to say (spec 2026-10-28).
  const levelShown = released && !cfg.course && (result?.levelShown ?? cfg.resultVisibility !== "NONE");
  const student: StudentResult = {
    visibility: cfg.resultVisibility,
    released,
    awaitingTeacher: waitingFor !== null,
    waitingFor,
    levelShown,
  };
  // Released means a teacher finalized it and let the student see it.
  if (released && result?.status === "FINAL") {
    student.analysis =
      (await loadStudentAnalysis(
        ctx.assessment.orgId,
        attempt.id,
        enabledSections(cfg).map((s) => s.section),
        ctx.locale,
      )) ?? undefined;
    student.feedback = studentFacingFeedback(result.studentFeedback);
    student.course = studentCourseResult(result.computed?.course, result.finalOutcome) ?? undefined;
  }
  if (released && result?.status === "FINAL" && levelShown) {
    student.outcome = result?.finalOutcome ?? null;
    if (ctx.assessment.mode === "LEVEL_VERIFICATION" && ctx.assessment.claimedLevel) {
      const states = verificationSkillStates({ claimed: ctx.assessment.claimedLevel, computed: result?.computed, finalSkills: result?.finalSkills, outcome: result?.finalOutcome });
      student.verification = { skills: cfg.resultVisibility === "FULL" ? studentVerificationSkills(states, result?.finalOutcome) : [] };
    } else {
      student.overall = result?.finalOverall ?? null;
    }
    if (cfg.resultVisibility === "FULL" && !student.verification) {
      student.skills = Object.entries(result?.finalSkills ?? {}).map(([section, s]) => ({
        section: section as Section,
        level: s.level as ResultLevel,
      }));
    }
  }
  return {
    ...base,
    step: "DONE",
    finished: {
      terminated: !!attempt.terminatedAt,
      terminationReason: attempt.terminationReason,
      result: student,
    },
  };
}

/**
 * The finished screen of a Teil exam: never a level (`levelShown` false), the student's Teil result once the teacher
 * finalized and released it (`studentTeilResult`), and while it is not final the student waits for a teacher in every
 * case (decision D9: no Teil result finalizes on its own), for the writing and speaking grading when W or S was invited.
 */
async function finishedTeilState(
  ctx: ExamCandidateContext,
  base: CandidateState,
  attempt: typeof attempts.$inferSelect,
  teil: ResolvedTeilConfig,
  result: typeof examResults.$inferSelect | undefined,
): Promise<CandidateState> {
  const cfg = ctx.assessment.config;
  const final = result?.status === "FINAL";
  const released = !!result?.releasedAt;
  const productiveInvited = teil.modules.some((m) => m === "W" || m === "S");
  // The second sitting never taken (link expired, attempt closed): the result carries W or S as not sat.
  const productiveNotSat = (result?.computed?.teil?.notSat ?? []).some((m) => m === "W" || m === "S");
  const waitingFor: StudentResult["waitingFor"] = final ? null : productiveInvited ? (productiveNotSat ? "NOT_SAT" : "PRODUCTIVE") : "REVIEW";
  const student: StudentResult = {
    visibility: cfg.resultVisibility,
    released,
    awaitingTeacher: waitingFor !== null,
    waitingFor,
    levelShown: false,
  };
  if (released && final) {
    student.analysis =
      (await loadStudentAnalysis(
        ctx.assessment.orgId,
        attempt.id,
        enabledSections(cfg).map((s) => s.section),
        ctx.locale,
      )) ?? undefined;
    student.feedback = studentFacingFeedback(result.studentFeedback);
    const shown = studentTeilResult(result.computed?.teil, result.finalOutcome, cfg.resultVisibility);
    if (shown) student.teil = shown;
  }
  return {
    ...base,
    step: "DONE",
    ...(base.teil ? { teil: { ...base.teil, sitting: null } } : {}),
    finished: {
      terminated: !!attempt.terminatedAt,
      terminationReason: attempt.terminationReason,
      result: student,
    },
  };
}

// ---------------------------------------------------------------------------
// Sections
// ---------------------------------------------------------------------------

/** The section the student is on, or null when all are done. */
export async function currentSection(ctx: ExamCandidateContext) {
  const { attempt, finished } = await workingAttempt(ctx.assessment.id);
  if (finished) return null;
  const sections = enabledSections(ctx.assessment.config);
  const runs = await runsOf(attempt.id);
  for (let i = 0; i < sections.length; i++) {
    const run = runs.find((r) => r.section === sections[i].section);
    if (!run?.submittedAt) return { attempt, config: sections[i], position: i + 1, run: run ?? null };
  }
  return null;
}

type PoolRow = BankItem & { section: Section };

/**
 * Approved items the exam may serve. Listening clips without audio are left out.
 * Inside a transaction pass its `x`: a read on the global db there waits for a
 * second pool connection and can starve the pool.
 *
 * The pool is the bank's: an item or text that belongs to a course test form
 * (`course_form` set) is never drawn into a placement or a level check, only
 * its own form serves it (loadCourseForm).
 */
export async function loadPool(orgId: string, section: Section, x: Executor = db): Promise<PoolRow[]> {
  const rows = await x
    .select({
      id: items.id,
      level: items.level,
      b: items.difficulty,
      skillTag: items.skillTag,
      stimulusId: items.stimulusId,
      orderInStimulus: items.orderInStimulus,
      type: items.type,
      exposureCount: items.exposureCount,
      audioKey: stimuli.audioKey,
    })
    .from(items)
    .leftJoin(stimuli, eq(stimuli.id, items.stimulusId))
    .where(and(eq(items.orgId, orgId), eq(items.section, section), eq(items.status, "APPROVED"), inBankPool(), stimulusInBankPool()));
  return rows
    .filter((r) => section !== "LISTENING" || !!r.audioKey)
    .map((r) => ({
      id: r.id,
      level: r.level,
      b: r.b,
      skillTag: r.skillTag,
      stimulusId: r.stimulusId,
      orderInStimulus: r.orderInStimulus,
      type: r.type,
      exposureCount: r.exposureCount,
      section,
    }));
}

/**
 * The format of every approved item of the section (item-format.ts), by item
 * id, so a fixed form can mix formats (blueprint.ts: mixFormats). Read once
 * when a fixed objective section starts: it needs `content`, which loadPool,
 * run again for every item an adaptive section serves, leaves out. A malformed
 * item falls back to its type (drawFormatOf) instead of failing the start.
 * The bank's items only, like loadPool.
 */
export async function formatsOf(orgId: string, section: Section, x: Executor = db): Promise<Map<string, string>> {
  const rows = await x
    .select({ id: items.id, type: items.type, skillTag: items.skillTag, content: items.content })
    .from(items)
    .where(and(eq(items.orgId, orgId), eq(items.section, section), eq(items.status, "APPROVED"), inBankPool()));
  return new Map(rows.map((r) => [r.id, drawFormatOf(r)]));
}

/**
 * The approved items of one course test form in one section, with what the
 * plan needs of them (spec 2026-10-28: a form is its own items, in their own
 * order). `formKey` is "<course key>:<form>", e.g. "B1.1:A".
 */
async function loadCourseForm(orgId: string, formKey: string, section: Section, x: Executor = db): Promise<CoursePlanRow[]> {
  return x
    .select({ id: items.id, courseOrder: items.courseOrder, orderInStimulus: items.orderInStimulus, audioKey: stimuli.audioKey })
    .from(items)
    .leftJoin(stimuli, eq(stimuli.id, items.stimulusId))
    .where(and(eq(items.orgId, orgId), eq(items.section, section), eq(items.status, "APPROVED"), eq(items.courseForm, formKey)));
}

/**
 * The course test and the form this invitation sits. The invitation's own
 * snapshot names the form (invite.ts). An invitation without one (made before
 * forms, or by hand) gets the form its student has not seen, else A
 * (singleInviteForm), and that choice is written into the snapshot while it is
 * still unset, so a reload, the next section and a parallel request all serve
 * the same form. Null when the exam does not say which course it is: nothing
 * can be served then.
 */
async function courseFormOf(ctx: ExamCandidateContext): Promise<{ key: CourseKey; form: CourseForm } | null> {
  const course = ctx.assessment.config.course;
  if (!course) return null;
  if (course.form) return { key: course.key, form: course.form };
  const email = ctx.candidate.email?.trim().toLowerCase() ?? "";
  const seen = await courseFormsSeenBy(ctx.assessment.orgId, [email], course.key, ctx.assessment.id);
  const chosen = singleInviteForm(seen.get(email) ?? new Set());
  const [written] = await db
    .update(examAssessments)
    .set({ blueprintSnapshot: sql`jsonb_set(${examAssessments.blueprintSnapshot}, '{course,form}', ${JSON.stringify(chosen)}::jsonb)` })
    .where(and(eq(examAssessments.assessmentId, ctx.assessment.id), sql`${examAssessments.blueprintSnapshot} #>> '{course,form}' is null`))
    .returning({ snapshot: examAssessments.blueprintSnapshot });
  if (written) return { key: course.key, form: written.snapshot.course?.form ?? chosen };
  // Another request set it first: serve what it chose.
  const [current] = await db.select({ snapshot: examAssessments.blueprintSnapshot }).from(examAssessments).where(eq(examAssessments.assessmentId, ctx.assessment.id));
  return { key: course.key, form: current?.snapshot.course?.form ?? chosen };
}

/** The pooled posterior of the runs with an estimate (the finished objective sections), or null before any. */
function pooledOf(runs: ReadonlyArray<{ thetaMean: number | null; thetaSd: number | null }>): Posterior | null {
  return poolPosteriors(
    runs
      .filter((r) => r.thetaMean !== null && r.thetaSd !== null)
      .map((r) => ({ mean: r.thetaMean as number, sd: r.thetaSd as number })),
  );
}

/** The pooled estimate of the finished objective sections (plan 2026-12-04-teil-placement, P1.1), or null before any. */
async function provisionalPosterior(attemptId: string): Promise<Posterior | null> {
  return pooledOf(await runsOf(attemptId));
}

/** Provisional level from the finished objective sections, for placing writing and speaking tasks. */
async function provisionalLevel(attemptId: string): Promise<Cefr> {
  const pooled = await provisionalPosterior(attemptId);
  return pooled ? levelFromTheta(pooled.mean).level : "B1";
}

export type StartResult = { ok: true } | { ok: false; code: "SECTION_MISMATCH" | "NO_SECTION" | "BANK_EMPTY" | "NOT_READY" };

/**
 * The server's own check that the steps before the exam happened: consent was
 * recorded, the student's name exists (the e-mail is optional since the
 * nameless links, 2026-12-07), and a proctored exam passed its
 * system check. The pages enforce the order too, but a hand-made request must
 * not be able to skip them.
 */
async function readyForExam(ctx: ExamCandidateContext, attempt: typeof attempts.$inferSelect, section: Section): Promise<boolean> {
  if (!(await hasConsented(ctx.assessment.id))) return false;
  if (!ctx.candidate.fullName?.trim()) return false;
  const proctored = isProctored(ctx.assessment.config.proctoring);
  if (proctored && !attempt.deviceCheckedAt) return false;
  // A two-sitting Teil exam: the second sitting's modules need their own device check (plan P1.3).
  const teil = resolvedTeil(ctx.assessment.config);
  if (proctored && teil && sittingOfSection(teil, section) === 2 && !attempt.secondSittingCheckedAt) return false;
  return true;
}

/**
 * What a section serves: the planned item ids (null for an adaptive section), the level asked per task, whether the
 * bank had nothing at all, and (a Teil speaking module) the clock when the drawn tasks need more than the section's.
 */
type SectionPlan = { itemPlan: string[] | null; taskLevels: string[] | null; poolEmpty: boolean; minutes?: number };

/**
 * A placement or level check section: drawn from the bank by the blueprint's
 * rules (blueprint.ts), around what the same student was served before.
 */
async function planDrawnSection(ctx: ExamCandidateContext, attemptId: string, s: SectionConfig): Promise<SectionPlan> {
  const rng = mulberry32(Math.floor(Math.random() * 2 ** 31));
  const planned = !isObjectiveSection(s.section) || !s.adaptive;
  // A fixed objective form mixes formats (blueprint.ts: mixFormats), so its
  // pool carries each item's format; adaptive sections pick item by item and
  // writing and speaking have their own rules (pickProductive).
  const loaded = await loadPool(ctx.assessment.orgId, s.section);
  const fixedObjective = isObjectiveSection(s.section) && !s.adaptive;
  const formats = fixedObjective ? await formatsOf(ctx.assessment.orgId, s.section) : null;
  const pool = formats ? loaded.map((p) => ({ ...p, format: formats.get(p.id) })) : loaded;
  let itemPlan: string[] | null = null;
  let taskLevels: string[] | null = null;
  // A returning student (same school, same email) draws around what earlier
  // exams served; when everything was seen the least served units fill the
  // form, so this never blocks a start. Adaptive sections pick item by item
  // and do not use it.
  const avoid = planned ? await seenBy(ctx.assessment.orgId, ctx.candidate.email, ctx.assessment.id) : undefined;
  if (!isObjectiveSection(s.section)) {
    const provisional = await provisionalLevel(attemptId);
    taskLevels = productiveTaskLevels(ctx.assessment.mode, ctx.assessment.claimedLevel, provisional, s.tasks);
    itemPlan = pickProductive(pool, taskLevels as Cefr[], rng, avoid);
  } else if (!s.adaptive) {
    itemPlan = planFixedSection(s, pool, ctx.assessment.mode, ctx.assessment.claimedLevel, ctx.assessment.config.difficultyOffset, rng, avoid);
  }
  return { itemPlan, taskLevels, poolEmpty: pool.length === 0 };
}

/**
 * A course test section (spec 2026-10-28): the invitation's form, whole, in
 * its own order. Nothing is drawn and nothing is avoided because the student
 * met it before, so two students on the same form meet the same questions in
 * the same order, and the objective sections, writing and speaking are served
 * alike. Every task is asked at the course's own level. A form with nothing in
 * this section plans nothing, and the section is skipped as an empty bank is.
 */
async function planCourseSection(ctx: ExamCandidateContext, s: SectionConfig): Promise<SectionPlan> {
  const course = await courseFormOf(ctx);
  if (!course) return { itemPlan: [], taskLevels: null, poolEmpty: true };
  const rows = await loadCourseForm(ctx.assessment.orgId, courseFormKey(course.key, course.form), s.section);
  const itemPlan = coursePlanOf(rows, s.section);
  const taskLevels = isObjectiveSection(s.section) ? null : productiveTaskLevels("COURSE_TEST", null, COURSE_TESTS[course.key].level, itemPlan.length);
  return { itemPlan, taskLevels, poolEmpty: false };
}

/**
 * A Teil module (plan 2026-12-04, P1.3, decisions D5 and D6): per non-deferred part of the module, per component, one
 * servable set, unseen by this student first (`drawTeilSets`); the plan is the drawn sets' items in template order,
 * a drawn set's partner (the other half of a split official task, partner.ts) right after it in its part.
 * A part without a servable set is left out (the result reports it missing); a module with nothing servable plans
 * nothing and is skipped as an empty bank is. Every writing or speaking task is asked at the exam's level. The
 * speaking module's clock is never shorter than its drawn tasks' own timers (`teilSpeakingMinutes`); a dialogue's
 * timer counts its partner audio and the per-turn overhead instead of the flat minute (step 6, D12).
 */
async function planTeilSection(ctx: ExamCandidateContext, s: SectionConfig, teil: ResolvedTeilConfig): Promise<SectionPlan> {
  const parts = teilModuleParts(teil, s.section);
  const { sets, partners, rows } = await loadServableSets(ctx.assessment.orgId, parts);
  if (sets.length === 0) return { itemPlan: [], taskLevels: null, poolEmpty: false };
  const seen = await teilSetsSeenBy(ctx.assessment.orgId, ctx.candidate.email, ctx.assessment.id);
  const draws = drawTeilSets({ parts, sets, partners, seen, rng: mulberry32(Math.floor(Math.random() * 2 ** 31)) });
  const itemPlan = teilItemPlan(draws, rows);
  const taskLevels = isObjectiveSection(s.section) ? null : itemPlan.map(() => teil.level);
  if (s.section !== "SPEAKING" || itemPlan.length === 0) return { itemPlan, taskLevels, poolEmpty: false };
  const tasks = await db.select({ content: items.content, key: items.answerKey, setId: items.teilSetId }).from(items).where(inArray(items.id, itemPlan));
  const partOfSet = new Map(draws.flatMap((d) => (d.setId ? [[d.setId, d] as const] : [])));
  const timers = tasks.flatMap((t) => {
    if (t.content.kind !== "SPEAKING") return [];
    const timer = { thinkSeconds: t.content.thinkSeconds, answerSeconds: t.content.answerSeconds };
    if (!t.content.dialog || t.key?.kind !== "DIALOG") return [timer];
    // A part the live partner may run (spec 2026-12-11): room for its extra moves and its slower turns.
    const draw = t.setId ? partOfSet.get(t.setId) : undefined;
    const live = !!draw && liveDialogFlagOn(process.env, draw.level, draw.part) ? liveReserveSeconds(t.content.dialog.turns) : 0;
    return [{ ...timer, extraSeconds: dialogExtraSeconds(t.key) + live }];
  });
  return { itemPlan, taskLevels, poolEmpty: false, minutes: teilSpeakingMinutes(s.durationMinutes, timers) };
}

/**
 * A Teil placement section (plan 2026-12-04-teil-placement, P1.1, T4 and T9): the route of `teilPlacementStage` from the
 * pooled estimate of the finished objective sections (grammar: A1 then B1, whatever the estimate), over the parts with
 * a servable set for every component; one set per part, unseen by this student first (`drawTeilSets`), in route order
 * (easy level first). Writing and speaking tasks are asked at the routed level. A speaking part draws among its sets
 * whose own timers fit the part's minutes (`preferFittingSets`), and among all its servable sets only when none fits.
 * The clock is the routed parts' template minutes; a speaking section's is never shorter than its drawn tasks' own
 * timers (`teilSpeakingMinutes`). Nothing servable plans nothing, and the section is skipped as an empty bank is.
 */
async function planTeilPlacementSection(ctx: ExamCandidateContext, attemptId: string, s: SectionConfig, tp: ResolvedTeilPlacement): Promise<SectionPlan> {
  const skill = skillOfSection(s.section);
  const sectionParts = tp.parts.filter((p) => p.skill === skill && !p.deferred);
  const { sets, partners, rows } = await loadServableSets(ctx.assessment.orgId, sectionParts);
  const stocked = (level: TeilLevel, partId: string) => {
    const part = sectionParts.find((p) => p.level === level && p.id === partId);
    return !!part && part.components.every((c) => sets.some((x) => x.level === level && x.part === partId && x.format === c.format));
  };
  const posterior = await provisionalPosterior(attemptId);
  const stage = teilPlacementStage(tp, s.section, posterior?.mean ?? null, stocked);
  if (stage.parts.length === 0) return { itemPlan: [], taskLevels: null, poolEmpty: false };
  // Speaking: the stocked official sets carry their printed preparation (up to 20 minutes at C1), so the draw prefers
  // the sets whose own timers fit the part's minutes (lead decision 2026-12-04). Writing tasks carry no timer.
  const routed = new Set(sets.filter((x) => stage.parts.some((p) => p.level === x.level && p.id === x.part)).map((x) => x.id));
  const timers = s.section === "SPEAKING" ? await placementTaskTimers(rows.filter((r) => routed.has(r.setId))) : null;
  const drawable = timers ? preferFittingSets(stage.parts, sets, (setId) => timers.bySet.get(setId) ?? []) : sets;
  const seen = await teilSetsSeenBy(ctx.assessment.orgId, ctx.candidate.email, ctx.assessment.id);
  const draws = drawTeilSets({ parts: stage.parts, sets: drawable, partners, seen, rng: mulberry32(Math.floor(Math.random() * 2 ** 31)) });
  const itemPlan = teilItemPlan(draws, rows);
  // Writing and speaking serve one level (T4), so every task is asked at it.
  const taskLevels = isObjectiveSection(s.section) ? null : itemPlan.map(() => stage.levels[0]);
  if (!timers || itemPlan.length === 0) return { itemPlan, taskLevels, poolEmpty: false, minutes: stage.minutes };
  // The placement's speaking parts are monologues (T3): each drawn task's think and answer time, no dialogue turns; a
  // part with no fitting set lets the clock follow its drawn task.
  return { itemPlan, taskLevels, poolEmpty: false, minutes: teilSpeakingMinutes(stage.minutes, itemPlan.flatMap((id) => timers.byItem.get(id) ?? [])) };
}

/** The speaking timers of the given plan rows' items, per item and per set (monologues: think and answer, no turns). */
async function placementTaskTimers(rows: readonly TeilPlanRow[]) {
  const ids = rows.map((r) => r.id);
  const tasks = ids.length ? await db.select({ id: items.id, content: items.content }).from(items).where(inArray(items.id, ids)) : [];
  const byItem = new Map<string, PlacementTaskTimer[]>();
  for (const t of tasks) if (t.content.kind === "SPEAKING") byItem.set(t.id, [{ thinkSeconds: t.content.thinkSeconds, answerSeconds: t.content.answerSeconds }]);
  const bySet = new Map<string, PlacementTaskTimer[]>();
  for (const r of rows) bySet.set(r.setId, [...(bySet.get(r.setId) ?? []), ...(byItem.get(r.id) ?? [])]);
  return { byItem, bySet };
}

/**
 * A two-sitting Teil exam whose second sitting has not begun and whose link's last day is past: the modules not
 * started stay not sat, so the attempt ends (plan D13). False for every other exam and while the link is open.
 */
async function sittingTwoClosed(ctx: ExamCandidateContext, attemptId: string, section: Section): Promise<boolean> {
  const teil = resolvedTeil(ctx.assessment.config);
  if (!teil || sittingOfSection(teil, section) !== 2 || Date.now() <= ctx.link.expiresAt.getTime()) return false;
  const runs = await runsOf(attemptId);
  return !runs.some((r) => r.startedAt && sittingOfSection(teil, r.section) === 2);
}

/**
 * Starts the current section. Idempotent: a second call, a double click or a
 * reload return the section as it is, and the deadline never moves.
 */
export async function startSection(ctx: ExamCandidateContext, position: number): Promise<StartResult> {
  const current = await currentSection(ctx);
  if (!current) return { ok: false, code: "NO_SECTION" };
  if (!(await readyForExam(ctx, current.attempt, current.config.section))) return { ok: false, code: "NOT_READY" };
  if (current.position !== position) return { ok: false, code: "SECTION_MISMATCH" };
  if (current.run?.startedAt) return { ok: true };
  if (await sittingTwoClosed(ctx, current.attempt.id, current.config.section)) {
    await finishAttempt(current.attempt.id);
    return { ok: false, code: "NO_SECTION" };
  }

  const s = current.config;
  const teil = resolvedTeil(ctx.assessment.config);
  const placement = teil ? null : resolvedTeilPlacement(ctx.assessment.config);
  const { itemPlan, taskLevels, poolEmpty, minutes } = teil
    ? await planTeilSection(ctx, s, teil)
    : placement
      ? await planTeilPlacementSection(ctx, current.attempt.id, s, placement)
      : ctx.assessment.mode === "COURSE_TEST"
        ? await planCourseSection(ctx, s)
        : await planDrawnSection(ctx, current.attempt.id, s);
  if ((itemPlan && itemPlan.length === 0) || poolEmpty) {
    // The bank lost these items after the invitation (retired, rejected).
    // Skip the section rather than trap the student in front of it; the
    // report shows it as SKIPPED and the teacher sees why.
    const now = new Date();
    await db
      .insert(sectionRuns)
      .values({ attemptId: current.attempt.id, section: s.section, orderIndex: current.position, startedAt: now, deadlineAt: now, submittedAt: now, completion: "SKIPPED", stopReason: "BANK_EMPTY" })
      .onConflictDoNothing();
    const runs = await runsOf(current.attempt.id);
    const enabled = enabledSections(ctx.assessment.config).map((x) => x.section);
    if (enabled.every((sec) => runs.find((r) => r.section === sec)?.submittedAt)) await finishAttempt(current.attempt.id);
    return { ok: true };
  }

  const now = new Date();
  const deadlineAt = new Date(now.getTime() + (minutes ?? s.durationMinutes) * 60_000);
  await db
    .insert(sectionRuns)
    .values({
      attemptId: current.attempt.id,
      section: s.section,
      orderIndex: current.position,
      startedAt: now,
      deadlineAt,
      itemPlan,
      taskLevels,
      navigable: isNavigableRun(s.section, itemPlan !== null),
    })
    .onConflictDoUpdate({
      target: [sectionRuns.attemptId, sectionRuns.section],
      // Only fills a run that exists without a start (should not happen); a
      // started run keeps its clock.
      set: { startedAt: sql`coalesce(${sectionRuns.startedAt}, excluded.started_at)`, deadlineAt: sql`coalesce(${sectionRuns.deadlineAt}, excluded.deadline_at)` },
    });
  if (!current.attempt.startedAt) {
    await db.update(attempts).set({ startedAt: now }).where(eq(attempts.id, current.attempt.id));
  }
  await db
    .update(assessmentLinks)
    .set({ status: "IN_PROGRESS" })
    .where(and(eq(assessmentLinks.id, ctx.link.id), eq(assessmentLinks.status, "NOT_STARTED")));
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Items
// ---------------------------------------------------------------------------

/**
 * The item as served. Inside a transaction pass its `x` (see loadPool).
 *
 * In a Teil exam (`teil` given, plan P1.4) an item of a Teil set also carries its set (`ItemSnapshot.teil`); its text's
 * kind is read from the text itself (D18: audio or speakers make it a recording, anything else is read, whatever
 * section the import wrote), and a recording without its own play limit gets the frozen part's plays. A text's
 * pictures travel with it in every exam. Without `teil` the snapshot is exactly what it always was. A Teil placement
 * passes its frozen parts the same way (`servedTeilOf`).
 */
export async function buildSnapshot(itemId: string, x: Executor = db, teil: TeilPartsOf | null = null): Promise<ItemSnapshot> {
  const [row] = await x
    .select({
      item: items,
      stimulus: stimuli,
      set: { key: teilSets.key, level: teilSets.level, part: teilSets.part, format: teilSets.format, source: teilSets.source, title: teilSets.title, instruction: teilSets.instruction },
    })
    .from(items)
    .leftJoin(stimuli, eq(stimuli.id, items.stimulusId))
    .leftJoin(teilSets, eq(teilSets.id, items.teilSetId))
    .where(eq(items.id, itemId));
  const { item, stimulus, set } = row;
  const tag: TeilItemTag | null =
    teil && set && item.teilSetId
      ? {
          setId: item.teilSetId,
          setKey: set.key,
          source: set.source,
          level: set.level as TeilLevel,
          part: set.part,
          format: set.format as TeilItemTag["format"],
          title: set.title,
          instruction: set.instruction,
          order: item.teilOrder,
        }
      : null;
  const frozenPart = tag ? teil?.parts.find((p) => p.id === set!.part && p.level === set!.level) : undefined;
  const spoken = !!stimulus && (!!stimulus.audioKey || (stimulus.speakers?.length ?? 0) > 0);
  return {
    id: item.id,
    section: item.section,
    level: item.level,
    difficulty: item.difficulty,
    type: item.type,
    skillTag: item.skillTag,
    stimulusId: item.stimulusId,
    orderInStimulus: item.orderInStimulus,
    prompt: item.prompt,
    content: item.content,
    key: item.answerKey,
    rubric: item.rubric ?? null,
    points: item.points,
    stimulus: stimulus
      ? {
          id: stimulus.id,
          section: tag ? (spoken ? "LISTENING" : "READING") : (stimulus.section as "READING" | "LISTENING"),
          level: stimulus.level,
          title: stimulus.title,
          body: stimulus.body,
          audioKey: stimulus.audioKey,
          audioDurationMs: stimulus.audioDurationMs,
          maxPlays: tag && stimulus.maxPlays === null ? (frozenPart?.plays ?? null) : stimulus.maxPlays,
          ...(stimulus.images?.length ? { images: stimulus.images } : {}),
        }
      : null,
    ...(tag ? { teil: tag } : {}),
  };
}

/** Applies section-level overrides (think / answer time, takes) to a productive item. */
function applyOverrides(snapshot: ItemSnapshot, s: SectionConfig): ItemSnapshot {
  if (snapshot.content.kind !== "SPEAKING") return snapshot;
  return {
    ...snapshot,
    content: {
      ...snapshot.content,
      thinkSeconds: s.thinkSeconds ?? snapshot.content.thinkSeconds,
      answerSeconds: s.answerSeconds ?? snapshot.content.answerSeconds,
      maxTakes: s.maxTakes ?? snapshot.content.maxTakes,
    },
  };
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** The frozen parts `buildSnapshot` tags a Teil set's item from: a Teil exam's, or a Teil placement's. */
type TeilPartsOf = { parts: readonly TeilFrozenPart[] };

/** What `serve` tags with: a Teil exam's parts, or a Teil placement's (`placement`: its parts read "Teil 1", "Teil 2"). */
type ServedTeil = TeilPartsOf & { placement?: true };

/** The frozen parts a snapshot's items are tagged from (plan 2026-12-04-teil-placement, P1.2), or null for an old exam. */
function servedTeilOf(cfg: BlueprintConfig): ServedTeil | null {
  const teil = resolvedTeil(cfg);
  if (teil) return teil;
  const tp = resolvedTeilPlacement(cfg);
  return tp ? { parts: tp.parts, placement: true } : null;
}

/**
 * A Teil placement item with the label its part shows the candidate (T4, conflict 7): "Teil n" by the order the run's
 * sets were first served in, counting the items served before (`earlier`, in sequence order). `earlier` grows by it.
 */
function placementLabelled(snapshot: ItemSnapshot, earlier: ItemSnapshot[]): ItemSnapshot {
  const labelled = withPlacementLabels([...earlier, snapshot]).at(-1)!;
  earlier.push(labelled);
  return labelled;
}

async function serve(tx: Tx, runId: string, itemIds: string[], startSequence: number, s: SectionConfig, teil: ServedTeil | null) {
  const rng = mulberry32(Math.floor(Math.random() * 2 ** 31));
  let sequence = startSequence;
  const earlier = teil?.placement
    ? (await tx.select({ snapshot: itemResponses.itemSnapshot }).from(itemResponses).where(eq(itemResponses.sectionRunId, runId)).orderBy(asc(itemResponses.sequence))).map((r) => r.snapshot)
    : null;
  for (const itemId of itemIds) {
    const built = applyOverrides(await buildSnapshot(itemId, tx, teil), s);
    const snapshot = earlier ? placementLabelled(built, earlier) : built;
    await tx
      .insert(itemResponses)
      .values({
        sectionRunId: runId,
        itemId,
        sequence,
        itemSnapshot: snapshot,
        presentation: makePresentation(snapshot, rng),
      })
      .onConflictDoNothing();
    await tx.update(items).set({ exposureCount: sql`${items.exposureCount} + 1` }).where(eq(items.id, itemId));
    sequence += 1;
  }
}

function sectionConfigFor(ctx: ExamCandidateContext, section: Section): SectionConfig {
  const s = ctx.assessment.config.sections.find((x) => x.section === section);
  if (!s) throw new Error(`section ${section} is not in this exam`);
  return s;
}

/**
 * The item the student should see now, creating it if needed. Returns null
 * when the section has nothing left to serve.
 */
export async function ensureCurrentItem(ctx: ExamCandidateContext, runId: string): Promise<CandidateItem | null> {
  const servedId = await db.transaction(async (tx) => {
    const [run] = await tx.select().from(sectionRuns).where(eq(sectionRuns.id, runId)).for("update");
    if (!run || run.submittedAt) return null;
    const s = sectionConfigFor(ctx, run.section);
    const responses = await tx
      .select()
      .from(itemResponses)
      .where(eq(itemResponses.sectionRunId, runId))
      .orderBy(asc(itemResponses.sequence));
    const open = responses.find((r) => !r.answeredAt && !r.notReached);
    if (open) return open.id;

    const nextSequence = responses.length + 1;
    if (run.itemPlan) {
      const next = run.itemPlan[responses.length];
      if (!next) return null;
      await serve(tx, runId, [next], nextSequence, s, servedTeilOf(ctx.assessment.config));
    } else {
      const cfg = adaptiveConfigFor(s, ctx.assessment.mode, ctx.assessment.claimedLevel);
      const state = replay(
        cfg,
        responses.map((r) => replayResponseOf(r, weighsTexts(s))),
      );
      const pool = await loadPool(ctx.assessment.orgId, run.section, tx);
      const stop = shouldStop(state, cfg, poolLeft(pool, state));
      if (stop) {
        await tx.update(sectionRuns).set({ stopReason: stop }).where(eq(sectionRuns.id, runId));
        return null;
      }
      // The opening texts (GRAMMAR with texts, cTestLevels or cTest) come first; the engine never picks one.
      const next = nextAdaptiveItems(s, ctx.assessment.mode, ctx.assessment.claimedLevel, state, pool, cfg, mulberry32(Math.floor(Math.random() * 2 ** 31)));
      if (!next) return null;
      await serve(tx, runId, next.itemIds, nextSequence, s, resolvedTeil(ctx.assessment.config));
    }
    const [created] = await tx
      .select({ id: itemResponses.id })
      .from(itemResponses)
      .where(and(eq(itemResponses.sectionRunId, runId), eq(itemResponses.sequence, nextSequence)));
    return created?.id ?? null;
  });
  if (!servedId) return null;
  return candidateItemFor(ctx, servedId);
}

/**
 * A navigable run serves its whole plan at once, in plan order (sequence n is
 * the plan's n-th item), so the student can move to any of them. Idempotent
 * under the run's row lock; a reload serves nothing new.
 */
async function serveWholePlan(ctx: ExamCandidateContext, runId: string) {
  await db.transaction(async (tx) => {
    const [run] = await tx.select().from(sectionRuns).where(eq(sectionRuns.id, runId)).for("update");
    if (!run || run.submittedAt || !run.itemPlan) return;
    const served = await tx.select({ itemId: itemResponses.itemId }).from(itemResponses).where(eq(itemResponses.sectionRunId, runId));
    if (served.length >= run.itemPlan.length) return;
    const have = new Set(served.map((r) => r.itemId));
    await serve(tx, runId, run.itemPlan.filter((id) => !have.has(id)), served.length + 1, sectionConfigFor(ctx, run.section), servedTeilOf(ctx.assessment.config));
  });
}

/**
 * What a navigable section shows: the item under the stored cursor (or the
 * review step), and one progress cell per item. Null when nothing was served.
 */
async function navigableView(
  ctx: ExamCandidateContext,
  runId: string,
): Promise<{
  entries: NavEntry[];
  item: CandidateItem | null;
  group: CandidateItem[] | null;
  blocks: PageBlock[] | null;
  listening: ListeningPosition | null;
  review: boolean;
} | null> {
  await serveWholePlan(ctx, runId);
  const [run] = await db.select().from(sectionRuns).where(eq(sectionRuns.id, runId));
  const rows = await db
    .select({ id: itemResponses.id, sequence: itemResponses.sequence, snapshot: itemResponses.itemSnapshot, answer: itemResponses.answer, flagged: itemResponses.flagged })
    .from(itemResponses)
    .where(eq(itemResponses.sectionRunId, runId))
    .orderBy(asc(itemResponses.sequence));
  const sequence = currentSequence(run.navCursor, rows.map((r) => r.sequence));
  if (sequence === null) return null;
  // A Teil placement's strip names its parts as the candidate sees them ("Teil 1"), never the official part (conflict 7).
  const entries = navEntries(
    rows.map((r) => ({ sequence: r.sequence, content: r.snapshot.content, answer: r.answer ?? null, flagged: r.flagged, part: r.snapshot.teil?.candidateLabel ?? r.snapshot.teil?.part })),
  );
  const item = run.navReview ? null : await candidateItemFor(ctx, rows.find((r) => r.sequence === sequence)!.id);
  const page = item ? await pageGroup(ctx, runId, item.sequence, false) : { group: null, blocks: null };
  const listening = page.group ? recordingPosition(rows, sequence) : null;
  return { entries, item, group: page.group, blocks: page.blocks, listening, review: run.navReview };
}

/** Where the recording of the item at `sequence` sits among the run's recordings (a twin of a part page counts once). */
function recordingPosition(rows: ReadonlyArray<{ sequence: number; snapshot: ItemSnapshot }>, sequence: number): ListeningPosition | null {
  const recordings = recordingRows(rows);
  return listeningPosition(recordings, recordings.find((r) => r.sequence === sequence)?.stimulusId ?? null);
}

/** A run's served items as the page grouping reads them (page-group.ts). */
async function pageRows(runId: string) {
  const rows = await db
    .select({ id: itemResponses.id, sequence: itemResponses.sequence, snapshot: itemResponses.itemSnapshot, answeredAt: itemResponses.answeredAt, notReached: itemResponses.notReached })
    .from(itemResponses)
    .where(eq(itemResponses.sectionRunId, runId))
    .orderBy(asc(itemResponses.sequence));
  return rows.map((r) => ({ ...r, open: !r.answeredAt && !r.notReached }));
}

/**
 * The questions on one page with the item at `sequence` (itself included), in order (page-group.ts): a Teil exam's
 * reading or listening part (every set drawn for it), else one listening recording. `group` is null when the item has
 * a page of its own. `blocks` splits a Teil part page by its texts or recordings, a text or recording two sets share
 * (twins) once; a recording's place among the section's recordings is given only where the whole plan is served (not
 * `openOnly`). A shared recording shows the plays left of its most played twin (a play counts on every twin,
 * `recordPlay`). `openOnly` (one-way sections) leaves out items already closed. Every item goes through
 * `candidateItemFor`.
 */
async function pageGroup(
  ctx: ExamCandidateContext,
  runId: string,
  sequence: number,
  openOnly: boolean,
): Promise<{ group: CandidateItem[] | null; blocks: PageBlock[] | null }> {
  const rows = await pageRows(runId);
  const page = pageGroupOf(rows, sequence, openOnly);
  if (!page) return { group: null, blocks: null };
  const group = await Promise.all(page.members.map((r) => candidateItemFor(ctx, r.id)));
  if (!page.teilPart) return { group, blocks: null };
  const parts = pageBlocks(page.members);
  for (const b of parts) {
    if (b.stimulusIds.length < 2) continue;
    const shared = group.filter((g) => b.members.some((m) => m.sequence === g.sequence));
    const left = Math.min(...shared.map((g) => (g.stimulus?.kind === "LISTENING" ? g.stimulus.playsLeft : Infinity)));
    for (const g of shared) if (g.stimulus?.kind === "LISTENING" && Number.isFinite(left)) g.stimulus = { ...g.stimulus, playsLeft: left };
  }
  const blocks = parts.map((b) => ({
    sequences: b.members.map((m) => m.sequence),
    listening: !openOnly && b.members[0].snapshot.stimulus?.section === "LISTENING" ? recordingPosition(rows, b.members[0].sequence) : null,
  }));
  return { group, blocks };
}

/**
 * The other ids of the recording a play of the item at `sequence` is for, when its Teil part page shows that recording
 * once for two sets (page-group.ts, twins); empty for any other item.
 */
export async function twinRecordingsOf(run: SectionRun, sequence: number): Promise<string[]> {
  return twinStimulusIds(await pageRows(run.id), sequence, !run.navigable);
}

export async function candidateItemFor(ctx: ExamCandidateContext, responseId: string): Promise<CandidateItem> {
  const [row] = await db
    .select({ response: itemResponses, run: sectionRuns })
    .from(itemResponses)
    .innerJoin(sectionRuns, eq(sectionRuns.id, itemResponses.sectionRunId))
    .where(eq(itemResponses.id, responseId));
  const snap = row.response.itemSnapshot;
  let takesUsed: number | undefined;
  if (snap.type === "SPEAKING_PROMPT") {
    const { takeCount } = await import("@/lib/candidate-media");
    takesUsed = await takeCount(row.response.id);
  }
  return toCandidateItem(snap, row.response.presentation, row.response.answer ?? null, row.response.sequence, {
    maxPlays: ctx.assessment.config.listening.maxPlays,
    playsUsed: snap.stimulusId ? (row.run.stimulusPlays[snap.stimulusId] ?? 0) : 0,
    takesUsed,
  });
}

type SectionRun = typeof sectionRuns.$inferSelect;
type ItemResponse = typeof itemResponses.$inferSelect;

type SectionRefusal = "NO_SECTION" | "NOT_READY" | "SECTION_MISMATCH" | "SECTION_NOT_STARTED" | "SECTION_EXPIRED";

export type SectionCheck = { ok: true; run: SectionRun } | { ok: false; code: SectionRefusal };

export type WriteCheck = { ok: true; run: SectionRun; response: ItemResponse } | { ok: false; code: SectionRefusal | "ITEM_MISMATCH" };

/** The section the request names is the open one, started, and inside its clock. */
export async function checkSection(ctx: ExamCandidateContext, position: unknown): Promise<SectionCheck> {
  const current = await currentSection(ctx);
  if (!current) return { ok: false, code: "NO_SECTION" };
  if (!(await readyForExam(ctx, current.attempt, current.config.section))) return { ok: false, code: "NOT_READY" };
  if (current.position !== position) return { ok: false, code: "SECTION_MISMATCH" };
  const run = current.run;
  if (!run?.startedAt || !run.deadlineAt) return { ok: false, code: "SECTION_NOT_STARTED" };
  if (Date.now() > run.deadlineAt.getTime() + SUBMIT_SLACK_MS) return { ok: false, code: "SECTION_EXPIRED" };
  return { ok: true, run };
}

const navTarget = (r: ItemResponse | undefined): NavTarget | null =>
  r ? { sequence: r.sequence, answered: !!r.answeredAt, notReached: r.notReached } : null;

async function responseAt(runId: string, sequence: number): Promise<ItemResponse | undefined> {
  const [response] = await db
    .select()
    .from(itemResponses)
    .where(and(eq(itemResponses.sectionRunId, runId), eq(itemResponses.sequence, sequence)));
  return response;
}

/**
 * Every write names the section position and item sequence it believes it is
 * on. If the server disagrees (a second tab, a stale screen) the write is
 * refused rather than landing on the wrong item. A one-way section takes
 * writes on its first open item only; a navigable one on any open item.
 */
export async function checkWrite(ctx: ExamCandidateContext, position: unknown, sequence: unknown): Promise<WriteCheck> {
  const section = await checkSection(ctx, position);
  if (!section.ok) return section;
  return checkItem(section.run, sequence);
}

/** The item half of checkWrite, for a run that already passed checkSection. */
export async function checkItem(run: SectionRun, sequence: unknown): Promise<WriteCheck> {
  if (typeof sequence !== "number") return { ok: false, code: "ITEM_MISMATCH" };
  const response = await responseAt(run.id, sequence);
  let firstOpen: number | null = null;
  let sharesTestlet = false;
  if (!run.navigable) {
    const [row] = await db
      .select({ sequence: itemResponses.sequence, snapshot: itemResponses.itemSnapshot })
      .from(itemResponses)
      .where(and(eq(itemResponses.sectionRunId, run.id), isNull(itemResponses.answeredAt), eq(itemResponses.notReached, false)))
      .orderBy(asc(itemResponses.sequence))
      .limit(1);
    firstOpen = row?.sequence ?? null;
    // A page is answered together (a listening testlet, a Teil set): its other open items share the first one's turn.
    sharesTestlet = !!row && !!response && sharesPage(row.snapshot, response.itemSnapshot);
  }
  if (!response || !canWrite({ navigable: run.navigable, target: navTarget(response), firstOpen, sharesTestlet })) return { ok: false, code: "ITEM_MISMATCH" };
  return { ok: true, run, response };
}

/**
 * Moves a navigable section's screen to one of its items, or to the review
 * step. Refused (false) in a one-way section and for an item the run does not
 * have. Moving never scores anything.
 */
export async function moveTo(run: SectionRun, to: unknown): Promise<boolean> {
  const rows = await db.select({ sequence: itemResponses.sequence }).from(itemResponses).where(eq(itemResponses.sectionRunId, run.id));
  const move = decideMove({ navigable: run.navigable, to, sequences: rows.map((r) => r.sequence) });
  if (!move.ok) return false;
  await db
    .update(sectionRuns)
    .set(move.review ? { navReview: true } : { navCursor: move.cursor, navReview: false })
    .where(and(eq(sectionRuns.id, run.id), isNull(sectionRuns.submittedAt)));
  return true;
}

/** Marks or unmarks an item to come back to. Navigable sections only; the score never sees it. */
export async function setFlag(run: SectionRun, sequence: unknown, flagged: boolean): Promise<boolean> {
  const response = typeof sequence === "number" ? await responseAt(run.id, sequence) : undefined;
  if (!response || !canFlag({ navigable: run.navigable, target: navTarget(response) })) return false;
  await db
    .update(itemResponses)
    .set({ flagged })
    .where(and(eq(itemResponses.id, response.id), isNull(itemResponses.answeredAt)));
  return true;
}

const MAX_TEXT = 20_000;

/**
 * A dialogue item (Teil format DIALOG, plan 2026-12-04 step 6): its answer is `answer.turns`, written only by the
 * dialogue server under the row lock (src/server/dialog-turn.ts), never by an autosave or a commit.
 */
const isDialogItem = (snapshot: ItemSnapshot): boolean => snapshot.content.kind === "SPEAKING" && !!snapshot.content.dialog;

/**
 * Keeps only the answer fields that make sense for the item, trimmed to size. The server-written parts of the
 * previous answer stay as they are: the recording and a dialogue's turns. For a dialogue the client's text, typed
 * alternative and turns are ignored (P1.4).
 */
export function sanitizeAnswer(
  snapshot: ItemSnapshot,
  raw: unknown,
  previous: ItemAnswer | null,
  presentation: Presentation = {},
): ItemAnswer {
  const a = { ...((raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>) };
  // The browser answers with the aliased ids it was shown.
  if (Array.isArray(a.choiceIds))
    a.choiceIds = a.choiceIds.map((x) => (typeof x === "string" ? unalias(presentation, x) : null)).filter(Boolean);
  if (a.matches && typeof a.matches === "object")
    a.matches = Object.fromEntries(
      Object.entries(a.matches as Record<string, unknown>).map(([k, v]) => [k, typeof v === "string" ? unalias(presentation, v) : null]),
    );
  const c = snapshot.content;
  const out: ItemAnswer = {};
  if (c.kind === "CHOICE" && Array.isArray(a.choiceIds)) {
    const valid = new Set(c.options.map((o) => o.id));
    const ids = [...new Set(a.choiceIds.filter((x): x is string => typeof x === "string" && valid.has(x)))];
    out.choiceIds = snapshot.type === "SINGLE_CHOICE" ? ids.slice(0, 1) : ids;
  }
  if (c.kind === "TFNG" && a.tfng && typeof a.tfng === "object") {
    out.tfng = {};
    for (const s of c.statements) {
      const v = (a.tfng as Record<string, unknown>)[s.id];
      if (v === "R" || v === "F" || (v === "NG" && !c.twoWay)) out.tfng[s.id] = v;
    }
  }
  if (c.kind === "GAP" && a.gaps && typeof a.gaps === "object") {
    out.gaps = {};
    for (const g of c.gaps) {
      const v = (a.gaps as Record<string, unknown>)[g.id];
      if (typeof v === "string") out.gaps[g.id] = v.slice(0, 200);
    }
  }
  if (c.kind === "MATCHING" && a.matches && typeof a.matches === "object") {
    out.matches = {};
    const rights = new Set(c.right.map((r) => r.id));
    for (const l of c.left) {
      const v = (a.matches as Record<string, unknown>)[l.id];
      if (typeof v === "string" && rights.has(v)) out.matches[l.id] = v;
    }
  }
  const dialog = isDialogItem(snapshot);
  const typedSpeaking = c.kind === "SPEAKING" && !dialog && a.usedTextAlternative === true;
  if ((c.kind === "SHORT_TEXT" || c.kind === "WRITING" || typedSpeaking) && typeof a.text === "string") {
    out.text = a.text.slice(0, c.kind === "SHORT_TEXT" ? c.maxChars : MAX_TEXT);
  }
  // The recording is attached by the upload route, never by the client.
  if (previous?.mediaAssetId) out.mediaAssetId = previous.mediaAssetId;
  if (typedSpeaking) out.usedTextAlternative = true;
  // A dialogue's turns are the dialogue server's (D5): kept as stored, whatever the client sent.
  if (previous?.turns) out.turns = previous.turns;
  return out;
}

export async function saveDraft(ctx: ExamCandidateContext, response: typeof itemResponses.$inferSelect, raw: unknown) {
  const answer = sanitizeAnswer(response.itemSnapshot, raw, response.answer ?? null, response.presentation);
  // A dialogue has nothing a draft could add, and a write from this earlier read could drop a turn stored meanwhile.
  if (isDialogItem(response.itemSnapshot)) return answer;
  // An autosave still in flight after "continue" must not overwrite the committed answer.
  await db
    .update(itemResponses)
    .set({ answer, updatedAt: new Date() })
    .where(and(eq(itemResponses.id, response.id), isNull(itemResponses.answeredAt)));
  return answer;
}

/**
 * Scores and closes one item. Never tells the student whether it was right.
 * In a navigable section nothing closes before the section does: "save and
 * continue" keeps the answer as a draft and moves to the next item, or to the
 * review step after the last one.
 */
export async function commitAnswer(
  ctx: ExamCandidateContext,
  run: typeof sectionRuns.$inferSelect,
  response: typeof itemResponses.$inferSelect,
  raw: unknown,
) {
  if (run.navigable) {
    if (raw !== undefined) await saveDraft(ctx, response, raw);
    const rows = await db.select({ sequence: itemResponses.sequence }).from(itemResponses).where(eq(itemResponses.sectionRunId, run.id));
    await moveTo(run, neighbour(rows.map((r) => r.sequence), response.sequence, 1) ?? "REVIEW");
    return;
  }
  const snap = response.itemSnapshot;
  const answer = raw === undefined ? (response.answer ?? {}) : sanitizeAnswer(snap, raw, response.answer ?? null, response.presentation);
  await scoreAndClose(ctx, run, response.id, snap, answer);
}

async function scoreAndClose(
  ctx: ExamCandidateContext,
  run: typeof sectionRuns.$inferSelect,
  responseId: string,
  snap: ItemSnapshot,
  answer: ItemAnswer,
) {
  const scored = scoreItem(snap.type, snap.content, snap.key, answer);
  const closed = await db
    .update(itemResponses)
    .set({
      // A dialogue's answer stays as the dialogue server wrote it: this request's copy may predate a turn's recording.
      ...(isDialogItem(snap) ? {} : { answer }),
      answeredAt: new Date(),
      score: scored?.score ?? null,
      isCorrect: scored?.correct ?? null,
      updatedAt: new Date(),
    })
    .where(and(eq(itemResponses.id, responseId), isNull(itemResponses.answeredAt)))
    .returning({ id: itemResponses.id });
  // A double click commits once; the second request changes nothing.
  if (scored && closed.length) await updateTheta(ctx, run, responseId);
}

/** Stores the running estimate after each objective answer, for the teacher's trajectory chart. */
async function updateTheta(ctx: ExamCandidateContext, run: typeof sectionRuns.$inferSelect, responseId: string) {
  const s = sectionConfigFor(ctx, run.section);
  const cfg = adaptiveConfigFor(s, ctx.assessment.mode, ctx.assessment.claimedLevel);
  const rows = await db.select().from(itemResponses).where(eq(itemResponses.sectionRunId, run.id));
  const state = replay(
    cfg,
    rows.map((r) => replayResponseOf(r, weighsTexts(s))),
  );
  await db
    .update(itemResponses)
    .set({ thetaAfter: state.posterior.mean, seAfter: state.posterior.sd })
    .where(eq(itemResponses.id, responseId));
}

/**
 * Closes a section. Used by the submit route, by the clock (cron and state
 * reads) and when the engine runs out of items. Idempotent.
 *
 * - A served item with a draft answer is scored as it stands: autosaved work counts.
 * - Fixed forms: planned items never reached are recorded and scored 0, so
 *   stopping early cannot beat answering.
 * - Writing and speaking answers get a grading row and go to the AI queue.
 */
export async function closeSectionRun(runId: string, reason: "DONE" | "SUBMIT" | "EXPIRED") {
  const claimed = await db
    .update(sectionRuns)
    .set({ submittedAt: new Date() })
    .where(and(eq(sectionRuns.id, runId), isNull(sectionRuns.submittedAt)))
    .returning();
  if (claimed.length === 0) return;
  const run = claimed[0];

  const [ctxRow] = await db
    .select({ exam: examAssessments })
    .from(attempts)
    .innerJoin(examAssessments, eq(examAssessments.assessmentId, attempts.assessmentId))
    .where(eq(attempts.id, run.attemptId));
  const cfg = ctxRow.exam.blueprintSnapshot;
  const s = cfg.sections.find((x) => x.section === run.section)!;
  const mode = ctxRow.exam.mode;
  const claimedLevel = ctxRow.exam.claimedLevel;

  const responses = await db.select().from(itemResponses).where(eq(itemResponses.sectionRunId, runId));
  for (const r of responses.filter((x) => !x.answeredAt && !x.notReached)) {
    const snap = r.itemSnapshot;
    const answer = r.answer ?? {};
    const scored = scoreItem(snap.type, snap.content, snap.key, answer);
    // A navigable section presents every item, so a blank one was seen and left
    // empty: it closes as an answered blank, not as "not reached". An adaptive
    // section only serves what it needs, so an unanswered open item there stays
    // not reached.
    const blankSeen = run.navigable && !hasAnswer(snap.type, answer);
    await db
      .update(itemResponses)
      .set({
        answeredAt: hasAnswer(snap.type, answer) || blankSeen ? new Date() : null,
        notReached: !hasAnswer(snap.type, answer) && !run.navigable,
        score: scored ? (hasAnswer(snap.type, answer) ? scored.score : 0) : null,
        isCorrect: scored ? scored.correct && hasAnswer(snap.type, answer) : null,
      })
      .where(eq(itemResponses.id, r.id));
  }
  if (run.itemPlan) {
    const served = new Set(responses.map((r) => r.itemId));
    const objective = isObjectiveSection(run.section);
    let sequence = responses.length + 1;
    for (const itemId of run.itemPlan.filter((id) => !served.has(id))) {
      const snapshot = await buildSnapshot(itemId, db, servedTeilOf(cfg));
      await db
        .insert(itemResponses)
        .values({
          sectionRunId: runId,
          itemId,
          sequence,
          itemSnapshot: snapshot,
          notReached: true,
          score: objective ? 0 : null,
          isCorrect: objective ? false : null,
        })
        .onConflictDoNothing();
      sequence += 1;
    }
  }

  const all = await db.select().from(itemResponses).where(eq(itemResponses.sectionRunId, runId));
  let thetaMean: number | null = null;
  let thetaSd: number | null = null;
  let stopReason = run.stopReason;
  if (isObjectiveSection(run.section) && resolvedTeilPlacement(cfg)) {
    // A Teil placement section: one observation per Teil item, by its units and its format's guessing floor (T6).
    ({ mean: thetaMean, sd: thetaSd } = await writePlacementEstimate(all, s, run.navigable));
  } else if (isObjectiveSection(run.section)) {
    const acfg = adaptiveConfigFor(s, mode, claimedLevel);
    const state = replay(
      acfg,
      all.map((r) => replayResponseOf(r, weighsTexts(s))),
    );
    thetaMean = state.posterior.mean;
    thetaSd = state.posterior.sd;
    // A navigable section scores everything at once, so the teacher's
    // trajectory chart is drawn here, in the order the items were served.
    if (run.navigable) await writeTrajectory(all, { mean: acfg.priorMean, sd: acfg.priorSd }, weighsTexts(s));
    const answered = all.filter((r) => r.answeredAt).length;
    if (s.adaptive && answered < s.minItems) {
      stopReason = "INSUFFICIENT";
      // Items the student never reached count as wrong, at the difficulty the
      // engine was about to ask. Otherwise stopping at once would leave the
      // estimate at the starting prior (B1, or the claim) and beat answering.
      const observations = all
        .filter((r) => r.score !== null)
        .map((r) => observationOf(r.itemSnapshot, r.score as number, weighsTexts(s)));
      const missing = s.minItems - answered;
      for (let i = 0; i < missing; i++) observations.push({ b: state.posterior.mean, score: 0 });
      const post = eap(observations, { mean: acfg.priorMean, sd: acfg.priorSd });
      thetaMean = post.mean;
      thetaSd = post.sd;
    }
  }
  // A blank closed in a navigable section has answeredAt set but no answer: still PARTIAL.
  const unanswered = all.filter((r) => !r.answeredAt || !hasAnswer(r.itemSnapshot.type, r.answer ?? {})).length;
  await db
    .update(sectionRuns)
    .set({
      completion: reason === "EXPIRED" ? "EXPIRED" : unanswered > 0 ? "PARTIAL" : "COMPLETE",
      wasLate: reason === "EXPIRED",
      thetaMean,
      thetaSd,
      stopReason,
    })
    .where(eq(sectionRuns.id, runId));

  if (!isObjectiveSection(run.section)) {
    const { openGradings } = await import("@/lib/exam-results");
    await openGradings(runId);
  }

  // The last section closes the attempt.
  const runs = await runsOf(run.attemptId);
  const enabled = cfg.sections.filter((x) => x.enabled).map((x) => x.section);
  const allDone = enabled.every((sec) => runs.find((r) => r.section === sec)?.submittedAt);
  if (allDone) await finishAttempt(run.attemptId);
  else {
    const { recomputeResult } = await import("@/lib/exam-results");
    await recomputeResult(run.attemptId);
  }
}

/** The running estimate after each scored item, in sequence order; blanks count as wrong, as in the final estimate. */
async function writeTrajectory(rows: ItemResponse[], prior: Posterior, weighTexts: boolean) {
  const observations: Observation[] = [];
  for (const r of [...rows].sort((a, b) => a.sequence - b.sequence)) {
    if (r.score === null) continue;
    observations.push(observationOf(r.itemSnapshot, r.score, weighTexts));
    const post = eap(observations, prior);
    await db.update(itemResponses).set({ thetaAfter: post.mean, seAfter: post.sd }).where(eq(itemResponses.id, r.id));
  }
}

/**
 * A Teil placement section's estimate (plan 2026-12-04-teil-placement, P1.3): `teilPlacementRunEstimate` over its
 * scored items, the same rule `reestimateRun` applies after a teacher's change; a navigable section also gets the
 * teacher's trajectory chart from the same observations. Returns the section's posterior.
 */
async function writePlacementEstimate(rows: ItemResponse[], s: SectionConfig, navigable: boolean): Promise<Posterior> {
  const { posterior, trajectory } = teilPlacementRunEstimate(rows, s);
  if (navigable) for (const t of trajectory) await db.update(itemResponses).set({ thetaAfter: t.mean, seAfter: t.sd }).where(eq(itemResponses.id, t.id));
  return posterior;
}

export async function finishAttempt(attemptId: string) {
  const updated = await db
    .update(attempts)
    .set({ completedAt: new Date() })
    .where(and(eq(attempts.id, attemptId), isNull(attempts.completedAt)))
    .returning();
  const [attempt] = updated.length ? updated : await db.select().from(attempts).where(eq(attempts.id, attemptId));
  await db
    .update(assessmentLinks)
    .set({ status: "COMPLETED" })
    .where(and(eq(assessmentLinks.assessmentId, attempt.assessmentId), inArray(assessmentLinks.status, ["NOT_STARTED", "IN_PROGRESS"])));
  const { recomputeResult } = await import("@/lib/exam-results");
  await recomputeResult(attemptId);
}

/**
 * Which sitting the device check in front of the student is for (plan P1.6). Sitting 2 once every module of the first
 * sitting of a two-sitting Teil exam is handed in, with the moment the last of them closed (a reference photo for the
 * second sitting must be newer). Sitting 1, and null, for every other exam and before then.
 */
export async function examSittingDue(ctx: ExamCandidateContext): Promise<{ sitting: 1 | 2; sittingOneEndedAt: Date | null }> {
  const teil = resolvedTeil(ctx.assessment.config);
  if (!teil || teil.sittings === 1) return { sitting: 1, sittingOneEndedAt: null };
  const { attempt } = await workingAttempt(ctx.assessment.id);
  const runs = await runsOf(attempt.id);
  const ended = enabledSections(ctx.assessment.config)
    .filter((s) => sittingOfSection(teil, s.section) === 1)
    .map((s) => runs.find((r) => r.section === s.section)?.submittedAt ?? null);
  if (ended.length === 0 || ended.some((at) => at === null)) return { sitting: 1, sittingOneEndedAt: null };
  return { sitting: 2, sittingOneEndedAt: new Date(Math.max(...ended.map((at) => at!.getTime()))) };
}

/** The second sitting's device check passed. Written once: a repeated check leaves the first time standing. */
export async function recordSecondSittingCheck(attemptId: string) {
  await db
    .update(attempts)
    .set({ secondSittingCheckedAt: new Date() })
    .where(and(eq(attempts.id, attemptId), isNull(attempts.secondSittingCheckedAt)));
}

/**
 * Records one more play of a listening clip, refusing past the limit. `twins`: the other ids of the same recording
 * when a Teil part page plays it once for two sets (`twinRecordingsOf`): the clip counts as played as often as its
 * most played twin, and the play counts on every one of them.
 */
export async function recordPlay(
  ctx: ExamCandidateContext,
  run: typeof sectionRuns.$inferSelect,
  stimulusId: string,
  clipMax?: number | null,
  twins: readonly string[] = [],
): Promise<{ ok: true; playsUsed: number; playsAllowed: number } | { ok: false }> {
  const max = playsAllowed(ctx.assessment.config.listening.maxPlays, clipMax);
  return db.transaction(async (tx) => {
    const [locked] = await tx.select().from(sectionRuns).where(eq(sectionRuns.id, run.id)).for("update");
    const play = countPlay(locked.stimulusPlays, [stimulusId, ...twins], max);
    if (!play) return { ok: false as const };
    await tx.update(sectionRuns).set({ stimulusPlays: play.plays }).where(eq(sectionRuns.id, run.id));
    return { ok: true as const, playsUsed: play.used, playsAllowed: max };
  });
}
