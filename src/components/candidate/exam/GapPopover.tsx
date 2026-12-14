"use client";

import { useLayoutEffect, useRef, type ReactNode, type RefObject } from "react";
import { cn } from "@/lib/cn";

/**
 * The words of an open gap as a small dark panel right under the gap, inside the text card (2026-12-14 prototype
 * "click a gap, the words open under it"). The gap's own bottom margin grows by the panel's height, so the panel makes
 * room under its line instead of covering the next one. No portal: the tutorial's scaled stage finds the words inside
 * its own box, and a card in a scrolling pane carries the panel with it.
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
      anchor.style.marginBottom = `${pop.offsetHeight + 18}px`;
      const b = box.getBoundingClientRect();
      const g = anchor.getBoundingClientRect();
      pop.style.top = `${g.bottom - b.top + 8}px`;
      pop.style.left = `${Math.max(12, Math.min(g.left - b.left - 10, box.clientWidth - pop.offsetWidth - 12))}px`;
      pop.style.visibility = "visible";
    };
    place();
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(place);
    ro?.observe(box);
    ro?.observe(pop);
    return () => {
      ro?.disconnect();
      anchor.style.marginBottom = "";
    };
  }, [card, gap]);
  return (
    <div
      ref={ref}
      id={id}
      data-gap-pop=""
      style={{ top: 0, left: 0, visibility: "hidden" }}
      className={cn(
        "absolute z-20 w-max max-w-[min(700px,calc(100%-24px))] rounded-[18px_18px_18px_0] bg-ex-ink p-3 text-white shadow-[0_14px_34px_#1d232938]",
        className,
      )}
    >
      {children}
    </div>
  );
}

/** A word in the dark panel: white, the picked one yellow with a check, one another gap holds dashed and dimmed. */
export const GAP_WORD = "inline-flex min-h-[42px] items-center gap-2 rounded-[12px] px-4 text-[1.05em] font-semibold transition-shadow hover:shadow-[0_0_0_2px_var(--color-ex-yellow)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ex-yellow disabled:cursor-not-allowed";
export const GAP_WORD_IDLE = "bg-white text-ex-ink";
export const GAP_WORD_ON = "bg-ex-yellow text-ex-ink";
export const GAP_WORD_USED = "border border-dashed border-[#98a2ab] bg-transparent font-normal text-[#dde1e4]";

/** A gap in the text: a numbered pill, yellow while empty, blue with its word, ringed while its words are open. */
export function gapPill(filled: boolean, open: boolean): string {
  return cn(
    "mx-0.5 inline-flex h-[1.9em] items-center justify-center gap-1.5 whitespace-nowrap rounded-[10px] border px-3 align-baseline font-semibold leading-none text-ex-ink transition-shadow disabled:cursor-not-allowed",
    filled ? "border-ex-done-line bg-ex-done" : "border-ex-empty-line bg-ex-empty",
    open ? "shadow-[0_0_0_2px_var(--color-ex-ink)]" : "hover:shadow-[0_0_0_2px_var(--color-ex-ink)]",
  );
}
