/**
 * The audit's lists for a human reader (pure formatting): one TSV row per audited item, and a short summary.
 */
import type { AuditInput, AuditPlan, AuditReason } from "./audit";
import { TEIL_TEMPLATE } from "./template";

const TSV_COLUMNS = [
  "verdict",
  "reason",
  "set_key",
  "to_level",
  "to_part",
  "to_format",
  "set_units",
  "set_words",
  "set_pieces",
  "item_id",
  "stimulus_id",
  "origin",
  "item_seed_key",
  "level",
  "section",
  "item_type",
  "skill_tag",
  "format",
  "units",
  "stimulus_title",
  "words",
  "plays",
  "seconds",
  "task",
  "detail",
] as const;

const cell = (v: unknown): string => (v === null || v === undefined ? "" : String(v).replace(/[\t\r\n]+/g, " ").trim());

/** One row per audited item, in the plan's order, with a header line. */
export function auditTsv(plan: AuditPlan, input: AuditInput): string {
  const items = new Map(input.items.map((i) => [i.id, i]));
  const stimuli = new Map(input.stimuli.map((s) => [s.id, s]));
  const sets = new Map(plan.sets.map((s) => [s.key, s]));
  const lines = [TSV_COLUMNS.join("\t")];
  for (const v of plan.verdicts) {
    const item = items.get(v.itemId)!;
    const stimulus = v.stimulusId ? stimuli.get(v.stimulusId) : undefined;
    const set = v.setKey ? sets.get(v.setKey) : undefined;
    const c = item.content;
    const task =
      c.kind === "WRITING" ? `asks ${c.minWords}-${c.maxWords} words` : c.kind === "SPEAKING" ? `think ${c.thinkSeconds} s, answer ${c.answerSeconds} s` : "";
    const row: Record<(typeof TSV_COLUMNS)[number], unknown> = {
      verdict: v.verdict,
      reason: v.reason,
      set_key: v.setKey,
      to_level: v.toLevel,
      to_part: v.toPart,
      to_format: v.toFormat,
      set_units: set?.units,
      set_words: set?.words,
      set_pieces: set ? set.stimuli.length || set.items.length : undefined,
      item_id: item.id,
      stimulus_id: item.stimulusId,
      origin: (stimulus?.courseForm ?? item.courseForm) ? `course ${stimulus?.courseForm ?? item.courseForm}` : "bank",
      item_seed_key: item.seedKey,
      level: item.level,
      section: item.section,
      item_type: item.type,
      skill_tag: item.skillTag,
      format: v.format,
      units: v.units,
      stimulus_title: stimulus?.title,
      words: v.words,
      plays: stimulus?.maxPlays,
      seconds: stimulus?.seconds === null || stimulus?.seconds === undefined ? "" : Math.round(stimulus.seconds),
      task,
      detail: v.detail,
    };
    lines.push(TSV_COLUMNS.map((k) => cell(row[k])).join("\t"));
  }
  return lines.join("\n") + "\n";
}

/** "level|part|format" -> number of live sets, as `loadCoverageCounts` gives it. */
export type CoverageCounts = Map<string, number>;

const countBy = <T>(list: T[], key: (t: T) => string): Map<string, number> => {
  const out = new Map<string, number>();
  for (const t of list) out.set(key(t), (out.get(key(t)) ?? 0) + 1);
  return out;
};

