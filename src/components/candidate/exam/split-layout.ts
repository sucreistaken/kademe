/*
 * Two columns in ONE page scroll on a computer (owner 2026-12-10; the Hören page is the model, its player on one side
 * and its questions on the other). From the `lg` width (1024px, so a 1366 x 768 laptop and a tablet held sideways get
 * it) a reading text stands beside its question, a writing task beside its answer box, a speaking task beside its
 * recorder. Neither column has a scroll or a fixed height of its own.
 *
 * Not for a Teil reading part page any more: since 2026-12-11 (mockup approved by the user and the school owner) that
 * page never scrolls, its text pane is the one thing that does and its questions come in pages that fit
 * (ReadingPartPage, question-pages.ts). The rule here stays for every other split page: a reading question outside a
 * Teil part, a writing or speaking task.
 *
 * The column that fits in the visible height sticks just under the top bar, so while the candidate scrolls the longer
 * one the shorter one stays in view. When both are taller than the view neither sticks (a stuck column taller than the
 * view would hide its own end); when both fit, the whole row is in view and nothing needs to stick.
 *
 * Pure, so the rule is tested without a browser; use-sticky-split.ts measures the columns and the bars.
 */

/**
 * How wide the exam's text, group and task screens are, and their bars with them (ExamTopBar, the exam bar of
 * StepFooter spells the same number): the computer's width up to 1280px, so a 1366, 1512 or 1920 px screen is not a
 * narrow column between empty margins, while the text column keeps a reading measure of about 700px.
 */
export const WIDE = "max-w-[1280px]";

/**
 * A reading or task page: below lg the one column keeps the reading measure it had (760px, a tablet held upright, a
 * small window); from lg the two columns take the WIDE width.
 */
export const SPLIT_PAGE = "max-w-[760px] lg:max-w-[1280px]";

/** The measure of a part's header and a set's instruction over the columns: about the text column's width. */
export const HEADER_MEASURE = "max-w-[760px]";

/** The two columns of a split row: `start` is the text or the task, `end` its questions or its answer. */
export type SplitSide = "start" | "end";

/** The gap a stuck column keeps from the top bar above it and the bottom bar below it. */
export const STICK_GAP = 16;

/**
 * The room a stuck column has: the window under the top bar and above the bottom bar's room (`bottomSpace`, the
 * measured `--step-footer-space`), less the gap at each end.
 */
export function stickRoom(m: { windowHeight: number; topBar: number; bottomSpace: number }): number {
  return Math.max(0, m.windowHeight - m.topBar - m.bottomSpace - 2 * STICK_GAP);
}

/** Where a stuck column's top sits: under the top bar, with the gap. */
export const stickTop = (topBar: number): number => Math.round(topBar + STICK_GAP);

/**
 * Which column sticks, from their measured heights: the one that fits in `room` while the other does not. Both fit, or
 * neither: none. A column with no height (not drawn yet) never sticks.
 */
export function stickySide(heights: { start: number; end: number }, room: number): SplitSide | null {
  if (!(room > 0)) return null;
  const fits = (h: number) => h > 0 && h <= room;
  const start = fits(heights.start);
  const end = fits(heights.end);
  if (start === end) return null;
  return start ? "start" : "end";
}

/**
 * The height of a page that fills the window between the bars (a Teil reading or listening page, the writing page):
 * the window less the top bar (rounded up, so a fraction of a pixel never makes the document scroll) and less the
 * bottom bar. `--step-footer-space` is the bar's height plus a 24px gap (footerSpace), so the gap is given back. The
 * bottom bar draws no spacer under such a page (ExamBottomBar `spacer`), so the document is exactly the window.
 */
export function fillHeight(topBar: number): string {
  return `calc(100dvh - ${Math.ceil(topBar)}px - var(--step-footer-space, 112px) + 24px)`;
}
