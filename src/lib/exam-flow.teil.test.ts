import { beforeEach, describe, expect, it, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";
import { defaultBlueprint, type BlueprintConfig } from "@/lib/exam/blueprint";
import { freezeTeil, teilSnapshot, type TeilPurpose } from "@/lib/exam/teil/config";
import { isDialogPart } from "@/lib/exam/teil/dialog";
import { teilParts } from "@/lib/exam/teil/template";
import { computeTeilResult } from "@/lib/exam/teil/scoring";
import type { DrawableSet, TeilFormat, TeilLevel, TeilPlanRow, TeilSkill } from "@/lib/exam/teil/types";
import { policyFromPreset } from "@/lib/proctor/policy";
import type { ExamMode } from "@/lib/exam/types";

/**
 * The Teil engine's candidate flow (plan 2026-12-04, P1.3 to P1.6) over a stand-in database: every awaited chain
 * resolves the next queued result, every call is recorded (src/server/create/test-fake-db.ts). The servable sets and
 * what the student met before are stubbed; the tests pin the plans, clocks, snapshots and states the flow writes and
 * returns. All set content is invented.
 */
const fake = vi.hoisted(() => ({ results: [] as unknown[], calls: [] as Array<[string, unknown[]]> }));
vi.mock("@/db", async () => ({ db: (await import("@/server/create/test-fake-db")).proxyDb(fake) }));

const h = vi.hoisted(() => ({
  consented: true,
  attempt: {} as Record<string, unknown>,
  stock: { sets: [] as unknown[], rows: [] as unknown[] },
  loadCalls: [] as unknown[][],
  seen: new Map<string, Date>(),
  seenByCalls: 0,
  teilSeenCalls: [] as unknown[][],
  recomputed: [] as string[],
}));
vi.mock("@/lib/candidate-context", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/candidate-context")>()),
  currentAttempt: async () => ({ attempt: h.attempt, finished: !!h.attempt.completedAt || !!h.attempt.terminatedAt }),
  hasConsented: async () => h.consented,
}));
vi.mock("@/server/exam-exposure", () => ({
  seenBy: async () => {
    h.seenByCalls += 1;
    return { itemIds: new Set(), stimulusIds: new Set() };
  },
  courseFormsSeenBy: async () => new Map(),
  teilSetsSeenBy: async (...args: unknown[]) => {
    h.teilSeenCalls.push(args);
    return h.seen;
  },
}));
vi.mock("@/server/teil-sets", () => ({
  loadServableSets: async (...args: unknown[]) => {
    h.loadCalls.push(args);
    return h.stock;
  },
}));
vi.mock("@/lib/exam-results", () => ({
  recomputeResult: async (id: string) => {
    h.recomputed.push(id);
  },
}));
vi.mock("@/server/student-analysis", () => ({ loadStudentAnalysis: async () => null }));

import { buildSnapshot, examSittingDue, loadState, recordSecondSittingCheck, startSection, type ExamCandidateContext } from "./exam-flow";

const ALL: TeilSkill[] = ["L", "SB", "H", "W", "S"];
const DAY = 86_400_000;

function teilCtx(over: { level?: TeilLevel; modules?: TeilSkill[]; purpose?: TeilPurpose; proctored?: boolean; expiresAt?: Date; email?: string | null } = {}): ExamCandidateContext {
  const level = over.level ?? "B1";
  const base = defaultBlueprint("LEVEL_VERIFICATION");
  base.proctoring = policyFromPreset(over.proctored === false ? "OFF" : "STRICT");
  base.resultVisibility = "FULL";
  // Invited without dialogue stock (D10, as every step-4 invitation): the level's dialogue parts are frozen deferred.
  const defer = teilParts(level).filter(isDialogPart).map((p) => p.id);
  const config = teilSnapshot(base, freezeTeil(over.purpose ?? "VERIFICATION", level, over.modules ?? ALL, { defer }));
  return ctxWith(config, over.purpose === "FINAL" ? "COURSE_TEST" : "LEVEL_VERIFICATION", level, over);
}

