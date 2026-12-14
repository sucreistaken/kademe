/*
 * The 2026-12-14 exam look for the listening, writing and speaking screens (prototype "Kademe sınav denemesi"): cream
 * ground, white cards, a yellow pill for the one main action (ink text, never white), an ink outlined pill for the
 * second one. An unanswered slot is yellow, an answered one blue: answered or not, never right or wrong.
 * The colours are the `--color-ex-*` tokens of globals.css, so these classes work inside and outside `.exam-theme`.
 */

const PILL =
  "inline-flex items-center justify-center gap-2 rounded-full font-exam-head font-semibold whitespace-nowrap text-ex-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ex-teal disabled:cursor-default";

/** The one main action: a yellow pill with ink text. */
export const EX_GO = `${PILL} h-[38px] px-[19px] text-[15px] bg-ex-yellow hover:bg-[#ffe04f] disabled:bg-[#e6e2d8] disabled:text-[#59626a]`;
/** The same, large (the speaking panel's start button). */
export const EX_GO_LG = `${PILL} h-12 px-6 text-[17px] bg-ex-yellow hover:bg-[#ffe04f] disabled:bg-[#e6e2d8] disabled:text-[#59626a]`;
/** A second action: an ink outlined pill on white. */
export const EX_SEC = `${PILL} h-[38px] px-[19px] text-[15px] border-[1.5px] border-ex-ink bg-white hover:bg-ex-bg disabled:border-transparent disabled:bg-[#e6e2d8] disabled:text-[#59626a]`;
/** A white card on the cream ground. */
export const EX_CARD = "rounded-[20px] bg-white shadow-[0_1px_3px_#1d23291f]";
/** An answer slot still open (yellow) and one answered (blue). */
export const EX_EMPTY = "border border-ex-empty-line bg-ex-empty";
export const EX_DONE = "border border-ex-done-line bg-ex-done";
/** A calm warning: yellow soft with ink text (never red). */
export const EX_WARN = "rounded-[16px] border border-ex-empty-line bg-ex-empty px-4 py-3 text-ex-ink";

/** The bars of a waveform: fixed heights (25 to 100 %) so a static wave looks like a recording, not a meter. */
export const WAVE_HEIGHTS: readonly number[] = Array.from({ length: 30 }, (_, i) => 25 + Math.round(75 * Math.abs(Math.sin(i * 1.7) * Math.cos(i * 0.45))));
