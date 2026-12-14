import { and, eq, inArray, lt } from "drizzle-orm";
import { db } from "@/db";
import type { Executor } from "@/db/executor";
import { aiRuns, itemResponses, mediaAssets, sectionRuns, transcripts } from "@/db/schema";
import { candidateJson } from "@/lib/candidate-safe";
import type { ErrorCode } from "@/lib/candidate-api";
import type { CandidateContext } from "@/lib/candidate-context";
import type { ExamCandidateContext } from "@/lib/exam-flow";
import {
  dialogTurnClosed,
  withMoveGoal,
  withMoveTextShown,
  withTurnClosed,
  withTurnPartner,
  withTurnRecording,
  type DialogErrorCode,
  type DialogTurnResponse,
} from "@/lib/exam/dialog-answer";
import { chooseDialogLine, dialogLine, dialogShape } from "@/lib/exam/teil/dialog";
import {
  dialogLevelPart,
  isInformal,
  LEVEL_PROFILES,
  levelProfile,
  liveBudgetMs,
  liveDialogEligible,
  liveMoveCap,
  pickFollowUpSource,
  stepGoal,
  withDialogVoice,
  type FollowUpContext,
  type LiveLevel,
} from "@/lib/exam/teil/live-dialog";
import { liveDialogSteps } from "@/lib/exam/teil/live-dialog-steps";
import type { DialogBranchReason, DialogKey, DialogLiveState, DialogPartnerTurn, DialogTurnAnswer, DialogTurnKey, ItemAnswer, ItemSnapshot } from "@/lib/exam/types";
import { decideLiveMove, elevenLabsSpeak, geminiPartnerCall, type LiveContext, type LiveDecision, type LiveDeps, type LiveRunLog } from "@/server/dialog-live";
import { candidateT } from "@/i18n/candidate";
import { getStorage } from "@/lib/storage";
import { getTranscriber, type Transcriber } from "@/lib/transcription";

/*
 * The server half of a dialogue with a scripted partner (plan 2026-12-04 step 6, P1.1). Per turn the partner's line
 * is decided once (from the previous answer, D2 to D4) and stored on the answer, then served as a short-lived audio
 * URL at most DIALOG_LINE_SERVES times (D7). Every write to `answer.turns` goes through `updateDialogAnswer`: one
 * transaction holding the item response's row lock, so a decision, a close, a recording and a second tab never drop
 * each other's turn. Nothing here sends a line's text (except the audio-failure fallback), a rule, a reason, a
 * transcript or a storage key to the candidate; the log lines name ids, turn, line kind, reason and milliseconds only.
 */

/** A turn's line is served at most this often (a reload or a failed load); then it is shown as text on request (D7). */
export const DIALOG_LINE_SERVES = 2;
/** Seconds a served line's signed URL stays valid, as the listening clips'. */
const LINE_URL_SECONDS = 120;
/** A turn's typed answer is kept to this many characters. */
const MAX_TURN_TEXT = 2000;
/** A recording shorter than this is no answer to transcribe (D4). */
const MIN_ANSWER_MS = 1000;
const DEFAULT_BUDGET_MS = 4000;
const MAX_BUDGET_MS = 8000;

/** `DIALOG_BRANCH_BUDGET_MS` (whole milliseconds, 0 to 8000; 0 never transcribes), default 4000 (D4). */
export function dialogBranchBudgetMs(env: Record<string, string | undefined> = process.env): number {
  const raw = env.DIALOG_BRANCH_BUDGET_MS?.trim();
  const n = raw ? Number(raw) : NaN;
  if (!Number.isFinite(n)) return DEFAULT_BUDGET_MS;
  return Math.min(MAX_BUDGET_MS, Math.max(0, Math.round(n)));
}

export type BranchDecision = { line: "DEFAULT" | "ALT"; reason: DialogBranchReason; from: "TRANSCRIPT" | "TYPED" | null; ms: number };

const sttModel = () => process.env.ELEVENLABS_STT_MODEL ?? "scribe_v2";
const reasonOf = (error: unknown) => (error instanceof Error ? error.message : String(error)).slice(0, 2000);

/**
 * Chooses the line the partner says before a turn's answer, from the previous turn's answer (D2 to D4):
 * no alternative -> NO_ALT, no call; a typed previous answer -> its rule, from TYPED; no recording, an empty close or
 * a recording under 1 s -> NO_ANSWER; a recording already transcribed -> its rule, no call; budget 0 -> TIMEOUT, no
 * call; else one direct transcription aborted at the budget (measured from the call's start). A transcript in time is
 * stored (the batch job then skips the recording) with its `ai_runs` row; a timeout, an error or no transcriber play
 * the default with an `ai_runs` error row. Never throws for the provider's sake: anything unexpected is the default.
 */
