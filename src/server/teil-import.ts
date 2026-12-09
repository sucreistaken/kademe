import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { and, desc, eq, inArray } from "drizzle-orm";
import type { Executor } from "@/db/executor";
import { refuseUnlessWorkingDb } from "@/db/working-db-guard";
import { bankTopUpRefusal } from "./bank-topup";
import { items, stimuli, teilSets } from "@/db/schema";
import { thetaForLevel } from "@/lib/exam/cefr";
import { checkTeilSet } from "@/lib/exam/teil/check";
import { dialogReviewPath, dialogReviewProblems, missingDialogLines } from "@/lib/exam/teil/dialog-review";
import {
  mapContentImages,
  mediaFilesOf,
  mediaProblems,
  parseTeilSetFile,
  setContentHash,
  toCheckable,
  type TeilMediaRef,
  type TeilSetFile,
} from "@/lib/exam/teil/set-file";
import { isServedTeilSet } from "@/lib/exam/teil/served";
import { TEIL_TEMPLATE, teilPart } from "@/lib/exam/teil/template";
import type { TeilSetSource } from "@/lib/exam/teil/sources";
import { TEIL_SECTION, type TeilLevel } from "@/lib/exam/teil/types";
import type { ImageRef, ItemKey, ItemRubric } from "@/lib/exam/types";
import { itemProblems, problemText } from "@/lib/exam/validate";
import { getStorage } from "@/lib/storage";
import { audioKeyFor } from "@/lib/tts";
import { planSetImport, type ExistingSet, type SetAction } from "./teil-import-plan";
import { convertTeilPicture } from "./teil-picture";

const execFileAsync = promisify(execFile);

export type ImportReport = {
  created: string[];
  newVersions: string[];
  skipped: string[];
  /** Keys whose newest version was written in the panel, the file unchanged since: the panel's version stays. */
  kept: string[];
  refused: Array<{ key: string; reasons: string[] }>;
};

/** A picture or recording of one set, converted and keyed, ready to upload. */
export type PreparedMedia = {
  images: Map<string, { ref: ImageRef; bytes: Uint8Array; mime: string }>;
  audio: Map<string, { key: string; mime: string; durationMs: number; bytes: Uint8Array }>;
};

/** What the row builders read from the prepared media of a set. */
export type MediaLookup = {
  image: (ref: TeilMediaRef) => ImageRef;
  audio: (file: string) => { key: string; mime: string; durationMs: number } | undefined;
};

export function mediaLookup(media: PreparedMedia): MediaLookup {
  return {
    image: (ref) => {
      const hit = media.images.get(ref.file);
      if (!hit) throw new Error(`picture ${ref.file} was not prepared`);
      return { ...hit.ref, alt: ref.alt ?? "" };
    },
    audio: (file) => media.audio.get(file),
  };
}

// ---------------------------------------------------------------- row builders (pure)

const sectionOf = (file: TeilSetFile) => {
  const part = teilPart(file.level, file.part);
  if (!part) throw new Error(`no part ${file.part} at level ${file.level}`);
  return TEIL_SECTION[part.skill];
};

export function setRow(file: TeilSetFile, orgId: string, version: number): typeof teilSets.$inferInsert {
  return {
    orgId,
    key: file.key,
    version,
    level: file.level,
    part: file.part,
    format: file.format,
    source: file.source,
    provider: file.provider,
    sourceRef: file.sourceRef,
    licenseNote: file.licenseNote,
    title: file.title,
    instruction: file.instruction,
    status: "APPROVED",
    contentHash: setContentHash(file),
    blind: file.blind ?? null,
  };
}

