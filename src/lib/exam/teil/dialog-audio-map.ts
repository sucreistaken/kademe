import { z } from "zod";
import type { ItemKey } from "../types";

/**
 * A map of the recorded dialogue partner lines of live Teil sets, so the audio made on one database (with whatever
 * voice made it: Gemini, or the ElevenLabs lines of six A2/B1 dialogues) can be written into another database that
 * imported the same set files, without voicing anything again. Used by `pnpm teil:dialog-audio` at go-live.
 *
 * A line is found by the set's key and content hash (the same file imported twice gives the same hash), the item's
 * place in the set, the turn (from 0, as `bank:tts` counts it) and DEFAULT / ALT; its text must still be the text that
 * was voiced. A line that already has audio keeps it (the same rule as `bank:tts`).
 */

export const DIALOG_AUDIO_MAP_SCHEMA = 1;

const lineSchema = z
  .object({
    set: z.string().min(1),
    contentHash: z.string().min(1),
    item: z.number().int().min(0),
    turn: z.number().int().min(0),
    which: z.enum(["DEFAULT", "ALT"]),
    say: z.string().min(1),
    audioKey: z.string().regex(/^bank\/audio\/[A-Za-z0-9._-]+$/),
    audioMs: z.number().int().positive().optional(),
  })
  .strict();

const mapSchema = z.object({ schema: z.literal(DIALOG_AUDIO_MAP_SCHEMA), lines: z.array(lineSchema) }).strict();

export type DialogAudioLine = z.infer<typeof lineSchema>;
export type DialogAudioMap = z.infer<typeof mapSchema>;

/** A dialogue item of a live Teil set, as read from the database. */
export type DialogItemRow = { itemId: string; setKey: string; contentHash: string; teilOrder: number | null; key: ItemKey | null };

/** A line to write: the item, the turn and which line, and the audio. */
export type DialogAudioWrite = { itemId: string; turn: number; which: "DEFAULT" | "ALT"; audioKey: string; audioMs: number | null; label: string };

export type DialogAudioPlan = {
  /** Lines without audio that get the mapped audio. */
  write: DialogAudioWrite[];
  /** Lines that already have exactly the mapped audio. */
  same: number;
  /** Lines that already have other audio: left as they are, listed. */
  kept: string[];
  /** Map lines with no matching live set, item, turn or text: nothing is written for them, listed. */
  unmatched: string[];
};

const label = (l: Pick<DialogAudioLine, "set" | "item" | "turn" | "which">) =>
  `${l.set} item ${l.item + 1} turn ${l.turn + 1}${l.which === "ALT" ? " alternative" : ""}`;

function lineOf(key: ItemKey | null, turn: number, which: "DEFAULT" | "ALT") {
  if (key?.kind !== "DIALOG" || !Array.isArray(key.turns)) return undefined;
  const t = key.turns[turn];
  return which === "ALT" ? t?.alt?.line : t?.line;
}

/** Every voiced partner line of the given dialogue items, in set, item and script order. */
export function exportDialogAudio(rows: DialogItemRow[]): DialogAudioMap {
  const lines: DialogAudioLine[] = [];
  const sorted = [...rows].sort((a, b) => a.setKey.localeCompare(b.setKey) || (a.teilOrder ?? 0) - (b.teilOrder ?? 0));
  for (const r of sorted) {
    if (r.key?.kind !== "DIALOG" || !Array.isArray(r.key.turns)) continue;
    r.key.turns.forEach((t, turn) => {
      for (const [which, line] of [["DEFAULT", t?.line], ["ALT", t?.alt?.line]] as const) {
        if (!line?.audioKey) continue;
        lines.push({
          set: r.setKey,
          contentHash: r.contentHash,
          item: r.teilOrder ?? 0,
          turn,
          which,
          say: line.say,
          audioKey: line.audioKey,
          ...(typeof line.audioMs === "number" ? { audioMs: line.audioMs } : {}),
        });
      }
    });
  }
  return { schema: DIALOG_AUDIO_MAP_SCHEMA, lines };
}

/** The map file, checked. */
export function parseDialogAudioMap(raw: unknown): { ok: true; map: DialogAudioMap } | { ok: false; errors: string[] } {
  const r = mapSchema.safeParse(raw);
  if (!r.success) return { ok: false, errors: r.error.issues.map((i) => `${i.path.join(".") || "(file)"}: ${i.message}`) };
  return { ok: true, map: r.data };
}

/** What applying the map to these dialogue items would do. Pure. */
export function planDialogAudio(map: DialogAudioMap, rows: DialogItemRow[]): DialogAudioPlan {
  const byPlace = new Map(rows.map((r) => [`${r.setKey}\u0000${r.contentHash}\u0000${r.teilOrder ?? 0}`, r]));
  const plan: DialogAudioPlan = { write: [], same: 0, kept: [], unmatched: [] };
  for (const l of map.lines) {
    const row = byPlace.get(`${l.set}\u0000${l.contentHash}\u0000${l.item}`);
    if (!row) {
      plan.unmatched.push(`${label(l)}: no live set with this key and content hash`);
      continue;
    }
    const line = lineOf(row.key, l.turn, l.which);
    if (!line) {
      plan.unmatched.push(`${label(l)}: the item has no such line`);
      continue;
    }
    if (line.say !== l.say) {
      plan.unmatched.push(`${label(l)}: the line's text differs from the one voiced`);
      continue;
    }
    if (line.audioKey === l.audioKey) plan.same++;
    else if (line.audioKey) plan.kept.push(`${label(l)}: already has ${line.audioKey}, kept`);
    else plan.write.push({ itemId: row.itemId, turn: l.turn, which: l.which, audioKey: l.audioKey, audioMs: l.audioMs ?? null, label: label(l) });
  }
  return plan;
}
