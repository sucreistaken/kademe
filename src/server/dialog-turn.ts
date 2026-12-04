import { eq } from "drizzle-orm";
import { db } from "@/db";
import type { Executor } from "@/db/executor";
import { aiRuns, itemResponses, mediaAssets, sectionRuns, transcripts } from "@/db/schema";
import { candidateJson } from "@/lib/candidate-safe";
import type { ErrorCode } from "@/lib/candidate-api";
import type { CandidateContext } from "@/lib/candidate-context";
import type { ExamCandidateContext } from "@/lib/exam-flow";
import { dialogTurnClosed, withTurnClosed, withTurnPartner, withTurnRecording, type DialogErrorCode, type DialogTurnResponse } from "@/lib/exam/dialog-answer";
import { chooseDialogLine, dialogLine } from "@/lib/exam/teil/dialog";
import type { DialogBranchReason, DialogKey, DialogPartnerTurn, DialogTurnAnswer, DialogTurnKey, ItemAnswer, ItemSnapshot } from "@/lib/exam/types";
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
  const byRule = (text: string, from: "TRANSCRIPT" | "TYPED") => {
    if (!text.trim()) return done("DEFAULT", "NO_ANSWER", from);
    const line = chooseDialogLine(input.turn, text);
    return done(line, line === "ALT" ? "MATCH" : "NO_MATCH", from);
  };

  if (!input.turn.alt) return done("DEFAULT", "NO_ALT", null);
  const previous = input.previous;
  const typed = previous?.text?.trim();
  if (typed && !previous?.mediaAssetId) return byRule(typed, "TYPED");
  if (!previous?.mediaAssetId) return done("DEFAULT", "NO_ANSWER", null);

  // One round trip: the recording and a transcript it may already have (the batch job or an earlier request).
  const [asset] = await db
    .select({ storageKey: mediaAssets.storageKey, mime: mediaAssets.mime, durationMs: mediaAssets.durationMs, transcript: transcripts.text })
    .from(mediaAssets)
    .leftJoin(transcripts, eq(transcripts.mediaAssetId, mediaAssets.id))
    .where(eq(mediaAssets.id, previous.mediaAssetId))
    .limit(1);
  if (!asset || (asset.durationMs !== null && asset.durationMs < MIN_ANSWER_MS)) return done("DEFAULT", "NO_ANSWER", null);
  if (asset.transcript !== null && asset.transcript !== undefined) return byRule(asset.transcript, "TRANSCRIPT");
  if (input.budgetMs <= 0) return done("DEFAULT", "TIMEOUT", null);

  const failed = async (reason: "TIMEOUT" | "STT_FAILED", error: string, model: string) => {
    const decision = done("DEFAULT", reason, null);
    await db.insert(aiRuns).values({ orgId: input.orgId, purpose: "DIALOG_BRANCH", model, inputRef: asset.storageKey, error: error.slice(0, 2000) });
    return decision;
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
  const decision = byRule(result.text, "TRANSCRIPT");
  // As the batch job does after writing a transcript: the batch job then skips this recording ("already transcribed"),
  // so a grading opened meanwhile (the section ran out while this request waited) would wait for the cron's sweep.
  if (written) await gradeAfterDecision(previous.mediaAssetId);
  return decision;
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
  opts: { failedLoad?: boolean; transcriber?: Transcriber; budgetMs?: number; now?: () => number } = {},
): Promise<ServeTurnResult> {
  const dialog = dialogOf(response.itemSnapshot);
  if (!dialog) return { ok: false, code: "NOT_A_DIALOG" };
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
  if (!inRange(turn, turnCount(dialog))) return { ok: false, code: "TURN_OUT_OF_RANGE" };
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
  if (!inRange(turn, turnCount(dialog))) return "TURN_OUT_OF_RANGE";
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
