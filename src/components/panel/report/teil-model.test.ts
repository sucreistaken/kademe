import { describe, expect, it } from "vitest";
import { teilCloseEntry } from "@/lib/exam/teil/overrides";
import { computeTeilResult, type TeilPartInput, type TeilResultInput } from "@/lib/exam/teil/scoring";
import type { TeilSkill } from "@/lib/exam/teil/types";
import { verificationCode } from "./model";
import { buildTeilReport, teilNumber, teilRaw, type TeilReportInput } from "./teil-model";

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

/** The F3 blueprint example (B1): raw L 20/30, H 24/30, SB 18/24, W 38/50, S 34/50 -> total 145.6667. */
const example = (over: Partial<TeilResultInput> = {}): TeilResultInput => ({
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

const source = (over: Partial<TeilReportInput> = {}): TeilReportInput => ({
  status: "FINAL",
  schoolName: "Sprachschule Muster",
  studentName: "Ada Lovelace",
  examDate: new Date("2026-12-01T09:00:00Z"),
  teacherName: "Frau Beispiel",
  finalizedAt: new Date("2026-12-02T09:00:00Z"),
  attemptId: "7f0c2c1e-1111-4222-8333-444455556666",
  teil: computeTeilResult(example()),
  finalOutcome: "PASS",
  ...over,
});

const SECRET = "test-secret";

describe("number formatting", () => {
  it("floors to one decimal and writes a decimal comma", () => {
    expect(teilNumber(145.6667)).toBe("145,6");
    expect(teilNumber(32)).toBe("32,0");
    expect(teilNumber(139.96)).toBe("139,9");
    expect(teilRaw(20)).toBe("20");
    expect(teilRaw(22.5)).toBe("22,5");
  });
});

describe("buildTeilReport", () => {
  it("prints the F3 example: module rows, total 145,6 of 200, Bestanden, B2.1", () => {
    const built = buildTeilReport(source(), SECRET);
    if (!built.ok) throw new Error("expected a model");
    const m = built.model;
    expect(m.total).toEqual({ points: "145,6", max: "200", pct: "72,8" });
    expect(m.skills.map((s) => [s.skill, s.name, s.raw, s.rawMax, s.points, s.weight, s.minimum, s.reached])).toEqual([
      ["L", "Lesen", "20", "30", "26,6", "40", "24", true],
      ["SB", "Sprachbausteine", "18", "24", "15,0", "20", "10", true],
      ["H", "Hören", "24", "30", "32,0", "40", "24", true],
      ["W", "Schreiben", "38", "50", "38,0", "50", "30", true],
      ["S", "Sprechen", "34", "50", "34,0", "50", "30", true],
    ]);
    expect(m.evaluation.outcome).toBe("PASS");
    expect(m.evaluation.band).toBe("BESTANDEN");
    expect(m.evaluation.recommendation).toBe("B2.1");
    expect(m.evaluation.reasons).toEqual([]);
    expect(m.header.modules).toEqual(["Lesen", "Sprachbausteine", "Hören", "Schreiben", "Sprechen"]);
    expect(m.header.level).toBe("B1");
    expect(m.verificationCode).toBe(verificationCode("7f0c2c1e-1111-4222-8333-444455556666", SECRET));
  });

  it("lists part diagnostics with German focus labels and the omitted dialogue part", () => {
    const built = buildTeilReport(source(), SECRET);
    if (!built.ok) throw new Error("expected a model");
    const l2 = built.model.parts.find((p) => p.part === "L2")!;
    expect(l2.label).toBe("Lesen 2");
    expect(l2.focus).toBe("Mehrere Bedingungen abwägen");
    expect(l2.tasks).toBe("3 / 10");
    expect(l2.pct).toBe("30,0");
    expect(l2.feedback).toBe("PRIORITY");
    expect(built.model.parts.some((p) => p.part === "S3")).toBe(false);
    expect(built.model.omittedParts).toEqual(["Sprechen 3"]);
  });

  it("shows 139.96 as 139,9 and not passed, with the reason", () => {
    const teil = computeTeilResult(
      example({
        parts: [part("L", "L1", 28, 40), part("H", "H1", 28, 40), part("SB", "SB1", 14, 20), part("W", "W1", 34.96, 50), part("S", "S2", 35, 50)],
      }),
    );
    const built = buildTeilReport(source({ teil, finalOutcome: "FAIL" }), SECRET);
    if (!built.ok) throw new Error("expected a model");
    expect(built.model.total.points).toBe("139,9");
    expect(built.model.evaluation.outcome).toBe("FAIL");
    expect(built.model.evaluation.band).toBeNull();
    expect(built.model.evaluation.reasons).toEqual([{ code: "BELOW_TOTAL" }]);
  });

  it("a frozen outcome that differs from the computed one drops band, recommendation and reasons", () => {
    const built = buildTeilReport(source({ finalOutcome: "FAIL" }), SECRET);
    if (!built.ok) throw new Error("expected a model");
    expect(built.model.evaluation.outcome).toBe("FAIL");
    expect(built.model.evaluation.band).toBeNull();
    expect(built.model.evaluation.recommendation).toBeNull();
    expect(built.model.evaluation.focus).toEqual([]);
  });

  it("a verification exam prints no recommendation", () => {
    const built = buildTeilReport(source({ teil: computeTeilResult(example({ purpose: "VERIFICATION" })) }), SECRET);
    if (!built.ok) throw new Error("expected a model");
    expect(built.model.evaluation.recommendation).toBeNull();
  });

  it("a result closed as partial names the modules that count and the teacher's reason", () => {
    const teil = computeTeilResult(
      example({
        states: { L: "SAT", H: "SAT", SB: "SAT", W: "NOT_SAT", S: "NOT_SAT" },
        parts: [part("L", "L1", 28, 30), part("SB", "SB1", 16, 20), part("H", "H1", 28, 30), part("W", "W1", null, 50, { served: false }), part("S", "S2", null, 50, { served: false })],
        close: "PARTIAL",
      }),
    );
    const built = buildTeilReport(
      source({ teil, finalOutcome: teil.outcome, skillOverrides: { TEIL_CLOSE: teilCloseEntry({ as: "PARTIAL", reason: "Student left", userId: "u1" }) } }),
      SECRET,
    );
    if (!built.ok) throw new Error("expected a model");
    expect(built.model.evaluation.partialModules).toEqual(["Lesen", "Sprachbausteine", "Hören"]);
    expect(built.model.evaluation.closed).toEqual({ as: "PARTIAL", reason: "Student left" });
    expect(built.model.skills.find((s) => s.skill === "W")).toMatchObject({ sat: false, raw: null, points: null, reached: null });
    expect(built.model.total.max).toBe("100");
  });

  it("is not available unless the result is FINAL and decided", () => {
    for (const status of ["IN_PROGRESS", "AWAITING_GRADING", "READY", undefined, null]) expect(buildTeilReport(source({ status }), SECRET)).toEqual({ ok: false });
    expect(buildTeilReport(source({ teil: null }), SECRET)).toEqual({ ok: false });
    expect(buildTeilReport(source({ teil: undefined }), SECRET)).toEqual({ ok: false });
    // Pending (a productive part waits for its bands) and open (a module never sat, not closed) have no sheet.
    const pending = computeTeilResult(example({ parts: [part("L", "L1", 28, 30), part("H", "H1", 28, 30), part("SB", "SB1", 14, 20), part("W", "W1", null, 50), part("S", "S2", 35, 50)] }));
    expect(buildTeilReport(source({ teil: pending, finalOutcome: null }), SECRET)).toEqual({ ok: false });
    const open = computeTeilResult(example({ states: { L: "SAT", H: "SAT", SB: "SAT", W: "NOT_SAT", S: "NOT_SAT" } }));
    expect(buildTeilReport(source({ teil: open, finalOutcome: null }), SECRET)).toEqual({ ok: false });
  });
});
