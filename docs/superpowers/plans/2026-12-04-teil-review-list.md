# Teil sets in the bank: coverage, after-the-fact review of AI sets (spec step 5) Implementation Plan

> For agentic workers: REQUIRED SUB-SKILL: superpowers:subagent-driven-development (or superpowers:executing-plans). Package A (data) is merged first; package B (screen) branches from A's commit. Each package sees only its own section plus the header sections.

**Goal:** The teacher (Halil Bey) sees, per level and part, how many sets the Teil exams can draw and from which source, which sets sit in the bank unserved and why, and works through a list of AI sets that went live without him (ledger 7): he opens a set as the candidate meets it with the key filled in, sees how often it was served and how candidates scored on it, and marks it fine or retires it with a reason. Any set (official and publisher included) can be retired; none is ever edited here.

**Architecture:** Three review columns on `teil_sets` (migration 0035). Retiring writes only the `teil_sets` row (status RETIRED + verdict + note); items, stimuli and every served snapshot stay as they are, so running and finished exams are untouched and old engines keep serving SCHOOL items (`inBankPool()` ignores set status). The screen is a second view of the bank (`/exam/bank/teil`, `/exam/bank/teil/[setId]`) reached by a two-way switch on the bank page; it reads through a new server module outside the bank folder, filtered on `teil_sets.org_id`, so the bank folder's `bankItem(orgId)` rule (bank-scope.test.ts) still holds. Servability gets one named reason per set (`teilSetServability`), and `isServableSet` becomes `reason === "SERVABLE"`, so the screen, the wizard's stock rule and the draw can never disagree.

**Spec:** `docs/superpowers/specs/2026-12-04-teil-exam-system-design.md` ("AI sets (phase 2)", "Stock rule", ledger 2, 7, 11). Engine plan: `docs/superpowers/plans/2026-12-04-teil-exam-engine.md` ("Hooks for steps 5 to 7"). Set files: `docs/TEIL-SETS.md`.

## Global constraints

- Code, comments, commits in English; no em-dash (U+2014) anywhere. Official set content never enters a test or log; tests use invented content (`set-file.examples.ts`).
- Databases: never `kademe` / port 3100 / `kademe_platform`; scripts and Chrome only against a `*_teil` or `*_check` copy. Nothing deployed.
- UI: read `docs/design/RULES.md` and `docs/design/ux-designs/ux-kademe-2026-10-16/DESIGN.md` first. Bank look: `Card`, `tnum` tables, accent-soft pill tabs, vault aside on the detail page (as `/exam/bank/[id]`). One filled button per screen; an empty part is a yellow-soft chip, never red; colour never the only signal; undo strip (`src/components/ui/undo-strip.tsx`) instead of "are you sure".
- Next.js 16: read `node_modules/next/dist/docs/` for routes, pages and server actions before writing one.
- Done per task: `npx tsc --noEmit`, `npx eslint src scripts` 0 errors, touched tests green; each package ends with full `pnpm test`.

## Decisions

