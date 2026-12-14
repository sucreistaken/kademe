import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DialogKey, DialogTurnAnswer, ItemAnswer, ItemSnapshot } from "@/lib/exam/types";
import type { Transcriber, TranscriptionInput, TranscriptionResult } from "@/lib/transcription";

/**
 * The dialogue turn server (plan 2026-12-04 step 6, P1.1) over an in-memory stand-in for the four tables it touches:
 * one item response whose answer is read and written under a row lock (transactions run one at a time, as `FOR
 * UPDATE` makes them), one media asset per turn, the transcripts and the `ai_runs`. A fake transcriber and clock.
 * All dialogue text is invented.
 */
const h = vi.hoisted(() => ({
  answer: {} as Record<string, unknown> | null,
  assets: new Map<string, { storageKey: string; mime: string; durationMs: number | null }>(),
  transcripts: [] as Array<Record<string, unknown>>,
  aiRuns: [] as Array<Record<string, unknown>>,
  answerWrites: 0,
  lockedReads: 0,
  /** The recording the next media lookup answers. */
  selectAsset: "",
  /** The section run's earlier item responses, as an unlocked read lists them (a follow-up part's presentation). */
  sectionRows: null as Array<Record<string, unknown>> | null,
}));

vi.mock("@/db", async () => {
  const { getTableName, is, Table } = await import("drizzle-orm");
  const nameOf = (t: unknown) => (t && is(t, Table) ? getTableName(t as never) : "");
  let queue: Promise<unknown> = Promise.resolve();
  const statement = (kind: "select" | "insert" | "update", table = "") => {
    const op = { kind, table, values: undefined as Record<string, unknown> | undefined, forUpdate: false, conflictIgnored: false };
    const chain: Record<string, unknown> = {};
    for (const name of ["leftJoin", "innerJoin", "where", "limit", "orderBy", "returning"]) chain[name] = () => chain;
    chain.from = (t: unknown) => ((op.table = nameOf(t)), chain);
    chain.for = () => ((op.forUpdate = true), chain);
    chain.values = (v: Record<string, unknown>) => ((op.values = v), chain);
    chain.set = (v: Record<string, unknown>) => ((op.values = v), chain);
    chain.onConflictDoNothing = () => ((op.conflictIgnored = true), chain);
    chain.then = (resolve: (rows: unknown[]) => unknown, reject?: (e: unknown) => unknown) => Promise.resolve(run(op)).then(resolve, reject);
    return chain;
  };
  const run = (op: { kind: string; table: string; values?: Record<string, unknown>; forUpdate: boolean }): unknown[] => {
    if (op.kind === "select" && op.table === "item_responses") {
      if (!op.forUpdate && h.sectionRows) return structuredClone(h.sectionRows);
      if (op.forUpdate) h.lockedReads += 1;
      return h.answer === null ? [] : [{ answer: structuredClone(h.answer) }];
    }
    if (op.kind === "update" && op.table === "item_responses") {
      h.answerWrites += 1;
      h.answer = structuredClone(op.values!.answer as Record<string, unknown>);
      return [];
    }
    if (op.kind === "select" && op.table === "media_assets") {
      const id = h.selectAsset;
      const a = h.assets.get(id);
      if (!a) return [];
      const t = h.transcripts.find((x) => x.mediaAssetId === id);
      return [{ ...a, transcript: t ? (t.text as string) : null }];
    }
    if (op.kind === "insert" && op.table === "transcripts") {
      if (h.transcripts.some((x) => x.mediaAssetId === op.values!.mediaAssetId)) return [];
      const row = { id: `t${h.transcripts.length + 1}`, ...op.values };
      h.transcripts.push(row);
      return [{ id: row.id }];
    }
    if (op.kind === "insert" && op.table === "ai_runs") {
      h.aiRuns.push({ ...op.values });
      return [{ id: `run${h.aiRuns.length}` }];
    }
    if (op.kind === "select" && op.table === "transcripts") {
      return h.transcripts.map((t) => ({ id: t.mediaAssetId, text: t.text }));
    }
    throw new Error(`unexpected ${op.kind} on ${op.table}`);
  };
  const tx = { select: () => statement("select"), update: (t: unknown) => statement("update", nameOf(t)), insert: (t: unknown) => statement("insert", nameOf(t)) };
  const db = {
    ...tx,
    // One transaction at a time: what the row lock does to two requests on the same item response.
    transaction: (fn: (t: typeof tx) => Promise<unknown>) => {
      const next = queue.then(() => fn(tx));
      queue = next.catch(() => undefined);
      return next;
    },
  };
  return { db };
});
vi.mock("@/lib/storage", () => ({ getStorage: () => ({ getSignedUrl: async () => "https://store.example/signed?expires=1&sig=abc" }) }));
const graded = vi.hoisted(() => ({ ids: [] as string[] }));
vi.mock("@/lib/exam-results", () => ({
  gradeAfterTranscript: async (id: string) => {
    graded.ids.push(id);
  },
}));

