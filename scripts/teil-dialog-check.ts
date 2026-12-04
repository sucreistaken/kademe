/**
 * Routes a reviewer's answers through a dialogue set and records the agreed blind review (docs/TEIL-SETS.md,
 * "DIALOG", blind review). No database.
 *
 *   pnpm teil:dialog-check <set.json> --samples <samples.json> [--record]
 *
 * The samples file: { "solver"?, "overall"?: { "fits", "note"? }, "samples": [{ "turn", "kind", "answer", "topic"?,
 * "fits"?, "note"? }] }, turns counted from 1, kind COOPERATIVE or CONTRARY, `topic` for a follow-up part. Prints per
 * answer the line that plays next (default or alternative) and the verdict, then what the answers still lack.
 *
 * --record: when the review is agreed (every answer judged, every reachable line reached and judged to fit, the whole
 * judged to fit, a solver named) writes `<name>.dialog-review.json` next to the set file and the `blind` block into the
 * set file, the two things `pnpm teil:import` checks. Otherwise writes nothing and exits 1.
 */
import fs from "node:fs";
import {
  dialogReviewPath,
  dialogSampleGaps,
  parseDialogReviewInput,
  recordDialogReview,
  routeSamples,
  type JudgedSample,
} from "../src/lib/exam/teil/dialog-review";
import { parseTeilSetFile } from "../src/lib/exam/teil/set-file";

const quote = (text: string) => `"${text.replace(/\s+/g, " ").trim()}"`;

function verdict(x: JudgedSample): string {
  if (x.fits === true) return "fits";
  if (x.fits === false) return `DOES NOT FIT${x.note ? ` (${x.note})` : ""}`;
  return "not judged";
}

/** The set file's JSON with `blind` set: in its place when present, else right after `answerSource`. */
function withBlind(raw: Record<string, unknown>, blind: unknown): Record<string, unknown> {
  if ("blind" in raw) return { ...raw, blind };
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(raw)) {
    out[k] = v;
    if (k === "answerSource") out.blind = blind;
  }
  if (!("blind" in out)) out.blind = blind;
  return out;
}

function main() {
  const args = process.argv.slice(2);
  const samplesAt = args.indexOf("--samples");
  const samplesPath = samplesAt >= 0 ? args[samplesAt + 1] : undefined;
  const setPath = args.find((a, i) => !a.startsWith("--") && (samplesAt < 0 || i !== samplesAt + 1));
  if (!setPath || !samplesPath || samplesPath.startsWith("--")) {
    console.error("Usage: pnpm teil:dialog-check <set.json> --samples <samples.json> [--record]");
    process.exit(2);
  }
  const raw = JSON.parse(fs.readFileSync(setPath, "utf8")) as Record<string, unknown>;
  const parsed = parseTeilSetFile(raw);
  if (!parsed.ok) {
    console.error(`${setPath} is not a valid set file:\n${parsed.errors.map((e) => `  - ${e}`).join("\n")}`);
    process.exit(1);
  }
  const file = parsed.file;
  const input = parseDialogReviewInput(JSON.parse(fs.readFileSync(samplesPath, "utf8")));
  if (!input.ok) {
    console.error(`${samplesPath} is not a samples file:\n${input.errors.map((e) => `  - ${e}`).join("\n")}`);
    process.exit(1);
  }
  const { samples } = input.input;

  console.log(`${file.key} (${file.level} ${file.part}): ${samples.length} answers`);
  samples.forEach((x, i) => {
    const head = `#${i + 1} turn ${x.turn} ${x.kind.toLowerCase()}${x.topic ? ` [${x.topic}]` : ""}: ${quote(x.answer)}`;
    let routed: string;
    try {
      const r = routeSamples(file, [x])[0];
      routed = r.next === null ? "-> end of the dialogue" : `-> turn ${r.next}, ${r.line === "ALT" ? "ALTERNATIVE" : "default"} line: ${quote(r.say ?? "")}`;
    } catch (error) {
      routed = `-> ${error instanceof Error ? error.message : String(error)}`;
    }
    console.log(head);
    console.log(`     ${routed}`);
    console.log(`     ${verdict(x)}`);
  });
  const gaps = dialogSampleGaps(file, samples);
  console.log("");
  console.log(gaps.length ? `The answers still lack:\n${gaps.map((g) => `  - ${g}`).join("\n")}` : "The answers cover every turn and reach every line.");

  if (!args.includes("--record")) process.exit(0);
  const r = recordDialogReview(file, input.input);
  if (!r.ok) {
    console.log(`\nNot recorded, the review is not agreed:\n${r.problems.map((p) => `  - ${p}`).join("\n")}`);
    process.exit(1);
  }
  const reviewPath = dialogReviewPath(setPath);
  fs.writeFileSync(reviewPath, JSON.stringify(r.review, null, 2) + "\n");
  fs.writeFileSync(setPath, JSON.stringify(withBlind(raw, r.blind), null, 2) + "\n");
  console.log(`\nAGREED. Wrote ${reviewPath} and the blind block of ${setPath}:`);
  console.log(JSON.stringify(r.blind, null, 2));
}

try {
  main();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
