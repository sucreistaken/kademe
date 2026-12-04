import { describe, expect, it } from "vitest";
import { bankCoverage, blueprintConfigSchema, defaultBlueprint } from "./blueprint";
import { courseBlueprint } from "./course/config";
import { blockerErrorCode, finalizeBlockers, finalizeChecklist, waitingSections } from "./finalize-blockers";
import type { ComputedResult, SkillResult } from "./result";
import { computeTeilResult, type TeilPartInput, type TeilResult, type TeilResultInput } from "./teil/scoring";
import type { TeilSkill } from "./teil/types";

const skill = (over: Partial<SkillResult>): SkillResult => ({ level: "B1", decider: "ENGINE", pending: false, insufficient: false, ...over });
const computed = (skills: ComputedResult["skills"], over: Partial<ComputedResult> = {}): ComputedResult => ({
  skills,
  overall: "B1",
  pooled: null,
  status: "READY",
  verification: null,
  ...over,
});

describe("finalizeBlockers", () => {
  it("is empty for a result every skill of which is decided", () => {
    expect(finalizeBlockers(computed({ READING: skill({}), WRITING: skill({ decider: "TEACHER" }) }))).toEqual([]);
  });
  it("blocks while the student is still in the exam", () => {
    expect(finalizeBlockers(computed({}), false)).toEqual([{ code: "RUNNING" }]);
  });
  it("blocks with no computed result", () => {
    expect(finalizeBlockers(null)).toEqual([{ code: "NO_RESULT" }]);
  });
  it("lists every skill that still carries an AI level, not only the first", () => {
    const c = computed({ WRITING: skill({ decider: "AI" }), SPEAKING: skill({ decider: "AI" }) }, { status: "AWAITING_REVIEW" });
    expect(finalizeBlockers(c)).toEqual([{ code: "UNDECIDED", sections: ["WRITING", "SPEAKING"] }]);
  });
  it("blocks on a pending grading, and reports the AI skills next to it", () => {
    const c = computed({ WRITING: skill({ level: null, decider: null, pending: true }), SPEAKING: skill({ decider: "AI" }) }, { status: "AWAITING_GRADING", overall: null });
    expect(finalizeBlockers(c)).toEqual([{ code: "GRADING" }, { code: "UNDECIDED", sections: ["SPEAKING"] }]);
  });
  it("blocks when every skill is decided but no overall level exists", () => {
    expect(finalizeBlockers(computed({ READING: skill({}) }, { overall: null }))).toEqual([{ code: "NO_OVERALL" }]);
  });
  it("maps the first blocker to the redirect code", () => {
    expect(blockerErrorCode({ code: "RUNNING" })).toBe("running");
    expect(blockerErrorCode({ code: "GRADING" })).toBe("NOT_READY");
    expect(blockerErrorCode({ code: "NO_OVERALL" })).toBe("NOT_READY");
    expect(blockerErrorCode({ code: "UNDECIDED", sections: ["WRITING"] })).toBe("UNDECIDED");
  });
});

