import Link from "next/link";
import { acceptAsCorrect } from "@/app/(manager)/exam/students/[id]/actions";
import { closeTeilResult, endTeilSitting, markTeilShortsChecked } from "@/app/(manager)/exam/students/[id]/teil-actions";
import { Dot } from "@/components/panel/bits";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { managerT } from "@/i18n/manager";
import { cn } from "@/lib/cn";
import type { StatusTone } from "@/components/ui/status-dot";
import type { TeilFeedback } from "@/lib/exam/teil/scoring";
import type { TeilSkill } from "@/lib/exam/teil/types";
import { teilModuleNames, type TeilPartRow, type TeilResultView, type TeilShortAnswer, type TeilSkillRow } from "./model";

type T = ReturnType<typeof managerT>;

/*
 * The cards of the Teil result's first tab (plan 2026-12-04, P4.1, P4.3, P4.4), in the course sheet's look
 * (src/components/panel/course/sheet-cards.tsx): the module table, the decision with its reasons and the next course,
 * the parts with their diagnostics, and the two things only a Teil result asks for: closing a result whose modules
 * were not sat, and checking short answers the key did not take. Not passed is ink on a neutral ground, never red.
 */

function ScoreCell({ row, t }: { row: TeilSkillRow; t: T }) {
  if (row.state === "NOT_SAT") return <span className="text-[13px] text-muted">{t("teilPanel.cellNotSat")}</span>;
  if (row.state === "RUNNING") return <span className="text-[13px] text-muted">{t("teilPanel.cellRunning")}</span>;
  if (row.state === "PENDING")
    return (
      <span className="inline-flex items-center justify-end gap-2">
        <Dot tone="warn">{t("teilPanel.cellPending")}</Dot>
        <span className="tnum text-[16px] font-bold text-muted">-</span>
      </span>
    );
  return (
    <span className="tnum text-[16px] font-bold text-ink">
      {row.score}
      <span className="text-[12.5px] font-medium text-muted"> / {row.weight}</span>
    </span>
  );
}

