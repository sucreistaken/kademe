"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { AudioLines, Bookmark, Check } from "lucide-react";
import { useT } from "@/i18n/candidate-client";
import { cn } from "@/lib/cn";
import type { CandidateItem } from "@/lib/exam/safe";
import type { ItemAnswer } from "@/lib/exam/types";
import { matchRowCards, type ItemCard } from "./exam-shell";
import { readingMatch, rowsMatch } from "./match-targets";
import { currentRow, useMatchUi } from "./match-ui";

/**
 * The colour rule of 2026-12-14: a card is white; only its small status carries the answer state (a yellow dot while
 * empty or partly filled, a blue check once answered). It says answered or not, never right or wrong.
 */
export const CARD_STATE = {
  EMPTY: "border-ex-line bg-white",
  PARTIAL: "border-ex-line bg-white",
  COMPLETE: "border-ex-done-line bg-white",
} as const;

/** The small state mark at the start of a card's second line: a yellow dot (open) or a blue check (answered). */
export function StateMark({ done }: { done: boolean }) {
  return done ? (
    <span aria-hidden data-state-mark="done" className="grid size-4 shrink-0 place-items-center rounded-full bg-ex-done-line text-ex-ink">
      <Check className="size-3" strokeWidth={3.5} />
    </span>
  ) : (
    <span aria-hidden data-state-mark="empty" className="size-3 shrink-0 rounded-full border border-ex-empty-line bg-ex-yellow" />
  );
}

/**
 * The small sound mark on the cards of the text whose recording is playing (user 2026-12-15: "while it plays, show it
 * on the buttons"), in the brand red of the recording dot: the same red as the edge and the "Läuft" chip of those
 * questions on the listening page (owner 2026-12-15). Red says "being heard" only, never right or wrong. Its own small
 * element, never a colour wash: the card's answer state stays yellow or blue.
 */
export function PlayingMark({ className }: { className?: string }) {
  return (
    <span aria-hidden data-playing-mark="" className={cn("grid size-4 shrink-0 place-items-center text-red", className)}>
      <AudioLines className="size-4 motion-safe:animate-pulse" strokeWidth={2.5} />
    </span>
  );
}

/** The small bookmark a marked question carries on its card. */
export function MarkTag({ className }: { className?: string }) {
  return (
    <span aria-hidden className={cn("grid size-5 shrink-0 place-items-center rounded-full bg-ex-ink", className)}>
      <Bookmark className="size-3 fill-white text-white" strokeWidth={2} />
    </span>
  );
}

/**
 * The card row under the top bar (user 2026-12-15: "move them right, make them smaller"): small cards of one width,
 * standing at the row's end next to Mark, so a wide screen shows no gap between the last card and Mark.
 */
const ROW_SLOT = "w-[132px] shrink-0";
const ROW_CARD = "h-10 rounded-[12px] px-3";
const ROW_NAME = "text-[14px]";
const ROW_STATUS = "text-[13px]";

/** One question's card: its number, then "Empty", the chosen answer (cut short) or how much is filled. `compact`: the card row's small size. */
export function ItemCardButton({
  card,
  disabled,
  onJump,
  className,
  compact = false,
}: {
  card: ItemCard;
  disabled: boolean;
  onJump: (sequence: number) => void;
  className?: string;
  compact?: boolean;
}) {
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
  const label = [e("question", { n: card.number }), card.playing ? n("statusPlaying") : null, status, card.preview, card.flagged ? n("statusFlagged") : null]
    .filter(Boolean)
    .join(", ");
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
      data-playing={card.playing || undefined}
      className={cn(
        "relative flex min-w-0 flex-col justify-center border text-start leading-[1.25] text-ex-ink shadow-[0_1px_3px_#1d23291f] transition-[box-shadow,transform] hover:-translate-y-px hover:border-ex-ink disabled:cursor-not-allowed",
        compact ? ROW_CARD : "h-12 rounded-[14px] px-3.5",
        CARD_STATE[card.state],
        card.current && "border-ex-ink shadow-[0_0_0_1px_var(--color-ex-ink)]",
        className,
      )}
    >
      <span className={cn("flex items-center gap-1.5 font-exam-body font-semibold", compact ? ROW_NAME : "text-[15px]")}>
        <span className="tnum truncate">{e("question", { n: card.number })}</span>
        {card.playing ? <PlayingMark className="ms-auto" /> : null}
        {card.flagged ? <MarkTag className={cn("size-4", !card.playing && "ms-auto")} /> : null}
      </span>
      <span className={cn("flex min-w-0 items-center gap-1.5", compact ? ROW_STATUS : "text-[14px]")}>
        <StateMark done={card.state === "COMPLETE"} />
        <span lang={card.preview && card.state === "COMPLETE" ? "de" : undefined} className="truncate">
          {second}
        </span>
      </span>
    </button>
  );
}

