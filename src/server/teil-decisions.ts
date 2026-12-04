import { and, eq, inArray, isNotNull } from "drizzle-orm";
import { db } from "@/db";
import {
  assessmentLinks,
  assessments,
  attempts,
  auditLogs,
  examAssessments,
  examResultRevisions,
  examResults,
  itemResponses,
  responseGradingRevisions,
  responseGradings,
  sectionRuns,
} from "@/db/schema";
import { confirmTeilBands, proposedBands, readTeilBands, reasonOk } from "@/components/panel/teil/grading-model";
import { TEIL_CLOSE_FIELD, TEIL_SHORTS_FIELD } from "@/components/panel/teil/model";
import { finishAttempt } from "@/lib/exam-flow";
import { recomputeResult } from "@/lib/exam-results";
import { resolvedTeil, type TeilFrozenPart } from "@/lib/exam/teil/config";
import { TEIL_CLOSE_KEY, TEIL_SHORT_CHECKED_KEY, teilCloseEntry, teilCloseOf, teilShortsCheckedEntry } from "@/lib/exam/teil/overrides";
import { isTeilProductiveScoring, taskPoints, type TeilBands, type TeilProductiveScoring } from "@/lib/exam/teil/rubric";

/**
 * Teacher decisions on a Teil exam (plan 2026-12-04, P4.2 to P4.4): the rubric bands of a writing or speaking answer,
 * closing a result whose invited modules were never sat, ending a second sitting that is still awaited, and marking
 * the unmatched short answers as checked. Written the way the course decisions are (course-actions.ts): the value,
 * a revision row, an audit row, then the result is recomputed. Every lookup is scoped to the teacher's organisation,
 * to the language exam and to a Teil snapshot, so a form never reaches another exam's row.
 *
 * These are the cores of the server actions in `exam/students/[id]/teil-actions.ts`, which add the session, the page
 * cache and the redirect; `scripts/verify-exam-flow.ts` calls them directly (no request there). Each one says where
 * the teacher goes next: the student list (unknown id) or the result page, with `error` on a refusal (bands, changed,
 * open, reason, running, notOpen) and `changed` once something was written.
 */

export type TeilDecisionUser = { id: string; orgId: string };
export type TeilDecisionOutcome = { assessmentId: null } | { assessmentId: string; tab: string; error?: string; changed: boolean };

const toList: TeilDecisionOutcome = { assessmentId: null };
const toResult = (assessmentId: string, tab: string, error?: string): TeilDecisionOutcome => ({ assessmentId, tab, changed: false, ...(error ? { error } : {}) });
const written = (assessmentId: string, tab: string): TeilDecisionOutcome => ({ assessmentId, tab, changed: true });

async function teilGradingInOrg(gradingId: string, orgId: string) {
  const [row] = await db
    .select({
      grading: responseGradings,
      snapshot: itemResponses.itemSnapshot,
      section: sectionRuns.section,
      attemptId: sectionRuns.attemptId,
      assessmentId: assessments.id,
      config: examAssessments.blueprintSnapshot,
      completedAt: attempts.completedAt,
      terminatedAt: attempts.terminatedAt,
      resultStatus: examResults.status,
    })
    .from(responseGradings)
    .innerJoin(itemResponses, eq(itemResponses.id, responseGradings.itemResponseId))
    .innerJoin(sectionRuns, eq(sectionRuns.id, itemResponses.sectionRunId))
    .innerJoin(attempts, eq(attempts.id, sectionRuns.attemptId))
    .innerJoin(assessments, eq(assessments.id, attempts.assessmentId))
    .innerJoin(examAssessments, eq(examAssessments.assessmentId, assessments.id))
    .leftJoin(examResults, eq(examResults.attemptId, attempts.id))
    .where(and(eq(responseGradings.id, gradingId), eq(assessments.orgId, orgId), eq(assessments.solution, "LANGUAGE_EXAM")));
  return row ?? null;
}

type GradingRow = NonNullable<Awaited<ReturnType<typeof teilGradingInOrg>>>;
type OpenGrading = GradingRow & { part: TeilFrozenPart & { scoring: TeilProductiveScoring; criteria: Record<string, number> } };

/** The grading a Teil form names, or where to go instead: unknown id, not a Teil exam, not a graded part, a final result or a running exam. */
async function openTeilGrading(gradingId: string, orgId: string, tab: string): Promise<OpenGrading | TeilDecisionOutcome> {
  const row = await teilGradingInOrg(gradingId, orgId);
  if (!row) return toList;
  const teil = resolvedTeil(row.config);
  const part = teil?.parts.find((p) => p.id === row.snapshot.teil?.part);
  if (!part || !isTeilProductiveScoring(part.scoring) || !part.criteria) return toResult(row.assessmentId, tab);
  // A final result is frozen; a running exam is not graded yet.
  if (row.resultStatus === "FINAL" || (!row.completedAt && !row.terminatedAt)) return toResult(row.assessmentId, tab);
  return { ...row, part: { ...part, scoring: part.scoring, criteria: part.criteria } };
}

const isOutcome = (x: OpenGrading | TeilDecisionOutcome): x is TeilDecisionOutcome => !("grading" in x);

