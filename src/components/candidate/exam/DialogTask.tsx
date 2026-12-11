"use client";

import { useEffect, useReducer, useRef, useState, type ReactNode } from "react";
import { Check, Info, Volume2 } from "lucide-react";
import { ScratchPad } from "@/components/candidate/exam/notes/ScratchPad";
import { useProctor } from "@/components/candidate/proctor/ProctorProvider";
import { buttonVariants, DisabledReason } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { Spinner } from "@/components/ui/spinner";
import { apiSend } from "@/lib/client/api";
import { MEDIA_ERROR_KEY, mediaErrorKind } from "@/lib/client/media-error";
import type { ProctorEngine } from "@/lib/client/proctor/engine";
import { CHUNK_MS, ChunkedUploader, pickChunkedRecorderMime } from "@/lib/client/recorder";
import type { CandidateDialog, CandidateItem } from "@/lib/exam/safe";
import { DIALOG_EARLIEST_STOP_MS } from "@/lib/exam/teil/dialog";
import type { DialogTurnAnswer, ItemAnswer } from "@/lib/exam/types";
import { useT } from "@/i18n/candidate-client";
import { cn } from "@/lib/cn";
import {
  answerLeftMs,
  canEndAnswer,
  closeTurn,
  DIALOG_MEDIA_INIT_PATH,
  dialogBarPhase,
  dialogReducer,
  dialogResumeTurn,
  dialogStep,
  initialDialogFlow,
  mediaInitBody,
  prepareLeftMs,
  requestLine,
  requestMoveText,
  type DialogEvent,
  type DialogFlow,
  type DialogSend,
  type DialogWhere,
  withClosedTurn,
} from "./dialog-flow";
import { TaskImages } from "./ExamImage";
import { startSilence, trackSilence, type SilenceTracker } from "./live-silence";
import { followTaskCamera, showStream, type TaskCamera } from "./task-camera";
import { TASK_BACK_ANCHOR, TASK_LEFT, TASK_RIGHT, TASK_SPLIT, taskBackFor } from "./item-parts";
import { PartHeader } from "./PartHeader";
import { Clock, LevelMeter, SPEAKING_VIDEO } from "./SpeakingPanel";
import type { SpeakingPhase } from "./speaking-flow";
import { durationText } from "./TaskExpectations";
import { TaskPromptCard } from "./TaskPromptCard";
import { TaskSourceText } from "./TaskSource";
import { useStickySplit } from "./SplitRow";

/*
 * A dialogue task (plan 2026-12-04 step 6, P3.3): a scripted partner speaks one pre-made line per turn, then the
 * candidate's answer to it is recorded, turn after turn, until every turn is closed. The sibling of the speaking task
 * (MediaItems.tsx SpeakingItem): the same two columns, the same panel with the camera, the ring and one large button,
 * one step at a time.
 *
 * What the browser knows is `content.dialog` (the partner's name, each turn's seconds, the open turn) and, per turn, the
 * turn route's answer: a signed URL of the line's audio, or the line as text after two failed plays (D7). The line's
 * text is never shown otherwise; transcripts, rules and the chosen branch never reach this page. Each answer is its own
 * audio-only recording (D5) uploaded with the turn it answers; a turn that cannot be recorded is closed by a typed
 * answer or without one (DIALOG_CLOSE_PATH). The server alone writes the answer's turns; this page keeps its own record
 * of the turns the server confirmed since the page loaded (`answer.turns`); with the payload's open turn it tells the
 * bottom bar when the dialogue is over (answer-progress.ts `dialogOpenTurn`).
 */

/** A load that shows no sign of playing for this long counts as a failed line. */
const LINE_STALL_MS = 15_000;
/** A recorder that has not started this long after the answer began counts as a failed answer. */
const RECORDER_START_MS = 15_000;

/** The partner tile takes the place and size of the clock ring (SpeakingPanel `Clock`). */
const RING_SIZE = 124;
const BIG_BUTTON = "h-14 w-full text-[17px]";

/** The partner, where the ring sits while the partner has the word: the name's first letter, and sound bars while the line plays. */
function PartnerTile({ partner, speaking }: { partner: string; speaking: boolean }) {
  const td = useT("teilDialog");
  const initial = partner.trim().charAt(0).toLocaleUpperCase("de-DE") || "?";
  return (
    <div className="flex flex-col items-center gap-2" data-role="dialog-partner">
      <div className="relative grid shrink-0 place-items-center rounded-full bg-accent-soft" style={{ width: RING_SIZE, height: RING_SIZE }}>
        <span aria-hidden className="text-[46px] font-extrabold leading-none text-accent">
          {initial}
        </span>
        <span className="sr-only">{`${td("partnerLabel")}: ${partner}`}</span>
      </div>
      <div aria-hidden className="flex h-6 items-end gap-[4px]" data-speaking={speaking ? "" : undefined}>
        {[10, 18, 24, 16, 9].map((h, i) => (
          <span
            key={i}
            className={cn("w-[5px] rounded-[2px]", speaking ? "bg-accent motion-safe:animate-pulse" : "bg-line")}
            style={{ height: `${speaking ? h : 6}px`, animationDelay: `${i * 140}ms` }}
          />
        ))}
      </div>
    </div>
  );
}

