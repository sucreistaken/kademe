"use client";

import { useEffect, useReducer, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Check, ChevronDown, Info, Mic, Volume2 } from "lucide-react";
import { useLocale } from "next-intl";
import { ScratchPad } from "@/components/candidate/exam/notes/ScratchPad";
import { useProctor } from "@/components/candidate/proctor/ProctorProvider";
import { DisabledReason } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { Spinner } from "@/components/ui/spinner";
import { apiSend } from "@/lib/client/api";
import { MEDIA_ERROR_KEY, mediaErrorKind } from "@/lib/client/media-error";
import type { ProctorEngine } from "@/lib/client/proctor/engine";
import { CHUNK_MS, ChunkedUploader, pickChunkedRecorderMime } from "@/lib/client/recorder";
import type { CandidateDialog, CandidateItem } from "@/lib/exam/safe";
import { DIALOG_EARLIEST_STOP_MS } from "@/lib/exam/teil/dialog";
import { redemittelFor } from "@/lib/exam/teil/redemittel";
import { PAPER } from "./exam-look";
import { coverPointsFor } from "@/lib/exam/task-prompt";
import type { DialogTurnAnswer, ItemAnswer } from "@/lib/exam/types";
import { formatCountdown } from "@/lib/timer";
import { useT, type TypedT } from "@/i18n/candidate-client";
import { dirOf, isCandidateLocale } from "@/i18n/locale";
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
import { answerLength, dialogThread, type ThreadAnswer, type ThreadEntry, type ThreadLog } from "./dialog-thread";
import { TaskImages } from "./ExamImage";
import { startSilence, trackSilence, type SilenceTracker } from "./live-silence";
import { startMicLevel } from "./mic-level";
import { followTaskCamera, showStream, type TaskCamera } from "./task-camera";
import { TASK_BACK_ANCHOR, TASK_LEFT, TASK_RIGHT, TASK_SPLIT, taskBackFor } from "./item-parts";
import { PartHeader } from "./PartHeader";
import { startPrepareSpeech, watchPrepareSpeech } from "./prepare-speech";
import { PrepareSpeechNote, SPEAKING_VIDEO, START_ATTENTION } from "./SpeakingPanel";
import { litBars, timeLeftFraction, type SpeakingPhase } from "./speaking-flow";
import { durationText } from "./TaskExpectations";
import { TaskPromptCard, type UiText } from "./TaskPromptCard";
import { TaskSourceText } from "./TaskSource";
import { useStickySplit } from "./SplitRow";
import { EX_GO } from "./media-look";

/*
 * A dialogue task (plan 2026-12-04 step 6, P3.3): a partner speaks one line per turn, then the candidate's answer to it
 * is recorded, turn after turn, until the conversation is over.
 *
 * The screen (user 2026-12-11: "the screen is not understood, are we sure it is a two-way conversation, the UI is bad";
 * laid out with Sally's critique) reads as a conversation:
 *   - the task on the start side: the scene and the task as a card, then the points to talk about; the times and what
 *     is assessed folded under one line. Below `lg` the task stands above the conversation and folds away once the
 *     conversation has begun (one tap opens it again);
 *   - the conversation on the end side, one card: the partner and the step on top (the camera a small picture in the
 *     corner), the thread in the middle (the partner's lines on the start side, the candidate's answers on the end side,
 *     newest at the bottom), and under it one strip that says who has the word now and what to do: "Jonas is speaking",
 *     "Your turn: answer out loud" with the microphone level, the time left and "I'm done", "Jonas is thinking".
 * The exam's bottom bar shows no button while the conversation runs (exam-bar.ts `speakingFooter`, `dialog`).
 *
 * What the browser knows is `content.dialog` (the partner's name, each turn's seconds, the open turn) and, per turn, the
 * turn route's answer: a signed URL of the line's audio, or the line as text after two failed plays (D7), and for a live
 * partner the move (its "Now: ..." and, A1 to B1, its text). A scripted line's text is never shown otherwise;
 * transcripts, rules and the chosen branch never reach this page, so the candidate's own bubbles say "Answer recorded"
 * and its length, not the words. Each answer is its own audio-only recording (D5) uploaded with the turn it answers; a
 * turn that cannot be recorded is closed by a typed answer or without one (DIALOG_CLOSE_PATH). The server alone writes
 * the answer's turns; this page keeps its own record of the turns the server confirmed since the page loaded
 * (`answer.turns`); with the payload's open turn it tells the bottom bar when the dialogue is over (answer-progress.ts
 * `dialogOpenTurn`).
 */

/** A load that shows no sign of playing for this long counts as a failed line. */
const LINE_STALL_MS = 15_000;
/** A recorder that has not started this long after the answer began counts as a failed answer. */
const RECORDER_START_MS = 15_000;

