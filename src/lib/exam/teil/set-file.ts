import { createHash } from "node:crypto";
import { z } from "zod";
import { canonicalJson } from "@/db/seed-bank/seed-key";
import { ITEM_PROBLEM_CODES } from "../validate";
import { ITEM_TYPES, type ImageRef, type ItemContent, type ItemKey, type ItemType } from "../types";
import { TEIL_WAIVABLE_ISSUES, type CheckableSet } from "./check";
import { TEIL_FORMATS, TEIL_LEVELS, type TeilFormat, type TeilLevel } from "./types";
import { TEIL_SET_SOURCES } from "./sources";

/*
 * A Teil set file: one JSON file per set, at <root>/<provider>/<exam>/<name>.set.json, media beside it in ./media/.
 * `content`, `key` and `rubric` are the bank's own ItemContent / ItemKey / ItemRubric, with one difference: wherever
 * the bank holds an ImageRef (choice option, matching target, writing or speaking picture) the file holds
 * { file, alt } pointing at a picture in the set's folder. The import turns each into a bank ImageRef.
 */

/** A media file of the set, as a path relative to the set file's folder. */
export type TeilMediaRef = { file: string; alt?: string };

/**
 * A picture of a stimulus. `card`: the heading line of the card of the body it is drawn in, exactly as written there
 * ("Text 3", "### Umfrage 2024"); without it, or when no card has that heading, it sits above the text.
 */
export type TeilStimulusImage = TeilMediaRef & { card?: string };

export type TeilSetFile = {
  schema: 1;
  /** Natural key of the set, e.g. "official/telc-b1-uebungstest-1/lesen-3". */
  key: string;
  level: TeilLevel;
  part: string;
  format: TeilFormat;
  source: "OFFICIAL" | "PUBLISHER" | "SCHOOL" | "AI";
  provider: string | null;
  sourceRef: { file: string; exam: string; part: string; pages?: string };
  licenseNote: string;
  title: string;
  instruction: string;
  stimuli: Array<{
    ref: string;
    title: string;
    body: string;
    topic?: string;
    images?: TeilStimulusImage[];
    audio?: { file: string };
    speakers?: Array<{ label: string; voice: "A" | "B" | "C" | "D" }>;
    maxPlays?: 1 | 2 | 3;
  }>;
  items: Array<{
    stimulus: string | null;
    type: ItemType;
    skillTag: string;
    prompt: string;
    content: unknown;
    key: unknown;
    rubric?: unknown;
    points?: number;
    explanation?: string;
  }>;
  /** Where the official key was read, e.g. "Lösungen p. 34". */
  answerSource: string;
  blind?: { agreed: boolean; solver: string; notes?: string };
  /**
   * A dialogue on an official card (format DIALOG only, plan 2026-12-04 step 6, D9): the key of the imported card set
   * whose prompt, instruction and pictures this dialogue repeats, and for an A/B card pair the partner's card set.
   */
  card?: { set: string; partnerSet?: string };
  /**
   * Item problem codes (validateItem) the lead accepted for this set, and for an OFFICIAL or PUBLISHER set the
   * template issue FORMAT_NOT_IN_PART: the set then goes into the bank unserved (`isServedTeilSet`).
   */
  waive?: string[];
};

const mediaRef = z.strictObject({ file: z.string().min(1), alt: z.string().optional() });
/** Only a stimulus picture may name the card it goes into. */
const stimulusImage = z.strictObject({ file: z.string().min(1), alt: z.string().optional(), card: z.string().trim().min(1).optional() });
const label = z.string().min(1);

const withImage = <T extends z.ZodRawShape>(shape: T) => z.looseObject({ ...shape, image: mediaRef.optional() });

/** The content shapes, checked far enough to walk the picture positions and count units. Item rules are validateItem's. */
const contentSchema = z.discriminatedUnion("kind", [
  z.looseObject({ kind: z.literal("CHOICE"), options: z.array(withImage({ id: label, text: z.string() })).min(1) }),
  z.looseObject({ kind: z.literal("TFNG"), statements: z.array(z.looseObject({ id: label, text: z.string() })).min(1) }),
  z.looseObject({ kind: z.literal("GAP"), gaps: z.array(z.looseObject({ id: label })).min(1) }),
  z.looseObject({
    kind: z.literal("MATCHING"),
    left: z.array(z.looseObject({ id: label, text: z.string() })).min(1),
    right: z.array(withImage({ id: label, text: z.string() })).min(1),
  }),
  z.looseObject({ kind: z.literal("SHORT_TEXT") }),
  z.looseObject({ kind: z.literal("WRITING"), images: z.array(mediaRef).optional() }),
  z.looseObject({ kind: z.literal("SPEAKING"), images: z.array(mediaRef).optional() }),
]);

