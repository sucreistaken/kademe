/*
 * What the listening player card shows per phase (user feedback 2026-12-14: "the student may not understand how to
 * start here; turn your sound on, your sound is low"). Look only: the timing, the play counting, the auto start and
 * the resume rules stay in ListeningFocusPage and listening-sequence.
 *
 *  - Reading time: the sound check at the top, the yellow "Start the recording" on every text, wave, plays, volume.
 *  - Countdown: the sound check stays (nothing has played yet), no start button.
 *  - Playing or paused between plays: the wave (pulsing while sound plays) and the volume, no sound check.
 *  - Stopped (reload, failure, blocked start): the "Continue the recording" button, the wave and the volume.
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
