"use client";

import type { ReactNode } from "react";
import { CameraOff, Check, RotateCcw } from "lucide-react";
import { Spinner } from "@/components/ui/spinner";
import { formatCountdown } from "@/lib/timer";
import { useT } from "@/i18n/candidate-client";
import { cn } from "@/lib/cn";
import { EX_DONE, EX_EMPTY, EX_GO_LG, EX_SEC, EX_WARN, WAVE_HEIGHTS } from "./media-look";
import { litBars, SPEAKING_STEPS, speakingStepState, timeLeftFraction, type SpeakingPhase } from "./speaking-flow";
import type { VoiceWarning } from "./voice-warning";

/**
 * The recorder of a speaking question, drawn from its state alone: no
 * recorder, no request, no camera of its own. MediaItems drives it for the
 * exam; the tutorial's demo stage drives the same panel from its script, so
 * the demo draws exactly what the exam shows. `press` marks the panel's
 * button as the point the tutorial's cursor presses (data-demo-press).
 *
 * One panel, one step at a time (look of the 2026-12-14 prototype): a large yellow panel with the three steps on top
 * (prepare, speak, saved), the camera, the time in big digits and ONE button for the step the student is in (a yellow
 * pill to start, an outlined pill to finish). While recording: the red dot (the one red on the screen), a wave in ink
 * that follows the voice, the level meter and a calm note when the voice is too quiet. The camera picture is passed in
 * (`video`), so the exam can show the live camera and the demo a drawing.
 */

/** The camera picture of a speaking task (the exam puts the live camera in it). */
export const SPEAKING_VIDEO = "aspect-[4/3] w-full rounded-[14px] bg-ink object-cover";

const METER_BARS = 12;

/** The panel's one button: wide, but not wider than a hand's reach on a large screen. */
const BIG_BUTTON = "h-14 w-full max-w-[380px] self-center text-[17px] [@media(max-height:760px)]:h-11";

function Steps({ phase }: { phase: SpeakingPhase }) {
  const t = useT("exam");
  const labels = { prepare: t("speakingStepPrepare"), speak: t("speakingStepSpeak"), saved: t("speakingStepSaved") };
  return (
    <ol aria-label={t("speakingSteps")} className="flex flex-wrap items-center justify-center gap-y-1">
      {SPEAKING_STEPS.map((id, i) => {
        const state = speakingStepState(phase, i);
        return (
          <li key={id} data-step={id} data-state={state} aria-current={state === "active" ? "step" : undefined} className="flex items-center">
            {i > 0 ? <span aria-hidden className={cn("mx-2.5 h-0.5 w-6 rounded-full", state === "todo" ? "bg-ex-empty-line" : "bg-ex-ink")} /> : null}
            <span
              aria-hidden
              className={cn(
                "tnum grid size-7 shrink-0 place-items-center rounded-full font-exam-head text-[13px] font-semibold",
                state === "done" && "border border-ex-done-line bg-ex-done text-ex-ink",
                state === "active" && "bg-ex-ink text-white",
                state === "todo" && "border border-ex-empty-line bg-white text-ex-soft",
              )}
            >
              {state === "done" ? <Check className="size-4" strokeWidth={3} /> : i + 1}
            </span>
            <span className={cn("ms-2 text-[15px] leading-none", state === "active" ? "font-bold text-ex-ink" : "font-semibold text-ex-soft")}>{labels[id]}</span>
          </li>
        );
      })}
    </ol>
  );
}

/**
 * The state of the panel in one small pill (colour rule 2026-12-14): yellow "Prepare" while thinking, the red dot (the
 * one red on the screen) with "Recording" while recording, blue "Saved" once done. The panel itself stays white.
 */