/**
 * "Turn 2 of 5" and one segment per step: behind (accent), current (brand), ahead (line), as the speaking steps are
 * drawn. With a live partner, one line under it says what to do in this step, in the candidate's language ("Now: ...").
 */
function TurnHeader({ flow }: { flow: DialogFlow }) {
  const td = useT("teilDialog");
  const { step, steps } = dialogStep(flow);
  const label = flow.phase === "PREPARE" ? td("prepareTitle") : td("turnOf", { n: Math.min(step + 1, steps), total: steps });
  const state = (i: number) => (flow.phase === "DONE" || i < step ? "done" : flow.phase !== "PREPARE" && i === step ? "active" : "todo");
  const doNow = flow.phase !== "DONE" && flow.phase !== "PREPARE" ? (flow.move?.doNow ?? null) : null;
  return (
    <div className="flex flex-col gap-2" data-role="dialog-turns">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <p className="tnum text-[15px] font-bold leading-none text-ink">{label}</p>
        <div aria-hidden className="flex items-center gap-1.5">
          {Array.from({ length: steps }, (_, i) => (
            <span
              key={i}
              data-state={state(i)}
              className={cn("h-2 w-6 rounded-full", state(i) === "done" && "bg-accent", state(i) === "active" && "bg-brand", state(i) === "todo" && "bg-line")}
            />
          ))}
        </div>
      </div>
      {doNow ? (
        <p className="text-[15px] font-semibold leading-[1.4] text-ink" data-role="dialog-now">
          {td("now", { text: doNow })}
        </p>
      ) : null}
    </div>
  );
}

/**
 * The live partner's line as text (A1 to B1, shown while it plays and while answering), or at B2 and C1 the quiet
 * "Show text" link that asks for it (logged for the teacher). Nothing for the scripted partner.
 */
function LiveLine({ flow, partner, shown, onShow }: { flow: DialogFlow; partner: string; shown: string | null; onShow?: () => void }) {
  const td = useT("teilDialog");
  const move = flow.move;
  if (!flow.liveMode || !move || (flow.phase !== "LISTENING" && flow.phase !== "ANSWERING") || flow.lineText) return null;
  const text = move.say ?? shown;
  if (text) {
    return (
      <div className="rounded-[16px] border-2 border-line bg-cream px-4 py-3" data-role="dialog-line">
        <p className="text-[13px] font-bold text-ink-2">{partner}</p>
        <p lang="de" className="mt-1 text-[17px] font-bold leading-[1.4] text-ink">
          {text}
        </p>
      </div>
    );
  }
  return (
    <button
      type="button"
      onClick={onShow}
      className="min-h-9 self-start text-[14px] font-semibold text-ink-2 underline underline-offset-2 hover:text-ink"
      data-role="dialog-show-text"
    >
      {td("showText")}
    </button>
  );
}

/**
 * The dialogue's panel, drawn from its state alone (like SpeakingPanel): the turn counter on top, the camera and the
 * phase's picture under it (the preparation ring, the partner, the answer ring with the microphone level), and at most
 * one large button for the step the candidate is in. DialogTask drives it; the tests draw it per phase.
 */
