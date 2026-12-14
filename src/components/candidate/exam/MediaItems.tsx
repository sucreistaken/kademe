"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { ArrowDown } from "lucide-react";
import { ScratchPad } from "@/components/candidate/exam/notes/ScratchPad";
import { useProctor } from "@/components/candidate/proctor/ProctorProvider";
import { Notice } from "@/components/ui/notice";
import type { ProctorEngine } from "@/lib/client/proctor/engine";
import { apiSend } from "@/lib/client/api";
import { MEDIA_ERROR_KEY, mediaErrorKind } from "@/lib/client/media-error";
import { ChunkedUploader, pickRecorderMime } from "@/lib/client/recorder";
import type { CandidateItem, CandidateStimulus } from "@/lib/exam/safe";
import type { ItemAnswer } from "@/lib/exam/types";
import { useT } from "@/i18n/candidate-client";
import { cn } from "@/lib/cn";
import { DialogTask } from "./DialogTask";
import { TASK_BACK_ANCHOR, TASK_LEFT, TASK_RIGHT, TASK_SPLIT, taskBackFor } from "./item-parts";
import { isGateOpen, markRevealed, playButtonMode, readRevealed } from "./listening-gate";
import { mascotLine } from "./mascot-line";
import { sessionStore } from "./pending-answer";
import { SpeakingMascot } from "./SpeakingMascot";
import { AssessmentFold, speakingTimesLine } from "./TaskExpectations";
import { EXAM_TOP_BAR_FALLBACK } from "./exam-look";
import { ListeningGateCard, ListeningPlayerCard } from "./media-cards";
import { READING_WIDE_MIN } from "./question-pages";
import { startPrepareSpeech, watchPrepareSpeech } from "./prepare-speech";
import { startMicLevel } from "./mic-level";
import { SPEAKING_VIDEO, SpeakingPanel, SpeakingStepList, type CameraState } from "./SpeakingPanel";
import { SpeakingTaskCard } from "./SpeakingTaskCard";
import { initialSpeakingPhase, type SpeakingPhase } from "./speaking-flow";
import { canAdvance, stepAt } from "./speaking-steps";
import { fillHeight } from "./split-layout";
import { StimulusImages } from "./StimulusImages";
import { followTaskCamera, showStream, type TaskCamera } from "./task-camera";
import { TaskSourceText } from "./TaskSource";
import { useStickySplit } from "./SplitRow";
import { startVoiceWatch, watchVoice, type VoiceWarning } from "./voice-warning";

type PlayState = "IDLE" | "LOADING" | "PLAYING" | "FAILED";
type PlayFailure = "LOAD" | "STALLED" | "BLOCKED";

/** The signed audio URL lives 120 s on the server; reuse it a little less than that. */
const SRC_REUSE_MS = 100_000;
/** Loading or playing with no new audio for this long counts as a failed play. */
const STALL_MS = 15_000;

/**
 * Listening: a player with no seek bar. The server counts a play when it hands
 * out the audio URL (it cannot see whether the audio then started), so the
 * limit survives a reload.
 *
 * So a broken connection does not eat a play, the URL of the last counted
 * play is kept: if the audio never started, or stopped half way, "try again"
 * reuses it while it is still valid (from the start, or from where it
 * stopped) instead of asking the server for another play. Only a clip that
 * played to its end, or an expired URL, makes the next start count again.
 */