const keySchema = z.looseObject({ kind: z.enum(["CHOICE", "TFNG", "GAP", "MATCHING", "SHORT_TEXT", "NONE", "DIALOG"]) });

const SET_KEY = /^[a-z0-9][a-z0-9/-]*$/;
const SET_KEY_MESSAGE = "must be lower case letters, digits, '-' and '/', starting with a letter or digit";

/** Where a DIALOG key in a file carries partner audio (`audioKey`, `audioMs`): only `pnpm bank:tts` writes those. */
function voicedLinePaths(key: unknown): Array<Array<string | number>> {
  const turns = (key as { kind?: unknown; turns?: unknown }).turns;
  if ((key as { kind?: unknown }).kind !== "DIALOG" || !Array.isArray(turns)) return [];
  const voiced = (line: unknown) => !!line && typeof line === "object" && ("audioKey" in line || "audioMs" in line);
  return turns.flatMap((t: { line?: unknown; alt?: { line?: unknown } } | null, k) => [
    ...(voiced(t?.line) ? [["turns", k, "line"]] : []),
    ...(voiced(t?.alt?.line) ? [["turns", k, "alt", "line"]] : []),
  ]);
}

const speakerSchema = z.strictObject({ label, voice: z.enum(["A", "B", "C", "D"]) });

const stimulusSchema = z
  .strictObject({
    ref: label,
    title: z.string(),
    body: z.string(),
    topic: z.string().optional(),
    images: z.array(stimulusImage).optional(),
    audio: z.strictObject({ file: z.string().min(1) }).optional(),
    speakers: z.array(speakerSchema).optional(),
    maxPlays: z.union([z.literal(1), z.literal(2), z.literal(3)]).optional(),
  })
  .superRefine((s, ctx) => {
    if (!s.speakers) return;
    const labels = new Set(s.speakers.map((p) => p.label));
    if (labels.size !== s.speakers.length) ctx.addIssue({ code: "custom", path: ["speakers"], message: "a speaker label is declared twice" });
    if (new Set(s.speakers.map((p) => p.voice)).size !== s.speakers.length) {
      ctx.addIssue({ code: "custom", path: ["speakers"], message: "two speakers share a voice" });
    }
    for (const line of s.body.split("\n").filter((l) => l.trim())) {
      const who = line.slice(0, Math.max(0, line.indexOf(":")));
      if (!labels.has(who)) {
        ctx.addIssue({ code: "custom", path: ["body"], message: `line does not start with a declared speaker: "${line.slice(0, 40)}"` });
        break;
      }
    }
  });

const itemSchema = z.strictObject({
  stimulus: z.string().min(1).nullable(),
  type: z.enum(ITEM_TYPES),
  skillTag: z.string().min(1),
  prompt: z.string(),
  content: contentSchema,
  key: keySchema,
  rubric: z.looseObject({}).optional(),
  points: z.number().int().min(1).optional(),
  explanation: z.string().optional(),
});

export const teilSetFileSchema: z.ZodType<TeilSetFile> = z
  .strictObject({
    schema: z.literal(1),
    key: z.string().regex(SET_KEY, SET_KEY_MESSAGE),
    level: z.enum(TEIL_LEVELS),
    part: z.string().min(1),
    format: z.enum(TEIL_FORMATS),
    source: z.enum(TEIL_SET_SOURCES),
    provider: z.string().min(1).nullable(),
    sourceRef: z.strictObject({ file: z.string().min(1), exam: z.string().min(1), part: z.string().min(1), pages: z.string().optional() }),
    licenseNote: z.string(),
    title: z.string().min(1),
    instruction: z.string(),
    stimuli: z.array(stimulusSchema),
    items: z.array(itemSchema),
    answerSource: z.string().min(1),
    blind: z.strictObject({ agreed: z.boolean(), solver: z.string().min(1), notes: z.string().optional() }).optional(),
    waive: z.array(z.enum([...ITEM_PROBLEM_CODES, ...TEIL_WAIVABLE_ISSUES])).optional(),
    card: z.strictObject({ set: z.string().regex(SET_KEY, SET_KEY_MESSAGE), partnerSet: z.string().regex(SET_KEY, SET_KEY_MESSAGE).optional() }).optional(),
  })
  .superRefine((f, ctx) => {
    if (f.card && f.format !== "DIALOG") ctx.addIssue({ code: "custom", path: ["card"], message: "card belongs to a DIALOG set only" });
    f.items.forEach((item, i) => {
      for (const at of voicedLinePaths(item.key)) {
        ctx.addIssue({ code: "custom", path: ["items", i, "key", ...at], message: "a partner line has audioKey or audioMs: audio is made by bank:tts, never written in a set file" });
      }
    });
    if ((f.source === "AI" || f.source === "SCHOOL") && f.waive?.some((c) => (TEIL_WAIVABLE_ISSUES as readonly string[]).includes(c))) {
      ctx.addIssue({ code: "custom", path: ["waive"], message: `a ${f.source} set cannot waive FORMAT_NOT_IN_PART: only an OFFICIAL or PUBLISHER set goes into the bank unserved` });
    }
    const seen = new Set<string>();
    f.stimuli.forEach((s, i) => {
      if (seen.has(s.ref)) ctx.addIssue({ code: "custom", path: ["stimuli", i, "ref"], message: `stimulus ref "${s.ref}" is used twice` });
      seen.add(s.ref);
    });
  }) as unknown as z.ZodType<TeilSetFile>;

