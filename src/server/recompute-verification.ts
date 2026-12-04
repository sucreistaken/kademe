import { databaseTarget } from "./bank-topup";

/** The fields of `BlueprintConfig.teil` that make it a frozen Teil exam (spelled out: this core file imports no exam module). */
type TeilFields = { level: unknown; modules: unknown; parts: unknown; sittings: unknown; [field: string]: unknown };

/**
 * Whether scripts/recompute-verification.ts leaves an attempt alone (plan 2026-12-04, P2.2): a Teil verification is
 * decided by the 200-point rule, not by the verification verdict the script recomputes, and its result is recomputed
 * whenever a grading or a teacher's decision changes. Read from the exam's snapshot (`blueprint_snapshot`), with the
 * test of `resolvedTeil` (teil/config.ts): every frozen field set; the published exam holds nulls.
 */
export function skipsVerificationRecompute(snapshot: { teil?: TeilFields | null } | null | undefined): boolean {
  const t = snapshot?.teil;
  return !!t && t.level !== null && t.modules !== null && t.parts !== null && t.sittings !== null;
}

/**
 * The guard of scripts/recompute-verification.ts. The script rewrites the
 * stored `computed` result of every level verification that is not final, so it
 * never runs without `--confirm-db=<host:port/database>` equal to the target
 * parsed from DATABASE_URL (the same pattern as the bank top-up in production),
 * dry run included: a preview of the wrong database is a mistake too. Returns
 * the reason to refuse, or null.
 */
export function recomputeRefusal(url: string | undefined, confirmDb: string | undefined): string | null {
  const target = databaseTarget(url);
  if (!target) return "DATABASE_URL is missing or not a valid url.";
  if (!confirmDb) return `needs --confirm-db=${target} (the database this run would read and write).`;
  if (confirmDb !== target) return `--confirm-db=${confirmDb} does not match the database in DATABASE_URL (${target}).`;
  return null;
}

/** One report line: the outcome before and after, and the reasons it now has. */
export function recomputeLine(input: { attemptId: string; claimed: string | null; before: string | null; after: string | null; reasons: readonly string[] }): string {
  const reasons = input.reasons.length ? ` (${input.reasons.join(", ")})` : "";
  return `${input.attemptId} claim ${input.claimed ?? "-"}: ${input.before ?? "none"} -> ${input.after ?? "none"}${reasons}`;
}
