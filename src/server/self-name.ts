import { and, eq, isNull, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { auditLogs, candidates } from "@/db/schema";
import type { CandidateContext } from "@/lib/candidate-context";

/**
 * A nameless link's student names themselves on the first page (the consent screen, owner request 2026-12-07): the
 * name, and the e-mail when one was typed, go onto the candidate row, so the panel list, the result page, the report
 * and every later exam's "seen before" lookup (by e-mail) read them like an invited student's. Only while the row has
 * no name: a link never renames a student the school named, and a second tab that got there first wins. Audited in
 * nobody's name (the student did it), without the values. False when the row already had a name.
 */
export async function saveSelfName(ctx: Pick<CandidateContext, "assessment" | "candidate">, value: { fullName: string; email: string | null }): Promise<boolean> {
  return db.transaction(async (tx) => {
    const updated = await tx
      .update(candidates)
      .set({ fullName: value.fullName, ...(value.email ? { email: value.email } : {}) })
      .where(and(eq(candidates.id, ctx.candidate.id), or(isNull(candidates.fullName), sql`btrim(${candidates.fullName}) = ''`)))
      .returning({ id: candidates.id });
    if (updated.length === 0) return false;
    await tx.insert(auditLogs).values({
      orgId: ctx.assessment.orgId,
      actorId: null,
      action: "student.self_name",
      subjectType: "assessment",
      subjectId: ctx.assessment.id,
      meta: { email: value.email !== null },
    });
    return true;
  });
}
