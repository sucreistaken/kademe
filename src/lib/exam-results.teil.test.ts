import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * A Teil exam through `recomputeResult`, `openGradings`, `runGrading` and `finalizeResult` (plan 2026-12-04, P2): the
 * database and the model are mocked, so this checks what the functions read and write, not SQL. The numbers are tested
 * in exam/teil/computed.test.ts, the prompt and the checks in exam/teil/rubric-grading.test.ts. Invented content only.
 */

const h = vi.hoisted(() => ({
  /** Rows each awaited statement answers, in order. */
  results: [] as unknown[][],
  inserts: [] as Array<Record<string, unknown>>,
  conflicts: [] as Array<Record<string, unknown>>,
  updates: [] as Array<Record<string, unknown>>,
  enqueued: [] as string[],
  callJson: vi.fn(),
}));

vi.mock("@/db", () => {
  const statement = () => {
    const chain: Record<string, unknown> = {};
    for (const name of ["from", "leftJoin", "innerJoin", "where", "limit", "onConflictDoNothing", "returning", "orderBy"]) chain[name] = () => chain;
    chain.values = (values: Record<string, unknown>) => {
      h.inserts.push(values);
      return chain;
    };
    chain.onConflictDoUpdate = (config: Record<string, unknown>) => {
      h.conflicts.push(config);
      return chain;
    };
    chain.set = (values: Record<string, unknown>) => {
      h.updates.push(values);
      return chain;
    };
    chain.then = (resolve: (rows: unknown[]) => unknown, reject?: (e: unknown) => unknown) => Promise.resolve(h.results.shift() ?? []).then(resolve, reject);
    return chain;
  };
  return { db: { select: statement, insert: statement, update: statement } };
});
vi.mock("@/lib/ai-runs", () => ({ callJson: h.callJson }));
vi.mock("@/lib/queue", () => ({
  enqueueGrading: async (id: string) => {
    h.enqueued.push(id);
  },
}));

import { finalizeResult, openGradings, RECORDING_NOT_ATTACHED_ERROR, recomputeResult, reopenGradingForMedia, runGrading, TEIL_PART_MISSING_ERROR } from "./exam-results";
import type { ComputedResult } from "./exam/result";
import { buildTeilComputed, type TeilResponseView } from "./exam/teil/computed";
import { freezeTeil } from "./exam/teil/config";
import { teilCloseEntry, TEIL_CLOSE_KEY } from "./exam/teil/overrides";
import { TEIL_RUBRIC_CRITERIA } from "./exam/teil/rubric";
import { FORM_SKILL_TAG, type ItemSnapshot } from "./exam/types";

const TEIL = freezeTeil("VERIFICATION", "A1", ["H", "W", "S"]);
const config = { sections: [], autoRelease: true, teil: TEIL };
const finalConfig = { sections: [], autoRelease: false, teil: freezeTeil("FINAL", "A1", ["H", "W", "S"]) };

const attempt = (over: Record<string, unknown> = {}) => ({ id: "att-1", assessmentId: "as-1", completedAt: new Date("2026-12-04T10:00:00Z"), terminatedAt: null, ...over });
const head = (over: { attempt?: Record<string, unknown>; mode?: string; snapshot?: unknown } = {}) => [
  { attempt: attempt(over.attempt), exam: { mode: over.mode ?? "LEVEL_VERIFICATION", claimedLevel: "A1", blueprintSnapshot: over.snapshot ?? config } },
];

