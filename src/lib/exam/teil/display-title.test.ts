import { describe, expect, it } from "vitest";
import { candidateStimulusTitle } from "./display-title";

const cases: Array<[string, string, string]> = [
  ["section + Teil + colon", "Leseverstehen Teil 3: Anzeigen a–l", "Anzeigen a–l"],
  ["comma after the section", "Leseverstehen, Teil 1: Texte 1–5", "Texte 1–5"],
  ["Aufgabe instead of Teil", "Leseverstehen Aufgabe 2: Texte 1–5", "Texte 1–5"],
  ["Lesen with a spaced en dash", "Lesen Teil 2 - Text", "Text"],
  ["spaced range inside the rest", "Lesen Aufgabe 2: Texte 1 – 5", "Texte 1 – 5"],
  ["rest keeps its own brackets", "Leseverstehen, Teil 3: Text (Überschrift gesucht)", "Text (Überschrift gesucht)"],
  ["section word and colon only", "Lesen: Sind elektronische Bücher die Zukunft?", "Sind elektronische Bücher die Zukunft?"],
  ["Hören section", "Hören Teil 2: Radio", "Radio"],
  ["Hörverstehen without Teil", "Hörverstehen 2: Durchsagen", "Durchsagen"],
  ["Sprachbausteine", "Sprachbausteine Teil 1: Brief", "Brief"],
  ["Schriftlicher Ausdruck", "Schriftlicher Ausdruck: Grafik", "Grafik"],
  ["bare item label with a topic", "Aufgabe 11: Wetterbericht", "Wetterbericht"],
  ["bare Teil label with a topic", "Teil 2: Anzeigen", "Anzeigen"],
  ["item range suffix", "Text 3 (Aufgaben 5 und 6)", "Text 3"],
  ["single item suffix", "Text 2 (Aufgabe 4)", "Text 2"],
  ["range with a dash", "Text 1 (Aufgaben 1-2)", "Text 1"],
  ["section alone", "Lesen", ""],
  ["section with Teil alone", "Leseverstehen Teil 3", ""],
  ["bare Aufgabe label", "Aufgabe 6", ""],
  ["bare Aufgaben range", "Aufgaben 1-5", ""],
  ["surrounding whitespace", "  Leseverstehen Teil 1:  Texte 1–3 ", "Texte 1–3"],
  // Titles that must stay as they are.
  ["real title", "Ein Tag auf dem Markt", "Ein Tag auf dem Markt"],
  ["ad title", "Anzeige a", "Anzeige a"],
  ["ads range", "Anzeigen a bis f", "Anzeigen a bis f"],
  ["Nummer label", "Nummer 7", "Nummer 7"],
  ["Gespräch number", "Gespräch 12", "Gespräch 12"],
  ["Text number", "Text 4", "Text 4"],
  ["spoken instruction", "Text 2: Sie hören eine Durchsage im Bus.", "Text 2: Sie hören eine Durchsage im Bus."],
  ["Lesen as a word of the title", "Lesen im Park", "Lesen im Park"],
  ["Hör- compound", "Hörsaal statt Hängematte", "Hörsaal statt Hängematte"],
  ["Teil- compound", "Teilnahmebedingungen einer Sprachschule", "Teilnahmebedingungen einer Sprachschule"],
  ["Sprach- compound", "Sprachschule", "Sprachschule"],
  ["Aufgabe inside the title", "Die Aufgabe des Staates", "Die Aufgabe des Staates"],
  ["empty", "", ""],
];

describe("candidateStimulusTitle", () => {
  it.each(cases)("%s", (_name, input, expected) => {
    expect(candidateStimulusTitle(input)).toBe(expected);
  });

  it("is idempotent", () => {
    for (const [, input] of cases) {
      const once = candidateStimulusTitle(input);
      expect(candidateStimulusTitle(once)).toBe(once);
    }
  });
});