/** A short readable summary: totals, sets per part, moves, why items stay untagged, parts filled for the first time. */
export function auditSummary(plan: AuditPlan, input: AuditInput, opts: { title: string; coverageBefore?: CoverageCounts }): string {
  const items = new Map(input.items.map((i) => [i.id, i]));
  const isCourse = (id: string) => items.get(id)!.courseForm !== null;
  const tagged = plan.verdicts.filter((v) => v.verdict === "TAG");
  const moved = plan.verdicts.filter((v) => v.verdict === "MOVE");
  const left = plan.verdicts.filter((v) => v.verdict === "LEAVE");
  const courseCount = input.items.filter((i) => i.courseForm !== null).length;

  const out: string[] = [opts.title, ""];
  out.push(
    `Audited ${input.items.length} items (${input.items.length - courseCount} bank, ${courseCount} course-form) and ${input.stimuli.length} stimuli.`,
    `Proposed ${plan.sets.length} SCHOOL sets (${plan.sets.filter((s) => s.moved).length} of them moved one level down).`,
    `Items: ${tagged.length} tagged at their level, ${moved.length} moved one level down, ${left.length} left untagged.`,
    "",
    "Sets per level, part and format (sets, items):",
  );
  const perPart = new Map<string, { sets: number; items: number; moved: number }>();
  for (const s of plan.sets) {
    const k = `${s.level} ${s.part.padEnd(4)} ${s.format}`;
    const row = perPart.get(k) ?? { sets: 0, items: 0, moved: 0 };
    row.sets += 1;
    row.items += s.items.length;
    if (s.moved) row.moved += 1;
    perPart.set(k, row);
  }
  const partOrder = TEIL_TEMPLATE.flatMap((p) => p.components.map((c) => `${p.level} ${p.id.padEnd(4)} ${c.format}`));
  for (const k of partOrder) {
    const row = perPart.get(k);
    if (row) out.push(`  ${k.padEnd(24)} ${String(row.sets).padStart(3)} set(s), ${String(row.items).padStart(3)} items${row.moved ? `, ${row.moved} moved down` : ""}`);
  }

  const moves = plan.sets.filter((s) => s.moved);
  if (moves.length) {
    out.push("", "Moves (the list to show before applying):");
    for (const s of moves) out.push(`  ${s.fromLevels.join("+")} -> ${s.level} ${s.part} ${s.format}: ${s.title} (${s.items.length} items)`);
  }

  out.push("", "Items left untagged, by reason (bank / course-form):");
  const reasons = countBy(left, (v) => v.reason);
  for (const [reason, n] of [...reasons].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))) {
    const course = left.filter((v) => v.reason === reason && isCourse(v.itemId)).length;
    out.push(`  ${reason.padEnd(24)} ${String(n).padStart(4)}  (${n - course} / ${course})  ${REASON_TEXT[reason as AuditReason] ?? ""}`);
  }

  if (opts.coverageBefore) {
    const before = opts.coverageBefore;
    const filled = TEIL_TEMPLATE.flatMap((p) =>
      p.components
        .filter((c) => (before.get(`${p.level}|${p.id}|${c.format}`) ?? 0) === 0 && plan.sets.some((s) => s.level === p.level && s.part === p.id && s.format === c.format))
        .map((c) => `${p.level} ${p.id} ${c.format}`),
    );
    const stillEmpty = TEIL_TEMPLATE.flatMap((p) =>
      p.components
        .filter((c) => (before.get(`${p.level}|${p.id}|${c.format}`) ?? 0) === 0 && !plan.sets.some((s) => s.level === p.level && s.part === p.id && s.format === c.format))
        .map((c) => `${p.level} ${p.id} ${c.format}`),
    );
    out.push("", `Template parts with no set before that the school bank now fills (${filled.length}):`, ...wrap(filled));
    out.push("", `Template parts still without any set (${stillEmpty.length}):`, ...wrap(stillEmpty));
  }
  return out.join("\n") + "\n";
}

const wrap = (list: string[]): string[] => {
  if (!list.length) return ["  none"];
  const lines: string[] = [];
  for (let i = 0; i < list.length; i += 6) lines.push(`  ${list.slice(i, i + 6).join(", ")}`);
  return lines;
};

const REASON_TEXT: Partial<Record<AuditReason, string>> = {
  C2_NOT_IN_TEIL: "C2 has no Teil parts",
  NOT_APPROVED: "not an approved item",
  SINGLE_SENTENCE_GRAMMAR: "single grammar sentence; Teil grammar is a text",
  FORMAT_MC4: "four options; Teil choice items have three",
  FORMAT_CTEST: "C-test; no Teil part",
  FORMAT_OPEN_GAP: "open cloze; no Teil part",
  FORMAT_NOTE_GAP: "typed note gaps in a text; no Teil part",
  FORMAT_OTHER: "no Teil format",
  FORMAT_NOT_AT_LEVEL: "the level has no part of this format",
  FORMAT_NOT_BUILT: "the part's format has no item type yet (form, dialogue)",
  TASK_TYPE: "not the task of the part (picture matching, speaking task)",
  UNITS: "question count does not make the part's count",
  WORDS: "text length or writing range outside the part's",
  PLAYS: "play count differs from the part's",
  CLIP_SECONDS: "recording length outside the part's",
  CLIP_LENGTH_UNKNOWN: "recording length not stored",
  NO_AUDIO_SOURCE: "no recording and no transcript",
  NO_PARTNER: "fits, but no second text completes the set",
  REMAINDER: "fits, but too few clips left for one more set",
  OVER_PART_COUNT: "beyond the part's question count on a tagged text",
  STIMULUS_IN_OTHER_SET: "its text serves another set",
  CHECK_FAILED: "refused by the template checker",
};
