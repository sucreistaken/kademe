"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { Check } from "lucide-react";
import { useLocale } from "next-intl";
import { isCandidateLocale, dirOf } from "@/i18n/locale";
import { splitInstruction, splitTitle } from "@/lib/exam/prompt-instruction";
import { ownInstruction } from "./part-instruction";
import { inlineExamplesAsText } from "./instruction-line";
import { useT } from "@/i18n/candidate-client";
import { cn } from "@/lib/cn";
import { activeGap, clickedFor, clozeKeyApplies, clozeParts, focusTarget, gapOrder, gapPosition, optionOfKey, pickForGap, scrollToShow, tabStop, type ClickedGap, withoutGap } from "./cloze-model";
import { GapClearWrap } from "./GapChoices";
import { CURRENT_RING, OPTION_DONE, OPTION_IDLE, PAPER, gapPill, slotTone } from "./exam-look";
import { Instruction } from "./item-parts";
import type { ItemProps } from "./ItemView";

/**
 * Multiple-choice cloze as a letter and its answer sheet (user 2026-12-14: "with a dropdown the student does not
 * understand what to do"). Colour rule (user 2026-12-14): the letter and the sheet are white, only the small answer
 * things carry the state.
 *
 * Start side: the German text as one white letter card, its gaps numbered pills in the text (yellow while empty, blue
 * with their word). End side: a white answer sheet with one short line on top ("Choose the right word for each gap")
 * and EVERY gap as a row: its number in a small badge (yellow while empty, blue once answered) and its three or four
 * words as buttons, always in view (white, an ink rim on hover; the picked one blue with a check). One row is current
 * (2px ink ring): a click on a word picks it for that word's row, and the next EMPTY row becomes current, flashes and is
 * scrolled into view (pickForGap). A click on a gap in the text makes its row current the same way. The number keys 1 to
 * 3 or 4 pick for the current row; arrows move between the words of a row (radio group "Gap N"). The keyboard hint is a
 * small line at the foot of the sheet.
 *
 * From 1000px (the reading page's READING_WIDE_MIN) the two stand side by side; below it the letter is on top and the
 * sheet under it. Each scrolls inside itself when its parent gives the cloze a height (ClozePage); without one (the
 * tutorial's stage) both are as tall as their content.
 */
