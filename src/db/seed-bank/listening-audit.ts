import type { Cefr } from "@/lib/exam/types";
import type { SeedItem, SeedStimulus } from "./types";

/**
 * Cheap text checks on listening clips and their items (owner feedback
 * 2026-12-03: "listening is too easy"). They find the cues that make an item
 * solvable without real listening:
 *
 * - the key repeats the script word for word while distractors do not,
 * - the key is the longest option,
 * - distractors are never mentioned in the clip, so the ear rules them out at once,
 * - the clip has no correction or change of plan, so the first thing heard is the answer.
 *
 * Pure: `scripts/listening-audit.ts` prints the report. Overlap is a rough
 * heuristic (shared words longer than 3 letters), not a measure of difficulty.
 */

export type AuditClip = { key: string; stimulus: SeedStimulus; items: SeedItem[] };

export type ChoiceAudit = {
  prompt: string;
  /** Share of the key's words that occur in the script. */
  keyOverlap: number;
  /** Mean share of each distractor's words that occur in the script. */
  distractorOverlap: number;
  /** The key is the longest option (ties count). */
  keyLongest: boolean;
  /** Share of distractors whose words mostly (>= 50 %) occur in the script. */
  distractorsMentioned: number;
};

export type ClipAudit = {
  key: string;
  level: Cefr;
  title: string;
  words: number;
  speakers: number;
  /** Correction / change-of-plan cues found in the script. */
  cues: string[];
  choices: ChoiceAudit[];
  /** Two-way and three-way true/false: mean script overlap of the statements keyed R and of those keyed F. */
  tfOverlap: { r: number | null; f: number | null };
  verdict: "KEEP" | "REWRITE_ITEMS" | "REWRITE_CLIP";
  reasons: string[];
};

/** Spoken text without the `Label:` speaker prefixes. */
export function spokenText(body: string): string {
  return body
    .split("\n")
    .map((l) => l.replace(/^[^:\n]{1,30}:\s*/u, ""))
    .join(" ");
}

export function contentWords(text: string): string[] {
  return (text.toLowerCase().match(/[\p{L}]+/gu) ?? []).filter((w) => w.length > 3);
}

/** Share of `text`'s content words that occur in the script's word set. 0 for a text without content words. */
export function overlap(text: string, scriptWords: ReadonlySet<string>): number {
  const words = contentWords(text);
  if (words.length === 0) return 0;
  return words.filter((w) => scriptWords.has(w)).length / words.length;
}

/**
 * Phrases a speaker uses to correct themself or change a plan. German only;
 * matched case-insensitively on word boundaries.
 */
const CUE_PATTERNS: Array<[string, RegExp]> = [
  ["nein, ...", /\bnein\b[,.!]?\s+(warte|doch|moment|halt|sorry|entschuldigung|stimmt nicht|ich meine|das war)/iu],
  ["doch nicht", /\bdoch nicht\b/iu],
  ["nicht mehr", /\bnicht mehr\b/iu],
  ["statt / stattdessen", /\b(an)?statt(dessen)?\b/iu],
  ["eigentlich", /\beigentlich\b/iu],
  ["lieber", /\blieber\b/iu],
  ["ich meine", /\bich meine\b/iu],
  ["falsch gesagt / korrigiere", /\b(falsch gesagt|korrigier\w*|verbesser\w* mich)\b/iu],
  ["abgesagt / verschoben / geändert", /\b(abgesagt|absagen|verschoben|verschieben|geändert|ändert sich|fällt aus|ausfallen)\b/iu],
  ["zuerst ... dann / aber", /\bzuerst\b[^.]{0,80}\b(dann|aber)\b/iu],
  ["oder besser", /\boder (besser|doch)\b/iu],
  ["geht / klappt / passt nicht", /\b(geht|klappt|passt|funktioniert)\b[^.!?]{0,25}\bnicht\b/iu],
  ["nicht ... sondern", /\bnicht\b[^.!?]{0,60}\bsondern\b/iu],
  ["wie sonst / wie immer", /\b(nicht|anders) [^.!?]{0,40}\bwie (sonst|immer|geplant)\b/iu],
  ["heute nicht / leider nicht", /\b(heute|leider|diesmal|diese woche) nicht\b/iu],
  ["kein ... mehr", /\bkeine?[nmrs]?\b[^.!?]{0,30}\bmehr\b/iu],
];

export function correctionCues(body: string): string[] {
  const text = spokenText(body);
  return CUE_PATTERNS.filter(([, re]) => re.test(text)).map(([label]) => label);
}

const mean = (xs: number[]): number | null => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

/** Thresholds of the verdict. A key may echo the script a little more than a distractor, not much more. */
export const AUDIT_LIMITS = { overlapGap: 0.15, mentionedMin: 0.5, mentionedMinB2Up: 1 } as const;

