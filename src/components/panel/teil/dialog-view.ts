import type { TranscriptWord } from "@/db/schema/types";
import type { managerT } from "@/i18n/manager";
import type { PanelLocale } from "@/i18n/locale";
import { intlTag } from "@/lib/format";
import { dialogLine } from "@/lib/exam/teil/dialog";
import type { DialogBranchReason, ItemAnswer, ItemSnapshot } from "@/lib/exam/types";

/*
 * A dialogue answer as the teacher reads it (plan 2026-12-04 step 6, P4.2): per turn the line the partner actually said
 * (the stored decision picks default or alternative from the script), why, how long the decision took, and the
 * candidate's answer (recording with transcript, typed text, or nothing). Pure: the page passes what `loadResultView`
 * loaded. Teacher panel only; nothing here reaches a candidate.
 */

type T = ReturnType<typeof managerT>;

export type DialogAnswerView =
  | {
      kind: "RECORDING";
      src: string | null;
      text: string;
      words: TranscriptWord[];
      noSpeech: boolean;
      /** The stored length is zero: nothing to play, so the page says "recording empty" instead of a 0:00 player. */
      empty: boolean;
    }
  | { kind: "TYPED"; text: string }
  | { kind: "NONE" };

export type DialogTurnView = {
  /** 0-based turn index. */
  index: number;
  /** The partner's name (`content.dialog.partner`). */
  partner: string;
  /** The line that played before this turn's answer; null when the turn was never served. */
  say: string | null;
  lineKind: "DEFAULT" | "ALT" | null;
  reason: DialogBranchReason | null;
  /** What the decision read: the previous turn's transcript, its typed text, or nothing. */
  from: "TRANSCRIPT" | "TYPED" | null;
  /** Milliseconds the decision waited for a transcription; null when it made no call (no alternative, typed, no answer). */
  ms: number | null;
  /** The line could not be played twice and was shown as text (D7). */
  shownAsText: boolean;
  answer: DialogAnswerView;
};

export type DialogViewInput = {
  snapshot: ItemSnapshot;
  answer: ItemAnswer | null;
  /** Signed URLs by media asset id (only playable recordings have one). */
  mediaUrls: Record<string, string>;
  transcripts: ReadonlyArray<{ mediaAssetId: string; text: string; words: TranscriptWord[] | null }>;
  /** Stored length in milliseconds by media asset id; null or missing when unknown (then the player stays). */
  durations?: Readonly<Record<string, number | null>>;
};

/** A transcription was attempted for the decision: it read a transcript, or it ran out of time or failed. */
const calledTranscriber = (from: DialogTurnView["from"], reason: DialogBranchReason) => from === "TRANSCRIPT" || reason === "TIMEOUT" || reason === "STT_FAILED";

/** The turns of a dialogue answer in script order, or null when the item is no dialogue (a monologue keeps its own view). */
export function dialogTurnsView(input: DialogViewInput): DialogTurnView[] | null {
  const { snapshot, answer } = input;
  // Read defensively: a snapshot fixture or a damaged row may lack content or key, and a monologue must still render.
  const content = snapshot.content as ItemSnapshot["content"] | undefined;
  const key = snapshot.key as ItemSnapshot["key"] | undefined;
  if (content?.kind !== "SPEAKING" || !content.dialog || key?.kind !== "DIALOG") return null;
  const partnerName = content.dialog.partner;
  const transcriptOf = new Map(input.transcripts.map((x) => [x.mediaAssetId, x]));
  return key.turns.map((_, index): DialogTurnView => {
    const turn = answer?.turns?.[index] ?? undefined;
    const decision = turn?.partner;
    let view: DialogAnswerView = { kind: "NONE" };
    if (turn?.mediaAssetId) {
      const tr = transcriptOf.get(turn.mediaAssetId);
      const text = tr?.text.trim() ?? "";
      const empty = input.durations?.[turn.mediaAssetId] === 0;
      view = { kind: "RECORDING", src: input.mediaUrls[turn.mediaAssetId] ?? null, text, words: tr?.words ?? [], noSpeech: !!tr && !text, empty };
    } else if (turn?.text?.trim()) {
      view = { kind: "TYPED", text: turn.text.trim() };
    }
    return {
      index,
      partner: partnerName,
      say: decision ? dialogLine(key, index, decision.line).say : null,
      lineKind: decision?.line ?? null,
      reason: decision?.reason ?? null,
      from: decision?.from ?? null,
      ms: decision && calledTranscriber(decision.from, decision.reason) ? decision.ms : null,
      shownAsText: !!decision?.shownAsText,
      answer: view,
    };
  });
}

/**
 * The engine's account of a partner line: which line played and why ("Alternative · Treffer, 1,8 s"), and whether it
 * was shown as text. Null when there is nothing to say: a turn without an alternative plays its only line. The page
 * keeps it out of sight, in the tooltip of the partner's name (`dialogTurnTitle`); the visible line is `dialogTurnNote`.
 */
export function dialogTurnMeta(turn: DialogTurnView, t: T, locale: PanelLocale): string | null {
  if (!turn.lineKind || !turn.reason) return null;
  const parts: string[] = [];
  if (turn.reason !== "NO_ALT") {
    const why = [t(`teilPanel.dialogReason${turn.reason}`)];
    if (turn.from === "TYPED") why.push(t("teilPanel.dialogFromTyped"));
    if (turn.ms !== null) {
      const s = new Intl.NumberFormat(intlTag(locale), { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(turn.ms / 1000);
      why.push(t("teilPanel.dialogSeconds", { s }));
    }
    parts.push(t(`teilPanel.dialogLine${turn.lineKind}`), why.join(", "));
  }
  if (turn.shownAsText) parts.push(t("teilPanel.dialogShownAsText"));
  return parts.length ? parts.join(" · ") : null;
}

/** The tooltip of a partner line: the engine's account with the reason code ("Alternative · Treffer, 1,8 s (MATCH)"). */
export function dialogTurnTitle(turn: DialogTurnView, t: T, locale: PanelLocale): string | null {
  const meta = dialogTurnMeta(turn, t, locale);
  if (!meta) return null;
  return turn.reason && turn.reason !== "NO_ALT" ? `${meta} (${turn.reason})` : meta;
}

/**
 * The one plain line under a partner line, or null. A default line chosen the normal way says nothing; the second
 * path says it followed the previous answer; a default line taken because the previous answer could not be read in
 * time says so; a line shown as text says so. Never a rule phrase, a reason code or a time.
 */
export function dialogTurnNote(turn: DialogTurnView, t: T): string | null {
  if (!turn.lineKind || !turn.reason) return null;
  const parts: string[] = [];
  if (turn.lineKind === "ALT") parts.push(t("teilPanel.dialogNoteALT"));
  else if (turn.reason === "TIMEOUT" || turn.reason === "STT_FAILED") parts.push(t("teilPanel.dialogNoteFALLBACK"));
  if (turn.shownAsText) parts.push(t("teilPanel.dialogNoteShownAsText"));
  return parts.length ? parts.join(" ") : null;
}
