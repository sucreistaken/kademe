/*
 * What the listening player card shows per phase (user feedback 2026-12-14: "the student may not understand how to
 * start here; turn your sound on, your sound is low"). Look only: the timing, the play counting, the auto start and
 * the resume rules stay in ListeningFocusPage and listening-sequence.
 *
 *  - Reading time: the sound check at the top, the yellow "Start the recording" on every text, wave, plays, volume.
 *  - Countdown: the sound check stays (nothing has played yet), no start button.
 *  - Playing or paused between plays: the wave filling yellow with the play heard, its clock, the track of the texts
 *    and the volume, no sound check.
 *  - Stopped (reload, failure, blocked start): the "Continue the recording" button, the wave, its clock, the track and
 *    the volume.
 *  - Ended: only the title, its line and "No plays left": no wave, no volume, no sound check.
 */

export type PlayerPhase = "reading" | "countdown" | "run" | "halted" | "ended";

export type PlayerControls = {
  /** "Turn your sound on" with the "Test sound" button and its hint. */
  soundCheck: boolean;
  /** The yellow "Start the recording" button. */
  start: boolean;
  /** The yellow "Continue the recording" button. */
  goOn: boolean;
  wave: boolean;
  /** The clock of the play heard ("0:23 / 0:48") and the track of the texts: only once the recording is under way. */
  progress: boolean;
  volume: boolean;
};

export function playerControls(phase: PlayerPhase): PlayerControls {
  const before = phase === "reading" || phase === "countdown";
  const ended = phase === "ended";
  return {
    soundCheck: before,
    start: phase === "reading",
    goOn: phase === "halted",
    wave: !ended,
    progress: phase === "run" || phase === "halted",
    volume: !ended,
  };
}

/** Below this share of the player's own volume the card says the volume is low (the system volume cannot be read). */
export const LOW_VOLUME = 0.4;

export const isLowVolume = (volume: number): boolean => volume < LOW_VOLUME - 1e-9;

/** How long the test tone lasts (three notes), in ms. */
export const TEST_TONE_MS = 800;

/**
 * A short soft three-note tone (C5, E5, G5) through Web Audio at the player's volume, like the prototype's `tone()`.
 * It never touches the exam's <audio> element and never asks the server for a play. False when the browser has no
 * Web Audio or refuses to start it.
 */
export function playTestTone(volume: number): boolean {
  const w = window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext };
  const Ctx = w.AudioContext ?? w.webkitAudioContext;
  if (!Ctx) return false;
  try {
    const ctx = new Ctx();
    void ctx.resume?.();
    const gain = ctx.createGain();
    gain.gain.value = 0.15 * Math.max(0, Math.min(1, volume));
    gain.connect(ctx.destination);
    [523, 659, 784].forEach((frequency, i) => {
      const osc = ctx.createOscillator();
      osc.frequency.value = frequency;
      osc.connect(gain);
      osc.start(ctx.currentTime + i * 0.28);
      osc.stop(ctx.currentTime + i * 0.28 + 0.22);
    });
    window.setTimeout(() => void ctx.close().catch(() => undefined), TEST_TONE_MS + 500);
    return true;
  } catch {
    return false;
  }
}

/*
 * Progress on the player card (user feedback 2026-12-14: "while I listen nothing moves; I want to see where I am and
 * when Text 2 comes"). The wave fills yellow up to the playhead of the play heard, a clock says "0:23 / 0:48", and a
 * slim track under it has one segment per text of the part, each filling yellow as the recording goes through it.
 * Look only: the times come from the page's existing state (`heardMs`, the pause clock, the timeline).
 */