export async function decideDialogBranch(input: {
  orgId: string;
  turn: DialogTurnKey;
  previous: DialogTurnAnswer | undefined;
  transcriber: Transcriber;
  budgetMs: number;
  now?: () => number;
}): Promise<BranchDecision> {
  const now = input.now ?? Date.now;
  const start = now();
  const done = (line: "DEFAULT" | "ALT", reason: DialogBranchReason, from: BranchDecision["from"]): BranchDecision => ({ line, reason, from, ms: Math.max(0, now() - start) });
  if (!input.turn.alt) return done("DEFAULT", "NO_ALT", null);
  const heard = await previousAnswerText({ ...input, now });
  if (heard.failure) return done("DEFAULT", heard.failure, heard.from);
  const text = heard.text ?? "";
  if (!text.trim()) return done("DEFAULT", "NO_ANSWER", heard.from);
  const line = chooseDialogLine(input.turn, text);
  return done(line, line === "ALT" ? "MATCH" : "NO_MATCH", heard.from);
}

/** What the candidate said in a closed turn, as the next decision reads it (`previousAnswerText`). */
export type HeardAnswer = {
  /** The transcript or the typed text; null when there is none (no recording, a recording under 1 s, a failure). */
  text: string | null;
  from: "TRANSCRIPT" | "TYPED" | null;
  /** NO_ANSWER: nothing to read; TIMEOUT / STT_FAILED: the transcription did not come in time. Null: `text` is it. */
  failure: "NO_ANSWER" | "TIMEOUT" | "STT_FAILED" | null;
};

/**
 * The previous turn's answer as text (D4): a typed answer as it is; no recording, an empty close or a recording under
 * 1 s -> NO_ANSWER; a recording already transcribed -> its transcript, no call; budget 0 -> TIMEOUT, no call; else one
 * direct transcription aborted at the budget (measured from the call's start). A transcript in time is stored (the
 * batch job then skips the recording) with its `ai_runs` row; a timeout, an error or no transcriber write an
 * `ai_runs` error row. Never throws for the provider's sake.
 */
export async function previousAnswerText(input: {
  orgId: string;
  previous: DialogTurnAnswer | undefined;
  transcriber: Transcriber;
  budgetMs: number;
  now?: () => number;
}): Promise<HeardAnswer> {
  const heard = (text: string | null, from: HeardAnswer["from"], failure: HeardAnswer["failure"] = null): HeardAnswer => ({ text, from, failure });
  const previous = input.previous;
  const typed = previous?.text?.trim();
  if (typed && !previous?.mediaAssetId) return heard(typed, "TYPED");
  if (!previous?.mediaAssetId) return heard(null, null, "NO_ANSWER");

  // One round trip: the recording and a transcript it may already have (the batch job or an earlier request).
  const [asset] = await db
    .select({ storageKey: mediaAssets.storageKey, mime: mediaAssets.mime, durationMs: mediaAssets.durationMs, transcript: transcripts.text })
    .from(mediaAssets)
    .leftJoin(transcripts, eq(transcripts.mediaAssetId, mediaAssets.id))
    .where(eq(mediaAssets.id, previous.mediaAssetId))
    .limit(1);
  if (!asset || (asset.durationMs !== null && asset.durationMs < MIN_ANSWER_MS)) return heard(null, null, "NO_ANSWER");
  if (asset.transcript !== null && asset.transcript !== undefined) return heard(asset.transcript, "TRANSCRIPT");
  if (input.budgetMs <= 0) return heard(null, null, "TIMEOUT");

  const failed = async (reason: "TIMEOUT" | "STT_FAILED", error: string, model: string) => {
    await db.insert(aiRuns).values({ orgId: input.orgId, purpose: "DIALOG_BRANCH", model, inputRef: asset.storageKey, error: error.slice(0, 2000) });
    return heard(null, null, reason);
  };
  if (!input.transcriber.available) return failed("STT_FAILED", `transcriber ${input.transcriber.name} is not configured`, sttModel());

  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<"TIMEOUT">((resolve) => {
    timer = setTimeout(() => {
      controller.abort(new Error(`timeout after ${input.budgetMs} ms`));
      resolve("TIMEOUT");
    }, input.budgetMs);
  });
  const call = input.transcriber.transcribe({ storageKey: asset.storageKey, mime: asset.mime, languageHint: "de", signal: controller.signal });
  // A transcriber that ignores the signal may still settle after the timeout; that answer is dropped.
  call.catch(() => undefined);
  let result: Awaited<typeof call>;
  try {
    const first = await Promise.race([call, timeout]);
    if (first === "TIMEOUT") return failed("TIMEOUT", `timeout after ${input.budgetMs} ms`, sttModel());
    result = first;
  } catch (error) {
    if (controller.signal.aborted) return failed("TIMEOUT", `timeout after ${input.budgetMs} ms`, sttModel());
    return failed("STT_FAILED", reasonOf(error), sttModel());
  } finally {
    clearTimeout(timer);
  }

  // In time: "no speech" is a fact too, so an empty transcript is stored as the batch job would store it.
  const [written] = await db
    .insert(transcripts)
    .values({ mediaAssetId: previous.mediaAssetId, language: result.language, text: result.text, words: result.words, provider: input.transcriber.name })
    .onConflictDoNothing()
    .returning({ id: transcripts.id });
  await db.insert(aiRuns).values({
    orgId: input.orgId,
    purpose: "DIALOG_BRANCH",
    model: result.model,
    inputRef: asset.storageKey,
    outputRef: written?.id ?? null,
    costUsd: result.costUsd === null ? null : String(result.costUsd),
  });
  // As the batch job does after writing a transcript: the batch job then skips this recording ("already transcribed"),
  // so a grading opened meanwhile (the section ran out while this request waited) would wait for the cron's sweep.
  if (written) await gradeAfterDecision(previous.mediaAssetId);
  return heard(result.text, "TRANSCRIPT");
}

