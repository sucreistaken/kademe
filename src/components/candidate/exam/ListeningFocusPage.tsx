"use client";

import { fillHeight } from "./split-layout";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react";
import { ArrowDown, ArrowLeft, ArrowRight, Check, Play } from "lucide-react";
import { useT } from "@/i18n/candidate-client";
import type { ProctorEngine } from "@/lib/client/proctor/engine";
import { apiSend } from "@/lib/client/api";
import { cn } from "@/lib/cn";
import type { CandidateItem, CandidatePart, CandidateStimulus } from "@/lib/exam/safe";
import { Instruction } from "./item-parts";
import { EX_DONE, EX_EMPTY, EX_GO, EX_SEC, EX_WARN, WAVE_HEIGHTS } from "./media-look";
import { ScratchPad } from "./notes/ScratchPad";
import { sessionStore } from "./pending-answer";
import { TEXT_SIZES, type TextSize } from "./question-pages";
import { StimulusImages } from "./StimulusImages";
import {
  buildTimeline,
  canOpenClip,
  clipFill,
  clipKind,
  clipStates,
  nextClipPlay,
  playIndex,
  readingMs,
  resumePoint,
  trackAt,
  type Timeline,
} from "./listening-sequence";
import { EXAM_TOP_BAR_FALLBACK } from "./exam-look";

/*
 * A Teil listening part page in focus mode (mockup approved by the user 2026-12-11). The recording of the whole part
 * plays as one flow, and the screen only ever shows the questions of the text being heard ("Text 2 of 5 · first
 * time"), under a slim strip of all the texts of the part. When the recording moves on to the next text, the screen
 * moves to its questions by itself: the student never has to find which question belongs to which recording.
 *
 *  - Reading time first (readingMs: 10 s per question, 30 to 90 s): the questions text by text in the same place,
 *    "Next questions: Text 2", and on the last text "Start the recording". The recording starts by itself when the
 *    time is over.
 *  - While it plays: no pause, no seek, no choice of clip. An earlier text can be opened from the strip (its answers
 *    stay editable); a text still ahead cannot. The screen goes back to the text heard when the next one starts.
 *  - After it: one list of the texts with what is still open; a row opens that text's questions.
 *  - Short windows (a 1366x650 laptop, max-height 760px) get tighter spacing so the question card keeps its room.
 *  - The page itself never scrolls (as the reading part page): only the question card does, with a "More below" hint,
 *    when it is taller than the window.
 *  - Look (prototype 2026-12-14, `#main.lis`): the main column names the text and the part's instruction, then each
 *    question as one compact white row (ListeningQuestion: the statement, a small state mark, the options yellow while
 *    open and the picked one blue). A fixed end column (290px, 370px from 1241px) holds a compact dark player card
 *    (what the recording does, the texts by number, the one yellow button, a wave lit as the text is heard, the plays
 *    left, the volume) and the notes pad filling the rest. The next text's questions in the reading time are an
 *    outlined button: the one yellow Next is the bottom bar's. Below lg the player is on top and the notes are left out.
 *
 * The audio is a playlist over the clips' own audio behind one <audio> element (listening-sequence.ts): each clip
 * `maxPlays` times, 5 s between two plays, 8 s after the clip. The server counts every play (`/exam/listening-audio`,
 * shared recordings and the limit included); a reload goes on at the current clip's next play and never beyond its
 * plays.
 */

type ListeningStimulus = Extract<CandidateStimulus, { kind: "LISTENING" }>;

/** One recording of the part (or questions under none) with the questions asked about it, in page order. */
export type PartBlock = { items: CandidateItem[]; clip: ListeningStimulus | null };

