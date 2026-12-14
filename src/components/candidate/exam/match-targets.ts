import { matchingTargets, type CandidateImage, type CandidateItem } from "@/lib/exam/safe";
import { AD_TONE_CLASSES, adTone } from "@/lib/exam/ad-tone";
import { matchChoices } from "@/lib/exam/match-options";
import { linkPassage } from "@/lib/exam/insertion-gaps";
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
  /**
   * The label names itself: it starts with the set's own letter ("e) Durch Sport ...") or names a numbered card of the
   * text ("Anzeige 3"). The list shows it as printed and draws no disc.
   */
  ownLetter?: boolean;
  /** The target names a numbered card of the text ("Anzeige 3"): the targets stand in the cards' order, chosen from a list. */
  numbered?: boolean;
};

/** One option of a row's list. */
export type PickerChoice = {
  id: string;
  badge: string;
  label: string;
  disc: string | null;
  /** As TargetView.ownLetter: no disc, the set's letter is in the label. */
  ownLetter?: boolean;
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
export const isNone = (r: { badge: string; label: string }) => r.badge === "0" || /^(?:kein|in keinem\b)/iu.test(r.label.trim());

/**
 * "Anzeige A", "Abschnitt C" and the publishers' "Anzeige a" only repeat the letter: the title lives on the card in the
 * text. The "fits nobody" target goes with them.
 */
const isBare = (r: { badge: string; label: string }) => isNone(r) || /^(?:\p{L}+\s+)?[A-Za-z](?:\s*\([^()]*\))?$/u.test(r.label.trim());

/** The name a bare target carries after its letter ("Äußerung b (Ravi, Genf)" gives "Ravi, Genf"), else null. */
const nameAfterLetter = (label: string): string | null => /^(?:\p{L}+\s+)?[A-Za-z]\s*\(([^()]+)\)$/u.exec(label.trim())?.[1]?.trim() ?? null;

/** The title of each lettered card of a passage ("A  Computerkurs" gives A: Computerkurs; "a Holger" gives a: Holger). */
export function cardTitles(text: string, title: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const b of passageBlocks(text, title)) {
    if (b.kind === "card" && b.marker && b.title && /^[A-Za-z]$/.test(b.marker)) out.set(b.marker, b.title);
  }
  return out;
}

/** The numbers of a passage's numbered cards (the card headed "Anzeige 3" is 3). */
export function cardNumbers(text: string, title: string): Set<string> {
  const out = new Set<string>();
  for (const b of passageBlocks(text, title)) {
    if (b.kind === "card" && b.marker && /^\d{1,2}$/.test(b.marker)) out.add(b.marker);
  }
  return out;
}

/** The number of the card a target names: "Anzeige 3", "Text 2" or a lone "3". Else null. */
const refNumber = (label: string): string | null => /^(?:\p{L}+\s+)?(\d{1,2})$/u.exec(label.trim())?.[1] ?? null;

/** "fits nobody", also with a letter of its own before it ("X: keine Lösung", as a column without other letters keeps it). */
const isNoneTarget = (r: { badge: string; label: string }) => isNone(r) || /^[A-Za-z]\s*[:)]\s*(?:kein|in keinem\b)/iu.test(r.label.trim());

/**
 * Targets that each name a different numbered card of the text ("Anzeige 1" to "Anzeige 6" for the adverts 1 to 6),
 * at most a "fits nobody" besides. The server sends them shuffled and the list would put a letter of its own before
 * each ("A Anzeige 3", user 2026-12-15: "karışık"): they stand in the cards' order instead, as printed, without a
 * disc, "fits nobody" last. The text names them anyway, so the order gives nothing away. Null for any other column.
 */
function numberedViews(targets: ReadonlyArray<{ id: string; badge: string; label: string; image?: unknown }>, numbers: ReadonlySet<string>): TargetView[] | null {
  if (numbers.size < 2 || targets.some((t) => t.image)) return null;
  const refs = targets.filter((t) => !isNoneTarget(t));
  const nums = refs.map((t) => refNumber(t.label));
  if (refs.length < 2 || refs.length < targets.length - 1) return null;
  if (nums.some((n) => n === null || !numbers.has(n)) || new Set(nums).size !== nums.length) return null;
  const view = (t: { id: string; label: string }, badge: string): TargetView => ({ id: t.id, badge, label: t.label.trim(), caption: null, disc: null, ownLetter: true, numbered: true });
  const ordered = refs.map((t, i) => view(t, nums[i]!)).sort((a, b) => Number(a.badge) - Number(b.badge));
  return [...ordered, ...targets.filter(isNoneTarget).map((t) => view(t, "0"))];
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

/**
 * The letter a set prints at the start of an option: "a) ...", "b. ...", "C: ...", "A ...". Null when the text starts
 * otherwise (a word, a number, "Ab ...").
 */
export function printedLetter(text: string): string | null {
  return /^([A-Za-z])(?:[).:]\s*|\s+)\S/u.exec(text.trim())?.[1] ?? null;
}

