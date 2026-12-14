"use client";

import { useEffect, useRef, useState, type Ref } from "react";
import { CircleHelp, Bookmark } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { progressState } from "@/components/candidate/exam/answer-progress";
import { edgeFadeMask, overflowEdges } from "@/components/candidate/exam/exam-bar";
import type { NavEntry } from "@/lib/exam/navigation";
import { teilPartLabelOf } from "@/lib/exam/safe";
import { partStarts } from "./teil-screens";
import { ItemCardButton } from "./ItemCards";
import { GO, PILL, SEC } from "./ExamBottomBar";
import { partNumber, type ItemCard } from "./exam-shell";
import { useScreenLang } from "./exam-language";
import { useT } from "@/i18n/candidate-client";
import { cn } from "@/lib/cn";

/**
 * The parts of a navigable (fixed-form) section that are not the question:
 * the progress strip in the bottom bar, the review step and the confirmation
 * before a step that cannot be undone. The cells say what the student filled
 * in and what they marked, never whether an answer is right.
 */

function MarkBadge({ className }: { className?: string }) {
  return (
    <span aria-hidden className={cn("grid size-4 place-items-center rounded-full bg-ex-ink", className)}>
      <Bookmark className="size-2.5 fill-white text-white" strokeWidth={2} />
    </span>
  );
}

/** The redesign's answer-state colours (2026-12-14): answered blue, partly filled white with the blue edge, empty yellow. */
const CELL = {
  COMPLETE: "border-ex-done-line bg-ex-done text-ex-ink",
  PARTIAL: "border-ex-done-line bg-white text-ex-ink",
  EMPTY: "border-ex-empty-line bg-ex-empty text-ex-ink hover:border-ex-ink",
} as const;

/** What the cell colours and the mark mean; the list the "?" popover and the wide strip both show. */
function Legend({ className, hidden = false }: { className?: string; hidden?: boolean }) {
  const n = useT("examNav");
  return (
    <ul aria-hidden={hidden || undefined} className={cn("flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px] text-muted", className)}>
      <li className="flex items-center gap-1.5">
        <span className={cn("size-3 rounded-[3px] border", CELL.COMPLETE)} />
        {n("legendComplete")}
      </li>
      <li className="flex items-center gap-1.5">
        <span className={cn("size-3 rounded-[3px] border", CELL.PARTIAL)} />
        {n("legendPartial")}
      </li>
      <li className="flex items-center gap-1.5">
        <span className={cn("size-3 rounded-[3px] border", CELL.EMPTY)} />
        {n("legendEmpty")}
      </li>
      <li className="flex items-center gap-1.5">
        <MarkBadge className="size-3.5" />
        {n("legendFlagged")}
      </li>
    </ul>
  );
}

