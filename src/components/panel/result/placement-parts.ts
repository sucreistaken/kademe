import { itemTally, type TallyAcceptances, type TallyResponse } from "@/lib/exam/answer-tally";
import { responseState } from "@/lib/exam/review-rows";
import { teilPartLabelOf } from "@/lib/exam/safe";
import type { Section } from "@/lib/exam/types";
import type { TeilLevel } from "@/lib/exam/teil/types";

/*
 * What a Teil placement served, for the teacher (plan 2026-12-04 placement T11): every objective card is labelled
 * with the level and the official part ("B1 · Lesen 1") and the summary lists the parts per section with right /
 * units. The candidate never sees either (safe.ts shows "Teil 1", "Teil 2"). Responses without a Teil tag (every
 * other exam, an old placement) give nothing.
 */

export type PlacementPartRow = { section: Section; level: TeilLevel; part: string; label: string; right: number; units: number };

/** "B1 · Lesen 1" for a Teil-tagged snapshot, null for any other. */
export function placementCardLabel(snapshot: { level: string; teil?: { part: string } }): string | null {
  return snapshot.teil ? `${snapshot.level} · ${teilPartLabelOf(snapshot.teil.part)}` : null;
}

/**
 * One row per (section, level, part) in order of first service, with the answers right over the units served (the
 * same tally as the Summary tab: a gap, a statement, a matching row or a single item is one unit; an item the
 * candidate never reached is left out).
 */
export function placementPartRows(responses: readonly TallyResponse[], acceptances: TallyAcceptances = {}, run?: { navigable: boolean }): PlacementPartRow[] {
  const rows: PlacementPartRow[] = [];
  for (const r of responses) {
    const teil = r.itemSnapshot.teil;
    if (!teil) continue;
    const level = r.itemSnapshot.level as TeilLevel;
    const section = r.itemSnapshot.section;
    let row = rows.find((x) => x.section === section && x.level === level && x.part === teil.part);
    if (!row) {
      row = { section, level, part: teil.part, label: teilPartLabelOf(teil.part), right: 0, units: 0 };
      rows.push(row);
    }
    if (responseState(r, run) === "NOT_REACHED") continue;
    const t = itemTally(r, r.id ? acceptances[r.id] : undefined);
    if (!t) continue;
    row.right += t.correct;
    row.units += t.total;
  }
  return rows;
}

/** The result page's note under the sublevel: only when the C1 cap was applied (`Placement.cappedAtC1`). */
export function placementCapNote(placement: { cappedAtC1?: true } | null | undefined, t: (key: "teilPanel.placementCapNote") => string): string | null {
  return placement?.cappedAtC1 ? t("teilPanel.placementCapNote") : null;
}

/** One summary line per section: "A2 Lesen 2 6/8, B1 Lesen 1 3/8". */
export function placementPartsLine(rows: readonly PlacementPartRow[], section: Section): string {
  return rows
    .filter((r) => r.section === section)
    .map((r) => `${r.level} ${r.label} ${r.right}/${r.units}`)
    .join(", ");
}
