import Link from "next/link";
import { Card } from "@/components/ui/card";
import { StatusDot } from "@/components/ui/status-dot";
import type { managerT } from "@/i18n/manager";
import { teilPartLabel } from "@/lib/exam/teil/labels";
import { TEIL_SET_SOURCES } from "@/lib/exam/teil/sources";
import { TEIL_LEVELS } from "@/lib/exam/teil/types";
import type { TeilReviewFilter } from "@/server/teil-review";
import { TEIL_BANK_PATH, type ReviewRowView } from "./model";

type T = ReturnType<typeof managerT>;

/** Every part id of the template, in module order (Lesen, Sprachbausteine, Hören, Schreiben, Sprechen). */
export const TEIL_PART_IDS = ["L1", "L2", "L3", "SB1", "SB2", "H1", "H2", "H3", "W1", "W2", "W3", "S1", "S2", "S3", "S4", "S5"] as const;

const REVIEWS = ["OPEN", "FINE", "RETIRED", "ALL"] as const;
const GRID = "md:grid-cols-[minmax(0,3fr)_1.2fr_1fr_0.7fr_0.7fr_1.4fr]";
const SELECT = "h-10 rounded-[8px] border border-line bg-surface px-2 text-[13.5px] text-ink";

/** The filter row, like the bank's: level, part, source, review state, and "Göster". */
export function TeilSetFilter({ filter, t }: { filter: TeilReviewFilter; t: T }) {
  return (
    <form action={TEIL_BANK_PATH} className="flex flex-wrap gap-2">
      <select name="level" defaultValue={filter.level ?? ""} aria-label={t("teilBank.allLevels")} className={SELECT}>
        <option value="">{t("teilBank.allLevels")}</option>
        {TEIL_LEVELS.map((l) => (
          <option key={l}>{l}</option>
        ))}
      </select>
      <select name="part" defaultValue={filter.part ?? ""} aria-label={t("teilBank.allParts")} className={SELECT}>
        <option value="">{t("teilBank.allParts")}</option>
        {TEIL_PART_IDS.map((p) => (
          <option key={p} value={p} lang="de">
            {teilPartLabel(p)}
          </option>
        ))}
      </select>
      <select name="source" defaultValue={filter.source ?? ""} aria-label={t("teilBank.allSources")} className={SELECT}>
        <option value="">{t("teilBank.allSources")}</option>
        {TEIL_SET_SOURCES.map((s) => (
          <option key={s} value={s}>
            {t(`teilBank.source${s}`)}
          </option>
        ))}
      </select>
      <select name="review" defaultValue={filter.review} aria-label={t("teilBank.colState")} className={SELECT}>
        {REVIEWS.map((r) => (
          <option key={r} value={r}>
            {t(`teilBank.review${r}`)}
          </option>
        ))}
      </select>
      <button type="submit" className="h-10 rounded-[8px] border border-line px-3 text-[13.5px] text-ink hover:bg-canvas">
        {t("shared.show")}
      </button>
    </form>
  );
}

/**
 * The sets: title (German) with part and format under it, level, source, how often served (every exam), score and
 * the review state. A row opens the set page. Stacks into one column on a phone.
 */
export function TeilSetList({ rows, t, emptyText, emptyHint }: { rows: ReviewRowView[]; t: T; emptyText: string; emptyHint: React.ReactNode }) {
  if (rows.length === 0) {
    return (
      <Card className="mt-4 px-6 py-10 text-center">
        <p className="text-[15px] font-medium text-ink">{emptyText}</p>
        <p className="mt-1 text-[13.5px] text-muted">{emptyHint}</p>
      </Card>
    );
  }
  return (
    <>
      <Card className="mt-4 divide-y divide-line">
        <div className={`hidden gap-2 px-5 py-2 text-[12px] font-medium text-muted md:grid ${GRID}`}>
          <span>{t("teilBank.colSet")}</span>
          <span>{t("teilBank.colPart")}</span>
          <span>{t("teilBank.colSource")}</span>
          <span>{t("teilBank.colServed")}</span>
          <span>{t("teilBank.colScore")}</span>
          <span>{t("teilBank.colState")}</span>
        </div>
        {rows.map((r) => (
          <Link key={r.id} href={r.href} className={`grid grid-cols-1 items-center gap-1.5 px-5 py-3 hover:bg-canvas md:gap-2 ${GRID}`}>
            <span className="min-w-0">
              <span lang="de" className="block text-[14px] font-medium text-ink">
                {r.title}
              </span>
              <span className="block text-[12px] text-muted">
                {r.format}
                {r.unserved ? ` · ${r.unserved}` : ""}
              </span>
            </span>
            <span className="tnum text-[13px] text-ink">
              <span className="font-semibold">{r.level}</span> · <span lang="de">{r.part}</span>
            </span>
            <span className="text-[13px] text-ink-2">{r.source}</span>
            <span className="tnum text-[13px] text-ink">
              <span className="text-muted md:hidden">{t("teilBank.colServed")}: </span>
              {r.served}
            </span>
            <span className="tnum text-[13px] text-ink">
              <span className="text-muted md:hidden">{t("teilBank.colScore")}: </span>
              {r.score}
            </span>
            <span>
              {r.state ? (
                <StatusDot tone={r.state.tone} pill>
                  {r.state.text}
                </StatusDot>
              ) : (
                <span className="text-[13px] text-muted">-</span>
              )}
            </span>
          </Link>
        ))}
      </Card>
      <p className="mt-2 text-[12px] leading-[1.6] text-muted">{t("teilBank.servedNote")}</p>
    </>
  );
}
