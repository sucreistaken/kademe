/**
 * Voices the listening clips of imported Teil sets that have no audio (docs/TEIL-SETS.md, "Audio").
 *
 *   DATABASE_URL=postgresql://kademe:kademe@localhost:5434/kademe_teil pnpm teil:tts [--dry-run]
 *
 * Takes every LISTENING clip of a live (APPROVED) Teil set without audio, voices its transcript with the bank's Gemini
 * TTS (src/lib/tts.ts: content addressed, so a clip already made for the same script and voices is reused, never paid
 * for twice) and stores the key, length and source hash on the row. A clip that has a real recording got it from its
 * set file at import, so it is never selected. Rerun after every import and after a quota error; it is idempotent.
 *
 * Same database rule as `pnpm teil:import`: a *_teil or *_check database on the local port, unless --allow-working-db.
 * The audio goes to the storage the import used: run from the main checkout, or set LOCAL_STORAGE_DIR to its .storage.
 *
 *   --dry-run             list what would be voiced, call nothing
 *   --key <prefix>        only sets whose key starts with the prefix
 *   --org <id or name>    the organisation (default: the only one)
 *   --allow-working-db    write to a local database not named *_teil / *_check
 *   --production --confirm-db=<host:port/db>   production (the go-live), as for teil:import
 */
import "dotenv/config";
import { eq } from "drizzle-orm";
import { teilDbMode, teilImportRefusal } from "../src/server/teil-import";

async function main() {
  const args = process.argv.slice(2);
  const flagValue = (name: string) => {
    const i = args.indexOf(name);
    return i >= 0 ? args[i + 1] : undefined;
  };
  for (const name of ["--org", "--key"]) {
    if (args.includes(name) && !flagValue(name)) {
      console.error(`${name} needs a value.`);
      process.exit(2);
    }
  }
  const refusal = teilImportRefusal(process.env.DATABASE_URL, teilDbMode(args));
  if (refusal) {
    console.error(`Refusing: ${refusal}`);
    process.exit(2);
  }
  const dryRun = args.includes("--dry-run");
  const keyPrefix = flagValue("--key");
  const orgArg = flagValue("--org");

  const { db } = await import("../src/db");
  const { organizations, stimuli } = await import("../src/db/schema");
  const { teilClipsWithoutAudio, teilTtsDecision, storedAudioMs } = await import("../src/server/teil-audio");
  const { synthesize, ttsAvailable } = await import("../src/lib/tts");
  const { recordAiRun } = await import("../src/lib/ai-runs");

  const orgs = await db.select({ id: organizations.id, name: organizations.name }).from(organizations);
  const matching = orgArg ? orgs.filter((o) => o.id === orgArg || o.name === orgArg) : orgs;
  if (matching.length !== 1) {
    console.error(matching.length === 0 ? `No organisation ${orgArg ?? ""}.`.trim() : `${matching.length} organisations: pass --org <id or name>.`);
    process.exit(2);
  }
  const org = matching[0];
  if (!dryRun && !ttsAvailable()) {
    console.log("NOT VERIFIED: GOOGLE_AI_API_KEY is not set, no audio was made.");
    process.exit(2);
  }

  const clips = (await teilClipsWithoutAudio(org.id)).filter((c) => !keyPrefix || c.setKey.startsWith(keyPrefix));
  console.log(`${dryRun ? "DRY RUN " : ""}${clips.length} Teil listening clip(s) without audio in ${org.name} (${new URL(process.env.DATABASE_URL!).pathname.slice(1)}).`);
  let made = 0;
  let failed = 0;
  let none = 0;
  for (const clip of clips) {
    const label = `${clip.setKey} v${clip.setVersion} #${(clip.teilOrder ?? 0) + 1} "${clip.title}"`;
    const decision = teilTtsDecision(clip);
    if (decision.kind === "NONE") {
      none++;
      console.log(`  NONE ${label}: ${decision.reason}`);
      continue;
    }
    if (dryRun) {
      console.log(`  would voice ${label} (${clip.body.length} chars, ${clip.speakers!.length} speaker(s))`);
      continue;
    }
    try {
      const audio = await synthesize(clip.body, clip.speakers!);
      const durationMs = audio.durationMs ?? (await storedAudioMs(audio.key));
      await db
        .update(stimuli)
        .set({ audioKey: audio.key, audioMime: audio.mime, audioDurationMs: durationMs, audioSourceHash: decision.sourceHash })
        .where(eq(stimuli.id, clip.id));
      if (!audio.cached) await recordAiRun({ orgId: clip.orgId, purpose: "TTS", model: audio.model, inputRef: `stimulus:${clip.id}`, outputRef: audio.key });
      made++;
      console.log(`  ok   ${label} ${audio.cached ? "(reused)" : `(${audio.model})`} ${Math.round(durationMs / 1000)} s ${audio.key}`);
    } catch (error) {
      failed++;
      const reason = error instanceof Error ? error.message : String(error);
      await recordAiRun({ orgId: clip.orgId, purpose: "TTS", model: "gemini-tts", inputRef: `stimulus:${clip.id}`, error: reason });
      console.log(`  FAIL ${label}: ${reason.slice(0, 200)}`);
    }
  }
  console.log(`\nvoiced or reused ${made}, failed ${failed}, nothing to voice ${none}${dryRun ? " (dry run)" : ""}`);
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
