import { describe, expect, it } from "vitest";
import type { TargetView } from "./match-targets";
import { letterStates, personName, pictureExample, pictureHolders, pictureLine, pictureTiles } from "./listening-picture-match";

const view = (badge: string): TargetView => ({ id: `t${badge}`, badge, label: `Bild ${badge}`, caption: null, disc: null, image: { slot: badge, w: 3, h: 2, alt: badge } });
const AI = ["A", "B", "C", "D", "F", "G", "H", "I"].map(view);

const INSTRUCTION = [
  "Du hörst ein Gespräch. Du hörst den Text einmal.",
  "Warum können Marcels und Konstantins Freunde heute Nachmittag nicht in den Park gehen?",
  "Wähle zu jeder Person ein passendes Bild aus A bis I. Wähle jeden Buchstaben nur einmal.",
  "",
  "Beispiel: Konstantin, Lösung: E",
].join("\n");

const badges = (tiles: ReturnType<typeof pictureTiles>) => tiles.map((t) => (t.kind === "target" ? t.view.badge : `(${t.badge})`)).join("");

describe("listening picture matching", () => {
  it("reads the worked example in the ways the books write it", () => {
    expect(pictureExample(INSTRUCTION)).toEqual({ who: "Konstantin", letter: "E" });
    expect(pictureExample("Sieh dir jetzt die Bilder an.\n\nBeispiel: 0 Konstantin, Lösung: e")).toEqual({ who: "Konstantin", letter: "E" });
    expect(pictureExample("Beispiel 0: Frau Berg - Lösung B")).toEqual({ who: "Frau Berg", letter: "B" });
    expect(pictureExample("Wähle zu jeder Person ein Bild.")).toBeNull();
  });

  it("puts the example's letter in its place when its picture is not a choice", () => {
    const tiles = pictureTiles(AI, { who: "Konstantin", letter: "E" });
    expect(badges(tiles)).toBe("ABCD(E)FGHI");
    expect(tiles[4]).toEqual({ kind: "example", badge: "E", example: "Konstantin" });
    expect(tiles.filter((t) => t.example !== null)).toHaveLength(1);
  });

  it("dims the example's own picture when it is one of the choices", () => {
    const tiles = pictureTiles([...AI, view("E")], { who: "Konstantin", letter: "E" });
    expect(badges(tiles)).toBe("ABCDEFGHI");
    expect(tiles[4]).toMatchObject({ kind: "target", example: "Konstantin" });
  });

  it("keeps the pictures as they are without an example, or with a letter that is not the strip's", () => {
    expect(badges(pictureTiles(AI, null))).toBe("ABCDFGHI");
    expect(badges(pictureTiles(AI, { who: "X", letter: "Z" }))).toBe("ABCDFGHI");
    expect(badges(pictureTiles(AI.slice(1), { who: "X", letter: "A" }))).toBe("(A)BCDFGHI");
    expect(badges(pictureTiles(AI.slice(0, 4), { who: "X", letter: "E" }))).toBe("ABCD(E)");
    // Shuffled choices are shown in letter order.
    expect(badges(pictureTiles([view("C"), view("A"), view("B")], null))).toBe("ABC");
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
    const row1 = letterStates(AI, matches, "r1", order);
    expect(row1.map((s) => s.badge).join("")).toBe("ABCDFGHI");
    expect(row1.find((s) => s.badge === "C")).toMatchObject({ on: true, takenBy: [3] });
    expect(row1.find((s) => s.badge === "A")).toMatchObject({ on: false, takenBy: [2] });
    expect(row1.find((s) => s.badge === "B")).toMatchObject({ on: false, takenBy: [] });
  });

  it("says the instruction as one line: the question and what to do", () => {
    expect(pictureLine(INSTRUCTION)).toBe(
      "Warum können Marcels und Konstantins Freunde heute Nachmittag nicht in den Park gehen? Wähle zu jeder Person ein passendes Bild aus A bis I. Wähle jeden Buchstaben nur einmal.",
    );
    expect(pictureLine("Sie hören ein Gespräch. Sehen Sie sich die Bilder an.")).toBe("Sie hören ein Gespräch. Sehen Sie sich die Bilder an.");
    expect(pictureLine("Wählen Sie für jede Person ein Bild.")).toBe("Wählen Sie für jede Person ein Bild.");
  });
});
