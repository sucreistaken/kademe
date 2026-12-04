import { and, asc, eq, inArray, isNotNull, isNull, like, lt, sql } from "drizzle-orm";
import { db } from "@/db";
import { assessmentLinks, attempts, examAssessments, itemResponses, mediaAssets, sectionRuns } from "@/db/schema";
import { resolvedTeil, type TeilConfig } from "@/lib/exam/teil/config";
import { closeSectionRun, finishAttempt } from "@/lib/exam-flow";
import { reopenGradingForMedia } from "@/lib/exam-results";
import { enqueueTranscription } from "@/lib/queue";
import { getStorage } from "@/lib/storage";
import { isTranscribableMime } from "@/lib/transcription";
import { attachDialogRecording } from "@/server/dialog-turn";
import { SUBMIT_SLACK_MS } from "./timer";
import { decideSalvage, SALVAGE_MIN_AGE_MS } from "./stage-timeout";

/**
 * The clock's enforcement, run every minute by the scheduler.
 *
 * Without it the server's deadline is right but nothing acts on it: a student
 * who closes the tab leaves the section open forever, the teacher sees "in
 * exam" indefinitely, and the autosaved answers are never scored.
 */

export type CloseResult = { scanned: number; closed: number };

/** Closes sections whose deadline (plus the write slack) has passed. */
export async function closeExpiredRuns(now: Date = new Date(), limit = 50): Promise<CloseResult> {
  const due = new Date(now.getTime() - SUBMIT_SLACK_MS);
  const rows = await db
    .select({ id: sectionRuns.id })
    .from(sectionRuns)
    .where(and(isNull(sectionRuns.submittedAt), isNotNull(sectionRuns.deadlineAt), lt(sectionRuns.deadlineAt, due)))
    .orderBy(asc(sectionRuns.deadlineAt))
    .limit(limit);
  let closed = 0;
  for (const r of rows) {
    try {
      await closeSectionRun(r.id, "EXPIRED");
      closed += 1;
    } catch (error) {
      console.error(`[close-expired] could not close ${r.id}`, error);
    }
  }
  return { scanned: rows.length, closed };
}

/** A Teil attempt left between modules ends this long after its last hand-in, once its link's last day is past. */
export const ABANDONED_TEIL_AFTER_MS = 60 * 60_000;

/** What decides whether a started Teil attempt was abandoned: its snapshot's `teil`, its dates and its section runs. */
export type TeilAttemptCandidate = {
  teil: unknown;
  startedAt: Date | null;
  completedAt: Date | null;
  terminatedAt: Date | null;
  expiresAt: Date;
  runs: ReadonlyArray<{ startedAt: Date | null; submittedAt: Date | null }>;
};

/**
 * A Teil exam (a resolved `teil` in its snapshot) that started, is neither finished nor ended by a rule, whose link's
 * last day is past, with no module running and nothing handed in for `ABANDONED_TEIL_AFTER_MS`: the student is not
 * coming back for the modules not started (plan P1.7, D13). Every other attempt is left alone.
 */
export function isAbandonedTeilAttempt(a: TeilAttemptCandidate, now: Date): boolean {
  if (!resolvedTeil({ teil: a.teil as TeilConfig | null })) return false;
  if (!a.startedAt || a.completedAt || a.terminatedAt) return false;
  if (a.expiresAt.getTime() >= now.getTime()) return false;
  if (a.runs.some((r) => r.startedAt && !r.submittedAt)) return false;
  const last = Math.max(a.startedAt.getTime(), ...a.runs.map((r) => r.submittedAt?.getTime() ?? 0));
  return now.getTime() - last >= ABANDONED_TEIL_AFTER_MS;
}

