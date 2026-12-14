"use client";

import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import { ArrowDown, ArrowRight } from "lucide-react";
import type { PassageMatch } from "@/components/candidate/exam/PassageBody";
import type { CandidateImage, CandidateItem, CandidatePart } from "@/lib/exam/safe";
import { useT } from "@/i18n/candidate-client";
import { cn } from "@/lib/cn";
import { ANSWER_CARD, CARD_SHADOW, CUE, EXAM_SCALE, EXAM_TOP_BAR_FALLBACK, passageSize } from "./exam-look";
import { AdsMatch } from "./AdsMatch";
import { readingMatch } from "./match-targets";
import { ReadingPane } from "./ReadingPane";
import { fillHeight } from "./split-layout";
import { QUESTION_LIST_COLUMNS, READING_COLUMNS, READING_COLUMNS_SLIM, READING_GUTTER, textCardsClass } from "./reading-width";
import { answersInText } from "./statement-cards";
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
 *  - From READING_WIDE_MIN (1000px) the text stands on the start side and its questions on the end side (about half
 *    each, the 2026-12-14 prototype); below it the text is on top and its questions under it, both in view.
 *  - The 2026-12-14 look: the text is a white card on the cream ground headed by its name ("Text B"), a question a
 *    white card too; only its small controls and state pill are yellow (empty) or blue (answered) (exam-look.ts). The texts of a part are reached from the item card row
 *    in the top bar (ExamTopBar), so the page has no text tabs of its own; the "Now Text B" notice stays.
 *  - Only the text scrolls, with a thick scrollbar and a "Scroll the text" hint at its foot until its end is reached.
 *  - The questions never scroll: they come in pages of as many whole questions as fit the pane (question-pages.ts),
 *    measured from their rendered heights and measured again when the window or the text size changes. The bottom
 *    bar's Next and Back move through these pages before they leave the part.
 *  - A part with several texts shows one text and only its questions at a time, the texts reached from the top bar's item card row.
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
  /** The text's one true/false item: answered in the heads of the text's cards when each statement names one (statement-cards.ts). */
  verdict?: PassageMatch;
};

/** The gap between two questions of a page (gap-4), in px at the normal text size and the exam scale. */
const QUESTION_GAP = 16 * EXAM_SCALE;

