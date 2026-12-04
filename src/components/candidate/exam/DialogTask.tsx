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
import { formatCountdown } from "@/lib/timer";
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
  initialDialogFlow,
  mediaInitBody,
  prepareLeftMs,
  requestLine,
  type DialogEvent,
  type DialogFlow,
  type DialogSend,
  type DialogWhere,
} from "./dialog-flow";
import { TaskImages } from "./ExamImage";
import { TASK_LEFT, TASK_RIGHT, TASK_SPLIT } from "./item-parts";
import { PartHeader } from "./PartHeader";
import { SPEAKING_VIDEO } from "./SpeakingPanel";
import { litBars, timeLeftFraction, type SpeakingPhase } from "./speaking-flow";
import { durationText } from "./TaskExpectations";
import { TaskPromptCard } from "./TaskPromptCard";
import { TaskSourceText } from "./TaskSource";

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
 * of the turns the server confirmed (`answer.turns`), so the bottom bar knows when the dialogue is over.
 */

/** A load that shows no sign of playing for this long counts as a failed line. */
const LINE_STALL_MS = 15_000;
/** A recorder that has not started this long after the answer began counts as a failed answer. */
const RECORDER_START_MS = 15_000;

const RING_SIZE = 124;
const RING_STROKE = 10;
const RING_R = (RING_SIZE - RING_STROKE) / 2;
const RING_LENGTH = 2 * Math.PI * RING_R;
const METER_BARS = 12;
const BIG_BUTTON = "h-14 w-full text-[17px]";

/*
 * DIALOG-MERGE: the ring and the meter below are SpeakingPanel's `Clock` and `LevelMeter`, drawn the same way. They
 * are not exported from SpeakingPanel.tsx (outside this package's files); once they are, import them here instead.
 */
function Clock({ label, leftMs, totalMs }: { label: string; leftMs: number; totalMs: number }) {
  const fraction = timeLeftFraction(leftMs, totalMs);
  const center = RING_SIZE / 2;
  return (
    <div className="flex flex-col items-center gap-2">
      <p className="text-[15px] font-bold text-ink-2">{label}</p>
      <div className="relative grid shrink-0 place-items-center" style={{ width: RING_SIZE, height: RING_SIZE }}>
        <svg aria-hidden viewBox={`0 0 ${RING_SIZE} ${RING_SIZE}`} className="absolute inset-0 -rotate-90">
          <circle cx={center} cy={center} r={RING_R} fill="none" strokeWidth={RING_STROKE} className="stroke-line" />
          <circle
            cx={center}
            cy={center}
            r={RING_R}
            fill="none"
            strokeWidth={RING_STROKE}
            strokeLinecap="round"
            strokeDasharray={RING_LENGTH}
            strokeDashoffset={RING_LENGTH * (1 - fraction)}
            className="stroke-accent motion-safe:transition-[stroke-dashoffset] motion-safe:duration-200 motion-safe:ease-linear"
          />
        </svg>
        <span role="timer" aria-label={label} className="tnum relative text-[38px] font-extrabold leading-none text-ink">
          {formatCountdown(leftMs)}
        </span>
      </div>
    </div>
  );
}

function LevelMeter({ level, label }: { level: number; label: string }) {
  const lit = litBars(level, METER_BARS);
  return (
    <div role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(Math.min(1, level * 4) * 100)} className="flex h-6 items-end gap-[3px]">
      {Array.from({ length: METER_BARS }, (_, i) => (
        <span key={i} aria-hidden className={cn("w-[5px] rounded-[2px]", i < lit ? "bg-accent" : "bg-line")} style={{ height: `${6 + i * 1.5}px` }} />
      ))}
    </div>
  );
}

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