/** One row per stimulus of the file, in file order, without `teilSetId` (the caller knows the set row). No seed key, no course form. */
export function stimulusRows(file: TeilSetFile, orgId: string, media: MediaLookup): Array<Omit<typeof stimuli.$inferInsert, "teilSetId">> {
  const section = sectionOf(file);
  return file.stimuli.map((s, index) => {
    const audio = s.audio ? media.audio(s.audio.file) : undefined;
    return {
      orgId,
      section,
      level: file.level,
      title: s.title,
      body: s.body,
      topic: s.topic ?? "",
      speakers: s.speakers ?? null,
      audioKey: audio?.key ?? null,
      audioMime: audio?.mime ?? null,
      audioDurationMs: audio?.durationMs ?? null,
      audioSourceHash: null,
      maxPlays: s.maxPlays ?? null,
      origin: file.source === "AI" ? ("AI" as const) : ("TEACHER" as const),
      teilOrder: index,
      // A picture's card (the heading line of the card it is drawn in) goes with it to the screen.
      images: s.images?.length ? s.images.map((img) => ({ ...media.image(img), ...(img.card ? { card: img.card } : {}) })) : null,
    };
  });
}

/**
 * One row per item of the file, in file order, without `teilSetId`. `stimulusIds` maps a stimulus ref to the id of its
 * inserted row. `orderInStimulus` counts from 1 within each stimulus (0 for an item without one).
 */
export function itemRows(
  file: TeilSetFile,
  orgId: string,
  media: MediaLookup,
  stimulusIds: Record<string, string>,
): Array<Omit<typeof items.$inferInsert, "teilSetId">> {
  const section = sectionOf(file);
  const seen = new Map<string, number>();
  return file.items.map((item, index) => {
    let stimulusId: string | null = null;
    let order = 0;
    if (item.stimulus !== null) {
      stimulusId = stimulusIds[item.stimulus] ?? null;
      if (!stimulusId) throw new Error(`item ${index + 1} points at stimulus "${item.stimulus}", which has no row`);
      order = (seen.get(item.stimulus) ?? 0) + 1;
      seen.set(item.stimulus, order);
    }
    return {
      orgId,
      section,
      level: file.level,
      difficulty: thetaForLevel(file.level, "MID"),
      type: item.type,
      skillTag: item.skillTag,
      stimulusId,
      orderInStimulus: order,
      prompt: item.prompt,
      content: mapContentImages(item.content, media.image),
      answerKey: item.key as ItemKey,
      rubric: (item.rubric ?? null) as ItemRubric | null,
      explanation: item.explanation ?? null,
      points: item.points ?? 1,
      status: "APPROVED" as const,
      // A dialogue's turns are always written by a model, also on an official card (plan step 6, D9).
      origin: file.source === "AI" || (item.key as ItemKey).kind === "DIALOG" ? ("AI" as const) : ("TEACHER" as const),
      createdBy: null,
      teilOrder: index,
    };
  });
}

/** Item problem lines "CODE: item n: sentence", the form `planSetImport` matches against `waive`. */
export function itemProblemLines(file: TeilSetFile): string[] {
  // Pictures are only checked for their shape here, so a placeholder key stands in for the converted one.
  const placeholder = (ref: TeilMediaRef): ImageRef => ({ storageKey: "bank/images/0000000000000000.webp", w: 1, h: 1, alt: ref.alt ?? "" });
  return file.items.flatMap((item, i) =>
    itemProblems({
      type: item.type,
      prompt: item.prompt,
      content: mapContentImages(item.content, placeholder),
      key: item.key as ItemKey,
      rubric: (item.rubric ?? null) as ItemRubric | null,
      skillTag: item.skillTag,
    }, { twoOptions: file.format === "MC2" }).map((p) => `${p.code}: item ${i + 1}: ${problemText(p)}`),
  );
}

/** How a Teil script may reach its database: a local copy, the working database, or production. */
export type TeilDbMode = { allowWorkingDb: boolean; production?: boolean; confirmDb?: string };

/** The database flags of a Teil script's arguments: `--allow-working-db`, `--production`, `--confirm-db=<host:port/db>`. */
export function teilDbMode(args: readonly string[]): TeilDbMode {
  const confirmDb = args.find((a) => a.startsWith("--confirm-db="))?.slice("--confirm-db=".length);
  return { allowWorkingDb: args.includes("--allow-working-db"), production: args.includes("--production"), ...(confirmDb !== undefined ? { confirmDb } : {}) };
}

