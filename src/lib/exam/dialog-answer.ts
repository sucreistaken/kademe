import type { DialogPartnerTurn, DialogTurnAnswer, ItemAnswer, LiveGoalMet } from "./types";

/*
 * A dialogue answer's turns (plan 2026-12-04 step 6, F2), shared by the server and the candidate's browser: which
 * recordings an answer holds, which turn is open, and the three changes the server makes to a turn. Each change returns
 * a new answer, or the same object when nothing changes, so a caller can skip the write. The request and response
 * shapes of the two dialogue routes live here too.
 */

const turnAt = (answer: ItemAnswer | null | undefined, turn: number): DialogTurnAnswer | undefined => answer?.turns?.[turn] ?? undefined;

/** Every recording of an answer: the monologue's `mediaAssetId`, then each turn's, in turn order, without repeats. */
export function answerMediaIds(answer: ItemAnswer | null | undefined): string[] {
  const ids = [answer?.mediaAssetId, ...(answer?.turns ?? []).map((t) => t?.mediaAssetId)];
  return [...new Set(ids.filter((id): id is string => typeof id === "string" && id.length > 0))];
}

/** A turn is closed by a recording, a non-empty typed text or a close without anything (`closedEmpty`). */
export function dialogTurnClosed(t: DialogTurnAnswer | undefined): boolean {
  return !!t && (!!t.mediaAssetId || !!t.text?.trim() || !!t.closedEmpty);
}

/**
 * The first turn of `turns` that is not closed, or null when every turn is. `from`: the turns before it are known
 * closed elsewhere (the server's open turn in the browser's payload) and are not looked at.
 */
export function nextOpenTurn(answer: ItemAnswer | null | undefined, turns: number, from = 0): number | null {
  for (let k = Math.max(0, from); k < turns; k++) if (!dialogTurnClosed(turnAt(answer, k))) return k;
  return null;
}

/** The candidate answered something: some turn has a recording or a non-empty typed text. */
export function hasDialogAnswer(answer: ItemAnswer | null | undefined): boolean {
  return (answer?.turns ?? []).some((t) => !!t?.mediaAssetId || !!t?.text?.trim());
}

/** A copy of the answer with turn `turn` replaced; earlier missing turns become `{}`. */
function withTurn(answer: ItemAnswer, turn: number, next: DialogTurnAnswer): ItemAnswer {
  const turns: DialogTurnAnswer[] = Array.from({ length: Math.max(answer.turns?.length ?? 0, turn + 1) }, (_, k) => answer.turns?.[k] ?? {});
  turns[turn] = next;
  return { ...answer, turns };
}

/**
 * Stores the partner's decision for a turn. A decision already stored wins (never re-rolled): only `serves` (the
 * larger count) and `shownAsText` (once true, stays true) move.
 */
export function withTurnPartner(answer: ItemAnswer, turn: number, partner: DialogPartnerTurn): ItemAnswer {
  const t = turnAt(answer, turn) ?? {};
  const existing = t.partner;
  if (!existing) return withTurn(answer, turn, { ...t, partner: { ...partner } });
  const serves = Math.max(existing.serves, partner.serves);
  const shownAsText = !!existing.shownAsText || !!partner.shownAsText;
  if (serves === existing.serves && shownAsText === !!existing.shownAsText) return answer;
  return withTurn(answer, turn, { ...t, partner: { ...existing, serves, ...(shownAsText ? { shownAsText: true } : {}) } });
}

/** Stores the model's goal marker on a stored move (teacher only); unchanged without a stored move or with the same marker. */
export function withMoveGoal(answer: ItemAnswer, turn: number, goalMet: LiveGoalMet): ItemAnswer {
  const t = turnAt(answer, turn);
  if (!t?.partner || t.partner.goalMet === goalMet) return answer;
  return withTurn(answer, turn, { ...t, partner: { ...t.partner, goalMet } });
}

