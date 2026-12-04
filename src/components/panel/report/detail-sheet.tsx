import type { PanelLocale } from "@/i18n/locale";
import type { managerT } from "@/i18n/manager";
import { cn } from "@/lib/cn";
import { levelLabel } from "@/lib/exam/level-label";
import { splitTextLead } from "@/lib/exam/prompt-instruction";
import { topicLabel } from "@/lib/exam/topics";
import type { DetailMark, DetailQuestion, DetailSection, DetailTask, GapPart } from "./detail-model";

type T = ReturnType<typeof managerT>;

/**
 * Print rules for the detailed part. Each section starts on a new page. The
 * page margin is 0 (the summary sheet is a full-bleed A4 box), so the detail
 * is a table whose empty header and footer rows repeat on every printed page
 * and act as the top and bottom margin of a page that continues.
 */
const DETAIL_CSS = `
.report-detail-table { width: 100%; border-collapse: collapse; }
.report-detail-pad { padding: 0 16mm; }
.report-detail-q { break-inside: avoid; }
@media print {
  .report-detail { break-before: page; margin: 0 !important; width: 210mm !important; min-height: 0 !important; padding-top: 0 !important; padding-bottom: 0 !important; border: 0 !important; border-radius: 0 !important; box-shadow: none !important; }
  .report-detail-head td, .report-detail-foot td { height: 14mm; }
}
`;

const MARK_CLASS: Record<DetailMark, string> = {
  correct: "text-success",
  accepted: "text-success",
  wrong: "text-danger",
  blank: "text-danger",
};

function MarkBadge({ mark, t }: { mark: DetailMark; t: T }) {
  const ok = mark === "correct" || mark === "accepted";
  const word = mark === "accepted" ? t("resultReport.markAccepted") : t(`resultReport.mark${mark === "correct" ? "Correct" : mark === "wrong" ? "Wrong" : "Blank"}` as "resultReport.markWrong");
  return (
    <span className={cn("whitespace-nowrap font-semibold", MARK_CLASS[mark])}>
      {ok ? "✓" : "✗"} {word}
    </span>
  );
}

function GapText({ parts, t }: { parts: GapPart[]; t: T }) {
  return (
    <p lang="de" className="whitespace-pre-line leading-[1.9]">
      {parts.map((p, i) => {
        if (p.kind === "text") return <span key={i}>{p.text}</span>;
        if (p.mark === "correct" || p.mark === "accepted") {
          return (
            <span key={i} className="font-semibold text-success">
              {p.shown}
            </span>
          );
        }
        return (
          <span key={i}>
            {p.shown ? (
              <s className="text-danger">{p.shown}</s>
            ) : (
              // The correct whole word follows, so the stem is not repeated here.
              <s className="text-danger">{t("resultReport.empty")}</s>
            )}{" "}
            <span className="rounded-[3px] bg-success-soft px-1 font-semibold text-success" title={t("resultReport.gapCorrect")}>
              {p.correct}
            </span>
          </span>
        );
      })}
    </p>
  );
}

/** The tick (cyan) or cross (ink) of a picked-word gap, always with its word: colour is never the only signal. */
function PickMark({ mark, t }: { mark: DetailMark; t: T }) {
  const ok = mark === "correct" || mark === "accepted";
  const word = mark === "accepted" ? t("resultReport.markAccepted") : t(`resultReport.mark${mark === "correct" ? "Correct" : mark === "wrong" ? "Wrong" : "Blank"}` as "resultReport.markWrong");
  return (
    <span className={cn("whitespace-nowrap font-semibold", ok ? "text-accent" : "text-ink")}>
      <span aria-hidden>{ok ? "✓" : "✗"}</span> {word}
    </span>
  );
}

/**
 * An MC cloze or word-bank text: the text with its gaps numbered as the
 * student saw them, then one row per gap with the student's word, the right
 * word, and for a cloze the four options. Right is a cyan tick, wrong an ink
 * cross (DESIGN.md: never red in the answer review).
 */
