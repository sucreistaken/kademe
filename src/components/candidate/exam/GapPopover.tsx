"use client";

import { useLayoutEffect, useRef, type ReactNode, type RefObject } from "react";
import { cn } from "@/lib/cn";

/**
 * The words of an open gap as a small panel that floats over the text right under the gap, inside the text card
 * (2026-12-14 prototype "click a gap, the words open under it"; lead review 2026-12-14: it covers the next lines instead
 * of pushing them down). It opens above the gap when there is no room under it, in the card or in the window above the
 * bottom bar (`popPlacement`). Kademe's look (lead 2026-12-14): a white panel with a rim and a soft shadow. No portal: the
 * tutorial's scaled stage finds the words inside its own box, and a card in a scrolling pane carries the panel with it.
 *
 * `card`: the positioned text card; `gap`: a selector for the open gap inside it. The panel stays invisible until it is
 * placed (the server's markup and the first frame).
 */
export function GapPopover({
  card,
  gap,
  id,
  className,
  children,
}: {
  card: RefObject<HTMLElement | null>;
  gap: string;
  id?: string;
  className?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const box = card.current;
    const pop = ref.current;
    const anchor = box?.querySelector<HTMLElement>(gap);
    if (!box || !pop || !anchor) return;
    const place = () => {
      const b = box.getBoundingClientRect();
      const g = anchor.getBoundingClientRect();
      // The window's room: under the sticky top bar and above the fixed bottom bar.
      const topBar = document.querySelector<HTMLElement>("[data-exam-top-bar]")?.getBoundingClientRect().bottom ?? 0;
      const bottomBar = document.querySelector<HTMLElement>("[data-exam-bottom-bar]")?.getBoundingClientRect().top ?? window.innerHeight;
      const top = popPlacement({
        gapTop: g.top - b.top,
        gapBottom: g.bottom - b.top,
        popHeight: pop.offsetHeight,
        boxHeight: box.clientHeight,
        viewTop: topBar - b.top,
        viewBottom: Math.min(window.innerHeight, bottomBar) - b.top,
      });
      pop.style.top = `${top}px`;
      pop.style.left = `${Math.max(12, Math.min(g.left - b.left - 10, box.clientWidth - pop.offsetWidth - 12))}px`;
      pop.style.visibility = "visible";
    };
    place();
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(place);
    ro?.observe(box);
    ro?.observe(pop);
    // A text in a scrolling pane (or the page) moves under the panel: placed again so it never leaves the window.
    window.addEventListener("scroll", place, { capture: true, passive: true });
    window.addEventListener("resize", place);
    return () => {
      ro?.disconnect();
      window.removeEventListener("scroll", place, { capture: true });
      window.removeEventListener("resize", place);
    };
  }, [card, gap]);
  return (
    <div
      ref={ref}
      id={id}
      data-gap-pop=""
      style={{ top: 0, left: 0, visibility: "hidden" }}
      className={cn(
        "absolute z-20 w-max max-w-[min(700px,calc(100%-24px))] rounded-[18px] border border-ex-line bg-white p-3 text-ex-ink shadow-panel-soft",
        className,
      )}
    >
      {children}
    </div>
  );
}

/** The gap the panel keeps from its gap, and from the card's and the window's edges. */
const POP_GAP = 8;

/**
 * Where the word panel's top goes, in px from the card's top: under the gap when it fits there (inside the card and
 * above the window's bottom edge), else above the gap when it fits there (inside the card and under the window's top
 * edge), else wherever more of it is seen, kept inside the card. All positions are measured from the card's top.
 */
export function popPlacement(m: { gapTop: number; gapBottom: number; popHeight: number; boxHeight: number; viewTop: number; viewBottom: number }): number {
  const below = m.gapBottom + POP_GAP;
  const above = m.gapTop - POP_GAP - m.popHeight;
  const roomBelow = Math.min(m.boxHeight, m.viewBottom) - POP_GAP;
  const roomAbove = Math.max(0, m.viewTop) + POP_GAP;
  if (below + m.popHeight <= roomBelow) return Math.round(below);
  if (above >= roomAbove) return Math.round(above);
  // Neither fits whole: the side with more room, kept inside the card.
  const spaceBelow = roomBelow - below;
  const spaceAbove = m.gapTop - POP_GAP - roomAbove;
  const top = spaceBelow >= spaceAbove ? below : above;
  return Math.round(Math.max(POP_GAP, Math.min(top, m.boxHeight - m.popHeight - POP_GAP)));
}

/** A word in the panel: white with a rim, the picked one in the primary fill with a check, one another gap holds dashed and dimmed. */
export const GAP_WORD = "inline-flex min-h-[42px] items-center gap-2 rounded-[12px] px-4 text-[1.05em] font-semibold transition-shadow hover:shadow-[0_0_0_2px_var(--color-ex-yellow)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ex-yellow disabled:cursor-not-allowed";
export const GAP_WORD_IDLE = "border border-ex-empty-line bg-white text-ex-ink";
export const GAP_WORD_ON = "border border-ex-yellow bg-ex-yellow text-ex-ink";
export const GAP_WORD_USED = "border border-dashed border-line-strong bg-transparent font-normal text-ex-soft";

/** A gap in the text: a numbered pill, yellow while empty, blue with its word, ringed while its words are open. */
export function gapPill(filled: boolean, open: boolean): string {
  return cn(
    "mx-0.5 inline-flex h-[1.9em] items-center justify-center gap-1.5 whitespace-nowrap rounded-[10px] border px-3 align-baseline font-semibold leading-none text-ex-ink transition-shadow disabled:cursor-not-allowed",
    filled ? "border-ex-done-line bg-ex-done" : "border-ex-empty-line bg-ex-empty",
    open ? "shadow-[0_0_0_2px_var(--color-ex-ink)]" : "hover:shadow-[0_0_0_2px_var(--color-ex-ink)]",
  );
}