const tag = (part: string, format: string) => ({ setId: `set-${part}`, setKey: `key-${part}`, source: "PUBLISHER", part, format, title: "T", instruction: "Lesen Sie und antworten Sie.", order: 1 });
const base = { id: "i", level: "A1", difficulty: 0, stimulusId: null, orderInStimulus: 0, points: 1, stimulus: null, skillTag: "x" };
const mc3 = { ...base, section: "LISTENING", type: "SINGLE_CHOICE", prompt: "Was stimmt?", rubric: null, content: { kind: "CHOICE", options: ["a", "b", "c"].map((id) => ({ id, text: id })) }, key: { kind: "CHOICE", correct: ["a"] }, teil: tag("H1", "MC3") } as unknown as ItemSnapshot;
const form = {
  ...base,
  section: "WRITING",
  type: "GAP_FILL",
  skillTag: FORM_SKILL_TAG,
  prompt: "Name: {{g1}} Ort: {{g2}}",
  rubric: null,
  content: { kind: "GAP", gaps: [{ id: "g1" }, { id: "g2" }] },
  key: { kind: "GAP", answers: { g1: ["Lena"], g2: ["Bremen"] } },
  teil: tag("W1", "FORM"),
} as unknown as ItemSnapshot;
const LEITPUNKTE = ["Dank", "Zusage", "Frage"];
const writingSnap = {
  ...base,
  section: "WRITING",
  type: "WRITING_PROMPT",
  prompt: "Ihre Freundin lädt Sie ein. Antworten Sie ihr.",
  rubric: { contentPoints: LEITPUNKTE, register: "informell (du)" },
  content: { kind: "WRITING", aboutWords: 40 },
  key: { kind: "NONE" },
  teil: tag("W2", "TEXT"),
} as unknown as ItemSnapshot;
const speakingSnap = {
  ...base,
  section: "SPEAKING",
  type: "SPEAKING_PROMPT",
  prompt: "Stellen Sie sich vor.",
  rubric: { contentPoints: ["Name", "Wohnort"] },
  content: { kind: "SPEAKING", thinkSeconds: 30, answerSeconds: 60, maxTakes: 1, steps: [{ text: "Wie heißen Sie?", answerSeconds: 30 }, { text: "Wo wohnen Sie?", answerSeconds: 30 }] },
  key: { kind: "NONE" },
  teil: tag("S1", "AUDIO"),
} as unknown as ItemSnapshot;

const TEXT = "Liebe Mia, danke für die Einladung! Ich komme gern am Samstag. Soll ich einen Kuchen mitbringen? Viele Grüße, Ben";
const reply = (scoring: "W_TEXT" | "S_MONOLOGUE", band = 3) => ({
  response: {
    text: JSON.stringify({
      contentPoints: (scoring === "W_TEXT" ? LEITPUNKTE : ["Name", "Wohnort"]).map((point) => ({ point, done: "YES", evidence: "" })),
      criteria: TEIL_RUBRIC_CRITERIA[scoring].map((id) => ({ id, band, rationale: `Begründung ${id}.` })),
      advice: "Nebensätze mit weil üben.",
    }),
    model: "gemini-test",
  },
  runId: "run-ai-1",
});

beforeEach(() => {
  h.results = [];
  h.inserts = [];
  h.conflicts = [];
  h.updates = [];
  h.enqueued = [];
  h.callJson.mockReset();
});

// ---------------------------------------------------------------------------

