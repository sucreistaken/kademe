import { Card } from "@/components/ui/card";
import { cn } from "@/lib/cn";
import { RESULT_LEVELS } from "@/lib/exam/types";
import { groupCounts, levelDistribution, type GroupRow } from "./group-report";

export type GroupReportLabels = {
  title: string;
  sub: string;
  invited: string;
  started: string;
  finished: string;
  notStarted: string;
  /** "Finished with serious flags". */
  serious: string;
  levels: string;
  /** "{level} seviyesinde {n} öğrenci", already filled per level (A0 with its name, "A0 (Pre-A1)"). */
  levelCount: (level: string, n: number) => string;
};

/** A compact strip above the list: the group's counts and, for those who finished, how the levels spread. */
export function GroupReport({ rows, labels }: { rows: readonly GroupRow[]; labels: GroupReportLabels }) {
  const c = groupCounts(rows);
  const dist = levelDistribution(rows);
  const max = Math.max(1, ...RESULT_LEVELS.map((l) => dist[l]));
  const total = RESULT_LEVELS.reduce((s, l) => s + dist[l], 0);
  const counts: [string, number][] = [
    [labels.invited, c.invited],
    [labels.started, c.started],
    [labels.finished, c.finished],
    [labels.notStarted, c.notStarted],
    [labels.serious, c.seriousFinished],
  ];
  return (
    <Card className="mt-5 flex flex-wrap items-center justify-between gap-x-10 gap-y-4 px-6 py-4" data-testid="group-report">
      <h2 className="sr-only">
        {labels.title} ({labels.sub})
      </h2>
      <dl className="flex flex-wrap gap-x-7 gap-y-2">
        {counts.map(([label, n]) => (
          <div key={label} className="flex flex-row-reverse items-baseline gap-1.5">
            <dt className="text-[15px] text-muted">{label}</dt>
            <dd className={cn("tnum font-exam-head text-[20px] leading-none font-semibold", n > 0 ? "text-ink" : "text-muted")}>{n}</dd>
          </div>
        ))}
      </dl>
      {/* The spread is drawn once somebody has a level; until then there is nothing to say. */}
      {total > 0 ? (
        <ul className="flex min-w-[280px] max-w-[420px] flex-1 items-end gap-1.5" aria-label={labels.levels}>
          {RESULT_LEVELS.map((l) => (
            <li key={l} className="flex flex-1 flex-col items-center gap-1" title={labels.levelCount(l, dist[l])} aria-label={labels.levelCount(l, dist[l])}>
              <span className="flex h-8 w-full items-end rounded-[6px] bg-subtle">
                <span className="w-full rounded-[6px] bg-accent" style={{ height: dist[l] === 0 ? 0 : Math.max(6, Math.round((dist[l] / max) * 32)) }} />
              </span>
              <span className={cn("tnum text-[13px]", dist[l] > 0 ? "font-semibold text-ink" : "text-muted")}>
                {l}
                {dist[l] > 0 ? ` · ${dist[l]}` : ""}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </Card>
  );
}