/**
 * The refusal reason for the database, or null. Like the top-up, plus `_teil`; the shared guard is not loosened.
 * Production (the go-live rollout) is reached the way the top-up reaches it: `--production` with `--confirm-db` equal to
 * the host:port/database of DATABASE_URL, never together with `--allow-working-db`.
 */
export function teilImportRefusal(url: string | undefined, mode: boolean | TeilDbMode): string | null {
  const m: TeilDbMode = typeof mode === "boolean" ? { allowWorkingDb: mode } : mode;
  if (m.production || m.confirmDb !== undefined) return bankTopUpRefusal(url, m);
  const allowWorkingDb = m.allowWorkingDb;
  const refusal = refuseUnlessWorkingDb(url);
  if (refusal) return refusal;
  if (allowWorkingDb) return null;
  const name = new URL(url!).pathname;
  if (!name.endsWith("_teil") && !name.endsWith("_check")) return `${name} is not a *_teil or *_check database (pass --allow-working-db to write to it).`;
  return null;
}

/**
 * What the import does with one parsed file once its media were read, without touching storage or the database:
 * the template check, the item rules and the plan, as a dry run reports them. `audioSeconds` maps a recording's
 * path to its length; `revive` lets a changed file replace a version a teacher retired (review list R4).
 *
 * A DIALOG set (plan 2026-12-04 step 6) also needs its blind review: `review` is the parsed review file next to the
 * set (null or absent when there is none, an Error when it cannot be read), checked by `dialogReviewProblems` for
 * every source and never waived; `cardProblems` are `dialogCardProblems` of a dialogue on an official card.
 * `overwritePanelEdits` lets a changed file replace a version written in the panel (set editor, spec 2026-12-10).
 */
export function decideTeilFile(
  file: TeilSetFile,
  existing: ExistingSet[],
  opts: {
    audioSeconds: Record<string, number>;
    mediaProblems: string[];
    allowUnverified: boolean;
    revive?: boolean;
    review?: unknown;
    cardProblems?: string[];
    overwritePanelEdits?: boolean;
  },
): SetAction {
  const dialogue = file.format === "DIALOG" ? [...(opts.cardProblems ?? []), ...dialogReviewProblems(file, opts.review ?? null)] : [];
  return planSetImport(file, existing, {
    issues: checkTeilSet(toCheckable(file, opts.audioSeconds)),
    itemProblems: itemProblemLines(file),
    mediaProblems: [...opts.mediaProblems, ...dialogue],
    allowUnverified: opts.allowUnverified,
    revive: opts.revive === true,
    overwritePanelEdits: opts.overwritePanelEdits === true,
  });
}

// ---------------------------------------------------------------- dialogues on an official card (step 6, D9)

/** What a dialogue on an official card is compared with: the card set's newest version and its single item. */
export type CardSnapshot = { key: string; prompt: string; instruction: string; images: string[] /* storage keys in order */; level?: string; part?: string };

/**
 * Why a dialogue file does not repeat its card: the card set (and, for an A/B pair, the partner's card set) must be
 * in the bank, of the dialogue's level and part, and the dialogue's prompt, instruction and pictures (`fileImages`,
 * the storage keys its pictures convert to, in order) byte-equal to the card's. Empty for a dialogue without `card`.
 */
