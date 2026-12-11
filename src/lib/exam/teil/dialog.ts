import type { DialogKey, DialogLine, DialogRule, DialogTurnKey, ItemAnswer } from "../types";
import type { TeilPart } from "./types";

/*
 * Dialogue speaking with a scripted partner (plan 2026-12-04 step 6, F2). Pure: the shapes that bind every DIALOG set
 * (D8), the phrase rules that choose the partner's next line (D2, D17), the extra clock a dialogue needs (D12) and the
 * exchange as the grader and the teacher read it (D13). Server and client may import it; nothing here reads a key
 * that the candidate gets.
 */

/**
 * The fixed shape of a dialogue part (D8, the plan's shapes table): turns, preparation seconds, seconds per turn,
 * whether a turn may branch, words per partner line, and the presentation part a follow-up part asks about.
 */
export type DialogShape = {
  turns: number;
  thinkSeconds: number;
  answerSeconds: number;
  branching: boolean;
  lineWords: { min: number; max: number };
  followUpOf: string | null;
};

const shape = (turns: number, thinkSeconds: number, answerSeconds: number, branching: boolean, min: number, max: number, followUpOf: string | null = null): DialogShape => ({
  turns,
  thinkSeconds,
  answerSeconds,
  branching,
  lineWords: { min, max },
  followUpOf,
});

/** Keyed "<level>:<part>": exactly the dialogue parts of the template. */
export const TEIL_DIALOG_SHAPES: Readonly<Record<string, DialogShape>> = Object.freeze({
  "A1:S3": shape(4, 30, 25, true, 3, 18),
  "A2:S3": shape(5, 60, 30, true, 4, 25),
  "B1:S3": shape(5, 60, 40, true, 5, 35),
  "B1:S4": shape(3, 15, 40, false, 5, 40, "S2"),
  "B2:S1": shape(3, 45, 40, true, 6, 40),
  "B2:S3": shape(5, 90, 50, true, 8, 45),
  "B2:S4": shape(3, 15, 45, false, 6, 40, "S2"),
  "C1:S1": shape(3, 45, 40, true, 8, 50),
  "C1:S4": shape(5, 90, 60, true, 8, 55),
});

/** The shape of a dialogue part, or null when the part is no dialogue part. */
export function dialogShape(level: string, part: string): DialogShape | null {
  return TEIL_DIALOG_SHAPES[`${level}:${part}`] ?? null;
}

/** A part made only of DIALOG components. */
export function isDialogPart(part: Pick<TeilPart, "components">): boolean {
  return part.components.length > 0 && part.components.every((c) => c.format === "DIALOG");
}

/** Seconds per turn for saving the answer and choosing the next line (D12). */
export const DIALOG_TURN_OVERHEAD_SECONDS = 8;
/** A turn's answer can be ended from this many milliseconds on (D16). */
export const DIALOG_EARLIEST_STOP_MS = 3000;

/**
 * The form rules are matched on (D17): lower case, ä ae, ö oe, ü ue, ß ss, every run of characters that are neither a
 * letter nor a digit one space, padded with one space on each side (" nein mittwoch geht s ueberhaupt nicht ").
 * Text without a letter or digit is " ".
 */
export function normalizeDialogText(text: string): string {
  const words = text
    .normalize("NFC")
    .toLocaleLowerCase("de-DE")
    .replace(/ä/g, "ae")
    .replace(/ö/g, "oe")
    .replace(/ü/g, "ue")
    .replace(/ß/g, "ss")
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
  return words.length === 0 ? " " : ` ${words.join(" ")} `;
}

/**
 * One phrase against a normalised text: whole words; a phrase ending in `*` takes its last word as a prefix. A phrase
 * with no letter or digit never matches.
 */
function phraseMatches(phrase: string, normalized: string): boolean {
  const trimmed = phrase.trim();
  const prefix = trimmed.endsWith("*");
  const core = normalizeDialogText(prefix ? trimmed.slice(0, -1) : trimmed).trim();
  if (!core) return false;
  return normalized.includes(prefix ? ` ${core}` : ` ${core} `);
}