import { DIALOG_LINE_SERVES, attachDialogRecording, closeDialogTurn, decideDialogBranch, dialogBranchBudgetMs, liveMoveText, serveDialogTurn, updateDialogAnswer } from "./dialog-turn";
import { pilotSnapshot } from "@/lib/exam/teil/live-dialog.fixture";
import type { LiveDeps } from "./dialog-live";
import type { ExamCandidateContext } from "@/lib/exam-flow";
import { candidateSafe, INTERNAL_FIELDS } from "@/lib/candidate-safe";

const KEY: DialogKey = {
  kind: "DIALOG",
  voice: "C",
  turns: [
    { line: { say: "Hallo, hast du am Freitag Zeit für einen Kaffee?", audioKey: "bank/audio/d0.mp3", audioMs: 3200 } },
    {
      line: { say: "Schön, dann treffen wir uns um drei Uhr am Markt.", audioKey: "bank/audio/d1.mp3", audioMs: 3000 },
      alt: { line: { say: "Schade, dann vielleicht am Samstag am Vormittag?", audioKey: "bank/audio/d1a.mp3", audioMs: 3100 }, when: { any: ["keine zeit", "nein"] } },
    },
    { line: { say: "Gut, ich bringe meinen Bruder mit, ist das okay?", audioKey: "bank/audio/d2.mp3", audioMs: 2800 } },
  ],
};
const LINES = KEY.turns.flatMap((t) => [t.line.say, ...(t.alt ? [t.alt.line.say] : [])]);

function snapshot(key: DialogKey = KEY): ItemSnapshot {
  return {
    id: "i1",
    section: "SPEAKING",
    level: "A2",
    difficulty: 0,
    type: "SPEAKING_PROMPT",
    skillTag: "speaking.dialogue",
    stimulusId: null,
    orderInStimulus: 0,
    prompt: "Verabreden Sie sich mit Mia.",
    content: { kind: "SPEAKING", thinkSeconds: 30, answerSeconds: 75, maxTakes: 1, dialog: { partner: "Mia", turns: key.turns.map(() => ({ answerSeconds: 25 })) } },
    key,
    rubric: null,
    points: 1,
    stimulus: null,
  };
}
const ctx = { assessment: { orgId: "o1" } } as unknown as ExamCandidateContext;
const run = { id: "sr1" } as never;
const response = (answer: ItemAnswer | null = h.answer as ItemAnswer, snap = snapshot()) => ({ id: "ir1", itemSnapshot: snap, answer }) as never;

function transcriber(impl: (input: TranscriptionInput) => Promise<TranscriptionResult>, available = true): Transcriber & { calls: TranscriptionInput[] } {
  const calls: TranscriptionInput[] = [];
  return {
    name: "fake-scribe",
    available,
    calls,
    transcribe: (input) => {
      calls.push(input);
      return impl(input);
    },
  };
}
const said = (text: string): TranscriptionResult => ({ text, words: [], language: "deu", model: "scribe_v2", costUsd: 0.0002, durationMs: 2000 });
const never = () => transcriber(async () => {
  throw new Error("the transcriber must not be called");
});

beforeEach(() => {
  h.answer = {};
  h.assets = new Map([["m0", { storageKey: "media/o1/a1/sr1/m0.webm", mime: "audio/webm", durationMs: 6000 }]]);
  h.transcripts = [];
  h.aiRuns = [];
  h.answerWrites = 0;
  h.lockedReads = 0;
  h.selectAsset = "m0";
  h.sectionRows = null;
  graded.ids = [];
});

/** Turn 0 served and answered with recording m0: the state in which turn 1 (the one with an alternative) is decided. */
function afterFirstTurn(extra: DialogTurnAnswer = { mediaAssetId: "m0" }) {
  h.answer = { turns: [{ partner: { line: "DEFAULT", reason: "NO_ALT", from: null, ms: 0, at: "2026-12-04T10:00:00.000Z", serves: 1 }, ...extra }] };
}

describe("dialogBranchBudgetMs", () => {
  it("defaults to 4000, takes whole milliseconds and clamps to 0..8000", () => {
    expect(dialogBranchBudgetMs({})).toBe(4000);
    expect(dialogBranchBudgetMs({ DIALOG_BRANCH_BUDGET_MS: "2500" })).toBe(2500);
    expect(dialogBranchBudgetMs({ DIALOG_BRANCH_BUDGET_MS: "0" })).toBe(0);
    expect(dialogBranchBudgetMs({ DIALOG_BRANCH_BUDGET_MS: "99999" })).toBe(8000);
    expect(dialogBranchBudgetMs({ DIALOG_BRANCH_BUDGET_MS: "-5" })).toBe(0);
    expect(dialogBranchBudgetMs({ DIALOG_BRANCH_BUDGET_MS: "soon" })).toBe(4000);
    expect(dialogBranchBudgetMs({ DIALOG_BRANCH_BUDGET_MS: "1234.6" })).toBe(1235);
  });
});

