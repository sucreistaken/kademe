import type { PanelLocale } from "@/i18n/locale";
import { managerT } from "@/i18n/manager";
import { shortDate } from "@/i18n/dates";
import { intlTag } from "@/lib/format";
import { TEIL_MODULE_ORDER } from "@/lib/exam/teil/config";
import { TEIL_STOCK_TARGET, type TeilPartCoverage, type TeilUnservedReason } from "@/lib/exam/teil/coverage";
import { teilPartLabel } from "@/lib/exam/teil/labels";
import type { TeilSetSource } from "@/lib/exam/teil/sources";
import { TEIL_LEVELS, type TeilFormat, type TeilLevel } from "@/lib/exam/teil/types";
import type { TeilReviewFilter, TeilReviewRow } from "@/server/teil-review";
import type { TeilSetServability } from "@/server/teil-sets";

/*
 * What the bank's Teil view shows, as plain data (plan 2026-12-04-teil-review-list, B3): the coverage table's cells,
 * the line under a chosen cell and the list rows. Strings come from the panel dictionary (`teilBank`), part names
 * stay German in every language, like the official part names.
 */

export const TEIL_BANK_PATH = "/exam/bank/teil";

type T = ReturnType<typeof managerT>;

/** One cell of the coverage table: a part of a level, a dialogue part not built yet, or nothing (the level has no such part). */
export type CoverageCell =
  | { kind: "NONE"; level: TeilLevel; part: string; label: string }
  | { kind: "DEFERRED"; level: TeilLevel; part: string; label: string }
  | {
      kind: "PART";
      level: TeilLevel;
      part: string;
      /** German part name, the row's label ("Lesen 1"). */
      label: string;
      /** Servable sets (the smallest component). */
      count: number;
      /** A built part with no servable set: drawn as the yellow-soft chip "boş", never red. */
      empty: boolean;
      /** Under the first AI target (3): the count carries "/3", in ink, no colour. */
      belowTarget: boolean;
      /** Under the target (3) or empty: the cell gets the yellow-soft warning fill and is listed among the gaps. */
      gap: boolean;
      /** "R 2 · AI 1": the sources of the component that limits the count. */
      sources: string;
      /** The source line and "+n" in full words, for its tooltip: "Resmi 2, AI 1, 1 sunulmuyor". */
      sourcesTitle: string;
      /** Sets in the bank the draw cannot serve ("+n"). */
      extra: number;
      href: string;
      selected: boolean;
      /** Accessible name: "B1 Lesen 1: 3 set". */
      title: string;
    };

const SOURCES: readonly TeilSetSource[] = ["OFFICIAL", "PUBLISHER", "SCHOOL", "AI"];
const UNSERVED_ORDER: readonly TeilUnservedReason[] = ["NO_AUDIO", "FORMAT_NOT_IN_PART", "ITEM_NOT_APPROVED", "NO_ITEMS"];

const partRank = (part: string) => {
  const m = /^(SB|L|H|W|S)(\d+)$/.exec(part);
  return m ? TEIL_MODULE_ORDER.indexOf(m[1] as never) * 100 + Number(m[2]) : 10_000;
};

/** The list's address for a filter (the bare path is the AI sets to review); a coverage cell shows every set of its part. */
export function teilBankHref(filter: Partial<TeilReviewFilter>): string {
  const review = filter.review ?? "OPEN";
  if (!filter.level && !filter.part && filter.source === "AI" && review === "OPEN") return TEIL_BANK_PATH;
  const p = new URLSearchParams();
  if (filter.level) p.set("level", filter.level);
  if (filter.part) p.set("part", filter.part);
  if (filter.source) p.set("source", filter.source);
  p.set("review", review);
  return `${TEIL_BANK_PATH}?${p}`;
}

/** The component whose servable count is the part's (the first smallest one). */
const limiting = (row: TeilPartCoverage) => row.components.reduce((a, b) => (b.servable < a.servable ? b : a), row.components[0]);

const sourceLine = (t: T, bySource: Partial<Record<TeilSetSource, number>>) =>
  SOURCES.filter((s) => (bySource[s] ?? 0) > 0)
    .map((s) => `${t(`teilBank.sourceShort${s}`)} ${bySource[s]}`)
    .join(" · ");