/** `gradeAfterTranscript` for a transcript the decision wrote; a failure is logged, never the candidate's turn. */
async function gradeAfterDecision(mediaAssetId: string): Promise<void> {
  try {
    const { gradeAfterTranscript } = await import("@/lib/exam-results");
    await gradeAfterTranscript(mediaAssetId);
  } catch (error) {
    console.error(`[dialog] media=${mediaAssetId} grading after the decision's transcript failed`, error);
  }
}

/**
 * Applies `change` to an item response's answer inside one transaction holding the row lock (`SELECT ... FOR
 * UPDATE`) and writes it only when `change` returned another object. Returns the answer as it now stands, or null for
 * a response that does not exist. The one writer of `answer.turns` (D5).
 */
export async function updateDialogAnswer(responseId: string, change: (a: ItemAnswer) => ItemAnswer, x: Executor = db): Promise<ItemAnswer | null> {
  return x.transaction(async (tx) => {
    const [row] = await tx.select({ answer: itemResponses.answer }).from(itemResponses).where(eq(itemResponses.id, responseId)).for("update");
    if (!row) return null;
    const before = row.answer ?? {};
    const after = change(before);
    if (after !== before) await tx.update(itemResponses).set({ answer: after, updatedAt: new Date() }).where(eq(itemResponses.id, responseId));
    return after;
  });
}

/** The script and the candidate's side of a dialogue item, or null for any other item. */
export function dialogOf(snapshot: ItemSnapshot): { key: DialogKey; turns: Array<{ answerSeconds: number }> } | null {
  const c = snapshot.content;
  if (c.kind !== "SPEAKING" || !c.dialog || snapshot.key?.kind !== "DIALOG") return null;
  return { key: snapshot.key, turns: c.dialog.turns };
}

/** The number of turns both halves have (the item rules keep them equal; the smaller one is the safe bound). */
const turnCount = (d: NonNullable<ReturnType<typeof dialogOf>>) => Math.min(d.key.turns.length, d.turns.length);
const inRange = (turn: unknown, n: number): turn is number => typeof turn === "number" && Number.isInteger(turn) && turn >= 0 && turn < n;

type ItemResponseRow = typeof itemResponses.$inferSelect;
type SectionRunRow = typeof sectionRuns.$inferSelect;

export type ServeTurnResult = ({ ok: true } & DialogTurnResponse) | { ok: false; code: DialogErrorCode };

export type ServeOptions = {
  failedLoad?: boolean;
  transcriber?: Transcriber;
  budgetMs?: number;
  now?: () => number;
  /** The live partner's model and voice (tests and the simulation); default Gemini and ElevenLabs. */
  live?: Partial<LiveDeps>;
  env?: Record<string, string | undefined>;
};

/**
 * The bound of a turn index: the script's turns, or for a live dialogue its moves (steps plus the extra moves).
 */
function moveBound(dialog: NonNullable<ReturnType<typeof dialogOf>>, answer: ItemAnswer | null | undefined): number {
  const n = turnCount(dialog);
  return answer?.dialogLive?.on ? liveMoveCap(n) : n;
}

