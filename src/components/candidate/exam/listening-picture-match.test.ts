import { describe, expect, it } from "vitest";
import type { TargetView } from "./match-targets";
import {
  letterStates,
  personName,
  pictureAspect,
  pictureChoices,
  pictureExample,
  pictureGridWidth,
  pictureHolders,
  pictureLine,
} from "./listening-picture-match";

const view = (badge: string, w = 3, h = 2): TargetView => ({ id: `t${badge}`, badge, label: `Bild ${badge}`, caption: null, disc: null, image: { slot: badge, w, h, alt: badge } });
const AI = ["A", "B", "C", "D", "F", "G", "H", "I"].map((b) => view(b));

const INSTRUCTION = [
  "Du hörst ein Gespräch. Du hörst den Text einmal.",
  "Warum können Marcels und Konstantins Freunde heute Nachmittag nicht in den Park gehen?",
  "Wähle zu jeder Person ein passendes Bild aus A bis I. Wähle jeden Buchstaben nur einmal.",
  "",
  "Beispiel: Konstantin, Lösung: E",
].join("\n");

const badges = (views: readonly TargetView[]) => views.map((v) => v.badge).join("");

describe("listening picture matching", () => {
  it("reads the worked example in the ways the books write it", () => {
    expect(pictureExample(INSTRUCTION)).toEqual({ who: "Konstantin", letter: "E" });
    expect(pictureExample("Sieh dir jetzt die Bilder an.\n\nBeispiel: 0 Konstantin, Lösung: e")).toEqual({ who: "Konstantin", letter: "E" });
    expect(pictureExample("Beispiel 0: Frau Berg - Lösung B")).toEqual({ who: "Frau Berg", letter: "B" });
    // A colon before "Lösung", and a sentence after it about the example's picture.
    expect(pictureExample("Beispiel: 0 Frau Weber: Lösung C. Bild C (aus dem Beispiel) ist schon weg.")).toEqual({ who: "Frau Weber", letter: "C" });
    // "Lösung: Bild H".
    expect(pictureExample("Beispiel: Tom, Lösung: Bild H")).toEqual({ who: "Tom", letter: "H" });
    expect(pictureExample("Wähle zu jeder Person ein Bild.")).toBeNull();
  });

  it("offers the pictures in letter order without the example's, whose letter is simply skipped", () => {
    expect(badges(pictureChoices(AI, { who: "Konstantin", letter: "E" }, {}))).toBe("ABCDFGHI");
    // The example's own picture among the choices is left out too: the book says it cannot be chosen.
    const withE = [...AI, view("E")];
    expect(badges(pictureChoices(withE, { who: "Konstantin", letter: "E" }, {}))).toBe("ABCDFGHI");
    // ... unless a row already holds it (a saved answer never disappears).
    expect(badges(pictureChoices(withE, { who: "Konstantin", letter: "E" }, { r1: "tE" }))).toBe("ABCDEFGHI");
    // Without an example every picture stays; shuffled choices are shown in letter order.
    expect(badges(pictureChoices(withE, null, {}))).toBe("ABCDEFGHI");
    expect(badges(pictureChoices([view("C"), view("A"), view("B")], null, {}))).toBe("ABC");
  });

  it("names a person without the book's task number", () => {
    expect(personName("6 Nora")).toBe("Nora");
    expect(personName("10. Lenja")).toBe("Lenja");
    expect(personName("Milana")).toBe("Milana");
    expect(personName("2000")).toBe("2000");
  });

  it("knows which rows hold each picture and what each letter of a row shows", () => {
    const order = ["r1", "r2", "r3"];
    const matches = { r1: "tC", r3: "tC", r2: "tA" };
    expect(pictureHolders(matches, order)).toEqual(new Map([["tC", [1, 3]], ["tA", [2]]]));
    const row1 = letterStates(pictureChoices(AI, null, matches), matches, "r1", order);
    expect(row1.map((s) => s.badge).join("")).toBe("ABCDFGHI");
    expect(row1.find((s) => s.badge === "C")).toMatchObject({ on: true, takenBy: [3] });
    expect(row1.find((s) => s.badge === "A")).toMatchObject({ on: false, takenBy: [2] });
    expect(row1.find((s) => s.badge === "B")).toMatchObject({ on: false, takenBy: [] });
  });

  it("gives every tile the pictures' shape", () => {
    expect(pictureAspect(AI)).toBe(1.5);
    expect(pictureAspect([view("A", 4, 3), view("B", 3, 2), view("C", 2, 1)])).toBe(1.5);
    expect(pictureAspect([{ image: undefined }])).toBe(1.5);
  });

  it("makes the picture grid as wide as it can be while its rows fit the card's height", () => {
    // Eight 3:2 pictures, three across in three rows, 6px gaps, 330px of room: tiles 106px high and 159px wide.
    expect(pictureGridWidth({ room: 330, count: 8, aspect: 1.5, gap: 6 })).toBe(489);
    // More room, a wider grid; two rows for six pictures.
    expect(pictureGridWidth({ room: 500, count: 8, aspect: 1.5, gap: 6 })).toBeGreaterThan(489);
    expect(pictureGridWidth({ room: 206, count: 6, aspect: 1.5, gap: 6 })).toBe(462);
    expect(pictureGridWidth({ room: 0, count: 8, aspect: 1.5, gap: 6 })).toBe(12);
  });

  it("says the instruction as one line: the question and what to do", () => {
    expect(pictureLine(INSTRUCTION)).toBe(
      "Warum können Marcels und Konstantins Freunde heute Nachmittag nicht in den Park gehen? Wähle zu jeder Person ein passendes Bild aus A bis I. Wähle jeden Buchstaben nur einmal.",
    );
    expect(pictureLine("Sie hören ein Gespräch. Sehen Sie sich die Bilder an.")).toBe("Sie hören ein Gespräch. Sehen Sie sich die Bilder an.");
    expect(pictureLine("Wählen Sie für jede Person ein Bild.")).toBe("Wählen Sie für jede Person ein Bild.");
  });
});
