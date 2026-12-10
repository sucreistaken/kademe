"use client";

import Link from "next/link";
import { Fragment, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useLocale } from "next-intl";
import { Copy, Download, FileUp, Info, Link2, Mail, Minus, Monitor, Plus, UserPlus, Users } from "lucide-react";
import { levelShiftScope } from "@/app/(manager)/exam/exams/new/wizard-model";
import { inviteStudentsAction, type InviteStudentsResult } from "@/app/(manager)/exam/students/new/actions";
import {
  alreadyInvited,
  claimFor,
  courseChoiceValue,
  courseFormOf,
  courseKeyOfChoice,
  csvFileName,
  decodeCsv,
  examWait,
  INVITE_PATH,
  INVITE_STEPS,
  TEST_PATH,
  TEST_STEPS,
  inviteFirstInvalid,
  linkCount,
  listWait,
  MAX_CSV_BYTES,
  MAX_LINKS,
  MAX_STUDENT_ROWS,
  namelessRows,
  parseStudentRows,
  studentsCsv,
  studentsTsv,
  type CourseFormChoice,
  type InviteListMode,
  type InviteStep,
  type InvitedStudent,
} from "@/app/(manager)/exam/students/new/rows";
import { teilApplies, teilDefaultModules, teilLevelPlans, teilListLevels, teilRowLevel, teilTargetOf } from "@/app/(manager)/exam/students/new/teil-plan";
import { PLACEMENT_TEMPLATE_KEY, placementOffersOld, placementRouteWithChoice } from "@/app/(manager)/exam/students/new/placement-plan";
import { flowJourney } from "@/components/manager/flow-model";
import { GuidedFlow, useFlowStep, type FlowStep } from "@/components/manager/guided-flow";
import { SummaryRows } from "@/components/manager/summary-rows";
import { CourseFormPicker, CourseKindChoice, TEIL_FINAL_EXTRA_LEVEL } from "@/components/panel/course/invite-choice";
import { examStepBlocks } from "@/components/panel/invite/exam-step-order";
import { PlacementPreferOld, usePlacementLine } from "@/components/panel/invite/placement-route";
import { TeilModulePicker, TeilPlanLines } from "@/components/panel/invite/teil-modules";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { StatusDot } from "@/components/ui/status-dot";
import { Textarea } from "@/components/ui/textarea";
import { ChoiceCardGroup } from "@/components/visual/choice-card";
import { StepScreen } from "@/components/visual/step-screen";
import { useMT } from "@/i18n/manager-client";
import { CANDIDATE_LANGUAGE_NAME, CANDIDATE_LOCALES, DEFAULT_CANDIDATE_LOCALE, isCandidateLocale, type CandidateLocale } from "@/i18n/locale";
import { bankCoverage, type BankCount, type BlueprintConfig } from "@/lib/exam/blueprint";
import { COURSE_TESTS } from "@/lib/exam/course/catalog";
import type { CourseKey, CourseTestKind } from "@/lib/exam/course/types";
import { examChoiceValue } from "@/lib/exam/exam-choice";
import type { TeilPlacementRoute } from "@/lib/exam/teil/placement";
import { teilOldExamExists, type TeilModuleStock } from "@/lib/exam/teil/stock";
import { isTeilLevel } from "@/lib/exam/teil/template";
import { TEIL_FINAL_TEMPLATE_KEY } from "@/lib/exam/teil/templates";
import type { TeilLevel, TeilSkill } from "@/lib/exam/teil/types";
import { CEFR_LEVELS, type Cefr, type ExamMode } from "@/lib/exam/types";
import { cn } from "@/lib/cn";
import { DEFAULT_WINDOW_DAYS, orgTime, resolveWindow, zonedMoment, type WindowInput } from "@/lib/exam-window";
import { inviteMessage, inviteMessages, messageDateTime, type InviteMessageInput } from "@/lib/invite-message";
import { orgDay, zoneLabel } from "@/lib/org-timezone";

/**
 * One exam the students can be invited to. `value` is an exam-choice value
 * (src/lib/exam/exam-choice). A template that is not `published` yet becomes
 * an exam on this invite, so it needs the publish coverage (every level or
 * every claim), not only the chosen claim's.
 */
export type ExamOption = {
  value: string;
  /**
   * "course": the eight course tests (spec 2026-10-28), picked as a kind and then a course, not as a card of their own.
   * "teil": the Teil Abschlusstest at C1 (plan 2026-12-04), picked as the course kind's C1 chip.
   */
  group: "own" | "template" | "course" | "teil";
  name: string;
  summary: string | null;
  mode: ExamMode;
  published: boolean;
  /** Set on a ready exam: which template it is. */
  templateKey?: string;
  /** Null on a course test: its sections are fixed by the course catalog and never drawn from the bank. */
  config: BlueprintConfig | null;
  minutes: number;
  sections: number;
  /** Set on a course test: which course, and the points one form is worth. */
  course?: { key: CourseKey; points: number };
};

type Done = Extract<InviteStudentsResult, { ok: true }>;
type Refusal = Extract<InviteStudentsResult, { ok: false }>["code"];

/** The C1 Abschlusstest's choice value: the Teil final exam itself (there is no C1 course test). */
const TEIL_FINAL_CHOICE = examChoiceValue({ kind: "template", key: TEIL_FINAL_TEMPLATE_KEY });

/** The ready exam a school runs for new students; it carries the "Önerilen" pill. */
const RECOMMENDED_TEMPLATE = "placement";
const FOR_WHOM = { placement: "forWhomPlacement", "quick-screen": "forWhomQuick", "level-check": "forWhomLevelCheck" } as const;
const PILL = "ml-1 inline-block rounded-full bg-accent-soft px-2 align-[2px] text-[12px] leading-5 font-semibold text-accent group-has-[:checked]/choice:bg-surface";

const LINK = "inline-flex min-h-11 items-center gap-1.5 text-[14px] font-medium text-ink underline decoration-underline underline-offset-4 hover:decoration-ink";

/** A set opening starts as the hour after the next full hour: never in the past, easy to read. */
function laterDefault(nowIso: string): Date {
  return new Date(Math.ceil((new Date(nowIso).getTime() + 3_600_000) / 3_600_000) * 3_600_000);
}

/** A nameless link count the stepper can show: 1 to MAX_LINKS. */
const clampCount = (n: number) => Math.min(MAX_LINKS, Math.max(1, n));