/** The strip's one button: a yellow pill (ink text) across the strip. */
const BIG_BUTTON = cn(EX_GO, "h-12 w-full text-[16px]");
const METER_BARS = 18;

/** The partner's round picture: the first letter of the name. */
function Avatar({ partner, size = 36 }: { partner: string; size?: number }) {
  const initial = partner.trim().charAt(0).toLocaleUpperCase("de-DE") || "?";
  return (
    <span aria-hidden className="grid shrink-0 place-items-center rounded-full bg-ex-yellow font-exam-head font-semibold leading-none text-ex-ink" style={{ width: size, height: size, fontSize: Math.round(size * 0.44) }}>
      {initial}
    </span>
  );
}

/** Sound bars that move while someone speaks (still when `on` is false). */
function SoundBars({ on, className }: { on: boolean; className?: string }) {
  return (
    <span aria-hidden className={cn("inline-flex h-5 items-end gap-[3px]", className)} data-speaking={on ? "" : undefined}>
      {[8, 15, 20, 12, 7].map((h, i) => (
        <span key={i} className={cn("w-[4px] rounded-[2px]", on ? "bg-ex-ink motion-safe:animate-pulse" : "bg-ex-line")} style={{ height: `${on ? h : 5}px`, animationDelay: `${i * 140}ms` }} />
      ))}
    </span>
  );
}

/** Three dots that bounce: someone is about to say something. */
function TypingDots() {
  return (
    <span aria-hidden className="inline-flex h-5 items-center gap-1">
      {[0, 1, 2].map((i) => (
        <span key={i} className="size-2 rounded-full bg-ex-soft motion-safe:animate-bounce" style={{ animationDelay: `${i * 160}ms` }} />
      ))}
    </span>
  );
}

/** The microphone level while the candidate answers: a wide row of bars, the lit ones follow the voice. */
function VoiceMeter({ level, label }: { level: number; label: string }) {
  const lit = litBars(level, METER_BARS);
  return (
    <div role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(Math.min(1, level * 4) * 100)} className="flex h-7 flex-1 items-end gap-[3px]" data-role="dialog-meter">
      {Array.from({ length: METER_BARS }, (_, i) => (
        <span key={i} aria-hidden className={cn("min-w-[3px] flex-1 rounded-[2px]", i < lit ? "bg-ex-teal" : "bg-white")} style={{ height: `${8 + i}px` }} />
      ))}
    </div>
  );
}

/** The time left as a small ring with the minutes and seconds beside it. */
function TimeLeft({ label, leftMs, totalMs }: { label: string; leftMs: number; totalMs: number }) {
  const f = timeLeftFraction(leftMs, totalMs);
  const r = 9;
  const len = 2 * Math.PI * r;
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5" data-role="dialog-time">
      <svg aria-hidden viewBox="0 0 24 24" className="size-6 -rotate-90">
        <circle cx={12} cy={12} r={r} fill="none" strokeWidth={4} className="stroke-white" />
        <circle cx={12} cy={12} r={r} fill="none" strokeWidth={4} strokeLinecap="round" strokeDasharray={len} strokeDashoffset={len * (1 - f)} className="stroke-ex-ink" />
      </svg>
      <span role="timer" aria-label={label} className="tnum font-exam-head text-[22px] font-semibold leading-none text-ex-ink">
        {formatCountdown(leftMs)}
      </span>
    </span>
  );
}

/** One line of the partner, on the start side. */
function PartnerBubble({ entry, partner, onShowText }: { entry: Extract<ThreadEntry, { kind: "partner" }>; partner: string; onShowText?: () => void }) {
  const td = useT("teilDialog");
  return (
    <li className="flex max-w-[88%] items-end gap-2 self-start" data-role="bubble-partner" data-state={entry.state}>
      <Avatar partner={partner} size={30} />
      <div className="min-w-0 rounded-[18px] rounded-es-[6px] bg-white px-4 py-2.5 shadow-[0_1px_3px_#1d23291f]">
        <p className="text-[13px] font-semibold text-ex-soft">{entry.fallback ? td("lineTextLabel", { partner }) : partner}</p>
        {entry.state === "thinking" ? (
          <div className="py-1">
            <TypingDots />
            <span className="sr-only">{td("thinking", { partner })}</span>
          </div>
        ) : entry.text ? (
          <p lang="de" className="mt-0.5 font-exam-head text-[18px] font-medium leading-[1.4] text-ex-ink" data-role={entry.fallback ? "dialog-line-text" : "dialog-line"}>
            {entry.text}
          </p>
        ) : (
          <p className="mt-0.5 flex items-center gap-2 text-[15px] font-semibold text-ex-soft">
            {entry.state === "speaking" ? <SoundBars on /> : <Volume2 aria-hidden className="size-4 text-ex-soft" strokeWidth={2.25} />}
            {entry.state === "speaking" ? td("speaking", { partner }) : td("lineHeard")}
          </p>
        )}
        {entry.current && !entry.text && entry.state !== "thinking" && onShowText ? (
          <button
            type="button"
            onClick={onShowText}
            className="mt-1 min-h-8 text-[14px] font-semibold text-ex-teal underline underline-offset-2"
            data-role="dialog-show-text"
          >
            {td("showText")}
          </button>
        ) : null}
        {entry.state === "speaking" && entry.text ? <SoundBars on className="mt-1" /> : null}
      </div>
    </li>
  );
}

