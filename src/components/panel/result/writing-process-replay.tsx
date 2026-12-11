"use client";

import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { replaySteps, textAt, type GazeRun, type Timeline } from "@/lib/writing-process/log";

type Span = { from: number; to: number };

export type ReplayMarks = {
  pauses: Span[];
  glances: GazeRun[];
  cycles: Span[];
  focus: Span[];
  pastes: number[];
};

type Labels = {
  replay: string;
  play: string;
  pause: string;
  empty: string;
  chart: string;
  pauseMark: string;
  glance: string;
  cycle: string;
  focus: string;
  paste: string;
};

const W = 640;
const H = 150;
const PLOT_TOP = 12;
const PLOT_BOTTOM = 96;
const LANE_GAZE = 104;
const LANE_EVENTS = 124;
const LANE_H = 12;
/** Playback runs this many times faster than the writing did. */
const SPEED = 16;
const TICK_MS = 100;

const clock = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

/**
 * The replay slider and the length chart of one writing answer. The text is
 * rebuilt from the log at the slider's time; the chart marks pauses, looks to
 * the side (looking down is not drawn: it is the keyboard), look-then-burst
 * cycles, leaving the window and pastes. Every mark has a word in the legend.
 */
export function WritingProcessReplay({ timeline, totalMs, marks, labels }: { timeline: Timeline; totalMs: number; marks: ReplayMarks; labels: Labels }) {
  const [at, setAt] = useState(totalMs);
  /** Where and when the playback started; null while it does not play. */
  const [playFrom, setPlayFrom] = useState<{ at: number; wall: number } | null>(null);
  const playing = playFrom !== null;
  const { points, maxLength } = useMemo(() => {
    const { steps, sessionStarts } = replaySteps(timeline);
    const raw: Array<[number, number]> = [...sessionStarts.map((s) => [s.t, s.text.length] as [number, number]), ...steps.map((s) => [s.t, s.length] as [number, number])];
    raw.sort((a, b) => a[0] - b[0]);
    // At most ~1200 points: the chart is 640 wide.
    const every = Math.max(1, Math.ceil(raw.length / 1200));
    const pts = raw.filter((_, i) => i % every === 0 || i === raw.length - 1);
    return { points: pts, maxLength: Math.max(1, ...pts.map((p) => p[1])) };
  }, [timeline]);
  const text = useMemo(() => textAt(timeline, at), [timeline, at]);

  useEffect(() => {
    if (!playFrom) return;
    const id = window.setInterval(() => {
      const next = Math.min(totalMs, playFrom.at + (performance.now() - playFrom.wall) * SPEED);
      setAt(next);
      if (next >= totalMs) setPlayFrom(null);
    }, TICK_MS);
    return () => window.clearInterval(id);
  }, [playFrom, totalMs]);

  const x = (t: number) => (Math.max(0, Math.min(t, totalMs)) / totalMs) * W;
  const y = (len: number) => PLOT_BOTTOM - (len / maxLength) * (PLOT_BOTTOM - PLOT_TOP);
  const path = points.map(([t, len], i) => `${i === 0 ? "M" : "L"}${x(t).toFixed(1)},${y(len).toFixed(1)}`).join(" ");
  const band = (s: Span, top: number, h: number, cls: string, key: string) => (
    <rect key={key} x={x(s.from)} y={top} width={Math.max(2, x(s.to) - x(s.from))} height={h} className={cls} />
  );
  const sideGlances = marks.glances.filter((g) => g[0] !== "D" && g[0] !== "S");

  function play() {
    if (playing) {
      setPlayFrom(null);
      return;
    }
    const from = at >= totalMs ? 0 : at;
    setAt(from);
    setPlayFrom({ at: from, wall: performance.now() });
  }

  return (
    <div className="mt-4 flex flex-col gap-3">
      <figure>
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="h-auto w-full cursor-pointer select-none rounded-md bg-cream"
          role="img"
          aria-label={labels.chart}
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            setPlayFrom(null);
            setAt(Math.round(((e.clientX - r.left) / r.width) * totalMs));
          }}
        >
          {marks.pauses.map((p, i) => band(p, PLOT_TOP, PLOT_BOTTOM - PLOT_TOP, "fill-line", `p${i}`))}
          {sideGlances.map((g, i) => band({ from: g[1], to: g[2] }, LANE_GAZE, LANE_H, "fill-yellow-soft stroke-yellow-soft-lip", `g${i}`))}
          {marks.cycles.map((c, i) => band(c, LANE_GAZE, LANE_H, "fill-yellow stroke-yellow-lip", `c${i}`))}
          {marks.focus.map((f, i) => band(f, LANE_EVENTS, LANE_H, "fill-line-strong", `f${i}`))}
          {marks.pastes.map((t, i) => (
            <path key={`v${i}`} d={`M${x(t) - 5},${LANE_EVENTS} L${x(t) + 5},${LANE_EVENTS} L${x(t)},${LANE_EVENTS + LANE_H} Z`} className="fill-accent" />
          ))}
          <path d={path} fill="none" strokeWidth={2} className="stroke-ink" />
          <line x1={x(at)} x2={x(at)} y1={4} y2={H - 4} strokeWidth={2} className="stroke-accent" />
        </svg>
        <figcaption className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-muted">
          <Legend swatch="bg-line" label={labels.pauseMark} />
          <Legend swatch="bg-yellow-soft border border-yellow-soft-lip" label={labels.glance} />
          <Legend swatch="bg-yellow border border-yellow-lip" label={labels.cycle} />
          <Legend swatch="bg-line-strong" label={labels.focus} />
          <Legend swatch="bg-accent" label={labels.paste} triangle />
        </figcaption>
      </figure>
      <div className="flex items-center gap-3">
        <Button type="button" size="sm" onClick={play} aria-pressed={playing}>
          {playing ? labels.pause : labels.play}
        </Button>
        <input
          type="range"
          min={0}
          max={totalMs}
          step={100}
          value={at}
          aria-label={labels.replay}
          onChange={(e) => {
            setPlayFrom(null);
            setAt(Number(e.target.value));
          }}
          className="min-w-0 flex-1 accent-[var(--color-accent)]"
        />
        <span className="tnum shrink-0 text-[12.5px] text-muted">
          {clock(at)} / {clock(totalMs)}
        </span>
      </div>
      <div lang="de" className="max-h-72 overflow-auto rounded-md border border-line bg-surface p-3 text-[14px] leading-relaxed whitespace-pre-wrap text-ink">
        {text || <span className="text-muted">{labels.empty}</span>}
      </div>
    </div>
  );
}

function Legend({ swatch, label, triangle = false }: { swatch: string; label: string; triangle?: boolean }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span aria-hidden className={triangle ? `size-2.5 ${swatch} [clip-path:polygon(0_0,100%_0,50%_100%)]` : `h-2.5 w-4 rounded-sm ${swatch}`} />
      {label}
    </span>
  );
}
