import { eq } from "drizzle-orm";
import { db } from "@/db";
import { attempts, examAssessments, itemResponses, sectionRuns } from "@/db/schema";
import { eap, observationOf, replay, replayResponseOf, type Observation, type Posterior } from "@/lib/exam/adaptive";
import { adaptiveConfigFor, weighsTexts, type SectionConfig } from "@/lib/exam/blueprint";
import { resolvedTeilPlacement } from "@/lib/exam/teil/placement";
import { teilPlacementObservation, teilPlacementPosterior } from "@/lib/exam/teil/placement-estimate";
import { isObjectiveSection, type ItemSnapshot } from "@/lib/exam/types";

/**
 * A Teil placement section's estimate from its stored scores (plan 2026-12-04-teil-placement, P1.3, T6): the posterior
 * `teilPlacementPosterior` gives from the placement prior (`adaptiveConfigFor` of a PLACEMENT: B1 centre, sd 1.5), and
 * the running estimate after each scored item in sequence order (the teacher's trajectory chart) from the same
 * observations, so its last point is the posterior. `closeSectionRun` and `reestimateRun` both write this. Pure.
 */
export function teilPlacementRunEstimate(
  rows: ReadonlyArray<{ id: string; sequence: number; itemSnapshot: ItemSnapshot; score: number | null }>,
  s: SectionConfig,
): { posterior: Posterior; trajectory: Array<{ id: string; mean: number; sd: number }> } {
  const acfg = adaptiveConfigFor(s, "PLACEMENT", null);
  const prior = { mean: acfg.priorMean, sd: acfg.priorSd };
  const observations: Observation[] = [];
  const trajectory: Array<{ id: string; mean: number; sd: number }> = [];
  for (const r of [...rows].sort((a, b) => a.sequence - b.sequence)) {
    if (r.score === null) continue;
    observations.push(teilPlacementObservation(r.itemSnapshot, r.score));
    const post = eap(observations, prior);
    trajectory.push({ id: r.id, mean: post.mean, sd: post.sd });
  }
  return { posterior: teilPlacementPosterior(rows, prior), trajectory };
}

/**
 * Re-derives a closed objective section's ability estimate from the scores now
 * stored on its item responses, after a teacher changed one of them. It
 * mirrors the estimate block of `closeSectionRun` in exam-flow.ts (final
 * posterior, the INSUFFICIENT adjustment, the per-item trajectory of a
 * navigable section) so the same scores always give the same level. Keep the
 * two in step if that block changes. Nothing else on the run is touched, and
 * `stopReason` stays as the engine set it. A Teil placement's section is
 * estimated by `teilPlacementRunEstimate`, as at its close.
 */
export async function reestimateRun(runId: string): Promise<void> {
  const [run] = await db.select().from(sectionRuns).where(eq(sectionRuns.id, runId));
  if (!run || !isObjectiveSection(run.section)) return;
  const [ctx] = await db
    .select({ exam: examAssessments })
    .from(attempts)
    .innerJoin(examAssessments, eq(examAssessments.assessmentId, attempts.assessmentId))
    .where(eq(attempts.id, run.attemptId));
  const s = ctx?.exam.blueprintSnapshot.sections.find((x) => x.section === run.section);
  if (!ctx || !s) return;

  const all = await db.select().from(itemResponses).where(eq(itemResponses.sectionRunId, runId));
  if (resolvedTeilPlacement(ctx.exam.blueprintSnapshot)) return reestimatePlacementRun(runId, run.navigable, all, s);
  const w = weighsTexts(s);
  const acfg = adaptiveConfigFor(s, ctx.exam.mode, ctx.exam.claimedLevel);
  const prior = { mean: acfg.priorMean, sd: acfg.priorSd };
  const state = replay(
    acfg,
    all.map((r) => replayResponseOf(r, w)),
  );
  let thetaMean = state.posterior.mean;
  let thetaSd = state.posterior.sd;

  const answered = all.filter((r) => r.answeredAt).length;
  if (s.adaptive && answered < s.minItems) {
    // Items never reached count as wrong, as at the end of the section.
    const observations = all.filter((r) => r.score !== null).map((r) => observationOf(r.itemSnapshot, r.score as number, w));
    for (let i = 0; i < s.minItems - answered; i++) observations.push({ b: state.posterior.mean, score: 0 });
    const post = eap(observations, prior);
    thetaMean = post.mean;
    thetaSd = post.sd;
  }
  await db.update(sectionRuns).set({ thetaMean, thetaSd }).where(eq(sectionRuns.id, runId));

  if (run.navigable) {
    const observations: Observation[] = [];
    for (const r of [...all].sort((a, b) => a.sequence - b.sequence)) {
      if (r.score === null) continue;
      observations.push(observationOf(r.itemSnapshot, r.score, w));
      const post = eap(observations, prior);
      await db.update(itemResponses).set({ thetaAfter: post.mean, seAfter: post.sd }).where(eq(itemResponses.id, r.id));
    }
  }
}

/** A Teil placement section re-estimated after a teacher's change: the posterior and the trajectory of its close. */
async function reestimatePlacementRun(
  runId: string,
  navigable: boolean,
  rows: ReadonlyArray<{ id: string; sequence: number; itemSnapshot: ItemSnapshot; score: number | null }>,
  s: SectionConfig,
): Promise<void> {
  const { posterior, trajectory } = teilPlacementRunEstimate(rows, s);
  await db.update(sectionRuns).set({ thetaMean: posterior.mean, thetaSd: posterior.sd }).where(eq(sectionRuns.id, runId));
  if (navigable) for (const t of trajectory) await db.update(itemResponses).set({ thetaAfter: t.mean, seAfter: t.sd }).where(eq(itemResponses.id, t.id));
}