describe("recomputeResult for a Teil exam", () => {
  const runs = [
    { id: "run-H", section: "LISTENING", submittedAt: new Date("2026-12-04T09:00:00Z"), completion: "COMPLETE" },
    { id: "run-W", section: "WRITING", submittedAt: new Date("2026-12-04T09:30:00Z"), completion: "COMPLETE" },
  ];
  const responses = [
    { id: "h1", sectionRunId: "run-H", sequence: 1, itemSnapshot: mc3, answer: { choiceIds: ["a"] }, score: 1, notReached: false },
    { id: "f1", sectionRunId: "run-W", sequence: 1, itemSnapshot: form, answer: { gaps: { g1: "Lena", g2: "Bremen" } }, score: 1, notReached: false },
    { id: "w1", sectionRunId: "run-W", sequence: 2, itemSnapshot: writingSnap, answer: { text: TEXT }, score: null, notReached: false },
  ];
  const proposal = { kind: "TEIL_RUBRIC", scoring: "W_TEXT", criteria: TEIL_RUBRIC_CRITERIA.W_TEXT.map((id) => ({ id, band: 4, rationale: "r" })), advice: "a" };
  /** What the Teil recompute reads, in order: the attempt, the stored result, the owner, runs, responses, gradings, acceptances. */
  const queue = (over: { head?: unknown[]; stored?: unknown[]; gradings?: unknown[] } = {}) => {
    h.results = [over.head ?? head(), over.stored ?? [], [{ orgId: "org-1" }], runs, responses, over.gradings ?? [{ itemResponseId: "w1", status: "AI_PROPOSED", teilProposal: proposal, teilBands: null }], []];
  };

  it("writes the 200-point rule as computed.teil, with no CEFR level, and never finalizes by itself", async () => {
    queue();
    const out = await recomputeResult("att-1");
    expect(h.inserts).toHaveLength(1);
    const written = h.inserts[0] as { attemptId: string; status: string; computed: ComputedResult };
    expect(written).toMatchObject({ attemptId: "att-1", status: "AWAITING_REVIEW" });
    // S was invited and never sat: the result is open, H and W are scored.
    expect(written.computed.teil).toMatchObject({ level: "A1", purpose: "VERIFICATION", open: true, outcome: null, notSat: ["S"] });
    expect(written.computed.teil!.skills.find((s) => s.skill === "W")).toMatchObject({ raw: 44, rawMax: 44 });
    expect(written.computed).toMatchObject({ overall: null, verification: null, pooled: null });
    expect(written.computed.skills.WRITING).toMatchObject({ level: null, decider: "AI", pending: false });
    expect(out).toEqual({ computed: written.computed, status: "AWAITING_REVIEW" });
    // The upsert never overwrites a result finalized meanwhile.
    expect(h.conflicts[0]).toMatchObject({ set: { status: "AWAITING_REVIEW", computed: written.computed }, setWhere: expect.anything() });
    expect(h.updates).toEqual([]);
  });

  it("runs a Teil final (a COURSE_TEST without course) on the Teil rule, not the course rule", async () => {
    queue({ head: head({ mode: "COURSE_TEST", snapshot: finalConfig }) });
    await recomputeResult("att-1");
    const written = h.inserts[0] as { computed: ComputedResult };
    expect(written.computed.teil?.purpose).toBe("FINAL");
    expect(written.computed.course).toBeUndefined();
  });

  it("is awaiting grading while an AI proposal is on its way, and in progress while the student is in the exam", async () => {
    queue({ gradings: [{ itemResponseId: "w1", status: "PENDING", teilProposal: null, teilBands: null }] });
    await recomputeResult("att-1");
    expect(h.inserts[0]).toMatchObject({ status: "AWAITING_GRADING" });

    h.inserts = [];
    queue({ head: head({ attempt: { completedAt: null } }) });
    await recomputeResult("att-1");
    expect(h.inserts[0]).toMatchObject({ status: "IN_PROGRESS" });
  });

  it("never rewrites a FINAL result (D16)", async () => {
    queue({ stored: [{ status: "FINAL", computed: { teil: { outcome: "PASS" } }, skillOverrides: {} }] });
    expect(await recomputeResult("att-1")).toBeUndefined();
    expect(h.inserts).toEqual([]);
    expect(h.conflicts).toEqual([]);
  });

  it("reads the teacher's close from skill_overrides", async () => {
    const close = { [TEIL_CLOSE_KEY]: teilCloseEntry({ as: "NOT_PASSED", reason: "Nicht erschienen", userId: "t-1" }) };
    queue({ stored: [{ status: "AWAITING_REVIEW", skillOverrides: close }] });
    await recomputeResult("att-1");
    expect((h.inserts[0] as { computed: ComputedResult }).computed.teil).toMatchObject({ outcome: "FAIL", closedAs: "NOT_PASSED", open: false });
  });

  it("computes without writing on a dry run", async () => {
    queue();
    const out = await recomputeResult("att-1", { dryRun: true });
    expect(out?.computed.teil?.open).toBe(true);
    expect(h.inserts).toEqual([]);
  });

  it("leaves an exam without teil on the old path", async () => {
    // A level verification without teil: runs, then the stored result; the verification verdict, no Teil result.
    const passRules = { overallAtLeastClaimed: false, minSkillOffset: null, requiredSkills: [], minHoldProbability: null };
    h.results = [head({ snapshot: { sections: [], passRules, autoRelease: false } }), [], []];
    await recomputeResult("att-1", { finalize: false });
    const written = h.inserts[0] as { computed: ComputedResult };
    expect(written.computed.teil).toBeUndefined();
    expect(written.computed.verification).not.toBeNull();
    expect(h.conflicts[0]).not.toHaveProperty("setWhere");
  });
});

// ---------------------------------------------------------------------------

