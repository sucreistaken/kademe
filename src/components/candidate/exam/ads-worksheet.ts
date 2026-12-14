import { withMatch } from "./match-targets";
import { nextEmptyRow } from "./match-ui";

/**
 * The situations-to-adverts worksheet (B1 Lesen 2, UX review 2026-12-14): every situation is a row with an answer
 * slot, one row is current, and a pick on an advert (or "no ad fits") answers the current row.
 */

/**
 * The answer after a pick for the current situation, and the row that becomes current. Picking what the row already
 * holds takes it back (the row stays current). Otherwise the row gets the choice and the next row WITHOUT a choice
 * becomes current; when every other row is filled, `next` is null: the current row stays and nothing jumps. So a
 * repeated click never walks through rows that already hold an answer.
 */
export function pickForSituation(
  matches: Readonly<Record<string, string>>,
  rowIds: readonly string[],
  rowId: string,
  targetId: string,
): { matches: Record<string, string>; next: string | null } {
  if (matches[rowId] === targetId) return { matches: withMatch({ ...matches }, rowId, null), next: null };
  const after = withMatch({ ...matches }, rowId, targetId);
  const next = nextEmptyRow(rowIds, after, rowId);
  return { matches: after, next: next === rowId ? null : next };
}

/** The answer with one situation's choice removed (the "×" on a filled slot). */
export function clearSituation(matches: Readonly<Record<string, string>>, rowId: string): Record<string, string> {
  return withMatch({ ...matches }, rowId, null);
}

/** What a situation's slot shows: "?" while empty, "–" for "no ad fits", else the advert's letter. */
export function slotMark(chosen: { badge: string } | null | undefined, noneId: string | null | undefined, chosenId: string | undefined): string {
  if (!chosen || !chosenId) return "?";
  if (chosenId === noneId) return "–";
  return chosen.badge;
}

/**
 * The words of the "no ad fits" choice without the placeholder badge a set may print before them
 * ("–: keine passende Anzeige" reads "keine passende Anzeige").
 */
export function noneWording(label: string): string {
  const bare = label.trim().replace(/^[\p{L}\p{N}–-]\s*[:).]\s*/u, "");
  return bare || label.trim();
}
