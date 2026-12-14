import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { ItemSnapshot } from "../types";

/* Test fixture: a live dialogue set read from its set file. Not a test. */

/** Every dialogue set file of the repository (`<level>/<part>-dialog-<name>.set.json` under content/teil-sets/ai). */
export function dialogSetFiles(): string[] {
  const root = join(process.cwd(), "content/teil-sets/ai");
  return readdirSync(root, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .flatMap((d) => readdirSync(join(root, d.name)).filter((f) => /-dialog-.*\.set\.json$/.test(f)).map((f) => `${d.name}/${f}`))
    .sort();
}

/** A pilot set as the exam serves it (the set file's one item, tagged with its set key). */
export function pilotSnapshot(file: string): ItemSnapshot {
  const set = JSON.parse(readFileSync(join(process.cwd(), "content/teil-sets/ai", file), "utf8"));
  const item = set.items[0];
  return {
    id: "item-1",
    section: "SPEAKING",
    level: set.level,
    difficulty: 0,
    type: item.type,
    skillTag: item.skillTag,
    stimulusId: null,
    orderInStimulus: 0,
    prompt: item.prompt,
    content: item.content,
    key: item.key,
    rubric: item.rubric,
    points: 10,
    stimulus: null,
    teil: { setId: "set-1", setKey: set.key, source: "AI", level: set.level, part: set.part, format: "DIALOG", title: set.title, instruction: set.instruction },
  } as ItemSnapshot;
}

