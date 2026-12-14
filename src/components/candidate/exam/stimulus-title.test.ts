import { describe, expect, it } from "vitest";
import { genericTitle } from "./stimulus-title";

describe("genericTitle", () => {
  it("knows the titles that only say 'text'", () => {
    for (const t of ["Texte", "Lesetext", "Text", "Die Texte", " texte ", "Lesetexte", "Texte A bis E", "Texte 1 bis 5", "Texte A–H", "Texte:"]) {
      expect(genericTitle(t), t).toBe(true);
    }
  });

  it("keeps a real title, a numbered text and an empty one as they are", () => {
    for (const t of ["Kurzmeldungen", "Text 2", "Text 2: Durchsage im Zug", "Texte über Berlin", "Der Text", "", "Kontext"]) {
      expect(genericTitle(t), t).toBe(false);
    }
  });
});
