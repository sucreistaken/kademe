/**
 * Prints the writing process features (src/lib/writing-process/analysis.ts) of
 * every logged writing answer, one row per answer, so the thresholds in
 * WRITING_PROCESS_CONFIG can be set from the school's own trial attempts
 * (docs/PROCTORING.md, "Yazma süreci", calibration). Read-only: it writes nothing.
 *
 *   pnpm writing:calibrate [--days 14] [--all] [--assessment <id> ...] [--csv]
 *
 *   --days <n>          attempts of the last n days (default 14)
 *   --all               every assessment, not only the manager test links (is_test)
 *   --assessment <id>   only these assessments (repeatable); ignores --days and --all
 *   --csv               comma-separated output instead of the aligned table
 *
 * The "would review" column lists what WOULD put the answer on "review" with
 * WRITING_PROCESS_FLAG=on; it is printed whatever the flag says.
 */
import "dotenv/config";
import { and, asc, eq, gte, inArray, type SQL } from "drizzle-orm";
import { db } from "../src/db";
import { assessments, attempts, candidates, writingProcess } from "../src/db/schema";
import { loadWritingProcess } from "../src/server/writing-process";
import { analyzeWritingProcess } from "../src/lib/writing-process/analysis";

async function main() {
  const args = process.argv.slice(2);
  const values = (name: string) => args.flatMap((a, i) => (a === name && args[i + 1] && !args[i + 1].startsWith("--") ? [args[i + 1]] : []));
  const ids = values("--assessment");
  const days = Number(values("--days")[0] ?? 14);
  const all = args.includes("--all");
  const csv = args.includes("--csv");

  const where: SQL[] = [];
  if (ids.length > 0) where.push(inArray(assessments.id, ids));
  else {
    where.push(gte(writingProcess.createdAt, new Date(Date.now() - days * 86_400_000)));
    if (!all) where.push(eq(assessments.isTest, true));
  }
  const rows = await db
    .select({
      orgId: writingProcess.orgId,
      responseId: writingProcess.itemResponseId,
      assessmentId: assessments.id,
      name: candidates.fullName,
      createdAt: writingProcess.createdAt,
    })
    .from(writingProcess)
    .innerJoin(attempts, eq(attempts.id, writingProcess.attemptId))
    .innerJoin(assessments, eq(assessments.id, attempts.assessmentId))
    .innerJoin(candidates, eq(candidates.id, assessments.candidateId))
    .where(and(...where))
    .orderBy(asc(writingProcess.createdAt));

  const header = [
    "when",
    "assessment",
    "name",
    "chars",
    "min",
    "revRatio",
    "nonLinear",
    "pauses",
    "boundary",
    "longestIdleS",
    "burstCpm",
    "cpm",
    "level",
    "speedVsLvl",
    "gaze",
    "sideGlances",
    "downShare",
    "cycles",
    "focus",
    "focusCycles",
    "pasteEv",
    "largeIns",
    "wouldReview",
  ];
  const table: string[][] = [];
  for (const r of rows) {
    const view = await loadWritingProcess(r.orgId, r.responseId);
    if (!view) continue;
    // Recomputed here with the verdict on, so the reasons are listed whatever the flag says.
    const a = analyzeWritingProcess(view.timeline, { events: view.events, referenceLevel: view.analysis.features.referenceLevel, verdict: true });
    const f = a.features;
    const n = (v: number | null, d = 2) => (v === null ? "-" : String(Math.round(v * 10 ** d) / 10 ** d));
    table.push([
      r.createdAt.toISOString().slice(0, 16).replace("T", " "),
      r.assessmentId.slice(0, 8),
      (r.name ?? "-").slice(0, 24),
      String(f.finalLength),
      n(f.durationMs / 60_000, 1),
      n(f.revisionRatio),
      n(f.nonLinearShare, 3),
      String(f.pauseCount),
      n(f.boundaryPauseShare),
      n(f.longestIdleMs / 1000, 1),
      n(f.burstAfterIdleCpm, 0),
      n(f.typingCpm, 0),
      f.referenceLevel ?? "-",
      n(f.speedVsLevel),
      f.gazeRecorded ? "yes" : "no",
      String(f.sideGlances),
      n(f.downShare),
      String(f.glanceBurstCycles),
      String(f.focusLosses),
      String(f.focusBurstCycles),
      String(f.pasteEvents),
      String(f.largeInserts),
      a.reasons.join("+") || "-",
    ]);
  }
  if (table.length === 0) {
    console.log("No writing process logs found. Run the trial attempts first (docs/PROCTORING.md, Yazma süreci).");
    return;
  }
  if (csv) {
    for (const line of [header, ...table]) console.log(line.map((c) => (/[",]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(","));
    return;
  }
  const widths = header.map((h, i) => Math.max(h.length, ...table.map((row) => row[i].length)));
  for (const line of [header, ...table]) console.log(line.map((c, i) => c.padEnd(widths[i])).join("  "));
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
