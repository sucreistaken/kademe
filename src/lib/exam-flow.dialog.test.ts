import { beforeEach, describe, expect, it, vi } from "vitest";
import { defaultBlueprint, type BlueprintConfig } from "@/lib/exam/blueprint";
import { freezeTeil, teilModuleMinutes, teilSnapshot, teilSpeakingMinutes } from "@/lib/exam/teil/config";
import { dialogExtraSeconds, isDialogPart } from "@/lib/exam/teil/dialog";
import { teilParts } from "@/lib/exam/teil/template";
import type { DrawableSet, TeilFormat, TeilLevel, TeilPlanRow, TeilSkill } from "@/lib/exam/teil/types";
import { policyFromPreset } from "@/lib/proctor/policy";
import type { DialogKey, ItemAnswer, ItemSnapshot } from "@/lib/exam/types";

/**
 * The candidate flow around a dialogue (plan 2026-12-04 step 6, P1.4) over the stand-in database of
 * src/server/create/test-fake-db.ts: autosaves and commits never write a dialogue's turns (the dialogue server owns
 * them), and the speaking module plans and times the dialogue parts of a new invitation while an old snapshot with
 * deferred dialogue parts plans and times exactly as before. All content is invented.
 */
const fake = vi.hoisted(() => ({ results: [] as unknown[], calls: [] as Array<[string, unknown[]]> }));
vi.mock("@/db", async () => ({ db: (await import("@/server/create/test-fake-db")).proxyDb(fake) }));

const h = vi.hoisted(() => ({
  attempt: {} as Record<string, unknown>,
  stock: { sets: [] as unknown[], rows: [] as unknown[] },
  loadCalls: [] as unknown[][],
}));
vi.mock("@/lib/candidate-context", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/candidate-context")>()),
  currentAttempt: async () => ({ attempt: h.attempt, finished: false }),
  hasConsented: async () => true,
}));
vi.mock("@/server/exam-exposure", () => ({
  seenBy: async () => ({ itemIds: new Set(), stimulusIds: new Set() }),
  courseFormsSeenBy: async () => new Map(),
  teilSetsSeenBy: async () => new Map(),
}));
vi.mock("@/server/teil-sets", () => ({
  loadServableSets: async (...args: unknown[]) => {
    h.loadCalls.push(args);
    return h.stock;
  },
}));
vi.mock("@/lib/exam-results", () => ({ recomputeResult: async () => undefined }));
vi.mock("@/server/student-analysis", () => ({ loadStudentAnalysis: async () => null }));

import { commitAnswer, sanitizeAnswer, saveDraft, startSection, type ExamCandidateContext } from "./exam-flow";

const T0 = new Date("2026-12-04T08:00:00Z");

function ctxFor(level: TeilLevel, modules: TeilSkill[], deferDialogue: boolean): ExamCandidateContext {
  const base = defaultBlueprint("LEVEL_VERIFICATION");
  base.proctoring = policyFromPreset("OFF");
  const defer = deferDialogue ? teilParts(level).filter(isDialogPart).map((p) => p.id) : [];
  const config: BlueprintConfig = teilSnapshot(base, freezeTeil("VERIFICATION", level, modules, { defer }));
  return {
    link: { id: "link1", status: "IN_PROGRESS", expiresAt: new Date(Date.now() + 7 * 86_400_000), notBefore: null, firstSeenIp: null },
    assessment: { id: "a1", orgId: "o1", solution: "LANGUAGE_EXAM", blueprintId: "bp1", examName: "Teil", mode: "LEVEL_VERIFICATION", claimedLevel: level, config },
    candidate: { id: "c1", fullName: "Deniz Kaya", email: "deniz@ornek.com", phone: null, location: null },
    orgName: "Campus German",
    locale: "de",
  } as unknown as ExamCandidateContext;
}

const set = (key: string, level: TeilLevel, part: string, format: TeilFormat): DrawableSet => ({ id: `set-${key}`, key, level, part, format, source: "AI" });
const row = (id: string, setKey: string): TeilPlanRow => ({ id, setId: `set-${setKey}`, teilOrder: 1, orderInStimulus: 0 });
const runWritten = () => fake.calls.filter(([m]) => m === "values").map(([, a]) => a[0] as Record<string, unknown>).find((v) => v.section === "SPEAKING")!;
const minutesOf = (run: Record<string, unknown>) => ((run.deadlineAt as Date).getTime() - (run.startedAt as Date).getTime()) / 60_000;
const loadedParts = () => (h.loadCalls[0][1] as Array<{ id: string }>).map((p) => p.id);

