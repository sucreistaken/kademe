import type { TeilSetServability } from "@/server/teil-sets";
import { isDeferredPart } from "./config";
import { teilPartLabel } from "./labels";
import { taskPoints } from "./rubric";
import type { TeilSetSource } from "./sources";
import { TEIL_TEMPLATE } from "./template";
import type { TeilFormat, TeilLevel, TeilPart } from "./types";

/*
 * The bank's Teil coverage and the usage scores of the review list (plan 2026-12-04-teil-review-list, R6 and R7).
 * Pure: the rows come from src/server/teil-review.ts.
 */

/** Sets per part the first AI round aims at (spec "AI sets (phase 2)"). Shown, not enforced. */
export const TEIL_STOCK_TARGET = 3;

/** One stored set version as the coverage reads it. `sittings`: submitted section runs that served it. */
export type TeilCoverageInput = {
  key: string;
  version: number;
  level: string;
  part: string;
  format: string;
  source: TeilSetSource;
  status: string;
  servability: TeilSetServability;
  verdict: "FINE" | "RETIRED" | null;
  sittings: number;
};

/** Reasons an APPROVED set stays in the bank without being served. */
export type TeilUnservedReason = "FORMAT_NOT_IN_PART" | "NO_AUDIO" | "ITEM_NOT_APPROVED" | "NO_ITEMS";

export type TeilComponentCoverage = { format: TeilFormat; units: number; servable: number; bySource: Partial<Record<TeilSetSource, number>> };

export type TeilPartCoverage = {
  level: TeilLevel;
  part: string;
  /** German part name ("Lesen 1"), as in every interface language. */
  label: string;
  /** A dialogue part the engine does not build yet: it serves nothing. */
  deferred: boolean;
  components: TeilComponentCoverage[];
  /** Servable sets: the smallest component (what the stock rule needs); 0 for a deferred part. */
  servable: number;
  /** Newest versions that are APPROVED but not servable, by reason. */
  unserved: Partial<Record<TeilUnservedReason, number>>;
  /** Servable sets no submitted run has served yet. */
  neverServed: number;
  /** Newest versions a teacher retired. */
  retiredByTeacher: number;
  /** AI sets, APPROVED, not reviewed yet. */
  toReview: number;
};

const UNSERVED: readonly string[] = ["FORMAT_NOT_IN_PART", "NO_AUDIO", "ITEM_NOT_APPROVED", "NO_ITEMS"] satisfies TeilUnservedReason[];

/** The newest version of every key. */
function newestVersions<T extends { key: string; version: number }>(sets: readonly T[]): T[] {
  const newest = new Map<string, T>();
  for (const s of sets) if ((newest.get(s.key)?.version ?? -Infinity) < s.version) newest.set(s.key, s);
  return [...newest.values()];
}

function emptyRow(p: TeilPart): TeilPartCoverage {
  return {
    level: p.level,
    part: p.id,
    label: teilPartLabel(p.id),
    deferred: isDeferredPart(p),
    components: p.components.map((c) => ({ format: c.format, units: c.units, servable: 0, bySource: {} })),
    servable: 0,
    unserved: {},
    neverServed: 0,
    retiredByTeacher: 0,
    toReview: 0,
  };
}

/** Coverage of every template part (71 rows, level then template order), from the newest version of each key. */
export function teilCoverage(sets: readonly TeilCoverageInput[]): TeilPartCoverage[] {
  const rows = TEIL_TEMPLATE.map(emptyRow);
  const byPart = new Map(rows.map((r) => [`${r.level}|${r.part}`, r]));
  for (const s of newestVersions(sets)) {
    const row = byPart.get(`${s.level}|${s.part}`);
    if (!row) continue;
    if (s.servability === "SERVABLE") {
      const component = row.components.find((c) => c.format === s.format);
      if (component) {
        component.servable += 1;
        component.bySource[s.source] = (component.bySource[s.source] ?? 0) + 1;
      }
      if (s.sittings === 0) row.neverServed += 1;
    } else if (s.status === "APPROVED" && UNSERVED.includes(s.servability)) {
      const reason = s.servability as TeilUnservedReason;
      row.unserved[reason] = (row.unserved[reason] ?? 0) + 1;
    }
    if (s.verdict === "RETIRED") row.retiredByTeacher += 1;
    if (s.source === "AI" && s.status === "APPROVED" && s.verdict === null) row.toReview += 1;
  }
  for (const row of rows) {
    row.servable = row.deferred ? 0 : Math.min(...row.components.map((c) => c.servable));
    // A dialogue part without a servable set is left out of new invitations (deferred by stock), like a part
    // whose format is not built.
    if (row.servable === 0 && row.components.every((c) => c.format === "DIALOG")) row.deferred = true;
  }
  return rows;
}

/**
 * An objective set's score: units right over units served (R7). A not reached item counts its units with none right,
 * as the engine scores it; teacher acceptances are not counted. Null without units.
 */
export function objectiveShare(rows: ReadonlyArray<{ units: number; score: number | null; notReached: boolean }>): { share: number | null; units: number } {
  let units = 0;
  let right = 0;
  for (const r of rows) {
    units += r.units;
    if (!r.notReached) right += (r.score ?? 0) * r.units;
  }
  return { share: units > 0 ? right / units : null, units };
}

/**
 * A writing or speaking set's score (R7): per decided grading its points share of the part maximum, averaged. `bands`
 * holds one entry per grading: null for a grading not decided yet (left out), the decided bands otherwise; bands that
 * do not cover the part's criteria (an old-engine grading, which decides a level) count as graded without a share.
 */
export function productiveShare(
  part: Pick<TeilPart, "criteria" | "rawMax">,
  bands: ReadonlyArray<Partial<Record<string, number | null>> | null>,
): { graded: number; share: number | null } {
  let graded = 0;
  const shares: number[] = [];
  for (const b of bands) {
    if (b === null) continue;
    graded += 1;
    const points = part.criteria ? taskPoints(part.criteria, b) : null;
    if (points !== null && part.rawMax > 0) shares.push(points / part.rawMax);
  }
  return { graded, share: shares.length ? shares.reduce((a, b) => a + b, 0) / shares.length : null };
}
