# Teil template, set model and intake Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the bank a fixed part ("Teil") template for A1-C1, a set entity that is served whole, and a tool that imports official exam sets from files kept outside the repo.

**Architecture:** The owner's blueprint JSON becomes one repo-owned constant (`src/lib/exam/teil/`). A new table `teil_sets` groups stimuli and items; old engines keep drawing only what they draw today through one shared pool condition. Official sets are transcribed offline into JSON set files (outside the repo, copyrighted), checked by a pure template checker, and loaded into a database by `pnpm teil:import`.

**Tech Stack:** TypeScript, Next.js 16, Drizzle + Postgres, zod 4, vitest, tsx scripts, sharp, ffprobe.

**Spec:** `docs/superpowers/specs/2026-12-04-teil-exam-system-design.md` (this plan covers "Order of work" steps 1 and 2).

## Global Constraints

- Code, comments, file names and commit messages in English. No em-dash (U+2014) anywhere.
- Official and publisher content is copyrighted: set files, page images, audio and extracted text live under `~/Desktop/Projects/kademe-kaynaklar/` and never enter the repo, a test fixture, a commit message or a log line longer than a title.
- "Official questions are never edited" (ledger 2, 11): no tool rewrites a prompt, option, text or key of an `OFFICIAL` or `PUBLISHER` set.
- Levels of the Teil system are A1-C1; C2 has no parts.
- Old engines (placement, verification, course tests, bank screen, top-up) must behave exactly as before: no status change, no row they draw today disappears, no imported official row appears in their draws.
- Migrations are versioned Drizzle files; next number is `0033`. Never `db:reset`, never touch port 3100 or the `kademe_platform` database; work on an own copy (`kademe_teil`, port 5434).
- Done for every task = `npx tsc --noEmit` clean, `npx eslint src scripts` 0 errors, `pnpm vitest run <touched tests>` green; the last task also runs the full `pnpm test`.
- Nothing is deployed by this plan.

## Review Focus

1. An imported official item must not be drawn by placement or verification: `inBankPool()` is used by every old pool query (Task 2 test greps for stragglers).
2. `bank:topup --retire-stale` must not retire or sync imported sets (Task 2: `BANK_SCOPE` uses the pool condition; Task 5 imports with origin `TEACHER`).
3. Re-running the import with the same files changes nothing; a changed file never edits rows in place (Task 4 planner tests: `SKIP`, `NEW_VERSION`).
4. A Hören set whose clip has neither a recording nor a transcript is refused with a reason, not imported silent (Task 3 `NO_AUDIO_SOURCE`).
5. A set file that points at a media file outside its own folder (`../`) or at a missing file is refused before any row is written (Task 4 `mediaProblems`).

---

### Task 1: Template constant

**Files:**
- Create: `src/lib/exam/teil/types.ts`, `src/lib/exam/teil/template.ts` (generated, then committed), `src/lib/exam/teil/template.test.ts`, `scripts/teil-template-build.ts`
- Modify: `package.json` (script `"teil:template": "tsx scripts/teil-template-build.ts"`)

**Interfaces (produces):**

