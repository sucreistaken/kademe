import { describe, expect, it } from "vitest";
import type { CandidateItem } from "@/lib/exam/safe";
import {
  heldInOthers,
  listenRowKind,
  matchRowLabel,
  pickStatement,
  pictureWell,
  sideBySide,
  speakerPromptShown,
  speakerTitleKey,
  statementKey,
  statementLabel,
  statementParts,
  tfPromptShown,
  waveBoxes,
} from "./listening-rows";

const content = (c: unknown) => ({ content: c }) as Pick<CandidateItem, "content">;
const prompted = (prompt: string, instruction = "") => ({ prompt, part: instruction ? { instruction } : undefined }) as Pick<CandidateItem, "part" | "prompt">;

describe("listening rows", () => {
  it("draws true/false, one-answer choices, who-says-what and picture matching as rows, anything else in its own view", () => {
    expect(listenRowKind(content({ kind: "TFNG", twoWay: true, statements: [] }))).toBe("tf");
    expect(listenRowKind(content({ kind: "CHOICE", options: [{ id: "a", text: "x" }] }))).toBe("choice");
    expect(listenRowKind(content({ kind: "CHOICE", multiple: true, options: [{ id: "a", text: "x" }] }))).toBe("other");
    // A one-answer choice of pictures (A1 and A2 Hören) is drawn by the listening page too; several answers keep their view.
    expect(listenRowKind(content({ kind: "CHOICE", options: [{ id: "a", text: "x", image: { key: "k" } }] }))).toBe("pictures");
    expect(listenRowKind(content({ kind: "CHOICE", multiple: true, options: [{ id: "a", text: "x", image: { key: "k" } }] }))).toBe("other");
    expect(listenRowKind(content({ kind: "MATCHING", left: [], right: [] }))).toBe("other");
    const people = [{ id: "a", text: "Moderatorin" }, { id: "b", text: "Herr Kunz" }];
    expect(listenRowKind(content({ kind: "MATCHING", left: [{ id: "1", text: "Kinder brauchen feste Zeiten." }], right: people }))).toBe("match");
    expect(listenRowKind(content({ kind: "MATCHING", left: [{ id: "1", text: "x" }], right: [{ id: "a", text: "Bild 1", image: { key: "k" } }] }))).toBe("picture");
    // Some pictures and some words: the full view.
    expect(listenRowKind(content({ kind: "MATCHING", left: [{ id: "1", text: "x" }], right: [{ id: "a", text: "Bild 1", image: { key: "k" } }, { id: "b", text: "Kein Bild" }] }))).toBe("other");
    expect(listenRowKind(content({ kind: "SHORT_TEXT" }))).toBe("other");
  });

  it("puts short options side by side and stacks long ones", () => {
    expect(sideBySide(["Bus", "Zug", "Auto"])).toBe(true);
    expect(sideBySide(["muss man lange warten.", "kann man alles essen.", "gibt es keinen Kaffee."])).toBe(false);
    expect(sideBySide([])).toBe(false);
    expect(sideBySide(["a", "b", "c", "d", "e"])).toBe(false);
  });

  it("gives every picture of a choice one well, as tall as the tallest picture asks, between 16:9 and a square", () => {
    // Three photos of 3:2 and one a little taller: the taller one sets the well.
    expect(pictureWell([{ w: 960, h: 640 }, { w: 960, h: 652 }, { w: 960, h: 638 }])).toBe("1 / 0.6792");
    // Book covers (portrait): a square well, each cover whole in it.
    expect(pictureWell([{ w: 200, h: 300 }, { w: 200, h: 260 }, { w: 200, h: 320 }])).toBe("1 / 1");
    // A panorama: no flatter than 16:9.
    expect(pictureWell([{ w: 1000, h: 300 }])).toBe("1 / 0.5625");
    // An option without a picture, or a picture without a size, does not count.
    expect(pictureWell([null, undefined, { w: 0, h: 0 }, { w: 400, h: 300 }])).toBe("1 / 0.75");
    expect(pictureWell([])).toBe("1 / 0.75");
  });

  it("waves the boxes of what a card brought into view: every box of the question, a row itself, else the rows", () => {
    type El = { id: string; attrs: string[]; kids: El[]; matches: (s: string) => boolean; querySelectorAll: (s: string) => El[] };
    const el = (id: string, attrs: string[], kids: El[] = []): El => ({
      id,
      attrs,
      kids,
      matches: (s) => attrs.some((a) => s.includes(`[${a}]`)),
      querySelectorAll: (s) => kids.filter((k) => k.matches(s)),
    });
    const ids = (xs: El[]) => xs.map((e) => e.id);
    // A true/false question of two statements: both its rows.
    expect(ids(waveBoxes(el("q", ["data-focus-question"], [el("r1", ["data-question-box"]), el("r2", ["data-question-box"])])))).toEqual(["r1", "r2"]);
    // A matching row's card: that row.
    expect(ids(waveBoxes(el("row", ["data-match-row"])))).toEqual(["row"]);
    // Picture matching: its person rows are its boxes.
    expect(ids(waveBoxes(el("q", ["data-focus-question"], [el("p1", ["data-match-row"]), el("p2", ["data-match-row"])])))).toEqual(["p1", "p2"]);
    // Nothing marked: the element itself.
    expect(ids(waveBoxes(el("q", ["data-focus-question"], [el("x", [])])))).toEqual(["q"]);
  });

  it("leaves out a prompt that only says how to answer, or that the part already says", () => {
    expect(tfPromptShown(prompted("Richtig oder falsch?"))).toBe(false);
    expect(tfPromptShown(prompted("Richtig oder Falsch?"))).toBe(false);
    expect(tfPromptShown(prompted("Ja oder nein"))).toBe(false);
    expect(tfPromptShown(prompted("Was sagt Herr Meier?", "Sie hören ein Gespräch. Was sagt Herr Meier?"))).toBe(false);
    expect(tfPromptShown(prompted("Was sagt Herr Meier über das Wetter?"))).toBe(true);
  });

  it("numbers a statement by its question, and by its place when the question has several", () => {
    expect(statementLabel(3, 0, 1)).toBe("3");
    expect(statementLabel(3, 1, 4)).toBe("3.2");
  });

  it("names a matching row's card as the row is numbered: a person by place, a statement by question and place", () => {
    const people = [{ id: "a", text: "Moderatorin" }, { id: "b", text: "Herr Kunz" }];
    const rows = [{ id: "1", text: "x" }, { id: "2", text: "y" }];
    expect(matchRowLabel(content({ kind: "MATCHING", left: rows, right: people }), 1, 1)).toBe("1.2");
    expect(matchRowLabel(content({ kind: "MATCHING", left: rows, right: [{ id: "a", text: "Bild 1", image: { key: "k" } }] }), 3, 1)).toBe("2");
    expect(matchRowLabel(content({ kind: "TFNG", twoWay: true, statements: [] }), 1, 0)).toBeNull();
  });
});

