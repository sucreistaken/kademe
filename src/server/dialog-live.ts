import { chooseProvider, DEFAULT_GEMINI_MODEL, hashPrompt, readGeminiBody, toGeminiSchema, type AiMessage, type GeminiResponseBody } from "@/lib/ai";
import { synthesizeDialogLine, type DialogTtsResult } from "@/lib/exam/dialog-tts";
import { chooseDialogLine, dialogLine, type DialogShape } from "@/lib/exam/teil/dialog";
import {
  allowedMoves,
  buildPartnerMessages,
  canExtraMove,
  classifyAnswer,
  contentSentences,
  fixedLine,
  languageNoticeUsed,
  LEVEL_PROFILES,
  parsePartnerMove,
  PARTNER_JSON_SCHEMA,
  stepOfMove,
  neutralizePraise,
  validatePartnerLine,
  withoutBackchannel,
  type ExchangeEntry,
  type FollowUpContext,
  type LineCheck,
  type LiveLevel,
  type PartnerMove,
  type PartnerPromptInput,
} from "@/lib/exam/teil/live-dialog";
import type { DialogKey, DialogLine, DialogPartnerTurn, DialogTurnAnswer, DialogVoice, LiveFallbackReason, LiveGoalMet, LiveMove } from "@/lib/exam/types";

/*
 * The live dialogue partner, server half (spec 2026-12-11, architecture B): decides one move of the partner from the
 * moves so far and the candidate's answers. Pure apart from its two injected calls (the model and the voice), so the
 * fallback paths are tested offline and `pnpm teil:dialog-sim` drives the very same function. The caller
 * (`serveDialogTurn`) transcribes the answers, writes the `ai_runs` rows this returns and stores the move.
 *
 * Order of a move after the first: the last answer is classified; a help request, an injection, "are you an AI" or the
 * first answer in another language get a fixed line (never generated) and the step's question again; otherwise the
 * model writes the move within `budgetMs`, the move must be one its situation allows and the line must pass
 * `validatePartnerLine`; then the line is voiced. A slow or wrong model costs the candidate nothing: the script's line
 * of the next step (its alternative when the old rule matches) is said instead, in the same live voice.
 *
 * One conversation, one voice (user 2026-12-15: "a woman speaks, then a man comes"). Every line of a live dialogue,
 * the scripted ones included, is voiced by the one live voice the dialogue began with (`voice.voiceId`). Only when that
 * voice fails does the dialogue leave it, once and for good: the failing move plays the script's own clip and reports
 * `voiceFailed`, the caller stores `dialogLive.voice = "SCRIPT"`, and every later move is the script's line of its step
 * with that line's own clip (`voice.mode === "SCRIPT"`, no model call, no fixed lines, a "Wie bitte?" replays the
 * clip). So a dialogue is heard in one voice, or in the live voice and then the script's voice, never alternating.
 *
 * A follow-up part (B1 S4, B2 S4, `ctx.followUp`) asks about the candidate's own presentation: with its transcript the
 * model opens the dialogue itself with a question tied to it, and every prompt carries the presentation.
 */

export type LiveContext = {
  level: LiveLevel;
  partner: string;
  card: string;
  informal: boolean;
  shape: Pick<DialogShape, "lineWords">;
  goals: string[];
  key: DialogKey;
  /** The presentation a follow-up part asks about (absent for every other part). */
  followUp?: FollowUpContext;
};

export type ModelAnswer = { text: string; model: string; inputTokens: number | null; outputTokens: number | null };

export type LiveDeps = {
  /** One model call; must stop at the signal. */
  complete: (messages: AiMessage[], signal: AbortSignal) => Promise<ModelAnswer>;
  /** Voices a line (cached by text) in `voiceId`, else the configured voice of the partner's gender; throws when it cannot. */
  speak: (text: string, voice: DialogVoice, speed: number, voiceId?: string) => Promise<DialogTtsResult>;
  budgetMs: number;
  now?: () => number;
};

/** What the caller writes to `ai_runs`: the model call (`MODEL`) and a voiced line (`TTS`). */
export type LiveRunLog = {
  kind: "MODEL" | "TTS";
  model: string;
  promptHash?: string;
  inputTokens?: number | null;
  outputTokens?: number | null;
  costUsd?: number | null;
  outputRef?: string | null;
  error?: string | null;
  ms: number;
};

/** The move without its serve bookkeeping (`at`, `serves`), which the caller adds. */
export type LiveMoveDecision = Omit<DialogPartnerTurn, "at" | "serves">;

