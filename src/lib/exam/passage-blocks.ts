/**
 * A reading passage split into blocks for the exam screen: the parts of a
 * notice board or advert list ("Kurs 1: ...", "A", "B") become cards, the rest
 * stays prose. Pure text parsing; the only markup a body may carry is the
 * presentation syntax of docs/TEIL-SETS.md ("Stimuli"):
 * - a block opening with `### <title>` is a card with that title and no letter
 *   or number (one reader's letter, one survey); the `###` is never shown;
 * - a block opening with `Beispiel` or `Beispiel: <title>` is the worked
 *   example (`kind: "example"`), drawn muted and clearly not a question.
 * `heading` is always the block's first line as written (trimmed): a picture's
 * `card` names a card by it (`placeCardImages`).
 */
export type PassageBlock =
  | { kind: "card"; heading: string; lines: string[]; marker: string | null; title: string | null }
  | { kind: "example"; heading: string; lines: string[]; title: string | null }
  | { kind: "text"; lines: string[] };

/** `### Title`: three hashes, then the title (a bare `###` gives a card without one). Never `####`. */
const HASH_HEADING = /^###(?!#)\s*(.*)$/;
/** `Beispiel` alone, or `Beispiel: <title>`. Not "Beispiele", not "Beispielsweise". */
const EXAMPLE_HEADING = /^Beispiel(?:\s*:\s*(.*))?$/;

/** The block as a `###` card or the worked example, or null: those two are always drawn so, alone or not. */
function explicitBlock(lines: string[]): PassageBlock | null {
  const clean = (t: string | undefined) => (t && t.trim() !== "" ? t.trim() : null);
  const hash = HASH_HEADING.exec(lines[0]);
  if (hash) return { kind: "card", heading: lines[0], lines: lines.slice(1), marker: null, title: clean(hash[1]) };
  const example = EXAMPLE_HEADING.exec(lines[0]);
  if (example) return { kind: "example", heading: lines[0], lines: lines.slice(1), title: clean(example[1]) };
  return null;
}

const isExplicit = (lines: string[]) => HASH_HEADING.test(lines[0]) || EXAMPLE_HEADING.test(lines[0]);

const PART_KEYWORDS = "(?:Kurs|Anzeige|Text|Abschnitt|Angebot|Termin|Nachricht|Person)";
/** "Kurs 1:", "Anzeige B)", "Termin 2 -", or the bare label "Anzeige A" alone on its line. */
const PART_HEADING = new RegExp(`^${PART_KEYWORDS}\\s*(?:[0-9]{1,2}|[A-Z]{1,2})(?:\\s*[:.)-]|\\s*$)`);
/** A lone capital letter, "A", "B)" or "C.", heads one entry of an advert list. */
const LONE_LETTER = /^[A-Z][).]?$/;
/** A letter label with its title on the same line: "A  Computerkurs" (two spaces) or "A: Miriam Kessler". */
const LETTER_WITH_TITLE = /^[A-Z](?::\s|\s{2,})\S/;

/** "Kurs 1: Excel", "Anzeige B", "Termin 2 - Mittwoch": marker, then an optional title after the separator. */
const KEYWORD_HEADING = new RegExp(`^${PART_KEYWORDS}\\s*([0-9]{1,2}|[A-Z]{1,2})(?:\\s*[:.)-]\\s*(.*))?$`);
const LETTER_ONLY = /^([A-Z])[).]?$/;
const LETTER_TITLE = /^([A-Z])(?::\s+|\s{2,})(.+)$/;

/** The letter or number heading a card and its own title, when the heading has one. Never invented from prose. */
export function parseCardHeading(heading: string): { marker: string | null; title: string | null } {
  const clean = (t: string | undefined) => (t && t.trim() !== "" ? t.trim() : null);
  const kw = KEYWORD_HEADING.exec(heading);
  if (kw) return { marker: kw[1], title: clean(kw[2]) };
  const lone = LETTER_ONLY.exec(heading);
  if (lone) return { marker: lone[1], title: null };
  const lt = LETTER_TITLE.exec(heading);
  if (lt) return { marker: lt[1], title: clean(lt[2]) };
  return { marker: null, title: null };
}

const fold = (s: string) => s.replace(/\s+/g, " ").trim().toLocaleLowerCase("de");

const isCardHeading = (line: string) => PART_HEADING.test(line) || LONE_LETTER.test(line) || LETTER_WITH_TITLE.test(line);

/**
 * Remove a first line that only repeats the title. An exact repeat goes away.
 * A line that merely ends with the title ("Berger Logistik: Weiterbildung im
 * Herbst") also goes, unless it was the whole first block: then it carries
 * the company name, so it stays as a plain intro line.
 */
