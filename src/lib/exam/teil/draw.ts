import type { TeilFrozenPart } from "./config";
import { dialogShape } from "./dialog";
import type { DrawableSet, TeilFormat, TeilLevel, TeilPlanRow } from "./types";

/*
 * The draw of a Teil module at section start (plan 2026-12-04, P1.1, decision D5). Pure: the caller loads the servable
 * sets (`loadServableSets`), what the student was served before (`teilSetsSeenBy`) and seeds the rng.
 */

/** One component of one part: the set drawn for it, or null when no servable set exists (the part is reported missing). */
export type TeilDraw = { part: string; level: TeilLevel; format: TeilFormat; setId: string | null; reused: boolean };

const byKey = (a: DrawableSet, b: DrawableSet): number => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0);

/**
 * Per non-deferred part, per component in component order, one set of that level, part and format. A set the student
 * has not met is drawn at random; when every candidate was met, the one served longest ago (tie: key order) is served
 * again (`reused`). Identity is the set's key, so a new version of a seen set counts as seen. No set is drawn twice in
 * one exam, and no preference is given to a source. A follow-up dialogue part (`dialogShape(...).followUpOf`, D11) is
 * drawn only when the part it asks about drew a set earlier in the same call; otherwise it draws no set (reported
 * missing).
 */
export function drawTeilSets(input: {
  parts: readonly TeilFrozenPart[];
  sets: readonly DrawableSet[];
  seen: ReadonlyMap<string, Date>;
  rng: () => number;
}): TeilDraw[] {
  const draws: TeilDraw[] = [];
  const taken = new Set<string>();
  for (const part of input.parts) {
    if (part.deferred) continue;
    const followUpOf = dialogShape(part.level, part.id)?.followUpOf ?? null;
    if (followUpOf !== null && !draws.some((d) => d.level === part.level && d.part === followUpOf && d.setId !== null)) {
      for (const component of part.components) draws.push({ part: part.id, level: part.level, format: component.format, setId: null, reused: false });
      continue;
    }
    for (const component of part.components) {
      const candidates = input.sets
        .filter((s) => s.level === part.level && s.part === part.id && s.format === component.format && !taken.has(s.id))
        .sort(byKey);
      const unseen = candidates.filter((s) => !input.seen.has(s.key));
      let chosen: DrawableSet | undefined;
      let reused = false;
      if (unseen.length > 0) {
        chosen = unseen[Math.min(unseen.length - 1, Math.floor(input.rng() * unseen.length))];
      } else if (candidates.length > 0) {
        // Every candidate was served before: the oldest exposure first; candidates are in key order, so ties keep it.
        chosen = candidates.reduce((oldest, s) => (input.seen.get(s.key)!.getTime() < input.seen.get(oldest.key)!.getTime() ? s : oldest));
        reused = true;
      }
      if (chosen) taken.add(chosen.id);
      draws.push({ part: part.id, level: part.level, format: component.format, setId: chosen?.id ?? null, reused });
    }
  }
  return draws;
}

const NULL_LAST = Number.MAX_SAFE_INTEGER;

/**
 * The section plan: the drawn sets' items, sets in draw order (template part order, then component order), items in a
 * set by `teil_order` (null last), then order in stimulus, then id. A draw without a set adds nothing.
 */
export function teilItemPlan(draws: readonly TeilDraw[], rows: readonly TeilPlanRow[]): string[] {
  const plan: string[] = [];
  for (const draw of draws) {
    if (!draw.setId) continue;
    const ofSet = rows
      .filter((r) => r.setId === draw.setId)
      .sort(
        (a, b) =>
          (a.teilOrder ?? NULL_LAST) - (b.teilOrder ?? NULL_LAST) ||
          a.orderInStimulus - b.orderInStimulus ||
          (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
      );
    for (const r of ofSet) plan.push(r.id);
  }
  return plan;
}
