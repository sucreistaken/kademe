/*
 * The automatic end of a live dialogue answer (spec 2026-12-11 section 5): once the candidate has spoken, a silence of
 * the level's length (`endSilenceMs`, A1 2.5 s to C1 1.2 s) ends the turn, as if "Done" was pressed. Pure: the page
 * feeds it the microphone level (the proctoring meter's peak, 0 to 1) on its clock tick. A candidate who has not said
 * anything yet is never cut off; the turn's clock still ends it.
 *
 * The quiet level is learned from the first readings (the room's noise), so a noisy room does not count as speech.
 * Two more guards keep the end from being pushed back to the turn's clock (browser test 2026-12-11):
 *   - one loud reading alone (a click, a chair, a single peak of the room) does not count as speech: it takes two
 *     loud readings in a row, about a fifth of a second of sound;
 *   - once the candidate has spoken, a reading well under their own voice (under VOICE_SHARE of its running average)
 *     is quiet, so the room's noise between the floor and the fixed minimum does not keep the turn open. The meter's
 *     value only changes by more than 0.02, so a level that stays just over the minimum is common after speech.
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
  /** Loud readings in a row up to this one. */
  loudRun: number;
  /** The running average of the readings counted as speech (the candidate's voice), or null before any. */
  voice: number | null;
};

/** Speech must be at least this loud, and this many times the room's floor. */
const MIN_VOICE_LEVEL = 0.06;
const FLOOR_FACTOR = 2.5;
/** After speech, a reading under this share of the voice's average is quiet. */
const VOICE_SHARE = 0.3;
/** How fast the voice's average follows a new reading. */
const VOICE_EASE = 0.2;
/** Loud readings in a row before they count as speech. */
const MIN_LOUD_RUN = 2;
/** The candidate must have spoken this long before a silence can end the turn. */
const MIN_SPEECH_MS = 700;
/** A gap between two readings longer than this counts as one tick only (a frozen tab). */
const MAX_TICK_MS = 400;

export function startSilence(at: number): SilenceTracker {
  return { startedAt: at, floor: null, spokeMs: 0, lastVoiceAt: null, lastAt: at, loudRun: 0, voice: null };
}

/** The level that counts as speech in this room, and, once the candidate has spoken, against their own voice. */
export const voiceThreshold = (t: Pick<SilenceTracker, "floor"> & Partial<Pick<SilenceTracker, "voice">>) =>
  Math.max(MIN_VOICE_LEVEL, (t.floor ?? 0) * FLOOR_FACTOR, (t.voice ?? 0) * VOICE_SHARE);

/** One reading: the tracker after it, and whether the answer should end now. */
export function trackSilence(t: SilenceTracker, level: number, at: number, endSilenceMs: number): { tracker: SilenceTracker; end: boolean } {
  const lvl = Number.isFinite(level) ? Math.max(0, Math.min(1, level)) : 0;
  const floor = t.floor === null ? lvl : Math.min(t.floor, lvl);
  const loud = lvl >= voiceThreshold({ floor, voice: t.voice });
  const loudRun = loud ? t.loudRun + 1 : 0;
  const voiced = loudRun >= MIN_LOUD_RUN;
  // The first of two loud readings counts too, once the second confirms it.
  const step = Math.min(MAX_TICK_MS, Math.max(0, at - t.lastAt));
  const counted = voiced ? (loudRun === MIN_LOUD_RUN ? 2 * step : step) : 0;
  const tracker: SilenceTracker = {
    ...t,
    floor,
    loudRun,
    spokeMs: t.spokeMs + counted,
    lastVoiceAt: voiced ? at : t.lastVoiceAt,
    lastAt: at,
    voice: voiced ? (t.voice === null ? lvl : t.voice + (lvl - t.voice) * VOICE_EASE) : t.voice,
  };
  const end = tracker.spokeMs >= MIN_SPEECH_MS && tracker.lastVoiceAt !== null && at - tracker.lastVoiceAt >= endSilenceMs;
  return { tracker, end };
}