describe("people to statements (B2 Hören 1, C1 Hören 1 and 2B shapes, owner 2026-12-15)", () => {
  const statements = (n: number, lettered = true) =>
    Array.from({ length: n }, (_, i) => {
      const letter = String.fromCharCode(97 + i);
      return { id: letter, text: `${lettered ? `${letter}: ` : ""}Ich arbeite gern mit ${i + 1} anderen Leuten zusammen.` };
    });
  const persons = (...n: number[]) => n.map((k) => ({ id: `p${k}`, text: `Person ${k}` }));
  const matching = (left: unknown[], right: unknown[]) => content({ kind: "MATCHING", left, right });

  it("lists the statements once when there are more of them than people and most are whole statements", () => {
    // B2 Hören 1: two people of one recording, the ten statements a to j.
    expect(listenRowKind(matching(persons(3, 4), statements(10)))).toBe("speakers");
    // C1 Hören 1: eight speakers, ten statements; C1 Hören 2B: four people, six statements without letters of their own.
    expect(listenRowKind(matching(persons(1, 2, 3, 4, 5, 6, 7, 8), statements(10)))).toBe("speakers");
    expect(listenRowKind(matching(persons(1, 2, 3, 4), statements(6, false)))).toBe("speakers");
    // B1 Hören 2, Text 2: five announcements, seven statements.
    const ansagen = [1, 2, 3, 4, 5].map((k) => ({ id: `l${k}`, text: `Ansage ${k}` }));
    expect(listenRowKind(matching(ansagen, statements(7)))).toBe("speakers");
  });

  it("keeps the buttons for a few speakers, three verdicts for four people and tasks of a word or two", () => {
    // B1 Hören 4, B2 Hören 3: the statements are the rows, three speakers the targets.
    const rows = [1, 2, 3, 4, 5, 6].map((k) => ({ id: `s${k}`, text: `Aussage ${k} ist ein ganzer Satz mit vielen Wörtern.` }));
    const speakers = [{ id: "a", text: "a: Moderatorin" }, { id: "b", text: "b: Studentin" }, { id: "c", text: "c: Mitglied des Tierschutzbundes" }];
    expect(listenRowKind(matching(rows, speakers))).toBe("match");
    // C1 Hören 2A: three sentences for four people (one sentence can fit several people).
    const verdicts = [
      { id: "a", text: "A: Die Person ist grundsätzlich dagegen." },
      { id: "b", text: "B: Die Person betont die Vorteile." },
      { id: "c", text: "C: Die Person zieht eine andere Art des Reisens vor." },
    ];
    expect(listenRowKind(matching(persons(1, 2, 3, 4), verdicts))).toBe("match");
    // B1 Hören 2, Text 1: five people, seven tasks of a word or two.
    const tasks = ["Dekoration", "Grill", "Spiele für Kinder", "Getränke", "Einladungen", "Musik", "Fotos"].map((t, i) => ({ id: String(i), text: `${String.fromCharCode(65 + i)}: ${t}` }));
    expect(listenRowKind(matching([1, 2, 3, 4, 5].map((k) => ({ id: `l${k}`, text: `Name ${k}` })), tasks))).toBe("match");
    // People to statements keep their card per row in the top bar, numbered as before.
    expect(matchRowLabel(matching(persons(1, 2), statements(10)), 1, 1)).toBe("1.2");
  });

  it("shows each statement with the set's own letter and the words after it", () => {
    expect(statementParts({ badge: "c", label: "Meine Rente ist so niedrig." })).toEqual({ letter: "c", text: "Meine Rente ist so niedrig." });
    expect(statementParts({ badge: "A", label: "e) Durch Sport lernt man Leute kennen.", ownLetter: true })).toEqual({ letter: "e", text: "Durch Sport lernt man Leute kennen." });
    expect(statementParts({ badge: "3", label: "Anzeige 3", ownLetter: true, numbered: true })).toEqual({ letter: "3", text: "Anzeige 3" });
  });

  it("asks what a person says, and what fits a numbered thing that is not a person", () => {
    expect(speakerTitleKey("Person 3")).toBe("speakerRowsTitle");
    expect(speakerTitleKey("Sprecher/in 1")).toBe("speakerRowsTitle");
    expect(speakerTitleKey("Teilnehmerin 2")).toBe("speakerRowsTitle");
    expect(speakerTitleKey("Frau Lindner")).toBe("speakerRowsTitle");
    expect(speakerTitleKey("Ansage 2")).toBe("cardRowsTitle");
    expect(speakerTitleKey("Text 4")).toBe("cardRowsTitle");
  });

  it("leaves out the question's own prompt when the set's instruction is over the page", () => {
    const instruction = "Sie hören acht Personen. Welche Aussage (a bis j) passt zu welcher Person? Zwei Aussagen passen zu keiner Person.";
    expect(speakerPromptShown(prompted("Aufnahme 2: Welche Aussage passt zu Person 3, welche zu Person 4?", instruction))).toBe(false);
    // No instruction of the set on the page: the prompt is the only place that says the rules.
    expect(speakerPromptShown(prompted("Welche Aussage passt zu welcher Person? Zwei Aussagen passen nicht."))).toBe(true);
    // The prompt says all of the instruction and more: the page shows the prompt's question, not the instruction.
    expect(speakerPromptShown(prompted("Sie hören Personen. Welche Aussage passt? Zwei passen nicht.", "Sie hören Personen."))).toBe(true);
    expect(speakerPromptShown(prompted(""))).toBe(false);
  });

  it("gives a statement to the current person, then makes the next person without one current", () => {
    const rows = ["p1", "p2", "p3"];
    expect(pickStatement({}, rows, "p1", "c")).toEqual({ matches: { p1: "c" }, current: "p2" });
    // From the last person it goes round to the first one still empty.
    expect(pickStatement({ p2: "a" }, rows, "p3", "b")).toEqual({ matches: { p2: "a", p3: "b" }, current: "p1" });
    // A statement another person holds stays theirs too: one statement per person, nothing taken away.
    expect(pickStatement({ p1: "c" }, rows, "p2", "c")).toEqual({ matches: { p1: "c", p2: "c" }, current: "p3" });
    // The person's own pick clicked again takes it back; that person stays current.
    expect(pickStatement({ p1: "c", p2: "d" }, rows, "p1", "c")).toEqual({ matches: { p2: "d" }, current: "p1" });
    // Everyone answered: the person just answered stays current.
    expect(pickStatement({ p1: "c", p2: "d", p3: "e" }, rows, "p2", "f")).toEqual({ matches: { p1: "c", p2: "f", p3: "e" }, current: "p2" });
  });

  it("finds who holds a statement in the part's other questions by its words, their ids being aliased per question", () => {
    const tagged = (sequence: number, left: unknown[], right: Array<{ id: string; text: string }>, part = "H1") =>
      ({ sequence, part: { id: part, label: "Hören 1", title: "", instruction: "x" }, content: { kind: "MATCHING", left, right } }) as Pick<CandidateItem, "sequence" | "content" | "part">;
    const alias = (prefix: string) => statements(10).map((s) => ({ ...s, id: `${prefix}${s.id}` }));
    const first = tagged(1, persons(1, 2), alias("x"));
    const second = tagged(2, persons(3, 4), alias("y"));
    const otherPart = tagged(3, persons(5, 6), alias("z"), "H2");
    const held = heldInOthers(second, [
      { item: first, answer: { matches: { p1: "xc", p2: "xf" } } },
      { item: second, answer: { matches: { p3: "ya" } } },
      { item: otherPart, answer: { matches: { p5: "zd" } } },
    ]);
    expect(held.get(statementKey("c: Ich arbeite gern mit 3 anderen Leuten zusammen."))).toEqual(["Person 1"]);
    // Folded: spacing and case do not matter.
    expect(held.get(statementKey("F:  Ich arbeite gern mit 6 anderen Leuten   zusammen."))).toEqual(["Person 2"]);
    // Its own rows and another part's question are not counted here.
    expect(held.has(statementKey("a: Ich arbeite gern mit 1 anderen Leuten zusammen."))).toBe(false);
    expect(held.has(statementKey("d: Ich arbeite gern mit 4 anderen Leuten zusammen."))).toBe(false);
  });
});