export function ListeningPlayer({
  token,
  sectionPosition,
  sequence,
  stimulus,
  engine,
  onActiveChange,
  className,
  note,
  heading,
  gateKey,
  held = false,
}: {
  token: string;
  sectionPosition: number;
  sequence: number;
  stimulus: Extract<CandidateStimulus, { kind: "LISTENING" }>;
  engine: ProctorEngine | null;
  /** True while a clip is loading or playing, so the screen can ask before leaving it. */
  onActiveChange?: (active: boolean) => void;
  className?: string;
  /** A calm line under the player, inside the same card. */
  note?: string;
  /** "Listening text 2 of 3", above the player. */
  heading?: string;
  /** Turns on the read-first gate; the flag of this recording is kept under this key. */
  gateKey?: string;
  /**
   * Another recording on the same page is loading or playing (a Teil part page with several clips): this one cannot
   * start, so only one recording plays at a time. It never stops a play already under way.
   */
  held?: boolean;
}) {
  const t = useT("exam");
  const ti = useT("examItems");
  const audioRef = useRef<HTMLAudioElement | null>(null);
  /** The counted play's URL, kept for a retry that should not cost another play. */
  const issued = useRef<{ src: string; at: number } | null>(null);
  /** Where a retry of a play that stopped half way picks up. */
  const resumeAt = useRef(0);
  /** The last position heard in the current play. */
  const position = useRef(0);
  const started = useRef(false);
  const stateRef = useRef<PlayState>("IDLE");
  const watchdog = useRef<number | undefined>(undefined);
  const reuseTimer = useRef<number | undefined>(undefined);
  const [playsLeft, setPlaysLeft] = useState(stimulus.playsLeft);
  const [state, setStateValue] = useState<PlayState>("IDLE");
  const [failure, setFailure] = useState<PlayFailure | null>(null);
  const [canReuse, setCanReuse] = useState(false);
  /** The failed play had started, so a free retry resumes rather than restarts. */
  const [midway, setMidway] = useState(false);
  const [progress, setProgress] = useState(0);
  /** The student said they read the questions (or this tab remembers they did). */
  const [revealed, setRevealed] = useState(false);
  useEffect(() => {
    // Read after mount: the server render has no sessionStorage.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setRevealed(!!gateKey && readRevealed(sessionStore(), gateKey));
  }, [gateKey]);
  const gated = !!gateKey && !isGateOpen({ revealed, playsLeft, maxPlays: stimulus.maxPlays });
  // The gate's button goes away on its click: the focus then moves to the play button of the player that replaces it.
  const playButton = useRef<HTMLButtonElement | null>(null);
  const focusPlayer = useRef(false);
  useEffect(() => {
    if (gated || !focusPlayer.current) return;
    focusPlayer.current = false;
    playButton.current?.focus();
  }, [gated]);

  const active = state === "LOADING" || state === "PLAYING";
  const reportActive = useRef(onActiveChange);
  useEffect(() => {
    reportActive.current = onActiveChange;
  });
  useEffect(() => {
    reportActive.current?.(active);
  }, [active]);
  useEffect(() => () => reportActive.current?.(false), []);

  const setState = (s: PlayState) => {
    stateRef.current = s;
    setStateValue(s);
  };
  const disarm = () => window.clearTimeout(watchdog.current);
  const arm = () => {
    disarm();
    watchdog.current = window.setTimeout(() => fail("STALLED"), STALL_MS);
  };
  const reusable = () => !!issued.current && Date.now() - issued.current.at < SRC_REUSE_MS;

  function fail(kind: PlayFailure) {
    if (stateRef.current === "FAILED" || stateRef.current === "IDLE") return;
    disarm();
    // An error can reset the element to 0, so the last position heard is kept separately.
    resumeAt.current = started.current ? position.current : 0;
    audioRef.current?.pause();
    engine?.suppressVoice("listening", false);
    // Nothing ever played: that is a load failure, whatever ended the wait.
    setFailure(kind === "STALLED" && !started.current ? "LOAD" : kind);
    setMidway(resumeAt.current > 0);
    setState("FAILED");
    // The retry stays free only while the URL is still valid.
    window.clearTimeout(reuseTimer.current);
    if (reusable()) {
      setCanReuse(true);
      reuseTimer.current = window.setTimeout(() => setCanReuse(false), SRC_REUSE_MS - (Date.now() - issued.current!.at));
    } else setCanReuse(false);
  }

  // A new clip (next testlet) arrives with its own count.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPlaysLeft(stimulus.playsLeft);
  }, [stimulus.playsLeft, stimulus.title]);

  // ...and starts from a clean player: the last clip's URL and position mean nothing for it.
  const clip = `${stimulus.title}|${stimulus.durationMs ?? ""}`;
  useEffect(() => {
    issued.current = null;
    resumeAt.current = 0;
    position.current = 0;
    started.current = false;
    window.clearTimeout(watchdog.current);
    window.clearTimeout(reuseTimer.current);
    audioRef.current?.pause();
    stateRef.current = "IDLE";
    /* eslint-disable react-hooks/set-state-in-effect */
    setStateValue("IDLE");
    setFailure(null);
    setCanReuse(false);
    setMidway(false);
    setProgress(0);
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [clip]);

  useEffect(
    () => () => {
      window.clearTimeout(watchdog.current);
      window.clearTimeout(reuseTimer.current);
      audioRef.current?.pause();
      engine?.suppressVoice("listening", false);
    },
    [engine],
  );

  async function play() {
    const audio = audioRef.current;
    if (!audio) return;
    setFailure(null);
    setState("LOADING");
    let src = reusable() ? issued.current!.src : null;
    if (!src) {
      try {
        const res = await apiSend<{ src: string; playsLeft: number }>(token, "/exam/listening-audio", { sectionPosition, sequence });
        setPlaysLeft(res.playsLeft);
        issued.current = { src: res.src, at: Date.now() };
        resumeAt.current = 0;
        position.current = 0;
        started.current = false;
        src = res.src;
      } catch (err) {
        if ((err as { code?: string }).code === "PLAYS_EXHAUSTED") {
          setPlaysLeft(0);
          setState("IDLE");
        } else {
          setFailure("LOAD");
          setCanReuse(false);
          setMidway(false);
          setState("FAILED");
        }
        return;
      }
    }
    engine?.suppressVoice("listening", true);
    arm();
    // A fresh load after an error; otherwise the element continues where it is.
    // `audio.src` reads back absolute, and local storage hands out a relative URL.
    if (audio.error || audio.src !== new URL(src, window.location.href).href) audio.src = src;
    try {
      await audio.play();
    } catch (err) {
      // pause() from a failure or an unmount also rejects play(); fail() ignores that.
      fail((err as { name?: string }).name === "NotAllowedError" ? "BLOCKED" : "LOAD");
    }
  }

  const free = state === "FAILED" && canReuse;
  const playMode = playButtonMode({ state, freeRetry: free, playsLeft, held });
  const heldNote = held && !active ? t("listenOtherPlaying") : null;
  const label =
    state === "LOADING"
      ? ti("listenLoading")
      : state === "PLAYING"
        ? t("listenPlaying")
        : free
          ? midway
            ? ti("listenResume")
            : ti("listenRetry")
          : t("listenPlay");
  const failureText =
    failure === "STALLED" ? ti("listenStalled") : failure === "BLOCKED" ? ti("listenBlocked") : ti("listenLoadFailed");

  /** One click: the player appears and the recording starts in the same user gesture. */
  function startListening() {
    if (gateKey) markRevealed(sessionStore(), gateKey);
    focusPlayer.current = true;
    setRevealed(true);
    void play();
  }

  const playerCard = (
    <ListeningPlayerCard
      title={stimulus.title}
      label={label}
      playMode={playMode}
      onPlay={play}
      buttonRef={playButton}
      progress={progress}
      playsLeft={playsLeft}
      failure={state === "FAILED" && failure ? `${failureText}${free ? ` ${midway ? ti("listenFreeResume") : ti("listenFreeRetry")}` : ""}` : null}
      note={heldNote ?? note}
    />
  );

  const gateCard = <ListeningGateCard title={stimulus.title} playsLeft={playsLeft} onStart={startListening} held={heldNote} />;

  return (
    <div className={className}>
      {heading ? <h2 className="mb-3 font-exam-head text-[22px] font-semibold text-ex-ink">{heading}</h2> : null}
      {gated ? gateCard : playerCard}
      <audio
        ref={audioRef}
        preload="auto"
        onLoadedMetadata={(e) => {
          // A reload after an error starts at 0; put a resumed play back where it stopped.
          if (resumeAt.current > 0) e.currentTarget.currentTime = resumeAt.current;
        }}
        onPlaying={() => {
          if (stateRef.current !== "LOADING" && stateRef.current !== "PLAYING") return;
          started.current = true;
          disarm();
          setState("PLAYING");
        }}
        onTimeUpdate={(e) => {
          const a = e.currentTarget;
          if (stateRef.current !== "PLAYING") return;
          if (a.duration) setProgress(a.currentTime / a.duration);
          // Only audio actually moving on clears a stall.
          if (!a.paused && a.currentTime > position.current) disarm();
          position.current = a.currentTime;
        }}
        onWaiting={() => {
          if (stateRef.current === "PLAYING") arm();
        }}
        onStalled={() => {
          if (stateRef.current === "LOADING" || stateRef.current === "PLAYING") arm();
        }}
        onError={() => fail("LOAD")}
        onEnded={() => {
          disarm();
          // The play is used up: the next start asks the server again.
          issued.current = null;
          resumeAt.current = 0;
          position.current = 0;
          started.current = false;
          setMidway(false);
          setState("IDLE");
          setProgress(1);
          // A short tail so the end of the clip is not taken for the student talking.
          window.setTimeout(() => engine?.suppressVoice("listening", false), 1000);
        }}
      />
    </div>
  );
}

