"use client";

import { useEffect, useState } from "react";
import { Check, Loader2, Mail, PowerOff, WifiOff } from "lucide-react";
import { useLocale } from "next-intl";
import type { CandidateLocale } from "@/i18n/locale";
import { clearAllNotes } from "@/components/candidate/exam/notes/notes-store";
import { AnalysisView } from "@/components/candidate/exam/AnalysisView";
import { ExamEndReport } from "@/components/candidate/ExamEndReport";
import { ExamFeedback } from "@/components/candidate/exam/ExamFeedback";
import { CandidateColumn } from "@/components/candidate/Shell";
import { useProctor } from "@/components/candidate/proctor/ProctorProvider";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/cn";
import { Mascot } from "@/components/visual/mascot";
import { SectionTile } from "@/components/visual/section-look";
import type { StudentResult } from "@/lib/exam-flow";
import { FINISH_DRAIN_MS, finishUploadPhase } from "@/lib/proctor/recording-status";
import type { ExamMode, Section } from "@/lib/exam/types";
import { isPreA1, levelLabel } from "@/lib/exam/level-label";
import { useT } from "@/i18n/candidate-client";

/**
 * The end. Every device is switched off first and the student is told so.
 * When the exam was recorded, its last segments are still uploading: until
 * they are, the screen asks the student to keep the tab open instead of
 * telling them to rest. The result appears only as far as the school allows
 * and only once a teacher has finalized it; a level exam recommends no course.
 * A course test (`mode`, spec 2026-10-28) has no level at all: until the
 * teacher releases it the screen says the teacher will share the result, and
 * after that it shows the outcome, the points and the course to continue in.
 * The next step is always concrete: who to write to,
 * and a way to report that something went wrong (collapsed until asked for).
 *
 * Under the closing card sits the optional experience survey (ExamFeedback):
 * stars first, the rest once a star is chosen, one answer per exam, nothing
 * about the exam's score or level.
 *
 * Soft look: finishing is worth a small celebration (the mascot pops in once
 * with a badge, motion-safe only) and the sections the student got
 * through, each in its own colour. It celebrates finishing, never a score:
 * nothing here says how any answer went. A terminated exam gets none of it.
 */