/** "Kopyalandı" for two seconds after a copy, per key. */
function useCopied() {
  const [copied, setCopied] = useState<string | null>(null);
  const timer = useRef<number | null>(null);
  useEffect(() => () => (timer.current ? window.clearTimeout(timer.current) : undefined), []);
  async function copy(key: string, value: string, fallbackId?: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(key);
      if (timer.current) window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setCopied(null), 2000);
    } catch {
      // The clipboard was refused: the text is selected so it can be copied by hand.
      const field = fallbackId ? (document.getElementById(fallbackId) as HTMLInputElement | null) : null;
      field?.focus();
      field?.select();
    }
  }
  return { copied, copy };
}

/**
 * "Öğrenci davet et" as a guided flow, the hiring invite's way: who (by
 * default "Link oluştur", N nameless single-use links whose students type
 * their own name on the first page, owner request 2026-12-07; or the list,
 * pasted "Ad Soyad, e-posta" lines or a CSV file, problems shown per line),
 * the exam, a last look where the student's screen language holds its
 * default and opens its own step with "Değiştir". "N daveti oluştur" invites
 * everyone; the result lists every student with their link, "Tümünü
 * kopyala" and "CSV indir". Where the server has SMTP settings the students are
 * also e-mailed (src/server/mail.ts); the school can still share the links,
 * and each link can be copied again later from the student list.
 */
