import type { TeilFrozenPart } from "./config";
import { dialogShape } from "./dialog";
import { partnersOf } from "./partner";
import type { DrawableSet, TeilFormat, TeilLevel, TeilPlanRow } from "./types";

/*
 * The draw of a Teil module at section start (plan 2026-12-04, P1.1, decision D5). Pure: the caller loads the servable
 * sets (`loadServableSets`), what the student was served before (`teilSetsSeenBy`) and seeds the rng.
 */

/**
 * One component of one part: the set drawn for it, or null when no servable set exists (the part is reported missing).
 * `partners`: the unserved other halves of the drawn set's official task (partner.ts), served right after it in the
 * same part; absent when it has none.
 */
export type TeilDraw = { part: string; level: TeilLevel; format: TeilFormat; setId: string | null; reused: boolean; partners?: string[] };

const byKey = (a: DrawableSet, b: DrawableSet): number => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0);

/**
 * Per non-deferred part, per component in component order, one set of that level, part and format. A set the student
 * has not met is drawn at random; when every candidate was met, the one served longest ago (tie: key order) is served
 * again (`reused`). Identity is the set's key, so a new version of a seen set counts as seen. No set is drawn twice in
 * one exam, and no preference is given to a source. A follow-up dialogue part (`dialogShape(...).followUpOf`, D11) is
 * drawn only when the part it asks about drew a set earlier in the same call; otherwise it draws no set (reported
 * missing).
 *
 * A set marked `lastResort` (its instruction promises more tasks per text than it holds) is a candidate only when no
 * other set of the component is left, seen or not. A drawn set takes its `partners` along (`partnersOf`: the halves
 * of its official task whose format the part does not serve), each at most once per exam; a partner is never drawn on
 * its own.
 */
export function drawTeilSets(input: {
  parts: readonly TeilFrozenPart[];
  sets: readonly DrawableSet[];
  /** The unserved halves of split official tasks (partner.ts); none when absent. */
  partners?: readonly DrawableSet[];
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
      const all = input.sets
        .filter((s) => s.level === part.level && s.part === part.id && s.format === component.format && !taken.has(s.id))
        .sort(byKey);
      const preferred = all.filter((s) => !s.lastResort);
      const candidates = preferred.length > 0 ? preferred : all;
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
      const riders = chosen
        ? partnersOf(
            chosen,
            (input.partners ?? []).filter((p) => !taken.has(p.id)),
            part.components.map((c) => c.format),
          )
        : [];
      if (chosen) taken.add(chosen.id);
      for (const p of riders) taken.add(p.id);
      draws.push({ part: part.id, level: part.level, format: component.format, setId: chosen?.id ?? null, reused, ...(riders.length ? { partners: riders.map((p) => p.id) } : {}) });
    }
  }
  return draws;
}

const NULL_LAST = Number.MAX_SAFE_INTEGER;

const rowsOf = (rows: readonly TeilPlanRow[], setId: string): TeilPlanRow[] =>
  rows
    .filter((r) => r.setId === setId)
    .sort(
      (a, b) =>
        (a.teilOrder ?? NULL_LAST) - (b.teilOrder ?? NULL_LAST) ||
        a.orderInStimulus - b.orderInStimulus ||
        (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
    );

/**
 * The drawn set's rows with its partners' rows worked in, clip by clip (`stimulusKey`), so text 1's two questions come
 * one after the other as the official task numbers them: a partner's question goes before the other half's questions
 * on its clip when the book asks it first (`firstTask`: "Aufgaben 1, 3, 5" before "Aufgaben 2, 4, 6"), else after the
 * last question already placed on the clip. A partner question on no shared text goes to the end, in order.
 */
function withPartners(own: readonly TeilPlanRow[], partners: ReadonlyArray<readonly TeilPlanRow[]>): TeilPlanRow[] {
  const out = [...own];
  for (const rows of partners) {
    for (const r of rows) {
      const same = r.stimulusKey === undefined ? [] : out.flatMap((o, i) => (o.stimulusKey === r.stimulusKey ? [i] : []));
      if (same.length === 0) {
        out.push(r);
        continue;
      }
      const other = same.find((i) => out[i].setId !== r.setId);
      const before = other === undefined ? undefined : out[other].firstTask;
      if (other !== undefined && r.firstTask !== undefined && before !== undefined && r.firstTask < before) out.splice(other, 0, r);
      else out.splice(same[same.length - 1] + 1, 0, r);
    }
  }
  return out;
}

/**
 * The section plan: the drawn sets' items, sets in draw order (template part order, then component order), items in a
 * set by `teil_order` (null last), then order in stimulus, then id; a drawn set's partners' items with its own, each
 * beside the drawn set's question on the same text or recording, in the book's order (`withPartners`). A draw without
 * a set adds nothing.
 */
export function teilItemPlan(draws: readonly TeilDraw[], rows: readonly TeilPlanRow[]): string[] {
  const plan: string[] = [];
  for (const draw of draws) {
    if (!draw.setId) continue;
    const own = rowsOf(rows, draw.setId);
    for (const r of withPartners(own, (draw.partners ?? []).map((id) => rowsOf(rows, id)))) plan.push(r.id);
  }
  return plan;
}
