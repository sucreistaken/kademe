import { describe, expect, it } from "vitest";
import {
  atLeast,
  computeTeilResult,
  displayScore,
  teilEvidence,
  teilFeedback,
  teilRecommendation,
  teilWeighted,
  type TeilModuleState,
  type TeilPartInput,
  type TeilResultInput,
} from "./scoring";
import type { TeilLevel, TeilSkill } from "./types";

/** One objective part with `points` of `max` (one point per unit). */
const part = (skill: TeilSkill, points: number | null, max: number, over: Partial<TeilPartInput> = {}): TeilPartInput => ({
  part: `${skill}1`,
  skill,
  kind: skill === "W" || skill === "S" ? "PRODUCTIVE" : "OBJECTIVE",
  deferred: false,
  served: true,
  right: points ?? 0,
  wrong: points === null ? 0 : max - points,
  blank: 0,
  units: max,
  points,
  max,
  unmatchedShort: 0,
  ...over,
});

/** Raw points per skill with raw max = the skill's weight, so each score equals its raw points. */
const scores = (s: Partial<Record<TeilSkill, number | null>>, over: Partial<TeilResultInput> = {}): TeilResultInput => {
  const weights: Record<TeilSkill, number> = { L: 40, H: 40, SB: 20, W: 50, S: 50 };
  const modules = (Object.keys(s) as TeilSkill[]);
  return {
    purpose: "FINAL",
    level: "B1",
    modules,
    states: Object.fromEntries(modules.map((m) => [m, "SAT" as TeilModuleState])),
    parts: modules.map((m) => part(m, s[m] ?? null, weights[m])),
    close: null,
    ended: true,
    ...over,
  };
};

const five = (l: number, h: number, sb: number, w: number | null, sp: number | null) => scores({ L: l, H: h, SB: sb, W: w, S: sp });