/** The sources and the unserved count in full words, first letter capitalised: "Resmi 1, yayınevi 7, 7 sunulmuyor". */
const sourceWords = (t: T, locale: PanelLocale, bySource: Partial<Record<TeilSetSource, number>>, extra: number) => {
  const words = SOURCES.filter((s) => (bySource[s] ?? 0) > 0).map((s) => `${t(`teilBank.source${s}`)} ${bySource[s]}`);
  if (extra) words.push(t("teilBank.extraLong", { n: extra }));
  const line = words.join(", ");
  return line ? line.charAt(0).toLocaleUpperCase(intlTag(locale)) + line.slice(1) : "";
};

const sum = (r: Partial<Record<string, number>>) => Object.values(r).reduce<number>((a, b) => a + (b ?? 0), 0);

/**
 * The coverage table as rows of cells: one row per part id, grouped Lesen, Sprachbausteine, Hören, Schreiben,
 * Sprechen (the module order), one cell per level A1 to C1.
 */
export function coverageCells(coverage: TeilPartCoverage[], locale: PanelLocale, selected?: { level?: string; part?: string }): CoverageCell[][] {
  const t = managerT(locale);
  const parts = [...new Set(coverage.map((r) => r.part))].sort((a, b) => partRank(a) - partRank(b));
  return parts.map((part) =>
    TEIL_LEVELS.map((level): CoverageCell => {
      const label = teilPartLabel(part);
      const row = coverage.find((r) => r.level === level && r.part === part);
      if (!row) return { kind: "NONE", level, part, label };
      if (row.deferred) return { kind: "DEFERRED", level, part, label };
      const bySource = limiting(row).bySource;
      const extra = sum(row.unserved);
      return {
        kind: "PART",
        level,
        part,
        label,
        count: row.servable,
        empty: row.servable === 0,
        belowTarget: row.servable > 0 && row.servable < TEIL_STOCK_TARGET,
        gap: row.servable < TEIL_STOCK_TARGET,
        sources: sourceLine(t, bySource),
        sourcesTitle: sourceWords(t, locale, bySource, extra),
        extra,
        href: teilBankHref({ level, part, review: "ALL" }),
        selected: selected?.level === level && selected?.part === part,
        title: t("teilBank.cellTitle", { level, part: label, n: row.servable }),
      };
    }),
  );
}

/** A cell of a part the level has. */
export type PartCell = Extract<CoverageCell, { kind: "PART" }>;

/** The parts below the target, level by level (A1 first) and in module order within a level: the coverage's short view. */
export function coverageGaps(rows: CoverageCell[][]): PartCell[] {
  return TEIL_LEVELS.flatMap((level) => rows.flatMap((cells) => cells.filter((c): c is PartCell => c.kind === "PART" && c.level === level && c.gap)));
}

/**
 * The line under a chosen coverage cell: "B1 Lesen 1: 3 servable sets (official 2, AI 1); in the bank but not served
 * 1 (no audio); never served 1; retired by a teacher 1; per component TF 2, MC3 1". Empty parts of the sentence are
 * left out.
 */
export function coverageStrip(row: TeilPartCoverage, locale: PanelLocale): string {
  const t = managerT(locale);
  if (row.deferred) return t("teilBank.stripDeferred", { level: row.level, part: row.label });
  const bySource: Partial<Record<TeilSetSource, number>> = limiting(row).bySource;
  const sources = SOURCES.filter((s) => (bySource[s] ?? 0) > 0).map((s) => `${t(`teilBank.source${s}`)} ${bySource[s]}`);
  const head = t("teilBank.stripServable", { level: row.level, part: row.label, n: row.servable }) + (sources.length ? ` (${sources.join(", ")})` : "");
  const unserved = sum(row.unserved);
  const parts = [
    head,
    unserved ? t("teilBank.stripUnserved", { n: unserved, reasons: UNSERVED_ORDER.filter((r) => row.unserved[r]).map((r) => `${t(`teilBank.reason${r}`)} ${row.unserved[r]}`).join(", ") }) : null,
    row.neverServed ? t("teilBank.stripNeverServed", { n: row.neverServed }) : null,
    row.retiredByTeacher ? t("teilBank.stripRetired", { n: row.retiredByTeacher }) : null,
    row.toReview ? t("teilBank.stripToReview", { n: row.toReview }) : null,
    row.components.length > 1 ? t("teilBank.stripComponents", { list: row.components.map((c) => `${c.format} ${c.servable}`).join(", ") }) : null,
  ];
  return parts.filter(Boolean).join("; ");
}

