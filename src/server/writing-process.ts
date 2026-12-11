import { and, asc, count, eq, gte, inArray, isNotNull, lte, sql } from "drizzle-orm";
import { db } from "@/db";
import { auditLogs, examResults, itemResponses, proctorEvents, sectionRuns, writingProcess } from "@/db/schema";
import { clampBatch, MAX_BATCH } from "@/lib/retention";
import { CEFR_LEVELS } from "@/lib/exam/types";
import {
  analyzeWritingProcess,
  FOCUS_EVENT_TYPES,
  PASTE_EVENT_TYPES,
  writingProcessVerdictOn,
  type TimelineEvent,
  type WritingAnalysis,
} from "@/lib/writing-process/analysis";
import { buildTimeline, LOG_LIMITS, replaySteps, type Timeline, type WritingChunk } from "@/lib/writing-process/log";

/**
 * Storage and loading of the writing process log (src/lib/writing-process).
 * The browser appends chunks while the student writes; the panel loads the log,
 * the proctor events of the same minutes and the analysis. Teacher-only.
 */

/**
 * Appends chunks to an answer's log. Idempotent: a chunk already stored (same
 * client id) is skipped. The row is locked while it is read and written, so two
 * flushes at once cannot lose each other's chunks.
 */
export async function appendWritingChunks(input: {
  orgId: string;
  attemptId: string;
  itemResponseId: string;
  evidenceRetentionDays: number;
  chunks: WritingChunk[];
}): Promise<{ stored: number }> {
  if (input.chunks.length === 0) return { stored: 0 };
  return db.transaction(async (tx) => {
    const purgeAfter = new Date(Date.now() + input.evidenceRetentionDays * 86_400_000);
    await tx
      .insert(writingProcess)
      .values({ orgId: input.orgId, attemptId: input.attemptId, itemResponseId: input.itemResponseId, chunks: [], purgeAfter })
      .onConflictDoNothing({ target: writingProcess.itemResponseId });
    const [row] = await tx
      .select({ id: writingProcess.id, chunks: writingProcess.chunks })
      .from(writingProcess)
      .where(eq(writingProcess.itemResponseId, input.itemResponseId))
      .for("update");
    if (!row) return { stored: 0 };
    const have = new Set(row.chunks.map((c) => c.id));
    const fresh = input.chunks.filter((c) => !have.has(c.id)).slice(0, Math.max(0, LOG_LIMITS.maxChunksPerItem - row.chunks.length));
    if (fresh.length === 0) return { stored: 0 };
    await tx
      .update(writingProcess)
      .set({ chunks: sql`${writingProcess.chunks} || ${JSON.stringify(fresh)}::jsonb`, updatedAt: new Date() })
      .where(eq(writingProcess.id, row.id));
    return { stored: fresh.length };
  });
}

export type WritingProcessView = {
  timeline: Timeline;
  /** Proctor events in the writing minutes, on the timeline axis. */
  events: TimelineEvent[];
  analysis: WritingAnalysis;
  final: string;
  verdictOn: boolean;
};

const LINKED_EVENTS = [...FOCUS_EVENT_TYPES, ...PASTE_EVENT_TYPES];

/** The highest level reached in the attempt's other skills, as the speed reference. */
function referenceLevelOf(skills: Record<string, { level: string | null } | undefined> | undefined, own: string): string | null {
  let best = -1;
  for (const [section, s] of Object.entries(skills ?? {})) {
    if (section === own || !s?.level) continue;
    const i = (CEFR_LEVELS as readonly string[]).indexOf(s.level.slice(0, 2));
    if (i > best) best = i;
  }
  return best >= 0 ? CEFR_LEVELS[best] : null;
}

