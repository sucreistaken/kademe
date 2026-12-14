"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { Check } from "lucide-react";
import { useLocale } from "next-intl";
import { isCandidateLocale, dirOf } from "@/i18n/locale";
import { splitInstruction, splitTitle } from "@/lib/exam/prompt-instruction";
import { useT } from "@/i18n/candidate-client";
import { cn } from "@/lib/cn";
import { activeGap, clickedFor, clozeKeyApplies, clozeParts, focusTarget, gapOrder, gapPosition, nextAfterPick, optionOfKey, tabStop, type ClickedGap } from "./cloze-model";
import { PAPER } from "./exam-look";
import { GAP_WORD, GAP_WORD_IDLE, GAP_WORD_ON, GapPopover, gapPill } from "./GapPopover";
import { Instruction } from "./item-parts";
import type { ItemProps } from "./ItemView";

/**
 * Multiple-choice cloze (2026-12-14 look): the German text as one white letter card with numbered gaps, yellow while
 * empty and blue with their word. The open gap's words (four in the bank's texts, three in a course test's a/b/c gaps)
 * open in a small dark panel floating over the text under it (GapPopover). A pick fills the gap and opens the next empty one; a filled gap
 * opens again when clicked; clicking the open gap, Escape or a click elsewhere closes the panel. The first empty gap is
 * open when the text appears (the tutorial starts there). The number keys 1 to 3 or 4 pick while a panel is open.
 */