/** The exam's top bar carries this attribute (ExamTopBar); the page fills the window under its measured height. */
const TOP_BAR_ATTR = "data-exam-top-bar";
const TOP_BAR_FALLBACK = EXAM_TOP_BAR_FALLBACK;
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
  textSize,
  numberOf,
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
  /** Opens the page holding this sequence (kept for the caller; the top bar's item card row opens pages now). */
  onOpen: (sequence: number) => void;
  textSize: TextSize;
  /** The number a question is shown with. */
  numberOf: (sequence: number) => number;
  /** Whether a question is fully answered (kept for the caller; the question's own pill says it now, ExamRunner). */
  isDone: (sequence: number) => boolean;
  /**
   * One question; `prev` is the question before it on the same page (its prompt is not repeated). `inText`: its
   * statements are answered in the text's cards, so the question pane shows only the question and the answers so far.
   */
  renderQuestion: (item: CandidateItem, prev: CandidateItem | null, inText: boolean) => ReactNode;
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
  /**
   * The blocks whose statements are answered in their text's cards (user 2026-12-14, "answer where you read"): the
   * text then takes the page's width and the question pane is a slim column with the question and the answers so far.
   */
  const inTextKeys = new Set(blocks.filter((b) => b.verdict && answersInText(b.stimulus, b.items)).map((b) => b.key));
  const inText = !!shownBlock && inTextKeys.has(shownBlock.key);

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
    const read = () => setTopBar(bar.getBoundingClientRect().height);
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
  /** A text of one matching question whose rows are situations and whose targets are its adverts: drawn as AdsMatch. */
  const adsMatch = shownBlock?.match && shownBlock.items.length === 1 && readingMatch(shownBlock.match.item)?.layout === "ads" ? shownBlock.match : null;
  const letter = shownBlock ? letterOf(shownBlock.key) : null;
  const allNumbers = order.map((g) => numberOf(g.sequence));
  const pageNumbers = page.map(numberOf);
  const title = t(pageNumbers.length === 1 ? "pageQuestionOf" : "pageQuestionsOf", { shown: numbersText(pageNumbers), all: numbersText(allNumbers) });
  const nextPage = pages[pageAt + 1];
  const nextLetter = nextPage ? letterOf(blockOf.get(nextPage[0]) ?? "") : null;
  // Under the questions: that there is more, and where Next goes (user rule 2026-12-11: seen at once, no guessing).
  const moreCount = pages.slice(pageAt + 1).reduce((n, p) => n + p.length, 0);
  const hint = !nextPage ? null : multi && nextLetter && nextLetter !== letter ? t("nextTextHint", { letter: nextLetter }) : t("moreQuestionsHint", { count: moreCount });

  const height = fillHeight(topBar);
  const gridStyle: CSSProperties = stacked ? { gridTemplateRows: `minmax(0,1fr) ${band ? `${band}px` : "50%"}` } : {};

  return (
    <div data-role="reading-part" className="flex min-h-[360px] flex-col" style={{ height }}>
      {/* The part's instruction line: stays put over both panes, one line; "Show all" opens the full wording over the page. */}
      <InstructionStrip key={`${part?.label ?? ""}|${instruction ?? ""}`} label={part?.label ?? null} instruction={instruction} />


      {adsMatch && shownBlock?.stimulus ? (
        // Situations to adverts (lead review 2026-12-14): the situation and its numbers beside a grid of advert cards.
        <div ref={middleRef} className={cn("flex min-h-0 w-full flex-1", READING_GUTTER)}>
          <AdsMatch match={adsMatch} stimulus={shownBlock.stimulus} textSize={textSize} stacked={stacked} />
        </div>
      ) : (
      <div
        ref={middleRef}
        className={cn(
          "grid min-h-0 w-full flex-1",
          stacked ? "grid-cols-1 gap-y-3" : cn(inText ? READING_COLUMNS_SLIM : READING_COLUMNS, "gap-x-6"),
          READING_GUTTER,
        )}
        style={gridStyle}
      >
        {/* The text: the one thing on the page that scrolls. */}
        <section aria-label={t("textPaneLabel")} className="relative flex min-h-0 flex-col gap-3" style={{ "--text-passage": passageSize(textSize) } as CSSProperties}>
          {/* The texts of a part are reached from the item card row in the top bar (shell, 2026-12-14); no tabs here. */}
          <div className="relative min-h-0 flex-1">
            <div
              ref={scrollRef}
              // Keyboard users scroll the text with the arrow keys once it has the focus.
              tabIndex={0}
              role="region"
              aria-label={t("textPaneLabel")}
              data-role="text-scroll"
              className="reading-scroll absolute inset-0 overflow-y-auto p-[3px] pb-14 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ex-teal"
            >
              {shownBlock?.stimulus ? (
                <div key={shownBlock.key} className={cn("motion-safe:animate-[reading-text-in_.45s_ease]", textCardsClass(1))}>
                  <ReadingPane
                    title={shownBlock.stimulus.title}
                    text={shownBlock.stimulus.text}
                    images={shownBlock.stimulus.images}
                    sequence={shownBlock.items[0]?.sequence}
                    token={token}
                    sectionPosition={sectionPosition}
                    match={shownBlock.match}
                    verdict={inText ? shownBlock.verdict : undefined}
                    caption={multi && letter ? t("textTab", { letter }) : undefined}
                    oneLineHead={inText}
                    inPane
                  />
                </div>
              ) : null}
            </div>
            <div
              aria-hidden
              className={cn(
                "pointer-events-none absolute bottom-0 start-0 end-3.5 flex h-24 items-end justify-center bg-gradient-to-b from-transparent via-ex-bg/85 to-ex-bg pb-2.5 transition-opacity duration-200",
                atEnd && "opacity-0",
              )}
              data-role="scroll-hint"
            >
              {/* Plain to see at once (user rule 2026-12-11): the text goes on below. */}
              <span className={cn(CUE, CARD_SHADOW)}>
                <ArrowDown className="size-4 motion-safe:animate-bounce" strokeWidth={2.75} />
                {t("scrollText")}
              </span>
            </div>
            <div
              role="status"
              className={cn(
                "pointer-events-none absolute start-1/2 top-3.5 z-20 -translate-x-1/2 whitespace-nowrap rounded-full bg-ex-ink px-4 py-2 font-exam-head text-[15px] font-semibold text-white shadow-panel transition-opacity duration-200 rtl:translate-x-1/2",
                toastLetter ? "opacity-100" : "opacity-0",
              )}
            >
              {toastLetter ? t("textSwitchNotice", { letter: toastLetter }) : null}
            </div>
          </div>
        </section>

        {/* The questions: never scroll, they page. */}
        <section ref={paneRef} aria-label={t("questionsPaneLabel")} className="relative flex min-h-0 flex-col" data-role="question-pane">
          {/* The item card row and the Teil chips say which questions are on screen (2026-12-14 shell): the page title is
              only said to a screen reader, so the questions get the room. */}
          <p aria-live="polite" className="sr-only" data-role="question-page-title">
            {title}
            {multi && letter ? `, ${t("aboutText", { letter })}` : ""}
            {pages.length > 1 ? `, ${t("questionPageOf", { n: pageAt + 1, total: pages.length })}` : ""}
          </p>
          <div className="relative min-h-0 flex-1">
            <div ref={listRef} className="reading-scroll absolute inset-0 overflow-y-auto" data-role="question-list">
              <div className={cn("relative flex flex-col gap-4 p-[3px]", QUESTION_LIST_COLUMNS)} style={scale !== 1 ? { zoom: scale } : undefined}>
                {order.map((g) => {
                  const on = onPage.has(g.sequence);
                  const at = page.indexOf(g.sequence);
                  const prev = at > 0 ? (order.find((x) => x.sequence === page[at - 1]) ?? null) : null;
                  // A question with rows of its own (true/false statements, matching rows) is drawn as its rows; any other
                  // question is one white card (colour rule, user 2026-12-14): its options and its "Empty" / "Answered" pill
                  // over it carry the state, never the card.
                  const rows = g.content.kind === "TFNG" || g.content.kind === "MATCHING";
                  return (
                    <div
                      key={g.sequence}
                      data-page-question={g.sequence}
                      data-page-block={blockOf.get(g.sequence)}
                      inert={!on}
                      aria-hidden={on ? undefined : true}
                      className={cn(
                        rows ? "px-0.5" : cn(ANSWER_CARD, "px-[18px] pb-4 pt-3"),
                        !on && "invisible absolute inset-x-0 top-0",
                        // The one question of a page (a heading list) stays at the pane's top (UX review 2026-12-14).
                        on && page.length === 1 && "sticky top-0",
                      )}
                    >
                      {renderQuestion(g, prev, inTextKeys.has(blockOf.get(g.sequence) ?? ""))}
                    </div>
                  );
                })}
              </div>
            </div>
            <div
              aria-hidden
              className={cn(
                "pointer-events-none absolute bottom-0 start-0 end-3.5 flex h-16 items-end justify-center bg-gradient-to-b from-transparent to-ex-bg pb-1.5 transition-opacity duration-200",
                listAtEnd && "opacity-0",
              )}
              data-role="list-scroll-hint"
            >
              <span className={cn(CUE, CARD_SHADOW)}>
                <ArrowDown className="size-4 motion-safe:animate-bounce" strokeWidth={2.75} />
                {t("scrollAnswers")}
              </span>
            </div>
          </div>
          {/* Always this tall, so the room the questions are paged in does not change with it. A page of one question
              never has a next page, so it has no hint line at all. */}
          {order.length > 1 ? (
            <div className="flex h-11 flex-none items-center" data-role="question-page-hint">
              {/* Answered in the text's cards: the bottom bar's "Next: Text B" says where Next goes, no second pill here. */}
              {hint && !inText ? (
                <span className={cn(CUE, "max-w-full")}>
                  <span className="truncate">{hint}</span>
                  <ArrowRight aria-hidden className="size-4 shrink-0 rtl:-scale-x-100" strokeWidth={2.5} />
                </span>
              ) : null}
            </div>
          ) : null}
          <div
            role="status"
            className={cn(
              "pointer-events-none absolute start-1/2 top-3 z-20 max-w-[90%] -translate-x-1/2 rounded-[14px] bg-ex-ink px-4 py-2 text-center text-[15px] font-semibold text-white shadow-panel transition-opacity duration-200 rtl:translate-x-1/2",
              notice ? "opacity-100" : "opacity-0",
            )}
            data-role="question-notice"
          >
            {notice}
          </div>
        </section>
      </div>
      )}
    </div>
  );
}

