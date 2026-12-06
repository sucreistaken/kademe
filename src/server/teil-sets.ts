import { and, eq, inArray, or, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import type { Executor } from "@/db/executor";
import { items, stimuli, teilSets } from "@/db/schema";
import { teilUnits } from "@/lib/exam/teil/format";
import { arePartners, firstTaskNumber, promisedTasksPerText, promiseShortfall, type PromiseShortfall, type PromiseShortfallRow } from "@/lib/exam/teil/partner";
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

type ServabilitySet = { level: string; part: string; format: string; source: TeilSetSource; status: string };
type ServabilityItem = { status: string; key?: ItemKey | null };
type ServabilityStimulus = { audioKey: string | null; speakers: unknown[] | null };

/**
 * Whether the exam may serve a set, as the first failing reason in this order: APPROVED; served by its part
 * (`isServedTeilSet`: its format is a component of the part); at least one item; every item APPROVED (a set is never
 * split); never without sound: every clip of a listening part, and every stimulus with speakers in any part (a spoken
 * source in a speaking set), has its audio. A dialogue's partner lines are no stimuli (step 6, D6): every default
 * and alternative line of a DIALOG key has its `audioKey` (written by `pnpm bank:tts`).
 */
export function teilSetServability(set: ServabilitySet, items: ReadonlyArray<ServabilityItem>, stimuli: ReadonlyArray<ServabilityStimulus>): TeilSetServability {
  if (set.status !== "APPROVED") return "NOT_APPROVED";
  if (!isServedTeilSet(set)) return "FORMAT_NOT_IN_PART";
  return completeness(set, items, stimuli);
}

/** The checks after status and format: items, all APPROVED, every dialogue line and every clip with its audio. */
function completeness(set: Pick<ServabilitySet, "level" | "part">, items: ReadonlyArray<ServabilityItem>, stimuli: ReadonlyArray<ServabilityStimulus>): TeilSetServability {
  if (items.length === 0) return "NO_ITEMS";
  if (items.some((i) => i.status !== "APPROVED")) return "ITEM_NOT_APPROVED";
  if (items.some((i) => !dialogVoiced(i.key))) return "NO_AUDIO";
  const listening = isTeilLevel(set.level) && teilPart(set.level, set.part)?.skill === "H";
  return stimuli.every((s) => !!s.audioKey || (!listening && (s.speakers?.length ?? 0) === 0)) ? "SERVABLE" : "NO_AUDIO";
}

/** A set the exam may serve (`teilSetServability` is SERVABLE), so the screen, the stock rule and the draw agree. */
export function isServableSet(set: ServabilitySet, items: ReadonlyArray<ServabilityItem>, stimuli: ReadonlyArray<ServabilityStimulus>): boolean {
  return teilSetServability(set, items, stimuli) === "SERVABLE";
}

/**
 * Whether a set may ride along as the partner of a drawn set (the unserved half of a split official task,
 * src/lib/exam/teil/partner.ts): APPROVED, of a known part that does not serve its format (FORMAT_NOT_IN_PART), and
 * complete as a servable set is (approved items, every clip with its audio). It is never drawn on its own.
 */
export function isPartnerCandidate(set: ServabilitySet, items: ReadonlyArray<ServabilityItem>, stimuli: ReadonlyArray<ServabilityStimulus>): boolean {
  return (
    teilSetServability(set, items, stimuli) === "FORMAT_NOT_IN_PART" &&
    isTeilLevel(set.level) &&
    teilPart(set.level, set.part) !== undefined &&
    completeness(set, items, stimuli) === "SERVABLE"
  );
}

/** True unless the key is a dialogue's script with a line (default or alternative) that has no audio yet. */
function dialogVoiced(key: ItemKey | null | undefined): boolean {
  if (key?.kind !== "DIALOG") return true;
  return Array.isArray(key.turns) && key.turns.every((t) => !!t?.line?.audioKey && (!t.alt || !!t.alt.line?.audioKey));
}

type SetRow = {
  id: string;
  key: string;
  version: number;
  level: string;
  part: string;
  format: string;
  source: TeilSetSource;
  status: string;
  instruction: string;
  sourceRef: unknown;
};
type ItemRow = { id: string; setId: string | null; stimulusId: string | null; teilOrder: number | null; orderInStimulus: number; status: string; key: ItemKey | null };
type StimulusRow = { id: string; setId: string | null; audioKey: string | null; speakers: unknown[] | null; textHash: string | null };

/** One version per key (the newest): a re-import retires the old version; should two versions of a key both stand, the newest one is the set. */
function newestByKey(rows: readonly SetRow[]): SetRow[] {
  const newest = new Map<string, SetRow>();
  for (const s of rows) if ((newest.get(s.key)?.version ?? -Infinity) < s.version) newest.set(s.key, s);
  return [...newest.values()].sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
}

/**
 * APPROVED sets matching `where`, each with its items and stimuli: the servable ones (`sets`) and the complete sets
 * their part does not serve that may ride along as a partner (`partners`); one version per key (the newest).
 */
async function servableSets(
  orgId: string,
  where: SQL | undefined,
  x: Executor,
): Promise<{ sets: SetRow[]; partners: SetRow[]; items: ItemRow[]; stimuli: StimulusRow[] }> {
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
      instruction: teilSets.instruction,
      sourceRef: teilSets.sourceRef,
    })
    .from(teilSets)
    .where(and(eq(teilSets.orgId, orgId), eq(teilSets.status, "APPROVED"), where));
  if (candidates.length === 0) return { sets: [], partners: [], items: [], stimuli: [] };
  const ids = candidates.map((s) => s.id);
  const itemRows: ItemRow[] = await x
    .select({
      id: items.id,
      setId: items.teilSetId,
      stimulusId: items.stimulusId,
      teilOrder: items.teilOrder,
      orderInStimulus: items.orderInStimulus,
      status: items.status,
      key: items.answerKey,
    })
    .from(items)
    .where(inArray(items.teilSetId, ids));
  const stimulusRows: StimulusRow[] = await x
    .select({
      id: stimuli.id,
      setId: stimuli.teilSetId,
      audioKey: stimuli.audioKey,
      speakers: stimuli.speakers,
      // What the text is, whitespace aside (page-group.ts `sameStimulus`), without carrying every text.
      textHash: sql<string>`md5(btrim(regexp_replace(${stimuli.body}, '\\s+', ' ', 'g')))`,
    })
    .from(stimuli)
    .where(inArray(stimuli.teilSetId, ids));

  const itemsOf = (id: string) => itemRows.filter((i) => i.setId === id);
  const stimuliOf = (id: string) => stimulusRows.filter((t) => t.setId === id);
  const sets = newestByKey(candidates.filter((s) => isServableSet(s, itemsOf(s.id), stimuliOf(s.id))));
  const partners = newestByKey(candidates.filter((s) => isPartnerCandidate(s, itemsOf(s.id), stimuliOf(s.id))));
  const kept = new Set([...sets, ...partners].map((s) => s.id));
  return {
    sets,
    partners,
    items: itemRows.filter((i) => i.setId !== null && kept.has(i.setId)),
    stimuli: stimulusRows.filter((t) => t.setId !== null && kept.has(t.setId)),
  };
}

