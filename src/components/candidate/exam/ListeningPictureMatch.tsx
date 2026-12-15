"use client";

import { useId, useLayoutEffect, useRef, type ReactNode, type RefObject } from "react";
import { Bookmark } from "lucide-react";
import { useT } from "@/i18n/candidate-client";
import { cn } from "@/lib/cn";
import type { CandidateItem } from "@/lib/exam/safe";
import type { ItemAnswer } from "@/lib/exam/types";
import { CURRENT_RING, OPTION_IDLE, OPTION_ON, OPTION_USED, slotTone } from "./exam-look";
import { ExamImage } from "./ExamImage";
import { radioKeys } from "./item-parts";
import { targetViews } from "./match-targets";
import { currentRow, pickForCard, useMatchUi } from "./match-ui";
import { letterStates, personName, pictureAspect, pictureChoices, pictureExample, pictureGridWidth, pictureHolders } from "./listening-picture-match";

/*
 * Picture matching on a Teil listening page (A2 Hören "Gespräch"; user 2026-12-14: "I don't understand what to do",
 * then everything on one screen without scrolling; UX review 2026-12-15). On a computer the pictures and the people
 * stand side by side, both from the top:
 *
 *  - The pictures as a grid three across, each tile in the pictures' own shape, with its official letter. The worked
 *    example is not drawn at all (owner 2026-12-15: "örnek koymayalım artık"), so the letters read A, C, D ... A
 *    picture someone chose has a thin ink border and one small ink tag with that person's number(s). The grid is as
 *    wide as it can be while its rows still fit the height the question card has (useGridFit), so the pictures are as
 *    large as the window allows and nothing scrolls; the people's rows take the rest of the width.
 *  - The people as one row each, the row itself the question's box: yellow while open, blue once answered (never right
 *    or wrong), a 2px ink ring on the current one (the row the top bar's card row marks). The name on the start side,
 *    the letters on one line at the end: the picked one ink with a white letter, one another person holds dashed and
 *    soft (still a click away: a pick never clears another row).
 *
 * Below lg the grid stands above the rows. A card of the top bar brings its row into view (ListeningFocusPage
 * `showRow`, by the row's `data-match-row`), which is the box the page waves.
 */

/** A letter button: a square at a comfortable size; the look (free, picked, held by another) comes from exam-look. */
const LETTER =
  "flex size-[36px] shrink-0 items-center justify-center rounded-[10px] border font-exam-head text-[17px] font-semibold leading-none disabled:cursor-not-allowed";

/** The question card's scroller and the page column it sits in (ListeningFocusPage). */
const SCROLLER = '[data-role="question-card"]';
const COLUMN = '[data-role="focus-column"]';
/** The least height the pictures get (px on screen) when the card has less room: then the card scrolls. */
const MIN_ROOM = 220;