```ts
// types.ts
export const TEIL_LEVELS = ["A1", "A2", "B1", "B2", "C1"] as const;
export type TeilLevel = (typeof TEIL_LEVELS)[number];
export const TEIL_SKILLS = ["L", "H", "SB", "W", "S"] as const;
export type TeilSkill = (typeof TEIL_SKILLS)[number];
export const TEIL_FORMATS = ["MC3", "MATCH", "TF", "TFN", "SHORT", "SENTENCE_GAP", "CLOZE_MC3", "CLOZE_MC4",
  "WORDBANK", "FORM", "TEXT", "AUDIO", "DIALOG"] as const;
export type TeilFormat = (typeof TEIL_FORMATS)[number];
export const TEIL_SCORING = ["OBJECTIVE_KEY", "FORM_KEY", "W_TEXT", "W_SOURCE_SUMMARY", "S_MONOLOGUE",
  "S_DIALOGUE", "S_SOURCE_SUMMARY"] as const;
export type TeilScoring = (typeof TEIL_SCORING)[number];
export const TEIL_SECTION: Record<TeilSkill, Section> = { L: "READING", H: "LISTENING", SB: "GRAMMAR", W: "WRITING", S: "SPEAKING" };
export type TeilRange = { min: number; max: number };
export type TeilPart = {
  level: TeilLevel; id: string; skill: TeilSkill;
  components: Array<{ format: TeilFormat; units: number }>; // JSON order ("TF+MC3")
  units: number; rawMax: number; minutes: number;
  pointsPerUnit: number | null;            // JSON points_per_objective_item
  plays: 1 | 2 | null;                     // JSON play_count
  words: (TeilRange & { per: "TEXT" | "TOTAL" | "ANSWER" }) | null;
  clipSeconds: TeilRange | null;           // Hören only
  scoring: TeilScoring;
  criteria: Record<string, number> | null; // JSON criterion_max_points
  focus: string;                           // JSON diagnostic_focus, verbatim
  inputSpec: string;                       // JSON input_spec, verbatim
  sources: Array<{ sourceId: string; part: string; role: "primary" | "supplementary" }>;
};
// template.ts
export const TEIL_TEMPLATE: readonly TeilPart[];
export function teilPart(level: TeilLevel, id: string): TeilPart | undefined;
export function teilParts(level: TeilLevel, skill?: TeilSkill): TeilPart[]; // JSON order
export const isTeilLevel: (v: string) => v is TeilLevel;
```

- [ ] **Step 1: Write `template.test.ts`** with these pinned values (they come from the JSON):
  - 71 parts; per level A1 13, A2 13, B1 15, B2 14, C1 16; ids unique per level and matching `/^(L|H|SB|W|S)\d$/`.
  - Minutes per level 105, 138, 196, 221, 263.
  - Per level and skill `[parts, units, rawMax, minutes]`: A1 L [3,20,20,27] H [3,20,20,24] SB [2,16,16,16] W [2,6,50,25] S [3,3,50,13]; A2 L [3,24,24,35] H [3,24,24,32] SB [2,20,20,20] W [2,2,50,35] S [3,3,50,16]; B1 L [3,30,30,50] H [3,30,30,40] SB [2,24,24,30] W [3,3,50,55] S [4,4,50,21]; B2 L [3,32,32,57] H [3,32,32,45] SB [2,24,24,30] W [2,2,50,65] S [4,4,50,24]; C1 L [3,36,36,65] H [3,34,34,47] SB [2,26,26,34] W [3,3,50,85] S [5,5,50,32].
  - Every part: `units` equals the sum of its components' units; `skill` equals the id's letters; Hören parts and only they have `plays`.
  - Spot checks: B1 L3 components `[{TF,6},{MC3,6}]`, words `{min:400,max:650,per:"TOTAL"}`, first source `{sourceId:"G_B1", part:"Lesen 1/2/5", role:"primary"}`; C1 L3 components `[{TFN,6},{SENTENCE_GAP,6},{MC3,4}]`, words `{750,1000,TOTAL}`; A1 H1 plays 2, clipSeconds `{10,20}`; B1 H3 clipSeconds `{120,180}`, plays 1; B1 L1 words `{50,90,TEXT}`; B1 W1 words `{70,100,ANSWER}`, scoring `W_TEXT`, criteria `task_content` 6; A1 W1 scoring `FORM_KEY`, pointsPerUnit 2, rawMax 10.
