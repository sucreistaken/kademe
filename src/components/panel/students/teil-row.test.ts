import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { filterStudents } from "@/app/(manager)/exam/students/export/filter";
import { managerT } from "@/i18n/manager";
import { defaultCourseRules } from "@/lib/exam/course/catalog";
import type { ComputedResult } from "@/lib/exam/result";
import { freezeTeil } from "@/lib/exam/teil/config";
import { computeTeilResult, type TeilPartInput, type TeilResultInput } from "@/lib/exam/teil/scoring";
import type { TeilSkill } from "@/lib/exam/teil/types";
import { TeilResultCell } from "./teil-cells";
import { examModeLabel, studentTeilOf, teilResultText, teilSearchText, type StudentTeil } from "./teil-row";

const part = (p: string, skill: TeilSkill, points: number | null, max: number, served = true): TeilPartInput => ({
  part: p,
  skill,
  kind: skill === "W" || skill === "S" ? "PRODUCTIVE" : "OBJECTIVE",
  deferred: false,
  served,
  right: points ?? 0,
  wrong: 0,
  blank: 0,
  units: max,
  points,
  max,
  unmatchedShort: 0,
});
const ALL: TeilSkill[] = ["L", "SB", "H", "W", "S"];
/** The plan's F3 example totals (145.67 of 200): one part per module. */
const EXAMPLE = [part("L1", "L", 20, 30), part("SB1", "SB", 18, 24), part("H1", "H", 24, 30), part("W1", "W", 38, 50), part("S1", "S", 34, 50)];
const computed = (over: Partial<TeilResultInput> = {}): ComputedResult => ({
  skills: {},
  overall: null,
  pooled: null,
  status: "AWAITING_REVIEW",
  verification: null,
  teil: computeTeilResult({ purpose: "FINAL", level: "B1", modules: ALL, states: { L: "SAT", SB: "SAT", H: "SAT", W: "SAT", S: "SAT" }, parts: EXAMPLE, close: null, ended: true, ...over }),
});
const config = (level: "B1" | "B2" = "B1", modules: TeilSkill[] = ALL) => ({ teil: freezeTeil("FINAL", level, modules) });

describe("studentTeilOf: what the list shows for a Teil exam", () => {
  it("is null for every exam without a frozen Teil config (old snapshots, course tests, the published template)", () => {
    expect(studentTeilOf({ config: {}, computed: computed(), finalOutcome: null, final: false })).toBeNull();
    expect(studentTeilOf({ config: { course: { key: "B1", form: "A", rules: defaultCourseRules("B1") } } as never, computed: null, finalOutcome: null, final: false })).toBeNull();
    expect(studentTeilOf({ config: { teil: { purpose: "FINAL", level: null, modules: null, parts: null, sittings: null } }, computed: null, finalOutcome: null, final: false })).toBeNull();
  });

  it("names the level and the modules before any result, with the invited modules' maximum", () => {
    expect(studentTeilOf({ config: config("B2", ["H", "L"]), computed: null, finalOutcome: null, final: false })).toEqual({
      purpose: "FINAL",
      level: "B2",
      modules: ["L", "H"],
      total: null,
      max: 80,
      outcome: null,
      band: null,
      open: false,
      final: false,
      skills: {},
      recommendation: null,
    });
  });

  it("shows the engine's outcome, total, band and next course as a draft until the teacher finalizes", () => {
    const row = studentTeilOf({ config: config(), computed: computed(), finalOutcome: null, final: false })!;
    expect(row).toMatchObject({ outcome: "PASS", band: "BESTANDEN", max: 200, final: false, recommendation: "B2.1" });
    // The engine's 145.67 and 26.67, floored to one decimal in the row itself.
    expect(row.total).toBe(145.6);
    expect(row.skills.L).toBe(26.6);
  });

  it("never carries an unrounded score: the total and every module are floored to one decimal", () => {
    const base = computed();
    const odd: ComputedResult = {
      ...base,
      teil: {
        ...base.teil!,
        outcome: "FAIL",
        band: null,
        total: 58.99816417519014,
        skills: base.teil!.skills.map((s) => ({ ...s, score: s.skill === "H" ? 23.98 : s.score === null ? null : s.score + 0.0123456 })),
      },
    };
    const row = studentTeilOf({ config: config(), computed: odd, finalOutcome: null, final: false })!;
    expect(row.total).toBe(58.9);
    expect(row.skills.H).toBe(23.9);
    for (const score of Object.values(row.skills)) expect(Math.round(score! * 10) / 10).toBe(score);
    expect(teilResultText(row, managerT("de"), "de")).toBe("Nicht bestanden 58,9/200");
    expect(teilResultText(row, managerT("en"), "en")).toBe("Not passed 58.9/200");
  });

  it("takes the frozen outcome once final and drops the band when they differ", () => {
    const row = studentTeilOf({ config: config(), computed: computed(), finalOutcome: "FAIL", final: true });
    expect(row).toMatchObject({ outcome: "FAIL", band: null, final: true, recommendation: null });
  });

  it("is open while invited modules were never sat", () => {
    const open = computed({ states: { L: "SAT", SB: "SAT", H: "SAT" }, parts: EXAMPLE.map((p) => (p.skill === "W" || p.skill === "S" ? { ...p, served: false, points: null } : p)) });
    expect(studentTeilOf({ config: config(), computed: open, finalOutcome: null, final: false })).toMatchObject({ open: true, outcome: null });
  });
});

