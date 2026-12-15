/**
 * How a word bank's words are SHOWN. Many imported banks are written in capitals as in the printed exam ("FÜR", "AM
 * BESTEN"); the student should read normal German. Display only: the stored pool, the key and the saved answers stay
 * exactly as they are, so scoring and matching never see these spellings.
 */

/** Words whose normal spelling is not plain lower case (nouns, nominalised words, ß). Keys are the capital forms. */
const SPELLING: Readonly<Record<string, string>> = {
  BESUCH: "Besuch",
  ERFAHRUNG: "Erfahrung",
  ERFOLG: "Erfolg",
  GENAUERES: "Genaueres",
  INTERESSANTES: "Interessantes",
  AUSSERDEM: "außerdem",
  GROSS: "groß",
  // The only bank that holds it (a distractor next to "wohnen") uses the verb, not the noun "Leben".
  LEBEN: "leben",
  "AM BESTEN": "am besten",
  "VOR ALLEM": "vor allem",
  "ZUM SCHLUSS": "zum Schluss",
};

/** Whether a pool is written in capitals: it has words and none has a lower case letter. */
export function isCapitalBank(pool: readonly string[]): boolean {
  const words = pool.filter((w) => /\p{L}/u.test(w));
  return words.length > 0 && words.every((w) => w === w.toUpperCase());
}

/** One capital word in its normal spelling (a table entry, else lower case). */
export function normalSpelling(word: string): string {
  const known = SPELLING[word.trim().toUpperCase()];
  return known ?? word.toLowerCase();
}

/** The first letter as a capital ("am besten" -> "Am besten"). */
export function capitalFirst(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/**
 * Whether a gap stands where a sentence starts: nothing before it, or the text right before it ends a sentence (". ",
 * "! ", "? ", an opening quote) or a line (a new paragraph, e.g. after a salutation's blank line).
 */
export function startsSentence(before: string): boolean {
  return before === "" || /(?:^|[.!?„“"»]|\n)[ \t]*$/u.test(before);
}

/**
 * The text a word is shown as. `capitals` is the bank's own flag (isCapitalBank): a bank that is not written in
 * capitals is shown as it is. `sentenceStart` gives the word a capital first letter.
 */
export function displayWord(word: string, capitals: boolean, sentenceStart = false): string {
  if (!capitals || !word) return word;
  const shown = normalSpelling(word);
  return sentenceStart ? capitalFirst(shown) : shown;
}

/** For each gap id of a cloze text, whether it stands at a sentence start (from the parts clozeParts gives). */
export function gapSentenceStarts(parts: ReadonlyArray<{ text: string } | { gapId: string }>): Map<string, boolean> {
  const starts = new Map<string, boolean>();
  parts.forEach((part, i) => {
    if (!("gapId" in part) || starts.has(part.gapId)) return;
    const prev = i === 0 ? null : parts[i - 1];
    // Nothing before it: a start. Another gap right before it: not a start.
    starts.set(part.gapId, prev === null ? true : "text" in prev ? startsSentence(prev.text) : false);
  });
  return starts;
}