function ctxWith(config: BlueprintConfig, mode: ExamMode, claimed: string | null, over: { expiresAt?: Date; email?: string | null } = {}): ExamCandidateContext {
  return {
    link: { id: "link1", status: "IN_PROGRESS", expiresAt: over.expiresAt ?? new Date(Date.now() + 7 * DAY), notBefore: null, firstSeenIp: null },
    assessment: { id: "a1", orgId: "o1", solution: "LANGUAGE_EXAM", blueprintId: "bp1", examName: "Teil", mode, claimedLevel: claimed, config },
    candidate: { id: "c1", fullName: "Deniz Kaya", email: over.email === undefined ? "Deniz@Ornek.com" : over.email, phone: null, location: null },
    orgName: "Campus German",
    locale: "de",
  } as unknown as ExamCandidateContext;
}

const set = (key: string, level: TeilLevel, part: string, format: TeilFormat): DrawableSet => ({ id: `set-${key}`, key, level, part, format, source: "PUBLISHER" });
const row = (id: string, setKey: string, teilOrder: number | null, orderInStimulus = 0): TeilPlanRow => ({ id, setId: `set-${setKey}`, teilOrder, orderInStimulus });

const written = (kind: "values" | "set") => fake.calls.filter(([m]) => m === kind).map(([, a]) => a[0] as Record<string, unknown>);
const runWritten = (section: string) => written("values").find((v) => v.section === section)!;
const minutesOf = (run: Record<string, unknown>) => ((run.deadlineAt as Date).getTime() - (run.startedAt as Date).getTime()) / 60_000;
const wheres = () => fake.calls.filter(([m]) => m === "where").map(([, a]) => new PgDialect().sqlToQuery(a[0] as SQL));

const T0 = new Date("2026-12-04T08:00:00Z");
const doneRun = (section: string, submittedAt = new Date("2026-12-04T09:00:00Z")) => ({ id: `run-${section}`, section, startedAt: T0, submittedAt, deadlineAt: submittedAt, completion: "COMPLETE" });

beforeEach(() => {
  fake.results = [];
  fake.calls = [];
  h.consented = true;
  h.attempt = { id: "att1", assessmentId: "a1", startedAt: T0, deviceCheckedAt: T0, secondSittingCheckedAt: null, completedAt: null, terminatedAt: null, terminationReason: null };
  h.stock = { sets: [], rows: [] };
  h.loadCalls = [];
  h.seen = new Map();
  h.seenByCalls = 0;
  h.teilSeenCalls = [];
  h.recomputed = [];
});

