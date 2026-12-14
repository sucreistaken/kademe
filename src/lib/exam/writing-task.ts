import { splitGapLayout } from "@/lib/exam/gap-layout";
import { coverPointsFor, isDuTaskLine, isTaskLine, layoutTaskBlocks, parseTaskPrompt, presentTask, splitSlides, type TaskLine, type TaskView } from "@/lib/exam/task-prompt";

/**
 * A writing task arranged for its screen (WritingTask.tsx, user 2026-12-11 "make it understandable"): what the
 * student reads (the scene and anything before the first instruction), what to do (the task lines), the points the
 * text must cover as a checklist, and the requirements that follow the points. Presentation only: every view of
 * `presentTask` lands in exactly one group, in its order, so no word of the prompt is lost or added.
 */
export type WritingTaskLayout = {
  topic: string | null;
  /** A letter the prompt carries in its own lines (an email to answer), kept as written; see `splitLetter`. */
  letter: WritingLetter | null;
  /** The scene and any material before the first task line (shown with the source text). */
  material: TaskView[];
  /** The task lines and whatever stands between them and the points. */
  task: TaskView[];
  /** The points to cover: the prompt's own list right under a task line, else the item's student points. */
  checklist: { ordered: boolean; items: string[]; fromPrompt: boolean } | null;
  /** Everything after the points: notes such as "Vergessen Sie die Anrede nicht", further lines. */
  after: TaskView[];
};

/** A letter in the prompt: its sender line (the address it ends with) and its lines as written. */
export type WritingLetter = { from: string | null; lines: string[] };

/** The first line of a letter: "Hallo!", "Hi Anna,", "Liebe Frau Weber,", "Sehr geehrte Damen und Herren,". */
const GREETING = /^(?:Hallo|Hi|Hey|Servus|Grüß dich|Guten Tag|Liebe|Lieber|Liebes|Sehr geehrte|Sehr geehrter)\b[^.?]{0,50}[!,]?$/u;
const EMAIL = /^[\w.+-]+@[\w-]+(?:\.[\w-]+)+$/u;
const firstLine = (paragraph: string) => paragraph.trim().split("\n")[0].trim();

/**
 * Takes a letter out of the prompt (user 2026-12-14, the Fit in Deutsch "Du hast diese E-Mail bekommen." task read
 * as one list of lines): the paragraphs from one that opens with a greeting up to the next paragraph that opens with
 * a task line, or the end. The letter keeps its own line breaks (greeting, body, closing); an address on its last
 * line becomes its sender line. The rest of the prompt is returned for the task. Display only.
 */
export function splitLetter(prompt: string): { prompt: string; letter: WritingLetter | null } {
  const paragraphs = prompt.replace(/\r\n?/g, "\n").trim().split(/\n[ \t]*\n/);
  const start = paragraphs.findIndex((p) => GREETING.test(firstLine(p)) && firstLine(p).split(/\s+/u).length <= 8);
  if (start < 0) return { prompt, letter: null };
  let end = start + 1;
  while (end < paragraphs.length && !isTaskLine(firstLine(paragraphs[end])) && !isDuTaskLine(firstLine(paragraphs[end]))) end++;
  const lines = paragraphs
    .slice(start, end)
    .join("\n\n")
    .split("\n")
    .map((l) => l.trim());
  // A greeting and nothing else is not a letter.
  if (lines.filter(Boolean).length < 2) return { prompt, letter: null };
  const last = lines[lines.length - 1];
  const from = EMAIL.test(last) ? last : null;
  const body = from ? lines.slice(0, -1) : lines;
  while (body[body.length - 1] === "") body.pop();
  const rest = [...paragraphs.slice(0, start), ...paragraphs.slice(end)].join("\n\n");
  return { prompt: rest, letter: { from, lines: body } };
}

/** "Da Sie sich sehr geärgert haben, schreiben Sie nun ...": a task line led by a clause. */
const CLAUSE_TASK =
  /^(?:Da|Weil|Wenn|Nachdem|Als|Damit)\s[^,]+,\s+(?!(?:können|könnten|müssen|sollen|sollten|dürfen|wollen|möchten|werden|würden|haben|hätten|sind|wären)\s)\p{L}+(?:en|ln|rn) Sie\b/u;
/** A task line that asks for the text itself: the headline when an earlier task line only says to read something. */
const WRITE_TASK = /(?:^|\s)(?:[Ss]chreiben Sie|[Vv]erfassen Sie|[Aa]ntworten Sie|[Bb]eantworten Sie|Schreib|Schreibe|Antworte|Beantworte)\b/u;
const READ_TASK = /^(?:Lesen|Sehen|Schauen|Hören|Betrachten) Sie\b/u;