export function DialogPanel({
  flow,
  partner,
  leftMs,
  totalMs,
  video,
  micLevel = null,
  canEnd = false,
  blocked = false,
  onBegin,
  onEnd,
  onListen,
  onRetry,
  notice,
  fallback,
  shownText = null,
  onShowText,
  autoEnd = false,
}: {
  flow: DialogFlow;
  partner: string;
  /** The running clock's time left (preparation or answer) and its whole length. */
  leftMs: number;
  totalMs: number;
  /** The camera picture (a live <video> in the exam). */
  video: ReactNode;
  micLevel?: number | null;
  /** "End answer" may be pressed (DIALOG_EARLIEST_STOP_MS have passed). */
  canEnd?: boolean;
  /** The browser refused to start the line by itself: one "Listen" button plays it. */
  blocked?: boolean;
  onBegin?: () => void;
  onEnd?: () => void;
  onListen?: () => void;
  onRetry?: () => void;
  /** Why a recording failed, said in full. */
  notice?: ReactNode;
  /** After a failed answer: type it, or go on without one (DialogTypedFallback). */
  fallback?: ReactNode;
  /** A live line's text asked for with "Show text" (B2 and C1). */
  shownText?: string | null;
  onShowText?: () => void;
  /** A live answer ends by itself after a silence (the microphone level is known). */
  autoEnd?: boolean;
}) {
  const t = useT("exam");
  const td = useT("teilDialog");
  const { phase } = flow;
  const recording = phase === "ANSWERING" && flow.live;
  const announce =
    phase === "LISTENING" ? td("speaking", { partner }) : recording ? td("yourTurn") : phase === "SAVING" ? t("saving") : phase === "DONE" ? td("doneTitle") : "";
  const waiting = (text: string) => (
    <p className="flex items-center gap-2 text-[16px] font-semibold text-ink-2">
      <Spinner aria-hidden className="size-5" role={undefined} aria-label={undefined} />
      {text}
    </p>
  );
  return (
    <div data-dialog-phase={phase} className="flex flex-col gap-4 rounded-[22px] border-2 border-line bg-surface p-4 lg:flex-1">
      <TurnHeader flow={flow} />
      <LiveLine flow={flow} partner={partner} shown={shownText} onShow={onShowText} />

      {phase === "ANSWERING" && flow.lineText ? (
        <div className="rounded-[16px] border-2 border-line bg-cream px-4 py-3" data-role="dialog-line-text">
          <p className="text-[13px] font-bold text-ink-2">{td("lineTextLabel", { partner })}</p>
          <p lang="de" className="mt-1 text-[17px] font-bold leading-[1.4] text-ink">
            {flow.lineText}
          </p>
        </div>
      ) : null}

      <div className="grid flex-1 items-center gap-4 sm:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="relative mx-auto w-full max-w-[260px]">
          {video}
          {recording ? (
            // The one place red is allowed: the recording dot, on the camera picture.
            <p className="absolute start-2.5 top-2.5 inline-flex items-center gap-1.5 rounded-full bg-ink/80 px-2.5 py-1 text-[12.5px] font-bold text-white">
              <span aria-hidden className="size-2.5 rounded-full bg-danger motion-safe:animate-pulse" />
              {t("speakingRecording")}
            </p>
          ) : null}
        </div>
        <div className="flex flex-col items-center gap-3 text-center">
          {phase === "PREPARE" ? <Clock label={t("speakingPrepareLabel")} leftMs={leftMs} totalMs={totalMs} /> : null}
          {phase === "LOADING" ? (
            <>
              <PartnerTile partner={partner} speaking={false} />
              {waiting(flow.error === "LINE" ? td("reloading") : flow.turn === 0 ? td("starting") : td("thinking", { partner }))}
            </>
          ) : null}
          {phase === "LISTENING" ? (
            <>
              <PartnerTile partner={partner} speaking={!blocked} />
              <p className="text-[16px] font-bold text-ink">{td("speaking", { partner })}</p>
              {blocked ? <p className="max-w-[240px] text-[13.5px] leading-[1.45] text-ink-2">{td("listenBlocked")}</p> : null}
            </>
          ) : null}
          {phase === "ANSWERING" ? (
            recording ? (
              <>
                <Clock label={td("yourTurn")} leftMs={leftMs} totalMs={totalMs} />
                {micLevel !== null ? <LevelMeter level={micLevel} label={t("speakingMic")} /> : null}
              </>
            ) : (
              waiting(td("micStarting"))
            )
          ) : null}
          {phase === "ANSWERING" && flow.heard ? <p className="max-w-[240px] text-[13.5px] leading-[1.45] text-ink-2">{td("heard")}</p> : null}
          {phase === "SAVING" ? waiting(t("saving")) : null}
          {phase === "DONE" ? (
            <>
              <span aria-hidden className="grid size-14 place-items-center rounded-full bg-accent text-white">
                <Check className="size-8" strokeWidth={3} />
              </span>
              <p className="text-[19px] font-extrabold text-ink">{td("doneTitle")}</p>
              <p className="max-w-[240px] text-[14px] leading-[1.45] text-ink-2">{td("doneHint")}</p>
            </>
          ) : null}
          {phase === "FAILED" ? (
            <p className="max-w-[240px] text-[16px] font-semibold leading-[1.4] text-ink">{flow.error === "NETWORK" ? td("networkFailed") : td("saveFailed")}</p>
          ) : null}
        </div>
      </div>

      <p aria-live="polite" className="sr-only">
        {announce}
      </p>

      {phase === "PREPARE" ? (
        <>
          <button type="button" onClick={onBegin} className={cn(buttonVariants({ variant: "primary", size: "lg" }), BIG_BUTTON)}>
            {td("begin")}
          </button>
          <p className="-mt-1 text-center text-[13px] leading-[1.4] text-ink-2">{td("prepareHint")}</p>
        </>
      ) : null}
      {phase === "LISTENING" && blocked ? (
        <button type="button" onClick={onListen} className={cn(buttonVariants({ variant: "primary", size: "lg" }), BIG_BUTTON)}>
          <Volume2 aria-hidden className="size-5" strokeWidth={2.25} />
          {td("listen")}
        </button>
      ) : null}
      {recording ? (
        <>
          <button type="button" disabled={!canEnd} onClick={onEnd} className={cn(buttonVariants({ variant: "primary", size: "lg" }), BIG_BUTTON)}>
            {flow.liveMode ? td("doneAnswer") : td("endAnswer")}
          </button>
          {canEnd ? (
            autoEnd ? (
              <p className="-mt-2 text-center text-[13px] leading-[1.4] text-ink-2">{td("autoEndHint")}</p>
            ) : null
          ) : (
            <DisabledReason className="-mt-2 text-center">{td("endAnswerWait", { n: DIALOG_EARLIEST_STOP_MS / 1000 })}</DisabledReason>
          )}
        </>
      ) : null}
      {phase === "FAILED" && flow.error === "NETWORK" ? (
        <button type="button" onClick={onRetry} className={cn(buttonVariants({ variant: "primary", size: "lg" }), BIG_BUTTON)}>
          {t("retry")}
        </button>
      ) : null}
      {notice}
      {phase === "FAILED" && flow.error === "SAVE" ? fallback : null}
    </div>
  );
}