function StatusPill({ phase }: { phase: SpeakingPhase }) {
  const t = useT("exam");
  const base = "inline-flex items-center gap-2 self-center rounded-full border px-3.5 py-1 font-exam-head text-[15px] font-semibold text-ex-ink";
  if (phase === "THINKING")
    return (
      <p data-role="status-pill" data-state="prepare" className={cn(base, EX_EMPTY)}>
        {t("speakingStepPrepare")}
      </p>
    );
  if (phase === "RECORDING")
    return (
      <p data-role="status-pill" data-state="recording" className={cn(base, "border-ex-line bg-white")}>
        <span aria-hidden className="size-3 rounded-full bg-danger motion-safe:animate-pulse" />
        {t("speakingRecording")}
      </p>
    );
  if (phase === "DONE")
    return (
      <p data-role="status-pill" data-state="saved" className={cn(base, EX_DONE)}>
        <Check aria-hidden className="size-4" strokeWidth={3} />
        {t("speakingStepSaved")}
      </p>
    );
  return null;
}

/** The clock: what the time is for, the time left in big digits, and a slim bar that empties as it runs out. */
export function Clock({ label, leftMs, totalMs }: { label: string; leftMs: number; totalMs: number }) {
  const fraction = timeLeftFraction(leftMs, totalMs);
  return (
    <div className="flex w-full flex-col items-center gap-1.5 [@media(max-height:760px)]:gap-0.5">
      <p className="text-[16px] font-semibold text-ex-ink">{label}</p>
      <span role="timer" aria-label={label} className="tnum font-exam-head text-[64px] [@media(max-height:760px)]:text-[44px] font-semibold leading-none text-ex-ink max-sm:text-[48px]">
        {formatCountdown(leftMs)}
      </span>
      <span aria-hidden className="mt-1 [@media(max-height:760px)]:mt-0.5 h-1.5 w-full max-w-[240px] overflow-hidden rounded-full bg-ex-bg" data-role="clock-bar">
        <span className="block h-full rounded-full bg-ex-ink motion-safe:transition-[width] motion-safe:duration-200 motion-safe:ease-linear" style={{ width: `${Math.round(fraction * 1000) / 10}%` }} />
      </span>
    </div>
  );
}

/** The microphone level while recording: twelve boxes, the lit ones follow the voice. */
export function LevelMeter({ level, label }: { level: number; label: string }) {
  const lit = litBars(level, METER_BARS);
  return (
    <div role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(Math.min(1, level * 4) * 100)} className="flex w-full max-w-[320px] gap-[5px]">
      {Array.from({ length: METER_BARS }, (_, i) => (
        <span key={i} aria-hidden className={cn("h-4 flex-1 rounded-[5px] border", i < lit ? "border-ex-teal bg-ex-teal" : "border-ex-empty-line bg-white")} />
      ))}
    </div>
  );
}

/**
 * The wave while recording, in ink (the prototype's red wave would be a second red on the screen): its bars follow
 * the voice when the level can be read, and stand still at a low height when it cannot.
 */
function RecordingWave({ level }: { level: number | null }) {
  const k = level === null ? 0.35 : Math.max(0.08, Math.min(1, level * 4));
  return (
    <div aria-hidden className="flex h-14 [@media(max-height:760px)]:h-9 w-full max-w-[420px] items-center gap-1" data-role="recording-wave">
      {WAVE_HEIGHTS.map((h, i) => (
        <i key={i} className="flex-1 rounded-[4px] bg-ex-ink motion-safe:transition-[height] motion-safe:duration-200" style={{ height: `${Math.max(6, Math.round(h * k))}%` }} />
      ))}
    </div>
  );
}

/** A calm note when the voice is too quiet or not heard at all: ink text on white, never red; the recording goes on. */
export function VoiceNote({ warning }: { warning: VoiceWarning }) {
  const m = useT("mediaLook");
  if (!warning) return null;
  return (
    <div role="status" className={cn(EX_WARN, "w-full max-w-[420px] border-ex-ink/25 bg-white text-start")} data-role="voice-note" data-warning={warning}>
      <p className="font-exam-head text-[18px] font-semibold leading-tight">{warning === "low" ? m("voiceLowTitle") : m("voiceSilentTitle")}</p>
      <p className="mt-0.5 text-[15px] leading-[1.4]">{warning === "low" ? m("voiceLowBody") : m("voiceSilentBody")}</p>
    </div>
  );
}

/**
 * While preparing, when the student is already talking (prepare-speech.ts): a calm yellow-soft note, ink text, never
 * red, that nothing is recorded yet and which button starts it. It stands by the start button.
 */
