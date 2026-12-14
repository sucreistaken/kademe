import { describe, expect, it } from "vitest";
import { passageBlocks } from "@/lib/exam/passage-blocks";
import type { CandidateItem } from "@/lib/exam/safe";
import { answersInText, exampleSolution, statementCards, statementName } from "./statement-cards";

// Shaped like B1 Lesen 3 (letters to the editor); every line is invented.
const LETTERS = [
  "Beispiel: Karl, 30 Jahre, Köln",
  "Ich finde, man muss von Fall zu Fall entscheiden.",
  "Lösung: Nein",
  "",
  "### Karin, 17 Jahre, Köln",
  "Ein Handy im Unterricht stört mich.",
  "",
  "### Ingolf, 40 Jahre, Bonn",
  "Handys gehören nicht in die Schule.",
  "",
  "### Lisa, 34 Jahre, Köln",
  "Ich muss mein Kind erreichen können.",
].join("\n");

const blocks = passageBlocks(LETTERS, "Leserbriefe");
const st = (...names: string[]) => names.map((text, i) => ({ id: `s${i + 1}`, text }));

describe("statementName", () => {
  it("drops the exam's item number in front of the name", () => {
    expect(statementName("20 Karin")).toBe("Karin");
    expect(statementName("21. Ingolf")).toBe("Ingolf");
    expect(statementName("Lisa")).toBe("Lisa");
    expect(statementName("Die Aussage stimmt.")).toBe("Die Aussage stimmt.");
  });
});

describe("statementCards", () => {
  it("maps each statement to the one card its name heads", () => {
    const map = statementCards(blocks, st("Karin", "Ingolf", "Lisa"));
    expect(map).not.toBeNull();
    const titleOf = (id: string) => {
      const b = blocks[map!.get(id)!];
      return b.kind === "card" ? b.title : null;
    };
    expect(titleOf("s1")).toBe("Karin, 17 Jahre, Köln");
    expect(titleOf("s2")).toBe("Ingolf, 40 Jahre, Bonn");
    expect(titleOf("s3")).toBe("Lisa, 34 Jahre, Köln");
  });

  it("reads numbered statements and ignores case", () => {
    expect(statementCards(blocks, st("20 karin", "21 Ingolf", "22 Lisa"))?.size).toBe(3);
  });

  it("does not need the statements in the order of the cards", () => {
    expect(statementCards(blocks, st("Lisa", "Karin"))?.size).toBe(2);
  });

  it("keeps today's layout when a statement names no card", () => {
    expect(statementCards(blocks, st("Karin", "Otto"))).toBeNull();
    expect(statementCards(blocks, st("Die Aussage stimmt."))).toBeNull();
  });

  it("matches whole words only (Karin is not Karina)", () => {
    const b = passageBlocks("### Karina, 20 Jahre\nText eins.\n\n### Paul, 30 Jahre\nText zwei.", "");
    expect(statementCards(b, st("Karin", "Paul"))).toBeNull();
  });

  it("never answers in the worked example, and never two statements in one card", () => {
    expect(statementCards(blocks, st("Karl"))).toBeNull();
    expect(statementCards(blocks, st("Karin", "Karin"))).toBeNull();
  });

  it("keeps today's layout when a name heads two cards", () => {
    const b = passageBlocks("### Anna, 20 Jahre\nEins.\n\n### Anna, 50 Jahre\nZwei.", "");
    expect(statementCards(b, st("Anna"))).toBeNull();
  });

  it("needs cards: a plain text or no statements keep today's layout", () => {
    expect(statementCards(passageBlocks("Karin findet das gut.", ""), st("Karin"))).toBeNull();
    expect(statementCards(blocks, [])).toBeNull();
  });
});

describe("exampleSolution", () => {
  it("reads the example's solution line in the item's wording", () => {
    const ex = blocks.find((b) => b.kind === "example")!;
    expect(exampleSolution(ex.lines, "JA_NEIN")).toEqual({ value: "F", line: 1 });
    expect(exampleSolution(["Text.", "Lösung: Ja"], "JA_NEIN")).toEqual({ value: "R", line: 1 });
    expect(exampleSolution(["Lösung: richtig", "Text."])).toEqual({ value: "R", line: 0 });
  });

  it("gives nothing for a solution in another wording or no solution line", () => {
    expect(exampleSolution(["Lösung: Nein"])).toBeNull();
    expect(exampleSolution(["Nur Text."], "JA_NEIN")).toBeNull();
  });
});

describe("answersInText", () => {
  const tf = (texts: string[]) =>
    ({ sequence: 1, content: { kind: "TFNG", twoWay: true, statements: texts.map((text, i) => ({ id: `s${i}`, text })) } }) as unknown as CandidateItem;
  const letters = { title: "Leserbriefe", text: LETTERS };

  it("is on for a text's one true/false item whose statements each name a card", () => {
    expect(answersInText(letters, [tf(["Karin", "Ingolf", "Lisa"])])).toBe(true);
  });

  it("is off with no text, more than one question, another kind or an unmatched statement", () => {
    expect(answersInText(null, [tf(["Karin"])])).toBe(false);
    expect(answersInText(letters, [tf(["Karin"]), tf(["Lisa"])])).toBe(false);
    expect(answersInText(letters, [{ sequence: 1, content: { kind: "CHOICE", options: [] } } as unknown as CandidateItem])).toBe(false);
    expect(answersInText(letters, [tf(["Karin", "Otto"])])).toBe(false);
  });
});