describe("startSection: a Teil module draws its sets", () => {
  it("plans B1 Lesen as L1, L2, L3 in template and set order, avoiding what the student met", async () => {
    h.stock = {
      sets: [
        set("b1/l3/tf", "B1", "L3", "TF"),
        set("b1/l1/a", "B1", "L1", "MATCH"),
        set("b1/l1/b", "B1", "L1", "MATCH"),
        set("b1/l2/a", "B1", "L2", "MATCH"),
        set("b1/l3/mc", "B1", "L3", "MC3"),
      ],
      rows: [
        row("l3mc-1", "b1/l3/mc", 1),
        row("l1a-1", "b1/l1/a", 1),
        row("l1b-2", "b1/l1/b", 2),
        row("l1b-1", "b1/l1/b", 1),
        row("l2-2", "b1/l2/a", 2),
        row("l2-1", "b1/l2/a", 1),
        row("l3tf-1", "b1/l3/tf", 1),
      ],
    };
    h.seen = new Map([["b1/l1/a", new Date("2026-11-01T10:00:00Z")]]);
    fake.results = [[]];
    expect(await startSection(teilCtx(), 1)).toEqual({ ok: true });
    const run = runWritten("READING");
    expect(run.itemPlan).toEqual(["l1b-1", "l1b-2", "l2-1", "l2-2", "l3tf-1", "l3mc-1"]);
    expect(run.taskLevels).toBeNull();
    expect(run.navigable).toBe(true);
    expect(minutesOf(run)).toBe(50);
    // The module's own parts at its level, and the student's sets met elsewhere, by e-mail.
    expect(h.loadCalls[0][0]).toBe("o1");
    expect((h.loadCalls[0][1] as Array<{ id: string; level: string }>).map((p) => `${p.level} ${p.id}`)).toEqual(["B1 L1", "B1 L2", "B1 L3"]);
    expect(h.teilSeenCalls).toEqual([["o1", "Deniz@Ornek.com", "a1"]]);
    // Nothing of the old engines' draws.
    expect(h.seenByCalls).toBe(0);
  });

  it("serves the rest of a module when one part has no servable set", async () => {
    h.stock = { sets: [set("l1", "B1", "L1", "MATCH"), set("l3", "B1", "L3", "MC3")], rows: [row("a", "l1", 1), row("c", "l3", 1)] };
    fake.results = [[]];
    await startSection(teilCtx(), 1);
    expect(runWritten("READING").itemPlan).toEqual(["a", "c"]);
  });

  it("skips a module with nothing servable as an empty bank (BANK_EMPTY), without asking what was seen", async () => {
    fake.results = [[]];
    expect(await startSection(teilCtx(), 1)).toEqual({ ok: true });
    expect(runWritten("READING")).toMatchObject({ completion: "SKIPPED", stopReason: "BANK_EMPTY" });
    expect(h.teilSeenCalls).toEqual([]);
  });

  it("plans only S2 for B2 Sprechen (the dialogue parts are deferred) at the exam's level", async () => {
    h.stock = { sets: [set("b2/s2", "B2", "S2", "AUDIO")], rows: [row("talk", "b2/s2", 1)] };
    h.attempt.secondSittingCheckedAt = T0;
    const done = ["READING", "GRAMMAR", "LISTENING", "WRITING"].map((s) => doneRun(s));
    fake.results = [done, [{ content: { kind: "SPEAKING", thinkSeconds: 60, answerSeconds: 180, maxTakes: 1 } }]];
    expect(await startSection(teilCtx({ level: "B2" }), 5)).toEqual({ ok: true });
    expect((h.loadCalls[0][1] as Array<{ id: string }>).map((p) => p.id)).toEqual(["S2"]);
    const run = runWritten("SPEAKING");
    expect(run).toMatchObject({ itemPlan: ["talk"], taskLevels: ["B2"], navigable: false });
    // 60 + 180 + 60 seconds fit in the template's 8 minutes.
    expect(minutesOf(run)).toBe(8);
  });

  it("gives a speaking module the drawn tasks' own time when the template minutes are too short", async () => {
    h.stock = { sets: [set("b2/s2", "B2", "S2", "AUDIO")], rows: [row("long-talk", "b2/s2", 1)] };
    h.attempt.secondSittingCheckedAt = T0;
    const done = ["READING", "GRAMMAR", "LISTENING", "WRITING"].map((s) => doneRun(s));
    fake.results = [done, [{ content: { kind: "SPEAKING", thinkSeconds: 1200, answerSeconds: 300, maxTakes: 1 } }]];
    await startSection(teilCtx({ level: "B2" }), 5);
    // 1200 + 300 + 60 seconds = 26 minutes against the template's 8.
    expect(minutesOf(runWritten("SPEAKING"))).toBe(26);
  });

  it("asks writing at the exam's level, one level per planned item", async () => {
    h.stock = { sets: [set("a2/w1", "A2", "W1", "TEXT"), set("a2/w2", "A2", "W2", "TEXT")], rows: [row("w2", "a2/w2", 1), row("w1", "a2/w1", 1)] };
    fake.results = [[]];
    await startSection(teilCtx({ level: "A2", modules: ["W"] }), 1);
    expect(runWritten("WRITING")).toMatchObject({ itemPlan: ["w1", "w2"], taskLevels: ["A2", "A2"], navigable: true });
    expect(minutesOf(runWritten("WRITING"))).toBe(35);
  });

  it("refuses a second-sitting module before the second device check (NOT_READY), and starts it after", async () => {
    h.stock = { sets: [set("b2/w1", "B2", "W1", "TEXT")], rows: [row("w1", "b2/w1", 1)] };
    const done = ["READING", "GRAMMAR", "LISTENING"].map((s) => doneRun(s));
    fake.results = [done];
    expect(await startSection(teilCtx({ level: "B2" }), 4)).toEqual({ ok: false, code: "NOT_READY" });
    expect(written("values")).toEqual([]);
    h.attempt.secondSittingCheckedAt = new Date("2026-12-05T08:00:00Z");
    fake.calls = [];
    fake.results = [done];
    expect(await startSection(teilCtx({ level: "B2" }), 4)).toEqual({ ok: true });
    expect(runWritten("WRITING").itemPlan).toEqual(["w1"]);
  });

  it("needs no second check when the exam is not proctored", async () => {
    h.stock = { sets: [set("b2/w1", "B2", "W1", "TEXT")], rows: [row("w1", "b2/w1", 1)] };
    fake.results = [["READING", "GRAMMAR", "LISTENING"].map((s) => doneRun(s))];
    expect(await startSection(teilCtx({ level: "B2", proctored: false }), 4)).toEqual({ ok: true });
  });

  it("ends the attempt instead of starting the second sitting after the link's last day", async () => {
    h.attempt.secondSittingCheckedAt = T0;
    const done = ["READING", "GRAMMAR", "LISTENING"].map((s) => doneRun(s));
    fake.results = [done, done, [{ ...h.attempt, completedAt: new Date() }]];
    expect(await startSection(teilCtx({ level: "B2", expiresAt: new Date(Date.now() - 60_000) }), 4)).toEqual({ ok: false, code: "NO_SECTION" });
    expect(h.loadCalls).toEqual([]);
    expect(written("set").some((s) => s.completedAt instanceof Date)).toBe(true);
    expect(h.recomputed).toEqual(["att1"]);
  });

  it("leaves an old snapshot on its own engine: a verification still draws from the bank around seenBy", async () => {
    fake.results = [[]];
    const config = defaultBlueprint("LEVEL_VERIFICATION");
    await startSection(ctxWith(config, "LEVEL_VERIFICATION", "B1"), 1);
    expect(h.seenByCalls).toBe(1);
    expect(h.loadCalls).toEqual([]);
    expect(h.teilSeenCalls).toEqual([]);
    expect(wheres().some((w) => w.sql.includes('"items"."course_form" is null'))).toBe(true);
  });
});

