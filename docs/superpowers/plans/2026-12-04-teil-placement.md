# Placement on Teil sets (spec step 7) Implementation Plan

> For agentic workers: REQUIRED SUB-SKILL: superpowers:subagent-driven-development (or superpowers:executing-plans). One agent builds FOUNDATION alone; P1 to P4 then run in parallel, each in its own git worktree from the foundation commit. Each package sees only its own section plus the header sections (Global constraints, Review focus, Decisions, Conflicts found, Dispatch table).

**Goal:** The placement test keeps its job (find the level, A0 to C1; the result is a CEFR level per skill and overall with a sublevel and a recommended class, never 200 points) but serves only Teil sets: short parts, across the two neighbouring levels around the running estimate. Old placement invitations, and new ones while the placement stock is incomplete, run today's placement unchanged.

**Architecture:** A second snapshot field, `BlueprintConfig.teilPlacement` (frozen parts of every level the route can reach), not `teil`. So `resolvedTeil(cfg)` stays null for a placement and every 200-point dispatch point of step 4 keeps running the old placement code: result (`computeResult` PLACEMENT, `placementOf`, `recommendedClassOf`), finalize, result page, report, student list, CRM. Only five points learn about `teilPlacement`: the section plan at start, the snapshot at serve, the section estimate at close (and its re-estimate), the candidate state's minutes, and a C1 cap after `computeResult`. The section plan reuses the step 4 machinery whole (`loadServableSets`, `teilSetsSeenBy`, `drawTeilSets`, `teilItemPlan`); the estimate reuses the Rasch EAP (`eap`, `pWithGuess`, `poolPosteriors`, `levelFromTheta`), with one new observation rule for Teil items. The switch is per invitation, like `teilRoute`: Teil placement when every placement part is stocked.

**Tech stack:** TypeScript, Next.js 16 (read `node_modules/next/dist/docs/` before a route, page or action), Drizzle + Postgres, zod 4, vitest with the fake db (`src/server/create/test-fake-db.ts`), next-intl.

**Spec:** `docs/superpowers/specs/2026-12-04-teil-exam-system-design.md` ("Exam" table row Placement, open point 2, ledger 6, 9, 11); engine plan `docs/superpowers/plans/2026-12-04-teil-exam-engine.md` (D5, D6, D18, "Hooks for steps 5 to 7"); today's placement: `src/lib/exam/templates.ts` ("placement"), `src/lib/exam/{placement,result,cefr,adaptive,chance,form-simulation}.ts`, `src/lib/exam-flow.ts` (`planDrawnSection`, `provisionalLevel`, `closeSectionRun`), `src/lib/exam/reestimate-run.ts`, `src/lib/exam-results.ts` (`recomputeResult` old path, `runGrading` old path).

## Global constraints

- Levels A1-C1 only; the engine's top placement result is C1 (open point 2). A teacher may still set any level by override.
- Placement result stays CEFR (`ComputedResult.skills/overall/placement`); `computed.teil` is never written for a placement.
- Old invitations keep their snapshots and finish on the old engine; the quick screen (grammar only, PLACEMENT mode) is not switched.
- Code, comments, commits in English; no em-dash (U+2014) in any file, string, test or message. Official set content never in a test, fixture or log line; tests use invented content (`src/lib/exam/teil/set-file.examples.ts` and own fixtures).
- Databases: never `kademe`, port 3100 or `kademe_platform`; scripts only on a `*_teil` / `*_check` copy. No migration in this step. Nothing deployed.
- Done per task: `npx tsc --noEmit`, `npx eslint src scripts` 0 errors, touched tests green; each package ends with the full `pnpm test`.

## Review focus

1. Engine dispatch: a snapshot without `teilPlacement` (every placement before the switch, every unstocked invite, the quick screen) runs today's code byte for byte at the five points; a placement snapshot never satisfies `resolvedTeil`.
2. The clock the candidate sees: section intro minutes, the running clock and the run's deadline agree (routed parts' minutes), and never exceed the snapshot's section duration.
3. The estimate: the observation rule in the engine (`teilPlacementObservation`) and in the simulation are the same rule (a test pins them); weights by units, guessing floors by format.
4. Nothing reveals a level or an official part to the candidate: part header "Teil 1", "Teil 2" and the set's instruction only.
5. C1 cap: engine and AI levels above C1 become C1; a teacher's skill or overall override is never capped.

## Decisions (one line why each)

