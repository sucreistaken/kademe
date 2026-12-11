import Link from "next/link";
import { finalize, release, undoAcceptAsCorrect } from "@/app/(manager)/exam/students/[id]/actions";
import { Dot, INTEGRITY_TONE, STATUS_TONE, shortDateTime } from "@/components/panel/bits";
import { isNoiseType } from "@/components/panel/integrity/groups";
import { groupMarkers } from "@/components/panel/integrity/markers";
import { reportAllowed } from "@/components/panel/report/model";
import { ExamFeedbackBox } from "@/components/panel/result/exam-feedback-box";
import { IntegrityPanel } from "@/components/panel/result/integrity-panel";
import { ObjectiveSection, isBankEmptySkip } from "@/components/panel/result/objective-section";
import { ExamRecordingPlayer } from "@/components/panel/result/recording-player";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Notice } from "@/components/ui/notice";
import { UndoStrip } from "@/components/ui/undo-strip";
import { managerT } from "@/i18n/manager";
import type { PanelLocale } from "@/i18n/locale";
import type { SessionUser } from "@/lib/auth";
import { can } from "@/lib/authorize";
import { cn } from "@/lib/cn";
import { finalizeBlockers, finalizeChecklist, waitingSections } from "@/lib/exam/finalize-blockers";
import { isProblemArea, splitProblemMessage } from "@/lib/exam/problem-reports";
import { skillOfSection, type ResolvedTeilConfig } from "@/lib/exam/teil/config";
import { teilPartLabel } from "@/lib/exam/teil/labels";
import { teilCloseOf, teilShortsCheckedOf } from "@/lib/exam/teil/overrides";
import { isObjectiveSection, type Section } from "@/lib/exam/types";
import { intlTag } from "@/lib/format";
import { ORG_TIMEZONE } from "@/lib/org-timezone";
import type { StoredFeedback } from "@/server/exam-feedback";
import { loadIntegrityView, type loadResultView, type StudentRow } from "@/server/panel";
import type { listProblemReports } from "@/server/problem-reports";
import { loadRecordingSegments, recordingConsent } from "@/server/recordings";
import { loadAcceptances } from "@/server/result-review";
import { dialogTurnsView } from "./dialog-view";
import { teilChecklistTasks, teilHistory, teilModuleName, teilModuleNames, teilResultView, teilSittingState, unmatchedShortAnswers } from "./model";
import { teilPointsText } from "./numbers";
import { TeilDecisionCard, TeilModulesCard, TeilOpenCard, TeilPartsCard, TeilShortAnswersCard } from "./result-cards";
import { TeilTaskBlock, gradedPartOf, type TeilPanelGrading } from "./task-block";
import { shownStudentName } from "@/lib/student-name";
import { WritingProcessCard } from "@/components/panel/result/writing-process-card";
import { loadWritingProcesses } from "@/server/writing-process";

type View = NonNullable<Awaited<ReturnType<typeof loadResultView>>>;

/**
 * One student's Teil exam result (plan 2026-12-04, P4): a sibling of the course test's sheet. The decision line comes
 * first (Bestanden or not, total of 200, band), then the module table, the decision with its reasons and the next
 * course, and the part diagnostics; an open result says which modules were not sat and how to close it. The module
 * tabs reuse the question review and hold the writing and speaking bands; the rail keeps the checklist and the one
 * filled button (finalize, then release). Old snapshots never reach this page (`resolvedTeil` in page.tsx).
 */
