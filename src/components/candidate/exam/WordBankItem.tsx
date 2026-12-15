"use client";

import { Fragment, useEffect, useRef, useState, type CSSProperties, type MouseEvent as ReactMouseEvent } from "react";
import { useLocale } from "next-intl";
import { isCandidateLocale, dirOf } from "@/i18n/locale";
import { splitInstruction, splitTitle } from "@/lib/exam/prompt-instruction";
import { ownInstruction } from "./part-instruction";
import { useT } from "@/i18n/candidate-client";
import { cn } from "@/lib/cn";
import { bankLetter, bankPick, poolPlacement, saysOnceRule } from "./bank-model";
import { displayWord, gapSentenceStarts, isCapitalBank } from "./bank-display";
import { activeGap, clickedFor, clozeParts, gapOrder, gapPosition, scrollToShow, type ClickedGap, withoutGap } from "./cloze-model";
import { GapClearWrap } from "./GapChoices";
import { OPTION_DONE, OPTION_IDLE, PAPER, gapPill, passageSize } from "./exam-look";
import { Instruction } from "./item-parts";
import type { ItemProps } from "./ItemView";

/** A box word another gap holds: quieter (soft text, a pale border), still clickable with the same ink rim on hover. */
const WORD_USED = "border-ex-line bg-white text-ex-soft hover:border-ex-ink hover:text-ex-ink hover:shadow-[0_0_0_1px_var(--color-ex-ink)] motion-safe:enabled:hover:-translate-y-px";

/**
 * A word bank (Sprachbausteine with one box of words, each used once) as a letter and its box (user 2026-12-14: "with
 * a dropdown the student does not understand what to do"; the floating word panel showed the box only after a click).
 * Colour rule (user 2026-12-14): the letter and the box are white, only the small answer things carry the state.
 *
 * The letter: the German text as one white card, its gaps numbered pills (yellow while empty, blue with their word),
 * the current one ringed in ink. The box ("Kasten"): always in view, one short line on top ("Click a gap, then a word
 * from the box"), "Each word once" only when the instruction does not say it, and every word as a button (with its
 * letter when the instruction names the box by letters). A free word is white with ink text; a word in a gap is quieter
 * and carries a small blue tag with that gap's number; the current gap's own word is blue.
 *
 * The first empty gap is current at the start. A click on a word fills the current gap and the next empty gap becomes
 * current (scrolled into view in the letter); a word another gap holds moves here; the current gap's own word again
 * empties it (bankPick, the rules the floating panel had). A click on a gap makes it current.
 *
 * Layout (the cloze page gives the item a height, ClozePage; without one, as in the warm-up, everything is as tall as
 * its content):
 * - text only: from 1000px the letter on the start side, the box beside it; below, the letter over the box.
 * - with a reading text (`textPane`, an advert in Sprachbausteine 2): from 1000px the text on the start side and, beside
 *   it, the box on top of the letter (compact, its words wrap in a few rows); from 1200px three columns: the advert (about a
 *   quarter, smaller type), the letter (the widest, so it fits one screen) and the box. A bank printed in capitals is shown
 *   in normal German spelling (bank-display.ts; keys and saved answers are untouched). Below 1000px: text, box, letter. Only the text and the letter scroll inside themselves.
 */
