import type { TargetView } from "./match-targets";

/*
 * Picture matching on a Teil listening page (A2 Hören "Gespräch": a picture A to I for every person, each letter once;
 * user 2026-12-14: "I don't understand what to do"). The pictures stand as a grid beside the rows, and every person is
 * one row with the letters as buttons, so the thing to do is on screen at a glance. The worked example is never drawn
 * on the question screen (owner 2026-12-15: "örnek koymayalım artık"): no tile, no row, its letter is not offered. Pure
 * helpers, tested without a browser.
 */

/** The worked example of the instruction ("Beispiel: 0 Konstantin, Lösung: e"): who it is about and the letter it uses. */
export type PictureExample = { who: string; letter: string };

/**
 * "Beispiel: 0 Konstantin, Lösung: e", "Beispiel: Konstantin, Lösung: E", "Beispiel 0: Konstantin - Lösung E",
 * "Beispiel: 0 Frau Schneider: Lösung B.", "Beispiel: Elli, Lösung: Bild H".
 */
const EXAMPLE = /Beispiel\s*:?\s*(?:0\s*[:.)]?\s*)?([^,\n]+?)\s*[,;:-]?\s*Lösung\s*:?\s*(?:Bild\s+)?([A-Za-z])\b/u;

export function pictureExample(instruction: string): PictureExample | null {
  const m = EXAMPLE.exec(instruction);
  if (!m) return null;
  const who = m[1].replace(/[\s:;,.-]+$/u, "").trim();
  return who ? { who, letter: m[2].toUpperCase() } : null;
}

const isLetter = (s: string) => /^[A-Z]$/i.test(s);

/**
 * The pictures to choose from, in letter order (the official letters, so with the example's left out the grid reads
 * A, C, D ...). The example's own picture, when the bank has it, is left out too: the book says it cannot be chosen
 * ("Bild B (aus dem Beispiel) können Sie nicht mehr wählen"). A picture a row already holds always stays, so a saved
 * answer never disappears. Without a parseable example, or with pictures that are not lettered, they stay as they are.
 */
export function pictureChoices(views: readonly TargetView[], example: PictureExample | null, matches: Readonly<Record<string, string>>): TargetView[] {
  const lettered = views.length > 0 && views.every((v) => isLetter(v.badge));
  const sorted = lettered ? [...views].sort((a, b) => a.badge.toUpperCase().localeCompare(b.badge.toUpperCase())) : [...views];
  if (!example || !lettered) return sorted;
  const held = new Set(Object.values(matches));
  return sorted.filter((v) => v.badge.toUpperCase() !== example.letter || held.has(v.id));
}

/** A person's row label without the book's own task number ("6 Nora" is the row "1. Nora" on screen). */
export function personName(text: string): string {
  const name = text.replace(/^\s*\d{1,2}\s*[.):]?\s+/u, "").trim();
  return name || text.trim();
}

/** Each picture's holders: the 1-based numbers of the rows that chose it, in row order. */
export function pictureHolders(matches: Readonly<Record<string, string>>, rowOrder: readonly string[]): Map<string, number[]> {
  const out = new Map<string, number[]>();
  rowOrder.forEach((rowId, i) => {
    const target = matches[rowId];
    if (!target) return;
    out.set(target, [...(out.get(target) ?? []), i + 1]);
  });
  return out;
}

/** One letter button of a person's row. */
export type LetterState = { id: string; badge: string; label: string; on: boolean; takenBy: number[] };

/**
 * The letters of one row, in the order of `choices` (pictureChoices): the one this person chose is `on`; one another
 * person chose names them (`takenBy`), so "each letter once" shows without blocking the click (two rows may still share
 * a picture, as in every other listening matching).
 */
export function letterStates(choices: readonly TargetView[], matches: Readonly<Record<string, string>>, rowId: string, rowOrder: readonly string[]): LetterState[] {
  const holders = pictureHolders(matches, rowOrder);
  const own = rowOrder.indexOf(rowId) + 1;
  return choices.map((v) => ({
    id: v.id,
    badge: v.badge,
    label: v.label,
    on: matches[rowId] === v.id,
    takenBy: (holders.get(v.id) ?? []).filter((n) => n !== own),
  }));
}

/** The pictures' shape (width / height) every tile takes: the middle one of the pictures', 3:2 without any. */
export function pictureAspect(views: readonly Pick<TargetView, "image">[]): number {
  const ratios = views
    .flatMap((v) => (v.image && v.image.w > 0 && v.image.h > 0 ? [v.image.w / v.image.h] : []))
    .sort((a, b) => a - b);
  return ratios.length ? ratios[Math.floor((ratios.length - 1) / 2)] : 3 / 2;
}

/** The picture grid's columns on a computer (the owner's three across). */
export const PICTURE_COLUMNS = 3;

/**
 * How wide the picture grid may be on a computer so that its rows of tiles fit in `room` (the height the question card
 * has for it, in px): `count` tiles of the pictures' `aspect`, PICTURE_COLUMNS across, `gap` px between them. The grid
 * takes at most this width (less when the column is narrower), so the pictures are as large as the height allows and
 * nothing scrolls; the people's rows take the rest of the width.
 */
export function pictureGridWidth({ room, count, aspect, gap }: { room: number; count: number; aspect: number; gap: number }): number {
  const cols = Math.max(1, Math.min(PICTURE_COLUMNS, count));
  const rows = Math.max(1, Math.ceil(count / cols));
  const tile = Math.max(0, (room - gap * (rows - 1)) / rows);
  return Math.floor(cols * tile * aspect + gap * (cols - 1));
}

/** Sentences that only say how the recording runs or to look at the pictures: the player and the grid say it. */
const SAID_ELSEWHERE = /^(?:du hörst|sie hören|ihr hört|sieh dir|sehen sie sich|schau dir|lies jetzt|lesen sie jetzt)\b/iu;

/**
 * The instruction as one soft line over a picture matching page: the question and what to do ("Warum ...? Wähle zu
 * jeder Person ein passendes Bild aus A bis I. Wähle jeden Buchstaben nur einmal."), without the sentences about the
 * recording and without the worked example (never drawn on the question screen). Falls back to the instruction without
 * its example.
 */
export function pictureLine(instruction: string): string {
  const withoutExample = instruction.replace(/\s*\bBeispiel\b[\s\S]*$/u, "").trim();
  const sentences = withoutExample
    .split(/\n+/u)
    .flatMap((line) => line.split(/(?<=[.?!])\s+/u))
    .map((s) => s.trim())
    .filter(Boolean);
  const kept = sentences.filter((s) => !SAID_ELSEWHERE.test(s));
  return (kept.length > 0 ? kept : sentences).join(" ") || instruction.trim();
}
