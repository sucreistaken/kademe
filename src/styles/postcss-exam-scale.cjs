/**
 * PostCSS plugin: lets the candidate exam be drawn a little smaller, all in the same proportions (user review
 * 2026-12-14: "zoom out a little", everything at 85 % of the prototype's sizes, without CSS zoom, whose
 * lengths the pages' height maths would read wrong).
 *
 * The exam's components size many things with Tailwind's arbitrary values in px or rem (`text-[15px]`,
 * `rounded-[14px]`, `h-[34px]`, `max-w-[34rem]`). Tailwind writes those as plain lengths, which no variable can
 * scale. This plugin runs after Tailwind and rewrites such a length into `calc(<length> * var(--exam-scale, 1))`,
 * only in utilities whose own arbitrary value is that px or rem length, and only for size properties (font size,
 * line height, radius, width and height, padding, margin, gaps, offsets). Border widths, shadows, outlines and
 * anything measured against the window (vh, %, calc, var) stay as they are.
 *
 * Outside the exam `--exam-scale` is not set, so the fallback 1 keeps every other screen exactly as it was. The exam
 * sets it (globals.css, `html:has(.exam-theme)`), together with Tailwind's `--spacing` and the type and radius tokens.
 */

/** A utility whose arbitrary value is a plain length: `text-\[15px\]`, `h-\[13\.5px\]`, `max-w-\[34rem\]`. */
const ARBITRARY_LENGTH = /\\\[-?[0-9\\.]+(?:px|rem)\\\]/;

/** The properties that scale: sizes of type, boxes and the space between them, never border widths or shadows. */
const SCALED_PROPS =
  /^(?:font-size|line-height|--tw-leading|border(?:-(?:top|bottom|start|end)(?:-(?:left|right|start|end))?)?-radius|(?:min-|max-)?(?:width|height|inline-size|block-size)|padding(?:-.+)?|margin(?:-.+)?|gap|row-gap|column-gap|top|right|bottom|left|inset(?:-.+)?|flex-basis|scroll-margin(?:-.+)?)$/;

/** A single length and nothing else ("15px", "-3px", "1.5rem"). */
const PLAIN_LENGTH = /^-?(?:\d+|\d*\.\d+)(?:px|rem)$/;

/** The value an exam-scaled declaration gets, or null when it stays as it is. */
function scaledValue(selector, prop, value) {
  if (!ARBITRARY_LENGTH.test(selector)) return null;
  if (!SCALED_PROPS.test(prop)) return null;
  const v = value.trim();
  const important = / !important$/.test(v);
  const bare = important ? v.slice(0, -" !important".length).trim() : v;
  if (!PLAIN_LENGTH.test(bare)) return null;
  return `calc(${bare} * var(--exam-scale, 1))${important ? " !important" : ""}`;
}

function examScale() {
  return {
    postcssPlugin: "kademe-exam-scale",
    Declaration(decl) {
      const rule = decl.parent;
      if (!rule || rule.type !== "rule" || !rule.selector) return;
      const next = scaledValue(rule.selector, decl.prop, decl.value);
      if (next !== null) decl.value = next;
    },
  };
}
examScale.postcss = true;

module.exports = examScale;
module.exports.scaledValue = scaledValue;