export function NavStrip({
  entries,
  current,
  disabled,
  onJump,
  onReview,
  compact = false,
}: {
  entries: NavEntry[];
  /** The item on screen (every question of a recording's page); null on the review step. */
  current: number | readonly number[] | null;
  disabled: boolean;
  onJump: (sequence: number) => void;
  /** Shown as a link next to the strip (not in the compact bar: the bar's own button goes to the review step). */
  onReview: (() => void) | null;
  /**
   * In the one-row question bar: smaller cells on one line that scrolls sideways
   * when it is too long, the legend behind a "?" button, no review link. The
   * strip never wraps, so the bar keeps its height.
   */
  compact?: boolean;
}) {
  const n = useT("examNav");
  const ui = useScreenLang();
  const status = { COMPLETE: n("statusComplete"), PARTIAL: n("statusPartial"), EMPTY: n("statusEmpty") };
  const list = useRef<HTMLOListElement>(null);
  const currentKey = Array.isArray(current) ? current.join(",") : String(current);
  const [edges, setEdges] = useState({ left: false, right: false });
  // Keep the cell on screen in view when the strip scrolls (moves the strip only, never the page).
  // The margin clears the 20px edge fade.
  useEffect(() => {
    if (!compact) return;
    const strip = list.current?.parentElement;
    const cell = list.current?.querySelector<HTMLElement>('[aria-current="step"]');
    if (!strip || !cell) return;
    const stripBox = strip.getBoundingClientRect();
    const cellBox = cell.getBoundingClientRect();
    if (cellBox.left < stripBox.left + 24) strip.scrollLeft += cellBox.left - stripBox.left - 24;
    else if (cellBox.right > stripBox.right - 24) strip.scrollLeft += cellBox.right - stripBox.right + 24;
  }, [compact, currentKey]);
  // Fade the edge that still hides cells; follows scrolling and resizing.
  useEffect(() => {
    if (!compact) return;
    const strip = list.current?.parentElement;
    if (!strip) return;
    const measure = () => {
      const next = overflowEdges(strip, getComputedStyle(strip).direction === "rtl");
      setEdges((prev) => (prev.left === next.left && prev.right === next.right ? prev : next));
    };
    measure();
    strip.addEventListener("scroll", measure, { passive: true });
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    observer?.observe(strip);
    if (list.current) observer?.observe(list.current);
    return () => {
      strip.removeEventListener("scroll", measure);
      observer?.disconnect();
    };
  }, [compact, entries.length]);
  // A Teil exam's entries name their part: a thin divider opens each part after the first, and the first cell of
  // every part says the part's name to a screen reader ("Lesen 2, Question 6, ..."). Nothing changes without parts.
  const starts = partStarts(entries);
  const cells = entries.flatMap((e, i) => {
    const state = progressState(e);
    const here = Array.isArray(current) ? current.includes(e.sequence) : e.sequence === current;
    const part = e.part;
    const opensPart = !!part && (i === 0 || starts.has(e.sequence));
    const label = [opensPart ? teilPartLabelOf(part) : null, n("cell", { n: partNumber(entries, e.sequence) }), status[state], e.flagged ? n("statusFlagged") : null]
      .filter(Boolean)
      .join(", ");
    const divider = starts.has(e.sequence) ? (
      <li key={`part-${e.sequence}`} aria-hidden data-role="part-divider" className="mx-1 w-0.5 shrink-0 self-stretch rounded-full bg-line-strong" />
    ) : null;
    return [
      divider,
      <li key={e.sequence} className="shrink-0">
        <button
          type="button"
          aria-label={label}
          title={label}
          aria-current={here ? "step" : undefined}
          disabled={disabled}
          onClick={() => (here && !Array.isArray(current) ? undefined : onJump(e.sequence))}
          className={cn(
            "tnum relative grid place-items-center rounded-[8px] border text-[13px] font-semibold transition-colors disabled:cursor-not-allowed",
            compact ? "size-7" : "size-8",
            CELL[state],
            here && "ring-2 ring-ex-ink ring-offset-1 ring-offset-white",
          )}
        >
          {partNumber(entries, e.sequence)}
          {e.flagged ? <MarkBadge className="absolute -end-1.5 -top-1.5" /> : null}
        </button>
      </li>,
    ];
  });
  if (compact) {
    return (
      <div className="flex min-w-0 items-center gap-2">
        <nav
          aria-label={n("stripLabel")}
          style={edgeFadeMask(edges)}
          className="min-w-0 overflow-x-auto px-2 py-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          <ol ref={list} className="flex flex-nowrap gap-1">
            {cells}
          </ol>
        </nav>
        <Popover>
          <PopoverTrigger asChild>
            <button
              type="button"
              aria-label={n("legendButton")}
              title={n("legendButton")}
              className="grid size-9 shrink-0 place-items-center rounded-full text-muted transition-colors hover:bg-subtle hover:text-ink"
            >
              <CircleHelp className="size-5" strokeWidth={1.75} aria-hidden />
            </button>
          </PopoverTrigger>
          <PopoverContent {...ui} side="top" align="end" sideOffset={14} className="w-auto max-w-[min(92vw,420px)] p-4">
            <Legend className="flex gap-y-2 text-[14px] text-ink" />
          </PopoverContent>
        </Popover>
      </div>
    );
  }
  return (
    <nav aria-label={n("stripLabel")} className="flex flex-wrap items-center gap-x-5 gap-y-2">
      <ol className="flex flex-wrap gap-1.5">{cells}</ol>
      <Legend hidden className="flex" />
      {onReview ? (
        <button
          type="button"
          disabled={disabled}
          onClick={onReview}
          className="min-h-11 whitespace-nowrap text-[15px] font-medium text-ink underline decoration-underline underline-offset-4 hover:decoration-ink disabled:cursor-not-allowed disabled:text-muted"
        >
          {n("reviewAndFinish")}
        </button>
      ) : null}
    </nav>
  );
}

/** Counts the review step and the finish confirmation both show. */
export function reviewCounts(entries: NavEntry[]) {
  const states = entries.map((e) => progressState(e));
  return {
    total: entries.length,
    answered: states.filter((s) => s !== "EMPTY").length,
    empty: states.filter((s) => s === "EMPTY").length,
    partial: states.filter((s) => s === "PARTIAL").length,
    flagged: entries.filter((e) => e.flagged).length,
  };
}

/**
 * The review step of a navigable section in the redesign (2026-12-14): every question as a card, grouped by Teil,
 * answered blue, empty yellow, partly filled white with the blue edge, a marked one with its bookmark; a click goes
 * back to that question. Then the note that finishing cannot be undone. Never right or wrong.
 */