- [ ] **Step 2: Run it, expect failure** (`pnpm vitest run src/lib/exam/teil/template.test.ts`, module not found).
- [ ] **Step 3: Write `types.ts` and `scripts/teil-template-build.ts <path-to-json>`.** The script reads `levels.<L>.parts[]` and writes `src/lib/exam/teil/template.ts` (a header comment says: generated once from the owner's blueprint v2.0-pilot, owned by the repo since, corrections are logged in `docs/superpowers/specs/2026-12-04-teil-corrections.md`). Field map: `format_breakdown` -> `components` in the order of the `format` string split on `+`; `response_units` -> `units`; `raw_max`, `minutes`, `play_count` -> `plays`, `points_per_objective_item`, `scoring_mode`, `criterion_max_points`, `diagnostic_focus`, `input_spec`, `reference_mapping[{source_id, reference_part, role}]`. Parsed from `input_spec`: `words` from `/(\d+)–(\d+) kelime/` with `per` = `ANSWER` for skill W, `TOTAL` for A2 L3, B1 L3, B2 L3, C1 L3, else `TEXT`; `clipSeconds` for skill H only from `/(\d+)–(\d+) (sn|dk)/` (`dk` x 60). The script fails loudly if a level is missing or a format is unknown.
- [ ] **Step 4: Run** `pnpm teil:template "$HOME/Downloads/Campus_German_Academy_Pruefungssystem_A1_C1_v2 (1).json"`, write the lookup helpers at the end of the generated file, run the test, expect PASS.
- [ ] **Step 5: Commit** (`Add the Teil part template for A1-C1`).

### Task 2: Set table, columns, pool condition

**Files:**
- Modify: `src/db/schema/enums.ts`, `src/db/schema/exam.ts`, `src/lib/exam/types.ts` (only if a shared type is needed), and every pool query listed below
- Create: `src/lib/exam/teil/sources.ts`, `drizzle/migrations/0033_teil_sets.sql` (+ journal entry and snapshot, via `pnpm db:generate`), `src/db/bank-pool.ts`, `src/db/bank-pool.test.ts`

**Interfaces (produces):**

```ts
// enums.ts
// TEIL_SET_SOURCES = ["OFFICIAL", "PUBLISHER", "SCHOOL", "AI"] as const, declared in the new file src/lib/exam/teil/sources.ts (with type TeilSetSource)
export const teilSetSource = pgEnum("teil_set_source", TEIL_SET_SOURCES);
// exam.ts
export const teilSets = pgTable("teil_sets", {
  id uuid pk; orgId uuid notNull -> organizations (cascade);
  key text notNull;            // natural key of the set file, e.g. "official/telc-b1-uebungstest-1/lesen-1"
  version integer notNull default 1;
  level cefrLevel notNull; part text notNull;   // "L3"
  format text notNull;                           // one TeilFormat: a set fills one component of its part
  source teilSetSource notNull;
  provider text;                                 // "goethe" | "telc" | "oesd" | "testdaf" | publisher name
  sourceRef jsonb $type<{ file: string; exam: string; part: string; pages?: string }>;
  licenseNote text notNull default "";
  title text notNull; instruction text notNull default "";
  status itemStatus notNull default "DRAFT";
  contentHash text notNull;                      // sha256 of the canonical set file content
  blind jsonb $type<{ agreed: boolean; solver: string; notes?: string }>;
  createdAt, updatedAt
}, unique (orgId, key, version), index (orgId, level, part, status));
// items: teilSetId uuid -> teilSets (restrict), teilOrder integer; index items_teil_set_idx (teilSetId, teilOrder)
// stimuli: teilSetId uuid -> teilSets (restrict), teilOrder integer, images jsonb $type<ImageRef[]>
// bank-pool.ts
/** Items the pre-Teil engines, the bank screen and the seed top-up may see: not a course row, and not in a set unless the set is a SCHOOL set (existing bank content tagged for Teil draws). */
export const inBankPool: () => SQL;          // on `items`
export const stimulusInBankPool: () => SQL;  // on `stimuli`
```

- [ ] **Step 1: Write `bank-pool.test.ts`:** (a) a source scan over `src/**/*.ts(x)` and `scripts/**/*.ts`, excluding tests and `src/db/bank-pool.ts`, expects zero matches of `isNull(items.courseForm)` and `isNull(stimuli.courseForm)`; (b) the SQL text of `inBankPool()` (render with a `PgDialect().sqlToQuery`) contains `"course_form" is null`, `"teil_set_id" is null` and `'SCHOOL'`.
- [ ] **Step 2: Run, expect failure.**
- [ ] **Step 3: Schema + migration.** Add the enum, table and columns; `DATABASE_URL=postgresql://kademe:kademe@localhost:5434/kademe_platform pnpm db:generate` (generate only reads the schema; it must not connect or migrate), rename the file to `0033_teil_sets.sql` keeping the journal tag in step, check the SQL only creates the type, the table, five columns, two FKs and indexes.
- [ ] **Step 4: Pool condition.** Implement `bank-pool.ts` and replace `isNull(items.courseForm)` / `isNull(stimuli.courseForm)` by `inBankPool()` / `stimulusInBankPool()` at: `src/app/(manager)/exam/bank/bank-scope.ts:11`, `src/solutions/language-exam/advanced-cards.ts:26`, `src/server/exam-exposure.ts:49`, `src/server/panel.ts:179-180`, `src/server/item-generation-job.ts:38,47`, `src/server/bank-import.ts:227-228,412-414`, `src/lib/exam-flow.ts:539,567`. `COURSE_SCOPE` (`isNotNull`) stays. Existing tests that assert the old expression (e.g. `bank-scope.test.ts`) are updated to the new one, not deleted.
- [ ] **Step 5: Apply the migration to an own DB copy** (`kademe_teil`, created as in the local-dev recipe: `docker exec kademe-db createdb -U kademe kademe_teil && docker exec kademe-db sh -c "pg_dump -U kademe -Fc kademe_platform | pg_restore -U kademe -d kademe_teil --no-owner"`), `DATABASE_URL=...kademe_teil npx tsx src/db/migrate.mts`, expect it to apply 0033 and `\d teil_sets` to show the table. Leave the copy in place (Task 5 uses it).
- [ ] **Step 6: Run** `pnpm vitest run src/db src/server src/app/\(manager\)/exam/bank src/lib/exam-flow` and tsc; expect green. Commit (`Add Teil sets to the bank schema and one pool condition for the old engines`).

### Task 3: Set checker

**Files:**
- Create: `src/lib/exam/teil/format.ts`, `src/lib/exam/teil/check.ts`, `src/lib/exam/teil/check.test.ts`

**Interfaces:**
- Consumes: `TeilPart`, `TeilFormat`, `teilPart` (Task 1); `ItemContent`, `ItemKey`, `ItemType`, `textGapKindOf` (`src/lib/exam/types.ts`); `courseUnits` (`src/lib/exam/course/units.ts`).
- Produces:

```ts
// format.ts
/** The Teil format of a bank item, or null when the engine has no such format yet (FORM, DIALOG) or the item fits none. */
export function teilFormatOf(item: { type: ItemType; skillTag: string; content: ItemContent }): TeilFormat | null;
export function teilUnits(item: { type: ItemType; content: ItemContent; key: ItemKey }): number; // courseUnits, but 1 for writing and speaking
export const TEIL_FORMATS_NOT_BUILT: readonly TeilFormat[]; // ["FORM", "DIALOG"]
// check.ts
export type CheckableSet = {
  level: string; part: string; format: string; source: "OFFICIAL" | "PUBLISHER" | "SCHOOL" | "AI";
  stimuli: Array<{ ref: string; body: string; maxPlays: number | null; hasRecording: boolean; hasScript: boolean; seconds: number | null }>;
  items: Array<{ type: ItemType; skillTag: string; content: ItemContent; key: ItemKey; stimulus: string | null }>;
};
export type TeilIssueCode = "UNKNOWN_PART" | "FORMAT_NOT_IN_PART" | "FORMAT_NOT_BUILT" | "ITEM_FORMAT" | "EMPTY" |
  "UNKNOWN_STIMULUS" | "NO_AUDIO_SOURCE" | "UNITS" | "WORDS" | "PLAYS" | "CLIP_SECONDS";
export type TeilIssue = { code: TeilIssueCode; message: string };
export function checkTeilSet(set: CheckableSet): TeilIssue[];
export const wordCount: (text: string) => number; // whitespace-separated tokens containing a letter or digit
```

`teilFormatOf` map: `SINGLE_CHOICE` with exactly 3 options and no `pick` -> `MC3`; `MATCHING` with `skillTag === "reading.structure"` -> `SENTENCE_GAP`, other `MATCHING` -> `MATCH`; `TRUE_FALSE_NG` -> `TF` when `twoWay`, else `TFN`; `SHORT_TEXT` -> `SHORT`; text gaps: `CLOZE` with every gap having 3 choices -> `CLOZE_MC3`, 4 -> `CLOZE_MC4`, `WORDBANK` -> `WORDBANK`; `WRITING_PROMPT` -> `TEXT`; `SPEAKING_PROMPT` -> `AUDIO`; everything else null.

`checkTeilSet` rules. For every source: part exists at the level (`UNKNOWN_PART`); `format` is a component of the part (`FORMAT_NOT_IN_PART`); format is built (`FORMAT_NOT_BUILT`); at least one item (`EMPTY`); every item's `teilFormatOf` equals `format` (`ITEM_FORMAT`); every `item.stimulus` names a stimulus of the set (`UNKNOWN_STIMULUS`); Hören: every stimulus has a recording or a script (`NO_AUDIO_SOURCE`). Only for `AI` and `SCHOOL` (the template binds them in every field; official and publisher sets keep their own counts, lengths and plays): summed `teilUnits` equals the component's units (`UNITS`); words in range (`WORDS`: per `TEXT` each stimulus body, per `TOTAL` the sum, per `ANSWER` the item's `minWords`/`maxWords` equal the range); every stimulus `maxPlays` equals `part.plays` (`PLAYS`); known `seconds` within `clipSeconds` (`CLIP_SECONDS`).

- [ ] **Step 1: Write `check.test.ts`** with small invented fixtures (never official text): one passing AI set for B1 L3/TF (6 two-way statements, two texts totalling 400-650 words built by repeating a word); the same set with 5 statements -> `UNITS`; with 300 words -> `WORDS`; as `OFFICIAL` with 5 statements and 300 words -> no issue; a TFN item in a TF set -> `ITEM_FORMAT`; format `MATCH` on B1 L3 -> `FORMAT_NOT_IN_PART`; level `C2` -> `UNKNOWN_PART`; A1 W1 `FORM` -> `FORMAT_NOT_BUILT`; A1 H1 set whose clip has neither recording nor script -> `NO_AUDIO_SOURCE`; AI A1 H1 clip with `maxPlays` 1 -> `PLAYS`; an item pointing at stimulus "x" not in the set -> `UNKNOWN_STIMULUS`; `teilFormatOf` cases for each mapped format including a 4-option single choice -> null.
- [ ] **Step 2: Run, expect failure. Step 3: Implement. Step 4: Run, expect PASS. Step 5: Commit** (`Check Teil sets against the part template`).

### Task 4: Set file format and import planner

**Files:**
- Create: `src/lib/exam/teil/set-file.ts`, `src/lib/exam/teil/set-file.test.ts`, `src/server/teil-import-plan.ts`, `src/server/teil-import-plan.test.ts`, `docs/TEIL-SETS.md` (the file format with one invented example, the folder layout, the commands)

**Interfaces:**
- Consumes: `checkTeilSet`, `CheckableSet` (Task 3); `validateItem` (`src/lib/exam/validate.ts`); `canonicalJson` (`src/db/seed-bank/seed-key.ts`).
- Produces:

```ts
// set-file.ts: one JSON file per set, at <root>/<provider>/<exam>/<name>.set.json, media beside it in ./media/
export const teilSetFileSchema: z.ZodType<TeilSetFile>;
export type TeilMediaRef = { file: string; alt?: string };      // path relative to the set file's folder
export type TeilSetFile = {
  schema: 1;
  key: string;                       // /^[a-z0-9][a-z0-9/-]*$/
  level: TeilLevel; part: string; format: TeilFormat;
  source: "OFFICIAL" | "PUBLISHER" | "SCHOOL" | "AI";
  provider: string | null;
  sourceRef: { file: string; exam: string; part: string; pages?: string };
  licenseNote: string; title: string; instruction: string;
  stimuli: Array<{ ref: string; title: string; body: string; topic?: string; images?: TeilMediaRef[];
    audio?: { file: string }; speakers?: Array<{ label: string; voice: "A" | "B" | "C" | "D" }>; maxPlays?: 1 | 2 | 3 }>;
  items: Array<{ stimulus: string | null; type: ItemType; skillTag: string; prompt: string;
    content: unknown; key: unknown; rubric?: unknown; points?: number; explanation?: string }>;
  answerSource: string;              // where the official key was read, e.g. "Lösungen p. 34"
  blind?: { agreed: boolean; solver: string; notes?: string };
  waive?: string[];                  // item problem codes the lead accepted for this set
};
export function parseTeilSetFile(json: unknown): { ok: true; file: TeilSetFile } | { ok: false; errors: string[] };
/** Pictures inside item content are written as { file, alt } where the bank has an ImageRef; this lists every media path of the file. */
export function mediaFilesOf(file: TeilSetFile): string[];
export function mediaProblems(file: TeilSetFile, exists: (relPath: string) => boolean): string[]; // absolute paths, "..", missing files
export function setContentHash(file: TeilSetFile): string;   // sha256 of canonicalJson without `blind`
export function toCheckable(file: TeilSetFile, audioSeconds: Record<string, number>): CheckableSet;
// teil-import-plan.ts
export type ExistingSet = { key: string; version: number; contentHash: string; status: string };
export type SetAction =
  | { kind: "CREATE"; version: 1 }
  | { kind: "SKIP"; reason: "UNCHANGED" }
  | { kind: "NEW_VERSION"; version: number; retire: number }   // retire = the version being replaced
  | { kind: "REFUSE"; reasons: string[] };
export function planSetImport(file: TeilSetFile, existing: ExistingSet[], opts: {
  issues: TeilIssue[]; itemProblems: string[]; mediaProblems: string[]; allowUnverified: boolean }): SetAction;
```

`planSetImport`: `REFUSE` when there is any issue, any item problem whose code is not in `waive`, any media problem, or (`OFFICIAL`/`PUBLISHER`) `blind?.agreed !== true` unless `allowUnverified`; else `SKIP` when the highest existing version has the same hash; `NEW_VERSION` (highest + 1, retiring the highest) when the hash differs; `CREATE` when the key is new.

- [ ] **Step 1: Tests.** `set-file.test.ts`: a valid invented file parses; missing `answerSource`, bad `key`, unknown level `C2`, `schema: 2` are refused with a message naming the field; `mediaFilesOf` finds stimulus images, audio, option pictures and matching-target pictures; `mediaProblems` flags `../x.png`, `/abs.png` and a missing file; `setContentHash` ignores `blind` and key order and changes when one option text changes. `teil-import-plan.test.ts`: the five action paths above, and an official file without `blind` refused with a reason mentioning the blind solve, accepted with `allowUnverified`.
- [ ] **Step 2: Run, expect failure. Step 3: Implement. Step 4: Run, expect PASS.**
- [ ] **Step 5: Write `docs/TEIL-SETS.md`** (under 80 lines: layout, the JSON shape with an invented B1 L3 TF example, how each Teil format maps to a bank item with a pointer to an existing seed example per format, the commands of Task 5). **Commit** (`Define the Teil set file and plan its import`).

### Task 5: `teil:import` and `teil:report`

**Files:**
- Create: `src/server/teil-import.ts`, `scripts/teil-import.ts`, `scripts/teil-report.ts`, `src/server/teil-import.test.ts` (pure row builders only)
- Modify: `package.json` (`"teil:import": "tsx scripts/teil-import.ts"`, `"teil:report": "tsx scripts/teil-report.ts"`)

**Interfaces:**
- Consumes: Task 2 schema, Task 4 everything, `thetaForLevel` and the row shapes of `courseItemRow` / `stimulusRow` in `src/server/bank-import.ts`, `getStorage().putObject` (`src/lib/storage.ts`), `audioKeyFor` (`src/lib/tts.ts`), `BANK_IMAGE_KEY` (`src/lib/exam/image-refs.ts`), the guard used by `scripts/bank-topup.ts` (`src/db/working-db-guard.ts`).
- Produces:

```ts
// src/server/teil-import.ts
export function setRow(file: TeilSetFile, orgId: string, version: number): typeof teilSets.$inferInsert;
export function stimulusRows(file: TeilSetFile, ...): Array<typeof stimuli.$inferInsert>; // section from TEIL_SECTION, origin "TEACHER" (or "AI"), teilOrder = index
export function itemRows(file: TeilSetFile, ...): Array<typeof items.$inferInsert>;       // teilOrder = index, orderInStimulus 1-based per stimulus, status = set status, points default 1
export async function importTeilSets(root: string, opts: { orgId: string; dryRun: boolean; allowUnverified: boolean }): Promise<ImportReport>;
export type ImportReport = { created: string[]; newVersions: string[]; skipped: string[]; refused: Array<{ key: string; reasons: string[] }> };
```

Behaviour: walk `root` for `*.set.json`; per file parse, probe audio seconds with `ffprobe`, `checkTeilSet`, `validateItem` per item, `planSetImport`. `CREATE` / `NEW_VERSION` in one transaction per set: upload pictures (sharp to webp, key `bank/images/<sha16 of the webp bytes>.webp`, with width and height) and recordings (key `audioKeyFor(sha256 of the bytes, "mp3")`, `audioMime`, `audioDurationMs`, `audioSourceHash` null), insert the set as `APPROVED` (ledger 2; `AI` and `SCHOOL` files are out of scope here and are refused with "not an intake source"), its stimuli and items; on `NEW_VERSION` set the replaced version's set, items to `RETIRED`. A clip with a script and no recording is inserted without audio (`bank:tts` voices it later). The script refuses a database whose name does not end in `_teil` or `_check` unless `--allow-working-db`, like the top-up; `--org <slug>` picks the organisation (default: the only one, error if several). `teil:report` prints, from the database, sets per level and part against the template (parts with no set marked) and, given `--root`, the refused files with reasons; `--markdown <path>` writes the same as a table.

- [ ] **Step 1: Tests** for `setRow`, `stimulusRows`, `itemRows` on an invented file: section from the part's skill, orders, `teilSetId` linkage left to the caller, origin, status, no `seedKey`, no `courseForm`.
- [ ] **Step 2: Run, expect failure. Step 3: Implement. Step 4: Run, expect PASS.**
- [ ] **Step 5: End to end on `kademe_teil`:** write one invented set file with a picture and a short mp3 (generate the mp3 with `ffmpeg -f lavfi -i sine=frequency=440:duration=3`) under the scratch directory, run `--dry-run` (prints CREATE), run for real, run again (SKIP), change one option and run (NEW_VERSION, old rows RETIRED), then check with SQL that `select count(*) from items where teil_set_id is not null` rows are invisible to `inBankPool()` and that the bank screen count is unchanged from before the import. Delete the invented rows afterwards.
- [ ] **Step 6:** full `pnpm test`, tsc, eslint. **Commit** (`Import Teil set files into the bank and report coverage`).

### Task 6: First intake run (content work, no repo code)

Run by the lead with transcription agents; everything stays under `~/Desktop/Projects/kademe-kaynaklar/`.

- [ ] **Step 1: Prepare sources.** For each official file on disk (and each Drive file once downloaded to `kademe-kaynaklar/drive/`): unpack archives into their own folder, `pdftotext -layout`, `pdftoppm -r 110 -png` page images; list recordings with `ffprobe` durations. Output: `kademe-kaynaklar/intake/<source>/{text.txt,pages/,audio/}` and one `sources.tsv` (file, provider, level, kind OFFICIAL or PUBLISHER, has key, has transcript, has audio).
- [ ] **Step 2: Map.** Per source, a table of its exam parts against the template (`reference_mapping` plus format): template part, component format, or "no part" with the reason. Parts whose official format differs from the template go to `docs/superpowers/specs/2026-12-04-teil-corrections.md` (part, JSON value, official value, source) and the template constant is corrected (ledger 11).
- [ ] **Step 3: Transcribe** each mapped part into a `*.set.json` (text as text, pictures cropped from the page image into `media/`, key from the official Lösungen, transcript from the booklet as the stimulus body, the recording cut or referenced). No model writes or repairs a question, text or key; an unreadable passage means the set is skipped with the reason.
- [ ] **Step 4: Blind solve.** A second agent solves every objective set from the set file without `key`; the lead compares with the official key and writes `blind`. A mismatch blocks the set until the transcription is fixed from the source or the set is dropped.
- [ ] **Step 5: Import** into `kademe_teil` with `pnpm teil:import`, then `pnpm teil:report --markdown`; the report (counts per level and part, skipped and why) goes to the user. No file of this step is committed except the corrections table and the report's numbers.
