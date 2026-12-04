import { isTeilLevel, teilPart } from "./template";

/**
 * Whether a Teil exam may serve a set: its format is a component of its part.
 *
 * When two providers feed one part with different formats, the part takes one
 * of them and the other provider's sets "stay in the bank unserved" (spec,
 * "Correcting the template"). Such an OFFICIAL or PUBLISHER set is imported
 * with `"waive": ["FORMAT_NOT_IN_PART"]` and this predicate keeps it out of
 * every draw and out of the coverage report. It is read off the template, so
 * no column can disagree with it: a template correction that adds the format to
 * the part serves the set, one that removes a format stops serving its sets.
 * The set's status (APPROVED) is checked apart from this.
 */
export function isServedTeilSet(set: { level: string; part: string; format: string }): boolean {
  const part = isTeilLevel(set.level) ? teilPart(set.level, set.part) : undefined;
  return part !== undefined && part.components.some((c) => c.format === set.format);
}
