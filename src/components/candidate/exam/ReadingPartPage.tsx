"use client";

import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import { ArrowDown, ArrowRight } from "lucide-react";
import type { PassageMatch } from "@/components/candidate/exam/PassageBody";
import type { CandidateImage, CandidateItem, CandidatePart } from "@/lib/exam/safe";
import { useT } from "@/i18n/candidate-client";
import { cn } from "@/lib/cn";
import { Instruction } from "./item-parts";
import { ReadingPane } from "./ReadingPane";
import { WIDE } from "./split-layout";
import {
  numbersText,
  pageIndexOf,
  pagesFit,
  paginateQuestions,
  pagingRoom,
  READING_WIDE_MIN,
  samePages,
  stackedBand,
  TEXT_SIZES,
  type QuestionBox,
  type TextSize,
} from "./question-pages";

/*
 * A Teil reading part page (mockup approved by the user and the school owner 2026-12-11; it replaces the 2026-12-10
 * "one page scroll" rule for these pages). The page itself never scrolls: the top bar, the part's instruction line and
 * the bottom bar stay put and the middle fills the window.
 *
 *  - From READING_WIDE_MIN (1000px) the text stands on the start side (3fr) and its questions on the end side (2fr);
 *    below it the text is on top and its questions under it, both in view.
 *  - Only the text scrolls, with a thick scrollbar and a "Scroll the text" hint at its foot until its end is reached.
 *  - The questions never scroll: they come in pages of as many whole questions as fit the pane (question-pages.ts),
 *    measured from their rendered heights and measured again when the window or the text size changes. The bottom
 *    bar's Next and Back move through these pages before they leave the part.
 *  - A part with several texts shows one text and only its questions at a time, the texts as a row of tabs over it.
 *    A question page never mixes two texts; moving on to the next text says so in a short notice.
 *  - No "show in the text" link from a question: it would give the answer away.
 */

/** One text of the page and the questions asked about it, in page order. */
export type ReadingPartBlock = {
  key: string;
  /** The text, or null for questions under no text. */
  stimulus: { title: string; text: string; images?: CandidateImage[] } | null;
  items: CandidateItem[];
  /** A text-insertion item whose gaps are drawn in the text. */
  match?: PassageMatch;
};

/** The gap between two questions of a page, in px at the normal text size. */
const QUESTION_GAP = 16;

/** The exam's top bar carries this attribute (ExamTopBar); the page fills the window under its measured height. */
const TOP_BAR_ATTR = "data-exam-top-bar";
const TOP_BAR_FALLBACK = 57;
/** How long the "Now Text B" notice stays. */
const TOAST_MS = 2600;

const wideQuery = `(min-width: ${READING_WIDE_MIN}px)`;
function subscribeWide(onChange: () => void) {
  const mq = window.matchMedia(wideQuery);
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}
/** Side by side from READING_WIDE_MIN; the server's markup assumes a computer. */
function useWide(): boolean {
  return useSyncExternalStore(
    subscribeWide,
    () => window.matchMedia(wideQuery).matches,
    () => true,
  );
}

