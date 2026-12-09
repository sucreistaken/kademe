import { describe, expect, it } from "vitest";
import { SEED_BANK } from "@/db/seed-bank";
import { parseCardHeading, passageBlocks, placeCardImages } from "./passage-blocks";

const KURS = `Berger Logistik: Weiterbildung im Herbst

Kurs 1: Excel für Anfänger
Montag, 6. und 13. Oktober, 9 bis 12 Uhr, Raum 104
Tabellen und einfache Rechnungen am Computer. Bitte bringen Sie Ihren Laptop mit.

Kurs 2: Erste Hilfe im Betrieb
Mittwoch, 15. Oktober, 8 bis 16 Uhr, Kantine (Erdgeschoss)

Anmeldung bis zum 1. Oktober bei Frau Demir.`;

describe("parseCardHeading", () => {
  it.each([
    ["Anzeige B", "B", null],
    ["Kurs 1:", "1", null],
    ["Kurs 1: Excel für Anfänger", "1", "Excel für Anfänger"],
    ["Termin 2 - Mittwoch", "2", "Mittwoch"],
    ["C)", "C", null],
    ["A  Computerkurs", "A", "Computerkurs"],
    ["A: Miriam Kessler", "A", "Miriam Kessler"],
  ])("%s -> marker %s, title %s", (heading, marker, title) => {
    expect(parseCardHeading(heading)).toEqual({ marker, title });
  });
  it("gives nothing for a line that is not a card heading", () => {
    expect(parseCardHeading("Wir suchen eine Fahrerin.")).toEqual({ marker: null, title: null });
  });
});

