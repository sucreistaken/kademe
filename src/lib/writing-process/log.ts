/**
 * The writing process log: every edit of a writing answer and, when the camera
 * is on, where the head pointed while it was written. Pure data and maths, used
 * by the browser (capture), the server (storage, analysis) and the panel
 * (replay). Nothing here is shown to the student.
 *
 * A log is a list of chunks. The browser opens a "session" each time a writing
 * item is shown in a tab (a reload or a return to the item is a new session)
 * and sends its chunks every ~10 seconds. Times inside a chunk are ms since the
 * session started; `startedAt` puts the session on the server clock, the same
 * clock the proctor events use, so the two can be laid side by side.
 */

/** One edit: [t, op, pos, len, inserted]. A replaced selection is a delete then an insert at the same t. */
export type EditOp = [t: number, op: "i" | "d", pos: number, len: number, text?: string];

/**
 * Head and gaze direction at the engine's 2 frames per second.
 * S screen, D down (keyboard, desk), L side-left, R side-right, A away or no face.
 */
export type GazeCategory = "S" | "D" | "L" | "R" | "A";
/** A run of one category: [category, from t, to t], ms since the session started. */
export type GazeRun = [cat: GazeCategory, from: number, to: number];

export type WritingChunk = {
  /** Client id, for idempotent retries. */
  id: string;
  session: string;
  seq: number;
  /** Server-clock epoch ms of the session start (t = 0). */
  startedAt: number;
  /** The text when the session started; only on the session's first chunk. */
  initial?: string;
  edits: EditOp[];
  gaze: GazeRun[];
};

export const GAZE_CATEGORIES: readonly GazeCategory[] = ["S", "D", "L", "R", "A"];

/** Limits a stored log keeps to, so a broken or hostile client cannot fill the table. */
export const LOG_LIMITS = {
  maxChunksPerItem: 2_000,
  maxEditsPerChunk: 5_000,
  maxGazePerChunk: 2_000,
  maxTextLength: 50_000,
};

/**
 * The single edit that turns `prev` into `next`: the common prefix and suffix
 * stay, the middle is replaced. Exact for every input change a textarea makes
 * (typing, backspace, a selection overwritten, a paste, the umlaut bar).
 */
export function diffEdit(prev: string, next: string): { pos: number; deleted: number; inserted: string } | null {
  if (prev === next) return null;
  let start = 0;
  const min = Math.min(prev.length, next.length);
  while (start < min && prev.charCodeAt(start) === next.charCodeAt(start)) start++;
  let endPrev = prev.length;
  let endNext = next.length;
  while (endPrev > start && endNext > start && prev.charCodeAt(endPrev - 1) === next.charCodeAt(endNext - 1)) {
    endPrev--;
    endNext--;
  }
  return { pos: start, deleted: endPrev - start, inserted: next.slice(start, endNext) };
}

/** The ops for one textarea change, at time t. */
export function editOps(prev: string, next: string, t: number): EditOp[] {
  const d = diffEdit(prev, next);
  if (!d) return [];
  const ops: EditOp[] = [];
  if (d.deleted > 0) ops.push([t, "d", d.pos, d.deleted]);
  if (d.inserted.length > 0) ops.push([t, "i", d.pos, d.inserted.length, d.inserted]);
  return ops;
}

/** Applies one op; positions out of range are clamped so a damaged log still replays. */
export function applyOp(text: string, op: EditOp): string {
  const pos = Math.max(0, Math.min(op[2], text.length));
  if (op[1] === "d") return text.slice(0, pos) + text.slice(Math.min(text.length, pos + op[3]));
  return text.slice(0, pos) + (op[4] ?? "") + text.slice(pos);
}

/** Thresholds for turning one frame's head pose into a category. Not calibrated. */
export const GAZE_POSE = {
  /** |yaw| above this is a look to the side. */
  sideYawDeg: 25,
  /** Pitch below this is a look down (keyboard, desk). */
  downPitchDeg: -15,
};