export function ReadingPartPage({
  token,
  sectionPosition,
  part,
  lineInstruction,
  blocks,
  letterOf,
  pages,
  onPages,
  current,
  onOpen,
  textSize,
  numberOf,
  isDone,
  renderQuestion,
  notice = null,
}: {
  /** A short notice over the questions ("You have not seen questions 5-7 yet"); the screen clears it. */
  notice?: string | null;
  token: string;
  sectionPosition: number;
  /** The part, for the instruction line ("Lesen 2"). */
  part: CandidatePart | undefined;
  /** The set instruction said in the line over the page for the text on screen (null: none). */
  lineInstruction: (block: ReadingPartBlock) => string | null;
  blocks: ReadingPartBlock[];
  /** The letter of a text block ("A"), null for a block without a text. */
  letterOf: (key: string) => string | null;
  /** The question pages, as sequences in page order (kept by the screen: its bottom bar moves through them). */
  pages: number[][];
  onPages: (pages: number[][]) => void;
  /** A sequence on the page shown. */
  current: number;
  /** Opens the page holding this sequence. */
  onOpen: (sequence: number) => void;
  textSize: TextSize;
  /** The number a question is shown with. */
  numberOf: (sequence: number) => number;
  /** Whether a question is fully answered (for the tabs and the page dots). */
  isDone: (sequence: number) => boolean;
  /** One question; `prev` is the question before it on the same page (its prompt is not repeated). */
  renderQuestion: (item: CandidateItem, prev: CandidateItem | null) => ReactNode;
}) {
  const t = useT("exam");
  const wide = useWide();
  const stacked = !wide;
  const order = blocks.flatMap((b) => b.items);
  const blockOf = new Map(order.map((g) => [g.sequence, blocks.find((b) => b.items.includes(g))!.key]));
  const pageAt = pageIndexOf(pages, current);
  const page = pages[pageAt] ?? [];
  const onPage = new Set(page);
  const shownBlock = blocks.find((b) => b.key === blockOf.get(page[0] ?? -1)) ?? blocks[0];
  const multi = blocks.length > 1;
  const scale = textSize / TEXT_SIZES[0];

  const middleRef = useRef<HTMLDivElement>(null);
  const paneRef = useRef<HTMLElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [topBar, setTopBar] = useState(TOP_BAR_FALLBACK);
  const [band, setBand] = useState<number | null>(null);
  const [atEnd, setAtEnd] = useState(true);
  // The question list scrolls only when one question is taller than the pane; then a hint says so (user rule 2026-12-11).
  const [listAtEnd, setListAtEnd] = useState(true);
  const [toast, setToast] = useState<string | null>(null);

  // The page never scrolls: the window's own scroll is off while this page shows.
  useEffect(() => {
    const html = document.documentElement;
    const before = html.style.overflow;
    html.style.overflow = "hidden";
    window.scrollTo({ top: 0 });
    return () => {
      html.style.overflow = before;
    };
  }, []);

  // The top bar's height (its proctor notices come and go).
  useEffect(() => {
    const bar = document.querySelector<HTMLElement>(`[${TOP_BAR_ATTR}]`);
    if (!bar) return;
    const read = () => setTopBar(Math.round(bar.getBoundingClientRect().height));
    read();
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(read);
    ro?.observe(bar);
    return () => ro?.disconnect();
  }, []);

  // Measure and paginate: the room the questions have, each question's rendered height, again on any change.
  const pagesRef = useRef(pages);
  const onPagesRef = useRef(onPages);
  useLayoutEffect(() => {
    pagesRef.current = pages;
    onPagesRef.current = onPages;
  });
  const orderKey = order.map((g) => `${g.sequence}:${blockOf.get(g.sequence)}`).join(",");
  const layoutKey = useRef("");
  const repacks = useRef(0);
  useLayoutEffect(() => {
    const middle = middleRef.current;
    const pane = paneRef.current;
    const list = listRef.current;
    if (!middle || !pane || !list) return;
    let frame = 0;
    const measure = () => {
      frame = 0;
      const middleH = middle.getBoundingClientRect().height;
      const chrome = pane.getBoundingClientRect().height - list.getBoundingClientRect().height;
      const room = pagingRoom({ middle: middleH, chrome, stacked });
      if (!(room > 0)) return;
      const gap = QUESTION_GAP * scale;
      const boxes: QuestionBox[] = [];
      for (const el of list.querySelectorAll<HTMLElement>("[data-page-question]")) {
        const sequence = Number(el.dataset.pageQuestion);
        boxes.push({ sequence, block: el.dataset.pageBlock ?? "", height: el.getBoundingClientRect().height });
      }
      const key = `${Math.round(room)}|${Math.round(list.getBoundingClientRect().width)}|${textSize}|${stacked}|${orderKey}`;
      const fresh = key !== layoutKey.current;
      if (fresh) repacks.current = 0;
      layoutKey.current = key;
      const now = pagesRef.current;
      // Pages that still fit stay as they are (no question jumps while the candidate answers); a cap stops a loop
      // between two paginations whose heights depend on each other (a prompt said once per page).
      let next = now;
      if (fresh || (!pagesFit(now, boxes, room, gap) && repacks.current < 3)) {
        if (!fresh) repacks.current += 1;
        next = paginateQuestions(boxes, room, gap);
      }
      if (!samePages(next, now)) onPagesRef.current(next);
      const heightOf = new Map(boxes.map((b) => [b.sequence, b.height]));
      // One question taller than the whole pane: that one question scrolls rather than being cut.
      const shown = next[pageIndexOf(next, current)] ?? [];
      setBand(stacked ? stackedBand({ pages: next, boxes, gap, chrome, middle: middleH }) : null);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };
    measure();
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(schedule);
    ro?.observe(middle);
    for (const el of list.querySelectorAll("[data-page-question]")) ro?.observe(el);
    window.addEventListener("resize", schedule);
    return () => {
      ro?.disconnect();
      window.removeEventListener("resize", schedule);
      cancelAnimationFrame(frame);
    };
  }, [orderKey, stacked, textSize, scale, current]);

  // A new page of questions starts at its top.
  const pageKey = page.join(",");
  useEffect(() => {
    if (listRef.current) listRef.current.scrollTop = 0;
  }, [pageKey]);

  // A new text starts at its top; moving on from one text to another says so.
  const shownKey = shownBlock?.key ?? "";
  const lastShown = useRef<string | null>(null);
  useEffect(() => {
    const was = lastShown.current;
    lastShown.current = shownKey;
    if (was === shownKey) return;
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
    // The notice answers a change of text once it is drawn.
    if (was !== null && multi) setToast(shownKey);
  }, [shownKey, multi]);
  useEffect(() => {
    if (toast === null) return;
    const id = window.setTimeout(() => setToast(null), TOAST_MS);
    return () => window.clearTimeout(id);
  }, [toast]);
  const toastLetter = toast !== null ? letterOf(toast) : null;

  // The "Scroll the text" hint leaves once the end of the text is in view.
  useEffect(() => {
    const scroller = scrollRef.current;
    if (!scroller) return;
    const read = () => setAtEnd(scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 30);
    read();
    scroller.addEventListener("scroll", read, { passive: true });
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(read);
    ro?.observe(scroller);
    if (scroller.firstElementChild) ro?.observe(scroller.firstElementChild);
    return () => {
      scroller.removeEventListener("scroll", read);
      ro?.disconnect();
    };
  }, [shownKey, textSize]);

  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const read = () => setListAtEnd(list.scrollTop + list.clientHeight >= list.scrollHeight - 12);
    read();
    list.addEventListener("scroll", read, { passive: true });
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(read);
    ro?.observe(list);
    if (list.firstElementChild) ro?.observe(list.firstElementChild);
    return () => {
      list.removeEventListener("scroll", read);
      ro?.disconnect();
    };
  });

  const instruction = shownBlock ? lineInstruction(shownBlock) : null;
  const letter = shownBlock ? letterOf(shownBlock.key) : null;
  const allNumbers = order.map((g) => numberOf(g.sequence));
  const pageNumbers = page.map(numberOf);
  const title = t(pageNumbers.length === 1 ? "pageQuestionOf" : "pageQuestionsOf", { shown: numbersText(pageNumbers), all: numbersText(allNumbers) });
  const nextPage = pages[pageAt + 1];
  const nextLetter = nextPage ? letterOf(blockOf.get(nextPage[0]) ?? "") : null;
  // Under the questions: that there is more, and where Next goes (user rule 2026-12-11: seen at once, no guessing).
  const moreCount = pages.slice(pageAt + 1).reduce((n, p) => n + p.length, 0);
  const hint = !nextPage ? null : multi && nextLetter && nextLetter !== letter ? t("nextTextHint", { letter: nextLetter }) : t("moreQuestionsHint", { count: moreCount });

  const height = `calc(100dvh - ${topBar}px - var(--step-footer-space, 112px) + 24px)`;
  const gridStyle: CSSProperties = stacked ? { gridTemplateRows: `minmax(0,1fr) ${band ? `${band}px` : "50%"}` } : {};

  return (
    <div data-role="reading-part" className="flex min-h-[360px] flex-col" style={{ height }}>
      {/* The part's instruction line: stays put over both panes. */}
      <div className="flex-none border-b border-line">
        <div lang="de" className={cn("mx-auto flex items-baseline gap-3 px-6 py-2.5", WIDE)} data-role="part-header">
          {part ? <span className="shrink-0 whitespace-nowrap rounded-full bg-cream px-2.5 py-0.5 text-[12.5px] font-black text-ink">{part.label}</span> : null}
          {instruction ? (
            <div className="min-w-0 [&>p]:border-s-0 [&>p]:ps-0 [&>p]:text-[15px] [&>p]:font-semibold [&>p]:text-ink-2" data-role="set-instruction">
              <Instruction text={instruction} />
            </div>
          ) : null}
        </div>
      </div>

      <div
        ref={middleRef}
        className={cn("mx-auto grid min-h-0 w-full flex-1 min-[1281px]:border-x min-[1281px]:border-line", WIDE, stacked ? "grid-cols-1" : "grid-cols-[minmax(0,3fr)_minmax(0,2fr)]")}
        style={gridStyle}
      >
        {/* The text: the one thing on the page that scrolls. */}
        <section
          aria-label={t("textPaneLabel")}
          className={cn("relative flex min-h-0 flex-col bg-canvas", stacked ? "border-b-2 border-line" : "border-e border-line")}
          style={{ "--text-passage": `${textSize}px` } as CSSProperties}
        >
          {multi ? (
            <div className="flex flex-none items-center gap-2 overflow-x-auto border-b border-line bg-surface px-5 py-2" role="group" aria-label={t("textTabsLabel")} data-role="text-tabs">
              {blocks.map((b) => {
                const l = letterOf(b.key);
                const done = b.items.filter((g) => isDone(g.sequence)).length;
                const here = b.key === shownBlock?.key;
                const count = t("textTabAnswered", { done, total: b.items.length });
                const name = l ? t("textTab", { letter: l }) : numbersText(b.items.map((g) => numberOf(g.sequence)));
                return (
                  <button
                    key={b.key}
                    type="button"
                    aria-current={here ? "true" : undefined}
                    onClick={() => b.items[0] && onOpen(b.items[0].sequence)}
                    data-text-tab={b.key}
                    className={cn(
                      "inline-flex h-[38px] shrink-0 items-center gap-2 rounded-full border-2 bg-surface ps-1.5 pe-3.5 text-[14px] font-extrabold whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink",
                      here ? "border-ink text-ink" : "border-line text-ink-2 hover:border-line-strong",
                    )}
                  >
                    <span aria-hidden className={cn("grid size-7 place-items-center rounded-full text-[13px] font-black", here ? "bg-ink text-white" : "bg-cream text-ink")}>
                      {l ?? "?"}
                    </span>
                    <span>{name}</span>
                    {b.stimulus?.title ? (
                      <span lang="de" className="max-w-[16ch] truncate font-bold text-ink-2" aria-hidden>
                        · {b.stimulus.title}
                      </span>
                    ) : null}
                    <span className={cn("text-[12.5px] font-bold", done === b.items.length ? "text-accent" : "text-muted")}>{count}</span>
                  </button>
                );
              })}
            </div>
          ) : null}
          <div className="relative min-h-0 flex-1">
            <div
              ref={scrollRef}
              // Keyboard users scroll the text with the arrow keys once it has the focus.
              tabIndex={0}
              role="region"
              aria-label={t("textPaneLabel")}
              data-role="text-scroll"
              className={cn("reading-scroll absolute inset-0 overflow-y-auto pb-12 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ink", stacked ? "px-4 pt-3.5" : "px-7 pt-5")}
            >
              {shownBlock?.stimulus ? (
                <div key={shownBlock.key} className="mx-auto max-w-[720px] motion-safe:animate-[reading-text-in_.45s_ease]">
                  <ReadingPane
                    title={shownBlock.stimulus.title}
                    text={shownBlock.stimulus.text}
                    images={shownBlock.stimulus.images}
                    sequence={shownBlock.items[0]?.sequence}
                    token={token}
                    sectionPosition={sectionPosition}
                    match={shownBlock.match}
                    caption={multi && letter ? t("textTab", { letter }) : undefined}
                    inPane
                  />
                </div>
              ) : null}
            </div>
            <div
              aria-hidden
              className={cn(
                "pointer-events-none absolute bottom-0 start-0 end-3.5 flex h-24 items-end justify-center bg-gradient-to-b from-transparent via-canvas/85 to-canvas pb-3 transition-opacity duration-200",
                atEnd && "opacity-0",
              )}
              data-role="scroll-hint"
            >
              {/* Plain to see at once (user rule 2026-12-11): the text goes on below. */}
              <span className="inline-flex items-center gap-2 rounded-full border-2 border-accent bg-surface px-4 py-1.5 text-[15px] font-black text-accent shadow-lip-soft">
                <ArrowDown className="size-4 motion-safe:animate-bounce" strokeWidth={2.75} />
                {t("scrollText")}
              </span>
            </div>
            <div
              role="status"
              className={cn(
                "pointer-events-none absolute start-1/2 top-3.5 z-20 -translate-x-1/2 whitespace-nowrap rounded-[12px] bg-ink px-4 py-2 text-[14px] font-extrabold text-white shadow-panel transition-opacity duration-200 rtl:translate-x-1/2",
                toastLetter ? "opacity-100" : "opacity-0",
              )}
            >
              {toastLetter ? t("textSwitchNotice", { letter: toastLetter }) : null}
            </div>
          </div>
        </section>

        {/* The questions: never scroll, they page. */}
        <section ref={paneRef} aria-label={t("questionsPaneLabel")} className={cn("relative flex min-h-0 flex-col", stacked ? "px-4 pb-1.5 pt-3" : "px-5 pb-2 pt-4")} data-role="question-pane">
          <div className="flex flex-none items-center justify-between gap-3 pb-2.5">
            <p aria-live="polite" className="tnum flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-[14px] font-black text-ink" data-role="question-page-title">
              <span>{title}</span>
              {multi && letter ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-cream py-0.5 ps-0.5 pe-2.5 text-[12.5px] font-black text-ink">
                  <span aria-hidden className="grid size-5 place-items-center rounded-full bg-ink text-[11.5px] text-white">
                    {letter}
                  </span>
                  {t("aboutText", { letter })}
                </span>
              ) : null}
              {pages.length > 1 ? <span className="sr-only">{t("questionPageOf", { n: pageAt + 1, total: pages.length })}</span> : null}
            </p>
            {pages.length > 1 ? (
              <div aria-hidden className="flex shrink-0 gap-1.5" data-role="page-dots">
                {pages.map((p, i) => (
                  <i key={p.join(",")} className={cn("block h-1.5 w-[22px] rounded-full", i === pageAt ? "bg-ink" : p.every(isDone) ? "bg-brand" : "bg-track")} />
                ))}
              </div>
            ) : null}
          </div>
          <div className="relative min-h-0 flex-1">
            <div ref={listRef} className="reading-scroll absolute inset-0 overflow-y-auto" data-role="question-list">
            <div className="relative flex flex-col gap-4" style={scale !== 1 ? { zoom: scale } : undefined}>
              {order.map((g) => {
                const on = onPage.has(g.sequence);
                const at = page.indexOf(g.sequence);
                const prev = at > 0 ? (order.find((x) => x.sequence === page[at - 1]) ?? null) : null;
                return (
                  <div
                    key={g.sequence}
                    data-page-question={g.sequence}
                    data-page-block={blockOf.get(g.sequence)}
                    inert={!on}
                    aria-hidden={on ? undefined : true}
                    className={cn("rounded-[14px] border border-line bg-surface px-4 pb-4 pt-3.5", !on && "invisible absolute inset-x-0 top-0")}
                  >
                    {renderQuestion(g, prev)}
                  </div>
                );
              })}
            </div>
          </div>
            <div
              aria-hidden
              className={cn(
                "pointer-events-none absolute bottom-0 start-0 end-3.5 flex h-16 items-end justify-center bg-gradient-to-b from-transparent to-canvas pb-1.5 transition-opacity duration-200",
                listAtEnd && "opacity-0",
              )}
              data-role="list-scroll-hint"
            >
              <span className="inline-flex items-center gap-2 rounded-full border-2 border-accent bg-surface px-3.5 py-1 text-[14px] font-black text-accent shadow-lip-soft">
                <ArrowDown className="size-4 motion-safe:animate-bounce" strokeWidth={2.75} />
                {t("scrollAnswers")}
              </span>
            </div>
          </div>
          {/* Always this tall, so the room the questions are paged in does not change with it. */}
          <div className="flex h-11 flex-none items-center" data-role="question-page-hint">
            {hint ? (
              <span className="inline-flex max-w-full items-center gap-2 rounded-full border-2 border-accent bg-accent-soft px-3.5 py-1 text-[14px] font-extrabold text-ink">
                <span className="truncate">{hint}</span>
                <ArrowRight aria-hidden className="size-4 shrink-0 rtl:-scale-x-100" strokeWidth={2.5} />
              </span>
            ) : null}
          </div>
          <div
            role="status"
            className={cn(
              "pointer-events-none absolute start-1/2 top-3 z-20 max-w-[90%] -translate-x-1/2 rounded-[12px] bg-ink px-4 py-2 text-center text-[14px] font-extrabold text-white shadow-panel transition-opacity duration-200 rtl:translate-x-1/2",
              notice ? "opacity-100" : "opacity-0",
            )}
            data-role="question-notice"
          >
            {notice}
          </div>
        </section>
      </div>
    </div>
  );
}