describe("buildSnapshot", () => {
  const item = (over: Record<string, unknown> = {}) => ({
    id: "i1",
    section: "LISTENING",
    level: "B2",
    difficulty: 0.4,
    type: "SINGLE_CHOICE",
    skillTag: "listening.detail",
    stimulusId: "s1",
    orderInStimulus: 0,
    prompt: "Was sagt die Frau?",
    content: { kind: "CHOICE", options: [{ id: "a", text: "Ja" }, { id: "b", text: "Nein" }, { id: "c", text: "Vielleicht" }] },
    answerKey: { kind: "CHOICE", correct: ["a"] },
    rubric: null,
    points: 1,
    teilSetId: "set1",
    teilOrder: 3,
    ...over,
  });
  const stimulus = (over: Record<string, unknown> = {}) => ({
    id: "s1",
    section: "LISTENING",
    level: "B2",
    title: "Am Bahnhof",
    body: "Erfundener Text.",
    audioKey: "bank/audio/x.mp3",
    audioDurationMs: 30_000,
    maxPlays: null,
    speakers: null,
    images: null,
    ...over,
  });
  const teilSet = (over: Record<string, unknown> = {}) => ({
    key: "publisher/example/b2-h1",
    level: "B2",
    part: "H1",
    format: "MC3",
    source: "PUBLISHER",
    title: "Hören, Teil 1",
    instruction: "Sie hören fünf kurze Texte.",
    ...over,
  });
  const b2 = () => freezeTeil("VERIFICATION", "B2", ALL);

  it("tags a Teil item with its set (and the set's level, which names its part) and gives a B2 H1 clip without its own limit the part's one play", async () => {
    fake.results = [[{ item: item(), stimulus: stimulus(), set: teilSet() }]];
    const snap = await buildSnapshot("i1", undefined, b2());
    expect(snap.teil).toEqual({
      setId: "set1",
      setKey: "publisher/example/b2-h1",
      source: "PUBLISHER",
      level: "B2",
      part: "H1",
      format: "MC3",
      title: "Hören, Teil 1",
      instruction: "Sie hören fünf kurze Texte.",
      order: 3,
    });
    expect(snap.stimulus).toMatchObject({ section: "LISTENING", maxPlays: 1 });
  });

  it("keeps a clip's own play limit, and the exam default when the part sets none", async () => {
    fake.results = [[{ item: item(), stimulus: stimulus({ maxPlays: 2 }), set: teilSet() }]];
    expect((await buildSnapshot("i1", undefined, b2())).stimulus?.maxPlays).toBe(2);
    fake.results = [[{ item: item(), stimulus: stimulus({ section: "SPEAKING", audioKey: "bank/audio/y.mp3" }), set: teilSet({ part: "S2", format: "AUDIO" }) }]];
    expect((await buildSnapshot("i1", undefined, b2())).stimulus?.maxPlays).toBeNull();
  });

  it("serves a writing info card as a text to read and a spoken source as a recording, whatever section the import wrote", async () => {
    fake.results = [[{ item: item({ section: "WRITING" }), stimulus: stimulus({ section: "WRITING", audioKey: null, images: [{ file: "bank/images/card.webp", alt: "Karte" }] }), set: teilSet({ level: "A1", part: "W1", format: "FORM" }) }]];
    const card = await buildSnapshot("i1", undefined, freezeTeil("VERIFICATION", "A1", ["W"]));
    expect(card.stimulus?.section).toBe("READING");
    expect(card.stimulus?.images).toEqual([{ file: "bank/images/card.webp", alt: "Karte" }]);
    fake.results = [[{ item: item({ section: "SPEAKING" }), stimulus: stimulus({ section: "SPEAKING", audioKey: null, speakers: [{ label: "A", voice: "A" }] }), set: teilSet({ level: "C1", part: "S5", format: "AUDIO" }) }]];
    expect((await buildSnapshot("i1", undefined, freezeTeil("VERIFICATION", "C1", ["S"]))).stimulus?.section).toBe("LISTENING");
  });

  it("leaves a snapshot outside a Teil exam exactly as it was, even for an item of a SCHOOL set", async () => {
    const legacy = {
      id: "i1",
      section: "LISTENING",
      level: "B2",
      difficulty: 0.4,
      type: "SINGLE_CHOICE",
      skillTag: "listening.detail",
      stimulusId: "s1",
      orderInStimulus: 0,
      prompt: "Was sagt die Frau?",
      content: item().content,
      key: item().answerKey,
      rubric: null,
      points: 1,
      stimulus: { id: "s1", section: "WRITING", level: "B2", title: "Am Bahnhof", body: "Erfundener Text.", audioKey: null, audioDurationMs: 30_000, maxPlays: null },
    };
    for (const joined of [null, teilSet({ source: "SCHOOL" })]) {
      fake.results = [[{ item: item({ teilSetId: joined ? "set1" : null }), stimulus: stimulus({ section: "WRITING", audioKey: null, speakers: [{ label: "A", voice: "A" }] }), set: joined }]];
      expect(JSON.stringify(await buildSnapshot("i1"))).toBe(JSON.stringify(legacy));
    }
  });
});

