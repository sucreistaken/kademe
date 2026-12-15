import { describe, expect, it } from "vitest";
import { ownInstruction, partInstructionShown, promptSaidByPart } from "./part-instruction";

const part = (instruction: string) => ({ id: "L1", label: "Lesen 1", title: "Lesen 1", instruction });

describe("the part header's instruction", () => {
  it("is left to a prompt that says the same, whitespace aside", () => {
    expect(partInstructionShown(part("Lesen Sie die Texte.\nWelche Überschrift passt?"), "Lesen Sie die Texte.  Welche Überschrift passt?")).toBe(false);
  });

  it("is left to a prompt that says all of it and more", () => {
    expect(partInstructionShown(part("Welche Überschrift passt?"), "Lesen Sie die Texte. Welche Überschrift passt? Zwei bleiben übrig.")).toBe(false);
  });

  it("stays when the prompt says something else, or only a piece of it", () => {
    expect(partInstructionShown(part("Lesen Sie die Texte."), "Richtig oder falsch?")).toBe(true);
    expect(partInstructionShown(part("Lesen Sie die Texte. Richtig oder falsch?"), "Richtig oder falsch?")).toBe(true);
  });

  it("stays without a prompt to compare and never shows when empty", () => {
    expect(partInstructionShown(part("Lesen Sie die Texte."))).toBe(true);
    expect(partInstructionShown(part("  \n "), "Richtig oder falsch?")).toBe(false);
  });
});

describe("a prompt the part instruction already says", () => {
  const item = (instruction: string | null, prompt: string) => ({ part: instruction === null ? undefined : part(instruction), prompt });

  it("is one the instruction holds entirely, with more around it", () => {
    expect(promptSaidByPart(item("Lesen Sie den Text. Richtig oder falsch?", "Richtig  oder\nfalsch?"))).toBe(true);
  });

  it("is not an equal prompt (the header gives way then), another text, an empty prompt or an item outside a part", () => {
    expect(promptSaidByPart(item("Richtig oder falsch?", "Richtig oder falsch?"))).toBe(false);
    expect(promptSaidByPart(item("Lesen Sie den Text.", "Richtig oder falsch?"))).toBe(false);
    expect(promptSaidByPart(item("Lesen Sie den Text.", " "))).toBe(false);
    expect(promptSaidByPart(item(null, "Richtig oder falsch?"))).toBe(false);
  });

  it("does not count the prompt's worked example: a prompt that is only one says nothing (owner 2026-12-15)", () => {
    expect(promptSaidByPart(item("Lesen Sie den Text. Welche Notiz passt?", "Welche Notiz passt?\n\nBeispiel: 0 Lena, Lösung: c"))).toBe(true);
    expect(promptSaidByPart(item("Ordnen Sie zu.", "Beispiel: Lena, Lösung: c"))).toBe(true);
    expect(promptSaidByPart(item(null, "Beispiel: Lena, Lösung: c"))).toBe(true);
    expect(promptSaidByPart(item("Ordnen Sie zu.", "Wer kauft was?\n\nBeispiel: Lena, Lösung: c"))).toBe(false);
  });
});

describe("ownInstruction: a gap text's own how-to line under its part's instruction", () => {
  const own = "Lesen Sie den Text. Wählen Sie für jede Lücke das passende Wort.";
  const prompt = `${own}\n\nLiebe Mia, ich {{g1}} gestern im Kino.`;
  const part = { id: "p", label: "Sprachbausteine 1", title: "Sprachbausteine 1", instruction: "Lesen Sie die zwei Texte. Wählen Sie für jede Lücke das passende Wort: a, b oder c." };

  it("leaves the item's line out when the part header shows its own", () => {
    expect(ownInstruction({ part, prompt }, own)).toBeNull();
  });

  it("keeps it without a part or with an empty part instruction", () => {
    expect(ownInstruction({ prompt }, own)).toBe(own);
    expect(ownInstruction({ part: { ...part, instruction: " " }, prompt }, own)).toBe(own);
  });

  it("leaves it out when the prompt already says the part's words: the one-line part line carries them (owner 2026-12-15)", () => {
    expect(ownInstruction({ part: { ...part, instruction: own }, prompt }, own)).toBeNull();
  });
});
