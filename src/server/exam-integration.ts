import { and, asc, desc, eq, inArray, isNull, lte, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { assessmentLinks, assessments, attempts, auditLogs, candidates, examAssessments, examResults, integrationCandidates, organizations, users } from "@/db/schema";
import { bankCoverage } from "@/lib/exam/blueprint";
import { readyTemplateByKey } from "@/lib/exam/templates";
import {
  PLACEMENT_TEMPLATE,
  VERIFICATION_TEMPLATE,
  integrationPlacement,
  integrationResultOf,
  integrationStatusOf,
  integrationTeil,
  type CandidateRequest,
  type CandidateStatusBody,
} from "@/lib/exam/integration";
import { teilLevelsStock } from "@/lib/exam/teil/stock";
import { teilExamTemplate, teilPlacementTemplate } from "@/lib/exam/teil/templates";
import { resolveSigningSecret } from "@/lib/signing-secret";
import { createInvitation, examLinkUrl, linkVerdict } from "@/server/invite";
import { bankCounts } from "@/server/panel";
import { teilStockCounts } from "@/server/teil-sets";
import { ensureTemplateBlueprint } from "@/server/template-blueprint";

/**
 * The machine API's database side (docs/INTEGRATION.md). The organisation is
 * INTEGRATION_ORG_ID, or the only organisation there is; the invitations are
 * written in the name of INTEGRATION_USER_ID, or the organisation's first
 * owner, so the audit log and "invited by" name a person who answers for them.
 */

export type IntegrationContext = { orgId: string; actorId: string };

export async function integrationContext(env: Record<string, string | undefined> = process.env): Promise<IntegrationContext | null> {
  let orgId = env.INTEGRATION_ORG_ID?.trim() || null;
  if (!orgId) {
    const orgs = await db.select({ id: organizations.id }).from(organizations).limit(2);
    if (orgs.length !== 1) return null;
    orgId = orgs[0].id;
  }
  const wanted = env.INTEGRATION_USER_ID?.trim();
  const [actor] = wanted
    ? await db.select({ id: users.id }).from(users).where(and(eq(users.id, wanted), eq(users.orgId, orgId)))
    : await db.select({ id: users.id }).from(users).where(and(eq(users.orgId, orgId), eq(users.role, "OWNER"))).orderBy(asc(users.createdAt)).limit(1);
  if (!actor) return null;
  return { orgId, actorId: actor.id };
}

const origin = () => process.env.APP_ORIGIN ?? "http://localhost:3100";
export const reportUrlOf = (assessmentId: string) => `${origin()}/exam/students/${assessmentId}`;

function secretOrNull(): string | null {
  try {
    return resolveSigningSecret(process.env);
  } catch {
    return null;
  }
}

type Row = typeof integrationCandidates.$inferSelect;

/** Everything the status needs about one invitation, in two reads. */
async function loadState(row: Row) {
  const [joined] = await db
    .select({ exam: examAssessments, attempt: attempts, result: examResults })
    .from(examAssessments)
    .leftJoin(attempts, eq(attempts.assessmentId, examAssessments.assessmentId))
    .leftJoin(examResults, eq(examResults.attemptId, attempts.id))
    .where(eq(examAssessments.assessmentId, row.assessmentId));
  const links = await db.select().from(assessmentLinks).where(eq(assessmentLinks.assessmentId, row.assessmentId)).orderBy(desc(assessmentLinks.createdAt));
  // At most one link is not EXPIRED (one_active_link_per_assessment).
  const link = links.find((l) => l.status !== "EXPIRED") ?? links[0] ?? null;
  return { exam: joined?.exam ?? null, attempt: joined?.attempt ?? null, result: joined?.result ?? null, link };
}

/** The link again, when it still opens the exam; null otherwise (finished, expired, or not recoverable). */
function liveLink(link: Awaited<ReturnType<typeof loadState>>["link"], now: Date): string | null {
  const s = secretOrNull();
  if (!link || !s) return null;
  const v = linkVerdict(link, now, s);
  return v.ok ? examLinkUrl(v.raw) : null;
}

export async function statusBodyOf(row: Row, now = new Date()): Promise<CandidateStatusBody> {
  const st = await loadState(row);
  const status = integrationStatusOf({
    linkStatus: st.link?.status ?? null,
    linkExpiresAt: st.link?.expiresAt ?? null,
    attempt: st.attempt,
    resultStatus: st.result?.status ?? null,
    now,
  });
  return {
    candidateId: row.id,
    externalId: row.externalId,
    status,
    link: status === "invited" || status === "started" ? liveLink(st.link, now) : null,
    expiresAt: st.link?.expiresAt.toISOString() ?? null,
    startedAt: st.attempt?.startedAt?.toISOString() ?? null,
    completedAt: (st.attempt?.completedAt ?? st.attempt?.terminatedAt)?.toISOString() ?? null,
    result: st.exam
      ? integrationResultOf({
          mode: st.exam.mode,
          claimedLevel: st.exam.claimedLevel,
          result: st.result ? { status: st.result.status, computed: st.result.computed, finalOverall: st.result.finalOverall, finalOutcome: st.result.finalOutcome, finalSkills: st.result.finalSkills } : null,
        })
      : null,
    reportUrl: reportUrlOf(row.assessmentId),
  };
}

export async function findIntegrationCandidate(orgId: string, id: string): Promise<Row | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const [row] = await db.select().from(integrationCandidates).where(and(eq(integrationCandidates.id, id), eq(integrationCandidates.orgId, orgId)));
  return row ?? null;
}

