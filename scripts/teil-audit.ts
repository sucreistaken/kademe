/**
 * Audit of the school's own bank against the Teil template (spec 2026-12-04, step 3): proposes SCHOOL Teil sets
 * from the existing stimuli and items (bank pool and Halil Bey's course-test forms), says for every item why it
 * fits or not, and with --apply writes the sets.
 *
 *   DATABASE_URL=postgresql://kademe:kademe@localhost:5434/kademe_teil pnpm teil:audit [--out <dir>] [--apply]
 *
 * Writes `teil-audit.tsv` (one row per item) and `teil-audit-summary.txt` to --out (default: a new folder in the
 * OS temp dir; a folder inside the repository is refused, the list does not belong in git). Prints the summary. The
 * summary ends with two lists over every imported set: the split official tasks the draw serves whole (a set and its
 * partner) and the served sets drawn last because their instruction promises more tasks per text than they hold.
 *
 * --apply writes the proposed sets, one transaction per set: a teil_sets row (source SCHOOL) and teil_set_id /
 * teil_order on its stimuli and items, nothing else. Idempotent: a set already written with the same rows is
 * skipped. Before and after it compares what the pre-Teil engines see (bank pool, course forms) and fails when
 * anything moved.
 *
 * Refuses a database whose name does not end in `_teil` or `_check` unless --allow-working-db (the guard of
 * teil:import); the shared `kademe` database is refused, except on production with
 * `--production --confirm-db=<host:port/db>` (the same guard as bank:topup, see docs/TEIL-SETS.md "Commands").
 *
 *   --org <id or name>    the organisation (default: the only one)
 */
import "dotenv/config";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { teilDbMode, teilImportRefusal } from "../src/server/teil-import";

const REPO_ROOT = path.resolve(__dirname, "..");

function outsideRepo(dir: string): boolean {
  const rel = path.relative(REPO_ROOT, path.resolve(dir));
  return rel.startsWith("..") || path.isAbsolute(rel);
}

async function main() {
  const args = process.argv.slice(2);
  const flagValue = (name: string) => {
    const i = args.indexOf(name);
    if (i < 0) return undefined;
    const v = args[i + 1];
    if (!v || v.startsWith("--")) {
      console.error(`${name} needs a value.`);
      process.exit(2);
    }
    return v;
  };
  const known = new Set(["--out", "--org", "--apply", "--allow-working-db", "--production"]);
  const isKnown = (a: string) => known.has(a) || a.startsWith("--confirm-db=");
  const unknown = args.filter((a, i) => a.startsWith("--") ? !isKnown(a) : !["--out", "--org"].includes(args[i - 1]));
  if (unknown.length) {
    console.error(`Unknown argument(s): ${unknown.join(" ")}\nUsage: pnpm teil:audit [--out <dir>] [--apply] [--org <id or name>] [--allow-working-db | --production --confirm-db=<host:port/db>]`);
    process.exit(2);
  }
  const apply = args.includes("--apply");
  const orgArg = flagValue("--org");
  const refusal = teilImportRefusal(process.env.DATABASE_URL, teilDbMode(args));
  if (refusal) {
    console.error(`Refusing: ${refusal}`);
    process.exit(2);
  }
  const dbName = new URL(process.env.DATABASE_URL!).pathname.slice(1);
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const outDir = path.resolve(flagValue("--out") ?? path.join(os.tmpdir(), `teil-audit-${dbName}-${stamp}`));
  if (!outsideRepo(outDir)) {
    console.error(`Refusing to write the audit list inside the repository (${outDir}); pass --out with a folder outside it.`);
    process.exit(2);
  }

  const { db } = await import("../src/db");
  const { organizations } = await import("../src/db/schema");
  const { planAudit } = await import("../src/lib/exam/teil/audit");
  const { auditSummary, auditTsv } = await import("../src/lib/exam/teil/audit-report");
  const { applyAuditPlan, loadAuditInput, loadOtherCoverage, poolSnapshot, samePool } = await import("../src/server/teil-audit");
  const { teilPromiseAudit } = await import("../src/server/teil-sets");
  const { promiseShortfallReport } = await import("../src/lib/exam/teil/partner");

  const orgs = await db.select({ id: organizations.id, name: organizations.name }).from(organizations);
  const matching = orgArg ? orgs.filter((o) => o.id === orgArg || o.name === orgArg) : orgs;
  if (matching.length !== 1) {
    console.error(matching.length === 0 ? `No organisation ${orgArg ?? ""}.`.trim() : `${matching.length} organisations: pass --org <id or name>.`);
    process.exit(2);
  }
  const org = matching[0];

  const input = await loadAuditInput(org.id);
  const plan = planAudit(input);
  // Every imported set, not only the school's: split official tasks served whole, and the sets drawn last because
  // their instruction promises more tasks per text than they hold (src/lib/exam/teil/partner.ts).
  const promise = await teilPromiseAudit(org.id);
  const summary =
    auditSummary(plan, input, {
      title: `Teil audit of the school bank: ${org.name}, database ${dbName}, ${new Date().toISOString().slice(0, 10)}`,
      coverageBefore: await loadOtherCoverage(org.id),
    }) + promiseShortfallReport(promise.shortfalls, promise.pairs);
  fs.mkdirSync(outDir, { recursive: true });
  const tsvPath = path.join(outDir, "teil-audit.tsv");
  const summaryPath = path.join(outDir, "teil-audit-summary.txt");
  fs.writeFileSync(tsvPath, auditTsv(plan, input));
  fs.writeFileSync(summaryPath, summary);
  console.log(summary);
  console.log(`Wrote ${tsvPath}\nWrote ${summaryPath}`);
  if (!apply) process.exit(0);

  const before = await poolSnapshot(org.id);
  const report = await applyAuditPlan(plan, org.id);
  const after = await poolSnapshot(org.id);
  const unchanged = samePool(before, after);
  const lines = [
    "",
    `Applied to ${dbName}: ${report.created.length} sets created, ${report.unchanged.length} already there, ${report.refused.length} refused, ${report.stale.length} stale.`,
    ...report.refused.map((r) => `  REFUSED ${r.key}: ${r.reason}`),
    ...report.stale.map((k) => `  STALE   ${k} (an earlier run wrote it; this plan no longer proposes it; left as it is)`),
    `Pre-Teil engines before: bank pool ${before.bankItems.n} items / ${before.bankStimuli.n} stimuli, course forms ${before.courseItems.n} items.`,
    `Pre-Teil engines after:  bank pool ${after.bankItems.n} items / ${after.bankStimuli.n} stimuli, course forms ${after.courseItems.n} items.`,
    `Same rows (ids, status, course form and order hashed): ${unchanged ? "yes" : "NO"}.`,
  ];
  console.log(lines.join("\n"));
  fs.appendFileSync(summaryPath, lines.join("\n") + "\n");
  process.exit(unchanged && report.refused.length === 0 ? 0 : 1);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