/**
 * The line under the top bar: the part's name and its instruction cut to one line (lead review 2026-12-14: the
 * questions need the room). When the wording does not fit, "Show all" opens the whole German instruction over the page
 * (the page under it keeps its size, so no question page is measured again); "Show less", Escape or a click elsewhere
 * closes it.
 */
function InstructionStrip({ label, instruction }: { label: string | null; instruction: string | null }) {
  const s = useT("examShell");
  const [open, setOpen] = useState(false);
  const [clamped, setClamped] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLDivElement>(null);

  // Whether the one line cuts the wording (measured again when the window changes).
  useLayoutEffect(() => {
    const el = textRef.current;
    if (!el || open) return;
    const read = () => setClamped(el.scrollHeight > el.clientHeight + 1);
    read();
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(read);
    ro?.observe(el);
    return () => ro?.disconnect();
  }, [open, instruction]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (e.target instanceof Node && boxRef.current?.contains(e.target)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (!label && !instruction) return null;
  return (
    <div className="relative h-[46px] flex-none">
      <div
        ref={boxRef}
        className={cn(
          "flex items-start gap-3 py-2.5",
          READING_GUTTER,
          open && "absolute inset-x-0 top-0 z-30 rounded-b-[18px] bg-ex-bg pb-4 shadow-[0_14px_34px_#1d232938]",
        )}
        data-role="part-header"
      >
        {label ? (
          <span lang="de" className="mt-px shrink-0 whitespace-nowrap rounded-full border border-ex-line bg-white px-3 py-0.5 font-exam-head text-[13.5px] font-semibold text-ex-ink">
            {label}
          </span>
        ) : null}
        {instruction ? (
          <div
            ref={textRef}
            lang="de"
            className={cn("min-w-0 flex-1 whitespace-pre-line text-[16px] font-semibold leading-[26px] text-ex-soft", !open && "line-clamp-1")}
            data-role="set-instruction"
          >
            {instruction}
          </div>
        ) : null}
        {instruction && (clamped || open) ? (
          <button
            type="button"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
            className="h-[26px] shrink-0 whitespace-nowrap rounded-full border border-ex-ink bg-white px-3 font-exam-head text-[13.5px] font-semibold text-ex-ink hover:bg-ex-empty focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ex-teal"
            data-role="instruction-toggle"
          >
            {open ? s("showLess") : s("showAll")}
          </button>
        ) : null}
      </div>
    </div>
  );
}