export function dialogCardProblems(file: TeilSetFile, card: CardSnapshot | null, partnerCard: CardSnapshot | null, fileImages: string[]): string[] {
  if (!file.card) return [];
  const missing = (key: string) => `CARD_NOT_FOUND: ${key} has no live set in the bank: import the card set first`;
  const elsewhere = (c: CardSnapshot) =>
    (c.level !== undefined && c.level !== file.level) || (c.part !== undefined && c.part !== file.part) ? [`CARD_MISMATCH: ${c.key} is ${c.level} ${c.part}, the dialogue ${file.level} ${file.part}`] : [];
  const out: string[] = [];
  if (!card) out.push(missing(file.card.set));
  else {
    out.push(...elsewhere(card));
    if ((file.items[0]?.prompt ?? "") !== card.prompt) out.push(`CARD_MISMATCH: prompt differs from ${card.key}`);
    if (file.instruction !== card.instruction) out.push(`CARD_MISMATCH: instruction differs from ${card.key}`);
    if (fileImages.length !== card.images.length || fileImages.some((k, i) => k !== card.images[i])) out.push(`CARD_MISMATCH: pictures differ from ${card.key}`);
  }
  if (file.card.partnerSet) {
    if (!partnerCard) out.push(missing(file.card.partnerSet));
    else out.push(...elsewhere(partnerCard));
  }
  return out;
}

/**
 * The card set of a dialogue as the bank holds it: the newest version of `key` in the organisation, read only. Null
 * when there is none, when that version is not APPROVED (a teacher retired the card) or when it holds other than one
 * item.
 */
export async function loadCardSnapshot(orgId: string, key: string, x: Executor): Promise<CardSnapshot | null> {
  const [set] = await x
    .select({ id: teilSets.id, key: teilSets.key, version: teilSets.version, status: teilSets.status, level: teilSets.level, part: teilSets.part, instruction: teilSets.instruction })
    .from(teilSets)
    .where(and(eq(teilSets.orgId, orgId), eq(teilSets.key, key)))
    .orderBy(desc(teilSets.version))
    .limit(1);
  if (!set || set.status !== "APPROVED") return null;
  const rows = await x.select({ prompt: items.prompt, content: items.content }).from(items).where(eq(items.teilSetId, set.id));
  if (rows.length !== 1) return null;
  const images = (rows[0].content as { images?: ImageRef[] } | null)?.images ?? [];
  return { key: set.key, level: set.level, part: set.part, prompt: rows[0].prompt, instruction: set.instruction, images: images.map((i) => i.storageKey) };
}

/** The storage keys a dialogue's pictures convert to, in order (compared with the card's). */
function dialogImageKeys(file: TeilSetFile, media: PreparedMedia): string[] {
  const item = file.items[0];
  if (!item) return [];
  const content = mapContentImages(item.content, mediaLookup(media).image) as { images?: ImageRef[] };
  return (content.images ?? []).map((i) => i.storageKey);
}

/** The review file next to a DIALOG set file: its JSON, null when there is none, an Error when it cannot be read. */
function readDialogReview(setFilePath: string): unknown {
  const reviewPath = dialogReviewPath(setFilePath);
  if (!fs.existsSync(reviewPath)) return null;
  try {
    return JSON.parse(fs.readFileSync(reviewPath, "utf8"));
  } catch (error) {
    return new Error(errorText(error));
  }
}

// ---------------------------------------------------------------- media

const sha256 = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

/** Recording length in seconds, from ffprobe (arguments as an array, never a shell string). */
export async function probeSeconds(file: string): Promise<number> {
  const { stdout } = await execFileAsync(process.env.FFPROBE_PATH ?? "ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file]);
  const seconds = Number.parseFloat(stdout.trim());
  if (!Number.isFinite(seconds) || seconds <= 0) throw new Error(`ffprobe gave no duration for ${path.basename(file)}`);
  return seconds;
}

/** Converts every picture and reads every recording of the set. Uploads nothing. */
export async function prepareMedia(dir: string, file: TeilSetFile): Promise<PreparedMedia> {
  const media: PreparedMedia = { images: new Map(), audio: new Map() };
  const audioFiles = new Set(file.stimuli.flatMap((s) => (s.audio ? [s.audio.file] : [])));
  for (const rel of mediaFilesOf(file)) {
    const abs = path.join(dir, rel);
    if (audioFiles.has(rel)) {
      const ext = path.extname(rel).toLowerCase();
      if (ext !== ".mp3" && ext !== ".wav") throw new Error(`recording ${rel} must be mp3 or wav`);
      const bytes = new Uint8Array(await fs.promises.readFile(abs));
      const seconds = await probeSeconds(abs);
      media.audio.set(rel, {
        key: audioKeyFor(sha256(bytes), ext === ".mp3" ? "mp3" : "wav"),
        mime: ext === ".mp3" ? "audio/mpeg" : "audio/wav",
        durationMs: Math.round(seconds * 1000),
        bytes,
      });
    } else {
      // Converted as the panel's set editor converts an uploaded picture (teil-picture.ts).
      const pic = await convertTeilPicture(abs);
      media.images.set(rel, { ref: { storageKey: pic.storageKey, w: pic.w, h: pic.h, alt: "" }, bytes: pic.bytes, mime: pic.mime });
    }
  }
  return media;
}

// ---------------------------------------------------------------- the import

function findSetFiles(root: string): string[] {
  const out: string[] = [];
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile() && entry.name.endsWith(".set.json")) out.push(full);
    }
  };
  walk(root);
  return out;
}

