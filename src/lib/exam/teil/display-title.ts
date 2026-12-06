/*
 * The title a candidate sees over a Teil item's text or recording. Official and publisher sets keep their source book's
 * own part name in the stimulus title ("Leseverstehen Teil 3: Anzeigen a-l"), which then sits under the exam's own
 * part header ("Lesen 2") and contradicts it. The stored title stays verbatim; the candidate's view drops the leading
 * part label. Pure, applied at serve time.
 */

const SECTION =
  "(?:Leseverstehen|Lesen|Hörverstehen|Hören|Sprachbausteine|Schriftlicher\\s+Ausdruck|Mündlicher\\s+Ausdruck|Mündliche\\s+Prüfung|Schreiben|Sprechen)";
const PART_WORD = "(?:Teil|Aufgabe|Modul)";
const NUMBER = "\\d+\\s*[A-Da-d]?";
const SEPARATOR = "(?::\\s*|\\s+[-\\u2013]\\s+)";

/** "Leseverstehen Teil 3:", "Lesen, Aufgabe 2 -", "Hörverstehen 2:", "Lesen:", or a bare "Lesen Teil 1". */
const SECTION_LABEL = new RegExp(`^${SECTION}(?:\\s*,?\\s*(?:${PART_WORD}\\s*)?${NUMBER})?\\s*(?:${SEPARATOR}|$)`, "i");

/** "Teil 2:", "Aufgabe 11:" or a bare "Aufgabe 6": the source's own part or item number. */
const NUMBERED_LABEL = new RegExp(`^${PART_WORD}\\s*${NUMBER}\\s*(?:${SEPARATOR}|$)`, "i");

/** "(Aufgaben 1 und 2)", "(Aufgabe 3)", "(Aufgaben 5-8)" at the end: the source's item numbers. */
const ITEM_RANGE = /\s*\(\s*Aufgaben?\s+\d+(?:\s*(?:und|bis|,|-|–)\s*\d+)*\s*\)\s*$/i;

/** A title that is nothing but "Aufgaben 1-5" or "Teil 2". */
const ONLY_RANGE = /^(?:Aufgaben?|Teil)\s+\d+(?:\s*(?:und|bis|,|-|–)\s*\d+)*$/i;

export function candidateStimulusTitle(title: string): string {
  let out = title.trim();
  for (let i = 0; i < 2; i++) {
    const before = out;
    out = out.replace(SECTION_LABEL, "").replace(NUMBERED_LABEL, "").trim();
    if (out === before) break;
  }
  out = out.replace(ITEM_RANGE, "").trim();
  if (ONLY_RANGE.test(out)) return "";
  return out;
}