type Phase = SpeakingPhase;

/**
 * Speaking: think, then record. The camera is the proctoring camera, already
 * on; recording only starts writing the answer. Parts upload while the
 * student talks, so a closed tab still leaves a playable answer.
 *
 * The right column is one recorder panel (SpeakingPanel). The phase is also
 * reported upward (`onPhaseChange`), so the bottom bar can say what makes
 * sense while the student prepares or records.
 *
 * A course test (`courseTest`, spec 2026-10-28) puts the mascot at the top of
 * the left column, above the task card, saying the task's first sentence. It
 * sits in the flow of that column (which scrolls inside itself), so it never
 * covers the recorder, the clock or the bottom bar. Every other exam is
 * drawn exactly as before.
 *
 * A Teil task (plan 2026-12-04, P3) adds three things, each only when the task has it: its part above the task;
 * sub-questions (`steps`), listed while preparing and shown one at a time in the panel while recording, each on its
 * own timer inside the one recording (speaking-steps.ts); and a source, a text in the task column or a recording
 * whose player comes first: the preparation time waits until it has played once (or the candidate starts anyway).
 *
 * A dialogue (`content.dialog`, plan 2026-12-04 step 6) is drawn by DialogTask instead: turn after turn, a line of the
 * scripted partner, then the candidate's answer.
 */
