import { describe, expect, it } from "vitest";
import { TEIL_MODULE_DE, teilFocusLabel, teilPartLabel } from "./labels";
import { TEIL_TEMPLATE } from "./template";

describe("teilPartLabel", () => {
  it("names a part in German in every locale", () => {
    expect(teilPartLabel("L2")).toBe("Lesen 2");
    expect(teilPartLabel("SB1")).toBe("Sprachbausteine 1");
    expect(teilPartLabel("H3")).toBe("Hören 3");
    expect(teilPartLabel("W1")).toBe("Schreiben 1");
    expect(teilPartLabel("S5")).toBe("Sprechen 5");
    expect(teilPartLabel("X9")).toBe("X9");
    expect(Object.values(TEIL_MODULE_DE)).toEqual(["Lesen", "Hören", "Sprachbausteine", "Schreiben", "Sprechen"]);
  });

  it("names every template part", () => {
    for (const p of TEIL_TEMPLATE) expect(teilPartLabel(p.id)).toMatch(/^(Lesen|Hören|Sprachbausteine|Schreiben|Sprechen) \d$/);
  });
});

describe("teilFocusLabel", () => {
  it("has a de and en label for each of the 71 parts, tr is the template's own", () => {
    expect(TEIL_TEMPLATE).toHaveLength(71);
    for (const p of TEIL_TEMPLATE) {
      const where = `${p.level} ${p.id}`;
      const de = teilFocusLabel(p.level, p.id, "de");
      const en = teilFocusLabel(p.level, p.id, "en");
      expect(de.trim(), where).not.toBe("");
      expect(en.trim(), where).not.toBe("");
      expect(de, where).not.toBe(teilPartLabel(p.id));
      expect(en, where).not.toBe(teilPartLabel(p.id));
      for (const text of [de, en]) {
        expect(text, where).not.toContain("\u2014");
        // No Turkish letters in the German or English labels.
        expect(text, where).not.toMatch(/[çğışİÇĞŞ]/);
      }
      expect(teilFocusLabel(p.level, p.id, "tr")).toBe(p.focus);
    }
  });

  it("falls back to the part label for an unknown part", () => {
    expect(teilFocusLabel("A1", "L9", "de")).toBe("Lesen 9");
    expect(teilFocusLabel("A1", "L9", "tr")).toBe("Lesen 9");
  });
});
