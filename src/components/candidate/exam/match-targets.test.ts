import { describe, expect, it } from "vitest";
import { passageBlocks } from "@/lib/exam/passage-blocks";
import { cardLabel, cardNumbers, cardTitles, matchLayout, ownLettered, pickerChoices, printedLetter, rowCards, rowsMatch, targetViews } from "./match-targets";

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

describe("targetViews: targets that name the numbered adverts of the text", () => {
  const text = "Anzeige 1\nSekretärin gesucht\n\nAnzeige 2\nFitnesscenter Olymp\n\nAnzeige 3\nBuchhandlung Steiner";
  const numbers = cardNumbers(text, "Anzeigen");

  it("reads the numbers of the text's cards", () => {
    expect([...numbers]).toEqual(["1", "2", "3"]);
  });

  it("puts shuffled 'Anzeige 3, 1, 2' in the adverts' order, as printed, without a letter disc", () => {
    const views = targetViews(list("Anzeige 3", "Anzeige 1", "Anzeige 2"), new Map(), numbers);
    expect(views.map((v) => [v.label, v.badge, v.disc, v.ownLetter, v.numbered])).toEqual([
      ["Anzeige 1", "1", null, true, true],
      ["Anzeige 2", "2", null, true, true],
      ["Anzeige 3", "3", null, true, true],
    ]);
  });

  it("puts 'fits nobody' last, also with its own letter", () => {
    const views = targetViews(list("Anzeige 2", "X: keine Lösung", "Anzeige 1"), new Map(), numbers);
    expect(views.map((v) => [v.label, v.badge])).toEqual([
      ["Anzeige 1", "1"],
      ["Anzeige 2", "2"],
      ["X: keine Lösung", "0"],
    ]);
  });

  it("leaves other columns alone: no numbered cards, a number the text lacks, words", () => {
    expect(targetViews(list("Anzeige 2", "Anzeige 1")).map((v) => [v.badge, v.numbered])).toEqual([
      ["A", undefined],
      ["B", undefined],
    ]);
    expect(targetViews(list("Anzeige 1", "Anzeige 7"), new Map(), numbers).some((v) => v.numbered)).toBe(false);
    expect(targetViews(list("Anna", "Tom"), new Map(), numbers).some((v) => v.numbered)).toBe(false);
  });
});

describe("numbered adverts (A1 Lesen 2): the advert grid, else a card per row", () => {
  const ads = "Anzeige 1\nSekretärin gesucht\nVollzeit\n\nAnzeige 2\nFitnesscenter Olymp\nTäglich\n\nAnzeige 3\nBuchhandlung Steiner\nBücher";
  const content = {
    kind: "MATCHING" as const,
    left: list("A: Sie suchen einen Job.", "B: Sie machen gern Sport."),
    right: list("Anzeige 3", "Anzeige 1", "Anzeige 2"),
  };

  it("answers situations to numbered adverts on the advert grid", () => {
    expect(matchLayout(content, { text: ads, title: "Anzeigen" })).toBe("ads");
  });

  it("gives a row-list matching item its targets for the card row, never the grid's", () => {
    const people = { kind: "MATCHING" as const, left: list("Wer kocht gern?", "Wer reist viel?"), right: list("Anna", "Tom") };
    expect(rowsMatch({ content: people, stimulus: null } as never)?.map((t) => t.label)).toEqual(["Anna", "Tom"]);
    expect(rowsMatch({ content, stimulus: { kind: "READING", title: "Anzeigen", text: ads } } as never)).toBeNull();
  });
});