/** True when some `any` phrase occurs in the text and no `none` phrase does. */
export function dialogRuleMatches(rule: DialogRule, text: string): boolean {
  const normalized = normalizeDialogText(text);
  if ((rule.none ?? []).some((p) => phraseMatches(p, normalized))) return false;
  return rule.any.some((p) => phraseMatches(p, normalized));
}

/** The line the partner says next: the alternative when the turn has one and its rule matches the previous answer. */
export function chooseDialogLine(turn: DialogTurnKey, previousAnswer: string | null): "DEFAULT" | "ALT" {
  if (!turn.alt || previousAnswer === null) return "DEFAULT";
  return dialogRuleMatches(turn.alt.when, previousAnswer) ? "ALT" : "DEFAULT";
}

/** The line of a turn. ALT on a turn without an alternative is the default line. Throws on a turn the script lacks. */
export function dialogLine(key: DialogKey, turn: number, choice: "DEFAULT" | "ALT"): DialogLine {
  const t = key.turns[turn];
  if (!t) throw new RangeError(`dialogue has no turn ${turn}`);
  return choice === "ALT" && t.alt ? t.alt.line : t.line;
}

/**
 * Clock seconds a dialogue needs beyond its preparation and answer times (D12): the partner audio (per turn the longer
 * of the default and the alternative line; a line without audio counts 0), rounded up to whole seconds, plus
 * DIALOG_TURN_OVERHEAD_SECONDS per turn.
 */
export function dialogExtraSeconds(key: DialogKey): number {
  const ms = key.turns.reduce((sum, t) => sum + Math.max(t.line.audioMs ?? 0, t.alt?.line.audioMs ?? 0), 0);
  return Math.ceil(ms / 1000) + key.turns.length * DIALOG_TURN_OVERHEAD_SECONDS;
}

/**
 * One turn of the exchange: the line the partner said ("" and line null when the turn was never served), the
 * candidate's answer (the transcript of the recording, or the typed text), and the recording's id and duration.
 * `empty`: nothing was said or typed (no recording and no text, or a recording whose transcript is empty or missing).
 */
export type DialogExchangeTurn = {
  partner: string;
  line: "DEFAULT" | "ALT" | null;
  answer: string;
  typed: boolean;
  empty: boolean;
  mediaAssetId: string | null;
  durationMs: number;
};

/**
 * The exchange of a dialogue answer, turn by turn in script order. `spoken` gives a recording's transcript text and
 * duration, or null while it has none. `complete`: every turn with a recording has its transcript (typed and empty
 * turns are complete).
 */
export function dialogExchange(
  key: DialogKey,
  answer: ItemAnswer | null,
  spoken: (mediaAssetId: string) => { text: string; durationMs: number } | null,
): { turns: DialogExchangeTurn[]; complete: boolean } {
  let complete = true;
  // A live dialogue (spec 2026-12-11) is read move by move: every line the partner said, as it said it.
  const live = !!answer?.dialogLive?.on;
  const slots = live ? (answer?.turns ?? []).filter((t) => !!t?.partner) : key.turns;
  const turns = slots.map((_, k): DialogExchangeTurn => {
    const t = answer?.turns?.[k] ?? undefined;
    const line = t?.partner?.line ?? null;
    const step = Math.min(key.turns.length - 1, t?.partner?.step ?? k);
    const partner = t?.partner?.say ?? (line ? dialogLine(key, step, line).say : "");
    if (t?.mediaAssetId) {
      const s = spoken(t.mediaAssetId);
      if (!s) complete = false;
      const text = s?.text ?? "";
      return { partner, line, answer: text, typed: false, empty: !text.trim(), mediaAssetId: t.mediaAssetId, durationMs: s?.durationMs ?? 0 };
    }
    const typed = t?.text?.trim() ?? "";
    if (typed) return { partner, line, answer: typed, typed: true, empty: false, mediaAssetId: null, durationMs: 0 };
    return { partner, line, answer: "", typed: false, empty: true, mediaAssetId: null, durationMs: 0 };
  });
  return { turns, complete };
}