export function PrepareSpeechNote({ show, button }: { show: boolean; button: string }) {
  const t = useT("exam");
  if (!show) return null;
  return (
    <p role="status" data-role="prepare-speech-note" className={cn(EX_WARN, "w-full max-w-[380px] self-center text-center text-[16px] font-semibold leading-[1.4]")}>
      {t("speakingPrepareSpeech", { button })}
    </p>
  );
}

/** The gentle ring that draws the eye to the start button while the note shows. */
export const START_ATTENTION = "ring-4 ring-ex-ink/30 motion-safe:animate-pulse";

/** A sub-question on screen while recording (Teil exams, plan D12). */
export type SpeakingStepView = { index: number; total: number; text: string; leftMs: number };

/**
 * The question being answered, while recording: "Question 2 of 3", its German text, its own time, and "Next question"
 * as a quiet outline button (the one main button stays "Stop recording"). Only the question's text is announced, once
 * per question, never the ticking time.
 */
function CurrentStep({ step, onNext, disabled }: { step: SpeakingStepView; onNext: (() => void) | null; disabled: boolean }) {
  const te = useT("teilExam");
  const last = step.index >= step.total - 1;
  return (
    <div className="rounded-[16px] bg-white px-4 py-3 text-start shadow-[0_1px_3px_#1d23291f]" data-role="speaking-step" data-step-index={step.index}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <p className="tnum text-[14px] font-bold text-ex-ink">{te("stepOf", { n: step.index + 1, total: step.total })}</p>
        <p className="tnum text-[14px] font-semibold text-ex-soft">{te("stepLeft", { time: formatCountdown(step.leftMs) })}</p>
      </div>
      <p lang="de" aria-live="polite" className="mt-1 font-exam-head text-[20px] font-semibold leading-[1.35] text-ex-ink">
        {step.text}
      </p>
      {last ? null : (
        <button type="button" disabled={disabled || !onNext} onClick={onNext ?? undefined} className={cn(EX_SEC, "mt-3 w-full")}>
          {te("nextQuestion")}
        </button>
      )}
    </div>
  );
}

/**
 * The questions of a task with sub-questions, in the task column: all of them while preparing, the one being answered
 * marked while recording (`current`, null otherwise).
 */
