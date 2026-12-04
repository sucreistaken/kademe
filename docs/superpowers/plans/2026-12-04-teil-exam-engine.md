# Teil exam engine, scoring, result and report (spec step 4) Implementation Plan

> For agentic workers: REQUIRED SUB-SKILL: superpowers:subagent-driven-development (or superpowers:executing-plans). One agent builds FOUNDATION alone; P1 to P6 then run in parallel, each in its own git worktree from the foundation commit. Each package sees only its own section plus the header sections (Global constraints, Review focus, Decisions, DIALOG parts, Conflicts found).

**Goal:** A candidate sits a Teil exam (level + modules) made of official, school or AI sets drawn per part; the result is the owner's 200-point rule with per-part diagnostics; level verification and the Abschlusstest switch to it per level and module as stock arrives, while every old invitation finishes on the old engine.

**Architecture:** The engine switch is one field: `BlueprintConfig.teil` (frozen into the invitation's snapshot). A snapshot with a resolved `teil` runs the Teil path in every dispatch point (section plan, result, grading, finalize, panel, report, list, CRM); a snapshot without it runs exactly today's code. Each module is one section (one clock); its plan is the drawn sets' items in template order, so the existing section runs, navigation, listening plays, recordings, gradings and proctoring are reused unchanged. Scoring is a pure function over per-part tallies (`computeTeilResult`), stored as `ComputedResult.teil` like `ComputedResult.course`. Productive tasks are graded in JSON rubric bands 0-4 per criterion (new purpose `TEIL_RUBRIC`), proposed by the AI and confirmed by a teacher as in course tests.

**Tech stack:** TypeScript, Next.js 16 (breaking changes: read the relevant guide in `node_modules/next/dist/docs/` before writing a route, page or server action), Drizzle + Postgres, zod 4, vitest with the fake db (`src/server/create/test-fake-db.ts`), next-intl.

**Spec:** `docs/superpowers/specs/2026-12-04-teil-exam-system-design.md` ("Exam", "Scoring and result", step 4 of "Order of work"); ledger of 11 rulings is binding. Template: `src/lib/exam/teil/template.ts`; corrections: `docs/superpowers/specs/2026-12-04-teil-corrections.md`; owner JSON (read only, not at run time): `~/Downloads/Campus_German_Academy_Pruefungssystem_A1_C1_v2 (1).json`, sections `scoring` and `diagnostic_reporting`.

## Global constraints

- Levels A1-C1 only (C2 claims stay on the old engine). Modules L (Lesen), SB (Sprachbausteine), H (Hören), W (Schreiben), S (Sprechen). Module order in every exam, table and report: L, SB, H, W, S (telc order; it is also the sitting split).
- One clock per module = sum of its served parts' template minutes. For all five modules including dialogue parts: A1 105, A2 138, B1 196, B2 221, C1 263. Until step 6 (dialogue parts deferred): A1 99, A2 131, B1 185, B2 205, C1 250.
- B2 and C1 run as two sittings on one invitation when the invitation has modules of both: sitting 1 = L + SB + H, sitting 2 = W + S; the second sitting repeats the device check and the identity (reference) photo.
- Objective: 1 point per unit (gap, statement, matching row, question), no negative marking, FORM fields 2 points each. Productive: each criterion in bands 0-4, points = band / 4 x criterion maximum (the template's `criteria`, which equal `rubric_weights_percent` x part raw max). AI proposes, a teacher confirms or changes.
- Per skill: score = raw / raw max x weight; weights L 40, H 40, SB 20, W 50, S 50 = 200. Pass: every sat skill at its minimum (L 24, H 24, SB 10, W 30, S 30) and total >= 70 % of the sat maximum (140 of 200); bands at 80 % (160 Gut bestanden) and 90 % (180 Sehr gut bestanden); "Bestanden" from 70 %. Decisions on unrounded values; one decimal on screen.
- Fewer than five modules: the same rule in proportion (each sat skill at its minimum, sum >= 70 % of the sat maximum, bands at 80 % and 90 %).
- An invited module never sat leaves the result open; the teacher closes it as a partial result or as not passed.
- Abschlusstest recommendation from the total percentage with today's bands: passed -> next level ".1"; not passed: >= 59 % -> same level ".2", >= 43.75 % -> same level ".1", below -> level below ".2" (A1: "A1.1"); not passed only by a skill minimum with total >= 70 % -> same level ".2" with Schwerpunkt on that skill.
- Old invitations keep their snapshots and finish on the old engine. Zwischentest and placement are unchanged.
- Code, comments, file names, commit messages in English. No em-dash (U+2014) in any file, string, test or message. Official set content never enters the repo, a test fixture or a log line; tests use invented content only.
- Databases: never the shared `kademe` database, never port 3100 or `kademe_platform`; scripts run only against an own copy whose name ends in `_teil` or `_check`. Nothing is deployed by this plan.
- Done for every task: `npx tsc --noEmit` clean, `npx eslint src scripts` 0 errors, `pnpm vitest run <touched tests>` green. Each package ends with the full `pnpm test`.

## Review focus

1. A number on screen contradicting the decision at a threshold: 139.96 must never read "140,0 Bestanden"; L exactly 24 of 40 (raw 9 of 15) must pass its minimum. (`displayScore` floors to one decimal; tests in F3.)
2. A Hören part served without sound or with the wrong play count: a set whose clip has no audio is never drawn, and a B2/C1 clip without its own `maxPlays` gets the part's 1 play, not the exam default 2. (F7 `isServableSet`, P1.4.)
3. The second sitting: no sitting-2 clock starts before a fresh device check with a reference photo taken after sitting 1 ended; a candidate who never comes back ends with an open result (not FAIL, not "in exam" forever). (P1.5 to P1.7, P4.3.)
4. Productive scoring: band points add up to the template maxima, a criterion only a teacher can judge (intelligibility) keeps the result pending, an empty task gets rule zeros, a failed upload or AI call is never zero, and no Teil result ever finalizes without a teacher. (F4, P2.)
5. Engine dispatch: a snapshot without `teil` (every invitation before the switch, every unstocked level or module choice, every C2 claim) runs today's code at every dispatch point, and one invitation never mixes engines. (Dispatch table below; each package's "old snapshot unchanged" test.)

## Decisions (where the spec left a choice; one line why each)

- D1 Engine switch = a resolved `BlueprintConfig.teil` in the snapshot; exam modes stay (verification: LEVEL_VERIFICATION with claimedLevel = Teil level; Abschlusstest: COURSE_TEST without `course`). Why: old snapshots lack `teil`, so they keep their engine by construction; CRM `reached` keeps its meaning; no enum migration.
- D2 Two new ready templates, `teil-verification` (LEVEL_VERIFICATION) and `teil-final` (COURSE_TEST), never shown as cards; the wizard reaches them through the existing verification card and the "Kurs sonu sınavı" kind. Why: one published exam per purpose, level and modules per invitation (as `course.form`), names that describe what the student sits.
- D3 Routing per invitation (`teilRoute`): Teil when every chosen module is stocked at that row's level; otherwise the previous exam, whole and unchanged; refused when no previous exam exists (C1 Abschlusstest). The previous exam stays selectable for a level until all five modules are stocked there. Why: the two engines score incompatibly (CEFR estimate vs 200-point ratio), so "switch per module" can only mean "the Teil exam offers the stocked modules".
- D4 The template parts of the invited modules are frozen into the snapshot (`teil.parts`, with a `deferred` flag). Why: later template corrections and step 6 never move an existing invitation's clock, plan or maximum.
- D5 Draw: per part, per component in component order, one set; unseen sets at random (rng seeded at section start); all seen -> the one whose key was served longest ago (tie: key order); identity is `teil_sets.key`, so a new version of a seen set counts as seen; no preference by source. Why: spec rule; key survives re-imports.
- D6 A set missing at section start (retired after the invite): the rest of the module is served, the part is reported as missing and leaves the maximum; a module with nothing servable is SKIPPED (BANK_EMPTY) and counts as not sat. Why: never trap a candidate, never hide a gap from the teacher.
- D7 Ratios use the served units (official counts are theirs, spec "Bank: sets"), not the template counts.
- D8 Display floors to one decimal (`Math.floor(x * 10 + 1e-6) / 10`; German report with decimal comma). Why: a shown value never reaches a threshold the decision missed; matches the school's "kein Aufrunden".
- D9 A Teil result is never finalized automatically, even without W/S. Why: JSON `human_review`: no automatic certificate before calibration.
- D10 `intelligibility` and `intelligibility_fluency` are proposed null by the AI (teacher sets them from the recording), like AUSSPRACHE in course tests.
- D11 Short answers: accepted variants are the key's existing `accepted` list. A non-empty short answer that matches none is listed for the teacher (existing "accept as correct"); the list blocks finalize only when counting all listed answers right would change outcome or band, until the teacher marks them checked. Why: JSON "teacher decision on short notes" without a gate on every typo.
- D12 Speaking sub-questions: one think time, one recording; `steps[]` advance on their own answer timers inside the task's answer time (sum of steps = answerSeconds); "Nächste Frage" advances early. Why: one media asset, one transcript, one grading: no change to upload, salvage or transcription.
- D13 Sitting 2 starts on the same link any time before the link's last day; after that, modules not started are not sat. The cron also closes a Teil attempt whose link has expired, with no section running and none handed in during the last 60 minutes. The teacher can end a waiting second sitting early.
- D14 Open result closed by the teacher (PARTIAL or NOT_PASSED, reason required), stored in `exam_results.skill_overrides` under `TEIL_CLOSE`, like the course outcome override. No other override of the verdict. Why: every input (bands, accepted answers) is already teacher-editable; the rule is the owner's.
- D15 Abschlusstest C1 passed -> recommendation "C2" (placement names C2 without halves). Schwerpunkt covers any skill below its minimum, not only S and W.
- D16 Once FINAL, the Teil result is not recomputed (the course path rewrites `computed` after FINAL; Teil does not), so panel, report and CRM never drift from what was signed.
- D17 C1 H2 with two official tasks (corrections table): one set per component, so one of them per sitting.
- D18 Stimulus kind of a Teil item for the candidate is decided by content: audio or speakers -> LISTENING, otherwise READING (the import writes the part's section on every stimulus).

## DIALOG parts until step 6

Agreed with the lead's proposal, made generic: a part whose every component is in `TEIL_FORMATS_NOT_BUILT` (after this step only `DIALOG`) is frozen as `deferred: true`. Deferred parts are not drawn, not counted in the stock rule, the clock or the maximum. The Sprechen module is offered when all its non-deferred parts are stocked. Wizard, section intro, result page, German report and student copy name the omitted parts ("Sprechen 3 (Dialog) war nicht Teil dieser Prüfung"). The code supports nothing better: the import refuses DIALOG sets (`FORMAT_NOT_BUILT`), so the literal stock rule could never be met at any level, and serving the official task card as a monologue would change the part's type (ledger 11). Consequence to show the owner: until step 6 the S score rests on A1 S1+S2 (25 raw), A2 S1+S2 (25), B1 S1+S2 (25), B2 S2 only (15), C1 S2+S3+S5 (30). Invitations made before step 6 keep their deferred flags after it.

## Conflicts found

1. Stock rule vs dialogue: every level has a DIALOG part (A1 S3, A2 S3, B1 S3 S4, B2 S1 S3 S4, C1 S1 S4) and the import refuses DIALOG sets, so "every part has an approved set" makes Sprechen unofferable until step 6. Resolved as above.
2. The spec's clock totals (105 ... 263) include dialogue minutes; until step 6 the totals are 99, 131, 185, 205, 250.
3. `sectionConfigSchema.tasks` is capped at 4 (`src/lib/exam/blueprint.ts`); C1 has five speaking parts. Widened to 5 in F6.
4. Stimulus pictures (spec step 1) are stored (`stimuli.images`, import) but `buildSnapshot`, `safe.ts` and the image route never carry them: an official A1 sign text would reach the candidate without its picture. Wired in P1.4 and P3.1.
5. The import stores the part's section on every stimulus (`teil-import.ts sectionOf`), so a FORM info card or a source text in W/S/SB sets is a WRITING/SPEAKING/GRAMMAR stimulus, while the candidate screens and `listening-audio/route.ts` know only READING/LISTENING stimuli. Resolved by D18.
6. Imported Hören sets are transcript only (STATUS 2026-12-04): Hören has no stock until `pnpm bank:tts` voices them. `clipsWithoutAudio` covers LISTENING stimuli only, so a spoken source in a speaking set (C1 S5) would never be voiced; F7 widens it to any stimulus with speakers.
7. `close-expired.ts` expires only NOT_STARTED links: an attempt left between sections stays "in exam" forever. Teil needs closure for an unsat second sitting (D13, P1.7).
8. `recomputeResult` rewrites `computed` after FINAL (course path too). Teil does not (D16).
9. "Switch per level and module": the engines cannot be mixed in one result; realised per invitation (D3).
10. The Abschlusstest has no C1 course key or template (`COURSE_KEYS` ends at B2), and its pass rule changes from 65 % + speaking 60 % + INHALT > 0 to the Teil rule (70 % + skill minima): a total between 65 % and 70 % used to pass. Teachers should be told.
11. Ledger 11's own example (B1 H1 becomes Richtig/Falsch) is not in the template (still MC3 8; telc B1 Hören was not transcribed). An official R/F B1 H1 set stays unserved until that correction is made.
12. Most official writing tasks could not be imported ("circa N Wörter"); W will be unstocked at most levels until the parallel writing-length task and step 5. Verification W/S will mostly stay on the previous exam for now.
13. The template's `focus` (JSON `diagnostic_focus`) is Turkish; the German report needs German labels (F5 writes a de/en label table for the 71 parts).
14. `candidateSafe` strips `score`, `correct`, `weights`, `key`, `accepted`, `answers` from every student body: student-facing Teil fields must use other names (`points`).
15. `docs/TEIL-SETS.md` says imported sets are never drawn by verification or course tests; step 4 changes that for Teil invitations (F2 updates the doc).

## Package map

| Package | Owns (creates or modifies; nobody else touches these) | Needs |
|---|---|---|
| F Foundation | `src/lib/exam/teil/{config,scoring,rubric,labels,student-view,overrides}.ts` (+tests), `src/lib/exam/teil/{types,format}.ts`, `src/lib/exam/teil/set-file.examples.ts`, `src/lib/exam/types.ts`, `src/lib/exam/validate.ts`, `src/lib/exam/blueprint.ts`, `src/lib/exam/result.ts`, `src/lib/exam/finalize-blockers.ts`, `src/server/teil-sets.ts` (+test), `src/server/bank-import.ts` (`clipsWithoutAudio` only), `src/db/schema/{exam,assessment,enums}.ts`, `drizzle/migrations/<next>_teil_exam.sql` + meta, `src/lib/exam-flow.ts` (type additions only), `src/i18n/{manager,candidate}.ts` + new empty message files, `docs/TEIL-SETS.md` | the parallel `isServedTeilSet` and writing-length work merged first |
| P1 Engine | `src/lib/exam/teil/draw.ts` (+test), `src/lib/exam-flow.ts` (logic), `src/server/exam-exposure.ts`, `src/lib/close-expired.ts`, `src/app/api/cron/close-expired/route.ts`, `src/app/api/c/[token]/device-check/route.ts`, `src/server/simulate.ts`, `scripts/verify-exam-flow.ts`, tests `src/lib/exam-flow.teil.test.ts`, `src/server/exam-exposure.teil.test.ts`, `src/lib/close-expired.teil.test.ts` | F |
| P2 Scoring and grading | `src/lib/exam/teil/{computed,rubric-grading}.ts` (+tests), `src/lib/exam-results.ts`, `src/lib/exam/grade-answer.ts`, `src/server/recompute-verification.ts`, AI purpose routing file if one exists (`src/lib/ai*.ts`, only the TEIL_RUBRIC entry), test `src/lib/exam-results.teil.test.ts` | F |
| P3 Candidate exam screens | `src/lib/exam/safe.ts`, `src/app/api/c/[token]/exam/image/[position]/**` (the candidate image route), `src/app/api/c/[token]/exam/listening-audio/route.ts` (only if needed), `src/components/candidate/exam/*` except `AnalysisView.tsx`, `student-sheet.tsx` and `teil-outcome.tsx` (P5), new `src/components/candidate/exam/speaking-steps.ts`, `src/components/candidate/IntroConsent.tsx`, `src/components/candidate/proctor/SystemCheck.tsx`, `src/app/a/[token]/check/page.tsx`, `src/i18n/messages/candidate-teil-exam.*.json` | F (types of CandidateState, SectionSummary, ItemSnapshot) |
| P4 Teacher result and list | new `src/components/panel/teil/*`, `src/app/(manager)/exam/students/[id]/page.tsx`, new `src/app/(manager)/exam/students/[id]/teil-actions.ts` (+test), `src/server/panel.ts`, `src/components/panel/students/*`, `src/app/(manager)/exam/students/page.tsx`, `src/app/(manager)/exam/students/export/*`, `src/solutions/language-exam/today.ts`, `src/components/panel/result/integrity-panel.tsx` (second reference photo), `src/i18n/messages/teil-panel.*.json` | F; P2's computed shape is F's `TeilResult` |
| P5 Report, student copy, finished screen | new `src/components/panel/report/teil-{model,report-sheet}.ts(x)` (+test), `src/app/(manager)/exam/students/[id]/report/page.tsx`, `src/components/candidate/exam/{AnalysisView,student-sheet}.tsx`, `src/components/candidate/Finished.tsx`, new `src/components/candidate/exam/teil-outcome.tsx`, `src/i18n/messages/teil-report.*.json`, `src/i18n/messages/candidate-teil-result.*.json` | F |
| P6 Invite, stock switch, CRM | new `src/lib/exam/teil/{templates,stock}.ts` (+tests), `src/lib/exam/templates.ts` (`readyTemplateByKey`), `src/lib/exam/candidate-exam-name.ts`, `src/server/invite.ts`, `src/app/(manager)/exam/students/new/*`, `src/components/panel/student-invite-wizard.tsx`, new `src/components/panel/invite/teil-modules.tsx`, `src/server/exam-integration.ts`, `src/lib/exam/integration.ts`, `docs/INTEGRATION.md`, `src/i18n/messages/teil-invite.*.json` | F |

Dispatch points (each checks `resolvedTeil(cfg)` before any mode or `cfg.course` test): `startSection`, `loadState`, `finishedState`, `itemsLabel`, `readyForExam` (P1); `recomputeResult`, `openGradings`, `runGrading`, `finalizeResult` (P2); `finalizeBlockers`, `finalizeChecklist`, `bankCoverage` (F); result page, students list, export, today (P4); report page, Finished, AnalysisView, student sheet (P5); `createInvitation`, invite action, CRM `invite` and `integrationResultOf` (P6); every client `mode === "COURSE_TEST"` check in exam screens (P3: Teil final must not show the course mascot).

---

## FOUNDATION (one agent, merged before P1-P6 start)

Start from the commit that contains the parallel tasks' `isServedTeilSet`-like predicate and writing-length column. INTERFACE TO CONFIRM: assumed `isServedTeilSet(set: { level: string; part: string; format: string; source: TeilSetSource }): boolean` in `src/lib/exam/teil/` (true when the format is a component of the part). F calls it in exactly one place (`isServableSet`); if the name or shape differs, adapt that call only. If it does not exist, implement it there with that signature.

### F1 Config and frozen parts: `src/lib/exam/teil/config.ts` (+ `config.test.ts`)

```ts
export const TEIL_PURPOSES = ["VERIFICATION", "FINAL"] as const;
export type TeilPurpose = (typeof TEIL_PURPOSES)[number];
export const TEIL_MODULE_ORDER: readonly TeilSkill[] = ["L", "SB", "H", "W", "S"];
export const SITTING_OF: Record<TeilSkill, 1 | 2> = { L: 1, SB: 1, H: 1, W: 2, S: 2 };
export const TWO_SITTING_LEVELS: readonly TeilLevel[] = ["B2", "C1"];
export type TeilFrozenPart = Pick<TeilPart, "level" | "id" | "skill" | "components" | "rawMax" | "minutes" | "pointsPerUnit" | "plays" | "scoring" | "criteria"> & { deferred: boolean };
export const teilFrozenPartSchema: z.ZodType<TeilFrozenPart>;
export const teilConfigSchema: z.ZodObject<{ purpose; level: nullable TeilLevel; modules: nullable TeilSkill[] (min 1); parts: nullable TeilFrozenPart[]; sittings: nullable 1 | 2 }>;
export type TeilConfig = z.infer<typeof teilConfigSchema>;
export type ResolvedTeilConfig = { purpose: TeilPurpose; level: TeilLevel; modules: TeilSkill[]; parts: TeilFrozenPart[]; sittings: 1 | 2 };
export function resolvedTeil(cfg: { teil?: TeilConfig | null } | null | undefined): ResolvedTeilConfig | null; // null unless level, modules, parts, sittings are all set (the published template has nulls)
export function isDeferredPart(part: Pick<TeilPart, "components">): boolean; // every component in TEIL_FORMATS_NOT_BUILT
export function teilSittings(level: TeilLevel, modules: readonly TeilSkill[]): 1 | 2;
export function freezeTeil(purpose: TeilPurpose, level: TeilLevel, modules: readonly TeilSkill[]): ResolvedTeilConfig; // modules deduped and sorted by TEIL_MODULE_ORDER, parts = teilParts(level) of those skills in template order
export function skillOfSection(section: Section): TeilSkill; // inverse of TEIL_SECTION
export function sittingOfSection(teil: ResolvedTeilConfig, section: Section): 1 | 2; // always 1 when teil.sittings === 1
export function teilModuleMinutes(teil: ResolvedTeilConfig, skill: TeilSkill): number; // non-deferred parts only
export function teilSections(teil: ResolvedTeilConfig): SectionConfig[];
export function teilSnapshot(base: BlueprintConfig, teil: ResolvedTeilConfig): BlueprintConfig;
```

`teilSections`: one enabled section per module in TEIL_MODULE_ORDER; `durationMinutes` = module minutes, `adaptive: false`, distribution ABSOLUTE zeros, `minItems: 1`, `maxItems: 80`, `targetSe: 0.45`, `tasks` = max(1, non-deferred productive parts of the module), `thinkSeconds`/`answerSeconds` null, `maxTakes` 1 for S else null. `teilSnapshot`: base with those sections, `teil` set, `course` removed, `listening.maxPlays` 2, `difficultyOffset` 0, neutral `passRules` (as `course/config.ts NEUTRAL_PASS_RULES`); proctoring, visibility and autoRelease from base.

Tests: `freezeTeil("FINAL","B2",["S","L","H","SB","W"]).modules` equals `["L","SB","H","W","S"]` and `sittings` 2; `teilSittings`: B1 all -> 1, B2 ["W","S"] -> 1, B2 ["L","H"] -> 1, C1 ["L","S"] -> 2. Deferred parts are exactly A1 S3, A2 S3, B1 S3 S4, B2 S1 S3 S4, C1 S1 S4. Module minutes now: A1 L27 SB16 H24 W25 S7; A2 L35 SB20 H32 W35 S9; B1 L50 SB30 H40 W55 S10; B2 L57 SB30 H45 W65 S8; C1 L65 SB34 H47 W85 S19; totals 99/131/185/205/250; with deferral switched off (test helper marks no part deferred) totals 105/138/196/221/263. Every `teilSnapshot` for every level with all five modules parses with `blueprintConfigSchema`, has no `course`, every `durationMinutes` <= 180. `resolvedTeil` of a config without `teil` and of a published template (nulls) is null.

### F2 Content and snapshot types, FORM, speaking steps

- `src/lib/exam/teil/types.ts`: add
  ```ts
  export type TeilItemTag = { setId: string; setKey: string; source: TeilSetSource; part: string; format: TeilFormat; title: string; instruction: string; order: number | null };
  export type DrawableSet = { id: string; key: string; level: TeilLevel; part: string; format: TeilFormat; source: TeilSetSource };
  export type TeilPlanRow = { id: string; setId: string; teilOrder: number | null; orderInStimulus: number };
  export type TeilStockCount = { level: TeilLevel; part: string; format: TeilFormat; sets: number; bySource: Partial<Record<TeilSetSource, number>> };
  ```
- `src/lib/exam/types.ts`: `ItemSnapshot.teil?: TeilItemTag`; `StimulusSnapshot.images?: ImageRef[]`; SPEAKING content `steps?: Array<{ text: string; answerSeconds: number }>`; `export const FORM_SKILL_TAG = "writing.form"`.
- `src/lib/exam/teil/format.ts`: `TEIL_FORMATS_NOT_BUILT = ["DIALOG"]`; `teilFormatOf` returns "FORM" for GAP_FILL with skillTag FORM_SKILL_TAG and every gap typed (no `choices`), checked before the cloze/word-bank branch; `teilUnits` of FORM = gap count.
- `src/lib/exam/validate.ts`: new codes `SPEAKING_STEPS_COUNT` (2-6 steps), `SPEAKING_STEP_TEXT` (>= 3 chars), `SPEAKING_STEP_TIME` (10-180 s each), `SPEAKING_STEPS_SUM` (sum = answerSeconds); `FORM_GAP_CHOICES` (a FORM gap with choices), FORM gaps 3-8; a FORM item is not judged by cloze, word-bank or open-text house rules.
- `src/lib/exam/teil/set-file.examples.ts`: one invented FORM set (A1 W1, info card stimulus, 5 typed fields) and one invented A1 S1 speaking set with 3 steps of 25 s, both `source: "PUBLISHER"`, provider "example-publisher" (they double as review-database fixtures).
- `docs/TEIL-SETS.md`: FORM and speaking-steps examples, SHORT accepted variants ("list every spelling the official key accepts in `accepted`"), and the sentence about serving changed to "drawn by Teil exams; never by the old engines".

Tests: `teilFormatOf` FORM; `checkTeilSet` accepts the FORM example at A1 W1 and still returns FORMAT_NOT_BUILT for a DIALOG part; validate codes above (one failing case each, the examples pass); `teilUnits` of the FORM example = 5.

### F3 Scoring and diagnostics: `src/lib/exam/teil/scoring.ts` (+test)

```ts
export const TEIL_WEIGHTS = { L: 40, H: 40, SB: 20, W: 50, S: 50 } as const;
export const TEIL_MINIMUMS = { L: 24, H: 24, SB: 10, W: 30, S: 30 } as const;
export const TEIL_PASS_SHARE = 0.7; export const TEIL_GOOD_SHARE = 0.8; export const TEIL_VERY_GOOD_SHARE = 0.9;
export const atLeast = (value: number, threshold: number): boolean => value >= threshold - 1e-9;
export function teilWeighted(raw: number, rawMax: number, weight: number): number; // raw * weight / rawMax
export function displayScore(n: number): number; // Math.floor(n * 10 + 1e-6) / 10
export type TeilBand = "SEHR_GUT" | "GUT" | "BESTANDEN";
export type TeilModuleState = "SAT" | "NOT_SAT" | "RUNNING";
export type TeilCriterionScore = { id: string; band: number | null; points: number | null; max: number };
export type TeilPartInput = { part: string; skill: TeilSkill; kind: "OBJECTIVE" | "PRODUCTIVE"; deferred: boolean; served: boolean; right: number; wrong: number; blank: number; units: number; points: number | null; max: number; criteria?: TeilCriterionScore[]; unmatchedShort: number };
export type TeilResultInput = { purpose: TeilPurpose; level: TeilLevel; modules: TeilSkill[]; states: Partial<Record<TeilSkill, TeilModuleState>>; parts: TeilPartInput[]; close: "PARTIAL" | "NOT_PASSED" | null; ended: boolean };
export type TeilSkillResult = { skill: TeilSkill; sat: boolean; pending: boolean; raw: number | null; rawMax: number; score: number | null; weight: number; minimum: number; reached: boolean | null };
export type TeilReason = { code: "BELOW_TOTAL" } | { code: "BELOW_MINIMUM"; skill: TeilSkill } | { code: "NOT_SAT"; skills: TeilSkill[] };
export type TeilFeedback = "STRONG" | "ADEQUATE" | "DEVELOP" | "PRIORITY";
export type TeilEvidence = "TOO_FEW" | "PRELIMINARY" | "STRONGER";
export type TeilPartResult = TeilPartInput & { pct: number | null; feedback: TeilFeedback | null; evidence: TeilEvidence };
export type TeilShortCheck = { unmatched: number; decisive: boolean; checked: boolean };
export type TeilResult = {
  purpose: TeilPurpose; level: TeilLevel; modules: TeilSkill[];
  skills: TeilSkillResult[];            // invited modules, TEIL_MODULE_ORDER
  total: number | null; max: number;     // max = sum of weights of the skills counted
  share: number | null; pending: boolean;
  outcome: "PASS" | "FAIL" | null; band: TeilBand | null; reasons: TeilReason[];
  open: boolean; notSat: TeilSkill[]; closedAs: "PARTIAL" | "NOT_PASSED" | null;
  recommendation: string | null; focus: TeilSkill[];   // FINAL only
  parts: TeilPartResult[]; deferredParts: string[]; missingParts: string[];
  shortCheck: TeilShortCheck;            // filled by P2; computeTeilResult sets { unmatched: sum, decisive: false, checked: false }
};
export function computeTeilResult(input: TeilResultInput): TeilResult;
export function teilFeedback(pct: number): TeilFeedback; // >= 85 STRONG, >= 70 ADEQUATE, >= 50 DEVELOP, else PRIORITY (JSON feedback_bands)
export function teilEvidence(part: Pick<TeilPartInput, "kind" | "units">): TeilEvidence; // objective: units < 5 TOO_FEW, 5-9 PRELIMINARY, >= 10 STRONGER; productive: PRELIMINARY (JSON feedback_rule)
export function teilRecommendation(level: TeilLevel, outcome: "PASS" | "FAIL", share: number, focus: readonly TeilSkill[]): string;
```

Rules: a module is counted when SAT (or when the result was closed PARTIAL, only the SAT ones); its raw = sum of served non-deferred parts' points, rawMax = sum of their max; a SAT module with rawMax 0 counts as NOT_SAT. Any counted module with a null part points -> pending: total, outcome, band null. A NOT_SAT module after `ended` with `close` null -> `open: true`, outcome null; RUNNING -> outcome null, open false. `close: "NOT_PASSED"` -> FAIL with NOT_SAT reason. Pass = every counted skill `atLeast(score, minimum)` and `atLeast(total, 0.7 * max)`; band only when passed. Recommendation only for FINAL (VERIFICATION -> null).

Tests (exact values):
- "blueprint example B1" (JSON `api_scoring_example`): raw L 20/30, H 24/30, SB 18/24, W 38/50, S 34/50 -> scores 26.6667 (toBeCloseTo 4), 32, 15, 38, 34; total 145.6667; PASS; BESTANDEN; `displayScore(total)` 145.6.
- "minimum met exactly": L raw 9 of 15 -> score 24, reached true; L 23.99 -> reached false.
- "total exactly 140 passes": L 28, H 28, SB 14, W 35, S 35 -> PASS, BESTANDEN.
- "139.96 fails and shows 139.9": L 28, H 28, SB 14, S 35 and W points 34.96 of 50 -> FAIL BELOW_TOTAL, `displayScore` 139.9.
- bands: 160 -> GUT, 179.99 -> GUT, 180 -> SEHR_GUT; a high total with S 29.9 -> FAIL, band null, reasons [BELOW_MINIMUM S].
- partial: L+H 58/80 PASS (share 0.725); 55.9/80 FAIL; 64/80 GUT; 72/80 SEHR_GUT; L alone 28/40 PASS, 27.9 FAIL; L 23 with H 40 -> FAIL BELOW_MINIMUM L; SB minimum is 10 of 20.
- open: modules all five, W and S NOT_SAT, ended -> open, outcome null, notSat [W,S], L/SB/H scored; with close PARTIAL -> max 100 and the rule over L, SB, H; with close NOT_PASSED -> FAIL, reason NOT_SAT [W,S].
- deferred and missing parts are outside rawMax and listed in `deferredParts` / `missingParts`.
- recommendation: B1 PASS "B2.1"; C1 PASS "C2"; B1 FAIL share 0.66 "B1.2"; 0.59 "B1.2"; 0.58 "B1.1"; 0.4375 "B1.1"; 0.43 "A2.2"; A1 0.40 "A1.1"; B1 FAIL only by S minimum at share 0.75 -> "B1.2", focus ["S"].
- diagnostics: 4/10 -> pct 40 PRIORITY STRONGER; 7/8 -> 87.5 STRONG PRELIMINARY; 3/4 -> TOO_FEW; productive -> PRELIMINARY.
- `displayScore(23.99999999)` 24; `displayScore(139.96)` 139.9.

### F4 Rubric: `src/lib/exam/teil/rubric.ts` (+test)

```ts
export type TeilProductiveScoring = Exclude<TeilScoring, "OBJECTIVE_KEY" | "FORM_KEY">;
export const TEIL_RUBRIC_CRITERIA: Record<TeilProductiveScoring, readonly string[]> = {
  W_TEXT: ["task_content", "coherence", "lexis", "grammar", "register"],
  W_SOURCE_SUMMARY: ["source_accuracy_and_coverage", "synthesis_coherence", "lexis", "grammar", "register"],
  S_MONOLOGUE: ["task_content", "coherence_fluency", "lexis", "grammar", "intelligibility"],
  S_DIALOGUE: ["task_content", "interaction", "lexis", "grammar", "intelligibility_fluency"],
  S_SOURCE_SUMMARY: ["source_accuracy", "coherence_fluency", "lexis", "grammar", "intelligibility"],
};
export const TEIL_TEACHER_ONLY_CRITERIA: readonly string[] = ["intelligibility", "intelligibility_fluency"];
export type TeilBands = Record<string, number>;
export type TeilRubricProposal = { kind: "TEIL_RUBRIC"; scoring: TeilProductiveScoring; criteria: Array<{ id: string; band: number | null; rationale: string }>; wordCount?: number; contentPoints?: Array<{ point: string; done: "YES" | "PARTLY" | "NO"; evidence: string }>; advice: string; byRule?: "EMPTY" };
export type TeilGradingView = { status: "PENDING" | "AI_PROPOSED" | "AI_FAILED" | "CONFIRMED" | "OVERRIDDEN"; teilProposal: TeilRubricProposal | null; teilBands: { bands: TeilBands } | null };
export const bandPoints = (band: number, criterionMax: number): number => (band / 4) * criterionMax;
export function taskPoints(criteria: Record<string, number>, bands: Partial<Record<string, number | null>>): number | null;
export function resolveTeilTask(scoring: TeilProductiveScoring, g: TeilGradingView | null | undefined): { bands: Partial<Record<string, number | null>>; complete: boolean; proposed: boolean; decided: boolean }; // same semantics as course/decisions.ts resolveCourseTask
export function parseTeilBands(scoring: TeilProductiveScoring, raw: Partial<Record<string, unknown>>): { ok: true; bands: TeilBands } | { ok: false; error: string }; // every criterion, whole 0..4, nothing else
export function confirmableBands(scoring: TeilProductiveScoring, p: TeilRubricProposal | null | undefined): TeilBands | null;
export function teilRuleProposal(scoring: TeilProductiveScoring): TeilRubricProposal; // every band 0 (teacher-only too), byRule "EMPTY"
```

Tests: for all 30 productive template parts the criterion ids equal `TEIL_RUBRIC_CRITERIA[part.scoring]` and the criteria sum to `rawMax`; `bandPoints(3, 12)` 9; A1 W2 all bands 4 -> 40; B1 S1 bands {task_content 3, coherence_fluency 2, lexis 4, grammar 1, intelligibility 0} -> 2.6875; `parseTeilBands` rejects 5, -1, 2.5, a missing and an unknown criterion; `confirmableBands` null when intelligibility is null; `resolveTeilTask`: PENDING -> proposed false; AI_PROPOSED with null intelligibility -> proposed true, complete false; CONFIRMED with bands -> decided true; an S_DIALOGUE case works (step 6 hook).

### F5 Labels, student view, overrides

- `labels.ts`: `TEIL_MODULE_DE: Record<TeilSkill, string>` (Lesen, Hören, Sprachbausteine, Schreiben, Sprechen); `teilPartLabel(partId: string): string` ("L2" -> "Lesen 2", "SB1" -> "Sprachbausteine 1", "H3" -> "Hören 3"; German in every locale, like official part names); `teilFocusLabel(level: TeilLevel, partId: string, locale: "de" | "en" | "tr"): string` from a table authored now (tr = template `focus` verbatim; de and en translated, short noun phrases).
- `student-view.ts`:
  ```ts
  export type StudentTeilResult = { outcome: "PASS" | "FAIL"; band: TeilBand | null; partial: boolean; skills: Array<{ skill: TeilSkill; points: number; max: number; minimum: number; reached: boolean }>; total: number; max: number; recommendation: string | null; focus: TeilSkill[]; weakParts: string[]; omittedParts: string[] };
  export function studentTeilResult(teil: TeilResult | null | undefined, finalOutcome: string | null | undefined, visibility: "NONE" | "OVERALL" | "FULL"): StudentTeilResult | null;
  ```
  Null while pending or open, or when visibility is NONE; OVERALL -> empty `skills`; points and total through `displayScore`; outcome is `finalOutcome` when PASS/FAIL; `weakParts` = PRIORITY or DEVELOP parts with evidence other than TOO_FEW.
- `overrides.ts`: `TEIL_CLOSE_KEY = "TEIL_CLOSE"`, `TEIL_SHORT_CHECKED_KEY = "TEIL_SHORT_CHECKED"`; `teilCloseOf(overrides): { as: "PARTIAL" | "NOT_PASSED"; reason: string; userId: string; at: string } | null`; `teilShortsCheckedOf(overrides): { userId: string; at: string } | null`; entry builders in the `FinalSkill` shape (`level` holds "PARTIAL"/"NOT_PASSED"/"CHECKED").

Tests: labels for every template part non-empty in de/en, no em-dash, tr equals the template; `studentTeilResult` visibility cases; walking every key of a FULL result finds none of `INTERNAL_FIELDS` (`src/lib/candidate-safe.ts`); overrides round trip and ignore foreign keys (`COURSE_OUTCOME`).

### F6 Blueprint, result type, blockers

- `blueprint.ts`: `teil: teilConfigSchema.optional()` in `blueprintConfigSchema`; `tasks` max 5; `bankCoverage` returns `{ ok: true, rows: [] }` when `cfg.teil` is present (stock is checked per invitation by `teilRoute`, P6).
- `result.ts`: `ComputedResult.teil?: TeilResult | null`.
- `finalize-blockers.ts`: new blockers `{ code: "OPEN_MODULES"; skills: TeilSkill[] }` (open and not closed) and `{ code: "SHORT_CHECK"; count: number }` (`shortCheck.decisive && !shortCheck.checked`); `blockerErrorCode` maps both to "NOT_READY"; frozen value = `computed.teil ? computed.teil.outcome : computed.course ? ... : computed.overall`; `finalizeChecklist` treats `computed.teil` like `course` (objective section done when its Teil skill has `raw !== null && !pending`).

Tests: old configs (level, course) give the same blockers and checklist as before (existing tests stay green); Teil: open -> OPEN_MODULES; closed PARTIAL with an outcome -> none; decisive unchecked shorts -> SHORT_CHECK; AI-proposed W -> UNDECIDED; a config with `tasks: 5` parses.

### F7 Servable sets: `src/server/teil-sets.ts` (+test)

```ts
export function isServableSet(set: { level: string; part: string; format: string; source: TeilSetSource; status: string }, items: ReadonlyArray<{ status: string }>, stimuli: ReadonlyArray<{ audioKey: string | null; speakers: unknown[] | null }>): boolean;
export async function loadServableSets(orgId: string, parts: ReadonlyArray<{ level: TeilLevel; id: string }>, x?: Executor): Promise<{ sets: DrawableSet[]; rows: TeilPlanRow[] }>;
export async function teilStockCounts(orgId: string, x?: Executor): Promise<TeilStockCount[]>;
```

Servable: set APPROVED, `isServedTeilSet` true, at least one item and every item APPROVED (a set is never split), every stimulus of an H part has `audioKey`, and every stimulus with speakers (any part) has `audioKey`. `src/server/bank-import.ts clipsWithoutAudio`: also every stimulus with non-empty `speakers` and no audio, whatever its section (TTS for spoken sources in speaking sets). Tests (fake db): each refusal case; rows ordered by set then `teil_order`; stock counts grouped per level/part/format with `bySource`.

### F8 Schema and migration (next free number)

`response_gradings.teil_proposal jsonb` (`$type<TeilRubricProposal>`), `response_gradings.teil_bands jsonb` (`$type<{ bands: TeilBands }>`), `attempts.second_sitting_checked_at timestamptz`, `ai_purpose` value `TEIL_RUBRIC` (comment: "proposed rubric bands for a Teil exam's writing or speaking answer; a teacher confirms or changes them"). Additive only. Generate with `pnpm db:generate`, follow migration 0029's handling of an enum value; apply on a scratch `*_check` copy; a second `db:generate` shows no change. If the parallel task took the same number, regenerate on top of it.

### F9 Shared state types and message files

- `src/lib/exam-flow.ts`, types only: `CandidateState.teil?: { purpose: TeilPurpose; level: TeilLevel; sittings: 1 | 2; sitting: 1 | 2 | null }`; `SectionSummary.parts?: Array<{ id: string; label: string }>` and `SectionSummary.omittedParts?: string[]`; `StudentResult.teil?: StudentTeilResult`.
- New message files, registered (merged at top level like the existing files): manager `teil-panel.{tr,en,de}.json` (`{"teilPanel": {}}`, P4), `teil-report.{tr,en,de}.json` (`{"teilReport": {}}`, P5), `teil-invite.{tr,en,de}.json` (`{"teilInvite": {}}`, P6); candidate `candidate-teil-exam.{tr,en,de,es,ar}.json` (`{"teilExam": {}}`, P3), `candidate-teil-result.{tr,en,de,es,ar}.json` (`{"teilOutcome": {}}`, P5). `src/i18n/messages.test.ts` stays green.

**Verify F:** `tsc`, `eslint`, full `pnpm test`, migration applied to a scratch copy. Commit on `platform/solutions`; P1-P6 branch from this commit.

---

## P1 Engine (candidate flow, server)

Consumes: F1 config, F2 types, F5 `studentTeilResult`, F7 `loadServableSets`, F9 types. Produces: section plans, tagged snapshots, `CandidateState.teil`, `SectionSummary.parts/omittedParts`, `StudentResult.teil`, sitting-2 gate, closure of abandoned attempts.

### P1.1 Draw: `src/lib/exam/teil/draw.ts` (+test)

```ts
export function drawTeilSets(input: { parts: readonly TeilFrozenPart[]; sets: readonly DrawableSet[]; seen: ReadonlyMap<string, Date>; rng: () => number }): TeilDraw[];
export type TeilDraw = { part: string; level: TeilLevel; format: TeilFormat; setId: string | null; reused: boolean };
export function teilItemPlan(draws: readonly TeilDraw[], rows: readonly TeilPlanRow[]): string[]; // draw order, then teilOrder (null last), orderInStimulus, id
```
Algorithm (D5): skip deferred parts; per component, candidates = sets with the part's level, id and the component's format, sorted by key; unseen -> `candidates[floor(rng() * n)]`; else the smallest seen date (tie: key); none -> `setId: null`. Tests: only unseen drawn; all seen -> oldest, `reused: true`; null when none; C1 L3 gives three draws in TFN, SENTENCE_GAP, MC3 order; same rng -> same draw; no set of another part or format; plan order within and across parts.

### P1.2 Seen sets: `src/server/exam-exposure.ts`

`export async function teilSetsSeenBy(orgId: string, email: string | null | undefined, excludeAssessmentId: string): Promise<Map<string, Date>>`: set key -> latest `item_responses.served_at` over the same email (any case), every source (SCHOOL included), other assessments only. No email -> empty map. `seenBy` and `courseFormsSeenBy` unchanged. Test: rendered where clause has the lower-email match, the exclusion and the join to `teil_sets`; max date per key.

### P1.3 Plan a module at start (`exam-flow.ts`)

`startSection` dispatch: `resolvedTeil(cfg) ? planTeilSection : COURSE_TEST ? planCourseSection : planDrawnSection`. `planTeilSection(ctx, s, teil)`: parts of `skillOfSection(s.section)`; `loadServableSets`; `teilSetsSeenBy`; `drawTeilSets`; `itemPlan = teilItemPlan(...)`; `taskLevels` = Teil level per task for W/S; empty plan -> existing SKIPPED / BANK_EMPTY path. `readyForExam` additionally requires `attempt.secondSittingCheckedAt` before a sitting-2 module when `teil.sittings === 2` and the exam is proctored.
Tests (fake db, `exam-flow.teil.test.ts`): B1 READING plans L1, L2, L3 items in set order; a module with one part missing plans the rest; nothing servable -> SKIPPED; S at B2 plans only S2; a sitting-2 start without the second check -> NOT_READY; an old snapshot still calls `seenBy` / `courseFormsSeenBy` exactly as the course test file pins.

### P1.4 Snapshot (`buildSnapshot`, `serve`)

Left join `teil_sets` to fill `ItemSnapshot.teil` (`setKey`, `source`, `title`, `instruction` from the set, `order` = the item's `teil_order`); copy `stimuli.images`; for a Teil item, stimulus section = LISTENING when it has audio or speakers, else READING (D18); in a Teil exam a stimulus with null `maxPlays` gets the frozen part's `plays` when served. Tests: tag and images present; B2 H1 stimulus without maxPlays -> 1; a writing info card maps to READING; a non-Teil snapshot is byte-identical to today's.

### P1.5 State (`loadState`, `finishedState`, `itemsLabel`)

`CandidateState.teil` set for Teil exams (`sitting` = sitting of the current section, null before consent). `SectionSummary.parts` = non-deferred parts of the module (`teilPartLabel`), `omittedParts` = its deferred part labels; `itemsLabel` = number of parts. Walking sections: at the first unstarted sitting-2 module of a two-sitting exam, if `now > ctx.link.expiresAt` -> `finishAttempt` (modules not started stay not sat) and return the finished state; else if proctored and no `secondSittingCheckedAt` -> `step: "CHECK"` with `teil.sitting` 2. `finishedState` for Teil: `levelShown` false; `student.teil = studentTeilResult(...)` once released and FINAL; `waitingFor` "PRODUCTIVE" when W or S was invited, else "REVIEW" (D9).
Tests: B2 five modules: after L, SB, H handed in -> CHECK sitting 2; after the check -> SECTION_INTRO for W; not proctored -> no CHECK; link expired at the boundary -> DONE and attempt completed; Teil finished state has `teil` and no level.

### P1.6 Second device check (`device-check/route.ts`)

`export async function examSittingDue(ctx: ExamCandidateContext): Promise<{ sitting: 1 | 2; sittingOneEndedAt: Date | null }>` in `exam-flow.ts`. Route: when sitting 2 is due, require a proctor session and (camera policy) a REFERENCE evidence with `capturedAt > sittingOneEndedAt`, then set `attempts.second_sitting_checked_at`; otherwise today's behaviour. Test: an old REFERENCE from sitting 1 is refused (EVIDENCE_INVALID); a new one sets the column once (idempotent).

### P1.7 Abandoned Teil attempts (`close-expired.ts`, cron route)

`export async function closeAbandonedTeilAttempts(now?: Date, limit?: number): Promise<{ scanned: number; closed: number }>`: Teil attempts (snapshot has `teil`), started, not completed or terminated, link `expiresAt < now`, no run open, last `submittedAt` older than 60 minutes -> `finishAttempt`. Called by the existing cron route after `closeExpiredRuns`. Tests: each condition blocks closing; an old-engine attempt is never touched.

### P1.8 End to end without a browser

`simulate.ts`: perform the second check when the state asks for it; `scripts/verify-exam-flow.ts`: a `--teil <level>` scenario (invite through `createInvitation` with `freezeTeil`, run every module, assert: modules in L, SB, H, W, S order; deadlines = module minutes; sitting-2 CHECK at B2; no key, transcript or storage key in any student body; result row has `computed.teil`). Run by the lead on a `_teil` copy; the package itself verifies with fake-db tests.

**Verify P1:** `tsc`, `eslint`, the three new test files and the existing `exam-flow.course.test.ts`, full `pnpm test`.

---

## P2 Scoring and grading (server)

Consumes: F1, F3, F4, F5 overrides, F6 blockers, F8 columns. Produces: `ComputedResult.teil`, Teil gradings, Teil finalize.

### P2.1 Rows to result: `src/lib/exam/teil/computed.ts` (+test)

```ts
export type TeilComputedInput = { teil: ResolvedTeilConfig; runs: readonly CourseRunView[]; responses: ReadonlyArray<CourseResponseView & { notReached: boolean }>; gradings: ReadonlyArray<TeilGradingView & { itemResponseId: string }>; acceptances: Readonly<Record<string, { gapIds: string[] }>>; skillOverrides: Record<string, OverrideEntry> | null; ended: boolean };
export function buildTeilComputed(input: TeilComputedInput): ComputedResult;
```
Per frozen part: responses whose `itemSnapshot.teil.part` matches. Objective (incl. FORM in W): right/wrong/blank per unit from `reviewRows`/`itemTally` with acceptances; points = right x (`pointsPerUnit` ?? 1); max = units x ppu. Productive: `resolveTeilTask` -> `taskPoints(part.criteria, bands)`; max = rawMax; criteria rows for diagnostics. `unmatchedShort` = non-empty SHORT answers that match no accepted variant and are not accepted. Module state: run handed in -> SAT; SKIPPED or no run after `ended` -> NOT_SAT; else RUNNING. `close` from `teilCloseOf`. `shortCheck.decisive` = outcome or band differs when the unmatched answers count as right (second `computeTeilResult`); `checked` from `teilShortsCheckedOf`. `skills` for WRITING/SPEAKING carry `decider` and `pending` exactly as `course/computed.ts` does (blockers read them); `status` AWAITING_GRADING / AWAITING_REVIEW / READY likewise.
Tests: an objective part with one accepted gap; FORM 4 of 5 fields -> 8 of 10; a W task AI-proposed with all bands -> decider AI, points counted, status AWAITING_REVIEW; a speaking task with null intelligibility -> S pending; not reached items count as blank; deferred parts absent; decisive vs not decisive short check (two cases).

### P2.2 Recompute (`exam-results.ts`)

`recomputeResult`: `resolvedTeil(cfg)` -> `recomputeTeilResult` before the COURSE_TEST branch; same rows as the course path plus `notReached` and `skill_overrides`; result status rules as the course path; never `finalizeResult` automatically (D9); when the existing row is FINAL, return without writing (D16). `src/server/recompute-verification.ts`: skip Teil attempts. Tests (fake db): dispatch; FINAL not rewritten; old verification and course recompute unchanged.

### P2.3 Opening gradings

`openGradings` selects the snapshot too; a Teil WRITING_PROMPT or SPEAKING_PROMPT without an answer -> AI_PROPOSED with `teilProposal = teilRuleProposal(scoring)`, model RULE_MODEL; with an answer -> PENDING and queued (transcript rule unchanged). FORM items (GAP_FILL) get no grading row. Test: empty S task -> rule proposal with every band 0; answered W -> PENDING enqueued.

### P2.4 Prompt, schema, parse: `src/lib/exam/teil/rubric-grading.ts` (+test), `grade-answer.ts`

```ts
export type TeilRubricJob = { scoring: TeilProductiveScoring; level: TeilLevel; part: string; criteria: Record<string, number>; task: string; steps?: string[]; contentPoints: string[]; register?: string; source?: string; images?: Array<{ alt: string }> } & ({ section: "WRITING"; minWords: number; maxWords: number; text: string } | { section: "SPEAKING"; answerSeconds: number; transcript: string; metrics: SpeakingMetrics; typed: boolean });
export function buildTeilRubricMessages(job: TeilRubricJob): AiMessage[];
export function teilRubricSchema(scoring: TeilProductiveScoring): Record<string, unknown>;
export function parseTeilRubricAnswer(text: string, job: TeilRubricJob): { ok: true; proposal: TeilRubricProposal } | { ok: false; error: string };
export async function gradeTeilAnswer(job: TeilRubricJob, call: (m: AiMessage[]) => Promise<{ text: string; model: string; runId: string | null }>): Promise<{ status: "PROPOSED"; proposal: TeilRubricProposal; model: string; runId: string | null } | { status: "UNPARSEABLE"; error: string; model: string; runId: string | null }>; // mirror gradeCourseAnswer, one repair round
```
German prompt: level, part label, task, sub-questions, Leitpunkte, register, word range, the source text for *_SOURCE_SUMMARY (`snapshot.stimulus.body`), criteria with their weights, the five band descriptors translated from JSON `rubric_bands` (0 "Kein Nachweis, Aufgabe nicht erfüllt", 1 "Begrenzter Nachweis; Inhalt oder Aufgabe deutlich unvollständig", 2 "Teilweise erfolgreich; Kernaussage vorhanden, deutliche Lücken", 3 "Überwiegend erfolgreich; kleine Lücken stören die Kommunikation nicht", 4 "Entspricht den Erwartungen des Niveaus; Aufgabe vollständig erfüllt"), quotes must be from the answer, the no-dash rule as in `course/rubric-grading.ts`. Code owns: word count, teacher-only criteria forced null, quotes not found in the answer dropped, bands clamped to whole 0-4. The transcript comes from one function `teilAnswerText(response)` (step 6 joins turns there).
Tests: messages name every criterion of the scoring kind and the five descriptors; parse rejects a band 5 and an unknown criterion; intelligibility returned by the model is nulled; S_DIALOGUE schema builds.

### P2.5 Running a grading

`runGrading`: Teil -> `runTeilGrading` (purpose TEIL_RUBRIC, `GRADING_CALL_OPTIONS`, `callJson("teil_rubric", ...)`): writes `teilProposal`, AI_PROPOSED, then `recomputeResult`; missing transcript -> SKIPPED (as course); unusable model or unparseable -> AI_FAILED, never zero. Tests: proposal written; failure path AI_FAILED with no bands.

### P2.6 Finalize

`finalizeResult`: Teil -> blockers from F6; `finalOutcome` = `teil.outcome` (PASS/FAIL), no `finalSkills` levels, no `finalOverall`. Tests: open result refused; decisive unchecked shorts refused; closed PARTIAL with outcome finalizes; race -> ALREADY_FINAL as today.

Optional, report "NOT VERIFIED" if not run: two invented calibration texts through the real model on the lead's key.

**Verify P2:** `tsc`, `eslint`, new tests, existing `exam-results.*.test.ts`, full `pnpm test`.

---

## P3 Candidate exam screens

Consumes: F2 types, F5 labels, F9 state types (filled by P1). Produces: what the candidate sees during a Teil exam. Read the design rules (`docs/design/`, memory "Campus German look") before any UI; no new visual language.

### P3.1 Payload (`safe.ts`, image route)

`CandidateItem.part?: { id: string; label: string; title: string; instruction: string }` from `snapshot.teil` (never a field named `key`); stimulus `images?: CandidateImage[]` with slots `s0`, `s1`, ... (`imageForSlot` extended; the image route serves them); SPEAKING `steps` passed through; GAP content `layout?: "FORM"` when `snapshot.skillTag === FORM_SKILL_TAG` (skillTag itself is stripped). Tests: slot mapping both ways; `candidateSafe(toCandidateItem(...))` keeps `part`, `steps`, `layout`, image slots and drops storage keys.

### P3.2 Reading pane and part headers

Stimulus pictures rendered with the text (reading order, alt text); the part label and the set's German instruction shown above the first item of each part (navigable sections: part dividers in the progress strip). Static render tests.

### P3.3 Intro, consent and mode checks

Section intro for a Teil module: part list ("Teil 1, Teil 2, Teil 3"), minutes, omitted dialogue parts named, "Sitzung 1 von 2" at B2/C1; consent/overview shows total minutes per sitting. Every client `mode === "COURSE_TEST"` check (ExamRunner, SectionIntro, IntroConsent, speaking mascot) excludes Teil exams (`state.teil`). Tests: render with and without `state.teil`.

### P3.4 Speaking sub-questions: `speaking-steps.ts` (+test), `SpeakingPanel.tsx`

`export function stepAt(elapsedMs: number, steps: ReadonlyArray<{ answerSeconds: number }>, advancedAt: readonly number[]): { index: number; remainingMs: number; done: boolean }`: step i starts at the end of step i-1 or when the candidate advanced; the recording still stops at the task's `answerSeconds`. Tests: [25,25,25] at 0 -> 0/25000; at 30000 -> 1/20000; advanced at 5000 -> step 1 starts at 5000; past the cap -> done. UI: current question text and its countdown during the one recording; "Nächste Frage" button; reduced motion respected.

### P3.5 FORM layout

GAP item with `layout: "FORM"` renders as labelled rows (label: typed field) inside the writing module, info card in the reading pane. Static render test with the F2 example.

### P3.6 Tasks with a source

A writing or speaking task whose snapshot has a stimulus shows it: text (and pictures) beside the task; a listening source with its player and play limit before the think timer (check `listening-audio/route.ts` accepts it under D18; change only that route if not). Render tests.

### P3.7 Second sitting check page

CHECK with `teil.sitting === 2`: heading and text say sitting 1 is done, the candidate may pause, sitting 2 (modules, minutes) starts after a new device and identity check, last day = link expiry. `SystemCheck` must capture and upload a new REFERENCE frame each time it runs (fix if it skips when one exists). Mid-exam transition from ITEM to CHECK works (ExamRunner already navigates on CHECK; verify the proctoring engine restarts). Tests for the copy and the reference capture call.

Strings: `candidate-teil-exam.*.json`, all five locales.

**Verify P3:** pure and static render tests, `tsc`, `eslint`, full `pnpm test`. No browser (the lead's Chrome check covers it).

---

## P4 Teacher result screen and student list

Consumes: F3 `TeilResult`, F4, F5 labels and overrides, existing actions (`finalize`, `release`, `acceptAsCorrect`), `finishAttempt` and `recomputeResult` (exported today). Produces: the Teil result page, Teil actions, list rows.

### P4.1 View model and page

`src/components/panel/teil/model.ts`: `export function teilResultView(input: { computed: ComputedResult | null; final: boolean; finalOutcome: string | null; locale: PanelLocale }): TeilResultView` (decision line, skill rows with raw, max, `displayScore` score / weight, minimum, reached; total / max and percent; band; open, pending, closed-as states; recommendation and Schwerpunkt for FINAL; part rows with `teilPartLabel`, `teilFocusLabel` in the panel locale, right / wrong / blank or criterion bands, feedback and evidence; omitted and missing parts). `page.tsx`: `resolvedTeil(snapshot) ? <TeilResultPage .../>` before the COURSE_TEST branch. Page: decision line first, one primary action in the rail (finalize, then release), module tabs reuse the existing objective review components, integrity tab as today (both reference photos shown).
Tests: model for the F3 example values; static render shows "145,6 / 200" style per locale and never "140,0" for 139.96.

### P4.2 Grading editor and actions

`teil-actions.ts` ("use server", capability `result:grade`, org scope, audit log, `recomputeResult`, `revalidatePath`):
```ts
export async function confirmTeilGrading(formData: FormData): Promise<void>;   // gradingId; CONFIRMED with confirmableBands (refused while a teacher-only criterion is null)
export async function setTeilGradingBands(formData: FormData): Promise<void>;  // gradingId, band.<criterion>; parseTeilBands; OVERRIDDEN; revision row as course-actions.ts
```
Editor: per criterion 0-4 picker with the AI's band and rationale, weight and resulting points; teacher-only criteria highlighted with the recording player. Tests (fake db): confirm refused with null intelligibility; bands 5 refused; revision written.

### P4.3 Open results

```ts
export async function closeTeilResult(formData: FormData): Promise<void>;  // assessmentId, as=PARTIAL|NOT_PASSED, reason >= 3 chars; capability result:finalize; writes TEIL_CLOSE
export async function endTeilSitting(formData: FormData): Promise<void>;   // assessmentId; expires the link and finishAttempt; only when no section is running
```
Panel: "Schreiben, Sprechen nicht abgelegt" with the two close buttons and the "end the second sitting now" action while it is still awaited. Tests: reason required; NOT_PASSED gives FAIL after recompute; end refused while a section runs.

### P4.4 Short answers to check

List of unmatched short answers per part with "accept as correct" (existing action) and `markTeilShortsChecked(formData)` (writes TEIL_SHORT_CHECKED). Shown in the finalize rail when decisive. Test: marker written and the blocker clears.

### P4.5 Students list, export, today

`src/components/panel/students/teil-row.ts`: `export type StudentTeil = { purpose: TeilPurpose; level: TeilLevel; modules: TeilSkill[]; total: number | null; max: number; outcome: "PASS" | "FAIL" | null; band: TeilBand | null; open: boolean; final: boolean }` and `studentTeilOf(...)`; `listStudents` fills `teil` and, for Teil rows, `outcome` from it (so today.ts and the list show it); search text "B2 Lesen Hören"; CSV columns total, max, band, outcome. Tests mirror `course-row.test.ts`.

Strings: `teil-panel.*.json` (tr, en, de).

**Verify P4:** model, action and render tests, `tsc`, `eslint`, full `pnpm test`.

---

## P5 Report, student copy, finished screen

Consumes: F3, F5 (`studentTeilResult`, labels), F9 `StudentResult.teil` (filled by P1). Produces: German teacher report, student copy, the candidate's finished screen.

### P5.1 German report

`teil-model.ts`: `export function buildTeilReport(input: TeilReportInput, secret: string): { ok: true; model: TeilReportModel } | { ok: false }` (FINAL only; header like the course report: school, exam name, level, modules, date, teacher, verification code). Content: module table (Rohpunkte, Punkte with decimal comma, Mindestpunkte, erreicht), Gesamt / Maximum, Ergebnis ("Sehr gut bestanden", "Gut bestanden", "Bestanden", "Nicht bestanden"; partial: "Teilprüfung: Lesen, Hören"), FINAL: "Empfehlung: B2.1" and Schwerpunkt, part diagnostics with German focus labels and the feedback words (from JSON `feedback_bands`), the caution "Eine einzelne Prüfung erlaubt keine sichere Diagnose; Teile mit weniger als 5 Aufgaben sind nicht aussagekräftig.", omitted dialogue parts, signature lines. `teil-report-sheet.tsx`; report page dispatch on `resolvedTeil` before COURSE_TEST; detail sheet with `levels={false}`.
Tests: model values for the F3 example ("145,6"), no em-dash and no Turkish word in the German sheet, not FINAL -> `{ ok: false }`.

### P5.2 Student copy and finished screen

`teil-outcome.tsx` renders `StudentTeilResult` in the student's locale (5 locales): outcome and band, skill points / max with minimum, total, next course for FINAL, weak parts by German part label, the caution, omitted parts. Used by `AnalysisView`, `Finished` (Teil: no level; waiting text while the teacher works) and `student-sheet` (report page `?copy=student`). Tests: render per locale; `candidateSafe` body keeps every field.

Strings: `teil-report.*.json` (manager), `candidate-teil-result.*.json` (candidate).

**Verify P5:** model and render tests, `tsc`, `eslint`, full `pnpm test`.

---

## P6 Invite, stock switch, CRM

Consumes: F1 `freezeTeil`/`teilSnapshot`, F2 `TeilStockCount`, F7 `teilStockCounts`, F3 (scores for the CRM). Produces: Teil invitations, routing, CRM fields.

### P6.1 Templates: `src/lib/exam/teil/templates.ts` (+test), `templates.ts`

```ts
export const TEIL_VERIFICATION_TEMPLATE_KEY = "teil-verification";
export const TEIL_FINAL_TEMPLATE_KEY = "teil-final";
export function teilExamTemplate(purpose: TeilPurpose): ReadyExamTemplate; // STRICT proctoring, FULL visibility, autoRelease false, five placeholder sections, teil { purpose, level: null, modules: null, parts: null, sittings: null }
export function teilInvitationName(purpose: TeilPurpose, level: TeilLevel, locale: Locale): string; // e.g. tr "Kurs sonu sınavı B1", de "Abschlusstest B1"
```
`readyTemplateByKey` finds both; they stay out of `EXAM_TEMPLATES`. `candidate-exam-name.ts`: a FINAL Teil exam reads "Abschlusstest <level>" for the student in every locale (as course tests); verification keeps today's naming. Tests: `ensureTemplateBlueprint` coverage passes (F6), names.

### P6.2 Stock and route: `src/lib/exam/teil/stock.ts` (+test)

```ts
export type TeilModuleStock = { skill: TeilSkill; offered: boolean; emptyParts: string[]; deferredParts: string[] };
export function teilLevelStock(counts: readonly TeilStockCount[], level: TeilLevel): TeilModuleStock[]; // TEIL_MODULE_ORDER; offered = at least one non-deferred part and every non-deferred part has a set for each component
export type TeilRoute = { engine: "TEIL"; modules: TeilSkill[] } | { engine: "OLD"; reason: "NOT_TEIL_LEVEL" | "STOCK" | "TEACHER_CHOICE"; emptyParts: string[] } | { engine: "NONE"; emptyParts: string[] };
export function teilRoute(input: { purpose: TeilPurpose; level: Cefr; modules: readonly TeilSkill[]; stock: readonly TeilModuleStock[]; preferOld: boolean }): TeilRoute; // old exam exists: VERIFICATION always, FINAL A1-B2
```
Tests: B2 S offered with only S2 stocked; A1 W not offered with W1 empty (emptyParts ["W1"]); C1 L needs all three L3 components; C2 -> OLD NOT_TEIL_LEVEL; FINAL C1 unstocked -> NONE; preferOld -> OLD TEACHER_CHOICE; all chosen stocked -> TEIL.

### P6.3 Invitation (`invite.ts`)

`InviteInput.teil?: ResolvedTeilConfig`: snapshot = `teilSnapshot(blueprint.config, teil)`; claimedLevel = `teil.level` for verification, null for final; `blueprintName` = `teilInvitationName`; COURSE_TEST without `course` allowed when `teil` is given; audit meta `{ teil: { purpose, level, modules } }`. Tests: snapshot parses, minutes per section as F1, B2 sittings 2; old invitations unchanged.

### P6.4 Wizard and action

`page.tsx` loads `teilStockCounts` and passes `Record<TeilLevel, TeilModuleStock[]>`. Wizard (verification card and the Abschlusstest kind, which gains C1): level, then module picker: stocked modules checked, unstocked disabled with "Leer: Lesen 2, Hören 3", deferred dialogue parts named as coming later; "previous exam" toggle while a level has an unstocked module and an old exam exists; summary per level ("B1, 12 students: Teil exam, Lesen + Hören + Sprachbausteine, 120 min" / "B2, 3 students: previous exam, empty: Lesen 2"), minutes per sitting at B2/C1. Action input gains `teil?: { level?: TeilLevel; modules: TeilSkill[]; preferOld: boolean } | null`; the server recomputes the stock and the route per row (never trusts the wizard); TEIL rows -> `ensureTemplateBlueprint(teil template)` + `createInvitation({ teil: freezeTeil(...) })`; OLD rows -> today's path (course forms A/B included); NONE rows -> failed with new code `TEIL_STOCK`. Tests (fake db, extend `actions.test.ts`): stocked -> Teil snapshot; unstocked module chosen -> OLD; per-row claims split levels; C1 final unstocked -> TEIL_STOCK; preferOld honoured.

### P6.5 CRM

`exam-integration.ts invite`: verification at the claimed level with all five modules -> `teilRoute`; TEIL -> Teil template and snapshot, else today's level-check. `integration.ts`: `IntegrationResult.scores?: { total: number; max: number; band: TeilBand | null; skills: Record<string, { points: number; max: number; minimum: number; reached: boolean }> } | null` (numbers via `displayScore`); for Teil `outcome` PASS/FAIL (open -> "INCONCLUSIVE"), `reached` = passed, `skills[section].reached` = skill reached, `verdict` "PASS"/"FAIL". `docs/INTEGRATION.md` updated. Tests: Teil and old results side by side; old results byte-identical.

Strings: `teil-invite.*.json`.

**Verify P6:** unit and action tests, `tsc`, `eslint`, full `pnpm test`.

---

## Merge and integration (lead)

F merged first. P1-P6 merge in any order (disjoint files by construction). After all: `tsc`, `eslint`, full `pnpm test`; on a `kademe_teil` copy: `pnpm db:migrate`, `pnpm teil:import` (sets on disk), import the two F2 example sets with `--allow-unverified` (review database only), `pnpm bank:tts` for Teil clips, `pnpm verify:exam --teil B2` and `--teil A1`. Then the Chrome check.

## Chrome check for the lead

Review server on 3150 against the `kademe_teil` copy, fake camera and microphone flags, Claude in Chrome only.

1. `/exam/students/new` -> Kurs sonu sınavı -> B2: module picker shows stock per module, empty parts named, Sprechen notes the dialogue parts; choose all offered modules; summary shows two sittings and their minutes. Invite one student. Repeat with Seviye doğrulama at B1 with a deliberately unstocked module: summary says "previous exam".
2. Student link (B2 Teil): consent, details, device check with reference photo. Lesen: intro lists the parts; part headers with the German instruction; a picture text shows its picture. Sprachbausteine, Hören: a B2 clip plays once only. After Hören: the check page says sitting 1 is done; new reference photo; Schreiben, Sprechen (S2 recording).
3. Second B2 student: do sitting 1 only. In the panel use "end the second sitting now": result shows "Schreiben, Sprechen nicht abgelegt"; close as partial with a reason; the outcome follows the 70 % rule over L, SB, H.
4. Teacher, first student: result page shows skill rows (raw, score with one decimal, minimum, reached), total / 200, band, part diagnostics with measured skills, omitted dialogue parts. Grading editor: AI bands, set intelligibility, confirm. Short-answer list if any. Finalize, release.
5. German report (teacher copy) and `?copy=student`; the student's own finished page in another locale.
6. A1 verification with the example FORM and speaking-steps sets: form layout with five fields; speaking sub-questions advance with their own timers in one recording; FORM scored 2 per field on the result page.
7. An invitation made before the switch (old level check or course form): opens and runs exactly as before; its result page is the old one.
8. CRM (curl against the review server with its test key): a verification at a fully stocked level returns Teil `scores`; at an unstocked level the old fields only.

## Hooks for steps 5 to 7 (what the foundation already leaves room for)

- Step 5 (AI sets, after-the-fact review): the draw treats every APPROVED servable set alike, so an AI set is served the moment it is approved (ledger 7); `DrawableSet.source`, `TeilStockCount.bySource` and `TeilItemTag.source` let the review list and a later source preference work without a rewrite (`drawTeilSets` takes one input object, so an optional `prefer` can be added). The review marks (reviewed by, note) need their own columns in step 5's migration; retiring a set never changes served snapshots. `checkTeilSet` already binds AI sets to the template.
- Step 6 (dialogue): parts are flagged `deferred` in each snapshot, so removing DIALOG from `TEIL_FORMATS_NOT_BUILT` changes only new invitations; S_DIALOGUE criteria, bands, rule proposal and the prompt schema exist now; the grading reads the answer through `teilAnswerText(response)`, where turns can be joined; `steps` is reserved for monologue sub-questions (dialogue gets its own `turns`, never `steps`).
- Step 7 (placement on Teil sets): `drawTeilSets`, `loadServableSets` and `teilSetsSeenBy` are level-agnostic (frozen parts carry `level`), so a plan across neighbouring levels is a different part list, not a different engine; per-part tallies (`buildTeilComputed` part rows) can feed a CEFR decision while placement keeps its own result (no 200-point rule).