export function SpeakingItem(props: SpeakingItemProps) {
  const dialog = props.item.content.kind === "SPEAKING" ? props.item.content.dialog : undefined;
  if (!dialog) return <MonologueItem {...props} />;
  // The dialogue keeps its own page; the page props of a monologue mean nothing to it.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { fill, heading, strip, ...rest } = props;
  return <DialogTask {...rest} dialog={dialog} />;
}

/** A monologue takes its own page from READING_WIDE_MIN (the server's markup assumes a computer, like the reading page). */
const wideQuery = `(min-width: ${READING_WIDE_MIN}px)`;
function subscribeWide(onChange: () => void) {
  const mq = window.matchMedia(wideQuery);
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}
function useWide(): boolean {
  return useSyncExternalStore(
    subscribeWide,
    () => window.matchMedia(wideQuery).matches,
    () => true,
  );
}

type SpeakingItemProps = {
  token: string;
  sectionPosition: number;
  item: CandidateItem;
  answer: ItemAnswer;
  onChange: (a: ItemAnswer) => void;
  engine: ProctorEngine | null;
  /** The recorder's phase, on every change; null when this question is left. */
  onPhaseChange?: (phase: SpeakingPhase | null) => void;
  /** This exam is a course test: the mascot says the task. */
  courseTest?: boolean;
  /**
   * The exam page (a monologue only): from READING_WIDE_MIN the page fills the window between the bars, the task card
   * on the start side and the recorder with the notes on the end side (SpeakingPanes); narrower, one column.
   */
  fill?: boolean;
  /** The question heading ("Question 1 of 3"), drawn in the page's own place for it (with `fill`). */
  heading?: ReactNode;
  /** The compact line over the panes with the part and the heading; off for a part of this one question. */
  strip?: boolean;
};