export function ReviewScreen({
  entries,
  disabled,
  onJump,
  headingRef,
  parts,
  previewOf,
}: {
  entries: NavEntry[];
  disabled: boolean;
  onJump: (sequence: number) => void;
  headingRef: Ref<HTMLHeadingElement>;
  /** The section's Teile and their labels ("Lesen 1"), when it has them. */
  parts?: ReadonlyArray<{ id: string; label: string }>;
  /** The chosen answer of a question, when it is one short thing and known on this screen. */
  previewOf?: (sequence: number) => string | null;
}) {
  const n = useT("examNav");
  const s = useT("examShell");
  const counts = reviewCounts(entries);
  const groups: Array<{ key: string; label: string | null; entries: NavEntry[] }> = [];
  for (const e of entries) {
    const key = e.part ?? "";
    let g = groups.find((x) => x.key === key);
    if (!g) {
      g = { key, label: e.part ? (parts?.find((p) => p.id === e.part)?.label ?? teilPartLabelOf(e.part)) : null, entries: [] };
      groups.push(g);
    }
    g.entries.push(e);
  }
  const card = (e: NavEntry): ItemCard => {
    const state = progressState(e);
    return {
      sequence: e.sequence,
      number: partNumber(entries, e.sequence),
      state,
      progress: { filled: e.filled, total: e.total },
      preview: state === "EMPTY" ? null : (previewOf?.(e.sequence) ?? null),
      flagged: e.flagged,
      current: false,
    };
  };
  return (
    <div className="w-full px-4 sm:px-6 min-[1600px]:px-8 pb-10 pt-8">
      <div className="rounded-[20px] bg-white px-6 py-6 shadow-[0_1px_3px_#1d23291f] sm:px-8">
        <h1 ref={headingRef} tabIndex={-1} className="font-exam-head text-[1.6em] font-semibold text-ex-ink outline-none">
          {n("reviewTitle")}
        </h1>
        <p className="tnum mt-2 text-[17px] leading-[1.5] text-ex-ink">{n("reviewLead", { answered: counts.answered, total: counts.total })}</p>
        <p className="mt-1 text-[15px] text-ex-soft">{s("reviewPartsLead")}</p>
        {groups.map((g) => (
          <section key={g.key} className="mt-6" data-review-part={g.key || undefined}>
            {g.label ? (
              <h2 lang="de" className="mb-2.5 font-exam-head text-[17px] font-semibold text-ex-ink">
                {g.label}
              </h2>
            ) : null}
            <ul className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-2.5">
              {g.entries.map((e) => (
                <li key={e.sequence}>
                  <ItemCardButton card={card(e)} disabled={disabled} onJump={onJump} className="w-full" />
                </li>
              ))}
            </ul>
          </section>
        ))}
        {counts.empty + counts.partial + counts.flagged === 0 ? <p className="mt-6 text-[15px] text-ex-ink">{n("reviewAllDone")}</p> : null}
      </div>
      <p className="mt-5 rounded-[14px] border border-ex-empty-line bg-ex-empty px-5 py-3 text-[15px] leading-[1.55] text-ex-ink">{n("reviewNote")}</p>
    </div>
  );
}

/** The bottom bar's pills (ExamBottomBar): the outlined ink one for the safe choice, the yellow one with ink text to go on. */
const EXAM_SECONDARY = cn(PILL, SEC);
const EXAM_PRIMARY = cn(PILL, GO);

/** A step that cannot be undone asks once, in words, with the safe choice first. */
export function ConfirmDialog({
  open,
  title,
  body,
  confirmLabel,
  cancelLabel,
  busy,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  body: string;
  confirmLabel: string;
  /** Says where the safe choice leads ("Back to the exam"); the plain "Cancel" when omitted. */
  cancelLabel?: string;
  busy: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const n = useT("examNav");
  const ui = useScreenLang();
  return (
    <Dialog open={open} onOpenChange={(next) => (next ? undefined : onCancel())}>
      {/* Portalled outside the exam root, so the dialog carries `.exam-theme` itself (the exam's fonts and tokens) and its
          language (German on a question screen, while <html> keeps the student's). */}
      <DialogContent {...ui} showCloseButton={false} className="exam-theme gap-0 rounded-[18px] border-ex-line bg-white p-6 sm:max-w-[460px]">
        <DialogTitle className="font-exam-head text-[20px] font-semibold leading-[1.3] text-ex-ink">{title}</DialogTitle>
        <DialogDescription className="mt-2 text-[15px] leading-[1.6] text-ex-ink">{body}</DialogDescription>
        <div className="mt-6 flex flex-wrap justify-end gap-3">
          <button type="button" onClick={onCancel} className={EXAM_SECONDARY}>
            {cancelLabel ?? n("cancel")}
          </button>
          <button type="button" disabled={busy} onClick={onConfirm} className={EXAM_PRIMARY}>
            {confirmLabel}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