function dropTitleLine(blocks: string[][], title: string | undefined): string[][] {
  const wanted = title ? fold(title) : "";
  if (!wanted || blocks.length === 0) return blocks;
  const [first, ...rest] = blocks;
  // A `###` card or the example is placed on purpose (a picture may name it), never a title repeat.
  if (isExplicit(first)) return blocks;
  const line = fold(first[0]);
  const exact = line === wanted;
  const suffix = !exact && line.endsWith(wanted) && /[\s:\-,.]/.test(line.charAt(line.length - wanted.length - 1));
  if (!exact && !(suffix && first.length > 1)) return blocks;
  const remaining = first.slice(1);
  return remaining.length > 0 ? [remaining, ...rest] : rest;
}

/**
 * Lowercase labels, as the publisher books print them: "Anzeige a" alone on its line, a lone "a", or "a Holger" with
 * the title on the same line. A lowercase letter is a weak signal in prose, so these only count as a whole list: at
 * least three parts, headed a, b, c ... in that order with nothing in between (no other block opens with a label).
 */
const LOWER_KEYWORD = new RegExp(`^${PART_KEYWORDS}\\s*([a-z])(?:\\s*[:.)-]\\s*(.*))?$`);
const LOWER_LONE = /^([a-z])[).]?$/;
const LOWER_WITH_TITLE = /^([a-z])\s+(\S.{0,80})$/;

function lowerHeading(line: string): { marker: string; title: string | null } | null {
  const kw = LOWER_KEYWORD.exec(line);
  if (kw) return { marker: kw[1], title: kw[2]?.trim() || null };
  const lone = LOWER_LONE.exec(line);
  if (lone) return { marker: lone[1], title: null };
  const lt = LOWER_WITH_TITLE.exec(line);
  return lt ? { marker: lt[1], title: lt[2].trim() } : null;
}

/** The lowercase-labelled blocks as cards, or null when the blocks are not a clean a, b, c ... list. */
function lowercaseCards(blocks: string[][]): PassageBlock[] | null {
  const heads = blocks.map((lines) => (isExplicit(lines) ? null : lowerHeading(lines[0])));
  const found = heads.filter((h) => h !== null);
  if (found.length < 3) return null;
  if (!found.every((h, i) => h.marker === String.fromCharCode(97 + i))) return null;
  return blocks.map((lines, i): PassageBlock => {
    const h = heads[i];
    return explicitBlock(lines) ?? (h ? { kind: "card", heading: lines[0], lines: lines.slice(1), marker: h.marker, title: h.title } : { kind: "text", lines });
  });
}

export function passageBlocks(body: string, title?: string): PassageBlock[] {
  const raw = body
    .replace(/\r\n?/g, "\n")
    .split(/\n\s*\n/)
    .map((block) => block.split("\n").map((l) => l.trim()).filter((l) => l !== ""))
    .filter((lines) => lines.length > 0);

  const blocks = dropTitleLine(raw, title);
  // The labels of a notice board count only as a whole (two or more); a `###` card or the example always counts.
  const qualifying = blocks.filter((lines) => !isExplicit(lines) && isCardHeading(lines[0])).length;
  const asCards = qualifying >= 2;
  if (!asCards) {
    const lower = lowercaseCards(blocks);
    if (lower) return lower;
  }

  return blocks.map(
    (lines): PassageBlock =>
      explicitBlock(lines) ??
      (asCards && isCardHeading(lines[0]) ? { kind: "card", heading: lines[0], lines: lines.slice(1), ...parseCardHeading(lines[0]) } : { kind: "text", lines }),
  );
}

/**
 * Where the pictures of a text go: each one whose `card` equals the heading line of a card or of the example (as
 * written in the body, spaces around it aside) goes into that block, after its lines (`inBlock`, by block index, in
 * picture order); every other one, and one whose `card` names no such block, stays above the text (`above`).
 */
export function placeCardImages<T extends { card?: string }>(
  blocks: readonly PassageBlock[],
  images: readonly T[] | undefined,
): { above: T[]; inBlock: Map<number, T[]> } {
  const above: T[] = [];
  const inBlock = new Map<number, T[]>();
  for (const image of images ?? []) {
    const wanted = image.card?.trim();
    const at = wanted ? blocks.findIndex((b) => b.kind !== "text" && b.heading === wanted) : -1;
    if (at === -1) above.push(image);
    else inBlock.set(at, [...(inBlock.get(at) ?? []), image]);
  }
  return { above, inBlock };
}
