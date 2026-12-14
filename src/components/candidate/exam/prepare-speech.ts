/*
 * "You are talking, but nothing is recorded yet" (user 2026-12-15): a student may start to answer while the Prepare
 * step still runs, without pressing the start button. When the microphone hears speech there, a calm note says that
 * the recording has not started. Pure, like voice-warning.ts: the page feeds it the microphone level (the proctoring
 * meter's peak, 0 to 1) on its own clock.
 *
 * The numbers are a first guess, not yet checked on real microphones: a level counts as speech from 0.06 (the same
 * line live-silence.ts uses); speech for 1.2 s in total within the last 2 s shows the note (a cough or a chair does
 * not); 4 s without speech takes it away again.
 */

export type PrepareSpeechWatch = {
  /** The last readings inside the window: how long each lasted and whether it was speech. */
  recent: ReadonlyArray<{ ms: number; speech: boolean }>;
  /** How long it has been quiet (no speech reading) while the note shows. */
  quietMs: number;
  showing: boolean;
};

export const SPEECH_LEVEL = 0.06;
/** The window the speech is counted in, and how much of it must be speech to show the note. */
export const WINDOW_MS = 2000;
export const SPEECH_NEEDED_MS = 1200;
/** Quiet for this long takes the note away. */
export const HIDE_AFTER_MS = 4000;

export const startPrepareSpeech = (): PrepareSpeechWatch => ({ recent: [], quietMs: 0, showing: false });

/** One reading, `dtMs` after the last: the watch after it. */
export function watchPrepareSpeech(w: PrepareSpeechWatch, level: number, dtMs: number): PrepareSpeechWatch {
  const lvl = Number.isFinite(level) ? Math.max(0, Math.min(1, level)) : 0;
  const ms = Math.max(0, Math.min(dtMs, 1000));
  const speech = lvl >= SPEECH_LEVEL;
  // Keep the newest readings that fit in the window.
  const recent: { ms: number; speech: boolean }[] = [];
  let total = 0;
  for (const r of [...w.recent, { ms, speech }].reverse()) {
    if (total >= WINDOW_MS) break;
    recent.unshift(r);
    total += r.ms;
  }
  const speechMs = recent.reduce((sum, r) => (r.speech ? sum + r.ms : sum), 0);
  const quietMs = speech ? 0 : w.quietMs + ms;
  const showing = w.showing ? quietMs < HIDE_AFTER_MS : speechMs >= SPEECH_NEEDED_MS;
  return { recent, quietMs: showing ? quietMs : 0, showing };
}
