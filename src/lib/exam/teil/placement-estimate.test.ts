import { describe, expect, it } from "vitest";
import { eap } from "../adaptive";
import type { ComputedResult } from "../result";
import { CLOZE_SKILL_TAG, WORD_BANK_SKILL_TAG, type ItemContent, type ItemKey, type ItemSnapshot, type ItemType } from "../types";
import { poolPosteriors } from "../result";
import { capPlacementAtC1, guessingShare, poolTeilPlacementPosteriors, teilPlacementObservation, teilPlacementPosterior } from "./placement-estimate";

const snapshot = (type: ItemType, skillTag: string, content: ItemContent, key: ItemKey, difficulty = -0.5): ItemSnapshot => ({
  id: "i",
  section: "READING",
  level: "B1",
  difficulty,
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
const choice = (n: number) => snapshot("SINGLE_CHOICE", "listening.detail", { kind: "CHOICE", options: ids(n, "o").map((id) => ({ id, text: id })) }, { kind: "CHOICE", correct: ["o1"] }, 0.5);
const statements = (n: number, twoWay: boolean) =>
  snapshot("TRUE_FALSE_NG", "reading.detail", { kind: "TFNG", statements: ids(n, "s").map((id) => ({ id, text: id })), twoWay }, { kind: "TFNG", answers: {} });
const matching = (left: number, right: number) =>
  snapshot("MATCHING", "reading.gist", { kind: "MATCHING", left: ids(left, "l").map((id) => ({ id, text: id })), right: ids(right, "r").map((id) => ({ id, text: id })) }, { kind: "MATCHING", pairs: {} });
const wordBank = (gaps: number, distractors: number) => {
  const g = ids(gaps, "g");
  return snapshot("GAP_FILL", WORD_BANK_SKILL_TAG, { kind: "GAP", gaps: g.map((id) => ({ id })) }, { kind: "GAP", answers: Object.fromEntries(g.map((id) => [id, [`w${id}`]])), distractors: ids(distractors, "d") });
};
const cloze = (gaps: number, choices: number) => {
  const g = ids(gaps, "g");
  return snapshot("GAP_FILL", CLOZE_SKILL_TAG, { kind: "GAP", gaps: g.map((id) => ({ id, choices: ids(choices, "c") })) }, { kind: "GAP", answers: Object.fromEntries(g.map((id) => [id, ["c1"]])) });
};
const short = () => snapshot("SHORT_TEXT", "listening.detail", { kind: "SHORT_TEXT", maxChars: 40 }, { kind: "SHORT_TEXT", accepted: ["x"] });

describe("teilPlacementObservation", () => {
  it.each([
    ["single choice with 3 options", choice(3), 1, 1 / 3],
    ["Richtig/Falsch, 5 statements", statements(5, true), 5, 1 / 2],
    ["three-way, 6 statements", statements(6, false), 6, 1 / 3],
    ["matching 5 left, 8 right", matching(5, 8), 5, 0.125],
    ["word bank, 12 gaps and 4 distractors", wordBank(12, 4), 6, 1 / 16],
    ["cloze, 13 gaps of 4 choices", cloze(13, 4), 6.5, 0.25],
    ["cloze, 8 gaps of 3 choices", cloze(8, 3), 4, 1 / 3],
    ["a one-gap text weighs at least 1", wordBank(1, 4), 1, 1 / 5],
  ] as const)("%s: weight %s, guess %s, b the difficulty", (_name, item, weight, guess) => {
    const o = teilPlacementObservation(item, 0.6);
    expect(o.b).toBe(item.difficulty);
    expect(o.score).toBe(0.6);
    expect(o.weight).toBeCloseTo(weight, 12);
    expect(o.guess).toBeCloseTo(guess, 12);
  });

  it("a short text weighs 1 and has no guessing floor", () => {
    expect(teilPlacementObservation(short(), 1)).toEqual({ b: -0.5, score: 1, weight: 1 });
  });
});

describe("teilPlacementPosterior", () => {
  it("skips unscored rows and equals eap over the observations", () => {
    const rows = [
      { itemSnapshot: matching(8, 10), score: 0.75 },
      { itemSnapshot: statements(5, true), score: null },
      { itemSnapshot: wordBank(12, 4), score: 0.5 },
    ];
    const prior = { mean: -0.5, sd: 1.5 };
    const expected = eap([teilPlacementObservation(rows[0].itemSnapshot, 0.75), teilPlacementObservation(rows[2].itemSnapshot, 0.5)], prior);
    expect(teilPlacementPosterior(rows, prior)).toEqual(expected);
    expect(teilPlacementPosterior([], prior)).toEqual(eap([], prior));
  });

  it("counts a matching item by its rows: ten right rows move the estimate more than one right item", () => {
    const prior = { mean: -0.5, sd: 1.5 };
    const ten = teilPlacementPosterior([{ itemSnapshot: matching(10, 12), score: 1 }], prior);
    const one = eap([{ b: -0.5, score: 1, weight: 1, guess: 1 / 12 }], prior);
    expect(ten.mean).toBeGreaterThan(one.mean);
    expect(ten.sd).toBeLessThan(one.sd);
  });
});

describe("capPlacementAtC1", () => {
  const c2: ComputedResult = {
    skills: {
      READING: { level: "C2", decider: "ENGINE", posterior: { mean: 2.3, sd: 0.4 }, pending: false, insufficient: false },
      WRITING: { level: "C2", decider: "AI", pending: false, insufficient: false },
    },
    overall: "C2",
    pooled: { mean: 2.3, sd: 0.4 },
    status: "AWAITING_REVIEW",
    verification: null,
    placement: { sublevel: "C2", borderline: false, reasons: [], recommended: null },
  };

  it("reads engine and AI levels above C1 as C1, with the sublevel C1.2, and says so", () => {
    const out = capPlacementAtC1(c2, { overallOverridden: false });
    expect(out.skills.READING?.level).toBe("C1");
    expect(out.skills.WRITING?.level).toBe("C1");
    expect(out.skills.READING?.decider).toBe("ENGINE");
    expect(out.overall).toBe("C1");
    expect(out.placement).toEqual({ sublevel: "C1.2", borderline: false, reasons: [], recommended: null, cappedAtC1: true });
    expect(out.pooled).toEqual(c2.pooled);
    // The input is not changed.
    expect(c2.skills.READING?.level).toBe("C2");
  });

  it("never caps a teacher's skill or overall level", () => {
    const teacher: ComputedResult = { ...c2, skills: { ...c2.skills, SPEAKING: { level: "C2", decider: "TEACHER", pending: false, insufficient: false } } };
    const out = capPlacementAtC1(teacher, { overallOverridden: false });
    expect(out.skills.SPEAKING?.level).toBe("C2");
    expect(out.skills.READING?.level).toBe("C1");
    expect(capPlacementAtC1(c2, { overallOverridden: true }).overall).toBe("C2");
    expect(capPlacementAtC1(c2, { overallOverridden: true }).placement?.cappedAtC1).toBe(true);
  });

  it("lets the overall level follow the skills: the lower median of the capped levels", () => {
    // Three teacher C2 skills against two capped ones: the median stays the teachers' C2.
    const mostlyTeacher: ComputedResult = {
      ...c2,
      skills: {
        ...c2.skills,
        GRAMMAR: { level: "C2", decider: "TEACHER", pending: false, insufficient: false },
        LISTENING: { level: "C2", decider: "TEACHER", pending: false, insufficient: false },
        SPEAKING: { level: "C2", decider: "TEACHER", pending: false, insufficient: false },
      },
    };
    expect(capPlacementAtC1(mostlyTeacher, { overallOverridden: false }).overall).toBe("C2");
    // Pending grading: no overall yet, and none is made up.
    expect(capPlacementAtC1({ ...c2, overall: null }, { overallOverridden: false }).overall).toBeNull();
  });

  it("returns a result without anything above C1 as it is", () => {
    const b2: ComputedResult = {
      ...c2,
      skills: { READING: { level: "B2", decider: "ENGINE", posterior: { mean: 0.6, sd: 0.4 }, pending: false, insufficient: false } },
      overall: "B2",
      pooled: { mean: 0.6, sd: 0.4 },
      placement: { sublevel: "B2.2", borderline: false, reasons: [], recommended: null },
    };
    const out = capPlacementAtC1(b2, { overallOverridden: false });
    expect(out).toEqual(b2);
    expect(out.placement?.cappedAtC1).toBeUndefined();
  });
});

describe("poolTeilPlacementPosteriors", () => {
  const prior = { mean: -0.5, sd: 1.5 };

  it("counts the shared prior once: normal sections pool to the prior times each section's evidence", () => {
    // Two sections with normal evidence N(1, 0.6) and N(2, 0.8) on top of the prior.
    const evidence = [
      { mean: 1, sd: 0.6 },
      { mean: 2, sd: 0.8 },
    ];
    const posteriorOf = (e: { mean: number; sd: number }) => poolPosteriors([prior, e])!;
    const pooled = poolTeilPlacementPosteriors(evidence.map(posteriorOf), prior)!;
    const once = poolPosteriors([prior, ...evidence])!;
    expect(pooled.mean).toBeCloseTo(once.mean, 12);
    expect(pooled.sd).toBeCloseTo(once.sd, 12);
    // poolPosteriors counts the prior twice here and pulls the mean toward it.
    expect(poolPosteriors(evidence.map(posteriorOf))!.mean).toBeLessThan(once.mean);
  });

  it("returns one section's posterior as it is, and null without a section", () => {
    const one = { mean: 0.7, sd: 0.5 };
    const pooled = poolTeilPlacementPosteriors([one], prior)!;
    expect(pooled.mean).toBeCloseTo(0.7, 12);
    expect(pooled.sd).toBeCloseTo(0.5, 12);
    expect(poolTeilPlacementPosteriors([], prior)).toBeNull();
  });

  it("ignores a section whose posterior is not narrower than the prior", () => {
    const pooled = poolTeilPlacementPosteriors([{ mean: 0.7, sd: 0.5 }, { mean: 3, sd: 1.6 }], prior)!;
    expect(pooled.mean).toBeCloseTo(0.7, 12);
  });
});

describe("guessingShare", () => {
  it("is 1 with nothing blank, 0 with blanks and nothing wrong", () => {
    expect(guessingShare([{ guess: 0.5, wrong: 3, blank: 0 }])).toBe(1);
    expect(guessingShare([{ guess: 0.25, wrong: 0, blank: 0 }])).toBe(1);
    expect(guessingShare([{ guess: 1 / 3, wrong: 0, blank: 4 }])).toBe(0);
  });

  it("counts a wrong answer as a guess that missed: W / (W + B), W = wrong / (1 - floor)", () => {
    // 2 wrong at a floor of a half: 4 guessed units; 4 blank: share 4 / 8.
    expect(guessingShare([{ guess: 0.5, wrong: 2, blank: 1 }, { guess: 1 / 3, wrong: 0, blank: 3 }])).toBeCloseTo(0.5, 12);
  });
});