export type CreateCandidateResult =
  | { ok: true; created: boolean; body: CandidateStatusBody }
  | { ok: false; code: "COVERAGE" | "EXAM" | "INVITE_FAILED" };

/**
 * Invites one student to the exam the request names, in the integration's name. A verification at a level where all
 * five Teil modules are stocked gets the Teil exam (plan 2026-12-04, P6.5); a placement, while TEIL_PLACEMENT is on
 * and every placement part is stocked, the placement on Teil sets (plan 2026-12-04-teil-placement, P3); any other
 * request, today's exam.
 */
export async function integrationInvite(ctx: IntegrationContext, req: CandidateRequest) {
  const counts = await teilStockCounts(ctx.orgId);
  const teil = integrationTeil(req, teilLevelsStock(counts));
  const teilPlacement = integrationPlacement(req, counts);
  if (teilPlacement) {
    // The same result fields as today's placement: a CEFR level and sublevel, never above C1.
    const ensured = await ensureTemplateBlueprint(ctx.orgId, ctx.actorId, teilPlacementTemplate(), "tr");
    if (!ensured.ok) return { ok: false as const, code: "COVERAGE" as const };
    const r = await createInvitation({
      orgId: ctx.orgId,
      blueprintId: ensured.blueprint.id,
      fullName: req.fullName,
      email: req.email,
      claimedLevel: null,
      locale: req.locale,
      invitedBy: ctx.actorId,
      ttlDays: req.expiresInDays,
      teilPlacement,
    });
    if (!r.ok) return { ok: false as const, code: "INVITE_FAILED" as const };
    return { ok: true as const, assessmentId: r.assessmentId };
  }
  if (teil) {
    const ensured = await ensureTemplateBlueprint(ctx.orgId, ctx.actorId, teilExamTemplate(teil.purpose), "tr");
    if (!ensured.ok) return { ok: false as const, code: "COVERAGE" as const };
    const r = await createInvitation({
      orgId: ctx.orgId,
      blueprintId: ensured.blueprint.id,
      fullName: req.fullName,
      email: req.email,
      claimedLevel: req.claimedLevel,
      locale: req.locale,
      invitedBy: ctx.actorId,
      ttlDays: req.expiresInDays,
      teil,
    });
    if (!r.ok) return { ok: false as const, code: "INVITE_FAILED" as const };
    return { ok: true as const, assessmentId: r.assessmentId };
  }
  const template = readyTemplateByKey(req.mode === "placement" ? PLACEMENT_TEMPLATE : VERIFICATION_TEMPLATE);
  if (!template) return { ok: false as const, code: "EXAM" as const };
  // Template exams carry their name in the panel's language; the school's panel default is Turkish.
  const ensured = await ensureTemplateBlueprint(ctx.orgId, ctx.actorId, template, "tr");
  if (!ensured.ok) return { ok: false as const, code: "COVERAGE" as const };
  const bp = ensured.blueprint;
  if (!bankCoverage(await bankCounts(ctx.orgId), bp.config, bp.mode, req.claimedLevel).ok) return { ok: false as const, code: "COVERAGE" as const };
  const r = await createInvitation({
    orgId: ctx.orgId,
    blueprintId: bp.id,
    fullName: req.fullName,
    email: req.email,
    claimedLevel: req.claimedLevel,
    locale: req.locale,
    invitedBy: ctx.actorId,
    ttlDays: req.expiresInDays,
  });
  if (!r.ok) return { ok: false as const, code: "INVITE_FAILED" as const };
  return { ok: true as const, assessmentId: r.assessmentId };
}

