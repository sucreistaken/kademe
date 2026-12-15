"use client";

import { fillHeight } from "./split-layout";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react";
import { ArrowDown, ArrowLeft, ArrowRight, Play, Volume2 } from "lucide-react";
import { useT } from "@/i18n/candidate-client";
import type { ProctorEngine } from "@/lib/client/proctor/engine";
import { apiSend } from "@/lib/client/api";
import { cn } from "@/lib/cn";
import { instructionSaysPick, onePickNote, PickNoteAbove } from "./pick-note";
import type { CandidateItem, CandidateStimulus } from "@/lib/exam/safe";
import { EX_GO, EX_SEC, EX_WARN, WAVE_HEIGHTS } from "./media-look";
import { ScratchPad } from "./notes/ScratchPad";
import { sessionStore } from "./pending-answer";
import { TEXT_SIZES, type TextSize } from "./question-pages";
import { StimulusImages } from "./StimulusImages";
import {
  buildTimeline,
  clipKind,
  nextClipPlay,
  peekAt,
  peekShown,
  playIndex,
  readingMs,
  resumePoint,
  trackAt,
  type Timeline,
} from "./listening-sequence";
import { EXAM_TOP_BAR_FALLBACK } from "./exam-look";
import { TEST_TONE_MS, clipClock, countdownClock, isLowVolume, litBars, playFraction, playTestTone, playerControls, recordingTrack, soundingClip, totalClock } from "./listening-player-look";
import type { PartAudio } from "./groups";
import { ListeningNowContext, type ListeningNow } from "./ListeningQuestion";
import { waveBoxes } from "./listening-rows";
import { waveWhenSettled } from "./exam-wave";
import { instructionLine } from "./instruction-line";
import { PartLine } from "./PartLine";

/*
 * A Teil listening part page in focus mode (mockup approved by the user 2026-12-11). The recording of the whole part
 * plays as one flow, and the screen shows the questions of one text at a time, at first the one being heard ("Text 2
 * of 5 · first time", said in the player). When the recording moves on to the next text, the screen moves to its
 * questions by itself: the student never has to find which question belongs to which recording.
 *
 *  - Reading time first (readingMs: 10 s per question, 30 to 90 s): the questions text by text in the same place,
 *    "Next questions: Text 2", and on every text "Start the recording" in the player (user 2026-12-14: the student
 *    did not see how to start), with "Or it starts by itself in 0:46" under it and a sound check above it. The
 *    recording starts by itself when the time is over.
 *  - While it plays: no pause, no seek, no choice of clip. Any text can be opened and answered, the ones still ahead
 *    too (owner 2026-12-15: "sonraki sorulara önden okumak isteyene imkan vermeliyiz"): the top bar's cards, and two
 *    outlined buttons, the text before and "Read the next questions" (`peekAt`). A line over such a text says which one
 *    plays, with the way back; the screen goes back to the text heard when the recording moves on to another one
 *    (`peekShown`). Nothing of this touches the audio.
 *  - Now playing (owner 2026-12-15: "ses geliyormuş gibi ... kırmızı gibi"): while a text sounds (not in a pause) the
 *    boxes of its questions wear a red edge and the first one a red "Läuft" chip (ListeningQuestion, through
 *    ListeningNowContext), the same red as the sound mark on their cards in the top bar. Red says "being heard" only.
 *  - A card of the top bar (or a matching row's card) clicked: its text opens, the list glides to the question (or the
 *    row) and its box waves for half a second (`.exam-wave`, exam-wave.ts), at once when it is already in view.
 *  - After it: every text with all its questions, each under its own title.
 *  - Short windows (a 1366x650 laptop, max-height 760px) get tighter spacing so the questions keep their room.
 *  - The page itself never scrolls (as the reading part page): only the question list does, with a "More below" hint,
 *    when it is taller than the window.
 *  - Look (prototype 2026-12-14 `#main.lis`; user 2026-12-14: "very simple, like the prototype"): the questions column
 *    is one h2 (the recording's title), the set's instruction as a soft line, then each question as plain rows
 *    (ListeningQuestion: the row yellow while open and blue once answered, the options white buttons, the picked one
 *    ink). The part pill with the one-line instruction and its "?" (PartLine, owner 2026-12-15), no per-row Mark. A fixed column (290px, 370px from 1241px) holds a plain dark player card (one
 *    line saying where the recording is, the yellow button when there is something to press, a wave, the plays left,
 *    the volume) and a plain notes box filling the rest. Once the recording is under way (user 2026-12-14: "nothing
 *    moves, I want to see where I am and when Text 2 comes") the wave fills yellow with the play heard, a clock says
 *    "0:23 / 0:48", a slim track shows every text of the part filling as it is heard, and a pause counts down to what
 *    comes next ("Pause · Text 2 starts in 0:08"). The next text's questions in the reading time are an outlined
 *    button: the one yellow Next is the bottom bar's. Below lg the player is on top and the notes are left out.
 *  - User 2026-12-15: the player and the notes stand on the start side (left), the questions on the end side; the
 *    exam's item card row is in the top bar here too (ExamRunner), its cards of the text being played wearing a small
 *    sound mark (`onPlaying`), a click opening that question's text as the pager does (never touching the audio); the
 *    player also counts the whole part as one track ("Total 1:42 / 6:30"); the part cannot be left before its recording
 *    has ended (`onStatus`, groups.ts `leaveListening`), unless the recording is broken.
 *
 * The audio is a playlist over the clips' own audio behind one <audio> element (listening-sequence.ts): each clip
 * `maxPlays` times, 5 s between two plays, 8 s after the clip. The server counts every play (`/exam/listening-audio`,
 * shared recordings and the limit included); a reload goes on at the current clip's next play and never beyond its
 * plays.
 */

type ListeningStimulus = Extract<CandidateStimulus, { kind: "LISTENING" }>;

/** One recording of the part (or questions under none) with the questions asked about it, in page order. */
export type PartBlock = { items: CandidateItem[]; clip: ListeningStimulus | null };

/**
 * What the screen can ask of the page: open the text a question belongs to and bring that question into view (a card
 * of the top bar, a cell of the bottom strip), or bring a matching row into view (a row's card).
 */
export type ListeningFocusHandle = { open: (sequence: number) => void; showRow: (rowId: string) => void };

/** The signed audio URL lives 120 s on the server; reuse it a little less than that. */
const SRC_REUSE_MS = 100_000;
/** Loading or playing with no new audio for this long counts as a failed play. */
const STALL_MS = 15_000;
/** The countdown before the recording starts. */
const COUNTDOWN = 3;
/** How long a notice over the questions stays. */
const TOAST_MS = 2600;
/** The exam's top bar carries this attribute (ExamTopBar); the page fills the window under its measured height. */
const TOP_BAR_ATTR = "data-exam-top-bar";
const TOP_BAR_FALLBACK = EXAM_TOP_BAR_FALLBACK;