/**
 * A dialogue runs with the live partner: its stored mode says so, or (no mode stored yet) this is its first turn
 * request and the item is eligible now (`liveDialogEligible`: flag, part, set content). The mode is stored with the
 * first move, so a reload or a flag change never switches a dialogue mid-way; a dialogue begun with the script stays
 * scripted.
 */
function dialogIsLive(response: Pick<ItemResponseRow, "itemSnapshot" | "answer">, turn: number, env: Record<string, string | undefined>): boolean {
  const stored = response.answer?.dialogLive;
  if (stored) return stored.on;
  return turn === 0 && !response.answer?.turns?.[0]?.partner && liveDialogEligible(response.itemSnapshot, env);
}

/** The live context of an eligible item (level profile, partner, card, register, goals, script). */
function liveContextOf(snapshot: ItemSnapshot, key: DialogKey): LiveContext | null {
  const lp = dialogLevelPart(snapshot);
  const shape = lp ? dialogShape(lp.level, lp.part) : null;
  if (!lp || !shape || !levelProfile(lp.level) || snapshot.content.kind !== "SPEAKING" || !snapshot.content.dialog) return null;
  return {
    level: lp.level as LiveLevel,
    partner: snapshot.content.dialog.partner,
    card: snapshot.prompt,
    informal: isInformal(snapshot.rubric?.register),
    shape,
    goals: key.turns.map((_, k) => stepGoal(snapshot.rubric?.contentPoints, k)),
    key,
  };
}

/** The candidate's answers to the moves before `m` (transcripts or typed text; null when nothing or not known yet). */
async function answersBefore(ctx: ExamCandidateContext, turns: readonly DialogTurnAnswer[], m: number, opts: ServeOptions): Promise<{ answers: (string | null)[]; typed: boolean[] }> {
  const answers: (string | null)[] = [];
  const typed: boolean[] = [];
  const ids = turns.slice(0, Math.max(0, m - 1)).flatMap((t) => (t.mediaAssetId ? [t.mediaAssetId] : []));
  const rows = ids.length ? await db.select({ id: transcripts.mediaAssetId, text: transcripts.text }).from(transcripts).where(inArray(transcripts.mediaAssetId, ids)) : [];
  const known = new Map(rows.map((r) => [r.id, r.text]));
  for (let k = 0; k < m; k++) {
    const t = turns[k];
    if (k === m - 1) {
      // The move just answered: transcribed now if it has to be (within the branch budget), as the script does.
      const heard = await previousAnswerText({
        orgId: ctx.assessment.orgId,
        previous: t,
        transcriber: opts.transcriber ?? getTranscriber(),
        budgetMs: opts.budgetMs ?? dialogBranchBudgetMs(),
        now: opts.now,
      });
      answers.push(heard.text);
      typed.push(heard.from === "TYPED");
    } else if (t?.mediaAssetId) {
      answers.push(known.get(t.mediaAssetId) ?? null);
      typed.push(false);
    } else {
      answers.push(t?.text?.trim() ? t.text : null);
      typed.push(!!t?.text?.trim());
    }
  }
  return { answers, typed };
}

/** A presentation's recording is transcribed in the background within this budget (ms); about three minutes of speech. */
const PRESENTATION_STT_BUDGET_MS = 90_000;

/**
 * The presentation a follow-up part (B1 S4, B2 S4) asks about: the item response of the part it follows (`followUpOf`,
 * the same level) served earlier in the same section run, its task card and what the candidate said in it (the
 * recording's transcript, or the typed answer of a speaking task answered in writing). Null when no such task was
 * served. A recording without a transcript yet gives `speech: null`; with `transcribe` (the dialogue's first move) its
 * transcription starts in the background, stored like the batch job's (which then skips it), so the later moves have
 * it while the candidate answers the first question.
 */
