"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useLocale } from "next-intl";
import { Bookmark, BookOpen, Check, Pause, Play } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { ScratchPad } from "@/components/candidate/exam/notes/ScratchPad";
import { useT } from "@/i18n/candidate-client";
import type { ProctorEngine } from "@/lib/client/proctor/engine";
import { apiSend } from "@/lib/client/api";
import { cn } from "@/lib/cn";
import type { CandidateItem, CandidateStimulus } from "@/lib/exam/safe";
import { splitInstruction } from "@/lib/exam/prompt-instruction";
import { tfngChoices } from "@/lib/exam/tfng-labels";
import type { ItemAnswer } from "@/lib/exam/types";
import { formatCountdown } from "@/lib/timer";
import { FOOTER_SPACE_VAR } from "@/components/visual/footer-action";
import { answerProgress } from "./answer-progress";
import { ItemView } from "./ItemView";
import { radioKeys } from "./item-parts";
import { promptSaidByPart } from "./part-instruction";
import { sessionStore } from "./pending-answer";
import { StimulusImages } from "./StimulusImages";
import {
  buildTimeline,
  clipKind,
  clipStates,
  nextClipPlay,
  playIndex,
  readingMs,
  resumePoint,
  trackAt,
  type Timeline,
} from "./listening-sequence";

type ListeningStimulus = Extract<CandidateStimulus, { kind: "LISTENING" }>;

/** One recording of the part (or a question under none) with the questions asked about it, in page order. */
export type PartBlock = { items: CandidateItem[]; clip: ListeningStimulus | null };

/** The signed audio URL lives 120 s on the server; reuse it a little less than that. */
const SRC_REUSE_MS = 100_000;
/** Loading or playing with no new audio for this long counts as a failed play. */
const STALL_MS = 15_000;
/** The countdown before the recording starts. */
const COUNTDOWN = 3;
/** Below this height the page scrolls as a whole rather than squeezing the answer sheet. */
const MIN_PAGE_HEIGHT = 420;
/** A group with more questions than this spans both columns, its questions in two columns of their own. */
const WIDE_GROUP = 4;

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

/**
 * A Teil listening part (approved mockup 2026-12-11): one recording for the whole part. On the start side a panel with
 * the recording's status, ONE track for the part (a numbered marker where each text starts), four rules and the volume;
 * on the end side every question of the part on one plain answer sheet in two columns. Below 900px the panel is a slim
 * band above the sheet. Only the sheet scrolls when it does not fit, and the group being heard then scrolls into view.
 *
 * Reading time first (no part carries one: `readingMs`, 10 s per question within 30 to 90 s), then the clips in order,
 * each played its `maxPlays` times with 5 s between two plays and 8 s after it (listening-sequence.ts). It is a
 * playlist over the clips' own audio behind one <audio> element, chained on `ended` and started by one click (or by
 * the end of the reading time). The server counts each clip's play as before (`/exam/listening-audio`, twins and the
 * limit included); a reload goes on at the start of the current clip's next play and never beyond its plays.
 */
