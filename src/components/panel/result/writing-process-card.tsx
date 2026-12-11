import { WritingProcessReplay } from "@/components/panel/result/writing-process-replay";
import type { managerT } from "@/i18n/manager";
import { summaryValues } from "@/lib/writing-process/analysis";
import type { WritingProcessView } from "@/server/writing-process";

type T = ReturnType<typeof managerT>;

/**
 * "Schreibprozess" under a writing answer: a replay of the text over time, the
 * length chart with its markers, one plain summary sentence and, only with
 * WRITING_PROCESS_FLAG=on, a level. Teacher-only; it never changes a grade.
 * Not drawn at all for an exam that was not proctored (nothing is recorded
 * there). The page loads the views (loadWritingProcesses) and passes each one.
 */
export function WritingProcessCard({ t, view, proctored }: { t: T; view: WritingProcessView | null | undefined; proctored: boolean }) {
  if (!proctored) return null;
  if (!view) {
    return (
      <section className="mt-4 rounded-[14px] border border-line bg-surface p-5" aria-label={t("writingProcess.title")}>
        <h3 className="text-[14px] font-bold text-ink">{t("writingProcess.title")}</h3>
        <p className="mt-1 text-[13px] text-muted">{t("writingProcess.none")}</p>
      </section>
    );
  }
  const { analysis, timeline, verdictOn } = view;
  const values = summaryValues(analysis.features);
  const lastGaze = Math.max(0, ...timeline.sessions.flatMap((s) => s.gaze.map((g) => g[2])));
  const total = Math.max(analysis.features.durationMs, lastGaze, 1_000);
  return (
    <section className="mt-4 rounded-[14px] border border-line bg-surface p-5" aria-label={t("writingProcess.title")}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-[14px] font-bold text-ink">{t("writingProcess.title")}</h3>
        <p className="text-[12.5px] text-muted">{t("writingProcess.teacherOnly")}</p>
      </div>
      <p className="mt-3 text-[14px] leading-relaxed text-ink">
        {t("writingProcess.summary", values)}
      </p>
      {verdictOn && analysis.level ? (
        <div className="mt-3 flex flex-col gap-1.5">
          <p className="text-[13px] text-ink">
            <span className="text-muted">{t("writingProcess.level")}: </span>
            <span className={analysis.level === "review" ? "rounded-full bg-yellow-soft px-2.5 py-0.5 font-bold" : "font-bold"}>
              {t(analysis.level === "review" ? "writingProcess.levelReview" : "writingProcess.levelNormal")}
            </span>
          </p>
          {analysis.reasons.length > 0 ? (
            <ul className="list-disc ps-5 text-[13px] text-ink">
              {analysis.reasons.map((r) => (
                <li key={r}>{t(`writingProcess.reason${r}` as "writingProcess.reasonpaste")}</li>
              ))}
            </ul>
          ) : null}
          <p className="text-[12.5px] text-muted">{t("writingProcess.neverGrade")}</p>
        </div>
      ) : (
        <p className="mt-2 text-[12.5px] text-muted">{t("writingProcess.notCalibrated")}</p>
      )}
      <WritingProcessReplay
        timeline={timeline}
        totalMs={total}
        marks={{
          pauses: analysis.marks.pauses.filter((p) => p.to - p.from >= 5_000),
          glances: analysis.marks.glances,
          cycles: analysis.marks.cycles.map((c) => ({ from: c.lookFrom, to: c.burst.to })),
          focus: analysis.marks.focus.map((f) => ({ from: f.at, to: f.endedAt ?? f.at })),
          pastes: analysis.marks.pastes.map((p) => p.at),
        }}
        labels={{
          replay: t("writingProcess.replay"),
          play: t("writingProcess.play"),
          pause: t("writingProcess.pause"),
          empty: t("writingProcess.empty"),
          chart: t("writingProcess.chart"),
          pauseMark: t("writingProcess.legendPause"),
          glance: t("writingProcess.legendGlance"),
          cycle: t("writingProcess.legendCycle"),
          focus: t("writingProcess.legendFocus"),
          paste: t("writingProcess.legendPaste"),
        }}
      />
    </section>
  );
}