export type GazeFrame = { faces: number; yawDeg: number | null; pitchDeg: number | null; eyesLeft: boolean; eyesRight: boolean };

/**
 * One frame's category. A sideways head wins over a lowered one: a phone on the
 * desk beside the keyboard is read with the head turned. The sign of yaw is not
 * verified against real MediaPipe output (head-pose.ts); left and right may be
 * swapped, which changes nothing in the analysis (both count the same).
 */
export function classifyGaze(f: GazeFrame): GazeCategory {
  if (f.faces < 1) return "A";
  if (f.yawDeg !== null && Math.abs(f.yawDeg) > GAZE_POSE.sideYawDeg) return f.yawDeg > 0 ? "L" : "R";
  if (f.eyesLeft) return "L";
  if (f.eyesRight) return "R";
  if (f.pitchDeg !== null && f.pitchDeg < GAZE_POSE.downPitchDeg) return "D";
  return "S";
}

/**
 * Builds runs from samples. A gap longer than `maxGapMs` between samples (the
 * model paused, the tab was hidden) closes the run where the last sample was.
 */
export class GazeRunBuilder {
  private runs: GazeRun[] = [];
  private open: GazeRun | null = null;
  constructor(private maxGapMs = 1_500) {}

  push(cat: GazeCategory, t: number) {
    const o = this.open;
    if (o && o[0] === cat && t - o[2] <= this.maxGapMs) {
      o[2] = t;
      return;
    }
    if (o) {
      // The previous run lasts until this sample when they touch.
      if (t - o[2] <= this.maxGapMs) o[2] = t;
      this.runs.push(o);
    }
    this.open = [cat, t, t];
  }

  /** Closed runs plus the open one so far; the open one goes on from where it was cut. */
  take(): GazeRun[] {
    const out = this.runs;
    this.runs = [];
    if (this.open) {
      out.push([...this.open] as GazeRun);
      this.open = [this.open[0], this.open[2], this.open[2]];
    }
    return out.filter((r) => r[2] > r[1]);
  }
}

/** One session on a shared time axis: ms since the first session of the item. */
export type TimelineSession = { offset: number; initial: string | null; edits: EditOp[]; gaze: GazeRun[] };

export type Timeline = {
  /** Server-clock epoch ms of t = 0 (the first session's start). */
  origin: number;
  sessions: TimelineSession[];
};

/**
 * Orders the chunks into sessions on one time axis. Duplicate chunks (a retry
 * that did arrive) are dropped; within a session chunks go by `seq`.
 */
export function buildTimeline(chunks: readonly WritingChunk[]): Timeline | null {
  if (chunks.length === 0) return null;
  const seen = new Set<string>();
  const bySession = new Map<string, WritingChunk[]>();
  for (const c of chunks) {
    const key = `${c.session}:${c.seq}`;
    if (seen.has(c.id) || seen.has(key)) continue;
    seen.add(c.id);
    seen.add(key);
    const list = bySession.get(c.session) ?? [];
    list.push(c);
    bySession.set(c.session, list);
  }
  const sessions = [...bySession.values()].map((list) => list.sort((a, b) => a.seq - b.seq));
  sessions.sort((a, b) => a[0].startedAt - b[0].startedAt);
  const origin = sessions[0][0].startedAt;
  return {
    origin,
    sessions: sessions.map((list) => {
      const first = list.find((c) => typeof c.initial === "string");
      const offset = list[0].startedAt - origin;
      return {
        offset,
        initial: first?.initial ?? null,
        edits: list.flatMap((c) => c.edits).map((e) => [e[0] + offset, e[1], e[2], e[3], ...(e[4] === undefined ? [] : [e[4]])] as EditOp),
        gaze: mergeRuns(list.flatMap((c) => c.gaze).map((g) => [g[0], g[1] + offset, g[2] + offset] as GazeRun)),
      };
    }),
  };
}