export function Finished({
  token,
  name,
  result,
  terminated,
  terminationReason,
  contactEmail,
  feedbackAnswered,
  sections = [],
  mode,
  teil = false,
}: {
  token: string;
  name: string;
  result: StudentResult;
  terminated: boolean;
  terminationReason: string | null;
  contactEmail: string | null;
  /** The server's word that the experience survey is already answered: the card is not offered again. */
  feedbackAnswered: boolean;
  /** What kind of exam this was; a course test has no level and says so. Absent: a level exam. */
  mode?: ExamMode;
  /** A Teil exam (`CandidateState.teil` is set): no level anywhere, and while the teacher works the screen says so. */
  teil?: boolean;
  /**
   * The exam's sections, in order; empty draws no row. A finished, not
   * terminated attempt has every section closed (handed in or timed out), so
   * each one is drawn done.
   */
  sections?: Section[];
}) {
  const t = useT("result");
  const sec = useT("section");
  const an = useT("analysis");
  const teilT = useT("teilOutcome");
  const locale = useLocale() as CandidateLocale;
  const v = useT("visual");
  const m = useT("mascot");
  const rec = useT("recordingSafety");
  const { engine, snap } = useProctor();
  const [streamsOff, setStreamsOff] = useState(false);
  const [drainTimedOut, setDrainTimedOut] = useState(false);

  // The student's browser-only notes end with the exam.
  useEffect(() => {
    clearAllNotes(token);
  }, [token]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (engine) await engine.stop();
      if (cancelled) return;
      // Only a proctored exam had streams to turn off; an unproctored one says nothing.
      setStreamsOff(!!engine);
      // The last segments are still on their way. The wait is bounded; the
      // upload is not, and the page asks before it is left while any wait.
      if (engine && !(await engine.drainRecording(FINISH_DRAIN_MS)) && !cancelled) setDrainTimedOut(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [engine]);

  const pending = snap?.upload?.pending ?? 0;
  const upload = finishUploadPhase({ recorded: !!snap?.upload, stopped: streamsOff, pending, timedOut: drainTimedOut });
  const uploading = upload === "sending" || upload === "slow";
  const released = result.released;
  const courseTest = mode === "COURSE_TEST";
  // A Teil exam has no level and its own box; a result that carries `teil` is one even if the flag was not passed.
  const teilExam = teil || !!result.teil;
  // The analysis, or a course or Teil exam's result: all of them are drawn by AnalysisView.
  const analysed = released && !!(result.analysis || result.course || result.teil);
  const survey = !terminated && !feedbackAnswered;
  return (
    <CandidateColumn width={survey ? 1040 : 560}>
      {/* With the survey open, wide screens put it beside the closing card so it is seen without scrolling. */}
      <div className={survey ? "mx-auto max-w-[560px] lg:grid lg:max-w-none lg:grid-cols-[560px_minmax(0,1fr)] lg:items-start lg:gap-6" : undefined}>
      <div className="relative overflow-hidden rounded-2xl border border-line bg-surface px-6 pb-7 pt-8 shadow-card sm:px-8">
        {terminated ? (
          <span aria-hidden className="mx-auto grid size-16 place-items-center rounded-full bg-subtle text-muted">
            <PowerOff className="size-7" strokeWidth={2} />
          </span>
        ) : (
          <div className="flex flex-col items-center gap-3">
            <Mascot pose="celebrate" size="spot" />
            <Badge tone="mint" size="md">
              <Check aria-hidden strokeWidth={3} />
              {m("finishedBadge")}
            </Badge>
          </div>
        )}

        <h1 className="mt-5 text-center text-[28px] font-extrabold leading-[1.2] tracking-[-0.01em] text-ink">
          {terminated ? t("terminatedTitle") : v("finishedTitle")}
        </h1>
        {name ? <p className="mt-1 text-center text-[15px] font-semibold text-muted">{name}</p> : null}
        <p className="mx-auto mt-4 max-w-[44ch] text-center text-[15.5px] leading-[1.65] text-ink-2">
          {terminated
            ? `${terminationReason === "SCREEN_SHARE_GONE" || terminationReason === "FULLSCREEN_EXITS" ? t(`reason${terminationReason}`) : ""} ${t("terminatedNext")}`
            : uploading
              ? rec("bodyWhileSending")
              : v("finishedBody")}
        </p>

        {uploading ? (
          <p
            role="status"
            aria-live="polite"
            className="mx-auto mt-4 flex max-w-[44ch] items-start justify-center gap-2.5 rounded-xl bg-sun-soft px-4 py-3 text-start text-[14px] font-semibold leading-[1.5] text-ink"
          >
            {upload === "sending" ? (
              <Loader2 aria-hidden className="mt-0.5 size-4 shrink-0 text-sun motion-safe:animate-spin" strokeWidth={2.5} />
            ) : (
              <WifiOff aria-hidden className="mt-0.5 size-4 shrink-0 text-sun" strokeWidth={2.5} />
            )}
            <span>
              {upload === "slow"
                ? rec("slow", { count: pending })
                : pending > 0
                  ? rec("sendingCount", { count: pending })
                  : rec("sending")}
            </span>
          </p>
        ) : null}

        {!terminated && sections.length ? (
          <div className="mt-6 rounded-xl bg-paper px-4 py-4">
            <ul className="flex flex-wrap justify-center gap-3">
              {sections.map((section) => (
                <li key={section} className="relative">
                  <SectionTile section={section} size="lg" />
                  <span aria-hidden className="absolute -bottom-1 -end-1 grid size-5 place-items-center rounded-full border-2 border-paper bg-accent text-white">
                    <Check className="size-3" strokeWidth={3.5} />
                  </span>
                  <span className="sr-only">{`${sec(section)}, ${v("sectionDone")}`}</span>
                </li>
              ))}
            </ul>
            <p className="tnum mt-3 text-center text-[13.5px] font-bold text-ink-2">
              {v("sectionsDone", { total: sections.length })}
            </p>
          </div>
        ) : null}

        {streamsOff ? (
          <p className="mt-4 flex items-center justify-center gap-2 text-[13.5px] text-muted">
            <span aria-hidden className="grid size-4 place-items-center rounded-full bg-mint-soft text-mint">
              <Check className="size-2.5" strokeWidth={3.5} />
            </span>
            {t("streamsOff")}
          </p>
        ) : null}
        {upload === "done" ? (
          <p className="mt-1.5 flex items-center justify-center gap-2 text-[13.5px] text-muted">
            <span aria-hidden className="grid size-4 place-items-center rounded-full bg-mint-soft text-mint">
              <Check className="size-2.5" strokeWidth={3.5} />
            </span>
            {rec("sent")}
          </p>
        ) : null}

        {!terminated ? (
          <section className="mt-7 border-t border-row-line pt-6">
            <h2 className="text-[15px] font-extrabold text-ink">{analysed ? an("title") : v("nextTitle")}</h2>
            {analysed ? (
              <>
                <AnalysisView result={result} t={an} sectionName={(s) => sec(s)} teil={{ t: teilT, locale }} className="mt-3" />
                <p className="mt-5 text-center">
                  <a
                    className="text-[14px] font-semibold text-ink underline decoration-underline underline-offset-2"
                    href={`/a/${encodeURIComponent(token)}/done/print`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {an("print")}
                  </a>
                </p>
              </>
            ) : released && result.levelShown && !courseTest && !teilExam ? (
              result.verification ? (
                <>
                  {/* A level verification: whether the stated level holds, never a letter or a point. */}
                  <div className="mt-3 rounded-xl bg-mint-soft px-5 py-4">
                    <div className="text-[13px] font-bold text-mint">{t("verificationTitle")}</div>
                    {result.outcome ? <p className="mt-1 text-[15px] font-semibold leading-[1.5] text-ink">{t(`outcome${result.outcome}`)}</p> : null}
                  </div>
                  {result.verification.skills.length ? (
                    <>
                      <h3 className="mt-5 text-[13px] font-bold text-muted">{t("skills")}</h3>
                      <ul className="mt-2 flex flex-col gap-2">
                        {result.verification.skills.map((s) => (
                          <li key={s.section} className="flex items-center gap-3 text-[14.5px]">
                            <SectionTile section={s.section} className="size-8 rounded-md [&>svg]:size-4" />
                            <span className="flex-1 font-semibold text-ink-2">{sec(s.section)}</span>
                            <Badge tone="outline" size="md" className="text-ink">
                              {t(s.reached ? "skillReached" : "skillNotReached")}
                            </Badge>
                          </li>
                        ))}
                      </ul>
                    </>
                  ) : null}
                </>
              ) : (
              <>
                <div className="mt-3 flex items-center gap-4 rounded-xl bg-mint-soft px-5 py-4">
                  <div className="min-w-0 flex-1">
                    <div className="text-[13px] font-bold text-mint">{t("overall")}</div>
                    {result.outcome ? <p className="mt-1 text-[14px] leading-[1.5] text-ink-2">{t(`outcome${result.outcome}`)}</p> : null}
                    {isPreA1(result.overall) ? <p className="mt-1 text-[14px] leading-[1.5] text-ink-2">{an("levelA0Note")}</p> : null}
                  </div>
                  {/* "A0 (Pre-A1)" is long: it gets a smaller size than the one-token levels. */}
                  <div className={cn("tnum font-black text-ink", isPreA1(result.overall) ? "text-end text-[26px] leading-tight" : "text-[44px] leading-none")}>
                    {levelLabel(result.overall, an("levelA0")) ?? "-"}
                  </div>
                </div>
                {result.skills?.length ? (
                  <>
                    <h3 className="mt-5 text-[13px] font-bold text-muted">{t("skills")}</h3>
                    <ul className="mt-2 flex flex-col gap-2">
                      {result.skills.map((s) => (
                        <li key={s.section} className="flex items-center gap-3 text-[14.5px]">
                          <SectionTile section={s.section} className="size-8 rounded-md [&>svg]:size-4" />
                          <span className="flex-1 font-semibold text-ink-2">{sec(s.section)}</span>
                          <Badge tone="outline" size="md" className="tnum text-ink">
                            {levelLabel(s.level, an("levelA0")) ?? "-"}
                          </Badge>
                        </li>
                      ))}
                    </ul>
                  </>
                ) : null}
              </>
              )
            ) : (
              <p className="mt-2 text-[14.5px] leading-[1.6] text-ink-2">
                {result.visibility === "NONE" && teilExam
                  ? t("none")
                  : teilExam
                    ? teilT(result.waitingFor === "NOT_SAT" ? "waitNotSat" : "wait")
                    : courseTest
                      ? t("courseWait")
                      : result.visibility === "NONE"
                        ? t("none")
                        : result.awaitingTeacher
                      ? t(result.waitingFor === "REVIEW" ? "pendingReview" : "pending")
                      : t("notReleased")}
              </p>
            )}
          </section>
        ) : null}

        <div className="mt-5 flex justify-center">
          <ExamEndReport token={token} />
        </div>

        <div className="mt-4 flex flex-col items-center gap-2 text-[13.5px] text-muted">
          {contactEmail ? (
            <span className="inline-flex flex-wrap items-center justify-center gap-1.5">
              <Mail aria-hidden className="size-4" strokeWidth={2} />
              {t("contact", { email: "" })}
              <a className="font-semibold text-ink underline decoration-underline underline-offset-2" href={`mailto:${contactEmail}`}>
                {contactEmail}
              </a>
            </span>
          ) : null}
          <a className="underline decoration-underline underline-offset-2 hover:text-ink" href={`/a/${encodeURIComponent(token)}/rights`}>
            {t("rights")}
          </a>
        </div>
      </div>
      {/* The experience survey: its own calm card under (wide: beside) the closing one, skippable, never for an ended (terminated) exam. */}
      {survey ? (
        <div className="lg:sticky lg:top-6 lg:[&>section]:mt-0">
          <ExamFeedback token={token} answered={feedbackAnswered} />
        </div>
      ) : null}
      </div>
    </CandidateColumn>
  );
}
