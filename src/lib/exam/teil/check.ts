import type { ItemContent, ItemKey, ItemType } from "../types";
import { describeWritingLength, writingLength } from "../writing-length";
import { dialogShape } from "./dialog";
import { TEIL_FORMATS_NOT_BUILT, teilFormatOf, teilUnits } from "./format";
import { isTeilLevel, teilPart } from "./template";
import type { TeilFormat } from "./types";

export type CheckableSet = {
  level: string;
  part: string;
  format: string;
  source: "OFFICIAL" | "PUBLISHER" | "SCHOOL" | "AI";
  /** A DIALOG set names the official card it is written on (`TeilSetFile.card`). */
  card?: boolean;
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
  | "CLIP_SECONDS"
  | "DIALOG_ITEMS"
  | "DIALOG_SHAPE"
  | "DIALOG_BRANCH"
  | "DIALOG_LINE_WORDS"
  | "DIALOG_CARD";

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

/** "A  Kurs", "Anzeige B", "Text C: Aushang": a letter label, its words after the label on the same line. */
const LETTER_LABEL = /^\s*((?:\p{L}+\s+)?[A-H])(?:\s*[:.)]\s*|\s{2,}|\s*$)(.*)$/u;
/** "Text 1", "Schild 2 (an der Kasse)": a word and a number alone on the line. A numbered rule "1. ..." is not one. */
const NUMBER_LABEL = /^\s*(\p{L}+\s+[1-9])\s*(?:[:(](.*))?$/u;

/**
 * The texts of a stimulus that holds several labelled short texts (adverts, notices, short news), one per label line
 * with the lines up to the next label; the title before the first label belongs to none. Empty when the body has
 * fewer than two distinct labels: then the whole body is one text.
 */
export function labelledTexts(body: string): Array<{ label: string; text: string }> {
  const blocks: Array<{ label: string; lines: string[] }> = [];
  for (const line of body.split("\n")) {
    const m = LETTER_LABEL.exec(line) ?? NUMBER_LABEL.exec(line);
    if (m) blocks.push({ label: m[1].trim(), lines: [m[2] ?? ""] });
    else blocks.at(-1)?.lines.push(line);
  }
  if (new Set(blocks.map((b) => b.label)).size < 2) return [];
  return blocks.map((b) => ({ label: b.label, text: b.lines.join("\n").trim() }));
}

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
    if (f === format) return;
    const c = item.content;
    // Said plainly, so a transcriber does not try another format for it.
    if (f === null && c.kind === "CHOICE" && c.options.length >= 5) {
      add("ITEM_FORMAT", `Item ${i + 1} has ${c.options.length} options: a choice of five or more options is not built (only MC2, MC3 and MC4 are).`);
    } else {
      add("ITEM_FORMAT", `Item ${i + 1} is ${f ?? "no Teil format"}, the set is ${format}`);
    }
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

  // The turns are always the school's own writing, so the shape binds every DIALOG set, whatever its source (D8).
  if (format === "DIALOG") dialogIssues(set, add);

  // Official and publisher sets keep their own counts, lengths and plays; the template binds AI and school sets.
  if (set.source !== "AI" && set.source !== "SCHOOL") return issues;
  if (!component) return issues;

  const units = set.items.reduce((n, item) => n + teilUnits(item), 0);
  if (units !== component.units) add("UNITS", `The set has ${units} scored units, ${set.level} ${set.part} ${format} needs ${component.units}`);

  if (part.words) {
    const { min, max, per } = part.words;
    const outside = (n: number) => n < min || n > max;
    if (per === "TEXT") {
      // A stimulus that holds several labelled texts (the adverts of a matching task) is measured text by text.
      for (const s of set.stimuli) {
        const texts = labelledTexts(s.body);
        if (texts.length === 0) {
          const n = wordCount(s.body);
          if (outside(n)) add("WORDS", `Text "${s.ref}" has ${n} words, the range is ${min}-${max}`);
        }
        for (const t of texts) {
          const n = wordCount(t.text);
          if (outside(n)) add("WORDS", `Text "${s.ref}", ${t.label}, has ${n} words, the range is ${min}-${max}`);
        }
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

/**
 * A DIALOG set (plan 2026-12-04 step 6, F5): exactly one item; its turns, every turn's seconds, its preparation and its
 * single take as the part's shape says; no alternative on turn 1 or in a part that does not branch; every partner line
 * (default and alternative) within the shape's words; and a card exactly when the source is official or a publisher.
 */
function dialogIssues(set: CheckableSet, add: (code: TeilIssueCode, message: string) => void) {
  const official = set.source === "OFFICIAL" || set.source === "PUBLISHER";
  if (official && !set.card) add("DIALOG_CARD", `An ${set.source} dialogue names the card set it is written on (card.set)`);
  if (!official && set.card) add("DIALOG_CARD", `An ${set.source} dialogue has its own card: no card.set`);
  if (set.items.length !== 1) add("DIALOG_ITEMS", `A dialogue set holds exactly one item, this one ${set.items.length}`);

  const shape = dialogShape(set.level, set.part);
  if (!shape) return;
  const where = `${set.level} ${set.part}`;
  set.items.forEach((item, i) => {
    const c = item.content;
    const key = item.key;
    // A malformed dialogue is the item rules' finding (validate.ts DIALOG_*); the shape is read from what is there.
    if (c.kind !== "SPEAKING" || !c.dialog || key.kind !== "DIALOG") return;
    const turns = Array.isArray(c.dialog.turns) ? c.dialog.turns : [];
    const differs: string[] = [];
    if (turns.length !== shape.turns) differs.push(`${turns.length} turns, ${where} has ${shape.turns}`);
    const seconds = turns.map((t) => t?.answerSeconds).filter((s) => s !== shape.answerSeconds);
    if (seconds.length) differs.push(`turns of ${[...new Set(seconds)].join(", ")} s, ${where} has ${shape.answerSeconds} s`);
    if (c.thinkSeconds !== shape.thinkSeconds) differs.push(`preparation ${c.thinkSeconds} s, ${where} has ${shape.thinkSeconds} s`);
    if (c.maxTakes !== 1) differs.push(`${c.maxTakes} takes, a dialogue has 1`);
    if (differs.length) add("DIALOG_SHAPE", `Item ${i + 1}: ${differs.join("; ")}`);

    (Array.isArray(key.turns) ? key.turns : []).forEach((t, k) => {
      if (t?.alt && k === 0) add("DIALOG_BRANCH", `Item ${i + 1}, turn 1: the first turn never branches`);
      else if (t?.alt && !shape.branching) add("DIALOG_BRANCH", `Item ${i + 1}, turn ${k + 1}: ${where} does not branch`);
      const lines: Array<[string, unknown]> = [["default", t?.line?.say], ...(t?.alt ? ([["alternative", t.alt.line?.say]] as Array<[string, unknown]>) : [])];
      for (const [which, say] of lines) {
        const n = wordCount(typeof say === "string" ? say : "");
        if (n < shape.lineWords.min || n > shape.lineWords.max) {
          add("DIALOG_LINE_WORDS", `Item ${i + 1}, turn ${k + 1}, ${which} line: ${n} words, ${where} takes ${shape.lineWords.min}-${shape.lineWords.max}`);
        }
      }
    });
  });
}