export function auditClip(clip: AuditClip): ClipAudit {
  const { stimulus } = clip;
  const scriptWords = new Set(contentWords(spokenText(stimulus.body)));
  const cues = correctionCues(stimulus.body);
  const choices: ChoiceAudit[] = [];
  const rOv: number[] = [];
  const fOv: number[] = [];
  for (const item of clip.items) {
    if (item.content.kind === "CHOICE" && item.key.kind === "CHOICE" && item.key.correct.length === 1) {
      const keyId = item.key.correct[0];
      const opts = item.content.options;
      const key = opts.find((o) => o.id === keyId);
      if (!key) continue;
      const distractors = opts.filter((o) => o.id !== keyId);
      const dOv = distractors.map((d) => overlap(d.text, scriptWords));
      const maxLen = Math.max(...opts.map((o) => o.text.length));
      choices.push({
        prompt: item.prompt,
        keyOverlap: overlap(key.text, scriptWords),
        distractorOverlap: mean(dOv) ?? 0,
        keyLongest: key.text.length === maxLen && opts.some((o) => o.text.length < maxLen),
        distractorsMentioned: dOv.length ? dOv.filter((x) => x >= 0.5).length / dOv.length : 0,
      });
    }
    if (item.content.kind === "TFNG" && item.key.kind === "TFNG") {
      const answers = item.key.answers;
      for (const s of item.content.statements) {
        const v = overlap(s.text, scriptWords);
        if (answers[s.id] === "R") rOv.push(v);
        else if (answers[s.id] === "F") fOv.push(v);
      }
    }
  }

  const reasons: string[] = [];
  const upper = ["B2", "C1", "C2"].includes(stimulus.level);
  const mentionedMin = upper ? AUDIT_LIMITS.mentionedMinB2Up : AUDIT_LIMITS.mentionedMin;
  if (cues.length === 0) reasons.push("no correction or change of plan");
  for (const c of choices) {
    const short = c.prompt.length > 50 ? `${c.prompt.slice(0, 47)}...` : c.prompt;
    if (c.keyOverlap - c.distractorOverlap > AUDIT_LIMITS.overlapGap) reasons.push(`key echoes script: "${short}"`);
    if (c.keyLongest) reasons.push(`key is longest option: "${short}"`);
    if (c.distractorsMentioned < mentionedMin) reasons.push(`distractors not heard (${Math.round(c.distractorsMentioned * 100)} %): "${short}"`);
  }
  const r = mean(rOv);
  const f = mean(fOv);
  if (r !== null && f !== null && r - f > AUDIT_LIMITS.overlapGap) reasons.push("true statements echo the script, false ones do not");

  const verdict = cues.length === 0 ? "REWRITE_CLIP" : reasons.length ? "REWRITE_ITEMS" : "KEEP";
  return {
    key: clip.key,
    level: stimulus.level,
    title: stimulus.title,
    words: spokenText(stimulus.body).split(/\s+/u).filter(Boolean).length,
    speakers: stimulus.speakers?.length ?? 1,
    cues,
    choices,
    tfOverlap: { r, f },
    verdict,
    reasons,
  };
}

const pct = (x: number | null) => (x === null ? "-" : `${Math.round(x * 100)}`);

/** Markdown summary per level plus one row per clip. */
export function renderAudit(title: string, audits: ClipAudit[]): string {
  const out: string[] = [`## ${title}`, ""];
  const levels = [...new Set(audits.map((a) => a.level))];
  out.push("| Level | Clips | Keep | Rewrite items | Rewrite clip | Clips with correction | Key longest | Key overlap | Distractor overlap |");
  out.push("|---|---|---|---|---|---|---|---|---|");
  for (const l of levels) {
    const as = audits.filter((a) => a.level === l);
    const ch = as.flatMap((a) => a.choices);
    out.push(
      `| ${l} | ${as.length} | ${as.filter((a) => a.verdict === "KEEP").length} | ${as.filter((a) => a.verdict === "REWRITE_ITEMS").length} | ${as.filter((a) => a.verdict === "REWRITE_CLIP").length} | ${as.filter((a) => a.cues.length).length} | ${ch.filter((c) => c.keyLongest).length}/${ch.length} | ${pct(mean(ch.map((c) => c.keyOverlap)))} % | ${pct(mean(ch.map((c) => c.distractorOverlap)))} % |`,
    );
  }
  out.push("", "| Clip | Level | Words | Spk | Cues | Verdict | Reasons |", "|---|---|---|---|---|---|---|");
  for (const a of audits) {
    out.push(`| \`${a.key}\` | ${a.level} | ${a.words} | ${a.speakers} | ${a.cues.join(", ") || "-"} | ${a.verdict} | ${a.reasons.join("; ") || "-"} |`);
  }
  out.push("");
  return out.join("\n");
}
