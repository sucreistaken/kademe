import { describe, expect, it } from "vitest";
import { simulateFixedForm, type SimulationOptions } from "../form-simulation";
import { examTemplateByKey } from "../templates";
import { CLOZE_SKILL_TAG, FORM_SKILL_TAG, WORD_BANK_SKILL_TAG, type ItemContent, type ItemKey, type ItemSnapshot, type ItemType } from "../types";
import type { TeilFrozenPart } from "./config";
import { freezeTeilPlacement, teilPlacementMinutes } from "./placement";
import { teilPlacementObservation } from "./placement-estimate";
import { runTeilPlacementSimulation, simulatedPartUnits, simulateTeilPlacement, teilPlacementGateFailures } from "./placement-simulation";
import type { TeilFormat } from "./types";

const snapshot = (type: ItemType, skillTag: string, content: ItemContent, key: ItemKey): ItemSnapshot => ({
  id: "i",
  section: "READING",
  level: "B1",
  difficulty: -0.5,
  type,
  skillTag,
  stimulusId: null,
  orderInStimulus: 0,
  prompt: "",
  content,
  key,
  rubric: null,
  points: 1,
  stimulus: null,
});
const ids = (n: number, p: string) => Array.from({ length: n }, (_, i) => `${p}${i + 1}`);
const options = (n: number) => ids(n, "o").map((id) => ({ id, text: id }));
const statements = (n: number) => ids(n, "s").map((id) => ({ id, text: id }));
const rows = (n: number, p: string) => ids(n, p).map((id) => ({ id, text: id }));
const gaps = (n: number, choices?: number) => ids(n, "g").map((id) => (choices ? { id, choices: ids(choices, "c") } : { id }));
const answers = (n: number) => Object.fromEntries(ids(n, "g").map((id) => [id, [`w${id}`]]));

/** The items a set of one component of `units` units would hold, as the bank stores the format (invented content). */
function itemsOf(format: TeilFormat, units: number): ItemSnapshot[] {
  switch (format) {
    case "MC3":
    case "MC2":
    case "MC4":
      return Array.from({ length: units }, () => snapshot("SINGLE_CHOICE", "listening.detail", { kind: "CHOICE", options: options({ MC2: 2, MC3: 3, MC4: 4 }[format]) }, { kind: "CHOICE", correct: ["o1"] }));
    case "TF":
    case "TFN":
      return [snapshot("TRUE_FALSE_NG", "reading.detail", { kind: "TFNG", statements: statements(units), twoWay: format === "TF" }, { kind: "TFNG", answers: {} })];
    case "MATCH":
      return [snapshot("MATCHING", "reading.gist", { kind: "MATCHING", left: rows(units, "l"), right: rows(units + 2, "r") }, { kind: "MATCHING", pairs: {} })];
    case "SENTENCE_GAP":
      return [snapshot("MATCHING", "reading.structure", { kind: "MATCHING", left: rows(units, "l"), right: rows(units + 1, "r") }, { kind: "MATCHING", pairs: {} })];
    case "CLOZE_MC3":
    case "CLOZE_MC4":
      return [snapshot("GAP_FILL", CLOZE_SKILL_TAG, { kind: "GAP", gaps: gaps(units, format === "CLOZE_MC3" ? 3 : 4) }, { kind: "GAP", answers: answers(units) })];
    case "WORDBANK":
      return [snapshot("GAP_FILL", WORD_BANK_SKILL_TAG, { kind: "GAP", gaps: gaps(units) }, { kind: "GAP", answers: answers(units), distractors: ids(4, "d") })];
    case "SHORT":
      return Array.from({ length: units }, () => snapshot("SHORT_TEXT", "listening.detail", { kind: "SHORT_TEXT", maxChars: 40 }, { kind: "SHORT_TEXT", accepted: ["x"] }));
    case "FORM":
      return [snapshot("GAP_FILL", FORM_SKILL_TAG, { kind: "GAP", gaps: gaps(units) }, { kind: "GAP", answers: answers(units) })];
    default:
      throw new Error(`no objective items for ${format}`);
  }
}

const OBJECTIVE: TeilFormat[] = ["MC3", "MC2", "MC4", "TF", "TFN", "MATCH", "SENTENCE_GAP", "CLOZE_MC3", "CLOZE_MC4", "WORDBANK", "SHORT", "FORM"];
const part = (format: TeilFormat, units: number): Pick<TeilFrozenPart, "components"> => ({ components: [{ format, units }] });

