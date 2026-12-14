"use client";

import { useEffect, useRef } from "react";
import { Bookmark } from "lucide-react";
import { useT } from "@/i18n/candidate-client";
import { cn } from "@/lib/cn";
import type { ItemCard } from "./exam-shell";

/**
 * The answer-state look of the redesign (2026-12-14): an empty slot is yellow, an answered one blue, a partly filled
 * one white with the blue edge. It says answered or not, never right or wrong.
 */
export const CARD_STATE = {
  EMPTY: "border-ex-empty-line bg-ex-empty",
  PARTIAL: "border-ex-done-line bg-white",
  COMPLETE: "border-ex-done-line bg-ex-done",
} as const;

/** The small bookmark a marked question carries on its card. */
export function MarkTag({ className }: { className?: string }) {
  return (
    <span aria-hidden className={cn("grid size-5 shrink-0 place-items-center rounded-full bg-ex-ink", className)}>
      <Bookmark className="size-3 fill-white text-white" strokeWidth={2} />
    </span>
  );
}

/** One question's card: its number, then "Empty", the chosen answer (cut short) or how much is filled. */
export function ItemCardButton({ card, disabled, onJump, className }: { card: ItemCard; disabled: boolean; onJump: (sequence: number) => void; className?: string }) {
  const s = useT("examShell");
  const e = useT("exam");
  const n = useT("examNav");
  const second =
    card.state === "EMPTY"
      ? s("cardEmpty")
      : card.state === "PARTIAL"
        ? s("cardPartial", { filled: card.progress.filled, total: card.progress.total })
        : (card.preview ?? s("cardAnswered"));
  const status = card.state === "EMPTY" ? n("statusEmpty") : card.state === "PARTIAL" ? n("statusPartial") : n("statusComplete");
  const label = [e("question", { n: card.number }), status, card.preview, card.flagged ? n("statusFlagged") : null].filter(Boolean).join(", ");
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-current={card.current ? "step" : undefined}
      disabled={disabled}
      onClick={() => onJump(card.sequence)}
      data-card-state={card.state}
      data-flagged={card.flagged || undefined}
      className={cn(
        "relative flex h-12 min-w-0 flex-col justify-center rounded-[14px] border px-3.5 text-start leading-[1.25] text-ex-ink transition-shadow hover:border-ex-ink disabled:cursor-not-allowed",
        CARD_STATE[card.state],
        card.current && "border-ex-ink shadow-[0_0_0_1px_var(--color-ex-ink)]",
        className,
      )}
    >
      <span className="flex items-center gap-1.5 font-exam-head text-[15px] font-semibold">
        <span className="tnum truncate">{e("question", { n: card.number })}</span>
        {card.flagged ? <MarkTag className="ms-auto size-4" /> : null}
      </span>
      <span lang={card.preview && card.state === "COMPLETE" ? "de" : undefined} className="truncate text-[14px]">
        {second}
      </span>
    </button>
  );
}

/**
 * The item cards under the top bar (prototype `.way5`): one card per question of the part on screen; the ones the
 * screen shows have the 2px ink edge, a click goes to that question. `mark`: a single question's Mark toggle, at the
 * row's end (a group page's questions carry their own in their headings). The row scrolls sideways when the part has
 * more questions than fit; it never wraps, so it keeps its 64px.
 */
export function ItemCardRow({
  cards,
  disabled,
  onJump,
  mark,
}: {
  cards: ItemCard[];
  disabled: boolean;
  onJump: (sequence: number) => void;
  mark?: { flagged: boolean; busy: boolean; onToggle: () => void } | null;
}) {
  const s = useT("examShell");
  const row = useRef<HTMLOListElement>(null);
  const currentKey = cards
    .filter((c) => c.current)
    .map((c) => c.sequence)
    .join(",");
  // Keep the first card on screen in view when the row scrolls (moves the row only, never the page).
  useEffect(() => {
    const list = row.current;
    const card = list?.querySelector<HTMLElement>('[aria-current="step"]');
    if (!list || !card) return;
    const a = list.getBoundingClientRect();
    const b = card.getBoundingClientRect();
    if (b.left < a.left) list.scrollLeft += b.left - a.left - 8;
    else if (b.right > a.right) list.scrollLeft += b.right - a.right + 8;
  }, [currentKey]);
  if (cards.length === 0) return null;
  return (
    <div className="flex h-16 items-center gap-3 px-4 sm:px-7" data-role="item-cards">
      <nav aria-label={s("itemsLabel")} className="min-w-0 flex-1">
        <ol ref={row} className="flex gap-2.5 overflow-x-auto p-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {cards.map((c) => (
            <li key={c.sequence} className="min-w-[112px] max-w-[240px] flex-1">
              <ItemCardButton card={c} disabled={disabled} onJump={onJump} className="w-full" />
            </li>
          ))}
        </ol>
      </nav>
      {mark ? <MarkToggle flagged={mark.flagged} busy={mark.busy} onToggle={mark.onToggle} /> : null}
    </div>
  );
}

/** "Mark": a small outlined toggle; marked it is ink-filled with a filled bookmark. */
export function MarkToggle({ flagged, busy, onToggle, className }: { flagged: boolean; busy: boolean; onToggle: () => void; className?: string }) {
  const n = useT("examNav");
  const cw = useT("cheatWarning");
  return (
    <button
      type="button"
      id="flag-item"
      aria-pressed={flagged}
      disabled={busy}
      onClick={onToggle}
      title={flagged ? cw("flagSetHelp") : undefined}
      className={cn(
        "inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border-[1.5px] border-ex-ink px-3.5 font-exam-head text-[14px] font-semibold disabled:cursor-not-allowed",
        flagged ? "bg-ex-ink text-white" : "bg-white text-ex-ink hover:bg-ex-bg",
        className,
      )}
    >
      <Bookmark aria-hidden className={cn("size-4", flagged && "fill-white")} strokeWidth={2} />
      {flagged ? cw("flagSet") : n("flag")}
    </button>
  );
}