export function WordBankItem({ item, answer, onChange, disabled, textPane }: ItemProps) {
  const t = useT("exam");
  const ti = useT("examItems");
  // The text is German (left to right), so the interface texts next to it say their own language and direction.
  const uiLocale = useLocale();
  const ui = isCandidateLocale(uiLocale) ? { lang: uiLocale, dir: dirOf(uiLocale) } : {};
  const root = useRef<HTMLDivElement | null>(null);
  const letterBox = useRef<HTMLDivElement | null>(null);
  // The gap the student made current (on this question only); without one the first empty gap is current.
  const [clickedAt, setClicked] = useState<ClickedGap>(null);
  const clicked = clickedFor(clickedAt, item.sequence);

  const content = item.content.kind === "GAP" ? item.content : null;
  const pool = content?.pool ?? [];
  const known = new Set((content?.gaps ?? []).map((g) => g.id));
  const split = splitInstruction(item.prompt, "stem");
  const lead = split.content;
  const instruction = ownInstruction(item, split.instruction);
  // The German title is the text's second paragraph: it heads the text, it is not its first line.
  const { title, text: passage } = splitTitle(lead);
  const parts = clozeParts(passage);
  const order = gapOrder(parts, known);
  const current = activeGap(order, answer.gaps, clicked);

  // The current gap is brought into view inside the letter (never the page) whenever another gap becomes current.
  useEffect(() => {
    const box = letterBox.current;
    const gap = current ? box?.querySelector<HTMLElement>(`[data-gap-slot="${current}"]`) : null;
    if (!box || !gap || box.scrollHeight <= box.clientHeight) return;
    const b = box.getBoundingClientRect();
    const g = gap.getBoundingClientRect();
    const top = scrollToShow({ top: g.top - b.top + box.scrollTop, height: g.height }, { scrollTop: box.scrollTop, height: box.clientHeight }, 24);
    const reduce = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (top !== null) box.scrollTo({ top, behavior: reduce ? "auto" : "smooth" });
  }, [current]);

  if (!content?.pool) return null;
  const number = (id: string) => order.indexOf(id) + 1;
  const gapLabel = (id: string) => ti("gapLabel", { n: number(id) });
  const placement = poolPlacement(pool, order, answer.gaps);
  const holderOf = (idx: number) => order.find((id) => placement.at.get(id) === idx) ?? null;
  const texts = [item.prompt, item.part?.instruction];
  // The box's letters (a, b, c...) stay off: the student clicks the word itself and never writes a letter
  // (user ruling 2026-12-14), even when the German instruction names the box "(a-o)".
  const letters = false;
  const showOnce = !saysOnceRule(texts);
  const place = gapPosition(order, current);
  // A bank printed in capitals is shown in normal German spelling (display only: the stored words stay as they are).
  const capitals = isCapitalBank(pool);
  const startsAt = gapSentenceStarts(parts);
  const shownIn = (id: string, word: string) => displayWord(word, capitals, startsAt.get(id) ?? false);
  const currentWord = current ? shownIn(current, answer.gaps?.[current] ?? "") : "";
  // Every slot as wide as the longest word, so the width says nothing about the answer.
  const slotWidth = `${Math.max(4, ...pool.map((c) => displayWord(c, capitals).length)) + 3}ch`;
  const withText = !!textPane;

  const pick = (idx: number) => {
    if (disabled || !current) return;
    const after = bankPick(pool, order, answer.gaps, current, idx);
    onChange({ gaps: after.gaps });
    if (after.next !== null) setClicked({ sequence: item.sequence, gapId: after.next });
  };
  const clickGap = (id: string, e: ReactMouseEvent<HTMLButtonElement>) => {
    if (disabled) return;
    setClicked({ sequence: item.sequence, gapId: id });
    // A keyboard press on a gap (no pointer, detail 0) goes on to the box: the gap's own word, else the first free word.
    if (e.detail === 0) {
      const box = root.current?.querySelector<HTMLElement>('[data-role="word-pool"]');
      const own = placement.at.get(id);
      const target =
        (own !== undefined ? box?.querySelector<HTMLElement>(`[data-bank-word="${own}"]`) : null) ??
        box?.querySelector<HTMLElement>('[data-bank-free="true"]') ??
        box?.querySelector<HTMLElement>("button");
      target?.focus({ preventScroll: true });
    }
  };

  const letter = (
    <div
      ref={letterBox}
      className={cn(
        "reading-scroll min-h-0 overflow-y-auto p-[3px]",
        withText
          ? "row-start-3 min-[1000px]:col-start-2 min-[1000px]:row-start-2 min-[1200px]:row-start-1"
          : "row-start-1 min-[1000px]:col-start-1",
      )}
      data-role="bank-letter-scroll"
    >
      <div lang="de" className={cn(PAPER, "w-full rounded-[28px_28px_0_28px] px-5 py-5", withText ? "sm:px-6" : "sm:px-10")} data-role="word-bank-letter">
        {title ? <h3 className="mb-3 font-exam-head text-[1.35em] font-semibold leading-[1.3] text-ex-ink">{title}</h3> : null}
        <p className="whitespace-pre-line text-[1.12em] leading-[1.8] text-ex-ink">
          {parts.map((part, i) => {
            // A blank line between paragraphs is a small gap, not a whole empty line (owner 2026-12-15: one screen).
            if ("text" in part)
              return (
                <span key={i}>
                  {part.text.split(/\n[ \t]*\n/u).map((piece, k) => (
                    <Fragment key={k}>
                      {k > 0 ? <span aria-hidden className="block h-[0.55em]" /> : null}
                      {piece}
                    </Fragment>
                  ))}
                </span>
              );
            if (!known.has(part.gapId)) return <span key={i}>____</span>;
            const id = part.gapId;
            const value = answer.gaps?.[id] ?? "";
            const isCurrent = id === current;
            return (
              <GapClearWrap key={i} filled={!!value.trim()} disabled={disabled} label={`${gapLabel(id)}: ${ti("matchClear")}`} onClear={() => onChange({ gaps: withoutGap(answer.gaps, id) })}>
              <button
                type="button"
                disabled={disabled}
                aria-label={`${gapLabel(id)}: ${value ? shownIn(id, value) : ti("gapEmpty")}`}
                aria-current={isCurrent ? "true" : undefined}
                data-gap-slot={id}
                onClick={(e) => clickGap(id, e)}
                style={{ minWidth: slotWidth }}
                className={cn(gapPill(!!value.trim(), isCurrent), "h-[1.7em]")}
              >
                <span aria-hidden className="tnum text-[0.75em] font-normal text-ex-soft">
                  {number(id)}
                </span>
                {value ? <span lang="de">{shownIn(id, value)}</span> : null}
              </button>
              </GapClearWrap>
            );
          })}
        </p>
      </div>
    </div>
  );

  const box = (
    <section
      {...ui}
      className={cn(
        PAPER,
        "flex min-h-0 flex-col px-4 pb-3 pt-3",
        withText
          ? "row-start-2 min-[1000px]:col-start-2 min-[1000px]:row-start-1 min-[1200px]:col-start-3 min-[1200px]:self-start min-[1200px]:max-h-full"
          : "row-start-2 max-h-[38dvh] min-[1000px]:col-start-2 min-[1000px]:row-start-1 min-[1000px]:max-h-full min-[1000px]:self-start",
      )}
      data-role="word-box"
    >
      <p className="flex-none font-exam-head text-[16px] font-semibold text-ex-ink" data-role="word-box-cue">
        {t("gapCue")}
      </p>
      {showOnce ? (
        <p className="flex-none text-[14px] text-ex-soft" data-role="word-box-rule">
          {t("bankOnce")}
        </p>
      ) : null}
      {/* Said politely whenever another gap becomes current: where we are and, for a filled gap, its word. */}
      <p role="status" className="sr-only">
        {ti("gapOf", { n: place.n, total: place.total })}
        {currentWord ? `, ${ti("clozeChosen", { word: currentWord })}` : ""}
      </p>
      <div
        role="group"
        aria-label={ti("wordPool")}
        lang="de"
        className="reading-scroll -mx-1 mt-2 flex min-h-0 flex-wrap content-start gap-1.5 overflow-y-auto p-1"
        data-role="word-pool"
      >
        {pool.map((word, idx) => {
          const holder = holderOf(idx);
          const own = !!current && holder === current;
          return (
            <button
              key={idx}
              type="button"
              aria-pressed={own}
              disabled={disabled}
              data-bank-word={idx}
              data-bank-free={holder ? undefined : "true"}
              data-demo-option={current ? `${current}:${idx}` : undefined}
              onClick={() => pick(idx)}
              className={cn(
                "inline-flex min-h-[40px] items-center gap-2 rounded-[12px] border px-3.5 py-1 text-[16px] font-semibold leading-[1.2] transition-[border-color,box-shadow,transform,color] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ex-teal disabled:cursor-not-allowed",
                own ? OPTION_DONE : holder ? WORD_USED : OPTION_IDLE,
              )}
            >
              {letters ? (
                <span className="text-[0.85em] font-semibold text-ex-soft">
                  {bankLetter(idx)}
                  <span aria-hidden>)</span>
                </span>
              ) : null}
              <span lang="de">{displayWord(word, capitals)}</span>
              {holder ? (
                <span {...ui} className="tnum inline-flex min-w-[1.5em] items-center justify-center rounded-full border border-ex-done-line bg-ex-done px-1.5 text-[12px] font-semibold leading-[1.5] text-ex-ink">
                  <span aria-hidden>{number(holder)}</span>
                  <span className="sr-only">{ti("insertUsedIn", { n: number(holder) })}</span>
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
    </section>
  );

  return (
    <div ref={root} className="flex min-h-0 flex-1 flex-col" data-role="word-bank">
      {instruction ? (
        <div lang="de" className="mb-3 w-full max-w-[90ch] flex-none">
          <Instruction text={instruction} />
        </div>
      ) : null}
      <div
        className={cn(
          "mx-auto grid w-full max-w-[1480px] min-h-0 flex-1 grid-cols-1 gap-3",
          withText
            ? cn(
                "grid-rows-[minmax(0,1fr)_auto_minmax(0,1fr)]",
                "min-[1000px]:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)] min-[1000px]:grid-rows-[auto_minmax(0,1fr)] min-[1000px]:gap-x-6",
                "min-[1200px]:grid-cols-[minmax(0,23fr)_minmax(0,57fr)_minmax(0,20fr)] min-[1200px]:grid-rows-[minmax(0,1fr)]",
              )
            : "grid-rows-[minmax(0,1fr)_auto] min-[1000px]:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] min-[1000px]:grid-rows-[minmax(0,1fr)] min-[1000px]:gap-6",
        )}
        data-layout={withText ? "text-letter-box" : "letter-box"}
      >
        {withText ? (
          <div
            className="reading-scroll row-start-1 min-h-0 overflow-y-auto p-[3px] min-[1000px]:col-start-1 min-[1000px]:row-span-2 min-[1200px]:row-span-1"
            style={{ "--text-passage": passageSize(14) } as CSSProperties}
            data-role="bank-text-scroll"
          >
            {textPane}
          </div>
        ) : null}
        {letter}
        {box}
      </div>
    </div>
  );
}
