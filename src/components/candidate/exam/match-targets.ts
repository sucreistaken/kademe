import { matchingTargets, type CandidateImage } from "@/lib/exam/safe";
import { AD_TONE_CLASSES, adTone } from "@/lib/exam/ad-tone";
import { matchChoices } from "@/lib/exam/match-options";
import { parseCardHeading, passageBlocks, type PassageBlock } from "@/lib/exam/passage-blocks";
import { pictureCaption } from "./ExamImage";

/**
 * A matching item's targets as the lists draw them: the letter, the words next
 * to it and the colour of the letter's disc. Pure, so it is tested without a
 * browser.
 */
export type TargetView = {
  id: string;
  /** A, B, C ..., a picture's own number (an official "Bild 1" to "Bild 6"), or 0 ("fits nobody"). */
  badge: string;
  /** What the list shows next to the letter: the advert's title, the picture's caption, or the sentence itself. */
  label: string;
  image?: CandidateImage;
  /** A picture target's own words ("Bild A" says nothing, so then null); the gallery prints it under the picture. */
  caption: string | null;
  /** The border class of the letter disc (the advert card's tone), or null for a neutral disc. */
  disc: string | null;
};

/** One option of a row's list. */
export type PickerChoice = {
  id: string;
  badge: string;
  label: string;
  disc: string | null;
  selected: boolean;
  /** Where another row holds it ("in Lücke 2"); null when it is free. */
  hint: string | null;
};

/**
 * A matching answer with one row set, or removed when `targetId` is null. Never stores "".
 * `exclusive` (text insertion: every sentence is used once): a target another row holds moves
 * to this row. Other matching lets two rows share a target (one person's two statements).
 */
export function withMatch(matches: Record<string, string> | undefined, rowId: string, targetId: string | null, exclusive = false) {
  const next = { ...(matches ?? {}) };
  if (targetId) {
    if (exclusive) for (const [other, held] of Object.entries(next)) if (held === targetId) delete next[other];
    next[rowId] = targetId;
  } else delete next[rowId];
  return next;
}

/**
 * The "fits nobody" target, however a book writes it: "Keine Anzeige passt" (badge 0), "X: keine Lösung",
 * "I: kein passender Text", "in keinem der Texte".
 */
const isNone = (r: { badge: string; label: string }) => r.badge === "0" || /^(?:kein|in keinem\b)/iu.test(r.label.trim());

/**
 * "Anzeige A", "Abschnitt C" and the publishers' "Anzeige a" only repeat the letter: the title lives on the card in the
 * text. The "fits nobody" target goes with them.
 */
const isBare = (r: { badge: string; label: string }) => isNone(r) || /^(?:\p{L}+\s+)?[A-Za-z]$/u.test(r.label.trim());

/** The title of each lettered card of a passage ("A  Computerkurs" gives A: Computerkurs; "a Holger" gives a: Holger). */
export function cardTitles(text: string, title: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const b of passageBlocks(text, title)) {
    if (b.kind === "card" && b.marker && b.title && /^[A-Za-z]$/.test(b.marker)) out.set(b.marker, b.title);
  }
  return out;
}

const fold = (s: string) => s.replace(/\s+/g, " ").trim().toLocaleLowerCase("de");

/** A row that only names a card's marker: "3", "C", "a", or a keyword with it ("Text 3", "Anzeige C"). Else null. */
function bareMarker(label: string): string | null {
  const t = label.trim();
  if (/^(?:[0-9]{1,2}|[A-Za-z])$/.test(t)) return t;
  const h = parseCardHeading(t);
  return h.marker && h.title === null ? h.marker : null;
}

/**
 * Matching whose rows ARE the cards of its text (B1/B2 "Welche Überschrift passt zu welchem Text?": the rows "Text 1"
 * ... "Text 5" are the five cards of the text): for every row, the index of its card among the text's blocks, so the
 * row's picker is drawn at the bottom of its own card and the targets stay a reference list beside the text. A row names
 * a card by its heading line ("Text 3"), by its marker alone or with another keyword ("3", "Anzeige C" for the card
 * "C"), or by the card's own title (one reader's letter, "### Stefan, 19, Graz"). Null unless every row names a
 * different card: situations, statements and gaps are not cards, nor is the worked example.
 */
export function rowCards(blocks: readonly PassageBlock[], rows: ReadonlyArray<{ id: string; text: string }>): Map<string, number> | null {
  if (rows.length === 0) return null;
  const out = new Map<string, number>();
  const taken = new Set<number>();
  for (const row of rows) {
    const label = fold(row.text);
    const marker = bareMarker(row.text);
    const at = blocks.findIndex(
      (b, i) =>
        b.kind === "card" &&
        !taken.has(i) &&
        (fold(b.heading) === label || (b.title !== null && fold(b.title) === label) || (marker !== null && b.marker !== null && b.marker.toLowerCase() === marker.toLowerCase())),
    );
    if (at === -1) return null;
    taken.add(at);
    out.set(row.id, at);
  }
  return out;
}

/** How a row whose picker sits in its card is named in hints and in the reference list: the card's marker, else the row's words. */
export function cardLabel(block: PassageBlock | undefined, rowText: string): string {
  return block?.kind === "card" && block.marker ? block.marker : rowText.trim();
}

/** "Bild 3" on a picture that wears the number 3 (an official task's numbered pictures) only repeats it. */
const repeatsNumber = (r: { badge: string; text: string }) => /^(?:\p{L}+\s+)?(\d+)$/u.exec(r.text.trim())?.[1] === r.badge;

export function targetViews(right: ReadonlyArray<{ id: string; text: string; image?: CandidateImage }>, titles: ReadonlyMap<string, string> = new Map()): TargetView[] {
  const targets = matchingTargets([...right]);
  const bare = targets.every(isBare);
  return targets.map((r, i) => {
    const caption = r.image ? (repeatsNumber(r) ? null : pictureCaption(r.text)) : null;
    const lettered = bare && !isNone(r);
    const label = r.image ? (caption ?? r.image.alt) : lettered ? (titles.get(r.badge) ?? r.label) : r.label;
    const disc = !r.image && lettered ? AD_TONE_CLASSES[adTone(r.badge, i)].disc : null;
    return { id: r.id, badge: r.badge, label, image: r.image, caption, disc };
  });
}

/** The row's options in list order (free first, used last) with their hints. */
export function pickerChoices(
  views: readonly TargetView[],
  matches: Readonly<Record<string, string>>,
  rowId: string,
  rowOrder: readonly string[],
  hint: (usedBy: string[]) => string,
): PickerChoice[] {
  return matchChoices(views, matches, rowId, rowOrder).map(({ target, selected, usedBy }) => ({
    id: target.id,
    badge: target.badge,
    label: target.label,
    disc: target.disc,
    selected,
    hint: usedBy.length > 0 ? hint(usedBy) : null,
  }));
}

/**
 * Where the text pane scrolls to bring a card to its top (the current text of headings to texts): the card's top just
 * under the pane's sticky toolbar (`topClear`). Null when the card's top already stands in the upper half of the view,
 * under the toolbar: the pane then stays put. `cardTop` is measured from the pane's visible top.
 */
export function cardScrollTop(m: { cardTop: number; scrollTop: number; viewHeight: number; topClear: number }): number | null {
  if (m.cardTop >= m.topClear && m.cardTop <= m.viewHeight / 2) return null;
  return Math.max(0, Math.round(m.scrollTop + m.cardTop - m.topClear));
}