export function SpeakingStepList({ steps, current }: { steps: ReadonlyArray<{ text: string }>; current: number | null }) {
  const te = useT("teilExam");
  return (
    <section aria-label={te("questionsTitle")} className="mt-4 flex flex-col gap-2" data-role="speaking-steps">
      <p className="font-exam-head text-[16px] font-semibold text-ex-ink">{te("questionsTitle")}</p>
      <ol className="flex flex-col gap-2">
        {steps.map((s, i) => (
          <li
            key={i}
            data-state={current === null ? "todo" : i < current ? "done" : i === current ? "active" : "todo"}
            className={cn(
              "flex items-start gap-3 rounded-[16px] bg-white px-4 py-2.5 shadow-[0_1px_3px_#1d23291f]",
              current === i && "shadow-[0_0_0_2px_var(--color-ex-ink)]",
              current !== null && i < current && EX_DONE,
            )}
          >
            <span aria-hidden className="tnum mt-0.5 w-5 shrink-0 font-exam-head text-[17px] font-semibold text-ex-ink">
              {i + 1}
            </span>
            <span lang="de" className={cn("text-[16px] leading-[1.5] text-ex-ink", current === i && "font-bold")}>
              {s.text}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** Where the camera picture is: on its way, showing, or not allowed (then the panel's notice says why in full). */
export type CameraState = "starting" | "on" | "blocked";

/**
 * A calm cover over the camera box until the picture shows (user 2026-12-14: the panel was an empty white block before
 * the camera started): "Camera starting..." while it opens, "Allow camera and microphone" when it could not be reached.
 */
function CameraCover({ state }: { state: CameraState }) {
  const t = useT("exam");
  if (state === "on") return null;
  return (
    <div
      className="absolute inset-0 flex flex-col items-center justify-center gap-2 rounded-[14px] border border-ex-line bg-ex-bg px-3 text-center text-[14px] font-semibold leading-[1.35] text-ex-ink"
      data-role="camera-cover"
      data-state={state}
    >
      {state === "starting" ? <Spinner aria-hidden className="size-5" role={undefined} aria-label={undefined} /> : <CameraOff aria-hidden className="size-5" strokeWidth={2.25} />}
      <span>{state === "starting" ? t("speakingCameraStarting") : t("speakingCameraAllow")}</span>
    </div>
  );
}

export function SpeakingPanel({
  phase,
  leftMs,
  totalMs,
  video,
  micLevel = null,
  voiceWarning = null,
  retakesLeft = 0,
  onStart,
  onStop,
  onRetake,
  notice,
  fallback,
  press = false,
  disabled = false,
  step = null,
  onNextStep = null,
  camera = "on",
  times = null,
  wide = false,
  speaking = false,
}: {
  phase: SpeakingPhase;
  /** The running phase's time left (preparation or speaking). */
  leftMs: number;
  /** That phase's whole length, for the bar under the time. */
  totalMs: number;
  /** The camera picture (a live <video> in the exam). */
  video: ReactNode;
  /** The microphone's peak level (0 to 1) while it can be read; null when it cannot. */
  micLevel?: number | null;
  /** A calm note while recording: the voice is too quiet, or not heard (voice-warning.ts). */
  voiceWarning?: VoiceWarning;
  /** Takes left after a recording; the retake button shows only above 0. */
  retakesLeft?: number;
  onStart?: () => void;
  onStop?: () => void;
  onRetake?: () => void;
  /** Why the camera or recording failed, said in full. */
  notice?: ReactNode;
  /** What the student may do instead (type the answer); shown with a failure. */
  fallback?: ReactNode;
  press?: boolean;
  /**
   * A look-only panel (the warm-up practice records nothing): the buttons are
   * switched off, and the line that says recording starts by itself is left
   * out, since in the practice it does not. The page says why.
   */
  disabled?: boolean;
  /** Sub-questions (Teil exams): the one being answered while recording; null for a task without them. */
  step?: SpeakingStepView | null;
  /** Moves on to the next sub-question; null while it may not be pressed (the question has only just begun). */
  onNextStep?: (() => void) | null;
  /** The camera picture's state; a cover stands over the box until it shows. The demo's drawing is always "on". */
  camera?: CameraState;
  /** The task's times ("45 s to think, 90 s to speak"), a small line at the foot of the panel. */
  times?: string | null;
  /**
   * The exam's speaking page (MonologueItem on its own page): the camera beside the clock and the button instead of
   * above them, so the panel is short and the notes under it stay in view.
   */
  wide?: boolean;
  /** The student is talking while preparing (prepare-speech.ts): shows the "not recorded yet" note by the button. */
  speaking?: boolean;
}) {
  const t = useT("exam");
  const recording = phase === "RECORDING";
  // The words a screen reader hears when the phase changes (the visible words are in the panel).
  const announce = recording ? t("speakingRecording") : phase === "UPLOADING" ? t("saving") : phase === "DONE" ? t("recorded") : "";

  const cameraBox = (
    <div
      className={cn(
        "relative mx-auto w-full",
        wide ? "max-w-[240px] [@media(max-height:760px)]:max-w-[176px]" : "max-w-[220px] [@media(max-height:760px)]:max-w-[132px]",
      )}
      data-role="camera-box"
    >
      {video}
      <CameraCover state={camera} />
    </div>
  );

  const live = (
    <>
      {phase === "THINKING" ? <Clock label={t("speakingPrepareLabel")} leftMs={leftMs} totalMs={totalMs} /> : null}
      {recording ? (
        <>
          <RecordingWave level={micLevel} />
          {micLevel !== null ? <LevelMeter level={micLevel} label={t("speakingMic")} /> : null}
          <VoiceNote warning={voiceWarning} />
          <Clock label={t("speakingSpeakLabel")} leftMs={leftMs} totalMs={totalMs} />
        </>
      ) : null}
      {phase === "UPLOADING" ? (
        <p className="flex items-center gap-2 text-[16px] font-semibold text-ex-ink">
          <Spinner aria-hidden className="size-5" role={undefined} aria-label={undefined} />
          {t("saving")}
        </p>
      ) : null}
      {phase === "DONE" ? (
        <>
          <span aria-hidden className="grid size-14 place-items-center rounded-full bg-ex-ink text-white [@media(max-height:760px)]:size-10">
            <Check className="size-8 [@media(max-height:760px)]:size-6" strokeWidth={3} />
          </span>
          <p className="font-exam-head text-[22px] font-semibold text-ex-ink">{t("speakingSavedTitle")}</p>
          <p className="max-w-[280px] text-[15px] leading-[1.45] text-ex-ink">{t("speakingSavedHint")}</p>
        </>
      ) : null}
      {phase === "FAILED" ? <p className="max-w-[280px] text-[16px] font-semibold leading-[1.4] text-ex-ink">{t("speakingFailed")}</p> : null}
    </>
  );

  const actions = (
    <>
      {phase === "THINKING" ? (
        <>
          <PrepareSpeechNote show={speaking && !disabled} button={t("speakingStart")} />
          <button type="button" disabled={disabled} data-demo-press={press ? "" : undefined} onClick={onStart} className={cn(EX_GO_LG, BIG_BUTTON, speaking && !disabled && START_ATTENTION)}>
            {t("speakingStart")}
          </button>
          {disabled ? null : <p className="-mt-1 text-center text-[15px] leading-[1.4] text-ex-ink">{t("speakingPrepareHint")}</p>}
        </>
      ) : null}
      {recording ? (
        <button type="button" disabled={disabled} data-demo-press={press ? "" : undefined} onClick={onStop} className={cn(EX_SEC, BIG_BUTTON)}>
          {t("stopRecording")}
        </button>
      ) : null}
      {phase === "DONE" && retakesLeft > 0 ? (
        <button type="button" disabled={disabled} onClick={onRetake} className={cn(EX_SEC, "h-12 w-full max-w-[380px] self-center [@media(max-height:760px)]:h-11")}>
          <RotateCcw aria-hidden className="size-4" strokeWidth={2.25} />
          {t("retake", { n: retakesLeft })}
        </button>
      ) : null}
    </>
  );

  const timesLine = times ? (
    <p className="tnum text-center text-[14px] text-ex-soft" data-role="speaking-times">
      {times}
    </p>
  ) : null;

  const announcer = (
    <p aria-live="polite" className="sr-only">
      {announce}
    </p>
  );

  const frame =
    "flex flex-col gap-4 [@media(max-height:760px)]:gap-2.5 rounded-[28px] rounded-ee-none bg-white p-5 [@media(max-height:760px)]:p-3.5 font-exam-body text-ex-ink shadow-[0_1px_3px_#1d23291f]";

  if (wide) {
    // The steps over the row, the camera on the start side, the state, the clock and the one button beside it.
    return (
      <div data-speaking-phase={phase} data-layout="wide" className={frame}>
        <Steps phase={phase} />
        {recording && step ? <CurrentStep step={step} onNext={onNextStep} disabled={disabled} /> : null}
        <div className="flex items-center gap-5 [@media(max-height:760px)]:gap-3">
          <div className="w-[44%] max-w-[240px] shrink-0">{cameraBox}</div>
          <div className="flex min-w-0 flex-1 flex-col items-center gap-3 text-center [@media(max-height:760px)]:gap-2">
            <StatusPill phase={phase} />
            {live}
            {actions}
          </div>
        </div>
        {announcer}
        {timesLine}
        {notice}
        {fallback}
      </div>
    );
  }

  return (
    // Beside the task from lg, under it below (item-parts.tsx): as tall as its content, the page scrolls.
    <div data-speaking-phase={phase} className={cn(frame, "lg:flex-1")}>
      <StatusPill phase={phase} />
      <Steps phase={phase} />

      {recording && step ? <CurrentStep step={step} onNext={onNextStep} disabled={disabled} /> : null}

      <div className="flex flex-1 flex-col items-center justify-center gap-4 [@media(max-height:760px)]:gap-2 text-center">
        {cameraBox}
        {live}
      </div>

      {announcer}
      {actions}
      {timesLine}
      {notice}
      {fallback}
    </div>
  );
}
