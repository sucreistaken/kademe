"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useLocale } from "next-intl";
import { buttonVariants } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { environmentFacts, useProctor } from "@/components/candidate/proctor/ProctorProvider";
import { CheatWarning } from "@/components/candidate/proctor/CheatWarning";
import { Illustration } from "@/components/visual/illustrations";
import { RECOVER_PICTURE } from "@/components/candidate/proctor/block-pictures";
import { ImageSrcContext } from "@/components/candidate/exam/ExamImage";
import { ItemView } from "@/components/candidate/exam/ItemView";
import { ListeningPlayer, SpeakingItem } from "@/components/candidate/exam/MediaItems";
import { answerProgress, progressState } from "@/components/candidate/exam/answer-progress";
import { showSelfView, speakingBarMode, speakingFooter } from "@/components/candidate/exam/exam-bar";
import { answerPreview, examLevel, itemCards, nextStep, partNumber, teilChips } from "@/components/candidate/exam/exam-shell";
import { ExamBottomBar, TeilChips } from "@/components/candidate/exam/ExamBottomBar";
import { ItemCardRow, MarkToggle, MatchCardRow } from "@/components/candidate/exam/ItemCards";
import { initialSpeakingPhase, type SpeakingPhase } from "@/components/candidate/exam/speaking-flow";
import { WarmupPractice } from "@/components/candidate/exam/warmup/Warmup";
import { INITIAL_WARMUP, warmupReduce, type WarmupAction, type WarmupState } from "@/components/candidate/exam/warmup/warmup-state";
import { practiceFor } from "@/components/candidate/exam/warmup/practice-data";
import { ConfirmDialog, NavStrip, ReviewScreen, reviewCounts } from "@/components/candidate/exam/ExamNav";
import { finishSummaryParts } from "@/components/candidate/exam/finish-summary";
import { entersByTyping } from "@/components/candidate/exam/typed-input";
import { gateKey } from "@/components/candidate/exam/listening-gate";
import { clearPending, readPending, sessionStore, writePending, type PendingAnswer } from "@/components/candidate/exam/pending-answer";
import { instructionsAbove, leaveListening, leavesGroup, memberRange, memberSequences, nextAfterGroup, prevBeforeGroup, type PartAudio } from "@/components/candidate/exam/groups";
import { Instruction } from "@/components/candidate/exam/item-parts";
import { partInstructionShown } from "@/components/candidate/exam/part-instruction";
import { ABOVE_FOOTER } from "@/components/visual/footer-action";
import { useStepFocus } from "@/hooks/use-step-focus";
import { apiSend } from "@/lib/client/api";
import { writingRecorderFor, type WritingRecorder } from "@/lib/client/writing-process";
import { useStageClock } from "@/lib/client/use-stage-clock";
import { stepPath } from "@/lib/candidate-routes";
import type { CandidateState } from "@/lib/exam-flow";
import { type MoveTo, type NavEntry } from "@/lib/exam/navigation";
import type { ItemAnswer, TextGapKind } from "@/lib/exam/types";
import { teilPartLabelOf, type CandidateItem } from "@/lib/exam/safe";
import { recordingLabel } from "@/lib/proctor/recording-status";
import { formatCountdown, SUBMIT_SLACK_MS } from "@/lib/timer";
import { ExamTopBar } from "@/components/candidate/exam/ExamTopBar";
import { TutorialReplay } from "@/components/candidate/exam/tutorial/TutorialReplay";
import { ItemHeading } from "@/components/candidate/exam/ItemHeading";
import { ReadingPane } from "@/components/candidate/exam/ReadingPane";
import { BackToText } from "@/components/candidate/exam/BackToText";
import { SplitRow } from "@/components/candidate/exam/SplitRow";
import { HEADER_MEASURE } from "@/components/candidate/exam/split-layout";
import { PartLine, ReadingPartPage, type ReadingPartBlock } from "@/components/candidate/exam/ReadingPartPage";
import { ListeningFocusPage, type ListeningFocusHandle, type PartBlock } from "@/components/candidate/exam/ListeningFocusPage";
import { ListeningQuestion } from "@/components/candidate/exam/ListeningQuestion";
import { heldInOthers, listenRowKind, matchRowLabel } from "@/components/candidate/exam/listening-rows";
import { pictureLine } from "@/components/candidate/exam/listening-picture-match";
import { WritingTask } from "@/components/candidate/exam/WritingTask";
import { ClozePage } from "@/components/candidate/exam/ClozePage";
import { ReadingQuestionPage, ScrollPane } from "@/components/candidate/exam/ReadingQuestionPage";
import { numbersText, pageIndexOf, pagesByBlock, readTextSize, textLetter, textSizeKey, unseenPages, type TextSize } from "@/components/candidate/exam/question-pages";
import { MatchUiProvider, MatchUiScope } from "@/components/candidate/exam/match-ui";
import { readingMatch, rowsMatch } from "@/components/candidate/exam/match-targets";
import { ScratchPad } from "@/components/candidate/exam/notes/ScratchPad";
import { stemsContentKey } from "@/components/candidate/exam/notes/notes-store";
import { ListeningStems, StemNotes } from "@/components/candidate/exam/notes/StemNotes";
import { SectionIntro } from "@/components/candidate/exam/SectionIntro";
import { PartHeader } from "@/components/candidate/exam/PartHeader";
import { StimulusImages } from "@/components/candidate/exam/StimulusImages";
import { EXAM_CHROME_LOCALE, ExamChromeLanguage, StudentLanguage, useChromeT } from "@/components/candidate/exam/exam-language";
import { useT } from "@/i18n/candidate-client";
import type { CandidateLocale } from "@/i18n/locale";
import { cn } from "@/lib/cn";
import { Check } from "lucide-react";
import { ANSWER_CARD, slotTone, statePill } from "./exam-look";
import { playWave, waveWhenSettled } from "./exam-wave";

/**
 * The exam: section introductions and questions on one page, so moving on
 * never reloads the document (a reload would drop the screen share and
 * fullscreen). The server decides every step; this screen renders the state
 * it is given and sends back one answer at a time.
 *
 * Every answer is a draft saved as the student works (debounced), and the
 * draft the server has not confirmed is also kept in this tab's
 * sessionStorage, so a dropped connection or a reload does not lose it.
 * In a navigable (fixed-form) section the bottom bar moves between items and
 * marks them, and the section ends from its review step; a one-way section
 * (adaptive, speaking) keeps "save and continue".
 */

/** Refusals that mean this screen is behind the server: read the state again. */
const STALE = new Set(["SECTION_EXPIRED", "ITEM_MISMATCH", "SECTION_MISMATCH", "NO_SECTION", "SECTION_NOT_STARTED", "NOT_READY"]);
const codeOf = (err: unknown) => (err as { code?: string } | null)?.code ?? "";

type SaveState = "idle" | "pending" | "saving" | "saved" | "failed";
type Confirm = null | "skip" | "partial" | "finish";

/** A section with no texts: a stable empty list for the warm-up. */
const NO_KINDS: TextGapKind[] = [];

/** The questions on the screen: a listening recording's whole group, or the one item. */
function shownItems(c: CandidateState["current"]): CandidateItem[] {
  return c?.group && c.group.length > 0 ? c.group : c?.item ? [c.item] : [];
}

/** The saved draft of every question on the screen, by sequence. */
function answersOf(c: CandidateState["current"]): Record<number, ItemAnswer> {
  return Object.fromEntries(shownItems(c).map((it) => [it.sequence, it.answer ?? {}]));
}

type ListeningStimulus = Extract<NonNullable<CandidateItem["stimulus"]>, { kind: "LISTENING" }>;

/** The recording a question is asked under, or null. */
const listeningOf = (it: CandidateItem | undefined | null): ListeningStimulus | null => (it?.stimulus?.kind === "LISTENING" ? it.stimulus : null);