export function StudentInviteWizard({
  options,
  counts,
  teilStock,
  teilPlacement,
  openEmails,
  timeZone,
  nowIso,
  school,
  initialChoice,
  initialClaimed,
  initialListMode = "links",
  testMode = false,
}: {
  options: ExamOption[];
  counts: BankCount[];
  /** The Teil modules each level offers (plan 2026-12-04, P6.4); the server counts them again on invite. */
  teilStock: Record<TeilLevel, TeilModuleStock[]>;
  /**
   * The placement card's route (plan 2026-12-04-teil-placement, P3), decided on the server (the TEIL_PLACEMENT switch
   * and the stock; the teacher's choice not yet in it), and the Teil placement's minutes over every route. SWITCH_OFF
   * shows nothing new. The server routes again on invite.
   */
  teilPlacement: { route: TeilPlacementRoute; minutes: { min: number; max: number } };
  /** The school's zone (ORG_TIMEZONE; the browser has no env), the page's "now" so the defaults match the server render, and the school's name for the ready messages. */
  timeZone: string;
  nowIso: string;
  school: string;
  /** E-mails that already have an open invitation, lower case. */
  openEmails: string[];
  /** The exam the manager came from (`?exam=`): just published, or "Davet et" on it. */
  initialChoice?: string;
  initialClaimed?: Cefr;
  /** Who the first step starts on: nameless links (the default, the owner's "bir şey yazmadan da") or the named list. */
  initialListMode?: InviteListMode;
  /**
   * "Test sınavı" (2026-12-11, `?test=1`): the manager's own try-out. One link, no list step, no window; the exam is
   * chosen as always, the server names the link and runs it without proctoring (`test` on the action).
   */
  testMode?: boolean;
}) {
  const t = useMT("examWizard");
  const sec = useMT("sectionName");
  const m = useMT("mode");
  const inv = useMT("invite");
  const flow = useMT("flow");
  const w = useMT("examWindow");
  const cw = useMT("courseInvite");
  const ti = useMT("teilInvite");
  const li = useMT("linkInvite");
  const tx = useMT("testExam");
  const path = testMode ? TEST_PATH : INVITE_PATH;
  const placementLine = usePlacementLine();
  const uiLocale = useLocale() === "tr" ? "tr" : "en";
  const own = options.filter((o) => o.group === "own");
  // Who: nameless links first (the owner's "bir şey yazmadan da"), or the list. The count is kept as typed.
  const [listMode, setListMode] = useState<InviteListMode>(initialListMode);
  const [countText, setCountText] = useState("1");
  const [text, setText] = useState("");
  const [choice, setChoice] = useState(initialChoice ?? (own.length === 1 ? own[0].value : ""));
  // Course tests are picked in two moves: the kind (Zwischentest, Abschlusstest), then the course. The kind is kept apart from `choice`, which names a course only once both are chosen.
  const [courseKind, setCourseKind] = useState<CourseTestKind | null>(() => {
    if (initialChoice === TEIL_FINAL_CHOICE) return "FINAL";
    const key = courseKeyOfChoice(initialChoice ?? "");
    return key ? COURSE_TESTS[key].kind : null;
  });
  // The Teil step (plan 2026-12-04): the modules for the whole list (null: every module stocked at a level of the list) and the previous exam by choice.
  const [teilPick, setTeilPick] = useState<TeilSkill[] | null>(null);
  const [preferOld, setPreferOld] = useState(false);
  // The placement's one choice (plan 2026-12-04-teil-placement): the previous placement test while the Teil one is possible.
  const [placementPreferOld, setPlacementPreferOld] = useState(false);
  const [courseForm, setCourseForm] = useState<CourseFormChoice>("AUTO");
  const [batch, setBatch] = useState<Cefr | null>(initialClaimed ?? null);
  /** Verification only: easier (-1) or harder (1) for this list; null keeps the exam's own setting. */
  const [shift, setShift] = useState<-1 | 0 | 1 | null>(null);
  const [locale, setLocale] = useState<CandidateLocale>(DEFAULT_CANDIDATE_LOCALE);
  // The exam window: "Hemen" or a set opening, and the last entry (default 14 days after the opening until the manager sets it).
  const [startMode, setStartMode] = useState<"now" | "later">("now");
  const [startDate, setStartDate] = useState(() => orgDay(laterDefault(nowIso), timeZone));
  const [startTime, setStartTime] = useState(() => orgTime(laterDefault(nowIso), timeZone));
  const [endTouched, setEndTouched] = useState(false);
  const [endDate, setEndDate] = useState("");
  const [endTime, setEndTime] = useState("");
  const [fromSummary, setFromSummary] = useState(false);
  const [fileError, setFileError] = useState<"SIZE" | "READ" | null>(null);
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  const [done, setDone] = useState<Done | null>(null);
  const [returned, setReturned] = useState(false);
  const [pending, start] = useTransition();
  const doneHeading = useRef<HTMLHeadingElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const { copied, copy } = useCopied();

  const parsed = useMemo(() => parseStudentRows(text, uiLocale), [text, uiLocale]);
  const links = linkCount(countText);
  const byLinks = listMode === "links";
  // The stepper moves from what is typed, even out of range ("150" and minus gives 100).
  const typedCount = Number.isFinite(Number(countText)) && countText.trim() !== "" ? Math.trunc(Number(countText)) : 0;
  // The rows every later step reads: N nameless links (no name, e-mail or claim of their own) or the parsed list.
  const rows = useMemo(() => (byLinks ? namelessRows(links ?? 0) : parsed.rows), [byLinks, links, parsed.rows]);
  const listReason = listWait(parsed);
  const listWaitText = byLinks ? (links ? null : li("waitCount", { max: MAX_LINKS })) : listReason ? t(`inviteWait${listReason}`, { max: MAX_STUDENT_ROWS }) : null;
  const exam = options.find((o) => o.value === choice) ?? null;
  const isCourse = exam?.mode === "COURSE_TEST";
  // The Teil step: which Teil exam the choice can open, each row's level, and per level the exam it gets (teil-plan.ts). Off while no level of the list has a stocked module (the exam then runs exactly as before).
  const teilTarget = exam?.templateKey ? teilTargetOf(exam.templateKey, choice === TEIL_FINAL_CHOICE ? { level: TEIL_FINAL_EXTRA_LEVEL } : null) : null;
  const rowLevels = teilTarget ? rows.map((r) => teilRowLevel(teilTarget, claimFor(r, "LEVEL_VERIFICATION", batch))) : [];
  const listLevels = teilListLevels(rowLevels);
  const teilOn = !!teilTarget && listLevels.length > 0 && teilApplies(teilTarget, listLevels, teilStock);
  const teilOffered = teilOn ? teilDefaultModules(listLevels, teilStock) : [];
  const teilRequest = teilOn
    ? { ...(choice === TEIL_FINAL_CHOICE ? { level: TEIL_FINAL_EXTRA_LEVEL } : {}), modules: (teilPick ?? teilOffered).filter((m) => teilOffered.includes(m)), preferOld }
    : null;
  const teilPlans = teilTarget && teilRequest ? teilLevelPlans({ target: teilTarget, levels: rowLevels, request: teilRequest, stock: teilStock }) : [];
  const teilLevels = listLevels.filter(isTeilLevel);
  const routeOf = (level: Cefr | null) => teilPlans.find((p) => p.level === level)?.route ?? null;
  // The previous exam still runs for some row: its own choices (difficulty, course form) and its bank check apply.
  const anyOld = !teilOn || teilPlans.some((p) => p.route.engine === "OLD");
  const unservable = teilPlans.filter((p) => p.route.engine === "NONE").map((p) => p.level);
  const oldOffered = teilOn && teilLevels.some((l) => teilOldExamExists(teilTarget!.purpose, l) && !teilStock[l].every((m) => m.offered));
  const oldExamName = teilTarget?.purpose === "FINAL" ? (exam?.name ?? "") : (options.find((o) => o.templateKey === "level-check")?.name ?? "");
  // The placement on Teil sets (placement-plan.ts): the route with the teacher's choice in it; nothing of it is shown while the switch is off.
  const placementRoute = placementRouteWithChoice(teilPlacement.route, placementPreferOld);
  const isPlacement = exam?.templateKey === PLACEMENT_TEMPLATE_KEY;
  const placementOffered = isPlacement && placementOffersOld(teilPlacement.route);
  const placementOnTeil = isPlacement && placementRoute.engine === "TEIL";
  // A course test's form: only while the course test itself still runs for the list (the C1 Abschlusstest has none).
  const courseFormShown = isCourse && choice !== TEIL_FINAL_CHOICE && anyOld;
  const examReason = examWait({ mode: exam?.mode ?? null, rows, batch, courseKind });
  const teilReason = unservable.length ? ti("waitStock", { levels: unservable.join(", ") }) : null;
  const nav = useFlowStep({ steps: (testMode ? TEST_STEPS : INVITE_STEPS) as readonly InviteStep[], firstInvalid: inviteFirstInvalid({ listReady: testMode || !listWaitText, examReady: !examReason && !teilReason }), mode: "hash" });
  const step = nav.step;
  // A verification exam is checked for each claim on the list that keeps the previous exam; a template's first use for every claim (it is published here).
  const claims =
    exam?.mode === "LEVEL_VERIFICATION"
      ? [...new Set(rows.map((r) => claimFor(r, "LEVEL_VERIFICATION", batch)))].filter((c) => !teilOn || routeOf(c)?.engine === "OLD")
      : [null];
  // The difficulty choice: verification exams whose fixed sections a level shift can move, while some row keeps the previous exam.
  const shiftScope = exam?.mode === "LEVEL_VERIFICATION" && exam.config && anyOld ? levelShiftScope(exam.config) : null;
  const shiftChosen = shiftScope?.applies && shift !== null ? shift : null;
  const effectiveShift = shiftChosen ?? exam?.config?.difficultyOffset ?? 0;
  const examConfig = exam?.config ? (shiftChosen !== null ? { ...exam.config, difficultyOffset: shiftChosen } : exam.config) : null;
  // A course test has no bank coverage to check here: its form is stored whole, and the server refuses an invite whose form is missing. The placement on Teil sets does not draw from the old bank either.
  const missing = exam && examConfig && !placementOnTeil
    ? claims.flatMap((c) => bankCoverage(counts, examConfig, exam.mode, exam.published ? c : null).rows.filter((r) => !r.ok)).slice(0, 1)[0] ?? null
    : null;
  const formLabel = (f: CourseFormChoice) => cw(`form${f}`);
  const shiftLabel = (v: number) => t(v < 0 ? "shiftEasier" : v > 0 ? "shiftHarder" : "shiftNormal");
  const repeated = alreadyInvited(rows, openEmails);
  const startAt = startMode === "later" ? zonedMoment({ date: startDate, time: startTime }, timeZone) : null;
  const defaultEnd = new Date((startAt ?? new Date(nowIso)).getTime() + DEFAULT_WINDOW_DAYS * 86_400_000);
  const end = endTouched ? { date: endDate, time: endTime } : { date: orgDay(defaultEnd, timeZone), time: orgTime(defaultEnd, timeZone) };
  const windowInput: WindowInput = { start: startMode === "later" ? { date: startDate, time: startTime } : null, end };
  const windowCheck = resolveWindow(windowInput, { now: new Date(), timeZone });
  const windowReason = windowCheck.ok ? null : w(`fault${windowCheck.fault}`);

  useEffect(() => {
    if (done) doneHeading.current?.focus();
  }, [done]);

  function edit(change: () => void) {
    setRefusal(null);
    change();
  }

  /** Another exam: the Teil step starts again from what that exam's levels offer, and the placement on its route. */
  function resetTeil() {
    setTeilPick(null);
    setPreferOld(false);
    setPlacementPreferOld(false);
  }

  async function readFile(file: File | undefined) {
    setFileError(null);
    if (!file) return;
    if (file.size > MAX_CSV_BYTES) {
      setFileError("SIZE");
      return;
    }
    try {
      setRefusal(null);
      setText(decodeCsv(await file.arrayBuffer()));
    } catch {
      setFileError("READ");
    }
  }

  function next(from: InviteStep) {
    if (fromSummary || from === "language" || from === "window") {
      setFromSummary(false);
      nav.go("review");
      return;
    }
    nav.go(path[Math.min(path.length - 1, (path as readonly InviteStep[]).indexOf(from) + 1)]);
  }
  const change = (to: InviteStep) => () => {
    setFromSummary(true);
    nav.go(to);
  };

  function submit() {
    if (!exam) return;
    setRefusal(null);
    start(async () => {
      try {
        const r = await inviteStudentsAction({
          // Nameless links send their count only; the server makes the rows itself (and refuses a count out of range).
          ...(byLinks ? { text: "", links: links ?? 0 } : { text }),
          exam: exam.value,
          claimed: batch,
          locale,
          window: windowInput,
          shift: shiftChosen,
          // A course test: null alternates A, B, A, B on the server; an exam of any other kind has no form.
          ...(isCourse ? { courseForm: courseFormOf(courseForm) } : {}),
          // The Teil step as shown; the server counts the stock again and routes each row itself.
          ...(teilRequest ? { teil: teilRequest } : {}),
          // The placement's choice, only where it was offered; the server routes the placement again on its own count.
          ...(placementOffered ? { placementPreferOld } : {}),
          // The manager's own try-out: the server names the link and runs it without proctoring.
          ...(testMode ? { test: true } : {}),
        });
        if (r.ok) setDone(r);
        else {
          setRefusal(r.code);
          if (r.code === "LIST") nav.go("list");
          else if (r.code === "WINDOW") nav.go("window");
          else if (r.code === "EXAM" || r.code === "CLAIM_REQUIRED") nav.go("exam");
        }
      } catch {
        setRefusal("GENERIC");
      }
    });
  }

  function reset() {
    setDone(null);
    setText("");
    setCountText("1");
    setRefusal(null);
    setReturned(true);
    nav.go(testMode ? "exam" : "list");
  }

  if (done) {
    // Nameless links are listed as "Link 1", "Link 2"; the copied list and the CSV name them "İsimsiz link 1" so a row says what it is.
    const linksDone = [...done.created, ...done.failed].some((c) => c.nameless);
    const students: InvitedStudent[] = done.created.map((c) => ({
      fullName: c.nameless ? li("csvName", { n: c.line }) : c.fullName,
      email: c.email,
      url: c.url,
      expires: messageDateTime(new Date(c.expiresAt), uiLocale, timeZone),
    }));
    const titles = done.created.map((c) => (c.nameless ? li("rowTitle", { n: c.line }) : c.fullName));
    // A nameless link's message greets nobody by name ("Merhaba, ...").
    const messageInputs: InviteMessageInput[] = done.created.map((c) => ({
      fullName: c.nameless ? "" : c.fullName,
      school,
      url: c.url,
      expiresAt: new Date(c.expiresAt),
      notBefore: c.notBefore ? new Date(c.notBefore) : null,
      minutes: c.minutes ?? exam?.minutes ?? 0,
      locale,
      timeZone,
    }));
    const opensAt = done.created[0]?.notBefore ? new Date(done.created[0].notBefore) : null;
    const download = () => {
      const csv = studentsCsv(students, [t("csvName"), t("csvEmail"), t("csvExam"), t("csvLink"), t("csvExpires")], done.examName, uiLocale === "en" ? "," : ";");
      const href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
      const a = document.createElement("a");
      a.href = href;
      // The manager's own day: toISOString is UTC and names the file after yesterday late in a Turkish evening.
      const now = new Date();
      a.download = csvFileName(done.examName, `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`);
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(href), 1000);
    };
    return (
      <StepScreen
        layout="single"
        width={760}
        illustration="inviteReady"
        illustrationSize="spot"
        title={testMode ? tx("doneTitle") : linksDone ? li("doneTitle", { count: done.created.length }) : t("inviteDoneTitle", { count: done.created.length })}
        titleRef={doneHeading}
        lead={<p>{testMode ? tx("doneBody") : linksDone ? li("doneBody") : inv("doneBody")}</p>}
      >
        <div className="space-y-5">
          {testMode ? null : (
            <div className="flex gap-3 rounded-[14px] border border-line bg-canvas px-4 py-3.5">
              <Monitor className="mt-0.5 size-5 shrink-0 text-ink" strokeWidth={1.75} aria-hidden />
              <p className="text-[14px] leading-[22px] text-ink-2">{t("inviteComputer")}</p>
            </div>
          )}
          {done.mailed && students.length ? (
            <div className="flex gap-3 rounded-[14px] border border-line bg-canvas px-4 py-3.5">
              <Mail className="mt-0.5 size-5 shrink-0 text-ink" strokeWidth={1.75} aria-hidden />
              <p className="text-[14px] leading-[22px] text-ink-2">{t("inviteMailed")}</p>
            </div>
          ) : null}
          {students.length ? (
            <>
              {/* One link needs no bulk actions: its own row copies the link and the message. */}
              {students.length > 1 ? (
              <div className="flex flex-wrap items-center gap-3">
                <Button variant="primary" onClick={() => copy("all", studentsTsv(students, [t("csvName"), t("csvEmail"), t("csvLink")]))}>
                  <Copy className="size-4" strokeWidth={1.75} aria-hidden />
                  {copied === "all" ? t("copied") : t("copyAll")}
                </Button>
                <Button variant="secondary" onClick={() => copy("messages", inviteMessages(messageInputs))}>
                  <Copy className="size-4" strokeWidth={1.75} aria-hidden />
                  {copied === "messages" ? w("messageCopied") : w("copyAllMessages")}
                </Button>
                <Button variant="secondary" onClick={download}>
                  <Download className="size-4" strokeWidth={1.75} aria-hidden />
                  {t("downloadCsv")}
                </Button>
              </div>
              ) : null}
              <p className="tnum text-[13px] text-muted">
                {t("inviteDoneExam", { exam: done.examName, date: students[0].expires })}
                {opensAt ? ` · ${w("opensOn", { date: messageDateTime(opensAt, uiLocale, timeZone) })}` : ""}
                {" · "}
                {w("messagesHint")}
              </p>
              <ul aria-label={t("inviteDoneListLabel")} className="divide-y divide-line rounded-[14px] border border-line bg-surface">
                {students.map((s, i) => {
                  const id = `invite-link-${i}`;
                  const title = titles[i];
                  return (
                    <li key={s.url} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
                      <div className={cn("flex-1", s.email ? "min-w-[180px]" : "min-w-[72px]")}>
                        <p className="text-[14.5px] font-semibold text-ink">{title}</p>
                        {s.email ? <p className="text-[13px] text-muted">{s.email}</p> : null}
                      </div>
                      <label htmlFor={id} className="sr-only">
                        {t("linkFor", { name: title })}
                      </label>
                      <input
                        id={id}
                        readOnly
                        value={s.url}
                        onFocus={(e) => e.currentTarget.select()}
                        className="h-10 min-w-0 flex-[2] rounded-[10px] border border-line bg-paper px-3 font-mono text-[12.5px] text-ink"
                      />
                      <Button size="sm" variant="secondary" aria-label={`${t("copyLink")}: ${title}`} onClick={() => copy(id, s.url, id)}>
                        {copied === id ? t("copied") : t("copyLink")}
                      </Button>
                      {testMode ? (
                        <Button asChild size="sm" variant="primary">
                          <a href={s.url} target="_blank" rel="noreferrer">
                            {tx("open")}
                          </a>
                        </Button>
                      ) : (
                        <Button size="sm" variant="secondary" aria-label={w("copyMessageFor", { name: title })} onClick={() => copy(`${id}-message`, inviteMessage(messageInputs[i]))}>
                          {copied === `${id}-message` ? w("messageCopied") : w("copyMessage")}
                        </Button>
                      )}
                    </li>
                  );
                })}
              </ul>
            </>
          ) : null}
          {done.failed.length ? (
            <div role="alert" className="space-y-1">
              <p className="text-[14px] font-medium text-ink">{t("inviteFailedTitle", { count: done.failed.length })}</p>
              <ul className="space-y-1">
                {done.failed.map((f) => (
                  <li key={`${f.line}-${f.email}`} className="tnum">
                    <StatusDot tone="warn" className="text-ink">
                      {f.nameless ? li("failedRow", { n: f.line }) : t("inviteFailedRow", { line: f.line, name: f.fullName, email: f.email })} {f.code === "TEIL_STOCK" ? ti("errTEIL_STOCK") : inv(`err${f.code}`)}
                    </StatusDot>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          <span role="status" className="sr-only">
            {copied ? t("copied") : ""}
          </span>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-3 border-t border-line pt-4">
            <button type="button" onClick={reset} className={LINK}>
              <UserPlus className="size-4" strokeWidth={1.75} aria-hidden />
              {inv("another")}
            </button>
            <Button asChild variant="secondary" className="ml-auto">
              <Link href="/exam/students">{t("toStudents")}</Link>
            </Button>
          </div>
        </div>
      </StepScreen>
    );
  }

  const refusalNote = refusal ? (
    <p role="alert" className="text-[14px] font-medium text-ink">
      {refusal === "LIST" ? t("inviteErrLIST") : refusal === "WINDOW" ? w("errWINDOW") : refusal === "CLAIM_REQUIRED" ? inv("errCLAIM_REQUIRED") : inv(`err${refusal}`)}
    </p>
  ) : null;
  const primaryLabel = fromSummary ? flow("backToSummary") : flow("continue");
  const examMeta = (o: ExamOption) =>
    o.course
      ? cw("examMeta", { points: o.course.points, minutes: o.minutes })
      : o.config && testMode
        ? tx("examMeta", { minutes: o.minutes, sections: o.sections })
        : o.config
        ? inv("examMeta", { minutes: o.minutes, sections: o.sections, preset: inv(`preset${o.config.proctoring.preset}`) })
        : "";
  // The placement card, while the switch is on, names its route instead: Teil sets and their minutes, or the previous test and why.
  const examLine = (o: ExamOption) => (o.templateKey === PLACEMENT_TEMPLATE_KEY ? placementLine(placementRoute, teilPlacement.minutes, o.minutes) : null) ?? examMeta(o);
  const examItems = (group: "own" | "template") =>
    options
      .filter((o) => o.group === group)
      // The recommended ready exam comes first.
      .sort((a, b) => Number(b.templateKey === RECOMMENDED_TEMPLATE) - Number(a.templateKey === RECOMMENDED_TEMPLATE))
      .map((o) => {
        // A ready exam says in one line who it is for; the long summary is for the exam wizard.
        const forWhom = o.templateKey && o.templateKey in FOR_WHOM ? inv(FOR_WHOM[o.templateKey as keyof typeof FOR_WHOM]) : o.summary;
        return {
          value: o.value,
          label:
            o.templateKey === RECOMMENDED_TEMPLATE ? (
              <>
                {o.name} <span className={PILL}>{inv("recommendedForNew")}</span>
              </>
            ) : (
              o.name
            ),
          description: (
            <>
              {forWhom ? <span className="block">{forWhom}</span> : null}
              <span className="mt-0.5 block text-[13px] text-muted">
                {m(o.mode)} · {examLine(o)}
              </span>
            </>
          ),
        };
      });
  const examGroup = (g: "own" | "template") =>
    options.some((o) => o.group === g) ? (
      <div key={g} className="space-y-2">
        <p id={`invite-exam-${g}`} className="text-[13px] font-medium text-muted">
          {g === "own" ? inv("groupOwn") : inv("groupTemplates")}
        </p>
        <ChoiceCardGroup
          type="single"
          name="invite-exam"
          labelledBy={`invite-exam-${g}`}
          look="panel"
          value={[choice]}
          onChange={([v]) =>
            edit(() => {
              setChoice(v ?? "");
              setCourseKind(null);
              setShift(null);
              resetTeil();
            })
          }
          items={examItems(g)}
        />
      </div>
    ) : null;
  // Course tests: the two kinds as cards, then (once a kind is picked, right under it) the course. No claimed level: a course test is scored by points. The Abschlusstest also offers C1, which only the Teil exam has.
  const chosenCourse = courseKeyOfChoice(choice);
  const courseGroup = options.some((o) => o.group === "course") ? (
    <CourseKindChoice
      kind={courseKind}
      course={choice === TEIL_FINAL_CHOICE ? TEIL_FINAL_EXTRA_LEVEL : chosenCourse}
      onKind={(kind) =>
        edit(() => {
          setCourseKind(kind);
          // A course of the other kind no longer applies; one of the same kind stays chosen.
          if (choice === TEIL_FINAL_CHOICE ? kind !== "FINAL" : !chosenCourse || COURSE_TESTS[chosenCourse].kind !== kind) setChoice("");
          setShift(null);
          resetTeil();
        })
      }
      onCourse={(key) =>
        edit(() => {
          setChoice(courseChoiceValue(key));
          resetTeil();
        })
      }
      onFinalC1={() =>
        edit(() => {
          setChoice(TEIL_FINAL_CHOICE);
          resetTeil();
        })
      }
    />
  ) : null;
  const teilPicker =
    teilOn && teilRequest ? (
      <TeilModulePicker
        levels={teilLevels}
        stock={teilStock}
        value={teilRequest.modules}
        onChange={(next) => edit(() => setTeilPick(next))}
        preferOld={preferOld}
        onPreferOld={(next) => edit(() => setPreferOld(next))}
        oldName={oldExamName}
        oldOffered={oldOffered}
      />
    ) : null;
  const placementPicker = placementOffered && exam ? <PlacementPreferOld checked={placementPreferOld} onChange={(next) => edit(() => setPlacementPreferOld(next))} minutes={exam.minutes} /> : null;

  // What the chosen exam asks next, in this order: the claimed level, the Teil modules (or the placement's previous
  // test), the difficulty, the course form, then a bank shortfall. Drawn under the group the exam was picked in.
  const examSettings = (
    <>
      {exam?.mode === "LEVEL_VERIFICATION" ? (
        <fieldset className="space-y-2">
          <legend className="text-[14px] font-medium text-ink">{t("inviteClaim")}</legend>
          <div className="flex flex-wrap gap-1.5">
            {CEFR_LEVELS.map((l) => (
              <label
                key={l}
                className={cn(
                  "tnum flex h-11 w-14 cursor-pointer items-center justify-center rounded-[10px] border text-[14px] font-semibold has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent",
                  batch === l ? "border-accent bg-accent-soft text-ink" : "border-line bg-surface text-ink-2 hover:bg-canvas",
                )}
              >
                <input type="radio" name="invite-claim" value={l} className="sr-only" checked={batch === l} onChange={() => edit(() => setBatch(l))} />
                {l}
              </label>
            ))}
          </div>
          <p className="text-[13px] text-muted">{t("inviteClaimHint")}</p>
        </fieldset>
      ) : null}
      {teilPicker}
      {placementPicker}
      {shiftScope?.applies ? (
        <fieldset className="space-y-2">
          <legend className="text-[14px] font-medium text-ink">{t("inviteShift")}</legend>
          <div className="flex flex-wrap gap-1.5">
            {([-1, 0, 1] as const).map((v) => (
              <label
                key={v}
                className={cn(
                  "flex h-11 cursor-pointer items-center justify-center rounded-[10px] border px-4 text-[14px] font-semibold has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent",
                  effectiveShift === v ? "border-accent bg-accent-soft text-ink" : "border-line bg-surface text-ink-2 hover:bg-canvas",
                )}
              >
                <input type="radio" name="invite-shift" value={v} className="sr-only" checked={effectiveShift === v} onChange={() => edit(() => setShift(v))} />
                {shiftLabel(v)}
              </label>
            ))}
          </div>
          <p className="text-[13px] text-muted">{t("inviteShiftHint", { list: shiftScope.fixed.map((s) => sec(s)).join(", ") })}</p>
        </fieldset>
      ) : null}
      {courseFormShown ? <CourseFormPicker value={courseForm} onChange={(f) => edit(() => setCourseForm(f))} /> : null}
      {missing ? (
        <p className="text-[14px] leading-[22px] text-ink">
          {inv(exam?.published ? "coverageBlocked" : "templateCoverageBlocked", { section: sec(missing.section), level: missing.level, available: missing.available, needed: missing.needed })}{" "}
          <Link href="/exam/bank" className="underline underline-offset-2">
            {inv("toBank")}
          </Link>
        </p>
      ) : null}
    </>
  );

  const screens: Record<InviteStep, FlowStep> = {
    list: {
      id: "list",
      title: t("inviteListTitle"),
      layout: "single",
      mascot: "wave",
      primary: { kind: "button", id: "invite-next", label: primaryLabel, waitReason: listWaitText, onClick: () => next("list") },
      note: refusal === "LIST" ? refusalNote : null,
      body: (
        <div className="space-y-5">
          <p id="invite-mode-label" className="sr-only">
            {t("inviteListTitle")}
          </p>
          <ChoiceCardGroup
            type="single"
            name="invite-mode"
            labelledBy="invite-mode-label"
            look="panel"
            columns={2}
            value={[listMode]}
            onChange={([v]) => edit(() => setListMode(v === "list" ? "list" : "links"))}
            items={[
              { value: "links", marker: Link2, label: li("modeLinks"), description: li("modeLinksHint") },
              { value: "list", marker: Users, label: li("modeList"), description: li("modeListHint") },
            ]}
          />
          {byLinks ? (
            <div className="space-y-2">
              <Label htmlFor="invite-count">{li("countLabel")}</Label>
              <div className="flex items-center gap-1.5">
                <Button type="button" variant="secondary" size="icon" aria-label={li("countLess")} disabled={typedCount <= 1} onClick={() => edit(() => setCountText(String(clampCount(typedCount - 1))))}>
                  <Minus className="size-4" strokeWidth={2} aria-hidden />
                </Button>
                <Input
                  id="invite-count"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={MAX_LINKS}
                  value={countText}
                  onChange={(e) => edit(() => setCountText(e.target.value))}
                  aria-describedby="invite-count-hint"
                  aria-invalid={links === null}
                  className="tnum h-10 w-20 text-center text-[16px]"
                />
                <Button type="button" variant="secondary" size="icon" aria-label={li("countMore")} disabled={typedCount >= MAX_LINKS} onClick={() => edit(() => setCountText(String(clampCount(typedCount + 1))))}>
                  <Plus className="size-4" strokeWidth={2} aria-hidden />
                </Button>
              </div>
              <p id="invite-count-hint" className="text-[13px] leading-5 text-muted">
                {li("countHint", { max: MAX_LINKS })}
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              <Label htmlFor="invite-list">{t("inviteListLabel")}</Label>
              <Textarea
                id="invite-list"
                rows={7}
                spellCheck={false}
                placeholder={t("inviteListPlaceholder")}
                value={text}
                onChange={(e) => edit(() => setText(e.target.value))}
                aria-describedby="invite-list-hint invite-list-rows"
                className="max-h-80 overflow-y-auto text-[15px] leading-7"
              />
              {/* One line of help, the CSV as a small link at its end. */}
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] leading-5 text-muted">
                <span id="invite-list-hint">{t("inviteListHint", { max: MAX_STUDENT_ROWS })}</span>
                <input ref={fileInput} type="file" accept=".csv,.txt,text/csv,text/plain" className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => {
                    const input = e.currentTarget;
                    void readFile(input.files?.[0]).finally(() => {
                      // The same file can be chosen again after an edit.
                      input.value = "";
                    });
                  }}
                />
                <button type="button" onClick={() => fileInput.current?.click()} className="inline-flex min-h-8 items-center gap-1 font-medium text-ink underline decoration-underline underline-offset-4 hover:decoration-ink">
                  <FileUp className="size-3.5" strokeWidth={1.75} aria-hidden />
                  {t("inviteCsv")}
                </button>
              </div>
              {fileError ? (
                <p role="alert" className="text-[13.5px] font-medium text-ink">
                  {t(fileError === "SIZE" ? "inviteCsvSize" : "inviteCsvRead")}
                </p>
              ) : null}
              <div id="invite-list-rows" aria-live="polite" className="space-y-1">
                {parsed.rows.some((r) => r.problem) ? (
                  <ul className="space-y-1 text-[13px]">
                    {parsed.rows
                      .filter((r) => r.problem)
                      .map((r) => (
                        <li key={r.line} className="tnum">
                          <StatusDot tone="warn" className="text-ink">
                            {t(`inviteRow${r.problem!}`, { line: r.line })}
                          </StatusDot>
                        </li>
                      ))}
                  </ul>
                ) : null}
                {parsed.tooMany ? <p className="text-[13px] text-ink">{t("inviteWaitTOO_MANY", { max: MAX_STUDENT_ROWS })}</p> : null}
                {parsed.rows.length > 0 && !listReason ? <p className="tnum text-[13.5px] font-medium text-ink">{t("inviteReady", { count: parsed.rows.length })}</p> : null}
              </div>
              {parsed.rows.length > 0 ? (
                <section aria-labelledby="invite-preview-title" className="space-y-2 pt-1">
                  <h3 id="invite-preview-title" className="text-[13px] font-medium text-ink">
                    {t("invitePreview")}
                  </h3>
                  <ul tabIndex={0} aria-labelledby="invite-preview-title" className="max-h-64 divide-y divide-line overflow-y-auto rounded-[12px] border border-line bg-surface">
                    {parsed.rows.map((r) => (
                      <li key={r.line} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 px-3 py-2 text-[13.5px] leading-5">
                        <span className="tnum w-14 shrink-0 text-muted">{t("inviteLine", { line: r.line })}</span>
                        <span className={r.problem === "NAME" ? "text-muted italic" : "font-medium text-ink"}>{r.fullName || t("inviteNoName")}</span>
                        <span className={r.problem === "EMAIL" ? "text-muted italic" : "text-muted"}>{r.email || t("inviteNoEmail")}</span>
                        {r.claimed ? <span className="tnum text-muted">{r.claimed}</span> : null}
                        {r.problem ? (
                          <StatusDot tone="warn" className="text-ink">
                            {t(`invitePreview${r.problem}`)}
                          </StatusDot>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}
            </div>
          )}
        </div>
      ),
    },
    exam: {
      id: "exam",
      title: t("inviteExamTitle"),
      lead: <p>{testMode ? tx("examLead") : t("inviteExamLead")}</p>,
      layout: "single",
      mascot: "think",
      primary: { kind: "button", id: "invite-next", label: primaryLabel, waitReason: examReason ? t(`inviteWait${examReason}`) : teilReason, onClick: () => next("exam") },
      note: refusal === "EXAM" || refusal === "CLAIM_REQUIRED" ? refusalNote : null,
      body: (
        <div className="space-y-6">
          {/* The chosen exam's settings sit right under the group it was picked in (exam-step-order.ts). */}
          {examStepBlocks(exam?.group ?? null).map((b) =>
            b === "settings" ? <Fragment key={b}>{examSettings}</Fragment> : b === "course" ? <Fragment key={b}>{courseGroup}</Fragment> : examGroup(b),
          )}
        </div>
      ),
    },
    review: {
      id: "review",
      title: t("inviteReviewTitle"),
      lead: testMode ? null : <p>{t("inviteReviewLead")}</p>,
      layout: "split",
      primary: {
        kind: "button",
        id: "invite-create",
        label: testMode ? tx("create") : byLinks ? li("create", { count: rows.length }) : t("inviteCreate", { count: rows.length }),
        busy: pending,
        busyLabel: t("inviteCreating"),
        waitReason: listWaitText ?? (examReason ? t(`inviteWait${examReason}`) : teilReason ? teilReason : missing ? t("inviteWaitCOVERAGE") : windowReason),
        onClick: submit,
      },
      note: refusal && refusal !== "LIST" && refusal !== "EXAM" && refusal !== "CLAIM_REQUIRED" && refusal !== "WINDOW" ? refusalNote : null,
      body: (
        <div className="space-y-5">
          <SummaryRows
            rows={[
              {
                id: "list",
                label: t("inviteRowStudents"),
                value: <span className="tnum">{testMode ? tx("summary") : byLinks ? li("summary", { count: rows.length }) : t("inviteReady", { count: rows.length })}</span>,
                detail: testMode
                  ? tx("summaryDetail")
                  : byLinks
                  ? li("summaryDetail")
                  : rows
                      .slice(0, 3)
                      .map((r) => r.fullName)
                      .join(", ")
                      .concat(rows.length > 3 ? ` +${rows.length - 3}` : ""),
                edit: testMode ? null : { onClick: change("list") },
              },
              { id: "exam", label: t("inviteRowExam"), value: exam?.name ?? "", detail: exam && !teilOn ? examLine(exam) : null, edit: { onClick: change("exam") } },
              ...(exam?.mode === "LEVEL_VERIFICATION"
                ? [{ id: "claim", label: t("inviteClaim"), value: batch ?? t("inviteClaimPerRow"), edit: { onClick: change("exam") } }]
                : []),
              ...(teilOn ? [{ id: "teil", label: ti("planRow"), value: <TeilPlanLines plans={teilPlans} />, edit: { onClick: change("exam") } }] : []),
              ...(shiftScope?.applies ? [{ id: "shift", label: t("inviteShift"), value: shiftLabel(effectiveShift), edit: { onClick: change("exam") } }] : []),
              ...(courseFormShown ? [{ id: "form", label: cw("formRow"), value: formLabel(courseForm), edit: { onClick: change("exam") } }] : []),
              { id: "language", label: inv("language"), value: <span lang={locale}>{CANDIDATE_LANGUAGE_NAME[locale]}</span>, edit: { onClick: change("language") } },
              ...(testMode ? [] : [{
                id: "opens",
                label: w("rowOpens"),
                value: <span className="tnum">{windowCheck.ok ? (windowCheck.notBefore ? messageDateTime(windowCheck.notBefore, uiLocale, timeZone) : w("opensNow")) : startMode === "later" ? "" : w("opensNow")}</span>,
                edit: { onClick: change("window") },
              },
              {
                id: "expires",
                label: w("rowEnds"),
                value: <span className="tnum">{windowCheck.ok ? messageDateTime(windowCheck.expiresAt, uiLocale, timeZone) : ""}</span>,
                detail: windowReason,
                edit: { onClick: change("window") },
              }]),
            ]}
            changeLabel={flow("change")}
            changedLabel={flow("changed")}
          />
          {testMode ? null : (
            <div className="flex gap-3 rounded-[14px] border border-line bg-canvas px-4 py-3.5">
              <Info className="mt-0.5 size-5 shrink-0 text-ink" strokeWidth={1.75} aria-hidden />
              <p className="text-[14px] leading-[22px] text-ink-2">{t("inviteNoMail")}</p>
            </div>
          )}
          {repeated.length ? <p className="text-[14px] leading-[22px] text-ink">{t("inviteRepeated", { count: repeated.length, list: repeated.slice(0, 3).join(", ") + (repeated.length > 3 ? ` +${repeated.length - 3}` : "") })}</p> : null}
        </div>
      ),
    },
    window: {
      id: "window",
      title: w("windowTitle"),
      lead: <p>{w("windowLead", { zone: zoneLabel(uiLocale, timeZone) })}</p>,
      layout: "single",
      mascot: "think",
      primary: { kind: "button", id: "invite-next", label: flow("backToSummary"), waitReason: windowReason, onClick: () => next("window") },
      note: refusal === "WINDOW" ? refusalNote : null,
      body: (
        <div className="space-y-7">
          <div className="space-y-3">
            <p id="invite-start-label" className="sr-only">
              {w("windowTitle")}
            </p>
            <ChoiceCardGroup
              type="single"
              name="invite-start"
              labelledBy="invite-start-label"
              look="panel"
              columns={2}
              value={[startMode]}
              onChange={([v]) => edit(() => setStartMode(v === "later" ? "later" : "now"))}
              items={[
                { value: "now", label: w("startNow"), description: w("startNowHint") },
                { value: "later", label: w("startLater"), description: w("startLaterHint") },
              ]}
            />
            {startMode === "later" ? (
              <div className="flex flex-wrap gap-4">
                <div className="space-y-1.5">
                  <Label htmlFor="invite-start-date">{w("startDate")}</Label>
                  <Input id="invite-start-date" type="date" value={startDate} min={orgDay(new Date(nowIso), timeZone)} onChange={(e) => edit(() => setStartDate(e.target.value))} className="tnum w-48 text-[16px]" />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="invite-start-time">{w("startTime")}</Label>
                  <Input id="invite-start-time" type="time" value={startTime} onChange={(e) => edit(() => setStartTime(e.target.value))} className="tnum w-36 text-[16px]" />
                </div>
              </div>
            ) : null}
          </div>
          <div className="space-y-3">
            <h3 className="text-[15px] font-semibold text-ink">{w("endTitle")}</h3>
            <p className="text-[13.5px] leading-5 text-muted">{w("endLead")}</p>
            <div className="flex flex-wrap gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="invite-end-date">{w("endDate")}</Label>
                <Input
                  id="invite-end-date"
                  type="date"
                  value={end.date}
                  onChange={(e) =>
                    edit(() => {
                      setEndTouched(true);
                      setEndTime(end.time);
                      setEndDate(e.target.value);
                    })
                  }
                  className="tnum w-48 text-[16px]"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="invite-end-time">{w("endTime")}</Label>
                <Input
                  id="invite-end-time"
                  type="time"
                  value={end.time}
                  onChange={(e) =>
                    edit(() => {
                      setEndTouched(true);
                      setEndDate(end.date);
                      setEndTime(e.target.value);
                    })
                  }
                  className="tnum w-36 text-[16px]"
                />
              </div>
            </div>
            {!endTouched ? <p className="text-[13px] text-muted">{w("endDefault", { days: DEFAULT_WINDOW_DAYS })}</p> : null}
            {windowReason ? (
              <p role="alert" className="text-[14px] font-medium text-ink">
                {windowReason}
              </p>
            ) : null}
          </div>
        </div>
      ),
    },
    language: {
      id: "language",
      title: t("inviteLanguageTitle"),
      lead: <p>{t("inviteLanguageLead")}</p>,
      layout: "single",
      mascot: "think",
      primary: { kind: "button", id: "invite-next", label: flow("backToSummary"), onClick: () => next("language") },
      body: (
        <>
          <p id="invite-language-label" className="sr-only">
            {inv("language")}
          </p>
          <ChoiceCardGroup
            type="single"
            name="invite-language"
            labelledBy="invite-language-label"
            look="panel"
            columns={3}
            value={[locale]}
            onChange={([v]) => setLocale(isCandidateLocale(v) ? v : DEFAULT_CANDIDATE_LOCALE)}
            items={CANDIDATE_LOCALES.map((value) => ({ value, label: <span lang={value}>{CANDIDATE_LANGUAGE_NAME[value]}</span> }))}
          />
        </>
      ),
    },
  };

  return (
    <GuidedFlow
      kicker={testMode ? tx("title") : inv("title")}
      step={screens[step]}
      journey={flowJourney(path, step === "language" || step === "window" ? "review" : step, "review")}
      back={
        step === "list" || (testMode && step === "exam")
          ? { label: flow("back"), href: "/exam/students" }
          : step === "language" || step === "window" || fromSummary
            ? {
                label: flow("back"),
                onClick: () => {
                  setFromSummary(false);
                  nav.go("review");
                },
              }
            : { label: flow("back"), onClick: () => nav.back() }
      }
      exit={{ dirty: text.trim() !== "", href: "/exam/students" }}
      enter={nav.moved}
      arrive={returned}
    />
  );
}
