"use client";

import { createContext, useContext, useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { FOOTER_SPACE_VAR } from "@/components/visual/footer-action";
import { cn } from "@/lib/cn";
import { stickRoom, stickTop, stickySide, type SplitSide } from "./split-layout";
import { EXAM_TOP_BAR_FALLBACK } from "./exam-look";

/*
 * Two columns in one page scroll (split-layout.ts has the rule). Below `lg` the columns stack in one column; from `lg`
 * they stand side by side, both as tall as their content, and the one that fits in the view sticks under the top bar.
 * A Teil reading part page does not use it since 2026-12-11: it has its own fixed panes (ReadingPartPage).
 */

/**
 * A reading row: the text (about 60 %, the reading measure of the one-column page) and its questions. Both columns are
 * their own height (`items-start`), so the measured heights are the content's.
 */
export const READING_SPLIT = "flex flex-col gap-8 lg:grid lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-start";

/** Off where the page is not the window's scroll (the tutorial's scaled stage): nothing sticks there. */
export const SplitStickyContext = createContext(true);

/** The exam's top bar (ExamTopBar) carries this attribute; a stuck column sits under its measured height. */
const TOP_BAR_ATTR = "data-exam-top-bar";
const TOP_BAR_FALLBACK = EXAM_TOP_BAR_FALLBACK;
const FOOTER_FALLBACK = 112;

type Stuck = { side: SplitSide; top: number } | null;

/** The props of a column: its measuring ref, its classes (with the sticky class from `lg` when it sticks) and its top. */
export type SplitColumn = { ref: (el: HTMLElement | null) => void; className: string; style?: CSSProperties; "data-stuck"?: "" };

/**
 * Measures the two columns of a split (ResizeObserver: an answer grows, a picture loads, the window changes width) and
 * the bars, and says which column sticks. `start(className)` and `end(className)` are the two columns' props, to spread
 * on them. Nothing sticks before the first measure (the server's markup and the first paint).
 */
export function useStickySplit(): { stuck: SplitSide | null; start: (className: string) => SplitColumn; end: (className: string) => SplitColumn } {
  const enabled = useContext(SplitStickyContext);
  const [start, setStart] = useState<HTMLElement | null>(null);
  const [end, setEnd] = useState<HTMLElement | null>(null);
  const [stuck, setStuck] = useState<Stuck>(null);

  useEffect(() => {
    if (!enabled || !start || !end) return;
    let frame = 0;
    const measure = () => {
      frame = 0;
      const bar = document.querySelector<HTMLElement>(`[${TOP_BAR_ATTR}]`);
      const topBar = bar ? bar.getBoundingClientRect().height : TOP_BAR_FALLBACK;
      const bottomSpace = Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue(FOOTER_SPACE_VAR)) || FOOTER_FALLBACK;
      const side = stickySide({ start: start.offsetHeight, end: end.offsetHeight }, stickRoom({ windowHeight: window.innerHeight, topBar, bottomSpace }));
      const top = stickTop(topBar);
      setStuck((prev) => (side === null ? null : prev && prev.side === side && prev.top === top ? prev : { side, top }));
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };
    schedule();
    const grow = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(schedule);
    grow?.observe(start);
    grow?.observe(end);
    const bar = document.querySelector(`[${TOP_BAR_ATTR}]`);
    if (bar) grow?.observe(bar);
    // The bottom bar writes its measured room on <html> (FOOTER_SPACE_VAR) once it is drawn and whenever it changes.
    const room = typeof MutationObserver === "undefined" ? null : new MutationObserver(schedule);
    room?.observe(document.documentElement, { attributes: true, attributeFilter: ["style"] });
    window.addEventListener("resize", schedule);
    return () => {
      grow?.disconnect();
      room?.disconnect();
      window.removeEventListener("resize", schedule);
      cancelAnimationFrame(frame);
    };
  }, [enabled, start, end]);

  const shown: Stuck = enabled ? stuck : null;
  const column = (side: SplitSide, ref: SplitColumn["ref"], className: string): SplitColumn =>
    shown?.side === side ? { ref, className: cn(className, "lg:sticky"), style: { top: shown.top }, "data-stuck": "" } : { ref, className };
  return {
    stuck: shown?.side ?? null,
    start: (className) => column("start", setStart, className),
    end: (className) => column("end", setEnd, className),
  };
}

/**
 * One row of two columns in the page's one scroll: `start` (a reading text) and `end` (its questions). One column
 * below `lg`, the text first. `endProps`: attributes of the questions column (the back button's marks).
 */
export function SplitRow({ start, end, className, endProps }: { start: ReactNode; end: ReactNode; className?: string; endProps?: Record<string, string | undefined> }) {
  const split = useStickySplit();
  return (
    <div className={cn(READING_SPLIT, className)} data-role="split-row">
      <div {...split.start("min-w-0")}>{start}</div>
      <div {...endProps} {...split.end("min-w-0")}>
        {end}
      </div>
    </div>
  );
}