/**
 * Where the task starts: the task line led by a clause ("Da Sie sich sehr geärgert haben, schreiben Sie nun ...", the
 * ÖSD task under an advert whose own lines read like tasks, "Erfahren Sie das Neueste ..."); else the first task line,
 * unless it only says to read something ("Lesen Sie folgende Werbeanzeige:") and a later one asks for the text. Task
 * lines before the start belong to the scene.
 */
function taskStart(views: TaskView[]): number {
  const clause = views.findIndex((v) => v.kind === "task" && v.lines.some((l) => CLAUSE_TASK.test(l.text.trim())));
  if (clause >= 0) return clause;
  const first = views.findIndex((v) => v.kind === "task");
  const v = views[first];
  if (v?.kind !== "task" || !v.lines.every((l) => READ_TASK.test(l.text.trim()))) return first;
  const writes = views.findIndex((w, i) => i > first && w.kind === "task" && w.lines.some((l) => WRITE_TASK.test(l.text) && !isRule(l.text)));
  return writes >= 0 ? writes : first;
}
const lineText = (l: TaskLine) => (l.example ? `${l.text} ${l.example}` : l.text);
/** "Genießen Sie." on its own: an advert's slogan, not a task, when the prompt has a real one. */
const BARE_TASK = /^\p{L}+ Sie[.!]$/u;

/**
 * Which lines are task lines on the writing page: the polite form when the prompt has one; else the du-form
 * (Fit in Deutsch), so a du-prompt gets its headline and a Sie-prompt never takes a quoted friend's "Erzähl mal!".
 */
export function writingTaskLine(lines: string[]): (line: string) => boolean {
  const sie = (l: string) => isTaskLine(l) || CLAUSE_TASK.test(l.trim());
  const real = lines.filter(sie);
  if (real.length === 0) return isDuTaskLine;
  if (real.every((l) => BARE_TASK.test(l.trim()))) return sie;
  return (l) => sie(l) && !BARE_TASK.test(l.trim());
}

/**
 * The layout, or null for a prompt this screen leaves to the general task card: one with slides, a prompt card
 * ("Auf Ihrer Karte steht") or a table.
 */