export function ListeningPart({
  token,
  sectionPosition,
  blocks,
  answers,
  onChange,
  disabled,
  engine,
  onActiveChange,
  remainingMs,
  numberOf,
  header,
  instructionFor,
  flag,
  storageKey,
}: {
  token: string;
  sectionPosition: number;
  blocks: PartBlock[];
  answers: Record<number, ItemAnswer>;
  onChange: (a: ItemAnswer, sequence: number) => void;
  disabled: boolean;
  engine: ProctorEngine | null;
  /** True while the recording runs (countdown, plays and pauses), so the screen asks before leaving it. */
  onActiveChange: (active: boolean) => void;
  /** The section's time left (the top bar's clock), said once the recording has ended. */
  remainingMs: number | null;
  numberOf: (sequence: number) => number;
  /** The part's name, above everything. */
  header: ReactNode;
  /** A set's instruction, given the sequence of the question that opens the set (null when there is none to say). */
  instructionFor: (sequence: number) => ReactNode;
  /** The mark buttons of a navigable section. */
  flag: { flagged: (sequence: number) => boolean; toggle: (sequence: number) => void; busy: boolean } | null;
  /** Remembers the reading time's end for this page in this tab. */
  storageKey: string;
}) {
  const t = useT("listeningPart");
  const lang = useLocale();

  // The recordings in order; a block without one is a question under no recording (never "now playing").
  const clipBlocks = useMemo(() => blocks.filter((b) => b.clip), [blocks]);
  const clipOfBlock = (b: PartBlock) => clipBlocks.indexOf(b);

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
  const [volume, setVolume] = useState(0.8);
  useEffect(() => {
    if (audioRef.current) audioRef.current.volume = volume;
  }, [volume]);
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
    // The element keeps its volume (set from the slider) across clips.
    audio.src = src;
    try {
      await audio.play();
    } catch (err) {
      // pause() from a failure or an unmount also rejects play(); fail() ignores that.
      fail((err as { name?: string }).name === "NotAllowedError" ? "blocked" : "failed");
    }
  }

  /** The click on "Start the recording": the countdown, then the first play. */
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
  const report = useRef(onActiveChange);
  const engineRef = useRef(engine);
  useEffect(() => {
    report.current = onActiveChange;
    engineRef.current = engine;
  });
  useEffect(() => {
    report.current(running);
  }, [running]);
  useEffect(
    () => () => {
      report.current(false);
      window.clearTimeout(watchdog.current);
      window.clearTimeout(pauseTimer.current);
      window.clearTimeout(voiceTimer.current);
      armed.current = null;
      audioRef.current?.pause();
      engineRef.current?.suppressVoice("listening", false);
    },
    [],
  );

  // ---------------------------------------------------------------- what the screen says
  const seg = phase.k === "run" ? timeline.segments[phase.index] : null;
  const index = phase.k === "run" || phase.k === "halted" ? phase.index : phase.k === "ended" ? timeline.segments.length : -1;
  const states = clipStates(timeline, index);
  const currentClip = seg ? seg.clip : null;
  const intoMs = seg ? (seg.kind === "play" ? heardMs : Math.max(0, now - pauseFrom.current)) : 0;
  const head = phase.k === "ended" ? timeline.totalMs : phase.k === "run" || phase.k === "halted" ? trackAt(timeline, index, phase.k === "run" ? intoMs : 0) : 0;
  const list = (ns: number[]) => new Intl.ListFormat(lang, { type: "conjunction" }).format(ns.map(String));
  const clipNumbers = (clip: number) => clipBlocks[clip].items.map((it) => numberOf(it.sequence));

  let title: string;
  let sub: string;
  let icon: ReactNode;
  let action: { label: string; onClick: () => void } | null = null;
  if (phase.k === "reading" || phase.k === "countdown") {
    title = t("readTitle");
    sub = phase.k === "countdown" ? t("countdown", { n: phase.n }) : t("readSub", { time: fmt(Math.max(0, (readEnd ?? now) - now)) });
    icon = <BookOpen aria-hidden className="size-4" strokeWidth={2.25} />;
    if (phase.k === "reading") action = { label: t("start"), onClick: () => startCountdown(true) };
  } else if (phase.k === "run" && seg?.kind === "play") {
    const ns = clipNumbers(seg.clip);
    title = t("hearing", { n: seg.clip + 1, pass: String(seg.pass) });
    sub = phase.loading ? t("loading") : ns.length > 1 ? t("markedMany", { list: list(ns) }) : t("markedOne", { n: ns[0] });
    icon = <Play aria-hidden className="size-4 fill-white rtl:-scale-x-100" strokeWidth={2.25} />;
  } else if (phase.k === "run" && seg?.kind === "pause") {
    const last = seg.clip === clipBlocks.length - 1;
    title = !seg.after ? t("pauseAgain", { n: seg.clip + 1 }) : last ? t("pauseLast") : t("pauseNext", { n: seg.clip + 2 });
    sub = t("pauseSub");
    icon = <Pause aria-hidden className="size-4 fill-white" strokeWidth={2.25} />;
  } else if (phase.k === "halted") {
    const s = timeline.segments[phase.index];
    title = t("interruptedTitle");
    sub = phase.reason === "interrupted" ? t("interruptedSub", { n: (s?.clip ?? 0) + 1 }) : phase.reason === "blocked" ? t("blocked") : t("failed");
    icon = <Pause aria-hidden className="size-4 fill-white" strokeWidth={2.25} />;
    action = { label: t("goOn"), onClick: goOn };
  } else {
    title = t("ended");
    sub = remainingMs !== null ? t("endedSub", { time: formatCountdown(remainingMs) }) : t("endedSubNoClock");
    icon = <Check aria-hidden className="size-4" strokeWidth={2.75} />;
  }

  // ---------------------------------------------------------------- layout
  const pageRef = useRef<HTMLDivElement | null>(null);
  const [height, setHeight] = useState<number | null>(null);
  useLayoutEffect(() => {
    const el = pageRef.current;
    if (!el) return;
    const measure = () => {
      const top = el.getBoundingClientRect().top + window.scrollY;
      const footer = parseFloat(getComputedStyle(document.documentElement).getPropertyValue(FOOTER_SPACE_VAR)) || 112;
      setHeight(Math.max(MIN_PAGE_HEIGHT, Math.floor(window.innerHeight - top - footer)));
    };
    measure();
    window.addEventListener("resize", measure);
    // The bars measure themselves into variables on the root and can grow (a notice, a wrapped line).
    const mo = new MutationObserver(measure);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["style"] });
    const bar = document.querySelector("[data-exam-top-bar]");
    const ro = new ResizeObserver(measure);
    if (bar) ro.observe(bar);
    return () => {
      window.removeEventListener("resize", measure);
      mo.disconnect();
      ro.disconnect();
    };
  }, []);

  // The group being heard comes into view inside the sheet when the sheet scrolls.
  const sheetRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (currentClip === null) return;
    const el = sheetRef.current?.querySelector(`[data-clip-group="${currentClip}"]`);
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    el?.scrollIntoView({ block: "nearest", behavior: reduce ? "auto" : "smooth" });
  }, [currentClip]);

  const total = timeline.totalMs || 1;
  const pct = (ms: number) => `${Math.min(100, Math.max(0, (ms / total) * 100))}%`;
  const markerAt = (ms: number) => `calc(12px + (100% - 24px) * ${Math.min(1, Math.max(0, ms / total))})`;
  const open = blocks.reduce((n, b) => n + b.items.filter((it) => !done(it, answers[it.sequence])).length, 0);

  const statusCard = (
    <div className="flex flex-col gap-3 rounded-[16px] border-2 border-ink bg-surface px-4 py-3" data-role="recording-status">
      <div className="flex flex-col gap-3 max-[899px]:flex-row max-[899px]:items-center max-[899px]:justify-between">
        <div className="flex min-w-0 items-center gap-3">
          <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-full bg-ink text-white">
            {icon}
          </span>
          <div className="min-w-0">
            {/* Only the title is announced: the line under it counts seconds. */}
            <p role="status" aria-live="polite" className="text-[17px] font-black leading-tight text-ink">
              {title}
            </p>
            <p className="mt-0.5 text-[13.5px] font-bold leading-snug text-ink-2">{sub}</p>
          </div>
        </div>
        {action ? (
          <button
            type="button"
            onClick={action.onClick}
            className={cn(buttonVariants({ variant: "primary", size: "lg" }), "h-11 shrink-0 px-5 text-[15.5px] font-black max-[899px]:w-auto min-[900px]:w-full")}
          >
            <Play aria-hidden className="size-4 fill-current rtl:-scale-x-100" strokeWidth={2.25} />
            {action.label}
          </button>
        ) : phase.k === "run" ? (
          <span className="tnum shrink-0 whitespace-nowrap text-[14px] font-extrabold text-muted">
            {fmt(head)} / {fmt(timeline.totalMs)}
          </span>
        ) : null}
      </div>
      <div className="relative h-[30px]" role="img" aria-label={t("track", { at: fmt(head), total: fmt(timeline.totalMs) })} data-role="part-track">
        <div className="absolute inset-x-0 top-[10px] h-2.5 overflow-hidden rounded-full bg-track">
          <div className="absolute inset-y-0 start-0 bg-brand" style={{ width: pct(head) }} />
        </div>
        {timeline.windows.map((w, clip) =>
          w ? (
            <span
              key={clip}
              aria-hidden
              data-state={states[clip]}
              style={{ insetInlineStart: markerAt(w.startMs) }}
              className={cn(
                "absolute top-[3px] grid size-6 -translate-x-1/2 place-items-center rounded-full border-2 text-[12px] font-black rtl:translate-x-1/2",
                states[clip] === "current" ? "border-ink bg-ink text-white" : states[clip] === "past" ? "border-brand-lip bg-brand text-ink" : "border-edge bg-surface text-ink",
              )}
            >
              {clip + 1}
            </span>
          ) : null,
        )}
      </div>
    </div>
  );

  return (
    <div className="mx-auto w-full max-w-[1280px]">
      <div className="px-4 pt-3 sm:px-7">{header}</div>
      <div
        ref={pageRef}
        style={height ? { height } : undefined}
        className="grid min-h-[420px] grid-rows-[auto_minmax(0,1fr)] min-[900px]:grid-cols-[minmax(270px,3fr)_minmax(0,8fr)] min-[900px]:grid-rows-1"
        data-role="listening-part"
      >
        <aside aria-label={t("recording")} className="flex min-h-0 flex-col gap-3 border-line bg-paper px-4 py-3 max-[899px]:border-b-2 min-[900px]:overflow-y-auto min-[900px]:border-e min-[900px]:px-5 min-[900px]:py-4">
          {statusCard}
          <ul className="flex flex-col gap-1.5 text-[14px] font-bold leading-snug text-ink-2 max-[899px]:hidden">
            {[t("rulePlays"), t("ruleNoPause"), t("ruleMarked"), t("ruleAnyTime")].map((r) => (
              <li key={r} className="flex gap-2">
                <span aria-hidden className="mt-[7px] size-1.5 shrink-0 rounded-full bg-edge" />
                {r}
              </li>
            ))}
          </ul>
          <div className="max-[899px]:hidden" data-notes-skip="">
            <ScratchPad token={token} sectionPosition={sectionPosition} padKey={`part-${blocks[0]?.items[0]?.sequence ?? 0}`} collapsible defaultOpen={false} />
          </div>
          <label className="mt-auto flex items-center gap-2.5 text-[13px] font-extrabold text-muted max-[899px]:hidden">
            {t("volume")}
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(volume * 100)}
              onChange={(e) => setVolume(Number(e.target.value) / 100)}
              className="max-w-[180px] flex-1 accent-accent"
            />
          </label>
        </aside>
        <section aria-label={t("questions")} className="flex min-h-0 flex-col px-4 pb-2 pt-3 sm:px-[18px] min-[900px]:pt-3.5">
          <div ref={sheetRef} className="grid min-h-0 flex-1 grid-cols-1 content-start gap-x-7 overflow-y-auto [scrollbar-gutter:stable] sm:grid-cols-2" data-role="answer-sheet">
            {blocks.map((b) => {
              const clip = clipOfBlock(b);
              const state = clip >= 0 ? states[clip] : "none";
              const cur = clip >= 0 && clip === currentClip;
              const playing = cur && seg?.kind === "play";
              const tag = cur ? (
                <span className="ms-auto inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-ink px-2.5 py-0.5 text-[12px] font-black text-white">
                  {playing ? <Play aria-hidden className="size-3 fill-white rtl:-scale-x-100" /> : <Pause aria-hidden className="size-3 fill-white" />}
                  {playing ? t("nowPlaying") : t("paused")}
                </span>
              ) : null;
              const kind = b.clip ? clipKind(b.clip.title) : null;
              const many = b.items.length > 1;
              // Many questions, or one drawn by its own renderer (matching, a short text, pictures): the whole width.
              const wide = b.items.length > WIDE_GROUP || b.items.some((it) => !compact(it));
              const opensHere = instructionFor(b.items[0].sequence);
              return (
                <div key={b.items[0].sequence} className={cn("contents")}>
                  {opensHere ? <div className="col-span-full px-3 pb-1 pt-2">{opensHere}</div> : null}
                  <section
                    data-clip-group={clip >= 0 ? clip : undefined}
                    data-state={cur ? (playing ? "playing" : "pause") : state}
                    aria-current={cur ? "true" : undefined}
                    className={cn(
                      "flex scroll-my-2 flex-col gap-2 border-b border-line px-3 py-2.5 transition-colors",
                      wide && "col-span-full",
                      cur && "rounded-[10px] border-s-4 border-b-transparent border-s-ink bg-accent-soft",
                    )}
                  >
                    {many && clip >= 0 ? (
                      <div className="flex items-center gap-2">
                        <span className="min-w-0 text-[13.5px] font-extrabold text-muted">
                          {t("textHeading", { n: clip + 1 })}
                          {kind ? <span lang="de">{` · ${kind}`}</span> : null}
                        </span>
                        {tag}
                      </div>
                    ) : null}
                    {b.clip?.images?.length ? <StimulusImages sequence={b.items[0].sequence} images={b.clip.images} /> : null}
                    <div className={cn("flex flex-col gap-2", wide && "sm:grid sm:grid-cols-2 sm:gap-x-7")}>
                      {b.items.map((it, i) => (
                        <QuestionRow
                          key={it.sequence}
                          item={it}
                          prev={i > 0 ? b.items[i - 1] : null}
                          number={numberOf(it.sequence)}
                          answer={answers[it.sequence] ?? {}}
                          onChange={(a) => onChange(a, it.sequence)}
                          disabled={disabled}
                          open={state === "past" && !done(it, answers[it.sequence])}
                          tag={!many ? tag : null}
                          instruction={i > 0 ? instructionFor(it.sequence) : null}
                          flag={flag}
                        />
                      ))}
                    </div>
                  </section>
                </div>
              );
            })}
            {phase.k === "ended" && open > 0 ? (
              <p className="col-span-full mt-3 rounded-[12px] border border-yellow-soft-lip bg-yellow-soft px-3 py-2 text-[14px] font-extrabold text-ink" role="status">
                {t("stillOpen", { count: open })}
              </p>
            ) : null}
          </div>
        </section>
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