async function followUpContext(
  ctx: ExamCandidateContext,
  response: Pick<ItemResponseRow, "sectionRunId" | "sequence">,
  level: string,
  followUpOf: string,
  opts: ServeOptions,
  transcribe: boolean,
): Promise<FollowUpContext | null> {
  const rows = await db
    .select({ sequence: itemResponses.sequence, itemSnapshot: itemResponses.itemSnapshot, answer: itemResponses.answer })
    .from(itemResponses)
    .where(and(eq(itemResponses.sectionRunId, response.sectionRunId), lt(itemResponses.sequence, response.sequence)));
  const source = pickFollowUpSource(rows, level, followUpOf);
  if (!source) return null;
  const answer = source.answer ?? {};
  const typed = answer.text?.trim() && !answer.mediaAssetId ? answer.text.trim() : null;
  if (typed || !answer.mediaAssetId) return { task: source.itemSnapshot.prompt, speech: typed };
  const [row] = await db.select({ text: transcripts.text }).from(transcripts).where(eq(transcripts.mediaAssetId, answer.mediaAssetId)).limit(1);
  if (row) return { task: source.itemSnapshot.prompt, speech: row.text };
  if (transcribe) {
    const mediaAssetId = answer.mediaAssetId;
    void previousAnswerText({
      orgId: ctx.assessment.orgId,
      previous: { mediaAssetId },
      transcriber: opts.transcriber ?? getTranscriber(),
      budgetMs: PRESENTATION_STT_BUDGET_MS,
    }).catch((error) => console.error(`[dialog] media=${mediaAssetId} presentation transcription for the follow-up failed`, error));
  }
  return { task: source.itemSnapshot.prompt, speech: null };
}

/** Writes the decision's `ai_runs` rows (purpose DIALOG_PARTNER); returns the model call's id, if any. */
async function writeLiveRuns(orgId: string, responseId: string, runs: readonly LiveRunLog[]): Promise<string | undefined> {
  let modelRun: string | undefined;
  for (const r of runs) {
    const [row] = await db
      .insert(aiRuns)
      .values({
        orgId,
        purpose: "DIALOG_PARTNER",
        model: r.model,
        promptHash: r.promptHash ?? null,
        inputRef: `item_response:${responseId}`,
        outputRef: r.outputRef ?? null,
        inputTokens: r.inputTokens ?? null,
        outputTokens: r.outputTokens ?? null,
        costUsd: r.costUsd === null || r.costUsd === undefined ? null : String(r.costUsd),
        error: r.error ?? null,
      })
      .returning({ id: aiRuns.id });
    if (r.kind === "MODEL" && row) modelRun = row.id;
  }
  return modelRun;
}

/**
 * Serves move `m` of a live dialogue (spec 2026-12-11). As the scripted turn: refused out of range (the move cap) or
 * while an earlier move is open; the move is decided once without a lock (`decideLiveMove`: transcription of the last
 * answer, the model, the voice, the script as fallback) and the first stored decision wins; each request below
 * DIALOG_LINE_SERVES counts a serve and gets the audio's signed URL. A request after the last step stores the end
 * (`dialogLive.ended`) and gets `live.end`, no line. The response adds the step, its "Now: ..." line in the candidate's
 * language and, at A1 to B1, the line's text; never the goal, the marker, the source or a rule.
 */