export function writingTaskLayout(whole: string, studentPoints?: string[]): WritingTaskLayout | null {
  if (splitSlides(whole)) return null;
  if (splitGapLayout(whole).some((p) => p.kind === "table")) return null;
  const { prompt, letter } = splitLetter(whole);
  const parsed = parseTaskPrompt(prompt);
  if (parsed.card) return null;
  const views = presentTask(layoutTaskBlocks(parsed.blocks, writingTaskLine(parsed.blocks.flatMap((b) => (b.kind === "text" ? b.lines : [])))));

  const firstTask = taskStart(views);
  // No task line: nothing tells the scene from the task, so the whole prompt is the task (no material column).
  const material = (firstTask > 0 ? views.slice(0, firstTask) : []).map((v): TaskView => (v.kind === "task" ? { kind: "situation", lines: v.lines.map(lineText) } : v));
  const rest = firstTask >= 0 ? views.slice(firstTask) : views;

  // The points are a list that follows a task line directly. Failing that, the prompt's only list, wherever it stands:
  // tasks in the du-form ("Bedanke dich ..."), the points before the task line, the notes the task says to answer.
  const after = rest.findIndex((v, i) => v.kind === "points" && i > 0 && rest[i - 1].kind === "task");
  const lists = views.filter((v) => v.kind === "points");
  const single = lists.length === 1 ? lists[0] : null;
  // Before the task line a list is material (a fact sheet) unless every item asks for something.
  const only = single?.kind === "points" && (rest.includes(single) || single.items.every((x) => isTaskLine(x) || isDuTaskLine(x) || x.trim().endsWith("?"))) ? single : null;
  const at = after >= 0 ? after : only ? rest.indexOf(only) : -1;
  const points = at >= 0 ? rest[at] : only;
  if (points?.kind === "points") {
    const checklist = { ordered: points.ordered, items: points.items, fromPrompt: true };
    if (at >= 0) return { topic: parsed.topic, letter, material, task: rest.slice(0, at), checklist, after: rest.slice(at + 1) };
    // The only list stands before the first task line: it moves under the task, the rest keeps its order.
    return { topic: parsed.topic, letter, material: material.filter((v) => v !== points), task: rest, checklist, after: [] };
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
    if (v.kind === "text") return { topic: parsed.topic, letter, material, task: rest.slice(0, asked), checklist: { ordered: false, items: v.lines, fromPrompt: true }, after: rest.slice(asked + 1) };
  }
  const cover = coverPointsFor(prompt, studentPoints);
  return {
    topic: parsed.topic, letter,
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
  /^(?:Schreiben Sie|Schreibe?)\s+(?:bitte\s+)?(?:(?:insgesamt|circa|ca\.|etwa|ungefähr|mindestens|maximal|höchstens|nur)\s+)?\d+(?:\s*[–-]\s*\d+)?\s+Wört/u,
  /^(?:Schreiben Sie|Schreibe?)\s+(?:bitte\s+)?(?:etwas\s+)?zu\s+(?:jedem|allen|diesen)\b/u,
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

const words = (s: string) => s.toLowerCase().match(/[\p{L}\d]+/gu) ?? [];
/** The same word, or the same word with another ending ("folgende" and "folgendes"). */
const sameWord = (a: string, b: string) => a === b || (Math.min(a.length, b.length) >= 5 && (a.startsWith(b) || b.startsWith(a)));

/**
 * The prompt says the sentence already, word for word or nearly: every word of it stands in one sentence of the prompt,
 * up to an ending ("Sie bekommen von Ihrem Freund Michael folgende E-Mail." in "... folgendes E-Mail:"; "Gehen Sie auf
 * alle Inhaltspunkte ein." in "Gehen Sie ausführlich auf alle Inhaltspunkte ein."). A sentence that adds a word
 * ("Sie schreiben eine formelle E-Mail.") is kept.
 */
function saidAlready(sentence: string, prompt: string): boolean {
  if (flat(prompt).includes(flat(sentence))) return true;
  const own = words(sentence);
  if (own.length === 0) return true;
  // In the same order, with words in between allowed: "Sie suchen ein Zimmer." is not said by "..., für den Sie ein
  // Zimmer suchen".
  return prompt.split(/(?<=[.!?:])\s+|\n+/u).some((p) => {
    const theirs = words(p);
    let at = 0;
    for (const w of own) {
      while (at < theirs.length && !sameWord(w, theirs[at])) at++;
      if (at >= theirs.length) return false;
      at++;
    }
    return true;
  });
}

/** The part's instruction split into scene lines (each a list of sentences) and length rules; sentences the prompt already says are left out. */
function instructionParts(instruction: string | null, prompt: string): { scene: string[][]; rules: string[] } {
  const scene: string[][] = [];
  const rules: string[] = [];
  if (!instruction?.trim()) return { scene, rules };
  for (const line of instruction.replace(/\r\n?/g, "\n").split("\n")) {
    const kept: string[] = [];
    for (const sentence of line.trim().split(/(?<=[.!?])\s+(?=[\p{Lu}„"])/u)) {
      const t = sentence.trim();
      if (!t || saidAlready(t, prompt)) continue;
      if (isLengthRule(t)) rules.push(t);
      else kept.push(t);
    }
    if (kept.length > 0) scene.push(kept);
  }
  return { scene, rules };
}

/** A sentence of the part's instruction that can stand as the task: a task line in either form, or "Sie sollen ... schreiben". */
const isInstructionTask = (s: string) => {
  const t = s.trim();
  if (isRule(t) || t.endsWith("?")) return false;
  return isTaskLine(t) || isDuTaskLine(t) || CLAUSE_TASK.test(t) || /^(?:Sie sollen|Du sollst)\b.*\bschreiben\b/u.test(t);
};

/**
 * The headline when the prompt has no task line (the task stands in the part's instruction only: "Du hast diese E-Mail
 * bekommen. Antworte darauf ...", "Sie sollen einen Text zum Thema ... schreiben."): the first run of task sentences
 * of the instruction leaves the scene for the headline.
 */
function headlineFromScene(scene: string[][]): TaskLine[] {
  for (const line of scene) {
    const at = line.findIndex(isInstructionTask);
    if (at < 0) continue;
    let end = at + 1;
    while (end < line.length && isInstructionTask(line[end])) end++;
    return line.splice(at, end - at).map((t) => ({ text: t }));
  }
  return [];
}

export function writingCard(layout: WritingTaskLayout, instruction: string | null, prompt: string): WritingCard {
  const { scene: sceneLines, rules: instructionRules } = instructionParts(instruction, prompt);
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
  const headline: TaskLine[] = head?.kind === "task" ? head.lines : headlineFromScene(sceneLines);
  const scene = sceneLines.filter((l) => l.length > 0).map((l) => l.join(" "));
  const all = [...instructionRules, ...rules].filter((r, i, a) => a.findIndex((x) => flat(x) === flat(r)) === i);
  const more = (first >= 0 ? views.slice(first + 1) : views).filter((v) => !((v.kind === "task" || v.kind === "note") && v.lines.length === 0));
  return { headline, scene, material: [...layout.material, ...(first > 0 ? views.slice(0, first) : [])], more, rules: all, after };
}