const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error)).slice(0, 200);

/**
 * Reads every `*.set.json` under `root` and plans each against what the database holds. Without `dryRun` writes the
 * `CREATE` and `NEW_VERSION` sets, one transaction per set (pictures and recordings are uploaded first; they are
 * content addressed, so an orphan after a failed transaction is harmless). Never changes a stored row except to
 * retire the replaced version's set and items. A key whose newest version a teacher retired is refused when its file
 * changed, unless `revive` (review list R4). A key whose newest version was written in the panel is refused when its
 * file changed since, unless `overwritePanelEdits` (EDITED_IN_PANEL), and kept when it did not.
 */
export async function importTeilSets(
  root: string,
  opts: { orgId: string; dryRun: boolean; allowUnverified: boolean; revive?: boolean; overwritePanelEdits?: boolean },
): Promise<ImportReport> {
  const { db } = await import("@/db");
  const report: ImportReport = { created: [], newVersions: [], skipped: [], kept: [], refused: [] };
  const stored = await db
    .select({
      id: teilSets.id,
      key: teilSets.key,
      version: teilSets.version,
      contentHash: teilSets.contentHash,
      status: teilSets.status,
      reviewVerdict: teilSets.reviewVerdict,
      editedAt: teilSets.editedAt,
    })
    .from(teilSets)
    .where(eq(teilSets.orgId, opts.orgId));
  const existing: ExistingSet[] = stored;
  const seenKeys = new Set<string>();

  for (const jsonPath of findSetFiles(root)) {
    const dir = path.dirname(jsonPath);
    const label = path.relative(root, jsonPath);
    const refuse = (key: string, reasons: string[]) => report.refused.push({ key, reasons });

    let raw: unknown;
    try {
      raw = JSON.parse(fs.readFileSync(jsonPath, "utf8"));
    } catch (error) {
      refuse(label, [`not valid JSON: ${errorText(error)}`]);
      continue;
    }
    const parsed = parseTeilSetFile(raw);
    if (!parsed.ok) {
      refuse(label, parsed.errors);
      continue;
    }
    const file = parsed.file;
    if (seenKeys.has(file.key)) {
      refuse(file.key, [`the key is used by another file in this root (${label})`]);
      continue;
    }
    seenKeys.add(file.key);
    if (file.source === "SCHOOL") {
      refuse(file.key, ["source SCHOOL is not imported from files: the school's own bank is tagged by teil:audit"]);
      continue;
    }

    const problems = mediaProblems(file, (rel) => fs.existsSync(path.join(dir, rel)));
    let media: PreparedMedia | null = null;
    if (problems.length === 0) {
      try {
        media = await prepareMedia(dir, file);
      } catch (error) {
        problems.push(`media could not be read: ${errorText(error)}`);
      }
    }
    const seconds: Record<string, number> = {};
    for (const [rel, a] of media?.audio ?? []) seconds[rel] = a.durationMs / 1000;

    // A dialogue: its blind review file, and for one on an official card the card set as the bank holds it (read
    // only, also in a dry run). Without prepared media the set is refused for its media anyway.
    let review: unknown = undefined;
    let cardProblems: string[] = [];
    if (file.format === "DIALOG") {
      review = readDialogReview(jsonPath);
      if (file.card && media) {
        const card = await loadCardSnapshot(opts.orgId, file.card.set, db);
        const partner = file.card.partnerSet ? await loadCardSnapshot(opts.orgId, file.card.partnerSet, db) : null;
        cardProblems = dialogCardProblems(file, card, partner, dialogImageKeys(file, media));
      }
    }

    const action = decideTeilFile(file, existing, {
      audioSeconds: seconds,
      mediaProblems: problems,
      allowUnverified: opts.allowUnverified,
      revive: opts.revive,
      review,
      cardProblems,
      overwritePanelEdits: opts.overwritePanelEdits,
    });
    if (action.kind === "REFUSE") {
      refuse(file.key, action.reasons);
      continue;
    }
    if (action.kind === "SKIP") {
      (action.reason === "PANEL_EDIT_KEPT" ? report.kept : report.skipped).push(file.key);
      continue;
    }
    const tag = `${file.key} v${action.version}${isServedTeilSet(file) ? "" : ` (unserved: ${file.format} is not a component of ${file.level} ${file.part})`}`;
    if (action.kind === "CREATE") report.created.push(tag);
    else report.newVersions.push(`${tag} (replaces v${action.retire})`);
    if (opts.dryRun || !media) continue;

    const storage = getStorage();
    for (const img of media.images.values()) await storage.putObject(img.ref.storageKey, img.mime, img.bytes);
    for (const a of media.audio.values()) await storage.putObject(a.key, a.mime, a.bytes);
    const lookup = mediaLookup(media);
    await db.transaction(async (tx) => {
      if (action.kind === "NEW_VERSION") {
        const old = stored.find((s) => s.key === file.key && s.version === action.retire);
        if (old) {
          await tx.update(items).set({ status: "RETIRED", updatedAt: new Date() }).where(eq(items.teilSetId, old.id));
          await tx.update(teilSets).set({ status: "RETIRED", updatedAt: new Date() }).where(eq(teilSets.id, old.id));
        }
      }
      const [set] = await tx.insert(teilSets).values(setRow(file, opts.orgId, action.version)).returning({ id: teilSets.id });
      const stimulusInserts = stimulusRows(file, opts.orgId, lookup).map((r) => ({ ...r, teilSetId: set.id }));
      const ids: Record<string, string> = {};
      if (stimulusInserts.length) {
        const inserted = await tx.insert(stimuli).values(stimulusInserts).returning({ id: stimuli.id, teilOrder: stimuli.teilOrder });
        for (const row of inserted) ids[file.stimuli[row.teilOrder!].ref] = row.id;
      }
      const itemInserts = itemRows(file, opts.orgId, lookup, ids).map((r) => ({ ...r, teilSetId: set.id }));
      for (let i = 0; i < itemInserts.length; i += 100) await tx.insert(items).values(itemInserts.slice(i, i + 100));
    });
    existing.push({ key: file.key, version: action.version, contentHash: setContentHash(file), status: "APPROVED", reviewVerdict: null, editedAt: null });
    stored.push({ id: "", key: file.key, version: action.version, contentHash: setContentHash(file), status: "APPROVED", reviewVerdict: null, editedAt: null });
  }
  return report;
}