/**
 * Ends Teil attempts abandoned between modules (`isAbandonedTeilAttempt`), most overdue link first: the modules not
 * started stay not sat and the result opens for the teacher (an open result, never a FAIL). Without this an attempt
 * left before its second sitting would read "in exam" forever, since only NOT_STARTED links expire. Old-engine
 * attempts never match: the query and the check both need a resolved `teil`. Run after `closeExpiredRuns`, so a
 * module whose clock ran out is closed first and counts as handed in now.
 */
export async function closeAbandonedTeilAttempts(now: Date = new Date(), limit = 50): Promise<CloseResult> {
  const quietSince = new Date(now.getTime() - ABANDONED_TEIL_AFTER_MS).toISOString();
  const rows = await db
    .select({
      id: attempts.id,
      startedAt: attempts.startedAt,
      completedAt: attempts.completedAt,
      terminatedAt: attempts.terminatedAt,
      expiresAt: assessmentLinks.expiresAt,
      teil: sql<unknown>`${examAssessments.blueprintSnapshot} -> 'teil'`,
    })
    .from(attempts)
    .innerJoin(examAssessments, eq(examAssessments.assessmentId, attempts.assessmentId))
    .innerJoin(assessmentLinks, eq(assessmentLinks.assessmentId, attempts.assessmentId))
    .where(
      and(
        eq(attempts.solution, "LANGUAGE_EXAM"),
        isNotNull(attempts.startedAt),
        isNull(attempts.completedAt),
        isNull(attempts.terminatedAt),
        lt(assessmentLinks.expiresAt, now),
        sql`${examAssessments.blueprintSnapshot} #>> '{teil,level}' is not null`,
        sql`not exists (select 1 from ${sectionRuns} where ${sectionRuns.attemptId} = ${attempts.id} and ${sectionRuns.startedAt} is not null and ${sectionRuns.submittedAt} is null)`,
        sql`coalesce((select max(${sectionRuns.submittedAt}) from ${sectionRuns} where ${sectionRuns.attemptId} = ${attempts.id}), ${attempts.startedAt}) < ${quietSince}::timestamptz`,
      ),
    )
    .orderBy(asc(assessmentLinks.expiresAt))
    .limit(limit);
  if (rows.length === 0) return { scanned: 0, closed: 0 };
  const runs = await db
    .select({ attemptId: sectionRuns.attemptId, startedAt: sectionRuns.startedAt, submittedAt: sectionRuns.submittedAt })
    .from(sectionRuns)
    .where(inArray(sectionRuns.attemptId, rows.map((r) => r.id)));
  let closed = 0;
  for (const r of rows) {
    const teil = typeof r.teil === "string" ? (JSON.parse(r.teil) as unknown) : r.teil;
    if (!isAbandonedTeilAttempt({ ...r, teil, runs: runs.filter((x) => x.attemptId === r.id) }, now)) continue;
    try {
      await finishAttempt(r.id);
      closed += 1;
    } catch (error) {
      console.error(`[close-expired] could not close abandoned Teil attempt ${r.id}`, error);
    }
  }
  return { scanned: rows.length, closed };
}

/** Links never opened before their date. A started exam runs on its section clocks. */
export async function expireLinks(now: Date = new Date()) {
  const rows = await db
    .update(assessmentLinks)
    .set({ status: "EXPIRED" })
    .where(and(lt(assessmentLinks.expiresAt, now), eq(assessmentLinks.status, "NOT_STARTED")))
    .returning({ id: assessmentLinks.id });
  return { expired: rows.length };
}

export type SalvageResult = {
  scanned: number;
  salvaged: number;
  failed: number;
  skipped: number;
  errors: number;
  details: Array<{ mediaAssetId: string; outcome: string }>;
};

/**
 * Finalises speaking recordings whose browser never came back. The parts that
 * landed are assembled into an INCOMPLETE asset, attached to its answer if the
 * answer has no recording yet, and sent to transcription, the same as a
 * completion with `incomplete: true` would have done.
 */
