import { and, asc, desc, eq, inArray, isNotNull, ne, sql } from "drizzle-orm";
import { inBankPool, stimulusInBankPool } from "@/db/bank-pool";
import { db } from "@/db";
import {
  assessmentLinks,
  assessments,
  attempts,
  candidates,
  examAssessments,
  examBlueprints,
  examResultRevisions,
  examResults,
  itemResponses,
  items,
  mediaAssets,
  proctorAiReviews,
  proctorEvents,
  proctorEvidence,
  proctorSessions,
  responseGradingRevisions,
  responseGradings,
  sectionRuns,
  stimuli,
  transcripts,
  users,
} from "@/db/schema";
import { studentCourseOf, type StudentCourse } from "@/components/panel/students/course-row";
import { studentTeilOf, type StudentTeil } from "@/components/panel/students/teil-row";
import type { BankCount } from "@/lib/exam/blueprint";
import { foldCourseCounts } from "@/lib/exam/course/coverage";
import { C_TEST_SKILL_TAG, CLOZE_SKILL_TAG, OPEN_CLOZE_SKILL_TAG, WORD_BANK_SKILL_TAG } from "@/lib/exam/types";
import { enabledSections } from "@/lib/exam/blueprint";
import { answerMediaIds } from "@/lib/exam/dialog-answer";
import type { Cefr, ExamMode, ResultLevel, Section } from "@/lib/exam/types";
import { isUncertainResult } from "@/lib/exam/result";
import { getStorage } from "@/lib/storage";

/**
 * Read models for the teacher panel. Pages call these; nothing here writes.
 */

export type StudentStatus =
  | "NOT_STARTED"
  | "IN_EXAM"
  | "AWAITING_GRADING"
  | "AWAITING_REVIEW"
  | "FINAL"
  | "RELEASED"
  | "EXPIRED";

export type StudentRow = {
  assessmentId: string;
  /** Null on a nameless link until its student types a name; the panel shows the link's label (shownStudentName). */
  name: string | null;
  email: string;
  examName: string;
  mode: ExamMode;
  claimed: Cefr | null;
  status: StudentStatus;
  /** Result level (A0 to C2): the final one, else the engine's current estimate. */
  level: ResultLevel | null;
  levelFinal: boolean;
  outcome: "PASS" | "FAIL" | "INCONCLUSIVE" | null;
  integrity: "CLEAR" | "REVIEW" | "ATTENTION" | "NONE" | "PENDING";
  invitedAt: Date;
  /** The manager's own try-out ("Test sınavı"): proctoring off; listed on its own tab, never in the other tabs, Today or the download. */
  isTest: boolean;
  completedAt: Date | null;
  expiresAt: Date | null;
  linkId: string | null;
  currentSection: Section | null;
  aiProposals: number;
  /** The engine's result is borderline or imprecise and waits for a teacher (see isUncertainResult). */
  uncertain: boolean;
  /** A course test (spec 2026-10-28): the course, form, points and outcome in place of a CEFR level. Null for every other exam. */
  course: StudentCourse | null;
  /** A Teil exam (plan 2026-12-04): level, modules, points of 200 and outcome in place of a CEFR level. Null for every other exam. */
  teil: StudentTeil | null;
};

/**
 * Every exam invitation of the school, newest first. The manager's own test links are left out unless `withTests`:
 * only the student list asks for them (to show them on their own tab), so Today, the download and the invite wizard
 * never count a try-out as a student.
 */