/** "4 Ara 2026": the review and usage dates on the set page. */
export const longDate = (d: Date, locale: PanelLocale) => d.toLocaleDateString(intlTag(locale), { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/Istanbul" });

export type ReviewState = { text: string; tone: "warn" | "done" | "neutral" };

/** Where the teacher's review of a set stands: to review (AI only), fine with who and when, retired; null for none. */
export function reviewState(row: Pick<TeilReviewRow, "source" | "status" | "verdict" | "reviewer" | "reviewedAt">, locale: PanelLocale): ReviewState | null {
  const t = managerT(locale);
  if (row.verdict === "RETIRED") return { text: t("teilBank.stateRetired"), tone: "neutral" };
  if (row.verdict === "FINE") {
    const date = row.reviewedAt ? shortDate(row.reviewedAt, locale) : "";
    return { text: row.reviewer ? t("teilBank.stateFine", { name: row.reviewer, date }) : t("teilBank.stateFineNoName", { date }), tone: "done" };
  }
  if (row.source === "AI" && row.status === "APPROVED") return { text: t("teilBank.stateOpen"), tone: "warn" };
  return null;
}

/** The set's score in words: objective "%67", writing and speaking "%75" over decided gradings or "2 graded", else "-". */
export function scoreText(usage: TeilReviewRow["usage"], locale: PanelLocale): string {
  const t = managerT(locale);
  const share = usage.objective?.share ?? usage.productive?.share ?? null;
  if (share !== null) return t("teilBank.scorePct", { pct: Math.round(share * 100) });
  if (usage.productive?.graded) return t("teilBank.scoreGraded", { n: usage.productive.graded });
  return "-";
}

export const servabilityText = (s: TeilSetServability, locale: PanelLocale) => managerT(locale)(`teilBank.reason${s}`);
export const formatText = (f: TeilFormat, locale: PanelLocale) => managerT(locale)(`teilBank.format${f}`);

export type ReviewRowView = {
  id: string;
  href: string;
  title: string;
  level: TeilLevel;
  part: string;
  format: string;
  source: string;
  served: string;
  score: string;
  state: ReviewState | null;
  /** Why an APPROVED set is not served, or null. */
  unserved: string | null;
};

/** One row of the list. */
export function reviewRowView(row: TeilReviewRow, locale: PanelLocale): ReviewRowView {
  const t = managerT(locale);
  return {
    id: row.id,
    href: `${TEIL_BANK_PATH}/${row.id}`,
    title: row.title,
    level: row.level,
    part: teilPartLabel(row.part),
    format: formatText(row.format, locale),
    source: [t(`teilBank.source${row.source}`), row.provider].filter(Boolean).join(" · "),
    served: t("teilBank.served", { n: row.usage.sittings }),
    score: scoreText(row.usage, locale),
    state: reviewState(row, locale),
    unserved: row.status === "APPROVED" && row.servability !== "SERVABLE" ? servabilityText(row.servability, locale) : null,
  };
}

/** The list's filter from the address: no address means the AI sets to review (R9). */
export function teilBankFilter(sp: Record<string, string | undefined>): TeilReviewFilter {
  const level = (TEIL_LEVELS as readonly string[]).includes(sp.level ?? "") ? (sp.level as TeilLevel) : undefined;
  const part = sp.part && /^(SB|L|H|W|S)\d$/.test(sp.part) ? sp.part : undefined;
  const source = (SOURCES as readonly string[]).includes(sp.source ?? "") ? (sp.source as TeilSetSource) : undefined;
  const review = (["OPEN", "FINE", "RETIRED", "ALL"] as const).find((r) => r === sp.review) ?? "OPEN";
  const untouched = !sp.level && !sp.part && !sp.source && !sp.review;
  return { level, part, source: untouched ? "AI" : source, review };
}
