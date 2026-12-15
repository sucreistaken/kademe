import { describe, expect, it } from "vitest";
import { clozeParts } from "./cloze-model";
import { displayWord, gapSentenceStarts, isCapitalBank, normalSpelling, startsSentence } from "./bank-display";

describe("isCapitalBank", () => {
  it("is true only when no word has a lower case letter", () => {
    expect(isCapitalBank(["FÜR", "AM BESTEN", "AN"])).toBe(true);
    expect(isCapitalBank(["für", "dass"])).toBe(false);
    expect(isCapitalBank(["FÜR", "dass"])).toBe(false);
    expect(isCapitalBank([])).toBe(false);
  });
});

describe("normalSpelling", () => {
  it("lower-cases ordinary words and keeps umlauts", () => {
    expect(normalSpelling("MELDEN")).toBe("melden");
    expect(normalSpelling("ÜBERHEBLICH")).toBe("überheblich");
    expect(normalSpelling("DÜRFTEN")).toBe("dürften");
  });
  it("capitalises nouns and nominalised words, restores ß", () => {
    expect(normalSpelling("ERFOLG")).toBe("Erfolg");
    expect(normalSpelling("GENAUERES")).toBe("Genaueres");
    expect(normalSpelling("AUSSERDEM")).toBe("außerdem");
    expect(normalSpelling("GROSS")).toBe("groß");
  });
  it("spells multi-word entries and the verb leben", () => {
    expect(normalSpelling("AM BESTEN")).toBe("am besten");
    expect(normalSpelling("VOR ALLEM")).toBe("vor allem");
    expect(normalSpelling("ZUM SCHLUSS")).toBe("zum Schluss");
    expect(normalSpelling("LEBEN")).toBe("leben");
  });
  it("falls back to lower case for an unknown word", () => {
    expect(normalSpelling("IRGENDWIE")).toBe("irgendwie");
  });
});

describe("displayWord", () => {
  it("leaves a bank that is not in capitals untouched", () => {
    expect(displayWord("Besuch", false)).toBe("Besuch");
    expect(displayWord("für", false, true)).toBe("für");
  });
  it("capitalises the first letter at a sentence start", () => {
    expect(displayWord("WENN", true)).toBe("wenn");
    expect(displayWord("WENN", true, true)).toBe("Wenn");
    expect(displayWord("AM BESTEN", true, true)).toBe("Am besten");
    expect(displayWord("AUSSERDEM", true, true)).toBe("Außerdem");
  });
});

describe("startsSentence", () => {
  it("knows sentence and line starts", () => {
    expect(startsSentence("")).toBe(true);
    expect(startsSentence("Das ist gut. ")).toBe(true);
    expect(startsSentence("Wirklich? ")).toBe(true);
    expect(startsSentence("Hallo!\n")).toBe(true);
    expect(startsSentence("Sehr geehrte Damen und Herren,\n\n")).toBe(true);
    expect(startsSentence("Ich habe ")).toBe(false);
    expect(startsSentence("Er sagt, ")).toBe(false);
  });
});

describe("gapSentenceStarts", () => {
  it("marks each gap by what stands before it", () => {
    const parts = clozeParts("Liebe Anna,\n\n{{g1}} bin ich da. Ich komme {{g2}} Montag. {{g3}}{{g4}} gut.");
    const s = gapSentenceStarts(parts);
    expect(s.get("g1")).toBe(true);
    expect(s.get("g2")).toBe(false);
    expect(s.get("g3")).toBe(true);
    expect(s.get("g4")).toBe(false);
  });
});