function TextGapQuestion({ parts, t }: { parts: GapPart[]; t: T }) {
  const gaps = parts.flatMap((p) => (p.kind === "gap" ? [p] : []));
  const cloze = gaps.some((g) => g.options.length > 0);
  // The text starts with the instruction and the German title: the title is a heading, not the first line of the text.
  const first = parts[0];
  const lead = first?.kind === "text" ? splitTextLead(first.text) : null;
  return (
    <>
      {lead?.title && lead.instruction ? <p lang="de">{lead.instruction}</p> : null}
      {lead?.title ? (
        <p lang="de" className="mt-1 font-bold">
          {lead.title}
        </p>
      ) : null}
      <p lang="de" className="whitespace-pre-line leading-[1.9]">
        {parts.map((p, i) =>
          p.kind === "text" ? (
            <span key={i}>{i === 0 && lead?.title ? lead.rest : p.text}</span>
          ) : (
            <span key={i} className="whitespace-nowrap rounded-[3px] bg-canvas px-1">
              <sup className="tnum mr-0.5 text-[0.7em] font-semibold text-muted">{p.n}</sup>
              <span className={cn("font-semibold", !p.shown && "text-muted", p.mark === "wrong" && "line-through")}>{p.shown || t("resultReport.empty")}</span>
            </span>
          ),
        )}
      </p>
      <table className="mt-2 w-full text-left">
        <thead className="text-[0.85em] text-muted">
          <tr>
            <th className="w-[8%] py-0.5 pr-3 font-medium">{t("resultReport.gapNo")}</th>
            <th className="py-0.5 pr-3 font-medium">{t("resultReport.yourAnswer")}</th>
            <th className="py-0.5 pr-3 font-medium">{t("resultReport.correctAnswer")}</th>
            {cloze ? <th className="py-0.5 pr-3 font-medium">{t("resultReport.options")}</th> : null}
            <th className="py-0.5" />
          </tr>
        </thead>
        <tbody>
          {gaps.map((g) => (
            <tr key={g.n} className="border-t border-line align-baseline">
              <td className="tnum py-0.5 pr-3 text-muted">{g.n}</td>
              <td lang="de" className={cn("py-0.5 pr-3 font-medium", !g.shown && "text-muted")}>
                {g.shown || t("resultReport.empty")}
              </td>
              <td lang="de" className="py-0.5 pr-3">
                {g.correct}
              </td>
              {cloze ? (
                <td lang="de" className="py-0.5 pr-3 text-[0.9em]">
                  {g.options.map((o, i) => (
                    <span key={i} className={cn("mr-2 whitespace-nowrap", o.correct && "font-semibold", o.picked && !o.correct && "line-through")}>
                      {o.text}
                      {o.correct ? <span className="ml-0.5 font-bold text-accent">✓</span> : null}
                      {o.picked && !o.correct ? <span className="ml-0.5 font-bold">✗</span> : null}
                    </span>
                  ))}
                </td>
              ) : null}
              <td className="py-0.5 text-right">
                <PickMark mark={g.mark} t={t} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

function Question({ q, t, levels }: { q: DetailQuestion; t: T; levels: boolean }) {
  const head = (
    <div className="mb-1 text-[0.85em] font-semibold uppercase tracking-[0.04em] text-muted">
      {t("resultReport.question", { n: q.n })} {levels ? <span className="tnum font-normal">{q.level}</span> : null}
    </div>
  );
  if (q.kind === "GAP") {
    return (
      <div className="report-detail-q mt-3">
        {head}
        {q.textKind ? <TextGapQuestion parts={q.parts} t={t} /> : <GapText parts={q.parts} t={t} />}
      </div>
    );
  }
  if (q.kind === "CHOICE") {
    return (
      <div className="report-detail-q mt-3">
        {head}
        <p lang="de">{q.stem}</p>
        <p lang="de" className="mt-0.5 grid grid-cols-[1fr_auto] gap-x-4">
          <span>
            <span className="text-muted">{t("resultReport.yourAnswer")}: </span>
            <span className={cn("font-medium", q.mark === "blank" && "text-muted")}>{q.given || t("resultReport.empty")}</span>
            {q.mark !== "correct" && q.mark !== "accepted" ? (
              <>
                <span className="text-muted"> / {t("resultReport.correctAnswer")}: </span>
                <span className="font-medium text-success">{q.key}</span>
              </>
            ) : null}
          </span>
          <MarkBadge mark={q.mark} t={t} />
        </p>
      </div>
    );
  }
  return (
    <div className="report-detail-q mt-3">
      {head}
      {q.stem ? <p lang="de">{q.stem}</p> : null}
      <table className="mt-1 w-full text-left">
        <thead className="text-[0.85em] text-muted">
          <tr>
            <th className="w-[52%] py-0.5 pr-3 font-medium" />
            <th className="py-0.5 pr-3 font-medium">{t("resultReport.yourAnswer")}</th>
            <th className="py-0.5 pr-3 font-medium">{t("resultReport.correctAnswer")}</th>
            <th className="py-0.5" />
          </tr>
        </thead>
        <tbody>
          {q.rows.map((r, i) => (
            <tr key={i} className="border-t border-line align-baseline">
              <td lang="de" className="py-0.5 pr-3">
                {r.label}
              </td>
              <td lang="de" className={cn("py-0.5 pr-3 font-medium", !r.given && "text-muted")}>
                {r.given || t("resultReport.empty")}
              </td>
              <td lang="de" className="py-0.5 pr-3">
                {r.key}
              </td>
              <td className="py-0.5 text-right">
                <MarkBadge mark={r.mark} t={t} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Task({ task, section, t, levels }: { task: DetailTask; section: string; t: T; levels: boolean }) {
  const decision = levels || !!task.decidedBy || !!task.teacherNote || task.criteria.length > 0 || !!task.summary;
  return (
    <div className="report-detail-q mt-4 rounded-[8px] border border-line p-4">
      <div className="text-[0.85em] font-semibold uppercase tracking-[0.04em] text-muted">
        {t("resultReport.task")} {task.n}
      </div>
      <p lang="de" className="mt-1 whitespace-pre-line text-ink-2">
        {task.prompt}
      </p>

      {task.text ? (
        <div className="mt-3">
          <div className="text-[0.85em] font-semibold text-muted">
            {t("resultReport.studentText")}
            {task.words !== null ? <span className="tnum font-normal"> ({t("resultReport.words", { n: task.words })})</span> : null}
          </div>
          {task.typedInstead ? <p className="text-[0.9em] text-muted">{t("resultReport.typedInstead")}</p> : null}
          <p lang="de" className="mt-1 whitespace-pre-line rounded-[6px] bg-canvas px-3 py-2">
            {task.text}
          </p>
        </div>
      ) : null}
      {!task.text && task.transcript === null ? (
        <p className="mt-3 text-muted">{section === "SPEAKING" ? t("resultReport.noTranscript") : t("resultReport.noAnswer")}</p>
      ) : null}
      {task.transcript !== null ? (
        <div className="mt-3">
          <div className="text-[0.85em] font-semibold text-muted">{t(task.dialogue ? "resultReport.dialogue" : "resultReport.transcript")}</div>
          <p lang="de" className="mt-1 whitespace-pre-line rounded-[6px] bg-canvas px-3 py-2">
            {task.transcript}
          </p>
        </div>
      ) : null}

      {decision ? (
        <div className="mt-3 border-t border-line pt-3">
          {levels ? (
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="font-semibold">{t("resultReport.teacherLevel")}</span>
              <span className="tnum text-[1.3em] font-bold">{levelLabel(task.level, t("resultLevel.A0")) ?? "-"}</span>
            </div>
          ) : null}
          {task.decidedBy ? <p className="text-[0.9em] text-muted">{t("resultReport.teacherBy", { name: task.decidedBy })}</p> : null}
          {task.teacherNote ? (
            <p className="mt-1">
              <span className="font-medium">{t("resultReport.teacherNote")}: </span>
              {task.teacherNote}
            </p>
          ) : null}
          {task.criteria.length ? (
            <div className="mt-2">
              <div className="text-[0.85em] font-semibold text-muted">{t("resultReport.criteria")}</div>
              <ul className="mt-1 flex flex-col gap-1">
                {task.criteria.map((c) => (
                  <li key={c.criterion}>
                    <span className="font-medium">{t(`result.crit${c.criterion}` as "result.critRANGE")}</span> <span className="tnum font-semibold">{levelLabel(c.level, t("resultLevel.A0"))}</span>
                    {c.note ? <span className="text-ink-2"> - {c.note}</span> : null}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {task.summary ? <p className="mt-2 text-ink-2">{task.summary}</p> : null}
        </div>
      ) : null}
    </div>
  );
}

/** Teacher-only table of right / total per topic; task formats ("Text with gaps") are not topics and stay out. */
function TopicTable({ s, t, locale }: { s: Extract<DetailSection, { kind: "OBJECTIVE" }>; t: T; locale: PanelLocale }) {
  const rows = s.topics.filter((x) => !x.format);
  if (rows.length === 0) return null;
  return (
    <div className="mt-3">
      <h3 className="text-[0.85em] font-semibold uppercase tracking-[0.04em] text-muted">{t("resultReport.topicsHeading")}</h3>
      <table className="mt-1 w-full text-[0.95em]">
        <thead>
          <tr className="border-b border-line text-start text-[0.85em] text-muted">
            <th className="py-1 pe-3 text-start font-semibold">{t("resultReport.topicCol")}</th>
            <th className="py-1 text-end font-semibold">{t("resultReport.topicScoreCol")}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((x) => (
            <tr key={x.topic} className="border-b border-line">
              <td className="py-1 pe-3">{topicLabel(x.topic, locale) ?? x.label}</td>
              <td className="tnum py-1 text-end">
                {x.right} / {x.total}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function SectionBody({ s, t, locale, levels }: { s: DetailSection; t: T; locale: PanelLocale; levels: boolean }) {
  if (s.kind === "PRODUCTIVE") return <>{s.tasks.map((task) => <Task key={task.n} task={task} section={s.section} t={t} levels={levels} />)}</>;
  return (
    <>
      <TopicTable s={s} t={t} locale={locale} />
      {s.hasTfng ? <p className="mt-2 text-[0.9em] text-muted">{s.section === "LISTENING" ? t("resultReport.tfLegendListening") : t("resultReport.tfLegend")}</p> : null}
      {s.blocks.map((b, i) => (
        <div key={i} className="mt-4">
          {b.heading ? (
            <h3 lang="de" className="border-b border-line pb-1 font-semibold">
              <span className="text-[0.85em] font-semibold uppercase tracking-[0.04em] text-muted">
                {s.section === "LISTENING" ? t("resultReport.recording") : t("resultReport.readingText")}:{" "}
              </span>
              {b.heading}
            </h3>
          ) : null}
          {b.questions.map((q) => (
            <Question key={q.n} q={q} t={t} levels={levels} />
          ))}
        </div>
      ))}
    </>
  );
}

/**
 * The question-by-question part of the report: one page-broken article per section.
 * `levels` false (a course test, which has no CEFR level) leaves out every level:
 * the section's, each question's and the teacher's level of a task.
 */
export function DetailSheet({
  sections,
  studentName,
  t,
  locale,
  levels = true,
}: {
  sections: DetailSection[];
  studentName: string;
  t: T;
  locale: PanelLocale;
  levels?: boolean;
}) {
  if (sections.length === 0) return null;
  return (
    <>
      <style>{DETAIL_CSS}</style>
      {sections.map((s, i) => (
        <article
          key={s.section}
          lang={locale}
          className="report-detail mx-auto mt-6 w-[210mm] max-w-full rounded-[16px] border border-line bg-white py-[10mm] text-[10.5pt] leading-[1.5] text-ink shadow-panel"
        >
          <table className="report-detail-table">
            <thead className="report-detail-head">
              <tr>
                <td className="report-detail-pad align-bottom text-[0.8em] text-muted">{t("resultReport.detailRunning", { name: studentName })}</td>
              </tr>
            </thead>
            <tfoot className="report-detail-foot">
              <tr>
                <td />
              </tr>
            </tfoot>
            <tbody>
              <tr>
                <td className="report-detail-pad align-top">
                  <div className="flex flex-wrap items-baseline justify-between gap-3 border-b border-line-strong pb-2">
                    <h2 className="text-[1.5em] font-bold tracking-[-0.01em]">{t(`sectionName.${s.section}`)}</h2>
                    <div className="tnum flex items-baseline gap-4">
                      {s.kind === "OBJECTIVE" ? <span className="font-semibold">{t("resultReport.score", { correct: s.correct, total: s.total })}</span> : null}
                      {levels ? (
                        <span>
                          <span className="text-muted">{t("resultReport.levelLabel")} </span>
                          <span className="text-[1.3em] font-bold">{levelLabel(s.level, t("resultLevel.A0")) ?? "-"}</span>
                        </span>
                      ) : null}
                    </div>
                  </div>
                  {i === 0 ? <p className="mt-2 text-[0.9em] text-muted">{t("resultReport.detailIntro")}</p> : null}
                  <SectionBody s={s} t={t} locale={locale} levels={levels} />
                </td>
              </tr>
            </tbody>
          </table>
        </article>
      ))}
    </>
  );
}
