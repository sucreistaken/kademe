"use server";

import { and, eq, gt } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/db";
import { auditLogs, teilSets } from "@/db/schema";
import { requireUser } from "@/server/session";

/*
 * The teacher's review of a Teil set (plan 2026-12-04-teil-review-list, B2): mark it fine, retire it with a reason,
 * or bring back one he retired. Each writes the `teil_sets` row only: its items, stimuli and every served snapshot
 * stay as they are (R2), so running and finished exams are untouched. Every write is scoped to the user's org.
 */

const uuid = z.uuid();
const LIST = "/exam/bank/teil";
const NOTE_MAX = 500;
const REASON_MIN = 3;

const pageOf = (id: string) => `${LIST}/${id}`;

function refresh(id: string) {
  revalidatePath(LIST);
  revalidatePath(pageOf(id));
  revalidatePath("/exam/bank");
}

/** The set row of the user's org, or a redirect to the list (an id of another org reads as not found). */
async function ownSet(formData: FormData, orgId: string) {
  const id = String(formData.get("setId") ?? "");
  if (!uuid.safeParse(id).success) redirect(LIST);
  const [set] = await db
    .select({ id: teilSets.id, key: teilSets.key, version: teilSets.version, status: teilSets.status, verdict: teilSets.reviewVerdict })
    .from(teilSets)
    .where(and(eq(teilSets.id, id), eq(teilSets.orgId, orgId)));
  if (!set) redirect(LIST);
  return set;
}

const text = (formData: FormData, name: string) => String(formData.get(name) ?? "").trim();

/** Marks an APPROVED set fine: verdict FINE, who and when, an optional note (500 characters at most). */
export async function markTeilSetFine(formData: FormData): Promise<void> {
  const user = await requireUser("bank:approve");
  const set = await ownSet(formData, user.orgId);
  const note = text(formData, "note");
  if (note.length > NOTE_MAX) redirect(`${pageOf(set.id)}?error=note`);
  if (set.status !== "APPROVED") redirect(`${pageOf(set.id)}?error=state`);
  const now = new Date();
  await db
    .update(teilSets)
    .set({ reviewVerdict: "FINE", reviewedBy: user.id, reviewedAt: now, reviewNote: note || null, updatedAt: now })
    .where(and(eq(teilSets.id, set.id), eq(teilSets.orgId, user.orgId), eq(teilSets.status, "APPROVED")));
  await db.insert(auditLogs).values({ orgId: user.orgId, actorId: user.id, action: "bank.teil.fine", subjectType: "teil_set", subjectId: set.id, meta: { key: set.key, version: set.version } });
  refresh(set.id);
  redirect(`${pageOf(set.id)}?done=fine`);
}

/**
 * Retires an APPROVED set with a reason (3 to 500 characters): status RETIRED, verdict RETIRED, the reason as the
 * note. Teil draws stop at once; a re-import of an unchanged file skips it and a changed one needs `--revive` (R4).
 */
export async function retireTeilSet(formData: FormData): Promise<void> {
  const user = await requireUser("bank:approve");
  const set = await ownSet(formData, user.orgId);
  const reason = text(formData, "reason");
  if (reason.length < REASON_MIN || reason.length > NOTE_MAX) redirect(`${pageOf(set.id)}?error=reason`);
  if (set.status !== "APPROVED") redirect(`${pageOf(set.id)}?error=state`);
  const now = new Date();
  await db
    .update(teilSets)
    .set({ status: "RETIRED", reviewVerdict: "RETIRED", reviewedBy: user.id, reviewedAt: now, reviewNote: reason, updatedAt: now })
    .where(and(eq(teilSets.id, set.id), eq(teilSets.orgId, user.orgId), eq(teilSets.status, "APPROVED")));
  await db.insert(auditLogs).values({ orgId: user.orgId, actorId: user.id, action: "bank.teil.retire", subjectType: "teil_set", subjectId: set.id, meta: { key: set.key, version: set.version, reason } });
  refresh(set.id);
  redirect(`${pageOf(set.id)}?done=retired`);
}

/**
 * Brings back a set a teacher retired (also the undo strip's action): APPROVED again and unreviewed, only while it is
 * still the newest version of its key, so an older version never comes back over a newer one (R3).
 */
export async function restoreTeilSet(formData: FormData): Promise<void> {
  const user = await requireUser("bank:approve");
  const set = await ownSet(formData, user.orgId);
  if (set.verdict !== "RETIRED" || set.status !== "RETIRED") redirect(`${pageOf(set.id)}?error=state`);
  const newer = await db
    .select({ id: teilSets.id })
    .from(teilSets)
    .where(and(eq(teilSets.orgId, user.orgId), eq(teilSets.key, set.key), gt(teilSets.version, set.version)));
  if (newer.length > 0) redirect(`${pageOf(set.id)}?error=newer`);
  const now = new Date();
  await db
    .update(teilSets)
    .set({ status: "APPROVED", reviewVerdict: null, reviewedBy: null, reviewedAt: null, reviewNote: null, updatedAt: now })
    .where(and(eq(teilSets.id, set.id), eq(teilSets.orgId, user.orgId), eq(teilSets.reviewVerdict, "RETIRED")));
  await db.insert(auditLogs).values({ orgId: user.orgId, actorId: user.id, action: "bank.teil.restore", subjectType: "teil_set", subjectId: set.id, meta: { key: set.key, version: set.version } });
  refresh(set.id);
  redirect(`${pageOf(set.id)}?done=restored`);
}
