import { describe, expect, it } from "vitest";
import { cardTitles, targetViews } from "./match-targets";

const list = (...texts: string[]) => texts.map((text, i) => ({ id: `r${i + 1}`, text }));

describe("targetViews: lettered adverts", () => {
  it("gives capital adverts a toned disc and their card's title, the 'fits nobody' entry a plain one", () => {
    const text = "A  Computerkurs\nWord und Excel.\n\nB  Fotostudio Klick\nBewerbungsfotos.\n\nC  Fahrradladen\nStadträder.";
    const views = targetViews(list("Anzeige B", "Anzeige A", "Anzeige C", "Keine Anzeige passt"), cardTitles(text, "Kleinanzeigen"));
    expect(views.map((v) => [v.badge, v.label, v.disc !== null])).toEqual([
      ["A", "Computerkurs", true],
      ["B", "Fotostudio Klick", true],
      ["C", "Fahrradladen", true],
      ["0", "Keine Anzeige passt", false],
    ]);
  });

  it("treats a publisher's lowercase adverts the same: their own letter, a toned disc and the card's title", () => {
    const text = "a Computerkurs\nWord und Excel.\n\nb Fotostudio Klick\nBewerbungsfotos.\n\nc Fahrradladen\nStadträder.";
    const titles = cardTitles(text, "Kleinanzeigen");
    expect([...titles]).toEqual([
      ["a", "Computerkurs"],
      ["b", "Fotostudio Klick"],
      ["c", "Fahrradladen"],
    ]);
    const views = targetViews(list("Anzeige c", "Anzeige a", "X: keine Lösung", "Anzeige b"), titles);
    expect(views.map((v) => [v.badge, v.label, v.disc !== null])).toEqual([
      ["a", "Computerkurs", true],
      ["b", "Fotostudio Klick", true],
      ["c", "Fahrradladen", true],
      ["X", "keine Lösung", false],
    ]);
    // The same tone as the capital list's: a and A wear one colour.
    const capital = targetViews(list("Anzeige A", "Anzeige B", "Anzeige C"));
    expect(views.slice(0, 3).map((v) => v.disc)).toEqual(capital.map((v) => v.disc));
  });

  it("keeps the plain label without a card title, and no disc for a list of words", () => {
    expect(targetViews(list("Anzeige a", "Anzeige b", "x: keine Lösung")).map((v) => [v.badge, v.label])).toEqual([
      ["a", "Anzeige a"],
      ["b", "Anzeige b"],
      ["x", "keine Lösung"],
    ]);
    expect(targetViews(list("beide", "Frau Demir", "keiner von beiden")).every((v) => v.disc === null)).toBe(true);
  });
});
