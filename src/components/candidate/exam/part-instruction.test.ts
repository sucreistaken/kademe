import { describe, expect, it } from "vitest";
import { partInstructionShown, promptSaidByPart } from "./part-instruction";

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
});
