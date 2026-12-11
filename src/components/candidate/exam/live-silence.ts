/*
 * The automatic end of a live dialogue answer (spec 2026-12-11 section 5): once the candidate has spoken, a silence of
 * the level's length (`endSilenceMs`, A1 2.5 s to C1 1.2 s) ends the turn, as if "Done" was pressed. Pure: the page
 * feeds it the microphone level (the proctoring meter's peak, 0 to 1) on its clock tick. A candidate who has not said
 * anything yet is never cut off; the turn's clock still ends it.
 *
 * The quiet level is learned from the first readings (the room's noise), so a noisy room does not count as speech.
 */

export type SilenceTracker = {
  startedAt: number;
  /** The quietest reading so far (the room), or null before the first one. */
  floor: number | null;
  /** Time counted as speech so far (ms). */
  spokeMs: number;
  /** The last reading that counted as speech, or null. */
  lastVoiceAt: number | null;
  /** The previous reading's time, to count speech time between ticks. */
  lastAt: number;
};

/** Speech must be at least this loud, and this many times the room's floor. */
const MIN_VOICE_LEVEL = 0.06;
const FLOOR_FACTOR = 2.5;
/** The candidate must have spoken this long before a silence can end the turn. */
const MIN_SPEECH_MS = 700;
/** A gap between two readings longer than this counts as one tick only (a frozen tab). */
const MAX_TICK_MS = 400;

export function startSilence(at: number): SilenceTracker {
  return { startedAt: at, floor: null, spokeMs: 0, lastVoiceAt: null, lastAt: at };
}

/** The level that counts as speech in this room. */
export const voiceThreshold = (t: SilenceTracker) => Math.max(MIN_VOICE_LEVEL, (t.floor ?? 0) * FLOOR_FACTOR);

/** One reading: the tracker after it, and whether the answer should end now. */
export function trackSilence(t: SilenceTracker, level: number, at: number, endSilenceMs: number): { tracker: SilenceTracker; end: boolean } {
  const lvl = Number.isFinite(level) ? Math.max(0, Math.min(1, level)) : 0;
  const floor = t.floor === null ? lvl : Math.min(t.floor, lvl);
  const voice = lvl >= voiceThreshold({ ...t, floor });
  const step = Math.min(MAX_TICK_MS, Math.max(0, at - t.lastAt));
  const tracker: SilenceTracker = {
    ...t,
    floor,
    spokeMs: voice ? t.spokeMs + step : t.spokeMs,
    lastVoiceAt: voice ? at : t.lastVoiceAt,
    lastAt: at,
  };
  const end = tracker.spokeMs >= MIN_SPEECH_MS && tracker.lastVoiceAt !== null && at - tracker.lastVoiceAt >= endSilenceMs;
  return { tracker, end };
}
