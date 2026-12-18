import Link from "next/link";
import { PageHead } from "@/components/panel/bits";
import { TeilCoverageCard } from "@/components/panel/teil-bank/coverage-card";
import { coverageCells, coverageStrip, reviewRowView, TEIL_BANK_PATH, teilBankFilter } from "@/components/panel/teil-bank/model";
import { TeilSetFilter, TeilSetList } from "@/components/panel/teil-bank/set-list";
import { BankViewSwitch } from "@/components/panel/teil-bank/switch";
import { managerLocale } from "@/i18n/manager-locale";
import { managerT } from "@/i18n/manager";
import { listTeilSets, TEIL_REVIEW_LIMIT, teilCoverageOf } from "@/server/teil-review";
import { requireUser } from "@/server/session";

export const dynamic = "force-dynamic";

/**
 * The bank's Teil sets (plan 2026-12-04-teil-review-list, B3): first the list, which opens on the AI sets that went
 * live without the teacher (ledger 7), then the coverage, which shows the parts below the target and keeps the whole
 * table behind "Tüm kapsam". A coverage cell filters the list to its part and says in one line what the part holds.
 */
export default async function TeilBankPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requireUser();
  const locale = await managerLocale();
  const t = managerT(locale);
  const sp = await searchParams;
  const filter = teilBankFilter(sp);
  const coverage = await teilCoverageOf(user.orgId);
  const rows = await listTeilSets(user.orgId, filter);
  const openCount = coverage.reduce((n, r) => n + r.toReview, 0);
  const chosen = filter.level && filter.part ? coverage.find((r) => r.level === filter.level && r.part === filter.part) : undefined;
  const defaultView = filter.source === "AI" && filter.review === "OPEN" && !filter.level && !filter.part;

  return (
    <main className="mx-auto w-full max-w-[1360px] px-4 py-6 sm:px-6 sm:py-8">
      <PageHead title={t("bank.title")} />
      <BankViewSwitch active="sets" openCount={openCount} t={t} />

      <h2 className="mt-6 text-[15px] font-semibold text-ink">{defaultView ? t("teilBank.listTitleOpen") : t("teilBank.listTitle")}</h2>
      {chosen ? (
        <p className="mt-2 text-[13.5px] leading-[1.6] text-ink-2">
          {coverageStrip(chosen, locale)}{" "}
          <Link href={TEIL_BANK_PATH} className="whitespace-nowrap text-[13px] font-medium text-accent underline underline-offset-2">
            {t("teilBank.clearFilter")}
          </Link>
        </p>
      ) : null}
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <TeilSetFilter filter={filter} t={t} />
        <span className="tnum ml-auto text-[12.5px] text-muted">{rows.length >= TEIL_REVIEW_LIMIT ? t("teilBank.rowsMax", { n: rows.length }) : t("teilBank.rows", { n: rows.length })}</span>
      </div>
      <TeilSetList
        rows={rows.map((r) => reviewRowView(r, locale))}
        t={t}
        emptyText={defaultView ? t("teilBank.emptyOpen") : t("teilBank.emptyFilter")}
        emptyHint={
          defaultView ? (
            t("teilBank.emptyOpenHint")
          ) : (
            <Link href={TEIL_BANK_PATH} className="font-medium text-accent underline underline-offset-2">
              {t("teilBank.clearFilter")}
            </Link>
          )
        }
      />

      <TeilCoverageCard rows={coverageCells(coverage, locale, { level: filter.level, part: filter.part })} t={t} />
    </main>
  );
}