/** A tiny silent WAV: played inside the start click, so the browser lets the same element play the clips later. */
function silentWav(): string {
  const samples = 800;
  const bytes = new Uint8Array(44 + samples);
  const v = new DataView(bytes.buffer);
  const text = (at: number, s: string) => [...s].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)));
  text(0, "RIFF");
  v.setUint32(4, 36 + samples, true);
  text(8, "WAVE");
  text(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, 8000, true);
  v.setUint32(28, 8000, true);
  v.setUint16(32, 1, true);
  v.setUint16(34, 8, true);
  text(36, "data");
  v.setUint32(40, samples, true);
  bytes.fill(128, 44);
  let bin = "";
  bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return `data:audio/wav;base64,${btoa(bin)}`;
}

type Phase =
  | { k: "reading" }
  | { k: "countdown"; n: number }
  /** Segment `index` of the timeline: a play (loading or playing) or a pause. */
  | { k: "run"; index: number; loading: boolean }
  /** Waiting for a click to go on at play segment `index`: after a reload, a failed play or a blocked start. */
  | { k: "halted"; index: number; reason: "interrupted" | "failed" | "blocked" }
  | { k: "ended" };

const fmt = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

export function ListeningFocusPage({
  token,
  sectionPosition,
  lineInstruction,
  blocks,
  engine,
  onActiveChange,
  onStatus,
  onShown,
  onPlaying,
  handle,
  textSize,
  numberOf,
  isDone,
  renderQuestion,
  storageKey,
}: {
  token: string;
  sectionPosition: number;
  /** The set instruction said in the line over the page for the text on screen (null: none). */
  lineInstruction: (block: PartBlock) => string | null;
  blocks: PartBlock[];
  engine: ProctorEngine | null;
  /** True while the recording runs (countdown, plays and pauses), so the screen asks before leaving it. */
  onActiveChange: (active: boolean) => void;
  /**
   * Where the recording of the part is (groups.ts `PartAudio`): the part is not left before it has ended, unless it is
   * broken; the bottom bar's Next is ringed once it has ended.
   */
  onStatus: (s: { audio: PartAudio }) => void;
  /** The questions on screen, for the item cards and the bottom strip. */
  onShown: (sequences: number[]) => void;
  /** The questions of the text whose recording sounds now (none in a pause), for the item cards' sound mark. */
  onPlaying: (sequences: number[]) => void;
  handle: RefObject<ListeningFocusHandle | null>;
  textSize: TextSize;
  numberOf: (sequence: number) => number;
  /** Whether a question is fully answered. */
  isDone: (sequence: number) => boolean;
  /** One question; `prev` is the question before it on the same card (its prompt is not repeated). */
  renderQuestion: (item: CandidateItem, prev: CandidateItem | null) => ReactNode;
  /** Remembers the reading time's end for this page in this tab. */
  storageKey: string;
}) {
  const t = useT("listeningPart");
  const ex = useT("exam");
  const m = useT("mediaLook");

  // The recordings in order (clip index = place among the blocks with a recording); a block without one has no clip.
  const clipBlocks = useMemo(() => blocks.filter((b) => b.clip), [blocks]);
  const clipOfBlock = (bi: number) => clipBlocks.indexOf(blocks[bi]);
  const blockOfClip = (clip: number) => blocks.indexOf(clipBlocks[clip]);
  const blockDone = (bi: number) => blocks[bi].items.filter((it) => isDone(it.sequence)).length;
  const firstOpenBlock = () => {
    const at = blocks.findIndex((b, bi) => blockDone(bi) < b.items.length);
    return at < 0 ? null : at;
  };

  // Fixed for the page's life: the server's play counts at arrival and each clip's plays.
  const [initial] = useState(() =>
    clipBlocks.map((b) => {
      // The copy of the recording whose count is lowest: on a part page it already counts a shared recording's twins.
      const holders = b.items.filter((it) => it.stimulus?.kind === "LISTENING");
      const left = Math.min(...holders.map((it) => (it.stimulus as ListeningStimulus).playsLeft));
      const clip = b.clip!;
      return { sequence: holders[0]?.sequence ?? b.items[0].sequence, maxPlays: clip.maxPlays, playsUsed: Math.max(0, clip.maxPlays - left), durationMs: clip.durationMs };
    }),
  );
  /** Real lengths, once the audio of a clip has said how long it is. */
  const [durations, setDurations] = useState<Array<number | null>>(() => initial.map((c) => c.durationMs));
  const timeline: Timeline = useMemo(() => buildTimeline(initial.map((c, i) => ({ maxPlays: c.maxPlays, durationMs: durations[i] }))), [initial, durations]);
  const timelineRef = useRef(timeline);
  useEffect(() => {
    timelineRef.current = timeline;
  }, [timeline]);
  /** Plays used per clip, as the server last said. */
  const used = useRef(initial.map((c) => c.playsUsed));

  const questions = blocks.reduce((n, b) => n + b.items.length, 0);
  const [phase, setPhaseValue] = useState<Phase>(() => {
    const r = resumePoint(timeline, initial);
    return r.kind === "start" ? { k: "reading" } : r.kind === "ended" ? { k: "ended" } : { k: "halted", index: r.index, reason: "interrupted" };
  });
  const phaseRef = useRef(phase);
  const setPhase = useCallback((p: Phase) => {
    phaseRef.current = p;
    setPhaseValue(p);
  }, []);

  // ---------------------------------------------------------------- what is on screen
  /** The text read in the reading time (a block index). */
  const [readView, setReadView] = useState(0);
  /** Another text (before or ahead) the student opened while the recording runs; it holds while `clip` is the clip heard. */
  const [peek, setPeek] = useState<{ block: number; clip: number } | null>(null);
  /** The text opened after the recording: at first the first one with an open question (frozen, so it does not jump). */
  const [endView, setEndView] = useState<number | null>(() => (phase.k === "ended" ? firstOpenBlock() : null));
  const [toast, setToast] = useState<string | null>(null);
  useEffect(() => {
    if (toast === null) return;
    const id = window.setTimeout(() => setToast(null), TOAST_MS);
    return () => window.clearTimeout(id);
  }, [toast]);

  // ---------------------------------------------------------------- clock
  /** Reading time's end (ms since epoch), kept in this tab so a reload does not give the time again. */
  const [readEnd, setReadEnd] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const reading = phase.k === "reading";
  useEffect(() => {
    if (!reading) return;
    let end = Date.now() + readingMs(questions);
    try {
      const kept = Number(sessionStore()?.getItem(storageKey));
      if (kept > 0) end = kept;
      else sessionStore()?.setItem(storageKey, String(end));
    } catch {
      /* no storage: the time starts again after a reload */
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setReadEnd(end);
    // Only on arrival in the reading phase.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reading]);
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(id);
  }, []);

  // ---------------------------------------------------------------- audio
  const audioRef = useRef<HTMLAudioElement | null>(null);
  /** The URL of the counted play on screen, for a retry that should not cost another play. */
  const issued = useRef<{ index: number; src: string; at: number } | null>(null);
  /** The src the element is meant to play; events from anything else (the silent unlock) are ignored. */
  const armed = useRef<string | null>(null);
  const position = useRef(0);
  const started = useRef(false);
  const resumeAt = useRef(0);
  const watchdog = useRef<number | undefined>(undefined);
  const pauseTimer = useRef<number | undefined>(undefined);
  const voiceTimer = useRef<number | undefined>(undefined);
  /** When the pause on screen started. */
  const pauseFrom = useRef(0);
  /** The silent play that lets the element play later: true once it played (in a click, or with autoplay allowed). */
  const unlocking = useRef<Promise<boolean> | null>(null);
  const [heardMs, setHeardMs] = useState(0);
  /** The player's volume (the element's own; the recording and its count are not touched). */
  const [volume, setVolume] = useState(1);
  useEffect(() => {
    if (audioRef.current) audioRef.current.volume = volume;
  }, [volume]);

  const voice = useCallback(
    (on: boolean) => {
      window.clearTimeout(voiceTimer.current);
      if (on) engine?.suppressVoice("listening", true);
      // A short tail so the end of the clip is not taken for the student talking.
      else voiceTimer.current = window.setTimeout(() => engine?.suppressVoice("listening", false), 1000);
    },
    [engine],
  );

  /**
   * A silent play. Inside a click it lets the element play later without a click of its own (iPad Safari, unverified);
   * outside one it tells whether the browser allows sound now, before a play is counted on the server.
   */
  function unlock(): Promise<boolean> {
    const a = audioRef.current;
    if (!a) return Promise.resolve(false);
    if (unlocking.current) return unlocking.current;
    armed.current = null;
    a.src = silentWav();
    const p = a
      .play()
      .then(() => {
        a.pause();
        return true;
      })
      .catch(() => {
        unlocking.current = null;
        return false;
      });
    unlocking.current = p;
    return p;
  }

  const disarm = () => window.clearTimeout(watchdog.current);
  const arm = () => {
    disarm();
    watchdog.current = window.setTimeout(() => fail("failed"), STALL_MS);
  };

  function fail(reason: "failed" | "blocked") {
    const p = phaseRef.current;
    if (p.k !== "run") return;
    disarm();
    resumeAt.current = started.current ? position.current : 0;
    armed.current = null;
    audioRef.current?.pause();
    voice(false);
    setPhase({ k: "halted", index: p.index, reason });
  }

  function finish() {
    disarm();
    window.clearTimeout(pauseTimer.current);
    armed.current = null;
    setPeek(null);
    setEndView(firstOpenBlock());
    setPhase({ k: "ended" });
  }

  /** Segment `index`: a play or a pause; past the last segment the recording has ended. */
  function go(index: number) {
    const s = timelineRef.current.segments[index];
    if (!s) return finish();
    if (s.kind === "pause") {
      pauseFrom.current = Date.now();
      setPhase({ k: "run", index, loading: false });
      window.clearTimeout(pauseTimer.current);
      pauseTimer.current = window.setTimeout(() => go(index + 1), s.durationMs);
      return;
    }
    void play(index, false);
  }

  /** Play segment `index`. `retry`: go on with the URL of the play that failed, while it is still valid. */
  async function play(index: number, retry: boolean) {
    const s = timelineRef.current.segments[index];
    const audio = audioRef.current;
    if (!s || s.kind !== "play" || !audio) return;
    const clip = initial[s.clip];
    setPhase({ k: "run", index, loading: true });
    setHeardMs(0);
    let src = retry && issued.current?.index === index && Date.now() - issued.current.at < SRC_REUSE_MS ? issued.current.src : null;
    if (!src) {
      try {
        const res = await apiSend<{ src: string; playsLeft: number }>(token, "/exam/listening-audio", { sectionPosition, sequence: clip.sequence });
        used.current[s.clip] = Math.max(0, clip.maxPlays - res.playsLeft);
        issued.current = { index, src: res.src, at: Date.now() };
        resumeAt.current = 0;
        src = res.src;
      } catch (err) {
        if ((err as { code?: string }).code === "PLAYS_EXHAUSTED") {
          // Another tab or an earlier visit used this clip up: on with the next one.
          used.current[s.clip] = clip.maxPlays;
          go(nextClipPlay(timelineRef.current, index));
        } else setPhase({ k: "halted", index, reason: "failed" });
        return;
      }
    }
    if (phaseRef.current.k !== "run" || phaseRef.current.index !== index) return;
    if (unlocking.current) await unlocking.current;
    position.current = resumeAt.current;
    started.current = false;
    voice(true);
    arm();
    // `audio.src` reads back absolute, and local storage hands out a relative URL.
    armed.current = new URL(src, window.location.href).href;
    audio.src = src;
    try {
      await audio.play();
    } catch (err) {
      // pause() from a failure or an unmount also rejects play(); fail() ignores that.
      fail((err as { name?: string }).name === "NotAllowedError" ? "blocked" : "failed");
    }
  }

  /** "Start the recording" (or the reading time running out): the countdown, then the first play. */
  function startCountdown(byClick: boolean) {
    if (phaseRef.current.k !== "reading") return;
    if (byClick) void unlock();
    // The kept reading end stays: a reload before the first play starts the countdown again at once.
    setPhase({ k: "countdown", n: COUNTDOWN });
  }
  useEffect(() => {
    if (phase.k !== "countdown") return;
    const id = window.setTimeout(() => {
      if (phase.n > 1) return setPhase({ k: "countdown", n: phase.n - 1 });
      // Started by the reading time running out: first make sure the browser lets the sound play, so a blocked start
      // never costs a play.
      void unlock().then((ok) => (ok ? go(0) : setPhase({ k: "halted", index: 0, reason: "blocked" })));
    }, 1000);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);
  // The reading time runs out: the recording starts by itself (the browser allows it once the page had a click).
  useEffect(() => {
    if (phase.k === "reading" && readEnd !== null && now >= readEnd) startCountdown(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [now, readEnd, phase.k]);

  /** "Continue the recording": the failed play again while its URL is valid, else the clip's next play the server allows. */
  function goOn() {
    const p = phaseRef.current;
    if (p.k !== "halted") return;
    void unlock();
    const s = timelineRef.current.segments[p.index];
    if (p.reason !== "interrupted" && issued.current?.index === p.index && Date.now() - issued.current.at < SRC_REUSE_MS) {
      void play(p.index, true);
      return;
    }
    if (!s) return finish();
    const next = playIndex(timelineRef.current, s.clip, used.current[s.clip] + 1);
    go(next >= 0 ? next : nextClipPlay(timelineRef.current, p.index));
  }

  /** The test tone is playing: a second press waits for it to end. */
  const toning = useRef(false);
  function testSound() {
    if (toning.current) return;
    if (!playTestTone(volume)) return;
    toning.current = true;
    // The tone comes out of the speakers: the proctoring microphone must not take it for the student talking.
    voice(true);
    window.setTimeout(() => {
      toning.current = false;
      // Only while nothing of the recording plays: a play that started meanwhile keeps its own suppression.
      const k = phaseRef.current.k;
      if (k === "reading" || k === "countdown") voice(false);
    }, TEST_TONE_MS);
  }

  // Report the running recording upward; stop everything when the page goes.
  const running = phase.k === "countdown" || phase.k === "run";
  const ended = phase.k === "ended";
  /** For a move off the part (groups.ts `leaveListening`): a stop after a reload waits for a click, a failed or blocked play is broken. */
  const audio: PartAudio = ended ? "ended" : phase.k === "halted" ? (phase.reason === "interrupted" ? "stopped" : "broken") : "waiting";
  const report = useRef({ onActiveChange, onStatus, onShown, onPlaying });
  const engineRef = useRef(engine);
  // Before the reports below, so a report made in a layout effect calls the screen's newest callbacks.
  useLayoutEffect(() => {
    report.current = { onActiveChange, onStatus, onShown, onPlaying };
    engineRef.current = engine;
  });
  useEffect(() => {
    report.current.onActiveChange(running);
  }, [running]);
  useEffect(() => {
    report.current.onStatus({ audio });
  }, [audio]);
  useEffect(
    () => () => {
      report.current.onActiveChange(false);
      report.current.onPlaying([]);
      window.clearTimeout(watchdog.current);
      window.clearTimeout(pauseTimer.current);
      window.clearTimeout(voiceTimer.current);
      armed.current = null;
      audioRef.current?.pause();
      engineRef.current?.suppressVoice("listening", false);
    },
    [],
  );

  // ---------------------------------------------------------------- where the recording is
  const seg = phase.k === "run" ? timeline.segments[phase.index] : null;
  const index = phase.k === "run" || phase.k === "halted" ? phase.index : ended ? timeline.segments.length : -1;
  /** The clip the recording is at (heard, paused after, or stopped in), null before and after it. */
  const atClip = phase.k === "run" || phase.k === "halted" ? (timeline.segments[phase.index]?.clip ?? null) : null;
  const intoMs = seg ? (seg.kind === "play" ? heardMs : Math.max(0, now - pauseFrom.current)) : 0;
  const live = phase.k === "run" || phase.k === "halted";
  const followed = atClip !== null ? blockOfClip(atClip) : 0;
  const activePeek = peekShown(peek, atClip, live);
  /** The text whose questions are on screen (null: none, after the recording before a text is picked). */
  const shown: number | null = phase.k === "reading" || phase.k === "countdown" ? Math.min(readView, blocks.length - 1) : live ? (activePeek ?? followed) : endView;
  const shownBlock = shown !== null ? blocks[shown] : null;

  // The recording moved on to another text: say so (the screen has already moved with it).
  const lastClip = useRef<number | null>(atClip);
  useEffect(() => {
    const was = lastClip.current;
    lastClip.current = atClip;
    if (atClip !== null && was !== null && was !== atClip) setToast(t("switchNotice", { n: atClip + 1 }));
  }, [atClip, t]);

  // The questions on screen go to the item cards and the bottom strip; the ones whose recording sounds now get the
  // cards' sound mark (user 2026-12-15: "while it plays, show it on the buttons"). Reported before the paint, so the
  // cards never show a wrong edge or mark for a frame.
  const shownKey = shownBlock ? shownBlock.items.map((it) => it.sequence).join(",") : "";
  useLayoutEffect(() => {
    report.current.onShown(shownKey ? shownKey.split(",").map(Number) : []);
  }, [shownKey]);
  const sounding = soundingClip(phase.k, seg);
  const playingKey = sounding !== null ? (blocks[blockOfClip(sounding)]?.items.map((it) => it.sequence).join(",") ?? "") : "";
  useLayoutEffect(() => {
    report.current.onPlaying(playingKey ? playingKey.split(",").map(Number) : []);
  }, [playingKey]);
  // The same questions on the page: their boxes wear the red edge, the first one the "Läuft" chip (ListeningQuestion).
  const nowPlaying: ListeningNow = useMemo(() => {
    const sequences = playingKey ? playingKey.split(",").map(Number) : [];
    return { playing: new Set(sequences), chipAt: sequences[0] ?? null };
  }, [playingKey]);

  /**
   * What a card of the top bar asked to see (`at`, a selector inside the question list): brought into view once its
   * text is on screen. `top`: always to the top of the list (after the recording, where every text is listed); else
   * only when it is not in full view. Only the list scrolls, never the page. `wave`: what then waves for half a second
   * (the question's box, or the matching row; user 2026-12-15), once the list has stopped gliding, or once a text just
   * opened has slid in (`fresh`, the list's 350 ms entry). Every click is a new object, so a second click on the same
   * card waves again.
   */
  const [jump, setJump] = useState<{ at: string; top: boolean; wave: string | null; fresh?: boolean } | null>(null);
  useEffect(() => {
    const box = cardRef.current;
    const el = jump ? box?.querySelector<HTMLElement>(jump.at) : null;
    if (!jump || !box || !el) return;
    const a = box.getBoundingClientRect();
    const b = el.getBoundingClientRect();
    const glide = (jump.top || b.top < a.top || b.bottom > a.bottom) && Math.abs(b.top - a.top) >= 1;
    if (glide) box.scrollBy({ top: b.top - a.top, behavior: "smooth" });
    const target = jump.wave ? box.querySelector<HTMLElement>(jump.wave) : null;
    if (!target) return;
    // In view already: at once; else after the glide (or the text's slide-in), on the list's scrollend or its fallback.
    const stops = waveBoxes(target).map((b) => waveWhenSettled(b, box, glide || !!jump.fresh));
    return () => stops.forEach((stop) => stop());
  }, [jump]);
  const questionAt = (sequence: number) => `[data-focus-question="${sequence}"]`;

  /**
   * Opens a text (block index), as far as the phase allows, and brings `sequence` (a question of it) into view. While
   * the recording runs any text opens, the ones ahead too (`peekAt`): the audio is never touched.
   */
  function openBlock(bi: number, sequence?: number) {
    if (bi < 0 || bi >= blocks.length) return;
    const p = phaseRef.current;
    if (p.k === "ended") {
      setEndView(bi);
      // After the recording every text is on screen: its title to the top, or the later question of it asked for.
      const first = blocks[bi].items[0]?.sequence;
      setJump({
        at: sequence !== undefined && sequence !== first ? questionAt(sequence) : `[data-end-block="${bi}"]`,
        top: true,
        wave: sequence !== undefined ? questionAt(sequence) : null,
      });
      return;
    }
    if (p.k === "reading" || p.k === "countdown") setReadView(bi);
    else setPeek(peekAt(bi, followed, atClip));
    if (sequence !== undefined) setJump({ at: questionAt(sequence), top: false, wave: questionAt(sequence), fresh: bi !== shown });
  }
  useEffect(() => {
    handle.current = {
      open: (sequence) => openBlock(blocks.findIndex((b) => b.items.some((it) => it.sequence === sequence)), sequence),
      // A matching row of the question on screen (a part of one matching question has a card per row).
      showRow: (rowId) => {
        const row = `[data-match-row="${rowId.replace(/["\\]/g, "\\$&")}"]`;
        setJump({ at: row, top: false, wave: row });
      },
    };
  });

  // ---------------------------------------------------------------- page frame
  // The page never scrolls: the window's own scroll is off while this page shows.
  useEffect(() => {
    const html = document.documentElement;
    const before = html.style.overflow;
    html.style.overflow = "hidden";
    window.scrollTo({ top: 0 });
    return () => {
      html.style.overflow = before;
    };
  }, []);
  const [topBar, setTopBar] = useState(TOP_BAR_FALLBACK);
  useEffect(() => {
    const bar = document.querySelector<HTMLElement>(`[${TOP_BAR_ATTR}]`);
    if (!bar) return;
    const read = () => setTopBar(bar.getBoundingClientRect().height);
    read();
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(read);
    ro?.observe(bar);
    return () => ro?.disconnect();
  }, []);

  // The card scrolls only when its questions are taller than the room; then a hint says so.
  const cardRef = useRef<HTMLDivElement>(null);
  const [cardAtEnd, setCardAtEnd] = useState(true);
  // Another text on screen starts at its top; after the recording the one list stays where it is (a card scrolls it).
  useLayoutEffect(() => {
    const el = cardRef.current;
    if (el && !ended) el.scrollTop = 0;
  }, [shown, ended]);
  useEffect(() => {
    const el = cardRef.current;
    if (!el) return;
    const read = () => setCardAtEnd(el.scrollTop + el.clientHeight >= el.scrollHeight - 12);
    read();
    el.addEventListener("scroll", read, { passive: true });
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(read);
    ro?.observe(el);
    if (el.firstElementChild) ro?.observe(el.firstElementChild);
    return () => {
      el.removeEventListener("scroll", read);
      ro?.disconnect();
    };
  });

  // ---------------------------------------------------------------- what the screen says
  const total = clipBlocks.length;
  const nameOf = (bi: number) => {
    const c = clipOfBlock(bi);
    return c >= 0 ? t("textHeading", { n: c + 1 }) : t("otherQuestions");
  };
  /** A text's title: what the recording is (German, from the clip's title, "Durchsage im Supermarkt"), else "Text 2". */
  const titleOf = (bi: number): { text: string; de: boolean } => {
    const clip = blocks[bi]?.clip;
    const kind = clip ? clipKind(clip.title) : null;
    return kind ? { text: kind, de: true } : { text: nameOf(bi), de: false };
  };
  const numbersOf = (bi: number) => blocks[bi].items.map((it) => numberOf(it.sequence));
  const aboutLine = (bi: number) => {
    const ns = numbersOf(bi);
    return t("aboutQuestions", { count: ns.length, list: ns.join(", ") });
  };

  let title: string;
  /** What the live region says when the visible title counts seconds (null: the title itself). */
  let announce: string | null = null;
  let sub: ReactNode;
  if (phase.k === "reading" || phase.k === "countdown") {
    const c = shown !== null ? clipOfBlock(shown) : -1;
    title = c >= 0 ? t("readTitle", { n: c + 1, total }) : t("readTitleOther");
    // In the reading time the seconds left stand under the start button ("Or it starts by itself in 0:46").
    sub = phase.k === "countdown" ? t("countdown", { n: phase.n }) : null;
  } else if (phase.k === "run" && seg?.kind === "play") {
    const max = initial[seg.clip]?.maxPlays ?? 1;
    title = max > 1 ? t("hearing", { n: seg.clip + 1, total, pass: String(Math.min(seg.pass, 3)) }) : t("hearingOnce", { n: seg.clip + 1, total });
    // The text's own name is the heading over the questions: the line under says only which questions it answers.
    sub = phase.loading ? t("loading") : aboutLine(blockOfClip(seg.clip));
  } else if (phase.k === "run" && seg?.kind === "pause") {
    const last = seg.clip === total - 1;
    const left = Math.max(0, seg.durationMs - intoMs);
    // What comes next and when, counted down in the title ("Pause · Text 2 starts in 0:08"); the live region keeps the
    // words without the seconds, so a screen reader is not told every second.
    if (!seg.after) {
      title = t("pauseAgainIn", { n: seg.clip + 1, time: countdownClock(left) });
      announce = t("pauseAgain", { n: seg.clip + 1 });
      sub = t("pauseAuto");
    } else if (last) {
      title = t("pauseLast");
      sub = t("pauseSub", { s: Math.ceil(left / 1000) });
    } else {
      title = t("pauseNextIn", { n: seg.clip + 2, time: countdownClock(left) });
      announce = t("pauseNext", { n: seg.clip + 2 });
      sub = t("pauseAuto");
    }
  } else if (phase.k === "halted") {
    title = t("interruptedTitle");
    sub = phase.reason === "interrupted" ? t("interruptedSub", { n: (atClip ?? 0) + 1 }) : phase.reason === "blocked" ? t("blocked") : t("failed");
  } else {
    title = t("ended");
    sub = t("endedSub");
  }

  const scale = textSize / TEXT_SIZES[0];
  const instruction = shownBlock ? lineInstruction(shownBlock) : null;
  const height = fillHeight(topBar);

  // The clip the player card speaks of: the one heard (or stopped in), in the reading time the text on screen.
  const cardClip = atClip ?? (shown !== null && clipOfBlock(shown) >= 0 ? clipOfBlock(shown) : 0);
  const playsLeft = initial[cardClip] ? Math.max(0, initial[cardClip].maxPlays - used.current[cardClip]) : 0;
  const playing = phase.k === "run" && seg?.kind === "play" && !phase.loading;

  // What the card shows in this phase (listening-player-look.ts): the sound check before anything plays, the start
  // button on every text of the reading time, no wave and no volume once the recording has ended.
  const controls = playerControls(phase.k);
  const lowVolume = controls.volume && isLowVolume(volume);

  // Progress (user 2026-12-14: "while I listen nothing moves"): the play heard fills the wave and its clock, the head
  // of the whole recording fills the track of the texts. Read from the existing state only; nothing here steers audio.
  const atSeg = phase.k === "run" || phase.k === "halted" ? (timeline.segments[phase.index] ?? null) : null;
  const atLength = atSeg ? durations[atSeg.clip] : null;
  // In a pause the play before it is over: the wave stays full until the next play starts at 0.
  const atHeard = atSeg?.kind === "pause" ? (atLength ?? 0) : heardMs;
  const waveLit = controls.progress && atSeg ? litBars(atSeg.kind === "pause" ? 1 : playFraction(atHeard, atLength), WAVE_HEIGHTS.length) : 0;
  const clipTime = controls.progress && atSeg ? clipClock(atHeard, atLength) : null;
  const head = atSeg ? trackAt(timeline, index, phase.k === "run" ? intoMs : heardMs) : 0;
  const trackParts = controls.progress ? recordingTrack(timeline, head, atClip) : [];
  // The whole part as one track (user 2026-12-15): every text with its repeats and pauses, from the reading time on
  // ("Total 0:00 / 6:30"), once every text's length is known.
  const totalTime = controls.wave ? totalClock(head, timeline.totalMs, initial.map((c, i) => ({ maxPlays: c.maxPlays, durationMs: durations[i] }))) : null;

  // The card's one button: start (on any text of the reading time, as the time running out would) or go on after a stop.
  let action: ReactNode = null;
  if (controls.start) {
    action = (
      <button type="button" onClick={() => startCountdown(true)} className={cn(EX_GO, "w-full")} data-role="start-recording">
        <Play aria-hidden className="size-4 fill-current rtl:-scale-x-100" strokeWidth={2.25} />
        {t("start")}
      </button>
    );
  } else if (controls.goOn) {
    action = (
      <button type="button" onClick={goOn} className={cn(EX_GO, "w-full")}>
        <Play aria-hidden className="size-4 fill-current rtl:-scale-x-100" strokeWidth={2.25} />
        {t("goOn")}
      </button>
    );
  }
  const autoStart = controls.start ? (
    <p className="tnum text-center text-[14px] leading-snug text-[#d5d9dc]" data-role="auto-start">
      {t("startAuto", { time: fmt(readEnd === null ? readingMs(questions) : Math.max(0, readEnd - now)) })}
    </p>
  ) : null;

  // "Test sound": a short tone through Web Audio at the player's volume; never the exam audio, never a counted play.
  const soundCheck = controls.soundCheck ? (
    <div className="flex flex-col gap-1.5 border-b border-white/15 pb-3 [@media(max-height:760px)]:pb-2.5" data-role="sound-check">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
        <p className="inline-flex items-center gap-2 font-exam-head text-[15px] font-semibold">
          <Volume2 aria-hidden className="size-[18px] flex-none rtl:-scale-x-100" strokeWidth={2.25} />
          {m("soundTitle")}
        </p>
        <button
          type="button"
          onClick={testSound}
          className="inline-flex h-8 items-center justify-center rounded-full border-[1.5px] border-white/75 px-3.5 font-exam-head text-[14px] font-semibold whitespace-nowrap text-white hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ex-yellow"
          data-role="test-sound"
        >
          {m("testSound")}
        </button>
      </div>
      <p className="text-[13px] leading-snug text-[#d5d9dc]">{m("soundHint")}</p>
    </div>
  ) : null;

  // The recording as a plain dark card (prototype `#player`): the sound check before anything plays, one line saying
  // where the recording is, the one yellow button when there is something to press, a grey wave, the plays left and the
  // volume (with a calm note when it is low). After the end only the line and "No plays left" stay.
  const player = (
    <section aria-label={m("playerLabel")} className="flex flex-none flex-col gap-2 rounded-[28px] rounded-ee-none bg-ex-ink px-6 py-5 text-white max-lg:rounded-[20px] max-lg:px-4 max-lg:py-3 [@media(max-height:760px)]:py-4" data-role="player-card">
      {soundCheck}
      {/* Only the line is announced; the soft one under it counts seconds. */}
      <div className="min-w-0" data-role="now">
        {announce !== null ? (
          <>
            <p role="status" aria-live="polite" className="sr-only">
              {announce}
            </p>
            <p aria-hidden className="tnum font-exam-head text-[16px] font-semibold leading-snug" data-role="title-countdown">
              {title}
            </p>
          </>
        ) : (
          <p role="status" aria-live="polite" className="font-exam-head text-[16px] font-semibold leading-snug">
            {title}
          </p>
        )}
        {sub ? <p className="tnum text-[15px] leading-snug text-[#d5d9dc]">{sub}</p> : null}
      </div>
      {action ? (
        <div className="flex flex-col gap-1">
          {action}
          {autoStart}
        </div>
      ) : null}
      {controls.wave ? (
        // The wave is the play heard: yellow up to the playhead, grey after it (all grey before anything plays).
        <div aria-hidden className="my-1.5 flex h-11 items-center gap-1 max-lg:h-7 [@media(max-height:760px)]:my-1 [@media(max-height:760px)]:h-8" data-role="wave" data-lit={waveLit}>
          {WAVE_HEIGHTS.map((h, i) => {
            const lit = i < waveLit;
            return (
              <i
                key={i}
                className={cn("flex-1 rounded-[4px]", lit ? "bg-ex-yellow" : "bg-[#5a6570]", playing && lit && "motion-safe:animate-pulse")}
                style={{ height: `${h}%`, animationDelay: playing && lit ? `${(i % 6) * 120}ms` : undefined }}
              />
            );
          })}
        </div>
      ) : null}
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-[15px] text-[#d5d9dc]">
        {clipTime ? (
          <span className="tnum font-semibold text-white" data-role="clip-clock">
            {clipTime}
          </span>
        ) : null}
        <p className="tnum" data-role="plays-left">
          {playsLeft > 0 && !ended ? ex("playsLeft", { n: playsLeft }) : ex("noPlaysLeft")}
        </p>
      </div>
      {totalTime ? (
        // The part's whole length heard so far, over the track of its texts.
        <p className="flex items-baseline justify-between gap-3 text-[15px] text-[#d5d9dc]" data-role="total-clock">
          <span>{t("totalLabel")}</span>
          <span className="tnum font-semibold text-white" data-role="total-time">
            {totalTime}
          </span>
        </p>
      ) : null}
      {trackParts.length > 1 ? (
        // The whole recording: one segment per text (as wide as its plays), the pause after a text as the thin gap,
        // finished texts full yellow, the current one filling with a small white playhead. Its number under it is bold.
        <div aria-hidden className="mt-0.5 flex gap-1.5" data-role="text-track">
          {trackParts.map((p) => (
            <div key={p.clip} className="flex min-w-[14px] flex-col items-center gap-1" style={{ flexGrow: p.weight, flexBasis: 0 }} data-track-text={p.clip + 1}>
              <div className="relative h-1.5 w-full rounded-full bg-[#4a5560]">
                <div className="absolute inset-y-0 start-0 rounded-full bg-ex-yellow motion-safe:transition-[width] motion-safe:duration-300 motion-safe:ease-linear" style={{ width: `${p.fill * 100}%` }} data-role="track-fill" />
                {p.current ? (
                  <span
                    className="absolute top-1/2 size-2.5 -translate-y-1/2 rounded-full bg-white ring-2 ring-ex-ink"
                    style={{ insetInlineStart: `calc(${p.fill * 100}% - 5px)` }}
                    data-role="track-head"
                  />
                ) : null}
              </div>
              <span className={cn("tnum text-[12px] leading-none", p.current ? "font-bold text-white underline decoration-2 underline-offset-2" : p.fill >= 1 ? "text-[#d5d9dc]" : "text-[#8a949d]")}>
                {p.clip + 1}
              </span>
            </div>
          ))}
        </div>
      ) : null}
      {controls.volume ? (
        <div className="flex flex-col items-start gap-1.5">
          <label className="inline-flex items-center gap-2 text-[15px]">
            {m("volume")}
            <input type="range" min={0} max={1} step={0.1} value={volume} onChange={(e) => setVolume(Number(e.target.value))} className="w-[130px] accent-ex-yellow" data-role="volume" />
          </label>
          {/* Only the slider can be read: the computer's own volume is out of the browser's reach. */}
          {lowVolume ? (
            <p role="status" className="rounded-[10px] border border-ex-empty-line bg-ex-empty px-2.5 py-1 text-[14px] font-semibold text-ex-ink" data-role="volume-low">
              {m("volumeLow")}
            </p>
          ) : null}
        </div>
      ) : null}
    </section>
  );

  // In the reading time: back to the text before, on to the next text's questions.
  let pager: ReactNode = null;
  if (phase.k === "reading" || phase.k === "countdown") {
    const at = shown ?? 0;
    const last = at >= blocks.length - 1;
    pager =
      at > 0 || !last ? (
        <div className="flex flex-none items-center justify-between gap-3" data-role="read-pager">
          {at > 0 ? (
            <button type="button" onClick={() => openBlock(at - 1)} className={EX_SEC}>
              <ArrowLeft aria-hidden className="size-4 rtl:-scale-x-100" strokeWidth={2.5} />
              {nameOf(at - 1)}
            </button>
          ) : (
            <span />
          )}
          {!last ? (
            <button type="button" onClick={() => openBlock(at + 1)} className={EX_SEC} data-role="next-questions">
              {t("nextQuestions", { name: nameOf(at + 1) })}
              <ArrowRight aria-hidden className="size-4 rtl:-scale-x-100" strokeWidth={2.5} />
            </button>
          ) : null}
        </div>
      ) : null;
  } else if (live && shown !== null && blocks.length > 1) {
    // While it plays: the text before and the next one's questions, to read ahead (owner 2026-12-15), both outlined; the
    // answers of any text stay editable and the peek line over it leads back to the text heard. Never the audio.
    const last = shown >= blocks.length - 1;
    pager = (
      <div className="flex flex-none items-center justify-between gap-3" data-role="read-pager">
        {shown > 0 ? (
          <button type="button" onClick={() => openBlock(shown - 1)} className={EX_SEC} data-role="earlier-text">
            <ArrowLeft aria-hidden className="size-4 rtl:-scale-x-100" strokeWidth={2.5} />
            {nameOf(shown - 1)}
          </button>
        ) : (
          <span />
        )}
        {!last ? (
          <button type="button" onClick={() => openBlock(shown + 1)} className={EX_SEC} data-role="read-ahead">
            {t("readAhead")}
            <ArrowRight aria-hidden className="size-4 rtl:-scale-x-100" strokeWidth={2.5} />
          </button>
        ) : null}
      </div>
    );
  }

  // While the recording runs, the student has opened an earlier text: say which one plays, and the way back.
  const peekBar =
    activePeek !== null && atClip !== null ? (
      <div className={cn("flex flex-none flex-wrap items-center justify-between gap-2 text-[15px] font-semibold", EX_WARN, "py-2")} data-role="peek-bar">
        <span>{t("peekNote", { name: nameOf(activePeek), n: atClip + 1 })}</span>
        <button type="button" onClick={() => setPeek(null)} className={cn(EX_SEC, "h-9 px-3.5 text-[14px]")}>
          {t("peekBack", { n: atClip + 1 })}
          <ArrowRight aria-hidden className="size-3.5 rtl:-scale-x-100" strokeWidth={2.75} />
        </button>
      </div>
    ) : null;

  // The questions of the text on screen, each its own box: yellow while open, blue once answered (never right or wrong).
  const listed = shownBlock ? (ended ? blocks : [shownBlock]) : [];
  /** Every question on screen is a one-answer choice: "Choose one option" is said once in the header (pick-note.ts). */
  const pickOnce = onePickNote(listed.flatMap((b) => b.items));
  // The instruction already says how to pick: no second line (the questions still leave theirs out).
  const pickLine = pickOnce && !instructionSaysPick(instructionLine(instruction).short);
  const card = shownBlock ? (
    <ListeningNowContext.Provider value={nowPlaying}>
    <PickNoteAbove.Provider value={pickOnce}>
    <div className="relative flex min-h-0 flex-[0_1_auto] flex-col">
      <div
        ref={cardRef}
        key={ended ? "ended" : shown}
        className="reading-scroll -m-[3px] min-h-0 overflow-y-auto p-[3px] motion-safe:animate-[reading-text-in_.35s_ease]"
        data-role="question-card"
        data-block={shown ?? undefined}
      >
        {/* pt-2.5: room over the first box for the "Läuft" chip on its top edge, so the list never moves when it shows. */}
        <div className="flex flex-col gap-2 pt-2.5" style={scale !== 1 ? ({ zoom: scale } as CSSProperties) : undefined}>
          {(ended ? blocks.map((b, bi) => [b, bi] as const) : [[shownBlock, shown ?? 0] as const]).map(([b, bi]) => (
            // After the recording every text is listed with its questions, each under its own title, so nothing hides behind a tab.
            <div key={b.items[0].sequence} className={cn("flex flex-col gap-2", ended && bi > 0 && "mt-3")} data-end-block={ended ? bi : undefined}>
              {ended ? (
                <h2 lang={titleOf(bi).de ? "de" : undefined} className="font-exam-head text-[1.32em] font-semibold leading-tight" data-role="end-block-name">
                  {titleOf(bi).text}
                </h2>
              ) : null}
              {b.clip?.images?.length ? <StimulusImages sequence={b.items[0].sequence} images={b.clip.images} className="mb-1" /> : null}
              {b.items.map((it, i) => (
                <div key={it.sequence} data-focus-question={it.sequence} data-answered={isDone(it.sequence) ? "" : undefined}>
                  {renderQuestion(it, i > 0 ? b.items[i - 1] : null)}
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
      <div
        aria-hidden
        className={cn(
          "pointer-events-none absolute inset-x-0 bottom-0 flex h-16 items-end justify-center bg-gradient-to-b from-transparent to-ex-bg pb-2 transition-opacity duration-200",
          cardAtEnd && "opacity-0",
        )}
        data-role="card-scroll-hint"
      >
        <span className="inline-flex items-center gap-2 rounded-full border-[1.5px] border-ex-ink bg-white px-3.5 py-1 text-[14px] font-semibold text-ex-ink shadow-[0_1px_3px_#1d23291f]">
          <ArrowDown className="size-4 motion-safe:animate-bounce" strokeWidth={2.75} />
          {ex("scrollAnswers")}
        </span>
      </div>
    </div>
    </PickNoteAbove.Provider>
    </ListeningNowContext.Provider>
  ) : null;

  // The text on screen (prototype: one h2, the recording's title), and the set's instruction as one soft line under it.
  // After the recording all texts are listed, each under its own title: no single title on top.
  const header =
    shown !== null && (!ended || instruction) ? (
      <div className="flex-none" data-role="part-header">
        {/* After the recording each text has its own title in the list; the instruction still says what to do. */}
        {!ended ? <h2 lang={titleOf(shown).de ? "de" : undefined} className="font-exam-head text-[1.32em] font-semibold leading-tight" data-role="focus-heading">
          {titleOf(shown).text}
        </h2> : null}
        {/* The part's one line as on every question screen: its pill, the task, and a "?" for the full wording (PartLine). */}
        {instruction ? <PartLine key={instruction} label={shownBlock?.items[0]?.part?.label ?? null} instruction={instruction} className="mt-1" dataRole="set-line" /> : null}
        {pickLine ? (
          <p className="mt-1 font-exam-head text-[16px] font-semibold text-ex-ink" data-role="pick-note">
            {ex("pickOne")}
          </p>
        ) : null}
      </div>
    ) : null;

  return (
    <div data-role="listening-part" className="flex min-h-[360px] flex-col bg-ex-bg font-exam-body text-ex-ink" style={{ height }}>
      <div className="relative min-h-0 flex-1 overflow-hidden">
        {/*
         * A fixed start column with the player and the notes (user 2026-12-15: the player on the left), the questions
         * beside it. On a very wide screen the two columns stay together in the middle instead of stretching the rows.
         */}
        <div
          className={cn(
            "mx-auto flex h-full w-full max-w-[1760px] flex-col gap-3 px-4 py-3 sm:px-6 lg:grid lg:grid-cols-[290px_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)] lg:gap-5 lg:py-4 min-[1241px]:grid-cols-[370px_minmax(0,1fr)] min-[1241px]:gap-6 min-[1600px]:px-8",
            "[@media(max-height:760px)]:lg:py-3",
          )}
        >
          {/* The player and the notes: the start side on a computer, on top below lg (the notes only on a computer). */}
          <div className="flex min-h-0 flex-none flex-col gap-3" data-role="player-column">
            {player}
            <ScratchPad
              token={token}
              sectionPosition={sectionPosition}
              padKey={`group-${blocks[0]?.items[0]?.sequence ?? 0}`}
              plain
              className="min-h-0 flex-1 max-lg:hidden"
            />
          </div>
          {/* The questions of the text heard: the end side on a computer, under the player below lg. */}
          <div className={cn("flex min-h-0 flex-1 flex-col gap-3", "[@media(max-height:760px)]:gap-2")} data-role="focus-column">
            {header}
            {peekBar}
            {card}
            {pager}
          </div>
        </div>
        <div
          role="status"
          className={cn(
            "pointer-events-none absolute start-1/2 top-3 z-20 max-w-[90%] -translate-x-1/2 rounded-full bg-ex-ink px-4 py-2 text-center text-[15px] font-semibold text-white shadow-[0_6px_18px_#1d232940] transition-opacity duration-200 rtl:translate-x-1/2",
            toast ? "opacity-100" : "opacity-0",
          )}
          data-role="focus-notice"
        >
          {toast}
        </div>
      </div>
      <audio
        ref={audioRef}
        preload="auto"
        onLoadedMetadata={(e) => {
          const a = e.currentTarget;
          if (!armed.current || a.src !== armed.current) return;
          const p = phaseRef.current;
          const s = p.k === "run" ? timelineRef.current.segments[p.index] : null;
          if (s && Number.isFinite(a.duration) && a.duration > 0) {
            const ms = Math.round(a.duration * 1000);
            setDurations((d) => (d[s.clip] === ms ? d : d.map((x, i) => (i === s.clip ? ms : x))));
          }
          // A retry after a failure starts at 0; put it back where it stopped.
          if (resumeAt.current > 0) a.currentTime = resumeAt.current;
        }}
        onPlaying={(e) => {
          if (!armed.current || e.currentTarget.src !== armed.current) return;
          if (phaseRef.current.k !== "run") return;
          started.current = true;
          disarm();
          setPhase({ ...(phaseRef.current as Extract<Phase, { k: "run" }>), loading: false });
        }}
        onTimeUpdate={(e) => {
          const a = e.currentTarget;
          if (!armed.current || a.src !== armed.current || phaseRef.current.k !== "run") return;
          // Only audio actually moving on clears a stall.
          if (!a.paused && a.currentTime > position.current) disarm();
          position.current = a.currentTime;
          setHeardMs(a.currentTime * 1000);
        }}
        onWaiting={(e) => {
          if (armed.current && e.currentTarget.src === armed.current && phaseRef.current.k === "run") arm();
        }}
        onStalled={(e) => {
          if (armed.current && e.currentTarget.src === armed.current && phaseRef.current.k === "run") arm();
        }}
        onError={(e) => {
          if (armed.current && e.currentTarget.src === armed.current) fail("failed");
        }}
        onEnded={(e) => {
          if (!armed.current || e.currentTarget.src !== armed.current) return;
          const p = phaseRef.current;
          if (p.k !== "run") return;
          disarm();
          armed.current = null;
          issued.current = null;
          resumeAt.current = 0;
          voice(false);
          go(p.index + 1);
        }}
      />
    </div>
  );
}