describe("openGradings for a Teil exam", () => {
  const row = (id: string, itemSnapshot: unknown, answer: unknown, examSnapshot: unknown = config) => ({ id, sectionRunId: "run-1", itemSnapshot, answer, examMode: "LEVEL_VERIFICATION", examSnapshot });

  it("proposes band 0 in every criterion by rule for an empty speaking task, without a level", async () => {
    // the responses; the check for a started recording (none); the insert.
    h.results = [[row("resp-s", speakingSnap, null)], []];
    await openGradings("run-1");
    expect(h.inserts).toHaveLength(1);
    const inserted = h.inserts[0] as { teilProposal: { byRule: string; criteria: Array<{ band: number }>; contentPoints: Array<{ done: string }> } } & Record<string, unknown>;
    expect(inserted).toMatchObject({ itemResponseId: "resp-s", status: "AI_PROPOSED", aiModel: "rule" });
    expect(inserted.teilProposal.byRule).toBe("EMPTY");
    expect(inserted.teilProposal.criteria.map((c) => c.band)).toEqual([0, 0, 0, 0, 0]);
    expect(inserted.teilProposal.contentPoints.map((r) => r.done)).toEqual(["NO", "NO"]);
    expect(inserted).not.toHaveProperty("aiLevel");
    expect(inserted).not.toHaveProperty("courseProposal");
    expect(h.enqueued).toEqual([]);
  });

  it("hands a speaking task whose recording never got attached to the teacher, not a zero", async () => {
    h.results = [[row("resp-s", speakingSnap, null)], [{ id: "media-1" }]];
    await openGradings("run-1");
    expect(h.inserts[0]).toEqual({ itemResponseId: "resp-s", taskLevel: "A1", status: "AI_FAILED", aiError: RECORDING_NOT_ATTACHED_ERROR });
  });

  it("queues an answered writing task for the model and gives a form no grading row", async () => {
    h.results = [
      [row("resp-f", form, { gaps: { g1: "Lena" } }), row("resp-w", writingSnap, { text: TEXT })],
      // the writing task: its PENDING insert, then the input check (writing is ready at once)
      [{ id: "grading-w" }],
      [{ id: "resp-w", itemSnapshot: writingSnap, answer: { text: TEXT } }],
    ];
    await openGradings("run-1");
    expect(h.inserts).toHaveLength(1);
    expect(h.inserts[0]).toMatchObject({ itemResponseId: "resp-w", status: "PENDING" });
    expect(h.enqueued).toEqual(["grading-w"]);
  });

  it("hands an empty task of a part the exam does not have to the teacher", async () => {
    const stray = { ...writingSnap, teil: tag("W9", "TEXT") };
    h.results = [[row("resp-w", stray, null)]];
    await openGradings("run-1");
    expect(h.inserts[0]).toMatchObject({ status: "AI_FAILED", aiError: TEIL_PART_MISSING_ERROR });
  });
});

// ---------------------------------------------------------------------------

