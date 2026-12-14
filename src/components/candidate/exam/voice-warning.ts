/*
 * The calm voice note while a speaking answer records (prototype 2026-12-14, "Örnek ses: kısık / sessiz"): a quiet
 * voice for a few seconds says "speak a little louder", a long silence says "we cannot hear you". It is only a note:
 * the recording goes on, nothing is stopped, sent or scored. Pure: the page feeds it the microphone level (the
 * proctoring meter's peak, 0 to 1) on its own clock.
 *
 * The levels are a first guess on the proctoring meter's scale (live-silence.ts counts 0.06 as speech); they are not
 * yet checked on real microphones.
 */

export type VoiceWarning = "low" | "silent" | null;

export type VoiceWatch = { lowMs: number; silentMs: number; warning: VoiceWarning };

/** Under this the microphone hears nothing; under LOW_LEVEL a voice is there but quiet. */
export const SILENT_LEVEL = 0.03;
export const LOW_LEVEL = 0.08;
/** How long a quiet voice or a silence lasts before the note shows. */
export const LOW_AFTER_MS = 3000;
export const SILENT_AFTER_MS = 8000;

export const startVoiceWatch = (): VoiceWatch => ({ lowMs: 0, silentMs: 0, warning: null });

/** One reading, `dtMs` after the last: the watch after it. A clear voice takes the note away at once. */
export function watchVoice(w: VoiceWatch, level: number, dtMs: number): VoiceWatch {
  const lvl = Number.isFinite(level) ? Math.max(0, Math.min(1, level)) : 0;
  const dt = Math.max(0, Math.min(dtMs, 1000));
  if (lvl < SILENT_LEVEL) {
    const silentMs = w.silentMs + dt;
    return { lowMs: 0, silentMs, warning: silentMs >= SILENT_AFTER_MS ? "silent" : w.warning };
  }
  if (lvl < LOW_LEVEL) {
    const lowMs = w.lowMs + dt;
    return { lowMs, silentMs: 0, warning: lowMs >= LOW_AFTER_MS ? "low" : w.warning === "silent" ? null : w.warning };
  }
  return { lowMs: 0, silentMs: 0, warning: null };
}