export async function listStudents(orgId: string, opts: { withTests?: boolean } = {}): Promise<StudentRow[]> {
  const rows = await db
    .select({
      assessment: assessments,
      exam: examAssessments,
      candidate: candidates,
      attempt: attempts,
      result: examResults,
    })
    .from(assessments)
    .innerJoin(candidates, eq(candidates.id, assessments.candidateId))
    .innerJoin(examAssessments, eq(examAssessments.assessmentId, assessments.id))
    .leftJoin(attempts, eq(attempts.assessmentId, assessments.id))
    .leftJoin(examResults, eq(examResults.attemptId, attempts.id))
    // Exam readers only: a hiring invitation has no exam terms (the inner join already excludes it).
    .where(and(eq(assessments.orgId, orgId), eq(assessments.solution, "LANGUAGE_EXAM"), sql`${candidates.deletedAt} is null`, opts.withTests ? undefined : eq(assessments.isTest, false)))
    .orderBy(desc(assessments.createdAt));
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.assessment.id);
  const links = await db.select().from(assessmentLinks).where(inArray(assessmentLinks.assessmentId, ids));
  const attemptIds = rows.map((r) => r.attempt?.id).filter((x): x is string => !!x);
  const openRuns = attemptIds.length
    ? await db
        .select({ attemptId: sectionRuns.attemptId, section: sectionRuns.section })
        .from(sectionRuns)
        .where(and(inArray(sectionRuns.attemptId, attemptIds), sql`${sectionRuns.submittedAt} is null`, sql`${sectionRuns.startedAt} is not null`))
    : [];
  const proposals = attemptIds.length
    ? await db
        .select({ attemptId: sectionRuns.attemptId, n: sql<number>`count(*)::int` })
        .from(responseGradings)
        .innerJoin(itemResponses, eq(itemResponses.id, responseGradings.itemResponseId))
        .innerJoin(sectionRuns, eq(sectionRuns.id, itemResponses.sectionRunId))
        .where(and(inArray(sectionRuns.attemptId, attemptIds), inArray(responseGradings.status, ["AI_PROPOSED", "AI_FAILED"])))
        .groupBy(sectionRuns.attemptId)
    : [];

  return rows.map(({ assessment, exam, candidate, attempt, result }) => {
    const myLinks = links.filter((l) => l.assessmentId === assessment.id);
    const link = myLinks.find((l) => l.status !== "EXPIRED") ?? myLinks[0] ?? null;
    let status: StudentStatus;
    if (result?.releasedAt) status = "RELEASED";
    else if (result?.status === "FINAL") status = "FINAL";
    else if (attempt?.completedAt || attempt?.terminatedAt)
      status = result?.status === "AWAITING_GRADING" ? "AWAITING_GRADING" : "AWAITING_REVIEW";
    else if (attempt?.startedAt) status = "IN_EXAM";
    else if (link?.status === "EXPIRED") status = "EXPIRED";
    else status = "NOT_STARTED";
    const proctored = exam.blueprintSnapshot.proctoring.preset !== "OFF";
    const integrity = !proctored ? "NONE" : attempt?.integritySummary?.level ?? "PENDING";
    const final = result?.status === "FINAL";
    // A course test is scored in points: its list row carries the course, points and outcome, and no CEFR level or verification outcome.
    // A Teil exam (a frozen `teil` in the snapshot) is scored by the 200-point rule whatever its mode; it is never a course row.
    const teil = studentTeilOf({ config: exam.blueprintSnapshot, computed: result?.computed, finalOutcome: result?.finalOutcome, final });
    const course =
      exam.mode === "COURSE_TEST" && !teil
        ? studentCourseOf({ course: exam.blueprintSnapshot.course, computed: result?.computed, skillOverrides: result?.skillOverrides, finalOutcome: result?.finalOutcome, final })
        : null;
    return {
      assessmentId: assessment.id,
      name: candidate.fullName?.trim() ? candidate.fullName : null,
      email: candidate.email ?? "",
      examName: exam.blueprintName,
      mode: exam.mode,
      claimed: exam.claimedLevel,
      status,
      // A level verification shows its verdict, never a letter (spec 2026-11-24).
      level: course || teil || exam.mode === "LEVEL_VERIFICATION" ? null : ((final ? result?.finalOverall : result?.computed?.overall) ?? null),
      levelFinal: final,
      outcome: teil ? teil.outcome : course ? null : final ? (result?.finalOutcome ?? null) : (result?.computed?.verification?.outcome ?? null),
      integrity,
      invitedAt: assessment.createdAt,
      isTest: assessment.isTest,
      completedAt: attempt?.completedAt ?? null,
      expiresAt: link?.expiresAt ?? null,
      linkId: link && link.status === "NOT_STARTED" ? link.id : null,
      currentSection: openRuns.find((r) => r.attemptId === attempt?.id)?.section ?? null,
      aiProposals: proposals.find((p) => p.attemptId === attempt?.id)?.n ?? 0,
      uncertain: !final && isUncertainResult(result?.computed),
      course,
      teil,
    };
  });
}