describe("computeTeilResult: the owner's rule", () => {
  it("blueprint example B1 (JSON api_scoring_example)", () => {
    const r = computeTeilResult({
      purpose: "FINAL",
      level: "B1",
      modules: ["L", "H", "SB", "W", "S"],
      states: { L: "SAT", H: "SAT", SB: "SAT", W: "SAT", S: "SAT" },
      parts: [part("L", 20, 30), part("H", 24, 30), part("SB", 18, 24), part("W", 38, 50), part("S", 34, 50)],
      close: null,
      ended: true,
    });
    const by = Object.fromEntries(r.skills.map((s) => [s.skill, s]));
    expect(r.skills.map((s) => s.skill)).toEqual(["L", "SB", "H", "W", "S"]);
    expect(by.L.score).toBeCloseTo(26.6667, 4);
    expect(by.H.score).toBe(32);
    expect(by.SB.score).toBe(15);
    expect(by.W.score).toBe(38);
    expect(by.S.score).toBe(34);
    expect(r.total).toBeCloseTo(145.6667, 4);
    expect(r.max).toBe(200);
    expect(r.outcome).toBe("PASS");
    expect(r.band).toBe("BESTANDEN");
    expect(r.reasons).toEqual([]);
    expect(displayScore(r.total!)).toBe(145.6);
    expect(r.recommendation).toBe("B2.1");
  });

  it("minimum met exactly: L raw 9 of 15 is 24 and reaches it; 23.99 does not", () => {
    const exact = computeTeilResult(scores({ L: null }, { parts: [part("L", 9, 15)] }));
    expect(exact.skills[0].score).toBe(24);
    expect(exact.skills[0].reached).toBe(true);
    const below = computeTeilResult(scores({ L: 23.99 }));
    expect(below.skills[0].reached).toBe(false);
  });

  it("total exactly 140 passes", () => {
    const r = computeTeilResult(five(28, 28, 14, 35, 35));
    expect(r.total).toBe(140);
    expect(r.outcome).toBe("PASS");
    expect(r.band).toBe("BESTANDEN");
  });

  it("139.96 fails and shows 139.9", () => {
    const r = computeTeilResult(five(28, 28, 14, 34.96, 35));
    expect(r.outcome).toBe("FAIL");
    expect(r.reasons).toEqual([{ code: "BELOW_TOTAL" }]);
    expect(r.band).toBeNull();
    expect(displayScore(r.total!)).toBe(139.9);
  });

  it("bands at 80 % and 90 %; a skill below its minimum fails whatever the total", () => {
    expect(computeTeilResult(five(32, 32, 16, 40, 40)).band).toBe("GUT");
    expect(computeTeilResult(five(36, 36, 18, 44.99, 45)).band).toBe("GUT");
    expect(computeTeilResult(five(36, 36, 18, 45, 45)).band).toBe("SEHR_GUT");
    const r = computeTeilResult(five(40, 40, 20, 50, 29.9));
    expect(r.total).toBeCloseTo(179.9, 6);
    expect(r.outcome).toBe("FAIL");
    expect(r.band).toBeNull();
    expect(r.reasons).toEqual([{ code: "BELOW_MINIMUM", skill: "S" }]);
    expect(r.focus).toEqual(["S"]);
  });

  it("fewer modules: the same rule in proportion", () => {
    const lh = (l: number, h: number) => computeTeilResult(scores({ L: l, H: h }));
    const pass = lh(29, 29);
    expect([pass.total, pass.max, pass.share, pass.outcome]).toEqual([58, 80, 0.725, "PASS"]);
    expect(lh(28, 27.9).outcome).toBe("FAIL");
    expect(lh(28, 27.9).reasons).toEqual([{ code: "BELOW_TOTAL" }]);
    expect(lh(32, 32).band).toBe("GUT");
    expect(lh(36, 36).band).toBe("SEHR_GUT");
    expect(computeTeilResult(scores({ L: 28 })).outcome).toBe("PASS");
    expect(computeTeilResult(scores({ L: 27.9 })).outcome).toBe("FAIL");
    const minL = lh(23, 40);
    expect(minL.outcome).toBe("FAIL");
    expect(minL.reasons).toEqual([{ code: "BELOW_MINIMUM", skill: "L" }]);
    const sb = computeTeilResult(scores({ SB: 10 }));
    expect(sb.skills[0].minimum).toBe(10);
    expect(sb.skills[0].reached).toBe(true);
    expect(sb.reasons).toEqual([{ code: "BELOW_TOTAL" }]);
    expect(computeTeilResult(scores({ SB: 9.9 })).skills[0].reached).toBe(false);
    expect(computeTeilResult(scores({ SB: 14 })).outcome).toBe("PASS");
  });

  it("an invited module never sat leaves the result open until the teacher closes it", () => {
    const base = five(30, 30, 15, null, null);
    const open = computeTeilResult({ ...base, states: { ...base.states, W: "NOT_SAT", S: "NOT_SAT" }, parts: base.parts.filter((p) => p.skill !== "W" && p.skill !== "S") });
    expect(open.open).toBe(true);
    expect(open.outcome).toBeNull();
    expect(open.notSat).toEqual(["W", "S"]);
    expect(open.skills.filter((s) => s.score !== null).map((s) => s.skill)).toEqual(["L", "SB", "H"]);
    expect(open.recommendation).toBeNull();

    const partial = computeTeilResult({ ...base, states: { ...base.states, W: "NOT_SAT", S: "NOT_SAT" }, parts: base.parts.filter((p) => p.skill !== "W" && p.skill !== "S"), close: "PARTIAL" });
    expect(partial.open).toBe(false);
    expect(partial.closedAs).toBe("PARTIAL");
    expect(partial.max).toBe(100);
    expect(partial.total).toBe(75);
    expect(partial.outcome).toBe("PASS");

    const failed = computeTeilResult({ ...base, states: { ...base.states, W: "NOT_SAT", S: "NOT_SAT" }, parts: base.parts.filter((p) => p.skill !== "W" && p.skill !== "S"), close: "NOT_PASSED" });
    expect(failed.outcome).toBe("FAIL");
    expect(failed.reasons).toEqual([{ code: "NOT_SAT", skills: ["W", "S"] }]);
    expect(failed.band).toBeNull();
    expect(failed.recommendation).toBeNull();
  });

  it("a running module decides nothing and is not open; a module never ended is not open either", () => {
    const base = five(30, 30, 15, null, null);
    const running = computeTeilResult({ ...base, states: { ...base.states, W: "RUNNING", S: "RUNNING" }, parts: base.parts.filter((p) => p.skill !== "W" && p.skill !== "S"), ended: false });
    expect([running.outcome, running.open, running.notSat]).toEqual([null, false, []]);
    const missingState = computeTeilResult({ ...base, states: { L: "SAT", SB: "SAT", H: "SAT" }, parts: base.parts.filter((p) => p.skill !== "W" && p.skill !== "S"), ended: false });
    expect([missingState.outcome, missingState.open]).toEqual([null, false]);
  });

  it("a counted module with a part still without points keeps total, outcome and band pending", () => {
    const r = computeTeilResult(five(40, 40, 20, null, 50));
    expect(r.pending).toBe(true);
    expect(r.skills.find((s) => s.skill === "W")!.pending).toBe(true);
    expect([r.total, r.outcome, r.band, r.recommendation]).toEqual([null, null, null, null]);
  });

  it("a sat module with nothing served counts as not sat", () => {
    const base = scores({ L: 30, H: 30 });
    const r = computeTeilResult({ ...base, parts: [part("L", 30, 40), part("H", null, 10, { served: false })] });
    expect(r.notSat).toEqual(["H"]);
    expect(r.open).toBe(true);
    expect(r.skills.find((s) => s.skill === "H")!.sat).toBe(false);
  });

  it("deferred and missing parts are outside the maximum and listed", () => {
    const r = computeTeilResult({
      purpose: "VERIFICATION",
      level: "B2",
      modules: ["S", "L"],
      states: { L: "SAT", S: "SAT" },
      parts: [
        part("L", 4, 5, { part: "L1" }),
        part("L", 0, 10, { part: "L2", served: false }),
        part("L", 10, 14, { part: "L3" }),
        part("S", null, 10, { part: "S1", deferred: true }),
        part("S", 12, 15, { part: "S2" }),
        part("S", null, 15, { part: "S3", deferred: true }),
      ],
      close: null,
      ended: true,
    });
    const by = Object.fromEntries(r.skills.map((s) => [s.skill, s]));
    expect(by.L.rawMax).toBe(19);
    expect(by.L.raw).toBe(14);
    expect(by.S.rawMax).toBe(15);
    expect(by.S.score).toBe(40);
    expect(r.deferredParts).toEqual(["S1", "S3"]);
    expect(r.missingParts).toEqual(["L2"]);
    expect(r.pending).toBe(false);
    expect(r.recommendation).toBeNull();
    expect(r.focus).toEqual([]);
  });

  it("sums the unmatched short answers for the check P2 fills in", () => {
    const base = scores({ H: 30 });
    const r = computeTeilResult({ ...base, parts: [part("H", 30, 40, { unmatchedShort: 2 }), part("H", 0, 0, { part: "H2", unmatchedShort: 1, served: false })] });
    expect(r.shortCheck).toEqual({ unmatched: 3, decisive: false, checked: false });
  });
});