export type LiveDecision =
  | { end: true; goalMetPrev: LiveGoalMet | null; runs: LiveRunLog[]; ms: number }
  | {
      end: false;
      partner: LiveMoveDecision;
      goalMetPrev: LiveGoalMet | null;
      runs: LiveRunLog[];
      ms: number;
      /** The live voice that spoke the line (the caller keeps the first one for the whole dialogue). */
      voiceId?: string;
      /** The live voice failed on this move: it plays the script's clip, and the rest of the dialogue is the script. */
      voiceFailed?: boolean;
    };

/** The voice of a dialogue so far (`answer.dialogLive`): the live voice it began with, or the script's once that failed. */
export type LiveVoiceState = { mode: "LIVE" | "SCRIPT"; voiceId?: string };

export type LiveDecisionInput = {
  ctx: LiveContext;
  /** The moves so far (each closed), in order. */
  turns: readonly DialogTurnAnswer[];
  /** Per move so far, the candidate's answer as text (transcript or typed), null when nothing was said or it is unknown. */
  answers: readonly (string | null)[];
  typed?: readonly boolean[];
  /** The move to decide (= turns.length). */
  m: number;
  /** Default: the live voice, the configured one of the partner's gender. */
  voice?: LiveVoiceState;
};

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e)).slice(0, 500);

/** The script's line of step `t` after the answer `previous` (its alternative when the rule matches). */
export function scriptedLineFor(key: DialogKey, t: number, previous: string | null): DialogLine {
  return dialogLine(key, t, chooseDialogLine(key.turns[t], previous));
}

/** The line the move before `m` said (as stored, or the script's line of its step). */
function previousSay(input: LiveDecisionInput, prev: number): string {
  const p = input.turns[prev]?.partner;
  if (p?.say) return p.say;
  return dialogLine(input.ctx.key, stepOfMove(input.turns, prev), p?.line ?? "DEFAULT").say;
}

/** Calls the model within the budget; resolves with the answer or a failure reason, never throws. */
async function callModel(
  deps: LiveDeps,
  messages: AiMessage[],
): Promise<{ ok: true; answer: ModelAnswer; ms: number } | { ok: false; reason: "TIMEOUT" | "MODEL_FAILED"; error: string; ms: number }> {
  const now = deps.now ?? Date.now;
  const start = now();
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<"TIMEOUT">((resolve) => {
    timer = setTimeout(() => {
      controller.abort(new Error(`timeout after ${deps.budgetMs} ms`));
      resolve("TIMEOUT");
    }, deps.budgetMs);
  });
  const call = deps.complete(messages, controller.signal);
  call.catch(() => undefined);
  try {
    const first = await Promise.race([call, timeout]);
    if (first === "TIMEOUT") return { ok: false, reason: "TIMEOUT", error: `timeout after ${deps.budgetMs} ms`, ms: now() - start };
    return { ok: true, answer: first, ms: now() - start };
  } catch (e) {
    if (controller.signal.aborted) return { ok: false, reason: "TIMEOUT", error: `timeout after ${deps.budgetMs} ms`, ms: now() - start };
    return { ok: false, reason: "MODEL_FAILED", error: errorText(e), ms: now() - start };
  } finally {
    clearTimeout(timer);
  }
}

type ModelOutcome = { ok: true; move: PartnerMove } | { ok: false; reason: LiveFallbackReason; goalMet: LiveGoalMet | null };

/**
 * One model move: the call within the budget, a move its situation allows, and (except CLOSE) a line that passes the
 * check `checkFor` gives for it, after the one praise repair. Writes its `ai_runs` entry to `runs`; never throws.
 */
async function modelMove(deps: LiveDeps, promptInput: PartnerPromptInput, runs: LiveRunLog[], checkFor: (move: PartnerMove) => LineCheck): Promise<ModelOutcome> {
  const messages = buildPartnerMessages(promptInput);
  const promptHash = hashPrompt(messages);
  const called = await callModel(deps, messages);
  if (!called.ok) {
    runs.push({ kind: "MODEL", model: "gemini", promptHash, error: called.error, ms: called.ms });
    return { ok: false, reason: called.reason, goalMet: null };
  }
  const parsed = parsePartnerMove(called.answer.text);
  const allowed = allowedMoves(promptInput);
  const run: LiveRunLog = {
    kind: "MODEL",
    model: called.answer.model,
    promptHash,
    inputTokens: called.answer.inputTokens,
    outputTokens: called.answer.outputTokens,
    ms: called.ms,
  };
  if (!parsed || !allowed.includes(parsed.move)) {
    runs.push({ ...run, error: parsed ? `move ${parsed.move} not allowed (${allowed.join(", ")})` : "answer is not a partner move" });
    return { ok: false, reason: "INVALID", goalMet: null };
  }
  if (parsed.move !== "CLOSE") {
    parsed.say = neutralizePraise(parsed.say);
    const problems = validatePartnerLine(parsed.say, checkFor(parsed));
    if (problems.length) {
      runs.push({ ...run, error: `invalid line: ${problems.join("; ")}: ${JSON.stringify(parsed.say.slice(0, 300))}` });
      return { ok: false, reason: "INVALID", goalMet: parsed.goalMet };
    }
  }
  runs.push(run);
  return { ok: true, move: parsed };
}

