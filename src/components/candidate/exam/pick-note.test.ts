import { describe, expect, it } from "vitest";
import { instructionSaysPick, onePickNote } from "./pick-note";

const choice = (multiple = false) => ({ content: { kind: "CHOICE", multiple, options: [] } }) as never;
const tf = { content: { kind: "TFNG", statements: [] } } as never;

describe("onePickNote: 'Choose one option' once above a page of one-answer choices (user 2026-12-15)", () => {
  it("says it once when every question is a one-answer choice", () => {
    expect(onePickNote([choice(), choice(), choice()])).toBe(true);
  });
  it("keeps it per question on a mixed page, with a many-answer choice, or with nothing", () => {
    expect(onePickNote([choice(), tf])).toBe(false);
    expect(onePickNote([choice(), choice(true)])).toBe(false);
    expect(onePickNote([])).toBe(false);
  });
});

describe("instructionSaysPick: no second 'Choose one option' under an instruction that says it", () => {
  it("knows the usual wordings", () => {
    expect(instructionSaysPick("Sie hören den Text zweimal. Wählen Sie die richtige Antwort A, B oder C.")).toBe(true);
    expect(instructionSaysPick("Entscheiden Sie, welche Lösung (a, b oder c) richtig ist.")).toBe(true);
    expect(instructionSaysPick("Lesen Sie den Text.")).toBe(false);
    expect(instructionSaysPick(null)).toBe(false);
  });
});
