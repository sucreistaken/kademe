import { and, eq, inArray, or, type SQL } from "drizzle-orm";
import { db } from "@/db";
import type { Executor } from "@/db/executor";
import { items, stimuli, teilSets } from "@/db/schema";
import { isServedTeilSet } from "@/lib/exam/teil/served";
import type { TeilSetSource } from "@/lib/exam/teil/sources";
import { isTeilLevel, teilPart } from "@/lib/exam/teil/template";
import type { DrawableSet, TeilFormat, TeilLevel, TeilPlanRow, TeilStockCount } from "@/lib/exam/teil/types";
import type { ItemKey } from "@/lib/exam/types";

/*
 * Which Teil sets an exam may draw (plan 2026-12-04, F7), read from the database. The draw (P1) and the stock rule of
 * the invite wizard (P6) both go through `isServableSet`, so a set the wizard counts is a set the exam can serve.
 */

/** Why a set is or is not served, one named reason (the review list shows it; the draw and the stock rule use it). */
export type TeilSetServability = "SERVABLE" | "NOT_APPROVED" | "FORMAT_NOT_IN_PART" | "NO_ITEMS" | "ITEM_NOT_APPROVED" | "NO_AUDIO";

/**
 * Whether the exam may serve a set, as the first failing reason in this order: APPROVED; served by its part
 * (`isServedTeilSet`: its format is a component of the part); at least one item; every item APPROVED (a set is never
 * split); never without sound: every clip of a listening part, and every stimulus with speakers in any part (a spoken
 * source in a speaking set), has its audio. A dialogue's partner lines are no stimuli (step 6, D6): every default
 * and alternative line of a DIALOG key has its `audioKey` (written by `pnpm bank:tts`).
 */
export function teilSetServability(
  set: { level: string; part: string; format: string; source: TeilSetSource; status: string },
  items: ReadonlyArray<{ status: string; key?: ItemKey | null }>,
  stimuli: ReadonlyArray<{ audioKey: string | null; speakers: unknown[] | null }>,
): TeilSetServability {
  if (set.status !== "APPROVED") return "NOT_APPROVED";
  if (!isServedTeilSet(set)) return "FORMAT_NOT_IN_PART";
  if (items.length === 0) return "NO_ITEMS";
  if (items.some((i) => i.status !== "APPROVED")) return "ITEM_NOT_APPROVED";
  if (items.some((i) => !dialogVoiced(i.key))) return "NO_AUDIO";
  const listening = isTeilLevel(set.level) && teilPart(set.level, set.part)?.skill === "H";
  return stimuli.every((s) => !!s.audioKey || (!listening && (s.speakers?.length ?? 0) === 0)) ? "SERVABLE" : "NO_AUDIO";
}

/** A set the exam may serve (`teilSetServability` is SERVABLE), so the screen, the stock rule and the draw agree. */
export function isServableSet(
  set: { level: string; part: string; format: string; source: TeilSetSource; status: string },
  items: ReadonlyArray<{ status: string; key?: ItemKey | null }>,
  stimuli: ReadonlyArray<{ audioKey: string | null; speakers: unknown[] | null }>,
): boolean {
  return teilSetServability(set, items, stimuli) === "SERVABLE";
}

/** True unless the key is a dialogue's script with a line (default or alternative) that has no audio yet. */
function dialogVoiced(key: ItemKey | null | undefined): boolean {
  if (key?.kind !== "DIALOG") return true;
  return Array.isArray(key.turns) && key.turns.every((t) => !!t?.line?.audioKey && (!t.alt || !!t.alt.line?.audioKey));
}

type SetRow = { id: string; key: string; version: number; level: string; part: string; format: string; source: TeilSetSource; status: string };
type ItemRow = { id: string; setId: string | null; teilOrder: number | null; orderInStimulus: number; status: string; key: ItemKey | null };