/** Marks a live move's text as asked for ("Show text", B2 and C1); unchanged when already marked or not stored. */
export function withMoveTextShown(answer: ItemAnswer, turn: number): ItemAnswer {
  const t = turnAt(answer, turn);
  if (!t?.partner || t.partner.textShown) return answer;
  return withTurn(answer, turn, { ...t, partner: { ...t.partner, textShown: true } });
}

/**
 * Attaches a turn's recording and clears `closedEmpty`. The first recording of a turn stays: with another one already
 * attached, the answer is unchanged (one take per turn, D5).
 */
export function withTurnRecording(answer: ItemAnswer, turn: number, mediaAssetId: string): ItemAnswer {
  const t = turnAt(answer, turn) ?? {};
  if (t.mediaAssetId) return answer;
  const { closedEmpty: _closed, ...rest } = t;
  void _closed;
  return withTurn(answer, turn, { ...rest, mediaAssetId });
}

/**
 * Closes a turn without a recording: with the typed text, or as empty (`closedEmpty`) when the text is null or blank.
 * Unchanged when the turn is already closed (a recording, a text or an empty close), so a repeated close is harmless
 * and never overwrites an answer.
 */
export function withTurnClosed(answer: ItemAnswer, turn: number, text: string | null): ItemAnswer {
  const t = turnAt(answer, turn) ?? {};
  if (dialogTurnClosed(t)) return answer;
  const { closedEmpty: _closed, text: _text, ...rest } = t;
  void _closed;
  void _text;
  return withTurn(answer, turn, text?.trim() ? { ...rest, text } : { ...rest, closedEmpty: true });
}

/** Candidate route (POST, below `/api/c/<token>`): decide and serve the partner's line of a turn. */
export const DIALOG_TURN_PATH = "/exam/dialog/turn";
/** Candidate route (POST, below `/api/c/<token>`): close a turn without a recording. */
export const DIALOG_CLOSE_PATH = "/exam/dialog/close";
/** Candidate route (POST, below `/api/c/<token>`): a live move's text, for "Show text" at B2 and C1 (logged). */
export const DIALOG_TEXT_PATH = "/exam/dialog/text";

/** `failedLoad`: the line of an earlier serve could not be played (after two serves the line comes as text). */
export type DialogTurnRequest = { sectionPosition: number; sequence: number; turn: number; failedLoad?: boolean };
/** `text`: the typed answer after a failed recording; absent for "go on without an answer". */
export type DialogCloseRequest = { sectionPosition: number; sequence: number; turn: number; text?: string };
/**
 * `src`: a signed URL of the line's audio, or null; `text`: the line as text only after two failed serves (D7); both
 * null when the line was already served twice (the candidate goes straight to answering).
 */
export type DialogTurnResponse = {
  turn: number;
  turns: number;
  answerSeconds: number;
  src: string | null;
  text: string | null;
  servesLeft: number;
  /** A live partner's move (spec 2026-12-11); absent on a scripted dialogue. */
  live?: DialogLiveTurn;
};

/**
 * What the candidate's screen needs of a live move: the step it asks for (0 based) of `steps`, the step's "Now: ..."
 * line in the candidate's language, the line's text to show with its audio (A1 to B1; null at B2 and C1, where "Show
 * text" asks for it), the silence that ends the answer by itself, and `end` once the conversation is over (no line).
 */
export type DialogLiveTurn = { step: number; steps: number; doNow: string | null; say: string | null; showText: boolean; endSilenceMs: number; end: boolean };
export type DialogTextRequest = { sectionPosition: number; sequence: number; turn: number };
export type DialogTextResponse = { text: string };

export const DIALOG_ERROR_CODES = ["NOT_A_DIALOG", "TURN_OUT_OF_RANGE", "TURN_NOT_READY", "TURN_NOT_SERVED", "TURN_HAS_RECORDING", "NO_AUDIO", "NOT_AUDIO"] as const;
export type DialogErrorCode = (typeof DIALOG_ERROR_CODES)[number];
