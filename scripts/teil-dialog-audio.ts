/**
 * Carries the recorded dialogue partner lines of live Teil sets from one database to another (go-live), so nothing is
 * voiced twice and lines voiced by another engine (the ElevenLabs lines of six A2/B1 dialogues) keep their audio.
 *
 *   DATABASE_URL=.../kademe_teil pnpm teil:dialog-audio --export <map.json>
 *   DATABASE_URL=.../kademe      pnpm teil:dialog-audio --apply <map.json> [--dry-run] --production --confirm-db=<host:port/db>
 *
 * --export writes every voiced partner line of the live sets (set key, content hash, item, turn, DEFAULT/ALT, text,
 * audio key and length; src/lib/exam/teil/dialog-audio-map.ts). Reads only.
 *
 * --apply writes the mapped audio into the lines that have none, matched by set key and content hash (so only into
 * the same set file imported again), item, turn and text, under the row lock `bank:tts` uses. It refuses before
 * writing anything when a map line matches no live line or a mapped recording is missing from the storage: copy the
 * recordings into the storage first (LOCAL_STORAGE_DIR on the VM). A line that already has audio keeps it, so a
 * second run writes nothing. Run it after `teil:import` and before `bank:tts --dialog-only`, which then finds nothing
 * to voice.
 *
 * Same database rule as `pnpm teil:import` (`--allow-working-db`, `--production --confirm-db=<host:port/db>`).
 */
import "dotenv/config";
import fs from "node:fs";
import { teilDbMode, teilImportRefusal } from "../src/server/teil-import";

async function main() {
  const args = process.argv.slice(2);
  const valueOf = (name: string) => {
    const i = args.indexOf(name);
    if (i < 0) return undefined;
    const v = args[i + 1];
    if (!v || v.startsWith("--")) {
      console.error(`${name} needs a value.`);
      process.exit(2);
    }
    return v;
  };
  const exportTo = valueOf("--export");
  const applyFrom = valueOf("--apply");
  if (!exportTo === !applyFrom) {
    console.error("Usage: pnpm teil:dialog-audio (--export <map.json> | --apply <map.json> [--dry-run]) [--org <id or name>] [--allow-working-db | --production --confirm-db=<host:port/db>]");
    process.exit(2);
  }
  const refusal = teilImportRefusal(process.env.DATABASE_URL, teilDbMode(args));
  if (refusal) {
    console.error(`Refusing: ${refusal}`);
    process.exit(2);
  }
  const dryRun = args.includes("--dry-run");
  const orgArg = valueOf("--org");

  const { and, eq, ne, sql } = await import("drizzle-orm");
  const { db } = await import("../src/db");
  const { items, organizations, teilSets } = await import("../src/db/schema");
  const { exportDialogAudio, parseDialogAudioMap, planDialogAudio } = await import("../src/lib/exam/teil/dialog-audio-map");
  const { dialogLinesWithoutAudio, writeDialogLineAudio } = await import("../src/server/bank-import");
  const { getStorage } = await import("../src/lib/storage");

  const orgs = await db.select({ id: organizations.id, name: organizations.name }).from(organizations);
  const matching = orgArg ? orgs.filter((o) => o.id === orgArg || o.name === orgArg) : orgs;
  if (matching.length !== 1) {
    console.error(matching.length === 0 ? "No such organisation." : `${matching.length} organisations: pass --org <id or name>.`);
    process.exit(2);
  }
  const org = matching[0];
  const dbName = new URL(process.env.DATABASE_URL!).pathname.slice(1);

  const rows = await db
    .select({ itemId: items.id, setKey: teilSets.key, contentHash: teilSets.contentHash, teilOrder: items.teilOrder, key: items.answerKey })
    .from(items)
    .innerJoin(teilSets, eq(teilSets.id, items.teilSetId))
    .where(and(eq(items.orgId, org.id), eq(teilSets.status, "APPROVED"), ne(items.status, "RETIRED"), sql`${items.answerKey}->>'kind' = 'DIALOG'`));

  if (exportTo) {
    const map = exportDialogAudio(rows);
    fs.writeFileSync(exportTo, `${JSON.stringify(map, null, 2)}\n`);
    const sets = new Set(map.lines.map((l) => l.set)).size;
    console.log(`Exported ${map.lines.length} voiced partner line(s) of ${sets} set(s) from ${dbName} to ${exportTo}.`);
    process.exit(0);
  }

  const parsed = parseDialogAudioMap(JSON.parse(fs.readFileSync(applyFrom!, "utf8")));
  if (!parsed.ok) {
    console.error(`${applyFrom} is not a dialogue audio map:\n${parsed.errors.map((e) => `  - ${e}`).join("\n")}`);
    process.exit(1);
  }
  const plan = planDialogAudio(parsed.map, rows);
  const storage = getStorage();
  const missingFiles: string[] = [];
  for (const key of new Set(plan.write.map((w) => w.audioKey))) {
    try {
      const s = await storage.openStream(key, { start: 0, end: 0 });
      await s.stream?.cancel?.();
    } catch {
      missingFiles.push(key);
    }
  }
  console.log(`${dryRun ? "DRY RUN " : ""}Dialogue audio map ${applyFrom} (${parsed.map.lines.length} line(s)) on ${dbName}, ${rows.length} live dialogue item(s):`);
  console.log(`  to write ${plan.write.length}, already the same ${plan.same}, kept (other audio) ${plan.kept.length}, unmatched ${plan.unmatched.length}, recordings missing from storage ${missingFiles.length}`);
  for (const k of plan.kept) console.log(`  KEPT      ${k}`);
  for (const u of plan.unmatched) console.log(`  UNMATCHED ${u}`);
  for (const f of missingFiles) console.log(`  MISSING   ${f}`);
  if (plan.unmatched.length > 0 || missingFiles.length > 0) {
    console.log("Refusing: nothing was written. Import the same set files and copy the recordings into the storage first.");
    process.exit(1);
  }
  if (!dryRun) {
    let wrote = 0;
    for (const w of plan.write) {
      if (await writeDialogLineAudio(w.itemId, w.turn, w.which, { key: w.audioKey, durationMs: w.audioMs })) wrote++;
      else console.log(`  SKIPPED   ${w.label}: changed meanwhile, left as it is`);
    }
    console.log(`  wrote ${wrote}`);
  }
  const pending = (await dialogLinesWithoutAudio()).filter((d) => rows.some((r) => r.itemId === d.itemId));
  const left = pending.reduce((n, d) => n + d.missing.length, 0);
  console.log(`Partner lines of live sets still without audio${dryRun ? " (before this run)" : ""}: ${left}${left ? ` (bank:tts --dialog-only would voice them: ${pending.map((d) => d.setKey).join(", ")})` : ""}`);
  process.exit(0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