/** Drawn as one compact row (number, stem, chips): a single-answer choice without pictures, or true/false. */
function compact(item: CandidateItem): boolean {
  const c = item.content;
  return (c.kind === "CHOICE" && !c.multiple && !c.options.some((o) => o.image)) || c.kind === "TFNG";
}

/** Every sub-answer of the question is filled in. */
function done(item: CandidateItem, answer: ItemAnswer | undefined): boolean {
  const p = answerProgress(item.content, answer);
  return p.total > 0 && p.filled >= p.total;
}

const CHIP =
  "inline-flex min-h-8 items-center gap-2 rounded-[10px] border-[1.5px] bg-surface px-2.5 py-1 text-start text-[15px] font-bold leading-tight text-ink transition-colors disabled:cursor-not-allowed";
const chipState = (on: boolean) => (on ? "border-accent ring-1 ring-accent" : "border-edge hover:border-ink");
const Dot = ({ on }: { on: boolean }) => (
  <span aria-hidden className={cn("size-4 shrink-0 rounded-full border-2", on ? "border-[5px] border-accent" : "border-edge")} />
);

/**
 * One question of the answer sheet: its number, its stem and its options in one line (wrapping when long). A
 * single-answer choice and true/false are drawn compactly; any other kind (matching, a short text, picture options)
 * keeps its own renderer in the row.
 */