type MarkProps = { flagged: boolean; busy: boolean; onToggle: () => void };

/**
 * The frame of the card row: the cards in one line at the row's end, just before Mark, that scrolls sideways when they
 * do not fit (it never wraps, so it keeps its h-16, 64px times the exam scale). The list is only as wide as its cards
 * and the nav pushes it to the end, so when it overflows it starts at its first card and scrolls normally.
 * `currentKey` changes when another card becomes current: that card is brought into view (the row moves, never the page).
 */
/**
 * `lead`: the part's name and instruction at the row's start on wide screens (user 2026-12-15: "Lesen 1'in yanındaki metin
 * o textlerin yanına gelse, alan kazanırız"); the cards then take only the room they need.
 */
function CardRowFrame({ currentKey, mark, lead, children }: { currentKey: string; mark?: MarkProps | null; lead?: ReactNode; children: ReactNode }) {
  const s = useT("examShell");
  const row = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const list = row.current;
    const card = list?.querySelector<HTMLElement>('[aria-current="step"]');
    if (!list || !card) return;
    const a = list.getBoundingClientRect();
    const b = card.getBoundingClientRect();
    if (b.left < a.left) list.scrollLeft += b.left - a.left - 8;
    else if (b.right > a.right) list.scrollLeft += b.right - a.right + 8;
  }, [currentKey]);
  return (
    <div className="flex min-h-16 items-center gap-3 px-4 py-1.5 sm:px-6 min-[1600px]:px-8" data-role="item-cards">
      {lead ? (
        <div className="min-w-0 flex-1 max-lg:hidden" data-role="card-row-lead">
          {lead}
        </div>
      ) : null}
      <nav aria-label={s("itemsLabel")} className={cn("flex min-w-0 justify-end", lead ? "max-lg:flex-1 lg:max-w-[64%]" : "flex-1")}>
        <ol ref={row} className="flex max-w-full gap-2 overflow-x-auto p-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {children}
        </ol>
      </nav>
      {mark ? <MarkToggle flagged={mark.flagged} busy={mark.busy} onToggle={mark.onToggle} /> : null}
    </div>
  );
}

/**
 * The item cards under the top bar (prototype `.way5`): one card per question of the part on screen; the ones the
 * screen shows have the 2px ink edge, a click goes to that question. `mark`: the Mark toggle of the question on screen,
 * at the row's end.
 */
export function ItemCardRow({
  cards,
  disabled,
  onJump,
  mark,
  lead,
}: {
  cards: ItemCard[];
  disabled: boolean;
  onJump: (sequence: number) => void;
  mark?: MarkProps | null;
  lead?: ReactNode;
}) {
  const currentKey = cards
    .filter((c) => c.current)
    .map((c) => c.sequence)
    .join(",");
  if (cards.length === 0) return null;
  return (
    <CardRowFrame currentKey={currentKey} mark={mark} lead={lead}>
      {cards.map((c) => (
        <li key={c.sequence} className={ROW_SLOT}>
          <ItemCardButton card={c} disabled={disabled} onJump={onJump} className="w-full" compact />
        </li>
      ))}
    </CardRowFrame>
  );
}

