import { passageBlocks, type PassageBlock } from "@/lib/exam/passage-blocks";
import type { CandidateItem } from "@/lib/exam/safe";
import { tfngLabels, type TfngWording } from "@/lib/exam/tfng-labels";
import type { TfngValue } from "@/lib/exam/types";

/*
 * True/false statements that each name one card of their text (B1 Lesen 3, "Ist die Person für ein Verbot?": the
 * statements "Karin", "Ingolf" ... and the letters "### Karin, 17 Jahre, Köln" ...). Then the answer is given where the
 * letter is read: in the head of its card (user 2026-12-14, "this could be clearer"), as headings to texts already are.
 * Pure text matching; nothing is guessed: when any statement names no card, or more than one, the page keeps the
 * statements in the question pane.
 */

const fold = (s: string) => s.replace(/\s+/g, " ").trim().toLocaleLowerCase("de");

/** The name a statement gives, without the exam's item number in front of it ("20 Karin" -> "Karin"). */
export function statementName(text: string): string {
  return text.replace(/^\s*\d{1,3}[.)]?\s+/, "").trim();
}

/** The words a card is known by: its own title ("Karin, 17 Jahre, Köln"), else its heading line. */
const cardName = (b: PassageBlock): string => (b.kind === "text" ? "" : (b.title ?? (b.kind === "card" ? b.heading : "")));

/** Whether a card's name starts with the statement's words, as whole words ("Karin" fits "Karin, 17 ...", not "Karina"). */
function namesCard(name: string, statement: string): boolean {
  const n = fold(name);
  const s = fold(statement);
  if (!s || !n.startsWith(s)) return false;
  const after = n.charAt(s.length);
  return after === "" || /[\s,.;:(\-]/.test(after);
}

/**
 * The card block each statement is answered in, by statement id (block index into `blocks`), or null when not every
 * statement names exactly one card and no two statements name the same card. The worked example is never a target.
 */
export function statementCards(blocks: readonly PassageBlock[], statements: ReadonlyArray<{ id: string; text: string }>): Map<string, number> | null {
  if (statements.length === 0) return null;
  const out = new Map<string, number>();
  const taken = new Set<number>();
  for (const s of statements) {
    const name = statementName(s.text);
    const hits = blocks.flatMap((b, i) => (b.kind === "card" && namesCard(cardName(b), name) ? [i] : []));
    if (hits.length !== 1 || taken.has(hits[0])) return null;
    taken.add(hits[0]);
    out.set(s.id, hits[0]);
  }
  return out;
}

/** "Lösung: Nein", "Lösung: Ja", "Lösung: richtig" as the worked example's own line. */
const SOLUTION_LINE = /^Lösung\s*:\s*(.+?)\s*\.?$/i;

/**
 * The worked example's solution as an answer value and the line that says it, so the example can show it on the same
 * buttons the candidate answers with (disabled). Null when its lines say no solution in the item's wording.
 */
export function exampleSolution(lines: readonly string[], wording?: TfngWording): { value: TfngValue; line: number } | null {
  const labels = tfngLabels(wording);
  for (let i = lines.length - 1; i >= 0; i--) {
    const m = SOLUTION_LINE.exec(lines[i].trim());
    if (!m) continue;
    const said = fold(m[1]);
    const value = (Object.keys(labels) as TfngValue[]).find((v) => fold(labels[v]) === said);
    return value ? { value, line: i } : null;
  }
  return null;
}

/**
 * Whether a reading text's statements are answered in its cards: the text's one question is a true/false item and
 * every statement of it names exactly one card of the text (statementCards).
 */
export function answersInText(stimulus: { title: string; text: string } | null, items: readonly CandidateItem[]): boolean {
  const only = items.length === 1 ? items[0] : null;
  if (!stimulus || !only || only.content.kind !== "TFNG") return false;
  return statementCards(passageBlocks(stimulus.text, stimulus.title), only.content.statements) !== null;
}
