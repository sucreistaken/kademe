import { splitGapLayout } from "@/lib/exam/gap-layout";
import { coverPointsFor, isTaskLine, layoutTaskBlocks, parseTaskPrompt, presentTask, splitSlides, type TaskLine, type TaskView } from "@/lib/exam/task-prompt";

/**
 * A writing task arranged for its screen (WritingTask.tsx, user 2026-12-11 "make it understandable"): what the
 * student reads (the scene and anything before the first instruction), what to do (the task lines), the points the
 * text must cover as a checklist, and the requirements that follow the points. Presentation only: every view of
 * `presentTask` lands in exactly one group, in its order, so no word of the prompt is lost or added.
 */
export type WritingTaskLayout = {
  topic: string | null;
  /** The scene and any material before the first task line (shown with the source text). */
  material: TaskView[];
  /** The task lines and whatever stands between them and the points. */
  task: TaskView[];
  /** The points to cover: the prompt's own list right under a task line, else the item's student points. */
  checklist: { ordered: boolean; items: string[]; fromPrompt: boolean } | null;
  /** Everything after the points: notes such as "Vergessen Sie die Anrede nicht", further lines. */
  after: TaskView[];
};

/**
 * The layout, or null for a prompt this screen leaves to the general task card: one with slides, a prompt card
 * ("Auf Ihrer Karte steht") or a table.
 */
export function writingTaskLayout(prompt: string, studentPoints?: string[]): WritingTaskLayout | null {
  if (splitSlides(prompt)) return null;
  if (splitGapLayout(prompt).some((p) => p.kind === "table")) return null;
  const parsed = parseTaskPrompt(prompt);
  if (parsed.card) return null;
  const views = presentTask(layoutTaskBlocks(parsed.blocks));

  const firstTask = views.findIndex((v) => v.kind === "task");
  // No task line: nothing tells the scene from the task, so the whole prompt is the task (no material column).
  const material = firstTask > 0 ? views.slice(0, firstTask) : [];
  const rest = firstTask >= 0 ? views.slice(firstTask) : views;

  // The points are a list that follows a task line directly. Failing that, the prompt's only list, wherever it stands:
  // tasks in the du-form ("Bedanke dich ..."), the points before the task line, the notes the task says to answer.
  const after = rest.findIndex((v, i) => v.kind === "points" && i > 0 && rest[i - 1].kind === "task");
  const lists = views.filter((v) => v.kind === "points");
  const single = lists.length === 1 ? lists[0] : null;
  // Before the task line a list is material (a fact sheet) unless every item asks for something.
  const only = single?.kind === "points" && (rest.includes(single) || single.items.every((x) => isTaskLine(x) || x.trim().endsWith("?"))) ? single : null;
  const at = after >= 0 ? after : only ? rest.indexOf(only) : -1;
  const points = at >= 0 ? rest[at] : only;
  if (points?.kind === "points") {
    const checklist = { ordered: points.ordered, items: points.items, fromPrompt: true };
    if (at >= 0) return { topic: parsed.topic, material, task: rest.slice(0, at), checklist, after: rest.slice(at + 1) };
    // The only list stands before the first task line: it moves under the task, the rest keeps its order.
    return { topic: parsed.topic, material: material.filter((v) => v !== points), task: rest, checklist, after: [] };
  }
  // Points written as bare questions under a lead-in ("Schreiben Sie an die Touristeninformation:" then "Warum schreiben
  // Sie?", "Günstige Hotels?"): the parser reads them as running text, but they are the points all the same.
  const asked = rest.findIndex((v, i) => {
    const prev = rest[i - 1];
    if (v.kind !== "text" || prev?.kind !== "task") return false;
    // Short questions only ("Geschenk?", "Wann wieder im Kurs?"), so a letter's own questions never count.
    return v.lines.length >= 2 && v.lines.every((l) => l.trim().endsWith("?") && l.trim().split(/\s+/u).length <= 6);
  });
  if (asked >= 0) {
    const v = rest[asked];
    if (v.kind === "text") return { topic: parsed.topic, material, task: rest.slice(0, asked), checklist: { ordered: false, items: v.lines, fromPrompt: true }, after: rest.slice(asked + 1) };
  }
  const cover = coverPointsFor(prompt, studentPoints);
  return {
    topic: parsed.topic,
    material,
    task: rest,
    checklist: cover.length > 0 ? { ordered: false, items: cover, fromPrompt: false } : null,
    after: [],
  };
}