function QuestionRow({
  item,
  prev,
  number,
  answer,
  onChange,
  disabled,
  open,
  tag,
  instruction,
  flag,
}: {
  item: CandidateItem;
  prev: CandidateItem | null;
  number: number;
  answer: ItemAnswer;
  onChange: (a: ItemAnswer) => void;
  disabled: boolean;
  open: boolean;
  tag: ReactNode;
  instruction: ReactNode;
  flag: { flagged: (sequence: number) => boolean; toggle: (sequence: number) => void; busy: boolean } | null;
}) {
  const t = useT("listeningPart");
  const n = useT("examNav");
  const cw = useT("cheatWarning");
  const c = item.content;
  const complete = done(item, answer);
  const flagged = flag?.flagged(item.sequence) ?? false;
  const samePrompt = !!prev && prev.prompt === item.prompt;
  const labelId = `item-${item.sequence}-label`;

  const num = (
    <span
      aria-hidden
      className={cn("tnum grid size-[26px] shrink-0 place-items-center rounded-full text-[12.5px] font-black text-ink", complete ? "bg-brand" : "bg-cream")}
    >
      {number}
    </span>
  );
  const trail = (
    <>
      {open ? <span className="ms-auto shrink-0 whitespace-nowrap rounded-full bg-yellow-soft px-2 py-0.5 text-[12px] font-black text-ink">{t("open")}</span> : null}
      {tag}
      {flag ? (
        <button
          type="button"
          aria-pressed={flagged}
          aria-label={`${flagged ? cw("flagSet") : n("flag")} ${number}`}
          title={flagged ? cw("flagSet") : n("flag")}
          disabled={flag.busy}
          onClick={() => flag.toggle(item.sequence)}
          className={cn("grid size-7 shrink-0 place-items-center rounded-full text-muted hover:text-ink", !open && !tag && "ms-auto")}
        >
          <Bookmark aria-hidden className={cn("size-3.5", flagged && "fill-ink text-ink")} strokeWidth={2} />
        </button>
      ) : null}
    </>
  );

  let body: ReactNode;
  if (c.kind === "CHOICE" && compact(item)) {
    const { instruction: lead, content } = splitInstruction(item.prompt, "stem");
    const picked = answer.choiceIds?.[0];
    body = (
      <>
        {lead && !samePrompt ? (
          <p lang="de" className="text-[13.5px] text-muted">
            {lead}
          </p>
        ) : null}
        <div className="flex items-center gap-2">
          {num}
          <span id={labelId} lang="de" className="min-w-0 flex-1 text-[16px] font-extrabold leading-snug text-ink">
            {content || item.prompt}
          </span>
          {trail}
        </div>
        <div role="radiogroup" aria-labelledby={labelId} lang="de" className="ms-[34px] flex flex-wrap gap-1.5">
          {c.options.map((o, i) => {
            const on = picked === o.id;
            return (
              <button
                key={o.id}
                type="button"
                role="radio"
                aria-checked={on}
                tabIndex={on || (!picked && i === 0) ? 0 : -1}
                disabled={disabled}
                onKeyDown={radioKeys}
                onClick={() => onChange({ choiceIds: [o.id] })}
                data-demo-option={o.id}
                className={cn(CHIP, chipState(on))}
              >
                <Dot on={on} />
                <span>
                  {String.fromCharCode(97 + i)}) {o.text}
                </span>
              </button>
            );
          })}
        </div>
      </>
    );
  } else if (c.kind === "TFNG") {
    const values = tfngChoices({ twoWay: c.twoWay, wording: c.wording });
    const showPrompt = !samePrompt && !promptSaidByPart(item);
    body = (
      <>
        {showPrompt ? (
          <p lang="de" className="text-[13.5px] text-muted">
            {item.prompt}
          </p>
        ) : null}
        {c.statements.map((s, si) => {
          const picked = answer.tfng?.[s.id];
          const id = `${labelId}-${si}`;
          return (
            <div key={s.id} className="flex flex-col gap-1.5">
              <div className="flex items-center gap-2">
                {si === 0 ? num : <span aria-hidden className="w-[26px] shrink-0" />}
                <span id={id} lang="de" className="min-w-0 flex-1 text-[16px] font-extrabold leading-snug text-ink">
                  {s.text}
                </span>
                {si === 0 ? trail : null}
              </div>
              <div role="radiogroup" aria-labelledby={id} lang="de" className="ms-[34px] flex flex-wrap gap-1.5">
                {values.map(([v, label], i) => {
                  const on = picked === v;
                  return (
                    <button
                      key={v}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      tabIndex={on || (!picked && i === 0) ? 0 : -1}
                      disabled={disabled}
                      onKeyDown={radioKeys}
                      onClick={() => onChange({ tfng: { ...(answer.tfng ?? {}), [s.id]: v } })}
                      data-demo-option={`${s.id}:${v}`}
                      className={cn(CHIP, chipState(on))}
                    >
                      <Dot on={on} />
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </>
    );
  } else {
    body = (
      <>
        <div className="flex items-center gap-2">
          {num}
          <span id={labelId} className="sr-only">
            {number}
          </span>
          {trail}
        </div>
        <div className="ms-[34px]">
          <ItemView item={item} answer={answer} onChange={onChange} disabled={disabled} hidePrompt={samePrompt} />
        </div>
      </>
    );
  }

  return (
    <>
      {instruction ? <div className="pt-1">{instruction}</div> : null}
      <div
        id={`item-${item.sequence}`}
        aria-labelledby={labelId}
        role="group"
        data-open={open ? "" : undefined}
        className={cn("flex scroll-mt-4 flex-col gap-1.5 py-1", open && "-ms-3 border-s-4 border-yellow-lip ps-2")}
      >
        {body}
      </div>
    </>
  );
}