/**
 * After an answer could not be recorded or sent: type it (one filled button sends it) or go on without one (a quiet
 * text button). Either closes the turn on the server; the conversation goes on with the next line.
 */
export function DialogTypedFallback({
  value,
  onChange,
  onSend,
  onSkip,
  sending,
  sendFailed,
}: {
  value: string;
  onChange: (text: string) => void;
  onSend: () => void;
  onSkip: () => void;
  sending: boolean;
  sendFailed: boolean;
}) {
  const td = useT("teilDialog");
  const t = useT("exam");
  const empty = !value.trim();
  return (
    <div className="flex flex-col gap-2" data-role="dialog-typed">
      <label className="flex flex-col gap-1.5">
        <span className="text-[14px] font-bold text-ink">{td("typeLabel")}</span>
        <span className="text-[13px] leading-[1.4] text-ink-2">{td("typeHint")}</span>
        <textarea
          lang="de"
          rows={4}
          value={value}
          disabled={sending}
          onChange={(e) => onChange(e.target.value)}
          className="w-full rounded-[10px] border border-line-strong bg-surface px-3 py-2 text-[15px]"
          spellCheck={false}
        />
      </label>
      <button type="button" disabled={empty || sending} onClick={onSend} className={cn(buttonVariants({ variant: "primary", size: "lg" }), "h-12 w-full text-[15px]")}>
        {sending ? t("saving") : td("send")}
      </button>
      {empty ? <DisabledReason className="text-center">{td("sendWait")}</DisabledReason> : null}
      {sendFailed ? <Notice role="alert">{td("sendFailed")}</Notice> : null}
      <button
        type="button"
        disabled={sending}
        onClick={onSkip}
        className="mx-auto min-h-9 text-[14px] font-semibold text-ink-2 underline underline-offset-2 hover:text-ink disabled:cursor-not-allowed disabled:opacity-60"
      >
        {td("skipTurn")}
      </button>
    </div>
  );
}

/**
 * What this part is (D14): the official exam has a person here, this one a recorded voice with a fixed conversation,
 * or (live partner) a computer voice that reacts to the answers.
 */
function DialogInfo({ live = false }: { live?: boolean }) {
  const td = useT("teilDialog");
  return (
    <section aria-label={td("infoTitle")} className="mb-4 flex items-start gap-3 rounded-[16px] bg-accent-soft px-4 py-3" data-role="dialog-info">
      <Info aria-hidden className="mt-0.5 size-5 shrink-0 text-accent" strokeWidth={2.2} />
      <div>
        <p className="text-[14.5px] font-bold text-ink">{td("infoTitle")}</p>
        <p className="mt-1 text-[14px] leading-[1.5] text-ink">{live ? td("infoLive") : td("info")}</p>
      </div>
    </section>
  );
}