/** The storage key of a student's ticks on one task's checklist (per exam link, section and question). */
export const checklistKey = (token: string, sectionPosition: number, sequence: number) =>
  `kademe.writingTicks.${token.slice(0, 16)}.${sectionPosition}.${sequence}`;

/** Ticks read back from storage: only indexes of the list, anything else dropped. */
export function readTicks(raw: string | null | undefined, count: number): number[] {
  if (!raw) return [];
  try {
    const v: unknown = JSON.parse(raw);
    if (!Array.isArray(v)) return [];
    return [...new Set(v.filter((x): x is number => Number.isInteger(x) && x >= 0 && x < count))].sort((a, b) => a - b);
  } catch {
    return [];
  }
}

/**
 * The task as one card, read top to bottom (user 2026-12-14, "where is the topic, I don't understand"): the task
 * sentence as the headline, the scene and the material under it, then the points, then one small line with the length
 * rule and the requirements. Presentation only: every word of the prompt and of the part's instruction lands in one
 * place, except a lead-in to the points that only says "here are the points" ("Sagen Sie:", "Schreiben Sie etwas zu
 * den folgenden vier Punkten:"), which the screen's own heading over the points says instead, and a sentence of the
 * instruction the prompt already says.
 */
export type WritingCard = {
  /** The task sentence(s), set as the card's headline; empty when the prompt has no task line. */
  headline: TaskLine[];
  /** The part's instruction as scene lines: what the prompt does not say already and is not a length rule. */
  scene: string[];
  /** The prompt's own scene and material before the task. */
  material: TaskView[];
  /** The rest of the task after the headline (further task lines, guiding text), in its order. */
  more: TaskView[];
  /** The length rule and the requirements, German, for the small line under the points. */
  rules: string[];
  /** Anything else after the points (a further list, running text), drawn small under the rules. */
  after: TaskView[];
};

/** "Schreiben Sie circa 30 Wörter.", "Schreiben Sie zu jedem Punkt ein bis zwei Sätze (circa 30 Wörter).", "Schreib 20–30 Wörter." */
const LENGTH_RULE = [
  /^(?:Schreiben Sie|Schreib)\s+(?:(?:insgesamt|circa|ca\.|etwa|ungefähr|mindestens|maximal|höchstens|nur)\s+)?\d+(?:\s*[–-]\s*\d+)?\s+Wört/u,
  /^(?:Schreiben Sie|Schreib)\s+(?:etwas\s+)?zu\s+(?:jedem|allen|diesen)\b/u,
];
export const isLengthRule = (line: string) => LENGTH_RULE.some((r) => r.test(line.trim()));

/** A requirement on the form, not the task: "Achten Sie auf den Textaufbau", "Vergessen Sie die Anrede nicht". */
const REQUIREMENT = /^(?:Achten Sie|Vergessen Sie|Denken Sie|Beachten Sie|Überlegen Sie sich|Bevor Sie|Achte|Vergiss|Denk an)\b/u;
/** A line for the small line under the points: a length rule or a requirement. */
const isRule = (line: string) => isLengthRule(line) || (REQUIREMENT.test(line.trim()) && !line.trim().endsWith(":"));