const KEY: DialogKey = {
  kind: "DIALOG",
  voice: "C",
  turns: Array.from({ length: 5 }, (_, k) => ({ line: { say: `Zeile ${k + 1} von Jonas, ganz kurz gesagt.`, audioKey: `bank/audio/j${k}.mp3`, audioMs: 20_000 } })),
};
const dialogueContent = { kind: "SPEAKING", thinkSeconds: 60, answerSeconds: 150, maxTakes: 1, dialog: { partner: "Jonas", turns: KEY.turns.map(() => ({ answerSeconds: 30 })) } } as const;
const talk = (thinkSeconds: number, answerSeconds: number) => ({ content: { kind: "SPEAKING", thinkSeconds, answerSeconds, maxTakes: 1 }, key: { kind: "NONE" } });

const dialogueSnapshot: ItemSnapshot = {
  id: "d1",
  section: "SPEAKING",
  level: "A2",
  difficulty: 0,
  type: "SPEAKING_PROMPT",
  skillTag: "speaking.dialogue",
  stimulusId: null,
  orderInStimulus: 0,
  prompt: "Planen Sie mit Jonas einen Ausflug.",
  content: { ...dialogueContent, dialog: { ...dialogueContent.dialog, turns: [...dialogueContent.dialog.turns] } },
  key: KEY,
  rubric: null,
  points: 1,
  stimulus: null,
};
const stored: ItemAnswer = { turns: [{ partner: { line: "DEFAULT", reason: "NO_ALT", from: null, ms: 0, at: "2026-12-04T10:00:00.000Z", serves: 1 }, mediaAssetId: "m0" }, { partner: { line: "ALT", reason: "MATCH", from: "TRANSCRIPT", ms: 900, at: "2026-12-04T10:01:00.000Z", serves: 1 } }] };

beforeEach(() => {
  fake.results = [];
  fake.calls = [];
  h.attempt = { id: "att1", assessmentId: "a1", startedAt: T0, deviceCheckedAt: T0, secondSittingCheckedAt: null, completedAt: null, terminatedAt: null, terminationReason: null };
  h.stock = { sets: [], rows: [] };
  h.loadCalls = [];
});

describe("a dialogue's answer is written only by the dialogue server", () => {
  it("sanitizeAnswer keeps the stored turns and ignores the client's text, typed alternative and turns", () => {
    const raw = { text: "getippt", usedTextAlternative: true, turns: [{ text: "gefälscht", partner: { line: "ALT" } }], mediaAssetId: "evil" };
    expect(sanitizeAnswer(dialogueSnapshot, raw, stored)).toEqual(stored);
    expect(sanitizeAnswer(dialogueSnapshot, raw, null)).toEqual({});
  });

  it("an autosave racing a turn's completion writes nothing, so the turn stored meanwhile stays", async () => {
    const response = { id: "ir1", itemSnapshot: dialogueSnapshot, answer: { turns: [stored.turns![0]] }, presentation: {} } as never;
    await saveDraft({} as ExamCandidateContext, response, { text: "x", usedTextAlternative: true });
    expect(fake.calls.filter(([m]) => m === "update" || m === "set")).toEqual([]);
  });

  it("the commit closes a dialogue without writing its answer (a recording may have landed after this request read it)", async () => {
    const response = { id: "ir1", itemSnapshot: dialogueSnapshot, answer: { turns: [stored.turns![0]] }, presentation: {} } as never;
    fake.results = [[{ id: "ir1" }]];
    await commitAnswer({} as ExamCandidateContext, { id: "sr1", navigable: false } as never, response, { text: "x" });
    const set = fake.calls.find(([m]) => m === "set")?.[1][0] as Record<string, unknown>;
    expect(set).toMatchObject({ score: null, isCorrect: null });
    expect(set.answeredAt).toBeInstanceOf(Date);
    expect("answer" in set).toBe(false);
  });

  it("a monologue still keeps its typed alternative and its recording", () => {
    const monologue = { ...dialogueSnapshot, key: { kind: "NONE" }, content: { kind: "SPEAKING", thinkSeconds: 30, answerSeconds: 60, maxTakes: 1 } } as ItemSnapshot;
    expect(sanitizeAnswer(monologue, { text: "getippt", usedTextAlternative: true }, { mediaAssetId: "m1" })).toEqual({ text: "getippt", mediaAssetId: "m1", usedTextAlternative: true });
  });
});