/** The times and what is looked at, the quiet box under the task, as for a speaking task (TaskExpectations). */
function DialogExpectations({ thinkSeconds, turns }: { thinkSeconds: number; turns: ReadonlyArray<{ answerSeconds: number }> }) {
  const ti = useT("examItems");
  const te = useT("teilExam");
  const td = useT("teilDialog");
  // The part's shape (DIALOG_SHAPE) gives every turn the same seconds; the longest is said should one ever differ.
  const each = Math.max(0, ...turns.map((x) => x.answerSeconds));
  const criteria = [ti("assessTask"), td("assessInteraction"), ti("assessRange"), ti("assessAccuracy"), ti("assessFluency"), ti("assessPronunciation")];
  return (
    <div className="mt-5 rounded-[12px] bg-canvas px-4 py-3" data-role="assessment">
      <div className="text-overline uppercase text-muted">{ti("assessTitle")}</div>
      <p className="tnum mt-1.5 text-[14px] font-semibold text-ink">
        {td("times", { think: durationText(te, thinkSeconds), turns: turns.length, answer: durationText(te, each) })}
      </p>
      <ul role="list" className="mt-1.5 grid list-disc gap-x-6 gap-y-0.5 ps-4 text-[13.5px] leading-[1.5] text-ink-2 marker:text-muted sm:grid-cols-2">
        {criteria.map((c) => (
          <li key={c}>{c}</li>
        ))}
      </ul>
    </div>
  );
}

const codeOf = (err: unknown) => (err as { code?: string } | null)?.code;

