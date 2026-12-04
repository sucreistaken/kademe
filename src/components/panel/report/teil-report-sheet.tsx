import type { ReactNode } from "react";
import { BrandMark } from "@/components/visual/brand-mark";
import { dateTime } from "@/i18n/dates";
import type { PanelLocale } from "@/i18n/locale";
import type { managerT } from "@/i18n/manager";
import { cn } from "@/lib/cn";
import { intlTag } from "@/lib/format";
import { ORG_TIMEZONE } from "@/lib/org-timezone";
import { TEIL_PASS_SHARE } from "@/lib/exam/teil/scoring";
import type { TeilReportModel, TeilSheetReason } from "./teil-model";

type T = ReturnType<typeof managerT>;

/**
 * Print rules: the same as the course sheet. It runs over more than one page, so the page margin is 0 and an empty header
 * and footer row of the outer table repeat on every printed page as its top and bottom margin. Each block keeps together.
 */
const PRINT_CSS = `
@page { size: A4; margin: 0; }
.teil-sheet-table { width: 100%; border-collapse: collapse; }
.teil-sheet-block { break-inside: avoid; }
@media print {
  html, body { background: #fff !important; height: auto !important; }
  [data-slot="sidebar-wrapper"] > :not(:last-child),
  [data-slot="sidebar-wrapper"] header,
  .report-toolbar { display: none !important; }
  [data-slot="sidebar-wrapper"], [data-slot="sidebar-wrapper"] > div { min-height: 0 !important; }
  .report-wrap { padding: 0 !important; margin: 0 !important; }
  .teil-sheet { box-shadow: none !important; border: 0 !important; border-radius: 0 !important; width: 210mm !important; margin: 0 !important; padding-top: 0 !important; padding-bottom: 0 !important; }
  .teil-sheet-head td, .teil-sheet-foot td { height: 12mm; }
  * { print-color-adjust: exact; -webkit-print-color-adjust: exact; }
}
`;

const dayFmt = (d: Date, locale: PanelLocale) =>
  new Intl.DateTimeFormat(intlTag(locale), { day: "numeric", month: "long", year: "numeric", timeZone: ORG_TIMEZONE }).format(d);

const heading = "text-[9.5pt] font-semibold uppercase tracking-[0.06em] text-muted";
const th = "py-1.5 font-medium";

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline gap-2 border-b border-line pb-1">
      <dt className="shrink-0 text-[9pt] text-muted">{label}:</dt>
      <dd className="min-w-0 break-words font-semibold">{children}</dd>
    </div>
  );
}

const joined = (list: readonly string[]): string => list.join(", ");

function reasonText(r: TeilSheetReason, t: T): string {
  if (r.code === "BELOW_MINIMUM") return t("teilReport.reasonBELOW_MINIMUM", { skill: r.skill });
  if (r.code === "NOT_SAT") return t("teilReport.reasonNOT_SAT", { skills: joined(r.skills) });
  return t("teilReport.reasonBELOW_TOTAL", { pct: Math.round(TEIL_PASS_SHARE * 100) });
}

/**
 * The German teacher copy of a Teil exam: header, one row per module (Rohpunkte, Punkte, Mindestpunkte, erreicht), the
 * Gesamtauswertung (total, Ergebnis, Empfehlung and Schwerpunkt for the Abschlusstest), the part diagnostics with the
 * caution about them, the parts that were not part of the exam, the two signature lines and the verification code.
 * Not passed is ink like passed: the outcome never has a colour.
 */
