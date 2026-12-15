/**
 * A Teil listening part played as ONE continuous recording (focus mode, mockup approved 2026-12-11): reading time,
 * then every clip of the part in order, each played as often as it may be (its `maxPlays`), with a short pause between
 * two plays of a clip and a longer one after the clip. No pause button, no seek, no choice of clip.
 *
 * The part is a playlist over the clips' own audio (the server still counts every play of every clip), so this file
 * only says what the screen is doing at a given moment: the timeline of plays and pauses, which segment a time falls
 * in, and where a part interrupted by a reload goes on (the server's play counts decide; a play that was counted is
 * gone, so a reload never buys an extra listen). Pure, so it is tested without a browser.
 */

/** The pause between two plays of the same clip. */
export const PAUSE_BETWEEN_MS = 5_000;
/** The pause after a clip's last play, before the next clip (and after the last one, before "the recording has ended"). */
export const PAUSE_AFTER_MS = 8_000;
/** A clip whose length is not known yet is drawn this long on the track until its audio says how long it is. */
export const UNKNOWN_CLIP_MS = 45_000;

/** Reading time before the recording: this much per question ... */
export const READ_MS_PER_QUESTION = 10_000;
/** ... but never less than this ... */
export const READ_MIN_MS = 30_000;
/** ... nor more than this. */
export const READ_MAX_MS = 90_000;

export type SequenceClip = {
  /** Length of the audio in ms; null when the bank does not know it. */
  durationMs: number | null;
  /** How often the clip is played in the part. */
  maxPlays: number;
};

export type Segment =
  | { kind: "play"; clip: number; pass: number; startMs: number; durationMs: number }
  /** `after`: the pause after the clip's last play (the clip's window ends with it); else the one between two plays. */
  | { kind: "pause"; clip: number; pass: number; after: boolean; startMs: number; durationMs: number };

export type Timeline = {
  segments: Segment[];
  totalMs: number;
  /** Per clip: where its first play starts and where its window (plays and pauses) ends; null for a clip with no play. */
  windows: Array<{ startMs: number; endMs: number; first: number; last: number } | null>;
};

/** The reading time of a part with this many questions. */
export function readingMs(questions: number): number {
  return Math.min(READ_MAX_MS, Math.max(READ_MIN_MS, questions * READ_MS_PER_QUESTION));
}

/** Play 1, pause, play 2, longer pause, next clip ... A clip with no play allowed has no segment. */
export function buildTimeline(clips: readonly SequenceClip[]): Timeline {
  const segments: Segment[] = [];
  const windows: Timeline["windows"] = [];
  let at = 0;
  clips.forEach((c, clip) => {
    const plays = Math.max(0, Math.floor(c.maxPlays));
    if (plays === 0) {
      windows.push(null);
      return;
    }
    const length = c.durationMs && c.durationMs > 0 ? c.durationMs : UNKNOWN_CLIP_MS;
    const first = segments.length;
    const startMs = at;
    for (let pass = 1; pass <= plays; pass++) {
      segments.push({ kind: "play", clip, pass, startMs: at, durationMs: length });
      at += length;
      const after = pass === plays;
      const pause = after ? PAUSE_AFTER_MS : PAUSE_BETWEEN_MS;
      segments.push({ kind: "pause", clip, pass, after, startMs: at, durationMs: pause });
      at += pause;
    }
    windows.push({ startMs, endMs: at, first, last: segments.length - 1 });
  });
  return { segments, totalMs: at, windows };
}

export type Position = { index: number; segment: Segment; intoMs: number } | { index: number; segment: null; intoMs: 0 };

/** The segment playing `t` ms into the recording; past the end, `segment` is null and `index` the number of segments. */
export function segmentAt(timeline: Timeline, t: number): Position {
  const { segments } = timeline;
  if (t < 0 && segments.length > 0) return { index: 0, segment: segments[0], intoMs: 0 };
  for (let i = 0; i < segments.length; i++) {
    const s = segments[i];
    if (t < s.startMs + s.durationMs) return { index: i, segment: s, intoMs: t - s.startMs };
  }
  return { index: segments.length, segment: null, intoMs: 0 };
}

/** The clip heard (or paused after) at segment `index`, and which time it is; null before the start and after the end. */
export function clipAt(timeline: Timeline, index: number): { clip: number; pass: number; playing: boolean } | null {
  const s = timeline.segments[index];
  return s ? { clip: s.clip, pass: s.pass, playing: s.kind === "play" } : null;
}

/** The index of play `pass` of `clip`, or -1. */
export function playIndex(timeline: Timeline, clip: number, pass: number): number {
  return timeline.segments.findIndex((s) => s.kind === "play" && s.clip === clip && s.pass === pass);
}

