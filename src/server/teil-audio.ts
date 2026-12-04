import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { and, asc, eq, isNull, type SQL } from "drizzle-orm";
import { stimuli, teilSets } from "@/db/schema";
import { getStorage } from "@/lib/storage";
import { audioHash, type Speaker } from "@/lib/tts";
import { probeSeconds } from "./teil-import";

/*
 * Audio for the listening clips of imported Teil sets (owner ruling, spec ledger 4): a clip with a real recording
 * carries it from its set file (`audio.file`, written by `pnpm teil:import`); a clip with only a transcript is voiced
 * here with the bank's Gemini TTS; a clip with neither is refused by the import, so it never reaches this step.
 *
 * Imported sets are outside the bank pool on purpose (src/db/bank-pool.ts), so this selection does not go through it:
 * it takes the clips of live sets directly. Retired versions are left alone.
 */

/** Listening clips of a live (APPROVED) Teil set in the organisation that have no audio yet. */
export const teilClipNeedsAudio = (orgId: string): SQL =>
  and(eq(stimuli.orgId, orgId), eq(stimuli.section, "LISTENING"), isNull(stimuli.audioKey), eq(teilSets.status, "APPROVED"))!;

export type TeilClip = {
  id: string;
  orgId: string;
  setKey: string;
  setVersion: number;
  teilOrder: number | null;
  title: string;
  body: string;
  speakers: Speaker[] | null;
};

export async function teilClipsWithoutAudio(orgId: string): Promise<TeilClip[]> {
  const { db } = await import("@/db");
  return db
    .select({
      id: stimuli.id,
      orgId: stimuli.orgId,
      setKey: teilSets.key,
      setVersion: teilSets.version,
      teilOrder: stimuli.teilOrder,
      title: stimuli.title,
      body: stimuli.body,
      speakers: stimuli.speakers,
    })
    .from(stimuli)
    .innerJoin(teilSets, eq(stimuli.teilSetId, teilSets.id))
    .where(teilClipNeedsAudio(orgId))
    .orderBy(asc(teilSets.key), asc(stimuli.teilOrder));
}

export type TeilTtsDecision = { kind: "TTS"; sourceHash: string } | { kind: "NONE"; reason: string };

/**
 * Whether the clip can be voiced. `sourceHash` is the TTS content hash of script and voices (the stored file is keyed
 * by it), kept on the row as `audio_source_hash` so a TTS clip can be told from a recording, whose hash stays null.
 */
export function teilTtsDecision(clip: { body: string; speakers: Speaker[] | null }): TeilTtsDecision {
  if (!clip.body.trim()) return { kind: "NONE", reason: "no transcript" };
  if (!clip.speakers?.length) return { kind: "NONE", reason: "no speakers declared" };
  return { kind: "TTS", sourceHash: audioHash(clip.body, clip.speakers) };
}

/** Length of a stored clip in milliseconds, read with ffprobe from a temporary copy (a reused TTS clip reports none). */
export async function storedAudioMs(key: string): Promise<number> {
  const { stream } = await getStorage().openStream(key);
  const chunks: Uint8Array[] = [];
  for await (const chunk of stream as unknown as AsyncIterable<Uint8Array>) chunks.push(chunk);
  const dir = await mkdtemp(path.join(tmpdir(), "kademe-teil-audio-"));
  try {
    const file = path.join(dir, path.basename(key));
    await writeFile(file, Buffer.concat(chunks));
    return Math.round((await probeSeconds(file)) * 1000);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