/** Joins touching runs of one category (a run cut at a chunk boundary). */
export function mergeRuns(runs: readonly GazeRun[]): GazeRun[] {
  const sorted = [...runs].sort((a, b) => a[1] - b[1]);
  const out: GazeRun[] = [];
  for (const r of sorted) {
    const last = out.at(-1);
    if (last && last[0] === r[0] && r[1] - last[2] <= 1_000) last[2] = Math.max(last[2], r[2]);
    else out.push([...r] as GazeRun);
  }
  return out;
}

/** A flat list of what happened, with the text length after each edit, for analysis and the chart. */
export type ReplayStep = { t: number; op: EditOp; before: string; length: number };

/**
 * Replays the whole timeline. A session starts from its `initial` text when it
 * has one (so a lost chunk in an earlier session does not shift everything
 * after it), from where the previous session ended otherwise.
 */
export function replaySteps(timeline: Timeline): { steps: ReplayStep[]; sessionStarts: Array<{ t: number; text: string }>; final: string } {
  let text = "";
  const steps: ReplayStep[] = [];
  const sessionStarts: Array<{ t: number; text: string }> = [];
  for (const s of timeline.sessions) {
    if (s.initial !== null) text = s.initial;
    sessionStarts.push({ t: s.offset, text });
    for (const op of s.edits) {
      const before = text;
      text = applyOp(text, op);
      steps.push({ t: op[0], op, before, length: text.length });
    }
  }
  return { steps, sessionStarts, final: text };
}

/** The text as it stood at time t (ms on the timeline axis). */
export function textAt(timeline: Timeline, t: number): string {
  let text = "";
  for (const s of timeline.sessions) {
    if (s.offset > t) break;
    if (s.initial !== null) text = s.initial;
    for (const op of s.edits) {
      if (op[0] > t) return text;
      text = applyOp(text, op);
    }
  }
  return text;
}

/** Checks one chunk from the browser; null when it is not a chunk. Trims to LOG_LIMITS. */
export function parseChunk(raw: unknown): WritingChunk | null {
  if (!raw || typeof raw !== "object") return null;
  const c = raw as Record<string, unknown>;
  const str = (v: unknown, max: number) => (typeof v === "string" && v.length > 0 && v.length <= max ? v : null);
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
  const id = str(c.id, 64);
  const session = str(c.session, 64);
  const seq = num(c.seq);
  const startedAt = num(c.startedAt);
  if (!id || !session || seq === null || seq < 0 || startedAt === null || !Array.isArray(c.edits) || !Array.isArray(c.gaze)) return null;
  const edits: EditOp[] = [];
  for (const e of c.edits.slice(0, LOG_LIMITS.maxEditsPerChunk)) {
    if (!Array.isArray(e)) continue;
    const [t, op, pos, len, text] = e as unknown[];
    if (num(t) === null || (op !== "i" && op !== "d") || num(pos) === null || num(len) === null) continue;
    if (op === "i") {
      if (typeof text !== "string" || text.length > LOG_LIMITS.maxTextLength) continue;
      edits.push([t as number, "i", pos as number, text.length, text]);
    } else edits.push([t as number, "d", pos as number, len as number]);
  }
  const gaze: GazeRun[] = [];
  for (const g of c.gaze.slice(0, LOG_LIMITS.maxGazePerChunk)) {
    if (!Array.isArray(g)) continue;
    const [cat, from, to] = g as unknown[];
    if (!GAZE_CATEGORIES.includes(cat as GazeCategory) || num(from) === null || num(to) === null) continue;
    gaze.push([cat as GazeCategory, from as number, to as number]);
  }
  const initial = typeof c.initial === "string" ? c.initial.slice(0, LOG_LIMITS.maxTextLength) : undefined;
  return { id, session, seq, startedAt, ...(initial !== undefined ? { initial } : {}), edits, gaze };
}