describe("decideDialogBranch", () => {
  const decide = (over: Partial<Parameters<typeof decideDialogBranch>[0]> = {}) =>
    decideDialogBranch({ orgId: "o1", turn: KEY.turns[1], previous: { mediaAssetId: "m0" }, transcriber: never(), budgetMs: 4000, ...over });

  it("a turn without an alternative plays its line without any call", async () => {
    expect(await decide({ turn: KEY.turns[2] })).toMatchObject({ line: "DEFAULT", reason: "NO_ALT", from: null });
    expect(h.aiRuns).toEqual([]);
  });

  it("MATCH plays the alternative and writes one transcript and one ai_run", async () => {
    const t = transcriber(async () => said("Nein, am Freitag habe ich leider keine Zeit."));
    const d = await decide({ transcriber: t });
    expect(d).toMatchObject({ line: "ALT", reason: "MATCH", from: "TRANSCRIPT" });
    expect(t.calls).toHaveLength(1);
    expect(t.calls[0]).toMatchObject({ storageKey: "media/o1/a1/sr1/m0.webm", mime: "audio/webm", languageHint: "de" });
    expect(h.transcripts).toEqual([expect.objectContaining({ mediaAssetId: "m0", text: "Nein, am Freitag habe ich leider keine Zeit.", provider: "fake-scribe" })]);
    expect(h.aiRuns).toEqual([{ orgId: "o1", purpose: "DIALOG_BRANCH", model: "scribe_v2", inputRef: "media/o1/a1/sr1/m0.webm", outputRef: "t1", costUsd: "0.0002" }]);
    // The batch job will skip this recording, so the decision hands its transcript to the grading as the job would.
    expect(graded.ids).toEqual(["m0"]);
  });

  it("leaves the grading to whoever wrote the transcript when another writer was first", async () => {
    const t = transcriber(async () => {
      h.transcripts.push({ id: "t-batch", mediaAssetId: "m0", text: "Nein, keine Zeit." });
      return said("Nein, keine Zeit.");
    });
    expect(await decide({ transcriber: t })).toMatchObject({ line: "ALT", reason: "MATCH" });
    expect(graded.ids).toEqual([]);
  });

  it("NO_MATCH plays the default", async () => {
    const d = await decide({ transcriber: transcriber(async () => said("Ja, gerne, am Freitag passt es gut.")) });
    expect(d).toMatchObject({ line: "DEFAULT", reason: "NO_MATCH", from: "TRANSCRIPT" });
  });

  it("a slow transcriber times out at the budget: default, abort fired, no transcript row, an ai_runs error row", async () => {
    let signal: AbortSignal | undefined;
    const t = transcriber((input) => {
      signal = input.signal;
      return new Promise((resolve) => setTimeout(() => resolve(said("nein keine zeit")), 300));
    });
    let clock = 1000;
    const d = await decide({ transcriber: t, budgetMs: 30, now: () => (clock += 15) });
    expect(d).toMatchObject({ line: "DEFAULT", reason: "TIMEOUT", from: null });
    expect(signal?.aborted).toBe(true);
    await new Promise((r) => setTimeout(r, 320));
    expect(h.transcripts).toEqual([]);
    expect(h.aiRuns).toEqual([expect.objectContaining({ purpose: "DIALOG_BRANCH", inputRef: "media/o1/a1/sr1/m0.webm", error: "timeout after 30 ms" })]);
  });

  it("a transcriber that rejects on the abort is a timeout too", async () => {
    const t = transcriber((input) => new Promise((_r, reject) => input.signal?.addEventListener("abort", () => reject(input.signal?.reason))));
    expect(await decide({ transcriber: t, budgetMs: 10 })).toMatchObject({ line: "DEFAULT", reason: "TIMEOUT" });
    expect(h.aiRuns).toHaveLength(1);
  });

  it("a throwing transcriber is STT_FAILED with the error recorded", async () => {
    const d = await decide({ transcriber: transcriber(async () => Promise.reject(new Error("Scribe 503: down"))) });
    expect(d).toMatchObject({ line: "DEFAULT", reason: "STT_FAILED", from: null });
    expect(h.aiRuns).toEqual([expect.objectContaining({ purpose: "DIALOG_BRANCH", error: "Scribe 503: down" })]);
    expect(h.transcripts).toEqual([]);
  });

  it("an unconfigured transcriber is STT_FAILED without a call, recorded", async () => {
    const t = transcriber(async () => said("nein"), false);
    expect(await decide({ transcriber: t })).toMatchObject({ line: "DEFAULT", reason: "STT_FAILED" });
    expect(t.calls).toEqual([]);
    expect(h.aiRuns).toEqual([expect.objectContaining({ purpose: "DIALOG_BRANCH", error: expect.stringContaining("not configured") })]);
  });

  it("budget 0 never calls: TIMEOUT", async () => {
    expect(await decide({ budgetMs: 0 })).toMatchObject({ line: "DEFAULT", reason: "TIMEOUT", from: null });
    expect(h.aiRuns).toEqual([]);
  });

  it("a typed previous answer is matched on its text, from TYPED, without a call", async () => {
    expect(await decide({ previous: { text: "Nein, leider nicht." } })).toMatchObject({ line: "ALT", reason: "MATCH", from: "TYPED" });
    expect(await decide({ previous: { text: "Ja, sehr gern." } })).toMatchObject({ line: "DEFAULT", reason: "NO_MATCH", from: "TYPED" });
  });

  it("no answer (an empty close, no recording, a recording under 1 s) is NO_ANSWER without a call", async () => {
    expect(await decide({ previous: { closedEmpty: true } })).toMatchObject({ reason: "NO_ANSWER", line: "DEFAULT" });
    expect(await decide({ previous: undefined })).toMatchObject({ reason: "NO_ANSWER" });
    h.assets.set("m0", { storageKey: "k", mime: "audio/webm", durationMs: 600 });
    expect(await decide()).toMatchObject({ reason: "NO_ANSWER" });
    expect(h.aiRuns).toEqual([]);
  });

  it("an empty transcript is NO_ANSWER, and the transcript row is still written", async () => {
    expect(await decide({ transcriber: transcriber(async () => said("")) })).toMatchObject({ line: "DEFAULT", reason: "NO_ANSWER", from: "TRANSCRIPT" });
    expect(h.transcripts).toEqual([expect.objectContaining({ mediaAssetId: "m0", text: "" })]);
    expect(h.aiRuns).toHaveLength(1);
  });

  it("a recording the batch job already transcribed is decided on that transcript, without a call", async () => {
    h.transcripts.push({ id: "t9", mediaAssetId: "m0", text: "nein, keine Zeit" });
    expect(await decide()).toMatchObject({ line: "ALT", reason: "MATCH", from: "TRANSCRIPT" });
    expect(h.aiRuns).toEqual([]);
  });
});