export function ClozeItem({ item, answer, onChange, disabled }: ItemProps) {
  const t = useT("exam");
  const ti = useT("examItems");
  // The text below is German (left to right), so the interface texts inside it say their own language and direction.
  const uiLocale = useLocale();
  const ui = isCandidateLocale(uiLocale) ? { lang: uiLocale, dir: dirOf(uiLocale) } : {};
  const root = useRef<HTMLDivElement | null>(null);
  const card = useRef<HTMLDivElement | null>(null);
  const headingId = useId();
  const panelId = useId();
  const heading = useRef<HTMLHeadingElement | null>(null);
  // The gap the student clicked (on this question only); without one the first empty gap is open.
  const [clickedAt, setClicked] = useState<ClickedGap>(null);
  const clicked = clickedFor(clickedAt, item.sequence);
  // The panel was closed (Escape, a click elsewhere, the open gap clicked again), on this question.
  const [shutOn, setShutOn] = useState<number | null>(null);
  const shut = shutOn === item.sequence;
  // Bumped by a pick or a gap click: focus then moves to the panel heading of the gap that is now open.
  const [focusTick, setFocusTick] = useState(0);
  const openGapNow = (gapId: string) => {
    setClicked({ sequence: item.sequence, gapId });
    setShutOn(null);
    setFocusTick((n) => n + 1);
  };

  const content = item.content.kind === "GAP" ? item.content : null;
  const gaps = new Map((content?.gaps ?? []).map((g) => [g.id, g]));
  const { instruction, content: lead } = splitInstruction(item.prompt, "stem");
  // The German title heads the text; it is not its first line.
  const { title, text: passage } = splitTitle(lead);
  const parts = clozeParts(passage);
  const order = gapOrder(parts, new Set(gaps.keys()));
  const open = activeGap(order, answer.gaps, clicked);
  const openGap = open ? gaps.get(open) : undefined;
  const options = openGap?.choices ?? [];
  const shown = !!openGap && !shut;

  const closePanel = () => setShutOn(item.sequence);
  const pickOption = (index: number) => {
    if (disabled || !open || index >= options.length) return;
    const next = { ...(answer.gaps ?? {}), [open]: options[index] };
    onChange({ gaps: next });
    const after = nextAfterPick(order, next, open);
    // The last empty gap filled: the panel closes and the focus stays on that gap.
    if (after === open && order.every((id) => !!next[id]?.trim())) {
      closePanel();
      root.current?.querySelector<HTMLElement>(`[data-cloze-gap="${open}"]`)?.focus({ preventScroll: true });
      return;
    }
    openGapNow(after);
  };
  const clickGap = (gapId: string) => {
    if (gapId === open && shown) {
      closePanel();
      return;
    }
    openGapNow(gapId);
  };

  useEffect(() => {
    if (focusTick > 0) heading.current?.focus({ preventScroll: true });
  }, [focusTick]);

  // A click outside the panel and the gaps closes the panel.
  useEffect(() => {
    if (!shown) return;
    const onDown = (e: PointerEvent) => {
      const el = e.target instanceof Element ? e.target : null;
      if (!el || el.closest("[data-gap-pop], [data-cloze-gap]")) return;
      setShutOn(item.sequence);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [shown, item.sequence]);

  // The number keys pick for the open gap. A warning covering the page, a dialog, a modifier key or a button elsewhere is left alone.
  // The listener is bound once, so the pick and the open gap's word count (3 or 4) are read from here on every key.
  const latest = useRef({ pick: pickOption, count: options.length, shown });
  useEffect(() => {
    latest.current = { pick: pickOption, count: options.length, shown };
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || e.defaultPrevented) return;
      if (!latest.current.shown) return;
      const el = e.target instanceof HTMLElement ? e.target : null;
      // Typing in a field, or a dialog (finish, leave) asking something on top of the exam.
      if (el?.closest('input, textarea, select, [contenteditable], [role="dialog"], [role="alertdialog"]')) return;
      if (root.current?.closest("[inert]")) return;
      // A pick moves focus to the panel, which must not pull it off the bottom bar or any other control outside this item.
      const insideItem = !!el && !!root.current?.contains(el);
      const onOutsideControl = !!el && !insideItem && !!el.matches('button, a[href], summary, [role="button"], [role="radio"], [role="checkbox"], [role="tab"], [role="link"], [role="switch"], [role="menuitem"]');
      if (!clozeKeyApplies({ insideItem, onOutsideControl })) return;
      const index = optionOfKey(e.key, latest.current.count);
      if (index === null) return;
      e.preventDefault();
      latest.current.pick(index);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (!content) return null;
  const number = (id: string) => order.indexOf(id) + 1;
  const label = (id: string) => ti("gapLabel", { n: number(id) });
  const chosen = open ? (answer.gaps?.[open] ?? "") : "";
  const place = gapPosition(order, open);
  const stop = tabStop(options, chosen);
  // Arrows move focus between the words and never pick; Enter, Space, a click or a number key pick.
  const moveFocus = (e: ReactKeyboardEvent<HTMLButtonElement>, at: number) => {
    const to = focusTarget(e.key, at, options.length);
    if (to === null) return;
    e.preventDefault();
    e.currentTarget.closest('[role="radiogroup"]')?.querySelectorAll<HTMLButtonElement>('[role="radio"]')[to]?.focus();
  };
  const widest = (id: string) => Math.max(3, ...(gaps.get(id)?.choices ?? []).map((c) => c.length)) + 3;

  // Escape closes the open panel and gives the focus back to its gap.
  const onKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "Escape" || !shown || !open) return;
    e.preventDefault();
    closePanel();
    root.current?.querySelector<HTMLElement>(`[data-cloze-gap="${open}"]`)?.focus({ preventScroll: true });
  };

  return (
    <div ref={root} onKeyDown={onKeyDown}>
      {instruction ? (
        <div lang="de" className="mb-4 w-full max-w-[90ch]">
          <Instruction text={instruction} />
        </div>
      ) : null}
      <p {...ui} className="mb-2 text-[14px] text-ex-soft">
        {t("gapCue")}
      </p>
      <div ref={card} lang="de" className={cn(PAPER, "relative w-full rounded-[28px_28px_0_28px] px-6 py-6 sm:px-14")} data-role="cloze-letter">
        {title ? <h3 className="mb-3 font-exam-head text-[1.35em] font-semibold leading-[1.3] text-ex-ink">{title}</h3> : null}
        <p className="whitespace-pre-line text-[1.2em] leading-[2.1] text-ex-ink">
          {parts.map((part, i) => {
            if ("text" in part) return <span key={i}>{part.text}</span>;
            const gap = gaps.get(part.gapId);
            if (!gap) return <span key={i}>____</span>;
            const value = answer.gaps?.[gap.id] ?? "";
            const isOpen = gap.id === open && shown;
            return (
              <button
                key={i}
                type="button"
                disabled={disabled}
                aria-label={`${label(gap.id)}: ${value || ti("gapEmpty")}`}
                aria-pressed={isOpen}
                aria-controls={panelId}
                data-cloze-gap={gap.id}
                onClick={() => clickGap(gap.id)}
                // Wide enough for the longest of its words, so a pick never moves the text.
                style={{ minWidth: `${widest(gap.id)}ch` }}
                className={gapPill(!!value, isOpen)}
              >
                {value ? (
                  <>
                    <span aria-hidden className="tnum text-[0.75em] font-normal text-ex-soft">
                      {number(gap.id)}
                    </span>
                    <span lang="de">{value}</span>
                  </>
                ) : (
                  <span className="tnum text-[0.8em] text-ex-soft">{number(gap.id)}</span>
                )}
              </button>
            );
          })}
        </p>
        {shown && open ? (
          <GapPopover card={card} gap={`[data-cloze-gap="${open}"]`} id={panelId}>
            <h3 {...ui} ref={heading} id={headingId} tabIndex={-1} className="tnum mb-2 px-1 text-[13px] font-semibold uppercase tracking-[0.04em] text-[#d5d9dc] outline-none">
              {label(open)}
            </h3>
            {/* Said politely whenever another gap opens: where we are and, for a filled gap, its word. */}
            <p {...ui} role="status" className="sr-only">
              {ti("gapOf", { n: place.n, total: place.total })}
              {chosen ? `, ${ti("clozeChosen", { word: chosen })}` : ""}
            </p>
            <div role="radiogroup" aria-labelledby={headingId} lang="de" className="flex flex-wrap gap-2">
              {options.map((word, i) => {
                const on = word === chosen;
                return (
                  <button
                    key={i}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    data-demo-option={word}
                    disabled={disabled}
                    tabIndex={i === stop ? 0 : -1}
                    onKeyDown={(e) => moveFocus(e, i)}
                    onClick={() => pickOption(i)}
                    className={cn(GAP_WORD, on ? GAP_WORD_ON : GAP_WORD_IDLE)}
                  >
                    <span aria-hidden className="tnum text-[13px] font-normal text-ex-soft">
                      {i + 1}
                    </span>
                    <span lang="de">{word}</span>
                    {on ? <Check aria-hidden className="size-4 shrink-0" strokeWidth={3} /> : null}
                  </button>
                );
              })}
            </div>
          </GapPopover>
        ) : null}
      </div>
      <p {...ui} className="mt-3 w-full text-center text-[15px] text-ex-soft">
        {t("clozeKeys", { max: options.length })}
      </p>
    </div>
  );
}