export function ClozeItem({ item, answer, onChange, disabled }: ItemProps) {
  const t = useT("exam");
  const ti = useT("examItems");
  // The text below is German (left to right), so the interface texts inside it say their own language and direction.
  const uiLocale = useLocale();
  const ui = isCandidateLocale(uiLocale) ? { lang: uiLocale, dir: dirOf(uiLocale) } : {};
  const root = useRef<HTMLDivElement | null>(null);
  const sheet = useRef<HTMLOListElement | null>(null);
  const baseId = useId();
  // The row the student made current (on this question only); without one the first empty gap is current.
  const [clickedAt, setClicked] = useState<ClickedGap>(null);
  const clicked = clickedFor(clickedAt, item.sequence);
  // The row that just became current: it flashes and is scrolled into view; `n` restarts the flash. `focus` moves the
  // focus to its words (a pick or a gap click; never a mere focus move between rows).
  const [flash, setFlash] = useState<{ gapId: string; n: number; focus: boolean } | null>(null);

  const content = item.content.kind === "GAP" ? item.content : null;
  const gaps = new Map((content?.gaps ?? []).map((g) => [g.id, g]));
  const split = splitInstruction(item.prompt, "stem");
  // The worked example gap ("[Beispiel: wollen]") reads as its word: no example on a question screen (owner 2026-12-15).
  const lead = inlineExamplesAsText(split.content);
  const instruction = ownInstruction(item, split.instruction);
  // The German title heads the text; it is not its first line.
  const { title, text: passage } = splitTitle(lead);
  const parts = clozeParts(passage);
  const order = gapOrder(parts, new Set(gaps.keys()));
  const current = activeGap(order, answer.gaps, clicked);
  const currentWords = (current ? gaps.get(current)?.choices : undefined) ?? [];
  const rowId = (gapId: string) => `${baseId}-row-${gapId}`;

  const makeCurrent = (gapId: string, focus: boolean) => {
    setClicked({ sequence: item.sequence, gapId });
    setFlash((f) => ({ gapId, n: (f?.n ?? 0) + 1, focus }));
  };
  /** A pick of word `index` for gap `gapId`; the next empty row becomes current. */
  const pick = (gapId: string, index: number) => {
    const words = gaps.get(gapId)?.choices ?? [];
    if (disabled || index >= words.length) return;
    const after = pickForGap(order, answer.gaps, gapId, words[index]);
    onChange({ gaps: after.gaps });
    if (after.next !== null) {
      // The focus follows only when it was on the sheet or in the text (a keyboard user goes on with the next row).
      const focusInside = typeof document !== "undefined" && !!root.current?.contains(document.activeElement);
      makeCurrent(after.next, focusInside);
    } else setClicked({ sequence: item.sequence, gapId });
  };

  useEffect(() => {
    if (!flash) return;
    const box = sheet.current;
    const row = box?.querySelector<HTMLElement>(`[data-cloze-row="${flash.gapId}"]`);
    if (box && row) {
      // Scroll only the sheet (never the page) so the current row is in view.
      const top = scrollToShow({ top: row.offsetTop, height: row.offsetHeight }, { scrollTop: box.scrollTop, height: box.clientHeight });
      const reduce = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (top !== null && box.scrollHeight > box.clientHeight) box.scrollTo({ top, behavior: reduce ? "auto" : "smooth" });
      if (flash.focus) row.querySelector<HTMLElement>('[role="radio"][tabindex="0"]')?.focus({ preventScroll: true });
    }
    const id = window.setTimeout(() => setFlash(null), 600);
    return () => window.clearTimeout(id);
  }, [flash]);

  // The number keys pick for the current row. A warning covering the page, a dialog, a modifier key or a button elsewhere is left alone.
  // The listener is bound once, so the pick and the current row's word count (3 or 4) are read from here on every key.
  const latest = useRef<{ pick: (index: number) => void; count: number }>({ pick: () => {}, count: 0 });
  useEffect(() => {
    latest.current = { pick: (index: number) => { if (current) pick(current, index); }, count: currentWords.length };
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || e.defaultPrevented) return;
      const el = e.target instanceof HTMLElement ? e.target : null;
      // Typing in a field, or a dialog (finish, leave) asking something on top of the exam.
      if (el?.closest('input, textarea, select, [contenteditable], [role="dialog"], [role="alertdialog"]')) return;
      if (root.current?.closest("[inert]")) return;
      // A button outside this item (the bottom bar, Mark, the strip) keeps its own key presses.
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
  const place = gapPosition(order, current);
  const chosenNow = current ? (answer.gaps?.[current] ?? "") : "";
  // Arrows move focus between the words of a row and never pick; Enter, Space, a click or a number key pick.
  const moveFocus = (e: ReactKeyboardEvent<HTMLButtonElement>, at: number, count: number) => {
    const to = focusTarget(e.key, at, count);
    if (to === null) return;
    e.preventDefault();
    e.currentTarget.closest('[role="radiogroup"]')?.querySelectorAll<HTMLButtonElement>('[role="radio"]')[to]?.focus();
  };
  const widest = (id: string) => Math.max(3, ...(gaps.get(id)?.choices ?? []).map((c) => c.length)) + 3;

  return (
    <div ref={root} className="flex min-h-0 flex-1 flex-col" data-role="cloze">
      {instruction ? (
        <div lang="de" className="mb-3 w-full max-w-[90ch] flex-none">
          <Instruction text={instruction} />
        </div>
      ) : null}
      <div
        className={cn(
          // The window's whole width (user 2026-12-15: on a big screen the side margins were wasted room).
          "grid w-full min-h-0 flex-1 gap-3",
          "grid-cols-1 grid-rows-[minmax(0,1fr)_minmax(0,1fr)]",
          "min-[1000px]:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] min-[1000px]:grid-rows-[minmax(0,1fr)] min-[1000px]:gap-6",
        )}
      >
        {/* The letter: scrolls inside itself when the page gives the cloze a height. */}
        <div className="reading-scroll min-h-0 overflow-y-auto p-[3px]" data-role="cloze-text-scroll">
          <div lang="de" className={cn(PAPER, "w-full rounded-[28px_28px_0_28px] px-6 py-6 sm:px-10")} data-role="cloze-letter">
            {title ? <h3 className="mb-3 font-exam-head text-[1.35em] font-semibold leading-[1.3] text-ex-ink">{title}</h3> : null}
            <p className="whitespace-pre-line text-[1.2em] leading-[2.1] text-ex-ink">
              {parts.map((part, i) => {
                if ("text" in part) return <span key={i}>{part.text}</span>;
                const gap = gaps.get(part.gapId);
                if (!gap) return <span key={i}>____</span>;
                const value = answer.gaps?.[gap.id] ?? "";
                const isCurrent = gap.id === current;
                return (
                  <GapClearWrap key={i} filled={!!value} disabled={disabled} label={`${label(gap.id)}: ${ti("matchClear")}`} onClear={() => onChange({ gaps: withoutGap(answer.gaps, gap.id) })}>
                  <button
                    type="button"
                    disabled={disabled}
                    aria-label={`${label(gap.id)}: ${value || ti("gapEmpty")}`}
                    aria-current={isCurrent ? "true" : undefined}
                    aria-controls={rowId(gap.id)}
                    data-cloze-gap={gap.id}
                    onClick={() => makeCurrent(gap.id, true)}
                    // Wide enough for the longest of its words, so a pick never moves the text.
                    style={{ minWidth: `${widest(gap.id)}ch` }}
                    className={gapPill(!!value, isCurrent)}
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
                  </GapClearWrap>
                );
              })}
            </p>
          </div>
        </div>

        {/* The answer sheet: every gap as a row with its words in view. */}
        <section {...ui} className={cn(PAPER, "flex min-h-0 flex-col px-4 pb-2 pt-3")} data-role="cloze-sheet" data-wave-box="">
          <p className="mb-2 flex-none font-exam-head text-[16px] font-semibold text-ex-ink" data-role="cloze-sheet-cue">
            {t("clozeSheetCue")}
          </p>
          {/* Said politely whenever another row becomes current: where we are and, for a filled gap, its word. */}
          <p role="status" className="sr-only">
            {ti("gapOf", { n: place.n, total: place.total })}
            {chosenNow ? `, ${ti("clozeChosen", { word: chosenNow })}` : ""}
          </p>
          <ol ref={sheet} className="reading-scroll relative -mx-1 flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto p-1" data-role="cloze-rows">
            {order.map((gapId) => {
              const words = gaps.get(gapId)?.choices ?? [];
              const chosen = answer.gaps?.[gapId] ?? "";
              const filled = !!chosen.trim();
              const isCurrent = gapId === current;
              const stop = tabStop(words, chosen);
              const labelId = `${rowId(gapId)}-label`;
              return (
                <li
                  key={gapId}
                  id={rowId(gapId)}
                  data-cloze-row={gapId}
                  aria-current={isCurrent ? "step" : undefined}
                  onClick={(e) => {
                    // A click on the row itself (its number) makes it current; a word button picks instead.
                    if (!(e.target instanceof Element && e.target.closest("button"))) makeCurrent(gapId, false);
                  }}
                  className={cn(
                    "flex flex-none items-start gap-3 rounded-[12px] px-2 py-1.5",
                    isCurrent && CURRENT_RING,
                    flash?.gapId === gapId && "motion-safe:animate-[ads-row-flash_600ms_ease-out]",
                  )}
                >
                  <span
                    id={labelId}
                    className={cn("tnum mt-[5px] flex size-8 shrink-0 items-center justify-center rounded-full border font-exam-head text-[15px] font-semibold text-ex-ink", slotTone(filled))}
                    data-state={filled ? "DONE" : "EMPTY"}
                  >
                    <span className="sr-only">{label(gapId)}</span>
                    <span aria-hidden>{number(gapId)}</span>
                  </span>
                  <div
                    role="radiogroup"
                    aria-labelledby={labelId}
                    lang="de"
                    className="flex min-w-0 flex-1 flex-wrap gap-1.5"
                    onFocus={() => {
                      // Tabbing into another row makes it current, so the number keys pick there.
                      if (!isCurrent) setClicked({ sequence: item.sequence, gapId });
                    }}
                  >
                    {words.map((word, i) => {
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
                          onKeyDown={(e) => moveFocus(e, i, words.length)}
                          onClick={() => pick(gapId, i)}
                          className={cn(
                            "inline-flex min-h-[42px] min-w-0 flex-[1_1_7rem] items-center gap-2 rounded-[12px] border px-3 py-1 text-start text-[1.05em] leading-[1.25] transition-[border-color,box-shadow,transform] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ex-teal disabled:cursor-not-allowed",
                            on ? OPTION_DONE : OPTION_IDLE,
                          )}
                        >
                          {/* The key that picks it, shown on the current row only (kept in place on the others, so nothing moves). */}
                          <span aria-hidden className={cn("tnum text-[13px] font-normal text-ex-soft", !isCurrent && "invisible")}>
                            {i + 1}
                          </span>
                          <span lang="de" className="min-w-0 flex-1 break-words">
                            {word}
                          </span>
                          {on ? <Check aria-hidden className="size-4 shrink-0" strokeWidth={3} /> : null}
                        </button>
                      );
                    })}
                  </div>
                </li>
              );
            })}
          </ol>
          <p className="mt-1.5 flex-none border-t border-ex-line pt-1.5 text-[13px] text-ex-soft" data-role="cloze-keys">
            {t("clozeKeys", { max: currentWords.length || 4 })}
          </p>
        </section>
      </div>
    </div>
  );
}
