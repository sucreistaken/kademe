import { beforeEach, describe, expect, it, vi } from "vitest";
import { defaultBlueprint, type BlueprintConfig } from "@/lib/exam/blueprint";
import { freezeTeilPlacement, teilPlacementSections, teilPlacementSnapshot } from "@/lib/exam/teil/placement";
import { teilPlacementPosterior } from "@/lib/exam/teil/placement-estimate";
import type { DrawableSet, TeilFormat, TeilLevel, TeilPlanRow } from "@/lib/exam/teil/types";
import type { ExamMode, ItemSnapshot } from "@/lib/exam/types";

/**
 * The Teil placement's candidate flow (plan 2026-12-04-teil-placement, P1.1 to P1.4) over a stand-in database: every
 * awaited chain resolves the next queued result and every call is recorded (src/server/create/test-fake-db.ts); a
 * transaction runs its callback on the same stand-in. The servable sets and what the student met before are stubbed.
 * All content is invented.
 */
const fake = vi.hoisted(() => ({ results: [] as unknown[], calls: [] as Array<[string, unknown[]]> }));
vi.mock("@/db", async () => {
  const { proxyDb } = await import("@/server/create/test-fake-db");
  const inner = proxyDb(fake) as Record<string | symbol, unknown>;
  return { db: new Proxy(inner, { get: (t, p) => (p === "transaction" ? (cb: (tx: unknown) => unknown) => cb(proxyDb(fake)) : t[p]) }) };
});