export function ExamRunner({
  token,
  initial,
  locales = [],
}: {
  token: string;
  initial: CandidateState;
  /** Languages the student may switch to; the picker shows on section introductions only. */
  locales?: CandidateLocale[];
}) {
  const router = useRouter();
  const lang = useLocale();
  const { engine, snap } = useProctor();
  // Position of the section whose how-it-works video is open (a later section never inherits it).
  const [replayFor, setReplayFor] = useState<number | null>(null);
  const [state, setState] = useState(initial);
  // A question screen (or the review) speaks German whatever the interface language (user 2026-12-15, exam-language.tsx);
  // the notices that warn (a step that failed, leaving a recording, time up) stay in the student's own (`own`, `ownNav`).
  const german = state.step === "ITEM";
  const t = useChromeT("exam", german);
  const n = useChromeT("examNav", german);
  const sec = useChromeT("section", german);
  const shell = useChromeT("examShell", german);
  const own = useT("exam");
  const ownNav = useT("examNav");
  const [answers, setAnswers] = useState<Record<number, ItemAnswer>>(() => answersOf(initial.current));
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<{ text: string; retry: () => void } | null>(null);
  const [save, setSave] = useState<SaveState>("idle");
  // The "finish section" countdown belongs to the section it was started in.
  const [finishState, setFinishing] = useState<{ position: number; left: number } | null>(null);
  const [warm, setWarm] = useState<Record<number, WarmupState>>({});
  const [confirm, setConfirm] = useState<Confirm>(null);
  /**
   * A move off a listening page that was stopped (groups.ts `leaveListening`): `go` null while it must wait for the
   * recording (one OK), else the move waiting for "leave anyway" when the recording is broken.
   */
  const [leave, setLeave] = useState<{ go: (() => void) | null; text?: string } | null>(null);
  const audioActiveRef = useRef(false);
  /** The recordings of the page that are loading or playing (or a Teil part's running recording), by their first question. */
  const activeClips = useRef(new Set<number>());
  /** A Teil listening part page (ListeningFocusPage): the questions it shows, and where its recording is. */
  const [listenShown, setListenShown] = useState<{ view: string; sequences: number[] } | null>(null);
  const [listenAudio, setListenAudio] = useState<{ view: string; audio: PartAudio } | null>(null);
  /** The questions whose recording sounds now (a listening page), for the item cards' sound mark. */
  const [listenPlaying, setListenPlaying] = useState<{ view: string; sequences: number[] } | null>(null);
  const listenHandle = useRef<ListeningFocusHandle | null>(null);
  /** The listening question the student last touched (its rows), which Mark marks. */
  const [listenTouched, setListenTouched] = useState<number | null>(null);
  /** The recorder phase of the speaking question on screen, for the bottom bar. */
  const [speakingPhase, setSpeakingPhase] = useState<{ sequence: number; phase: SpeakingPhase } | null>(null);
  /** The question pages of a Teil reading page, for the set of questions they were made for (ReadingPartPage measures them). */
  const [paging, setPaging] = useState<{ key: string; pages: number[][] } | null>(null);
  /** The question whose page a Teil reading page shows, for the screen it was chosen on (else the server's item). */
  const [pageAnchor, setPageAnchor] = useState<{ view: string; sequence: number; at?: number } | null>(null);
  /** The questions of a Teil reading page that have been on screen (a part is never left with a page unseen). */
  const [seenPages, setSeenPages] = useState<{ key: string; sequences: number[] } | null>(null);
  /** "You have not seen questions 5-7 yet", over the questions of the screen it was said on. */
  const [pageNotice, setPageNotice] = useState<{ view: string; text: string } | null>(null);
  useEffect(() => {
    if (!pageNotice) return;
    const id = window.setTimeout(() => setPageNotice(null), 3500);
    return () => window.clearTimeout(id);
  }, [pageNotice]);
  /** The "A A A" text size of a Teil reading page, kept for this attempt in this tab. */
  const [textSize, setTextSize] = useState<TextSize>(17);
  useEffect(() => {
    try {
      // sessionStorage is only there in the browser: read once, after the server's markup.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setTextSize(readTextSize(window.sessionStorage.getItem(textSizeKey(token))));
    } catch {
      /* storage off: the normal size */
    }
  }, [token]);
  const chooseTextSize = (size: TextSize) => {
    setTextSize(size);
    try {
      window.sessionStorage.setItem(textSizeKey(token), String(size));
    } catch {
      /* storage off: the size holds until the page reloads */
    }
  };
  /** The page content under the bars (the back button reads its texts and questions there). */
  const pageRef = useRef<HTMLDivElement>(null);
  const busyRef = useRef(false);
  const answersRef = useRef<Record<number, ItemAnswer>>(answers);
  /** The newest draft the server has not confirmed yet (also in sessionStorage). */
  const pendingRef = useRef<PendingAnswer | null>(null);
  /** Drafts of other questions on the same page that a newer edit pushed out of the slot; they go out first. */
  const displacedRef = useRef<PendingAnswer[]>([]);
  const inflightRef = useRef<Promise<unknown> | null>(null);
  const saveTimer = useRef<number | null>(null);
  const retryTimer = useRef<number | null>(null);
  const flushRef = useRef<() => Promise<boolean>>(async () => true);
  const policy = state.proctoring;
  const proctored = policy.preset !== "OFF";
  /** The silent writing process log for the teacher (src/lib/client/writing-process.ts); proctored exams only. */
  const writingRef = useRef<WritingRecorder | null>(null);
  useEffect(() => {
    if (!proctored) return;
    const rec = writingRecorderFor(token);
    if (engine) rec.setClock(() => engine.serverNow());
    writingRef.current = rec;
  }, [engine, proctored, token]);
  // While the continuous recording runs, the header says all it records, the sound included.
  const recLabel = recordingLabel(snap?.recording ?? null);

  const apply = useCallback(
    (next: CandidateState) => {
      if (next.step === "DONE" || next.step === "CHECK" || next.step === "CONSENT" || next.step === "INFO") {
        if (next.step === "DONE") void engine?.stop();
        router.push(stepPath(token, next));
        return;
      }
      setState(next);
      // A draft still on its way to the server outranks the copy the server sent back.
      const shown = answersOf(next.current);
      let keep = false;
      for (const p of [...displacedRef.current, ...(pendingRef.current ? [pendingRef.current] : [])]) {
        if (p.sectionPosition === next.current?.position && p.sequence in shown) {
          shown[p.sequence] = p.answer;
          keep = true;
        }
      }
      answersRef.current = shown;
      setAnswers(shown);
      setSave(keep ? "pending" : "idle");
    },
    [engine, router, token],
  );

  const refresh = useCallback(async () => {
    try {
      const res = await fetch(`/api/c/${encodeURIComponent(token)}/state`, { cache: "no-store" });
      if (res.ok) apply((await res.json()) as CandidateState);
    } catch {
      /* the next action retries */
    }
  }, [apply, token]);

  /** Sends the unconfirmed draft, if any. True when nothing is left unsaved. */
  const flush = useCallback(async (): Promise<boolean> => {
    if (saveTimer.current) window.clearTimeout(saveTimer.current);
    saveTimer.current = null;
    if (retryTimer.current) window.clearTimeout(retryTimer.current);
    retryTimer.current = null;
    if (inflightRef.current) await inflightRef.current.catch(() => undefined);
    // Drafts of other questions on this page first, then the newest one.
    for (;;) {
      const displaced = displacedRef.current[0];
      const p = displaced ?? pendingRef.current;
      if (!p) return true;
      setSave("saving");
      const request = apiSend(token, "/exam/answer", p, "PUT");
      inflightRef.current = request;
      try {
        await request;
        if (displaced) {
          displacedRef.current = displacedRef.current.filter((d) => d !== displaced);
          continue;
        }
        if (pendingRef.current === p) {
          pendingRef.current = null;
          clearPending(sessionStore(), token, p);
          setSave("saved");
        } else setSave("pending");
        return true;
      } catch (err) {
        if (STALE.has(codeOf(err))) {
          // The server will not take this draft any more (its item or section closed).
          if (displaced) displacedRef.current = displacedRef.current.filter((d) => d !== displaced);
          else if (pendingRef.current === p) {
            pendingRef.current = null;
            clearPending(sessionStore(), token, p);
          }
          setSave("idle");
          void refresh();
          return false;
        }
        setSave("failed");
        retryTimer.current = window.setTimeout(() => void flushRef.current(), 4000);
        return false;
      } finally {
        if (inflightRef.current === request) inflightRef.current = null;
      }
    }
  }, [refresh, token]);

  useEffect(() => {
    flushRef.current = flush;
  }, [flush]);

  // A draft this tab could not deliver before a reload goes out again.
  useEffect(() => {
    const stored = readPending(sessionStore(), token);
    if (!stored) return;
    pendingRef.current = stored;
    const c = initial.current;
    if (c && stored.sectionPosition === c.position && shownItems(c).some((it) => it.sequence === stored.sequence)) {
      answersRef.current = { ...answersRef.current, [stored.sequence]: stored.answer };
      setAnswers(answersRef.current);
    }
    void flushRef.current();
    // Once, on arrival: later drafts go through change().
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(
    () => () => {
      if (saveTimer.current) window.clearTimeout(saveTimer.current);
      if (retryTimer.current) window.clearTimeout(retryTimer.current);
    },
    [],
  );

  // Proctoring: start a session after a reload and arm the guards.
  useEffect(() => {
    if (!engine || !proctored) return;
    if (!engine.snapshot.ready) void engine.start(environmentFacts(), "exam").then(() => engine.arm());
    else engine.arm();
  }, [engine, proctored]);

  useEffect(() => {
    // refresh() sets state only after its fetch resolves, never synchronously.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (snap?.terminated) void refresh();
  }, [snap?.terminated, refresh]);

  const cur = state.current;
  const finishing = finishState && finishState.position === cur?.position ? finishState.left : null;
  const warmHere: WarmupState = (cur && warm[cur.position]) || INITIAL_WARMUP;
  const sectionHere = cur ? state.sections.find((x) => x.position === cur.position) : undefined;
  const warmDo = (action: WarmupAction) => cur && setWarm((w) => ({ ...w, [cur.position]: warmupReduce(w[cur.position] ?? INITIAL_WARMUP, action) }));
  // The warm-up practice is not the exam: no big warnings there.
  const inPractice = state.step === "SECTION_INTRO" && warmHere.phase === "practice";
  useEffect(() => {
    engine?.suppressWarnings("warmup", inPractice);
    return () => engine?.suppressWarnings("warmup", false);
  }, [engine, inPractice]);
  // The calm note on an intro: whether the section just finished logged anything noteworthy (engine
  // notedThisPart), read once when the intro opens. The count then starts again from zero, here and when
  // the section starts, so the note only ever speaks of what happened inside the last section.
  const introAt = proctored && state.step === "SECTION_INTRO" && cur ? cur.position : null;
  const [partNote, setPartNote] = useState<{ position: number; noted: boolean } | null>(null);
  if (introAt !== null && partNote?.position !== introAt) {
    setPartNote({ position: introAt, noted: introAt > 1 && (snap?.notedThisPart ?? 0) > 0 });
  }
  useEffect(() => {
    if (introAt !== null) engine?.startPart();
  }, [engine, introAt]);
  const item = cur?.item ?? null;
  /** Several questions on one page: a listening recording's, or a Teil part's (page-group.ts). */
  const group = cur?.group && item ? cur.group : null;
  /** A Teil part page: its texts or recordings, each with its questions. Null on any other page. */
  const blocks = group && cur?.blocks?.length ? cur.blocks : null;
  /** The group page plays recordings (a listening testlet or a Hören part); else it reads texts (a Lesen part). */
  const listeningPage = !!group && group.some((g) => listeningOf(g) !== null);
  const shown = shownItems(cur);
  const members = memberSequences(group, item?.sequence ?? 0);
  const listeningHeading = cur?.listening ? t("listenHeading", cur.listening) : t("listenHeadingPlain");
  const answer: ItemAnswer = (item && answers[item.sequence]) || {};
  const nav = cur?.nav ?? null;
  const clock = useStageClock(
    token,
    {
      serverNow: cur ? Date.parse(cur.serverNow) : 0,
      deadlineAt: cur?.deadlineAt ? Date.parse(cur.deadlineAt) : null,
    },
    () => {
      // Hand in the last draft while the server still takes it (deadline plus
      // slack), then read the state once the section has closed.
      void writingRef.current?.flush();
      void flushRef.current().finally(() => window.setTimeout(() => void refresh(), SUBMIT_SLACK_MS + 500));
    },
  );
  const timeUp = state.step === "ITEM" && !!cur?.deadlineAt && clock.remainingMs === 0;
  const level = examLevel(state.teil?.level, state.claimedLevel);
  const examLevelName = level ? shell("examTitleLevel", { level }) : shell("examTitle");

  // A new screen starts at the top, with focus on its heading.
  const view =
    state.step === "ITEM"
      ? `${cur?.position}:${nav?.review ? "review" : item?.sequence}`
      : `intro:${cur?.position}:${warmHere.phase}${warmHere.phase === "practice" ? warmHere.step : ""}`;
  const headingRef = useStepFocus<HTMLHeadingElement>(view);
  // A card-row click that opens another screen: the question of that screen waves once it is drawn (exam-wave.ts).
  const waveOnArrival = useRef(false);
  const waveQuestionHere = () => {
    if (!item || item.content.kind === "WRITING" || item.content.kind === "SPEAKING") return;
    const box = pageRef.current?.querySelector<HTMLElement>("[data-wave-box]") ?? document.getElementById(`item-${item.sequence}-answer`);
    if (box) playWave(box);
  };
  useEffect(() => {
    if (!waveOnArrival.current) return;
    waveOnArrival.current = false;
    waveQuestionHere();
    // Only a new screen waves; the flag is read once per screen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view]);
  /**
   * A Teil reading part page (ReadingPartPage, approved 2026-12-11): the page never scrolls, only its text does, and
   * its questions come in pages that fit. Every other group page (a recording's, a Hören part's) keeps the one scroll.
   */
  const readingPaged = state.step === "ITEM" && !nav?.review && !!group && !!item && !listeningPage;
  /**
   * A Teil listening part page in focus mode (ListeningFocusPage, approved 2026-12-11): one recording for the part, only
   * the questions of the text being heard on screen. The page never scrolls either.
   */
  const listeningFocus = state.step === "ITEM" && !nav?.review && !!group && !!item && listeningPage && !!blocks;
  // A group page opens on the question that was asked for (the first one scrolls to the top). A reading part page
  // opens that question's page instead (nothing to scroll).
  const scrollTarget = group && item && !nav?.review && !readingPaged && !listeningFocus && item.sequence !== members[0] ? item.sequence : null;
  useEffect(() => {
    if (scrollTarget !== null) document.getElementById(`item-${scrollTarget}`)?.scrollIntoView({ block: "start" });
    else window.scrollTo({ top: 0 });
  }, [view, scrollTarget]);
  // A writing task on screen opens a writing process session; the head direction is read only meanwhile.
  const writingPosition = cur && item && !group && !nav?.review && item.content.kind === "WRITING" ? cur.position : null;
  const writingSequence = writingPosition !== null ? (item?.sequence ?? null) : null;
  useEffect(() => {
    const rec = writingRef.current;
    if (!rec || writingPosition === null || writingSequence === null) return;
    rec.open(writingPosition, writingSequence, answersRef.current[writingSequence]?.text ?? "");
    engine?.setGazeListener((cat) => rec.gaze(cat));
    return () => {
      engine?.setGazeListener(null);
      rec.close();
    };
  }, [engine, writingPosition, writingSequence]);
  // The leave question belongs to the screen it was asked on.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLeave(null);
  }, [view]);

  function change(next: ItemAnswer, sequence: number | undefined = item?.sequence) {
    if (!cur || sequence === undefined) return;
    if (typeof next.text === "string") writingRef.current?.change(cur.position, sequence, answersRef.current[sequence]?.text ?? "", next.text);
    answersRef.current = { ...answersRef.current, [sequence]: next };
    setAnswers(answersRef.current);
    const was = pendingRef.current;
    // Another question's unsent draft is not lost by this edit: it goes out first.
    if (was && was.sequence !== sequence) displacedRef.current = [...displacedRef.current, was];
    const p: PendingAnswer = { sectionPosition: cur.position, sequence, answer: next };
    pendingRef.current = p;
    writePending(sessionStore(), token, p);
    setSave("pending");
    if (saveTimer.current) window.clearTimeout(saveTimer.current);
    // Typing waits for a pause; a click is saved almost at once.
    const typed = entersByTyping(shown.find((it) => it.sequence === sequence)?.content);
    saveTimer.current = window.setTimeout(() => void flushRef.current(), was && was.sequence !== sequence ? 0 : typed ? 800 : 300);
  }

  /** Forgets any unsent draft of one question (its answer went out with a commit). */
  function dropDraft(sequence: number) {
    displacedRef.current = displacedRef.current.filter((d) => d.sequence !== sequence);
    const p = pendingRef.current;
    if (p && p.sequence === sequence && cur) {
      pendingRef.current = null;
      clearPending(sessionStore(), token, p);
    }
  }

  /**
   * A recording of the group page started or stopped (`clip`: its first question). The leave question asks while any
   * one plays; the others cannot start meanwhile (`held`).
   */
  function clipActive(clip: number, active: boolean) {
    if (active) activeClips.current.add(clip);
    else activeClips.current.delete(clip);
    audioActiveRef.current = activeClips.current.size > 0;
    if (!audioActiveRef.current) setLeave(null);
  }

  /**
   * Runs `go` unless it would leave a recording before its end (user 2026-12-15, groups.ts `leaveListening`): while a
   * recording plays, or a Teil listening part's recording has not ended (its reading time included), a calm notice
   * says to wait and nothing leaves; only a broken recording asks "leave anyway" (in the bottom bar, never a browser
   * dialog). The section's time running out does not come here.
   */
  function guarded(go: () => void) {
    const part = listeningFocus && listenAudio?.view === view ? listenAudio.audio : null;
    const rule = leaveListening(audioActiveRef.current, part);
    if (rule === "hold") setLeave({ go: null, text: own(part === "stopped" ? "leaveWaitStopped" : "leaveWait") });
    else if (rule === "ask") setLeave({ go, text: own("leaveUnheard") });
    else go();
  }

  /**
   * One step that changes the screen. The body is built when it is sent, from
   * the answer on screen at that moment, so "try again" sends the newest one.
   */
  async function act(path: string, body: () => Record<string, unknown>, again: () => void) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setFailure(null);
    if (saveTimer.current) window.clearTimeout(saveTimer.current);
    saveTimer.current = null;
    try {
      if (inflightRef.current) await inflightRef.current.catch(() => undefined);
      // The writing process log's last seconds go out while the section still takes them (at most 3 s).
      await writingRef.current?.flush();
      const sent = body();
      // A step that does not carry the answer on screen (start, finish) hands in the unsaved draft first.
      if (!("answer" in sent) && (pendingRef.current || displacedRef.current.length > 0)) await flushRef.current();
      const next = await apiSend<CandidateState>(token, path, sent);
      // The step carried the draft of the item it left: that draft is saved now.
      const p = pendingRef.current;
      if (p && p.sectionPosition === sent.sectionPosition && p.sequence === sent.sequence && "answer" in sent) {
        pendingRef.current = null;
        clearPending(sessionStore(), token, p);
      }
      apply(next);
    } catch (err) {
      if (STALE.has(codeOf(err))) await refresh();
      else setFailure({ text: ownNav("actionFailed"), retry: again });
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  function start() {
    if (!cur) return;
    engine?.startPart();
    void act("/exam/section/start", () => ({ sectionPosition: cur.position }), start);
  }

  function goTo(to: MoveTo) {
    if (!cur) return;
    // A group page's drafts are all saved per question as they are made; the move carries none.
    const leaving = group ? null : item;
    void act(
      "/exam/answer/move",
      () => (leaving ? { sectionPosition: cur.position, sequence: leaving.sequence, answer: answersRef.current[leaving.sequence] ?? {}, to } : { sectionPosition: cur.position, to }),
      () => goTo(to),
    );
  }

  /** A move that asks first when it would walk away from a recording that is playing. */
  function goToGuarded(to: MoveTo) {
    if (leavesGroup(members, to)) guarded(() => goTo(to));
    else goTo(to);
  }

  function commit(blank = false) {
    if (!cur || !item) return;
    if (group) {
      void commitGroup(blank);
      return;
    }
    const at = item.sequence;
    void act(
      "/exam/answer/commit",
      () => ({ sectionPosition: cur.position, sequence: at, answer: blank ? {} : (answersRef.current[at] ?? {}) }),
      () => commit(blank),
    );
  }

  /**
   * One-way section, one recording with several questions: each question is
   * committed in turn (the same call per sequence as for a single item); the
   * state after the last one is the next screen.
   */
  async function commitGroup(blank: boolean) {
    if (!cur || !group || busyRef.current) return;
    const sectionPosition = cur.position;
    const sequences = [...members];
    busyRef.current = true;
    setBusy(true);
    setFailure(null);
    if (saveTimer.current) window.clearTimeout(saveTimer.current);
    saveTimer.current = null;
    try {
      if (inflightRef.current) await inflightRef.current.catch(() => undefined);
      let next: CandidateState | null = null;
      for (const sequence of sequences) {
        next = await apiSend<CandidateState>(token, "/exam/answer/commit", {
          sectionPosition,
          sequence,
          answer: blank ? {} : (answersRef.current[sequence] ?? {}),
        });
        dropDraft(sequence);
      }
      if (next) apply(next);
    } catch (err) {
      if (STALE.has(codeOf(err))) await refresh();
      else setFailure({ text: ownNav("actionFailed"), retry: () => void commitGroup(blank) });
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  function finishSection() {
    if (!cur) return;
    void act("/exam/section/submit", () => ({ sectionPosition: cur.position }), finishSection);
  }

  function setFlagHere(sequence: number, flagged: boolean) {
    setState((s) =>
      s.current?.nav
        ? { ...s, current: { ...s.current, nav: { ...s.current.nav, entries: s.current.nav.entries.map((e) => (e.sequence === sequence ? { ...e, flagged } : e)) } } }
        : s,
    );
  }

  async function toggleFlag(sequence: number | undefined = item?.sequence) {
    if (!cur || sequence === undefined || !nav || busyRef.current) return;
    const was = nav.entries.find((e) => e.sequence === sequence)?.flagged ?? false;
    setFlagHere(sequence, !was);
    setFailure(null);
    try {
      await apiSend(token, "/exam/answer/flag", { sectionPosition: cur.position, sequence, flagged: !was });
    } catch (err) {
      setFlagHere(sequence, was);
      if (STALE.has(codeOf(err))) await refresh();
      else setFailure({ text: ownNav("actionFailed"), retry: () => void toggleFlag(sequence) });
    }
  }

  // "Finish section now" (one-way sections) waits eight seconds, so a slip can be undone.
  useEffect(() => {
    if (finishing === null || !cur) return;
    const position = cur.position;
    const id = window.setTimeout(() => {
      if (finishing <= 1) {
        setFinishing(null);
        finishSection();
      } else setFinishing({ position, left: finishing - 1 });
    }, 1000);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [finishing, cur?.position]);

  const recover = snap?.banner?.kind === "recover" ? snap.banner.reason : null;
  const resumeNeeded = proctored && engine && snap?.ready && snap.guarding ? engine.needsResume() : [];
  const blocked = !!recover || resumeNeeded.length > 0;
  // The big warning waits behind a recover panel (one thing at a time); it is never shown in the practice.
  const warning = proctored && !blocked && !inPractice ? (snap?.warning ?? null) : null;
  const covered = blocked || !!warning;

  if (!cur) return null;

  // What the student filled in, per question on screen, as it is now (not as last saved).
  const progressOf = new Map(shown.map((it) => [it.sequence, answerProgress(it.content, answers[it.sequence])]));
  /** The question on a single-question page is answered (its box is blue, else yellow). */
  const itemDone = (() => {
    const p = item ? progressOf.get(item.sequence) : undefined;
    return !!p && p.total > 0 && p.filled === p.total;
  })();
  const sumProgress = [...progressOf.values()].reduce((a, p) => ({ filled: a.filled + p.filled, total: a.total + p.total }), { filled: 0, total: 0 });
  const progress = item ? sumProgress : null;
  const filling = progress ? progressState(progress) : null;
  const entries: NavEntry[] = nav ? nav.entries.map((e) => ({ ...e, ...progressOf.get(e.sequence) })) : [];
  const sequences = entries.map((e) => e.sequence);
  const flaggedAt = (sequence: number) => entries.some((e) => e.sequence === sequence && e.flagged);
  const flaggedHere = !!item && flaggedAt(item.sequence);
  const counts = reviewCounts(entries);
  const finishParts = finishSummaryParts(counts);
  const finishLeft = finishParts.length
    ? `${finishParts.map(({ part, count }) => n(part === "empty" ? "confirmFinishEmpty" : part === "partial" ? "confirmFinishPartial" : "confirmFinishFlagged", { count })).join(", ")}.`
    : n("confirmFinishAllDone");
  const finishBody = `${finishLeft} ${n("confirmFinishNoReturn")}`;
  const inputsOff = busy || timeUp;
  // The question screens with a text, a group or a task use the computer's width (WIDE, 1280px, the bars as wide): from
  // lg two columns in the page's one scroll (owner 2026-12-10: never two scrolling panes), the text or task on the start
  // side and its questions or answer on the end side, the shorter one sticking when it fits (SplitRow). Below lg they
  // are one column. A question without a text keeps the narrow column. A Teil reading part page is the exception since
  // 2026-12-11: fixed panes, only its text scrolls, its questions in pages (ReadingPartPage).
  const clozeHere = item?.content.kind === "GAP" && !!item.content.cloze;
  // Writing and speaking: the task beside its answer box or recorder (item-parts.tsx TASK_SPLIT).
  const taskSplit = item?.content.kind === "WRITING" || item?.content.kind === "SPEAKING";
  // A reading text beside the question; a writing or speaking task keeps its source text in its own task column.
  const readingAbove = item?.stimulus?.kind === "READING" && !taskSplit;
  // A writing task on its own page (WritingTask, user 2026-12-11); one with a recording as its source keeps the old page.
  const writingPage = state.step === "ITEM" && !nav?.review && !group && item?.content.kind === "WRITING" && item.stimulus?.kind !== "LISTENING";
  // The pages that fill the window between the bars themselves (fillHeight): the bottom bar draws no spacer under them.
  // A multiple-choice cloze without a text of its own on its own page: the letter beside its answer sheet (ClozePage).
  const clozePage = state.step === "ITEM" && !nav?.review && !group && clozeHere && !item?.stimulus;
  // A word bank (one box of words, each used once) on the same kind of page: its letter and its box always in view, and
  // its reading text (an advert) beside them when it has one (WordBankItem). One with a recording keeps the old page.
  const bankHere = item?.content.kind === "GAP" && !!item.content.pool && !item.content.attached && !item.content.cloze && item.content.layout !== "FORM";
  const bankPage = state.step === "ITEM" && !nav?.review && !group && bankHere && (!item?.stimulus || item.stimulus.kind === "READING");
  // A spoken monologue on its own page too (user 2026-12-14, "everything at a glance"): the task card beside the recorder
  // and the notes (MediaItems SpeakingPanes). A dialogue keeps its own page (DialogTask).
  const speakingPage = state.step === "ITEM" && !nav?.review && !group && item?.content.kind === "SPEAKING" && !item.content.dialog;
  // A reading question outside a Teil part (pool level check and placement, course tests; user 2026-12-14: "every screen
  // must be this understandable"): the Teil reading page's frame, its text and its question each in a pane of its own.
  const readingPage = state.step === "ITEM" && !nav?.review && !group && readingAbove && !clozeHere && !bankHere;
  // A gap text of its own (a C-test, an open cloze, a sentence with gaps) fills the window too: the text in one white
  // card that scrolls inside its pane, a C-test's box of word parts sticking to the pane's foot.
  const gapPage =
    state.step === "ITEM" && !nav?.review && !group && item?.content.kind === "GAP" && !clozeHere && !bankHere && item.content.layout !== "FORM" && !item.stimulus;
  // A recording's page outside a Teil part fills the window the same way: its player column and its questions in panes.
  const listeningGroupPage = state.step === "ITEM" && !nav?.review && !!group && !!item && listeningPage && !listeningFocus;
  const fillsWindow = readingPaged || listeningFocus || writingPage || clozePage || bankPage || speakingPage || readingPage || listeningGroupPage || gapPage;

  // A Teil reading page's questions in page order, each with its text (block, keyed by its first question), and the
  // question pages the page measured for them (one page per text until it has). Next and Back walk these pages first.
  const readingOrder =
    readingPaged && group
      ? (blocks ?? [{ sequences: group.map((g) => g.sequence) }]).flatMap((b) => {
          const its = group.filter((g) => b.sequences.includes(g.sequence));
          const key = String(its[0]?.sequence ?? b.sequences[0]);
          return its.map((g) => ({ sequence: g.sequence, block: key }));
        })
      : [];
  const readingKey = readingOrder.map((b) => `${b.sequence}:${b.block}`).join(",");
  const readingPages = readingPaged ? (paging?.key === readingKey ? paging.pages : pagesByBlock(readingOrder)) : [];
  const pageCurrent = pageAnchor?.view === view ? pageAnchor.sequence : (item?.sequence ?? 0);
  const pageAt = pageIndexOf(readingPages, pageCurrent);
  const pageBefore = readingPaged && pageAt > 0 ? readingPages[pageAt - 1][0] : null;
  const pageAfter = readingPaged && pageAt < readingPages.length - 1 ? readingPages[pageAt + 1][0] : null;
  // What has been on screen: the pages opened before, and the one shown now.
  const seen = new Set([...(seenPages?.key === readingKey ? seenPages.sequences : []), ...(readingPages[pageAt] ?? [])]);
  const unseen = readingPaged ? unseenPages(readingPages, seen) : [];
  /** `focus`: a jump from the card row, so the page scrolls to the question and rings it (ReadingPartPage `focus`). */
  const openPage = (sequence: number, focus = false) => {
    setSeenPages({ key: readingKey, sequences: [...seen, ...(readingPages[pageIndexOf(readingPages, sequence)] ?? [])] });
    setPageAnchor({ view, sequence, ...(focus ? { at: Date.now() } : {}) });
  };
  /**
   * Leaves the part (`go`) unless a question page of it was never opened (user rule 2026-12-11): then the first such
   * page opens instead, and a notice says which questions were not seen.
   */
  const leavePart = (go: () => void) => {
    if (unseen.length === 0) return go();
    openPage(unseen[0][0]);
    setPageNotice({ view, text: t("unseenQuestions", { list: numbersText(unseen.flat().map(numberOf)) }) });
  };
  /** Next is softly ringed while a question page of the part is still unseen, or once a listening part's recording has ended. */
  const nudgeNext = unseen.length > 0 || (listeningFocus && listenAudio?.view === view && listenAudio.audio === "ended");
  /** The questions a Teil listening part page shows now (the bottom strip frames them). */
  const listenCurrent = listeningFocus && listenShown?.view === view && listenShown.sequences.length > 0 ? listenShown.sequences : null;

  // Time-up text is a floating notice (timeUpNotice), never a line in the bar.
  const hint =
    timeUp
      ? null
      : filling === "PARTIAL" && progress && progress.total > 1
        ? group && progressOf.size > 1
          ? n("groupPartialHint", {
              done: [...progressOf.values()].filter((p) => p.total > 0 && p.filled === p.total).length,
              total: progressOf.size,
            })
          : n("partialHint", { filled: progress.filled, total: progress.total })
        : save === "saved"
          ? t("autosaved")
          : null;

  // Floating warnings: they sit over the page just above the bottom bar and add no height to it. They warn, so they are
  // in the student's own language on the German question screen (StudentLanguage).
  const noticeAction = "ms-2 min-h-9 font-semibold underline underline-offset-2";
  const failureNotice = failure ? (
    <Notice role="alert" className="max-w-[640px] shadow-panel">
      {failure.text}
      <button type="button" onClick={failure.retry} className={noticeAction}>
        {own("retry")}
      </button>
    </Notice>
  ) : save === "failed" ? (
    <Notice role="alert" className="max-w-[640px] shadow-panel">
      {ownNav("saveFailed")}
      <button type="button" onClick={() => void flush()} className={noticeAction}>
        {own("retry")}
      </button>
    </Notice>
  ) : null;
  // Said just above the bar, where the student pressed: wait for the recording (one OK, calm), or, only for a broken
  // recording, leave anyway or stay.
  const leaveGo = leave?.go ?? null;
  const leaveNotice = !leave ? null : leaveGo === null ? (
    <Notice role="status" className="max-w-[640px] shadow-panel">
      {leave.text ?? own("leaveWait")}
      <button type="button" onClick={() => setLeave(null)} className={noticeAction}>
        {own("leaveWaitOk")}
      </button>
    </Notice>
  ) : (
    <Notice role="alert" className="max-w-[640px] shadow-panel">
      {leave.text ?? own("leavePlaying")}
      <button
        type="button"
        onClick={() => {
          setLeave(null);
          leaveGo();
        }}
        className={noticeAction}
      >
        {own("leaveAnyway")}
      </button>
      <button type="button" onClick={() => setLeave(null)} className={noticeAction}>
        {own("leaveStay")}
      </button>
    </Notice>
  );
  const timeUpNotice = timeUp ? (
    <Notice role="status" className="max-w-[640px] shadow-panel">
      {ownNav("timeUpSaving")}
    </Notice>
  ) : null;
  const inOwnLanguage = (notice: React.ReactNode) => (notice ? <StudentLanguage>{notice}</StudentLanguage> : null);

  /**
   * The number a question of the group page is shown with: its place in its Teil part, or in the section without parts
   * (navigable, partNumber), or after the answered ones.
   */
  const numberOf = (sequence: number) => (nav ? partNumber(entries, sequence) : cur.answered + Math.max(0, (group ?? []).findIndex((g) => g.sequence === sequence)) + 1);
  /** How many questions "Question 2 of 5" counts: those of the question's part, or of the section without parts. */
  const totalOf = (sequence: number) => {
    const part = entries.find((e) => e.sequence === sequence)?.part;
    return part ? entries.filter((e) => e.part === part).length : entries.length;
  };
  // The bar's "Question 3 of 20" text; only an open question shows it.
  const counter =
    state.step !== "ITEM"
      ? ""
      : nav?.review
        ? n("reviewTitle")
        : nav && item
          ? group && members.length > 1
            ? t("questionRangeOf", { from: numberOf(memberRange(members).from), to: numberOf(memberRange(members).to), total: totalOf(item.sequence) })
            : t("questionOf", { n: numberOf(item.sequence), total: totalOf(item.sequence) })
          : group && members.length > 1
            ? cur.itemTotal
              ? t("questionRangeOf", { from: cur.answered + 1, to: cur.answered + members.length, total: cur.itemTotal })
              : t("questionRange", { from: cur.answered + 1, to: cur.answered + members.length })
            : cur.itemTotal
              ? t("questionOf", { n: cur.answered + 1, total: cur.itemTotal })
              : t("question", { n: cur.answered + 1 });

  /** A group page's questions under one text or recording, in order. */
  const blockItems = (b: { sequences: number[] }) => (group ?? []).filter((g) => b.sequences.includes(g.sequence));
  /** A Teil listening part page: its recordings in order, each with the questions asked about it (ListeningFocusPage). */
  const partBlocks: PartBlock[] | null =
    listeningFocus && group && blocks
      ? blocks
          .map((b) => blockItems(b))
          .filter((its) => its.length > 0)
          .map((its) => ({ items: its, clip: listeningOf(its.find((g) => listeningOf(g)) ?? its[0]) }))
      : null;
  /**
   * The questions in the order the page shows them: by text or recording on a Teil part page (a question under the
   * text it is asked about, owner 2026-12-10), else in sequence.
   */
  const pageOrder = group && blocks ? blocks.flatMap(blockItems) : (group ?? []);
  /**
   * A Teil reading part page (ReadingPartPage, approved 2026-12-11): each text of the part (a text two sets share once)
   * with the questions asked about it, in page order; one text and its questions are on screen at a time. A question
   * under no text is a block without one.
   */
  const readingBlocks: Array<ReadingPartBlock & { its: CandidateItem[] }> =
    group && !listeningPage
      ? (blocks ?? [{ sequences: group.map((g) => g.sequence) }]).map((b) => {
          const its = blockItems(b);
          const first = its[0];
          const stimulus = first?.stimulus?.kind === "READING" ? first.stimulus : null;
          // A text-insertion item draws its gaps in the text, as on its own page.
          const m = stimulus ? its.find((g) => g.content.kind === "MATCHING") : undefined;
          // A text's one true/false item: its statements may be answered in the heads of the text's cards (statement-cards.ts).
          const v = stimulus && its.length === 1 && first.content.kind === "TFNG" ? first : undefined;
          return {
            key: String(first?.sequence ?? b.sequences[0]),
            its,
            items: its,
            stimulus,
            match: m ? { item: m, answer: answers[m.sequence] ?? {}, onChange: (a: ItemAnswer) => change(a, m.sequence), disabled: inputsOff } : undefined,
            verdict: v ? { item: v, answer: answers[v.sequence] ?? {}, onChange: (a: ItemAnswer) => change(a, v.sequence), disabled: inputsOff } : undefined,
          };
        })
      : [];
  /** A text's letter within the part (A, B, ...), counting texts only. */
  const letters = new Map(readingBlocks.filter((b) => b.stimulus).map((b, i) => [b.key, textLetter(i)]));
  const letterOf = (key: string) => letters.get(key) ?? null;
  /**
   * The set instruction the line over a reading page says for the text on screen: the one of the set its first
   * question belongs to (unless that question's prompt already says it all).
   */
  const lineInstructionOf = (b: { items: CandidateItem[] }): string | null => {
    const first = b.items[0];
    const instruction = first?.part?.instruction ?? "";
    return first?.part && partInstructionShown(first.part, first.prompt) && instruction.trim() ? instruction : null;
  };
  /**
   * When the first question's prompt says the set's instruction and more (headings to texts: "Lesen Sie die Texte ...
   * Welche Überschrift passt?"), the line over a reading page says that prompt, so the part's name never stands alone
   * there (UX review 2026-12-14); the question then does not say it again.
   */
  const promptLineOf = (b: { items: CandidateItem[] }): string | null => {
    const first = b.items[0];
    if (!first?.part || !first.part.instruction.trim() || !first.prompt.trim()) return null;
    return partInstructionShown(first.part, first.prompt) ? null : first.prompt;
  };
  const readingLineOf = (b: { items: CandidateItem[] }): string | null => lineInstructionOf(b) ?? promptLineOf(b);
  /**
   * The line over a Teil listening page. Over picture matching (user 2026-12-14: "I don't understand what to do") it
   * says only the question and what to do, one short line: the recording sentences go (the player says them) and the
   * worked example goes to its picture's tile.
   */
  const listenLineOf = (b: { items: CandidateItem[] }): string | null => {
    const line = lineInstructionOf(b);
    return line && b.items[0] && listenRowKind(b.items[0]) === "picture" ? pictureLine(line) : line;
  };
  const blockOfItem = new Map(readingBlocks.flatMap((b) => b.its.map((g) => [g.sequence, b] as const)));
  /** Each set's instruction, said once above the set's first question, or above its text when the set opens there (`instructionsAbove`). */
  const setInstructions = blocks ? instructionsAbove(pageOrder) : new Map<number, { instruction: string; prompt: string }>();
  const instructionBlock = (opens: { instruction: string; prompt: string } | undefined, className?: string) =>
    opens && partInstructionShown(opens, opens.prompt) ? (
      <div lang="de" className={className} data-role="set-instruction">
        <Instruction text={opens.instruction} />
      </div>
    ) : null;

  /** A Teil part page names the part once at the top; each set's instruction stands above its own first question. */
  const groupHeader = (className: string) =>
    group?.[0]?.part ? <PartHeader part={group[0].part} prompt={group[0].prompt} instructions={blocks ? [] : undefined} className={className} /> : null;

  /**
   * One question of a group page: its set's instruction when it opens the set (unless the page said it above the text,
   * `instructionAbove`), its heading and the question. `prev`: the question shown before it under the same text, whose
   * prompt it does not repeat (default: the one before it on the page). `backFor`: the text it is asked about, for the
   * page's back button.
   */
  const groupQuestion = (
    g: CandidateItem,
    separated: boolean,
    o: {
      backFor?: string;
      instructionAbove?: boolean;
      promptAbove?: boolean;
      prev?: CandidateItem | null;
      bare?: "number" | "hidden";
      answersInText?: boolean;
      /** A Teil listening page: the question as one compact row (ListeningQuestion), no header or instruction of its own. */
      listening?: boolean;
    } = {},
  ) => {
    const at = pageOrder.findIndex((x) => x.sequence === g.sequence);
    const prev = o.prev !== undefined ? o.prev : at > 0 ? pageOrder[at - 1] : null;
    if (o.listening) {
      const p = progressOf.get(g.sequence);
      return (
        <section
          key={g.sequence}
          id={`item-${g.sequence}`}
          aria-labelledby={`item-${g.sequence}-label`}
          className="scroll-mt-24"
          // The bottom bar's Mark marks the question last touched on the page.
          onFocusCapture={() => setListenTouched(g.sequence)}
        >
          {o.instructionAbove ? null : instructionBlock(setInstructions.get(g.sequence), "mb-2")}
          <ListeningQuestion
            item={g}
            number={numberOf(g.sequence)}
            label={t("question", { n: numberOf(g.sequence) })}
            labelId={`item-${g.sequence}-label`}
            headingRef={g.sequence === item?.sequence ? headingRef : undefined}
            answer={answers[g.sequence] ?? {}}
            onChange={(a) => change(a, g.sequence)}
            disabled={inputsOff}
            done={!!p && p.total > 0 && p.filled === p.total}
            flagged={!!nav && flaggedAt(g.sequence)}
            hidePrompt={!!prev && prev.prompt === g.prompt}
            // People to statements (B2 Hören 1, one question per recording, the same statements in each): a statement a
            // person of another recording holds is dashed and names them.
            heldElsewhere={listenRowKind(g) === "speakers" ? heldInOthers(g, pageOrder.map((x) => ({ item: x, answer: answers[x.sequence] }))) : undefined}
            fallback={
              <ItemView
                key={g.sequence}
                item={g}
                answer={answers[g.sequence] ?? {}}
                onChange={(a) => change(a, g.sequence)}
                disabled={inputsOff}
                hidePrompt={!!prev && prev.prompt === g.prompt}
              />
            }
          />
        </section>
      );
    }
    return (
      <section
        key={g.sequence}
        id={`item-${g.sequence}`}
        data-back-for={o.backFor}
        aria-labelledby={`item-${g.sequence}-label`}
        className={cn("scroll-mt-24", separated && "border-t border-line pt-8")}
      >
        {o.instructionAbove ? null : instructionBlock(setInstructions.get(g.sequence), "mb-5")}
        {o.bare === "number" && g.content.kind !== "TFNG" && g.content.kind !== "MATCHING" ? (
          // A white question card's small number line also carries its state pill (colour rule, user 2026-12-14): the card
          // stays white, the pill says "Empty" (yellow) or "Answered" (blue). Rows of their own (true/false, matching) show it per row.
          <div className="mb-1.5 flex items-center justify-between gap-3">
            <h2
              id={`item-${g.sequence}-label`}
              ref={g.sequence === item?.sequence ? headingRef : undefined}
              tabIndex={-1}
              className="tnum font-exam-head text-[15px] font-semibold text-ex-soft outline-none"
            >
              {t("question", { n: numberOf(g.sequence) })}
            </h2>
            {(() => {
              const p = progressOf.get(g.sequence);
              const done = !!p && p.total > 0 && p.filled === p.total;
              return (
                <span className={statePill(done)} data-role="question-state">
                  {done ? <Check aria-hidden className="size-3.5" strokeWidth={3} /> : null}
                  {shell(done ? "cardAnswered" : "cardEmpty")}
                </span>
              );
            })()}
          </div>
        ) : o.bare ? (
          // A Teil reading page (lead review 2026-12-14): the item card row and the chips carry the number, the filled
          // count and Mark, so the question has no header row. A part of several questions keeps a small number line;
          // a part of one question says it to a screen reader only. The heading stays the step's focus target.
          <h2
            id={`item-${g.sequence}-label`}
            ref={g.sequence === item?.sequence ? headingRef : undefined}
            tabIndex={-1}
            className={cn(
              "tnum outline-none",
              o.bare === "number" ? "mb-1.5 font-exam-head text-[15px] font-semibold text-ex-soft" : "sr-only",
            )}
          >
            {t("question", { n: numberOf(g.sequence) })}
          </h2>
        ) : (
        <ItemHeading
          variant="group"
          id={`item-${g.sequence}-label`}
          label={t("question", { n: numberOf(g.sequence) })}
          progress={progressOf.get(g.sequence)}
          headingRef={g.sequence === item?.sequence ? headingRef : undefined}
          flagged={flaggedAt(g.sequence)}
          flagBusy={busy}
          onToggleFlag={nav ? () => void toggleFlag(g.sequence) : undefined}
        />
        )}
        <ItemView
          key={g.sequence}
          item={g}
          answer={answers[g.sequence] ?? {}}
          onChange={(a) => change(a, g.sequence)}
          disabled={inputsOff}
          // The page's line over the panes says it (`promptAbove`), or the question before it on the page did.
          hidePrompt={!!o.promptAbove || (!!prev && prev.prompt === g.prompt)}
          answersInText={o.answersInText}
        />
      </section>
    );
  };

  /** The chosen answer of a question on this screen, when it is one short thing (the item cards show it). */
  const previewOf = (sequence: number) => {
    const it = shown.find((g) => g.sequence === sequence);
    return it ? answerPreview(it.content, answers[sequence]) : null;
  };
  /** A question of the section, from the item cards, the chips or the number strip: a page of this screen opens in place. */
  const jumpTo = (s: number) => {
    if (readingPaged && members.includes(s)) openPage(s, true);
    else if (listeningFocus && members.includes(s)) listenHandle.current?.open(s);
    else if (nav) {
      // The same screen again: it waves now; another screen waves when it is drawn (the effect on `view`).
      if (s === item?.sequence) return waveQuestionHere();
      waveOnArrival.current = true;
      window.setTimeout(() => (waveOnArrival.current = false), 3000);
      goToGuarded(s);
    } else {
      const box = document.getElementById(`item-${s}`);
      if (!box) return;
      const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const margin = parseFloat(getComputedStyle(box).scrollMarginTop) || 0;
      const moves = Math.abs(box.getBoundingClientRect().top - margin) > 2;
      box.scrollIntoView({ block: "start", behavior: still ? "auto" : "smooth" });
      waveWhenSettled(box, document, moves && !still);
    }
  };
  /** The questions the screen shows now: a reading page's question page, a listening part's text, else the page's. */
  const onScreen = readingPaged ? (readingPages[pageAt] ?? members) : (listenCurrent ?? members);
  const entryOf = (sequence: number | null) => entries.find((e) => e.sequence === sequence);
  const partLabel = (id: string) => sectionHere?.parts?.find((p) => p.id === id)?.label ?? teilPartLabelOf(id);
  const questionScreen = state.step === "ITEM" && !nav?.review && !!item;
  /** The questions whose recording sounds now (a listening page): their cards wear the small sound mark. */
  const playingHere = listenPlaying?.view === view ? listenPlaying.sequences : [];
  // A Teil listening page has the card row too (user 2026-12-15, over the 2026-12-14 "no card row"): a click opens that
  // question's text, and the cards of the text being played wear a sound mark.
  const cards = questionScreen
    ? itemCards({
        entries,
        sequence: item?.sequence ?? null,
        members,
        current: onScreen,
        progressOf: (sq) => progressOf.get(sq),
        previewOf,
        numberOf,
        playing: playingHere,
      })
    : [];
  const chips = nav ? teilChips(entries, nav.review ? null : (item?.sequence ?? null), sectionHere?.parts) : [];
  // A single question of a navigable section carries the Mark toggle in the card row, or beside Back without one; a
  // group page's questions carry theirs in their own headings.
  // A Teil reading page has no question header rows (lead review 2026-12-14): Mark is in the card row (or beside Back)
  // too, for the question the page was opened on (a card click opens its page on that question), else its first one.
  const pageShown = readingPages[pageAt] ?? [];
  // A Teil listening page: the question last touched among those on screen, else the first one on screen.
  const markSequence = readingPaged
    ? pageShown.includes(pageCurrent)
      ? pageCurrent
      : (pageShown[0] ?? null)
    : listeningFocus
      ? listenTouched !== null && onScreen.includes(listenTouched)
        ? listenTouched
        : (onScreen[0] ?? null)
      : null;
  const singleMark =
    questionScreen && nav && !group
      ? { flagged: flaggedHere, busy, onToggle: () => void toggleFlag() }
      : questionScreen && nav && markSequence !== null
        ? { flagged: flaggedAt(markSequence), busy, onToggle: () => void toggleFlag(markSequence) }
        : null;
  // A Teil that is one matching question (headings to texts, situations to adverts) has a card per row instead (lead
  // review 2026-12-14): its texts or situations, the current one the row being answered.
  // A matching question whose rows each have their own list gets a card per row too (user 2026-12-15).
  // A Teil listening part of one matching question (who says what, pictures to people) gets a card per row as well
  // (user 2026-12-15: the card row on every listening part), named as its rows are numbered; a click brings the row into view.
  const listenMatch =
    listeningFocus && cards.length === 0 && group?.length === 1 && rowsMatch(group[0]) && matchRowLabel(group[0], 1, 0) !== null ? group[0] : null;
  const matchItem = readingPaged && cards.length === 0 && group?.length === 1 && (readingMatch(group[0]) || rowsMatch(group[0])) ? group[0] : listenMatch;
  // A Teil reading page says its part and instruction at the start of the card row (user 2026-12-15), not over the panes.
  const readingLeadBlock = readingPaged ? blockOfItem.get(readingPages[pageAt]?.[0] ?? pageCurrent) : undefined;
  const readingLead = readingLeadBlock ? <PartLine label={group?.[0]?.part?.label ?? null} instruction={readingLineOf(readingLeadBlock)} /> : null;
  const itemRow =
    cards.length > 0 ? (
      <ItemCardRow cards={cards} disabled={busy} onJump={jumpTo} mark={singleMark} lead={readingLead} />
    ) : matchItem ? (
      <MatchCardRow
        item={matchItem}
        answer={answers[matchItem.sequence]}
        disabled={busy}
        mark={singleMark}
        lead={readingLead}
        {...(listenMatch
          ? {
              playing: playingHere.includes(listenMatch.sequence),
              rowName: (i: number) => t("question", { n: matchRowLabel(listenMatch, numberOf(listenMatch.sequence), i) ?? String(i + 1) }),
              onPick: (rowId: string) => listenHandle.current?.showRow(rowId),
            }
          : {})}
      />
    ) : null;
  const notices =
    failureNotice || leaveNotice || timeUpNotice ? (
      <StudentLanguage>
        {failureNotice}
        {leaveNotice}
        {timeUpNotice}
      </StudentLanguage>
    ) : null;
  const savedNote = save === "saved" ? t("autosaved") : null;
  const middleOf = (current: boolean) =>
    chips.length > 0 ? (
      <TeilChips chips={current ? chips : chips.map((c) => ({ ...c, current: false }))} disabled={busy} onJump={jumpTo} />
    ) : nav && current ? (
      <NavStrip entries={entries} current={onScreen} disabled={busy} compact onJump={jumpTo} onReview={null} />
    ) : null;

  let footer: React.ReactNode = null;
  if (state.step === "ITEM" && nav?.review) {
    footer = (
      <ExamBottomBar
        spacer={!fillsWindow}
        back={{ label: n("backToQuestions"), onClick: () => (busyRef.current ? undefined : goTo(sequences[sequences.length - 1])) }}
        middle={middleOf(false)}
        primary={{ kind: "button", id: "finish-section", label: n("finishSection"), busy, busyLabel: t("saving"), onClick: () => setConfirm("finish") }}
        notice={inOwnLanguage(timeUpNotice || failureNotice)}
      />
    );
  } else if (state.step === "ITEM" && nav && item) {
    // A recording's questions are one page: next and previous step over the whole group. On a Teil reading page they
    // first walk its question pages, and only after the last one leave the part.
    const prev = prevBeforeGroup(sequences, members);
    const next = nextAfterGroup(sequences, members);
    const partNow = entryOf(item.sequence)?.part ?? null;
    const partNext = next !== null ? (entryOf(next)?.part ?? null) : null;
    const step = nextStep({
      pageAfter,
      letterNow: letterOf(blockOfItem.get(pageCurrent)?.key ?? ""),
      letterAfter: pageAfter !== null ? letterOf(blockOfItem.get(pageAfter)?.key ?? "") : null,
      next,
      partNow,
      partNext: partNext ? { id: partNext, label: partLabel(partNext) } : null,
      numberOf,
    });
    const nextLabel =
      step.kind === "finish"
        ? n("finishSection")
        : shell("nextTo", {
            name: step.kind === "text" ? shell("textName", { letter: step.letter }) : step.kind === "part" ? step.label : t("question", { n: step.number }),
          });
    footer = (
      <ExamBottomBar
        spacer={!fillsWindow}
        back={{
          label: n("back"),
          disabled: prev === null && pageBefore === null,
          onClick: () => (pageBefore !== null ? openPage(pageBefore) : busyRef.current || prev === null ? undefined : goToGuarded(prev)),
        }}
        lead={singleMark && !itemRow ? <MarkToggle {...singleMark} /> : null}
        middle={middleOf(true)}
        saved={savedNote}
        primary={{
          kind: "button",
          id: "next-item",
          label: nextLabel,
          busy,
          busyLabel: t("saving"),
          onClick: () => (pageAfter !== null ? openPage(pageAfter) : leavePart(() => goToGuarded(next ?? "REVIEW"))),
          tone: nudgeNext ? "nudge" : undefined,
        }}
        status={save === "saving" ? t("saving") : save === "saved" ? t("autosaved") : null}
        notice={notices}
      />
    );
  } else if (state.step === "ITEM" && item && progress) {
    const skip = () => (busyRef.current ? undefined : guarded(() => setConfirm("skip")));
    const saveAndGo = () => leavePart(() => guarded(() => (filling === "PARTIAL" ? setConfirm("partial") : commit())));
    // A speaking question's bar follows its recorder (nothing to skip while it prepares or records); any other one-way question keeps "save and continue".
    const speakingBar =
      item.content.kind === "SPEAKING"
        ? speakingFooter({
            mode: speakingBarMode(speakingPhase?.sequence === item.sequence ? speakingPhase.phase : initialSpeakingPhase(item.takesUsed)),
            filled: progress.filled > 0,
            hasNext: cur.itemTotal === null || cur.answered + 1 < cur.itemTotal,
            busy,
            t,
            onSkip: skip,
            onSave: saveAndGo,
            dialog: !!item.content.dialog,
          })
        : null;
    footer = (
      <ExamBottomBar
        spacer={!fillsWindow}
        // A Teil reading page in a one-way section walks its question pages before it saves the part.
        back={pageBefore !== null ? { label: n("back"), onClick: () => openPage(pageBefore) } : null}
        middle={
          <div className="flex min-w-0 items-center gap-4 text-[15px]">
            <span className="tnum truncate text-ex-soft">{counter}</span>
            <button
              type="button"
              disabled={busy || finishing !== null}
              // Finishing the section early leaves a listening page too: never before its recording has ended.
              onClick={() => guarded(() => setFinishing({ position: cur.position, left: 8 }))}
              className="shrink-0 whitespace-nowrap text-[14px] text-ex-soft underline underline-offset-2 hover:text-ex-ink disabled:cursor-not-allowed"
            >
              {t("finishEarly")}
            </button>
          </div>
        }
        reason={hint}
        secondary={speakingBar ? speakingBar.secondary : { kind: "button", id: "skip-item", label: t("skip"), onClick: skip }}
        primary={
          speakingBar
            ? speakingBar.primary
            : pageAfter !== null
              ? { kind: "button", id: "next-page", label: n("next"), onClick: () => openPage(pageAfter), tone: "nudge" }
              : {
                  kind: "button",
                  id: "save-next",
                  label: t("saveNext"),
                  busy,
                  busyLabel: t("saving"),
                  waitReason: progress.filled === 0 ? t("answerFirst") : null,
                  onClick: saveAndGo,
                }
        }
        status={save === "saving" ? t("saving") : null}
        notice={notices}
      />
    );
  }

  return (
    <ImageSrcContext.Provider value={{ token, position: cur.position }}>
    {/* The open matching row a Teil reading page shares with its card row in the top bar (MatchCardRow). */}
    <MatchUiProvider scope={members[0] ?? item?.sequence ?? -1}>
    {/* German on a question screen, else the student's language; what warns or explains stays in theirs (StudentLanguage). */}
    <ExamChromeLanguage german={german}>
    <div className="exam-theme relative min-h-dvh" lang={german ? EXAM_CHROME_LOCALE : undefined} dir={german ? "ltr" : undefined}>
      <ExamTopBar
        inQuestion={state.step === "ITEM"}
        sectionName={sec(cur.section)}
        sections={state.sections.map((x) => ({ key: String(x.position), name: sec(x.section), current: x.position === cur.position }))}
        examTitle={examLevelName}
        showLanguagePicker={state.step === "SECTION_INTRO" && !inPractice}
        lang={lang}
        locales={locales}
        proctored={proctored}
        recLabel={recLabel}
        screenShare={(snap?.policy ?? policy).screenShare}
        remainingMs={clock.remainingMs}
        sectionMs={(state.sections.find((x) => x.position === cur.position)?.minutes ?? 0) * 60_000}
        token={token}
        sectionPosition={cur.position}
        onWatchTutorial={() => setReplayFor(cur.position)}
        // The "A A A" control: only where it changes something, a Teil reading or listening part page and a writing task's text.
        textSize={readingPaged || listeningFocus || readingPage || (writingPage && item?.stimulus?.kind === "READING") ? { value: textSize, onChange: chooseTextSize } : undefined}
        itemRow={itemRow}
      />
      {/* The help (how-it-works video) explains, and the proctoring overlays warn: both in the student's own language. */}
      <StudentLanguage>
        <TutorialReplay section={cur.section} open={replayFor === cur.position && state.step === "ITEM" && !timeUp} onOpenChange={(o) => setReplayFor(o ? cur.position : null)} />
      </StudentLanguage>

      {blocked ? (
        <StudentLanguage>
          <RecoverPanel reasons={recover ? [recover] : resumeNeeded} resume={!recover && engine?.startedFrom === "exam"} />
        </StudentLanguage>
      ) : null}

      {warning ? (
        <StudentLanguage>
          <CheatWarning
            warning={warning}
            timeLeft={state.step === "ITEM" ? formatCountdown(clock.remainingMs) : null}
            onAcknowledge={() => engine?.acknowledgeWarning()}
          />
        </StudentLanguage>
      ) : null}

      <div ref={pageRef} inert={covered} className={cn(covered && "pointer-events-none select-none blur-[3px]")}>
        {state.step === "SECTION_INTRO" && warmHere.phase === "practice" ? (
          <WarmupPractice
            section={cur.section}
            textKinds={sectionHere?.textKinds ?? NO_KINDS}
            step={warmHere.step}
            maxPlays={state.maxPlays}
            position={cur.position}
            onNext={() => warmDo({ type: "next", total: practiceFor(cur.section, sectionHere?.textKinds).length })}
            onLeave={() => warmDo({ type: "leave" })}
          />
        ) : state.step === "SECTION_INTRO" ? (
          <SectionIntro
            sections={state.sections}
            cur={cur}
            maxPlays={state.maxPlays}
            mode={state.mode}
            claimedLevel={state.claimedLevel}
            teil={state.teil}
            clipboardBlock={policy.clipboardBlock}
            warmHere={warmHere}
            warmDo={warmDo}
            busy={busy}
            onStart={start}
            failure={failure}
            headingRef={headingRef}
            noted={partNote?.position === cur.position && partNote.noted}
          />
        ) : nav?.review ? (
          <ReviewScreen entries={entries} disabled={busy} onJump={(s) => goTo(s)} headingRef={headingRef} parts={sectionHere?.parts} previewOf={previewOf} />
        ) : partBlocks && item ? (
          // A Teil listening part in focus mode (approved 2026-12-11, ListeningFocusPage): one recording for the whole
          // part; only the questions of the text being heard are on screen, and the screen moves on with the recording.
          <MatchUiScope scope={members[0]}>
            <ListeningFocusPage
              key={`part-${members[0]}`}
              token={token}
              sectionPosition={cur.position}
              lineInstruction={listenLineOf}
              blocks={partBlocks}
              engine={engine}
              onActiveChange={(active) => clipActive(members[0], active)}
              onStatus={({ audio }) => setListenAudio({ view, audio })}
              onShown={(sequences) => setListenShown({ view, sequences })}
              onPlaying={(sequences) => setListenPlaying({ view, sequences })}
              handle={listenHandle}
              textSize={textSize}
              numberOf={numberOf}
              isDone={(s) => {
                const p = progressOf.get(s);
                return !!p && p.total > 0 && p.filled === p.total;
              }}
              renderQuestion={(g, prev) => {
                const said = lineInstructionOf(partBlocks.find((b) => b.items.includes(g)) ?? { items: [g] });
                return groupQuestion(g, false, { prev, listening: true, instructionAbove: !!said && setInstructions.get(g.sequence)?.instruction === said });
              }}
              storageKey={`${gateKey(token, cur.position, members[0])}.reading`}
            />
          </MatchUiScope>
        ) : group && item && listeningPage ? (
          // One page per recording: the player stays in view on the left, all its questions are on the right.
          (() => {
            // The group's copy of the question: on a Teil part page its plays left already count a shared recording's twins.
            const holder = group.find((g) => g.sequence === item.sequence && listeningOf(g)) ?? group.find((g) => listeningOf(g)) ?? item;
            const clip = listeningOf(holder)!;
            // Outside a Teil part (pool level check and placement, course tests; user 2026-12-14: "every screen must be
            // this understandable") the page fills the window like the Teil pages: the player column and the questions
            // each scroll inside their own pane, the questions as white cards with the "more below" cue.
            return (
              <ClozePage header={groupHeader("mb-3")} answerId={`item-${members[0]}-answer`}>
                <div
                  data-role="listening-group"
                  className="grid min-h-0 flex-1 grid-cols-1 grid-rows-[auto_minmax(0,1fr)] gap-3 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:grid-rows-[minmax(0,1fr)] lg:gap-x-8"
                >
                  <div className="reading-scroll min-h-0 overflow-y-auto p-[3px] max-lg:max-h-[40dvh]" data-role="player-column">
                    <ListeningPlayer
                      key={`group-${members[0]}`}
                      token={token}
                      sectionPosition={cur.position}
                      sequence={holder.sequence}
                      stimulus={clip}
                      engine={engine}
                      note={t("listenGroupNote")}
                      // A Teil part page of one recording: no section-wide count.
                      heading={blocks ? t("listenHeadingPlain") : listeningHeading}
                      gateKey={gateKey(token, cur.position, members[0])}
                      onActiveChange={(active) => {
                        clipActive(members[0], active);
                        // Its questions' cards wear the sound mark while the recording loads or plays.
                        setListenPlaying(active ? { view, sequences: members } : null);
                      }}
                    />
                    <StimulusImages sequence={holder.sequence} images={clip.images} className="mt-4" />
                    <ScratchPad token={token} sectionPosition={cur.position} padKey={`group-${members[0]}`} />
                  </div>
                  <ScrollPane role="question">
                    <StemNotes token={token} sectionPosition={cur.position} contentKey={stemsContentKey("group", members[0])}>
                      <div className="flex flex-col gap-4">
                        {group.map((g) => (
                          <div key={g.sequence} className={cn(ANSWER_CARD, "px-[18px] pb-4 pt-3")} data-role="question-card">
                            {groupQuestion(g, false)}
                          </div>
                        ))}
                      </div>
                    </StemNotes>
                  </ScrollPane>
                </div>
              </ClozePage>
            );
          })()
        ) : group && item ? (
          // A Teil reading part (approved 2026-12-11, ReadingPartPage): the page never scrolls, only the text does; one
          // text and its questions at a time, the questions in pages that fit. The line over the panes says the part and
          // the instruction of the set on screen; another set's instruction stands above its own first question.
          <div>
            <ReadingPartPage
              token={token}
              sectionPosition={cur.position}
              part={group[0]?.part}
              lineInstruction={readingLineOf}
              blocks={readingBlocks}
              letterOf={letterOf}
              pages={readingPages}
              onPages={(pages) => setPaging({ key: readingKey, pages })}
              current={pageCurrent}
              focus={pageAnchor?.view === view && pageAnchor.at ? { sequence: pageAnchor.sequence, at: pageAnchor.at } : null}
              lineInBar={!!itemRow}
              onOpen={openPage}
              textSize={textSize}
              notice={pageNotice?.view === view ? pageNotice.text : null}
              numberOf={numberOf}
              isDone={(s) => {
                const p = progressOf.get(s);
                return !!p && p.total > 0 && p.filled === p.total;
              }}
              renderQuestion={(g, prev, inText) => {
                const block = blockOfItem.get(g.sequence);
                const said = block ? lineInstructionOf(block) : null;
                const promptSaid = block ? promptLineOf(block) : null;
                return groupQuestion(g, false, {
                  prev,
                  instructionAbove: !!said && setInstructions.get(g.sequence)?.instruction === said,
                  // Answered in the text's cards: the slim column says the question itself, under no number line.
                  promptAbove: !inText && promptSaid !== null && promptSaid === g.prompt,
                  bare: !inText && cards.length > 1 ? "number" : "hidden",
                  answersInText: inText,
                });
              }}
            />
          </div>
        ) : item ? (
          (() => {
            // A Teil grammar text (lead review 2026-12-14): the chips and the card row carry the number and the filled count
            // (the gaps' "0/10" beside "Question 1 of 3" disagreed with the chip's "0/1"); the heading is for a screen reader
            // and the step's focus only. Mark stays in the card row or the bottom bar.
            const heading = nav && item.part && item.content.kind === "GAP" ? (
              <h2 ref={headingRef} tabIndex={-1} className="sr-only">
                {t("questionOf", { n: numberOf(item.sequence), total: totalOf(item.sequence) })}
              </h2>
            ) : (
              <ItemHeading
                variant="single"
                label={nav ? t("questionOf", { n: numberOf(item.sequence), total: totalOf(item.sequence) }) : t("question", { n: cur.answered + 1 })}
                progress={progressOf.get(item.sequence)}
                headingRef={headingRef}
                flagged={flaggedHere}
                compact={taskSplit}
              />
            );
            // A part of this one question (user 2026-12-14): no "Teil 1 | Question 1 of 1" strip, the bottom bar's chip
            // names the part; the heading stays for a screen reader and the step's focus. Mark is in the bottom bar.
            const herePart = entryOf(item.sequence)?.part;
            const soleInPart = !!herePart && entries.filter((e) => e.part === herePart).length === 1;
            const pageHeading = soleInPart ? (
              <h2 ref={headingRef} tabIndex={-1} className="sr-only">
                {t("questionOf", { n: numberOf(item.sequence), total: totalOf(item.sequence) })}
              </h2>
            ) : (
              heading
            );
            // A writing task (user 2026-12-11): its own page, two fixed panes on a computer (WritingTask).
            if (writingPage) {
              return <WritingTask key={item.sequence} fill item={item} answer={answer} onChange={change} disabled={inputsOff} heading={pageHeading} strip={!soleInPart} textSize={textSize} />;
            }
            // A spoken monologue (user 2026-12-14): its own page, the task card beside the recorder and the notes.
            if (speakingPage) {
              return (
                <SpeakingItem
                  key={item.sequence}
                  token={token}
                  sectionPosition={cur.position}
                  item={item}
                  answer={answer}
                  onChange={change}
                  engine={engine}
                  onPhaseChange={(phase) => setSpeakingPhase(phase ? { sequence: item.sequence, phase } : null)}
                  // A Teil Abschlusstest is a COURSE_TEST too, but it is not the course test: no mascot there.
                  courseTest={state.mode === "COURSE_TEST" && !state.teil}
                  fill
                  heading={pageHeading}
                  strip={!soleInPart}
                />
              );
            }
            // A multiple-choice cloze or a word bank (user 2026-12-14): the page fills the window; the letter, its answer
            // sheet or word box and a word bank's reading text scroll inside.
            if (clozePage || bankPage) {
              const text = bankPage && item.stimulus?.kind === "READING" ? item.stimulus : null;
              return (
                <ClozePage
                  key={item.sequence}
                  answerId={`item-${item.sequence}-answer`}
                  header={
                    <>
                      {item.part ? <PartHeader part={item.part} prompt={item.prompt} inline /> : null}
                      {heading}
                    </>
                  }
                >
                  <ItemView
                    item={item}
                    answer={answer}
                    onChange={change}
                    disabled={inputsOff}
                    textPane={
                      text ? (
                        <ReadingPane
                          title={text.title}
                          text={text.text}
                          images={text.images}
                          sequence={item.sequence}
                          token={token}
                          sectionPosition={cur.position}
                          anchor={`text-${item.sequence}`}
                          inPane
                        />
                      ) : undefined
                    }
                  />
                </ClozePage>
              );
            }
            if (gapPage) {
              return (
                <ClozePage
                  key={item.sequence}
                  answerId={`item-${item.sequence}-answer`}
                  header={
                    <>
                      {item.part ? <PartHeader part={item.part} prompt={item.prompt} className="mb-3" /> : null}
                      {heading}
                    </>
                  }
                >
                  <div className="reading-scroll min-h-0 flex-1 overflow-y-auto p-[3px]" data-role="gap-scroll">
                    {/* The question's own box: yellow while open, blue once answered (user 2026-12-15). */}
                    <div className={cn(ANSWER_CARD, slotTone(itemDone), "mx-auto w-full max-w-[1100px] px-6 pb-4 pt-4")} data-wave-box="">
                      <ItemView item={item} answer={answer} onChange={change} disabled={inputsOff} inPane />
                    </div>
                  </div>
                </ClozePage>
              );
            }
            if (readingPage && item.stimulus?.kind === "READING") {
              return (
                <MatchUiScope scope={item.sequence}>
                  <ReadingQuestionPage
                    key={item.sequence}
                    answerId={`item-${item.sequence}-answer`}
                    header={item.part ? <PartHeader part={item.part} prompt={item.prompt} className={cn("mb-3", HEADER_MEASURE)} /> : null}
                    textSize={textSize}
                    rows={item.content.kind === "TFNG" || item.content.kind === "MATCHING"}
                    done={itemDone}
                    text={
                      <ReadingPane
                        title={item.stimulus.title}
                        text={item.stimulus.text}
                        images={item.stimulus.images}
                        sequence={item.sequence}
                        token={token}
                        sectionPosition={cur.position}
                        match={item.content.kind === "MATCHING" ? { item, answer, onChange: change, disabled: inputsOff } : undefined}
                        anchor={`text-${item.sequence}`}
                        inPane
                      />
                    }
                    question={
                      <>
                        {heading}
                        <ItemView key={item.sequence} item={item} answer={answer} onChange={change} disabled={inputsOff} />
                      </>
                    }
                  />
                </MatchUiScope>
              );
            }
            const question = (
              <>
                {/* A writing or speaking task shows its part in its own task column; a reading question over its row. */}
                {item.part && !taskSplit && !readingAbove ? <PartHeader part={item.part} prompt={item.prompt} /> : null}
                {heading}
                {/* A speaking task with a recording as its source plays it in its own column, before the preparation time. */}
                {item.stimulus?.kind === "LISTENING" && item.content.kind !== "SPEAKING" ? (
                  <div className="mb-6">
                    <ListeningPlayer
                      // One player per question: the next recording never draws the last one's open player for a frame.
                      key={item.sequence}
                      token={token}
                      sectionPosition={cur.position}
                      sequence={item.sequence}
                      stimulus={item.stimulus}
                      engine={engine}
                      heading={listeningHeading}
                      gateKey={gateKey(token, cur.position, item.sequence)}
                    />
                    <StimulusImages sequence={item.sequence} images={item.stimulus.images} className="mt-4" />
                    <ScratchPad token={token} sectionPosition={cur.position} padKey={`item-${item.sequence}`} />
                  </div>
                ) : null}
                {item.content.kind === "SPEAKING" ? (
                  <SpeakingItem
                    key={item.sequence}
                    token={token}
                    sectionPosition={cur.position}
                    item={item}
                    answer={answer}
                    onChange={change}
                    engine={engine}
                    onPhaseChange={(phase) => setSpeakingPhase(phase ? { sequence: item.sequence, phase } : null)}
                    // A Teil Abschlusstest is a COURSE_TEST too, but it is not the course test: no mascot there.
                    courseTest={state.mode === "COURSE_TEST" && !state.teil}
                  />
                ) : (
                  <ListeningStems active={item.stimulus?.kind === "LISTENING"} token={token} sectionPosition={cur.position} contentKey={stemsContentKey("item", item.sequence)}>
                    <ItemView key={item.sequence} item={item} answer={answer} onChange={change} disabled={inputsOff} />
                  </ListeningStems>
                )}
              </>
            );
            const readingText =
              readingAbove && item.stimulus?.kind === "READING" ? (
                <ReadingPane
                  title={item.stimulus.title}
                  text={item.stimulus.text}
                  images={item.stimulus.images}
                  sequence={item.sequence}
                  token={token}
                  sectionPosition={cur.position}
                  match={item.content.kind === "MATCHING" ? { item, answer, onChange: change, disabled: inputsOff } : undefined}
                  anchor={`text-${item.sequence}`}
                />
              ) : null;
            /** The question is the place the back button returns to from its text. */
            const backFor = { id: `item-${item.sequence}-answer`, "data-back-for": `text-${item.sequence}` };
            return (
              <div
                className={cn(
                  "w-full px-4 sm:px-6 min-[1600px]:px-8",
                  taskSplit ? "pb-4 pt-4" : readingAbove ? "pb-16 pt-6" : "pb-4 pt-5",
                )}
              >
                <MatchUiScope scope={item.sequence}>
                  {readingText ? (
                    // A reading question: its part (and the set's instruction) over the row, the text beside the question.
                    // A cloze text has two columns of its own (its text and its option panel): its reading text stays above it.
                    <>
                      {item.part ? <PartHeader part={item.part} prompt={item.prompt} className={cn("mb-6", HEADER_MEASURE)} /> : null}
                      {clozeHere ? (
                        <>
                          {readingText}
                          <div {...backFor} className="mt-8">
                            {question}
                          </div>
                        </>
                      ) : (
                        <SplitRow start={readingText} end={question} endProps={backFor} />
                      )}
                    </>
                  ) : (
                    <div id={`item-${item.sequence}-answer`}>{question}</div>
                  )}
                </MatchUiScope>
              </div>
            );
          })()
        ) : null}
      </div>

      {/* Outside the blurred wrapper: a CSS filter would pin the fixed bar to the wrapper instead of the window. */}
      {footer ? <div inert={covered}>{footer}</div> : null}
      {/* Back to the text of the question worked on, and back again (reading and task pages: they mark their texts). Never while the text shows, a stuck text column included. */}
      {state.step === "ITEM" && !nav?.review && !covered ? <BackToText view={view} root={pageRef} /> : null}

      {finishing !== null ? (
        <div
          role="status"
          style={{ bottom: ABOVE_FOOTER }}
          className="fixed inset-x-0 z-30 mx-auto flex w-fit items-center gap-4 rounded-[10px] bg-ink px-5 py-3 text-[13.5px] text-white shadow-panel"
        >
          <span className="tnum">{t("finishingIn", { s: finishing })}</span>
          <button type="button" onClick={() => setFinishing(null)} className="font-semibold underline underline-offset-2">
            {t("undo")}
          </button>
        </div>
      ) : null}

      <ConfirmDialog
        open={confirm === "finish"}
        title={n("confirmFinishTitle")}
        body={finishBody}
        confirmLabel={n(cur && cur.position >= cur.total ? "confirmFinishYesLast" : "confirmFinishYes")}
        cancelLabel={n("confirmBackToExam")}
        busy={busy}
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          setConfirm(null);
          finishSection();
        }}
      />
      <ConfirmDialog
        open={confirm === "skip"}
        title={n("confirmSkipTitle")}
        body={n("confirmSkipBody")}
        confirmLabel={n("confirmSkipYes")}
        cancelLabel={n("confirmBackToQuestion")}
        busy={busy}
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          setConfirm(null);
          commit(true);
        }}
      />
      <ConfirmDialog
        open={confirm === "partial"}
        title={n("confirmPartialTitle")}
        body={n("confirmPartialBody", { filled: progress?.filled ?? 0, total: progress?.total ?? 0 })}
        confirmLabel={n("confirmPartialYes")}
        cancelLabel={n("confirmBackToQuestion")}
        busy={busy}
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          setConfirm(null);
          commit();
        }}
      />

      {showSelfView({ proctored, hasStream: !!engine?.cameraStream, itemKind: item?.content.kind }) && engine?.cameraStream ? (
        <StudentLanguage>
          <SelfView stream={engine.cameraStream} />
        </StudentLanguage>
      ) : null}
    </div>
    </ExamChromeLanguage>
    </MatchUiProvider>
    </ImageSrcContext.Provider>
  );
}