// ---------------------------------------------------------------- coverage report (pure formatting)

/**
 * `school`: how many of the live sets are SCHOOL sets (the school's own bank, tagged by teil:audit). `voiced`, on a
 * DIALOG row only: how many of them have audio for every partner line (a dialogue is served only then).
 */
export type CoverageRow = { level: TeilLevel; part: string; format: string; units: number; sets: number; school: number; voiced?: number };

/** A live (APPROVED) set as the report reads it. `voiced`: a DIALOG set's every partner line has its audio. */
export type LiveSet = { key: string; version: number; level: string; part: string; format: string; source?: TeilSetSource; voiced?: boolean };

/**
 * One row per component of every template part; `counts` maps "level|part|format" to the number of live sets,
 * `school` the same for the SCHOOL sets among them. With `voiced` (`coverageVoicedCounts`), each DIALOG row also
 * says how many of its sets are voiced.
 */
export function coverageRows(counts: Map<string, number>, school: Map<string, number> = new Map(), voiced?: Map<string, number>): CoverageRow[] {
  return TEIL_TEMPLATE.flatMap((p) =>
    p.components.map((c) => {
      const key = coverageKey(p.level, p.id, c.format);
      const row: CoverageRow = { level: p.level, part: p.id, format: c.format, units: c.units, sets: counts.get(key) ?? 0, school: school.get(key) ?? 0 };
      return voiced && c.format === "DIALOG" ? { ...row, voiced: voiced.get(key) ?? 0 } : row;
    }),
  );
}