describe("loadState: a Teil exam", () => {
  const sectionRun = (section: string) => [doneRun(section)];

  it("names the modules in L, SB, H, W, S order with their parts and the omitted dialogue parts", async () => {
    h.consented = false;
    const state = await loadState(teilCtx({ level: "B2", modules: ["S", "W", "L", "H", "SB"] }));
    expect(state.step).toBe("CONSENT");
    expect(state.sections.map((s) => [s.section, s.minutes, s.itemsLabel])).toEqual([
      ["READING", 57, "3"],
      ["GRAMMAR", 30, "2"],
      ["LISTENING", 45, "3"],
      ["WRITING", 65, "2"],
      ["SPEAKING", 8, "1"],
    ]);
    expect(state.sections[0].parts).toEqual([
      { id: "L1", label: "Lesen 1" },
      { id: "L2", label: "Lesen 2" },
      { id: "L3", label: "Lesen 3" },
    ]);
    expect(state.sections[4].parts).toEqual([{ id: "S2", label: "Sprechen 2" }]);
    expect(state.sections[4].omittedParts).toEqual(["Sprechen 1", "Sprechen 3", "Sprechen 4"]);
    expect(state.sections[0].omittedParts).toEqual([]);
    expect(state.teil).toEqual({ purpose: "VERIFICATION", level: "B2", sittings: 2, sitting: null });
  });

  it("asks for the second device check after Lesen, Sprachbausteine and Hören, then opens Schreiben", async () => {
    fake.results = [sectionRun("READING"), sectionRun("GRAMMAR"), sectionRun("LISTENING"), []];
    const check = await loadState(teilCtx({ level: "B2" }));
    expect(check.step).toBe("CHECK");
    expect(check.teil?.sitting).toBe(2);
    expect(check.sections.map((s) => s.done)).toEqual([true, true, true, false, false]);

    h.attempt.secondSittingCheckedAt = new Date();
    fake.results = [sectionRun("READING"), sectionRun("GRAMMAR"), sectionRun("LISTENING"), []];
    const intro = await loadState(teilCtx({ level: "B2" }));
    expect(intro.step).toBe("SECTION_INTRO");
    expect(intro.current?.section).toBe("WRITING");
    expect(intro.teil?.sitting).toBe(2);
  });

  it("opens the first sitting at sitting 1 and asks the first check before it", async () => {
    h.attempt.deviceCheckedAt = null;
    const first = await loadState(teilCtx({ level: "B2" }));
    expect(first.step).toBe("CHECK");
    expect(first.teil?.sitting).toBe(1);
    h.attempt.deviceCheckedAt = T0;
    fake.results = [[]];
    const intro = await loadState(teilCtx({ level: "B2" }));
    expect([intro.step, intro.current?.section, intro.teil?.sitting]).toEqual(["SECTION_INTRO", "READING", 1]);
  });

  it("asks no second check when the exam is not proctored", async () => {
    fake.results = [sectionRun("READING"), sectionRun("GRAMMAR"), sectionRun("LISTENING"), []];
    const intro = await loadState(teilCtx({ level: "B2", proctored: false }));
    expect([intro.step, intro.current?.section]).toEqual(["SECTION_INTRO", "WRITING"]);
  });

  it("keeps a one-sitting exam in one sitting: B1 goes from Hören straight to Schreiben", async () => {
    fake.results = [sectionRun("READING"), sectionRun("GRAMMAR"), sectionRun("LISTENING"), []];
    const intro = await loadState(teilCtx({ level: "B1" }));
    expect([intro.step, intro.current?.section, intro.teil?.sittings, intro.teil?.sitting]).toEqual(["SECTION_INTRO", "WRITING", 1, 1]);
  });

  it("ends the attempt at the boundary once the link's last day is past: the second sitting stays not sat", async () => {
    const ended = { ...h.attempt, completedAt: new Date() };
    // The walk, then finishAttempt (the attempt update, the link update), the re-read attempt, the result row.
    fake.results = [sectionRun("READING"), sectionRun("GRAMMAR"), sectionRun("LISTENING"), [], [ended], [], [ended], []];
    const state = await loadState(teilCtx({ level: "B2", expiresAt: new Date(Date.now() - 60_000) }));
    expect(state.step).toBe("DONE");
    expect(state.sections.map((s) => s.done)).toEqual([true, true, true, false, false]);
    expect(written("set").some((s) => s.completedAt instanceof Date)).toBe(true);
    expect(written("set").some((s) => s.status === "COMPLETED")).toBe(true);
    expect(h.recomputed).toEqual(["att1"]);
  });

  it("does not stop a second sitting already under way when the link expires", async () => {
    const wStarted = { id: "run-W", section: "WRITING", startedAt: T0, submittedAt: new Date(), deadlineAt: new Date(), completion: "COMPLETE" };
    h.attempt.secondSittingCheckedAt = T0;
    fake.results = [sectionRun("READING"), sectionRun("GRAMMAR"), sectionRun("LISTENING"), [wStarted], []];
    const state = await loadState(teilCtx({ level: "B2", expiresAt: new Date(Date.now() - 60_000) }));
    expect([state.step, state.current?.section]).toEqual(["SECTION_INTRO", "SPEAKING"]);
  });

  it("shows a finished Teil exam without a level, waiting for a teacher, then with the released Teil result", async () => {
    h.attempt.completedAt = new Date();
    fake.results = [[{ status: "AWAITING_REVIEW", releasedAt: null, computed: null, finalOutcome: null }]];
    const waiting = await loadState(teilCtx({ level: "B1", modules: ["L", "H"] }));
    expect(waiting.step).toBe("DONE");
    expect(waiting.teil?.sitting).toBeNull();
    expect(waiting.finished?.result).toMatchObject({ levelShown: false, awaitingTeacher: true, waitingFor: "REVIEW" });
    expect(waiting.finished?.result.teil).toBeUndefined();

    fake.results = [[{ status: "AWAITING_REVIEW", releasedAt: null, computed: null, finalOutcome: null }]];
    expect((await loadState(teilCtx({ level: "B1", modules: ["L", "W"] }))).finished?.result.waitingFor).toBe("PRODUCTIVE");

    // W invited and sat: still waiting for the grading. W invited but not sat (the second sitting never taken): its own state.
    const lw = (states: Partial<Record<"L" | "W", "SAT" | "NOT_SAT">>) =>
      computeTeilResult({
        purpose: "VERIFICATION",
        level: "B1",
        modules: ["L", "W"],
        states,
        parts: [
          { part: "L1", skill: "L", kind: "OBJECTIVE", deferred: false, served: true, right: 20, wrong: 10, blank: 0, units: 30, points: 20, max: 30, unmatchedShort: 0 },
          { part: "W1", skill: "W", kind: "PRODUCTIVE", deferred: false, served: true, right: 0, wrong: 0, blank: 0, units: 1, points: 8, max: 10, unmatchedShort: 0 },
        ],
        close: null,
        ended: true,
      });
    fake.results = [[{ status: "AWAITING_REVIEW", releasedAt: null, computed: { teil: lw({ L: "SAT", W: "SAT" }) }, finalOutcome: null }]];
    expect((await loadState(teilCtx({ level: "B1", modules: ["L", "W"] }))).finished?.result.waitingFor).toBe("PRODUCTIVE");
    fake.results = [[{ status: "AWAITING_REVIEW", releasedAt: null, computed: { teil: lw({ L: "SAT", W: "NOT_SAT" }) }, finalOutcome: null }]];
    const notSat = (await loadState(teilCtx({ level: "B1", modules: ["L", "W"] }))).finished?.result;
    expect(notSat).toMatchObject({ awaitingTeacher: true, waitingFor: "NOT_SAT" });

    const teil = computeTeilResult({
      purpose: "VERIFICATION",
      level: "B1",
      modules: ["L"],
      states: { L: "SAT" },
      parts: [{ part: "L1", skill: "L", kind: "OBJECTIVE", deferred: false, served: true, right: 28, wrong: 2, blank: 0, units: 30, points: 28, max: 30, unmatchedShort: 0 }],
      close: null,
      ended: true,
    });
    fake.results = [[{ status: "FINAL", releasedAt: new Date(), computed: { teil }, finalOutcome: "PASS", finalOverall: "B1", finalSkills: { READING: { level: "B1" } }, studentFeedback: null, levelShown: true }]];
    const released = await loadState(teilCtx({ level: "B1", modules: ["L"] }));
    const result = released.finished!.result;
    expect(result).toMatchObject({ released: true, levelShown: false, awaitingTeacher: false, waitingFor: null });
    expect(result.teil).toMatchObject({ outcome: "PASS", total: 37.3, max: 40 });
    expect(result.overall).toBeUndefined();
    expect(result.skills).toBeUndefined();
    expect(result.outcome).toBeUndefined();
    expect(result.course).toBeUndefined();
  });

  it("leaves an old exam's state without any Teil field", async () => {
    h.consented = false;
    const state = await loadState(ctxWith(defaultBlueprint("LEVEL_VERIFICATION"), "LEVEL_VERIFICATION", "B1"));
    expect("teil" in state).toBe(false);
    expect(state.sections.every((s) => !("parts" in s) && !("omittedParts" in s))).toBe(true);
  });
});