function MonologueItem({
  token,
  sectionPosition,
  item,
  answer,
  onChange,
  engine,
  onPhaseChange,
  courseTest = false,
  fill = false,
  heading,
  strip = true,
}: SpeakingItemProps) {
  const t = useT("exam");
  const f = useT("examFlow");
  const te = useT("teilExam");
  const ti = useT("examItems");
  const wide = useWide();
  // The camera box shows a calm cover until the picture comes (never an empty block).
  const [cameraState, setCameraState] = useState<CameraState>("starting");
  const { snap } = useProctor();
  // The meter reads the proctoring microphone; with no such microphone there is no level to show.
  const micLevel = snap && snap.mic === "ok" ? snap.micLevel : null;
  const content = item.content.kind === "SPEAKING" ? item.content : null;
  const steps = content?.steps?.length ? content.steps : null;
  const source = item.stimulus?.kind === "LISTENING" ? item.stimulus : null;
  const [phase, setPhase] = useState<Phase>(initialSpeakingPhase(item.takesUsed));
  // A recording as the source: the preparation time waits until it has played once (nothing to wait for once its plays are used).
  const [heard, setHeard] = useState(() => !source || source.playsLeft <= 0 || (item.takesUsed ?? 0) > 0);
  const sourcePlaying = useRef(false);
  /** Recording time (ms) of each "Next question" press, for the sub-questions. */
  const [advancedAt, setAdvancedAt] = useState<number[]>([]);
  const [left, setLeft] = useState((content?.thinkSeconds ?? 30) * 1000);
  const [takes, setTakes] = useState(item.takesUsed ?? 0);
  const [error, setError] = useState<string | null>(null);
  const [typing, setTyping] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const cameraRef = useRef<TaskCamera | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const startedAt = useRef(0);
  // The recorder beside the task stays in view while a long task scrolls by (split-layout.ts).
  const split = useStickySplit();

  const maxTakes = content?.maxTakes ?? 1;

  // A calm note while recording when the voice is too quiet or not heard (voice-warning.ts); only a note, the
  // recording goes on. It reads the same proctoring meter as the level bars.
  const [voiceWarning, setVoiceWarning] = useState<VoiceWarning>(null);
  const levelRef = useRef(micLevel);
  useEffect(() => {
    levelRef.current = micLevel;
  });
  const hasLevel = micLevel !== null;
  useEffect(() => {
    if (phase !== "RECORDING" || !hasLevel) return;
    let watch = startVoiceWatch();
    let last = Date.now();
    const id = window.setInterval(() => {
      const at = Date.now();
      watch = watchVoice(watch, levelRef.current ?? 0, at - last);
      last = at;
      setVoiceWarning(watch.warning);
    }, 250);
    return () => {
      window.clearInterval(id);
      setVoiceWarning(null);
    };
  }, [phase, hasLevel]);

  // Talking while the Prepare step runs: nothing is recorded yet, so a calm note says so (prepare-speech.ts). The level
  // is the proctoring meter's; without it (a test link, an unproctored sitting) the task's own camera stream, which is
  // already open for the picture, is read. No microphone is asked for earlier because of this.
  const [ownLevel, setOwnLevel] = useState<number | null>(null);
  const [speakingEarly, setSpeakingEarly] = useState(false);
  const preparing = phase === "THINKING";
  useEffect(() => {
    if (!preparing || hasLevel || cameraState !== "on") return;
    const stream = cameraRef.current?.current();
    if (!stream) return;
    const stop = startMicLevel(stream, setOwnLevel);
    return () => {
      stop();
      setOwnLevel(null);
    };
  }, [preparing, hasLevel, cameraState]);
  const prepareLevel = micLevel ?? ownLevel;
  const prepareLevelRef = useRef(prepareLevel);
  useEffect(() => {
    prepareLevelRef.current = prepareLevel;
  });
  const canHear = prepareLevel !== null;
  useEffect(() => {
    if (!preparing || !canHear) return;
    let watch = startPrepareSpeech();
    let last = Date.now();
    const id = window.setInterval(() => {
      const at = Date.now();
      watch = watchPrepareSpeech(watch, prepareLevelRef.current ?? 0, at - last);
      last = at;
      setSpeakingEarly(watch.showing);
    }, 200);
    return () => {
      window.clearInterval(id);
      setSpeakingEarly(false);
    };
  }, [preparing, canHear]);

  const reportPhase = useRef(onPhaseChange);
  useEffect(() => {
    reportPhase.current = onPhaseChange;
  });
  useEffect(() => {
    reportPhase.current?.(phase);
  }, [phase]);
  useEffect(() => () => reportPhase.current?.(null), []);

  useEffect(() => {
    engine?.suppressVoice("speaking", phase === "THINKING" || phase === "RECORDING");
    return () => engine?.suppressVoice("speaking", false);
  }, [engine, phase]);

  // The camera: the proctoring camera, followed as it changes (a resume after a reload starts it anew while this
  // task is on screen), else one of its own.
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
        setCameraState("on");
      },
      onError: (err) => {
        setCameraState("blocked");
        setError(errorText.current(MEDIA_ERROR_KEY[mediaErrorKind(err)]));
      },
    });
    cameraRef.current = camera;
    return () => {
      camera.stop();
      if (cameraRef.current === camera) cameraRef.current = null;
    };
  }, [engine]);

  // Think time, then recording starts by itself. With a recording as the source, the think time waits for it.
  useEffect(() => {
    if (phase !== "THINKING" && phase !== "RECORDING") return;
    if (phase === "THINKING" && !heard) return;
    const end = Date.now() + left;
    const id = window.setInterval(() => {
      const remaining = Math.max(0, end - Date.now());
      setLeft(remaining);
      if (remaining === 0) {
        window.clearInterval(id);
        if (phase === "THINKING") void begin();
        else stop();
      }
    }, 200);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, heard]);

  async function begin() {
    // The camera running now (after a resume it is not the one this task found when it opened).
    const stream = cameraRef.current?.current() ?? null;
    if (!content || !stream) {
      setPhase("FAILED");
      return;
    }
    try {
      const mime = pickRecorderMime("video");
      const uploader = await ChunkedUploader.open(token, "/exam/media/init", { sectionPosition, sequence: item.sequence }, mime || "video/webm");
      // Record a copy of the tracks so stopping the recorder never touches the proctoring camera.
      const recStream = new MediaStream(stream.getTracks().map((tr) => tr.clone()));
      const recorder = new MediaRecorder(recStream, mime ? { mimeType: mime, videoBitsPerSecond: 600_000 } : undefined);
      recorderRef.current = recorder;
      recorder.ondataavailable = (e) => uploader.push(e.data);
      recorder.onstop = async () => {
        recStream.getTracks().forEach((tr) => tr.stop());
        setPhase("UPLOADING");
        try {
          await uploader.finish(Date.now() - startedAt.current);
          setTakes((n) => n + 1);
          onChange({ ...answer, mediaAssetId: uploader.uploadRef });
          setPhase("DONE");
        } catch (err) {
          setError(f(MEDIA_ERROR_KEY[mediaErrorKind(err)]));
          setPhase("FAILED");
        }
      };
      startedAt.current = Date.now();
      recorder.start(5000);
      setAdvancedAt([]);
      setLeft(content.answerSeconds * 1000);
      setPhase("RECORDING");
    } catch (err) {
      setError(f(MEDIA_ERROR_KEY[mediaErrorKind(err)]));
      setPhase("FAILED");
    }
  }

  function stop() {
    if (recorderRef.current?.state === "recording") recorderRef.current.stop();
  }

  function again() {
    setError(null);
    setLeft(0);
    void begin();
  }

  if (!content) return null;
  const failed = phase === "FAILED" || !!error;
  const mascotSays = courseTest ? mascotLine(item.prompt) : null;
  const recording = phase === "RECORDING";
  // Sub-questions: where the one recording is (the clock's own time left says how long it has run).
  const elapsed = Math.max(0, content.answerSeconds * 1000 - left);
  const at = steps && recording ? stepAt(elapsed, steps, advancedAt) : null;
  const nextStep =
    steps && recording && canAdvance(elapsed, steps, advancedAt) ? () => setAdvancedAt((a) => [...a, Date.now() - startedAt.current]) : null;
  const panes = fill && wide;

  // The task column, top to bottom: the mascot (a course test), the recording the task works from, the task card with
  // its picture and its helping questions, the sub-questions, a text the task works from, and the assessment, folded.
  const task = (
    <>
      {/* The line is typed in only while the student prepares; opened later, or while recording, it is already whole. */}
      {mascotSays ? <SpeakingMascot line={mascotSays} talk={phase === "THINKING"} /> : null}
      {source ? (
        <div className="mb-4" data-role="task-source-audio">
          <ListeningPlayer
            token={token}
            sectionPosition={sectionPosition}
            sequence={item.sequence}
            stimulus={source}
            engine={engine}
            heading={te("sourceAudio")}
            onActiveChange={(active) => {
              // A play that has run (to its end, or until it failed) lets the preparation time start.
              if (sourcePlaying.current && !active) setHeard(true);
              sourcePlaying.current = active;
            }}
          />
          <StimulusImages sequence={item.sequence} images={source.images} className="mt-3" />
          {heard ? null : <p className="mt-2 text-[15px] leading-[1.45] text-ex-soft">{te("sourceFirst")}</p>}
        </div>
      ) : null}
      {/* Under the side-by-side panes the recorder sits below the task, so the card points down to it. */}
      <SpeakingTaskCard item={item} startCue={!panes && phase === "THINKING"} />
      {steps ? <SpeakingStepList steps={steps} current={at && !at.done ? at.index : null} /> : null}
      <TaskSourceText item={item} />
      <div className="mt-3">
        <AssessmentFold section="SPEAKING" />
      </div>
    </>
  );

  const panel = (
    <SpeakingPanel
      phase={phase}
      leftMs={left}
      totalMs={(phase === "RECORDING" ? content.answerSeconds : content.thinkSeconds) * 1000}
      video={<video ref={videoRef} muted playsInline aria-label={t("speakingCamera")} className={SPEAKING_VIDEO} />}
      camera={cameraState}
      times={speakingTimesLine(ti, te, content.thinkSeconds, content.answerSeconds)}
      wide={panes}
      micLevel={micLevel}
      voiceWarning={phase === "RECORDING" ? voiceWarning : null}
      speaking={preparing && speakingEarly}
      retakesLeft={Math.max(0, maxTakes - takes)}
      onStart={() => void begin()}
      onStop={stop}
      onRetake={again}
      step={steps && at && !at.done ? { index: at.index, total: steps.length, text: steps[at.index].text, leftMs: at.remainingMs } : null}
      onNextStep={nextStep}
      notice={error ? <Notice role="alert">{error}</Notice> : null}
      fallback={
        failed ? (
          <div>
            <button type="button" onClick={() => setTyping(true)} className={cn("text-[15px] font-semibold text-ex-teal underline underline-offset-2", typing && "hidden")}>
              {t("speakingTextAlt")}
            </button>
            {typing ? (
              <textarea
                lang="de"
                aria-label={f("speakingTextLabel")}
                rows={6}
                value={answer.text ?? ""}
                onChange={(e) => onChange({ ...answer, text: e.target.value, usedTextAlternative: true })}
                className="w-full resize-none rounded-[16px] border border-[#b9ab78] bg-white px-4 py-3 text-[16px] leading-[1.6] text-ex-ink"
                spellCheck={false}
              />
            ) : null}
          </div>
        ) : null
      }
    />
  );

  // The notes: open from the start, under the recorder, usable while preparing (never graded).
  const notes = (fillRoom: boolean) => (
    <ScratchPad
      token={token}
      sectionPosition={sectionPosition}
      padKey={`speaking-${item.sequence}`}
      plain
      className={fillRoom ? "min-h-[150px] flex-1" : "mt-4"}
    />
  );

  if (panes) {
    return (
      <SpeakingPanes heading={heading} strip={strip} item={item} task={task} panel={panel} notes={notes(true)} paneLabels={{ task: ti("taskHeading"), answer: t("speakingSteps") }} />
    );
  }

  return (
    <div className={fill ? "mx-auto max-w-[760px] px-4 pb-24 pt-4 sm:px-7" : undefined} data-role="speaking-task">
      {fill ? heading : null}
      <div className={TASK_SPLIT}>
        <div {...split.start(TASK_LEFT)} {...TASK_BACK_ANCHOR}>
          {item.part ? (
            <p lang="de" className="text-overline mb-2 uppercase text-ex-soft" data-role="part-header">
              {item.part.label}
            </p>
          ) : null}
          {task}
        </div>
        <div {...split.end(TASK_RIGHT)} {...taskBackFor(item.sequence)}>
          {panel}
          {notes(false)}
        </div>
      </div>
    </div>
  );
}