export async function TeilResultPage({
  user,
  locale,
  view,
  teil,
  row,
  problems,
  feedback,
  sp,
  id,
}: {
  user: SessionUser;
  locale: PanelLocale;
  view: View;
  teil: ResolvedTeilConfig;
  row: StudentRow | undefined;
  problems: Awaited<ReturnType<typeof listProblemReports>>;
  feedback: StoredFeedback | null;
  sp: Record<string, string | undefined>;
  id: string;
}) {
  const t = managerT(locale);
  const { assessment, candidate, attempt, result } = view;
  const cfg = assessment.blueprintSnapshot;
  const computed = result?.computed ?? null;
  const final = result?.status === "FINAL";
  const ended = !!attempt?.completedAt || !!attempt?.terminatedAt;
  const canGrade = can(user, "result:grade") && ended;
  const canFinalize = can(user, "result:finalize");
  const tab = sp.tab ?? "summary";
  const tabs = ["summary", ...view.sections, "integrity"];
  const moduleOf = (section: string) => teilModuleName(skillOfSection(section as Section));

  const sitting = teilSittingState({ teil, runs: view.runs, ended });
  const tv = teilResultView({ computed, final, finalOutcome: result?.finalOutcome ?? null, locale, config: teil, sitting2Awaited: sitting.awaiting });
  const decided = tv.headline === "PASS" || tv.headline === "FAIL";
  const close = teilCloseOf(result?.skillOverrides);
  const shortsChecked = teilShortsCheckedOf(result?.skillOverrides);
  const who = (userId: string | null | undefined) => (userId ? (view.nameOf[userId] ?? "") : "");

  const runFor = (s: string) => view.runs.find((r) => r.section === s);
  // Each recording's stored length: a dialogue turn whose length is zero says "recording empty" instead of a 0:00 player.
  const durations = Object.fromEntries(view.media.map((m) => [m.id, m.durationMs ?? null]));
  const responsesFor = (s: string) => {
    const run = runFor(s);
    return run ? view.responses.filter((r) => r.sectionRunId === run.id) : [];
  };
  const gradingOf = (responseId: string): TeilPanelGrading | null => {
    const g = view.gradings.find((x) => x.itemResponseId === responseId);
    return g
      ? { id: g.id, status: g.status, teilProposal: g.teilProposal ?? null, teilBands: g.teilBands ?? null, aiError: g.aiError, reason: g.reason, decidedBy: g.decidedBy, updatedAt: g.updatedAt }
      : null;
  };

  // What the finalize button waits for: the same rules finalizeResult applies (src/lib/exam/finalize-blockers.ts).
  const blockers = finalizeBlockers(computed, ended);
  const checklist = finalizeChecklist({
    sections: view.sections,
    computed,
    submitted: new Set(view.runs.filter((r) => r.submittedAt).map((r) => r.section)),
    tasks: teilChecklistTasks(view.sections, view.responses, view.runs, view.gradings),
  });
  const waiting = waitingSections(checklist.rows);
  // Each line under the button says what finalize waits for; the Teil ones open the card where the teacher acts.
  const blockerLines = blockers.flatMap((b): Array<{ text: string; href?: string }> => {
    if (b.code === "RUNNING") return [{ text: sitting.awaiting ? t("teilPanel.headSITTING2") : t("result.finalizeRunning") }];
    if (b.code === "GRADING" || b.code === "UNDECIDED") return waiting.length ? [] : [{ text: t("result.finalizeGrading") }];
    if (b.code === "OPEN_MODULES") return [{ text: t("teilPanel.blockOpen", { modules: teilModuleNames(b.skills) }), href: `/exam/students/${id}?tab=summary` }];
    if (b.code === "SHORT_CHECK") return [{ text: t("teilPanel.blockShorts", { n: b.count }), href: `/exam/students/${id}?tab=summary#shorts` }];
    return [{ text: t("result.errNotReady") }];
  });
  if (blockers.some((b) => b.code === "GRADING" || b.code === "UNDECIDED")) {
    blockerLines.push(...waiting.map((w) => ({ text: t(w.open === 1 ? "result.finalizeWaitingOne" : "result.finalizeWaiting", { section: moduleOf(w.section), n: w.open }) })));
  }

  const errors: Record<string, string> = {
    reason: t("result.reasonRequired"),
    bands: t("teilPanel.errBands"),
    changed: t("teilPanel.errChanged"),
    open: t("teilPanel.errOpen"),
    running: t("teilPanel.errRunning"),
    notOpen: t("teilPanel.errNotOpen"),
    invalid: t("result.errInvalid"),
    UNDECIDED: t("result.errUndecided"),
    NOT_READY: t("result.errNotReady"),
  };
  const errorText = sp.error ? (errors[sp.error] ?? t("result.errNotReady")) : null;

  // The first tab lists the typed answers to check (a form's fields inside Schreiben too); an objective tab reviews its
  // own questions, and the Schreiben tab its form (A1 W1), which is key-scored like them.
  const acceptanceSections = tab === "summary" ? view.sections : isObjectiveSection(tab as Section) || tab === "WRITING" ? [tab] : [];
  const acceptances = await loadAcceptances(user.orgId, acceptanceSections.flatMap((s) => responsesFor(s).map((r) => r.id)));
  const shortAnswers = tab === "summary" ? unmatchedShortAnswers(acceptanceSections.flatMap(responsesFor), acceptances) : [];
  const isForm = (r: { itemSnapshot: { type: string } }) => r.itemSnapshot.type === "GAP_FILL";

  const integrity = tab === "integrity" && attempt ? await loadIntegrityView(attempt.id) : null;
  const canWatch = can(user, "media:view");
  const recording = integrity && attempt && canWatch ? await loadRecordingSegments(user.orgId, attempt.id) : null;
  // The writing tab's process logs (teacher-only replay, writing-process-card.tsx); none for an exam that was not proctored.
  const writingViews = tab === "WRITING" && cfg.proctoring.preset !== "OFF" ? await loadWritingProcesses(user.orgId, responsesFor("WRITING").map((r) => r.id)) : {};
  const consentCoversRecording = integrity ? await recordingConsent(assessment.id) : null;
  const sectionSpans = view.runs
    .filter((r) => r.startedAt)
    .map((r) => ({ section: r.section, start: r.startedAt!.getTime(), end: (r.submittedAt ?? new Date()).getTime() }));

  const partOfGrading = (gradingId: string) => {
    const g = view.gradings.find((x) => x.id === gradingId);
    const part = view.responses.find((r) => r.id === g?.itemResponseId)?.itemSnapshot.teil?.part;
    return part ? teilPartLabel(part) : null;
  };
  const history = teilHistory(view.gradingRevs, view.resultRevs, partOfGrading);
  const historyText = (h: (typeof history)[number]) =>
    h.kind === "bands"
      ? t("teilPanel.historyBands", {
          part: h.part || "-",
          from: h.from === null ? "-" : teilPointsText(h.from, locale),
          to: h.to === null ? "-" : teilPointsText(h.to, locale),
          reason: h.reason,
        })
      : h.kind === "close"
        ? t("teilPanel.historyClose", { as: t(`teilPanel.closeAs${h.as}`), reason: h.reason })
        : h.kind === "shorts"
          ? t("teilPanel.historyShorts")
          : h.text;

  return (
    <main className="mx-auto max-w-[1360px] px-6 py-8">
      <Link href="/exam/students" className="text-[13px] text-muted hover:text-ink">
        {t("result.back")}
      </Link>

      {/* Decision line */}
      <div className="mt-3 flex flex-wrap items-end justify-between gap-6 border-b border-line pb-6">
        <div>
          <h1 className="text-headline text-ink">{shownStudentName(candidate.fullName, t("linkInvite.nameless"))}</h1>
          <p className="mt-1 text-[13.5px] text-muted">
            {assessment.blueprintName} · <span lang="de">{teilModuleNames(tv.modules)}</span> · {shortDateTime(attempt?.completedAt ?? null, locale)}
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-8">
          <div>
            <div className="text-[12px] uppercase tracking-[0.04em] text-muted">{t("courseResult.outcomeLabel")}</div>
            <div data-testid="teil-headline" className={cn("text-[26px] font-bold leading-tight", tv.final ? "text-ink" : "text-ink-3")}>
              {decided && !tv.final ? `${t("result.preliminary")}: ` : ""}
              {t(`teilPanel.${tv.headlineKey}`)}
            </div>
            {tv.total !== null ? <div className="tnum mt-1 text-[13px] text-ink-2">{t("teilPanel.totalLine", { total: tv.total, max: tv.max, pct: tv.pct ?? "" })}</div> : null}
          </div>
          {row ? <Dot tone={STATUS_TONE[row.status]}>{t(`status.${row.status}`)}</Dot> : null}
          {reportAllowed(result?.status) ? (
            <Link href={`/exam/students/${id}/report`} className="inline-flex h-9 items-center rounded-[8px] border border-line-strong px-3 text-[13px] font-medium text-ink hover:bg-canvas">
              {t("resultReport.button")}
            </Link>
          ) : (
            <span title={t("resultReport.buttonBlocked")} aria-disabled="true" className="inline-flex h-9 cursor-not-allowed items-center rounded-[8px] border border-line px-3 text-[13px] font-medium text-muted">
              {t("resultReport.button")}
            </span>
          )}
        </div>
      </div>

      {problems.length ? (
        <section id="problems" aria-labelledby="problems-title" className="mt-6 scroll-mt-6">
          <h2 id="problems-title" className="mb-2.5 text-[12px] font-semibold tracking-[0.07em] text-muted uppercase">
            {t("result.problemsTitle")} ({problems.length})
          </h2>
          <Card className="divide-y divide-line">
            {problems.map((report) => {
              const { area, note } = splitProblemMessage(report.message);
              return (
                <div key={report.id} className="px-5 py-3.5">
                  <p className="text-[12.5px] text-muted">
                    <span className="tnum">{shortDateTime(report.createdAt, locale)}</span>
                    {area ? ` · ${isProblemArea(area) ? t(`result.problemArea${area}`) : area}` : ""}
                  </p>
                  <p className="mt-0.5 text-[14px] leading-[1.55] whitespace-pre-line text-ink">{note || t("result.problemNoText")}</p>
                </div>
              );
            })}
          </Card>
        </section>
      ) : null}

      <div className="mt-6 grid gap-8 lg:grid-cols-[1fr_320px]">
        <div className="min-w-0">
          <nav className="mb-6 flex flex-wrap gap-1">
            {tabs.map((k) => (
              <Link
                key={k}
                href={`/exam/students/${id}?tab=${k}`}
                lang={k === "summary" || k === "integrity" ? undefined : "de"}
                className={cn("rounded-[8px] px-3 py-1.5 text-[13.5px]", k === tab ? "bg-accent-soft font-medium text-accent" : "text-muted hover:bg-canvas hover:text-ink")}
              >
                {k === "summary" ? t("courseResult.tabSheet") : k === "integrity" ? t("result.tabIntegrity") : moduleOf(k)}
              </Link>
            ))}
          </nav>

          {errorText ? (
            <Notice role="alert" className="mb-4">
              {errorText}
            </Notice>
          ) : null}

          {tab === "summary" ? (
            <div className="flex flex-col gap-6">
              <TeilOpenCard
                t={t}
                assessmentId={id}
                view={tv}
                awaiting={sitting.awaiting}
                waiting={sitting.waiting}
                lastDay={row?.expiresAt ? shortDateTime(row.expiresAt, locale) : null}
                canClose={canFinalize && !final}
                reasonMissing={sp.error === "reason"}
              />
              <TeilShortAnswersCard
                t={t}
                assessmentId={id}
                answers={shortAnswers}
                decisive={tv.shortCheck.decisive}
                checkedBy={shortsChecked ? who(shortsChecked.userId) : null}
                canGrade={canGrade && !final}
              />
              <TeilModulesCard t={t} view={tv} assessmentId={id} />
              <TeilDecisionCard t={t} view={tv} closedBy={close ? { name: who(close.userId), reason: close.reason } : null} />
              <TeilPartsCard t={t} view={tv} />
              {feedback ? <ExamFeedbackBox feedback={feedback} locale={locale} t={t} /> : null}
            </div>
          ) : null}

          {isObjectiveSection(tab as Section) ? (
            isBankEmptySkip(runFor(tab)) ? (
              <Card className="p-5 text-[14px] text-ink-2">{t("resultReview.skippedBankEmpty")}</Card>
            ) : (
              <ObjectiveSection t={t} section={tab as Section} tab={tab} responses={responsesFor(tab)} run={runFor(tab)} acceptances={acceptances} canGrade={canGrade && !final} level={null} />
            )
          ) : null}

          {sp.undo === "accept" && sp.response && canGrade && !final && acceptances[sp.response] ? (
            <UndoStrip message={t("resultReview.acceptedUndo")} action={undoAcceptAsCorrect} hiddenFields={{ responseId: sp.response, tab, ...(sp.gap ? { gapId: sp.gap } : {}) }} />
          ) : null}

          {tab === "WRITING" || tab === "SPEAKING" ? (
            <div className="flex flex-col gap-8">
              {responsesFor(tab).length === 0 ? <p className="text-[14px] text-muted">{runFor(tab)?.submittedAt ? t("courseResult.noTasks") : t("result.inProgress")}</p> : null}
              {/* A form (A1 W1) is scored by its key: reviewed and accepted field by field like an objective module. */}
              {responsesFor(tab).some(isForm) ? (
                <ObjectiveSection t={t} section={tab as Section} tab={tab} responses={responsesFor(tab).filter(isForm)} run={runFor(tab)} acceptances={acceptances} canGrade={canGrade && !final} level={null} />
              ) : null}
              {responsesFor(tab).filter((r) => !isForm(r)).map((r, i, all) => {
                const media = view.media.find((m) => m.id === r.answer?.mediaAssetId);
                const transcript = view.transcripts.find((x) => x.mediaAssetId === media?.id);
                const src = media ? view.mediaUrls[media.id] : undefined;
                return (
                  <TeilTaskBlock
                    key={r.id}
                    t={t}
                    response={r}
                    grading={gradingOf(r.id)}
                    part={gradedPartOf(teil.parts, r.itemSnapshot.teil?.part)}
                    tab={tab}
                    canGrade={canGrade && !final}
                    nameOf={view.nameOf}
                    index={i + 1}
                    total={all.length}
                    studentName={candidate.fullName ?? "transcript"}
                    recording={src ? { src, words: transcript?.words ?? [], text: transcript?.text ?? "", noSpeech: !!transcript && !transcript.text.trim() } : null}
                    dialog={dialogTurnsView({ snapshot: r.itemSnapshot, answer: r.answer, mediaUrls: view.mediaUrls, transcripts: view.transcripts, durations })}
                    locale={locale}
                    writingProcess={tab === "WRITING" ? <WritingProcessCard t={t} view={writingViews[r.id]} proctored={cfg.proctoring.preset !== "OFF"} /> : null}
                  />
                );
              })}
            </div>
          ) : null}

          {tab === "integrity" && integrity && attempt ? (
            <IntegrityPanel
              t={t}
              view={integrity}
              summary={attempt.integritySummary ?? null}
              proctored={cfg.proctoring.preset !== "OFF"}
              assessmentId={id}
              outcome={attempt.integrityOutcome}
              canDecide={can(user, "integrity:decide")}
              startedAt={(attempt.startedAt ?? attempt.createdAt).getTime()}
              endedAt={(attempt.completedAt ?? new Date()).getTime()}
              sections={sectionSpans}
              hasRecording={!!recording?.segments.length}
              recording={
                recording?.segments.length ? (
                  <ExamRecordingPlayer
                    attemptId={attempt.id}
                    segments={recording.segments}
                    window={{ start: (attempt.startedAt ?? attempt.createdAt).getTime(), end: (attempt.completedAt ?? attempt.terminatedAt ?? new Date()).getTime() }}
                    sections={sectionSpans.map((s) => ({ key: s.section, label: moduleOf(s.section), start: s.start, end: s.end }))}
                    markers={groupMarkers(
                      integrity.events
                        .filter(({ event }) => event.severity !== "INFO" && !isNoiseType(event.type))
                        .map(({ event }) => ({ id: event.id, type: event.type, at: event.startedAt.getTime(), severity: event.severity as "HIGH" | "MEDIUM" | "LOW" })),
                    ).map((m) => ({ id: m.id, label: t(`eventType.${m.type}` as "eventType.TAB_HIDDEN"), at: m.at, severity: m.severity, count: m.count }))}
                    purgeOn={
                      recording.purgeAfter
                        ? recording.purgeAfter.toLocaleDateString(intlTag(locale), { day: "numeric", month: "long", year: "numeric", timeZone: ORG_TIMEZONE })
                        : null
                    }
                  />
                ) : (
                  <p className="text-[12.5px] text-muted">
                    {consentCoversRecording === false ? t("recordingSafety.oldConsent") : canWatch ? t("examRecording.empty") : t("examRecording.noPermission")}
                  </p>
                )
              }
            />
          ) : null}
        </div>

        {/* Rail: each module's points, the total, where the teacher is, and the one action. */}
        <aside id="finalize" className="scroll-mt-6 lg:sticky lg:top-6 lg:self-start">
          <Card className="p-5 shadow-panel">
            <ul className="divide-y divide-line">
              {tv.skills.map((s) => (
                <li key={s.skill} className="flex items-baseline justify-between py-2">
                  <span lang="de" className="text-[13.5px] text-ink-2">
                    {s.name}
                  </span>
                  {s.state === "NOT_SAT" || s.state === "RUNNING" ? (
                    <span className="text-[12.5px] text-muted">{s.state === "NOT_SAT" ? t("teilPanel.cellNotSat") : t("teilPanel.cellRunning")}</span>
                  ) : (
                    <span className="tnum text-[15px] font-bold text-ink">
                      {s.score ?? "-"}
                      <span className="text-[12.5px] font-medium text-muted"> / {s.weight}</span>
                    </span>
                  )}
                </li>
              ))}
            </ul>
            <div className="mt-3 flex items-baseline justify-between border-t border-line pt-3">
              <span className="text-[13.5px] font-semibold text-ink">{t("courseResult.totalRow")}</span>
              <span className="tnum text-[20px] font-bold text-ink">
                {tv.total ?? "-"}
                <span className="text-[13px] font-medium text-muted"> / {tv.max || "-"}</span>
              </span>
            </div>

            <div className="mt-5">
              {final ? (
                <>
                  <p className="text-[13px] text-muted">{t("result.finalized", { date: shortDateTime(result?.finalizedAt ?? null, locale) })}</p>
                  {result?.releasedAt ? (
                    <p className="mt-1 text-[13px] text-muted">{t("result.released", { date: shortDateTime(result.releasedAt, locale) })}</p>
                  ) : attempt?.integrityOutcome === "INVALID" ? (
                    <p className="mt-1 text-[13px] text-muted">{t("result.errInvalid")}</p>
                  ) : canFinalize ? (
                    <form action={release} className="mt-3">
                      <input type="hidden" name="assessmentId" value={id} />
                      {/* A Teil exam shows the student its points and outcome; there is no CEFR level to hide. */}
                      <input type="hidden" name="levelShown" value="on" />
                      <button type="submit" className={cn(buttonVariants({ variant: "primary", size: "lg" }), "h-11 w-full")}>
                        {t("result.release")}
                      </button>
                    </form>
                  ) : null}
                </>
              ) : (
                <>
                  <div className="mb-4">
                    <div className="flex items-baseline justify-between gap-2">
                      <h2 className="text-[13.5px] font-semibold text-ink">{t("result.checklistTitle")}</h2>
                      <span className="tnum text-[12.5px] font-medium text-ink-2">{t("result.checklistProgress", { done: checklist.done, total: checklist.total })}</span>
                    </div>
                    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-canvas" aria-hidden="true">
                      <div className="h-full rounded-full bg-accent" style={{ width: `${checklist.total ? Math.round((checklist.done / checklist.total) * 100) : 0}%` }} />
                    </div>
                    <ul className="mt-3 flex flex-col gap-2">
                      {checklist.rows.map((r) => {
                        const href = `/exam/students/${id}?tab=${r.section}${r.firstOpenResponseId ? `#t-${r.firstOpenResponseId}` : ""}`;
                        const actionable = r.state === "todo" || r.state === "aiPending";
                        const notSat = tv.skills.find((s) => s.section === r.section)?.state === "NOT_SAT";
                        return (
                          <li key={r.section}>
                            <Link
                              href={href}
                              className={cn(
                                "block rounded-[10px] px-3 py-2 text-[13px] transition-colors",
                                r.state === "done" ? "bg-success-soft hover:brightness-[0.98]" : "bg-canvas hover:bg-line",
                                r.section === tab && "ring-2 ring-accent",
                              )}
                            >
                              <div className="flex items-baseline justify-between gap-2">
                                <span lang="de" className="font-semibold text-ink">
                                  {moduleOf(r.section)}
                                </span>
                                <span className={cn("text-right text-[12.5px]", r.state === "done" ? "font-medium text-success" : "text-ink-2")}>
                                  {notSat
                                    ? t("teilPanel.cellNotSat")
                                    : r.state === "done"
                                      ? r.kind === "AUTO"
                                        ? t("result.checklistAuto")
                                        : t("result.checklistDone")
                                      : r.state === "todo"
                                        ? t("result.checklistTodo")
                                        : r.state === "aiPending"
                                          ? t("result.checklistAi")
                                          : t("result.checklistRunning")}
                                </span>
                              </div>
                              {actionable && !notSat ? (
                                <div className="mt-1 flex items-baseline justify-between gap-2">
                                  <span className="tnum text-[12px] text-muted">{r.total > 1 ? t("result.checklistTasks", { open: r.open, total: r.total }) : ""}</span>
                                  <span className="text-[12.5px] font-semibold text-accent underline underline-offset-2">{t("result.checklistGo")}</span>
                                </div>
                              ) : null}
                            </Link>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                  {canFinalize ? (
                    <>
                      <form action={finalize}>
                        <input type="hidden" name="assessmentId" value={id} />
                        <button type="submit" disabled={blockers.length > 0} aria-describedby="finalize-why" className={cn(buttonVariants({ variant: "primary", size: "lg" }), "h-11 w-full")}>
                          {t("result.finalize")}
                        </button>
                      </form>
                      {/* The reason sits right under the button, and a failed press lands here too (?error=...#finalize). */}
                      <div id="finalize-why" className="mt-2 flex flex-col gap-1">
                        {errorText && sp.error !== "reason" && tab !== "WRITING" && tab !== "SPEAKING" ? <Notice role="alert">{errorText}</Notice> : null}
                        {blockerLines.length ? (
                          blockerLines.map((line) => (
                            <p key={line.text} className="text-[12.5px] text-ink-2">
                              {line.href ? (
                                <Link href={line.href} className="underline underline-offset-2">
                                  {line.text}
                                </Link>
                              ) : (
                                line.text
                              )}
                            </p>
                          ))
                        ) : (
                          <p className="text-[12.5px] text-muted">{t("result.finalizeReady")}</p>
                        )}
                      </div>
                    </>
                  ) : null}
                </>
              )}
            </div>

            {row ? (
              <div className="mt-5 border-t border-line pt-4">
                <Dot tone={INTEGRITY_TONE[row.integrity]}>{t("result.integrityLine", { level: t(`integrityLevel.${row.integrity}`) })}</Dot>
                {cfg.proctoring.preset !== "OFF" ? (
                  <Link href={`/exam/students/${id}?tab=integrity`} className="mt-1 block text-[12.5px] text-ink underline underline-offset-2">
                    {t("result.openIntegrity")}
                  </Link>
                ) : null}
              </div>
            ) : null}

            <details className="mt-5 border-t border-line pt-4">
              <summary className="cursor-pointer text-[12.5px] font-medium text-ink">{t("result.history")}</summary>
              <ul className="mt-2 flex flex-col gap-1.5 text-[12px] text-muted">
                {history.map((h, i) => (
                  <li key={i}>
                    <span className="tnum">{shortDateTime(h.at, locale)}</span> · {who(h.who) || "-"} · {historyText(h)}
                  </li>
                ))}
                {history.length === 0 ? <li>{t("result.historyEmpty")}</li> : null}
              </ul>
            </details>
          </Card>
        </aside>
      </div>
    </main>
  );
}