/**
 * Decides move `m`. Never throws for a provider's sake: a model failure falls back to the script in the live voice, a
 * voice failure to the script's own clips for the rest of the dialogue; only a dialogue the script cannot serve (no
 * turns) would throw.
 */
export async function decideLiveMove(input: LiveDecisionInput, deps: LiveDeps): Promise<LiveDecision> {
  const now = deps.now ?? Date.now;
  const started = now();
  const { ctx, m } = input;
  const { key } = ctx;
  const steps = key.turns.length;
  const profile = LEVEL_PROFILES[ctx.level];
  const runs: LiveRunLog[] = [];
  const voiceId = input.voice?.voiceId;

  /**
   * Voices `say` in the dialogue's live voice. When that fails, the script's own clip of `fallbackLine` (and its text)
   * is served instead and the decision says `voiceFailed`, so the rest of the dialogue stays with the script's voice.
   */
  const voiced = async (
    move: Omit<LiveMoveDecision, "audioKey" | "audioMs" | "liveMs" | "say"> & { say: string },
    fallbackLine: DialogLine,
    slower = false,
  ): Promise<LiveDecision> => {
    const speed = profile.ttsSpeed - (slower && (ctx.level === "A1" || ctx.level === "A2") ? 0.05 : 0);
    try {
      const tts = await deps.speak(move.say, key.voice, speed, voiceId);
      if (!tts.cached) runs.push({ kind: "TTS", model: tts.model, outputRef: tts.key, costUsd: tts.costUsd, inputTokens: tts.chars, ms: tts.ms });
      return {
        end: false,
        partner: { ...move, audioKey: tts.key, audioMs: tts.durationMs, liveMs: now() - started },
        goalMetPrev: null,
        runs,
        ms: now() - started,
        voiceId: tts.voiceId,
      };
    } catch (e) {
      runs.push({ kind: "TTS", model: "elevenlabs", error: errorText(e), ms: 0 });
      const scripted: LiveMoveDecision = {
        ...move,
        say: fallbackLine.say,
        source: "SCRIPT",
        fallback: "TTS_FAILED",
        ...(fallbackLine.audioKey ? { audioKey: fallbackLine.audioKey } : {}),
        ...(fallbackLine.audioMs ? { audioMs: fallbackLine.audioMs } : {}),
        liveMs: now() - started,
      };
      return { end: false, partner: scripted, goalMetPrev: null, runs, ms: now() - started, voiceFailed: true };
    }
  };
  const withGoal = (d: LiveDecision, goalMetPrev: LiveGoalMet | null): LiveDecision => ({ ...d, goalMetPrev });
  const end = (goalMetPrev: LiveGoalMet | null): LiveDecision => ({ end: true, goalMetPrev, runs, ms: now() - started });
  const lineOf = (t: number, line: DialogLine) => (line === key.turns[t].line ? ("DEFAULT" as const) : ("ALT" as const));
  const stepLine = (t: number, line: DialogLine) => ({ line: lineOf(t, line), step: t });

  /** The script's line `line` of step `t` with its own clip: every move once the live voice failed. */
  const scriptClip = (t: number, line: DialogLine, extra: Partial<LiveMoveDecision> = {}): LiveDecision => ({
    end: false,
    partner: {
      reason: "NO_ALT",
      from: null,
      ms: 0,
      ...stepLine(t, line),
      move: "REACT_AND_ASK",
      source: "SCRIPT",
      fallback: "SCRIPT_VOICE",
      say: line.say,
      ...(line.audioKey ? { audioKey: line.audioKey } : {}),
      ...(line.audioMs ? { audioMs: line.audioMs } : {}),
      liveMs: now() - started,
      ...extra,
    },
    goalMetPrev: null,
    runs,
    ms: now() - started,
  });

  const scriptVoice = input.voice?.mode === "SCRIPT";

  // The first move: the script's opening line in the live voice, or for a follow-up part with the presentation's
  // transcript the model's opening question about it (the opening line when the model fails).
  if (m === 0) {
    const line = key.turns[0].line;
    if (scriptVoice) return scriptClip(0, line, { move: "ASK" });
    const opening = { line: "DEFAULT" as const, reason: "NO_ALT" as const, from: null, ms: 0, step: 0, move: "ASK" as const, source: "SCRIPT" as const, say: line.say };
    if (!ctx.followUp?.speech?.trim()) return voiced({ ...opening, fallback: "FIRST_LINE" }, line);
    const promptInput: PartnerPromptInput = {
      level: ctx.level,
      partner: ctx.partner,
      card: ctx.card,
      informal: ctx.informal,
      shape: ctx.shape,
      goals: ctx.goals,
      script: key.turns.map((t) => t.line.say),
      exchange: [],
      nextStep: 0,
      repeat: false,
      extraAllowed: false,
      followUp: ctx.followUp,
      opening: true,
    };
    const out = await modelMove(deps, promptInput, runs, () => ({
      level: ctx.level,
      lineWords: ctx.shape.lineWords,
      informal: ctx.informal,
      scriptSentences: contentSentences(line.say).length,
    }));
    if (!out.ok) return voiced({ ...opening, fallback: out.reason }, line);
    return voiced({ ...opening, move: "REACT_AND_ASK", source: "LIVE", say: out.move.say }, line);
  }

  const prev = m - 1;
  const s = stepOfMove(input.turns, prev);
  const answer = input.answers[prev] ?? null;
  const kind = classifyAnswer(answer);
  const extraOk = canExtraMove(input.turns, s);
  const next = s + 1 < steps ? s + 1 : null;
  const base = { reason: "NO_ALT" as const, from: null, ms: 0 };
  const scriptNext = next === null ? null : scriptedLineFor(key, next, answer);
  const own = input.turns[prev]?.partner?.line ?? "DEFAULT";

  // The live voice failed earlier: the script alone, in its own clips (no model, whose line it could not voice).
  if (scriptVoice) {
    if (kind === "NOT_UNDERSTOOD" && extraOk) return scriptClip(s, dialogLine(key, s, own), { move: "REPEAT" });
    if (!scriptNext || next === null) return end(kind === "EMPTY" ? "no" : null);
    return scriptClip(next, scriptNext);
  }

  // Fixed lines: never generated, the question of the step again (an extra move) or the next step's scripted line.
  const fixedKind =
    kind === "HELP" || kind === "INJECTION" || kind === "AI_QUESTION" ? kind : kind === "NON_GERMAN" && !languageNoticeUsed(input.turns) ? "NON_GERMAN" : null;
  if (fixedKind) {
    const reason: LiveFallbackReason = fixedKind === "NON_GERMAN" ? "FIXED_LANGUAGE" : (`FIXED_${fixedKind}` as LiveFallbackReason);
    const prefix = fixedLine(fixedKind, ctx.informal);
    if (extraOk) {
      const again = previousSay(input, prev);
      const fallback = dialogLine(key, s, own);
      return withGoal(
        await voiced({ ...base, line: own, step: s, move: "REDIRECT", source: "SCRIPT", fallback: reason, say: `${prefix} ${withoutBackchannel(again)}` }, fallback),
        "no",
      );
    }
    if (scriptNext && next !== null) {
      return withGoal(
        await voiced({ ...base, ...stepLine(next, scriptNext), move: "REACT_AND_ASK", source: "SCRIPT", fallback: reason, say: `${prefix} ${withoutBackchannel(scriptNext.say)}` }, scriptNext),
        "no",
      );
    }
    return end("no");
  }

  const repeat = kind === "NOT_UNDERSTOOD" && extraOk;
  if (kind === "EMPTY" && !extraOk && next === null) return end("no");

  // The model writes the move.
  const exchange: ExchangeEntry[] = input.turns.map((_, k) => ({
    step: stepOfMove(input.turns, k),
    say: previousSay(input, k),
    answer: input.answers[k] ?? null,
    typed: input.typed?.[k] ?? false,
  }));
  const promptInput: PartnerPromptInput = {
    level: ctx.level,
    partner: ctx.partner,
    card: ctx.card,
    informal: ctx.informal,
    shape: ctx.shape,
    goals: ctx.goals,
    script: key.turns.map((t) => t.line.say),
    exchange,
    nextStep: next,
    repeat,
    extraAllowed: extraOk && !repeat,
    ...(ctx.followUp ? { followUp: ctx.followUp } : {}),
  };

  const fallBack = async (reason: LiveFallbackReason, goalMetPrev: LiveGoalMet | null): Promise<LiveDecision> => {
    if (repeat) {
      // "Wie bitte?" without a model: the last line again, slower at A1 and A2.
      return withGoal(
        await voiced({ ...base, line: own, step: s, move: "REPEAT", source: "SCRIPT", fallback: reason, say: previousSay(input, prev) }, dialogLine(key, s, own), true),
        goalMetPrev,
      );
    }
    if (!scriptNext || next === null) return end(goalMetPrev);
    return withGoal(await voiced({ ...base, ...stepLine(next, scriptNext), move: "REACT_AND_ASK", source: "SCRIPT", fallback: reason, say: scriptNext.say }, scriptNext), goalMetPrev);
  };

  const out = await modelMove(deps, promptInput, runs, (parsed) => {
    const extra = parsed.move !== "REACT_AND_ASK";
    const scriptFor = extra ? dialogLine(key, s, own) : (scriptNext as DialogLine);
    return { level: ctx.level, lineWords: ctx.shape.lineWords, informal: ctx.informal, extra, scriptSentences: contentSentences(scriptFor.say).length };
  });
  if (!out.ok) return fallBack(out.reason, out.goalMet === null ? null : kind === "EMPTY" ? "no" : out.goalMet);
  const parsed = out.move;
  const goalMetPrev: LiveGoalMet = kind === "EMPTY" ? "no" : parsed.goalMet;
  if (parsed.move === "CLOSE") return end(goalMetPrev);
  const extra = parsed.move !== "REACT_AND_ASK";
  const targetStep = extra ? s : (next as number);
  const fallbackLine = extra ? dialogLine(key, s, own) : (scriptNext as DialogLine);
  const move: LiveMove = parsed.move;
  return withGoal(
    await voiced(
      { ...base, ...(extra ? { line: own, step: targetStep } : stepLine(targetStep, fallbackLine)), move, source: "LIVE", say: parsed.say },
      fallbackLine,
      move === "REPEAT" || move === "REPROMPT",
    ),
    goalMetPrev,
  );
}