export function DialogTask({
  token,
  sectionPosition,
  item,
  dialog,
  answer,
  onChange,
  engine,
  onPhaseChange,
}: {
  token: string;
  sectionPosition: number;
  item: CandidateItem;
  dialog: CandidateDialog;
  answer: ItemAnswer;
  onChange: (a: ItemAnswer) => void;
  engine: ProctorEngine | null;
  /** The bottom bar's phase (dialogBarPhase), on every change; null when this task is left. */
  onPhaseChange?: (phase: SpeakingPhase | null) => void;
}) {
  const t = useT("exam");
  const f = useT("examFlow");
  const { snap } = useProctor();
  const micLevel = snap && snap.mic === "ok" ? snap.micLevel : null;
  const content = item.content.kind === "SPEAKING" ? item.content : null;
  const thinkSeconds = content?.thinkSeconds ?? 30;
  const [flow, dispatch] = useReducer(dialogReducer, null, () =>
    initialDialogFlow({ turns: dialog.turns.length, next: dialogResumeTurn(dialog, answer), live: dialog.live }, Date.now()),
  );
  const [now, setNow] = useState(() => Date.now());
  const [blocked, setBlocked] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [typed, setTyped] = useState("");
  const [sending, setSending] = useState(false);
  const [sendFailed, setSendFailed] = useState(false);
  /** "Show text" of a live move (B2 and C1): the move it was asked for and its text. */
  const [shown, setShown] = useState<{ turn: number; text: string } | null>(null);
  /** The live answer's silence tracking (automatic end), reset with each recording. */
  const silenceRef = useRef<SilenceTracker | null>(null);
  const micRef = useRef<number | null>(micLevel);

  const flowRef = useRef(flow);
  const answerRef = useRef(answer);
  const mounted = useRef(true);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const cameraRef = useRef<TaskCamera | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  // The conversation panel beside the task stays in view while a long task scrolls by (split-layout.ts).
  const split = useStickySplit();
  /** The line of the turn being played (the turn route's signed URL). */
  const lineSrc = useRef<string | null>(null);
  /** The turn request in flight, so a repeated effect run (Strict Mode) never asks the server twice. */
  const inflight = useRef<{ key: string; request: Promise<DialogEvent> } | null>(null);
  /** The turn whose recorder was started, so it is started once. */
  const recorderFor = useRef<number | null>(null);
  const lineWatchdog = useRef<number | undefined>(undefined);

  useEffect(() => {
    flowRef.current = flow;
    answerRef.current = answer;
    micRef.current = micLevel;
  });

  // A live move answers its step: the step's seconds (a step may have two moves).
  const answerSecondsOf = (fl: DialogFlow) => dialog.turns[fl.liveMode ? (fl.move?.step ?? fl.turn) : fl.turn]?.answerSeconds ?? 30;
  const where: DialogWhere = { sectionPosition, sequence: item.sequence };
  const send: DialogSend = (path, body) => apiSend(token, path, body);

  // The bottom bar follows the conversation (it waits until the last turn is closed).
  const barPhase = dialogBarPhase(flow);
  const reportPhase = useRef(onPhaseChange);
  useEffect(() => {
    reportPhase.current = onPhaseChange;
  });
  useEffect(() => {
    reportPhase.current?.(barPhase);
  }, [barPhase]);
  useEffect(() => () => reportPhase.current?.(null), []);

  // The proctoring voice check expects talking here, and the partner's line is not a helper in the room.
  const talking = flow.phase !== "DONE" && flow.phase !== "FAILED";
  useEffect(() => {
    engine?.suppressVoice("dialog", talking);
    return () => engine?.suppressVoice("dialog", false);
  }, [engine, talking]);

  // The camera picture and the microphone: the proctoring camera, followed as it changes (a resume after a reload
  // starts it anew while this task is on screen), else one of its own (as the speaking task does).
  const errorText = useRef(f);
  useEffect(() => {
    errorText.current = f;
  });
  useEffect(() => {
    const camera = followTaskCamera({
      engine,
      openOwn: () => navigator.mediaDevices.getUserMedia({ video: true, audio: true }),
      onStream: (stream) => showStream(videoRef.current, stream),
      onError: (err) => setMediaError(errorText.current(MEDIA_ERROR_KEY[mediaErrorKind(err)])),
    });
    cameraRef.current = camera;
    return () => {
      camera.stop();
      if (cameraRef.current === camera) cameraRef.current = null;
    };
  }, [engine]);

  // Leaving the task (the section's time ran out): the answer being recorded is still sent, the line stops.
  useEffect(() => {
    mounted.current = true;
    const audio = audioRef.current;
    return () => {
      mounted.current = false;
      window.clearTimeout(lineWatchdog.current);
      audio?.pause();
      const recorder = recorderRef.current;
      if (recorder && recorder.state === "recording") recorder.stop();
    };
  }, []);

  // The clocks: the preparation, then each answer once its recorder runs. Their end moves on by itself.
  const ticking = flow.phase === "PREPARE" || (flow.phase === "ANSWERING" && flow.live);
  useEffect(() => {
    if (!ticking) return;
    const id = window.setInterval(() => {
      const at = Date.now();
      setNow(at);
      const fl = flowRef.current;
      if (fl.phase === "PREPARE" && prepareLeftMs(fl, thinkSeconds, at) === 0) dispatch({ type: "START", at });
      else if (fl.phase === "ANSWERING" && fl.live && answerLeftMs(fl, answerSecondsOf(fl), at) === 0) dispatch({ type: "TIME_UP", at });
      else if (fl.phase === "ANSWERING" && fl.live && fl.liveMode && fl.move && micRef.current !== null) {
        // A live answer ends by itself after the level's silence, once the candidate has spoken (as "Done").
        const tracker = silenceRef.current && silenceRef.current.startedAt === fl.since ? silenceRef.current : startSilence(fl.since);
        const r = trackSilence(tracker, micRef.current, at, fl.move.endSilenceMs);
        silenceRef.current = r.tracker;
        if (r.end && canEndAnswer(fl, at)) dispatch({ type: "STOP", at });
      }
    }, 200);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ticking, thinkSeconds]);

  /** Records turn `turn` as closed on this page (the bar then knows when the dialogue is over). */
  function markClosed(turn: number, entry: DialogTurnAnswer) {
    if (!mounted.current) return;
    const next = withClosedTurn(answerRef.current, turn, entry);
    answerRef.current = next;
    onChange(next);
  }

  // LOADING: the server decides (once) and serves the turn's line.
  useEffect(() => {
    if (flow.phase !== "LOADING") return;
    const key = `${flow.turn}:${flow.since}`;
    if (inflight.current?.key !== key) inflight.current = { key, request: requestLine(send, flow, where, Date.now) };
    const request = inflight.current.request;
    let cancelled = false;
    void request.then((event) => {
      if (cancelled) return;
      if (event.type === "LINE") lineSrc.current = event.src;
      dispatch(event);
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flow.phase, flow.turn, flow.since]);

  function armLineWatchdog() {
    window.clearTimeout(lineWatchdog.current);
    lineWatchdog.current = window.setTimeout(() => {
      if (flowRef.current.phase !== "LISTENING") return;
      audioRef.current?.pause();
      dispatch({ type: "LINE_FAILED", at: Date.now() });
    }, LINE_STALL_MS);
  }

  /** Plays the line; a browser that refuses to start it by itself gets the "Listen" button (same play). */
  function playLine() {
    const audio = audioRef.current;
    const src = lineSrc.current;
    if (!audio || !src) {
      dispatch({ type: "LINE_FAILED", at: Date.now() });
      return;
    }
    // `audio.src` reads back absolute, and local storage hands out a relative URL.
    if (audio.error || audio.src !== new URL(src, window.location.href).href) audio.src = src;
    armLineWatchdog();
    audio.play().then(
      () => setBlocked(false),
      (err: unknown) => {
        const name = (err as { name?: string } | null)?.name;
        if (name === "AbortError" || flowRef.current.phase !== "LISTENING") return;
        window.clearTimeout(lineWatchdog.current);
        if (name === "NotAllowedError") setBlocked(true);
        else dispatch({ type: "LINE_FAILED", at: Date.now() });
      },
    );
  }

  // LISTENING: the line plays once, by itself.
  useEffect(() => {
    if (flow.phase !== "LISTENING") return;
    playLine();
    return () => window.clearTimeout(lineWatchdog.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flow.phase, flow.since]);

  /** The microphone for the answer: the proctoring stream's audio, else a microphone of its own. */
  async function microphone(): Promise<{ tracks: MediaStreamTrack[]; own: MediaStream | null }> {
    const live = (cameraRef.current?.current()?.getAudioTracks() ?? []).filter((tr) => tr.readyState === "live");
    if (live.length) return { tracks: live.map((tr) => tr.clone()), own: null };
    const own = await navigator.mediaDevices.getUserMedia({ audio: true });
    return { tracks: own.getAudioTracks(), own };
  }

  /** One audio-only recording per turn (D5), uploaded as it is made and tagged with its turn. */
  async function startRecorder(turn: number) {
    const stillHere = () => mounted.current && flowRef.current.phase === "ANSWERING" && flowRef.current.turn === turn && !flowRef.current.live;
    const giveUp = window.setTimeout(() => {
      if (stillHere()) dispatch({ type: "SAVE_FAILED", at: Date.now() });
    }, RECORDER_START_MS);
    const fail = (err: unknown) => {
      window.clearTimeout(giveUp);
      if (!stillHere()) return;
      setMediaError(f(MEDIA_ERROR_KEY[mediaErrorKind(err)]));
      dispatch({ type: "SAVE_FAILED", at: Date.now() });
    };
    let mic: { tracks: MediaStreamTrack[]; own: MediaStream | null };
    try {
      mic = await microphone();
    } catch (err) {
      fail(err);
      return;
    }
    const stopTracks = () => {
      mic.tracks.forEach((tr) => tr.stop());
      mic.own?.getTracks().forEach((tr) => tr.stop());
    };
    const mime = pickChunkedRecorderMime("audio");
    let uploader: ChunkedUploader;
    try {
      uploader = await ChunkedUploader.open(token, DIALOG_MEDIA_INIT_PATH, mediaInitBody(where, turn), mime || "audio/webm");
    } catch (err) {
      stopTracks();
      if (codeOf(err) === "TURN_HAS_RECORDING" && stillHere()) {
        // Another tab already answered this turn: it is closed, the conversation goes on.
        window.clearTimeout(giveUp);
        markClosed(turn, { closedEmpty: true });
        dispatch({ type: "SAVE_FAILED", at: Date.now() });
        dispatch({ type: "CLOSED", at: Date.now() });
        return;
      }
      fail(err);
      return;
    }
    // Too late (the start was given up, or the task was left): this take is left as it is.
    if (!stillHere()) {
      stopTracks();
      return;
    }
    let recorder: MediaRecorder;
    try {
      recorder = new MediaRecorder(new MediaStream(mic.tracks), mime ? { mimeType: mime, audioBitsPerSecond: 64_000 } : undefined);
    } catch (err) {
      stopTracks();
      fail(err);
      return;
    }
    window.clearTimeout(giveUp);
    const startedAt = Date.now();
    recorder.ondataavailable = (e) => uploader.push(e.data);
    recorder.onerror = () => {
      if (recorder.state !== "inactive") recorder.stop();
    };
    recorder.onstop = async () => {
      stopTracks();
      try {
        await uploader.finish(Date.now() - startedAt);
        markClosed(turn, { mediaAssetId: uploader.uploadRef });
        dispatch({ type: "SAVED", at: Date.now() });
      } catch (err) {
        if (!mounted.current) return;
        setMediaError(f(MEDIA_ERROR_KEY[mediaErrorKind(err)]));
        dispatch({ type: "SAVE_FAILED", at: Date.now() });
      }
    };
    recorderRef.current = recorder;
    recorder.start(CHUNK_MS);
    dispatch({ type: "RECORDING", at: startedAt });
  }

  // ANSWERING: the recorder starts by itself once the line is over; the turn's clock starts with it.
  useEffect(() => {
    if (flow.phase !== "ANSWERING" || flow.live || recorderFor.current === flow.turn) return;
    recorderFor.current = flow.turn;
    void startRecorder(flow.turn);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flow.phase, flow.live, flow.turn]);

  // SAVING: the recorder stops; its upload closes the turn.
  useEffect(() => {
    if (flow.phase !== "SAVING") return;
    const recorder = recorderRef.current;
    if (recorder && recorder.state === "recording") recorder.stop();
    else if (!recorder) dispatch({ type: "SAVE_FAILED", at: Date.now() });
  }, [flow.phase, flow.since]);

  /** Closes the turn without a recording: with the typed answer, or without one. */
  async function close(text: string | null) {
    const flowNow = flowRef.current;
    setSending(true);
    setSendFailed(false);
    const closed = await closeTurn(send, flowNow, where, text, Date.now);
    if (!mounted.current) return;
    setSending(false);
    if (!closed) {
      setSendFailed(true);
      return;
    }
    markClosed(flowNow.turn, closed.entry);
    setTyped("");
    setMediaError(null);
    dispatch(closed.event);
  }

  // A live dialogue's end is the server's word: the page records it, so the bottom bar knows (answer-progress.ts).
  useEffect(() => {
    if (flow.phase !== "DONE" || !flow.liveMode || answerRef.current.dialogLive?.ended) return;
    const next: ItemAnswer = { ...answerRef.current, dialogLive: { on: true, at: new Date().toISOString(), ended: true } };
    answerRef.current = next;
    onChange(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flow.phase, flow.liveMode]);

  /** "Show text" (B2 and C1): asks the server for the line of the move on screen; the use is logged there. */
  async function showText() {
    const fl = flowRef.current;
    const text = await requestMoveText(send, fl, where);
    if (text && mounted.current && flowRef.current.turn === fl.turn) setShown({ turn: fl.turn, text });
  }

  if (!content) return null;
  const answering = flow.phase === "ANSWERING";
  const leftMs = flow.phase === "PREPARE" ? prepareLeftMs(flow, thinkSeconds, now) : answering ? answerLeftMs(flow, answerSecondsOf(flow), now) : 0;
  const totalMs = (flow.phase === "PREPARE" ? thinkSeconds : answerSecondsOf(flow)) * 1000;
  return (
    <div className={TASK_SPLIT}>
      <div {...split.start(TASK_LEFT)} {...TASK_BACK_ANCHOR}>
        {item.part ? <PartHeader part={item.part} prompt={item.prompt} /> : null}
        {flow.phase === "PREPARE" ? <DialogInfo live={flow.liveMode} /> : null}
        <TaskImages sequence={item.sequence} images={content.images} />
        <TaskPromptCard text={item.prompt} points={content.studentPoints} />
        <TaskSourceText item={item} />
        <DialogExpectations thinkSeconds={thinkSeconds} turns={dialog.turns} />
        <ScratchPad token={token} sectionPosition={sectionPosition} padKey={`speaking-${item.sequence}`} collapsible defaultOpen={false} />
      </div>
      <div {...split.end(TASK_RIGHT)} {...taskBackFor(item.sequence)}>
        <DialogPanel
          flow={flow}
          partner={dialog.partner}
          leftMs={leftMs}
          totalMs={totalMs}
          video={<video ref={videoRef} muted playsInline aria-label={t("speakingCamera")} className={SPEAKING_VIDEO} />}
          micLevel={micLevel}
          canEnd={canEndAnswer(flow, now)}
          blocked={blocked}
          onBegin={() => dispatch({ type: "START", at: Date.now() })}
          onEnd={() => dispatch({ type: "STOP", at: Date.now() })}
          onListen={playLine}
          onRetry={() => dispatch({ type: "START", at: Date.now() })}
          shownText={shown && shown.turn === flow.turn ? shown.text : null}
          onShowText={() => void showText()}
          autoEnd={flow.liveMode && micLevel !== null}
          notice={mediaError ? <Notice role="alert">{mediaError}</Notice> : null}
          fallback={
            <DialogTypedFallback
              value={typed}
              onChange={setTyped}
              onSend={() => void close(typed)}
              onSkip={() => void close(null)}
              sending={sending}
              sendFailed={sendFailed}
            />
          }
        />
        {/* One element for every line of the conversation: a browser that let it play once lets it play again. */}
        <audio
          ref={audioRef}
          preload="auto"
          onPlaying={() => {
            window.clearTimeout(lineWatchdog.current);
            setBlocked(false);
          }}
          onWaiting={() => {
            if (flowRef.current.phase === "LISTENING") armLineWatchdog();
          }}
          onTimeUpdate={(e) => {
            if (flowRef.current.phase === "LISTENING" && !e.currentTarget.paused) window.clearTimeout(lineWatchdog.current);
          }}
          onError={() => {
            if (flowRef.current.phase !== "LISTENING") return;
            window.clearTimeout(lineWatchdog.current);
            dispatch({ type: "LINE_FAILED", at: Date.now() });
          }}
          onEnded={() => {
            window.clearTimeout(lineWatchdog.current);
            if (flowRef.current.phase === "LISTENING") dispatch({ type: "LINE_ENDED", at: Date.now() });
          }}
        />
      </div>
    </div>
  );
}
