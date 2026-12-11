import { replaySteps, type EditOp, type GazeRun, type Timeline } from "@/lib/writing-process/log";

/**
 * How a writing answer came about, from its process log. Deterministic, no
 * model: counts and timings only. It tells a teacher where to look; it never
 * changes a grade and never fails anyone (product rule: flags never auto-fail).
 *
 * The thresholds below are NOT calibrated. Until the school has run its trial
 * attempts (docs/PROCTORING.md, "Yazma süreci"), the "review" level stays off:
 * it is shown only with WRITING_PROCESS_FLAG=on. Teachers see the replay, the
 * chart and the plain summary either way.
 */

export const WRITING_PROCESS_CONFIG = {
  /** A gap between two edits longer than this is a pause. */
  pauseMs: 2_000,
  /** Edits closer than this belong to one burst. */
  burstGapMs: 1_500,
  /** A burst needs at least this many characters... */
  minBurstChars: 12,
  /** ...typed at least this fast (characters per minute). */
  minBurstCpm: 180,
  /** A side or away look must last this long to count. Looking down never counts. */
  minGlanceMs: 1_500,
  /** The burst must start within this long after the look ends. */
  glanceToBurstMs: 3_000,
  /** One insert of at least this many characters is a pasted or dropped block, not typing. */
  largeInsertChars: 20,
  /** Below this final length the linear-typing profile is not judged. */
  minLengthForProfile: 150,
  /** "Typed straight through": revision ratio below this... */
  linearRevisionRatio: 1.08,
  /** ...and fewer edits away from the end than this share... */
  linearNonLinearShare: 0.02,
  /** ...and fewer pauses at word or sentence boundaries than this share. */
  linearBoundaryShare: 0.5,
  /** Review when this many look-then-burst cycles are counted. */
  reviewGlanceCycles: 3,
  /** Review when this many focus-loss-then-burst cycles are counted. */
  reviewFocusCycles: 2,
  /** Typing speed above this many characters per minute for the candidate's level is noted (ratio over 1). */
  cpmCeilingByLevel: { A1: 90, A2: 120, B1: 150, B2: 190, C1: 230, C2: 260 } as Record<string, number>,
  /** Review when the speed is this many times the level's ceiling. */
  reviewSpeedRatio: 1.4,
};

export type WritingProcessConfig = typeof WRITING_PROCESS_CONFIG;

/** The flag that lets the level ("normal" / "review") be shown. Off by default. */
export function writingProcessVerdictOn(env: Record<string, string | undefined> = process.env): boolean {
  return env.WRITING_PROCESS_FLAG === "on";
}

/** A proctor event on the timeline axis (ms since the first session start). */
export type TimelineEvent = { type: string; at: number; endedAt: number | null };

export const FOCUS_EVENT_TYPES = ["FOCUS_LOST", "TAB_HIDDEN"] as const;
export const PASTE_EVENT_TYPES = ["PASTE_ATTEMPT", "LARGE_TEXT_INSERT"] as const;

export type Burst = { from: number; to: number; chars: number; cpm: number };
export type Cycle = { lookFrom: number; lookTo: number; cat: GazeRun[0]; burst: Burst };

export type WritingFeatures = {
  durationMs: number;
  finalLength: number;
  insertedChars: number;
  deletedChars: number;
  editCount: number;
  /** Characters inserted plus deleted, per character of the final text. 1.0 is typed once, never touched. */
  revisionRatio: number | null;
  /** Share of edits not at the end of the text (going back to change something). */
  nonLinearShare: number | null;
  pauseCount: number;
  /** Of the pauses before typing, the share at a word or sentence boundary (the rest is mid-word). */
  boundaryPauseShare: number | null;
  longestIdleMs: number;
  /** Speed of the burst right after the longest idle, characters per minute. */
  burstAfterIdleCpm: number | null;
  /** Typing speed over the active time (pauses left out), characters per minute. */
  typingCpm: number | null;
  /** The candidate's level in the other skills, when known, and the speed against that level's ceiling. */
  referenceLevel: string | null;
  speedVsLevel: number | null;
  /** Whether gaze data was recorded (camera on and the model ran). */
  gazeRecorded: boolean;
  /** Side or away looks of at least minGlanceMs. */
  sideGlances: number;
  /** Share of recorded time looking down (keyboard, desk); informative, never counted against anyone. */
  downShare: number | null;
  glanceBurstCycles: number;
  focusLosses: number;
  focusBurstCycles: number;
  pasteEvents: number;
  largeInserts: number;
};

export type WritingReason = "glanceBursts" | "focusBursts" | "paste" | "linear" | "fastForLevel";