- R1 Review marks live on the set version (`teil_sets` row): `reviewed_by`, `reviewed_at`, `review_verdict` (enum `teil_set_verdict`: FINE, RETIRED), `review_note`. A new version from a changed file starts unreviewed. Why: the teacher judged that content, not the key.
- R2 Retire = `status RETIRED` + verdict RETIRED + reason (3-500 chars) on the set row only. Never items, stimuli, item_responses. Why: served snapshots must not change; a SCHOOL set's items also serve the old placement and Zwischentest, which keep their content until switched (spec "Existing bank").
- R3 Restore (and the undo strip) puts a teacher-retired set back to APPROVED with verdict null, only when it is still the newest version of its key. Why: an older version must never come back over a newer one.
- R4 A teacher's retirement is sticky against `pnpm teil:import`: an unchanged file is skipped (today's behaviour); a changed file of a key whose newest version the teacher retired is refused (`RETIRED_BY_TEACHER: <date>: <note>`) unless the import runs with `--revive`. Why: today a changed file silently becomes a new APPROVED version, undoing the teacher's decision; agents may only bring a set back on purpose, after fixing what he named.
- R5 Permission: mark fine, retire, restore need `bank:approve` (OWNER, MANAGER). Why: a judgement on live content, like approving an item.
- R6 Stock numbers per part: "servable" = the newest version per key that the draw can serve, split by source (OFFICIAL, PUBLISHER, SCHOOL, AI); "in the bank, not served" apart, by reason (FORMAT_NOT_IN_PART, NO_AUDIO, ITEM_NOT_APPROVED, NO_ITEMS); "never served yet" = servable sets with 0 sittings; "retired by the teacher" apart. A part with several components counts the smallest component (that is what the stock rule needs); the split per component is in the part strip. Target 3 per part (spec's first AI target), shown, not enforced.
- R7 Usage: "served" = number of section runs (sittings) that served at least one item of the set version, any exam and engine; "last served" = latest `served_at`. Score: objective sets = units right / units served over submitted runs (not reached = 0, as the engine scores; teacher acceptances not counted); productive sets = number of decided Teil gradings and their mean points share of the part maximum (`taskPoints` / `rawMax`); old-engine gradings (CEFR levels) are counted as graded only.
- R8 Preview = the snapshots the engine would serve (`buildSnapshot(itemId, db, freezeTeil("VERIFICATION", level, [skill]))`: tag, D18 stimulus kind, part plays), in set order, rendered with the result page's review cards filled with the key (`reviewCard(snapshot, keyAnswer(snapshot))`, every unit marked correct), stimulus text and pictures, audio player (signed URL) and transcript. Why: same content, order and answer key the candidate meets, in the teacher's existing visual language; the live candidate components need a token-scoped image route and client state.
- R9 The view opens on "AI sets to review" (AI, APPROVED, verdict null), newest first, max 200 rows; filters level, part, source, review state (to review, fine, retired, all). A coverage cell click filters the list to that level and part.
- R10 No in-app generator now (lead decision). Hook, for later: `src/server/teil-generation-job.ts` taking `{ orgId, level, part, topic }`, producing a `TeilSetFile` (model writes, template test `checkTeilSet`, separate blind solver, Hören no-script check), then the AI branch of `planSetImport` and an import entry that takes a parsed file instead of a folder (`importTeilSetFile(orgId, file, media)`, split out of `importTeilSets`). The button would sit on an empty or under-target coverage cell of this view. Nothing of it is built now.

## Conflicts found

1. Re-import undoes a retirement (R4): `planSetImport` returns NEW_VERSION (APPROVED) for any changed file. Fixed in A3.
2. Bank scope: every items query in `src/app/(manager)/exam/bank/` must start from `bankItem(orgId)`, which excludes non-SCHOOL Teil items. The Teil view therefore reads only through `src/server/teil-review.ts` (outside the folder, filtered on `teil_sets.org_id`); the bank folder files never contain `eq(items.orgId`.
3. Retiring a SCHOOL set stops only Teil draws; its items keep serving the old engines (R2). The set page says so in one line, so the teacher does not expect it gone from the placement.
4. "Unserved" means two things in this project: in the bank but not drawable (`teil:report` vocabulary) and never yet served to a candidate. Both are shown, with different words (R6).
5. Migration number: 0035 is the next free one; step 6 (dialogue) also needs a migration. Whichever merges second regenerates on top.
6. `docs/TEIL-SETS.md` is edited here ("AI sets": review, sticky retirement, `--revive`) and by step 7 (one serving sentence). If both run in parallel, step 7's sentence goes in after this merges.
7. `answerFor` (key as an answer) lives in `src/server/simulate.ts`; B moves it to `src/lib/exam/key-answer.ts` as `keyAnswer` + `wrongAnswer` and simulate.ts re-exports it (no behaviour change). Step 7 does not touch simulate.ts.
8. Usage of SCHOOL sets includes old-engine serves (their items are in the pool), so their "served" numbers are much higher than AI sets'. Shown as is, labelled "every exam".

## Package map

| Package | Owns | Needs |
|---|---|---|
| A Data | `drizzle/migrations/0035_teil_set_review.sql` + meta, `src/db/schema/{exam,enums}.ts` (review columns, enum), `src/server/teil-sets.ts` (+test: servability), new `src/lib/exam/teil/coverage.ts` (+test), new `src/server/teil-review.ts` (+test), `src/server/teil-import-plan.ts` (+test), `src/server/teil-import.ts` (existing rows read with verdict, `--revive` passthrough), `scripts/teil-import.ts` (flag), `docs/TEIL-SETS.md` ("AI sets") | engine merged (it is) |
| B Screen | `src/app/(manager)/exam/bank/page.tsx` (switch only), new `src/app/(manager)/exam/bank/teil/page.tsx`, new `src/app/(manager)/exam/bank/teil/[setId]/page.tsx`, new `src/app/(manager)/exam/bank/teil-actions.ts` (+test), new `src/components/panel/teil-bank/*` (switch, coverage card, list, set preview, review form) (+render tests), new `src/lib/exam/key-answer.ts` (+test), `src/server/simulate.ts` (re-export only), new `src/i18n/messages/teil-bank.{tr,en,de}.json` + registration in `src/i18n/manager.ts` | A |

---

## A Data

### A1 Migration and schema

`teil_set_verdict` enum (FINE, RETIRED); on `teil_sets`: `reviewed_by uuid references users(id) on delete set null`, `reviewed_at timestamptz`, `review_verdict teil_set_verdict`, `review_note text`; index `teil_sets_review_idx (org_id, source, review_verdict)`. Additive only. `pnpm db:generate` (file named `0035_teil_set_review.sql`), apply on a scratch `*_check` copy, a second `db:generate` shows no change; `migration-files.test.ts`, `migrations-sql.test.ts` green. Drizzle: `reviewedBy`, `reviewedAt`, `reviewVerdict`, `reviewNote` (mirror `items.reviewedBy`).

### A2 Servability with a reason: `src/server/teil-sets.ts`

```ts
export type TeilSetServability = "SERVABLE" | "NOT_APPROVED" | "FORMAT_NOT_IN_PART" | "NO_ITEMS" | "ITEM_NOT_APPROVED" | "NO_AUDIO";
export function teilSetServability(
  set: { level: string; part: string; format: string; source: TeilSetSource; status: string },
  items: ReadonlyArray<{ status: string }>,
  stimuli: ReadonlyArray<{ audioKey: string | null; speakers: unknown[] | null }>,
): TeilSetServability; // checks in this order; first failing reason wins
export function isServableSet(...same args): boolean; // teilSetServability(...) === "SERVABLE" (body replaced, signature unchanged)
```
Tests (fake rows): APPROVED B1 L1 MATCH, items APPROVED -> SERVABLE; RETIRED -> NOT_APPROVED; A1 L1 MC2 -> FORMAT_NOT_IN_PART; no items -> NO_ITEMS; one DRAFT item -> ITEM_NOT_APPROVED; B1 H1 MC3 with a stimulus without audio -> NO_AUDIO; a C1 S5 AUDIO set whose source stimulus has speakers and no audio -> NO_AUDIO. Existing `teil-sets.test.ts` cases unchanged.

### A3 Sticky retirement in the import: `src/server/teil-import-plan.ts`, `teil-import.ts`, `scripts/teil-import.ts`

`ExistingSet` gains `reviewVerdict: "FINE" | "RETIRED" | null`; `planSetImport(file, existing, opts & { revive: boolean })`: when the newest version of the key has `reviewVerdict === "RETIRED"` and the content hash differs -> `{ kind: "REFUSE", reasons: ["RETIRED_BY_TEACHER: retired by a teacher; fix what the note names and import with --revive"] }` unless `revive`. `teil-import.ts` selects `review_verdict` with the existing rows; `--revive` flag in the script, documented in `docs/TEIL-SETS.md` "AI sets" with two sentences on the review (sets go live at once; the teacher marks fine or retires; a retired key comes back only with `--revive`).
Tests: newest RETIRED by teacher + same hash -> SKIP UNCHANGED; + changed hash -> REFUSE with a reason starting "RETIRED_BY_TEACHER"; + changed hash and `revive` -> NEW_VERSION version 3 retire 2; newest FINE + changed -> NEW_VERSION (the new version is unreviewed).

### A4 Coverage and scores, pure: `src/lib/exam/teil/coverage.ts`

```ts
export const TEIL_STOCK_TARGET = 3;
export type TeilCoverageInput = { key: string; version: number; level: string; part: string; format: string; source: TeilSetSource; status: string; servability: TeilSetServability; verdict: "FINE" | "RETIRED" | null; sittings: number };
export type TeilComponentCoverage = { format: TeilFormat; units: number; servable: number; bySource: Partial<Record<TeilSetSource, number>> };
export type TeilPartCoverage = {
  level: TeilLevel; part: string; label: string; deferred: boolean;
  components: TeilComponentCoverage[];
  servable: number;                         // min over components; 0 for a deferred part
  unserved: Partial<Record<"FORMAT_NOT_IN_PART" | "NO_AUDIO" | "ITEM_NOT_APPROVED" | "NO_ITEMS", number>>; // APPROVED, newest version, not servable
  neverServed: number;                      // servable with sittings 0
  retiredByTeacher: number;                 // newest version, verdict RETIRED
  toReview: number;                         // AI, APPROVED, verdict null
};
export function teilCoverage(sets: readonly TeilCoverageInput[]): TeilPartCoverage[]; // 71 rows, level then template order; newest version per key only
export function objectiveShare(rows: ReadonlyArray<{ units: number; score: number | null; notReached: boolean }>): { share: number | null; units: number };
export function productiveShare(part: Pick<TeilPart, "criteria" | "rawMax">, bands: ReadonlyArray<Partial<Record<string, number | null>> | null>): { graded: number; share: number | null };
```
Tests (exact values): 71 rows, first "A1 L1", last "C1 S5"; inputs {B1 L1 MATCH OFFICIAL servable, B1 L1 MATCH AI servable sittings 0, B1 L1 MATCH AI teacher-retired, A1 L1 MC2 OFFICIAL FORMAT_NOT_IN_PART, B1 H1 MC3 OFFICIAL NO_AUDIO} -> B1 L1 servable 2, bySource {OFFICIAL 1, AI 1}, neverServed 1, retiredByTeacher 1, toReview 1; A1 L1 servable 0, unserved {FORMAT_NOT_IN_PART 1}; B1 H1 unserved {NO_AUDIO 1}; A1 S3 deferred true, servable 0; C1 L3 with only a TFN set -> components TFN 1, SENTENCE_GAP 0, MC3 0, servable 0; two versions of one key (v1 RETIRED by import, v2 APPROVED) count once. `objectiveShare` [{5, 0.6}, {5, 1}, {8, 0.5}] -> share 12/18 = 0.6667 (toBeCloseTo 4), units 18; a not reached row {5, 0, true} counts 5 units, 0 right; [] -> share null. `productiveShare` A1 W2 with one all-4 grading -> {graded 1, share 1}; one null -> {graded 0, share null}.

### A5 Server reads: `src/server/teil-review.ts`

```ts
export type TeilSetUsage = { sittings: number; lastServedAt: Date | null; objective: { share: number | null; units: number } | null; productive: { graded: number; share: number | null } | null };
export type TeilReviewRow = { id: string; key: string; version: number; level: TeilLevel; part: string; format: TeilFormat; source: TeilSetSource; provider: string | null; title: string; status: string; servability: TeilSetServability; verdict: "FINE" | "RETIRED" | null; note: string | null; reviewedAt: Date | null; reviewer: string | null; createdAt: Date; usage: TeilSetUsage };
export type TeilReviewFilter = { level?: TeilLevel; part?: string; source?: TeilSetSource; review: "OPEN" | "FINE" | "RETIRED" | "ALL" };
export async function teilCoverageOf(orgId: string, x?: Executor): Promise<TeilPartCoverage[]>;
export async function listTeilSets(orgId: string, filter: TeilReviewFilter, x?: Executor): Promise<TeilReviewRow[]>; // newest version per key, newest first, max 200
export async function teilSetUsageOf(orgId: string, setIds: readonly string[], x?: Executor): Promise<Map<string, TeilSetUsage>>; // submitted runs only
export type TeilSetPreview = { row: TeilReviewRow; part: TeilPart; instruction: string; licenseNote: string; sourceRef: { file: string; exam: string; part: string; pages?: string } | null; blind: { agreed: boolean; solver: string; notes?: string } | null; versions: Array<{ id: string; version: number; status: string; verdict: "FINE" | "RETIRED" | null }>; snapshots: ItemSnapshot[]; media: Record<string, { audioUrl: string | null; imageUrls: Record<string, string> }> };
export async function loadTeilSetPreview(orgId: string, setId: string, x?: Executor): Promise<TeilSetPreview | null>; // null for another org's set
```
"OPEN" = APPROVED and verdict null. Usage joins `item_responses -> items (teil_set_id) -> section_runs (submitted_at not null)`, aggregated in JS with `teilUnits` and the coverage functions; productive bands = `resolveTeilTask(scoring, grading).bands` when `.decided`, else the grading counts as not graded. Tests (fake db): another org's set id -> null; the where clause of every query carries `teil_sets.org_id`; usage counts two responses of one run as one sitting; an unsubmitted run is left out; preview snapshots in `teil_order`.

**Verify A:** tsc, eslint, new tests + `teil-sets.test.ts`, `teil-import*.test.ts`, `bank-pool.test.ts`; full `pnpm test`; migration on a scratch copy; `pnpm teil:import content/teil-sets/ai --dry-run` on a `_teil` copy still plans every AI file as before.

---

## B Screen

Consumes A2, A4, A5. Produces the view, the set page and the actions.

### B1 Key as an answer: `src/lib/exam/key-answer.ts`

Move `answerFor` from `src/server/simulate.ts` unchanged; export `keyAnswer(s) = answerFor(s, true)`; simulate.ts re-exports `answerFor`. Test: for the F2 examples and one item per format of `set-file.examples.ts`, `reviewCard(s, keyAnswer(s))` marks every unit "correct" (GAP right = total, CHOICE mark correct, every TFNG / MATCHING row correct, TEXT correct).

### B2 Actions: `src/app/(manager)/exam/bank/teil-actions.ts` ("use server")

```ts
export async function markTeilSetFine(formData: FormData): Promise<void>;   // setId, note? (<= 500); set APPROVED only; verdict FINE, reviewed_by/at, note; audit "bank.teil.fine"
export async function retireTeilSet(formData: FormData): Promise<void>;     // setId, reason 3..500 chars; set APPROVED only; status RETIRED, verdict RETIRED, note = reason; audit "bank.teil.retire"
export async function restoreTeilSet(formData: FormData): Promise<void>;    // setId; verdict RETIRED and newest version of its key, no newer APPROVED version; status APPROVED, verdict null; audit "bank.teil.restore"
```
`requireUser("bank:approve")`, org scope `and(eq(teilSets.id, id), eq(teilSets.orgId, user.orgId))`, `revalidatePath("/exam/bank/teil")` and the set page; redirect back with `?done=fine|retired|restored` (the retired notice carries the undo strip calling restore). Tests (fake db): retire without reason -> no write, redirect with `?error=reason`; retire writes exactly one update, on `teil_sets`, none on `items`, `stimuli` or `item_responses`; fine on a RETIRED set -> no write; restore with a newer version present -> no write; a REVIEWER -> forbidden; another org's id -> not found.

### B3 Bank switch and the Teil view: `/exam/bank/teil`

- `bank/page.tsx`: under the title a two-way switch "Sorular | Teil setleri", the second with the open-review count ("Teil setleri · 12 gözden geçirilecek"); nothing else on that page changes.
- View, top to bottom: coverage card (rows = parts grouped L, SB, H, W, S; columns A1-C1; cell = servable count in `tnum`, under it a muted source line "R 2 · AI 1" (legend below the table: R resmi, Y yayınevi, O okul, AI), "+n" muted for in the bank but not served; 0 on a built part = yellow-soft chip "boş"; deferred dialogue part = "-" with legend "diyalog, adım 6"; a part below target 3 has its count in ink, no colour); a click on a cell sets `?level=&part=` and shows a one-line strip above the list ("B1 Lesen 1: 3 servable (resmi 2, AI 1); not served 1 (no audio); never served 1; retired 1; per component TF 2, MC3 1"). Then the list: filter row (level, part, source, review state) like the bank's filter form; rows: title (German), level, part label, format, source pill, served n ("every exam"), score % or "-", review state ("gözden geçirilecek" / "iyi, H. Bey 04.12." / "çıkarıldı"), link to the set page. Empty state points at the next action ("No AI set waits for review. Coverage above shows the empty parts.").
- Pure view model `src/components/panel/teil-bank/model.ts`: `coverageCells(coverage: TeilPartCoverage[], locale): CoverageCell[][]` and `reviewRowView(row, locale)`; render tests on the model and a static render.

### B4 Set page: `/exam/bank/teil/[setId]`

Left (preview, R8): part header as the candidate sees it (German part label, set title, instruction), then per stimulus its text (`whitespace-pre-line`, pictures from signed URLs, as on `/exam/bank/[id]`) or audio player + "Transkript" (collapsed), then its items as key-filled review cards (`TextGapBody` for cloze / word bank with the pool, choices with the key marked, TF/TFN and matching rows with the key, short answers with every accepted spelling); writing/speaking tasks with prompt, pictures, word range, timers and sub-questions, rubric content points. Right (vault aside): source and provider, source reference, licence note, blind solve (agreed, solver, notes), version list (newest marked; "replaced by import" vs "retired by teacher"), servability reason in words, usage (served n, last served date, score), review state; actions: "İyi" (filled, the screen's one filled button), "Çıkar" (outline, reveals a reason field, required), for a retired set "Geri al". OFFICIAL/PUBLISHER: a line "Resmi set: düzenlenmez, yalnız çıkarılabilir." SCHOOL: "Çıkarılırsa yalnız Teil sınavlarından çıkar; eski sınavlar bu soruları sunmaya devam eder." No edit link for any set.
Tests: static render of the page model for an AI cloze set (key words shown in the text, "İyi" enabled), a retired official set ("Geri al", no edit link), a Hören set without audio ("ses yok", no player).

Strings: `teil-bank.{tr,en,de}.json` (`{"teilBank": {...}}`), registered in `src/i18n/manager.ts`; `src/i18n/messages.test.ts` green; no em-dash.

**Verify B:** tsc, eslint, new tests + `bank-scope.test.ts` (still no `eq(items.orgId` in the folder), full `pnpm test`.

---

## Chrome check for the lead

Review server on 3150 against a `kademe_teil` copy with the official and AI sets imported (`pnpm teil:import`, `pnpm bank:tts` for some Hören). Claude in Chrome only.

1. `/exam/bank`: the switch shows "Teil setleri" with the open count; open it.
2. Coverage: every level and part; B1 SB2 shows its AI word banks under "AI"; the part of an imported MC2 set shows "+1"; an official Hören part without audio shows "+n", its strip says "ses yok"; dialogue parts show "-". Click B1 SB2: strip and list filter to it.
3. Open an AI word bank set: the text with every gap's key word in place and the pool; served 0; "İyi" -> back on the list it reads "iyi" with name and date, the open count dropped by one.
4. Open another AI set, "Çıkar" without reason -> refused with the message; with a reason -> retired, undo strip; press undo -> live again; retire again for good. Coverage count of that part drops by one. `/exam/students/new` -> Seviye doğrulama at that level: if it was the part's last set, the module picker names the part as empty.
5. Open an official set: no edit link, the "düzenlenmez" line, "Çıkar" works the same.
6. A set that a Teil invitation already served (run `pnpm verify:exam --teil B2` on the copy first): served n and score show; after retiring it, that student's result page still shows the item as served.
7. Terminal: `pnpm teil:import content/teil-sets/ai` -> the retired set is "skipped"; change one word in its file and import again -> refused RETIRED_BY_TEACHER; `--revive` -> new version, unreviewed, in the list again. Revert the file.
