import { courseUnits } from "../course/units";
import { FORM_SKILL_TAG, textGapKindOf, type ItemContent, type ItemKey, type ItemType } from "../types";
import type { TeilFormat } from "./types";

/**
 * Teil formats the engine has no item type for yet. A part made only of them is deferred (config.ts `isDeferredPart`).
 * Empty since step 6 built DIALOG; a dialogue part without stock is deferred at invite time instead (stock.ts D10).
 */
export const TEIL_FORMATS_NOT_BUILT: readonly TeilFormat[] = [];

/** The format of a single-choice item by its number of options. */
const CHOICE_FORMATS: Partial<Record<number, TeilFormat>> = { 2: "MC2", 3: "MC3", 4: "MC4" };

/** Skill tag of a sentence-gap (matching of removed sentences to gaps) reading item. */
const SENTENCE_GAP_SKILL_TAG = "reading.structure";

/** The Teil format of a bank item, or null when the item fits none. A speaking task with `dialog` is a DIALOG. */
export function teilFormatOf(item: { type: ItemType; skillTag: string; content: ItemContent }): TeilFormat | null {
  const c = item.content;
  switch (item.type) {
    case "SINGLE_CHOICE":
      if (c.kind !== "CHOICE" || c.pick !== undefined) return null;
      // Five or more options is no format (check.ts says so in its refusal).
      return CHOICE_FORMATS[c.options.length] ?? null;
    case "MATCHING":
      return item.skillTag === SENTENCE_GAP_SKILL_TAG ? "SENTENCE_GAP" : "MATCH";
    case "TRUE_FALSE_NG":
      return c.kind === "TFNG" && c.twoWay ? "TF" : "TFN";
    case "SHORT_TEXT":
      return "SHORT";
    case "GAP_FILL": {
      // A form: typed fields only. Read before the text kinds, which a form never is.
      if (item.skillTag === FORM_SKILL_TAG) return c.kind === "GAP" && c.gaps.length > 0 && c.gaps.every((g) => !g.choices) ? "FORM" : null;
      const kind = textGapKindOf(item);
      if (kind === "WORDBANK") return "WORDBANK";
      if (kind === "CLOZE" && c.kind === "GAP" && c.gaps.length > 0) {
        if (c.gaps.every((g) => g.choices?.length === 3)) return "CLOZE_MC3";
        if (c.gaps.every((g) => g.choices?.length === 4)) return "CLOZE_MC4";
      }
      return null;
    }
    case "WRITING_PROMPT":
      return "TEXT";
    case "SPEAKING_PROMPT":
      return c.kind === "SPEAKING" && c.dialog ? "DIALOG" : "AUDIO";
    default:
      return null;
  }
}

/** The scored units of an item: `courseUnits` (a form: its fields), but one for a writing or speaking task. */
export function teilUnits(item: { type: ItemType; content: ItemContent; key: ItemKey }): number {
  if (item.content.kind === "WRITING" || item.content.kind === "SPEAKING") return 1;
  return courseUnits(item);
}