/** Served DIALOG sets with every partner line voiced, per level, part and format. */
export function coverageVoicedCounts(sets: LiveSet[]): Map<string, number> {
  return coverageCounts(sets.filter((s) => s.format === "DIALOG" && s.voiced === true));
}

/** Served DIALOG sets with a partner line still without audio: in the bank, not served until `pnpm bank:tts`. */
export const unvoicedSets = (sets: LiveSet[]): LiveSet[] => sets.filter((s) => s.format === "DIALOG" && s.voiced === false && isServedTeilSet(s));

const UNVOICED_NOTE = "Served only once pnpm bank:tts has voiced every line:";

/** The sets cell of a row: "n set(s)", for a DIALOG row with voicing "n set(s), m voiced". */
const setsCell = (r: CoverageRow) => `${String(r.sets).padStart(3)} set(s)${r.voiced !== undefined ? `, ${r.voiced} voiced` : ""}${r.school ? `, ${r.school} school` : ""}`;

/** The marker of a row: no set at all, or (DIALOG) sets but none voiced. */
const rowMarker = (r: CoverageRow) => (r.sets === 0 ? "  NO SET" : r.voiced === 0 ? "  NO VOICED SET" : "");

export const coverageKey = (level: string, part: string, format: string) => `${level}|${part}|${format}`;

/** Served sets per level, part and format. An unserved set (`isServedTeilSet`) never counts as coverage. */
export function coverageCounts(sets: LiveSet[], source?: TeilSetSource): Map<string, number> {
  const counts = new Map<string, number>();
  for (const s of sets.filter(isServedTeilSet).filter((x) => !source || x.source === source)) counts.set(coverageKey(s.level, s.part, s.format), (counts.get(coverageKey(s.level, s.part, s.format)) ?? 0) + 1);
  return counts;
}

/** The sets in the bank that no part serves: their format is not a component of their part. */
export const unservedSets = (sets: LiveSet[]): LiveSet[] => sets.filter((s) => !isServedTeilSet(s));

const UNSERVED_NOTE = "In the bank, never served: the part takes its format from another provider.";