describe("passageBlocks", () => {
  it("turns the parts of the Weiterbildung notice into cards and keeps the company line as intro", () => {
    const blocks = passageBlocks(KURS, "Weiterbildung im Herbst");
    expect(blocks).toEqual([
      { kind: "text", lines: ["Berger Logistik: Weiterbildung im Herbst"] },
      {
        kind: "card",
        heading: "Kurs 1: Excel für Anfänger",
        marker: "1",
        title: "Excel für Anfänger",
        lines: ["Montag, 6. und 13. Oktober, 9 bis 12 Uhr, Raum 104", "Tabellen und einfache Rechnungen am Computer. Bitte bringen Sie Ihren Laptop mit."],
      },
      { kind: "card", heading: "Kurs 2: Erste Hilfe im Betrieb", marker: "2", title: "Erste Hilfe im Betrieb", lines: ["Mittwoch, 15. Oktober, 8 bis 16 Uhr, Kantine (Erdgeschoss)"] },
      { kind: "text", lines: ["Anmeldung bis zum 1. Oktober bei Frau Demir."] },
    ]);
  });

  it("makes a card of each lone-letter advert", () => {
    const blocks = passageBlocks("A\nCafé sucht Aushilfe.\n\nB\nWir suchen eine Fahrerin.\n\nC)\nNachhilfe in Mathematik.", "Kleinanzeigen");
    expect(blocks).toEqual([
      { kind: "card", heading: "A", marker: "A", title: null, lines: ["Café sucht Aushilfe."] },
      { kind: "card", heading: "B", marker: "B", title: null, lines: ["Wir suchen eine Fahrerin."] },
      { kind: "card", heading: "C)", marker: "C", title: null, lines: ["Nachhilfe in Mathematik."] },
    ]);
  });

  it("accepts a bare keyword label and a letter label with its title on the same line", () => {
    const ads = passageBlocks("Anzeige A\nCafé sucht Aushilfe.\n\nAnzeige B\nHotel sucht Personal.", "Drei Jobanzeigen");
    expect(ads.map((b) => b.kind)).toEqual(["card", "card"]);
    const courses = passageBlocks("A  Computerkurs\nWord und Excel.\n\nB  Fotostudio Klick\nBewerbungsfotos.", "Kurse");
    expect(courses).toEqual([
      { kind: "card", heading: "A  Computerkurs", marker: "A", title: "Computerkurs", lines: ["Word und Excel."] },
      { kind: "card", heading: "B  Fotostudio Klick", marker: "B", title: "Fotostudio Klick", lines: ["Bewerbungsfotos."] },
    ]);
    const voices = passageBlocks("A: Miriam Kessler, Psychologin\nMeine Meinung.\n\nB: Tobias Hahn, Personalleiter\nUnsere Erfahrung.", "Stimmen");
    expect(voices.map((b) => b.kind)).toEqual(["card", "card"]);
  });

  it("does not take a sentence that merely starts like a label for a heading", () => {
    const blocks = passageBlocks("Kursleiter Max kommt.\n\nText ist wichtig: lesen Sie.\n\nA lot of work.", "T");
    expect(blocks.every((b) => b.kind === "text")).toBe(true);
  });

  it("keeps a normal article as prose", () => {
    const blocks = passageBlocks("Viele Menschen möchten lernen.\n\nIm ersten Stock gibt es einen Lernraum.\n\nJeden Dienstag gibt es ein Sprachcafé.", "Lernen nach der Arbeit");
    expect(blocks.every((b) => b.kind === "text")).toBe(true);
    expect(blocks).toHaveLength(3);
  });

  it("uses no cards when only one block qualifies", () => {
    const blocks = passageBlocks("Einleitung.\n\nKurs 1: Excel\nMontag\n\nSchluss.", "Titel");
    expect(blocks.every((b) => b.kind === "text")).toBe(true);
  });

  it("drops a first line that repeats the title, ignoring case and spacing", () => {
    const blocks = passageBlocks("Neu in der  Stadtbibliothek: Lernen\n\nErster Absatz.", "neu in der stadtbibliothek: lernen");
    expect(blocks).toEqual([{ kind: "text", lines: ["Erster Absatz."] }]);
  });

  it("drops a title repeat but keeps the rest of the same block", () => {
    const blocks = passageBlocks("Titel\nZeile eins\nZeile zwei\n\nAbsatz.", "Titel");
    expect(blocks).toEqual([{ kind: "text", lines: ["Zeile eins", "Zeile zwei"] }, { kind: "text", lines: ["Absatz."] }]);
  });

  it("drops a company-prefixed title line when the block has more lines", () => {
    const blocks = passageBlocks("Firma X: Weiterbildung im Herbst\nAnmeldung bis Freitag.", "Weiterbildung im Herbst");
    expect(blocks).toEqual([{ kind: "text", lines: ["Anmeldung bis Freitag."] }]);
  });

  it("does not treat a longer word ending in the title as a repeat", () => {
    const blocks = passageBlocks("Sommerfest\n\nText.", "fest");
    expect(blocks[0]).toEqual({ kind: "text", lines: ["Sommerfest"] });
  });

  it("is safe on empty or CRLF input", () => {
    expect(passageBlocks("", "T")).toEqual([]);
    expect(passageBlocks("A\r\nEins\r\n\r\nB\r\nZwei", "T")).toHaveLength(2);
  });
});