/**
 * Every option starts with its own letter label, each a different letter (an official set's "a) ..." to "j) ..."): the
 * list then keeps the set's letters as printed and draws none of its own, so a row never reads "A e) ...".
 */
export function ownLettered(labels: readonly string[]): boolean {
  if (labels.length < 2) return false;
  const letters = labels.map(printedLetter);
  if (letters.some((l) => l === null)) return false;
  return new Set(letters.map((l) => l!.toLowerCase())).size === letters.length;
}

export function targetViews(
  right: ReadonlyArray<{ id: string; text: string; image?: CandidateImage }>,
  titles: ReadonlyMap<string, string> = new Map(),
  numbers: ReadonlySet<string> = new Set(),
): TargetView[] {
  const targets = matchingTargets([...right]);
  const numbered = numberedViews(targets, numbers);
  if (numbered) return numbered;
  const bare = targets.every(isBare);
  const own = !bare && targets.every((r) => !r.image) && ownLettered(targets.map((r) => r.label));
  return targets.map((r, i) => {
    const caption = r.image ? (repeatsNumber(r) ? null : pictureCaption(r.text)) : null;
    const lettered = bare && !isNone(r);
    const label = r.image ? (caption ?? r.image.alt) : lettered ? (titles.get(r.badge) ?? nameAfterLetter(r.label) ?? r.label) : r.label;
    const disc = !r.image && lettered ? AD_TONE_CLASSES[adTone(r.badge, i)].disc : null;
    return { id: r.id, badge: r.badge, label, image: r.image, caption, disc, ...(own ? { ownLetter: true } : {}) };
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
    ...(target.ownLetter ? { ownLetter: true } : {}),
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

type Card = Extract<PassageBlock, { kind: "card" }>;

/**
 * The longest advert the grid takes, in words. Measured on the bank (2026-12-14): the adverts of A2, B1 Lesen 2 and C1
 * Lesen 1 have at most 74 words; B2 Lesen 2 runs to 183 and C1 Lesen 2 to 210.
 */
export const AD_GRID_MAX_WORDS = 80;
const wordsOf = (card: Card) => card.lines.join(" ").split(/\s+/).filter(Boolean).length;

/**
 * The longest first line an advert's title has, in words. An advert names itself in a few words ("Fitnesscenter
 * Olymp", "Sie suchen jemanden, der Ihre Wäsche wäscht und bügelt?"); an opinion opens with a whole sentence ("Bei
 * vielen Vorzügen, die ehrenamtliches Engagement für den Einzelnen hat, besteht doch oft ..."), and as a "title" the
 * grid drew that whole paragraph in bold in narrow columns (user 2026-12-15, B2 Lesen 2: "Lesen 1 gibi olsun").
 */
export const AD_TITLE_MAX_WORDS = 12;

/** A card the advert grid can draw: its own title line, or a first line short enough to be one. */
export function adLike(card: Card): boolean {
  if (card.title) return true;
  return (card.lines[0] ?? "").split(/\s+/).filter(Boolean).length <= AD_TITLE_MAX_WORDS;
}

/** One piece of the advert grid of situations to adverts, in the text's order. */
export type AdPiece =
  | { kind: "text"; lines: string[] }
  | { kind: "example"; block: Extract<PassageBlock, { kind: "example" }>; at: number }
  /** An advert card; `target` is the choice it stands for, null for a card no row can pick (the worked example's advert). */
  | { kind: "ad"; card: Card; at: number; index: number; target: TargetView | null };

/**
 * Situations to adverts (B1 Lesen 2, "Welche Anzeige passt zu welcher Situation?"): every target but "fits nobody" is a
 * lettered card of the text ("Anzeige A", "A  Computerkurs"). The pieces of the advert grid in the text's order and the
 * "fits nobody" target, or null when the item is not of that kind (fewer than two lettered adverts, a target without a
 * card, a picture target).
 */
export function adGrid(blocks: readonly PassageBlock[], views: readonly TargetView[]): { pieces: AdPiece[]; none: TargetView | null } | null {
  const targets = views.filter((v) => !isNone(v));
  if (targets.length < 2 || targets.some((v) => v.image)) return null;
  // Lettered adverts ("Anzeige A"), or numbered ones ("Anzeige 1" ... 6, A1 Lesen 2) whose targets name the numbers.
  const cards = blocks.flatMap((b, at) => (b.kind === "card" && b.marker && /^(?:[A-Za-z]|\d{1,2})$/.test(b.marker) ? [{ card: b, at }] : []));
  const targetOf = (marker: string) => targets.find((v) => v.badge.toLowerCase() === marker.toLowerCase()) ?? null;
  if (!targets.every((v) => cards.some((c) => c.card.marker!.toLowerCase() === v.badge.toLowerCase()))) return null;
  // Adverts are short; texts of a hundred words and more (B2 Lesen 2's longer cards, C1 Lesen 2) are read as a text, not a grid.
  if (cards.some((c) => wordsOf(c.card) > AD_GRID_MAX_WORDS)) return null;
  // Adverts name themselves in a few words; when every card opens with a whole sentence (opinions, letters), it is a
  // set of texts, read like any text (user 2026-12-15: "ilansa ilana göre", the Lesen 3 look for the rest).
  if (!cards.some((c) => adLike(c.card))) return null;
  let index = 0;
  const pieces: AdPiece[] = blocks.flatMap((b, at): AdPiece[] => {
    if (b.kind === "text") return [{ kind: "text", lines: b.lines }];
    if (b.kind === "example") return [{ kind: "example", block: b, at }];
    return [{ kind: "ad", card: b, at, index: index++, target: b.marker ? targetOf(b.marker) : null }];
  });
  return { pieces, none: views.find((v) => isNone(v)) ?? null };
}

/**
 * How a matching item with a reading text is answered: its gaps in the text ("insert", text insertion), the cards of
 * the text as its rows ("cards", headings to texts), situations to the adverts of the text ("ads"), else a list of rows.
 */
export function matchLayout(
  content: { left: ReadonlyArray<{ id: string; text: string }>; right: ReadonlyArray<{ id: string; text: string; image?: CandidateImage }> },
  reading: { text: string; title: string } | null,
): "insert" | "cards" | "ads" | "rows" {
  if (!reading) return "rows";
  const blocks = passageBlocks(reading.text, reading.title);
  if (linkPassage(blocks, content.left)) return "insert";
  if (rowCards(blocks, content.left)) return "cards";
  if (adGrid(blocks, targetViews(content.right, cardTitles(reading.text, reading.title), cardNumbers(reading.text, reading.title)))) return "ads";
  return "rows";
}

/** An advert's title in the grid: its own title line ("A  Computerkurs"), else its first line ("Anzeige A" heads it). */
export function adTitle(card: Card): { title: string | null; lines: string[] } {
  if (card.title) return { title: card.title, lines: card.lines };
  return { title: card.lines[0] ?? null, lines: card.lines.slice(1) };
}

/** A matching item answered on a Teil reading page as headings to texts or situations to adverts, with what both draw. */
export type ReadingMatch = {
  layout: "cards" | "ads";
  views: TargetView[];
  /** The targets as the card row names a choice: the heading, or the advert's title. */
  targets: Array<{ id: string; badge: string; label: string }>;
  /** Situations to adverts: the advert grid. */
  grid: { pieces: AdPiece[]; none: TargetView | null } | null;
};

/**
 * A matching item answered row by row, each row with its own list or buttons (situations to "Anzeige 1" ... "Anzeige 6",
 * people to statements): its targets as the card row names a choice. Null for any other item (the gaps of a text,
 * headings to texts, the advert grid). The card row then shows one card per row (user 2026-12-15: the question numbers
 * always top right, an empty one yellow, a click goes there).
 */
export function rowsMatch(item: Pick<CandidateItem, "content" | "stimulus">): Array<{ id: string; badge: string; label: string }> | null {
  if (item.content.kind !== "MATCHING" || item.content.left.length < 2) return null;
  const reading = item.stimulus?.kind === "READING" ? item.stimulus : null;
  if (matchLayout(item.content, reading) !== "rows") return null;
  const views = targetViews(
    item.content.right,
    reading ? cardTitles(reading.text, reading.title) : undefined,
    reading ? cardNumbers(reading.text, reading.title) : undefined,
  );
  return views.map((v) => ({ id: v.id, badge: v.badge, label: v.label }));
}

/** The headings-to-texts or situations-to-adverts model of a matching item with a reading text; null for any other item. */
export function readingMatch(item: Pick<CandidateItem, "content" | "stimulus">): ReadingMatch | null {
  if (item.content.kind !== "MATCHING" || item.stimulus?.kind !== "READING") return null;
  const { text, title } = item.stimulus;
  const layout = matchLayout(item.content, { text, title });
  if (layout !== "cards" && layout !== "ads") return null;
  const views = targetViews(item.content.right, cardTitles(text, title), cardNumbers(text, title));
  const grid = layout === "ads" ? adGrid(passageBlocks(text, title), views) : null;
  const adOf = (id: string) => grid?.pieces.find((p): p is Extract<AdPiece, { kind: "ad" }> => p.kind === "ad" && p.target?.id === id);
  const targets = views.map((v) => {
    const ad = adOf(v.id);
    return { id: v.id, badge: v.badge, label: (ad ? adTitle(ad.card).title : null) ?? v.label };
  });
  return { layout, views, targets, grid };
}
