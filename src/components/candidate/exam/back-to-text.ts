/*
 * The floating "back" button of a page in one scroll (owner 2026-12-10: one page, one scroll, "a button back to the
 * place they were, or to the top"). When the candidate has scrolled down so far that the text of the question they
 * work on is out of view, a button takes them to the top of that text; after that it offers the way back to the exact
 * place they left. Pure, so the rules are tested without a browser; BackToText.tsx measures and scrolls.
 *
 * The page marks a text (or a writing or speaking task) with `data-back-anchor="<key>"` and each question under it
 * with `data-back-for="<key>"`. A Teil reading part page marks nothing since 2026-12-11: its text is always in view
 * beside or above its questions (ReadingPartPage), so the button never shows there.
 */

/** A vertical stretch in screen pixels. */
export type Span = { top: number; bottom: number };

/** How many pixels of a text must show for it to count as in view: a line or two is not reading room. */
export const MIN_VISIBLE = 96;

const visible = (box: Span, view: Span) => Math.min(box.bottom, view.bottom) - Math.max(box.top, view.top);

/**
 * The text whose question the candidate works on: the question they last touched (focus, a click) while it is still
 * on screen, else the first question with at least a line of it on screen. Null when no question shows.
 */
export function workingText(
  questions: ReadonlyArray<{ id: string; text: string; box: Span }>,
  touched: string | null,
  view: Span,
): string | null {
  const shown = questions.filter((q) => visible(q.box, view) >= Math.min(32, q.box.bottom - q.box.top));
  return (touched !== null ? shown.find((q) => q.id === touched) : undefined)?.text ?? shown[0]?.text ?? null;
}

/** Whether a text is out of view: less of it shows than `MIN_VISIBLE` (or than the whole of a shorter text). */
export function textOutOfView(text: Span, view: Span): boolean {
  return visible(text, view) < Math.min(MIN_VISIBLE, text.bottom - text.top);
}

/**
 * What the button is doing. `auto`: it offers the text when that is out of view. `return`: the candidate went to the
 * text from scroll position `y`; the button offers the way back until they use it or scroll back there themselves
 * (`left`: they have been away from `y`, so coming near it again means they are back).
 */
export type BackState = { mode: "auto" } | { mode: "return"; y: number; text: string; left: boolean };

export type BackEvent = { type: "toText"; y: number; text: string } | { type: "scrolled"; y: number } | { type: "returned" } | { type: "reset" };

/** Away from the place they left: more than this far. Back at it: closer than `NEAR`. */
const AWAY = 160;
const NEAR = 48;

export function backReduce(state: BackState, event: BackEvent): BackState {
  switch (event.type) {
    case "toText":
      return { mode: "return", y: event.y, text: event.text, left: false };
    case "scrolled": {
      if (state.mode !== "return") return state;
      const distance = Math.abs(event.y - state.y);
      if (!state.left) return distance > AWAY ? { ...state, left: true } : state;
      return distance < NEAR ? { mode: "auto" } : state;
    }
    case "returned":
    case "reset":
      return state.mode === "auto" ? state : { mode: "auto" };
  }
}

/** The button on screen: back to the text, back to the question, or none. */
export function backButton(state: BackState, outOfView: boolean): "text" | "question" | null {
  if (state.mode === "return") return "question";
  return outOfView ? "text" : null;
}
