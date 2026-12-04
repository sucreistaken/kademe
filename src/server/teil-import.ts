import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { and, eq } from "drizzle-orm";
import sharp from "sharp";
import { refuseUnlessWorkingDb } from "@/db/working-db-guard";
import { items, stimuli, teilSets } from "@/db/schema";
import { thetaForLevel } from "@/lib/exam/cefr";
import { BANK_IMAGE_KEY } from "@/lib/exam/image-refs";
import { checkTeilSet } from "@/lib/exam/teil/check";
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

const execFileAsync = promisify(execFile);

// Picture conversion as scripts/bank-images.ts does it for scene pictures: EXIF-rotated, at most 1200 px wide, webp 78.
const IMAGE_WIDTH = 1200;
const IMAGE_QUALITY = 78;

export type ImportReport = {
  created: string[];
  newVersions: string[];
  skipped: string[];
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
      images: s.images?.length ? s.images.map((img) => media.image(img)) : null,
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
      origin: file.source === "AI" ? ("AI" as const) : ("TEACHER" as const),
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

/** The refusal reason for the database, or null. Like the top-up, plus `_teil`; the shared guard is not loosened. */
export function teilImportRefusal(url: string | undefined, allowWorkingDb: boolean): string | null {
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
 */
export function decideTeilFile(
  file: TeilSetFile,
  existing: ExistingSet[],
  opts: { audioSeconds: Record<string, number>; mediaProblems: string[]; allowUnverified: boolean; revive?: boolean },
): SetAction {
  return planSetImport(file, existing, {
    issues: checkTeilSet(toCheckable(file, opts.audioSeconds)),
    itemProblems: itemProblemLines(file),
    mediaProblems: opts.mediaProblems,
    allowUnverified: opts.allowUnverified,
    revive: opts.revive === true,
  });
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
      const webp = await sharp(abs).rotate().resize({ width: IMAGE_WIDTH, withoutEnlargement: true }).webp({ quality: IMAGE_QUALITY }).toBuffer();
      const meta = await sharp(webp).metadata();
      const storageKey = `bank/images/${sha256(webp).slice(0, 16)}.webp`;
      if (!BANK_IMAGE_KEY.test(storageKey)) throw new Error(`picture key ${storageKey} is not a bank picture key`);
      media.images.set(rel, { ref: { storageKey, w: meta.width ?? 0, h: meta.height ?? 0, alt: "" }, bytes: new Uint8Array(webp), mime: "image/webp" });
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
 * changed, unless `revive` (review list R4).
 */
export async function importTeilSets(root: string, opts: { orgId: string; dryRun: boolean; allowUnverified: boolean; revive?: boolean }): Promise<ImportReport> {
  const { db } = await import("@/db");
  const report: ImportReport = { created: [], newVersions: [], skipped: [], refused: [] };
  const stored = await db
    .select({
      id: teilSets.id,
      key: teilSets.key,
      version: teilSets.version,
      contentHash: teilSets.contentHash,
      status: teilSets.status,
      reviewVerdict: teilSets.reviewVerdict,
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

    const action = decideTeilFile(file, existing, { audioSeconds: seconds, mediaProblems: problems, allowUnverified: opts.allowUnverified, revive: opts.revive });
    if (action.kind === "REFUSE") {
      refuse(file.key, action.reasons);
      continue;
    }
    if (action.kind === "SKIP") {
      report.skipped.push(file.key);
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
    existing.push({ key: file.key, version: action.version, contentHash: setContentHash(file), status: "APPROVED", reviewVerdict: null });
    stored.push({ id: "", key: file.key, version: action.version, contentHash: setContentHash(file), status: "APPROVED", reviewVerdict: null });
  }
  return report;
}

// ---------------------------------------------------------------- coverage report (pure formatting)

/** `school`: how many of the live sets are SCHOOL sets (the school's own bank, tagged by teil:audit). */
export type CoverageRow = { level: TeilLevel; part: string; format: string; units: number; sets: number; school: number };

/** A live (APPROVED) set as the report reads it. */
export type LiveSet = { key: string; version: number; level: string; part: string; format: string; source?: TeilSetSource };

/**
 * One row per component of every template part; `counts` maps "level|part|format" to the number of live sets,
 * `school` the same for the SCHOOL sets among them.
 */
export function coverageRows(counts: Map<string, number>, school: Map<string, number> = new Map()): CoverageRow[] {
  return TEIL_TEMPLATE.flatMap((p) =>
    p.components.map((c) => {
      const key = coverageKey(p.level, p.id, c.format);
      return { level: p.level, part: p.id, format: c.format, units: c.units, sets: counts.get(key) ?? 0, school: school.get(key) ?? 0 };
    }),
  );
}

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

export function coverageText(rows: CoverageRow[], refused: ImportReport["refused"] = [], unserved: LiveSet[] = []): string {
  const lines = rows.map((r) => `${r.level} ${r.part.padEnd(4)} ${r.format.padEnd(12)} ${String(r.sets).padStart(3)} set(s)${r.school ? `, ${r.school} school` : ""}${r.sets === 0 ? "  NO SET" : ""}`);
  const empty = rows.filter((r) => r.sets === 0).length;
  const school = rows.filter((r) => r.school > 0).length;
  lines.push("", `${rows.length - empty} of ${rows.length} part components have a set, ${school} of them a school set.`);
  if (unserved.length) {
    lines.push("", `Unserved sets (${unserved.length}). ${UNSERVED_NOTE}`);
    for (const s of unserved) lines.push(`  ${s.level} ${s.part.padEnd(4)} ${s.format.padEnd(12)} ${s.key} v${s.version}`);
  }
  if (refused.length) {
    lines.push("", "Refused files:");
    for (const r of refused) lines.push(`  ${r.key}`, ...r.reasons.map((x) => `    - ${x}`));
  }
  return lines.join("\n");
}

export function coverageMarkdown(rows: CoverageRow[], refused: ImportReport["refused"] = [], unserved: LiveSet[] = []): string {
  const out = ["| Level | Part | Format | Units | Sets | School sets |", "| --- | --- | --- | --- | --- | --- |"];
  for (const r of rows) out.push(`| ${r.level} | ${r.part} | ${r.format} | ${r.units} | ${r.sets === 0 ? "none" : r.sets} | ${r.school} |`);
  if (unserved.length) {
    out.push("", "Unserved sets", "", UNSERVED_NOTE, "", "| Level | Part | Format | Set |", "| --- | --- | --- | --- |");
    for (const s of unserved) out.push(`| ${s.level} | ${s.part} | ${s.format} | ${s.key} v${s.version} |`);
  }
  if (refused.length) {
    out.push("", "Refused files", "");
    for (const r of refused) out.push(`- ${r.key}`, ...r.reasons.map((x) => `  - ${x}`));
  }
  return out.join("\n") + "\n";
}

/** Live (APPROVED) sets of the organisation, from the database. */
export async function loadLiveSets(orgId: string): Promise<LiveSet[]> {
  const { db } = await import("@/db");
  return db
    .select({ key: teilSets.key, version: teilSets.version, level: teilSets.level, part: teilSets.part, format: teilSets.format, source: teilSets.source })
    .from(teilSets)
    .where(and(eq(teilSets.orgId, orgId), eq(teilSets.status, "APPROVED")))
    .orderBy(teilSets.level, teilSets.part, teilSets.key);
}

/** Live served sets per level, part and format; only one source when `source` is given (teil:audit compares before and after). */
export async function loadCoverageCounts(orgId: string, source?: TeilSetSource): Promise<Map<string, number>> {
  return coverageCounts(await loadLiveSets(orgId), source);
}
