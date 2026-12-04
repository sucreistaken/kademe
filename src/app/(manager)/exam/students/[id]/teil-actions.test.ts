import { beforeEach, describe, expect, it, vi } from "vitest";
import { assessmentLinks, auditLogs, examResultRevisions, examResults, responseGradingRevisions, responseGradings } from "@/db/schema";
import { finalizeBlockers } from "@/lib/exam/finalize-blockers";
import type { ComputedResult } from "@/lib/exam/result";
import { freezeTeil } from "@/lib/exam/teil/config";
import { TEIL_CLOSE_KEY, TEIL_SHORT_CHECKED_KEY, teilCloseOf, teilShortsCheckedOf } from "@/lib/exam/teil/overrides";
import type { TeilRubricProposal } from "@/lib/exam/teil/rubric";
import { computeTeilResult, type TeilPartInput, type TeilResultInput } from "@/lib/exam/teil/scoring";

/**
 * The Teil result actions against the recording fake database (src/server/create/test-fake-db.ts): every awaited
 * query takes the next queued result, every chained call is recorded, so a test pins which rows are read and which
 * values are written.
 */
const fake = vi.hoisted(() => ({ results: [] as unknown[], calls: [] as Array<[string, unknown[]]> }));
const spy = vi.hoisted(() => ({ recompute: [] as unknown[], finish: [] as unknown[] }));
vi.mock("@/db", async () => ({ db: (await import("@/server/create/test-fake-db")).proxyDb(fake) }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`);
  },
}));
vi.mock("@/server/session", () => ({ requireUser: async () => ({ id: "u1", orgId: "o1", email: "m@x", name: "M", role: "MANAGER" }) }));
vi.mock("@/lib/exam-results", () => ({ recomputeResult: async (id: string) => void spy.recompute.push(id) }));
vi.mock("@/lib/exam-flow", () => ({ finishAttempt: async (id: string) => void spy.finish.push(id) }));

import { closeTeilResult, confirmTeilGrading, endTeilSitting, markTeilShortsChecked, setTeilGradingBands } from "./teil-actions";

const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [k, v] of Object.entries(fields)) data.append(k, v);
  return data;
};

/** The update / insert chains in call order, each with its table and the values it wrote. */
function writes(): Array<{ kind: "update" | "insert"; table: unknown; values: Record<string, unknown> }> {
  const out: Array<{ kind: "update" | "insert"; table: unknown; values: Record<string, unknown> }> = [];
  for (const [op, args] of fake.calls) {
    if (op === "update" || op === "insert") out.push({ kind: op, table: args[0], values: {} });
    if ((op === "set" || op === "values") && out.length) out[out.length - 1].values = args[0] as Record<string, unknown>;
  }
  return out;
}
const written = (table: unknown) => writes().filter((w) => w.table === table);

const run = async (action: (f: FormData) => Promise<void>, fields: Record<string, string>) => {
  try {
    await action(form(fields));
  } catch (e) {
    return (e as Error).message;
  }
  return "no redirect";
};

const B1 = freezeTeil("FINAL", "B1", ["L", "SB", "H", "W", "S"]);
const ended = new Date("2026-12-04T11:00:00Z");

const speakingProposal = (intelligibility: number | null = null): TeilRubricProposal => ({
  kind: "TEIL_RUBRIC",
  scoring: "S_MONOLOGUE",
  criteria: [
    { id: "task_content", band: 3, rationale: "a" },
    { id: "coherence_fluency", band: 2, rationale: "b" },
    { id: "lexis", band: 4, rationale: "c" },
    { id: "grammar", band: 1, rationale: "d" },
    { id: "intelligibility", band: intelligibility, rationale: "e" },
  ],
  advice: "Mehr Konnektoren.",
});

const gradingRow = (over: Record<string, unknown> = {}) => ({
  grading: { id: "g1", status: "AI_PROPOSED", teilProposal: speakingProposal(), teilBands: null },
  snapshot: { teil: { part: "S2" } },
  section: "SPEAKING",
  attemptId: "t1",
  assessmentId: "a1",
  config: { teil: B1 },
  completedAt: ended,
  terminatedAt: null,
  resultStatus: "AWAITING_REVIEW",
  ...over,
});

const ALL_BANDS = { "band.task_content": "3", "band.coherence_fluency": "2", "band.lexis": "4", "band.grammar": "1", "band.intelligibility": "2" };

beforeEach(() => {
  fake.results = [];
  fake.calls = [];
  spy.recompute = [];
  spy.finish = [];
});

describe("confirmTeilGrading", () => {
  it("is refused while intelligibility has no band, and writes nothing", async () => {
    fake.results = [[gradingRow()]];
    expect(await run(confirmTeilGrading, { gradingId: "g1", tab: "SPEAKING" })).toBe("REDIRECT /exam/students/a1?tab=SPEAKING&error=open");
    expect(writes()).toEqual([]);
    expect(spy.recompute).toEqual([]);
  });

  it("confirms with the teacher's intelligibility band: CONFIRMED, bands stored, revision, audit, recompute", async () => {
    fake.results = [[gradingRow()]];
    expect(await run(confirmTeilGrading, { gradingId: "g1", tab: "SPEAKING", "band.intelligibility": "2" })).toBe("REDIRECT /exam/students/a1?tab=SPEAKING");
    const [update] = written(responseGradings);
    expect(update.values).toMatchObject({ status: "CONFIRMED", decider: "TEACHER", decidedBy: "u1", reason: null, teilBands: { bands: { task_content: 3, coherence_fluency: 2, lexis: 4, grammar: 1, intelligibility: 2 } } });
    const [revision] = written(responseGradingRevisions);
    // B1 S2: 3/4 x 6 + 2/4 x 5 + 4/4 x 3 + 1/4 x 3 + 2/4 x 3 = 4.5 + 2.5 + 3 + 0.75 + 1.5
    expect(revision.values).toMatchObject({ gradingId: "g1", after: { status: "CONFIRMED", points: 12.25 }, changedBy: "u1" });
    expect(String(revision.values.reason)).toContain("intelligibility");
    expect(written(auditLogs)[0].values).toMatchObject({ action: "grading.teil_confirm", subjectId: "g1" });
    expect(spy.recompute).toEqual(["t1"]);
  });

  it("calls a moved AI band a change", async () => {
    fake.results = [[gradingRow()]];
    expect(await run(confirmTeilGrading, { gradingId: "g1", tab: "SPEAKING", "band.intelligibility": "2", "band.lexis": "3" })).toContain("error=changed");
    expect(writes()).toEqual([]);
  });

  it("leaves a final result, a running exam and a non-Teil invitation alone", async () => {
    for (const over of [{ resultStatus: "FINAL" }, { completedAt: null }, { config: { teil: undefined } }]) {
      fake.results = [[gradingRow(over)]];
      expect(await run(confirmTeilGrading, { gradingId: "g1", tab: "SPEAKING", "band.intelligibility": "2" })).toBe("REDIRECT /exam/students/a1?tab=SPEAKING");
    }
    expect(writes()).toEqual([]);
  });

  it("an unknown grading goes back to the list", async () => {
    fake.results = [[]];
    expect(await run(confirmTeilGrading, { gradingId: "nope" })).toBe("REDIRECT /exam/students");
  });
});

describe("setTeilGradingBands", () => {
  it("refuses band 5 and writes nothing", async () => {
    fake.results = [[gradingRow()]];
    expect(await run(setTeilGradingBands, { gradingId: "g1", tab: "SPEAKING", ...ALL_BANDS, "band.lexis": "5", reason: "zu hoch" })).toBe("REDIRECT /exam/students/a1?tab=SPEAKING&error=bands");
    expect(writes()).toEqual([]);
  });

  it("refuses a missing reason", async () => {
    fake.results = [[gradingRow()]];
    expect(await run(setTeilGradingBands, { gradingId: "g1", tab: "SPEAKING", ...ALL_BANDS, reason: " x " })).toContain("error=reason");
    expect(writes()).toEqual([]);
  });

  it("stores the teacher's bands as OVERRIDDEN with a revision row from the old points to the new", async () => {
    fake.results = [[gradingRow({ grading: { id: "g1", status: "CONFIRMED", teilProposal: speakingProposal(), teilBands: { bands: { task_content: 3, coherence_fluency: 2, lexis: 4, grammar: 1, intelligibility: 2 } } } })]];
    expect(await run(setTeilGradingBands, { gradingId: "g1", tab: "SPEAKING", ...ALL_BANDS, "band.grammar": "3", reason: "Grammatik besser" })).toBe("REDIRECT /exam/students/a1?tab=SPEAKING");
    expect(written(responseGradings)[0].values).toMatchObject({ status: "OVERRIDDEN", reason: "Grammatik besser", teilBands: { bands: { grammar: 3 } } });
    expect(written(responseGradingRevisions)[0].values).toMatchObject({ before: { status: "CONFIRMED", points: 12.25 }, after: { status: "OVERRIDDEN", points: 13.75 }, reason: "Grammatik besser" });
    expect(written(auditLogs)[0].values).toMatchObject({ action: "grading.teil_override" });
    expect(spy.recompute).toEqual(["t1"]);
  });
});

/** A B1 result whose W and S were never sat: L, SB, H scored, open. */
const openInput = (close: TeilResultInput["close"] = null): TeilResultInput => {
  const part = (p: string, skill: TeilPartInput["skill"], points: number | null, max: number, served = true): TeilPartInput => ({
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
  return {
    purpose: "FINAL",
    level: "B1",
    modules: ["L", "SB", "H", "W", "S"],
    states: { L: "SAT", SB: "SAT", H: "SAT" },
    parts: [part("L1", "L", 20, 30), part("SB1", "SB", 18, 24), part("H1", "H", 24, 30), part("W1", "W", null, 50, false), part("S2", "S", null, 20, false)],
    close,
    ended: true,
  };
};
const computedOf = (input: TeilResultInput): ComputedResult => ({ skills: {}, overall: null, pooled: null, status: "AWAITING_REVIEW", verification: null, teil: computeTeilResult(input) });
const resultRow = (over: { computed?: ComputedResult; status?: string; skillOverrides?: Record<string, unknown>; attempt?: Record<string, unknown> } = {}) => ({
  result: { id: "r1", status: over.status ?? "AWAITING_REVIEW", computed: over.computed ?? computedOf(openInput()), skillOverrides: over.skillOverrides ?? { OTHER: { level: "B1" } } },
  attempt: { id: "t1", startedAt: new Date("2026-12-04T08:00:00Z"), completedAt: ended, terminatedAt: null, ...over.attempt },
  config: { teil: B1 },
});

describe("closeTeilResult", () => {
  it("needs a reason and a known way to close", async () => {
    fake.results = [[resultRow()]];
    expect(await run(closeTeilResult, { assessmentId: "a1", as: "NOT_PASSED", reason: "  " })).toBe("REDIRECT /exam/students/a1?error=reason");
    fake.results = [[resultRow()]];
    expect(await run(closeTeilResult, { assessmentId: "a1", as: "PASS", reason: "krank gewesen" })).toContain("error=reason");
    expect(writes()).toEqual([]);
  });

  it("writes TEIL_CLOSE next to the other overrides; closed NOT_PASSED, the recomputed result is FAIL", async () => {
    fake.results = [[resultRow()]];
    expect(await run(closeTeilResult, { assessmentId: "a1", as: "NOT_PASSED", reason: "nicht erschienen" })).toBe("REDIRECT /exam/students/a1");
    const overrides = written(examResults)[0].values.skillOverrides as Record<string, never>;
    expect(Object.keys(overrides).sort()).toEqual(["OTHER", TEIL_CLOSE_KEY]);
    const close = teilCloseOf(overrides);
    expect(close).toMatchObject({ as: "NOT_PASSED", reason: "nicht erschienen", userId: "u1" });
    expect(written(examResultRevisions)[0].values).toMatchObject({ resultId: "r1", field: "teil_close", before: null, after: "NOT_PASSED", reason: "nicht erschienen" });
    expect(written(auditLogs)[0].values).toMatchObject({ action: "result.teil_close", meta: { notSat: ["W", "S"] } });
    expect(spy.recompute).toEqual(["t1"]);
    // What the recompute builds from that entry (P2 reads it with teilCloseOf): not passed, for the modules not sat.
    const after = computeTeilResult(openInput(close!.as));
    expect(after.outcome).toBe("FAIL");
    expect(after.reasons).toEqual([{ code: "NOT_SAT", skills: ["W", "S"] }]);
    expect(finalizeBlockers(computedOf(openInput(close!.as))).some((b) => b.code === "OPEN_MODULES")).toBe(false);
  });

  it("refuses a result with nothing left open and a final result", async () => {
    const full = computedOf({ ...openInput(), states: { L: "SAT", SB: "SAT", H: "SAT", W: "SAT", S: "SAT" }, modules: ["L", "SB", "H"] });
    fake.results = [[resultRow({ computed: full })]];
    expect(await run(closeTeilResult, { assessmentId: "a1", as: "PARTIAL", reason: "krank gewesen" })).toContain("error=notOpen");
    fake.results = [[resultRow({ status: "FINAL" })]];
    expect(await run(closeTeilResult, { assessmentId: "a1", as: "PARTIAL", reason: "krank gewesen" })).toBe("REDIRECT /exam/students/a1");
    expect(writes()).toEqual([]);
  });
});

describe("endTeilSitting", () => {
  const between = resultRow({ attempt: { completedAt: null } });
  const handedIn = (section: string) => ({ section, startedAt: new Date("2026-12-04T08:00:00Z"), submittedAt: new Date("2026-12-04T09:00:00Z") });

  it("is refused while a module's clock runs", async () => {
    fake.results = [[between], [handedIn("READING"), { section: "WRITING", startedAt: new Date(), submittedAt: null }]];
    expect(await run(endTeilSitting, { assessmentId: "a1" })).toBe("REDIRECT /exam/students/a1?error=running");
    expect(writes()).toEqual([]);
    expect(spy.finish).toEqual([]);
  });

  it("ends the link today and finishes the attempt, so the modules not started are not sat", async () => {
    fake.results = [[between], [handedIn("READING"), handedIn("GRAMMAR"), handedIn("LISTENING")]];
    expect(await run(endTeilSitting, { assessmentId: "a1" })).toBe("REDIRECT /exam/students/a1");
    const [link] = written(assessmentLinks);
    expect(link.kind).toBe("update");
    expect(link.values.expiresAt).toBeInstanceOf(Date);
    expect(spy.finish).toEqual(["t1"]);
    expect(written(auditLogs)[0].values).toMatchObject({ action: "result.teil_end_sitting", subjectType: "attempt", meta: { handedIn: ["READING", "GRAMMAR", "LISTENING"] } });
  });

  it("leaves an attempt that is already over or a non-Teil invitation alone", async () => {
    fake.results = [[resultRow()]];
    expect(await run(endTeilSitting, { assessmentId: "a1" })).toBe("REDIRECT /exam/students/a1");
    fake.results = [[{ ...between, config: {} }]];
    expect(await run(endTeilSitting, { assessmentId: "a1" })).toBe("REDIRECT /exam/students/a1");
    expect(writes()).toEqual([]);
    expect(spy.finish).toEqual([]);
  });
});

describe("markTeilShortsChecked", () => {
  it("writes the marker, and a checked short list no longer blocks finalize", async () => {
    const base = computeTeilResult({ ...openInput(), states: { L: "SAT", SB: "SAT", H: "SAT" }, modules: ["L", "SB", "H"] });
    const decisive: ComputedResult = { skills: {}, overall: null, pooled: null, status: "READY", verification: null, teil: { ...base, shortCheck: { unmatched: 2, decisive: true, checked: false } } };
    expect(finalizeBlockers(decisive)).toEqual([{ code: "SHORT_CHECK", count: 2 }]);
    fake.results = [[resultRow({ computed: decisive })]];
    expect(await run(markTeilShortsChecked, { assessmentId: "a1" })).toBe("REDIRECT /exam/students/a1");
    const overrides = written(examResults)[0].values.skillOverrides as Record<string, never>;
    expect(teilShortsCheckedOf(overrides)).toMatchObject({ userId: "u1" });
    expect(overrides[TEIL_SHORT_CHECKED_KEY]).toMatchObject({ level: "CHECKED", decider: "TEACHER" });
    expect(written(examResultRevisions)[0].values).toMatchObject({ field: "teil_shorts_checked", after: true });
    expect(spy.recompute).toEqual(["t1"]);
    // P2 reads the marker into `shortCheck.checked`; with it the blocker is gone.
    expect(finalizeBlockers({ ...decisive, teil: { ...decisive.teil!, shortCheck: { unmatched: 2, decisive: true, checked: true } } })).toEqual([]);
  });

  it("does nothing without unmatched short answers", async () => {
    fake.results = [[resultRow()]];
    expect(await run(markTeilShortsChecked, { assessmentId: "a1" })).toBe("REDIRECT /exam/students/a1");
    expect(writes()).toEqual([]);
  });
});
