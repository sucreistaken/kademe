import Link from "next/link";
import { Card } from "@/components/ui/card";
import type { managerT } from "@/i18n/manager";
import { cn } from "@/lib/cn";
import { TEIL_STOCK_TARGET } from "@/lib/exam/teil/coverage";
import { TEIL_LEVELS } from "@/lib/exam/teil/types";
import { coverageGaps, type CoverageCell, type PartCell } from "./model";

type T = ReturnType<typeof managerT>;

/** A part below the target draws on yellow-soft (the warning ground, ink text), so the gaps stand out of the table. */
const GAP = "bg-yellow-soft hover:bg-yellow-soft-lip";

/** "1/3" for a part below the target, "boş" for an empty one, the plain count otherwise. */
function Count({ cell, t }: { cell: PartCell; t: T }) {
  if (cell.empty) return <span className="text-[13px] font-semibold text-ink">{t("teilBank.empty")}</span>;
  return (
    <span className="tnum text-[15px] font-semibold text-ink">
      {cell.count}
      {cell.belowTarget ? <span className="text-[11.5px] font-normal text-ink-2">/{TEIL_STOCK_TARGET}</span> : null}
    </span>
  );
}

/** The muted source line ("R 2 · AI 1 +1"), with the same in full words as its tooltip. */
function Sources({ cell }: { cell: PartCell }) {
  if (!cell.sources && !cell.extra) return null;
  return (
    <span title={cell.sourcesTitle} className="tnum whitespace-nowrap text-[11px] leading-tight text-ink-2">
      {cell.sources}
      {cell.extra ? `${cell.sources ? " " : ""}+${cell.extra}` : ""}
    </span>
  );
}

function Cell({ cell, t }: { cell: CoverageCell; t: T }) {
  if (cell.kind === "NONE") {
    return <td className="px-1 py-1.5 text-[12px] text-muted">{t("teilBank.cellNone")}</td>;
  }
  if (cell.kind === "DEFERRED") {
    return (
      <td className="px-1 py-1.5 text-[12px] text-muted" title={t("teilBank.legendDeferred")}>
        {t("teilBank.cellDeferred")}
      </td>
    );
  }
  return (
    <td className="px-1 py-1">
      <Link
        href={cell.href}
        aria-label={cell.title}
        aria-current={cell.selected ? "true" : undefined}
        className={cn(
          "flex min-h-11 min-w-14 flex-col items-center justify-center rounded-[10px] px-1.5 py-1",
          cell.gap ? GAP : "hover:bg-canvas",
          cell.selected && "ring-2 ring-accent",
          cell.selected && !cell.gap && "bg-accent-soft hover:bg-accent-soft",
        )}
      >
        <Count cell={cell} t={t} />
        <Sources cell={cell} />
      </Link>
    </td>
  );
}

/** The short view: the parts below the target, one line per level, each a yellow-soft link "Lesen 3 · 1/3". */
function Gaps({ gaps, t }: { gaps: PartCell[]; t: T }) {
  if (gaps.length === 0) return <p className="mt-2 text-[13px] text-ink-2">{t("teilBank.gapsNone", { target: TEIL_STOCK_TARGET })}</p>;
  return (
    <>
      <p className="tnum mt-2 text-[12.5px] text-muted">{t("teilBank.gapsTitle", { target: TEIL_STOCK_TARGET, n: gaps.length })}</p>
      <div className="mt-3 flex flex-col gap-2">
        {TEIL_LEVELS.filter((level) => gaps.some((c) => c.level === level)).map((level) => (
          <div key={level} className="flex items-start gap-3">
            <span className="tnum w-7 shrink-0 pt-2 text-[13px] font-semibold text-ink">{level}</span>
            <ul aria-label={level} className="flex flex-wrap gap-1.5">
              {gaps
                .filter((c) => c.level === level)
                .map((cell) => (
                  <li key={cell.part}>
                    <Link
                      href={cell.href}
                      aria-label={cell.title}
                      aria-current={cell.selected ? "true" : undefined}
                      title={cell.sourcesTitle || undefined}
                      className={cn("inline-flex min-h-10 items-baseline gap-1.5 rounded-[10px] px-2.5 py-1.5 text-[13px] text-ink", GAP, cell.selected && "ring-2 ring-accent")}
                    >
                      <span lang="de">{cell.label}</span>
                      <span className="text-ink-2">·</span>
                      <Count cell={cell} t={t} />
                    </Link>
                  </li>
                ))}
            </ul>
          </div>
        ))}
      </div>
    </>
  );
}

/**
 * How many sets each part can draw, per level. It sits under the review list and opens on its short view: only the
 * parts below the target of 3, as yellow-soft links. "Tüm kapsam" opens the whole table: the count in ink ("/3" under
 * the target, "boş" when empty), the sources of the limiting component in a muted line with the same in full words
 * as its tooltip, "+n" for sets the bank holds but cannot serve, "yok" where the level has no such part and
 * "sunulmuyor" for a dialogue part not built yet. Every part below the target is yellow-soft in the table too. A cell
 * filters the list to its part; the table stays open while a cell is chosen.
 */
export function TeilCoverageCard({ rows, t }: { rows: CoverageCell[][]; t: T }) {
  const gaps = coverageGaps(rows);
  const chosen = rows.some((cells) => cells.some((c) => c.kind === "PART" && c.selected));
  return (
    <Card className="mt-10 p-5">
      <h2 className="text-[15px] font-semibold text-ink">{t("teilBank.coverageTitle")}</h2>
      <Gaps gaps={gaps} t={t} />
      <details open={chosen} className="mt-4 border-t border-line pt-3">
        <summary className="cursor-pointer text-[13px] font-medium text-ink underline underline-offset-2">{t("teilBank.coverageAll")}</summary>
        <div className="mt-3 overflow-x-auto">
          <table className="tnum w-full min-w-[520px] text-center text-[13px]">
            <thead>
              <tr className="text-muted">
                <th className="py-1 text-left font-medium" />
                {TEIL_LEVELS.map((l) => (
                  <th key={l} scope="col" className="py-1 font-medium">
                    {l}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((cells) => (
                <tr key={cells[0].part} className="border-t border-line">
                  <th scope="row" lang="de" className="whitespace-nowrap py-1.5 pr-3 text-left font-normal text-ink-2">
                    {cells[0].label}
                  </th>
                  {cells.map((cell) => (
                    <Cell key={cell.level} cell={cell} t={t} />
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-[12px] leading-[1.6] text-muted">
          {[
            t("teilBank.legendSources"),
            t("teilBank.legendExtra"),
            t("teilBank.legendTarget", { target: TEIL_STOCK_TARGET }),
            t("teilBank.legendDeferred"),
            t("teilBank.legendNone"),
          ].join(" · ")}
        </p>
      </details>
    </Card>
  );
}