async function serveLiveTurn(
  ctx: ExamCandidateContext,
  response: ItemResponseRow,
  dialog: NonNullable<ReturnType<typeof dialogOf>>,
  m: number,
  opts: ServeOptions,
): Promise<ServeTurnResult> {
  const n = turnCount(dialog);
  if (!inRange(m, liveMoveCap(n))) return { ok: false, code: "TURN_OUT_OF_RANGE" };
  const live = liveContextOf(response.itemSnapshot, dialog.key);
  if (!live) return { ok: false, code: "NOT_A_DIALOG" };
  const profile = LEVEL_PROFILES[live.level];
  const seen = response.answer ?? {};
  const turnsSeen = seen.turns ?? [];
  const now = opts.now ?? Date.now;
  const stepLines = liveDialogSteps(response.itemSnapshot.teil?.setKey);
  const endResponse = (): ServeTurnResult => ({
    ok: true,
    turn: m,
    turns: n,
    answerSeconds: 0,
    src: null,
    text: null,
    servesLeft: 0,
    live: { step: n, steps: n, doNow: null, say: null, showText: profile.showText, endSilenceMs: profile.endSilenceMs, end: true },
  });
  // Over: every later request (a reload, a second tab) hears the end again.
  if (seen.dialogLive?.ended) return endResponse();
  for (let k = 0; k < m; k++) if (!dialogTurnClosed(turnsSeen[k])) return { ok: false, code: "TURN_NOT_READY" };

  let fresh: { decision: LiveDecision; runId?: string } | null = null;
  if (!turnsSeen[m]?.partner) {
    const { answers, typed } = await answersBefore(ctx, turnsSeen, m, opts);
    const env = opts.env ?? process.env;
    const complete = opts.live?.complete ?? geminiPartnerCall(env) ?? (async () => Promise.reject(new Error("NO_MODEL: GOOGLE_AI_API_KEY is not set")));
    const followUpOf = dialogShape(live.level, response.itemSnapshot.teil?.part ?? "")?.followUpOf ?? null;
    // The presentation is context only: a failed lookup leaves the partner with its scripted questions as the plan.
    const followUp = followUpOf
      ? await followUpContext(ctx, response, live.level, followUpOf, opts, m === 0).catch((error) => {
          console.error(`[dialog] response=${response.id} follow-up context failed`, error);
          return null;
        })
      : null;
    const decision = await decideLiveMove(
      {
        ctx: followUp ? { ...live, followUp } : live,
        turns: turnsSeen.slice(0, m),
        answers,
        typed,
        m,
        voice: { mode: seen.dialogLive?.voice === "SCRIPT" ? "SCRIPT" : "LIVE", ...(seen.dialogLive?.voiceId ? { voiceId: seen.dialogLive.voiceId } : {}) },
      },
      { complete, speak: opts.live?.speak ?? elevenLabsSpeak, budgetMs: opts.live?.budgetMs ?? liveBudgetMs(env), now },
    );
    const runId = await writeLiveRuns(ctx.assessment.orgId, response.id, decision.runs);
    fresh = { decision, runId };
  }

  const served: { stored: boolean; ended: boolean; outcome: "AUDIO" | "TEXT" | "NONE"; partner?: DialogPartnerTurn } = { stored: false, ended: false, outcome: "NONE" };
  await updateDialogAnswer(response.id, (a) => {
    let next: ItemAnswer = a.dialogLive ? a : { ...a, dialogLive: { on: true, at: new Date(now()).toISOString() } };
    if (next.dialogLive?.ended) {
      served.ended = true;
      return next === a ? a : next;
    }
    if (!next.turns?.[m]?.partner && fresh) {
      const d = fresh.decision;
      if (d.goalMetPrev && m > 0) next = withMoveGoal(next, m - 1, d.goalMetPrev);
      if (d.end) {
        served.ended = true;
        return { ...next, dialogLive: { ...(next.dialogLive as DialogLiveState), ended: true } };
      }
      next = withTurnPartner(next, m, { ...d.partner, ...(fresh.runId ? { runId: fresh.runId } : {}), at: new Date(now()).toISOString(), serves: 0 });
      served.stored = true;
      // One conversation, one voice: the live voice of the first line stays, and once it fails the script's stays.
      next = { ...next, dialogLive: withDialogVoice(next.dialogLive as DialogLiveState, d) };
    }
    const p = next.turns?.[m]?.partner;
    if (!p) return next === a ? a : next;
    if (p.serves < DIALOG_LINE_SERVES) {
      served.outcome = "AUDIO";
      next = withTurnPartner(next, m, { ...p, serves: p.serves + 1 });
    } else if (opts.failedLoad) {
      served.outcome = "TEXT";
      next = withTurnPartner(next, m, { ...p, shownAsText: true });
    }
    served.partner = next.turns?.[m]?.partner;
    return next;
  });
  if (served.ended) {
    console.log(`[dialog] response=${response.id} live end at move=${m}`);
    return endResponse();
  }
  const p = served.partner;
  if (!p) throw new Error(`live dialogue move ${m} of response ${response.id} has no stored decision`);
  if (served.stored) console.log(`[dialog] response=${response.id} move=${m} step=${p.step} move=${p.move} source=${p.source}${p.fallback ? ` fallback=${p.fallback}` : ""} live_ms=${p.liveMs ?? 0}`);

  const step = Math.min(n - 1, Math.max(0, p.step ?? m));
  const scriptLine = dialogLine(dialog.key, step, p.line);
  const say = p.say ?? scriptLine.say;
  const audioKey = p.audioKey ?? scriptLine.audioKey;
  const liveTurn = {
    step,
    steps: n,
    doNow: stepLines?.[step]?.[ctx.locale] ?? null,
    say: profile.showText ? say : null,
    showText: profile.showText,
    endSilenceMs: profile.endSilenceMs,
    end: false,
  };
  const base = { ok: true as const, turn: m, turns: n, answerSeconds: dialog.turns[step].answerSeconds, servesLeft: Math.max(0, DIALOG_LINE_SERVES - p.serves), live: liveTurn };
  if (served.outcome === "AUDIO") {
    if (!audioKey) return { ok: false, code: "NO_AUDIO" };
    return { ...base, src: await getStorage().getSignedUrl(audioKey, LINE_URL_SECONDS), text: null };
  }
  if (served.outcome === "TEXT") return { ...base, src: null, text: say };
  return { ...base, src: null, text: null };
}

