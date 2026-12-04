/**
 * Makes listening audio for every clip that has none yet. Idempotent and
 * content addressed: a clip whose audio already exists is reused, never paid
 * for twice. Safe to run again after a quota error.
 *
 * Covers the clips of the course test forms too (spec 2026-10-28): they are
 * LISTENING stimuli like the bank's, with a course_form, so the query
 * (clipsWithoutAudio) must never filter on it. Their seed keys read
 * "course-<course>-<form>-...".
 *
 * Run with: pnpm bank:tts
 */
import "dotenv/config";
import { eq } from "drizzle-orm";

async function main() {
  const { db } = await import("../src/db");
  const { stimuli } = await import("../src/db/schema");
  const { clipsWithoutAudio } = await import("../src/server/bank-import");
  const { synthesize, ttsAvailable } = await import("../src/lib/tts");
  const { recordAiRun } = await import("../src/lib/ai-runs");
  if (!ttsAvailable()) {
    console.log("NOT VERIFIED: GOOGLE_AI_API_KEY is not set, no audio was made.");
    process.exit(2);
  }
  const missing = await clipsWithoutAudio();
  const inCourseForms = missing.filter((s) => s.courseForm).length;
  console.log(`${missing.length} clip(s) without audio${inCourseForms ? ` (${inCourseForms} in course test forms)` : ""}.`);
  let made = 0;
  let failed = 0;
  for (const s of missing) {
    try {
      const audio = await synthesize(s.body, s.speakers ?? []);
      await db
        .update(stimuli)
        .set({ audioKey: audio.key, audioMime: audio.mime, audioDurationMs: audio.durationMs })
        .where(eq(stimuli.id, s.id));
      if (!audio.cached)
        await recordAiRun({ orgId: s.orgId, purpose: "TTS", model: audio.model, inputRef: `stimulus:${s.id}`, outputRef: audio.key });
      made++;
      console.log(`  ok   ${s.seedKey ?? s.id} ${audio.cached ? "(reused)" : `(${audio.model}, ${Math.round((audio.durationMs ?? 0) / 1000)} s)`}`);
    } catch (error) {
      failed++;
      const reason = error instanceof Error ? error.message : String(error);
      await recordAiRun({ orgId: s.orgId, purpose: "TTS", model: "gemini-tts", inputRef: `stimulus:${s.id}`, error: reason });
      console.log(`  FAIL ${s.seedKey ?? s.id}: ${reason.slice(0, 160)}`);
    }
  }
  console.log(`\nmade or reused ${made}, failed ${failed}`);
  const partnerFailed = await voicePartnerLines();
  process.exit(failed > 0 || partnerFailed > 0 ? 1 : 0);
}

// ---------------------------------------------------------------- dialogue partner lines (plan 2026-12-04 step 6, P5.2)

/**
 * Second pass: every dialogue partner line without audio (`dialogLinesWithoutAudio`). Each line is voiced alone as
 * "<partner>: <line>" with the script's voice (one speaker, content addressed like the clips, so an unchanged line
 * is never paid for twice), then its key and length are written into the item's DIALOG key under a row lock
 * (`writeDialogLineAudio`). Every synthesis is an `ai_runs` row (purpose TTS, inputRef item:<id>:turn:<k>:<which>,
 * k counted from 0), a failed one with its error. Returns the number of lines that failed.
 */
async function voicePartnerLines(): Promise<number> {
  const { dialogLinesWithoutAudio, writeDialogLineAudio } = await import("../src/server/bank-import");
  const { synthesize } = await import("../src/lib/tts");
  const { recordAiRun } = await import("../src/lib/ai-runs");
  const pending = await dialogLinesWithoutAudio();
  const total = pending.reduce((n, d) => n + d.missing.length, 0);
  console.log(`\n${total} dialogue partner line(s) without audio in ${pending.length} script(s).`);
  let made = 0;
  let failed = 0;
  for (const d of pending) {
    for (const m of d.missing) {
      const inputRef = `item:${d.itemId}:turn:${m.turn}:${m.which}`;
      const name = `${d.setKey ?? d.itemId} turn ${m.turn + 1}${m.which === "ALT" ? " alternative" : ""}`;
      let synthesized = false;
      try {
        const audio = await synthesize(`${d.partner}: ${m.say}`, [{ label: d.partner, voice: d.voice }]);
        synthesized = true;
        if (!audio.cached) await recordAiRun({ orgId: d.orgId, purpose: "TTS", model: audio.model, inputRef, outputRef: audio.key });
        // A reused recording comes back without its length: measure the stored file (the clock needs it, D12).
        const durationMs = audio.durationMs ?? (await storedAudioMs(audio.key));
        const wrote = await writeDialogLineAudio(d.itemId, m.turn, m.which, { key: audio.key, durationMs });
        made++;
        const how = audio.cached ? "(reused)" : `(${audio.model})`;
        const length = durationMs === null ? "length unknown" : `${(durationMs / 1000).toFixed(1)} s`;
        console.log(`  ok   ${name} ${how} ${length}${wrote ? "" : " (already voiced, left as it was)"}`);
      } catch (error) {
        failed++;
        const reason = error instanceof Error ? error.message : String(error);
        if (!synthesized) await recordAiRun({ orgId: d.orgId, purpose: "TTS", model: "gemini-tts", inputRef, error: reason });
        console.log(`  FAIL ${name}: ${reason.slice(0, 160)}`);
      }
    }
  }
  console.log(`partner lines: made or reused ${made}, failed ${failed}`);
  return failed;
}

/** Length of a stored recording in milliseconds (wav from its header, mp3 by ffprobe), or null when unreadable. */
async function storedAudioMs(key: string): Promise<number | null> {
  const fs = await import("node:fs");
  const os = await import("node:os");
  const path = await import("node:path");
  const { randomUUID } = await import("node:crypto");
  const { getStorage } = await import("../src/lib/storage");
  const { wavDurationMs } = await import("../src/lib/tts");
  const { probeSeconds } = await import("../src/server/teil-import");
  try {
    const { stream } = await getStorage().openStream(key);
    const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
    if (key.endsWith(".wav")) return wavDurationMs(bytes);
    const tmp = path.join(os.tmpdir(), `kademe-partner-line-${randomUUID()}${path.extname(key)}`);
    fs.writeFileSync(tmp, bytes);
    try {
      return Math.round((await probeSeconds(tmp)) * 1000);
    } finally {
      fs.rmSync(tmp, { force: true });
    }
  } catch {
    return null;
  }
}

/** `pnpm bank:tts --dialog-only`: the partner lines alone, no clip is voiced. */
async function dialogOnly() {
  const { ttsAvailable } = await import("../src/lib/tts");
  if (!ttsAvailable()) {
    console.log("NOT VERIFIED: GOOGLE_AI_API_KEY is not set, no audio was made.");
    process.exit(2);
  }
  process.exit((await voicePartnerLines()) > 0 ? 1 : 0);
}

// ---------------------------------------------------------------- end of the dialogue partner lines

(process.argv.includes("--dialog-only") ? dialogOnly() : main()).catch((e) => {
  console.error(e);
  process.exit(1);
});