describe("serveDialogTurn", () => {
  const serve = (turn: number, opts: Parameters<typeof serveDialogTurn>[4] = {}) => serveDialogTurn(ctx, run, response(), turn, { transcriber: never(), ...opts });

  it("refuses another item, a turn outside the script and a turn whose predecessor is open", async () => {
    const monologue = { ...snapshot(), key: { kind: "NONE" }, content: { kind: "SPEAKING", thinkSeconds: 30, answerSeconds: 60, maxTakes: 1 } } as ItemSnapshot;
    expect(await serveDialogTurn(ctx, run, response({}, monologue), 0)).toEqual({ ok: false, code: "NOT_A_DIALOG" });
    expect(await serve(3)).toEqual({ ok: false, code: "TURN_OUT_OF_RANGE" });
    expect(await serve(-1)).toEqual({ ok: false, code: "TURN_OUT_OF_RANGE" });
    expect(await serve(1.5)).toEqual({ ok: false, code: "TURN_OUT_OF_RANGE" });
    expect(await serve(1)).toEqual({ ok: false, code: "TURN_NOT_READY" });
    expect(h.answerWrites).toBe(0);
  });

  it("serves turn 0: decision stored once, a signed URL, the turn's answer time, one serve left", async () => {
    const res = await serve(0);
    expect(res).toEqual({ ok: true, turn: 0, turns: 3, answerSeconds: 25, src: "https://store.example/signed?expires=1&sig=abc", text: null, servesLeft: 1 });
    expect((h.answer as ItemAnswer).turns?.[0]?.partner).toMatchObject({ line: "DEFAULT", reason: "NO_ALT", serves: 1 });
  });

  it("MATCH on turn 1 plays the alternative; a second request returns the stored decision with no second call", async () => {
    afterFirstTurn();
    const t = transcriber(async () => said("Nein, am Freitag habe ich keine Zeit."));
    const first = await serve(1, { transcriber: t });
    expect(first).toMatchObject({ ok: true, servesLeft: 1 });
    const second = await serve(1, { transcriber: t });
    expect(second).toMatchObject({ ok: true, servesLeft: 0 });
    expect(t.calls).toHaveLength(1);
    expect((h.answer as ItemAnswer).turns?.[1]?.partner).toMatchObject({ line: "ALT", reason: "MATCH", from: "TRANSCRIPT", serves: 2 });
  });

  it("two concurrent first requests store one decision", async () => {
    afterFirstTurn();
    let n = 0;
    const t = transcriber(async () => (++n === 1 ? said("nein keine zeit") : said("ja gern")));
    const [a, b] = await Promise.all([
      serveDialogTurn(ctx, run, response(structuredClone(h.answer) as ItemAnswer), 1, { transcriber: t }),
      serveDialogTurn(ctx, run, response(structuredClone(h.answer) as ItemAnswer), 1, { transcriber: t }),
    ]);
    expect(a.ok && b.ok).toBe(true);
    const p = (h.answer as ItemAnswer).turns?.[1]?.partner;
    expect(p).toMatchObject({ serves: 2 });
    // Whichever finished first decided; the other request served that same decision.
    expect(["MATCH", "NO_MATCH"]).toContain(p?.reason);
    expect([a, b].map((r) => (r.ok ? r.servesLeft : -1)).sort()).toEqual([0, 1]);
  });

  it("a third serve with failedLoad gets the line as text and stores shownAsText; without the flag, nothing", async () => {
    await serve(0);
    await serve(0);
    const plain = await serve(0);
    expect(plain).toMatchObject({ ok: true, src: null, text: null, servesLeft: 0 });
    expect((h.answer as ItemAnswer).turns?.[0]?.partner?.shownAsText).toBeUndefined();
    const failed = await serve(0, { failedLoad: true });
    expect(failed).toMatchObject({ ok: true, src: null, text: KEY.turns[0].line.say, servesLeft: 0 });
    expect((h.answer as ItemAnswer).turns?.[0]?.partner).toMatchObject({ serves: DIALOG_LINE_SERVES, shownAsText: true });
  });

  it("a line without audio counts the serve and is NO_AUDIO, so failed loads still reach the text", async () => {
    const silent: DialogKey = { ...KEY, turns: [{ line: { say: "Hallo, wie geht es dir heute?" } }, ...KEY.turns.slice(1)] };
    const r = () => serveDialogTurn(ctx, run, response(h.answer as ItemAnswer, snapshot(silent)), 0, { transcriber: never(), failedLoad: true });
    expect(await r()).toEqual({ ok: false, code: "NO_AUDIO" });
    expect(await r()).toEqual({ ok: false, code: "NO_AUDIO" });
    expect(await r()).toMatchObject({ ok: true, text: "Hallo, wie geht es dir heute?" });
  });

  it("the response bodies hold no line (outside the text case), no reason, no rule, no audio key", async () => {
    afterFirstTurn();
    const bodies = [
      await serve(1, { transcriber: transcriber(async () => said("nein keine zeit")) }),
      await serve(1),
      await serve(1),
      await closeDialogTurn(ctx, run, response(), 1, null),
      await serve(2),
    ].map((b) => JSON.stringify(candidateSafe(b)));
    for (const body of bodies) {
      for (const line of LINES) expect(body).not.toContain(line);
      for (const word of ["MATCH", "NO_ALT", "TRANSCRIPT", "keine zeit", "bank/audio", "audioKey", "reason", "partner"]) expect(body).not.toContain(word);
      for (const f of INTERNAL_FIELDS) expect(body).not.toContain(`"${f}"`);
    }
  });
});