/** The decision as it stood before, for the revision row. */
function stateOf(row: OpenGrading) {
  const bands = row.grading.teilBands?.bands ?? proposedBands(row.part.scoring, row.grading.teilProposal).bands;
  return { status: row.grading.status, bands, points: taskPoints(row.part.criteria, bands) };
}

async function writeBands(input: {
  row: OpenGrading;
  user: TeilDecisionUser;
  status: "CONFIRMED" | "OVERRIDDEN";
  bands: TeilBands;
  reason: string | null;
  revisionReason: string;
  auditAction: string;
  auditMeta: Record<string, unknown>;
}) {
  const { row, user } = input;
  const now = new Date();
  const points = taskPoints(row.part.criteria, input.bands);
  await db
    .update(responseGradings)
    .set({ status: input.status, teilBands: { bands: input.bands }, decider: "TEACHER", decidedBy: user.id, decidedAt: now, reason: input.reason, updatedAt: now })
    .where(eq(responseGradings.id, row.grading.id));
  await db.insert(responseGradingRevisions).values({
    gradingId: row.grading.id,
    before: stateOf(row),
    after: { status: input.status, bands: input.bands, points },
    reason: input.revisionReason,
    changedBy: user.id,
  });
  await db.insert(auditLogs).values({
    orgId: user.orgId,
    actorId: user.id,
    action: input.auditAction,
    subjectType: "response_grading",
    subjectId: row.grading.id,
    meta: { part: row.part.id, bands: input.bands, points, ...input.auditMeta },
  });
  await recomputeResult(row.attemptId);
}

/**
 * Confirms the AI's bands as they stand (CONFIRMED). A criterion the AI left without a band (intelligibility, plan
 * D10) takes the band the form sends and is refused without one; a form sending another band for a criterion the AI
 * judged is a change and must use `setTeilGradingBandsAs`.
 */
export async function confirmTeilGradingAs(user: TeilDecisionUser, formData: FormData): Promise<TeilDecisionOutcome> {
  const tab = String(formData.get("tab") ?? "");
  const row = await openTeilGrading(String(formData.get("gradingId")), user.orgId, tab);
  if (isOutcome(row)) return row;
  const proposal = row.grading.teilProposal;
  if (row.grading.status !== "AI_PROPOSED" || !proposal) return toResult(row.assessmentId, tab);
  const confirmed = confirmTeilBands(row.part.scoring, proposal, formData);
  if (!confirmed.ok) return toResult(row.assessmentId, tab, confirmed.code === "CHANGED" ? "changed" : "open");
  await writeBands({
    row,
    user,
    status: "CONFIRMED",
    bands: confirmed.bands,
    reason: null,
    revisionReason: confirmed.filled.length ? `AI proposal confirmed; set by teacher: ${confirmed.filled.join(", ")}` : "AI proposal confirmed",
    auditAction: "grading.teil_confirm",
    auditMeta: { filled: confirmed.filled },
  });
  return written(row.assessmentId, tab);
}

/** The teacher's own bands for every criterion (whole 0-4), with a reason of at least three characters. OVERRIDDEN. */
export async function setTeilGradingBandsAs(user: TeilDecisionUser, formData: FormData): Promise<TeilDecisionOutcome> {
  const tab = String(formData.get("tab") ?? "");
  const row = await openTeilGrading(String(formData.get("gradingId")), user.orgId, tab);
  if (isOutcome(row)) return row;
  const read = readTeilBands(row.part.scoring, formData);
  if (!read.ok) return toResult(row.assessmentId, tab, "bands");
  const reason = String(formData.get("reason") ?? "").trim();
  if (!reasonOk(reason)) return toResult(row.assessmentId, tab, "reason");
  const before = stateOf(row);
  await writeBands({
    row,
    user,
    status: "OVERRIDDEN",
    bands: read.bands,
    reason,
    revisionReason: reason,
    auditAction: "grading.teil_override",
    auditMeta: { from: before.bands, fromPoints: before.points, reason },
  });
  return written(row.assessmentId, tab);
}

async function teilResultInOrg(assessmentId: string, orgId: string) {
  const [row] = await db
    .select({ result: examResults, attempt: attempts, config: examAssessments.blueprintSnapshot })
    .from(assessments)
    .innerJoin(attempts, eq(attempts.assessmentId, assessments.id))
    .innerJoin(examAssessments, eq(examAssessments.assessmentId, assessments.id))
    .leftJoin(examResults, eq(examResults.attemptId, attempts.id))
    .where(and(eq(assessments.id, assessmentId), eq(assessments.orgId, orgId), eq(assessments.solution, "LANGUAGE_EXAM")));
  return row ?? null;
}

/**
 * Closes a result whose invited modules were never sat (plan D14): as a partial exam (only the modules sat count) or
 * as not passed, with a reason of at least three characters. Stored in `skill_overrides` under TEIL_CLOSE; allowed
 * until the result is final, and again to change how it was closed.
 */
