import { Dot } from "@/components/panel/bits";
import { teilScoreText } from "@/components/panel/teil/numbers";
import type { managerT } from "@/i18n/manager";
import { cn } from "@/lib/cn";
import type { StudentTeil } from "./teil-row";

type T = ReturnType<typeof managerT>;

/**
 * The student list's result cell for a Teil exam: Bestanden or Nicht bestanden and the points out of the counted
 * maximum ("145,6/200", floored to one decimal), or "Open" while invited modules were never sat. A result the teacher
 * has not finalized is muted, like a draft level. Not passed is a yellow-soft pill, never red (RULES.md rule 1).
 */
export function TeilResultCell({ teil, t, locale }: { teil: StudentTeil; t: T; locale: string }) {
  if (teil.open) return <Dot tone="warn">{t("teilPanel.cellOpen")}</Dot>;
  if (!teil.outcome && teil.total === null) return <span className="tnum text-[14px] font-bold text-muted">-</span>;
  const points = teil.total === null ? null : teilScoreText(teil.total, locale);
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
      {teil.outcome ? <Dot tone={!teil.final ? "neutral" : teil.outcome === "PASS" ? "done" : "warn"}>{t(`courseStudents.outcome${teil.outcome}`)}</Dot> : null}
      {points !== null ? (
        <span title={t("courseStudents.pointsTitle", { points, max: teil.max })} className={cn("tnum text-[13.5px] font-bold", teil.final ? "text-ink" : "text-muted")}>
          {points}/{teil.max}
        </span>
      ) : null}
    </span>
  );
}