/**
 * The card row of a Teil that is one matching question (lead review 2026-12-14): one card per row, a text ("Text 1",
 * headings to texts) or a situation ("Situation 1", situations to adverts), yellow "Empty" or blue with the chosen
 * heading or advert. A matching question whose rows each have their own list ("rows", situations to "Anzeige 1" ...)
 * gets "Question 1" ... cards (user 2026-12-15). The current card is the row the list answers now; a click makes that row
 * current (the reading page brings its text into view, or shows that situation; a row with its own list is scrolled
 * into view and its list opens). It reads and sets the open row the page shares
 * (MatchUiProvider), so it must stand inside the same provider as the page.
 *
 * A Teil listening part of one matching question (user 2026-12-15: the card row on every listening part) names its
 * cards as its rows are numbered (`rowName`), brings the row clicked into view (`onPick`) and marks every card while
 * the question's recording plays (`playing`).
 */
export function MatchCardRow({
  item,
  answer,
  disabled,
  mark,
  playing = false,
  rowName,
  onPick,
  lead,
}: {
  item: CandidateItem;
  answer: ItemAnswer | undefined;
  disabled: boolean;
  mark?: MarkProps | null;
  /** The part's name and instruction at the row's start (CardRowFrame). */
  lead?: ReactNode;
  playing?: boolean;
  /** The card's name for row `index` (0-based), instead of "Question 1" ... */
  rowName?: (index: number) => string;
  /** Also called with the row clicked. */
  onPick?: (rowId: string) => void;
}) {
  const s = useT("examShell");
  const e = useT("exam");
  const nv = useT("examNav");
  const ui = useMatchUi();
  const model = item.content.kind === "MATCHING" ? readingMatch(item) : null;
  // Rows that each have their own list (situations to "Anzeige 1" ... 6): a card per row too, named "Question 1" ...
  const rowTargets = model ? null : rowsMatch(item);
  const targets = model?.targets ?? rowTargets;
  if (!targets || item.content.kind !== "MATCHING") return null;
  const rows = item.content.left;
  const matches = answer?.matches ?? {};
  const current = currentRow(
    rows.map((r) => r.id),
    matches,
    ui.openRow,
  );
  const cards = matchRowCards({ rows, layout: model?.layout ?? "rows", targets, matches, current });
  return (
    <CardRowFrame currentKey={current ?? ""} mark={mark} lead={lead}>
      {cards.map((c, i) => {
        const name = c.label ?? (model ? s("situationCard", { n: c.number }) : rowName ? rowName(i) : e("question", { n: c.number }));
        const status = c.preview ? c.preview : s("cardEmpty");
        const label = [name, playing ? nv("statusPlaying") : null, status].filter(Boolean).join(", ");
        return (
          <li key={c.rowId} className={ROW_SLOT}>
            <button
              type="button"
              aria-label={label}
              title={label}
              aria-current={c.current ? "step" : undefined}
              disabled={disabled}
              onClick={() => {
                ui.setOpenRow(c.rowId);
                onPick?.(c.rowId);
              }}
              data-card-state={c.preview ? "COMPLETE" : "EMPTY"}
              data-match-card={c.rowId}
              data-playing={playing || undefined}
              className={cn(
                "relative flex w-full min-w-0 flex-col justify-center border text-start leading-[1.25] text-ex-ink shadow-[0_1px_3px_#1d23291f] transition-[box-shadow,transform] hover:-translate-y-px hover:border-ex-ink disabled:cursor-not-allowed",
                ROW_CARD,
                CARD_STATE[c.preview ? "COMPLETE" : "EMPTY"],
                c.current && "border-ex-ink shadow-[0_0_0_1px_var(--color-ex-ink)]",
              )}
            >
              <span className={cn("flex items-center gap-1.5 font-exam-body font-semibold", ROW_NAME)}>
                <span lang={c.label ? "de" : undefined} className="tnum truncate">
                  {name}
                </span>
                {playing ? <PlayingMark className="ms-auto" /> : null}
              </span>
              <span className={cn("flex min-w-0 items-center gap-1.5", ROW_STATUS)}>
                <StateMark done={Boolean(c.preview)} />
                <span lang={c.preview ? "de" : undefined} className="truncate">
                  {status}
                </span>
              </span>
            </button>
          </li>
        );
      })}
    </CardRowFrame>
  );
}

/** "Mark": a small outlined toggle; marked it is ink-filled with a filled bookmark. */
export function MarkToggle({ flagged, busy, onToggle, className }: MarkProps & { className?: string }) {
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