/**
 * The text of a served live move for "Show text" (B2 and C1, the `dialog/text` route): stored as used (`textShown`,
 * for the teacher) and returned. Refused for a scripted dialogue (NOT_A_DIALOG) and a move not served (TURN_NOT_SERVED).
 */
export async function liveMoveText(response: ItemResponseRow, m: number): Promise<{ ok: true; text: string } | { ok: false; code: DialogErrorCode }> {
  const dialog = dialogOf(response.itemSnapshot);
  if (!dialog || !response.answer?.dialogLive?.on) return { ok: false, code: "NOT_A_DIALOG" };
  if (!inRange(m, liveMoveCap(turnCount(dialog)))) return { ok: false, code: "TURN_OUT_OF_RANGE" };
  const after = await updateDialogAnswer(response.id, (a) => withMoveTextShown(a, m));
  const p = after?.turns?.[m]?.partner;
  if (!p) return { ok: false, code: "TURN_NOT_SERVED" };
  console.log(`[dialog] response=${response.id} move=${m} textShown`);
  return { ok: true, text: p.say ?? dialogLine(dialog.key, Math.min(turnCount(dialog) - 1, p.step ?? m), p.line).say };
}

/**
 * Serves turn `turn` of a dialogue (the `dialog/turn` route, D4 and D7). Refused for another item (NOT_A_DIALOG), a
 * turn the script lacks (TURN_OUT_OF_RANGE) and while an earlier turn is open (TURN_NOT_READY). The decision is made
 * once, without a lock, and stored by the first writer; a concurrent request gets the stored one. Each request below
 * DIALOG_LINE_SERVES counts a serve and gets the line's signed URL (a line without audio counts the serve and is
 * NO_AUDIO, so the client's failed loads still reach the text); past it, a request flagged `failedLoad` gets the line
 * as text (stored `shownAsText`), any other gets neither (the candidate goes straight to answering).
 */
export async function serveDialogTurn(
  ctx: ExamCandidateContext,
  run: SectionRunRow,
  response: ItemResponseRow,
  turn: number,
  opts: ServeOptions = {},
): Promise<ServeTurnResult> {
  const dialog = dialogOf(response.itemSnapshot);
  if (!dialog) return { ok: false, code: "NOT_A_DIALOG" };
  if (dialogIsLive(response, turn, opts.env ?? process.env)) return serveLiveTurn(ctx, response, dialog, turn, opts);
  const n = turnCount(dialog);
  if (!inRange(turn, n)) return { ok: false, code: "TURN_OUT_OF_RANGE" };
  const seen = response.answer ?? {};
  for (let k = 0; k < turn; k++) if (!dialogTurnClosed(seen.turns?.[k])) return { ok: false, code: "TURN_NOT_READY" };

  const now = opts.now ?? Date.now;
  let fresh: DialogPartnerTurn | null = null;
  if (!seen.turns?.[turn]?.partner) {
    const decision = await decideDialogBranch({
      orgId: ctx.assessment.orgId,
      turn: dialog.key.turns[turn],
      previous: turn > 0 ? seen.turns?.[turn - 1] : undefined,
      transcriber: opts.transcriber ?? getTranscriber(),
      budgetMs: opts.budgetMs ?? dialogBranchBudgetMs(),
      now,
    });
    fresh = { ...decision, at: new Date(now()).toISOString(), serves: 0 };
  }

  // Decided above without a lock; under the lock the first stored decision wins and the serve is counted.
  const served: { stored: boolean; outcome: "AUDIO" | "TEXT" | "NONE"; partner?: DialogPartnerTurn } = { stored: false, outcome: "NONE" };
  await updateDialogAnswer(response.id, (a) => {
    let next = a;
    if (!next.turns?.[turn]?.partner && fresh) {
      next = withTurnPartner(next, turn, fresh);
      served.stored = true;
    }
    const p = next.turns?.[turn]?.partner;
    if (!p) return a;
    if (p.serves < DIALOG_LINE_SERVES) {
      served.outcome = "AUDIO";
      next = withTurnPartner(next, turn, { ...p, serves: p.serves + 1 });
    } else if (opts.failedLoad) {
      served.outcome = "TEXT";
      next = withTurnPartner(next, turn, { ...p, shownAsText: true });
    }
    served.partner = next.turns?.[turn]?.partner;
    return next;
  });
  const p = served.partner;
  // Only a decision made by a request that lost the race to a reader that saw none could miss here: never silently.
  if (!p) throw new Error(`dialogue turn ${turn} of response ${response.id} has no stored decision`);
  if (served.stored) console.log(`[dialog] response=${response.id} turn=${turn} line=${p.line} reason=${p.reason} ms=${p.ms}`);
  const outcome = served.outcome;

  const line = dialogLine(dialog.key, turn, p.line);
  const base = { ok: true as const, turn, turns: n, answerSeconds: dialog.turns[turn].answerSeconds, servesLeft: Math.max(0, DIALOG_LINE_SERVES - p.serves) };
  if (outcome === "AUDIO") {
    if (!line.audioKey) {
      console.error(`[dialog] response=${response.id} turn=${turn} line=${p.line} has no audio (run ${run.id})`);
      return { ok: false, code: "NO_AUDIO" };
    }
    return { ...base, src: await getStorage().getSignedUrl(line.audioKey, LINE_URL_SECONDS), text: null };
  }
  if (outcome === "TEXT") {
    console.log(`[dialog] response=${response.id} turn=${turn} line=${p.line} shownAsText`);
    return { ...base, src: null, text: line.say };
  }
  return { ...base, src: null, text: null };
}