function answerText(td: TypedT<"teilDialog">, a: ThreadAnswer | null): { title: string; detail: string | null; german: boolean } {
  if (!a || a.kind === "recorded") return { title: td("answerRecorded"), detail: a?.ms != null ? answerLength(a.ms) : null, german: false };
  if (a.kind === "typed") return { title: td("answerTyped"), detail: a.text, german: true };
  return { title: td("answerEmpty"), detail: null, german: false };
}

/** One answer of the candidate, on the end side. */
function YouBubble({ entry, micLevel }: { entry: Extract<ThreadEntry, { kind: "you" }>; micLevel: number | null }) {
  const td = useT("teilDialog");
  const t = useT("exam");
  const done = answerText(td, entry.answer);
  return (
    <li className="flex max-w-[88%] flex-col items-end self-end" data-role="bubble-you" data-state={entry.state}>
      <div className={cn("min-w-0 rounded-[18px] rounded-ee-[6px] px-4 py-2.5", entry.state === "speaking" ? "border-2 border-ex-ink bg-white" : "border border-ex-done-line bg-white")}>
        <p className="text-[13px] font-semibold text-ex-ink">{td("you")}</p>
        {entry.state === "speaking" ? (
          <p className="mt-0.5 flex items-center gap-2 text-[14.5px] font-semibold text-ink">
            <Mic aria-hidden className="size-4 text-ex-ink" strokeWidth={2.25} />
            {td("youSpeaking")}
            <SoundBars on={micLevel === null || micLevel > 0.06} />
          </p>
        ) : entry.state === "saving" ? (
          <p className="mt-0.5 flex items-center gap-2 text-[15px] font-semibold text-ex-soft">
            <Spinner aria-hidden className="size-4" role={undefined} aria-label={undefined} />
            {t("saving")}
          </p>
        ) : (
          <>
            <p className="mt-0.5 flex items-center gap-1.5 text-[14.5px] font-semibold text-ink">
              {entry.answer?.kind === "empty" ? null : <Check aria-hidden className="size-4 text-ex-ink" strokeWidth={3} />}
              {done.title}
              {done.detail && !done.german ? <span className="tnum font-bold text-ex-soft">{done.detail}</span> : null}
            </p>
            {done.detail && done.german ? (
              <p lang="de" className="mt-0.5 whitespace-pre-line text-[15px] leading-[1.45] text-ink">
                {done.detail}
              </p>
            ) : null}
          </>
        )}
      </div>
    </li>
  );
}

/** The conversation so far, newest at the bottom; it scrolls to the newest by itself. */
function Thread({ entries, partner, micLevel, onShowText, empty }: { entries: ThreadEntry[]; partner: string; micLevel: number | null; onShowText?: () => void; empty: ReactNode }) {
  const td = useT("teilDialog");
  const ref = useRef<HTMLDivElement | null>(null);
  const last = entries.at(-1);
  const lastKey = last ? `${entries.length}:${last.kind}:${"state" in last ? last.state : ""}:${"text" in last ? (last.text ?? "") : ""}` : "";
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
    // The partner's latest line is what the candidate answers: on a short screen it must not scroll out of view.
    const partners = el.querySelectorAll<HTMLElement>('[data-role="bubble-partner"]');
    const line = partners[partners.length - 1];
    if (line) {
      const top = line.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop - 8;
      if (top < el.scrollTop) el.scrollTop = Math.max(0, top);
    }
  }, [lastKey]);
  return (
    <div
      ref={ref}
      tabIndex={0}
      role="region"
      aria-label={td("conversationLabel", { partner })}
      className="reading-scroll min-h-[180px] flex-1 overflow-y-auto bg-ex-bg/60 px-4 py-4 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ex-teal max-lg:max-h-[44vh] lg:min-h-0"
      data-role="dialog-thread"
    >
      {entries.length === 0 ? (
        empty
      ) : (
        <ol role="list" className="flex flex-col gap-3">
          {entries.map((e, i) =>
            e.kind === "earlier" ? (
              <li key="earlier" className="self-center rounded-full border border-ex-done-line bg-ex-done px-3 py-1 text-[13px] font-semibold text-ex-ink" data-role="dialog-earlier">
                <Check aria-hidden className="me-1 inline size-3.5" strokeWidth={3} />
                {td("earlier")}
              </li>
            ) : e.kind === "partner" ? (
              <PartnerBubble key={`p${e.turn}-${i}`} entry={e} partner={partner} onShowText={e.current ? onShowText : undefined} />
            ) : (
              <YouBubble key={`y${e.turn}-${i}`} entry={e} micLevel={micLevel} />
            ),
          )}
        </ol>
      )}
    </div>
  );
}