/** Loads one answer's log for a teacher of the same organisation; null when there is none. */
export async function loadWritingProcess(orgId: string, itemResponseId: string): Promise<WritingProcessView | null> {
  const [row] = await db
    .select({ attemptId: writingProcess.attemptId, chunks: writingProcess.chunks })
    .from(writingProcess)
    .where(and(eq(writingProcess.itemResponseId, itemResponseId), eq(writingProcess.orgId, orgId)));
  if (!row) return null;
  const timeline = buildTimeline(row.chunks);
  if (!timeline) return null;
  const { steps, final } = replaySteps(timeline);
  const lastGaze = Math.max(0, ...timeline.sessions.flatMap((s) => s.gaze.map((g) => g[2])));
  const end = Math.max(steps.at(-1)?.t ?? 0, lastGaze);
  const from = new Date(timeline.origin);
  const to = new Date(timeline.origin + end + 5_000);
  const rows = await db
    .select({ type: proctorEvents.type, startedAt: proctorEvents.startedAt, endedAt: proctorEvents.endedAt })
    .from(proctorEvents)
    .where(
      and(
        eq(proctorEvents.attemptId, row.attemptId),
        inArray(proctorEvents.type, LINKED_EVENTS),
        gte(proctorEvents.startedAt, from),
        lte(proctorEvents.startedAt, to),
      ),
    )
    .orderBy(asc(proctorEvents.startedAt));
  const events: TimelineEvent[] = rows.map((e) => ({
    type: e.type,
    at: e.startedAt.getTime() - timeline.origin,
    endedAt: e.endedAt ? e.endedAt.getTime() - timeline.origin : null,
  }));
  const [result] = await db.select({ computed: examResults.computed }).from(examResults).where(eq(examResults.attemptId, row.attemptId));
  const [response] = await db
    .select({ section: sectionRuns.section })
    .from(itemResponses)
    .innerJoin(sectionRuns, eq(sectionRuns.id, itemResponses.sectionRunId))
    .where(eq(itemResponses.id, itemResponseId));
  const verdictOn = writingProcessVerdictOn();
  const analysis = analyzeWritingProcess(timeline, {
    events,
    referenceLevel: referenceLevelOf(result?.computed?.skills, response?.section ?? "WRITING"),
    verdict: verdictOn,
  });
  return { timeline, events, analysis, final, verdictOn };
}

/** The logs of several answers (a result page's writing tab), keyed by answer id; an answer without a log is missing. */
export async function loadWritingProcesses(orgId: string, itemResponseIds: string[]): Promise<Record<string, WritingProcessView>> {
  const out: Record<string, WritingProcessView> = {};
  for (const id of itemResponseIds) {
    const view = await loadWritingProcess(orgId, id);
    if (view) out[id] = view;
  }
  return out;
}

export type WritingProcessPurgeReport = {
  mode: "REPORT" | "APPLY";
  due: number;
  deleted: number;
};

/**
 * Retention, behind the same two switches as the rest of the purge cron: rows
 * whose purge_after has passed are only counted unless `apply` is true. No
 * storage objects: the log lives in the row.
 */
export async function purgeWritingProcess(options: { now: Date; apply: boolean; batch?: number }): Promise<WritingProcessPurgeReport> {
  const where = and(isNotNull(writingProcess.purgeAfter), lte(writingProcess.purgeAfter, options.now))!;
  const [{ n }] = await db.select({ n: count() }).from(writingProcess).where(where);
  if (!options.apply || n === 0) return { mode: options.apply ? "APPLY" : "REPORT", due: n, deleted: 0 };
  const due = await db
    .select({ id: writingProcess.id, orgId: writingProcess.orgId, attemptId: writingProcess.attemptId })
    .from(writingProcess)
    .where(where)
    .orderBy(asc(writingProcess.purgeAfter))
    .limit(clampBatch(options.batch ?? MAX_BATCH));
  if (due.length === 0) return { mode: "APPLY", due: n, deleted: 0 };
  await db.delete(writingProcess).where(inArray(writingProcess.id, due.map((r) => r.id)));
  const perAttempt = new Map<string, { orgId: string; n: number }>();
  for (const r of due) perAttempt.set(r.attemptId, { orgId: r.orgId, n: (perAttempt.get(r.attemptId)?.n ?? 0) + 1 });
  await db.insert(auditLogs).values(
    [...perAttempt.entries()].map(([attemptId, v]) => ({
      orgId: v.orgId,
      actorId: null,
      action: "retention.writing_process.purge",
      subjectType: "attempt",
      subjectId: attemptId,
      meta: { rows: v.n, at: options.now.toISOString() },
    })),
  );
  return { mode: "APPLY", due: n, deleted: due.length };
}
