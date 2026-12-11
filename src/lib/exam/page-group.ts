import type { ListeningPosition } from "./navigation";
import type { ItemContent, ItemSnapshot, StimulusSnapshot } from "./types";

/**
 * Which served items share one exam page. Pure, so the rule is tested without a database; `exam-flow.ts` loads the
 * rows and turns the members into candidate items.
 *
 *  - A Teil exam's reading or listening question (the snapshot carries `teil`, a Teil placement's too) shares its page
 *    with every question of the same part (level and part id) in its section: one part, one context, all its
 *    questions (owner and lead, 2026-12-07). A part with two components (B1 Lesen 3: a true/false set and a choice
 *    set) is one page with both sets' texts and questions, in draw order. A reading part of a single question keeps
 *    the one-question page.
 *  - Any other question under a listening recording shares its page with the questions of that recording, as before.
 *  - Everything else (writing and speaking tasks, gap texts, a question without a recording) is a page of its own.
 *
 * Two sets of one part can carry the same text or recording, imported once per set (an official test prints one
 * listening clip with a true/false and a choice question). On a part page such twins are one block: the text or player
 * is shown once with both sets' questions under it, and a play counts on every twin (`twinStimulusIds`).
 *
 * A reading part page shows one of these blocks at a time (approved 2026-12-11, ReadingPartPage): one text and only its
 * questions, the part's other texts as tabs, the questions in pages that fit the window.
 */

/** The questions a Teil part page holds. A gap text (cloze, C-test, form) and a productive task keep their own page. */
const PART_PAGE_KINDS: ReadonlySet<ItemContent["kind"]> = new Set<ItemContent["kind"]>(["CHOICE", "TFNG", "MATCHING", "SHORT_TEXT"]);

/** A writing or speaking task is answered on its own screen, whatever its source text or recording. */
const OWN_PAGE_KINDS: ReadonlySet<ItemContent["kind"]> = new Set<ItemContent["kind"]>(["WRITING", "SPEAKING"]);

export type PageSnapshot = Pick<ItemSnapshot, "section" | "level" | "stimulusId" | "stimulus" | "content" | "teil">;

/** A served item as the grouping reads it: `open` is neither answered nor left not reached. */
export type PageRow = { sequence: number; snapshot: PageSnapshot; open: boolean };

/**
 * What the page of an item is grouped by: its Teil part, else its listening recording, else nothing (a page of its
 * own). The part's level is the set's (`teil.level`); a snapshot served before the tag carried it falls back to the
 * item's own level.
 */
export function pageKey(s: PageSnapshot): string | null {
  if (OWN_PAGE_KINDS.has(s.content.kind)) return null;
  if (s.teil && (s.section === "READING" || s.section === "LISTENING") && PART_PAGE_KINDS.has(s.content.kind)) {
    return `part:${s.teil.level ?? s.level}:${s.teil.part}`;
  }
  if (s.stimulusId && s.stimulus?.section === "LISTENING") return `clip:${s.stimulusId}`;
  return null;
}

/** Whether two items are answered on one page (a one-way section lets the page's other open items take writes). */
export function sharesPage(a: PageSnapshot, b: PageSnapshot): boolean {
  const key = pageKey(a);
  return key !== null && key === pageKey(b);
}

const flat = (s: string) => s.replace(/\s+/gu, " ").trim();

/**
 * The same text or recording imported twice: the same kind, the same words (whitespace aside) and the same audio file
 * (or none for both). The same id is always the same.
 */
export function sameStimulus(a: StimulusSnapshot | null | undefined, b: StimulusSnapshot | null | undefined): boolean {
  if (!a || !b) return false;
  if (a.id === b.id) return true;
  if (a.section !== b.section || (a.audioKey ?? null) !== (b.audioKey ?? null)) return false;
  const body = flat(a.body);
  return body !== "" && body === flat(b.body);
}