/** "Step 2 of 5" and one segment per step: behind (ink), current (yellow), ahead (line). */
function StepBar({ flow }: { flow: DialogFlow }) {
  const td = useT("teilDialog");
  const { step, steps } = dialogStep(flow);
  const label = flow.phase === "PREPARE" ? td("prepareTitle") : td("turnOf", { n: Math.min(step + 1, steps), total: steps });
  const state = (i: number) => (flow.phase === "DONE" || i < step ? "done" : flow.phase !== "PREPARE" && i === step ? "active" : "todo");
  return (
    <div className="flex min-w-0 flex-col gap-1.5" data-role="dialog-turns">
      <p className="tnum truncate text-[14px] font-semibold leading-none text-ex-soft">{label}</p>
      <div aria-hidden className="flex items-center gap-1">
        {Array.from({ length: steps }, (_, i) => (
          <span key={i} data-state={state(i)} className={cn("h-1.5 w-5 rounded-full", state(i) === "done" && "bg-ex-ink", state(i) === "active" && "bg-ex-yellow", state(i) === "todo" && "bg-ex-line")} />
        ))}
      </div>
    </div>
  );
}

/** The strip's head: a picture of who has the word and one big sentence. */
function StripHead({ icon, title, side }: { icon: ReactNode; title: string; side?: ReactNode }) {
  return (
    <div className="flex items-center gap-3">
      <span className="grid size-9 shrink-0 place-items-center">{icon}</span>
      <p className="min-w-0 flex-1 font-exam-head text-[19px] font-semibold leading-[1.25] text-ex-ink" data-role="dialog-state">
        {title}
      </p>
      {side}
    </div>
  );
}

const hint = (text: string) => <p className="text-[15px] leading-[1.45] text-ex-ink">{text}</p>;

