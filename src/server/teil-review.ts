import { and, asc, count, countDistinct, desc, eq, inArray, isNotNull, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "@/db";
import type { Executor } from "@/db/executor";
import { itemResponses, items, responseGradings, sectionRuns, stimuli, teilSets, users } from "@/db/schema";
import { buildSnapshot } from "@/lib/exam-flow";
import { imageRefsOf } from "@/lib/exam/image-refs";
import { freezeTeil } from "@/lib/exam/teil/config";
import { objectiveShare, productiveShare, teilCoverage, type TeilPartCoverage } from "@/lib/exam/teil/coverage";
import { teilUnits } from "@/lib/exam/teil/format";
import { isTeilProductiveScoring, resolveTeilTask, type TeilGradingView } from "@/lib/exam/teil/rubric";
import type { TeilSetSource } from "@/lib/exam/teil/sources";
import { isTeilLevel, teilPart } from "@/lib/exam/teil/template";
import type { TeilFormat, TeilLevel, TeilPart } from "@/lib/exam/teil/types";
import type { ImageRef, ItemContent, ItemKey, ItemSnapshot, ItemType } from "@/lib/exam/types";
import { getStorage } from "@/lib/storage";
import { teilSetServability, type TeilSetServability } from "./teil-sets";

/*
 * Reads of the bank's Teil view (plan 2026-12-04-teil-review-list, A5): coverage per part, the review list of sets,
 * their usage and one set's preview. Every query is filtered on `teil_sets.org_id` (joined where the table read is
 * another), so nothing here goes through the bank folder's `bankItem` rule, which keeps non-SCHOOL Teil items out of
 * the bank screen.
 */

export type TeilSetUsage = {
  /** Submitted section runs that served at least one item of the set version, any exam and engine. */
  sittings: number;
  lastServedAt: Date | null;
  /** Objective sets: units right over units served. Null for a writing or speaking set. */
  objective: { share: number | null; units: number } | null;
  /** Writing and speaking sets: decided gradings and their mean points share. Null for an objective set. */
  productive: { graded: number; share: number | null } | null;
};

export type TeilReviewRow = {
  id: string;
  key: string;
  version: number;
  level: TeilLevel;
  part: string;
  format: TeilFormat;
  source: TeilSetSource;
  provider: string | null;
  title: string;
  status: string;
  servability: TeilSetServability;
  verdict: "FINE" | "RETIRED" | null;
  note: string | null;
  reviewedAt: Date | null;
  reviewer: string | null;
  createdAt: Date;
  usage: TeilSetUsage;
};

/** OPEN: APPROVED and not reviewed; FINE / RETIRED: the teacher's verdict; ALL: every newest version. */
export type TeilReviewFilter = { level?: TeilLevel; part?: string; source?: TeilSetSource; review: "OPEN" | "FINE" | "RETIRED" | "ALL" };

/** The most rows the list shows. */
export const TEIL_REVIEW_LIMIT = 200;

type SetBase = {
  id: string;
  key: string;
  version: number;
  level: string;
  part: string;
  format: string;
  source: TeilSetSource;
  status: string;
  verdict: "FINE" | "RETIRED" | null;
};

const setColumns = {
  id: teilSets.id,
  key: teilSets.key,
  version: teilSets.version,
  level: teilSets.level,
  part: teilSets.part,
  format: teilSets.format,
  source: teilSets.source,
  status: teilSets.status,
  verdict: teilSets.reviewVerdict,
};

const rowColumns = {
  ...setColumns,
  provider: teilSets.provider,
  title: teilSets.title,
  note: teilSets.reviewNote,
  reviewedAt: teilSets.reviewedAt,
  reviewer: users.name,
  createdAt: teilSets.createdAt,
};

const ofOrg = (orgId: string) => eq(teilSets.orgId, orgId);
const group = <T extends { setId: string | null }>(rows: readonly T[]): Map<string, T[]> => {
  const out = new Map<string, T[]>();
  for (const r of rows) if (r.setId) out.set(r.setId, [...(out.get(r.setId) ?? []), r]);
  return out;
};

/**
 * Each set's servability (`teilSetServability`), from its items' statuses and scripts (a dialogue's partner lines need
 * their audio) and its stimuli's audio. `where` narrows
 * the sets (undefined: every set of the org).
 */
async function servabilities(orgId: string, sets: readonly SetBase[], where: SQL | undefined, x: Executor): Promise<Map<string, TeilSetServability>> {
  const itemRows = await x
    .select({ setId: items.teilSetId, status: items.status, key: items.answerKey })
    .from(items)
    .innerJoin(teilSets, eq(teilSets.id, items.teilSetId))
    .where(and(ofOrg(orgId), where));
  const stimulusRows = await x
    .select({ setId: stimuli.teilSetId, audioKey: stimuli.audioKey, speakers: stimuli.speakers })
    .from(stimuli)
    .innerJoin(teilSets, eq(teilSets.id, stimuli.teilSetId))
    .where(and(ofOrg(orgId), where));
  const itemsOf = group(itemRows);
  const stimuliOf = group(stimulusRows);
  return new Map(sets.map((s) => [s.id, teilSetServability(s, itemsOf.get(s.id) ?? [], stimuliOf.get(s.id) ?? [])]));
}

/** Submitted runs only: a section still open has not served the set in a sitting yet. */
const submitted = isNotNull(sectionRuns.submittedAt);

/** Coverage of every template part for the org (R6), from the newest version of each key. */
export async function teilCoverageOf(orgId: string, x: Executor = db): Promise<TeilPartCoverage[]> {
  const sets: SetBase[] = await x.select(setColumns).from(teilSets).where(ofOrg(orgId));
  if (sets.length === 0) return teilCoverage([]);
  const servable = await servabilities(orgId, sets, undefined, x);
  const sittingRows = await x
    .select({ setId: items.teilSetId, sittings: countDistinct(itemResponses.sectionRunId) })
    .from(itemResponses)
    .innerJoin(items, eq(items.id, itemResponses.itemId))
    .innerJoin(teilSets, eq(teilSets.id, items.teilSetId))
    .innerJoin(sectionRuns, eq(sectionRuns.id, itemResponses.sectionRunId))
    .where(and(ofOrg(orgId), submitted))
    .groupBy(items.teilSetId);
  const sittings = new Map(sittingRows.map((r) => [r.setId, Number(r.sittings)]));
  return teilCoverage(sets.map((s) => ({ ...s, servability: servable.get(s.id)!, sittings: sittings.get(s.id) ?? 0 })));
}

const isObjectivePart = (level: string, part: string) => {
  const p = isTeilLevel(level) ? teilPart(level, part) : undefined;
  return !p || !isTeilProductiveScoring(p.scoring);
};

/**
 * Usage of the given set versions (R7), over submitted runs only: sittings, last serve, and the score (objective:
 * units right over units served; writing and speaking: decided gradings). Sets nobody sat get zero usage.
 */
export async function teilSetUsageOf(orgId: string, setIds: readonly string[], x: Executor = db): Promise<Map<string, TeilSetUsage>> {
  const out = new Map<string, TeilSetUsage>();
  if (setIds.length === 0) return out;
  const ids = [...setIds];
  const itemRows: Array<{ id: string; setId: string | null; level: string; part: string; type: ItemType; content: ItemContent; key: ItemKey }> = await x
    .select({ id: items.id, setId: items.teilSetId, level: teilSets.level, part: teilSets.part, type: items.type, content: items.content, key: items.answerKey })
    .from(items)
    .innerJoin(teilSets, eq(teilSets.id, items.teilSetId))
    .where(and(ofOrg(orgId), inArray(items.teilSetId, ids)));
  const responseRows = await x
    .select({
      setId: items.teilSetId,
      itemId: itemResponses.itemId,
      runId: itemResponses.sectionRunId,
      servedAt: itemResponses.servedAt,
      score: itemResponses.score,
      notReached: itemResponses.notReached,
      grading: {
        status: responseGradings.status,
        teilProposal: responseGradings.teilProposal,
        teilBands: responseGradings.teilBands,
      },
      // Read from the snapshot only for a graded answer: a Teil exam's grading decides bands, the old engine's a level.
      teil: sql<boolean | null>`case when ${responseGradings.id} is not null then (${itemResponses.itemSnapshot} -> 'teil') is not null end`,
    })
    .from(itemResponses)
    .innerJoin(items, eq(items.id, itemResponses.itemId))
    .innerJoin(teilSets, eq(teilSets.id, items.teilSetId))
    .innerJoin(sectionRuns, eq(sectionRuns.id, itemResponses.sectionRunId))
    .leftJoin(responseGradings, eq(responseGradings.itemResponseId, itemResponses.id))
    .where(and(ofOrg(orgId), inArray(items.teilSetId, ids), submitted));

  const itemById = new Map(itemRows.map((i) => [i.id, i]));
  const setOf = new Map<string, { level: string; part: string }>();
  for (const i of itemRows) if (i.setId && !setOf.has(i.setId)) setOf.set(i.setId, { level: i.level, part: i.part });
  const responsesOf = group(responseRows);
  for (const id of ids) {
    const rows = responsesOf.get(id) ?? [];
    const set = setOf.get(id);
    const objective = !set || isObjectivePart(set.level, set.part);
    const part = set && isTeilLevel(set.level) ? teilPart(set.level, set.part) : undefined;
    const served = rows.reduce<Date | null>((latest, r) => (!latest || r.servedAt > latest ? r.servedAt : latest), null);
    out.set(id, {
      sittings: new Set(rows.map((r) => r.runId)).size,
      lastServedAt: served,
      objective: objective
        ? objectiveShare(rows.map((r) => {
            const item = itemById.get(r.itemId);
            return { units: item ? teilUnits(item) : 1, score: r.score, notReached: r.notReached };
          }))
        : null,
      productive: !objective && part
        ? productiveShare(
            part,
            rows.map((r) => {
              if (!r.grading?.status) return null;
              const g = r.grading as TeilGradingView;
              if (!r.teil) return g.status === "CONFIRMED" || g.status === "OVERRIDDEN" ? {} : null;
              if (!isTeilProductiveScoring(part.scoring)) return null;
              const task = resolveTeilTask(part.scoring, g);
              return task.decided ? task.bands : null;
            }),
          )
        : null,
    });
  }
  return out;
}

/** The row is the newest version of its key (no version above it in the org). */
const newestOfKey = (): SQL =>
  sql`not exists (select 1 from "teil_sets" "newer_version" where "newer_version"."org_id" = ${teilSets.orgId} and "newer_version"."key" = ${teilSets.key} and "newer_version"."version" > ${teilSets.version})`;

const reviewWhere = (review: TeilReviewFilter["review"]): SQL | undefined =>
  review === "OPEN"
    ? and(eq(teilSets.status, "APPROVED"), sql`${teilSets.reviewVerdict} is null`)
    : review === "FINE"
      ? eq(teilSets.reviewVerdict, "FINE")
      : review === "RETIRED"
        ? eq(teilSets.reviewVerdict, "RETIRED")
        : undefined;

type RowBase = SetBase & { provider: string | null; title: string; note: string | null; reviewedAt: Date | null; reviewer: string | null; createdAt: Date };

async function toRows(orgId: string, base: readonly RowBase[], x: Executor): Promise<TeilReviewRow[]> {
  if (base.length === 0) return [];
  const ids = base.map((s) => s.id);
  const servable = await servabilities(orgId, base, inArray(teilSets.id, ids), x);
  const usage = await teilSetUsageOf(orgId, ids, x);
  return base.map((s) => ({
    id: s.id,
    key: s.key,
    version: s.version,
    level: s.level as TeilLevel,
    part: s.part,
    format: s.format as TeilFormat,
    source: s.source,
    provider: s.provider,
    title: s.title,
    status: s.status,
    servability: servable.get(s.id)!,
    verdict: s.verdict,
    note: s.note,
    reviewedAt: s.reviewedAt,
    reviewer: s.reviewer,
    createdAt: s.createdAt,
    usage: usage.get(s.id)!,
  }));
}

/** The review list (R9): the newest version of each key matching `filter`, newest first, at most 200 rows. */
export async function listTeilSets(orgId: string, filter: TeilReviewFilter, x: Executor = db): Promise<TeilReviewRow[]> {
  const base: RowBase[] = await x
    .select(rowColumns)
    .from(teilSets)
    .leftJoin(users, eq(users.id, teilSets.reviewedBy))
    .where(
      and(
        ofOrg(orgId),
        newestOfKey(),
        filter.level ? eq(teilSets.level, filter.level) : undefined,
        filter.part ? eq(teilSets.part, filter.part) : undefined,
        filter.source ? eq(teilSets.source, filter.source) : undefined,
        reviewWhere(filter.review),
      ),
    )
    .orderBy(desc(teilSets.createdAt), asc(teilSets.key))
    .limit(TEIL_REVIEW_LIMIT);
  return toRows(orgId, base, x);
}

/** How many sets wait for the teacher's review (AI, APPROVED, not reviewed), for the bank's switch. */
export async function openTeilReviewCount(orgId: string, x: Executor = db): Promise<number> {
  const [row] = await x
    .select({ n: count() })
    .from(teilSets)
    .where(and(ofOrg(orgId), eq(teilSets.source, "AI"), reviewWhere("OPEN"), newestOfKey()));
  return Number(row?.n ?? 0);
}

/** `editedAt`: the version was written in the panel (set editor, spec 2026-12-10); `contentHash`: same hash, same content. */
export type TeilSetVersion = { id: string; version: number; status: string; verdict: "FINE" | "RETIRED" | null; editedAt: Date | null; contentHash: string };

export type TeilSetPreview = {
  row: TeilReviewRow;
  part: TeilPart;
  instruction: string;
  licenseNote: string;
  sourceRef: { file: string; exam: string; part: string; pages?: string } | null;
  blind: { agreed: boolean; solver: string; notes?: string } | null;
  /** Who wrote this version in the panel and when (set editor); null for an import or the audit. */
  edited: { by: string | null; at: Date } | null;
  /** Every version of the key, newest first. */
  versions: TeilSetVersion[];
  /** What the engine would serve, in set order (`teil_order`, then order in the stimulus). */
  snapshots: ItemSnapshot[];
  /**
   * Signed media by stimulus id (its recording and pictures) and by item id (the pictures of its content, and a
   * dialogue's partner lines by audio key).
   */
  media: Record<string, { audioUrl: string | null; imageUrls: Record<string, string>; lineUrls?: Record<string, string> }>;
};

/** Signed URLs live this long on the preview page. */
const MEDIA_SECONDS = 3600;

/** The panel user who wrote a version in the set editor, beside the reviewer (`users`). */
const editors = alias(users, "editors");

/** One set as the candidate meets it, with what the teacher needs beside it (R8). Null for another org's set. */
export async function loadTeilSetPreview(orgId: string, setId: string, x: Executor = db): Promise<TeilSetPreview | null> {
  const [found] = await x
    .select({
      ...rowColumns,
      instruction: teilSets.instruction,
      licenseNote: teilSets.licenseNote,
      sourceRef: teilSets.sourceRef,
      blind: teilSets.blind,
      editedAt: teilSets.editedAt,
      editor: editors.name,
    })
    .from(teilSets)
    .leftJoin(users, eq(users.id, teilSets.reviewedBy))
    .leftJoin(editors, eq(editors.id, teilSets.editedBy))
    .where(and(ofOrg(orgId), eq(teilSets.id, setId)));
  if (!found) return null;
  const part = isTeilLevel(found.level) ? teilPart(found.level, found.part) : undefined;
  if (!part) return null;
  const versions: TeilSetVersion[] = await x
    .select({ id: teilSets.id, version: teilSets.version, status: teilSets.status, verdict: teilSets.reviewVerdict, editedAt: teilSets.editedAt, contentHash: teilSets.contentHash })
    .from(teilSets)
    .where(and(ofOrg(orgId), eq(teilSets.key, found.key)))
    .orderBy(desc(teilSets.version));
  const itemRows = await x
    .select({ id: items.id })
    .from(items)
    .innerJoin(teilSets, eq(teilSets.id, items.teilSetId))
    .where(and(ofOrg(orgId), eq(items.teilSetId, setId)))
    .orderBy(sql`${items.teilOrder} asc nulls last`, asc(items.orderInStimulus), asc(items.id));
  const [row] = await toRows(orgId, [found], x);
  const teil = freezeTeil("VERIFICATION", part.level, [part.skill]);
  const snapshots: ItemSnapshot[] = [];
  for (const i of itemRows) snapshots.push(await buildSnapshot(i.id, x, teil));

  const storage = getStorage();
  const signed = new Map<string, string>();
  const sign = async (key: string) => {
    if (!signed.has(key)) signed.set(key, await storage.getSignedUrl(key, MEDIA_SECONDS));
    return signed.get(key)!;
  };
  const urls = async (refs: readonly ImageRef[]) => {
    const out: Record<string, string> = {};
    for (const ref of refs) out[ref.storageKey] = await sign(ref.storageKey);
    return out;
  };
  const media: TeilSetPreview["media"] = {};
  for (const s of snapshots) {
    if (s.stimulus && !media[s.stimulus.id]) {
      media[s.stimulus.id] = { audioUrl: s.stimulus.audioKey ? await sign(s.stimulus.audioKey) : null, imageUrls: await urls(s.stimulus.images ?? []) };
    }
    const refs = imageRefsOf(s.content);
    if (refs.length) media[s.id] = { audioUrl: null, imageUrls: await urls(refs) };
    // A dialogue's partner lines, default and alternative, so the teacher hears what a candidate may hear.
    const lineKeys = s.key?.kind === "DIALOG" ? s.key.turns.flatMap((t) => [t.line.audioKey, t.alt?.line.audioKey]).filter((k): k is string => !!k) : [];
    if (lineKeys.length) {
      const lineUrls: Record<string, string> = {};
      for (const key of lineKeys) lineUrls[key] = await sign(key);
      media[s.id] = { ...(media[s.id] ?? { audioUrl: null, imageUrls: {} }), lineUrls };
    }
  }
  return {
    row,
    part,
    instruction: found.instruction,
    licenseNote: found.licenseNote,
    sourceRef: found.sourceRef ?? null,
    blind: found.blind ?? null,
    edited: found.editedAt ? { by: found.editor ?? null, at: found.editedAt } : null,
    versions,
    snapshots,
    media,
  };
}
