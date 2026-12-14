import { describe, expect, it } from "vitest";
import { passageBlocks } from "@/lib/exam/passage-blocks";
import type { CandidateItem } from "@/lib/exam/safe";
import { matchRowCards } from "./exam-shell";
import { popPlacement } from "./GapPopover";
import { AD_GRID_MAX_WORDS, adGrid, adTitle, cardScrollTop, cardTitles, matchLayout, readingMatch, targetViews } from "./match-targets";

/*
 * The lead review of 2026-12-14 (reading and grammar fit at 1366 x 650): the advert grid of situations to adverts, the
 * card row of a one-matching Teil, the current text brought into view, the word panel floating over the text.
 */

const ADS =
  "Beispiel\nMario möchte einen Sommerkurs besuchen.\nLösung: Anzeige C\n\n" +
  "Anzeige A\nSprachkurse am Abend\nJeden Dienstag und Donnerstag ab 18 Uhr.\n\n" +
  "Anzeige B\nHörbücher für Lernende\nLeichte Romane zum Hören.\n\n" +
  "Anzeige C\nSommerkurs in Wien\nVier Wochen im Juli.";
const SITUATIONS = [
  { id: "l1", text: "Juan kann nur am Abend einen Kurs besuchen." },
  { id: "l2", text: "Giovanna sucht Hörbücher." },
  { id: "l3", text: "Maria möchte am Computer lernen." },
];
const AD_TARGETS = [
  { id: "ra", text: "Anzeige A" },
  { id: "rb", text: "Anzeige B" },
  { id: "r0", text: "Keine Anzeige passt" },
];
const HEADINGS_TEXT = "Text 1\nDie Linie 7 fährt ab Mai bis zum Bahnhof.\n\nText 2\nDie Bibliothek öffnet donnerstags bis 20 Uhr.";
const TEXT_ROWS = [
  { id: "l1", text: "Text 1" },
  { id: "l2", text: "Text 2" },
];
const HEADINGS = [
  { id: "a", text: "A: Neue Buslinie zum Bahnhof" },
  { id: "b", text: "B: Bibliothek länger geöffnet" },
  { id: "c", text: "C: Konzert im Stadtpark" },
];

const matchingItem = (left: typeof SITUATIONS, right: typeof AD_TARGETS, text: string): Pick<CandidateItem, "content" | "stimulus"> =>
  ({ content: { kind: "MATCHING", left, right }, stimulus: { kind: "READING", title: "Anzeigen", text } }) as Pick<CandidateItem, "content" | "stimulus">;

describe("matchLayout: how a matching item with a reading text is answered", () => {
  it("knows headings to texts, situations to adverts and a plain row list apart", () => {
    expect(matchLayout({ left: TEXT_ROWS, right: HEADINGS }, { text: HEADINGS_TEXT, title: "Kurzmeldungen" })).toBe("cards");
    expect(matchLayout({ left: SITUATIONS, right: AD_TARGETS }, { text: ADS, title: "Anzeigen" })).toBe("ads");
    expect(matchLayout({ left: SITUATIONS, right: AD_TARGETS }, { text: "Ein Text ohne Anzeigen.", title: "Text" })).toBe("rows");
    expect(matchLayout({ left: SITUATIONS, right: AD_TARGETS }, null)).toBe("rows");
  });

  it("reads long texts as a text, not as an advert grid", () => {
    const long = Array.from({ length: AD_GRID_MAX_WORDS + 5 }, () => "Wort").join(" ");
    const text = `Anzeige A\nTitel\n${long}\n\nAnzeige B\nTitel\nKurz.`;
    expect(matchLayout({ left: SITUATIONS, right: AD_TARGETS }, { text, title: "Anzeigen" })).toBe("rows");
  });
});

