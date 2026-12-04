import { describe, expect, it } from "vitest";
import { mulberry32 } from "../adaptive";
import { freezeTeil, type TeilFrozenPart } from "./config";
import { drawTeilSets, teilItemPlan, type TeilDraw } from "./draw";
import type { DrawableSet, TeilFormat, TeilLevel, TeilPlanRow } from "./types";

const set = (key: string, level: TeilLevel, part: string, format: TeilFormat, over: Partial<DrawableSet> = {}): DrawableSet => ({
  id: `id-${key}`,
  key,
  level,
  part,
  format,
  source: "PUBLISHER",
  ...over,
});

const partsOf = (level: TeilLevel, skill: "L" | "H" | "SB" | "W" | "S"): TeilFrozenPart[] => freezeTeil("FINAL", level, [skill]).parts;
const fixed = (value: number) => () => value;
const at = (iso: string) => new Date(iso);

describe("drawTeilSets", () => {
  it("draws only among the sets the student has not met", () => {
    const sets = [set("b1/l1/a", "B1", "L1", "MATCH"), set("b1/l1/b", "B1", "L1", "MATCH"), set("b1/l1/c", "B1", "L1", "MATCH")];
    const seen = new Map([
      ["b1/l1/a", at("2026-11-01T10:00:00Z")],
      ["b1/l1/c", at("2026-11-02T10:00:00Z")],
    ]);
    for (const r of [0, 0.5, 0.999]) {
      const [l1] = drawTeilSets({ parts: partsOf("B1", "L").slice(0, 1), sets, seen, rng: fixed(r) });
      expect(l1).toEqual({ part: "L1", level: "B1", format: "MATCH", setId: "id-b1/l1/b", reused: false });
    }
  });

  it("serves again the set met longest ago when every set was met, ties broken by key", () => {
    const sets = [set("k/c", "B1", "L1", "MATCH"), set("k/a", "B1", "L1", "MATCH"), set("k/b", "B1", "L1", "MATCH")];
    const seen = new Map([
      ["k/a", at("2026-11-05T10:00:00Z")],
      ["k/b", at("2026-11-01T10:00:00Z")],
      ["k/c", at("2026-11-03T10:00:00Z")],
    ]);
    const [oldest] = drawTeilSets({ parts: partsOf("B1", "L").slice(0, 1), sets, seen, rng: fixed(0) });
    expect(oldest).toMatchObject({ setId: "id-k/b", reused: true });
    const tie = new Map([
      ["k/a", at("2026-11-01T10:00:00Z")],
      ["k/b", at("2026-11-01T10:00:00Z")],
      ["k/c", at("2026-11-01T10:00:00Z")],
    ]);
    expect(drawTeilSets({ parts: partsOf("B1", "L").slice(0, 1), sets, seen: tie, rng: fixed(0.9) })[0]).toMatchObject({ setId: "id-k/a", reused: true });
  });

  it("counts a new version of a seen set as seen: identity is the key", () => {
    const sets = [set("k/a", "B1", "L1", "MATCH", { id: "a-v2" }), set("k/b", "B1", "L1", "MATCH")];
    const seen = new Map([["k/a", at("2026-11-01T10:00:00Z")]]);
    expect(drawTeilSets({ parts: partsOf("B1", "L").slice(0, 1), sets, seen, rng: fixed(0) })[0].setId).toBe("id-k/b");
  });

  it("leaves a part without a servable set as a draw with no set", () => {
    const draws = drawTeilSets({ parts: partsOf("B1", "L"), sets: [set("l1", "B1", "L1", "MATCH")], seen: new Map(), rng: fixed(0) });
    expect(draws.map((d) => [d.part, d.format, d.setId])).toEqual([
      ["L1", "MATCH", "id-l1"],
      ["L2", "MATCH", null],
      ["L3", "TF", null],
      ["L3", "MC3", null],
    ]);
  });

  it("draws one set per component in component order: C1 L3 is TFN, SENTENCE_GAP, MC3", () => {
    const sets = [set("c1/l3/mc", "C1", "L3", "MC3"), set("c1/l3/gap", "C1", "L3", "SENTENCE_GAP"), set("c1/l3/tfn", "C1", "L3", "TFN")];
    const l3 = partsOf("C1", "L").filter((p) => p.id === "L3");
    const draws = drawTeilSets({ parts: l3, sets, seen: new Map(), rng: fixed(0) });
    expect(draws.map((d) => [d.format, d.setId])).toEqual([
      ["TFN", "id-c1/l3/tfn"],
      ["SENTENCE_GAP", "id-c1/l3/gap"],
      ["MC3", "id-c1/l3/mc"],
    ]);
  });

  it("gives the same draw for the same seed", () => {
    const sets = Array.from({ length: 12 }, (_, i) => set(`b1/l2/${String(i).padStart(2, "0")}`, "B1", "L2", "MATCH"));
    const once = (seed: number) => drawTeilSets({ parts: partsOf("B1", "L"), sets, seen: new Map(), rng: mulberry32(seed) });
    expect(once(42)).toEqual(once(42));
    const picks = new Set([1, 2, 3, 4, 5, 6, 7, 8].map((seed) => once(seed)[1].setId));
    expect(picks.size).toBeGreaterThan(1);
  });

  it("never takes a set of another level, part or format", () => {
    const sets = [
      set("x/a2-l1", "A2", "L1", "MATCH"),
      set("x/b1-l2", "B1", "L2", "MATCH"),
      set("x/b1-l1-mc3", "B1", "L1", "MC3"),
      set("x/b1-l1", "B1", "L1", "MATCH"),
    ];
    for (const r of [0, 0.3, 0.6, 0.99]) {
      const [l1] = drawTeilSets({ parts: partsOf("B1", "L").slice(0, 1), sets, seen: new Map(), rng: fixed(r) });
      expect(l1.setId).toBe("id-x/b1-l1");
    }
  });

  it("skips deferred parts: B2 Sprechen with its dialogue parts deferred draws S2 only", () => {
    const sets = [set("b2/s2", "B2", "S2", "AUDIO"), set("b2/s1", "B2", "S1", "DIALOG")];
    const parts = freezeTeil("FINAL", "B2", ["S"], { defer: ["S1", "S3", "S4"] }).parts;
    const draws = drawTeilSets({ parts, sets, seen: new Map(), rng: fixed(0) });
    expect(draws).toEqual([{ part: "S2", level: "B2", format: "AUDIO", setId: "id-b2/s2", reused: false }]);
  });

  it("draws a dialogue part like any other part", () => {
    const sets = [set("b2/s1", "B2", "S1", "DIALOG"), set("b2/s2", "B2", "S2", "AUDIO")];
    const draws = drawTeilSets({ parts: partsOf("B2", "S"), sets, seen: new Map(), rng: fixed(0) });
    expect(draws.map((d) => [d.part, d.format, d.setId])).toEqual([
      ["S1", "DIALOG", "id-b2/s1"],
      ["S2", "AUDIO", "id-b2/s2"],
      ["S3", "DIALOG", null],
      ["S4", "DIALOG", null],
    ]);
  });

  it("a follow-up part (B1 S4) draws only when its presentation part (S2) drew a set (D11)", () => {
    const followUp = set("b1/s4", "B1", "S4", "DIALOG");
    const without = drawTeilSets({ parts: partsOf("B1", "S"), sets: [followUp, set("b1/s1", "B1", "S1", "AUDIO")], seen: new Map(), rng: fixed(0) });
    expect(without.find((d) => d.part === "S4")).toEqual({ part: "S4", level: "B1", format: "DIALOG", setId: null, reused: false });
    const withS2 = drawTeilSets({ parts: partsOf("B1", "S"), sets: [followUp, set("b1/s2", "B1", "S2", "AUDIO")], seen: new Map(), rng: fixed(0) });
    expect(withS2.find((d) => d.part === "S4")).toEqual({ part: "S4", level: "B1", format: "DIALOG", setId: "id-b1/s4", reused: false });
    // Without its part in the call at all the follow-up draws nothing either.
    const alone = drawTeilSets({ parts: partsOf("B1", "S").filter((p) => p.id === "S4"), sets: [followUp], seen: new Map(), rng: fixed(0) });
    expect(alone).toEqual([{ part: "S4", level: "B1", format: "DIALOG", setId: null, reused: false }]);
  });
});