export function coverageText(rows: CoverageRow[], refused: ImportReport["refused"] = [], unserved: LiveSet[] = [], unvoiced: LiveSet[] = []): string {
  const lines = rows.map((r) => `${r.level} ${r.part.padEnd(4)} ${r.format.padEnd(12)} ${setsCell(r)}${rowMarker(r)}`);
  const empty = rows.filter((r) => r.sets === 0).length;
  const school = rows.filter((r) => r.school > 0).length;
  lines.push("", `${rows.length - empty} of ${rows.length} part components have a set, ${school} of them a school set.`);
  const dialogue = rows.filter((r) => r.voiced !== undefined);
  if (dialogue.length) lines.push(`${dialogue.filter((r) => (r.voiced ?? 0) > 0).length} of ${dialogue.length} dialogue parts have a voiced set.`);
  if (unserved.length) {
    lines.push("", `Unserved sets (${unserved.length}). ${UNSERVED_NOTE}`);
    for (const s of unserved) lines.push(`  ${s.level} ${s.part.padEnd(4)} ${s.format.padEnd(12)} ${s.key} v${s.version}`);
  }
  if (unvoiced.length) {
    lines.push("", `Unvoiced dialogue sets (${unvoiced.length}). ${UNVOICED_NOTE}`);
    for (const s of unvoiced) lines.push(`  ${s.level} ${s.part.padEnd(4)} ${s.format.padEnd(12)} ${s.key} v${s.version}`);
  }
  if (refused.length) {
    lines.push("", "Refused files:");
    for (const r of refused) lines.push(`  ${r.key}`, ...r.reasons.map((x) => `    - ${x}`));
  }
  return lines.join("\n");
}

export function coverageMarkdown(rows: CoverageRow[], refused: ImportReport["refused"] = [], unserved: LiveSet[] = [], unvoiced: LiveSet[] = []): string {
  const out = ["| Level | Part | Format | Units | Sets | School sets |", "| --- | --- | --- | --- | --- | --- |"];
  const sets = (r: CoverageRow) => (r.sets === 0 ? "none" : r.voiced !== undefined ? `${r.sets} (${r.voiced} voiced)` : String(r.sets));
  for (const r of rows) out.push(`| ${r.level} | ${r.part} | ${r.format} | ${r.units} | ${sets(r)} | ${r.school} |`);
  if (unserved.length) {
    out.push("", "Unserved sets", "", UNSERVED_NOTE, "", "| Level | Part | Format | Set |", "| --- | --- | --- | --- |");
    for (const s of unserved) out.push(`| ${s.level} | ${s.part} | ${s.format} | ${s.key} v${s.version} |`);
  }
  if (unvoiced.length) {
    out.push("", "Unvoiced dialogue sets", "", UNVOICED_NOTE, "", "| Level | Part | Format | Set |", "| --- | --- | --- | --- |");
    for (const s of unvoiced) out.push(`| ${s.level} | ${s.part} | ${s.format} | ${s.key} v${s.version} |`);
  }
  if (refused.length) {
    out.push("", "Refused files", "");
    for (const r of refused) out.push(`- ${r.key}`, ...r.reasons.map((x) => `  - ${x}`));
  }
  return out.join("\n") + "\n";
}

/**
 * Live (APPROVED) sets of the organisation, from the database. A DIALOG set also says whether every partner line of
 * its items has audio (`voiced`).
 */
export async function loadLiveSets(orgId: string, x?: Executor): Promise<LiveSet[]> {
  const exec = x ?? (await import("@/db")).db;
  const sets = await exec
    .select({ id: teilSets.id, key: teilSets.key, version: teilSets.version, level: teilSets.level, part: teilSets.part, format: teilSets.format, source: teilSets.source })
    .from(teilSets)
    .where(and(eq(teilSets.orgId, orgId), eq(teilSets.status, "APPROVED")))
    .orderBy(teilSets.level, teilSets.part, teilSets.key);
  const dialogueIds = sets.filter((s) => s.format === "DIALOG").map((s) => s.id);
  const scripts = dialogueIds.length
    ? await exec.select({ setId: items.teilSetId, key: items.answerKey }).from(items).where(inArray(items.teilSetId, dialogueIds))
    : [];
  return sets.map(({ id, ...s }) => {
    if (s.format !== "DIALOG") return s;
    const keys = scripts.filter((r) => r.setId === id).map((r) => r.key);
    return { ...s, voiced: keys.length > 0 && keys.every((k) => missingDialogLines(k).length === 0) };
  });
}

/** Live served sets per level, part and format; only one source when `source` is given (teil:audit compares before and after). */
export async function loadCoverageCounts(orgId: string, source?: TeilSetSource): Promise<Map<string, number>> {
  return coverageCounts(await loadLiveSets(orgId), source);
}