/**
 * The one thing on screen while something the exam needs is off. The content
 * behind it is inert: the clock runs, and the student is told so.
 */
function RecoverPanel({ reasons, resume }: { reasons: Array<"FULLSCREEN" | "SCREEN" | "CAMERA">; resume: boolean }) {
  const p = useT("proctor");
  const { engine } = useProctor();
  const [busy, setBusy] = useState(false);
  const first = reasons[0];
  async function fix() {
    if (!engine) return;
    setBusy(true);
    try {
      // One thing per click: screen sharing and fullscreen each need a fresh
      // click of their own, and the list gets shorter with every one.
      if (first === "CAMERA") await engine.startCamera();
      if (first === "SCREEN") await engine.startScreen();
      if (first === "FULLSCREEN") await engine.enterFullscreen();
      if (engine.snapshot.camera === "ok" && engine.snapshot.model === "off") void engine.startVision();
    } finally {
      setBusy(false);
    }
  }
  // Someone who was never in fullscreen did not "leave" it.
  const firstEntry = !resume && first === "FULLSCREEN" && !engine?.everFullscreen;
  const title = resume ? p("resumeTitle") : firstEntry ? p("enterFULLSCREEN") : p(`recover${first}` as "recoverFULLSCREEN");
  const action = firstEntry ? p("enterFULLSCREENAction") : p(`recover${first}Action` as "recoverFULLSCREENAction");
  return (
    <div className="fixed inset-0 z-40 flex items-start justify-center bg-paper/70 px-4 pt-[18vh]">
      <div role="alertdialog" aria-labelledby="recover-title" className="w-full max-w-[460px] rounded-[14px] border border-line bg-surface p-6 shadow-modal">
        <Illustration name={RECOVER_PICTURE[first]} size="block" className="mx-auto mb-4" />
        <h2 id="recover-title" className="text-[20px] font-bold text-ink">
          {title}
        </h2>
        <p className="mt-2 text-[14px] leading-[1.6] text-ink-2">{resume ? p("resumeBody") : firstEntry ? p("enterBody") : p("clockRuns")}</p>
        {resume ? (
          <ul className="mt-3 flex list-disc flex-col gap-1 ps-5 text-[13.5px] text-ink-2">
            {reasons.map((r) => (
              <li key={r}>{p(`resume${r}` as "resumeCAMERA")}</li>
            ))}
          </ul>
        ) : null}
        <button
          type="button"
          disabled={busy}
          onClick={fix}
          className={cn(buttonVariants({ variant: "primary", size: "lg" }), "mt-5 h-12 w-full")}
        >
          {action}
        </button>
      </div>
    </div>
  );
}

/** The camera self-view sits above the bottom bar (its measured height), never on it. */
function SelfView({ stream }: { stream: MediaStream }) {
  const ref = useRef<HTMLVideoElement | null>(null);
  const p = useT("proctor");
  useEffect(() => {
    if (ref.current && ref.current.srcObject !== stream) {
      ref.current.srcObject = stream;
      void ref.current.play().catch(() => undefined);
    }
  }, [stream]);
  return (
    <video
      ref={ref}
      muted
      playsInline
      aria-label={p("pipLabel")}
      style={{ bottom: "var(--step-footer-space, 112px)" }}
      className="fixed end-4 z-30 h-[90px] w-[120px] rounded-[8px] border border-line bg-ink object-cover shadow-panel"
    />
  );
}