describe("teilRecommendation", () => {
  const rec = (level: TeilLevel, outcome: "PASS" | "FAIL", share: number, focus: TeilSkill[] = []) => teilRecommendation(level, outcome, share, focus);

  it("passed: the next level's first half; C1: C2", () => {
    expect(rec("B1", "PASS", 0.75)).toBe("B2.1");
    expect(rec("C1", "PASS", 0.9)).toBe("C2");
    expect(rec("A1", "PASS", 0.7)).toBe("A2.1");
  });

  it("not passed: by the total percentage", () => {
    expect(rec("B1", "FAIL", 0.66)).toBe("B1.2");
    expect(rec("B1", "FAIL", 0.59)).toBe("B1.2");
    expect(rec("B1", "FAIL", 0.58)).toBe("B1.1");
    expect(rec("B1", "FAIL", 0.4375)).toBe("B1.1");
    expect(rec("B1", "FAIL", 0.43)).toBe("A2.2");
    expect(rec("A1", "FAIL", 0.4)).toBe("A1.1");
  });

  it("not passed only by a skill minimum: this level's second half with the skill as focus", () => {
    const r = computeTeilResult(five(30, 30, 15, 45, 29.9));
    expect(r.share).toBeCloseTo(0.7495, 4);
    expect(r.outcome).toBe("FAIL");
    expect(r.recommendation).toBe("B1.2");
    expect(r.focus).toEqual(["S"]);
    expect(rec("B1", "FAIL", 0.75, ["S"])).toBe("B1.2");
  });

  it("a verification has no recommendation and no focus", () => {
    const r = computeTeilResult({ ...five(40, 40, 20, 50, 29.9), purpose: "VERIFICATION" });
    expect([r.recommendation, r.focus]).toEqual([null, []]);
  });
});

describe("diagnostics", () => {
  it("feedback by percentage and evidence by units", () => {
    const r = computeTeilResult({
      ...scores({ L: 30 }),
      parts: [part("L", 4, 10, { part: "L1" }), part("L", 7, 8, { part: "L2" }), part("L", 3, 4, { part: "L3" })],
    });
    expect(r.parts.map((p) => [p.part, p.pct, p.feedback, p.evidence])).toEqual([
      ["L1", 40, "PRIORITY", "STRONGER"],
      ["L2", 87.5, "STRONG", "PRELIMINARY"],
      ["L3", 75, "ADEQUATE", "TOO_FEW"],
    ]);
    expect(teilEvidence({ kind: "PRODUCTIVE", units: 1 })).toBe("PRELIMINARY");
    expect([teilFeedback(85), teilFeedback(84.99), teilFeedback(70), teilFeedback(50), teilFeedback(49.9)]).toEqual(["STRONG", "ADEQUATE", "ADEQUATE", "DEVELOP", "PRIORITY"]);
  });

  it("an unserved or deferred part has no percentage", () => {
    const r = computeTeilResult({ ...scores({ S: 10 }), parts: [part("S", 10, 15), part("S", null, 10, { part: "S3", deferred: true })] });
    expect(r.parts.map((p) => p.pct)).toEqual([(10 / 15) * 100, null]);
  });
});

describe("number helpers", () => {
  it("displayScore floors to one decimal", () => {
    expect(displayScore(23.99999999)).toBe(24);
    expect(displayScore(139.96)).toBe(139.9);
    expect(displayScore(145.66666)).toBe(145.6);
    expect(displayScore(0)).toBe(0);
  });

  it("atLeast and teilWeighted", () => {
    expect(atLeast(24 - 1e-12, 24)).toBe(true);
    expect(atLeast(23.99, 24)).toBe(false);
    expect(teilWeighted(9, 15, 40)).toBe(24);
  });
});