describe("printedLetter and ownLettered: a set that prints its own letters before each option", () => {
  it("reads the letter of 'a)', 'b.', 'C:' and 'A ' at the start, nothing else", () => {
    expect(printedLetter("e) Durch Sport im Alter fit bleiben")).toBe("e");
    expect(printedLetter("b. Neue Regeln")).toBe("b");
    expect(printedLetter("C: Ein Fest")).toBe("C");
    expect(printedLetter("A Computerkurs")).toBe("A");
    expect(printedLetter("  f)Ohne Abstand")).toBe("f");
    expect(printedLetter("Ab Montag geschlossen")).toBeNull();
    expect(printedLetter("Durch Sport fit")).toBeNull();
    expect(printedLetter("1) Erste Zeile")).toBeNull();
    expect(printedLetter("a)")).toBeNull();
  });

  it("holds only when every option has its own, different letter", () => {
    expect(ownLettered(["a) Erstens", "b) Zweitens", "c) Drittens"])).toBe(true);
    expect(ownLettered(["e) Durch Sport", "a) Neue Wege", "c) Alte Freunde"])).toBe(true);
    expect(ownLettered(["a) Erstens", "Zweitens", "c) Drittens"])).toBe(false);
    expect(ownLettered(["a) Erstens", "A) Zweitens"])).toBe(false);
    expect(ownLettered(["a) Erstens"])).toBe(false);
  });
});

describe("targetViews: a heading list with the set's own letters", () => {
  it("marks every view ownLetter, keeps the text and order as given, and the choices carry it", () => {
    const views = targetViews(list("e) Durch Sport im Alter fit", "a) Neue Wege zur Arbeit", "c) Alte Freunde treffen"));
    expect(views.map((v) => [v.label, v.ownLetter])).toEqual([
      ["e) Durch Sport im Alter fit", true],
      ["a) Neue Wege zur Arbeit", true],
      ["c) Alte Freunde treffen", true],
    ]);
    const choices = pickerChoices(views, {}, "row1", ["row1"], () => "");
    expect(choices.every((c) => c.ownLetter === true)).toBe(true);
  });

  it("leaves plain headings and lettered adverts alone", () => {
    expect(targetViews(list("Durch Sport fit", "Neue Wege")).some((v) => v.ownLetter)).toBe(false);
    expect(targetViews(list("Anzeige A", "Anzeige B")).some((v) => v.ownLetter)).toBe(false);
    // "A: Text" is already read as the target's own letter (badge A, label without it): nothing doubles.
    expect(targetViews(list("A: Erstens", "B: Zweitens")).map((v) => [v.badge, v.label, v.ownLetter])).toEqual([
      ["A", "Erstens", undefined],
      ["B", "Zweitens", undefined],
    ]);
  });
});