export async function closeTeilResultAs(user: TeilDecisionUser, input: { assessmentId: string; as: string; reason: string }): Promise<TeilDecisionOutcome> {
  const { assessmentId, as } = input;
  const reason = input.reason.trim();
  const row = await teilResultInOrg(assessmentId, user.orgId);
  if (!row?.result) return toList;
  if (!resolvedTeil(row.config) || row.result.status === "FINAL") return toResult(assessmentId, "");
  if (!row.attempt.completedAt && !row.attempt.terminatedAt) return toResult(assessmentId, "", "running");
  if ((as !== "PARTIAL" && as !== "NOT_PASSED") || !reasonOk(reason)) return toResult(assessmentId, "", "reason");
  const notSat = row.result.computed?.teil?.notSat ?? [];
  if (notSat.length === 0) return toResult(assessmentId, "", "notOpen");
  const before = teilCloseOf(row.result.skillOverrides)?.as ?? null;
  const now = new Date();
  await db
    .update(examResults)
    .set({ skillOverrides: { ...row.result.skillOverrides, [TEIL_CLOSE_KEY]: teilCloseEntry({ as, reason, userId: user.id, at: now }) }, updatedAt: now })
    .where(eq(examResults.id, row.result.id));
  await db.insert(examResultRevisions).values({ resultId: row.result.id, field: TEIL_CLOSE_FIELD, before, after: as, reason, changedBy: user.id });
  await db.insert(auditLogs).values({
    orgId: user.orgId,
    actorId: user.id,
    action: "result.teil_close",
    subjectType: "exam_result",
    subjectId: row.result.id,
    meta: { from: before, to: as, notSat, reason },
  });
  await recomputeResult(row.attempt.id);
  return written(assessmentId, "");
}

/**
 * Ends an attempt whose second sitting is still awaited (plan D13): the link's last day becomes now and the attempt
 * is finished, so the modules not started count as not sat and the teacher can close the result. Refused while a
 * module's clock is running, before anything was handed in, and on an attempt already over.
 */
export async function endTeilSittingAs(user: TeilDecisionUser, input: { assessmentId: string }): Promise<TeilDecisionOutcome> {
  const { assessmentId } = input;
  const row = await teilResultInOrg(assessmentId, user.orgId);
  if (!row) return toList;
  const teil = resolvedTeil(row.config);
  if (!teil || !row.attempt.startedAt || row.attempt.completedAt || row.attempt.terminatedAt) return toResult(assessmentId, "");
  const runs = await db
    .select({ section: sectionRuns.section, startedAt: sectionRuns.startedAt, submittedAt: sectionRuns.submittedAt })
    .from(sectionRuns)
    .where(and(eq(sectionRuns.attemptId, row.attempt.id), isNotNull(sectionRuns.startedAt)));
  if (runs.some((r) => !r.submittedAt)) return toResult(assessmentId, "", "running");
  if (!runs.some((r) => r.submittedAt)) return toResult(assessmentId, "");
  const now = new Date();
  await db
    .update(assessmentLinks)
    .set({ expiresAt: now })
    .where(and(eq(assessmentLinks.assessmentId, assessmentId), inArray(assessmentLinks.status, ["NOT_STARTED", "IN_PROGRESS"])));
  await finishAttempt(row.attempt.id);
  await db.insert(auditLogs).values({
    orgId: user.orgId,
    actorId: user.id,
    action: "result.teil_end_sitting",
    subjectType: "attempt",
    subjectId: row.attempt.id,
    meta: { handedIn: runs.map((r) => r.section) },
  });
  return written(assessmentId, "");
}

/**
 * The teacher looked at the short answers that match no accepted spelling (plan D11): the marker clears the
 * SHORT_CHECK blocker. Answers worth a point are accepted one by one with the existing "accept as correct".
 */
export async function markTeilShortsCheckedAs(user: TeilDecisionUser, input: { assessmentId: string }): Promise<TeilDecisionOutcome> {
  const { assessmentId } = input;
  const row = await teilResultInOrg(assessmentId, user.orgId);
  if (!row?.result) return toList;
  if (!resolvedTeil(row.config) || row.result.status === "FINAL") return toResult(assessmentId, "");
  if (!row.attempt.completedAt && !row.attempt.terminatedAt) return toResult(assessmentId, "", "running");
  const unmatched = row.result.computed?.teil?.shortCheck.unmatched ?? 0;
  if (unmatched === 0) return toResult(assessmentId, "");
  const now = new Date();
  await db
    .update(examResults)
    .set({ skillOverrides: { ...row.result.skillOverrides, [TEIL_SHORT_CHECKED_KEY]: teilShortsCheckedEntry({ userId: user.id, at: now }) }, updatedAt: now })
    .where(eq(examResults.id, row.result.id));
  await db.insert(examResultRevisions).values({ resultId: row.result.id, field: TEIL_SHORTS_FIELD, before: null, after: true, reason: null, changedBy: user.id });
  await db.insert(auditLogs).values({
    orgId: user.orgId,
    actorId: user.id,
    action: "result.teil_shorts_checked",
    subjectType: "exam_result",
    subjectId: row.result.id,
    meta: { unmatched },
  });
  await recomputeResult(row.attempt.id);
  return written(assessmentId, "");
}
