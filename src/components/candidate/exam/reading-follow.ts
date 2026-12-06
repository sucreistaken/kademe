/*
 * A Teil reading part page keeps several texts in one scrolling pane on the left and all questions on the right
 * (ReadingTexts). When the candidate moves into a question whose text is not the one in view, the pane brings that
 * text to its top (lead, 2026-12-07). Pure, so the rule is tested without a browser; ReadingPane.tsx measures and
 * scrolls.
 */

/** The text a question is asked under: the key of the block whose questions include it, or null (no such block). */
export function readingBlockOf(blocks: ReadonlyArray<{ key: string; sequences: readonly number[] }>, sequence: number): string | null {
  return blocks.find((b) => b.sequences.includes(sequence))?.key ?? null;
}

/** A vertical stretch in screen pixels. */
export type Span = { top: number; bottom: number };

/**
 * Whether a text block counts as in view in the pane's visible stretch (below its note tools): the whole block shows,
 * or it fills at least half of the view (a long text the candidate is reading in). A block of which only a line or two
 * shows is not in view.
 */
export function blockInView(block: Span, view: Span): boolean {
  const viewHeight = view.bottom - view.top;
  if (viewHeight <= 0) return true;
  const visible = Math.min(block.bottom, view.bottom) - Math.max(block.top, view.top);
  if (visible <= 0) return false;
  const blockHeight = block.bottom - block.top;
  return visible >= blockHeight - 1 || visible >= viewHeight / 2;
}

/** The pane's scroll position that puts the block's top at the top of the view, never above the start. */
export function scrollTopFor(scrollTop: number, block: Span, view: Span): number {
  return Math.max(0, Math.round(scrollTop + block.top - view.top));
}