export type WritingAnalysis = {
  features: WritingFeatures;
  /** What would put the answer on "review"; computed always, for calibration. */
  reasons: WritingReason[];
  /** "normal" / "review" only with the flag on; null otherwise (teachers then see no verdict). */
  level: "normal" | "review" | null;
  /** For the chart. */
  marks: {
    pauses: Array<{ from: number; to: number }>;
    cycles: Cycle[];
    glances: GazeRun[];
    focus: TimelineEvent[];
    pastes: Array<{ at: number; chars: number | null }>;
  };
};

const BOUNDARY = /[\s.,;:!?()"'„“–-]/u;

const round = (n: number, d = 2) => Math.round(n * 10 ** d) / 10 ** d;

/** Bursts starting at edit index i: consecutive edits closer than burstGapMs; inserted characters count. */
function burstFrom(edits: readonly EditOp[], i: number, c: WritingProcessConfig): Burst {
  let chars = 0;
  let j = i;
  while (j < edits.length) {
    if (j > i && edits[j][0] - edits[j - 1][0] > c.burstGapMs) break;
    if (edits[j][1] === "i" && edits[j][3] < c.largeInsertChars) chars += edits[j][3];
    j++;
  }
  const from = edits[i][0];
  const to = edits[j - 1][0];
  // A burst shorter than a second is timed as one second, so one keystroke is not "infinitely fast".
  const cpm = (chars / Math.max(to - from, 1_000)) * 60_000;
  return { from, to, chars, cpm: round(cpm, 0) };
}

const qualifies = (b: Burst, c: WritingProcessConfig) => b.chars >= c.minBurstChars && b.cpm >= c.minBurstCpm;

/** The first insert at or after `from` and no later than `until`, as an index. */
function firstInsertBetween(edits: readonly EditOp[], from: number, until: number): number {
  for (let i = 0; i < edits.length; i++) {
    const t = edits[i][0];
    if (t > until) return -1;
    if (t >= from && edits[i][1] === "i") return i;
  }
  return -1;
}

export function analyzeWritingProcess(
  timeline: Timeline,
  options: {
    events?: readonly TimelineEvent[];
    referenceLevel?: string | null;
    verdict?: boolean;
    config?: Partial<WritingProcessConfig>;
  } = {},
): WritingAnalysis {
  const c: WritingProcessConfig = { ...WRITING_PROCESS_CONFIG, ...options.config };
  const events = options.events ?? [];
  const { steps, final } = replaySteps(timeline);
  const edits = steps.map((s) => s.op);

  let inserted = 0;
  let deleted = 0;
  let nonLinear = 0;
  let largeInserts = 0;
  const pastes: Array<{ at: number; chars: number | null }> = [];
  for (const s of steps) {
    const [, op, pos, len] = s.op;
    if (op === "i") {
      inserted += len;
      if (pos < s.before.length) nonLinear++;
      if (len >= c.largeInsertChars) {
        largeInserts++;
        pastes.push({ at: s.t, chars: len });
      }
    } else {
      deleted += len;
      if (pos + len < s.before.length) nonLinear++;
    }
  }

  // Pauses, and where the typing picked up after each.
  const pauses: Array<{ from: number; to: number }> = [];
  let boundary = 0;
  let classified = 0;
  let activeMs = 0;
  let longestIdle = { ms: 0, index: -1 };
  for (let i = 1; i < steps.length; i++) {
    const gap = steps[i].t - steps[i - 1].t;
    if (gap <= c.pauseMs) {
      activeMs += gap;
      continue;
    }
    pauses.push({ from: steps[i - 1].t, to: steps[i].t });
    if (gap > longestIdle.ms) longestIdle = { ms: gap, index: i };
    const [, op, pos, , text] = steps[i].op;
    if (op !== "i") continue;
    classified++;
    const prevChar = pos > 0 ? steps[i].before[pos - 1] : " ";
    const firstChar = text?.[0] ?? " ";
    if (BOUNDARY.test(prevChar) || BOUNDARY.test(firstChar)) boundary++;
  }
  const typed = inserted - pastes.reduce((n, p) => n + (p.chars ?? 0), 0);
  const typingCpm = activeMs >= 5_000 ? round((typed / activeMs) * 60_000, 0) : null;
  const burstAfterIdle = longestIdle.index >= 0 ? burstFrom(edits, longestIdle.index, c) : null;

  // Looks to the side (or away) of at least minGlanceMs. Looking down is the keyboard and never counts.
  const gaze = timeline.sessions.flatMap((s) => s.gaze);
  const glances = gaze.filter((g) => (g[0] === "L" || g[0] === "R" || g[0] === "A") && g[2] - g[1] >= c.minGlanceMs);
  const cycles: Cycle[] = [];
  let lastBurstFrom = -Infinity;
  for (const g of glances) {
    const i = firstInsertBetween(edits, g[2], g[2] + c.glanceToBurstMs);
    if (i < 0) continue;
    const burst = burstFrom(edits, i, c);
    // One burst is credited to one look only.
    if (burst.from === lastBurstFrom || !qualifies(burst, c)) continue;
    lastBurstFrom = burst.from;
    cycles.push({ lookFrom: g[1], lookTo: g[2], cat: g[0], burst });
  }
  const gazeMs = gaze.reduce((n, g) => n + (g[2] - g[1]), 0);
  const downMs = gaze.filter((g) => g[0] === "D").reduce((n, g) => n + (g[2] - g[1]), 0);

  // Proctor events in the writing window: leaving the window, and paste attempts.
  const focus = events.filter((e) => (FOCUS_EVENT_TYPES as readonly string[]).includes(e.type));
  let focusBurstCycles = 0;
  for (const e of focus) {
    const back = e.endedAt ?? e.at;
    const i = firstInsertBetween(edits, back, back + c.glanceToBurstMs);
    if (i >= 0 && qualifies(burstFrom(edits, i, c), c)) focusBurstCycles++;
  }
  const pasteEvents = events.filter((e) => (PASTE_EVENT_TYPES as readonly string[]).includes(e.type));
  for (const e of pasteEvents) pastes.push({ at: e.at, chars: null });

  const ceiling = options.referenceLevel ? c.cpmCeilingByLevel[options.referenceLevel] : undefined;
  const speedVsLevel = ceiling && typingCpm !== null ? round(typingCpm / ceiling) : null;
  const lastT = steps.at(-1)?.t ?? 0;

  const features: WritingFeatures = {
    durationMs: lastT,
    finalLength: final.length,
    insertedChars: inserted,
    deletedChars: deleted,
    editCount: steps.length,
    revisionRatio: final.length > 0 ? round((inserted + deleted) / final.length) : null,
    nonLinearShare: steps.length > 0 ? round(nonLinear / steps.length, 3) : null,
    pauseCount: pauses.length,
    boundaryPauseShare: classified > 0 ? round(boundary / classified) : null,
    longestIdleMs: longestIdle.ms,
    burstAfterIdleCpm: burstAfterIdle?.cpm ?? null,
    typingCpm,
    referenceLevel: options.referenceLevel ?? null,
    speedVsLevel,
    gazeRecorded: gaze.length > 0,
    sideGlances: glances.length,
    downShare: gazeMs > 0 ? round(downMs / gazeMs) : null,
    glanceBurstCycles: cycles.length,
    focusLosses: focus.length,
    focusBurstCycles,
    pasteEvents: pasteEvents.length,
    largeInserts,
  };

  const reasons: WritingReason[] = [];
  if (features.glanceBurstCycles >= c.reviewGlanceCycles) reasons.push("glanceBursts");
  if (features.focusBurstCycles >= c.reviewFocusCycles) reasons.push("focusBursts");
  if (features.largeInserts > 0 || features.pasteEvents > 0) reasons.push("paste");
  if (
    features.finalLength >= c.minLengthForProfile &&
    features.revisionRatio !== null &&
    features.revisionRatio < c.linearRevisionRatio &&
    (features.nonLinearShare ?? 0) < c.linearNonLinearShare &&
    (features.boundaryPauseShare ?? 0) < c.linearBoundaryShare
  )
    reasons.push("linear");
  if (speedVsLevel !== null && speedVsLevel >= c.reviewSpeedRatio) reasons.push("fastForLevel");

  return {
    features,
    reasons,
    level: options.verdict ? (reasons.length > 0 ? "review" : "normal") : null,
    marks: { pauses, cycles, glances, focus, pastes: pastes.sort((a, b) => a.at - b.at) },
  };
}

/** The values the summary sentence (writingProcess.summary in the panel dictionaries) is filled with. */
export function summaryValues(f: WritingFeatures) {
  return {
    chars: f.finalLength,
    minutes: Math.max(1, Math.round(f.durationMs / 60_000)),
    ratio: Math.round((f.revisionRatio ?? 0) * 10) / 10,
    nonLinear: Math.round((f.nonLinearShare ?? 0) * 100),
    boundary: f.boundaryPauseShare === null ? "none" : String(Math.round(f.boundaryPauseShare * 100)),
    cycles: f.glanceBurstCycles,
    gaze: f.gazeRecorded ? "yes" : "no",
    focus: f.focusLosses,
    pastes: f.largeInserts + f.pasteEvents,
  };
}
