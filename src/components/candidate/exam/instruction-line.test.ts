import { describe, expect, it } from "vitest";
import { inlineExamplesAsText, instructionLine, splitMaterial, withoutExample } from "./instruction-line";

/*
 * Every instruction here is invented, in the shapes the sets use (a read-first sentence, the task, an order note, a
 * worked example with its options and solution). The real ones were checked with a throwaway script, not here.
 */

const READING = [
  "Lesen Sie zuerst den Artikel. Lösen Sie dann die Aufgaben. Was sagt der Artikel? Wählen Sie die passende Antwort (A, B, C). Die Reihenfolge der Aufgaben ist nicht immer die Reihenfolge im Artikel.",
  "",
  "Beispiel: Im Stadtpark",
  "A) gibt es einen See.",
  "B) darf man grillen.",
  "C) spielt abends Musik.",
  "Lösung: B",
].join("\n");

describe("instructionLine", () => {
  it("keeps the task in one line, the rest in the full wording and the worked example on its own", () => {
    const line = instructionLine(READING);
    expect(line.short).toBe("Was sagt der Artikel? Wählen Sie die passende Antwort (A, B, C).");
    expect(line.full).toBe(
      "Lesen Sie zuerst den Artikel. Lösen Sie dann die Aufgaben. Was sagt der Artikel? Wählen Sie die passende Antwort (A, B, C). Die Reihenfolge der Aufgaben ist nicht immer die Reihenfolge im Artikel.",
    );
    expect(line.example).toBe("Beispiel: Im Stadtpark\nA) gibt es einen See.\nB) darf man grillen.\nC) spielt abends Musik.\nLösung: B");
  });

  it("keeps the line breaks of the full wording and the rules that only refer to the example out of the line", () => {
    const line = instructionLine(
      [
        "Lesen Sie die fünf Fragen und dann die sechs Plakate (A bis F). Welches Plakat passt zu welcher Frage?",
        "Nehmen Sie jedes Plakat nur einmal.",
        "Das Plakat aus dem Beispiel können Sie nicht mehr nehmen.",
        "Wenn kein Plakat passt, wählen Sie X.",
      ].join("\n"),
    );
    expect(line.short).toBe("Welches Plakat passt zu welcher Frage? Nehmen Sie jedes Plakat nur einmal.");
    expect(line.full.split("\n")).toHaveLength(4);
    expect(line.full).toContain("Das Plakat aus dem Beispiel können Sie nicht mehr nehmen.");
    expect(line.example).toBeNull();
  });

  it("leaves 'zum Beispiel' inside a sentence alone", () => {
    const line = instructionLine("Ordnen Sie jedem Absatz eine Überschrift zu, zum Beispiel die Zeile über dem Text.");
    expect(line.short).toBe("Ordnen Sie jedem Absatz eine Überschrift zu, zum Beispiel die Zeile über dem Text.");
    expect(line.example).toBeNull();
  });

  it("takes the task out of a sentence that starts with reading ('Lesen Sie ... und entscheiden Sie ...')", () => {
    expect(instructionLine("Lesen Sie den Brief und entscheiden Sie, welches Wort (a, b oder c) in die Lücke gehört.").short).toBe(
      "Entscheiden Sie, welches Wort (a, b oder c) in die Lücke gehört.",
    );
    expect(instructionLine("Lesen Sie den Bericht und lösen Sie dann die Aufgaben: Wählen Sie die richtige Antwort (A, B oder C).").short).toBe(
      "Wählen Sie die richtige Antwort (A, B oder C).",
    );
    expect(instructionLine("Kreuzen Sie die richtige Antwort an und übertragen Sie sie am Ende auf den Antwortbogen.").short).toBe(
      "Kreuzen Sie die richtige Antwort an.",
    );
  });

  it("drops what the recording does and the rule for a row without an answer", () => {
    expect(instructionLine("Sie hören eine Durchsage. Sie hören sie zweimal.\nWählen Sie für jede Frage a, b oder c.").short).toBe(
      "Wählen Sie für jede Frage a, b oder c.",
    );
    expect(instructionLine("Du hörst ein Gespräch. Wähle für jede Person ein Bild.").short).toBe("Wähle für jede Person ein Bild.");
    expect(instructionLine("Welche Notiz passt zu welcher Person? Für eine Person gibt es keine Notiz. Wählen Sie dann X.").short).toBe(
      "Welche Notiz passt zu welcher Person?",
    );
  });

  it("drops the 'then' of a reading order from the task on its own line", () => {
    expect(instructionLine("Lesen Sie zuerst die Überschriften. Ordnen Sie dann jedem Absatz eine Überschrift zu.").short).toBe(
      "Ordnen Sie jedem Absatz eine Überschrift zu.",
    );
  });

  it("keeps only the first task when the tasks together are too long for one line", () => {
    const line = instructionLine(
      "Was planen die Leute für das lange Wochenende im Mai? Wählen Sie für jede Person aus der Liste genau einen Ausflug aus. Nehmen Sie jeden Ausflug nur einmal.",
    );
    expect(line.short).toBe("Was planen die Leute für das lange Wochenende im Mai?");
  });

  it("is never empty: without a task it falls back to the first sentence", () => {
    expect(instructionLine("Sie hören ein Gespräch über einen Ausflug.").short).toBe("Sie hören ein Gespräch über einen Ausflug.");
    expect(instructionLine("Folgende Wörter bzw. Namen stehen an der Tafel:\nH. Berger: Gärtner\n\nSie hören einen Vortrag über Gärten.").short).toBe(
      "Sie hören einen Vortrag über Gärten.",
    );
    expect(instructionLine("")).toEqual({ short: "", full: "", example: null, material: null });
    expect(instructionLine(null)).toEqual({ short: "", full: "", example: null, material: null });
  });

  it("finds the example in its other spellings and ends it after its solution", () => {
    const line = instructionLine("Wählen Sie Ja oder Nein.\nBeispiel 0: Tom fährt gern Rad. Lösung: Ja\nSie haben jetzt eine Minute Zeit.\n\nDer Text beginnt gleich.");
    expect(line.example).toBe("Beispiel 0: Tom fährt gern Rad. Lösung: Ja");
    expect(line.full).toBe("Wählen Sie Ja oder Nein.\nSie haben jetzt eine Minute Zeit.\n\nDer Text beginnt gleich.");
    expect(instructionLine("Welcher Satz passt?\n\nBeispiel zu Text 1: Im Café gibt es\na) Kuchen.\nb) Suppe.").example).toBe("Beispiel zu Text 1: Im Café gibt es\na) Kuchen.\nb) Suppe.");
    expect(instructionLine("Welcher Satz passt?\n\nBeispiel\nDer Laden ist zu.").example).toBe("Beispiel\nDer Laden ist zu.");
  });

  it("does not take a sentence that only names an example text for the example", () => {
    const line = instructionLine("Ordnen Sie jedem Text eine Überschrift zu.\nBeispieltext 1 passt noch zu einer zweiten Überschrift.");
    expect(line.example).toBeNull();
    expect(line.short).toBe("Ordnen Sie jedem Text eine Überschrift zu.");
  });
});