export function TeilReportSheet({ model, t, locale }: { model: TeilReportModel; t: T; locale: PanelLocale }) {
  const m = model;
  const h = m.header;
  const e = m.evaluation;
  const outcomeText = e.outcome === "PASS" ? t(`teilReport.outcome${e.band ?? "BESTANDEN"}`) : t("teilReport.outcomeFAIL");

  return (
    <>
      <style>{PRINT_CSS}</style>
      <article
        lang={locale}
        className="teil-sheet mx-auto w-[210mm] max-w-full rounded-[16px] border border-line bg-white py-[12mm] text-[10pt] leading-[1.45] text-ink shadow-panel"
      >
        <table className="teil-sheet-table">
          <thead className="teil-sheet-head">
            <tr>
              <td />
            </tr>
          </thead>
          <tfoot className="teil-sheet-foot">
            <tr>
              <td />
            </tr>
          </tfoot>
          <tbody>
            <tr>
              <td className="px-[16mm] align-top">
                <div className="teil-sheet-block flex items-start justify-between gap-6 border-b border-line pb-4">
                  <div className="flex items-center gap-3">
                    <BrandMark className="size-9" />
                    <div className="text-[15pt] font-bold tracking-[-0.01em]">{h.schoolName}</div>
                  </div>
                  <div className="text-right">
                    <div className="text-[9pt] font-semibold uppercase tracking-[0.08em] text-accent">{t("teilReport.title")}</div>
                    <div className="mt-0.5 text-[14pt] font-bold">{t(`teilReport.kind${h.purpose}`, { level: h.level })}</div>
                    <div className="tnum mt-0.5 text-[9pt] text-muted">{t("teilReport.maxOnly", { max: m.total.max })}</div>
                  </div>
                </div>
                <dl className="teil-sheet-block mt-4 grid grid-cols-2 gap-x-8 gap-y-2.5">
                  <Field label={t("teilReport.name")}>{h.studentName}</Field>
                  <Field label={t("teilReport.level")}>{h.level}</Field>
                  <Field label={t("teilReport.date")}>
                    <span className="tnum">{h.examDate ? dayFmt(h.examDate, locale) : "-"}</span>
                  </Field>
                  <Field label={t("teilReport.teacher")}>{h.teacherName ?? "-"}</Field>
                  <div className="col-span-2">
                    <Field label={t("teilReport.modules")}>{joined(h.modules)}</Field>
                  </div>
                </dl>

                <section className="teil-sheet-block mt-6" aria-labelledby="teil-modules">
                  <h2 id="teil-modules" className={heading}>
                    {t("teilReport.modulesTitle")}
                  </h2>
                  <table className="mt-2 w-full text-left">
                    <thead className="border-b border-line text-[8.5pt] uppercase tracking-[0.04em] text-muted">
                      <tr>
                        <th className={cn(th, "pr-3")}>{t("teilReport.colModule")}</th>
                        <th className={cn(th, "px-2 text-right")}>{t("teilReport.colRaw")}</th>
                        <th className={cn(th, "px-2 text-right")}>{t("teilReport.colPoints")}</th>
                        <th className={cn(th, "px-2 text-right")}>{t("teilReport.colMinimum")}</th>
                        <th className={cn(th, "pl-3 text-right")}>{t("teilReport.colReached")}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {m.skills.map((s) => (
                        <tr key={s.skill}>
                          <td className="py-1.5 pr-3 font-semibold">{s.name}</td>
                          {s.sat ? (
                            <>
                              <td className="tnum px-2 py-1.5 text-right">
                                {s.raw} / {s.rawMax}
                              </td>
                              <td className="tnum px-2 py-1.5 text-right font-bold">
                                {s.points} / {s.weight}
                              </td>
                              <td className="tnum px-2 py-1.5 text-right text-muted">{s.minimum}</td>
                              <td className="py-1.5 pl-3 text-right font-semibold">{s.reached ? t("teilReport.yes") : t("teilReport.no")}</td>
                            </>
                          ) : (
                            <>
                              <td className="tnum px-2 py-1.5 text-right text-muted">- / {s.rawMax}</td>
                              <td className="tnum px-2 py-1.5 text-right text-muted">- / {s.weight}</td>
                              <td className="tnum px-2 py-1.5 text-right text-muted">{s.minimum}</td>
                              <td className="py-1.5 pl-3 text-right text-muted">{t("teilReport.notSat")}</td>
                            </>
                          )}
                        </tr>
                      ))}
                    </tbody>
                    <tfoot className="border-t-2 border-line">
                      <tr>
                        <td className="py-2 pr-3 font-extrabold">{t("teilReport.totalRow")}</td>
                        <td />
                        <td className="tnum px-2 py-2 text-right text-[12pt] font-bold">
                          {m.total.points} / {m.total.max}
                        </td>
                        <td />
                        <td className="py-2 pl-3 text-right font-bold">{outcomeText}</td>
                      </tr>
                    </tfoot>
                  </table>
                </section>

                {/* Gesamtauswertung: the total, the Ergebnis, the Empfehlung, why not passed, and the rules. */}
                <section className="teil-sheet-block mt-6 rounded-[12px] border border-line-strong px-5 py-4" aria-labelledby="teil-evaluation">
                  <h2 id="teil-evaluation" className={heading}>
                    {t("teilReport.evaluationTitle")}
                  </h2>
                  <div className="mt-2 grid grid-cols-3 gap-6">
                    <div>
                      <div className="text-[9pt] text-muted">{t("teilReport.totalLabel")}</div>
                      <div className="tnum mt-0.5 text-[13pt] font-bold">{t("teilReport.pointsOf", { points: m.total.points, max: m.total.max })}</div>
                      {m.total.pct !== null ? <div className="tnum text-ink-2">{m.total.pct} %</div> : null}
                    </div>
                    <div>
                      <div className="text-[9pt] text-muted">{t("teilReport.result")}</div>
                      <div className="mt-0.5 text-[13pt] font-bold">{outcomeText}</div>
                      {e.partialModules ? <div className="mt-0.5 text-ink-2">{t("teilReport.partial", { modules: joined(e.partialModules) })}</div> : null}
                    </div>
                    {h.purpose === "FINAL" ? (
                      <div>
                        <div className="text-[9pt] text-muted">{t("teilReport.recommendation")}</div>
                        <div className="mt-0.5 font-bold">
                          {e.recommendation ? (
                            <span className="tnum text-[12pt]">{t("teilReport.recommended", { course: e.recommendation })}</span>
                          ) : (
                            <span className="font-medium text-muted">{t("teilReport.recommendationOpen")}</span>
                          )}
                        </div>
                        {e.focus.length ? <div className="font-semibold text-ink-2">{t("teilReport.focus", { skills: joined(e.focus) })}</div> : null}
                      </div>
                    ) : null}
                  </div>

                  {e.reasons.length ? (
                    <ul className="mt-3 flex flex-col gap-0.5 text-ink-2">
                      {e.reasons.map((r, i) => (
                        <li key={i}>{reasonText(r, t)}</li>
                      ))}
                    </ul>
                  ) : null}

                  {e.closed ? (
                    <div className="mt-3 text-ink-2">
                      <p>{t(`teilReport.closed${e.closed.as}`)}</p>
                      {e.closed.reason ? <p>{t("teilReport.closedReason", { reason: e.closed.reason })}</p> : null}
                    </div>
                  ) : null}

                  <ul className="mt-3 flex flex-col gap-0.5 border-t border-line pt-2 text-[8.5pt] leading-[1.45] text-muted">
                    <li>{t("teilReport.thresholds", { pass: Math.round(TEIL_PASS_SHARE * 100) })}</li>
                  </ul>
                </section>

                {/* Part diagnostics. */}
                {m.parts.length ? (
                  <section className="teil-sheet-block mt-6" aria-labelledby="teil-parts">
                    <h2 id="teil-parts" className={heading}>
                      {t("teilReport.partsTitle")}
                    </h2>
                    <table className="mt-2 w-full text-left">
                      <thead className="border-b border-line text-[8.5pt] uppercase tracking-[0.04em] text-muted">
                        <tr>
                          <th className={cn(th, "pr-3")}>{t("teilReport.colPart")}</th>
                          <th className={cn(th, "px-2 text-right")}>{t("teilReport.colTasks")}</th>
                          <th className={cn(th, "px-2 text-right")}>{t("teilReport.colPartPoints")}</th>
                          <th className={cn(th, "pl-3")}>{t("teilReport.colAssessment")}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-line">
                        {m.parts.map((p) => (
                          <tr key={p.part} className="align-top">
                            <td className="py-1.5 pr-3">
                              <div className="font-semibold">{p.label}</div>
                              <div className="text-[8.5pt] text-muted">{p.focus}</div>
                            </td>
                            <td className="tnum px-2 py-1.5 text-right text-ink-2">{p.tasks ?? "-"}</td>
                            <td className="tnum px-2 py-1.5 text-right">
                              {p.points} / {p.max}
                              {p.pct !== null ? <div className="text-[8.5pt] text-muted">{p.pct} %</div> : null}
                            </td>
                            <td className="py-1.5 pl-3">
                              {p.evidence === "TOO_FEW" || !p.feedback ? (
                                <span className="text-muted">{t("teilReport.evidenceTOO_FEW")}</span>
                              ) : (
                                <>
                                  <span className="font-semibold">{t(`teilReport.feedback${p.feedback}`)}</span>
                                  {p.evidence === "PRELIMINARY" ? <span className="ml-1 text-[8.5pt] text-muted">({t("teilReport.evidencePRELIMINARY")})</span> : null}
                                </>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    <p className="mt-2 text-[8.5pt] text-muted">{t("teilReport.caution")}</p>
                  </section>
                ) : null}

                {m.omittedParts.length || m.missingParts.length ? (
                  <section className="teil-sheet-block mt-4 text-[9pt] text-ink-2">
                    {m.omittedParts.length ? <p>{t("teilReport.omitted", { parts: joined(m.omittedParts) })}</p> : null}
                    {m.missingParts.length ? <p>{t("teilReport.missing", { parts: joined(m.missingParts) })}</p> : null}
                  </section>
                ) : null}

                <div className="teil-sheet-block mt-10 grid grid-cols-2 gap-10">
                  <div>
                    <div className="h-[12mm] border-b border-ink" />
                    <div className="mt-1 text-[9pt] text-muted">{t("teilReport.signatureTeacher")}</div>
                  </div>
                  <div>
                    <div className="h-[12mm] border-b border-ink" />
                    <div className="mt-1 text-[9pt] text-muted">{t("teilReport.signatureStudent")}</div>
                  </div>
                </div>

                <div className="teil-sheet-block mt-8 grid grid-cols-[1fr_auto] items-end gap-8 border-t border-line pt-4">
                  <dl className="text-[9.5pt]">
                    <dt className="text-[8.5pt] uppercase tracking-[0.06em] text-muted">{t("resultReport.finalizedOn")}</dt>
                    <dd className="tnum mt-0.5 font-medium">{m.finalizedAt ? dateTime(m.finalizedAt, locale) : "-"}</dd>
                  </dl>
                  <div className="text-right">
                    <div className="text-[8.5pt] uppercase tracking-[0.06em] text-muted">{t("resultReport.verification")}</div>
                    <div className="tnum mt-0.5 font-mono text-[15pt] font-bold tracking-[0.12em]">{m.verificationCode}</div>
                  </div>
                </div>
                <p className="mt-2 text-[8pt] text-muted">{t("resultReport.verificationHint")}</p>
                <p className="mt-0.5 text-[8pt] text-muted">{t("brand.madeWith")}</p>
              </td>
            </tr>
          </tbody>
        </table>
      </article>
    </>
  );
}
