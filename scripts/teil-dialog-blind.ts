/**
 * The blind view of a dialogue set (docs/TEIL-SETS.md, "DIALOG", blind review): the card and the partner's default
 * lines as JSON, never an alternative line, a rule or the grader's points. Hand it to the reviewer, not the set file.
 *
 *   pnpm teil:dialog-blind <set.json> [--out <file>]
 *
 * Without --out the JSON goes to stdout (use `pnpm -s` so pnpm's own header line stays out of it). No database.
 */
import fs from "node:fs";
import { blindDialogFile } from "../src/lib/exam/teil/dialog-review";
import { parseTeilSetFile } from "../src/lib/exam/teil/set-file";

function main() {
  const args = process.argv.slice(2);
  const outAt = args.indexOf("--out");
  const out = outAt >= 0 ? args[outAt + 1] : undefined;
  if (outAt >= 0 && (!out || out.startsWith("--"))) {
    console.error("--out needs a file.");
    process.exit(2);
  }
  const setPath = args.find((a, i) => !a.startsWith("--") && (outAt < 0 || i !== outAt + 1));
  if (!setPath) {
    console.error("Usage: pnpm teil:dialog-blind <set.json> [--out <file>]");
    process.exit(2);
  }
  const parsed = parseTeilSetFile(JSON.parse(fs.readFileSync(setPath, "utf8")));
  if (!parsed.ok) {
    console.error(`${setPath} is not a valid set file:\n${parsed.errors.map((e) => `  - ${e}`).join("\n")}`);
    process.exit(1);
  }
  const json = JSON.stringify(blindDialogFile(parsed.file), null, 2) + "\n";
  if (out) {
    fs.writeFileSync(out, json);
    console.log(`Wrote ${out}`);
  } else process.stdout.write(json);
}

try {
  main();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