export async function salvageAbandonedUploads(now: Date = new Date(), limit = 20): Promise<SalvageResult> {
  const oldEnough = new Date(now.getTime() - SALVAGE_MIN_AGE_MS);
  const candidates = await db
    .select({
      asset: mediaAssets,
      run: {
        id: sectionRuns.id,
        completion: sectionRuns.completion,
        deadlineAt: sectionRuns.deadlineAt,
        lastHeartbeatAt: sectionRuns.lastHeartbeatAt,
      },
    })
    .from(mediaAssets)
    .leftJoin(sectionRuns, eq(sectionRuns.id, mediaAssets.sectionRunId))
    .where(
      // Only the exam's own uploads (they carry their section run). Every
      // other solution salvages its uploads itself (attempts.closeExpired) and
      // attaches them to its own answers.
      and(
        isNotNull(mediaAssets.sectionRunId),
        eq(mediaAssets.status, "UPLOADING"),
        lt(mediaAssets.createdAt, oldEnough),
        isNotNull(mediaAssets.uploadId),
        like(mediaAssets.storageKey, "media/%"),
      ),
    )
    .orderBy(asc(mediaAssets.createdAt))
    .limit(limit);

  const result: SalvageResult = { scanned: candidates.length, salvaged: 0, failed: 0, skipped: 0, errors: 0, details: [] };
  const storage = getStorage();

  for (const { asset, run } of candidates) {
    const decision = decideSalvage({ assetCreatedAt: asset.createdAt, run: run?.id ? run : null }, now);
    if (decision.action === "SKIP") {
      result.skipped += 1;
      result.details.push({ mediaAssetId: asset.id, outcome: decision.reason });
      continue;
    }
    try {
      const { bytes, parts } = await storage.salvage(asset.storageKey, asset.uploadId!);
      if (bytes === 0) {
        await db
          .update(mediaAssets)
          .set({ status: "FAILED" })
          .where(and(eq(mediaAssets.id, asset.id), eq(mediaAssets.status, "UPLOADING")));
        result.failed += 1;
        result.details.push({ mediaAssetId: asset.id, outcome: "FAILED: no parts" });
        continue;
      }
      const [updated] = await db
        .update(mediaAssets)
        .set({ status: "INCOMPLETE", bytes, parts })
        .where(and(eq(mediaAssets.id, asset.id), eq(mediaAssets.status, "UPLOADING")))
        .returning({ id: mediaAssets.id });
      if (!updated) {
        result.skipped += 1;
        result.details.push({ mediaAssetId: asset.id, outcome: "completed by the browser meanwhile" });
        continue;
      }
      if (asset.itemResponseId && typeof asset.dialogTurn === "number") {
        // A dialogue turn's recording goes to its own turn, unless that turn already has one (plan 2026-12-04 step 6, D5).
        if (await attachDialogRecording(asset)) await reopenGradingForMedia(asset.itemResponseId);
      } else if (asset.itemResponseId) {
        const [response] = await db.select().from(itemResponses).where(eq(itemResponses.id, asset.itemResponseId));
        if (response && !response.answer?.mediaAssetId && !response.answer?.usedTextAlternative) {
          await db
            .update(itemResponses)
            .set({ answer: { ...(response.answer ?? {}), mediaAssetId: asset.id }, updatedAt: now })
            .where(eq(itemResponses.id, response.id));
          await reopenGradingForMedia(response.id);
        }
      }
      if (isTranscribableMime(asset.mime)) await enqueueTranscription(asset.id);
      result.salvaged += 1;
      result.details.push({ mediaAssetId: asset.id, outcome: `INCOMPLETE: ${bytes} bytes from ${parts.length} parts` });
    } catch (error) {
      result.errors += 1;
      const reason = error instanceof Error ? error.message : String(error);
      console.error(`[close-expired] salvage failed for ${asset.id}: ${reason}`);
      result.details.push({ mediaAssetId: asset.id, outcome: `ERROR: ${reason}` });
    }
  }
  return result;
}