- T1 Config field `teilPlacement` (frozen at invite) instead of `teil` with a PLACEMENT purpose. Why: placement keeps its CEFR result; with `teil` every one of the ~25 step 4 dispatch points would need a placement exception.
- T2 Section order stays today's: GRAMMAR, READING, LISTENING, WRITING, SPEAKING. Grammar is the routing stage (best information per minute: word banks); every later section is planned at its start from the pooled posterior of the finished objective sections (as `provisionalLevel` does for writing and speaking today).
- T3 "Short part" per level and skill (fixed table `TEIL_PLACEMENT_PARTS`, re-derived by a test from the template): objective parts (L, H, SB) of at most 17 minutes, typed formats (SHORT, FORM) left out (they need a teacher's spelling check, while the estimate is written at section close); the most `units x (1 - nominal guess)` per minute wins, tie: fewer minutes, then template order. Nominal guess: TF 1/2; MC3, TFN, CLOZE_MC3 1/3; CLOZE_MC4 1/4; MATCH, SENTENCE_GAP 1/6; WORDBANK 1/12. Writing: the level's shortest W_TEXT part (FORM and source summary left out). Speaking: every non-deferred S_MONOLOGUE part of the level (dialogue and source-summary parts left out). Result:

  | Skill | A1 | A2 | B1 | B2 | C1 |
  |---|---|---|---|---|---|
  | SB | SB2 word bank 8u 8m | SB2 10u 10m | SB2 12u 15m | SB2 10u 15m | SB1 cloze MC4 13u 17m |
  | L | L2 match 5u 8m | L2 match 8u 10m | L1 match 8u 12m | L2 match 10u 15m | L1 match 10u 15m |
  | H | H1 MC3 6u 7m | H2 match 8u 9m | H2 match 10u 12m | H1 match 8u 10m | H1 match 8u 10m |
  | W | W2 20m | W1 10m | W3 10m | W1 25m | W1 20m |
  | S | S1+S2 7m | S1+S2 9m | S1+S2 10m | S2 8m | S3 8m |

- T4 Route. GRAMMAR: A1 SB2 then B1 SB2, always (23 minutes, 20 gaps; easy first, A1 + B1 tied with A2 + B1 in the scratch simulation and is two minutes shorter). READING, LISTENING: the two levels that bracket the pooled mean (`bracketLevels`: the highest of A1-B2 whose band centre is at or below the mean, and the level above it), lower level first. WRITING: one task, SPEAKING: the monologue parts, both at `placementLevelOf(mean)` (the band level, C2 read as C1, B1 without any estimate). Every section is one fixed, navigable form (back, mark, review as today); its clock = its parts' template minutes (speaking: `teilSpeakingMinutes`).
- T5 Time (template minutes, so the clocks the official parts were written for): grammar 23; reading pair 18 / 22 / 27 / 30 (A1+A2 ... B2+C1); listening pair 16 / 21 / 22 / 20; writing + speaking at the placed level A1 27, A2 19, B1 20, B2 33, C1 28. Whole test 76 to 108 minutes; typical by true level: A1 84, A2 76-85, B1 86-92, B2 103-108, C1 101. Today: 77 for everyone. Kept because a Teil part comes with its own clock (ledger 11: a part's type stays fixed) and two levels per skill are what makes each skill's level a measurement; the one knob, if the owner wants under 90 everywhere, is listening at one level (saves 7 to 12 minutes; scratch simulation: about 4 to 6 points less exact at A1 and C1).
- T6 Estimate. Each objective section: `eap` over its scored responses with prior B1 centre, sd 1.5 (today's `adaptiveConfigFor` for PLACEMENT, unchanged); one observation per item with `b` = the item's difficulty (the import writes the set level's band centre), weight = its units (a 10-row matching item counts 10; a gap text max(1, gaps / 4) as `itemWeight` does), guessing floor = the per-unit chance `chanceUnitsOf` already uses (1 / options, a half or a third for statements, 1 / targets for matching, cloze and word bank as `guessOf`, 0 typed). Reused as is: `eap`, `pWithGuess`, `itemWeight`, `guessOf`, `chanceUnitsOf`, `teilUnits`, `poolPosteriors`, `objectiveLevel` + `sectionChance` (skill level and A0 by the chance rule), `medianLevel` (overall), `placementOf` (sublevel, borderline, recommended), `recommendedClassOf`, `isUncertainResult` / `autoFinalizes` (a placement with writing never finalizes by itself). Rejected: a per-section prior centred on the earlier estimate (scratch: A1 and C1 +10 exact, B1 -4) because it needs a frozen prior per run and pulls each skill's level toward grammar.
- T7 Writing and speaking: today's behaviour kept for the judgement (AI proposes a CEFR level per task with the old grader, teacher confirms, the skill is the median of its tasks; the A0 rules for empty or copied answers unchanged); only the tasks change: Teil sets at the placed level with their part clocks. The Teil rubric bands (`TEIL_RUBRIC`) are not used: placement needs a level, not points. The old grader gets a speaking task's sub-questions in its task text (it ignores `steps` today).
- T8 A0: no Teil part sits below A1. A0 comes as today from the band below A1 (pooled and per skill) and the chance rule; the class of an A0 student is A1.1 either way (`recommendedClassOf`). C2: nothing is measured above C1; engine and AI levels above C1 read C1 (sublevel "C1.2"), and the result page says "Teil placement measures up to C1" when it capped. No claim exists in a placement, so there is no C2 claim to route.
- T9 Missing set at section start (retired after the invite): a bracket level with no servable set is replaced by the next level outward (below the lower, above the upper) if that one has a set; else the section serves its remaining level; nothing servable -> SKIPPED / BANK_EMPTY as today. Writing / speaking: the nearest level with a set, lower first. The run's clock follows what was drawn.
- T10 Stock and switch: the placement is stocked when each of its 25 parts (SB at A1 and B1; L, H, W at A1-C1; the 8 monologue parts) has at least one servable set. Routing per invitation (`teilPlacementRoute`): stocked and not "previous placement" -> TEIL; else today's placement. The wizard's placement card names the route and the empty parts and offers "previous placement test" while TEIL is possible; the CRM uses the same route with no teacher choice. Targets shown on the bank (step 5 hook): 3 sets per part, 5 for the two grammar parts (every candidate takes them).
- T11 Result, report, CRM: no shape change. The teacher's objective review labels each card "B1 · Lesen 1" and the summary lists per objective section the parts served with right / units; report and student copy unchanged; CRM fields unchanged (a skill or overall level is never C2 for a Teil placement). Exam name: the placement template's name in every language.

### Simulation behind T4 to T6 (scratch, approximate; P2 re-measures with the repo simulator)

Students guessing on what they do not know, levels spread over each band, a shared part effect sd 0.5, 3000 per level; exact / within one / placed too high, %, pooled objective skills.
- Today's placement (repo `simulateFixedForm`, the gate options of `templates.test.ts`, 3000 runs), seed 2026: A1 3/79/97, A2 24/99/76, B1 61/100/38, B2 82/100/15, C1 83/100/2 (seed 7 within 2 points).
- Teil route as decided, seed 2026: A1 60/100/40, A2 72/100/22, B1 75/100/12, B2 72/100/7, C1 64/100/0 (seed 7 within 2 points).
- Variants, run with grammar A2 + B1 (the grammar pair moves the pooled rows by at most 4 points): without guessing floors A1 45/99/55, A2 60/100/38, B1 71/100/23, B2 76/100/14, C1 82/100/0; one part per skill at the estimate instead of two: A1 47, A2 68, B1 69, B2 67, C1 49 exact; listening at one level only: A1 54-56, C1 60-61 exact.
- A0 students: 21 % placed A0, 77 % A1. C2 students: about 99 % C1 after the cap.
- Simplifications of the scratch model: matching guess 1 / (rows + 2), A1 listening simulated as a typed part (no guess); unverified against real candidates, like every number in `docs/EXAM-ENGINE.md`.

## Conflicts found

1. Time: 76 to 108 minutes against 77 today and the lead's "close to today's"; close for A1-B1 (76-92), not for B2-C1 (101-108). Owner-visible; knob in T5.
2. The placement gate of spec 2026-10-18 (exact within 2 points of the multiple-choice reference at every level) cannot hold: the Teil route is far better at A1-B1 and below today at B2 and C1 exact (scratch: -10, -19). P2 defines a gate that says what matters (within one level and over-placement no worse anywhere, exact at least 55 % everywhere, mean exact 5 points better).
3. A0 by the chance rule needs 16 served A1-A2 units in one section (`CHANCE_MIN_UNITS`); a Teil placement section serves 8 to 14, so the rule never decides there and the A0 label comes from the band only (about 1 in 5 A0 students). The class is right (A1.1); the label is not. Threshold unchanged here (it was set by simulation); owner question.
4. Top result C1 (open point 2) where today's placement and the CRM could say C2.
5. The old CEFR grader does not read `content.steps`: a Teil speaking set with sub-questions would be graded against the main prompt only (P1.6 fixes it for every exam).
6. `closeSectionRun` estimates every item with weight 1 and floors only for gap texts, so a 10-row matching item counts as one answer; fine for the old bank, wrong for Teil sets. Placement uses its own observation (T6). Teil verification and final runs keep the old numbers; they feed only the trajectory chart there (their result is raw points).
7. Candidate part headers show the official part name ("Lesen 2"); in a placement two reading parts read "Lesen 2", then "Lesen 1", and the label carries the exam's structure. Placement shows "Teil 1", "Teil 2" (new `TeilItemTag.candidateLabel`); the header never shows the set title.
8. Exposure: the two grammar parts go to every placement candidate; with one set each, every candidate sees the same two texts.
9. Hören stock: the imported official Hören sets are transcript only (STATUS 2026-12-04); placement cannot route to TEIL before `pnpm bank:tts` voices them (5 listening parts).
10. `SectionSummary.minutes` is the config duration today; a placement section's duration is its maximum over routes, so the intro must read the routed minutes (P1.4). The consent overview shows the route maximum, 108 ("up to"); a range would need new candidate strings in 5 languages (left out).
11. Ruling 6 ("the Teil structure replaces the existing exams") is not met for the quick screen, which has no Teil counterpart.
12. `docs/TEIL-SETS.md` serving sentence ("drawn by Teil exams ... never by placement") changes here and the step 5 plan edits the same file: P4's one-sentence edit goes in after step 5 merges.
13. Speaking `tasks` is fixed per section config (2); B2 and C1 serve one task. The intro's task count comes from the routed plan, not the config.

## Dispatch table (what reads `teilPlacement`)

| Point | Without `teilPlacement` | With it | Package |
|---|---|---|---|
| `startSection` plan | `planDrawnSection` | `planTeilPlacementSection` | P1 |
| `serve` / `buildSnapshot` / not-reached rows | no tag | Teil tag + `candidateLabel`, D18 stimulus kind, part plays | P1 |
| `closeSectionRun`, `reestimateRun` estimate | `replay(replayResponseOf)` | `teilPlacementPosterior` | P1 |
| `loadState` minutes, items label, estimated minutes | config | routed stage, `teilPlacementMinutes().max` | P1 |
| `recomputeResult` | `computeResult` | `computeResult` then `capPlacementAtC1` | P1 |
| `bankCoverage` | pool check | ok (stock checked by the route) | F |
| invite action, CRM invite | placement template | `teilPlacementRoute` | P3 |
| `toCandidateItem` part label | part name | `candidateLabel` when present | P4 |

Everything else (finalize, release, auto-finalize, result page layout, German report, student copy, students list, CSV, Today, CRM result) is untouched and reads `computed.skills/overall/placement` as today.

## Package map

| Package | Owns (nobody else touches these) | Needs |
|---|---|---|
| F Foundation | new `src/lib/exam/teil/placement.ts` (+test), new `src/lib/exam/teil/placement-estimate.ts` (+test), `src/lib/exam/teil/config.ts` (export the part-freezing helper only), `src/lib/exam/teil/types.ts` (`TeilItemTag.candidateLabel`), `src/lib/exam/blueprint.ts` (field, refine, `bankCoverage`), `src/lib/exam/placement.ts` (`Placement.cappedAtC1` type), `src/lib/exam/teil/templates.ts` (+test) | engine merged (it is) |
| P1 Engine | `src/lib/exam-flow.ts`, `src/lib/exam/reestimate-run.ts`, `src/lib/exam-results.ts`, `scripts/verify-exam-flow.ts`, tests `src/lib/exam-flow.teil-placement.test.ts`, `src/lib/exam-results.teil-placement.test.ts`, `src/lib/exam/reestimate-run.teil-placement.test.ts` | F |
| P2 Simulation | new `src/lib/exam/teil/placement-simulation.ts` (+test), `scripts/simulate-placement.ts`, `docs/EXAM-ENGINE.md` | F |
| P3 Invite, wizard, CRM | `src/server/invite.ts`, `src/app/(manager)/exam/students/new/*`, `src/components/panel/student-invite-wizard.tsx`, `src/components/panel/invite/*`, `src/server/exam-integration.ts`, `src/lib/exam/integration.ts`, `docs/INTEGRATION.md`, `src/i18n/messages/teil-invite.{tr,en,de}.json` | F |
| P4 Candidate label, teacher display | `src/lib/exam/safe.ts`, new `src/components/panel/result/placement-parts.ts` (+test), `src/components/panel/result/objective-section.tsx`, `src/app/(manager)/exam/students/[id]/page.tsx` (cap note, parts line), `src/i18n/messages/teil-panel.{tr,en,de}.json`, `docs/TEIL-SETS.md` (one sentence, after step 5) | F |

---

## FOUNDATION (one agent, merged before P1-P4 start)

### F1 Parts, route, stock: `src/lib/exam/teil/placement.ts` (+test)

```ts
export const TEIL_PLACEMENT_SECTIONS: readonly Section[]; // ["GRAMMAR", "READING", "LISTENING", "WRITING", "SPEAKING"]
export const TEIL_PLACEMENT_PARTS: { SB: Record<TeilLevel, string>; L: Record<TeilLevel, string>; H: Record<TeilLevel, string>; W: Record<TeilLevel, string>; S: Record<TeilLevel, readonly string[]> }; // the T3 table
export const TEIL_PLACEMENT_GRAMMAR_LEVELS: readonly TeilLevel[]; // ["A1", "B1"]
export function placementPartsByRule(template?: readonly TeilPart[]): typeof TEIL_PLACEMENT_PARTS; // the T3 rule over the template
export type TeilPlacementConfig = { version: 1; parts: TeilFrozenPart[] | null };
export const teilPlacementConfigSchema: z.ZodType<TeilPlacementConfig>;
export type ResolvedTeilPlacement = { version: 1; parts: TeilFrozenPart[] };
export function resolvedTeilPlacement(cfg: { teilPlacement?: TeilPlacementConfig | null } | null | undefined): ResolvedTeilPlacement | null; // null unless parts set
export function freezeTeilPlacement(): ResolvedTeilPlacement; // the 25 parts, TEIL_PLACEMENT_SECTIONS order then level, deferred false
export function teilPlacementSections(): SectionConfig[]; // GRAMMAR 23, READING 30, LISTENING 22, WRITING 25 (tasks 1), SPEAKING 10 (tasks 2, maxTakes 1); objective: adaptive false, ABSOLUTE zeros, minItems 1, maxItems 80, targetSe 0.45
export function teilPlacementSnapshot(base: BlueprintConfig, tp: ResolvedTeilPlacement): BlueprintConfig; // those sections, teilPlacement set, no teil, no course, listening.maxPlays 2, difficultyOffset 0; passRules, proctoring, visibility, autoRelease from base
export function bracketLevels(mean: number): [TeilLevel, TeilLevel];
export function placementLevelOf(mean: number | null): TeilLevel; // levelFromTheta(mean).level, C2 -> C1; null -> "B1"
export type PlacementStage = { levels: TeilLevel[]; parts: TeilFrozenPart[]; minutes: number; units: number };
export function teilPlacementStage(tp: ResolvedTeilPlacement, section: Section, pooledMean: number | null, stocked?: (level: TeilLevel, partId: string) => boolean): PlacementStage; // T4 + T9; stocked defaults to always
export function teilPlacementMinutes(): { min: number; max: number };
export function withPlacementLabels(snapshots: readonly ItemSnapshot[]): ItemSnapshot[]; // teil.candidateLabel "Teil n" by first appearance of each setId, in order
export type PlacementEmptyPart = { level: TeilLevel; part: string };
export function teilPlacementStock(counts: readonly TeilStockCount[]): { stocked: boolean; emptyParts: PlacementEmptyPart[] };
export type TeilPlacementRoute = { engine: "TEIL" } | { engine: "OLD"; reason: "STOCK" | "TEACHER_CHOICE"; emptyParts: PlacementEmptyPart[] };
export function teilPlacementRoute(input: { counts: readonly TeilStockCount[]; preferOld: boolean }): TeilPlacementRoute;
```
Tests (exact values):
- `placementPartsByRule()` equals `TEIL_PLACEMENT_PARTS`.
- `freezeTeilPlacement().parts.map(p => p.level + p.id)`: A1SB2, B1SB2, A1L2, A2L2, B1L1, B2L2, C1L1, A1H1, A2H2, B1H2, B2H1, C1H1, A1W2, A2W1, B1W3, B2W1, C1W1, A1S1, A1S2, A2S1, A2S2, B1S1, B1S2, B2S2, C1S3 (25).
- `teilPlacementSections()` durations 23, 30, 22, 25, 10 (sum 110); `teilPlacementMinutes()` = { min: 76, max: 108 }; every `teilPlacementSnapshot` parses with `blueprintConfigSchema`; `resolvedTeil(snapshot)` null; `resolvedTeilPlacement(snapshot)` has 25 parts.
- `bracketLevels`: -0.5 -> [B1, B2]; -0.51 -> [A2, B1]; -1.5 -> [A2, B1]; -2.5 -> [A1, A2]; -3.4 -> [A1, A2]; 0.5 -> [B2, C1]; 3 -> [B2, C1].
- `placementLevelOf`: -1 -> B1; -1.01 -> A2; 2 -> C1; -3.6 -> A1; null -> B1.
- `teilPlacementStage`: GRAMMAR (any mean) -> A1 SB2 + B1 SB2, minutes 23, units 20; READING -0.3 -> B1 L1 + B2 L2, 27, 18; READING null -> [B1, B2]; READING -3.4 -> A1 L2 + A2 L2, 18, 13; LISTENING 1.8 -> B2 H1 + C1 H1, 20, 16; READING -0.3 with B2 L2 unstocked -> B1 L1 + C1 L1, 27; with B2 L2 and C1 L1 unstocked -> B1 L1, 12; WRITING 0.2 -> B2 W1, 25; WRITING -1.2 -> A2 W1, 10; WRITING -1.2 with A2 W1 unstocked -> A1 W2, 20; SPEAKING -2.6 -> A1 S1 + S2, 7, units 2; SPEAKING 0.7 -> B2 S2, 8; READING with nothing stocked -> parts [], minutes 0.
- `withPlacementLabels`: items of sets X, X, Y -> "Teil 1", "Teil 1", "Teil 2"; snapshots without `teil` untouched.
- `teilPlacementStock`: all 25 counted -> stocked, []; B2 L2 MATCH missing -> [{ B2, L2 }]; a B2 L2 count of another format does not stock it. `teilPlacementRoute`: stocked -> TEIL; stocked + preferOld -> OLD TEACHER_CHOICE; unstocked -> OLD STOCK with emptyParts.

### F2 Estimate and cap: `src/lib/exam/teil/placement-estimate.ts` (+test)

```ts
export function teilPlacementObservation(snapshot: Pick<ItemSnapshot, "difficulty" | "type" | "skillTag" | "content" | "key">, score: number): Observation; // T6
export function teilPlacementPosterior(rows: ReadonlyArray<{ itemSnapshot: ItemSnapshot; score: number | null }>, prior: Posterior): Posterior; // eap over rows with a score
export function capPlacementAtC1(computed: ComputedResult, kept: { overallOverridden: boolean }): ComputedResult; // T8
```
Tests: single choice with 3 options -> weight 1, guess 1/3, b = difficulty; Richtig/Falsch item with 5 statements -> weight 5, guess 0.5; three-way 6 statements -> 6, 1/3; matching 5 left / 8 right -> 5, 0.125; word bank 12 gaps + 4 distractors -> 3, 1/16; cloze 13 gaps of 4 choices -> 3.25, 0.25; short text -> 1, no guess. `teilPlacementPosterior` skips null scores and equals `eap(observations, prior)`. `capPlacementAtC1`: READING { C2, ENGINE }, WRITING { C2, AI }, overall C2, placement { sublevel "C2", borderline false, reasons [], recommended null } -> C1, C1, C1, "C1.2", `cappedAtC1: true`; a skill { C2, TEACHER } stays C2; `overallOverridden: true` keeps overall C2; a B2 result is returned deep-equal with no `cappedAtC1`.

### F3 Types, blueprint, template

- `teil/types.ts`: `TeilItemTag.candidateLabel?: string` ("the label a placement candidate sees instead of the part's name").
- `placement.ts` (`src/lib/exam/`): `Placement.cappedAtC1?: true`.
- `blueprint.ts`: `teilPlacement: teilPlacementConfigSchema.optional()`; superRefine refuses `teil` and `teilPlacement` together; `bankCoverage` returns `{ ok: true, rows: [] }` for a config with `teilPlacement` (as for `teil`).
- `teil/config.ts`: export the existing `freezePart(p)` for F1 (none of the 25 placement parts is deferred); behaviour unchanged.
- `teil/templates.ts`: `TEIL_PLACEMENT_TEMPLATE_KEY = "teil-placement"`; `teilPlacementTemplate(): ReadyExamTemplate` (mode PLACEMENT, name and summary: the placement's name; summary "Teil sets, short parts, 76-108 min" in tr/en; STRICT, OVERALL, autoRelease false, placement pass rules, `teilPlacementSections()`, `teilPlacement: { version: 1, parts: null }`); `teilTemplateByKey` finds it; `isTeilTemplateKey` true for it (reached only through the placement route). Tests: name equals `examTemplateByKey("placement").name` (pinned like LEVEL_CHECK_NAME); `ensureTemplateBlueprint` coverage passes; `resolvedTeilPlacement(template.config)` null; not in `EXAM_TEMPLATES`.

**Verify F:** tsc, eslint, full `pnpm test` (old blueprint, templates and coverage tests unchanged). Commit; P1-P4 branch from it.

---

## P1 Engine

Consumes F1, F2, F3. Produces the Teil placement flow and estimate.

### P1.1 Plan at start: `planTeilPlacementSection(ctx, s, tp)`

`startSection` dispatch: `teil ? planTeilSection : tp ? planTeilPlacementSection : COURSE_TEST ? ... : planDrawnSection`. `provisionalPosterior(attemptId): Promise<Posterior | null>` (pooled posterior of finished objective runs; `provisionalLevel` becomes `posterior ? levelFromTheta(...).level : "B1"`, unchanged result). Plan: section parts = `tp.parts` of the section's skill; `loadServableSets(orgId, sectionParts)`; `stocked` from its sets; `stage = teilPlacementStage(tp, section, posterior?.mean ?? null, stocked)`; `drawTeilSets({ parts: stage.parts, sets, seen: await teilSetsSeenBy(...), rng })`; `teilItemPlan`; W/S `taskLevels` = the stage level per task; `minutes` = stage minutes (speaking: `teilSpeakingMinutes(stage.minutes, timers)`); empty -> the SKIPPED / BANK_EMPTY path.

### P1.2 Serve

`buildSnapshot(itemId, x, ctx: { parts: readonly TeilFrozenPart[] } | null)` (type widened; `ResolvedTeilConfig` still fits); `serve` and the not-reached rows of `closeSectionRun` pass `resolvedTeil(cfg) ?? resolvedTeilPlacement(cfg)`; in a placement, `serve` builds the section's snapshots first and stores `withPlacementLabels(...)`.

### P1.3 Estimate

`closeSectionRun` and `reestimateRun`: for an objective run of a Teil placement, `thetaMean/thetaSd = teilPlacementPosterior(rows, prior)` with `prior` from `adaptiveConfigFor(s, "PLACEMENT", null)`; trajectory through the same observation. Old runs: unchanged code path.

### P1.4 State

`loadState`: for a Teil placement, `estimatedMinutes = teilPlacementMinutes().max`; per section: started -> the run's own minutes; not started -> `teilPlacementStage(tp, section, provisional mean, () => true)` minutes and items label (objective: units; W/S: tasks).

### P1.5 Result cap

`recomputeResult` old path: after `computeResult`, `capPlacementAtC1(computed, { overallOverridden: !!existing?.overallOverride })` when `resolvedTeilPlacement(cfg)`.

### P1.6 Sub-questions for the old grader

`runGrading` old path: speaking (and writing) `task` = the prompt followed by each `content.steps[i].text` on its own line when steps exist; otherwise the same string as today.

### P1.7 End to end without a browser

`scripts/verify-exam-flow.ts --teil-placement`: invite through `createInvitation({ teilPlacement: freezeTeilPlacement() })`, a strong and a weak simulated student; assert sections in G, R, L, W, S order; grammar deadline 23 minutes; reading levels differ between the two; `computed.placement` present, `computed.teil` absent; no `level`, part id or set key in any candidate body. Run by the lead on a `_teil` copy.

Tests (fake db, exact values): grammar start plans A1 SB2 items then B1 SB2 items, deadline +23 min, navigable; reading after a grammar run with mean -0.3 / sd 0.6 plans B1 L1 then B2 L2, 27 min; with B2 L2 unstocked plans B1 L1 + C1 L1; writing at pooled -1.2: one A2 W1 task, taskLevels ["A2"], 10 min; speaking at 0.7: one B2 S2 task, 8 min (or the timers' minutes if longer); nothing servable -> SKIPPED BANK_EMPTY; served snapshots carry `teil.part` "L1" / "L2" and `candidateLabel` "Teil 1" / "Teil 2"; close of a placement reading run writes `teilPlacementPosterior(rows, { mean: -0.5, sd: 1.5 }).mean` (toBeCloseTo 6); an old placement run writes the old value and plans through `planDrawnSection` with `seenBy` as before; recompute with pooled 2.1 -> overall C1, sublevel "C1.2", `cappedAtC1`; with a teacher's overall C2 -> C2; `loadState` estimatedMinutes 108, grammar minutes 23, items "20", reading before start (grammar mean -0.3) 27 / "18"; a speaking job with 3 steps has each step text in `task`, one without steps is byte-identical.

**Verify P1:** tsc, eslint, the three new test files, `exam-flow.course.test.ts`, `exam-flow.teil.test.ts`, `exam-results.*.test.ts`, full `pnpm test`.

---

## P2 Simulation and gate

Consumes F1, F2. Produces the evidence and the gate.

```ts
export type SimulatedUnit = { guess: number; weight: number };
export function simulatedPartUnits(part: TeilFrozenPart): SimulatedUnit[]; // MC3 1/3; TF 1/2; TFN 1/3; MATCH 1/(units + 2); SENTENCE_GAP 1/(units + 1); CLOZE_MC3 1/3 and CLOZE_MC4 1/4 with weight 1/4 per gap; WORDBANK 1/(units + 4), weight 1/4 per gap; others weight 1
export type TeilPlacementSimOptions = { runs: number; seed: number; partEffectSd: number; trueLevels?: readonly ResultLevel[]; behaviour?: "GUESS" | "BLANK" };
export function simulateTeilPlacement(o: TeilPlacementSimOptions): FormAccuracy; // routes with teilPlacementStage (all stocked), answers p = c + (1 - c) sigma(theta - e - b), estimates per section with eap (prior B1, 1.5), pools, places resultLevelFromTheta capped at C1
export function teilPlacementGateFailures(today: FormAccuracy, teil: FormAccuracy): string[]; // A1-C1: exact >= 0.55; withinOne >= today - 0.01; over <= today + 0.01; mean exact over A1-C1 >= today's + 0.05
```
Tests: for each format a synthetic snapshot gives the same summed weight and per-unit guess through `teilPlacementObservation` as `simulatedPartUnits` (pins engine and simulation together); gate: `simulateTeilPlacement({ runs: 1000, seed: 2026, partEffectSd: 0.5 })` against `simulateFixedForm(placement, "PLACEMENT", templates.test.ts gate options with runs 1000)` -> `[]`; the same at seed 7 (timeout 30 s). If the gate fails, stop and report the table to the lead; do not tune the route.
`scripts/simulate-placement.ts --teil`: 4000 per level, seeds 2026 and 7, rows A0-C2, GUESS and BLANK; `docs/EXAM-ENGINE.md` section "Placement on Teil sets": the route, the time table (T5), the measured rows as the script prints them.

**Verify P2:** tsc, eslint, new test, `templates.test.ts`, full `pnpm test`.

---

## P3 Invite, wizard, CRM

Consumes F1 (`teilPlacementRoute`, `teilPlacementStock`, `teilPlacementMinutes`, `freezeTeilPlacement`, `teilPlacementSnapshot`), F3 template; `teilStockCounts` (exists).

- `invite.ts`: `InviteInput.teilPlacement?: ResolvedTeilPlacement`; snapshot = `teilPlacementSnapshot(blueprint.config, tp)`; claimedLevel null; refused with both `teil` and `teilPlacement`; audit meta `{ teilPlacement: { version: 1 } }`.
- Action (`students/new/actions.ts`): `InviteStudentsInput.placementPreferOld?: boolean | null`; template key "placement" -> `teilPlacementRoute({ counts: await teilStockCounts(org), preferOld })` (the server counts again, never trusts the wizard); TEIL -> `ensureTemplateBlueprint(teilPlacementTemplate())` and `createInvitation({ ..., teilPlacement: freezeTeilPlacement() })` for every row; OLD -> today's path unchanged.
- Wizard (`page.tsx` passes `teilPlacementStock(counts)` and `teilPlacementMinutes()`): the placement card's summary line "Teil setleriyle, 76-108 dk (seviyeye göre)" or "Önceki yerleştirme sınavı, 77 dk; Teil için eksik: B2 Lesen 2, A2 Hören 2"; while TEIL is possible a "previous placement test" switch. Strings in `teil-invite.*.json`.
- CRM (`exam-integration.ts`): `mode === "placement"` -> the same route with `preferOld: false`; TEIL -> Teil placement template and `teilPlacement`; result fields unchanged. `docs/INTEGRATION.md`: placement runs on Teil sets once stocked, same fields, top level C1.
Tests (fake db, extend `actions.test.ts` and `exam-integration.test.ts`): all 25 parts stocked -> createInvitation with `teilPlacement` and section durations 23/30/22/25/10; B2 L2 missing -> old placement blueprint; preferOld -> old; CRM placement stocked -> `teil-placement` blueprint; CRM verification and every old path byte-identical; `teil-placement` key invited directly -> EXAM.

**Verify P3:** tsc, eslint, action and integration tests, full `pnpm test`.

---

## P4 Candidate label and teacher display

Consumes F3 (`candidateLabel`, `cappedAtC1`).

- `safe.ts`: part label = `snapshot.teil.candidateLabel ?? teilPartLabelOf(part)`. Test: a placement snapshot gives `part.label` "Teil 2" and the set's instruction; a Teil verification snapshot is unchanged ("Lesen 2"); walking the candidate body of a placement item finds no CEFR level string, part id or set key.
- `placement-parts.ts`: `placementPartRows(responses): Array<{ section: Section; level: TeilLevel; part: string; label: string; right: number; units: number }>` from `itemSnapshot.teil` and the answer tally. Test: two responses of B1 L1 (one 8-row matching item, score 0.75) -> { READING, B1, L1, "Lesen 1", 6, 8 }; responses without `teil` -> [].
- `objective-section.tsx`: a Teil-tagged card shows "B1 · Lesen 1" in its header. Result page (`students/[id]/page.tsx`, placement summary): one line per objective section from `placementPartRows` ("Lesen: A2 Lesen 2 6/8, B1 Lesen 1 3/8"); when `computed.placement.cappedAtC1`, the note "Teil yerleştirmesi C1'e kadar ölçer". Strings in `teil-panel.*.json`. Static render tests for both.
- `docs/TEIL-SETS.md`: "drawn by Teil exams and the Teil placement; never by the old engines" (after step 5 merges).

**Verify P4:** tsc, eslint, render and model tests, `safe.teil.test.ts`, full `pnpm test`.

---

## Merge and integration (lead)

F first; P1-P4 in any order (disjoint files). Then tsc, eslint, full `pnpm test`; on a `kademe_teil` copy: `pnpm teil:import`, `pnpm bank:tts` for the placement's Hören parts, `pnpm verify:exam --teil-placement`, `pnpm tsx scripts/simulate-placement.ts --teil`.

## Chrome check for the lead

Review server on 3150 against the `kademe_teil` copy, fake camera and microphone, Claude in Chrome only. If some of the 25 parts have no set yet, step 1 shows the old route first; import or write the missing sets, then go on.

1. `/exam/students/new` -> Yerleştirme sınavı: the line names Teil sets and 76-108 minutes (or the empty parts); invite one student; turn on "previous placement test", invite a second (old placement).
2. First student: consent shows up to 108 minutes and five sections; Grammar intro 23 minutes, 20 questions; two word-bank texts, A1 then B1, headers "Teil 1", "Teil 2", no level, no "Sprachbausteine 2". Answer well.
3. Reading intro shows the routed minutes (for example 27) and the clock agrees; two parts at two levels, "Teil 1" / "Teil 2"; back, mark and review work. Listening: plays as the part says (1 at B1 H2). Writing: one task at the placed level with its own clock; speaking: one or two tasks, sub-questions advance where the set has them.
4. Teacher: the placement result page as today (skill levels, overall, sublevel, recommended class); the objective tab labels cards "B1 · Lesen 1"; the summary lists the parts per section; AI CEFR proposals for writing and speaking; confirm, finalize, release; the student's finished page shows the overall level only.
5. A third student answering everything right: C1, sublevel C1.2, the "measures up to C1" note.
6. The second student and any placement invited before the switch run and show exactly as before.
7. CRM (curl against the review server with its test key): a placement request returns the same fields as before; the invitation's snapshot has `teilPlacement`.

## Hooks left

- Step 5's bank coverage can mark the 25 placement parts and show their targets (3, and 5 for A1 SB2 and B1 SB2) from `TEIL_PLACEMENT_PARTS`.
- The quick screen could become "GRAMMAR stage only" of this route (A1 + B1 word banks, 23 minutes) if the owner wants it on Teil sets too.