describe("finalizeChecklist", () => {
  const submitted = new Set(["READING", "WRITING", "SPEAKING"]);
  it("marks objective sections done and points a writing section at its first open task", () => {
    const c = computed({ READING: skill({}), WRITING: skill({ decider: "AI" }), SPEAKING: skill({ decider: "TEACHER" }) }, { status: "AWAITING_REVIEW" });
    const r = finalizeChecklist({
      sections: ["READING", "WRITING", "SPEAKING"],
      computed: c,
      submitted,
      tasks: { WRITING: [{ id: "w1", status: "CONFIRMED", decided: true }, { id: "w2", status: "AI_PROPOSED", decided: false }], SPEAKING: [{ id: "s1", status: "CONFIRMED", decided: true }] },
    });
    expect(r.rows.map((x) => [x.section, x.kind, x.state])).toEqual([["READING", "AUTO", "done"], ["WRITING", "TEACHER", "todo"], ["SPEAKING", "TEACHER", "done"]]);
    expect(r.rows[1]).toMatchObject({ open: 1, total: 2, firstOpenResponseId: "w2" });
    expect([r.done, r.total]).toEqual([2, 3]);
  });
  it("lets the teacher act while every open task is still PENDING, and counts the pending ones", () => {
    const c = computed({ WRITING: skill({ level: null, decider: null, pending: true }) }, { status: "AWAITING_GRADING", overall: null });
    const r = finalizeChecklist({ sections: ["WRITING"], computed: c, submitted: new Set(["WRITING"]), tasks: { WRITING: [{ id: "w1", status: "PENDING", decided: false }, { id: "w2", status: "AI_PROPOSED", decided: false }] } });
    expect(r.rows[0]).toMatchObject({ state: "todo", open: 2, aiPending: 1, firstOpenResponseId: "w2" });
    const only = finalizeChecklist({ sections: ["WRITING"], computed: c, submitted: new Set(["WRITING"]), tasks: { WRITING: [{ id: "w1", status: "PENDING", decided: false }] } });
    expect(only.rows[0]).toMatchObject({ state: "todo", open: 1, aiPending: 1, firstOpenResponseId: "w1" });
  });
  it("keeps aiPending only when there is no task to grade yet", () => {
    const c = computed({ WRITING: skill({ level: null, decider: null, pending: true }) }, { status: "AWAITING_GRADING", overall: null });
    const r = finalizeChecklist({ sections: ["WRITING"], computed: c, submitted: new Set(["WRITING"]), tasks: { WRITING: [] } });
    expect(r.rows[0].state).toBe("aiPending");
  });
  it("lists every section waiting for the teacher, and not a running one", () => {
    const c = computed({ WRITING: skill({ level: null, decider: null, pending: true }), SPEAKING: skill({ decider: "AI" }) }, { status: "AWAITING_GRADING", overall: null });
    const r = finalizeChecklist({
      sections: ["WRITING", "SPEAKING", "READING"],
      computed: c,
      submitted: new Set(["WRITING", "SPEAKING"]),
      tasks: { WRITING: [{ id: "w1", status: "PENDING", decided: false }], SPEAKING: [{ id: "s1", status: "AI_PROPOSED", decided: false }, { id: "s2", status: "AI_PROPOSED", decided: false }] },
    });
    expect(waitingSections(r.rows)).toEqual([{ section: "WRITING", open: 1 }, { section: "SPEAKING", open: 2 }]);
    const running = finalizeChecklist({ sections: ["SPEAKING"], computed: c, submitted: new Set(), tasks: { SPEAKING: [{ id: "s1", status: "PENDING", decided: false }] } });
    expect(running.rows[0].state).toBe("running");
    expect(waitingSections(running.rows)).toEqual([]);
  });
  it("counts a section that was not handed in as running", () => {
    const r = finalizeChecklist({ sections: ["READING", "SPEAKING"], computed: null, submitted: new Set(), tasks: {} });
    expect(r.rows.map((x) => x.state)).toEqual(["running", "running"]);
    expect(r.done).toBe(0);
  });
});

describe("a course test result", () => {
  const section = (points: number | null, max: number) => ({ points, max, pending: points === null });
  const courseResult = (over: Partial<NonNullable<ComputedResult["course"]>> = {}): NonNullable<ComputedResult["course"]> => ({
    key: "B1",
    form: "A",
    sections: { READING: section(8, 10), WRITING: section(7, 9), SPEAKING: section(14, 20) },
    total: 29,
    max: 39,
    pct: 74.4,
    outcome: "PASS",
    reasons: [],
    recommendation: "B2.1",
    focus: null,
    ...over,
  });
  /** No CEFR level, no overall: only who stands behind the writing and speaking points. */
  const levelless = (over: Partial<SkillResult>): SkillResult => skill({ level: null, ...over });
  const course = (skills: ComputedResult["skills"], over: Partial<ComputedResult> = {}): ComputedResult =>
    computed(skills, { overall: null, course: courseResult(), ...over });

  it("lists the writing and speaking sections whose points are only the AI's, without any level", () => {
    const c = course({ WRITING: levelless({ decider: "AI" }), SPEAKING: levelless({ decider: "TEACHER" }) }, { status: "AWAITING_REVIEW" });
    expect(finalizeBlockers(c)).toEqual([{ code: "UNDECIDED", sections: ["WRITING"] }]);
  });
  it("blocks on a task that has no points yet", () => {
    const c = course(
      { WRITING: levelless({ decider: null, pending: true }), SPEAKING: levelless({ decider: "AI" }) },
      { status: "AWAITING_GRADING", course: courseResult({ total: null, outcome: null, recommendation: null }) },
    );
    expect(finalizeBlockers(c)).toEqual([{ code: "GRADING" }, { code: "UNDECIDED", sections: ["SPEAKING"] }]);
  });
  it("may be finalized once every task is decided, though a course test has no overall level", () => {
    expect(finalizeBlockers(course({ WRITING: levelless({ decider: "TEACHER" }), SPEAKING: levelless({ decider: "TEACHER" }) }))).toEqual([]);
  });
  it("has nothing to freeze without a verdict", () => {
    const c = course({ WRITING: levelless({ decider: "TEACHER" }) }, { course: courseResult({ outcome: null }) });
    expect(finalizeBlockers(c)).toEqual([{ code: "NO_OVERALL" }]);
  });
  it("is done in the checklist when it has points (objective) or all its tasks are decided (writing, speaking), with no level anywhere", () => {
    const c = course({ WRITING: levelless({ decider: "TEACHER" }), SPEAKING: levelless({ decider: "AI" }) }, { status: "AWAITING_REVIEW" });
    const r = finalizeChecklist({
      sections: ["READING", "LISTENING", "WRITING", "SPEAKING"],
      computed: c,
      submitted: new Set(["READING", "LISTENING", "WRITING", "SPEAKING"]),
      tasks: { WRITING: [{ id: "w1", status: "CONFIRMED", decided: true }], SPEAKING: [{ id: "s1", status: "CONFIRMED", decided: true }, { id: "s2", status: "AI_PROPOSED", decided: false }] },
    });
    // LISTENING has no entry in the course result: nothing scored it, so it is still running.
    expect(r.rows.map((x) => [x.section, x.state])).toEqual([["READING", "done"], ["LISTENING", "running"], ["WRITING", "done"], ["SPEAKING", "todo"]]);
    expect(r.rows[3]).toMatchObject({ open: 1, total: 2, firstOpenResponseId: "s2" });
  });
});

