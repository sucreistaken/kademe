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

describe("split official tasks and sets drawn last", () => {
  const h1 = () => partsOf("B1", "H").filter((p) => p.id === "H1");
  const row = (id: string, setId: string, teilOrder: number, stimulusKey?: string): TeilPlanRow => ({ id, setId, teilOrder, orderInStimulus: 0, ...(stimulusKey ? { stimulusKey } : {}) });

  it("takes a drawn set's unserved half along, and never draws a partner on its own", () => {
    const tf = set("publisher/x/hoeren-1-tf", "B1", "H1", "TF");
    const mc3 = set("publisher/x/hoeren-1-mc3", "B1", "H1", "MC3");
    const other = set("publisher/y/hoeren-1-tf", "B1", "H1", "TF");
    expect(drawTeilSets({ parts: h1(), sets: [tf], partners: [mc3], seen: new Map(), rng: fixed(0) })).toEqual([
      { part: "H1", level: "B1", format: "TF", setId: tf.id, reused: false, partners: [mc3.id] },
    ]);
    // Another task drawn: its own partner only (none), never a stray half.
    expect(drawTeilSets({ parts: h1(), sets: [other], partners: [mc3], seen: new Map(), rng: fixed(0) })[0]).toEqual({
      part: "H1",
      level: "B1",
      format: "TF",
      setId: other.id,
      reused: false,
    });
    // Without a servable half nothing is drawn, partners or not.
    expect(drawTeilSets({ parts: h1(), sets: [], partners: [mc3], seen: new Map(), rng: fixed(0) })[0].setId).toBeNull();
  });

  it("keeps a half the part serves for its own component (a part made of both formats)", () => {
    // B1 Lesen 3 serves true/false and choice: each half is drawn by its component, nothing rides along.
    const l3 = partsOf("B1", "L").filter((p) => p.id === "L3");
    const tf = set("publisher/x/lesen-3-tf", "B1", "L3", "TF");
    const mc3 = set("publisher/x/lesen-3-mc3", "B1", "L3", "MC3");
    const draws = drawTeilSets({ parts: l3, sets: [tf, mc3], partners: [mc3], seen: new Map(), rng: fixed(0) });
    expect(draws.map((d) => [d.format, d.setId, d.partners])).toEqual([
      ["TF", tf.id, undefined],
      ["MC3", mc3.id, undefined],
    ]);
  });

  it("draws a set that falls short of its instruction only when no other set is left, seen or not", () => {
    const short = set("publisher/c/hoeren-1-tf", "B1", "H1", "TF", { lastResort: true });
    const full = set("publisher/d/hoeren-1", "B1", "H1", "TF");
    const seen = new Map([[full.key, at("2026-11-01T10:00:00Z")]]);
    for (const r of [0, 0.5, 0.999]) {
      expect(drawTeilSets({ parts: h1(), sets: [short, full], seen, rng: fixed(r) })[0]).toMatchObject({ setId: full.id, reused: true });
    }
    expect(drawTeilSets({ parts: h1(), sets: [short], seen, rng: fixed(0) })[0]).toMatchObject({ setId: short.id, reused: false });
  });

  it("plans each partner question right after the drawn set's question on the same clip, as the official task numbers them", () => {
    const draws: TeilDraw[] = [
      { part: "H1", level: "B1", format: "TF", setId: "T", reused: false, partners: ["M"] },
      { part: "H2", level: "B1", format: "MATCH", setId: "N", reused: false },
    ];
    const rows = [
      row("t1", "T", 0, "clip1"),
      row("t2", "T", 1, "clip2"),
      row("t3", "T", 2, "clip3"),
      row("m3", "M", 2, "clip3"),
      row("m1", "M", 0, "clip1"),
      row("m2", "M", 1, "clip2"),
      // A partner question on no shared clip goes to the end of the pair.
      row("m9", "M", 9),
      row("n1", "N", 0),
    ];
    expect(teilItemPlan(draws, rows)).toEqual(["t1", "m1", "t2", "m2", "t3", "m3", "m9", "n1"]);
  });

  it("asks the partner's question first on a clip when the book numbers it first (B2 Hören 2 draws the choice half)", () => {
    // Goethe B2 Hören 1: true/false is task 1, 3, 5, ...; choice 2, 4, 6, ... The part serves choice, so the
    // true/false half rides along, yet asks first on each clip.
    const numbered = (id: string, setId: string, teilOrder: number, clip: string, firstTask: number): TeilPlanRow => ({ ...row(id, setId, teilOrder, clip), firstTask });
    const draws: TeilDraw[] = [{ part: "H2", level: "B2", format: "MC3", setId: "M", reused: false, partners: ["T"] }];
    const rows = [numbered("m1", "M", 0, "clip1", 2), numbered("m2", "M", 1, "clip2", 2), numbered("t1", "T", 0, "clip1", 1), numbered("t2", "T", 1, "clip2", 1)];
    expect(teilItemPlan(draws, rows)).toEqual(["t1", "m1", "t2", "m2"]);
    // A clip with two questions of each half keeps each half's own order.
    const two = [
      numbered("m1", "M", 0, "clip1", 2),
      numbered("m2", "M", 1, "clip1", 2),
      numbered("t1", "T", 0, "clip1", 1),
      numbered("t2", "T", 1, "clip1", 1),
    ];
    expect(teilItemPlan(draws, two)).toEqual(["t1", "t2", "m1", "m2"]);
  });
});