const drawable = (s: SetRow): DrawableSet => ({ id: s.id, key: s.key, level: s.level as TeilLevel, part: s.part, format: s.format as TeilFormat, source: s.source });

/**
 * Per set that promises more tasks per text than it may hold and has no partner (`promiseShortfall`): how far short it
 * falls. Reads the items of those sets only (their units per text), so a module without such a set costs no query.
 */
async function shortfalls(sets: readonly SetRow[], partners: readonly SetRow[], x: Executor): Promise<Map<string, PromiseShortfall>> {
  const out = new Map<string, PromiseShortfall>();
  const suspects = sets.filter((s) => (promisedTasksPerText(s.instruction ?? "") ?? 0) >= 2 && !partners.some((p) => arePartners(s, p)));
  if (suspects.length === 0) return out;
  const rows = await x
    .select({ setId: items.teilSetId, stimulusId: items.stimulusId, type: items.type, content: items.content, key: items.answerKey })
    .from(items)
    .where(inArray(items.teilSetId, suspects.map((s) => s.id)));
  for (const s of suspects) {
    const perText = new Map<string, number>();
    for (const r of rows) if (r.setId === s.id && r.stimulusId) perText.set(r.stimulusId, (perText.get(r.stimulusId) ?? 0) + teilUnits(r));
    const short = promiseShortfall(s.instruction, [...perText.values()], false);
    if (short) out.set(s.id, short);
  }
  return out;
}

