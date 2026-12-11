import { splitGapLayout } from "@/lib/exam/gap-layout";
import { coverPointsFor, isTaskLine, layoutTaskBlocks, parseTaskPrompt, presentTask, splitSlides, type TaskView } from "@/lib/exam/task-prompt";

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