describe("closeDialogTurn", () => {
  it("refuses a turn not served and one with a recording; a typed or empty close is stored once", async () => {
    expect(await closeDialogTurn(ctx, run, response(), 0, "Hallo")).toEqual({ ok: false, code: "TURN_NOT_SERVED" });
    afterFirstTurn();
    expect(await closeDialogTurn(ctx, run, response(), 0, "Hallo")).toEqual({ ok: false, code: "TURN_HAS_RECORDING" });
    afterFirstTurn({});
    expect(await closeDialogTurn(ctx, run, response(), 0, `  Ja, gern. ${"x".repeat(3000)}`)).toEqual({ ok: true });
    const stored = (h.answer as ItemAnswer).turns?.[0];
    expect(stored?.text?.length).toBe(2000);
    expect(await closeDialogTurn(ctx, run, response(), 0, null)).toEqual({ ok: true });
    expect((h.answer as ItemAnswer).turns?.[0]).toEqual(stored);
    expect(await closeDialogTurn(ctx, run, response(), 5, null)).toEqual({ ok: false, code: "TURN_OUT_OF_RANGE" });
  });

  it("a close without text is closedEmpty", async () => {
    afterFirstTurn({});
    expect(await closeDialogTurn(ctx, run, response(), 0, "   ")).toEqual({ ok: true });
    expect((h.answer as ItemAnswer).turns?.[0]?.closedEmpty).toBe(true);
  });
});