describe("withoutExample", () => {
  it("leaves a prompt without its worked example, and nothing of a prompt that is only one", () => {
    expect(withoutExample("Welche Notiz passt?\n\nBeispiel: 0 Lena, Lösung: c")).toBe("Welche Notiz passt?");
    expect(withoutExample("Beispiel: Lena, Lösung: c")).toBe("");
    expect(withoutExample("Welche Notiz passt zu Lena?")).toBe("Welche Notiz passt zu Lena?");
  });
});

describe("inlineExamplesAsText", () => {
  it("writes a gap text's worked example as its word and leaves the gaps", () => {
    expect(inlineExamplesAsText("Mit dem Projekt [Beispiel 0: wollen] die Schulen {{g1}} Kinder helfen.")).toBe("Mit dem Projekt wollen die Schulen {{g1}} Kinder helfen.");
    expect(inlineExamplesAsText("Der Garten [Beispiel: blüht]")).toBe("Der Garten blüht");
    expect(inlineExamplesAsText("Eine Liste [1] ohne Beispiel.")).toBe("Eine Liste [1] ohne Beispiel.");
  });
});

describe("material the student answers from stays on screen", () => {
  it("keeps a list of terms written up before a lecture, the how-to gives the short line", () => {
    const text = [
      "Diese Wörter stehen vor dem Vortrag an der Tafel:",
      "der Leuchtturm: Turm mit Licht für Schiffe",
      "die Brandung: Wellen an der Küste",
      "Jonas Feldmann: Kapitän aus Kiel",
      "die Seekarte: Karte für Seeleute",
      "",
      "Sie hören einen Vortrag über alte Leuchttürme. Beantworten Sie die Fragen kurz.",
    ].join("\n");
    const line = instructionLine(text);
    expect(line.material).toContain("der Leuchtturm: Turm mit Licht für Schiffe");
    expect(line.material?.startsWith("Diese Wörter stehen vor dem Vortrag an der Tafel:")).toBe(true);
    expect(line.short).not.toContain("Leuchtturm:");
    expect(line.short).toContain("Beantworten Sie die Fragen kurz.");
  });

  it("keeps a block under a short heading (a brochure's part) and writes an inline example as plain words", () => {
    const text = [
      "Hören Sie die Nachricht. Ergänzen Sie fehlende Angaben.",
      "",
      "Herbstfahrt an den Bodensee",
      "Abfahrt am Samstag um 7 Uhr am Busbahnhof, Rückkehr am Sonntag gegen 20 Uhr.",
      "Im Preis enthalten sind [Beispiel 0: zwei] Übernachtungen und eine Schifffahrt.",
    ].join("\n");
    const { howTo, material } = splitMaterial(text);
    expect(howTo).toBe("Hören Sie die Nachricht. Ergänzen Sie fehlende Angaben.");
    expect(material).toContain("Herbstfahrt an den Bodensee");
    expect(material).toContain("Im Preis enthalten sind zwei Übernachtungen");
    expect(material).not.toContain("Beispiel");
  });

  it("does not take a context sentence or a short second how-to for material", () => {
    const context = [
      "Lesen Sie die Situationen und die Anzeigen.",
      "",
      "Die Moderatorin einer Sendung spricht mit zwei Gästen über das Wohnen in der Stadt und auf dem Land, über Mieten und über lange Wege zur Arbeit.",
    ].join("\n");
    expect(instructionLine(context).material).toBeNull();
    expect(instructionLine("Lesen Sie den Text.\n\nWählen Sie die richtige Antwort.").material).toBeNull();
  });
});
