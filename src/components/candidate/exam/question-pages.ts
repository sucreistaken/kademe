/*
 * The Teil reading page (owner and user, approved 2026-12-11; replaces the 2026-12-10 "one page scroll" rule for these
 * pages): the page itself never scrolls, only the text pane does, and the questions never scroll: they come in pages
 * of as many WHOLE questions as fit the question pane's real height. A page never mixes two texts and never cuts a
 * question. Pure, so the rule is tested without a browser; ReadingPartPage measures the rendered heights.
 */

/** One question as the pagination sees it: its sequence, the text (block) it is asked about, its rendered height. */
export type QuestionBox = { sequence: number; block: string; height: number };

/**
 * Greedy pages in page order: a question joins the page while the page's height (heights plus `gap` between them)
 * stays within `available`. A new text starts a new page. A question taller than `available` is a page of its own
 * (the pane then lets that one question scroll rather than cut it).
 */
export function paginateQuestions(boxes: readonly QuestionBox[], available: number, gap: number): number[][] {
  const pages: number[][] = [];
  let cur: number[] = [];
  let used = 0;
  let block: string | null = null;
  for (const b of boxes) {
    const h = Math.max(0, b.height);
    if (cur.length > 0 && (b.block !== block || used + gap + h > available)) {
      pages.push(cur);
      cur = [];
      used = 0;
    }
    used += cur.length > 0 ? gap + h : h;
    cur.push(b.sequence);
    block = b.block;
  }
  if (cur.length > 0) pages.push(cur);
  return pages;
}

/** The height a page takes: its questions' heights and the gaps between them. */
export function pageHeight(page: readonly number[], heightOf: ReadonlyMap<number, number>, gap: number): number {
  return page.reduce((sum, s, i) => sum + (heightOf.get(s) ?? 0) + (i > 0 ? gap : 0), 0);
}

/**
 * Whether the pages still fit with the heights as they are now (an answer can make a question a little taller or
 * shorter): every page of two or more questions within `available`, never a page across two texts. A page of one
 * question always fits (it scrolls if it must). Pages that still fit are kept, so questions do not jump between pages
 * while the candidate answers.
 */
export function pagesFit(
  pages: readonly (readonly number[])[],
  boxes: readonly QuestionBox[],
  available: number,
  gap: number,
): boolean {
  const heightOf = new Map(boxes.map((b) => [b.sequence, b.height]));
  const blockOf = new Map(boxes.map((b) => [b.sequence, b.block]));
  const seen = pages.flat();
  if (seen.length !== boxes.length || boxes.some((b) => !seen.includes(b.sequence))) return false;
  return pages.every(
    (p) => p.length > 0 && p.every((s) => blockOf.get(s) === blockOf.get(p[0])) && (p.length === 1 || pageHeight(p, heightOf, gap) <= available + 0.5),
  );
}

/** Whether two paginations are the same. */
export function samePages(a: readonly (readonly number[])[], b: readonly (readonly number[])[]): boolean {
  return a.length === b.length && a.every((p, i) => p.length === b[i].length && p.every((s, j) => s === b[i][j]));
}

/** The page that holds `sequence` (the first page when none does). */
export function pageIndexOf(pages: readonly (readonly number[])[], sequence: number): number {
  return Math.max(0, pages.findIndex((p) => p.includes(sequence)));
}

/**
 * Before anything is measured (the server's markup, the first paint): one page per text, so the first screen shows the
 * text asked about and its questions only.
 */
export function pagesByBlock(boxes: ReadonlyArray<Pick<QuestionBox, "sequence" | "block">>): number[][] {
  const pages: number[][] = [];
  let block: string | null = null;
  for (const b of boxes) {
    if (pages.length === 0 || b.block !== block) pages.push([]);
    pages[pages.length - 1].push(b.sequence);
    block = b.block;
  }
  return pages;
}

/**
 * The question pages not opened yet (`seen`: the sequences that have been on screen). A candidate never leaves a part
 * without having seen every page of it (user rule 2026-12-11): Next on the last page opens the first of these instead.
 */
export function unseenPages(pages: readonly (readonly number[])[], seen: ReadonlySet<number>): number[][] {
  return pages.filter((p) => p.some((s) => !seen.has(s))).map((p) => [...p]);
}

/** "1-3", "4" or "1, 6": question numbers as a header or a notice says them. */
export function numbersText(numbers: readonly number[]): string {
  const sorted = [...new Set(numbers)].sort((a, b) => a - b);
  if (sorted.length <= 1) return String(sorted[0] ?? "");
  const run = sorted.every((n, i) => i === 0 || n === sorted[i - 1] + 1);
  return run ? `${sorted[0]}-${sorted[sorted.length - 1]}` : sorted.join(", ");
}

/** Below this width the text stands above its questions (a tablet held upright); from it, side by side. */
export const READING_WIDE_MIN = 1000;

/** The share of the middle the question band takes while it is paginated on a narrow screen. */
export const STACKED_PAGING_SHARE = 0.5;
/** The question band on a narrow screen never takes less than this share of the middle. */
export const STACKED_MIN_SHARE = 0.35;

/**
 * The room the questions are paginated in: the question pane's height less its own header and footer (`chrome`). On
 * a narrow screen the band is first given half of the middle, then shrunk to its tallest page (`stackedBand`).
 */
export function pagingRoom(m: { middle: number; chrome: number; stacked: boolean }): number {
  const pane = m.stacked ? m.middle * STACKED_PAGING_SHARE : m.middle;
  return Math.max(0, pane - m.chrome);
}

/**
 * On a narrow screen the question band is only as tall as its tallest page (with its header and footer), at least
 * `STACKED_MIN_SHARE` of the middle and never more than the room it was paginated in; the text gets the rest.
 */
export function stackedBand(m: { pages: readonly (readonly number[])[]; boxes: readonly QuestionBox[]; gap: number; chrome: number; middle: number }): number {
  const heightOf = new Map(m.boxes.map((b) => [b.sequence, b.height]));
  const tallest = m.pages.reduce((max, p) => Math.max(max, pageHeight(p, heightOf, m.gap)), 0);
  const min = m.middle * STACKED_MIN_SHARE;
  const max = m.middle * STACKED_PAGING_SHARE;
  return Math.round(Math.max(min, Math.min(max, tallest + m.chrome)));
}

/** The text sizes of the "A A A" control in px, for the text and its questions. The first is the default. */
export const TEXT_SIZES = [17, 19, 21] as const;
export type TextSize = (typeof TEXT_SIZES)[number];

/** The session key the chosen size is kept under, per attempt (its link token). */
export const textSizeKey = (token: string) => `kademe.textSize.${token}`;

/** The stored size, or the default for anything else (nothing stored, a value from an older build). */
export function readTextSize(raw: string | null | undefined): TextSize {
  const n = Number(raw);
  return (TEXT_SIZES as readonly number[]).includes(n) ? (n as TextSize) : TEXT_SIZES[0];
}

/** The letter a text of a part page goes by: A, B, C ... (its place among the page's texts, from 0). */
export const textLetter = (index: number): string => String.fromCharCode(65 + (index % 26));
