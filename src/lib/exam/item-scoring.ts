import { hasDialogAnswer } from "./dialog-answer";
import type { ItemAnswer, ItemContent, ItemKey, ItemSnapshot, ItemType } from "./types";

/**
 * Scoring objective items against their key. Productive items (writing,
 * speaking) return null: they are judged, not scored, and that happens in the
 * grading pipeline.
 *
 * Every score is a fraction in [0, 1]. `correct` is true only for a full score.
 */

export type ItemScore = { score: number; correct: boolean } | null;

const UMLAUT_FALLBACK: Array<[RegExp, string]> = [
  [/ae/g, "ä"],
  [/oe/g, "ö"],
  [/ue/g, "ü"],
];

/**
 * Canonical form of a typed answer: Unicode NFC, trimmed, inner whitespace
 * collapsed, no space before "%", trailing punctuation dropped, case folded.
 *
 * Case is folded because a gap at the start of a sentence invites "Dem" where
 * the key says "dem", and the exam measures grammar, not the shift key.
 * `ß` and `ss` are treated alike (Swiss German does not use `ß`). German
 * style writes "42 %" and many students type "42%": the space is optional.
 */
export function normalizeAnswer(raw: string): string {
  return raw
    .normalize("NFC")
    .trim()
    .replace(/\s+/g, " ")
    .replace(/ %/gu, "%")
    .replace(/[.,;:!?]+$/u, "")
    .toLocaleLowerCase("de-DE")
    .replace(/ß/g, "ss");
}

/** Same, but also reads ae/oe/ue as umlauts, for students without a German keyboard. */
function withUmlauts(normalized: string): string {
  return UMLAUT_FALLBACK.reduce((s, [re, to]) => s.replace(re, to), normalized);
}

/**
 * A phone or customer number: five or more digits and nothing but separators.
 * Students write "0421 38 27 56", "0421-382756" or "0421/382756" for the same
 * number, so such a key is compared digit by digit. Times ("14:30") have four
 * digits and keep their listed spellings.
 */
const NUMBER_KEY = /^[\d\s./()+-]+$/u;
const digitsOf = (s: string) => s.replace(/\D/gu, "");
const isNumberKey = (k: string) => NUMBER_KEY.test(k) && digitsOf(k).length >= 5;

/**
 * A clock time in digits ("14:30", "14.30 Uhr", "9h30", "um 9 Uhr") as "H:MM",
 * or null. Note-taking students write times every way, so a key that is a time
 * matches any spelling of the same time. Times in words ("halb drei") stay
 * listed in the key.
 */
function clockTime(normalized: string): string | null {
  const m =
    /^(?:um\s*)?(\d{1,2})(?:\s*(?:[:.h]|uhr)\s*|\s+)(\d{2})\s*(?:uhr|h)?$/u.exec(normalized) ??
    /^(?:um\s*)?(\d{1,2})()\s*(?:uhr|h)$/u.exec(normalized);
  if (!m) return null;
  const hours = Number(m[1]);
  const minutes = m[2] || "00";
  return hours <= 24 && Number(minutes) < 60 ? `${hours}:${minutes}` : null;
}

export function typedMatches(given: string | undefined, accepted: string[]): boolean {
  if (!given || !given.trim()) return false;
  const g = normalizeAnswer(given);
  return accepted.some((a) => {
    const k = normalizeAnswer(a);
    if (isNumberKey(k)) return NUMBER_KEY.test(g) && digitsOf(g) === digitsOf(k);
    const time = clockTime(k);
    if (time && clockTime(g) === time) return true;
    return g === k || withUmlauts(g) === k || withUmlauts(g) === withUmlauts(k);
  });
}

export type GapOutcome = "right" | "wrong" | "blank";

/** One gap's outcome, by the single rule the engine scores a gap with. */
function gapOutcome(given: string | undefined, accepted: string[]): GapOutcome {
  if (!given || !given.trim()) return "blank";
  return typedMatches(given, accepted) ? "right" : "wrong";
}