export function parseTeilSetFile(json: unknown): { ok: true; file: TeilSetFile } | { ok: false; errors: string[] } {
  const r = teilSetFileSchema.safeParse(json);
  if (r.success) return { ok: true, file: r.data };
  return { ok: false, errors: r.error.issues.map((i) => `${i.path.length ? i.path.join(".") : "(file)"}: ${i.message}`) };
}

type RawContent = { kind?: string; options?: Array<{ image?: TeilMediaRef }>; right?: Array<{ image?: TeilMediaRef }>; images?: TeilMediaRef[] };

/**
 * Walks the picture positions of an item's content (choice options, matching targets, task pictures) and returns a
 * copy with each { file, alt } replaced by `toImage(ref)`. Everything else is kept as it is.
 */
export function mapContentImages(content: unknown, toImage: (ref: TeilMediaRef) => ImageRef): ItemContent {
  const c = content as RawContent;
  const swap = <T extends { image?: TeilMediaRef }>(rows: T[]) =>
    rows.map(({ image, ...rest }) => (image ? { ...rest, image: toImage(image) } : rest));
  switch (c.kind) {
    case "CHOICE":
      return { ...c, options: swap(c.options ?? []) } as unknown as ItemContent;
    case "MATCHING":
      return { ...c, right: swap(c.right ?? []) } as unknown as ItemContent;
    case "WRITING":
    case "SPEAKING":
      return { ...c, ...(c.images ? { images: c.images.map(toImage) } : {}) } as unknown as ItemContent;
    default:
      return content as ItemContent;
  }
}

/** Pictures inside item content are written as { file, alt } where the bank has an ImageRef; this lists every media path of the file. */
export function mediaFilesOf(file: TeilSetFile): string[] {
  const out = new Set<string>();
  for (const s of file.stimuli) {
    for (const img of s.images ?? []) out.add(img.file);
    if (s.audio) out.add(s.audio.file);
  }
  for (const item of file.items) {
    mapContentImages(item.content, (ref) => {
      out.add(ref.file);
      return { storageKey: "", w: 0, h: 0, alt: ref.alt ?? "" };
    });
  }
  return [...out];
}

/** Why a media path is unusable: absolute, outside the set's folder ("..") or missing. Empty when all is well. */
export function mediaProblems(file: TeilSetFile, exists: (relPath: string) => boolean): string[] {
  const problems: string[] = [];
  for (const rel of mediaFilesOf(file)) {
    const segments = rel.split(/[\\/]/);
    if (rel.startsWith("/") || rel.startsWith("\\") || /^[A-Za-z]:/.test(rel)) problems.push(`media path "${rel}" is absolute; use a path inside the set's folder`);
    else if (segments.includes("..")) problems.push(`media path "${rel}" leaves the set's folder`);
    else if (!exists(rel)) problems.push(`media file "${rel}" does not exist`);
  }
  return problems;
}

/** sha256 of the canonical JSON without `blind` (the blind solve is a review of the content, not content). */
export function setContentHash(file: TeilSetFile): string {
  const { blind: _blind, ...content } = file;
  void _blind;
  return createHash("sha256").update(canonicalJson(content)).digest("hex");
}

/** The set as the template checker reads it. `audioSeconds` is keyed by the recording's file path. */
export function toCheckable(file: TeilSetFile, audioSeconds: Record<string, number>): CheckableSet {
  return {
    level: file.level,
    part: file.part,
    format: file.format,
    source: file.source,
    card: !!file.card,
    stimuli: file.stimuli.map((s) => ({
      ref: s.ref,
      body: s.body,
      maxPlays: s.maxPlays ?? null,
      hasRecording: !!s.audio,
      hasScript: s.body.trim().length > 0 && (s.speakers?.length ?? 0) > 0,
      seconds: s.audio ? (audioSeconds[s.audio.file] ?? null) : null,
    })),
    items: file.items.map((i) => ({
      type: i.type,
      skillTag: i.skillTag,
      content: i.content as ItemContent,
      key: i.key as ItemKey,
      stimulus: i.stimulus,
    })),
  };
}