describe("rowCards: matching whose rows are the cards of the text (the picker goes into the card)", () => {
  const texts = "Text 1\nDer Bach darf wieder Kurven machen.\n\nText 2\nGrippeimpfung in der Apotheke.\n\nText 3\nDer Moorpfad wächst.";
  const blocks = passageBlocks(texts, "Kurzmeldungen");
  const rows = (...labels: string[]) => labels.map((text, i) => ({ id: `l${i + 1}`, text }));
  const at = (m: Map<string, number> | null) => (m ? [...m].map(([, i]) => i) : null);

  it("maps each 'Text N' row to the card 'Text N', by block index, in any row order", () => {
    expect([...(rowCards(blocks, rows("Text 1", "Text 2", "Text 3")) ?? [])]).toEqual([
      ["l1", 0],
      ["l2", 1],
      ["l3", 2],
    ]);
    expect([...(rowCards(blocks, rows("Text 3", "Text 1")) ?? [])]).toEqual([
      ["l1", 2],
      ["l2", 0],
    ]);
  });

  it("maps a bare marker or another keyword with the same marker ('3', 'Anzeige C') to the card marked so", () => {
    expect(at(rowCards(blocks, rows("1", "2", "3")))).toEqual([0, 1, 2]);
    const ads = passageBlocks("A\nComputerkurs.\n\nB\nFotostudio.\n\nC\nFahrradladen.", "Anzeigen");
    expect(at(rowCards(ads, rows("Anzeige C", "Anzeige A")))).toEqual([2, 0]);
    const lower = passageBlocks("a Holger\nIch lese gern.\n\nb Mira\nIch koche.\n\nc Tom\nIch laufe.", "Leserbriefe");
    expect(at(rowCards(lower, rows("a", "b", "c")))).toEqual([0, 1, 2]);
  });

  it("maps a row that is a card's own title (one reader's letter, a ### card)", () => {
    const letters = passageBlocks("### Stefan, 19, Graz\nIch fahre Rad.\n\n### Mira, 22, Wien\nIch fahre Bus.", "Leserbriefe");
    expect(at(rowCards(letters, rows("Mira, 22, Wien", "Stefan, 19, Graz")))).toEqual([1, 0]);
  });

  it("counts prose and the worked example as blocks (the index is the block's own) but never gives a row the example", () => {
    const withIntro = passageBlocks(`Lesen Sie die Meldungen.\n\nBeispiel: Text 0\nLösung: C\n\n${texts}`, "Kurzmeldungen");
    expect(at(rowCards(withIntro, rows("Text 1", "Text 3")))).toEqual([2, 4]);
    expect(rowCards(withIntro, rows("Text 0", "Text 1"))).toBeNull();
  });

  it("is null when the rows are not bare card labels: situations, gaps, a letter with its sentence", () => {
    expect(rowCards(blocks, rows("Sie möchten einen Computerkurs machen.", "Sie suchen ein Fahrrad."))).toBeNull();
    expect(rowCards(blocks, rows("Lücke (1)", "Lücke (2)"))).toBeNull();
    const ads = passageBlocks("A\nComputerkurs.\n\nB\nFotostudio.", "Anzeigen");
    expect(rowCards(ads, rows("A: Sie haben viele Freunde in anderen Ländern.", "B: Sie sollen etwas mitbringen."))).toBeNull();
  });

  it("is null unless every row names a card, each a different one", () => {
    expect(rowCards(blocks, rows("Text 1", "Text 4"))).toBeNull();
    expect(rowCards(blocks, rows("Text 1", "Text 1"))).toBeNull();
    expect(rowCards(blocks, [])).toBeNull();
    // A text without cards: nothing to put a picker in.
    expect(rowCards(passageBlocks("Ein Text ohne Teile.\n\nNoch ein Absatz.", "T"), rows("Text 1"))).toBeNull();
  });
});

describe("cardLabel: how a row whose card holds its picker is named in hints and the reference list", () => {
  it("is the card's number or letter, else the row's own words", () => {
    const blocks = passageBlocks("Text 1\nEins.\n\nText 2\nZwei.", "T");
    expect(cardLabel(blocks[0], "Text 1")).toBe("1");
    const letters = passageBlocks("### Stefan, 19, Graz\nIch fahre Rad.\n\n### Mira, 22, Wien\nIch fahre Bus.", "Leserbriefe");
    expect(cardLabel(letters[1], "Mira, 22, Wien")).toBe("Mira, 22, Wien");
  });
});

describe("opinions named by letter and writer (B2 Lesen 2, found 2026-12-15)", () => {
  const opinions =
    "a\nBei vielen Vorzügen, die ehrenamtliches Engagement für den Einzelnen hat, besteht doch oft die Befürchtung, dass man seine Aufgaben nicht gut bewältigen kann.\nJelka, Hamburg\n\n" +
    "b\nFreiwilliges Engagement für die Gesellschaft nennt man ehrenamtliche Arbeit, und nach aktuellen Umfragen ist jeder Dritte in Deutschland aktiv.\nRavi, Genf\n\n" +
    "c\nFür viele mag es überraschend klingen, gerade Schülerinnen und Schüler sind sehr offen für soziales Engagement in ihrer Freizeit.\nBenjamin, Frankfurt";
  const right = [
    { id: "b", text: "Äußerung b (Ravi, Genf)" },
    { id: "c", text: "Äußerung c (Benjamin, Frankfurt)" },
  ];

  it("keeps each target's own letter, so text b answers b (no shift by the worked example's text a)", () => {
    expect(targetViews(right).map((v) => [v.id, v.badge, v.label])).toEqual([
      ["b", "b", "Ravi, Genf"],
      ["c", "c", "Benjamin, Frankfurt"],
    ]);
  });

  it("reads a set whose every card opens with a whole sentence as texts, not as an advert grid", () => {
    expect(matchLayout({ left: list("Hilfe bei der Berufsfindung"), right }, { text: opinions, title: "Ehrenamt" })).not.toBe("ads");
  });
});