/**
 * The servable sets of the given parts (frozen parts carry their level, so any mix of levels works), the partners that
 * may ride along with them (partner.ts) and both their items as plan rows: sets by key, rows by set (in that order),
 * then `teil_order` (null last), order in stimulus and id. A set that falls short of its instruction and has no
 * partner (`promiseShortfall`) is marked `lastResort`. The rows of a set in a pair carry what their text or recording
 * is (`stimulusKey`) and the first task number the source prints for their set (`firstTask`), so the plan puts the two
 * halves' questions on one clip together, in the book's order.
 */
export async function loadServableSets(
  orgId: string,
  parts: ReadonlyArray<{ level: TeilLevel; id: string }>,
  x: Executor = db,
): Promise<{ sets: DrawableSet[]; partners: DrawableSet[]; rows: TeilPlanRow[] }> {
  if (parts.length === 0) return { sets: [], partners: [], rows: [] };
  const where = or(...parts.map((p) => and(eq(teilSets.level, p.level), eq(teilSets.part, p.id))));
  const loaded = await servableSets(orgId, where, x);
  const { sets, partners } = loaded;
  /** The sets in a pair, with the first task number their source prints (null when it names none). */
  const paired = new Map<string, number | null>();
  for (const s of sets) {
    for (const p of partners) {
      if (!arePartners(s, p)) continue;
      paired.set(s.id, firstTaskNumber(s.sourceRef));
      paired.set(p.id, firstTaskNumber(p.sourceRef));
    }
  }
  const textOf = new Map(loaded.stimuli.map((t) => [t.id, `${t.audioKey ?? ""}|${t.textHash ?? ""}`]));
  const setIndex = new Map([...sets, ...partners].map((s, i) => [s.id, i]));
  const rows: TeilPlanRow[] = loaded.items
    .map((i) => {
      const row: TeilPlanRow = { id: i.id, setId: i.setId!, teilOrder: i.teilOrder, orderInStimulus: i.orderInStimulus };
      if (!paired.has(i.setId!)) return row;
      const stimulusKey = i.stimulusId ? textOf.get(i.stimulusId) : undefined;
      const firstTask = paired.get(i.setId!) ?? null;
      return { ...row, ...(stimulusKey !== undefined ? { stimulusKey } : {}), ...(firstTask !== null ? { firstTask } : {}) };
    })
    .sort(
      (a, b) =>
        setIndex.get(a.setId)! - setIndex.get(b.setId)! ||
        (a.teilOrder ?? Number.MAX_SAFE_INTEGER) - (b.teilOrder ?? Number.MAX_SAFE_INTEGER) ||
        a.orderInStimulus - b.orderInStimulus ||
        (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
    );
  const short = await shortfalls(sets, partners, x);
  return {
    sets: sets.map((s) => (short.has(s.id) ? { ...drawable(s), lastResort: true } : drawable(s))),
    partners: partners.map(drawable),
    rows,
  };
}

/**
 * For `pnpm teil:audit`: every servable set of the organisation that falls short of its instruction and has no partner
 * (drawn last), and every split official task the draw serves whole (a servable set with its partner).
 */
export async function teilPromiseAudit(
  orgId: string,
  x: Executor = db,
): Promise<{ shortfalls: PromiseShortfallRow[]; pairs: Array<{ level: string; part: string; key: string; partner: string }> }> {
  const { sets, partners } = await servableSets(orgId, undefined, x);
  const short = await shortfalls(sets, partners, x);
  return {
    shortfalls: sets.flatMap((s) => {
      const f = short.get(s.id);
      return f ? [{ level: s.level, part: s.part, format: s.format, key: s.key, source: s.source, ...f }] : [];
    }),
    pairs: sets.flatMap((s) => partners.filter((p) => arePartners(s, p)).map((p) => ({ level: s.level, part: s.part, key: s.key, partner: p.key }))),
  };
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