const h = vi.hoisted(() => ({
  consented: true,
  attempt: {} as Record<string, unknown>,
  stock: { sets: [] as unknown[], rows: [] as unknown[] },
  loadCalls: [] as unknown[][],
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
    return new Map();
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

import { closeSectionRun, ensureCurrentItem, loadState, startSection, type ExamCandidateContext } from "./exam-flow";

const DAY = 86_400_000;
const T0 = new Date("2026-12-04T08:00:00Z");

const placementConfig = (): BlueprintConfig => teilPlacementSnapshot(defaultBlueprint("PLACEMENT"), freezeTeilPlacement());

function ctxWith(config: BlueprintConfig, mode: ExamMode = "PLACEMENT"): ExamCandidateContext {
  return {
    link: { id: "link1", status: "IN_PROGRESS", expiresAt: new Date(Date.now() + 7 * DAY), notBefore: null, firstSeenIp: null },
    assessment: { id: "a1", orgId: "o1", solution: "LANGUAGE_EXAM", blueprintId: "bp1", examName: "Yerleştirme sınavı", mode, claimedLevel: null, config },
    candidate: { id: "c1", fullName: "Deniz Kaya", email: "deniz@ornek.com", phone: null, location: null },
    orgName: "Campus German",
    locale: "de",
  } as unknown as ExamCandidateContext;
}
const placementCtx = () => ctxWith(placementConfig());

const set = (key: string, level: TeilLevel, part: string, format: TeilFormat): DrawableSet => ({ id: `set-${key}`, key, level, part, format, source: "PUBLISHER" });
const row = (id: string, setKey: string, teilOrder: number | null = 1): TeilPlanRow => ({ id, setId: `set-${setKey}`, teilOrder, orderInStimulus: 0 });

const written = (kind: "values" | "set") => fake.calls.filter(([m]) => m === kind).map(([, a]) => a[0] as Record<string, unknown>);
const runWritten = (section: string) => written("values").find((v) => v.section === section)!;
const minutesOf = (run: Record<string, unknown>) => ((run.deadlineAt as Date).getTime() - (run.startedAt as Date).getTime()) / 60_000;

/** A finished section run with an estimate (the pooled estimate of these routes the later sections). */
const doneRun = (section: string, orderIndex: number, mean: number | null = null, sd = 0.6) => ({
  id: `run-${section}`,
  section,
  orderIndex,
  startedAt: T0,
  deadlineAt: new Date(T0.getTime() + 20 * 60_000),
  submittedAt: new Date(T0.getTime() + 20 * 60_000),
  completion: "COMPLETE",
  thetaMean: mean,
  thetaSd: mean === null ? null : sd,
});

beforeEach(() => {
  fake.results = [];
  fake.calls = [];
  h.consented = true;
  h.attempt = { id: "att1", assessmentId: "a1", startedAt: T0, deviceCheckedAt: T0, secondSittingCheckedAt: null, completedAt: null, terminatedAt: null, terminationReason: null };
  h.stock = { sets: [], rows: [] };
  h.loadCalls = [];
  h.seenByCalls = 0;
  h.teilSeenCalls = [];
  h.recomputed = [];
});

describe("startSection: a Teil placement routes each section", () => {
  it("plans grammar as the A1 word bank, then the B1 one, on a 23-minute navigable form", async () => {
    h.stock = {
      sets: [set("b1/sb2", "B1", "SB2", "WORDBANK"), set("a1/sb2", "A1", "SB2", "WORDBANK")],
      rows: [row("b1-text", "b1/sb2"), row("a1-text", "a1/sb2")],
    };
    fake.results = [[], []];
    expect(await startSection(placementCtx(), 1)).toEqual({ ok: true });
    const run = runWritten("GRAMMAR");
    expect(run.itemPlan).toEqual(["a1-text", "b1-text"]);
    expect(run.taskLevels).toBeNull();
    expect(run.navigable).toBe(true);
    expect(minutesOf(run)).toBe(23);
    expect((h.loadCalls[0][1] as Array<{ id: string; level: string }>).map((p) => `${p.level} ${p.id}`)).toEqual(["A1 SB2", "B1 SB2"]);
    expect(h.teilSeenCalls).toEqual([["o1", "deniz@ornek.com", "a1"]]);
    expect(h.seenByCalls).toBe(0);
  });

  const readingStock = (without: string[] = []) => {
    const all = [set("a2/l2", "A2", "L2", "MATCH"), set("b1/l1", "B1", "L1", "MATCH"), set("b2/l2", "B2", "L2", "MATCH"), set("c1/l1", "C1", "L1", "MATCH")];
    const sets = all.filter((x) => !without.includes(x.key));
    return { sets, rows: sets.map((x) => row(`${x.key}-item`, x.key)) };
  };
  const afterGrammar = (mean: number, sd = 0.6) => [doneRun("GRAMMAR", 1, mean, sd)];

  it("plans reading after a grammar estimate of -0.3 at B1 Lesen 1, then B2 Lesen 2, in 27 minutes", async () => {
    h.stock = readingStock();
    fake.results = [afterGrammar(-0.3), afterGrammar(-0.3)];
    await startSection(placementCtx(), 2);
    const run = runWritten("READING");
    expect(run.itemPlan).toEqual(["b1/l1-item", "b2/l2-item"]);
    expect(run.navigable).toBe(true);
    expect(minutesOf(run)).toBe(27);
    // Every reading part the placement froze is asked for; the route picks among the servable ones.
    expect((h.loadCalls[0][1] as Array<{ id: string; level: string }>).map((p) => `${p.level} ${p.id}`)).toEqual(["A1 L2", "A2 L2", "B1 L1", "B2 L2", "C1 L1"]);
  });

  it("replaces an upper level with nothing servable by the level above it (T9), and the clock follows", async () => {
    h.stock = readingStock(["b2/l2"]);
    fake.results = [afterGrammar(-0.3), afterGrammar(-0.3)];
    await startSection(placementCtx(), 2);
    const run = runWritten("READING");
    expect(run.itemPlan).toEqual(["b1/l1-item", "c1/l1-item"]);
    expect(minutesOf(run)).toBe(27);
  });

  it("asks writing at the pooled level: one A2 Schreiben 1 task at -1.2, 10 minutes", async () => {
    h.stock = { sets: [set("a2/w1", "A2", "W1", "TEXT"), set("b1/w3", "B1", "W3", "TEXT")], rows: [row("a2-w1", "a2/w1"), row("b1-w3", "b1/w3")] };
    const done = [doneRun("GRAMMAR", 1, -1.2), doneRun("READING", 2, -1.2), doneRun("LISTENING", 3, -1.2)];
    fake.results = [done, done];
    await startSection(placementCtx(), 4);
    const run = runWritten("WRITING");
    expect(run).toMatchObject({ itemPlan: ["a2-w1"], taskLevels: ["A2"], navigable: true });
    expect(minutesOf(run)).toBe(10);
  });

  const talk = (id: string, thinkSeconds: number, answerSeconds: number) => ({ id, content: { kind: "SPEAKING", thinkSeconds, answerSeconds, maxTakes: 1 } });
  const speakingAt = (mean: number) => [doneRun("GRAMMAR", 1, mean), doneRun("READING", 2, mean), doneRun("LISTENING", 3, mean), doneRun("WRITING", 4)];

  it("asks speaking at 0.7 as the one B2 monologue, on its template minutes or its timers' when no set fits", async () => {
    h.stock = { sets: [set("b2/s2", "B2", "S2", "AUDIO"), set("b1/s1", "B1", "S1", "AUDIO")], rows: [row("b2-talk", "b2/s2"), row("b1-talk", "b1/s1")] };
    const done = speakingAt(0.7);
    // The timers of the routed part's sets are read before the draw (only B2 Sprechen 2's here).
    fake.results = [done, done, [talk("b2-talk", 60, 180)]];
    await startSection(placementCtx(), 5);
    const run = runWritten("SPEAKING");
    expect(run).toMatchObject({ itemPlan: ["b2-talk"], taskLevels: ["B2"], navigable: false });
    expect(minutesOf(run)).toBe(8);

    fake.calls = [];
    fake.results = [done, done, [talk("b2-talk", 900, 240)]];
    await startSection(placementCtx(), 5);
    // The part's only set does not fit: it is served, and 900 + 240 + 60 seconds = 20 minutes against the part's 8.
    expect(runWritten("SPEAKING").itemPlan).toEqual(["b2-talk"]);
    expect(minutesOf(runWritten("SPEAKING"))).toBe(20);
  });

  it("draws a speaking set whose own timers fit the part's minutes over one that does not, whatever the draw", async () => {
    h.stock = {
      sets: [set("b1/s1-a", "B1", "S1", "AUDIO"), set("b1/s2-long", "B1", "S2", "AUDIO"), set("b1/s2-short", "B1", "S2", "AUDIO"), set("b1/s2-long2", "B1", "S2", "AUDIO")],
      rows: [row("s1-a", "b1/s1-a"), row("s2-long", "b1/s2-long"), row("s2-short", "b1/s2-short"), row("s2-long2", "b1/s2-long2")],
    };
    const done = speakingAt(-0.5);
    // B1: Sprechen 1 (3 minutes) and Sprechen 2 (7); a printed 15-minute preparation never fits 7 minutes.
    const timers = [talk("s1-a", 30, 60), talk("s2-long", 900, 180), talk("s2-short", 60, 240), talk("s2-long2", 600, 240)];
    const random = vi.spyOn(Math, "random");
    try {
      for (const draw of [0, 0.4, 0.99]) {
        random.mockReturnValue(draw);
        fake.calls = [];
        fake.results = [done, done, timers];
        await startSection(placementCtx(), 5);
        const run = runWritten("SPEAKING");
        expect(run).toMatchObject({ itemPlan: ["s1-a", "s2-short"], taskLevels: ["B1", "B1"] });
        // 3 + 7 template minutes; the drawn tasks need 150 + 360 seconds, so the clock stays the template's.
        expect(minutesOf(run)).toBe(10);
      }
    } finally {
      random.mockRestore();
    }
  });

  it("skips a section with nothing servable as an empty bank (BANK_EMPTY), without asking what was seen", async () => {
    fake.results = [afterGrammar(-0.3), afterGrammar(-0.3)];
    expect(await startSection(placementCtx(), 2)).toEqual({ ok: true });
    expect(runWritten("READING")).toMatchObject({ completion: "SKIPPED", stopReason: "BANK_EMPTY" });
    expect(h.teilSeenCalls).toEqual([]);
  });

  it("leaves an old placement on its own engine: drawn from the bank around seenBy", async () => {
    fake.results = [[]];
    await startSection(ctxWith(defaultBlueprint("PLACEMENT")), 1);
    expect(h.seenByCalls).toBe(1);
    expect(h.loadCalls).toEqual([]);
    expect(h.teilSeenCalls).toEqual([]);
  });
});

describe("serving a Teil placement's items", () => {
  const tagged = (id: string, level: TeilLevel, part: string, format: string, section = "READING") => ({
    item: {
      id,
      section,
      level,
      difficulty: level === "B1" ? -0.5 : 0.5,
      type: "MATCHING",
      skillTag: "reading.gist",
      stimulusId: null,
      orderInStimulus: 0,
      prompt: "Welche Anzeige passt?",
      content: { kind: "MATCHING", left: [{ id: "l1", text: "Erfunden" }], right: [{ id: "r1", text: "Anzeige" }, { id: "r2", text: "Andere" }] },
      answerKey: { kind: "MATCHING", pairs: { l1: "r1" } },
      rubric: null,
      points: 1,
      teilSetId: `set-${id}`,
      teilOrder: 1,
    },
    stimulus: null,
    set: { key: `key-${id}`, level, part, format, source: "PUBLISHER", title: "Titel", instruction: "Lesen Sie die Anzeigen." },
  });
  const servedSnapshots = () => written("values").filter((v) => v.itemSnapshot).map((v) => v.itemSnapshot as ItemSnapshot);

  it("tags a navigable section's items with their part and labels the parts Teil 1, Teil 2 in route order", async () => {
    const reading = { ...doneRun("READING", 2), submittedAt: null, completion: null, deadlineAt: new Date(Date.now() + 20 * 60_000), navigable: true, itemPlan: ["b1", "b2"], navCursor: null, navReview: false };
    fake.results = [
      [h.attempt],
      [doneRun("GRAMMAR", 1, -0.3), reading],
      // The walk: grammar done, reading started.
      [doneRun("GRAMMAR", 1, -0.3)],
      [reading],
      // serveWholePlan: the locked run, nothing served yet, nothing served before (labels), then per item its row, insert, exposure.
      [reading],
      [],
      [],
      [tagged("b1", "B1", "L1", "MATCH")],
      [],
      [],
      [tagged("b2", "B2", "L2", "MATCH")],
      [],
      [],
      // navigableView reads the run back and finds no rows (the stand-in keeps nothing), so the walk moves on.
      [reading],
      [],
    ];
    await loadState(placementCtx());
    const snaps = servedSnapshots();
    expect(snaps.map((s) => [s.teil?.part, s.teil?.candidateLabel])).toEqual([
      ["L1", "Teil 1"],
      ["L2", "Teil 2"],
    ]);
  });

  it("names the parts on the progress strip as the candidate sees them, never by the official part id", async () => {
    const reading = { ...doneRun("READING", 2), submittedAt: null, completion: null, deadlineAt: new Date(Date.now() + 20 * 60_000), navigable: true, itemPlan: ["b1", "b2"], navCursor: null, navReview: false, stimulusPlays: {} };
    const snapshotOf = (id: string, part: string, label: string) => {
      const { item, set } = tagged(id, "B1", part, "MATCH");
      return { ...item, key: item.answerKey, stimulus: null, teil: { setId: `set-${id}`, setKey: set.key, source: set.source, part, format: set.format, title: set.title, instruction: set.instruction, order: 1, candidateLabel: label } };
    };
    const rows = [
      { id: "r1", sequence: 1, snapshot: snapshotOf("b1", "L1", "Teil 1"), answer: null, flagged: false },
      { id: "r2", sequence: 2, snapshot: snapshotOf("b2", "L2", "Teil 2"), answer: null, flagged: false },
    ];
    fake.results = [
      [h.attempt],
      [doneRun("GRAMMAR", 1, -0.3), reading],
      [doneRun("GRAMMAR", 1, -0.3)],
      [reading],
      // serveWholePlan finds the whole plan served; the view reads the run, its rows, the item on screen and its recording.
      [reading],
      [{ itemId: "b1" }, { itemId: "b2" }],
      [reading],
      rows,
      [{ response: { id: "r1", sequence: 1, itemSnapshot: rows[0].snapshot, presentation: {}, answer: null }, run: reading }],
      [],
    ];
    const state = await loadState(placementCtx());
    expect(state.current?.nav?.entries.map((e) => e.part)).toEqual(["Teil 1", "Teil 2"]);
  });

  it("labels a one-way section's next set by the sets served before it", async () => {
    const speaking = { id: "run-SPEAKING", section: "SPEAKING", orderIndex: 5, startedAt: T0, deadlineAt: new Date(Date.now() + 9 * 60_000), submittedAt: null, navigable: false, itemPlan: ["s1", "s2"] };
    const firstSnap = { section: "SPEAKING", teil: { setId: "set-s1", part: "S1", candidateLabel: "Teil 1" } };
    // The locked run, its responses (the first task answered), the snapshots served before, the next task's row, insert,
    // exposure, then no new row read back (the item is not rendered here).
    fake.results = [[speaking], [{ id: "resp1", sequence: 1, answeredAt: T0, notReached: false, itemSnapshot: firstSnap }], [{ snapshot: firstSnap }], [tagged("s2", "A1", "S2", "AUDIO", "SPEAKING")], [], [], []];
    expect(await ensureCurrentItem(placementCtx(), "run-SPEAKING")).toBeNull();
    expect(servedSnapshots().map((s) => [s.teil?.part, s.teil?.candidateLabel])).toEqual([["S2", "Teil 2"]]);
  });
});

describe("closeSectionRun: a Teil placement section's estimate", () => {
  const ids = (n: number, p: string) => Array.from({ length: n }, (_, i) => `${p}${i + 1}`);
  const matching = (id: string, left: number, right: number, difficulty: number, sequence: number, score: number) => ({
    id,
    sequence,
    itemId: id,
    answeredAt: T0,
    notReached: false,
    score,
    answer: { matches: { l1: "r1" } },
    itemSnapshot: {
      id,
      section: "READING",
      level: "B1",
      difficulty,
      type: "MATCHING",
      skillTag: "reading.gist",
      stimulusId: null,
      orderInStimulus: 0,
      prompt: "",
      content: { kind: "MATCHING", left: ids(left, "l").map((x) => ({ id: x, text: x })), right: ids(right, "r").map((x) => ({ id: x, text: x })) },
      key: { kind: "MATCHING", pairs: {} },
      rubric: null,
      points: 1,
      stimulus: null,
    } as unknown as ItemSnapshot,
  });

  it("writes the posterior of the Teil observations from the placement prior (B1, sd 1.5), and its trajectory", async () => {
    const rows = [matching("m1", 8, 10, -0.5, 1, 0.75), matching("m2", 10, 12, 0.5, 2, 0.3)];
    const run = { id: "run-R", attemptId: "att1", section: "READING", navigable: true, itemPlan: ["m1", "m2"], stopReason: null };
    fake.results = [[run], [{ exam: { blueprintSnapshot: placementConfig(), mode: "PLACEMENT", claimedLevel: null } }], rows, rows];
    await closeSectionRun("run-R", "SUBMIT");
    const expected = teilPlacementPosterior(rows, { mean: -0.5, sd: 1.5 });
    const closed = written("set").find((x) => "thetaMean" in x)!;
    expect(closed.thetaMean as number).toBeCloseTo(expected.mean, 6);
    expect(closed.thetaSd as number).toBeCloseTo(expected.sd, 6);
    const trajectory = written("set").filter((x) => "thetaAfter" in x);
    expect(trajectory).toHaveLength(2);
    expect(trajectory[1].thetaAfter as number).toBeCloseTo(expected.mean, 6);
    expect(h.recomputed).toEqual(["att1"]);
  });

  it("keeps an old placement run on the old estimate", async () => {
    const rows = [matching("m1", 8, 10, -0.5, 1, 0.75), matching("m2", 10, 12, 0.5, 2, 0.3)];
    const run = { id: "run-R", attemptId: "att1", section: "READING", navigable: true, itemPlan: ["m1", "m2"], stopReason: null };
    fake.results = [[run], [{ exam: { blueprintSnapshot: defaultBlueprint("PLACEMENT"), mode: "PLACEMENT", claimedLevel: null } }], rows, rows];
    await closeSectionRun("run-R", "SUBMIT");
    const closed = written("set").find((x) => "thetaMean" in x)!;
    // Today's estimate counts a matching item as one answer, so it differs from the Teil one.
    expect(closed.thetaMean as number).not.toBeCloseTo(teilPlacementPosterior(rows, { mean: -0.5, sd: 1.5 }).mean, 3);
  });
});

describe("loadState: a Teil placement's clocks and amounts", () => {
  it("announces each section by its longest route and the sum of those as the total before consent", async () => {
    h.consented = false;
    fake.results = [[]];
    const state = await loadState(placementCtx());
    expect(state.step).toBe("CONSENT");
    expect(state.estimatedMinutes).toBe(110);
    // Objective sections are announced by their parts, never by a number of questions a drawn set may not hold.
    expect(state.sections.map((s) => [s.section, s.minutes, s.itemsLabel, s.navigable, s.parts?.map((p) => p.label).join(",") ?? null])).toEqual([
      ["GRAMMAR", 23, "2", true, "Teil 1,Teil 2"],
      ["READING", 30, "2", true, "Teil 1,Teil 2"],
      ["LISTENING", 22, "2", true, "Teil 1,Teil 2"],
      ["WRITING", 25, "1", true, null],
      ["SPEAKING", 10, "2", false, null],
    ]);
    // The welcome list never under-states: each section is its longest route, and the header is their sum.
    const longest = teilPlacementSections(freezeTeilPlacement());
    expect(state.sections.map((s) => [s.section, s.minutes])).toEqual(longest.map((s) => [s.section, s.durationMinutes]));
    expect(state.estimatedMinutes).toBe(longest.reduce((sum, s) => sum + s.durationMinutes, 0));
    expect("teil" in state).toBe(false);
    expect(state.sections.every((s) => !("omittedParts" in s))).toBe(true);
  });

  it("routes the sections not started from the grammar estimate, and shows a started section its run's clock", async () => {
    h.consented = false;
    fake.results = [[h.attempt], [doneRun("GRAMMAR", 1, -2.3)]];
    const after = await loadState(placementCtx());
    // -2.3: reading A1 + A2 (8 + 10 minutes, two parts); writing and speaking at A1 (one task, two tasks).
    expect(after.sections.map((s) => [s.section, s.minutes, s.itemsLabel])).toEqual([
      ["GRAMMAR", 20, "2"],
      ["READING", 18, "2"],
      ["LISTENING", 16, "2"],
      ["WRITING", 20, "1"],
      ["SPEAKING", 7, "2"],
    ]);

    fake.results = [[h.attempt], [doneRun("GRAMMAR", 1, -0.3)]];
    const b1 = await loadState(placementCtx());
    expect(b1.sections.find((s) => s.section === "READING")).toMatchObject({ minutes: 27, itemsLabel: "2" });
    // 0.7 places speaking at B2: one monologue part.
    fake.results = [[h.attempt], [doneRun("GRAMMAR", 1, 0.7)]];
    const b2 = await loadState(placementCtx());
    expect(b2.sections.find((s) => s.section === "SPEAKING")).toMatchObject({ minutes: 8, itemsLabel: "1" });
  });

  it("leaves an old placement's state as it was", async () => {
    h.consented = false;
    const config = defaultBlueprint("PLACEMENT");
    const state = await loadState(ctxWith(config));
    expect(state.estimatedMinutes).toBe(config.sections.filter((s) => s.enabled).reduce((n, s) => n + s.durationMinutes, 0));
    expect(state.sections.map((s) => s.minutes)).toEqual(config.sections.filter((s) => s.enabled).map((s) => s.durationMinutes));
    expect(state.sections.every((s) => !("parts" in s))).toBe(true);
    expect(fake.calls).toEqual([]);
  });
});
