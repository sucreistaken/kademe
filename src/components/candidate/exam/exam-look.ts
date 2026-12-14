import { cn } from "@/lib/cn";

/*
 * The answer looks of the exam redesign (2026-12-14 prototype "Kademe sınav denemesi"), shared by the reading and
 * grammar contents. An answer slot is yellow while it is empty and blue once it holds an answer: that says answered
 * or not, never right or wrong. A picked option is filled with ink and carries a check.
 */

/**
 * The exam is drawn at this share of the prototype's sizes, all in the same proportions (user review 2026-12-14:
 * "zoom out a little"). The CSS says the same number as `--exam-scale` (globals.css, `html:has(.exam-theme)`), which
 * scales Tailwind's spacing, the type and radius tokens and, through src/styles/postcss-exam-scale.cjs, the
 * components' arbitrary px sizes. Code that mirrors a CSS size in px (a fallback before a bar is measured, a gap the
 * paging sums up) multiplies by it.
 */
export const EXAM_SCALE = 0.85;

/** The exam's sticky header until it is measured: the 56px dark bar (h-14) at the exam scale, and its 1px edge. */
export const EXAM_TOP_BAR_FALLBACK = Math.round(56 * EXAM_SCALE) + 1;

/** The reading text's size for the "A+" step `size` (17, 19, 21: the prototype's px), at the exam scale. */
export const passageSize = (size: number): string => `calc(${size}px * var(--exam-scale, 1))`;

/** The soft shadow of a white card on the cream ground. */
export const CARD_SHADOW = "shadow-[0_1px_3px_#1d23291f]";

/** A white content card (a text, a letter). */
export const PAPER = cn("rounded-[20px] bg-white", CARD_SHADOW);

/** The fill and border of an answer slot: yellow while empty, blue once answered. */
export function slotTone(done: boolean): string {
  return done ? "border-ex-done-line bg-ex-done" : "border-ex-empty-line bg-ex-empty";
}

/** An option nobody picked yet: a white pill with a warm border, ink on hover. */
export const OPTION_IDLE = "border-[#bfb490] bg-white text-ex-ink hover:border-ex-ink hover:shadow-[0_0_0_1px_var(--color-ex-ink)] motion-safe:enabled:hover:-translate-y-px";

/** An option of a question still open (listening true/false rows): the small control itself is yellow, the row stays white. */
export const OPTION_OPEN = "border-ex-empty-line bg-ex-empty text-ex-ink hover:border-ex-ink hover:shadow-[0_0_0_1px_var(--color-ex-ink)] motion-safe:enabled:hover:-translate-y-px";

/**
 * The picked option: the answered blue with ink text and its check, the same look everywhere (user 2026-12-15: "bu siyah
 * olmasın, başta ne kullandıysak burada da olsun"; it used to be filled with ink, white text).
 */
export const OPTION_ON = "border-ex-done-line bg-ex-done font-semibold text-ex-ink";

/**
 * A heading chosen for the text on screen (UX review 2026-12-14): the answered blue with ink text and an ink check, so
 * the list says "answered" the same way as the text's slot, never a heavy ink row.
 */
export const OPTION_DONE = "border-ex-done-line bg-ex-done font-semibold text-ex-ink";

/** An option another slot holds (a heading used for another text): dashed and dimmed, still pickable. */
export const OPTION_USED = "border-dashed border-[#8c815f] bg-transparent text-ex-soft hover:border-ex-ink";

/** The ring of the slot that is open or current. */
export const CURRENT_RING = "shadow-[0_0_0_2px_var(--color-ex-ink)]";

/**
 * A white answer container on the cream ground (colour rule, user 2026-12-14): a question card, a statement row, the
 * situation card. It never carries the answer state; the small control or pill inside it does.
 */
export const ANSWER_CARD = cn("rounded-[14px] border border-ex-line bg-white", CARD_SHADOW);

/** A big thing to click (an advert card): an ink rim and a slight lift on hover, so it reads as clickable. */
export const CLICK_LIFT =
  "hover:border-ex-ink hover:shadow-[0_0_0_1px_var(--color-ex-ink),0_6px_16px_#1d232924] motion-safe:transition-[transform,box-shadow,border-color] motion-safe:hover:-translate-y-0.5";

/** A small state pill ("Empty" yellow, "Answered" or "Answer: ad C" blue): the answer state, never right or wrong. */
export function statePill(done: boolean): string {
  return cn("inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-px text-[13px] font-semibold leading-[1.5] text-ex-ink", slotTone(done));
}

/** A calm cue that there is more ("More text below", "2 more questions"): yellow-soft with ink text, never red. */
export const CUE = "inline-flex items-center gap-2 rounded-full border border-ex-empty-line bg-ex-empty px-3.5 py-1 text-[15px] font-semibold text-ex-ink";

/** A gap in a cloze or word-bank text: a numbered pill, yellow while empty, blue with its word, ringed while it is current. */
export function gapPill(filled: boolean, current: boolean): string {
  return cn(
    "mx-0.5 inline-flex h-[1.9em] items-center justify-center gap-1.5 whitespace-nowrap rounded-[10px] border px-3 align-baseline font-semibold leading-none text-ex-ink transition-shadow disabled:cursor-not-allowed motion-safe:enabled:hover:-translate-y-px",
    filled ? "border-ex-done-line bg-ex-done" : "border-ex-empty-line bg-ex-empty",
    current ? "shadow-[0_0_0_2px_var(--color-ex-ink)]" : "hover:shadow-[0_0_0_2px_var(--color-ex-ink)]",
  );
}