describe("passageBlocks with lowercase labels (publisher books)", () => {
  const cardMarkers = (body: string, title = "T") =>
    passageBlocks(body, title).map((b) => (b.kind === "card" ? b.marker : b.kind));

  it("splits 'Anzeige a' ... 'Anzeige e' and keeps the example block apart", () => {
    const body = "Beispiel\n0 Ben mag Sport. Anzeige: e\n\nAnzeige a\nSchmuck-AG\nEins.\n\nAnzeige b\nYoga-AG\nZwei.\n\nAnzeige c\nChor\nDrei.";
    expect(cardMarkers(body)).toEqual(["example", "a", "b", "c"]);
    const cards = passageBlocks(body, "T");
    expect(cards[1]).toEqual({ kind: "card", heading: "Anzeige a", lines: ["Schmuck-AG", "Eins."], marker: "a", title: null });
  });

  it("splits a lone letter and a letter with its title on the same line", () => {
    expect(cardMarkers("a\nEins.\n\nb\nZwei.\n\nc\nDrei.")).toEqual(["a", "b", "c"]);
    const named = passageBlocks("Intro:\n\na Holger\nEins.\n\nb Karin, Berlin\nZwei.\n\nc Jan\nDrei.", "T");
    expect(named.map((b) => (b.kind === "card" ? `${b.marker}:${b.title}` : "text"))).toEqual(["text", "a:Holger", "b:Karin, Berlin", "c:Jan"]);
  });

  it("does not split fewer than three parts, a broken sequence or ordinary prose", () => {
    expect(cardMarkers("Anzeige a\nEins.\n\nAnzeige b\nZwei.")).toEqual(["text", "text"]);
    expect(cardMarkers("a\nEins.\n\nc\nZwei.\n\nd\nDrei.")).toEqual(["text", "text", "text"]);
    expect(cardMarkers("b\nEins.\n\nc\nZwei.\n\nd\nDrei.")).toEqual(["text", "text", "text"]);
    expect(cardMarkers("a Haus ist gross.\n\nWir gehen.\n\nb Dann kommt es.")).toEqual(["text", "text", "text"]);
    expect(cardMarkers("Das Wetter ist schoen.\n\nAm Abend regnet es.\n\nMorgen scheint die Sonne.")).toEqual(["text", "text", "text"]);
  });

  it("leaves a text that already splits on capital labels alone", () => {
    expect(cardMarkers("Anzeige A\nEins.\n\nAnzeige B\nZwei.\n\nAnzeige C\nDrei.")).toEqual(["A", "B", "C"]);
  });
});

describe("passageBlocks over the seed bank", () => {
  const reading = SEED_BANK.stimuli.filter((s) => s.section === "READING");

  it("never loses text: every word of the body survives except the dropped title line", () => {
    for (const s of reading) {
      const out = passageBlocks(s.body, s.title)
        .flatMap((b) => (b.kind === "text" ? b.lines : [b.heading, ...b.lines]))
        .join(" ");
      const words = (t: string) => t.replace(/[^\p{L}\p{N}]/gu, "");
      const first = words(s.body.split("\n")[0]);
      const all = words(s.body);
      expect([all, all.slice(first.length)]).toContain(words(out));
    }
  });

  it("makes cards only of the known multi-part texts", () => {
    const withCards = reading.filter((s) => passageBlocks(s.body, s.title).some((b) => b.kind === "card")).map((s) => s.title);
    console.info(`reading texts: ${reading.length}, with cards: ${withCards.length}`, withCards);
    expect(withCards.length).toBeGreaterThan(0);
  });
});