describe("adGrid: the pieces of the advert grid", () => {
  const blocks = passageBlocks(ADS, "Anzeigen");
  const views = targetViews(AD_TARGETS, cardTitles(ADS, "Anzeigen"));
  const grid = adGrid(blocks, views)!;

  it("keeps the worked example and every advert in the text's order, the example's advert not pickable", () => {
    expect(grid.pieces.map((p) => p.kind)).toEqual(["example", "ad", "ad", "ad"]);
    const ads = grid.pieces.flatMap((p) => (p.kind === "ad" ? [[p.card.marker, p.target?.id ?? null]] : []));
    expect(ads).toEqual([
      ["A", "ra"],
      ["B", "rb"],
      ["C", null],
    ]);
  });

  it("gives the 'fits nobody' target apart, for the situation card", () => {
    expect(grid.none?.id).toBe("r0");
  });

  it("titles an advert by its first line when its heading only names the letter", () => {
    const first = grid.pieces.find((p) => p.kind === "ad");
    expect(first && first.kind === "ad" ? adTitle(first.card) : null).toEqual({ title: "Sprachkurse am Abend", lines: ["Jeden Dienstag und Donnerstag ab 18 Uhr."] });
  });

  it("is null when an advert target has no card in the text", () => {
    expect(adGrid(blocks, targetViews([...AD_TARGETS, { id: "rd", text: "Anzeige D" }], cardTitles(ADS, "Anzeigen")))).toBeNull();
  });
});

describe("readingMatch and matchRowCards: the card row of a one-matching Teil", () => {
  it("names situations by number and a chosen advert by its letter and title", () => {
    const model = readingMatch(matchingItem(SITUATIONS, AD_TARGETS, ADS))!;
    expect(model.layout).toBe("ads");
    const cards = matchRowCards({ rows: SITUATIONS, layout: "ads", targets: model.targets, matches: { l2: "rb" }, current: "l1" });
    expect(cards.map((c) => [c.number, c.label, c.preview, c.current])).toEqual([
      [1, null, null, true],
      [2, null, "B: Hörbücher für Lernende", false],
      [3, null, null, false],
    ]);
  });

  it("names texts by their own words and a chosen heading by its words", () => {
    const model = readingMatch(matchingItem(TEXT_ROWS, HEADINGS, HEADINGS_TEXT))!;
    expect(model.layout).toBe("cards");
    const bId = model.views.find((v) => v.badge === "B")!.id;
    const cards = matchRowCards({ rows: TEXT_ROWS, layout: "cards", targets: model.targets, matches: { l2: bId }, current: "l1" });
    expect(cards.map((c) => [c.label, c.preview])).toEqual([
      ["Text 1", null],
      ["Text 2", "Bibliothek länger geöffnet"],
    ]);
  });

  it("is null for any other item", () => {
    expect(readingMatch(matchingItem(SITUATIONS, AD_TARGETS, "Ein Text ohne Anzeigen."))).toBeNull();
  });
});

describe("cardScrollTop: the current text comes into view in the text pane", () => {
  it("leaves the pane alone when the card's top is in the upper half, under the toolbar", () => {
    expect(cardScrollTop({ cardTop: 80, scrollTop: 300, viewHeight: 400, topClear: 56 })).toBeNull();
  });

  it("scrolls the card's top just under the toolbar when it is below or above the view", () => {
    expect(cardScrollTop({ cardTop: 900, scrollTop: 300, viewHeight: 400, topClear: 56 })).toBe(1144);
    expect(cardScrollTop({ cardTop: -200, scrollTop: 300, viewHeight: 400, topClear: 56 })).toBe(44);
    expect(cardScrollTop({ cardTop: -500, scrollTop: 300, viewHeight: 400, topClear: 56 })).toBe(0);
  });
});

describe("popPlacement: the word panel floats under its gap, or above it", () => {
  const view = { viewTop: -1000, viewBottom: 5000 };

  it("opens under the gap when it fits in the card and the window", () => {
    expect(popPlacement({ gapTop: 100, gapBottom: 130, popHeight: 120, boxHeight: 600, ...view })).toBe(138);
  });

  it("opens above the gap near the card's end", () => {
    expect(popPlacement({ gapTop: 500, gapBottom: 530, popHeight: 120, boxHeight: 600, ...view })).toBe(372);
  });

  it("opens above the gap when the bottom bar would cover it", () => {
    expect(popPlacement({ gapTop: 300, gapBottom: 330, popHeight: 120, boxHeight: 900, viewTop: -100, viewBottom: 400 })).toBe(172);
  });

  it("stays inside the card when neither side has room", () => {
    const top = popPlacement({ gapTop: 60, gapBottom: 90, popHeight: 150, boxHeight: 200, ...view });
    expect(top).toBeGreaterThanOrEqual(8);
    expect(top + 150).toBeLessThanOrEqual(200);
  });
});