describe("teilItemPlan", () => {
  const row = (id: string, setId: string, teilOrder: number | null, orderInStimulus = 0): TeilPlanRow => ({ id, setId, teilOrder, orderInStimulus });
  const draw = (part: string, setId: string | null): TeilDraw => ({ part, level: "B1", format: "MATCH", setId, reused: false });

  it("orders sets by draw and items by teil order (null last), order in stimulus, id", () => {
    const rows = [
      row("s2-b", "S2", 2),
      row("s1-null", "S1", null),
      row("s1-2", "S1", 2),
      row("s2-a", "S2", 1),
      row("s1-1b", "S1", 1, 1),
      row("s1-1a", "S1", 1, 0),
      row("s1-null-a", "S1", null),
      row("other", "S9", 1),
    ];
    expect(teilItemPlan([draw("L1", "S1"), draw("L2", null), draw("L3", "S2")], rows)).toEqual([
      "s1-1a",
      "s1-1b",
      "s1-2",
      "s1-null",
      "s1-null-a",
      "s2-a",
      "s2-b",
    ]);
  });

  it("serves a module's parts in template order, dialogues and monologues mixed, whatever the set ids, keys or rows sort to", () => {
    // C1 Sprechen: S1 DIALOG, S2 AUDIO, S3 AUDIO, S4 DIALOG, S5 AUDIO. Keys and ids sort against the template (S5 first,
    // S1 last), the sets arrive in key order and the rows in reverse.
    const parts = partsOf("C1", "S");
    const prefix: Record<string, string> = { S1: "e", S2: "d", S3: "c", S4: "b", S5: "a" };
    const sets = parts
      .map((p) => set(`${prefix[p.id]}/c1/${p.id.toLowerCase()}`, "C1", p.id, p.components[0].format, { id: `${prefix[p.id]}-set` }))
      .sort((a, b) => (a.key < b.key ? -1 : 1));
    const rows = sets.map((x) => row(`${x.id}-item`, x.id, 1)).reverse();
    for (const r of [0, 0.5, 0.999]) {
      const draws = drawTeilSets({ parts, sets, seen: new Map(), rng: fixed(r) });
      expect(draws.map((d) => [d.part, d.format])).toEqual([
        ["S1", "DIALOG"],
        ["S2", "AUDIO"],
        ["S3", "AUDIO"],
        ["S4", "DIALOG"],
        ["S5", "AUDIO"],
      ]);
      expect(teilItemPlan(draws, rows)).toEqual(["e-set-item", "d-set-item", "c-set-item", "b-set-item", "a-set-item"]);
    }
    // B2 (S1 S3 S4 dialogues around the S2 monologue) and B1 (S4 follows S2) keep the template order as well.
    for (const [level, want] of [
      ["B2", ["S1", "S2", "S3", "S4"]],
      ["B1", ["S1", "S2", "S3", "S4"]],
    ] as const) {
      const lp = partsOf(level, "S");
      const ls = lp.map((p, i) => set(`${9 - i}/${p.id}`, level, p.id, p.components[0].format, { id: `${9 - i}` })).reverse();
      expect(drawTeilSets({ parts: lp, sets: ls, seen: new Map(), rng: fixed(0) }).map((d) => d.setId && d.part)).toEqual(want);
    }
  });

  it("follows the draw order across parts, not the rows' order", () => {
    const rows = [row("a", "SA", 1), row("b", "SB", 1)];
    expect(teilItemPlan([draw("L1", "SB"), draw("L2", "SA")], rows)).toEqual(["b", "a"]);
  });
});