/** The module table: raw points, weighted points, minimum and whether it was reached, then the total. */
export function TeilModulesCard({ t, view, assessmentId }: { t: T; view: TeilResultView; assessmentId: string }) {
  return (
    <Card className="overflow-x-auto">
      <h2 className="px-5 pt-5 text-[13px] font-semibold uppercase tracking-[0.04em] text-muted">{t("teilPanel.tableTitle")}</h2>
      <table className="mt-2 w-full min-w-[560px] text-left">
        <thead className="border-b border-line text-[12px] uppercase tracking-[0.04em] text-muted">
          <tr>
            <th className="px-5 py-2 font-medium">{t("teilPanel.colModule")}</th>
            <th className="px-3 py-2 text-right font-medium">{t("teilPanel.colRaw")}</th>
            <th className="px-3 py-2 text-right font-medium">{t("teilPanel.colScore")}</th>
            <th className="px-3 py-2 text-right font-medium">{t("teilPanel.colMinimum")}</th>
            <th className="px-5 py-2 font-medium">{t("teilPanel.colReached")}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {view.skills.map((s) => (
            <tr key={s.skill} className="hover:bg-canvas">
              <td className="px-5 py-3">
                <Link href={`/exam/students/${assessmentId}?tab=${s.section}`} lang="de" className="text-[14px] font-semibold text-ink underline-offset-2 hover:underline">
                  {s.name}
                </Link>
              </td>
              <td className="tnum px-3 py-3 text-right text-[14px] text-ink-2">
                {s.raw ?? "-"}
                <span className="text-muted"> / {s.rawMax}</span>
              </td>
              <td className="px-3 py-3 text-right">
                <ScoreCell row={s} t={t} />
              </td>
              <td className="tnum px-3 py-3 text-right text-[14px] text-muted">{s.minimum}</td>
              <td className="px-5 py-3">
                {s.reached === null ? (
                  <span className="text-[13px] text-muted">-</span>
                ) : (
                  <Dot tone={s.reached ? "done" : "warn"}>{s.reached ? t("teilPanel.reachedYes") : t("teilPanel.reachedNo")}</Dot>
                )}
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot className="border-t-2 border-line">
          <tr>
            <td className="px-5 py-3 text-[14px] font-extrabold text-ink">{t("courseResult.totalRow")}</td>
            <td />
            <td className="tnum px-3 py-3 text-right text-[18px] font-extrabold text-ink">
              {view.total ?? "-"}
              <span className="text-[13px] font-semibold text-muted"> / {view.max || "-"}</span>
            </td>
            <td />
            <td className="tnum px-5 py-3 text-[13px] text-muted">{view.pct === null ? "" : t("teilPanel.partPct", { pct: view.pct })}</td>
          </tr>
        </tfoot>
      </table>
    </Card>
  );
}

/** The decision: why it was not passed, how an open result was closed, the next course, the cut scores, the parts left out. */
export function TeilDecisionCard({ t, view, closedBy }: { t: T; view: TeilResultView; closedBy: { name: string; reason: string } | null }) {
  const reasonText = (r: TeilResultView["reasons"][number]) =>
    r.code === "BELOW_TOTAL"
      ? t("teilPanel.reasonBELOW_TOTAL", { total: r.total, need: r.need })
      : r.code === "BELOW_MINIMUM"
        ? t("teilPanel.reasonBELOW_MINIMUM", { module: r.module, score: r.score, minimum: r.minimum })
        : t("teilPanel.reasonNOT_SAT", { modules: r.modules });
  const notes = [
    view.closedAs === "PARTIAL" && view.counted.length ? t("teilPanel.partialNote", { modules: teilModuleNames(view.counted) }) : null,
    view.missingParts.length ? t("teilPanel.missing", { parts: view.missingParts.join(", ") }) : null,
    view.omittedParts.length ? t("teilPanel.omitted", { parts: view.omittedParts.join(", ") }) : null,
  ].filter((x): x is string => !!x);
  return (
    <Card className="p-5">
      <h2 className="text-[13px] font-semibold uppercase tracking-[0.04em] text-muted">{t("teilPanel.decisionTitle")}</h2>
      <p className={cn("mt-2 text-[22px] font-bold leading-tight", view.final ? "text-ink" : "text-ink-3")}>
        {view.final || !(view.headline === "PASS" || view.headline === "FAIL") ? "" : `${t("result.preliminary")}: `}
        {t(`teilPanel.${view.headlineKey}`)}
      </p>
      {view.reasons.length ? (
        <ul className="mt-2 flex flex-col gap-1 text-[13.5px] leading-[1.55] text-ink-2">
          {view.reasons.map((r, i) => (
            <li key={i}>{reasonText(r)}</li>
          ))}
        </ul>
      ) : null}
      {closedBy && view.closedAs ? (
        <p className="mt-3 rounded-[10px] bg-canvas px-3 py-2 text-[13px] leading-5 text-ink">
          {t("teilPanel.closedBy", { name: closedBy.name || "-", as: t(`teilPanel.closeAs${view.closedAs}`), reason: closedBy.reason })}
        </p>
      ) : null}

      {view.purpose === "FINAL" && (view.recommendation || view.focus.length) ? (
        <div className="mt-4 border-t border-line pt-4">
          <h3 className="text-[12.5px] font-semibold text-muted">{t("courseResult.recommendation")}</h3>
          <p className="mt-1 text-[15px] font-semibold text-ink">
            {view.recommendation ? <span className="tnum">{t("courseResult.recommendedCourse", { course: view.recommendation })}</span> : null}
            {view.focus.length ? (
              <span lang="de" className="ml-2 text-[13.5px] font-medium text-ink-2">
                · {t("teilPanel.focus", { modules: teilModuleNames(view.focus) })}
              </span>
            ) : null}
          </p>
        </div>
      ) : null}

      {view.thresholds || notes.length ? (
        <ul className="mt-4 flex flex-col gap-1 border-t border-line pt-4 text-[12.5px] leading-5 text-muted">
          {view.thresholds ? <li className="tnum">{t("teilPanel.thresholds", { pass: view.thresholds.pass, max: view.max, good: view.thresholds.good, veryGood: view.thresholds.veryGood })}</li> : null}
          {notes.map((n) => (
            <li key={n} lang="de">
              {n}
            </li>
          ))}
        </ul>
      ) : null}
    </Card>
  );
}

const FEEDBACK_TONE: Record<TeilFeedback, StatusTone> = { STRONG: "done", ADEQUATE: "neutral", DEVELOP: "warn", PRIORITY: "warn" };

function PartResult({ p, t }: { p: TeilPartRow; t: T }) {
  if (p.state === "MISSING") return <span className="text-muted">{t("teilPanel.partMissing")}</span>;
  if (p.state === "NOT_SAT") return <span className="text-muted">{t("teilPanel.cellNotSat")}</span>;
  if (p.state === "RUNNING") return <span className="text-muted">{t("teilPanel.cellRunning")}</span>;
  if (p.kind === "OBJECTIVE") return <span className="tnum">{t("teilPanel.tally", { right: p.right, wrong: p.wrong, blank: p.blank })}</span>;
  if (p.criteria.length === 0) return <span className="text-muted">-</span>;
  return (
    <span className="tnum" lang="de">
      {p.criteria.map((c, i) => (
        <span key={c.id} title={t("teilPanel.criterionBand", { label: c.label, band: c.band ?? "-" })}>
          {i > 0 ? " · " : ""}
          {c.band ?? "-"}
        </span>
      ))}
    </span>
  );
}

/** One row per part: what it measures, the tally or the bands, points, and the diagnostic with how much it says. */
export function TeilPartsCard({ t, view }: { t: T; view: TeilResultView }) {
  if (view.parts.length === 0) return null;
  return (
    <Card className="overflow-x-auto">
      <h2 className="px-5 pt-5 text-[13px] font-semibold uppercase tracking-[0.04em] text-muted">{t("teilPanel.partsTitle")}</h2>
      <table className="mt-2 w-full min-w-[720px] text-left text-[13px]">
        <thead className="border-b border-line text-[12px] uppercase tracking-[0.04em] text-muted">
          <tr>
            <th className="px-5 py-2 font-medium">{t("teilPanel.colPart")}</th>
            <th className="px-3 py-2 font-medium">{t("teilPanel.colFocus")}</th>
            <th className="px-3 py-2 font-medium">{t("teilPanel.colResult")}</th>
            <th className="px-3 py-2 text-right font-medium">{t("teilPanel.colScore")}</th>
            <th className="px-5 py-2 font-medium">{t("teilPanel.colFeedback")}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line align-top">
          {view.parts.map((p) => (
            <tr key={p.part}>
              <td lang="de" className="whitespace-nowrap px-5 py-2.5 font-semibold text-ink">
                {p.label}
              </td>
              <td className="px-3 py-2.5 text-ink-2">{p.focus}</td>
              <td className="px-3 py-2.5 text-ink-2">
                <PartResult p={p} t={t} />
              </td>
              <td className="tnum whitespace-nowrap px-3 py-2.5 text-right">
                {p.state === "SCORED" ? (
                  <>
                    <span className="font-semibold text-ink">{t("teilPanel.partPoints", { points: p.points ?? "-", max: p.max })}</span>
                    {p.pct !== null ? <span className="block text-[12px] text-muted">{t("teilPanel.partPct", { pct: p.pct })}</span> : null}
                  </>
                ) : p.state === "PENDING" ? (
                  <Dot tone="warn">{t("teilPanel.cellPending")}</Dot>
                ) : (
                  <span className="text-muted">-</span>
                )}
              </td>
              <td className="px-5 py-2.5">
                {p.feedback ? (
                  <>
                    <Dot tone={p.evidence === "TOO_FEW" ? "neutral" : FEEDBACK_TONE[p.feedback]}>{t(`teilPanel.feedback${p.feedback}`)}</Dot>
                    <span className="mt-0.5 block text-[12px] text-muted">{t(`teilPanel.evidence${p.evidence}`)}</span>
                  </>
                ) : (
                  <span className="text-muted">-</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="px-5 pb-4 pt-2 text-[12px] leading-5 text-muted">{t("teilPanel.caution")}</p>
    </Card>
  );
}

/**
 * Modules invited but never sat (plan D14), or a second sitting still awaited (D13): the reason it is open and the two
 * ways to close it, both outline buttons (the page's one filled button stays "finalize"). While the second sitting
 * is awaited, "end it now" takes the place of the close buttons.
 */
export function TeilOpenCard({
  t,
  assessmentId,
  view,
  awaiting,
  waiting,
  lastDay,
  canClose,
  reasonMissing,
}: {
  t: T;
  assessmentId: string;
  view: TeilResultView;
  /** The second sitting has not started yet and the attempt is still open. */
  awaiting: boolean;
  waiting: TeilSkill[];
  /** The link's last day, already written in the panel's language. */
  lastDay: string | null;
  canClose: boolean;
  reasonMissing: boolean;
}) {
  if (awaiting) {
    return (
      <Card className="p-5">
        <h2 className="text-[15px] font-bold text-ink">{t("teilPanel.headSITTING2")}</h2>
        <p className="mt-1 text-[13.5px] leading-[1.55] text-ink-2">{t("teilPanel.sitting2Text", { modules: teilModuleNames(waiting), date: lastDay ?? "-" })}</p>
        {canClose ? (
          <form action={endTeilSitting} className="mt-3 flex flex-wrap items-center gap-3">
            <input type="hidden" name="assessmentId" value={assessmentId} />
            <button type="submit" className={cn(buttonVariants({ variant: "secondary", size: "md" }))}>
              {t("teilPanel.endSitting")}
            </button>
            <span className="text-[12.5px] text-muted">{t("teilPanel.endSittingHint")}</span>
          </form>
        ) : null}
      </Card>
    );
  }
  const closed = view.closedAs !== null;
  if ((!view.open && !closed) || !view.notSat.length || (closed && !canClose)) return null;
  const form = canClose ? (
    <form action={closeTeilResult} className="mt-3 flex max-w-[520px] flex-col gap-2">
      <input type="hidden" name="assessmentId" value={assessmentId} />
      {reasonMissing ? <p className="text-[12.5px] font-medium text-ink">{t("result.reasonRequired")}</p> : null}
      <label className="text-[12.5px] text-muted">
        {t("teilPanel.closeReasonLabel")}
        <textarea
          name="reason"
          required
          minLength={3}
          rows={2}
          placeholder={t("teilPanel.closeReasonPlaceholder")}
          className="mt-1 w-full rounded-[8px] border border-line bg-surface px-2 py-1.5 text-[13.5px] text-ink"
        />
      </label>
      <div className="flex flex-wrap gap-2">
        <button type="submit" name="as" value="PARTIAL" className={cn(buttonVariants({ variant: "secondary", size: "md" }))}>
          {t("teilPanel.closePartial")}
        </button>
        <button type="submit" name="as" value="NOT_PASSED" className={cn(buttonVariants({ variant: "secondary", size: "md" }))}>
          {t("teilPanel.closeNotPassed")}
        </button>
      </div>
    </form>
  ) : null;
  return (
    <Card className="p-5">
      <h2 className="text-[15px] font-bold text-ink">{t("teilPanel.openTitle", { modules: teilModuleNames(view.notSat) })}</h2>
      {closed ? (
        <details className="mt-2" open={reasonMissing}>
          <summary className="cursor-pointer text-[12.5px] text-ink underline underline-offset-2">{t("teilPanel.closeChange")}</summary>
          {form}
        </details>
      ) : (
        <>
          <p className="mt-1 text-[13.5px] leading-[1.55] text-ink-2">{t("teilPanel.openText")}</p>
          {form}
        </>
      )}
    </Card>
  );
}

/**
 * Short answers the key did not take (plan D11), by part, each with the existing "accept as correct"; "checked"
 * clears the finalize blocker once the teacher has looked. Says when they could change the outcome or the band.
 */
export function TeilShortAnswersCard({
  t,
  assessmentId,
  answers,
  decisive,
  checkedBy,
  canGrade,
}: {
  t: T;
  assessmentId: string;
  answers: TeilShortAnswer[];
  decisive: boolean;
  /** Who marked them checked, or null. */
  checkedBy: string | null;
  canGrade: boolean;
}) {
  if (answers.length === 0) return null;
  return (
    <Card id="shorts" className="scroll-mt-6 p-5">
      <h2 className="text-[15px] font-bold text-ink">{t("teilPanel.shortsTitle", { n: answers.length })}</h2>
      <p className="mt-1 text-[13px] text-ink-2">{decisive && checkedBy === null ? t("teilPanel.shortsDecisive") : t("teilPanel.shortsText")}</p>
      <ul className="mt-3 divide-y divide-line">
        {answers.map((a) => (
          <li key={`${a.responseId}:${a.gapId ?? ""}`} className="flex flex-wrap items-center justify-between gap-3 py-2">
            <span className="text-[13.5px]">
              <span lang="de" className="font-semibold text-ink">
                {a.label}
              </span>
              <span lang="de" className="ml-2 text-ink-2">
                {a.text}
              </span>
            </span>
            {canGrade ? (
              <form action={acceptAsCorrect}>
                <input type="hidden" name="responseId" value={a.responseId} />
                {a.gapId ? <input type="hidden" name="gapId" value={a.gapId} /> : null}
                <input type="hidden" name="tab" value="summary" />
                <button type="submit" title={t("resultReview.acceptHint")} className="whitespace-nowrap rounded-[8px] border border-line-strong px-2 py-0.5 text-[12px] font-medium text-ink hover:bg-canvas">
                  {t("resultReview.accept")}
                </button>
              </form>
            ) : null}
          </li>
        ))}
      </ul>
      {checkedBy !== null ? (
        <p className="mt-3 text-[12.5px] text-muted">{t("teilPanel.shortsChecked", { name: checkedBy || "-" })}</p>
      ) : canGrade ? (
        <form action={markTeilShortsChecked} className="mt-3">
          <input type="hidden" name="assessmentId" value={assessmentId} />
          <button type="submit" className={cn(buttonVariants({ variant: "secondary", size: "md" }))}>
            {t("teilPanel.shortsMark")}
          </button>
        </form>
      ) : null}
    </Card>
  );
}