/** What the screen can ask of the page: open the text a question belongs to (a cell of the bottom strip). */
export type ListeningFocusHandle = { open: (sequence: number) => void };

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
  part,
  lineInstruction,
  blocks,
  engine,
  onActiveChange,
  onStatus,
  onShown,
  handle,
  textSize,
  numberOf,
  isDone,
  renderQuestion,
  storageKey,
}: {
  token: string;
  sectionPosition: number;
  /** The part, for the instruction line ("Hören 1"). */
  part: CandidatePart | undefined;
  /** The set instruction said in the line over the page for the text on screen (null: none). */
  lineInstruction: (block: PartBlock) => string | null;
  blocks: PartBlock[];
  engine: ProctorEngine | null;
  /** True while the recording runs (countdown, plays and pauses), so the screen asks before leaving it. */
  onActiveChange: (active: boolean) => void;
  /** Whether the recording of the part has ended (the bottom bar's Next is ringed then). */
  onStatus: (s: { ended: boolean }) => void;
  /** The questions on screen, for the bottom strip. */
  onShown: (sequences: number[]) => void;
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
  /** An earlier text the student opened while the recording runs; it holds while `clip` is the clip heard. */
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

  // Report the running recording upward; stop everything when the page goes.
  const running = phase.k === "countdown" || phase.k === "run";
  const ended = phase.k === "ended";
  const report = useRef({ onActiveChange, onStatus, onShown });
  const engineRef = useRef(engine);
  useEffect(() => {
    report.current = { onActiveChange, onStatus, onShown };
    engineRef.current = engine;
  });
  useEffect(() => {
    report.current.onActiveChange(running);
  }, [running]);
  useEffect(() => {
    report.current.onStatus({ ended });
  }, [ended]);
  useEffect(
    () => () => {
      report.current.onActiveChange(false);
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
  const states = clipStates(timeline, index);
  /** The clip the recording is at (heard, paused after, or stopped in), null before and after it. */
  const atClip = phase.k === "run" || phase.k === "halted" ? (timeline.segments[phase.index]?.clip ?? null) : null;
  const intoMs = seg ? (seg.kind === "play" ? heardMs : Math.max(0, now - pauseFrom.current)) : 0;
  const head = ended ? timeline.totalMs : phase.k === "run" || phase.k === "halted" ? trackAt(timeline, index, phase.k === "run" ? intoMs : 0) : 0;
  const fill = clipFill(timeline, head);
  const blockState = (bi: number) => {
    const c = clipOfBlock(bi);
    return c >= 0 ? states[c] : "none";
  };
  const live = phase.k === "run" || phase.k === "halted";
  const followed = atClip !== null ? blockOfClip(atClip) : 0;
  const activePeek = live && peek && peek.clip === atClip ? peek.block : null;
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

  // The questions on screen go to the bottom strip.
  const shownKey = shownBlock ? shownBlock.items.map((it) => it.sequence).join(",") : "";
  useEffect(() => {
    report.current.onShown(shownKey ? shownKey.split(",").map(Number) : []);
  }, [shownKey]);

  /** Opens a text (block index), as far as the phase allows. */
  function openBlock(bi: number) {
    if (bi < 0 || bi >= blocks.length) return;
    const p = phaseRef.current;
    if (p.k === "reading" || p.k === "countdown") return setReadView(bi);
    if (p.k === "ended") return setEndView(bi);
    const c = clipOfBlock(bi);
    const state = c >= 0 ? states[c] : "none";
    if (!canOpenClip(state, true)) {
      setToast(t("aheadNotice", { n: c + 1 }));
      return;
    }
    setPeek(atClip === null || bi === followed ? null : { block: bi, clip: atClip });
  }
  useEffect(() => {
    handle.current = {
      open: (sequence) => openBlock(blocks.findIndex((b) => b.items.some((it) => it.sequence === sequence))),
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
  useLayoutEffect(() => {
    const el = cardRef.current;
    if (el) el.scrollTop = 0;
  }, [shown]);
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
  const numbersOf = (bi: number) => blocks[bi].items.map((it) => numberOf(it.sequence));
  const aboutLine = (bi: number) => {
    const ns = numbersOf(bi);
    return t("aboutQuestions", { count: ns.length, list: ns.join(", ") });
  };

  let title: string;
  let sub: ReactNode;
  if (phase.k === "reading" || phase.k === "countdown") {
    const c = shown !== null ? clipOfBlock(shown) : -1;
    title = c >= 0 ? t("readTitle", { n: c + 1, total }) : t("readTitleOther");
    sub = phase.k === "countdown" ? t("countdown", { n: phase.n }) : t("readSub", { time: fmt(readEnd === null ? readingMs(questions) : Math.max(0, readEnd - now)) });
  } else if (phase.k === "run" && seg?.kind === "play") {
    const max = initial[seg.clip]?.maxPlays ?? 1;
    title = max > 1 ? t("hearing", { n: seg.clip + 1, total, pass: String(Math.min(seg.pass, 3)) }) : t("hearingOnce", { n: seg.clip + 1, total });
    const kind = clipBlocks[seg.clip]?.clip ? clipKind(clipBlocks[seg.clip].clip!.title) : null;
    sub = phase.loading ? t("loading") : kind ? <span lang="de">{kind}</span> : aboutLine(blockOfClip(seg.clip));
  } else if (phase.k === "run" && seg?.kind === "pause") {
    const last = seg.clip === total - 1;
    title = !seg.after ? t("pauseAgain", { n: seg.clip + 1 }) : last ? t("pauseLast") : t("pauseNext", { n: seg.clip + 2 });
    sub = t("pauseSub", { s: Math.max(0, Math.ceil((seg.durationMs - intoMs) / 1000)) });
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
  const lit = ended ? 1 : atClip !== null ? (fill[atClip] ?? 0) : 0;
  const playing = phase.k === "run" && seg?.kind === "play" && !phase.loading;

  // The strip of texts: one bar per text, filled as the recording goes through it; a label opens the text when it may.
  const strip = (
    <nav aria-label={t("stripLabel")} className="flex-none" data-role="text-strip">
      <div className="flex gap-1.5" aria-hidden>
        {blocks.map((b, bi) => {
          const c = clipOfBlock(bi);
          const f = c >= 0 ? fill[c] : ended ? 1 : 0;
          return (
            <div key={b.items[0].sequence} className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-[#3a444d]">
              <div className="absolute inset-y-0 start-0 rounded-full bg-ex-yellow" style={{ width: `${f * 100}%` }} />
            </div>
          );
        })}
      </div>
      <div className="mt-1 flex gap-1.5">
        {blocks.map((b, bi) => {
          const here = bi === shown;
          const playingHere = live && bi === followed;
          const allowed = canOpenClip(blockState(bi), live);
          const done = blockDone(bi) === b.items.length;
          return (
            <button
              key={b.items[0].sequence}
              type="button"
              aria-current={here ? "true" : undefined}
              aria-disabled={allowed ? undefined : true}
              onClick={() => openBlock(bi)}
              data-strip-text={bi}
              aria-label={nameOf(bi)}
              title={nameOf(bi)}
              className={cn(
                "min-w-0 flex-1 truncate rounded-[6px] py-0.5 text-center text-[13px] font-semibold focus-visible:outline-2 focus-visible:outline-ex-yellow",
                here ? "text-white underline decoration-2 underline-offset-4" : allowed ? "text-[#d5d9dc] hover:text-white" : "cursor-default text-[#7f8a94]",
              )}
            >
              {playingHere && !here ? <span aria-hidden className="me-1 inline-block size-1.5 rounded-full bg-ex-yellow align-middle" /> : null}
              {/* The item card row names the questions; the strip only numbers the texts. */}
              {clipOfBlock(bi) >= 0 ? clipOfBlock(bi) + 1 : "+"}
              {done && !live ? <Check aria-hidden className="ms-0.5 inline size-3 align-[-1px] text-ex-done-line" strokeWidth={3} /> : null}
            </button>
          );
        })}
      </div>
    </nav>
  );

  // The player card's one button: start (on the last text of the reading time) or go on after a stop.
  let action: ReactNode = null;
  if (phase.k === "reading" && (shown ?? 0) >= blocks.length - 1) {
    action = (
      <button type="button" onClick={() => startCountdown(true)} className={EX_GO} data-role="start-recording">
        <Play aria-hidden className="size-4 fill-current rtl:-scale-x-100" strokeWidth={2.25} />
        {t("start")}
      </button>
    );
  } else if (phase.k === "halted") {
    action = (
      <button type="button" onClick={goOn} className={EX_GO}>
        <Play aria-hidden className="size-4 fill-current rtl:-scale-x-100" strokeWidth={2.25} />
        {t("goOn")}
      </button>
    );
  }

  // The recording as a dark card: what it is doing, the texts, the one button, the wave, the plays left, the volume.
  const player = (
    <section aria-label={m("playerLabel")} className="flex flex-none flex-col gap-2.5 rounded-[28px] rounded-ee-none bg-ex-ink px-5 py-4 text-white max-lg:rounded-[20px] max-lg:px-4 max-lg:py-3" data-role="player-card">
      {/* Only the title is announced; the line under it counts seconds. */}
      <div className="min-w-0" data-role="now">
        <p role="status" aria-live="polite" className="font-exam-head text-[19px] font-semibold leading-tight max-lg:text-[18px]">
          {title}
        </p>
        <p className="tnum mt-1 text-[15px] leading-snug text-[#d5d9dc]">{sub}</p>
      </div>
      {strip}
      {action ? <div className="flex [&>button]:w-full">{action}</div> : null}
      <div aria-hidden className="flex h-9 items-center gap-[3px] max-lg:h-7 [@media(max-height:760px)]:h-7" data-role="wave">
        {WAVE_HEIGHTS.map((h, i) => (
          <i
            key={i}
            className={cn("flex-1 rounded-[4px]", i < Math.round(lit * WAVE_HEIGHTS.length) ? "bg-ex-yellow" : "bg-[#5a6570]", playing && "motion-safe:animate-pulse")}
            style={{ height: `${h}%`, animationDelay: playing ? `${(i % 6) * 120}ms` : undefined }}
          />
        ))}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[14px] text-[#d5d9dc]">
        <span className="tnum" data-role="plays-left">
          {playsLeft > 0 ? ex("playsLeft", { n: playsLeft }) : ex("noPlaysLeft")}
        </span>
        <label className="inline-flex items-center gap-2">
          {m("volume")}
          <input type="range" min={0} max={1} step={0.1} value={volume} onChange={(e) => setVolume(Number(e.target.value))} className="w-[90px] accent-ex-yellow" data-role="volume" />
        </label>
      </div>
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
  }

  // After the recording: every text with what is still open; a row opens its questions.
  const endList = ended ? (
    <div className="grid flex-none grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-2" data-role="end-list">
      {blocks.map((b, bi) => {
        const done = blockDone(bi);
        const open = b.items.length - done;
        const here = bi === shown;
        return (
          <button
            key={b.items[0].sequence}
            type="button"
            aria-current={here ? "true" : undefined}
            onClick={() => setEndView(bi)}
            data-end-row={bi}
            data-open={open > 0 ? "" : undefined}
            className={cn(
              "flex min-h-11 items-center justify-between gap-2 rounded-[14px] px-3.5 py-1.5 text-start text-[15px] font-semibold text-ex-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ex-teal",
              open > 0 ? EX_EMPTY : EX_DONE,
              here && "shadow-[0_0_0_2px_var(--color-ex-ink)]",
            )}
          >
            <span className="truncate">{nameOf(bi)}</span>
            <span className="tnum inline-flex shrink-0 items-center gap-1 text-[14px]">
              {open > 0 ? (
                t("endOpen", { count: open })
              ) : (
                <>
                  <Check aria-hidden className="size-3.5" strokeWidth={3} />
                  {done}/{b.items.length}
                </>
              )}
            </span>
          </button>
        );
      })}
    </div>
  ) : null;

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
  const card = shownBlock ? (
    <div className="relative flex min-h-0 flex-[0_1_auto] flex-col">
      <div
        ref={cardRef}
        key={shown}
        className="reading-scroll -m-[3px] min-h-0 overflow-y-auto p-[3px] motion-safe:animate-[reading-text-in_.35s_ease]"
        data-role="question-card"
        data-block={shown ?? undefined}
      >
        <div className="flex flex-col gap-2.5 [@media(max-height:760px)]:gap-2" style={scale !== 1 ? ({ zoom: scale } as CSSProperties) : undefined}>
          {shownBlock.clip?.images?.length ? <StimulusImages sequence={shownBlock.items[0].sequence} images={shownBlock.clip.images} className="mb-1" /> : null}
          {shownBlock.items.map((it, i) => (
            <div key={it.sequence} data-focus-question={it.sequence} data-answered={isDone(it.sequence) ? "" : undefined}>
              {renderQuestion(it, i > 0 ? shownBlock.items[i - 1] : null)}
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
  ) : null;

  // The text on screen: its name, what it is (German, from the clip's title) and the part with its instruction.
  const kindOfShown = shownBlock?.clip ? clipKind(shownBlock.clip.title) : null;
  const header =
    shown !== null ? (
      <div className="flex-none" data-role="part-header">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          {part ? <span className="shrink-0 whitespace-nowrap rounded-full bg-white px-2.5 py-0.5 text-[13px] font-semibold text-ex-ink shadow-[0_1px_3px_#1d23291f]">{part.label}</span> : null}
          <h2 className="font-exam-head text-[22px] font-semibold leading-tight" data-role="focus-heading">
            {nameOf(shown)}
            {kindOfShown ? (
              <span lang="de" className="font-normal text-ex-soft">
                {" · "}
                {kindOfShown}
              </span>
            ) : null}
          </h2>
        </div>
        {instruction ? (
          <div lang="de" className="mt-1 min-w-0 [&>p]:border-s-0 [&>p]:ps-0 [&>p]:text-[15px] [&>p]:text-ex-soft" data-role="set-instruction">
            <Instruction text={instruction} />
          </div>
        ) : null}
      </div>
    ) : null;

  return (
    <div data-role="listening-part" className="flex min-h-[360px] flex-col bg-ex-bg font-exam-body text-ex-ink" style={{ height }}>
      <div className="relative min-h-0 flex-1 overflow-hidden">
        {/*
         * Prototype 2026-12-14 (`#main.lis`): the questions in the main column, a fixed end column with the player and
         * the notes. On a very wide screen the two columns stay together in the middle instead of stretching the rows.
         */}
        <div
          className={cn(
            "mx-auto flex h-full w-full max-w-[1760px] flex-col gap-3 px-4 py-3 sm:px-6 lg:grid lg:grid-cols-[minmax(0,1fr)_290px] lg:grid-rows-[minmax(0,1fr)] lg:gap-5 lg:py-4 min-[1241px]:grid-cols-[minmax(0,1fr)_370px] min-[1241px]:gap-6 min-[1600px]:px-8",
            "[@media(max-height:760px)]:lg:py-3",
          )}
        >
          {/* The questions of the text heard: the start side on a computer, under the player below lg. */}
          <div className={cn("flex min-h-0 flex-1 flex-col gap-3 lg:order-none", "[@media(max-height:760px)]:gap-2")} data-role="focus-column">
            {header}
            {endList}
            {peekBar}
            {card}
            {pager}
          </div>
          {/* The player and the notes: the end side on a computer, on top below lg (the notes only on a computer). */}
          <div className="order-first flex min-h-0 flex-none flex-col gap-3 lg:order-none" data-role="player-column">
            {player}
            <ScratchPad
              token={token}
              sectionPosition={sectionPosition}
              padKey={`group-${blocks[0]?.items[0]?.sequence ?? 0}`}
              fill
              className="mt-0 min-h-0 flex-1 max-lg:hidden"
            />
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
