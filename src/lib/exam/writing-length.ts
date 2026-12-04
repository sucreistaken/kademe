/**
 * How long a written answer should be, as a writing task states it.
 *
 * The school's own tasks give a range (`minWords` and `maxWords`). An official
 * task is never edited, so it keeps what it prints, and no number is made up
 * for it:
 *
 *  - "mindestens 150 Wörter": `minWords` alone (MIN),
 *  - "circa 80 Wörter": `aboutWords` alone (ABOUT),
 *  - no length printed: none of the three fields (NONE).
 *
 * Every reader of a writing task (candidate screen, grading prompt, length
 * flag, template check) goes through `writingLength`, so a task with both
 * `minWords` and `maxWords` reads exactly as before.
 */
export type WritingLength =
  | { kind: "RANGE"; min: number; max: number }
  | { kind: "MIN"; min: number }
  | { kind: "ABOUT"; about: number }
  | { kind: "NONE" };

/** The length fields of a WRITING content. */
export type WritingLengthFields = { minWords?: number; maxWords?: number; aboutWords?: number };

const isNumber = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

export function writingLength(c: WritingLengthFields): WritingLength {
  if (isNumber(c.minWords) && isNumber(c.maxWords)) return { kind: "RANGE", min: c.minWords, max: c.maxWords };
  if (isNumber(c.minWords)) return { kind: "MIN", min: c.minWords };
  if (isNumber(c.aboutWords)) return { kind: "ABOUT", about: c.aboutWords };
  return { kind: "NONE" };
}

/** The fewest words a writing task may ask for (house rule, as for a range). */
export const WRITING_MIN_WORDS = 10;

/**
 * Whether the length fields are one of the four shapes with sensible numbers.
 * A range keeps exactly the rule it always had (minimum at least 10, maximum
 * above it); a minimum or an approximate length is a whole number of at least
 * 10; `aboutWords` never comes with `minWords` or `maxWords`, and `maxWords`
 * never comes alone. Not sensible is the bank's `WRITING_RANGE` problem.
 */
export function writingLengthSensible(c: WritingLengthFields): boolean {
  const has = (v: unknown) => v !== undefined;
  const whole = (v: unknown) => isNumber(v) && Number.isInteger(v) && v >= WRITING_MIN_WORDS;
  if (has(c.minWords) && has(c.maxWords)) {
    if (has(c.aboutWords)) return false;
    // The rule a range always had, unchanged for the existing tasks.
    return isNumber(c.minWords) && isNumber(c.maxWords) && !(c.minWords < WRITING_MIN_WORDS || c.maxWords <= c.minWords);
  }
  if (has(c.maxWords)) return false;
  if (has(c.minWords)) return !has(c.aboutWords) && whole(c.minWords);
  if (has(c.aboutWords)) return whole(c.aboutWords);
  return true;
}

/**
 * The number a written answer's length is measured against (the TOO_SHORT flag,
 * the few-words rule): the minimum, or the approximate length of a "circa N"
 * task. None when the task gives no length.
 */
export function lengthReference(l: WritingLength): number | undefined {
  if (l.kind === "RANGE" || l.kind === "MIN") return l.min;
  if (l.kind === "ABOUT") return l.about;
  return undefined;
}

/** In English, for tool messages and logs: "40-60 words", "at least 150 words", "about 80 words", "no word count". */
export function describeWritingLength(l: WritingLength): string {
  switch (l.kind) {
    case "RANGE":
      return `${l.min}-${l.max} words`;
    case "MIN":
      return `at least ${l.min} words`;
    case "ABOUT":
      return `about ${l.about} words`;
    case "NONE":
      return "no word count";
  }
}

/** A short, language-free label for a panel line: "40-60", "≥ 150", "≈ 80", or null when the task gives no length. */
export function writingLengthLabel(l: WritingLength): string | null {
  switch (l.kind) {
    case "RANGE":
      return `${l.min}-${l.max}`;
    case "MIN":
      return `≥ ${l.min}`;
    case "ABOUT":
      return `≈ ${l.about}`;
    case "NONE":
      return null;
  }
}

/** The length fields that are set, copied one by one (the candidate's view is a whitelist, see `safe.ts`). */
export function writingLengthFields(c: WritingLengthFields): WritingLengthFields {
  return {
    ...(c.minWords !== undefined ? { minWords: c.minWords } : {}),
    ...(c.maxWords !== undefined ? { maxWords: c.maxWords } : {}),
    ...(c.aboutWords !== undefined ? { aboutWords: c.aboutWords } : {}),
  };
}
