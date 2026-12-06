/*
 * Official tasks the import split in two (lead, 2026-12-07). Some official listening tasks ask two questions per clip
 * (Goethe / ÖSD B1 Hören 1: per text one true/false and one a/b/c; Goethe B2 Hören 1 alike). The import stores such a
 * task as two sets of one level and part, one per format, with the same key but for a trailing `-<format>` segment
 * (`.../hoeren-1-tf`, `.../hoeren-1-mc3`), and the same clips. The part serves one of the formats; the other half
 * is its partner and rides along with it whenever the draw picks the served half, so the candidate meets the task
 * whole ("Zu jedem Text lösen Sie zwei Aufgaben").
 *
 * A served set whose instruction promises more tasks per text than it holds and that has no partner (the other half
 * was never imported) is drawn only when nothing else is left (`promiseShortfall`). Pure: the database side is
 * `loadServableSets` (src/server/teil-sets.ts).
 */

/** What the partner rule reads of a set. */
export type PartnerSet = { key: string; level: string; part: string; format: string };

/** The ways a format can end a key: `-tf`, `-mc3`, `-sentence_gap` or `-sentence-gap`. */
const suffixesOf = (format: string): string[] => {
  const lower = format.toLowerCase();
  return [...new Set([lower, lower.replace(/_/g, "-")])];
};

/** The key without its trailing `-<format>` segment (`.../hoeren-1-tf` gives `.../hoeren-1`), or null when the key does not end in its own format. */
export function partnerBaseKey(set: Pick<PartnerSet, "key" | "format">): string | null {
  for (const suffix of suffixesOf(set.format)) {
    const tail = `-${suffix}`;
    if (set.key.length > tail.length && set.key.endsWith(tail)) return set.key.slice(0, -tail.length);
  }
  return null;
}

/** Two halves of one task: same level and part, different formats, keys equal but for the trailing format segment. */
export function arePartners(a: PartnerSet, b: PartnerSet): boolean {
  if (a.level !== b.level || a.part !== b.part || a.format === b.format) return false;
  const base = partnerBaseKey(a);
  return base !== null && base === partnerBaseKey(b);
}

/**
 * The sets that ride along with a drawn set: its other halves whose format the part does not serve (`partFormats`:
 * the part's component formats; a half of a served format is drawn by its own component), in key order.
 */
export function partnersOf<T extends PartnerSet>(set: PartnerSet, candidates: readonly T[], partFormats: readonly string[]): T[] {
  return candidates
    .filter((c) => !partFormats.includes(c.format) && arePartners(set, c))
    .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
}

/**
 * The first task number the source prints for a set (`source_ref.part`: "Hören Teil 1 (Richtig/Falsch: Aufgaben 1, 3,
 * 5, 7, 9)" gives 1, "Hörverstehen, Aufgabe 6" gives 6), so the two halves of a task ask in the book's order on each
 * clip. Null when the reference names no task number.
 */
export function firstTaskNumber(sourceRef: unknown): number | null {
  const part = sourceRef && typeof sourceRef === "object" ? (sourceRef as { part?: unknown }).part : undefined;
  if (typeof part !== "string") return null;
  const m = /(?:^|[^\p{L}])aufgaben?\s+(\d+)/iu.exec(part);
  return m ? Number.parseInt(m[1], 10) : null;
}

const NUMBER_WORDS: Readonly<Record<string, number>> ={ zwei: 2, drei: 3, vier: 4, fünf: 5, fuenf: 5, sechs: 6 };
const NUMBER = "(zwei|drei|vier|fünf|fuenf|sechs|\\d+)";
const TASKS = "(?:aufgaben|fragen)";
/** "Zu jedem Text lösen Sie zwei Aufgaben", "Zu jedem Abschnitt gibt es zwei Aufgaben", "zu jeder Anzeige gibt es je 2 Fragen". */
const PER_TEXT = new RegExp(`(?:^|[^\\p{L}])zu\\s+jede[mrn]\\s+[\\p{L}-]+\\s+(?:gibt\\s+es|lösen\\s+sie|beantworten\\s+sie|bearbeiten\\s+sie)\\s+(?:je\\s+)?${NUMBER}\\s+${TASKS}(?![\\p{L}])`, "iu");
/** "Sie lesen drei Anzeigen. Dazu gibt es je 2 Fragen." */
const EACH = new RegExp(`(?:^|[^\\p{L}])(?:dazu|hierzu)\\s+gibt\\s+es\\s+je\\s+${NUMBER}\\s+${TASKS}(?![\\p{L}])`, "iu");

/** How many tasks the instruction promises per text, recording or section ("zwei Aufgaben" per Text), or null when it promises no number per text. */
export function promisedTasksPerText(instruction: string): number | null {
  const text = instruction.replace(/\s+/gu, " ");
  const m = PER_TEXT.exec(text) ?? EACH.exec(text);
  if (!m) return null;
  const word = m[1].toLowerCase();
  const n = NUMBER_WORDS[word] ?? Number.parseInt(word, 10);
  return Number.isFinite(n) ? n : null;
}

/** A set that promises more tasks per text than any of its texts holds: what it promises and the most one text holds. */
export type PromiseShortfall = { promised: number; holds: number };

/**
 * Whether a served set falls short of its own instruction: it promises two or more tasks per text, no text of it holds
 * that many scored units (`unitsPerText`: per text or recording with questions, the units asked about it) and no
 * partner holds the rest. Such a set is drawn last. Null when it keeps its promise or promises nothing countable.
 */
export function promiseShortfall(instruction: string, unitsPerText: readonly number[], hasPartner: boolean): PromiseShortfall | null {
  if (hasPartner || unitsPerText.length === 0) return null;
  const promised = promisedTasksPerText(instruction);
  if (promised === null || promised < 2) return null;
  const holds = Math.max(...unitsPerText);
  return holds < promised ? { promised, holds } : null;
}

/** One row of the shortfall list `pnpm teil:audit` prints. */
export type PromiseShortfallRow = PromiseShortfall & { level: string; part: string; format: string; key: string; source: string };

/** The list `pnpm teil:audit` prints: per level and part how many sets are drawn last, then each set. */
export function promiseShortfallReport(rows: readonly PromiseShortfallRow[], pairs: ReadonlyArray<{ level: string; part: string }>): string {
  const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
  const sorted = [...rows].sort((a, b) => cmp(a.level, b.level) || cmp(a.part, b.part) || cmp(a.key, b.key));
  const countBy = (xs: ReadonlyArray<{ level: string; part: string }>) => {
    const m = new Map<string, number>();
    for (const x of xs) m.set(`${x.level} ${x.part}`, (m.get(`${x.level} ${x.part}`) ?? 0) + 1);
    return [...m.entries()].sort(([a], [b]) => cmp(a, b));
  };
  const lines = [
    "",
    "Split official tasks (one task imported as two sets, one per format; the served half takes the other along):",
    ...(pairs.length ? countBy(pairs).map(([at, n]) => `  ${at}: ${n} pair(s)`) : ["  none"]),
    "",
    "Served sets that promise more tasks per text than they hold and have no partner (drawn only when nothing else is left):",
    ...(sorted.length ? countBy(sorted).map(([at, n]) => `  ${at}: ${n} set(s)`) : ["  none"]),
    ...sorted.map((r) => `  ${r.level} ${r.part} ${r.format} ${r.key} (${r.source}): promises ${r.promised} per text, holds ${r.holds}`),
  ];
  return lines.join("\n") + "\n";
}
