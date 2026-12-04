import type { ItemContent, ItemKey, ItemType } from "../types";
import { describeWritingLength, writingLength } from "../writing-length";
import { TEIL_FORMATS_NOT_BUILT, teilFormatOf, teilUnits } from "./format";
import { isTeilLevel, teilPart } from "./template";
import type { TeilFormat } from "./types";

export type CheckableSet = {
  level: string;
  part: string;
  format: string;
  source: "OFFICIAL" | "PUBLISHER" | "SCHOOL" | "AI";
  stimuli: Array<{
    ref: string;
    body: string;
    maxPlays: number | null;
    hasRecording: boolean;
    hasScript: boolean;
    seconds: number | null;
  }>;
  items: Array<{ type: ItemType; skillTag: string; content: ItemContent; key: ItemKey; stimulus: string | null }>;
};

export type TeilIssueCode =
  | "UNKNOWN_PART"
  | "FORMAT_NOT_IN_PART"
  | "FORMAT_NOT_BUILT"
  | "ITEM_FORMAT"
  | "EMPTY"
  | "UNKNOWN_STIMULUS"
  | "NO_AUDIO_SOURCE"
  | "UNITS"
  | "WORDS"
  | "PLAYS"
  | "CLIP_SECONDS";

export type TeilIssue = { code: TeilIssueCode; message: string };

/**
 * Template issues an OFFICIAL or PUBLISHER set file may name in `waive`. FORMAT_NOT_IN_PART: the part takes its
 * format from another provider, and the set goes into the bank unserved (spec, "Correcting the template";
 * `isServedTeilSet`). Never waived for an AI or SCHOOL set.
 */
export const TEIL_WAIVABLE_ISSUES = ["FORMAT_NOT_IN_PART"] as const satisfies readonly TeilIssueCode[];

/** Whitespace-separated tokens that contain a letter or a digit. */
export const wordCount = (text: string): number =>
  text.split(/\s+/).filter((t) => /[\p{L}\p{N}]/u.test(t)).length;

export function checkTeilSet(set: CheckableSet): TeilIssue[] {
  const issues: TeilIssue[] = [];
  const add = (code: TeilIssueCode, message: string) => issues.push({ code, message });

  const part = isTeilLevel(set.level) ? teilPart(set.level, set.part) : undefined;
  if (!part) {
    add("UNKNOWN_PART", `No part ${set.part} at level ${set.level}`);
    return issues;
  }
  const component = part.components.find((c) => c.format === set.format);
  if (!component) {
    add("FORMAT_NOT_IN_PART", `Format ${set.format} is not a component of ${set.level} ${set.part}`);
    // The template binds AI and school sets in every field. An official or publisher set of another provider's format
    // may still go into the bank unserved (`waive`, see served.ts), so the rest of its checks still run.
    if (set.source === "AI" || set.source === "SCHOOL") return issues;
  }
  const format = set.format as TeilFormat;
  if (TEIL_FORMATS_NOT_BUILT.includes(format)) {
    add("FORMAT_NOT_BUILT", `Format ${format} has no item type in the engine yet`);
    return issues;
  }

  if (set.items.length === 0) add("EMPTY", "The set has no items");

  set.items.forEach((item, i) => {
    const f = teilFormatOf(item);
    if (f !== format) add("ITEM_FORMAT", `Item ${i + 1} is ${f ?? "no Teil format"}, the set is ${format}`);
  });

  const refs = new Set(set.stimuli.map((s) => s.ref));
  set.items.forEach((item, i) => {
    if (item.stimulus !== null && !refs.has(item.stimulus)) {
      add("UNKNOWN_STIMULUS", `Item ${i + 1} points at stimulus "${item.stimulus}", which the set does not have`);
    }
  });

  if (part.skill === "H") {
    for (const s of set.stimuli) {
      if (!s.hasRecording && !s.hasScript) {
        add("NO_AUDIO_SOURCE", `Clip "${s.ref}" has neither a recording nor a transcript`);
      }
    }
  }

  // Official and publisher sets keep their own counts, lengths and plays; the template binds AI and school sets.
  if (set.source !== "AI" && set.source !== "SCHOOL") return issues;
  if (!component) return issues;

  const units = set.items.reduce((n, item) => n + teilUnits(item), 0);
  if (units !== component.units) add("UNITS", `The set has ${units} scored units, ${set.level} ${set.part} ${format} needs ${component.units}`);

  if (part.words) {
    const { min, max, per } = part.words;
    const outside = (n: number) => n < min || n > max;
    if (per === "TEXT") {
      for (const s of set.stimuli) {
        const n = wordCount(s.body);
        if (outside(n)) add("WORDS", `Text "${s.ref}" has ${n} words, the range is ${min}-${max}`);
      }
    } else if (per === "TOTAL") {
      const n = set.stimuli.reduce((sum, s) => sum + wordCount(s.body), 0);
      if (outside(n)) add("WORDS", `The texts have ${n} words in total, the range is ${min}-${max}`);
    } else {
      set.items.forEach((item, i) => {
        const c = item.content;
        if (c.kind !== "WRITING") return;
        const length = writingLength(c);
        if (length.kind !== "RANGE" || length.min !== min || length.max !== max) {
          add("WORDS", `Item ${i + 1} asks for ${describeWritingLength(length)}, the range is ${min}-${max}`);
        }
      });
    }
  }

  if (part.plays !== null) {
    for (const s of set.stimuli) {
      if (s.maxPlays !== part.plays) {
        add("PLAYS", `Clip "${s.ref}" allows ${s.maxPlays ?? "the exam default"} plays, the part needs ${part.plays}`);
      }
    }
  }

  if (part.clipSeconds) {
    const { min, max } = part.clipSeconds;
    for (const s of set.stimuli) {
      if (s.seconds !== null && (s.seconds < min || s.seconds > max)) {
        add("CLIP_SECONDS", `Clip "${s.ref}" is ${s.seconds} s, the range is ${min}-${max} s`);
      }
    }
  }

  return issues;
}