/**
 * Approved, servable items per section and level; listening needs audio. The
 * bank's rows never count a course form's items (spec 2026-10-28: the two
 * never mix); those come after them as rows of their own, one per course form,
 * section and level, with `courseForm` set (course/coverage.ts), so
 * bankCoverage can answer for a course test with the same counts.
 */
export async function bankCounts(orgId: string): Promise<BankCount[]> {
  const rows = await db
    .select({
      section: items.section,
      level: items.level,
      n: sql<number>`count(*)::int`,
      s: sql<number>`count(distinct ${items.stimulusId})::int`,
      c: sql<number>`(count(*) filter (where ${items.skillTag} = ${C_TEST_SKILL_TAG}))::int`,
      cz: sql<number>`(count(*) filter (where ${items.skillTag} = ${CLOZE_SKILL_TAG}))::int`,
      wb: sql<number>`(count(*) filter (where ${items.skillTag} = ${WORD_BANK_SKILL_TAG}))::int`,
      op: sql<number>`(count(*) filter (where ${items.skillTag} = ${OPEN_CLOZE_SKILL_TAG}))::int`,
    })
    .from(items)
    .leftJoin(stimuli, eq(stimuli.id, items.stimulusId))
    .where(
      and(
        eq(items.orgId, orgId),
        eq(items.status, "APPROVED"),
        inBankPool(),
        stimulusInBankPool(),
        sql`(${items.section} <> 'LISTENING' or ${stimuli.audioKey} is not null)`,
      ),
    )
    .groupBy(items.section, items.level);
  // Units are counted from the items' content, like the result does, so this reads each course item once.
  const course = await db
    .select({
      courseForm: items.courseForm,
      section: items.section,
      level: items.level,
      content: items.content,
      answerKey: items.answerKey,
      stimulusId: items.stimulusId,
      audioKey: stimuli.audioKey,
    })
    .from(items)
    .leftJoin(stimuli, eq(stimuli.id, items.stimulusId))
    .where(and(eq(items.orgId, orgId), eq(items.status, "APPROVED"), isNotNull(items.courseForm)));
  return [
    ...rows.map((r) => ({ section: r.section, level: r.level, items: r.n, stimuli: r.s, cTests: r.c, clozeTexts: r.cz, wordBanks: r.wb, openTexts: r.op })),
    ...foldCourseCounts(course),
  ];
}

export async function publishedBlueprints(orgId: string) {
  return db
    .select()
    .from(examBlueprints)
    .where(and(eq(examBlueprints.orgId, orgId), eq(examBlueprints.status, "PUBLISHED")))
    .orderBy(asc(examBlueprints.name));
}

// ---------------------------------------------------------------------------
// One student's result
// ---------------------------------------------------------------------------

