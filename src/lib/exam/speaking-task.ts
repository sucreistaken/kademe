import { parseTaskPrompt, type TaskLine, type TaskView } from "@/lib/exam/task-prompt";
import { writingCard, writingTaskLayout } from "@/lib/exam/writing-task";

/**
 * A spoken monologue task arranged as one card (user 2026-12-14, "the picture is not right, 'Your notes' is not
 * visible"), read like the writing page: the task sentence as the headline, the scene under it, the picture, then the
 * helping questions or topics as a compact list under the prompt's own lead-in ("Diese Fragen helfen Ihnen:").
 * Presentation only: every word of the prompt lands in exactly one place, in its order.
 */
export type SpeakingCard = {
  /** Small lines over the headline ("Kandidat 1: von sich erzählen"); empty for most tasks. */
  kicker: string[];
  /** The task sentence(s), the card's headline; empty only when the prompt and the part say no task at all. */
  headline: TaskLine[];
  /** The part's instruction as scene lines: what the prompt does not already say. */
  scene: string[];
  /** The prompt's own scene and material before the task. */
  material: TaskView[];
  /** The rest of the task between the headline and the list, in its order. */
  more: TaskView[];
  /** The prompt's own lead-in over the list ("Diese Fragen helfen Ihnen:"), German; null when it has none. */
  lead: string | null;
  /** The helping questions or topics; null when the task has none. `fromPrompt` false: the item's student points. */
  list: { ordered: boolean; items: string[]; fromPrompt: boolean } | null;
  /** Whatever follows the list (further questions, notes), in its order. */
  after: TaskView[];
};

const words = (s: string) => s.trim().split(/\s+/u).filter(Boolean).length;

/**
 * A line of a topic list written as running text: a short question ("Wie oft?", "In welchem Monat?") or a topic word
 * ("Hobby", "... mache gern ..."), never a sentence of the task or a lead-in.
 */
export function isKeywordLine(line: string): boolean {
  const t = line.trim();
  if (!t || t.endsWith(":")) return false;
  if (t.endsWith("?")) return words(t) <= 8;
  return words(t) <= 4 && (!t.endsWith(".") || t.endsWith("..."));
}

/** The prompt's paragraphs that are topic lists: three lines or more, every one a keyword line. */
function keywordParagraphs(prompt: string): string[][] {
  return parseTaskPrompt(prompt)
    .blocks.filter((b): b is { kind: "text"; lines: string[] } => b.kind === "text")
    .map((b) => b.lines.map((l) => l.trim()))
    .filter((lines) => lines.length >= 3 && lines.every(isKeywordLine));
}

/** The longest item that still sits in half the card's width on a laptop (about 30 characters of 16px text). */
export const SHORT_ITEM = 32;

/**
 * Two columns for a list of three or more short items (topics like "Name", "Wohnort", short questions), so the card
 * stays short; one column as soon as one item is a full sentence.
 */
export function listColumns(items: readonly string[]): 1 | 2 {
  return items.length >= 3 && items.every((i) => i.trim().length <= SHORT_ITEM) ? 2 : 1;
}

const lastLine =(v: TaskView | undefined): string | null => {
  if (!v || v.kind === "points") return null;
  const l = v.lines[v.lines.length - 1];
  return l === undefined ? null : typeof l === "string" ? l : l.text;
};

/** The view without its last line, or nothing when that was its only line. */
const dropLast = (v: TaskView): TaskView[] => {
  if (v.kind === "points" || v.lines.length <= 1) return [];
  return [{ ...v, lines: v.lines.slice(0, -1) } as TaskView];
};

/**
 * The card, or null for a prompt this screen leaves to the general task card: one with slides, a prompt card ("Auf
 * Ihrer Karte steht") or a table. `instruction` is the part's instruction (a Teil exam): scene lines where the prompt
 * does not say it, and the headline when the prompt is only a list of topics.
 */
export function speakingCard(prompt: string, studentPoints: string[] | undefined, instruction: string | null): SpeakingCard | null {
  const layout = writingTaskLayout(prompt, studentPoints);
  if (!layout) return null;
  const card = writingCard({ ...layout, checklist: null }, instruction, prompt);
  let kicker: string[] = [];
  let headline = card.headline;
  let scene = card.scene;
  let more = card.more;
  let lead: string | null = null;
  let list: SpeakingCard["list"] = layout.checklist;
  let after = layout.after;

  if (list) {
    // The prompt's lead-in right over the list goes over the list; the headline keeps at least one line.
    const end = lastLine(more[more.length - 1]);
    if (end?.trim().endsWith(":")) {
      lead = end.trim();
      more = [...more.slice(0, -1), ...dropLast(more[more.length - 1])];
    } else if (more.length === 0 && headline.length > 1 && headline[headline.length - 1].text.trim().endsWith(":")) {
      lead = headline[headline.length - 1].text.trim();
      headline = headline.slice(0, -1);
    }
  } else {
    // Topics as running text ("Name? / Alter? / Land?"): the paragraph is the list.
    const para = keywordParagraphs(prompt)[0];
    const at = para ? more.findIndex((v) => v.kind === "text" && para.every((l) => v.lines.includes(l))) : -1;
    const v = at >= 0 ? more[at] : null;
    if (para && v?.kind === "text") {
      const start = v.lines.indexOf(para[0]);
      const before = v.lines.slice(0, start);
      const rest = v.lines.slice(start + para.length);
      list = { ordered: false, items: para, fromPrompt: true };
      after = [...(rest.length > 0 ? [{ kind: "text" as const, lines: rest }] : []), ...more.slice(at + 1), ...after];
      more = more.slice(0, at);
      const prev = before[before.length - 1];
      if (prev !== undefined && (prev.trim().endsWith(":") || (headline.length > 0 && !prev.trim().endsWith("?")))) {
        // "Diese Wörter können Ihnen helfen." over the words.
        lead = prev.trim();
        before.pop();
      }
      if (headline.length === 0 && before.length > 0 && more.length === 0) {
        // "Kandidat 1: von sich erzählen / Was machen Sie am Feierabend?": the question is the task, the line over it a kicker.
        headline = [{ text: before[before.length - 1] }];
        kicker = before.slice(0, -1);
      } else if (before.length > 0) more = [...more, { kind: "text", lines: before }];
    }
  }

  // writingCard moves length rules and requirements out of the task lines; a spoken task keeps them, after the list.
  if (card.rules.length > 0) after = [...after, { kind: "note", lines: card.rules.map((text) => ({ text })) }];
  // A prompt that is only a list of topics: the part's instruction says the task.
  if (headline.length === 0 && scene.length > 0) {
    headline = scene.map((text) => ({ text }));
    scene = [];
  }
  return { kicker, headline, scene, material: card.material, more, lead, list, after };
}