/**
 * The dialogue's panel, drawn from its state alone (like SpeakingPanel): the partner, the step and the camera on top,
 * the conversation as a thread, and the strip that says who has the word and holds at most one filled button.
 * DialogTask drives it; the tests draw it per phase.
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
  log = {},
  firstTurn,
  speaking = false,
}: {
  flow: DialogFlow;
  partner: string;
  /** The running clock's time left (preparation or answer) and its whole length. */
  leftMs: number;
  totalMs: number;
  /** The camera picture (a live <video> in the exam), drawn small in the corner. */
  video: ReactNode;
  micLevel?: number | null;
  /** "I'm done" may be pressed (DIALOG_EARLIEST_STOP_MS have passed). */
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
  /** What this page saw of each turn (dialog-thread.ts). */
  log?: ThreadLog;
  /** The turn the page opened at; earlier turns are one "saved" line. Defaults to the turn on screen. */
  firstTurn?: number;
  /** The student is talking while preparing (prepare-speech.ts): the "not recorded yet" note shows by the button. */
  speaking?: boolean;
}) {
  const t = useT("exam");
  const td = useT("teilDialog");
  const { phase } = flow;
  const recording = phase === "ANSWERING" && flow.live;
  const entries = dialogThread(flow, log, firstTurn ?? flow.turn, shownText);
  const showable = flow.liveMode && !!flow.move && !flow.move.say && !shownText && (phase === "LISTENING" || phase === "ANSWERING") && !flow.lineText;
  const announce =
    phase === "LISTENING" ? td("speaking", { partner }) : recording ? td("yourTurnLoud") : phase === "SAVING" ? td("savingAnswer") : phase === "DONE" ? td("doneTitle") : "";
  const doNow = flow.phase !== "DONE" && flow.phase !== "PREPARE" ? (flow.move?.doNow ?? null) : null;
  const spin = <Spinner aria-hidden className="size-6" role={undefined} aria-label={undefined} />;

  let strip: ReactNode = null;
  switch (phase) {
    case "PREPARE":
      strip = (
        <>
          <StripHead icon={<Avatar partner={partner} />} title={td("prepareTitle")} side={<TimeLeft label={t("speakingPrepareLabel")} leftMs={leftMs} totalMs={totalMs} />} />
          <PrepareSpeechNote show={speaking} button={td("begin")} />
          <button type="button" onClick={onBegin} className={cn(BIG_BUTTON, speaking && START_ATTENTION)}>
            {td("begin")}
          </button>
          {hint(td("prepareHint"))}
        </>
      );
      break;
    case "LOADING":
      strip = <StripHead icon={<TypingDots />} title={flow.error === "LINE" ? td("reloading") : flow.turn === 0 ? td("starting") : td("thinking", { partner })} />;
      break;
    case "LISTENING":
      strip = (
        <>
          <StripHead icon={<SoundBars on={!blocked} />} title={td("speaking", { partner })} />
          {blocked ? (
            <>
              {hint(td("listenBlocked"))}
              <button type="button" onClick={onListen} className={BIG_BUTTON}>
                <Volume2 aria-hidden className="size-5" strokeWidth={2.25} />
                {td("listen")}
              </button>
            </>
          ) : (
            hint(td("listenOnce"))
          )}
        </>
      );
      break;
    case "ANSWERING":
      strip = recording ? (
        <>
          <StripHead
            icon={
              <span className="grid size-9 place-items-center rounded-full bg-ex-ink text-white">
                <Mic aria-hidden className="size-5" strokeWidth={2.5} />
              </span>
            }
            title={td("yourTurnLoud")}
            side={<TimeLeft label={td("yourTurn")} leftMs={leftMs} totalMs={totalMs} />}
          />
          {micLevel !== null ? (
            <div className="flex items-center gap-3">
              <VoiceMeter level={micLevel} label={t("speakingMic")} />
              <span className="max-w-[45%] text-[13.5px] leading-[1.35] text-ex-soft">{td("micHint")}</span>
            </div>
          ) : null}
          <button type="button" disabled={!canEnd} onClick={onEnd} className={BIG_BUTTON} data-role="dialog-done">
            {td("doneAnswer")}
          </button>
          {canEnd ? (autoEnd ? <p className="-mt-1 text-center text-[14px] leading-[1.4] text-ex-ink">{td("autoEndHint")}</p> : null) : (
            <DisabledReason className="-mt-1 text-center">{td("endAnswerWait", { n: DIALOG_EARLIEST_STOP_MS / 1000 })}</DisabledReason>
          )}
        </>
      ) : (
        <StripHead icon={spin} title={td("micStarting")} />
      );
      break;
    case "SAVING":
      strip = <StripHead icon={spin} title={td("savingAnswer")} />;
      break;
    case "FAILED":
      strip =
        flow.error === "NETWORK" ? (
          <>
            <StripHead icon={<Info aria-hidden className="size-6 text-ex-ink" strokeWidth={2.25} />} title={td("networkFailed")} />
            <button type="button" onClick={onRetry} className={BIG_BUTTON}>
              {t("retry")}
            </button>
          </>
        ) : (
          <>
            <StripHead icon={<Info aria-hidden className="size-6 text-ex-ink" strokeWidth={2.25} />} title={td("saveFailed")} />
            {fallback}
          </>
        );
      break;
    case "DONE":
      strip = (
        <>
          <StripHead
            icon={
              <span className="grid size-9 place-items-center rounded-full bg-ex-ink text-white">
                <Check className="size-5" strokeWidth={3} />
              </span>
            }
            title={td("doneTitle")}
          />
          {hint(td("doneHint"))}
        </>
      );
      break;
  }

  return (
    <div
      data-dialog-phase={phase}
      className="flex flex-col overflow-hidden rounded-[28px] rounded-ee-none bg-white font-exam-body text-ex-ink shadow-[0_1px_3px_#1d23291f] lg:h-[calc(100dvh-var(--exam-top,49px)-var(--step-footer-space,112px)-32px)] lg:min-h-[420px]"
    >
      {/* Who you talk with, where the conversation is, and the camera as a small picture. */}
      <div className="flex flex-none items-center gap-3 border-b border-ex-line px-5 py-3">
        <Avatar partner={partner} size={40} />
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <p className="truncate font-exam-head text-[18px] font-semibold leading-none text-ex-ink" data-role="dialog-partner">
            <span className="sr-only">{td("partnerLabel")}: </span>
            {partner}
          </p>
          <StepBar flow={flow} />
        </div>
        <div className="relative w-[84px] shrink-0 sm:w-[96px]" data-role="dialog-camera">
          {video}
          {recording ? (
            // The one place red is allowed: the recording dot, on the camera picture.
            <span className="absolute start-1.5 top-1.5 inline-flex items-center rounded-full bg-ex-ink/80 p-1">
              <span aria-hidden className="size-2 rounded-full bg-danger motion-safe:animate-pulse" />
              <span className="sr-only">{t("speakingRecording")}</span>
            </span>
          ) : null}
        </div>
      </div>

      <Thread
        entries={entries}
        partner={partner}
        micLevel={micLevel}
        onShowText={showable ? onShowText : undefined}
        empty={
          <div className="flex h-full min-h-[140px] flex-col items-center justify-center gap-3 text-center" data-role="dialog-empty">
            <Avatar partner={partner} size={56} />
            <p className="max-w-[300px] text-[17px] font-semibold leading-[1.45] text-ex-soft">{td("emptyThread", { partner })}</p>
          </div>
        }
      />

      <p aria-live="polite" className="sr-only">
        {announce}
      </p>

      {/* Who has the word now and what to do: one strip, at most one filled button. */}
      <div className="flex flex-none flex-col gap-2.5 border-t border-ex-line bg-white px-5 py-4 [@media(max-height:760px)]:py-3" data-role="dialog-strip">
        {strip}
        {doNow ? (
          <p className="rounded-[12px] border border-ex-empty-line bg-ex-empty px-3 py-1.5 text-[15px] font-semibold leading-[1.4] text-ex-ink" data-role="dialog-now">
            {td("now", { text: doNow })}
          </p>
        ) : null}
        {phase === "ANSWERING" && flow.heard ? hint(td("heard")) : null}
        {notice}
      </div>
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
        <span className="text-[15px] font-bold text-ex-ink">{td("typeLabel")}</span>
        <span className="text-[14px] leading-[1.4] text-ex-soft">{td("typeHint")}</span>
        <textarea
          lang="de"
          rows={3}
          value={value}
          disabled={sending}
          onChange={(e) => onChange(e.target.value)}
          className="w-full resize-none rounded-[16px] border border-[#b9ab78] bg-white px-4 py-3 text-[16px] leading-[1.6] text-ex-ink"
          spellCheck={false}
        />
      </label>
      <button type="button" disabled={empty || sending} onClick={onSend} className={cn(EX_GO, "h-12 w-full text-[15px]")}>
        {sending ? t("saving") : td("send")}
      </button>
      {empty ? <DisabledReason className="text-center">{td("sendWait")}</DisabledReason> : null}
      {sendFailed ? <Notice role="alert">{td("sendFailed")}</Notice> : null}
      <button
        type="button"
        disabled={sending}
        onClick={onSkip}
        className="mx-auto min-h-9 text-[15px] font-semibold text-ex-teal underline underline-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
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
    <section aria-label={td("infoTitle")} className="mb-4 flex items-start gap-3 rounded-[18px] bg-white px-4 py-3 shadow-[0_1px_3px_#1d23291f]" data-role="dialog-info">
      <Info aria-hidden className="mt-0.5 size-5 shrink-0 text-ex-teal" strokeWidth={2.2} />
      <div>
        <p className="font-exam-head text-[16px] font-semibold text-ex-ink">{td("infoTitle")}</p>
        <p className="mt-1 text-[15px] leading-[1.5] text-ex-ink">{live ? td("infoLive") : td("info")}</p>
      </div>
    </section>
  );
}