describe("startSection: the speaking module with dialogue parts", () => {
  const a2Stock = () => ({
    sets: [set("a2/s1", "A2", "S1", "AUDIO"), set("a2/s2", "A2", "S2", "AUDIO"), set("a2/s3", "A2", "S3", "DIALOG")],
    rows: [row("s1", "a2/s1"), row("s2", "a2/s2"), row("s3", "a2/s3")],
  });

  it("an old snapshot with S3 deferred plans S1 and S2 only, on the old clock", async () => {
    h.stock = a2Stock();
    const ctx = ctxFor("A2", ["S"], true);
    fake.results = [[], [talk(30, 60), talk(60, 120)]];
    expect(await startSection(ctx, 1)).toEqual({ ok: true });
    expect(loadedParts()).toEqual(["S1", "S2"]);
    const run = runWritten();
    expect(run.itemPlan).toEqual(["s1", "s2"]);
    const old = teilModuleMinutes(freezeTeil("VERIFICATION", "A2", ["S"], { defer: ["S3"] }), "S");
    expect(minutesOf(run)).toBe(teilSpeakingMinutes(old, [{ thinkSeconds: 30, answerSeconds: 60 }, { thinkSeconds: 60, answerSeconds: 120 }]));
    expect(old).toBe(9);
  });

  it("a new A2 invitation plans S1, S2 and the dialogue S3, timed with its partner audio and turn overhead", async () => {
    h.stock = a2Stock();
    fake.results = [[], [talk(300, 300), talk(60, 120), { content: dialogueContent, key: KEY }]];
    expect(await startSection(ctxFor("A2", ["S"], false), 1)).toEqual({ ok: true });
    expect(loadedParts()).toEqual(["S1", "S2", "S3"]);
    const run = runWritten();
    expect(run.itemPlan).toEqual(["s1", "s2", "s3"]);
    // 660 + 240 + (60 + 150 + 100 s of partner audio + 5 x 8 s) = 1250 s = 21 min; the flat minute would give 20.
    expect(dialogExtraSeconds(KEY)).toBe(140);
    expect(minutesOf(run)).toBe(21);
    expect(minutesOf(run)).toBeGreaterThanOrEqual(16);
  });

  it("a new A2 invitation with short tasks keeps the template's 16 minutes", async () => {
    h.stock = a2Stock();
    fake.results = [[], [talk(30, 60), talk(60, 120), { content: dialogueContent, key: { ...KEY, turns: KEY.turns.map((t) => ({ line: { ...t.line, audioMs: 4000 } })) } }]];
    await startSection(ctxFor("A2", ["S"], false), 1);
    expect(minutesOf(runWritten())).toBe(16);
  });

  it("B1 S4 (the follow-up of the presentation) is planned only when S2 drew a set", async () => {
    const b1 = (withS2: boolean) => ({
      sets: [set("b1/s1", "B1", "S1", "AUDIO"), ...(withS2 ? [set("b1/s2", "B1", "S2", "AUDIO")] : []), set("b1/s3", "B1", "S3", "DIALOG"), set("b1/s4", "B1", "S4", "DIALOG")],
      rows: [row("s1", "b1/s1"), ...(withS2 ? [row("s2", "b1/s2")] : []), row("s3", "b1/s3"), row("s4", "b1/s4")],
    });
    h.stock = b1(false);
    fake.results = [[], [talk(30, 60), { content: dialogueContent, key: KEY }]];
    await startSection(ctxFor("B1", ["S"], false), 1);
    expect(runWritten().itemPlan).toEqual(["s1", "s3"]);

    fake.calls = [];
    h.loadCalls = [];
    h.stock = b1(true);
    fake.results = [[], [talk(30, 60), talk(60, 180), { content: dialogueContent, key: KEY }, { content: dialogueContent, key: KEY }]];
    await startSection(ctxFor("B1", ["S"], false), 1);
    expect(runWritten().itemPlan).toEqual(["s1", "s2", "s3", "s4"]);
  });
});
