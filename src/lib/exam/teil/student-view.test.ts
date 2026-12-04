import { describe, expect, it } from "vitest";
import { candidateSafe, INTERNAL_FIELDS } from "@/lib/candidate-safe";
import { computeTeilResult, type TeilPartInput, type TeilResultInput } from "./scoring";
import { studentTeilResult } from "./student-view";
import type { TeilSkill } from "./types";

const part = (skill: TeilSkill, id: string, points: number | null, max: number, over: Partial<TeilPartInput> = {}): TeilPartInput => ({
  part: id,
  skill,
  kind: skill === "W" || skill === "S" ? "PRODUCTIVE" : "OBJECTIVE",
  deferred: false,
  served: true,
  right: points ?? 0,
  wrong: 0,
  blank: 0,
  units: max,
  points,
  max,
  unmatchedShort: 0,
  ...over,
});

/** B1 blueprint example with a weak L2 (3 of 10, PRIORITY), S2 at 68 % (DEVELOP) and a deferred S3. */
const input = (over: Partial<TeilResultInput> = {}): TeilResultInput => ({
  purpose: "FINAL",
  level: "B1",
  modules: ["L", "H", "SB", "W", "S"],
  states: { L: "SAT", H: "SAT", SB: "SAT", W: "SAT", S: "SAT" },
  parts: [
    part("L", "L1", 17, 20),
    part("L", "L2", 3, 10),
    part("H", "H1", 24, 30),
    part("SB", "SB1", 18, 24),
    part("W", "W1", 38, 50),
    part("S", "S2", 34, 50),
    part("S", "S3", null, 15, { deferred: true }),
  ],
  close: null,
  ended: true,
  ...over,
});

describe("studentTeilResult", () => {
  it("FULL: outcome, band, skill points floored, total, next course, weak and omitted parts", () => {
    const teil = computeTeilResult(input());
    const r = studentTeilResult(teil, null, "FULL")!;
    expect(r.outcome).toBe("PASS");
    expect(r.band).toBe("BESTANDEN");
    expect(r.partial).toBe(false);
    expect(r.skills).toEqual([
      { skill: "L", points: 26.6, max: 40, minimum: 24, reached: true },
      { skill: "SB", points: 15, max: 20, minimum: 10, reached: true },
      { skill: "H", points: 32, max: 40, minimum: 24, reached: true },
      { skill: "W", points: 38, max: 50, minimum: 30, reached: true },
      { skill: "S", points: 34, max: 50, minimum: 30, reached: true },
    ]);
    expect(r.total).toBe(145.6);
    expect(r.max).toBe(200);
    expect(r.recommendation).toBe("B2.1");
    expect(r.weakParts).toEqual(["L2", "S2"]);
    expect(r.omittedParts).toEqual(["S3"]);
  });

  it("OVERALL: the decision and the total, no skill rows and no part diagnostics", () => {
    const r = studentTeilResult(computeTeilResult(input()), "PASS", "OVERALL")!;
    expect(r.skills).toEqual([]);
    expect(r.weakParts).toEqual([]);
    expect(r.total).toBe(145.6);
    expect(r.outcome).toBe("PASS");
  });

  it("NONE, pending, open or no result: nothing", () => {
    expect(studentTeilResult(computeTeilResult(input()), "PASS", "NONE")).toBeNull();
    expect(studentTeilResult(null, "PASS", "FULL")).toBeNull();
    const pending = input();
    pending.parts[4] = part("W", "W1", null, 50);
    expect(studentTeilResult(computeTeilResult(pending), null, "FULL")).toBeNull();
    const open = computeTeilResult(input({ states: { L: "SAT", H: "SAT", SB: "SAT", W: "NOT_SAT", S: "NOT_SAT" } }));
    expect(open.open).toBe(true);
    expect(studentTeilResult(open, null, "FULL")).toBeNull();
  });

  it("the final outcome wins; band, next course and focus are dropped when it differs", () => {
    const r = studentTeilResult(computeTeilResult(input()), "FAIL", "FULL")!;
    expect(r.outcome).toBe("FAIL");
    expect([r.band, r.recommendation, r.focus]).toEqual([null, null, []]);
  });

  it("a result closed as partial says so and counts only the sat modules", () => {
    const teil = computeTeilResult(input({ states: { L: "SAT", H: "SAT", SB: "SAT", W: "NOT_SAT", S: "NOT_SAT" }, close: "PARTIAL" }));
    const r = studentTeilResult(teil, "PASS", "FULL")!;
    expect(r.partial).toBe(true);
    expect(r.max).toBe(100);
    expect(r.skills.map((s) => s.skill)).toEqual(["L", "SB", "H"]);
  });

  it("no key of a FULL result is an internal field, so candidateSafe keeps every one", () => {
    const r = studentTeilResult(computeTeilResult(input()), "PASS", "FULL")!;
    const keys = new Set<string>();
    const walk = (v: unknown) => {
      if (Array.isArray(v)) v.forEach(walk);
      else if (v && typeof v === "object") for (const [k, inner] of Object.entries(v)) {
        keys.add(k);
        walk(inner);
      }
    };
    walk(r);
    for (const field of INTERNAL_FIELDS) expect(keys.has(field), field).toBe(false);
    expect(candidateSafe(r)).toEqual(r);
  });
});