describe("runGrading for a Teil exam", () => {
  const gradingRow = (snapshot: unknown, answer: unknown, over: { mode?: string; snapshot?: unknown } = {}) => ({
    grading: { id: "grading-1", status: "PENDING", taskLevel: "A1" },
    response: { id: "resp-1", sectionRunId: "run-1", itemSnapshot: snapshot, answer },
    run: { id: "run-1" },
    attempt: { id: "attempt-1" },
    assessment: { locale: "tr" },
    exam: { mode: over.mode ?? "LEVEL_VERIFICATION", blueprintSnapshot: over.snapshot ?? config },
    org: { id: "org-1" },
  });

  it("stores the model's bands as teil_proposal, awaiting the teacher, with no level", async () => {
    h.results = [[gradingRow(writingSnap, { text: TEXT })]];
    h.callJson.mockResolvedValue(reply("W_TEXT"));
    expect(await runGrading("grading-1")).toEqual({ status: "PROPOSED", level: null });

    const [name, schema, messages, meta, options] = h.callJson.mock.calls[0];
    expect(name).toBe("teil_rubric");
    expect(JSON.stringify(schema)).toContain("task_content");
    const [system, user] = messages as Array<{ content: string }>;
    expect(system.content).toContain("Schreiben 2");
    // "circa 40 Wörter" read through writing-length.ts, never made into a range.
    expect(user.content).toContain("Verlangter Umfang: circa 40 Wörter");
    expect(user.content).toContain("Anweisung zu diesem Teil:");
    expect(user.content).toContain(TEXT);
    expect(meta).toEqual({ orgId: "org-1", purpose: "TEIL_RUBRIC", inputRef: "item_response:resp-1" });
    expect(options).toMatchObject({ maxTokens: expect.any(Number) });

    const proposed = h.updates.find((u) => u.status === "AI_PROPOSED") as Record<string, unknown>;
    expect(proposed).toMatchObject({ aiRunId: "run-ai-1", aiModel: "gemini-test", aiError: null });
    for (const key of ["aiLevel", "aiProposal", "courseProposal", "finalLevel", "teilBands"]) expect(proposed).not.toHaveProperty(key);
    const proposal = proposed.teilProposal as { scoring: string; criteria: Array<{ id: string; band: number | null }>; wordCount: number };
    expect(proposal.scoring).toBe("W_TEXT");
    expect(proposal.criteria.map((c) => c.band)).toEqual([3, 3, 3, 3, 3]);
    expect(proposal.wordCount).toBeGreaterThan(10);
  });

  it("grades a Teil final as Teil, not as a course test", async () => {
    h.results = [[gradingRow(writingSnap, { text: TEXT }, { mode: "COURSE_TEST", snapshot: finalConfig })]];
    h.callJson.mockResolvedValue(reply("W_TEXT"));
    await runGrading("grading-1");
    expect(h.callJson.mock.calls[0][0]).toBe("teil_rubric");
  });

  it("proposes a speaking task from its transcript, with its sub-questions, and intelligibility left to the teacher", async () => {
    h.results = [[gradingRow(speakingSnap, { mediaAssetId: "m1" })], [{ text: "Ich heiße Ali und wohne in Köln.", words: [{ text: "Ich", startMs: 0, endMs: 300 }], durationMs: 8000 }]];
    h.callJson.mockResolvedValue(reply("S_MONOLOGUE", 4));
    expect(await runGrading("grading-1")).toEqual({ status: "PROPOSED", level: null });
    const user = (h.callJson.mock.calls[0][2] as Array<{ content: string }>)[1].content;
    expect(user).toContain("1. Wie heißen Sie?");
    expect(user).toContain("Ich heiße Ali und wohne in Köln.");
    const proposal = (h.updates.find((u) => u.status === "AI_PROPOSED") as { teilProposal: { criteria: Array<{ id: string; band: number | null }> } }).teilProposal;
    expect(proposal.criteria.find((c) => c.id === "intelligibility")?.band).toBeNull();
    expect(proposal.criteria.find((c) => c.id === "lexis")?.band).toBe(4);
  });

  it("waits for a recording whose transcript is not there yet", async () => {
    h.results = [[gradingRow(speakingSnap, { mediaAssetId: "m1" })], []];
    expect(await runGrading("grading-1")).toEqual({ status: "SKIPPED", reason: "transcript not ready" });
    expect(h.callJson).not.toHaveBeenCalled();
    expect(h.updates).toEqual([]);
  });

  it("closes the grading as AI_FAILED with no bands, never a zero, when the model's answers cannot be used", async () => {
    h.results = [[gradingRow(writingSnap, { text: TEXT })]];
    h.callJson.mockResolvedValue({ response: { text: "kein JSON", model: "gemini-test" }, runId: "run-ai-1" });
    const outcome = await runGrading("grading-1");
    expect(outcome.status).toBe("FAILED");
    expect(h.callJson).toHaveBeenCalledTimes(2);
    const closing = h.updates.find((u) => u.status === "AI_FAILED") as Record<string, unknown>;
    expect(closing).toMatchObject({ aiRunId: "run-ai-1", aiModel: "gemini-test" });
    expect(String(closing.aiError)).toContain("unparseable");
    expect(closing).not.toHaveProperty("teilProposal");
    expect(h.updates.some((u) => u.status === "AI_PROPOSED")).toBe(false);
  });

  it("hands a task of a part the exam does not have to the teacher, without a model call", async () => {
    h.results = [[gradingRow({ ...writingSnap, teil: tag("W9", "TEXT") }, { text: TEXT })]];
    expect(await runGrading("grading-1")).toEqual({ status: "FAILED", reason: TEIL_PART_MISSING_ERROR });
    expect(h.callJson).not.toHaveBeenCalled();
  });

  it("lets a provider failure through, so the queue retries and the grading stays pending", async () => {
    h.results = [[gradingRow(writingSnap, { text: TEXT })]];
    h.callJson.mockRejectedValue(new Error("AI_UNAVAILABLE"));
    await expect(runGrading("grading-1")).rejects.toThrow("AI_UNAVAILABLE");
    expect(h.updates).toEqual([]);
  });
});

describe("reopenGradingForMedia", () => {
  it("clears a Teil proposal too, so a late recording is graded afresh", async () => {
    await reopenGradingForMedia("resp-1");
    for (const u of h.updates) expect(u).toMatchObject({ status: "PENDING", teilProposal: null });
  });
});

// ---------------------------------------------------------------------------

