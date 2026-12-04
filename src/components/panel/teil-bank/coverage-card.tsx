import Link from "next/link";
import { Card } from "@/components/ui/card";
import type { managerT } from "@/i18n/manager";
import { cn } from "@/lib/cn";
import { TEIL_STOCK_TARGET } from "@/lib/exam/teil/coverage";
import { TEIL_LEVELS } from "@/lib/exam/teil/types";
import type { CoverageCell } from "./model";

type T = ReturnType<typeof managerT>;

function Cell({ cell, t }: { cell: CoverageCell; t: T }) {
  if (cell.kind === "NONE") return <td className="px-1 py-1.5" />;
  if (cell.kind === "DEFERRED") {
    return (
      <td className="px-1 py-1.5 text-muted" aria-label={`${cell.level} ${cell.label}: ${t("teilBank.legendDeferred")}`}>
        -
      </td>
    );
  }
  return (
    <td className="px-1 py-1">
      <Link
        href={cell.href}
        aria-label={cell.title}
        aria-current={cell.selected ? "true" : undefined}
        className={cn("flex min-h-11 min-w-14 flex-col items-center justify-center rounded-[10px] px-1.5 py-1 hover:bg-canvas", cell.selected && "bg-accent-soft ring-2 ring-accent hover:bg-accent-soft")}
      >
        {cell.empty ? (
          <span className="rounded-full bg-yellow-soft px-2 py-0.5 text-[12px] font-semibold text-ink">{t("teilBank.empty")}</span>
        ) : (
          <span className="tnum text-[15px] font-semibold text-ink">
            {cell.count}
            {cell.belowTarget ? <span className="text-[11.5px] font-normal text-muted">/{TEIL_STOCK_TARGET}</span> : null}
          </span>
        )}
        {cell.sources || cell.extra ? (
          <span className="tnum whitespace-nowrap text-[11px] leading-tight text-muted">
            {cell.sources}
            {cell.extra ? `${cell.sources ? " " : ""}+${cell.extra}` : ""}
          </span>
        ) : null}
      </Link>
    </td>
  );
}

/**
 * How many sets each part can draw, per level: the count in ink (with "/3" under the first target), the sources of
 * the limiting component in a muted line, "+n" for sets the bank holds but cannot serve, a yellow-soft "boş" chip for
 * an empty part and "-" for a dialogue part not built yet. A cell filters the list to its part.
 */
export function TeilCoverageCard({ rows, t }: { rows: CoverageCell[][]; t: T }) {
  return (
    <Card className="mt-6 overflow-x-auto p-5">
      <div className="text-[13px] font-semibold text-ink">{t("teilBank.coverageTitle")}</div>
      <table className="tnum mt-3 w-full min-w-[520px] text-center text-[13px]">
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
      <p className="mt-3 text-[12px] leading-[1.6] text-muted">
        {[t("teilBank.legendSources"), t("teilBank.legendExtra"), t("teilBank.legendTarget", { target: TEIL_STOCK_TARGET }), t("teilBank.legendDeferred")].join(" · ")}
      </p>
    </Card>
  );
}