/** "0:23" (minutes and seconds, rounded down to the whole second so the clock never runs ahead of the audio). */
export function clock(ms: number): string {
  const s = Math.max(0, Math.floor((Number.isFinite(ms) ? ms : 0) / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** A countdown ("Text 2 starts in 0:08"): rounded up, so it shows 0:01 until the very end, never 0:00 early. */
export function countdownClock(ms: number): string {
  const s = Math.max(0, Math.ceil((Number.isFinite(ms) ? ms : 0) / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** "0:23 / 0:48" for the play heard; null while the clip's length is not known (no made-up total). */
export function clipClock(heardMs: number, durationMs: number | null): string | null {
  if (!durationMs || durationMs <= 0) return null;
  return `${clock(Math.min(Math.max(0, heardMs), durationMs))} / ${clock(durationMs)}`;
}

/**
 * "1:42 / 6:30" for the whole part as one track (user 2026-12-15): every text with its repeats and the pauses, the
 * pause after the last text included, as the page plays them (the timeline's `totalMs`). Null while the length of a
 * text that plays is not known yet (`lengths`: per clip, its plays and its length or null), so the total never shows
 * a made-up number; it appears once every length is known.
 */
export function totalClock(headMs: number, totalMs: number, lengths: ReadonlyArray<{ maxPlays: number; durationMs: number | null }>): string | null {
  const known = lengths.every((c) => c.maxPlays <= 0 || (c.durationMs !== null && c.durationMs > 0));
  if (!known || !(totalMs > 0)) return null;
  return `${clock(Math.min(Math.max(0, headMs), totalMs))} / ${clock(totalMs)}`;
}

/**
 * The clip whose sound is on now (user 2026-12-15: the cards of the text being played are marked while it plays): a
 * play segment, loading or playing. Null in a pause, in the reading time and the countdown, when stopped and after
 * the end.
 */
export function soundingClip(phase: PlayerPhase, segment: { kind: "play" | "pause"; clip: number } | null): number | null {
  return phase === "run" && segment?.kind === "play" ? segment.clip : null;
}

/** How far through the play heard the playhead is, 0 to 1 (0 for an unknown length). */
export function playFraction(heardMs: number, durationMs: number | null): number {
  if (!durationMs || durationMs <= 0 || !Number.isFinite(heardMs)) return 0;
  return Math.min(1, Math.max(0, heardMs / durationMs));
}

/** How many of the wave's `bars` are lit yellow at `fraction` (all of them at 1, none at 0). */
export function litBars(fraction: number, bars: number): number {
  if (!Number.isFinite(fraction) || bars <= 0) return 0;
  return Math.min(bars, Math.max(0, Math.floor(fraction * bars + 1e-9)));
}

/** The parts of the timeline the track needs (listening-sequence.ts `Timeline`). */
type TrackTimeline = {
  segments: ReadonlyArray<{ kind: "play" | "pause"; startMs: number; durationMs: number; after?: boolean }>;
  windows: ReadonlyArray<{ startMs: number; endMs: number; first: number; last: number } | null>;
};

export type TrackPart = {
  /** The clip (0-based; the label under the segment says clip + 1). */
  clip: number;
  /** The segment's share of the track's width: the clip's plays and the short pauses between them, not the pause after. */
  weight: number;
  /** How much of the segment is heard, 0 to 1. */
  fill: number;
  /** The text the recording is at now (its label is bold and underlined, the playhead sits in it). */
  current: boolean;
};

/**
 * One part per clip with a play, from the timeline and the head (ms into the whole recording, `trackAt`). The pause
 * after a clip is not part of its segment: the track draws it as the thin gap between two segments, and the segment
 * stays full through it.
 */
export function recordingTrack(timeline: TrackTimeline, head: number, currentClip: number | null): TrackPart[] {
  const parts: TrackPart[] = [];
  timeline.windows.forEach((w, clip) => {
    if (!w) return;
    const tail = timeline.segments[w.last];
    const end = tail && tail.kind === "pause" && tail.after ? tail.startMs : w.endMs;
    const weight = Math.max(1, end - w.startMs);
    const fill = Math.min(1, Math.max(0, (head - w.startMs) / weight));
    parts.push({ clip, weight, fill, current: clip === currentClip });
  });
  return parts;
}