/**
 * POST /api/integration/candidates: one invitation per externalId and exam.
 * A repeat call returns the same candidate and, while it still opens the
 * exam, the same link. A link that expired before the student started is
 * replaced by a fresh invitation on the same candidate id; a started or
 * finished exam is returned as it is (no new link: a retake is the school's
 * decision, made in the panel).
 */
export async function createOrReuseCandidate(ctx: IntegrationContext, req: CandidateRequest, now = new Date()): Promise<CreateCandidateResult> {
  const [existing] = await db
    .select()
    .from(integrationCandidates)
    .where(and(eq(integrationCandidates.orgId, ctx.orgId), eq(integrationCandidates.externalId, req.externalId), eq(integrationCandidates.examKey, req.examKey)));

  if (existing) {
    const body = await statusBodyOf(existing, now);
    if (body.status !== "expired") return { ok: true, created: false, body };
    const fresh = await integrationInvite(ctx, req);
    if (!fresh.ok) return fresh;
    const [row] = await db
      .update(integrationCandidates)
      .set({ assessmentId: fresh.assessmentId, notifiedStatus: null, webhookAttempts: 0, webhookNextAt: null, webhookLastError: null, updatedAt: now })
      .where(eq(integrationCandidates.id, existing.id))
      .returning();
    await audit(ctx, "integration.candidate.reinvite", fresh.assessmentId, { externalId: req.externalId, examKey: req.examKey });
    return { ok: true, created: true, body: await statusBodyOf(row, now) };
  }

  const fresh = await integrationInvite(ctx, req);
  if (!fresh.ok) return fresh;
  const inserted = await db
    .insert(integrationCandidates)
    .values({ orgId: ctx.orgId, externalId: req.externalId, examKey: req.examKey, assessmentId: fresh.assessmentId })
    .onConflictDoNothing({ target: [integrationCandidates.orgId, integrationCandidates.externalId, integrationCandidates.examKey] })
    .returning();
  if (inserted.length === 0) {
    // A parallel call with the same key won: hand back its candidate. The invitation made here stays unused in the panel.
    const [winner] = await db
      .select()
      .from(integrationCandidates)
      .where(and(eq(integrationCandidates.orgId, ctx.orgId), eq(integrationCandidates.externalId, req.externalId), eq(integrationCandidates.examKey, req.examKey)));
    return { ok: true, created: false, body: await statusBodyOf(winner, now) };
  }
  await audit(ctx, "integration.candidate.create", fresh.assessmentId, { externalId: req.externalId, examKey: req.examKey });
  return { ok: true, created: true, body: await statusBodyOf(inserted[0], now) };
}

async function audit(ctx: IntegrationContext, action: string, assessmentId: string, meta: Record<string, unknown>) {
  await db.insert(auditLogs).values({ orgId: ctx.orgId, actorId: ctx.actorId, action, subjectType: "assessment", subjectId: assessmentId, meta });
}

/**
 * Rows whose webhook may be due: not yet told "reviewed" or "expired", not waiting out a
 * backoff, still under the attempt limit, and whose candidate still exists.
 */
export async function webhookCandidates(now: Date, maxAttempts: number, limit: number): Promise<Row[]> {
  return db
    .select({ row: integrationCandidates })
    .from(integrationCandidates)
    .innerJoin(assessments, eq(assessments.id, integrationCandidates.assessmentId))
    .innerJoin(candidates, eq(candidates.id, assessments.candidateId))
    .where(
      and(
        // reviewed and expired are where an invitation ends (a re-invite clears notified_status).
        or(isNull(integrationCandidates.notifiedStatus), sql`${integrationCandidates.notifiedStatus} not in ('reviewed', 'expired')`),
        or(isNull(integrationCandidates.webhookNextAt), lte(integrationCandidates.webhookNextAt, now)),
        sql`${integrationCandidates.webhookAttempts} < ${maxAttempts}`,
        isNull(candidates.deletedAt),
      ),
    )
    .orderBy(asc(integrationCandidates.updatedAt))
    .limit(limit)
    .then((rows) => rows.map((r) => r.row));
}

export async function markWebhook(id: string, set: Partial<Pick<Row, "notifiedStatus" | "webhookAttempts" | "webhookNextAt" | "webhookLastError">>, now: Date) {
  await db.update(integrationCandidates).set({ ...set, updatedAt: now }).where(eq(integrationCandidates.id, id));
}

export async function touchRows(ids: string[], now: Date) {
  if (ids.length) await db.update(integrationCandidates).set({ updatedAt: now }).where(inArray(integrationCandidates.id, ids));
}