/** APPROVED sets matching `where`, each with its items, kept only when servable; one version per key (the newest). */
async function servableSets(orgId: string, where: SQL | undefined, x: Executor): Promise<{ sets: SetRow[]; items: ItemRow[] }> {
  const candidates: SetRow[] = await x
    .select({
      id: teilSets.id,
      key: teilSets.key,
      version: teilSets.version,
      level: teilSets.level,
      part: teilSets.part,
      format: teilSets.format,
      source: teilSets.source,
      status: teilSets.status,
    })
    .from(teilSets)
    .where(and(eq(teilSets.orgId, orgId), eq(teilSets.status, "APPROVED"), where));
  if (candidates.length === 0) return { sets: [], items: [] };
  const ids = candidates.map((s) => s.id);
  const itemRows: ItemRow[] = await x
    .select({ id: items.id, setId: items.teilSetId, teilOrder: items.teilOrder, orderInStimulus: items.orderInStimulus, status: items.status, key: items.answerKey })
    .from(items)
    .where(inArray(items.teilSetId, ids));
  const stimulusRows: Array<{ setId: string | null; audioKey: string | null; speakers: unknown[] | null }> = await x
    .select({ setId: stimuli.teilSetId, audioKey: stimuli.audioKey, speakers: stimuli.speakers })
    .from(stimuli)
    .where(inArray(stimuli.teilSetId, ids));

  const servable = candidates.filter((s) =>
    isServableSet(
      s,
      itemRows.filter((i) => i.setId === s.id),
      stimulusRows.filter((t) => t.setId === s.id),
    ),
  );
  // A re-import retires the old version; should two versions of a key both stand, the newest one is the set.
  const newest = new Map<string, SetRow>();
  for (const s of servable) if ((newest.get(s.key)?.version ?? -Infinity) < s.version) newest.set(s.key, s);
  const sets = [...newest.values()].sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  const kept = new Set(sets.map((s) => s.id));
  return { sets, items: itemRows.filter((i) => i.setId !== null && kept.has(i.setId)) };
}

const drawable = (s: SetRow): DrawableSet => ({ id: s.id, key: s.key, level: s.level as TeilLevel, part: s.part, format: s.format as TeilFormat, source: s.source });

/**
 * The servable sets of the given parts (frozen parts carry their level, so any mix of levels works) and their items
 * as plan rows: sets by key, rows by set (in that order), then `teil_order` (null last), order in stimulus and id.
 */
export async function loadServableSets(
  orgId: string,
  parts: ReadonlyArray<{ level: TeilLevel; id: string }>,
  x: Executor = db,
): Promise<{ sets: DrawableSet[]; rows: TeilPlanRow[] }> {
  if (parts.length === 0) return { sets: [], rows: [] };
  const where = or(...parts.map((p) => and(eq(teilSets.level, p.level), eq(teilSets.part, p.id))));
  const { sets, items: itemRows } = await servableSets(orgId, where, x);
  const setIndex = new Map(sets.map((s, i) => [s.id, i]));
  const rows: TeilPlanRow[] = itemRows
    .map((i) => ({ id: i.id, setId: i.setId!, teilOrder: i.teilOrder, orderInStimulus: i.orderInStimulus }))
    .sort(
      (a, b) =>
        setIndex.get(a.setId)! - setIndex.get(b.setId)! ||
        (a.teilOrder ?? Number.MAX_SAFE_INTEGER) - (b.teilOrder ?? Number.MAX_SAFE_INTEGER) ||
        a.orderInStimulus - b.orderInStimulus ||
        (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
    );
  return { sets: sets.map(drawable), rows };
}

/** Servable sets per level, part and format with their sources, for the stock rule (P6). Sorted by level, part, format. */
export async function teilStockCounts(orgId: string, x: Executor = db): Promise<TeilStockCount[]> {
  const { sets } = await servableSets(orgId, undefined, x);
  const counts = new Map<string, TeilStockCount>();
  for (const s of sets) {
    if (!isTeilLevel(s.level)) continue;
    const id = `${s.level}|${s.part}|${s.format}`;
    const row = counts.get(id) ?? { level: s.level, part: s.part, format: s.format as TeilFormat, sets: 0, bySource: {} };
    row.sets += 1;
    row.bySource[s.source] = (row.bySource[s.source] ?? 0) + 1;
    counts.set(id, row);
  }
  const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
  return [...counts.values()].sort((a, b) => cmp(a.level, b.level) || cmp(a.part, b.part) || cmp(a.format, b.format));
}