export function ListeningPictureMatch({
  item,
  answer,
  onChange,
  disabled,
  flagged,
}: {
  item: CandidateItem;
  answer: ItemAnswer;
  onChange: (next: ItemAnswer) => void;
  disabled?: boolean;
  flagged: boolean;
  /** No longer drawn (the row's colour says it; a screen reader hears the state): ListeningQuestion may stop passing it. */
  state?: (done: boolean, flagged: boolean) => ReactNode;
}) {
  const uid = useId();
  const ti = useT("examItems");
  const shell = useT("examShell");
  const cw = useT("cheatWarning");
  const ui = useMatchUi();
  const root = useRef<HTMLDivElement>(null);
  const matching = item.content.kind === "MATCHING" ? item.content : null;
  const matches = answer.matches ?? {};
  const views = matching ? targetViews(matching.right) : [];
  const choices = pictureChoices(views, pictureExample(item.part?.instruction ?? ""), matches);
  const aspect = pictureAspect(choices);
  useGridFit(root, choices.length, aspect);
  if (!matching) return null;
  const rows = matching.left;
  const rowOrder = rows.map((l) => l.id);
  const holders = pictureHolders(matches, rowOrder);
  const now = currentRow(rowOrder, matches, ui.openRow);

  /** A letter for a row (again: takes it back). The next row without a picture is current then, as on the card row. */
  const pick = (rowId: string, targetId: string | null) => {
    const after = pickForCard(matches, rowOrder, rowId, targetId);
    onChange({ matches: after.matches });
    ui.setOpenRow(after.next ?? rowId);
  };

  return (
    <div ref={root} className="flex flex-col gap-3 lg:flex-row lg:items-start lg:gap-4" data-listen-row="picture">
      {/* The pictures: on a computer as wide as fits the card's height (--pm-grid-w, useGridFit), less when narrower. */}
      <div className="min-w-0 lg:flex-[0_1_var(--pm-grid-w,50%)]" data-role="picture-grid">
        <ul
          aria-label={ti("matchTargets")}
          dir="ltr"
          className="m-0 grid list-none grid-cols-3 gap-2 p-0 sm:grid-cols-4 lg:grid-cols-3"
          data-role="picture-strip"
        >
          {choices.map((v) => {
            const held = holders.get(v.id) ?? [];
            return (
              <li
                key={v.id}
                className={cn("relative overflow-hidden rounded-[10px] border bg-white", held.length ? "border-ex-ink" : "border-ex-line")}
                style={{ aspectRatio: aspect }}
                data-picture={v.badge}
                data-held={held.length ? held.join(",") : undefined}
              >
                {v.image ? (
                  <span className="absolute inset-1">
                    <ExamImage sequence={item.sequence} image={v.image} fill rounded="rounded-[6px]" className="bg-white" />
                  </span>
                ) : null}
                <span
                  aria-hidden
                  className="absolute start-1 top-1 flex size-6 items-center justify-center rounded-full border border-ex-line bg-white font-exam-head text-[13px] font-semibold text-ex-ink shadow-sm"
                >
                  {v.badge}
                </span>
                {held.length ? (
                  <span className="tnum absolute end-1 top-1 rounded-full bg-ex-ink px-1.5 py-px text-[12px] font-semibold leading-[1.4] text-white" data-role="picture-tag">
                    <span aria-hidden>{held.join(", ")}</span>
                    <span className="sr-only">{ti("matchUsedAt", { n: held.join(", ") })}</span>
                  </span>
                ) : null}
              </li>
            );
          })}
        </ul>
      </div>
      {/* The people: one row each from the top, the name at the start and the letters on one line at the end. */}
      <div className="flex min-w-0 flex-col gap-1.5 lg:flex-[1_0_auto]" data-role="picture-rows">
        {rows.map((l, n) => {
          const picked = matches[l.id];
          const current = l.id === now;
          const textId = `${uid}-p${n}`;
          const letters = letterStates(choices, matches, l.id, rowOrder);
          return (
            <div
              key={l.id}
              className={cn(
                "flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 rounded-[12px] border px-3 py-[6px] transition-shadow",
                slotTone(!!picked),
                current && CURRENT_RING,
              )}
              data-match-row={l.id}
              data-state={picked ? "done" : "empty"}
              data-current={current ? "" : undefined}
              aria-current={current ? "step" : undefined}
            >
              <div className="flex min-w-0 items-center gap-1.5">
                <p id={textId} lang="de" className="min-w-0 text-[16px] font-semibold leading-tight text-ex-ink">
                  <span className="tnum">{n + 1}.</span> {personName(l.text)}
                </p>
                <span className="sr-only" data-role="question-state">
                  {picked ? shell("cardAnswered") : shell("cardEmpty")}
                </span>
                {flagged && n === 0 ? (
                  <>
                    <Bookmark aria-hidden className="size-3.5 shrink-0 fill-ex-ink text-ex-ink" strokeWidth={2} data-role="question-marked" />
                    <span className="sr-only">{cw("flagSet")}</span>
                  </>
                ) : null}
              </div>
              <div role="radiogroup" aria-labelledby={textId} dir="ltr" className="flex flex-wrap gap-1">
                {letters.map((s, i) => {
                  const used = s.takenBy.length > 0 && !s.on;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      role="radio"
                      aria-checked={s.on}
                      title={s.label}
                      lang="de"
                      tabIndex={s.on || (!picked && i === 0) ? 0 : -1}
                      disabled={disabled}
                      onKeyDown={radioKeys}
                      // Several people may share a picture, as in every listening matching: a pick never clears another row.
                      onClick={() => pick(l.id, s.on ? null : s.id)}
                      data-demo-option={`${l.id}:${s.id}`}
                      data-picked={s.on ? "" : undefined}
                      data-taken={used ? s.takenBy.join(",") : undefined}
                      className={cn(LETTER, s.on ? OPTION_ON : used ? OPTION_USED : OPTION_IDLE)}
                    >
                      {s.badge}
                      {used ? <span className="sr-only">{ti("matchUsedAt", { n: s.takenBy.join(", ") })}</span> : null}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/**
 * The height the question card has for the pictures (px on screen): from the top of `root` in the card's scroll to the
 * bottom of the card once it has taken the column's free room. The card grows with its content up to the column's
 * height (ListeningFocusPage), so that free room is the column's height less its parts and their gaps.
 */
function roomOf(root: HTMLElement, scroller: HTMLElement, column: HTMLElement): number {
  const px = (v: string) => parseFloat(v) || 0;
  const col = getComputedStyle(column);
  const parts = [...column.children].filter((k): k is HTMLElement => {
    if (!(k instanceof HTMLElement)) return false;
    const s = getComputedStyle(k);
    return s.display !== "none" && s.position !== "absolute" && s.position !== "fixed";
  });
  const used = parts.reduce((sum, k) => sum + k.getBoundingClientRect().height, 0) + px(col.rowGap) * Math.max(0, parts.length - 1);
  const free = Math.max(0, column.clientHeight - px(col.paddingTop) - px(col.paddingBottom) - used);
  const top = root.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop;
  return scroller.clientHeight + free - top - px(getComputedStyle(scroller).paddingBottom);
}

/**
 * Sets the picture grid's width on a computer (`--pm-grid-w` on `root`) so that its rows fill the height the question
 * card has (roomOf, pictureGridWidth), again whenever the window, the card or the rows change size. Outside the
 * listening page's card (no scroller or column above) the grid keeps its default share of the width.
 */
function useGridFit(root: RefObject<HTMLDivElement | null>, count: number, aspect: number) {
  useLayoutEffect(() => {
    const el = root.current;
    const scroller = el?.closest<HTMLElement>(SCROLLER);
    const column = scroller?.closest<HTMLElement>(COLUMN);
    if (!el || !scroller || !column || count === 0) return;
    const strip = el.querySelector<HTMLElement>('[data-role="picture-strip"]');
    let frame = 0;
    const fit = () => {
      frame = 0;
      // The text size step zooms the card's content: the room is on screen, the width is set in the content's px.
      const zoom = el.currentCSSZoom || 1;
      const gap = strip ? parseFloat(getComputedStyle(strip).rowGap) || 0 : 0;
      const room = Math.max(MIN_ROOM, roomOf(el, scroller, column)) / zoom;
      const width = `${pictureGridWidth({ room, count, aspect, gap })}px`;
      if (el.style.getPropertyValue("--pm-grid-w") !== width) el.style.setProperty("--pm-grid-w", width);
    };
    fit();
    if (typeof ResizeObserver === "undefined") return;
    // A size change is fitted in the next frame, never inside the observer's own callback (no observer loop).
    const ro = new ResizeObserver(() => {
      if (!frame) frame = requestAnimationFrame(fit);
    });
    for (const target of [el, scroller, column]) ro.observe(target);
    return () => {
      ro.disconnect();
      if (frame) cancelAnimationFrame(frame);
    };
  }, [root, count, aspect]);
}
