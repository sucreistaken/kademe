/**
 * The word bank ("Kasten": one shared box of words, each used once) as pure rules, so they are tested without a
 * browser: which box word sits in which gap, what a click on a box word does to the current gap, the box's letters and
 * whether the instruction already says the "each word once" rule.
 */

import { nextAfterPick } from "./cloze-model";

/**
 * Which pool word sits in which gap. A word that stands twice in the pool (it fits two gaps) is two words: each placed
 * copy is one index. A stored answer no pool word matches is left out.
 */
export function poolPlacement(pool: string[], gapIds: string[], gaps: Record<string, string> | undefined) {
  const used = new Set<number>();
  const at = new Map<string, number>();
  for (const id of gapIds) {
    const v = gaps?.[id];
    if (!v || !v.trim()) continue;
    const idx = pool.findIndex((p, i) => p === v && !used.has(i));
    if (idx >= 0) {
      used.add(idx);
      at.set(id, idx);
    }
  }
  return { used, at };
}

/**
 * A click on box word `idx` while gap `current` is the current gap, with the same rules the floating panel had:
 * - the current gap's own word again empties that gap (an empty answer is never stored as "") and it stays current;
 * - a word another gap holds moves here (every word is used once), that gap is emptied;
 * - after a placement the next EMPTY gap becomes current (wrapping round); `next` is null when no other gap is empty, so
 *   nothing jumps while the student looks things over.
 */
export function bankPick(
  pool: readonly string[],
  order: readonly string[],
  gaps: Readonly<Record<string, string>> | undefined,
  current: string,
  idx: number,
): { gaps: Record<string, string>; next: string | null } {
  const next = { ...(gaps ?? {}) };
  if (idx < 0 || idx >= pool.length) return { gaps: next, next: null };
  const placement = poolPlacement([...pool], [...order], gaps);
  if (placement.at.get(current) === idx) {
    delete next[current];
    return { gaps: next, next: null };
  }
  const holder = order.find((id) => placement.at.get(id) === idx);
  if (holder && holder !== current) delete next[holder];
  next[current] = pool[idx];
  const after = nextAfterPick(order, next, current);
  return { gaps: next, next: after === current ? null : after };
}

/** The box's letter for word `idx`: "a" for the first, as in "Kasten (a-o)". */
export const bankLetter = (idx: number): string => String.fromCharCode(97 + (idx % 26));

/**
 * Whether the box words carry letters: when an instruction names the box by letters ("aus dem Kasten (a-o)", "Wörter
 * a bis o"), the box shows them, so the text and the screen say the same. Otherwise the words stand alone.
 */
export function bankHasLetters(texts: ReadonlyArray<string | undefined>): boolean {
  return texts.some((t) => !!t && /\(\s*a\s*[-–]\s*[b-z]\s*\)|\ba\s+bis\s+[b-z]\b/iu.test(t));
}

/**
 * Whether an instruction already says that every word is used once or that some are left over ("Jedes Wort passt nur
 * in eine Lücke", "einige Wörter bleiben übrig"): then the box does not say it again.
 */
export function saysOnceRule(texts: ReadonlyArray<string | undefined>): boolean {
  return texts.some((t) => !!t && /nur\s+(in\s+)?eine[mnr]?\s+Lücke|nur\s+einmal|übrig/iu.test(t));
}