/**
 * Closes a turn without a recording (the `dialog/close` route, D16): with the typed text (trimmed to 2000
 * characters) or as empty. Refused for a turn not served yet (TURN_NOT_SERVED) and one with a recording
 * (TURN_HAS_RECORDING); a repeated close changes nothing and is accepted.
 */
export async function closeDialogTurn(
  _ctx: ExamCandidateContext,
  _run: SectionRunRow,
  response: ItemResponseRow,
  turn: number,
  text: string | null,
): Promise<{ ok: true } | { ok: false; code: DialogErrorCode }> {
  const dialog = dialogOf(response.itemSnapshot);
  if (!dialog) return { ok: false, code: "NOT_A_DIALOG" };
  if (!inRange(turn, moveBound(dialog, response.answer))) return { ok: false, code: "TURN_OUT_OF_RANGE" };
  const typed = typeof text === "string" ? text.slice(0, MAX_TURN_TEXT) : null;
  const closed: { refusal: DialogErrorCode | null } = { refusal: null };
  await updateDialogAnswer(response.id, (a) => {
    const t = a.turns?.[turn];
    if (!t?.partner) {
      closed.refusal = "TURN_NOT_SERVED";
      return a;
    }
    if (t.mediaAssetId) {
      closed.refusal = "TURN_HAS_RECORDING";
      return a;
    }
    return withTurnClosed(a, turn, typed);
  });
  return closed.refusal ? { ok: false, code: closed.refusal } : { ok: true };
}

/**
 * Why a dialogue turn may not open a recording now (media init, P1.3), or null when it may: the turn must exist
 * (TURN_OUT_OF_RANGE), its line must have been served (TURN_NOT_SERVED) and it must still be open: a turn closed by a
 * recording, a typed text or an empty close takes no recording (TURN_HAS_RECORDING).
 */
export function dialogRecordingRefusal(response: Pick<ItemResponseRow, "itemSnapshot" | "answer">, turn: unknown): DialogErrorCode | null {
  const dialog = dialogOf(response.itemSnapshot);
  if (!dialog) return "NOT_A_DIALOG";
  if (!inRange(turn, moveBound(dialog, response.answer))) return "TURN_OUT_OF_RANGE";
  const t = response.answer?.turns?.[turn];
  if (!t?.partner) return "TURN_NOT_SERVED";
  if (dialogTurnClosed(t)) return "TURN_HAS_RECORDING";
  return null;
}

/**
 * Attaches a finished (or salvaged) turn recording to `answer.turns[dialogTurn]` of its item response; the first
 * recording of a turn stays (one take per turn). True when the turn now holds this recording. Not for other
 * recordings (no item response or no turn): false.
 */
export async function attachDialogRecording(asset: { id: string; itemResponseId: string | null; dialogTurn: number | null }): Promise<boolean> {
  const { itemResponseId, dialogTurn } = asset;
  if (!itemResponseId || dialogTurn === null || dialogTurn < 0) return false;
  const after = await updateDialogAnswer(itemResponseId, (a) => withTurnRecording(a, dialogTurn, asset.id));
  return after?.turns?.[dialogTurn]?.mediaAssetId === asset.id;
}

/** The refusal body of a dialogue route: the code, and its message in the candidate's language (`candidate.*.json` `errors`). */
export function dialogRefusal(ctx: CandidateContext, code: DialogErrorCode | ErrorCode, status = 409): Response {
  return candidateJson({ error: code, message: candidateT(ctx.locale)(`errors.${code}`) }, { status });
}