/** "Talk about these 4 points": the points the conversation should cover, in German, as a box like the writing checklist. */
function DialogPoints({ points, ui }: { points: string[]; ui: UiText }) {
  const td = useT("teilDialog");
  if (points.length === 0) return null;
  return (
    <section className="mt-5" data-role="dialog-points">
      <h3 {...ui} className="font-exam-head text-[17px] font-semibold text-ex-ink">
        {td("pointsTitle", { n: points.length })}
      </h3>
      {/* The points as white chips (prototype "Bunlardan söz edebilirsiniz"): things to say, not boxes to answer. */}
      <ul role="list" lang="de" className="mt-2 flex flex-wrap gap-2.5">
        {points.map((p, i) => (
          <li key={i} className="rounded-[14px] bg-white px-4 py-2.5 text-[16px] leading-[1.35] text-ex-ink shadow-[0_1px_3px_#1d23291f]">
            {p}
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * "Redemittel" (B1 and B2 dialogue parts): phrases to build sentences from, a help to look at while preparing and while
 * talking. German in every interface language, plain text lines (not clickable); a long list scrolls inside the card.
 */
function DialogRedemittel({ level, part }: { level: string | undefined; part: string | undefined }) {
  const groups = redemittelFor(level, part);
  if (!groups) return null;
  return (
    <section lang="de" className={cn(PAPER, "mt-5 px-4 py-3")} data-role="dialog-redemittel">
      <h3 className="font-exam-head text-[17px] font-semibold text-ex-ink">Redemittel</h3>
      <div tabIndex={0} aria-label="Redemittel" className="mt-2 max-h-[28vh] overflow-y-auto sm:columns-2 sm:gap-6">
        {groups.map((g) => (
          <div key={g.label} className="mb-2.5 break-inside-avoid">
            <p className="text-[13px] font-semibold text-ex-soft">{g.label}</p>
            <ul role="list" className="mt-0.5 space-y-0.5">
              {g.phrases.map((p) => (
                <li key={p} className="text-[15px] leading-[1.4] text-ex-ink">
                  {p}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}

/** The times and what is looked at, folded behind one line: useful once, noise during the conversation. */
function DialogExpectations({ thinkSeconds, turns }: { thinkSeconds: number; turns: ReadonlyArray<{ answerSeconds: number }> }) {
  const ti = useT("examItems");
  const te = useT("teilExam");
  const td = useT("teilDialog");
  // The part's shape (DIALOG_SHAPE) gives every turn the same seconds; the longest is said should one ever differ.
  const each = Math.max(0, ...turns.map((x) => x.answerSeconds));
  const criteria = [ti("assessTask"), td("assessInteraction"), ti("assessRange"), ti("assessAccuracy"), ti("assessFluency"), ti("assessPronunciation")];
  return (
    <details className="group mt-4 text-[15px] text-ex-soft" data-role="assessment">
      <summary className="inline-flex min-h-9 cursor-pointer list-none items-center gap-1.5 rounded-[8px] font-semibold text-ex-soft hover:text-ex-ink [&::-webkit-details-marker]:hidden">
        <ChevronDown aria-hidden className="size-4 transition-transform group-open:rotate-180" strokeWidth={2.5} />
        {ti("assessTitle")}
      </summary>
      <div className="mt-1 rounded-[14px] border border-ex-line bg-white/60 px-4 py-3">
        <p className="tnum text-[14px] font-semibold text-ex-ink">
          {td("times", { think: durationText(te, thinkSeconds), turns: turns.length, answer: durationText(te, each) })}
        </p>
        <ul role="list" className={cn("mt-1.5 grid list-disc gap-x-6 gap-y-0.5 ps-4 text-[13.5px] leading-[1.5] text-ink-2 marker:text-muted sm:grid-cols-2")}>
          {criteria.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
      </div>
    </details>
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
  const td = useT("teilDialog");
  const uiLocale = useLocale();
  const ui: UiText = isCandidateLocale(uiLocale) ? { lang: uiLocale, dir: dirOf(uiLocale) } : {};
  const { snap } = useProctor();
  /** Without the proctoring meter (a test link, an unproctored sitting) the task measures its own microphone. */
  const [ownLevel, setOwnLevel] = useState<number | null>(null);
  const [ownStream, setOwnStream] = useState<MediaStream | null>(null);
  const engineMic = snap && snap.mic === "ok";
  const micLevel = engineMic ? snap.micLevel : ownLevel;
  const content = item.content.kind === "SPEAKING" ? item.content : null;
  const thinkSeconds = content?.thinkSeconds ?? 30;
  const [flow, dispatch] = useReducer(dialogReducer, null, () =>
    initialDialogFlow({ turns: dialog.turns.length, next: dialogResumeTurn(dialog, answer), live: dialog.live }, Date.now()),
  );
  /** The turn the page opened at: the turns before it were closed earlier (a reload) and are one "saved" line. */
  const [firstTurn] = useState(() => flow.turn);
  /** What this page saw of each turn: the line's text (when it may be shown) and how the answer was closed. */
  const [log, setLog] = useState<ThreadLog>({});
  const logTurn = (turn: number, patch: ThreadLog[number]) => setLog((prev) => ({ ...prev, [turn]: { ...prev[turn], ...patch } }));
  /** Below `lg` the task folds away once the conversation has begun; the candidate's own choice wins. */
  const [taskOpenChoice, setTaskOpenChoice] = useState<boolean | null>(null);
  const taskOpen = taskOpenChoice ?? flow.phase === "PREPARE";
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
  // Talking while the Prepare step runs: nothing is recorded yet (prepare-speech.ts). Reads the level already there.
  const [speakingEarly, setSpeakingEarly] = useState(false);
  const preparing = flow.phase === "PREPARE";
  const canHear = micLevel !== null;
  useEffect(() => {
    if (!preparing || !canHear) return;
    let watch = startPrepareSpeech();
    let last = Date.now();
    const id = window.setInterval(() => {
      const at = Date.now();
      watch = watchPrepareSpeech(watch, micRef.current ?? 0, at - last);
      last = at;
      setSpeakingEarly(watch.showing);
    }, 200);
    return () => {
      window.clearInterval(id);
      setSpeakingEarly(false);
    };
  }, [preparing, canHear]);

  const flowRef = useRef(flow);
  const answerRef = useRef(answer);
  const mounted = useRef(true);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const cameraRef = useRef<TaskCamera | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  // The conversation panel beside the task stays in view while a long task scrolls by (split-layout.ts).
  const split = useStickySplit();
  // The panel fills the window under the exam's sticky header (top bar, and the item card row when the part shows
  // one): its measured bottom goes into --exam-top; 49px (EXAM_TOP_BAR_FALLBACK) until it is measured.
  const [examTop, setExamTop] = useState<number | null>(null);
  useEffect(() => {
    const bar = document.querySelector<HTMLElement>("[data-exam-top-bar]");
    if (!bar) return;
    const read = () => setExamTop(Math.round(bar.getBoundingClientRect().bottom));
    read();
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(read);
    ro?.observe(bar);
    window.addEventListener("resize", read);
    return () => {
      ro?.disconnect();
      window.removeEventListener("resize", read);
    };
  }, []);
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
      onStream: (stream) => {
        showStream(videoRef.current, stream);
        setOwnStream(stream);
      },
      onError: (err) => setMediaError(errorText.current(MEDIA_ERROR_KEY[mediaErrorKind(err)])),
    });
    cameraRef.current = camera;
    return () => {
      camera.stop();
      if (cameraRef.current === camera) cameraRef.current = null;
    };
  }, [engine]);

  // The task's own level when the proctoring meter does not run.
  useEffect(() => {
    if (engineMic || !ownStream) return;
    return startMicLevel(ownStream, setOwnLevel);
  }, [engineMic, ownStream]);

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
        // A live answer ends by itself after the level's silence, once the candidate has spoken (as "I'm done").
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
    const turn = flow.turn;
    let cancelled = false;
    void request.then((event) => {
      if (cancelled) return;
      if (event.type === "LINE") {
        lineSrc.current = event.src;
        // The thread keeps what the page may show of the line: a live line's text, or a line sent as text (D7).
        const text = event.live?.say ?? event.text;
        if (text && !event.live?.end) logTurn(turn, { line: text, lineIsFallback: !event.live?.say && !!event.text });
      }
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
        logTurn(turn, { answer: { kind: "recorded", ms: null } });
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
      const ms = Date.now() - startedAt;
      try {
        await uploader.finish(ms);
        markClosed(turn, { mediaAssetId: uploader.uploadRef });
        if (mounted.current) logTurn(turn, { answer: { kind: "recorded", ms } });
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
    logTurn(flowNow.turn, { answer: closed.entry.text ? { kind: "typed", text: closed.entry.text } : { kind: "empty" } });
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
    if (text && mounted.current && flowRef.current.turn === fl.turn) {
      setShown({ turn: fl.turn, text });
      logTurn(fl.turn, { line: text });
    }
  }

  if (!content) return null;
  const answering = flow.phase === "ANSWERING";
  const leftMs = flow.phase === "PREPARE" ? prepareLeftMs(flow, thinkSeconds, now) : answering ? answerLeftMs(flow, answerSecondsOf(flow), now) : 0;
  const totalMs = (flow.phase === "PREPARE" ? thinkSeconds : answerSecondsOf(flow)) * 1000;
  const points = coverPointsFor(item.prompt, content.studentPoints);
  return (
    <div className={TASK_SPLIT} style={examTop !== null ? ({ "--exam-top": `${examTop}px` } as CSSProperties) : undefined}>
      <div {...split.start(TASK_LEFT)} {...TASK_BACK_ANCHOR}>
        {item.part ? <PartHeader part={item.part} prompt={item.prompt} /> : null}
        {flow.phase === "PREPARE" ? <DialogInfo live={flow.liveMode} /> : null}
        {/* Below lg the task stands above the conversation: once it has begun, one line opens it again. */}
        <button
          type="button"
          aria-expanded={taskOpen}
          onClick={() => setTaskOpenChoice(!taskOpen)}
          className="mb-3 inline-flex min-h-10 items-center gap-1.5 rounded-full border-[1.5px] border-ex-ink bg-white px-3.5 py-1 font-exam-head text-[14px] font-semibold text-ex-ink lg:hidden"
          data-role="dialog-task-toggle"
        >
          {taskOpen ? td("hideTask") : td("showTask")}
          <ChevronDown aria-hidden className={cn("size-4 transition-transform", taskOpen && "rotate-180")} strokeWidth={2.75} />
        </button>
        <div className={cn(!taskOpen && "max-lg:hidden")} data-role="dialog-task">
          <TaskImages sequence={item.sequence} images={content.images} />
          <TaskPromptCard text={item.prompt} />
          <DialogPoints points={points} ui={ui} />
          <DialogRedemittel level={item.part?.level} part={item.part?.id} />
          <TaskSourceText item={item} />
          <DialogExpectations thinkSeconds={thinkSeconds} turns={dialog.turns} />
          <ScratchPad token={token} sectionPosition={sectionPosition} padKey={`speaking-${item.sequence}`} collapsible defaultOpen={false} />
        </div>
      </div>
      <div {...split.end(TASK_RIGHT)} {...taskBackFor(item.sequence)}>
        <DialogPanel
          flow={flow}
          partner={dialog.partner}
          leftMs={leftMs}
          totalMs={totalMs}
          video={<video ref={videoRef} muted playsInline aria-label={t("speakingCamera")} className={cn(SPEAKING_VIDEO, "rounded-[10px]")} />}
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
          log={log}
          firstTurn={firstTurn}
          speaking={preparing && speakingEarly}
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