/**
 * The default model call: Gemini (`GOOGLE_AI_API_KEY`), the model `DIALOG_LIVE_MODEL`, else `GEMINI_MODEL`, with the
 * least thinking and a low temperature, JSON out, no retries (the budget is the retry: the script plays). The URL
 * carries the key, so it never reaches an error text.
 */
export function geminiPartnerCall(env: Record<string, string | undefined> = process.env): LiveDeps["complete"] | null {
  const config = chooseProvider({ ...env, AI_PROVIDER: "gemini" });
  if (!config || config.kind !== "gemini") return null;
  const model = env.DIALOG_LIVE_MODEL?.trim() || config.model || DEFAULT_GEMINI_MODEL;
  return async (messages, signal) => {
    const system = messages.filter((x) => x.role === "system").map((x) => x.content).join("\n\n");
    const contents = messages.filter((x) => x.role !== "system").map((x) => ({ role: x.role === "assistant" ? "model" : "user", parts: [{ text: x.content }] }));
    let res: Response;
    try {
      res = await fetch(`${config.baseUrl}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(config.apiKey)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents,
          systemInstruction: { parts: [{ text: system }] },
          generationConfig: {
            responseMimeType: "application/json",
            responseSchema: toGeminiSchema(PARTNER_JSON_SCHEMA),
            temperature: 0.4,
            maxOutputTokens: 400,
            thinkingConfig: { thinkingLevel: "minimal" },
          },
        }),
        signal,
      });
    } catch (e) {
      throw new Error(`gemini network error: ${e instanceof Error ? e.name : "unknown"}`);
    }
    if (!res.ok) throw new Error(`gemini ${res.status}: ${(await res.text()).slice(0, 300)}`);
    const reading = readGeminiBody((await res.json()) as GeminiResponseBody);
    if (!reading.text.trim()) throw new Error("gemini returned an empty answer");
    return { text: reading.text, model, inputTokens: reading.inputTokens, outputTokens: reading.outputTokens };
  };
}

/** The default voice: ElevenLabs (`synthesizeDialogLine`), 4 s at most per line, in the dialogue's voice when given. */
export const elevenLabsSpeak: LiveDeps["speak"] = (text, voice, speed, voiceId) =>
  synthesizeDialogLine({ text, voice, speed, timeoutMs: 4000, ...(voiceId ? { voiceId } : {}) });