describe("finalizeResult for a Teil exam", () => {
  const ended = new Date("2026-12-04T10:00:00Z");
  const hRun = { id: "run-H", section: "LISTENING" as const, submittedAt: ended, completion: "COMPLETE" };
  const listening = (right: number, short?: string): TeilResponseView[] => [
    ...Array.from({ length: 3 }, (_, i) => ({ id: `mc${i}`, sectionRunId: "run-H", sequence: i + 1, itemSnapshot: mc3, answer: { choiceIds: [i < right ? "a" : "b"] }, score: i < right ? 1 : 0, notReached: false })),
    ...(short === undefined
      ? []
      : [
          {
            id: "sh",
            sectionRunId: "run-H",
            sequence: 9,
            itemSnapshot: { ...mc3, type: "SHORT_TEXT", content: { kind: "SHORT_TEXT", maxChars: 40 }, key: { kind: "SHORT_TEXT", accepted: ["Kino"] }, teil: tag("H2", "SHORT") } as unknown as ItemSnapshot,
            answer: { text: short },
            score: 0,
            notReached: false,
          },
        ]),
  ];
  const computed = (input: { modules: Array<"H" | "W">; responses: TeilResponseView[]; overrides?: Record<string, ReturnType<typeof teilCloseEntry>> }) =>
    buildTeilComputed({ teil: freezeTeil("VERIFICATION", "A1", input.modules), runs: [hRun], responses: input.responses, gradings: [], acceptances: {}, skillOverrides: input.overrides ?? null, ended: true });
  /** finalizeResult reads: the result, the exam config, the attempt; then the update answers. */
  const queueFinal = (stored: Record<string, unknown>, frozen: unknown[] = [{ id: "res-1" }]) => {
    h.results = [[stored], [{ config }], [{ id: "att-1", integrityOutcome: null, integritySummary: null, terminatedAt: null }], frozen];
  };

  it("freezes the pass / fail of a result the teacher closed as partial, with no level and no skills", async () => {
    const overrides = { [TEIL_CLOSE_KEY]: teilCloseEntry({ as: "PARTIAL", reason: "Schreiben nicht abgelegt", userId: "t-1" }) };
    const c = computed({ modules: ["H", "W"], responses: listening(3), overrides });
    expect(c.teil).toMatchObject({ outcome: "PASS", closedAs: "PARTIAL" });
    queueFinal({ computed: c, finalizedAt: null, skillOverrides: overrides });
    expect(await finalizeResult("att-1", "teacher-1", null)).toEqual({ ok: true });
    expect(h.updates[0]).toMatchObject({ status: "FINAL", finalOverall: null, finalSkills: {}, finalOutcome: "PASS", finalizedBy: "teacher-1" });
  });

  it("refuses an open result", async () => {
    const c = computed({ modules: ["H", "W"], responses: listening(3) });
    expect(c.teil?.open).toBe(true);
    queueFinal({ computed: c, finalizedAt: null, skillOverrides: {} });
    expect(await finalizeResult("att-1", "teacher-1", null)).toEqual({ ok: false, code: "NOT_READY" });
    expect(h.updates).toEqual([]);
  });

  it("refuses while unmatched short answers could change the outcome and nobody checked them", async () => {
    // 2 of 4 right: 20 of 40, a fail; counting "Kinos" right gives 30, a pass.
    const c = computed({ modules: ["H"], responses: listening(2, "Kinos") });
    expect(c.teil?.shortCheck).toEqual({ unmatched: 1, decisive: true, checked: false });
    queueFinal({ computed: c, finalizedAt: null, skillOverrides: {} });
    expect(await finalizeResult("att-1", "teacher-1", null)).toEqual({ ok: false, code: "NOT_READY" });
  });

  it("is never done by the engine (D9)", async () => {
    const c = computed({ modules: ["H"], responses: listening(3) });
    queueFinal({ computed: c, finalizedAt: null, skillOverrides: {} });
    expect(await finalizeResult("att-1", null, null)).toEqual({ ok: false, code: "NOT_READY" });
    expect(h.updates).toEqual([]);
  });

  it("refuses a second time, and loses a race as ALREADY_FINAL", async () => {
    const c = computed({ modules: ["H"], responses: listening(3) });
    queueFinal({ computed: c, finalizedAt: new Date(), skillOverrides: {} });
    expect(await finalizeResult("att-1", "teacher-1", null)).toEqual({ ok: false, code: "ALREADY_FINAL" });

    queueFinal({ computed: c, finalizedAt: null, skillOverrides: {} }, []);
    expect(await finalizeResult("att-1", "teacher-1", null)).toEqual({ ok: false, code: "ALREADY_FINAL" });
  });
});
