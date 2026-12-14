import { createHash } from "node:crypto";
import { getStorage } from "@/lib/storage";
import type { DialogVoice } from "@/lib/exam/types";

/*
 * The live dialogue partner's voice (spec 2026-12-11 section 5): one German-capable ElevenLabs voice per partner
 * gender, whole-line synthesis on the server, stored content-addressed (text, voice, model, speed), so a line said
 * twice (the first line of a set, a fallback line) is made once. The browser only ever gets a signed URL of the stored
 * file; the API key stays here and is never logged.
 *
 * Voices: the script's Gemini voices A (Kore) and D (Leda) are female, B (Charon) and C (Puck) male. The defaults are
 * native German voices of the ElevenLabs voice library (GET /v1/shared-voices?language=de, 2026-12-15: accent
 * "standard", locale de-DE, German verified on eleven_flash_v2_5, no custom rate, 730-day notice period), which this
 * account's text-to-speech endpoint resolves without adding them to the account; not yet chosen by ear:
 *   female "Susi - Effortless and Confident" (middle-aged, calm, conversational),
 *   male "Mark - Interesting and Fun" (middle-aged, crisp, conversational).
 * They replace the premade Matilda (American) and Daniel (British), whose German had an English accent and is verified
 * on Multilingual v2 only. `ELEVENLABS_DIALOG_VOICE_FEMALE` / `_MALE` replace the defaults.
 */

export const DIALOG_TTS_DEFAULT_MODEL = "eleven_flash_v2_5";
export const DIALOG_VOICE_DEFAULT_FEMALE = "v3V1d2rk6528UrLKRuy8";
export const DIALOG_VOICE_DEFAULT_MALE = "fzqS9sNPYJhLlhsfDm0l";
/** mp3 at 44.1 kHz and 64 kbit/s: small enough for a phone, and its length is its size. */
const OUTPUT_FORMAT = "mp3_44100_64";
const BITRATE_KBPS = 64;
/** ElevenLabs Flash list price per 1000 characters (USD, 2026-12-11); an estimate for `ai_runs`, not an invoice. */
const DEFAULT_USD_PER_1K_CHARS = 0.04;

export type DialogTtsConfig = { apiKey: string; model: string; female: string; male: string; usdPer1kChars: number };

export function dialogTtsConfig(env: Record<string, string | undefined> = process.env): DialogTtsConfig | null {
  const apiKey = env.ELEVENLABS_API_KEY?.trim();
  if (!apiKey) return null;
  const price = Number(env.ELEVENLABS_TTS_USD_PER_1K_CHARS);
  return {
    apiKey,
    model: env.ELEVENLABS_DIALOG_TTS_MODEL?.trim() || DIALOG_TTS_DEFAULT_MODEL,
    female: env.ELEVENLABS_DIALOG_VOICE_FEMALE?.trim() || DIALOG_VOICE_DEFAULT_FEMALE,
    male: env.ELEVENLABS_DIALOG_VOICE_MALE?.trim() || DIALOG_VOICE_DEFAULT_MALE,
    usdPer1kChars: Number.isFinite(price) && price >= 0 ? price : DEFAULT_USD_PER_1K_CHARS,
  };
}

/** The partner's gender by the script's voice: A and D female, B and C male. */
export const voiceGender = (voice: DialogVoice): "female" | "male" => (voice === "A" || voice === "D" ? "female" : "male");

/** The live voice of a partner: the configured voice of the script voice's gender. */
export const liveVoiceId = (config: Pick<DialogTtsConfig, "female" | "male">, voice: DialogVoice) => (voiceGender(voice) === "female" ? config.female : config.male);

/** ElevenLabs takes speeds 0.7 to 1.2. */
export const clampSpeed = (speed: number) => Math.min(1.2, Math.max(0.7, Math.round(speed * 100) / 100));

export const dialogLineKey = (text: string, voiceId: string, model: string, speed: number) =>
  `dialog/live/${createHash("sha256").update(JSON.stringify([text.trim(), voiceId, model, clampSpeed(speed)])).digest("hex").slice(0, 32)}.mp3`;

/** The length of a constant-bitrate mp3 of `bytes` bytes, in ms. */
export const mp3DurationMs = (bytes: number) => Math.round((bytes * 8) / BITRATE_KBPS);

export type DialogTtsResult = { key: string; durationMs: number; chars: number; cached: boolean; model: string; voiceId: string; costUsd: number; ms: number };

async function stored(key: string): Promise<number | null> {
  try {
    const s = await getStorage().openStream(key, { start: 0, end: 0 });
    await s.stream?.cancel?.();
    return s.totalBytes;
  } catch {
    return null;
  }
}

/**
 * The stored mp3 of one partner line, made now when it does not exist yet. `voiceId`: the voice the dialogue began
 * with (one conversation, one voice, even when the configured voice changed meanwhile); without it, the configured
 * voice of the partner's gender. Throws on a missing key, an HTTP error or a timeout (`timeoutMs`); the caller then
 * switches the rest of the dialogue to the script's own clips.
 */
export async function synthesizeDialogLine(
  input: { text: string; voice: DialogVoice; speed: number; timeoutMs?: number; voiceId?: string },
  config: DialogTtsConfig | null = dialogTtsConfig(),
  fetcher: typeof fetch = fetch,
): Promise<DialogTtsResult> {
  const started = Date.now();
  if (!config) throw new Error("DIALOG_TTS_UNAVAILABLE: ELEVENLABS_API_KEY is not set");
  const text = input.text.trim();
  if (!text) throw new Error("DIALOG_TTS: empty text");
  const voiceId = input.voiceId?.trim() || liveVoiceId(config, input.voice);
  const speed = clampSpeed(input.speed);
  const key = dialogLineKey(text, voiceId, config.model, speed);
  const size = await stored(key);
  if (size !== null) {
    return { key, durationMs: mp3DurationMs(size), chars: 0, cached: true, model: config.model, voiceId, costUsd: 0, ms: Date.now() - started };
  }
  const res = await fetcher(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}?output_format=${OUTPUT_FORMAT}`, {
    method: "POST",
    headers: { "xi-api-key": config.apiKey, "Content-Type": "application/json", Accept: "audio/mpeg" },
    body: JSON.stringify({
      text,
      model_id: config.model,
      language_code: "de",
      voice_settings: { stability: 0.6, similarity_boost: 0.75, speed },
    }),
    signal: AbortSignal.timeout(input.timeoutMs ?? 6000),
  });
  if (!res.ok) throw new Error(`DIALOG_TTS ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (bytes.byteLength < 200) throw new Error(`DIALOG_TTS: ${bytes.byteLength} bytes is no audio`);
  await getStorage().putObject(key, "audio/mpeg", bytes);
  const chars = text.length;
  return {
    key,
    durationMs: mp3DurationMs(bytes.byteLength),
    chars,
    cached: false,
    model: config.model,
    voiceId,
    costUsd: Math.round(((chars * config.usdPer1kChars) / 1000) * 1e6) / 1e6,
    ms: Date.now() - started,
  };
}