describe("attachDialogRecording and updateDialogAnswer", () => {
  it("attaches to its turn, leaves mediaAssetId empty, keeps the first recording of a turn", async () => {
    afterFirstTurn({});
    expect(await attachDialogRecording({ id: "m5", itemResponseId: "ir1", dialogTurn: 0 })).toBe(true);
    expect(await attachDialogRecording({ id: "m6", itemResponseId: "ir1", dialogTurn: 0 })).toBe(false);
    const a = h.answer as ItemAnswer;
    expect(a.turns?.[0]?.mediaAssetId).toBe("m5");
    expect(a.mediaAssetId).toBeUndefined();
  });

  it("clears an empty close, and lands on a later turn without touching the others", async () => {
    afterFirstTurn({ closedEmpty: true });
    expect(await attachDialogRecording({ id: "m7", itemResponseId: "ir1", dialogTurn: 2 })).toBe(true);
    expect(await attachDialogRecording({ id: "m8", itemResponseId: "ir1", dialogTurn: 0 })).toBe(true);
    const a = h.answer as ItemAnswer;
    expect(a.turns?.[0]).toMatchObject({ mediaAssetId: "m8" });
    expect(a.turns?.[0]?.closedEmpty).toBeUndefined();
    expect(a.turns?.[2]).toEqual({ mediaAssetId: "m7" });
  });

  it("is not for other recordings", async () => {
    expect(await attachDialogRecording({ id: "m1", itemResponseId: null, dialogTurn: 0 })).toBe(false);
    expect(await attachDialogRecording({ id: "m1", itemResponseId: "ir1", dialogTurn: null })).toBe(false);
    expect(h.lockedReads).toBe(0);
  });

  it("writes only when the change returns another answer, under the lock; null for a missing response", async () => {
    h.answer = { turns: [{ text: "Hallo" }] };
    expect(await updateDialogAnswer("ir1", (a) => a)).toEqual({ turns: [{ text: "Hallo" }] });
    expect(h.answerWrites).toBe(0);
    expect(h.lockedReads).toBe(1);
    h.answer = null;
    expect(await updateDialogAnswer("ir1", () => ({ text: "x" }))).toBeNull();
    expect(h.answerWrites).toBe(0);
  });
});