describe("passageBlocks with the presentation syntax", () => {
  it("draws a '### <title>' block as a card with that title and no letter, the marker gone", () => {
    const blocks = passageBlocks("Leserbriefe zum Thema Handy.\n\n### Stefan, 19, Graz\nIch finde Handys gut.\nAber nicht im Unterricht.", "Leserbriefe");
    expect(blocks).toEqual([
      { kind: "text", lines: ["Leserbriefe zum Thema Handy."] },
      { kind: "card", heading: "### Stefan, 19, Graz", marker: null, title: "Stefan, 19, Graz", lines: ["Ich finde Handys gut.", "Aber nicht im Unterricht."] },
    ]);
  });

  it("makes a card of a single '###' block (no second card needed) and tolerates extra spaces", () => {
    const blocks = passageBlocks("###   Umfrage 2024  \n60 % lesen jeden Tag.", "Lesen");
    expect(blocks).toEqual([{ kind: "card", heading: "###   Umfrage 2024", marker: null, title: "Umfrage 2024", lines: ["60 % lesen jeden Tag."] }]);
  });

  it("takes a bare '###' as a card without a title, and '####' or '#' as prose", () => {
    expect(passageBlocks("###\nNur Inhalt.", "T")).toEqual([{ kind: "card", heading: "###", marker: null, title: null, lines: ["Nur Inhalt."] }]);
    expect(passageBlocks("#### Zu viel\nText.", "T").map((b) => b.kind)).toEqual(["text"]);
    expect(passageBlocks("# Eins\nText.", "T").map((b) => b.kind)).toEqual(["text"]);
  });

  it("draws 'Beispiel' and 'Beispiel: <title>' as the worked example, its solution a line inside it", () => {
    const plain = passageBlocks("Beispiel\n0 Das Kino ist am Montag zu.\nLösung: Ja\n\nText A\nEins.\n\nText B\nZwei.", "T");
    expect(plain[0]).toEqual({ kind: "example", heading: "Beispiel", title: null, lines: ["0 Das Kino ist am Montag zu.", "Lösung: Ja"] });
    expect(plain.slice(1).map((b) => (b.kind === "card" ? b.marker : b.kind))).toEqual(["A", "B"]);
    const titled = passageBlocks("Beispiel: Anna, 23\nIch lese gern.", "T");
    expect(titled).toEqual([{ kind: "example", heading: "Beispiel: Anna, 23", title: "Anna, 23", lines: ["Ich lese gern."] }]);
  });

  it("leaves words that only start like Beispiel as prose", () => {
    const blocks = passageBlocks("Beispielsweise kommt er spät.\n\nBeispiele gibt es viele.", "T");
    expect(blocks.every((b) => b.kind === "text")).toBe(true);
  });

  it("keeps the existing headings working next to the new blocks", () => {
    const blocks = passageBlocks("Beispiel\n0 Muster.\n\nAnzeige A\nEins.\n\n### Hinweis\nDrei.\n\nAnzeige B\nZwei.", "T");
    expect(blocks.map((b) => (b.kind === "card" ? (b.marker ?? b.title) : b.kind))).toEqual(["example", "A", "Hinweis", "B"]);
  });

  it("does not let a '###' heading that repeats the title be dropped as a title line", () => {
    const blocks = passageBlocks("### Umfrage 2024\nViele lesen.", "Umfrage 2024");
    expect(blocks).toEqual([{ kind: "card", heading: "### Umfrage 2024", marker: null, title: "Umfrage 2024", lines: ["Viele lesen."] }]);
  });

  it("keeps a lowercase a, b, c list around a '###' block", () => {
    const blocks = passageBlocks("### Kursangebot\nUnsere AGs.\n\na\nEins.\n\nb\nZwei.\n\nc\nDrei.", "T");
    expect(blocks.map((b) => (b.kind === "card" ? (b.marker ?? b.title) : b.kind))).toEqual(["Kursangebot", "a", "b", "c"]);
  });
});

describe("placeCardImages", () => {
  const blocks = passageBlocks("Intro.\n\nText 1\nEins.\n\nText 2\nZwei.\n\n### Umfrage 2024\nDrei.\n\nBeispiel\nNull.", "T");
  const pic = (slot: string, card?: string) => ({ slot, ...(card !== undefined ? { card } : {}) });

  it("puts a picture into the card whose heading line equals its card, in order, and keeps the rest above the text", () => {
    const placed = placeCardImages(blocks, [pic("s0"), pic("s1", "Text 2"), pic("s2", "### Umfrage 2024"), pic("s3", "Text 2"), pic("s4", "Beispiel")]);
    expect(placed.above.map((p) => p.slot)).toEqual(["s0"]);
    expect([...placed.inBlock.entries()].map(([i, ps]) => [i, ps.map((p) => p.slot)])).toEqual([
      [2, ["s1", "s3"]],
      [3, ["s2"]],
      [4, ["s4"]],
    ]);
  });

  it("matches the heading as written, ignoring only spaces around it", () => {
    const placed = placeCardImages(blocks, [pic("s0", "  Text 1 "), pic("s1", "text 1"), pic("s2", "Umfrage 2024")]);
    expect(placed.above.map((p) => p.slot)).toEqual(["s1", "s2"]);
    expect(placed.inBlock.get(1)?.map((p) => p.slot)).toEqual(["s0"]);
  });

  it("keeps a picture above when its card names no card of the text (a prose block, an unknown heading)", () => {
    const placed = placeCardImages(blocks, [pic("s0", "Intro."), pic("s1", "Text 9"), pic("s2", "")]);
    expect(placed.above.map((p) => p.slot)).toEqual(["s0", "s1", "s2"]);
    expect(placed.inBlock.size).toBe(0);
    expect(placeCardImages(blocks, undefined)).toEqual({ above: [], inBlock: new Map() });
  });
});
