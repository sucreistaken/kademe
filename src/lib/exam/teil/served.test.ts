import { describe, expect, it } from "vitest";
import { isServedTeilSet } from "./served";
import { TEIL_TEMPLATE } from "./template";

describe("isServedTeilSet", () => {
  it("serves a set whose format is a component of its part", () => {
    expect(isServedTeilSet({ level: "B1", part: "L3", format: "TF" })).toBe(true);
    expect(isServedTeilSet({ level: "B1", part: "L3", format: "MC3" })).toBe(true);
    for (const p of TEIL_TEMPLATE) for (const c of p.components) expect(isServedTeilSet({ level: p.level, part: p.id, format: c.format })).toBe(true);
  });

  it("does not serve another provider's format, an unknown part or a level without parts", () => {
    expect(isServedTeilSet({ level: "B1", part: "L3", format: "MATCH" })).toBe(false);
    expect(isServedTeilSet({ level: "A1", part: "H2", format: "TF" })).toBe(false);
    expect(isServedTeilSet({ level: "B1", part: "L9", format: "TF" })).toBe(false);
    expect(isServedTeilSet({ level: "C2", part: "L1", format: "MC3" })).toBe(false);
  });

  it("works as a filter over stored sets", () => {
    const stored = [
      { key: "official/a/lesen-3", level: "B1", part: "L3", format: "TF" },
      { key: "official/b/hoeren-2", level: "A1", part: "H2", format: "TF" },
    ];
    expect(stored.filter(isServedTeilSet).map((s) => s.key)).toEqual(["official/a/lesen-3"]);
  });
});