/** A lead-in that only announces the points: "Sagen Sie:", "Beachten Sie folgende Punkte:". */
const isFillerLead = (line: string) => {
  const t = line.trim();
  return t.endsWith(":") && !/Wört/u.test(t) && (/^\p{L}+(?:\s+Sie)?\s*:$/u.test(t) || /Punkt/u.test(t));
};

const flat = (s: string) => s.replace(/\s+/gu, " ").trim();

/** The part's instruction split into scene lines and length rules; sentences the prompt already says are left out. */
function instructionParts(instruction: string | null, prompt: string): { scene: string[]; rules: string[] } {
  const scene: string[] = [];
  const rules: string[] = [];
  if (!instruction?.trim()) return { scene, rules };
  const said = flat(prompt);
  for (const line of instruction.replace(/\r\n?/g, "\n").split("\n")) {
    const kept: string[] = [];
    for (const sentence of line.trim().split(/(?<=[.!?])\s+(?=[\p{Lu}„"])/u)) {
      const t = sentence.trim();
      if (!t || said.includes(flat(t))) continue;
      if (isLengthRule(t)) rules.push(t);
      else kept.push(t);
    }
    if (kept.length > 0) scene.push(kept.join(" "));
  }
  return { scene, rules };
}

export function writingCard(layout: WritingTaskLayout, instruction: string | null, prompt: string): WritingCard {
  const { scene, rules: instructionRules } = instructionParts(instruction, prompt);
  const views: TaskView[] = layout.task.map((v) => (v.kind === "task" || v.kind === "note" ? { ...v, lines: [...v.lines] } : v));
  const first = views.findIndex((v) => v.kind === "task");
  const head = first >= 0 ? views[first] : null;
  const rules: string[] = [];

  // The lead-in right over the points: the screen's heading says "Write about these 3 points:" instead.
  const last = views[views.length - 1];
  if (layout.checklist?.fromPrompt && last?.kind === "task") {
    const lead = last.lines[last.lines.length - 1]?.text ?? "";
    const keepsOne = last !== head || last.lines.length > 1;
    if (lead.trim().endsWith(":") && keepsOne && (isFillerLead(lead) || /Wört/u.test(lead))) {
      last.lines.pop();
      if (!isFillerLead(lead)) rules.push(lead);
    }
  }
  // Length rules and requirements leave the task lines for the small line under the points; the headline keeps at
  // least one line.
  for (const v of views) {
    if (v.kind !== "task" && v.kind !== "note") continue;
    const moved = v.lines.filter((l) => isRule(l.text));
    if (moved.length === 0 || (v === head && moved.length === v.lines.length)) continue;
    v.lines = v.lines.filter((l) => !moved.includes(l));
    rules.push(...moved.map((l) => l.text));
  }
  const after: TaskView[] = [];
  for (const v of layout.after) {
    // A task line after the points ("Schreiben Sie auch eine Anrede und einen Gruß.") is a requirement like a note.
    if (v.kind === "note" || v.kind === "task") rules.push(...v.lines.map((l) => (l.example ? `${l.text} ${l.example}` : l.text)));
    else if (v.kind === "text" && v.lines.some(isLengthRule)) {
      // "Schreib 20–30 Wörter." after the points in a du-form task: the rule joins the others.
      rules.push(...v.lines.filter(isLengthRule));
      const rest = v.lines.filter((l) => !isLengthRule(l));
      if (rest.length > 0) after.push({ kind: "text", lines: rest });
    } else after.push(v);
  }
  const headline: TaskLine[] = head?.kind === "task" ? head.lines : [];
  const all = [...instructionRules, ...rules].filter((r, i, a) => a.findIndex((x) => flat(x) === flat(r)) === i);
  const more = (first >= 0 ? views.slice(first + 1) : views).filter((v) => !((v.kind === "task" || v.kind === "note") && v.lines.length === 0));
  return { headline, scene, material: [...layout.material, ...(first > 0 ? views.slice(0, first) : [])], more, rules: all, after };
}