/**
 * The page of the item at `sequence`: its members in sequence order (itself included) and whether it is a Teil part
 * page, or null when the item has a page of its own. `openOnly` (one-way sections) leaves out items already closed.
 */
export function pageGroupOf<R extends PageRow>(rows: readonly R[], sequence: number, openOnly: boolean): { members: R[]; teilPart: boolean } | null {
  const anchor = rows.find((r) => r.sequence === sequence);
  const key = anchor ? pageKey(anchor.snapshot) : null;
  if (!anchor || !key) return null;
  const members = rows.filter((r) => pageKey(r.snapshot) === key && (!openOnly || r.open)).sort((a, b) => a.sequence - b.sequence);
  const teilPart = key.startsWith("part:");
  // A part of one question with a text or a recording keeps its part page (2026-12-11: the reading page with fixed
  // panes, only the text scrolling, serves a one-question part too); one without either is a page of its own.
  const own = anchor.snapshot.stimulus?.section;
  if (teilPart && members.length < 2 && own !== "LISTENING" && own !== "READING") return null;
  return { members, teilPart };
}

/**
 * One text or recording of a Teil part page and the questions under it, in page order: the sequences, and for a
 * recording its place among the section's recordings (null when not known, or for a text). Never an id.
 */
export type PageBlock = { sequences: number[]; listening: ListeningPosition | null };

/**
 * A Teil part page's members split by their text or recording, in order of first appearance; twins (`sameStimulus`)
 * are one block, its questions in sequence order. `stimulusIds`: the block's text or recording first, then its twins.
 * A question without a text is a block of its own.
 */
export function pageBlocks<R extends PageRow>(members: readonly R[]): Array<{ stimulusIds: string[]; members: R[] }> {
  const out: Array<{ stimulus: StimulusSnapshot | null; stimulusIds: string[]; members: R[] }> = [];
  for (const m of [...members].sort((a, b) => a.sequence - b.sequence)) {
    const s = m.snapshot.stimulus;
    const block = s ? out.find((b) => sameStimulus(b.stimulus, s)) : undefined;
    if (!block) out.push({ stimulus: s, stimulusIds: s ? [s.id] : [], members: [m] });
    else {
      block.members.push(m);
      if (!block.stimulusIds.includes(s!.id)) block.stimulusIds.push(s!.id);
    }
  }
  return out.map(({ stimulusIds, members: ms }) => ({ stimulusIds, members: ms }));
}

/**
 * The other ids of the recording the item at `sequence` is asked under, when its page shows that recording once for
 * two sets (twins): a play of the shared player counts on each of them. Empty for every other item.
 */
export function twinStimulusIds(rows: readonly PageRow[], sequence: number, openOnly: boolean): string[] {
  const page = pageGroupOf(rows, sequence, openOnly);
  const own = rows.find((r) => r.sequence === sequence)?.snapshot.stimulusId;
  if (!page?.teilPart || !own) return [];
  const block = pageBlocks(page.members).find((b) => b.stimulusIds.includes(own));
  return block ? block.stimulusIds.filter((id) => id !== own) : [];
}

/**
 * The run's items as `listeningPosition` counts recordings ("text 2 of 5"): a recording shown once for two sets of one
 * part (twins) counts once, under the id of its first appearance.
 */
export function recordingRows(rows: ReadonlyArray<Pick<PageRow, "sequence" | "snapshot">>): Array<{ sequence: number; stimulusId: string | null; listening: boolean }> {
  const sorted = [...rows].sort((a, b) => a.sequence - b.sequence);
  return sorted.map((r) => {
    const s = r.snapshot.stimulus;
    const listening = s?.section === "LISTENING";
    const key = pageKey(r.snapshot);
    const first =
      listening && key?.startsWith("part:")
        ? sorted.find((o) => o.sequence < r.sequence && pageKey(o.snapshot) === key && sameStimulus(o.snapshot.stimulus, s))
        : undefined;
    return { sequence: r.sequence, stimulusId: first?.snapshot.stimulusId ?? r.snapshot.stimulusId, listening };
  });
}
