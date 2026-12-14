import type { TargetView } from "./match-targets";

/*
 * Picture matching on a Teil listening page (A2 Hören "Gespräch": a picture A to I for every person, each letter once;
 * user 2026-12-14: "I don't understand what to do"). The pictures stand as one strip of equal tiles over the rows, and
 * every person is one row with the letters as small buttons, so the thing to do is on screen at a glance. Pure helpers,
 * tested without a browser.
 */

/** The worked example of the instruction ("Beispiel: 0 Konstantin, Lösung: e"): who it is about and the letter it uses. */
export type PictureExample = { who: string; letter: string };

/** "Beispiel: 0 Konstantin, Lösung: e", "Beispiel: Konstantin, Lösung: E", "Beispiel 0: Konstantin - Lösung E". */
const EXAMPLE = /Beispiel\s*:?\s*(?:0\s*[:.)]?\s*)?([^,\n]+?)\s*[,;-]?\s*Lösung\s*:?\s*([A-Za-z])\b/u;

export function pictureExample(instruction: string): PictureExample | null {
  const m = EXAMPLE.exec(instruction);
  if (!m) return null;
  const who = m[1].trim();
  return who ? { who, letter: m[2].toUpperCase() } : null;
}

/** One tile of the strip: a picture to choose, or the example's letter when its picture is not one of the choices. */
export type PictureTile =
  | { kind: "target"; view: TargetView; example: string | null }
  | { kind: "example"; badge: string; example: string };

const isLetter = (s: string) => /^[A-Z]$/i.test(s);

/**
 * The tiles in letter order. The example's picture is marked (dimmed, "Beispiel: Konstantin" under it); when the
 * example's letter is not among the choices (the bank leaves its picture out), a plain tile with that letter stands in
 * its place, so the strip reads A to I without a hole. Without a parseable example the pictures stay as they are.
 */
export function pictureTiles(views: readonly TargetView[], example: PictureExample | null): PictureTile[] {
  const lettered = views.length > 0 && views.every((v) => isLetter(v.badge));
  const sorted = lettered ? [...views].sort((a, b) => a.badge.toUpperCase().localeCompare(b.badge.toUpperCase())) : [...views];
  const exampleOf = (v: TargetView) => (example && v.badge.toUpperCase() === example.letter ? example.who : null);
  const tiles: PictureTile[] = sorted.map((v) => ({ kind: "target", view: v, example: exampleOf(v) }));
  if (!example || !lettered || tiles.some((t) => t.example !== null)) return tiles;
  const code = (s: string) => s.toUpperCase().charCodeAt(0);
  const at = sorted.findIndex((v) => v.badge.toUpperCase() > example.letter);
  // Inside the choices' letters, or right next to the first or the last one; any other letter is not this strip's.
  const near = at === 0 ? code(sorted[0].badge) - code(example.letter) === 1 : at === -1 ? code(example.letter) - code(sorted[sorted.length - 1].badge) === 1 : true;
  if (!near) return tiles;
  const tile: PictureTile = { kind: "example", badge: example.letter, example: example.who };
  return at === -1 ? [...tiles, tile] : [...tiles.slice(0, at), tile, ...tiles.slice(at)];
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
 * The letters of one row in letter order: the one this person chose is `on`; one another person chose names them
 * (`takenBy`), so "each letter once" shows without blocking the click (two rows may still share a picture, as in every
 * other listening matching).
 */
export function letterStates(views: readonly TargetView[], matches: Readonly<Record<string, string>>, rowId: string, rowOrder: readonly string[]): LetterState[] {
  const holders = pictureHolders(matches, rowOrder);
  const own = rowOrder.indexOf(rowId) + 1;
  return pictureTiles(views, null).flatMap((t) =>
    t.kind === "target"
      ? [{ id: t.view.id, badge: t.view.badge, label: t.view.label, on: matches[rowId] === t.view.id, takenBy: (holders.get(t.view.id) ?? []).filter((n) => n !== own) }]
      : [],
  );
}

/** Sentences that only say how the recording runs or to look at the pictures: the player and the strip say it. */
const SAID_ELSEWHERE = /^(?:du hörst|sie hören|ihr hört|sieh dir|sehen sie sich|schau dir|lies jetzt|lesen sie jetzt)\b/iu;

/**
 * The instruction as one soft line over a picture matching page: the question and what to do ("Warum ...? Wähle zu
 * jeder Person ein passendes Bild aus A bis I. Wähle jeden Buchstaben nur einmal."), without the sentences about the
 * recording and without the worked example (its tile says it). Falls back to the instruction without its example.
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