describe("the list's search finds a Teil exam by level and module", () => {
  const rows = [
    { status: "FINAL", name: "Anna Muster", email: "anna@example.com", course: null, teil: studentTeilOf({ config: config("B2", ["L", "H"]), computed: null, finalOutcome: null, final: false }) },
    { status: "FINAL", name: "Ben Probe", email: "ben@example.com", course: null, teil: studentTeilOf({ config: config("B1", ["W", "S"]), computed: null, finalOutcome: null, final: false }) },
    { status: "FINAL", name: "Cem Test", email: "cem@example.com", course: null, teil: null },
  ] as const;

  it("matches the level and the German module names", () => {
    expect(filterStudents(rows, "all", "B2", "de").map((r) => r.name)).toEqual(["Anna Muster"]);
    expect(filterStudents(rows, "all", "hören", "de").map((r) => r.name)).toEqual(["Anna Muster"]);
    expect(filterStudents(rows, "all", "sprechen", "de").map((r) => r.name)).toEqual(["Ben Probe"]);
    expect(filterStudents(rows, "all", "cem@", "de").map((r) => r.name)).toEqual(["Cem Test"]);
  });

  it("adds nothing for an exam that is not a Teil exam", () => {
    expect(teilSearchText(null)).toBe("");
    expect(teilSearchText(rows[0].teil)).toBe("B2 Lesen Hören");
  });
});

describe("TeilResultCell and the Today cell", () => {
  const teil = (over: Partial<StudentTeil> = {}): StudentTeil => ({
    purpose: "FINAL",
    level: "B1",
    modules: ALL,
    total: 145.6667,
    max: 200,
    outcome: "PASS",
    band: "BESTANDEN",
    open: false,
    final: true,
    skills: {},
    recommendation: "B2.1",
    ...over,
  });
  const cell = (over: Partial<StudentTeil> = {}, locale: "de" | "en" | "tr" = "de") => renderToStaticMarkup(createElement(TeilResultCell, { teil: teil(over), t: managerT(locale), locale }));

  it("says Bestanden or Nicht bestanden with the points floored to one decimal", () => {
    expect(cell()).toContain("Bestanden");
    expect(cell()).toContain("145,6/200");
    expect(cell({ outcome: "FAIL", total: 139.96 })).toContain("Nicht bestanden");
    expect(cell({ outcome: "FAIL", total: 139.96 })).toContain("139,9/200");
    expect(cell({ outcome: "FAIL", total: 139.96 })).not.toContain("140,0");
  });

  it("speaks the panel language", () => {
    expect(cell({}, "en")).toContain("Passed");
    expect(cell({}, "en")).toContain("145.6/200");
    expect(cell({}, "tr")).toContain("Geçti");
  });

  it("says open while modules were not sat, and a dash before anything is known", () => {
    expect(cell({ open: true, outcome: null })).toContain("Offen");
    const html = cell({ outcome: null, total: null, final: false });
    expect(html).toContain(">-<");
    expect(html).not.toContain("/200");
  });

  it("is muted before the teacher finalized, and never red", () => {
    const draft = cell({ final: false });
    expect(draft).toContain("text-muted");
    for (const html of [draft, cell({ outcome: "FAIL" })]) expect(html).not.toMatch(/danger|red/);
  });

  it("Today and the CSV read the same in one text", () => {
    expect(teilResultText(teil(), managerT("de"), "de")).toBe("Bestanden 145,6/200");
    expect(teilResultText(teil({ outcome: "FAIL", total: 139.96 }), managerT("de"), "de")).toBe("Nicht bestanden 139,9/200");
    expect(teilResultText(teil({ open: true, outcome: null }), managerT("tr"), "tr")).toBe("Açık");
    expect(teilResultText(teil({ outcome: null, total: null }), managerT("en"), "en")).toBe("");
  });
});

describe("the exam kind under the exam's name", () => {
  it("reads as the Teil exam for a Teil Abschlusstest, never as the course test, in every panel language", () => {
    const final = { purpose: "FINAL" as const };
    expect(examModeLabel("COURSE_TEST", final, managerT("tr"))).toBe("Teil sınavı");
    expect(examModeLabel("COURSE_TEST", final, managerT("en"))).toBe("Teil exam");
    expect(examModeLabel("COURSE_TEST", final, managerT("de"))).toBe("Teil-Prüfung");
  });

  it("keeps the mode's own label for a course test, a level exam and a Teil verification", () => {
    expect(examModeLabel("COURSE_TEST", null, managerT("tr"))).toBe("Kurs sınavı");
    expect(examModeLabel("PLACEMENT", null, managerT("en"))).toBe("Placement");
    expect(examModeLabel("LEVEL_VERIFICATION", { purpose: "VERIFICATION" }, managerT("tr"))).toBe("Seviye doğrulama");
  });
});
