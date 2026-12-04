import { createHash } from "node:crypto";
import { and, eq, inArray, isNotNull, isNull, like, notLike, or, sql, type SQL } from "drizzle-orm";
import { inBankPool, stimulusInBankPool } from "@/db/bank-pool";
import { items, stimuli, teilSets } from "@/db/schema";
import { canonicalJson } from "@/db/seed-bank/seed-key";
import { AUDIT_KEY_PREFIX, type AuditInput, type AuditPlan, type ProposedSet } from "@/lib/exam/teil/audit";
import { coverageKey } from "./teil-import";

/** A row the audit may read: in no set, or in a set an earlier run of this audit wrote. */
const auditable = (setId: SQL): SQL =>
  or(sql`${setId} is null`, sql`${setId} in (select ${teilSets.id} from ${teilSets} where ${teilSets.key} like ${`${AUDIT_KEY_PREFIX}%`})`)!;

/** The school's own rows (bank pool and course forms), as the planner reads them. Official and publisher sets are not read. */
export async function loadAuditInput(orgId: string): Promise<AuditInput> {
  const { db } = await import("@/db");
  const stimulusRows = await db
    .select({
      id: stimuli.id,
      section: stimuli.section,
      level: stimuli.level,
      title: stimuli.title,
      body: stimuli.body,
      maxPlays: stimuli.maxPlays,
      audioKey: stimuli.audioKey,
      audioDurationMs: stimuli.audioDurationMs,
      speakers: stimuli.speakers,
      courseForm: stimuli.courseForm,
      seedKey: stimuli.seedKey,
    })
    .from(stimuli)
    .where(and(eq(stimuli.orgId, orgId), auditable(sql`${stimuli.teilSetId}`)))
    .orderBy(stimuli.id);
  const itemRows = await db
    .select({
      id: items.id,
      section: items.section,
      level: items.level,
      type: items.type,
      skillTag: items.skillTag,
      prompt: items.prompt,
      content: items.content,
      key: items.answerKey,
      stimulusId: items.stimulusId,
      orderInStimulus: items.orderInStimulus,
      courseForm: items.courseForm,
      courseOrder: items.courseOrder,
      status: items.status,
      seedKey: items.seedKey,
    })
    .from(items)
    .where(and(eq(items.orgId, orgId), auditable(sql`${items.teilSetId}`)))
    .orderBy(items.id);
  return {
    stimuli: stimulusRows.map((s) => ({
      id: s.id,
      section: s.section,
      level: s.level,
      title: s.title,
      body: s.body,
      maxPlays: s.maxPlays,
      seconds: s.audioDurationMs === null ? null : s.audioDurationMs / 1000,
      hasRecording: s.audioKey !== null,
      hasScript: s.body.trim().length > 0 && (s.speakers?.length ?? 0) > 0,
      courseForm: s.courseForm,
      seedKey: s.seedKey,
    })),
    items: itemRows,
  };
}

/** Live sets per level, part and format that this audit did not write (official, publisher and other sets). */
export async function loadOtherCoverage(orgId: string): Promise<Map<string, number>> {
  const { db } = await import("@/db");
  const rows = await db
    .select({ level: teilSets.level, part: teilSets.part, format: teilSets.format })
    .from(teilSets)
    .where(and(eq(teilSets.orgId, orgId), eq(teilSets.status, "APPROVED"), notLike(teilSets.key, `${AUDIT_KEY_PREFIX}%`)));
  const counts = new Map<string, number>();
  for (const r of rows) counts.set(coverageKey(r.level, r.part, r.format), (counts.get(coverageKey(r.level, r.part, r.format)) ?? 0) + 1);
  return counts;
}

/** sha256 of the set's level, part, format and members in order: the same proposal always has the same hash. */
export function auditSetHash(set: ProposedSet): string {
  const content = { level: set.level, part: set.part, format: set.format, stimuli: set.stimuli.map((s) => s.id), items: set.items.map((i) => i.id) };
  return createHash("sha256").update(canonicalJson(content)).digest("hex");
}

/** The teil_sets row of a proposed set. Status APPROVED: the items already are. */
export function auditSetRow(set: ProposedSet, orgId: string): typeof teilSets.$inferInsert {
  return {
    orgId,
    key: set.key,
    version: 1,
    level: set.level,
    part: set.part,
    format: set.format,
    source: "SCHOOL",
    provider: null,
    sourceRef: { file: "school bank", exam: set.origins.join(", "), part: `${set.fromLevels.join("+")} ${set.part}` },
    licenseNote: "The school's own content, tagged from the existing bank by teil:audit; the items themselves are unchanged.",
    title: set.title,
    instruction: "",
    status: "APPROVED",
    contentHash: auditSetHash(set),
    blind: null,
  };
}

export type ApplyReport = {
  created: string[];
  unchanged: string[];
  refused: Array<{ key: string; reason: string }>;
  /** Audit sets in the database that the plan no longer proposes; left as they are. */
  stale: string[];
};

/**
 * Writes the proposed sets, one transaction per set: the set row, then `teil_set_id` and `teil_order` on its
 * stimuli and items, nothing else. Idempotent: a set whose key already holds the same members is skipped; a key that
 * holds other members is refused (never edited). Refuses a set whose rows are no longer free or approved.
 */