/**
 * Per gap of a GAP item: its topic (from `key.topics`, null when the key has none) and whether the answer
 * is right, wrong or blank. Uses the same match as `scoreItem`, so tallies built from it agree with the
 * score. A non-GAP item has no gaps.
 */
export function gapResults(
  snapshot: Pick<ItemSnapshot, "key">,
  answer: ItemAnswer | null | undefined,
): Array<{ gapId: string; topic: string | null; outcome: GapOutcome }> {
  const key = snapshot.key;
  if (key.kind !== "GAP") return [];
  return Object.keys(key.answers).map((gapId) => ({
    gapId,
    topic: key.topics?.[gapId] ?? null,
    outcome: gapOutcome(answer?.gaps?.[gapId], key.answers[gapId]),
  }));
}

export function scoreItem(
  type: ItemType,
  content: ItemContent,
  key: ItemKey,
  answer: ItemAnswer | null | undefined,
): ItemScore {
  const a = answer ?? {};
  switch (key.kind) {
    case "NONE":
    case "DIALOG":
      return null;
    case "CHOICE": {
      const picked = new Set(a.choiceIds ?? []);
      if (type === "SINGLE_CHOICE") {
        const ok = picked.size === 1 && picked.has(key.correct[0]);
        return { score: ok ? 1 : 0, correct: ok };
      }
      const correct = new Set(key.correct);
      let hits = 0;
      let falsePicks = 0;
      for (const id of picked) {
        if (correct.has(id)) hits++;
        else falsePicks++;
      }
      const score = Math.max(0, hits - falsePicks) / correct.size;
      return { score, correct: score === 1 };
    }
    case "TFNG": {
      const ids = content.kind === "TFNG" ? content.statements.map((s) => s.id) : Object.keys(key.answers);
      const right = ids.filter((id) => a.tfng?.[id] === key.answers[id]).length;
      const score = ids.length === 0 ? 0 : right / ids.length;
      return { score, correct: score === 1 };
    }
    case "GAP": {
      const ids = Object.keys(key.answers);
      const right = ids.filter((id) => gapOutcome(a.gaps?.[id], key.answers[id]) === "right").length;
      const score = ids.length === 0 ? 0 : right / ids.length;
      return { score, correct: score === 1 };
    }
    case "MATCHING": {
      const ids = Object.keys(key.pairs);
      const right = ids.filter((id) => a.matches?.[id] === key.pairs[id]).length;
      const score = ids.length === 0 ? 0 : right / ids.length;
      return { score, correct: score === 1 };
    }
    case "SHORT_TEXT": {
      const ok = typedMatches(a.text, key.accepted);
      return { score: ok ? 1 : 0, correct: ok };
    }
  }
}

/** Whether the student gave anything at all, for "answered" counts and required checks. */
export function hasAnswer(type: ItemType, answer: ItemAnswer | null | undefined): boolean {
  if (!answer) return false;
  switch (type) {
    case "SINGLE_CHOICE":
    case "MULTI_CHOICE":
      return (answer.choiceIds?.length ?? 0) > 0;
    case "TRUE_FALSE_NG":
      return Object.keys(answer.tfng ?? {}).length > 0;
    case "GAP_FILL":
      return Object.values(answer.gaps ?? {}).some((v) => v.trim().length > 0);
    case "MATCHING":
      // A row cleared back to "no choice" is not an answer.
      return Object.values(answer.matches ?? {}).some(Boolean);
    case "SHORT_TEXT":
    case "WRITING_PROMPT":
      return (answer.text?.trim().length ?? 0) > 0 || !!answer.mediaAssetId;
    case "SPEAKING_PROMPT":
      return !!answer.mediaAssetId || (answer.text?.trim().length ?? 0) > 0 || hasDialogAnswer(answer);
  }
}

export const wordCount = (text: string | undefined): number =>
  (text ?? "").trim().split(/\s+/u).filter(Boolean).length;