/**
 * Where the part goes on from the server's play counts (`playsUsed` per clip, in clip order):
 * - `start`: nothing was played yet, reading time and the start come first;
 * - `resume`: the first clip that still has a play left, at its next play (a play the server counted is used up, even
 *   when a reload cut it off, so a clip with no play left is skipped and never played again);
 * - `ended`: every play of every clip is used.
 */
export function resumePoint(timeline: Timeline, clips: ReadonlyArray<SequenceClip & { playsUsed: number }>): { kind: "start" } | { kind: "resume"; index: number } | { kind: "ended" } {
  if (clips.every((c) => c.playsUsed <= 0)) return { kind: "start" };
  for (let clip = 0; clip < clips.length; clip++) {
    const c = clips[clip];
    const used = Math.max(0, c.playsUsed);
    if (used < c.maxPlays) {
      const index = playIndex(timeline, clip, used + 1);
      if (index >= 0) return { kind: "resume", index };
    }
  }
  return { kind: "ended" };
}

/** The first play after segment `index` that belongs to a later clip (a clip the server says is used up is skipped). */
export function nextClipPlay(timeline: Timeline, index: number): number {
  const from = timeline.segments[index];
  if (!from) return timeline.segments.length;
  const at = timeline.segments.findIndex((s, i) => i > index && s.kind === "play" && s.clip !== from.clip);
  return at < 0 ? timeline.segments.length : at;
}

/** Where the track's head is: the segment's start plus how far into it the recording is, within the segment. */
export function trackAt(timeline: Timeline, index: number, intoMs: number): number {
  const s = timeline.segments[index];
  if (!s) return timeline.totalMs;
  return s.startMs + Math.min(Math.max(0, intoMs), s.durationMs);
}

/**
 * Per clip, what its questions show: `current` while it plays or pauses after a play, `past` once its window is over
 * (its unanswered questions are then "open"), `ahead` before. `index` is the segment now (segments.length: ended;
 * -1: not started).
 */
export function clipStates(timeline: Timeline, index: number): Array<"ahead" | "current" | "past" | "none"> {
  return timeline.windows.map((w) => {
    if (!w) return "none";
    if (index < 0 || index < w.first) return "ahead";
    if (index > w.last) return "past";
    return "current";
  });
}

/**
 * "Text 2 · Sie hören eine Durchsage im Bus." from a clip's title: the bank names clips "Text 2", "Text 2: Sie hören
 * ...", "Text 2 (Aufgaben 3 und 4)", "Aufgabe 6", "Nummer 10" or by what they are ("Durchsage am Bahnhof"). Only the
 * descriptive part is kept as the kind; a title that only numbers the clip gives none.
 */
export function clipKind(title: string): string | null {
  const t = title.trim();
  const numbered = t.match(/^(?:Text|Nummer|Aufgabe|Aufgaben|Teil|Gespräch|Dialog)\s*\d+[a-z]?\s*(?:\([^)]*\))?\s*[:.\-–]?\s*(.*)$/iu);
  const rest = (numbered ? numbered[1] : t).trim();
  return rest ? rest : null;
}

/**
 * How far the recording is through each clip's window (its plays and pauses), 0 to 1, for the strip of texts: 1 once
 * the window is over, 0 before it starts and for a clip with no play.
 */
export function clipFill(timeline: Timeline, head: number): number[] {
  return timeline.windows.map((w) => {
    if (!w || w.endMs <= w.startMs) return 0;
    return Math.min(1, Math.max(0, (head - w.startMs) / (w.endMs - w.startMs)));
  });
}

/**
 * What opening text `block` does while the recording runs (`atClip`, the clip heard; `followed`, the block of that
 * clip). Every text may be opened, the ones still ahead too (owner 2026-12-15: "sonraki sorulara önden okumak isteyene
 * imkan vermeliyiz"), and answered; the audio is never touched. Opening the text heard ends a peek (null); any other
 * text is a peek that holds only while `atClip` is the clip heard, so the screen goes back to the text heard as soon as
 * the recording moves on to another clip.
 */
export function peekAt(block: number, followed: number, atClip: number | null): { block: number; clip: number } | null {
  return atClip === null || block === followed ? null : { block, clip: atClip };
}

/** The peeked text still on screen: only while the recording runs and is still at the clip it was opened during. */
export function peekShown(peek: { block: number; clip: number } | null, atClip: number | null, live: boolean): number | null {
  return live && peek !== null && peek.clip === atClip ? peek.block : null;
}