export async function applyAuditPlan(plan: AuditPlan, orgId: string): Promise<ApplyReport> {
  const { db } = await import("@/db");
  const report: ApplyReport = { created: [], unchanged: [], refused: [], stale: [] };
  const existing = await db
    .select({ key: teilSets.key, version: teilSets.version, contentHash: teilSets.contentHash, status: teilSets.status })
    .from(teilSets)
    .where(and(eq(teilSets.orgId, orgId), like(teilSets.key, `${AUDIT_KEY_PREFIX}%`)));
  const planned = new Set(plan.sets.map((s) => s.key));
  report.stale = existing.filter((e) => e.status === "APPROVED" && !planned.has(e.key)).map((e) => `${e.key} v${e.version}`);

  for (const set of plan.sets) {
    const hash = auditSetHash(set);
    const versions = existing.filter((e) => e.key === set.key);
    if (versions.some((e) => e.contentHash === hash && e.status === "APPROVED")) {
      report.unchanged.push(set.key);
      continue;
    }
    if (versions.length) {
      report.refused.push({ key: set.key, reason: `the key already holds other rows (v${Math.max(...versions.map((v) => v.version))}); retire that set before tagging again` });
      continue;
    }
    try {
      await db.transaction(async (tx) => {
        const itemIds = set.items.map((i) => i.id);
        const stimulusIds = set.stimuli.map((s) => s.id);
        const lockedItems = await tx
          .select({ id: items.id, teilSetId: items.teilSetId, status: items.status })
          .from(items)
          .where(and(eq(items.orgId, orgId), inArray(items.id, itemIds)))
          .for("update");
        const lockedStimuli = stimulusIds.length
          ? await tx.select({ id: stimuli.id, teilSetId: stimuli.teilSetId }).from(stimuli).where(and(eq(stimuli.orgId, orgId), inArray(stimuli.id, stimulusIds))).for("update")
          : [];
        if (lockedItems.length !== itemIds.length || lockedStimuli.length !== stimulusIds.length) throw new Error("a row of the set no longer exists");
        if (lockedItems.some((r) => r.teilSetId !== null) || lockedStimuli.some((r) => r.teilSetId !== null)) throw new Error("a row of the set is already in a set");
        if (lockedItems.some((r) => r.status !== "APPROVED")) throw new Error("an item of the set is no longer approved");

        const [row] = await tx.insert(teilSets).values(auditSetRow(set, orgId)).returning({ id: teilSets.id });
        for (const s of set.stimuli) {
          await tx.update(stimuli).set({ teilSetId: row.id, teilOrder: s.order }).where(and(eq(stimuli.id, s.id), isNull(stimuli.teilSetId)));
        }
        for (const i of set.items) {
          await tx.update(items).set({ teilSetId: row.id, teilOrder: i.order }).where(and(eq(items.id, i.id), isNull(items.teilSetId)));
        }
      });
      report.created.push(set.key);
    } catch (error) {
      report.refused.push({ key: set.key, reason: error instanceof Error ? error.message : String(error) });
    }
  }
  return report;
}

export type PoolSnapshot = {
  /** Items the old engines may draw (`inBankPool`): count and md5 of the sorted ids with their status. */
  bankItems: { n: number; hash: string };
  bankStimuli: { n: number; hash: string };
  /** Course-form items with their form and position, which the course tests read. */
  courseItems: { n: number; hash: string };
};

/** What the pre-Teil engines see, to prove tagging changes none of it. */
export async function poolSnapshot(orgId: string): Promise<PoolSnapshot> {
  const { db } = await import("@/db");
  const digest = (expr: SQL) => sql<string>`md5(coalesce(string_agg(${expr}, ',' order by ${expr}), ''))`;
  const [bank] = await db
    .select({ n: sql<number>`count(*)::int`, hash: digest(sql`${items.id}::text || ':' || ${items.status}`) })
    .from(items)
    .where(and(eq(items.orgId, orgId), inBankPool()));
  const [bankStim] = await db
    .select({ n: sql<number>`count(*)::int`, hash: digest(sql`${stimuli.id}::text`) })
    .from(stimuli)
    .where(and(eq(stimuli.orgId, orgId), stimulusInBankPool()));
  const [course] = await db
    .select({ n: sql<number>`count(*)::int`, hash: digest(sql`${items.id}::text || ':' || ${items.courseForm} || ':' || coalesce(${items.courseOrder}, -1)::text || ':' || ${items.status}`) })
    .from(items)
    .where(and(eq(items.orgId, orgId), isNotNull(items.courseForm)));
  return { bankItems: bank, bankStimuli: bankStim, courseItems: course };
}

export const samePool = (a: PoolSnapshot, b: PoolSnapshot): boolean =>
  a.bankItems.n === b.bankItems.n &&
  a.bankItems.hash === b.bankItems.hash &&
  a.bankStimuli.n === b.bankStimuli.n &&
  a.bankStimuli.hash === b.bankStimuli.hash &&
  a.courseItems.n === b.courseItems.n &&
  a.courseItems.hash === b.courseItems.hash;
