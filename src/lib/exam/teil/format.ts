import { courseUnits } from "../course/units";
import { textGapKindOf, type ItemContent, type ItemKey, type ItemType } from "../types";
import type { TeilFormat } from "./types";

/** Teil formats the engine has no item type for yet. */
export const TEIL_FORMATS_NOT_BUILT: readonly TeilFormat[] = ["FORM", "DIALOG"];

/** Skill tag of a sentence-gap (matching of removed sentences to gaps) reading item. */
const SENTENCE_GAP_SKILL_TAG = "reading.structure";

/** The Teil format of a bank item, or null when the engine has no such format yet (FORM, DIALOG) or the item fits none. */
export function teilFormatOf(item: { type: ItemType; skillTag: string; content: ItemContent }): TeilFormat | null {
  const c = item.content;
  switch (item.type) {
    case "SINGLE_CHOICE":
      return c.kind === "CHOICE" && c.options.length === 3 && c.pick === undefined ? "MC3" : null;
    case "MATCHING":
      return item.skillTag === SENTENCE_GAP_SKILL_TAG ? "SENTENCE_GAP" : "MATCH";
    case "TRUE_FALSE_NG":
      return c.kind === "TFNG" && c.twoWay ? "TF" : "TFN";
    case "SHORT_TEXT":
      return "SHORT";
    case "GAP_FILL": {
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
      return "AUDIO";
    default:
      return null;
  }
}

/** The scored units of an item: `courseUnits`, but one for a writing or speaking task. */
export function teilUnits(item: { type: ItemType; content: ItemContent; key: ItemKey }): number {
  if (item.content.kind === "WRITING" || item.content.kind === "SPEAKING") return 1;
  return courseUnits(item);
}
