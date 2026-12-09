import { and, asc, desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import type { Executor } from "@/db/executor";
import { auditLogs, items, stimuli, teilSets, users } from "@/db/schema";
import { checkTeilSet } from "@/lib/exam/teil/check";
import {
  checkableOf,
  editProblems,
  keptProblemCodes,
  mergeDraft,
  unchanged,
  type EditDraft,
  type EditProblem,
  type EditSet,
  type StimulusImage,
} from "@/lib/exam/teil/edit";
import { setContentHash, type TeilSetFile } from "@/lib/exam/teil/set-file";
import { isServedTeilSet } from "@/lib/exam/teil/served";
import { isTeilLevel, teilPart } from "@/lib/exam/teil/template";
import type { ItemRubric } from "@/lib/exam/types";
import { decideTeilFile } from "./teil-import";
import type { ExistingSet } from "./teil-import-plan";
import { pictureTokenValid } from "./teil-picture";

/*
 * The panel's Teil set editor on the server (spec 2026-12-10-teil-set-editor): load a stored version as the editor
 * reads it, save an edit as an import of a changed set (a new version of the same key, the old one retired, no row
 * edited in place), and write an older version again as the newest ("Restore this version"). Every read and write is
 * scoped to the user's organisation.
 */

type SetRow = typeof teilSets.$inferSelect;
type StimulusRow = typeof stimuli.$inferSelect;
type ItemRow = typeof items.$inferSelect;

/** A stored version with its rows in set order, and the version that is the newest of its key. */
export type StoredVersion = {
  set: SetRow;
  stimuli: StimulusRow[];
  items: ItemRow[];
  newest: { id: string; version: number };
  /** Every version of the key, for the import's decision. */
  versions: ExistingSet[];
  editorName: string | null;
};

const ofOrg = (orgId: string) => eq(teilSets.orgId, orgId);

/** The version `setId` of the org with its rows, or null. */
export async function loadStoredVersion(orgId: string, setId: string, x: Executor = db): Promise<StoredVersion | null> {
  const [found] = await x
    .select({ set: teilSets, editorName: users.name })
    .from(teilSets)
    .leftJoin(users, eq(users.id, teilSets.editedBy))
    .where(and(ofOrg(orgId), eq(teilSets.id, setId)));
  if (!found) return null;
  const set = found.set;
  const versions = await x
    .select({ id: teilSets.id, key: teilSets.key, version: teilSets.version, contentHash: teilSets.contentHash, status: teilSets.status, reviewVerdict: teilSets.reviewVerdict, editedAt: teilSets.editedAt })
    .from(teilSets)
    .where(and(ofOrg(orgId), eq(teilSets.key, set.key)))
    .orderBy(desc(teilSets.version));
  const stimulusRows = await x
    .select()
    .from(stimuli)
    .where(and(eq(stimuli.orgId, orgId), eq(stimuli.teilSetId, set.id)))
    .orderBy(sql`${stimuli.teilOrder} asc nulls last`, asc(stimuli.id));
  const itemRows = await x
    .select()
    .from(items)
    .where(and(eq(items.orgId, orgId), eq(items.teilSetId, set.id)))
    .orderBy(sql`${items.teilOrder} asc nulls last`, asc(items.orderInStimulus), asc(items.id));
  const newest = versions[0] ?? { id: set.id, version: set.version };
  return {
    set,
    stimuli: stimulusRows,
    items: itemRows,
    newest: { id: newest.id, version: newest.version },
    versions: versions.map((v) => ({ key: v.key, version: v.version, contentHash: v.contentHash, status: v.status, reviewVerdict: v.reviewVerdict, editedAt: v.editedAt })),
    editorName: found.editorName ?? null,
  };
}

/** A stimulus is a recording (its body the transcript) when it has audio or speakers, or sits in a listening part. */
export function isSpoken(level: string, part: string, s: Pick<StimulusRow, "audioKey" | "speakers">): boolean {
  const listening = isTeilLevel(level) && teilPart(level, part)?.skill === "H";
  return listening || !!s.audioKey || (s.speakers?.length ?? 0) > 0;
}

/** The version as the editor model reads it (src/lib/exam/teil/edit.ts). */
export function editSetOf(v: Pick<StoredVersion, "set" | "stimuli" | "items">): EditSet {
  const { set } = v;
  return {
    id: set.id,
    key: set.key,
    version: set.version,
    level: set.level,
    part: set.part,
    format: set.format,
    source: set.source,
    instruction: set.instruction,
    stimuli: v.stimuli.map((s) => ({
      id: s.id,
      title: s.title,
      body: s.body,
      spoken: isSpoken(set.level, set.part, s),
      images: (s.images ?? []) as StimulusImage[],
      maxPlays: s.maxPlays,
      hasAudio: !!s.audioKey,
      speakers: s.speakers?.length ?? 0,
      audioDurationMs: s.audioDurationMs,
    })),
    items: v.items.map((i) => ({
      id: i.id,
      stimulusId: i.stimulusId,
      type: i.type,
      skillTag: i.skillTag,
      prompt: i.prompt,
      content: i.content,
      key: i.answerKey,
      rubric: (i.rubric ?? null) as ItemRubric | null,
    })),
  };
}

/**
 * The version written as a set file, so the import's own decision (`decideTeilFile`) can judge it: stimulus refs are
 * the stimulus ids, pictures and recordings are named by their storage keys, `answerSource` is "panel", `waive` the
 * problem codes the stored version already had (`keptProblemCodes`, plus FORMAT_NOT_IN_PART of an unserved official
 * set). Its hash is the panel version's content hash.
 */
export function fileOfRows(edit: EditSet, stored: Pick<StoredVersion, "set" | "stimuli" | "items">, waive: string[]): TeilSetFile {
  const { set } = stored;
  return {
    schema: 1,
    key: set.key,
    level: set.level as TeilSetFile["level"],
    part: set.part,
    format: set.format as TeilSetFile["format"],
    source: set.source,
    provider: set.provider,
    sourceRef: set.sourceRef ?? { file: "panel", exam: "panel", part: set.part },
    licenseNote: set.licenseNote,
    title: set.title,
    instruction: edit.instruction,
    stimuli: edit.stimuli.map((s, i) => {
      const row = stored.stimuli[i];
      return {
        ref: s.id,
        title: s.title,
        body: s.body,
        ...(row.topic ? { topic: row.topic } : {}),
        ...(s.images.length ? { images: s.images.map((img) => ({ file: img.storageKey, alt: img.alt, ...(img.card ? { card: img.card } : {}) })) } : {}),
        ...(row.audioKey ? { audio: { file: row.audioKey } } : {}),
        ...(row.speakers?.length ? { speakers: row.speakers } : {}),
        ...(row.maxPlays ? { maxPlays: row.maxPlays as 1 | 2 | 3 } : {}),
      };
    }),
    items: edit.items.map((it, i) => {
      const row = stored.items[i];
      return {
        stimulus: it.stimulusId,
        type: it.type,
        skillTag: it.skillTag,
        prompt: it.prompt,
        content: it.content,
        key: it.key,
        ...(it.rubric ? { rubric: it.rubric } : {}),
        ...(row.points !== 1 ? { points: row.points } : {}),
        ...(row.explanation ? { explanation: row.explanation } : {}),
      };
    }),
    answerSource: "panel",
    ...(set.blind ? { blind: set.blind } : {}),
    ...(waive.length ? { waive: waive as TeilSetFile["waive"] } : {}),
  };
}

/** What the import's decision lets the stored version keep: its item problem codes, and FORMAT_NOT_IN_PART when unserved. */
export function panelWaive(base: EditSet): string[] {
  const unserved = (base.source === "OFFICIAL" || base.source === "PUBLISHER") && checkTeilSet(checkableOf(base)).some((i) => i.code === "FORMAT_NOT_IN_PART");
  return [...keptProblemCodes(base), ...(unserved ? ["FORMAT_NOT_IN_PART"] : [])];
}

const audioSecondsOf = (rows: StimulusRow[]): Record<string, number> =>
  Object.fromEntries(rows.flatMap((s) => (s.audioKey && s.audioDurationMs !== null ? [[s.audioKey, s.audioDurationMs / 1000]] : [])));

export type SaveEditResult =
  | { ok: true; setId: string; version: number }
  | { ok: false; code: "NOT_FOUND" | "NOT_NEWEST" | "DIALOG" | "UNSERVED" | "NO_CHANGE" | "STALE" }
  | { ok: false; code: "REFUSED"; problems: EditProblem[] };

/**
 * Why a version cannot be opened in the editor, or null: only the newest version of a key, never a dialogue, and no
 * school or AI set whose format its part no longer takes (the template refuses it whole: FORMAT_NOT_IN_PART).
 */
export function editRefusal(v: Pick<StoredVersion, "set" | "newest">): "NOT_NEWEST" | "DIALOG" | "UNSERVED" | null {
  if (v.newest.id !== v.set.id) return "NOT_NEWEST";
  if (v.set.format === "DIALOG") return "DIALOG";
  if ((v.set.source === "SCHOOL" || v.set.source === "AI") && !isServedTeilSet(v.set)) return "UNSERVED";
  return null;
}

/**
 * Judges an edit of the stored version, as the import judges a changed file: the editor's own rules (`editProblems`),
 * then `decideTeilFile` on the version written as a set file, with the blind-solve gate off (the owner is the reviewer),
 * a teacher's retirement no obstacle, and a version written in the panel no obstacle either. `pictures` maps the
 * storage key of each picture the owner added to its upload proof.
 */
export function judgeEdit(
  stored: StoredVersion,
  draft: EditDraft,
  pictures: Record<string, string>,
): { ok: true; edited: EditSet; file: TeilSetFile; version: number } | { ok: false; code: "NO_CHANGE" } | { ok: false; code: "REFUSED"; problems: EditProblem[] } {
  const base = editSetOf(stored);
  const merged = mergeDraft(base, draft);
  if (merged.problems.length) return { ok: false, code: "REFUSED", problems: merged.problems };
  const edited = merged.set;
  const storedKeys = new Set(base.stimuli.flatMap((s) => s.images.map((i) => i.storageKey)));
  const vouched = new Set(
    edited.stimuli.flatMap((s) => s.images.filter((i) => !storedKeys.has(i.storageKey) && pictureTokenValid(i, pictures[i.storageKey])).map((i) => i.storageKey)),
  );
  const problems = editProblems(base, edited, { newPictures: vouched });
  if (problems.length) return { ok: false, code: "REFUSED", problems };
  if (unchanged(base, edited)) return { ok: false, code: "NO_CHANGE" };
  const file = fileOfRows(edited, stored, panelWaive(base));
  const action = decideTeilFile(file, stored.versions, {
    audioSeconds: audioSecondsOf(stored.stimuli),
    mediaProblems: [],
    allowUnverified: true,
    revive: true,
    overwritePanelEdits: true,
  });
  if (action.kind === "REFUSE") return { ok: false, code: "REFUSED", problems: action.reasons.map((message) => ({ code: "TEMPLATE", at: {}, message })) };
  if (action.kind === "SKIP") return { ok: false, code: "NO_CHANGE" };
  return { ok: true, edited, file, version: action.version };
}

// ---------------------------------------------------------------- the write

/** The newest version moved on between the page's load and the save: another save or an import got there first. */
export class StaleVersionError extends Error {
  constructor() {
    super("the set has a newer version");
    this.name = "StaleVersionError";
  }
}

/** One new version: the set row (its version is set in the write), its stimuli (`from`: the stored id) and items. */
export type PanelWrite = {
  orgId: string;
  userId: string;
  key: string;
  /** The version that must still be the newest of the key when the write starts. */
  expectNewest: string;
  set: Omit<typeof teilSets.$inferInsert, "version">;
  stimuli: Array<Omit<typeof stimuli.$inferInsert, "teilSetId"> & { from: string }>;
  items: Array<Omit<typeof items.$inferInsert, "teilSetId" | "stimulusId"> & { stimulusFrom: string | null }>;
  audit: { action: string; meta: Record<string, unknown> };
};

/**
 * Writes a panel version inside the caller's transaction: locks the newest row of the key and refuses (StaleVersionError)
 * unless it is `expectNewest`; retires that version's set row and, unless they are the school's own bank rows (a SCHOOL
 * set tagged by the audit, never written in the panel), its items; inserts the new set row as version + 1, its stimuli
 * one by one (to map their ids) and its items; leaves an audit row. Returns the new set's id and version.
 */
export async function writePanelVersion(x: Executor, w: PanelWrite): Promise<{ id: string; version: number }> {
  const [newest] = await x
    .select({ id: teilSets.id, version: teilSets.version, source: teilSets.source, editedAt: teilSets.editedAt })
    .from(teilSets)
    .where(and(ofOrg(w.orgId), eq(teilSets.key, w.key)))
    .orderBy(desc(teilSets.version))
    .limit(1)
    .for("update");
  if (!newest || newest.id !== w.expectNewest) throw new StaleVersionError();
  const now = new Date();
  await x.update(teilSets).set({ status: "RETIRED", updatedAt: now }).where(and(ofOrg(w.orgId), eq(teilSets.id, newest.id)));
  const bankRows = newest.source === "SCHOOL" && newest.editedAt === null;
  if (!bankRows) await x.update(items).set({ status: "RETIRED", updatedAt: now }).where(and(eq(items.orgId, w.orgId), eq(items.teilSetId, newest.id)));
  const version = newest.version + 1;
  const [row] = await x.insert(teilSets).values({ ...w.set, version }).returning({ id: teilSets.id });
  const ids = new Map<string, string>();
  for (const { from, ...values } of w.stimuli) {
    const [s] = await x.insert(stimuli).values({ ...values, teilSetId: row.id }).returning({ id: stimuli.id });
    ids.set(from, s.id);
  }
  const rows = w.items.map(({ stimulusFrom, ...values }) => {
    const stimulusId = stimulusFrom === null ? null : ids.get(stimulusFrom);
    if (stimulusId === undefined) throw new Error(`an item points at stimulus ${stimulusFrom}, which the version does not have`);
    return { ...values, teilSetId: row.id, stimulusId };
  });
  for (let i = 0; i < rows.length; i += 100) await x.insert(items).values(rows.slice(i, i + 100));
  await x.insert(auditLogs).values({ orgId: w.orgId, actorId: w.userId, action: w.audit.action, subjectType: "teil_set", subjectId: row.id, meta: { ...w.audit.meta, key: w.key, version } });
  return { id: row.id, version };
}

/**
 * The rows of a new panel version copied from `stored` with `edited` written over them. Copied: the set's fields, each
 * stimulus's audio, plays, speakers and origin, each item's type, difficulty, points, rubric and origin. Never copied:
 * seed keys, course forms and exposure (the copies are Teil rows only). APPROVED at once; who and when in `edited_by`
 * and `edited_at`; an AI set carries the editor's review (FINE) so it does not come back to the review list.
 */
export function panelWriteOf(
  stored: Pick<StoredVersion, "set" | "stimuli" | "items" | "newest">,
  edited: Pick<EditSet, "instruction" | "stimuli" | "items">,
  who: { orgId: string; userId: string },
  opts: { contentHash: string; action: string; meta: Record<string, unknown> },
  now = new Date(),
): PanelWrite {
  const { set } = stored;
  const ai = set.source === "AI";
  return {
    orgId: who.orgId,
    userId: who.userId,
    key: set.key,
    expectNewest: stored.newest.id,
    set: {
      orgId: who.orgId,
      key: set.key,
      level: set.level,
      part: set.part,
      format: set.format,
      source: set.source,
      provider: set.provider,
      sourceRef: set.sourceRef,
      licenseNote: set.licenseNote,
      title: set.title,
      instruction: edited.instruction,
      status: "APPROVED",
      contentHash: opts.contentHash,
      blind: set.blind,
      reviewedBy: ai ? who.userId : null,
      reviewedAt: ai ? now : null,
      reviewVerdict: ai ? "FINE" : null,
      reviewNote: null,
      editedBy: who.userId,
      editedAt: now,
      createdAt: now,
      updatedAt: now,
    },
    stimuli: stored.stimuli.map((s, i) => {
      const e = edited.stimuli[i];
      return {
        from: s.id,
        orgId: who.orgId,
        section: s.section,
        level: s.level,
        title: e.title,
        body: e.body,
        topic: s.topic,
        speakers: s.speakers,
        audioKey: s.audioKey,
        audioMime: s.audioMime,
        audioDurationMs: s.audioDurationMs,
        audioSourceHash: s.audioSourceHash,
        maxPlays: s.maxPlays,
        origin: s.origin,
        aiRunId: s.aiRunId,
        teilOrder: s.teilOrder,
        images: e.images.length ? e.images : null,
        createdBy: who.userId,
        createdAt: now,
      };
    }),
    items: stored.items.map((it, i) => {
      const e = edited.items[i];
      return {
        stimulusFrom: it.stimulusId,
        orgId: who.orgId,
        section: it.section,
        level: it.level,
        difficulty: it.difficulty,
        type: it.type,
        skillTag: it.skillTag,
        orderInStimulus: it.orderInStimulus,
        prompt: e.prompt,
        content: e.content,
        answerKey: e.key,
        rubric: it.rubric,
        explanation: it.explanation,
        points: it.points,
        status: "APPROVED" as const,
        origin: it.origin,
        aiRunId: it.aiRunId,
        createdBy: who.userId,
        reviewedBy: who.userId,
        reviewedAt: now,
        teilOrder: it.teilOrder,
        createdAt: now,
        updatedAt: now,
      };
    }),
    audit: { action: opts.action, meta: opts.meta },
  };
}

/**
 * Saves the owner's edit of a set version (the newest of its key, never a dialogue): judged by `judgeEdit`, written by
 * `writePanelVersion` in one transaction. `pictures`: upload proofs of the pictures he added, by storage key.
 */
export async function saveTeilSetEdit(
  user: { id: string; orgId: string },
  setId: string,
  draft: EditDraft,
  pictures: Record<string, string>,
): Promise<SaveEditResult> {
  const stored = await loadStoredVersion(user.orgId, setId);
  if (!stored) return { ok: false, code: "NOT_FOUND" };
  const refusal = editRefusal(stored);
  if (refusal) return { ok: false, code: refusal };
  const judged = judgeEdit(stored, draft, pictures);
  if (!judged.ok) return judged;
  const write = panelWriteOf(stored, judged.edited, { orgId: user.orgId, userId: user.id }, {
    contentHash: setContentHash(judged.file),
    action: "bank.teil.edit",
    meta: { from: stored.set.version },
  });
  try {
    const row = await db.transaction((tx) => writePanelVersion(tx, write));
    return { ok: true, setId: row.id, version: row.version };
  } catch (error) {
    if (error instanceof StaleVersionError) return { ok: false, code: "STALE" };
    throw error;
  }
}

export type RestoreVersionResult = { ok: true; setId: string; version: number } | { ok: false; code: "NOT_FOUND" | "NEWEST" | "SAME" | "STALE" };

/**
 * "Restore this version": an older version's rows written again as the newest version (a panel write, its content hash
 * copied: the same content), the current newest version retired. The newest version itself is never restored here
 * (`restoreTeilSet` brings back a newest version a teacher retired), nor a version that holds what the newest holds.
 */
export async function restoreTeilSetVersion(user: { id: string; orgId: string }, setId: string): Promise<RestoreVersionResult> {
  const stored = await loadStoredVersion(user.orgId, setId);
  if (!stored) return { ok: false, code: "NOT_FOUND" };
  if (stored.newest.id === stored.set.id) return { ok: false, code: "NEWEST" };
  if (stored.versions.find((v) => v.version === stored.newest.version)?.contentHash === stored.set.contentHash) return { ok: false, code: "SAME" };
  const write = panelWriteOf(stored, editSetOf(stored), { orgId: user.orgId, userId: user.id }, {
    contentHash: stored.set.contentHash,
    action: "bank.teil.restoreVersion",
    meta: { from: stored.newest.version, restored: stored.set.version },
  });
  try {
    const row = await db.transaction((tx) => writePanelVersion(tx, write));
    return { ok: true, setId: row.id, version: row.version };
  } catch (error) {
    if (error instanceof StaleVersionError) return { ok: false, code: "STALE" };
    throw error;
  }
}