describe("examSittingDue and the second check", () => {
  it("is sitting 1 until every first-sitting module is handed in, then sitting 2 from the last hand-in", async () => {
    fake.results = [[doneRun("READING"), doneRun("GRAMMAR")]];
    expect(await examSittingDue(teilCtx({ level: "C1" }))).toEqual({ sitting: 1, sittingOneEndedAt: null });
    const last = new Date("2026-12-04T11:30:00Z");
    fake.results = [[doneRun("READING"), doneRun("GRAMMAR"), doneRun("LISTENING", last)]];
    expect(await examSittingDue(teilCtx({ level: "C1" }))).toEqual({ sitting: 2, sittingOneEndedAt: last });
  });

  it("is always sitting 1 for a one-sitting or an old exam, without asking the database", async () => {
    expect(await examSittingDue(teilCtx({ level: "B1" }))).toEqual({ sitting: 1, sittingOneEndedAt: null });
    expect(await examSittingDue(teilCtx({ level: "C1", modules: ["L", "H"] }))).toEqual({ sitting: 1, sittingOneEndedAt: null });
    expect(await examSittingDue(ctxWith(defaultBlueprint("LEVEL_VERIFICATION"), "LEVEL_VERIFICATION", "B1"))).toEqual({ sitting: 1, sittingOneEndedAt: null });
    expect(fake.calls).toEqual([]);
  });

  it("records the second check once: the write only fills an empty column", async () => {
    await recordSecondSittingCheck("att1");
    expect(written("set")[0].secondSittingCheckedAt).toBeInstanceOf(Date);
    const [w] = wheres();
    expect(w.sql).toContain('"attempts"."second_sitting_checked_at" is null');
    expect(w.params).toContain("att1");
  });
});