/**
 * The exam's speaking page from READING_WIDE_MIN (user 2026-12-14, "everything at a glance"): it fills the window
 * between the bars and never scrolls as a whole. The task card on the start side (scrolling on its own when a long
 * presentation task needs it, with the "More text below" cue), the recorder and the notes under it on the end side, the
 * notes taking the rest of the height. Never wider than 1600px. A part of more than one question keeps one compact
 * line over the panes with its name and the question; a part of one question has none (the bottom bar names it).
 */
function SpeakingPanes({
  heading,
  strip,
  item,
  task,
  panel,
  notes,
  paneLabels,
}: {
  heading: ReactNode;
  strip: boolean;
  item: CandidateItem;
  task: ReactNode;
  panel: ReactNode;
  notes: ReactNode;
  paneLabels: { task: string; answer: string };
}) {
  const t = useT("exam");
  const scrollRef = useRef<HTMLDivElement>(null);
  const [topBar, setTopBar] = useState(EXAM_TOP_BAR_FALLBACK);
  const [atEnd, setAtEnd] = useState(true);

  // The page never scrolls: the window's own scroll is off while the panes show.
  useEffect(() => {
    const html = document.documentElement;
    const before = html.style.overflow;
    html.style.overflow = "hidden";
    window.scrollTo({ top: 0 });
    return () => {
      html.style.overflow = before;
    };
  }, []);

  // The top bar's height (its proctor notices come and go).
  useEffect(() => {
    const bar = document.querySelector<HTMLElement>("[data-exam-top-bar]");
    if (!bar) return;
    const read = () => setTopBar(bar.getBoundingClientRect().height);
    read();
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(read);
    ro?.observe(bar);
    return () => ro?.disconnect();
  }, []);

  // "More text below" until the end of the task column is in view.
  useEffect(() => {
    const scroller = scrollRef.current;
    if (!scroller) return;
    const read = () => setAtEnd(scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 30);
    read();
    scroller.addEventListener("scroll", read, { passive: true });
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(read);
    ro?.observe(scroller);
    if (scroller.firstElementChild) ro?.observe(scroller.firstElementChild);
    return () => {
      scroller.removeEventListener("scroll", read);
      ro?.disconnect();
    };
  }, []);

  return (
    <div data-role="speaking-page" className="flex min-h-[360px] flex-col bg-ex-bg font-exam-body text-ex-ink" style={{ height: fillHeight(topBar) }}>
      {strip ? (
        <div className="flex-none border-b border-ex-line">
          <div className="mx-auto flex w-full max-w-[1600px] items-center gap-3 px-4 py-2 sm:px-6 min-[1600px]:px-8 [&>h2]:mb-0" data-role="part-header">
            {item.part ? (
              <span lang="de" className="shrink-0 whitespace-nowrap rounded-full bg-white px-2.5 py-0.5 text-[13px] font-semibold text-ex-ink shadow-[0_1px_3px_#1d23291f]">
                {item.part.label}
              </span>
            ) : null}
            {heading}
          </div>
        </div>
      ) : (
        heading
      )}
      <div className="mx-auto grid min-h-0 w-full max-w-[1600px] flex-1 grid-cols-[minmax(0,55fr)_minmax(0,45fr)] gap-6 px-4 sm:px-6 min-[1600px]:px-8 max-[1240px]:gap-4">
        <section aria-label={paneLabels.task} className="relative min-h-0">
          <div
            ref={scrollRef}
            tabIndex={0}
            role="region"
            aria-label={paneLabels.task}
            data-role="task-scroll"
            className="reading-scroll absolute inset-0 overflow-y-auto pb-12 pe-1 pt-4 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ex-teal [@media(max-height:760px)]:pt-3"
          >
            <div className="mx-auto flex max-w-[820px] flex-col" data-demo-task="">
              {task}
            </div>
          </div>
          <div
            aria-hidden
            className={cn(
              "pointer-events-none absolute bottom-0 start-0 end-3.5 flex h-20 items-end justify-center bg-gradient-to-b from-transparent via-ex-bg/85 to-ex-bg pb-3 transition-opacity duration-200",
              atEnd && "opacity-0",
            )}
            data-role="scroll-hint"
          >
            <span className="inline-flex items-center gap-2 rounded-full border-[1.5px] border-ex-ink bg-white px-4 py-1.5 text-[15px] font-semibold text-ex-ink shadow-[0_1px_3px_#1d23291f]">
              <ArrowDown className="size-4 motion-safe:animate-bounce" strokeWidth={2.75} />
              {t("scrollText")}
            </span>
          </div>
        </section>
        {/* The recorder, then the notes filling the rest; on a very short window the column scrolls rather than cut. */}
        <section
          aria-label={paneLabels.answer}
          id={`task-${item.sequence}-answer`}
          className="flex min-h-0 flex-col gap-3 overflow-y-auto pb-2 pt-4 [@media(max-height:760px)]:pt-3"
          data-role="recorder-pane"
        >
          <div className="flex-none">{panel}</div>
          {notes}
        </section>
      </div>
    </div>
  );
}