describe("serveDialogTurn with the live partner (spec 2026-12-11)", () => {
  const ON = { DIALOG_LIVE_PARTNER: "on", DIALOG_LIVE_PARTS: "A2:S3" };
  const live = pilotSnapshot("a2/s3-dialog-abschiedsgeschenk-kollegin.set.json");
  const liveCtx = { assessment: { orgId: "o1" }, locale: "tr" } as unknown as ExamCandidateContext;
  const voiced: string[] = [];
  const deps: Partial<LiveDeps> = {
    complete: async (messages) => {
      const user = messages[1].content;
      const say = user.includes("There is no next step") ? "" : "Okay. Ein Buch ist gut, aber ich habe nur zehn Euro. Wie viel möchtest du ausgeben?";
      return { text: JSON.stringify({ say, move: say ? "REACT_AND_ASK" : "CLOSE", goalMet: "yes" }), model: "gemini-test", inputTokens: 10, outputTokens: 5 };
    },
    speak: async (text) => {
      voiced.push(text);
      return { key: `dialog/live/v${voiced.length}.mp3`, durationMs: 2500, chars: text.length, cached: false, model: "eleven_flash_v2_5", voiceId: "v", costUsd: 0.001, ms: 3 };
    },
    budgetMs: 500,
  };
  const serveLive = (turn: number, env: Record<string, string> = ON) =>
    serveDialogTurn(liveCtx, run, response(h.answer as ItemAnswer, live), turn, { transcriber: never(), live: deps, env });
  const closeTyped = (turn: number, text: string) => closeDialogTurn(liveCtx, run, response(h.answer as ItemAnswer, live), turn, text);

  beforeEach(() => {
    h.answer = {};
    h.aiRuns.length = 0;
    h.transcripts.length = 0;
    voiced.length = 0;
  });

  it("fixes the mode with the first move and serves the step, its 'Now' line and the text at A2", async () => {
    const first = await serveLive(0);
    expect(first).toMatchObject({ ok: true, turn: 0, turns: 5, answerSeconds: 30, src: expect.stringContaining("https://"), live: { step: 0, steps: 5, showText: true, endSilenceMs: 2200, end: false } });
    if (!first.ok) throw new Error("refused");
    expect(first.live?.doNow).toBe("Sandra için bir hediye önerin.");
    expect(first.live?.say).toBe((live.key as DialogKey).turns[0].line.say);
    const a = h.answer as ItemAnswer;
    expect(a.dialogLive).toMatchObject({ on: true });
    expect(a.turns?.[0]?.partner).toMatchObject({ step: 0, source: "SCRIPT", fallback: "FIRST_LINE", audioKey: "dialog/live/v1.mp3", serves: 1 });
    // Nothing of the engine reaches the candidate: no goal, no source, no fallback, no run id, no storage key.
    const body = JSON.stringify(candidateSafe(first));
    for (const f of ["goalMet", "source", "fallback", "runId", "audioKey", "dialog/live/"]) expect(body).not.toContain(f);
  });

  it("writes the next move with the model, the goal marker on the answer before and DIALOG_PARTNER runs", async () => {
    await serveLive(0);
    expect(await closeTyped(0, "Wir kaufen ihr ein Buch.")).toEqual({ ok: true });
    const second = await serveLive(1);
    expect(second).toMatchObject({ ok: true, turn: 1, live: { step: 1, doNow: "Ne kadar para harcamak istediğinizi söyleyin." } });
    const a = h.answer as ItemAnswer;
    expect(a.turns?.[0]?.partner?.goalMet).toBe("yes");
    expect(a.turns?.[1]?.partner).toMatchObject({ step: 1, source: "LIVE", move: "REACT_AND_ASK", runId: expect.stringMatching(/^run/) });
    expect(h.aiRuns.every((r) => r.purpose === "DIALOG_PARTNER")).toBe(true);
    expect(h.aiRuns.map((r) => r.model)).toEqual(["eleven_flash_v2_5", "gemini-test", "eleven_flash_v2_5"]);
  });

  it("keeps a dialogue live when the flag goes off, and scripted when it was begun without", async () => {
    await serveLive(0);
    await closeTyped(0, "Ein Buch.");
    expect((await serveLive(1, {})).ok && (h.answer as ItemAnswer).turns?.[1]?.partner?.source).toBe("LIVE");
    h.answer = {};
    // The pilot set file carries no script audio, so the scripted path answers NO_AUDIO: it is the scripted path.
    expect(await serveLive(0, {})).toEqual({ ok: false, code: "NO_AUDIO" });
    expect((h.answer as ItemAnswer).dialogLive).toBeUndefined();
    expect((h.answer as ItemAnswer).turns?.[0]?.partner?.source).toBeUndefined();
    await closeTyped(0, "Ein Buch.");
    expect(await serveLive(1, ON)).toEqual({ ok: false, code: "NO_AUDIO" });
    expect((h.answer as ItemAnswer).dialogLive).toBeUndefined();
  });

  it("ends after the last step, then refuses nothing and serves no line", async () => {
    for (let m = 0; m < 5; m++) {
      const r = await serveLive(m);
      expect(r).toMatchObject({ ok: true, live: { step: m, end: false } });
      await closeTyped(m, "Ja, gut, so machen wir es am Freitag.");
    }
    const end = await serveLive(5);
    expect(end).toMatchObject({ ok: true, src: null, text: null, live: { end: true } });
    expect((h.answer as ItemAnswer).dialogLive?.ended).toBe(true);
    expect((h.answer as ItemAnswer).turns?.[4]?.partner?.goalMet).toBe("yes");
    expect(await serveLive(6)).toMatchObject({ ok: true, live: { end: true } });
    expect(await serveLive(7)).toEqual({ ok: false, code: "TURN_OUT_OF_RANGE" });
  });

  it("keeps one voice per dialogue: the first line's live voice, then the script's clips for good once it fails", async () => {
    const lk = live.key as DialogKey;
    const clipped: ItemSnapshot = { ...live, key: { ...lk, turns: lk.turns.map((t, k) => ({ ...t, line: { ...t.line, audioKey: `bank/audio/p${k}.mp3`, audioMs: 3000 } })) } };
    const asked: Array<string | undefined> = [];
    let failFrom = 2;
    const speak: LiveDeps["speak"] = async (text, _voice, _speed, voiceId) => {
      asked.push(voiceId);
      if (asked.length > failFrom) throw new Error("DIALOG_TTS 503");
      return { key: `dialog/live/x${asked.length}.mp3`, durationMs: 2000, chars: text.length, cached: false, model: "eleven_flash_v2_5", voiceId: voiceId ?? "german-female", costUsd: 0, ms: 1 };
    };
    const serve = (turn: number) => serveDialogTurn(liveCtx, run, response(h.answer as ItemAnswer, clipped), turn, { transcriber: never(), live: { ...deps, speak }, env: ON });
    const close = (turn: number) => closeDialogTurn(liveCtx, run, response(h.answer as ItemAnswer, clipped), turn, "Ein Buch, ich gebe zehn Euro.");
    await serve(0);
    expect((h.answer as ItemAnswer).dialogLive).toMatchObject({ on: true, voiceId: "german-female" });
    await close(0);
    await serve(1);
    await close(1);
    // The third line's live voice fails: its script clip plays and the dialogue stays with the script from here on.
    await serve(2);
    let a = h.answer as ItemAnswer;
    expect(a.dialogLive).toMatchObject({ voiceId: "german-female", voice: "SCRIPT" });
    expect(a.turns?.[2]?.partner).toMatchObject({ source: "SCRIPT", fallback: "TTS_FAILED", audioKey: "bank/audio/p2.mp3" });
    expect(asked).toEqual([undefined, "german-female", "german-female"]);
    failFrom = 99;
    await close(2);
    await serve(3);
    a = h.answer as ItemAnswer;
    expect(a.turns?.[3]?.partner).toMatchObject({ source: "SCRIPT", fallback: "SCRIPT_VOICE", audioKey: "bank/audio/p3.mp3" });
    // The live voice works again, yet it is not asked: no alternating voices inside one dialogue.
    expect(asked).toHaveLength(3);
    expect(a.turns?.slice(0, 2).every((t) => t.partner?.audioKey?.startsWith("dialog/live/"))).toBe(true);
  });

  it("asks a follow-up part (B2 S4) about the candidate's own presentation, transcribing it in the background when needed", async () => {
    const s4 = pilotSnapshot("b2/s4-dialog-rueckfragen-1.set.json");
    const s2: ItemSnapshot = { ...s4, id: "i-s2", prompt: "Halten Sie eine Präsentation zum Thema Homeoffice.", teil: { ...s4.teil!, part: "S2", format: "AUDIO" } };
    h.sectionRows = [{ sequence: 2, itemSnapshot: s2, answer: { mediaAssetId: "pres" } }];
    h.assets.set("pres", { storageKey: "media/o1/a1/sr1/pres.webm", mime: "audio/webm", durationMs: 120_000 });
    h.selectAsset = "pres";
    const prompts: string[] = [];
    const opener = "Danke für Ihren Vortrag. Sie arbeiten zwei Tage zu Hause. Welche Lösung aus Ihrem Vortrag würden Sie wählen, und warum?";
    const s4deps: Partial<LiveDeps> = {
      ...deps,
      complete: async (messages) => {
        prompts.push(messages[0].content);
        return { text: JSON.stringify({ say: opener, move: "REACT_AND_ASK", goalMet: "no" }), model: "gemini-test", inputTokens: 1, outputTokens: 1 };
      },
    };
    const env = { DIALOG_LIVE_PARTNER: "on", DIALOG_LIVE_PARTS: "B2:S4" };
    const stt = transcriber(async () => said("Ich arbeite zwei Tage pro Woche zu Hause."));
    const serveS4 = (tr: Transcriber) =>
      serveDialogTurn(liveCtx, run, { ...(response(h.answer as ItemAnswer, s4) as object), sectionRunId: "sr1", sequence: 4 } as never, 0, { transcriber: tr, live: s4deps, env });

    // No transcript yet: the scripted opening question, no model call; the presentation is transcribed meanwhile.
    expect(await serveS4(stt)).toMatchObject({ ok: true, live: { step: 0, steps: 3, showText: false } });
    expect((h.answer as ItemAnswer).turns?.[0]?.partner).toMatchObject({ source: "SCRIPT", fallback: "FIRST_LINE" });
    expect(prompts).toHaveLength(0);
    await new Promise((r) => setTimeout(r, 0));
    expect(stt.calls).toHaveLength(1);
    expect(h.transcripts.map((t) => t.mediaAssetId)).toEqual(["pres"]);

    // With the transcript: the model opens with a question on what the candidate said.
    h.answer = {};
    expect(await serveS4(never())).toMatchObject({ ok: true, live: { step: 0, doNow: expect.any(String) } });
    expect((h.answer as ItemAnswer).turns?.[0]?.partner).toMatchObject({ source: "LIVE", move: "REACT_AND_ASK", say: opener });
    expect(prompts[0]).toContain("<learner_presentation>Ich arbeite zwei Tage pro Woche zu Hause.</learner_presentation>");
    expect(prompts[0]).toContain("Thema Homeoffice");
  });

  it("refuses a move while the one before is open, and logs 'Show text'", async () => {
    await serveLive(0);
    expect(await serveLive(1)).toEqual({ ok: false, code: "TURN_NOT_READY" });
    expect(await liveMoveText(response(h.answer as ItemAnswer, live), 0)).toEqual({ ok: true, text: (live.key as DialogKey).turns[0].line.say });
    expect((h.answer as ItemAnswer).turns?.[0]?.partner?.textShown).toBe(true);
    expect(await liveMoveText(response(h.answer as ItemAnswer, live), 1)).toEqual({ ok: false, code: "TURN_NOT_SERVED" });
  });
});
