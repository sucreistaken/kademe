import type { NextRequest } from "next/server";
import { and, eq, gt, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { attempts, proctorEvidence, proctorSessions, sectionRuns } from "@/db/schema";
import { candidateJson } from "@/lib/candidate-safe";
import { currentAttempt, recordDeviceCheck } from "@/lib/candidate-context";
import { conflict, withSolution } from "@/lib/candidate-api";

/** What the route reads of a state document beyond `step`: a Teil exam names the sitting its check is for. */
type SittingState = { step: string; teil?: { sitting?: number | null } | null };

/**
 * Marks the system check as passed. The server does not take the tab's word for
 * it alone: a proctored exam needs a registered session and, when the camera is
 * required, the reference frame the teacher will compare the rest against.
 *
 * The second sitting of a two-sitting Teil exam (B2, C1; plan 2026-12-04, P1.6)
 * repeats the check: the solution's own state asks for it (step CHECK in
 * sitting 2), and its session must have been seen and its reference frame
 * taken after the first sitting ended (the last module handed in), so the
 * photo of sitting 1 does not stand for whoever sits sitting 2. Passing it
 * records the second check once. Read through the state document, so this
 * core route imports nothing of the exam (src/solutions/boundary.test.ts).
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  return withSolution(req, params, async (_request, ctx, solution) => {
    const { attempt, finished } = await currentAttempt(ctx.assessment);
    if (finished) return conflict(ctx, "ALREADY_COMPLETED");
    // Only a check after the first one passed can be a second sitting's; the first check reads no state.
    const before = attempt.deviceCheckedAt ? ((await solution.candidate.loadState(ctx)) as SittingState) : null;
    const secondSitting = before?.step === "CHECK" && before.teil?.sitting === 2;
    let since: Date | null = null;
    if (secondSitting) {
      const [ended] = await db
        .select({ at: sql<Date | null>`max(${sectionRuns.submittedAt})`.mapWith(sectionRuns.submittedAt) })
        .from(sectionRuns)
        .where(eq(sectionRuns.attemptId, attempt.id));
      since = ended?.at ?? attempt.deviceCheckedAt ?? new Date(0);
    }
    const policy = await solution.proctorPolicy(ctx.assessment.id);
    if (policy && policy.preset !== "OFF") {
      const [session] = await db
        .select({ id: proctorSessions.id })
        .from(proctorSessions)
        .where(and(eq(proctorSessions.attemptId, attempt.id), since ? gt(proctorSessions.lastSeenAt, since) : undefined))
        .limit(1);
      if (!session) return conflict(ctx, "SESSION_INVALID");
      if (policy.camera) {
        const [reference] = await db
          .select({ id: proctorEvidence.id })
          .from(proctorEvidence)
          .where(and(eq(proctorEvidence.attemptId, attempt.id), eq(proctorEvidence.trigger, "REFERENCE"), since ? gt(proctorEvidence.capturedAt, since) : undefined))
          .limit(1);
        if (!reference) return conflict(ctx, "EVIDENCE_INVALID");
      }
    }
    if (secondSitting) {
      await db
        .update(attempts)
        .set({ secondSittingCheckedAt: new Date() })
        .where(and(eq(attempts.id, attempt.id), isNull(attempts.secondSittingCheckedAt)));
    } else {
      await recordDeviceCheck(attempt.id);
    }
    return candidateJson(await solution.candidate.loadState(ctx));
  });
}