describe("simulatedPartUnits against the engine's observation rule", () => {
  it.each(OBJECTIVE.flatMap((format) => [5, 8, 12].map((units) => [format, units] as const)))("%s with %s units: same summed weight and per-unit guess", (format, units) => {
    const sim = simulatedPartUnits(part(format, units));
    const engine = itemsOf(format, units).map((item) => teilPlacementObservation(item, 1));
    expect(sim).toHaveLength(units);
    const sum = (xs: Array<{ weight?: number }>) => xs.reduce((s, x) => s + (x.weight ?? 1), 0);
    expect(sum(engine)).toBeCloseTo(sum(sim), 12);
    for (const o of engine) expect(o.guess ?? 0).toBeCloseTo(sim[0].guess, 12);
    expect(new Set(sim.map((u) => u.guess)).size).toBe(1);
  });

  it("covers every component format of the 25 placement parts", () => {
    const formats = new Set(freezeTeilPlacement().parts.flatMap((p) => p.components.map((c) => c.format)));
    for (const f of formats) if (f !== "TEXT" && f !== "AUDIO") expect(OBJECTIVE).toContain(f);
  });

  it("gives a two-component part each component's units", () => {
    expect(simulatedPartUnits({ components: [{ format: "TF", units: 4 }, { format: "MC3", units: 4 }] }).map((u) => u.guess)).toEqual([0.5, 0.5, 0.5, 0.5, 1 / 3, 1 / 3, 1 / 3, 1 / 3]);
  });
});

describe("simulateTeilPlacement", () => {
  it("is seeded, caps C2 at C1 and takes the route's minutes", () => {
    const o = { runs: 200, seed: 11, partEffectSd: 0.5, trueLevels: ["A1", "C1", "C2"] as const };
    const a = runTeilPlacementSimulation(o);
    expect(runTeilPlacementSimulation(o)).toEqual(a);
    expect(a.accuracy.C2.exact).toBe(0);
    const { min, max } = teilPlacementMinutes();
    for (const level of o.trueLevels) {
      const m = a.minutes[level]!;
      expect(m.min).toBeGreaterThanOrEqual(min);
      expect(m.max).toBeLessThanOrEqual(max);
      expect(m.mean).toBeGreaterThanOrEqual(m.min);
      expect(m.mean).toBeLessThanOrEqual(m.max);
    }
  });

  it("leaves the default unchanged under the what-ifs that do not apply, and adds a confirmation block's minutes", () => {
    const o = { runs: 100, seed: 5, partEffectSd: 0.5, trueLevels: ["B2"] as const };
    const plain = runTeilPlacementSimulation(o);
    // A student who guesses leaves nothing blank: the floors stay as they are.
    expect(runTeilPlacementSimulation({ ...o, floorsFromBlanks: true })).toEqual(plain);
    const extra = freezeTeilPlacement().parts.find((p) => p.skill === "H" && p.level === "C1")!;
    const confirmed = runTeilPlacementSimulation({ ...o, confirm: () => [extra] });
    // Every run takes the block on top of a route (its draws change the later routes, so not the same ones).
    const { min, max } = teilPlacementMinutes();
    expect(confirmed.minutes.B2!.min).toBeGreaterThanOrEqual(min + extra.minutes);
    expect(confirmed.minutes.B2!.max).toBeLessThanOrEqual(max + extra.minutes);
    // The prior counted once moves the estimate, so the placements differ.
    expect(runTeilPlacementSimulation({ ...o, pooling: "PRIOR_ONCE" }).accuracy).not.toEqual(plain.accuracy);
  });

  // The gate of plan conflict 2 against today's placement with the guessing gate's options (templates.test.ts).
  describe.each([2026, 7])("passes the Teil placement gate at seed %s", (seed) => {
    it("against today's placement", () => {
      const opts: SimulationOptions = { runs: 1000, seed, cTestGaps: 20, textEffectSd: 0.5, itemGuess: 0.25, textGaps: { CLOZE: 11, WORDBANK: 8, OPEN: 10 }, wordBankDistractors: 4 };
      const today = simulateFixedForm(examTemplateByKey("placement")!.config, "PLACEMENT", opts);
      const teil = simulateTeilPlacement({ runs: 1000, seed, partEffectSd: 0.5 });
      expect(teilPlacementGateFailures(today, teil)).toEqual([]);
    }, 30_000);
  });

  it("names what fails the gate", () => {
    const at = (exact: number, withinOne: number, over: number) => ({ exact, withinOne, over, a0: 0, fail: 0, review: 0 });
    const today = { A1: at(0.03, 0.8, 0.97), A2: at(0.24, 0.99, 0.76), B1: at(0.6, 1, 0.38), B2: at(0.8, 1, 0.15), C1: at(0.83, 1, 0.02), C2: at(0.5, 1, 0) };
    const teil = { ...today, A1: at(0.6, 1, 0.4), A2: at(0.72, 1, 0.2), B1: at(0.75, 1, 0.12), B2: at(0.54, 0.98, 0.17), C1: at(0.64, 1, 0) };
    expect(teilPlacementGateFailures(today, teil)).toEqual(["B2 exact 54.00 < 55.00", "B2 within one 98.00 < 99.00", "B2 over 17.00 > 16.00"]);
    expect(teilPlacementGateFailures(today, today)).toEqual(expect.arrayContaining(["A1 exact 3.00 < 55.00", "mean exact 50.00 < 55.00"]));
  });
});