export async function loadResultView(orgId: string, assessmentId: string) {
  const [head] = await db
    .select({ assessment: assessments, exam: examAssessments, candidate: candidates, attempt: attempts, result: examResults })
    .from(assessments)
    .innerJoin(candidates, eq(candidates.id, assessments.candidateId))
    .innerJoin(examAssessments, eq(examAssessments.assessmentId, assessments.id))
    .leftJoin(attempts, eq(attempts.assessmentId, assessments.id))
    .leftJoin(examResults, eq(examResults.attemptId, attempts.id))
    // Exam readers only: a hiring invitation has no exam terms (the inner join already excludes it).
    .where(and(eq(assessments.id, assessmentId), eq(assessments.orgId, orgId), eq(assessments.solution, "LANGUAGE_EXAM")));
  if (!head) return null;
  const attempt = head.attempt;
  const cfg = head.exam.blueprintSnapshot;
  const runs = attempt
    ? await db.select().from(sectionRuns).where(eq(sectionRuns.attemptId, attempt.id)).orderBy(asc(sectionRuns.orderIndex))
    : [];
  const responses = runs.length
    ? await db
        .select()
        .from(itemResponses)
        .where(inArray(itemResponses.sectionRunId, runs.map((r) => r.id)))
        .orderBy(asc(itemResponses.sequence))
    : [];
  const gradings = responses.length
    ? await db.select().from(responseGradings).where(inArray(responseGradings.itemResponseId, responses.map((r) => r.id)))
    : [];
  const gradingRevs = gradings.length
    ? await db
        .select()
        .from(responseGradingRevisions)
        .where(inArray(responseGradingRevisions.gradingId, gradings.map((g) => g.id)))
        .orderBy(desc(responseGradingRevisions.at))
    : [];
  const resultRevs = head.result
    ? await db.select().from(examResultRevisions).where(eq(examResultRevisions.resultId, head.result.id)).orderBy(desc(examResultRevisions.at))
    : [];
  // Every recording an answer holds: a monologue's, and each turn's of a dialogue (plan 2026-12-04 step 6, P4.1).
  const mediaIds = [...new Set(responses.flatMap((r) => answerMediaIds(r.answer)))];
  const media = mediaIds.length ? await db.select().from(mediaAssets).where(inArray(mediaAssets.id, mediaIds)) : [];
  const trans = mediaIds.length ? await db.select().from(transcripts).where(inArray(transcripts.mediaAssetId, mediaIds)) : [];
  const storage = getStorage();
  const mediaUrls: Record<string, string> = {};
  for (const m of media) {
    if (m.status === "READY" || m.status === "INCOMPLETE") mediaUrls[m.id] = await storage.getSignedUrl(m.storageKey, 3600);
  }
  const userIds = [
    ...new Set(
      [
        ...gradings.map((g) => g.decidedBy),
        ...gradingRevs.map((r) => r.changedBy),
        ...resultRevs.map((r) => r.changedBy),
        head.result?.finalizedBy,
        head.result?.studentFeedback?.approvedBy,
        attempt?.integrityDecidedBy,
      ].filter((x): x is string => !!x),
    ),
  ];
  const people = userIds.length ? await db.select({ id: users.id, name: users.name }).from(users).where(inArray(users.id, userIds)) : [];
  const nameOf = Object.fromEntries(people.map((p) => [p.id, p.name]));

  return {
    // The page reads the exam terms as fields of the invitation, as before.
    assessment: {
      ...head.assessment,
      blueprintId: head.exam.blueprintId,
      blueprintName: head.exam.blueprintName,
      blueprintSnapshot: head.exam.blueprintSnapshot,
      mode: head.exam.mode,
      claimedLevel: head.exam.claimedLevel,
    },
    candidate: head.candidate,
    attempt,
    result: head.result,
    sections: enabledSections(cfg).map((s) => s.section),
    runs,
    responses,
    gradings,
    gradingRevs,
    resultRevs,
    media,
    mediaUrls,
    transcripts: trans,
    nameOf,
  };
}

export async function loadIntegrityView(attemptId: string) {
  const events = await db
    .select({ event: proctorEvents, review: proctorAiReviews })
    .from(proctorEvents)
    .leftJoin(proctorAiReviews, eq(proctorAiReviews.eventId, proctorEvents.id))
    .where(eq(proctorEvents.attemptId, attemptId))
    .orderBy(asc(proctorEvents.startedAt));
  const evidence = await db
    .select()
    .from(proctorEvidence)
    .where(and(eq(proctorEvidence.attemptId, attemptId), ne(proctorEvidence.kind, "CLIP_AUDIO")))
    .orderBy(asc(proctorEvidence.capturedAt));
  const sessions = await db.select().from(proctorSessions).where(eq(proctorSessions.attemptId, attemptId));
  const storage = getStorage();
  const urls: Record<string, string> = {};
  for (const e of evidence) urls[e.id] = await storage.getSignedUrl(e.storageKey, 3600);
  return { events, evidence, sessions, urls };
}