/** "Turn 2 of 5" and one segment per turn: behind (accent), current (brand), ahead (line), as the speaking steps are drawn. */
function TurnHeader({ flow }: { flow: DialogFlow }) {
  const td = useT("teilDialog");
  const label =
    flow.phase === "PREPARE"
      ? td("prepareTitle")
      : td("turnOf", { n: Math.min(flow.turn + 1, flow.turns), total: flow.turns });
  const state = (i: number) => (flow.phase === "DONE" || i < flow.turn ? "done" : flow.phase !== "PREPARE" && i === flow.turn ? "active" : "todo");
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2" data-role="dialog-turns">
      <p className="tnum text-[15px] font-bold leading-none text-ink">{label}</p>
      <div aria-hidden className="flex items-center gap-1.5">
        {Array.from({ length: flow.turns }, (_, i) => (
          <span
            key={i}
            data-state={state(i)}
            className={cn("h-2 w-6 rounded-full", state(i) === "done" && "bg-accent", state(i) === "active" && "bg-brand", state(i) === "todo" && "bg-line")}
          />
        ))}
      </div>
    </div>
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
            {td("endAnswer")}
          </button>
          {canEnd ? null : <DisabledReason className="-mt-2 text-center">{td("endAnswerWait", { n: DIALOG_EARLIEST_STOP_MS / 1000 })}</DisabledReason>}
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

/** What this part is (D14): the official exam has a person here, this one a recorded voice with a fixed conversation. */
function DialogInfo() {
  const td = useT("teilDialog");
  return (
    <section aria-label={td("infoTitle")} className="mb-4 flex items-start gap-3 rounded-[16px] bg-accent-soft px-4 py-3" data-role="dialog-info">
      <Info aria-hidden className="mt-0.5 size-5 shrink-0 text-accent" strokeWidth={2.2} />
      <div>
        <p className="text-[14.5px] font-bold text-ink">{td("infoTitle")}</p>
        <p className="mt-1 text-[14px] leading-[1.5] text-ink">{td("info")}</p>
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

/** A copy of the answer with turn `turn` recorded as closed (this page's own record; the server ignores it). */
function withClosedTurn(answer: ItemAnswer, turn: number, entry: DialogTurnAnswer): ItemAnswer {
  const turns: DialogTurnAnswer[] = Array.from({ length: Math.max(answer.turns?.length ?? 0, turn + 1) }, (_, k) => answer.turns?.[k] ?? {});
  turns[turn] = entry;
  return { ...answer, turns };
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
    initialDialogFlow({ turns: dialog.turns.length, next: dialogResumeTurn(dialog, answer) }, Date.now()),
  );
  const [now, setNow] = useState(() => Date.now());
  const [blocked, setBlocked] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [typed, setTyped] = useState("");
  const [sending, setSending] = useState(false);
  const [sendFailed, setSendFailed] = useState(false);

  const flowRef = useRef(flow);
  const answerRef = useRef(answer);
  const mounted = useRef(true);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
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
  });

  const answerSecondsOf = (turn: number) => dialog.turns[turn]?.answerSeconds ?? 30;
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

  // The camera picture: the proctoring camera when it runs, else one of its own (as the speaking task does).
  useEffect(() => {
    let cancelled = false;
    (async () => {
      let stream = engine?.cameraStream ?? null;
      if (!stream || stream.getTracks().every((tr) => tr.readyState === "ended")) {
        try {
          stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
        } catch (err) {
          if (!cancelled) setMediaError(f(MEDIA_ERROR_KEY[mediaErrorKind(err)]));
          return;
        }
      }
      if (cancelled) return;
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        void videoRef.current.play().catch(() => undefined);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [engine, f]);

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
      else if (fl.phase === "ANSWERING" && fl.live && answerLeftMs(fl, answerSecondsOf(fl.turn), at) === 0) dispatch({ type: "TIME_UP", at });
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
    const live = (streamRef.current?.getAudioTracks() ?? []).filter((tr) => tr.readyState === "live");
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

  if (!content) return null;
  const answering = flow.phase === "ANSWERING";
  const leftMs = flow.phase === "PREPARE" ? prepareLeftMs(flow, thinkSeconds, now) : answering ? answerLeftMs(flow, answerSecondsOf(flow.turn), now) : 0;
  const totalMs = (flow.phase === "PREPARE" ? thinkSeconds : answerSecondsOf(flow.turn)) * 1000;
  return (
    <div className={TASK_SPLIT}>
      <div className={TASK_LEFT}>
        {item.part ? <PartHeader part={item.part} /> : null}
        {flow.phase === "PREPARE" ? <DialogInfo /> : null}
        <TaskImages sequence={item.sequence} images={content.images} />
        <TaskPromptCard text={item.prompt} points={content.studentPoints} />
        <TaskSourceText item={item} />
        <DialogExpectations thinkSeconds={thinkSeconds} turns={dialog.turns} />
        <ScratchPad token={token} sectionPosition={sectionPosition} padKey={`speaking-${item.sequence}`} collapsible defaultOpen={false} />
      </div>
      <div className={TASK_RIGHT}>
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