describe("a Teil result", () => {
  const objective = (skill: TeilSkill, points: number | null, max: number): TeilPartInput => ({
    part: `${skill}1`,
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
  });
  const teilInput = (over: Partial<TeilResultInput> = {}): TeilResultInput => ({
    purpose: "VERIFICATION",
    level: "B2",
    modules: ["L", "H", "W"],
    states: { L: "SAT", H: "SAT", W: "SAT" },
    parts: [objective("L", 30, 40), objective("H", 30, 40), objective("W", 40, 50)],
    close: null,
    ended: true,
    ...over,
  });
  /** Writing and speaking carry decider and pending as P2 fills them; no levels. */
  const teilComputed = (teil: TeilResult, skills: ComputedResult["skills"] = { WRITING: skill({ level: null, decider: "TEACHER" }) }): ComputedResult =>
    computed(skills, { overall: null, teil });

  it("decided, with an outcome: nothing blocks", () => {
    const teil = computeTeilResult(teilInput());
    expect(teil.outcome).toBe("PASS");
    expect(finalizeBlockers(teilComputed(teil))).toEqual([]);
  });

  it("open: invited modules never sat block until the teacher closes the result", () => {
    const open = computeTeilResult(teilInput({ states: { L: "SAT", H: "SAT", W: "NOT_SAT" }, parts: [objective("L", 30, 40), objective("H", 30, 40)] }));
    expect(finalizeBlockers(teilComputed(open, {}))).toEqual([{ code: "OPEN_MODULES", skills: ["W"] }]);
    expect(blockerErrorCode({ code: "OPEN_MODULES", skills: ["W"] })).toBe("NOT_READY");
  });

  it("closed as partial, with an outcome: nothing blocks", () => {
    const partial = computeTeilResult(teilInput({ states: { L: "SAT", H: "SAT", W: "NOT_SAT" }, parts: [objective("L", 30, 40), objective("H", 30, 40)], close: "PARTIAL" }));
    expect(partial.outcome).toBe("PASS");
    expect(finalizeBlockers(teilComputed(partial, {}))).toEqual([]);
  });

  it("decisive short answers block until checked", () => {
    const teil = computeTeilResult(teilInput());
    const decisive = { ...teil, shortCheck: { unmatched: 2, decisive: true, checked: false } };
    expect(finalizeBlockers(teilComputed(decisive))).toEqual([{ code: "SHORT_CHECK", count: 2 }]);
    expect(blockerErrorCode({ code: "SHORT_CHECK", count: 2 })).toBe("NOT_READY");
    expect(finalizeBlockers(teilComputed({ ...decisive, shortCheck: { ...decisive.shortCheck, checked: true } }))).toEqual([]);
    expect(finalizeBlockers(teilComputed({ ...decisive, shortCheck: { ...decisive.shortCheck, decisive: false } }))).toEqual([]);
  });

  it("AI-proposed writing is undecided; pending writing waits for grading", () => {
    const teil = computeTeilResult(teilInput());
    expect(finalizeBlockers(teilComputed(teil, { WRITING: skill({ level: null, decider: "AI" }) }))).toEqual([{ code: "UNDECIDED", sections: ["WRITING"] }]);
    const pending = computeTeilResult(teilInput({ parts: [objective("L", 30, 40), objective("H", 30, 40), objective("W", null, 50)] }));
    expect(finalizeBlockers(teilComputed(pending, { WRITING: skill({ level: null, decider: null, pending: true }) }))).toEqual([{ code: "GRADING" }]);
  });

  it("no outcome without another reason: NO_OVERALL", () => {
    const teil = { ...computeTeilResult(teilInput()), outcome: null };
    expect(finalizeBlockers(teilComputed(teil))).toEqual([{ code: "NO_OVERALL" }]);
  });

  it("checklist: an objective module is done once its skill has raw points; writing once the teacher decided", () => {
    const teil = computeTeilResult(teilInput({ modules: ["L", "H", "W"], states: { L: "SAT", H: "RUNNING", W: "SAT" }, ended: false }));
    const r = finalizeChecklist({
      sections: ["READING", "LISTENING", "WRITING"],
      computed: teilComputed(teil),
      submitted: new Set(["READING", "WRITING"]),
      tasks: { WRITING: [{ id: "w1", status: "CONFIRMED", decided: true }] },
    });
    expect(r.rows.map((x) => [x.section, x.state])).toEqual([["READING", "done"], ["LISTENING", "running"], ["WRITING", "done"]]);
  });

  it("writing sat without a task to grade (the A1 form alone, its task's set retired): scored, nothing for the teacher", () => {
    // P2 gives such a module no `skills.WRITING` entry; its Teil skill carries the form's points.
    const form: TeilPartInput = { ...objective("W", 8, 10), kind: "OBJECTIVE" };
    const teil = computeTeilResult(teilInput({ level: "A1", parts: [objective("L", 30, 40), objective("H", 30, 40), form] }));
    expect(teil.skills.find((s) => s.skill === "W")).toMatchObject({ raw: 8, pending: false });
    const c = teilComputed(teil, {});
    expect(finalizeBlockers(c)).toEqual([]);
    const r = finalizeChecklist({ sections: ["READING", "LISTENING", "WRITING"], computed: c, submitted: new Set(["READING", "LISTENING", "WRITING"]), tasks: { WRITING: [] } });
    expect(r.rows[2]).toMatchObject({ section: "WRITING", kind: "AUTO", state: "done", open: 0, aiPending: 0, firstOpenResponseId: null });
    expect(r.done).toBe(3);
    // Not handed in yet: still running, never "waiting for the AI".
    const running = finalizeChecklist({ sections: ["WRITING"], computed: c, submitted: new Set(), tasks: {} });
    expect(running.rows[0].state).toBe("running");
  });

  it("a writing task still without its grading row keeps the row waiting for the AI (pending skill)", () => {
    const teil = computeTeilResult(teilInput({ parts: [objective("L", 30, 40), objective("H", 30, 40), objective("W", null, 50)] }));
    const r = finalizeChecklist({
      sections: ["WRITING"],
      computed: teilComputed(teil, { WRITING: skill({ level: null, decider: null, pending: true }) }),
      submitted: new Set(["WRITING"]),
      tasks: { WRITING: [] },
    });
    expect(r.rows[0]).toMatchObject({ kind: "TEACHER", state: "aiPending" });
  });

  it("a section config with five tasks parses (C1 Sprechen)", () => {
    const cfg = defaultBlueprint("LEVEL_VERIFICATION");
    cfg.sections = cfg.sections.map((s) => (s.section === "SPEAKING" ? { ...s, tasks: 5 } : s));
    expect(blueprintConfigSchema.safeParse(cfg).success).toBe(true);
    cfg.sections = cfg.sections.map((s) => (s.section === "SPEAKING" ? { ...s, tasks: 6 } : s));
    expect(blueprintConfigSchema.safeParse(cfg).success).toBe(false);
  });

  it("bankCoverage leaves a Teil exam to its own stock check", () => {
    const cfg = { ...courseBlueprint("B1"), teil: { purpose: "FINAL" as const, level: null, modules: null, parts: null, sittings: null } };
    expect(bankCoverage([], cfg, "COURSE_TEST", null)).toEqual({ ok: true, rows: [] });
    expect(bankCoverage([], courseBlueprint("B1"), "COURSE_TEST", null).ok).toBe(false);
  });
});
