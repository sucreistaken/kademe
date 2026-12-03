/**
 * Prints a Markdown audit of every listening clip: correction cues, key and
 * distractor overlap with the script, longest-key cue, and a verdict per clip
 * (KEEP / REWRITE_ITEMS / REWRITE_CLIP). Read-only, no database.
 *
 *   npx tsx scripts/listening-audit.ts [--level a1,a2,b1] [--course] [--out <file>]
 *
 * `--course` audits the course test forms instead of the bank.
 */
import { writeFileSync } from "node:fs";
import { SEED_BANK } from "../src/db/seed-bank";
import { parseArgs } from "../src/db/seed-bank/blind-items";
import { courseSeed } from "../src/db/seed-bank/course-seed";
import { COURSE_FORMS_SEED } from "../src/db/seed-bank/course-tests";
import { auditClip, renderAudit, type AuditClip } from "../src/db/seed-bank/listening-audit";

const args = parseArgs(process.argv.slice(2));
const levels = args.level ? new Set(args.level.toUpperCase().split(",")) : null;

let clips: AuditClip[];
if (args.course === "true") {
  const seed = courseSeed(COURSE_FORMS_SEED);
  clips = seed.stimuli
    .filter((s) => s.stimulus.section === "LISTENING")
    .map((s) => ({
      key: s.seedKey,
      stimulus: s.stimulus,
      items: seed.items.filter((i) => i.stimulusSeedKey === s.seedKey).map((i) => i.item),
    }));
} else {
  clips = SEED_BANK.stimuli
    .filter((s) => s.section === "LISTENING")
    .map((s) => ({ key: s.key, stimulus: s, items: SEED_BANK.items.filter((i) => i.stimulusKey === s.key) }));
}
clips = clips.filter((c) => !levels || levels.has(c.stimulus.level));
clips.sort((a, b) => a.stimulus.level.localeCompare(b.stimulus.level) || a.key.localeCompare(b.key));

const text = renderAudit(args.course === "true" ? "Course tests: listening" : "Bank: listening", clips.map(auditClip));
if (args.out) writeFileSync(args.out, text);
else console.log(text);
