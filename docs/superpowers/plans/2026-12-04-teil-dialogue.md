# Dialogue speaking (spec step 6) Implementation Plan

> For agentic workers: REQUIRED SUB-SKILL: superpowers:subagent-driven-development (or superpowers:executing-plans). One agent builds FOUNDATION alone; P1 to P5 then run in parallel, each in its own git worktree from the foundation commit. Each package sees only its own section plus the header sections (Global constraints, Review focus, Decisions, Conflicts found, Package map). The content runs (writer and reviewer agents) start after P5 is merged; see "Content work".

**Goal:** The nine dialogue parts (A1 S3, A2 S3, B1 S3 S4, B2 S1 S3 S4, C1 S1 S4) are served in Teil exams: a scripted partner speaks pre-made TTS lines, the candidate records one answer per turn, the next line is chosen from the previous answer within a few seconds or falls back to the default, every candidate gets the same number of turns, and one S_DIALOGUE rubric proposal is made on the whole exchange for a teacher to confirm. New invitations include the dialogue parts that have stock; old snapshots keep their deferred flags.

**Architecture:** A dialogue is one SPEAKING_PROMPT item of a DIALOG set. What the candidate may know (partner name, turn count, seconds per turn) is `content.dialog`; the script (voice, lines, one optional alternative per turn with a phrase rule, audio keys) is a new server-only key kind `{ kind: "DIALOG" }`. Partner lines are voiced before any exam by `pnpm bank:tts` and a set is not servable until every line has audio. During the exam two candidate routes drive the turns: `dialog/turn` decides (once, stored) and serves the partner line of a turn; `dialog/close` closes a turn without a recording. Each turn's answer is its own audio-only media asset tagged with `media_assets.dialog_turn`; the server alone writes `answer.turns[k]` under a row lock. The branch decision transcribes the previous turn directly through the existing Scribe transcriber with an abort at the budget and matches deterministic phrase rules; anything else plays the default. Grading waits for every turn's transcript and sends the exchange (lines actually played plus answers) to the existing TEIL_RUBRIC path.

**Tech stack:** TypeScript, Next.js 16 (breaking changes: read the relevant guide in `node_modules/next/dist/docs/` before writing a route), Drizzle + Postgres, zod 4, vitest with the fake db (`src/server/create/test-fake-db.ts`), next-intl, Gemini TTS (`src/lib/tts.ts`), ElevenLabs Scribe (`src/lib/transcription.ts`).

**Spec:** `docs/superpowers/specs/2026-12-04-teil-exam-system-design.md` (ledger 2, 3, 7, 8, 11; "Exam" incl. the Dialogue paragraphs; "Scoring and result"; open point 5). Step 4 plan: `docs/superpowers/plans/2026-12-04-teil-exam-engine.md` ("DIALOG parts until step 6", "Hooks for steps 5 to 7"; merged). Owner JSON (read only): `~/Downloads/Campus_German_Academy_Pruefungssystem_A1_C1_v2 (1).json`: `item_types.DIALOG`, per part `input_spec` and `diagnostic_focus`, `scoring.rubric_weights_percent.S_DIALOGUE`, `implementation.audio_rules`.

## Global constraints

- Owner rulings are not reopened (ledger 8 and the lead's Dialogue paragraph): scripted TTS partner, fixed number of turns for every candidate, line per turn as pre-made audio then the recorded answer, next line chosen from the transcript of the answer, default on delay or failure, S_DIALOGUE rubric on the whole exchange, official sets supply only the task card, partner lines written by a model from the card, at most two branches per turn, follow-up tasks with fixed generic questions, a direct transcription call for the branch.
- Every step-4 global constraint stands (levels A1-C1, module order L SB H W S, 200-point rule, sittings, old snapshots finish unchanged, English code and commits, no em-dash (U+2014) anywhere, official content never in the repo, a fixture or a log line, only `*_teil` / `*_check` databases, nothing deployed).
- No transcript text, partner line text (except the audio-failure fallback, D7), branch rule, branch reason, audio storage key or provider key ever reaches a candidate body. Server logs name ids, turn, line kind, reason and milliseconds only, never a transcript or a line.
- Every model and provider call is recorded in `ai_runs` (success and failure), as the transcription pipeline already does.
- Done for every task: `npx tsc --noEmit` clean, `npx eslint src scripts` 0 errors, `pnpm vitest run <touched tests>` green. Each package ends with the full `pnpm test`.

## Review focus

1. Leaks: the turn and close responses, the candidate state and the DOM carry no line text (unless shown as text after two failed serves), no rule, reason, transcript or storage key. Tests walk the bodies for INTERNAL_FIELDS and for every line string of the fixture (P1.2, P3.1).
2. Equal turns and a bounded wait: every dialogue serves exactly its shape's number of turns whatever happens (failed upload, typed answer, empty turn, reload, second tab); a decision is made once per turn and never re-rolled; a decision never takes longer than the budget plus one database round trip (P1.1, P1.2).
3. Recordings on the right turn: complete, salvage and a late upload all land on `answer.turns[dialog_turn]`; an autosave or a concurrent route never drops a turn (row lock); a turn whose upload failed is never a zero (AI_FAILED for the teacher) (P1.3, P1.4, P2.2).
4. Engine switch: an old snapshot with deferred dialogue parts plans, times and scores exactly as before; a new invitation includes a stocked dialogue part and defers an unstocked one, so Sprechen stays offered at every level (F3, P1.5).
5. Grading once on the whole exchange: no proposal before every recorded turn has a transcript; the prompt shows the lines that actually played; quotes are taken only from the candidate's turns; a partner line that does not fit the answer is not held against the candidate; `intelligibility_fluency` stays teacher-only (P2).

## Decisions (one line why each)

- D1 One dialogue = one SPEAKING_PROMPT item: `content.dialog` holds what the candidate may know, `key: { kind: "DIALOG" }` holds the script. Why: item responses, gradings, transcripts and the review screens are reused, and `key` is stripped from every candidate body by construction (`INTERNAL_FIELDS`).
- D2 Branching = per turn a default line and at most one alternative with a phrase rule (`any` phrases, optional `none` phrases), matched by a pure deterministic function on the normalised transcript of the previous answer; no model call. Why: "at most two branches", no added latency or cost, testable offline, writers can check their routing.
- D3 The default line must fit after any reasonable answer; the alternative serves one clearly different answer. Turn 1 never branches; follow-up parts never branch. Why: the fallback (timeout, failure, unmatched) must never make the conversation incoherent.
- D4 The decision is made when the next turn is requested: direct Scribe call on the previous turn's asset, aborted at the budget (`DIALOG_BRANCH_BUDGET_MS`, default 4000 ms, env override 0-8000; 0 means never transcribe), then the rule. A transcript that arrives in time is written to `transcripts` (the batch job then skips it); anything else plays the default with a reason. Why: one place, idempotent, ruling's fallback; no call is paid twice.
- D5 One audio-only media asset per turn (`audio/webm`, the camera preview stays on screen), tagged `media_assets.dialog_turn`; one take per turn; `answer.turns` is written only by the server inside a transaction with `SELECT ... FOR UPDATE`. Why: a 40 s audio clip is about 1/10 of the video bytes, so upload-complete and the direct transcription fit the budget; identity is covered by proctoring frames; no lost updates.
- D6 Partner audio is made before any exam by a second pass of `pnpm bank:tts` (content addressed, single speaker, label = partner name) and written into the item's key (`audioKey`, `audioMs`); a DIALOG set is not servable until every line has audio. Why: the Hören path, reused; nothing is synthesised during an exam.
- D7 Each partner line plays once, automatically; the server serves a turn's line at most twice (a reload or a failed load); after two serves a request flagged `failedLoad` gets the line as text (logged `shownAsText`, shown to the teacher). Why: interaction includes listening; never trap a candidate. This replaces the JSON's "teacher session when the AI partner fails" (conflict 9).
- D8 A shape per dialogue part in code (`TEIL_DIALOG_SHAPES`: turns, preparation, seconds per turn, line words, branching, follow-up) binds every DIALOG set, whatever its source. Why: "every candidate gets the same number of turns"; the turns are always the school's own writing, even on an official card.
- D9 A dialogue on an official card keeps the card's source, provider and source reference, names the imported card set in `card.set` (and `card.partnerSet` for an A/B pair), and the import refuses it unless its prompt, instruction and pictures equal the card set's. Such files live outside the repo next to the card. Dialogues on a card the school writes are `source: "AI"` under `content/teil-sets/ai/<level>/`. Every DIALOG item is imported with `origin: "AI"`. Why: ledger 2 enforced mechanically, official text never in git, the model-written script stays visible.
- D10 Transitional: a dialogue part with no servable set is frozen as deferred at invite time (`DEFER_UNSTOCKED_DIALOG = true` in stock.ts) and named in the wizard; a stocked one is included. Why: after DIALOG leaves TEIL_FORMATS_NOT_BUILT the stock rule would make Sprechen unofferable at every level and D3 of step 4 would send the whole invitation to the old exam. The lead sets the flag to false when every level has dialogue stock.
- D11 Follow-up parts (B1 S4, B2 S4): three turns, no branches, generic questions about the candidate's own presentation in Teil 2 (written in P5); drawn only when the presentation part (S2) drew a set in that run, else reported missing. Why: ruling; a follow-up without a presentation makes no sense.
- D12 Clock: the template minutes stand (S module A1 13, A2 16, B1 21, B2 24, C1 32; all five modules 105, 138, 196, 221, 263 as in the spec); the speaking clock stays at least the drawn tasks' own time (`teilSpeakingMinutes`), a dialogue counting preparation + sum of turn seconds + sum of partner audio + 8 s per turn for saving and the decision. Why: every shape fits its part's minutes; a long line never cuts a turn.
- D13 Grading: one grading row per dialogue; ready when every turn with a recording has a transcript (typed turns are ready); the job carries the exchange; `transcript` (and so word count, metrics and quote checks) is the candidate's turns only. Why: ruling "whole exchange"; partner words are not the candidate's evidence.
- D14 The candidate is told on the dialogue's preparation screen, in their language, that the official exam has a person here and this exam uses a recorded voice that follows a fixed conversation, that each sentence plays once, and that recording starts after it. The part list of the section intro labels the part "Gespräch". Why: the candidate must not expect the voice to understand them freely.
- D15 A2 S3 has 5 turns (JSON "4-5 tur"). Why: a fixed number is required; 7 minutes hold 5 turns, and the task needs two constraints and an agreement.
- D16 A turn can be ended from 3 s on ("Antwort beenden"); the dialogue itself cannot be skipped; the task's "Weiter" appears after the last turn is closed. A turn closed without anything counts as silent in the exchange; a dialogue with no answer at all gets the rule zeros. Why: equal opportunity, no accidental double tap, the rule-zero path already exists.
- D17 Rules are matched on `normalizeDialogText`: lower case, ä->ae, ö->oe, ü->ue, ß->ss, every non-letter/digit to one space, padded with spaces; a phrase matches as whole words; a phrase ending in `*` matches a word prefix. Why: Scribe and typed text normalise the same; no regex in content files.

Shapes (D8; seconds; line words = words per partner line):

| Part | Turns | Prep | Per turn | Branching | Line words | Follow-up of | Template min |
|---|---|---|---|---|---|---|---|
| A1 S3 | 4 | 30 | 25 | yes | 3-18 | - | 6 |
| A2 S3 | 5 | 60 | 30 | yes | 4-25 | - | 7 |
| B1 S3 | 5 | 60 | 40 | yes | 5-35 | - | 7 |
| B1 S4 | 3 | 15 | 40 | no | 5-40 | S2 | 4 |
| B2 S1 | 3 | 45 | 40 | yes | 6-40 | - | 4 |
| B2 S3 | 5 | 90 | 50 | yes | 8-45 | - | 8 |
| B2 S4 | 3 | 15 | 45 | no | 6-40 | S2 | 4 |
| C1 S1 | 3 | 45 | 40 | yes | 8-50 | - | 4 |
| C1 S4 | 5 | 90 | 60 | yes | 8-55 | - | 9 |

Fit check with average line lengths (TTS about 2.5 words/s): A1 S3 30+100+4x7+4x8 = 190 s of 360; C1 S4 90+300+5x15+5x8 = 505 s of 540; B2 S1 and C1 S1 come closest (about 225 s of 240). Longer lines extend the clock (D12), never cut it.

## Conflicts found

1. The JSON holds no scenario structure: no turns, lines or branches anywhere. It has `item_types.DIALOG` ("Standartlaştırılmış karşılıklı konuşma"), per-part `input_spec` (turn counts), the S_DIALOGUE weights and `implementation.audio_rules` ("sözlü dialog aynı sabit senaryo dallarıyla eşit iletişim fırsatı; AI partner hata verirse öğretmen oturumu"). "The JSON's fixed scenario branches" is a principle; the shape is decided here (D2, D8).
2. A2 S3 `input_spec` says 4-5 turns; a fixed number is required (D15: 5).
3. Removing DIALOG from `TEIL_FORMATS_NOT_BUILT` makes every dialogue part a stock requirement: Sprechen would be offered nowhere until 27 sets are voiced, and `teilRoute` would route any invitation choosing Sprechen to the old exam. Resolved by D10 (transitional, one flag).
4. B1 S4 "2 takip sorusu, 1 geri bildirim": in Goethe B1 Sprechen 3 the candidate gives feedback on a partner's presentation; a scripted partner has none. Resolved: the third turn is the partner's generic feedback with a mild challenge that the candidate answers (P5.5).
5. B2 S4's primary source is telc C1 Sprechen 1b (summarising the partner's talk, "uyarlama"); here the candidate summarises their own talk. Generic questions only (ruling).
6. In template order the follow-up parts come after S3 (B1 S1 S2 S3 S4, B2 S1 S2 S3 S4), not right after the presentation; the questions name "Ihre Präsentation aus Teil 2". A missing S2 makes S4 meaningless (D11).
7. Official sets supply the card, the model writes the turns: a card-based dialogue mixes official text (ledger 2) and model text (ledger 7, live at once). The after-the-fact review list of step 5 is not built (no review columns on `teil_sets`); when it is, it must list every DIALOG set whatever its source (the format is the marker; D9 also stamps `origin: "AI"` on the item).
8. Official dialogue cards on disk (import log of 2026-12-04, not re-read here): 6 Goethe "Fit in Deutsch 2" Sprechen 3 cards (A2 S3) and 4 TestDaF Mündlicher Ausdruck 1 tasks (C1 S1), all unserved AUDIO sets. The intake rules kept other two-person tasks out ("it is DIALOG"), so the other seven parts have no transcribed card. TestDaF MA1 is a one-turn situational task; C1 S1 wants three turns; its primary source is ÖSD C1 Sprechen 1. NOT VERIFIED: what the remaining sources hold (kademe-kaynaklar was not read for this plan).
9. JSON `audio_rules`: "a teacher session when the AI partner fails". The partner is pre-made audio; a line that cannot be played is shown as text after two serves (D7). The teacher sees it per turn.
10. Speaking answers are recorded as video (`MediaItems.tsx` `pickRecorderMime("video")`, 600 kbit/s). Under R2's 5 MiB minimum part a 40 s video (about 3 MB) would upload only at "stop", and Scribe would then fetch it: too slow for the budget (my inference from `minPartBytes` and the bitrate, not measured). Dialogue turns record audio only (D5). NOT VERIFIED: Scribe latency on a 25-60 s audio clip; the panel shows the decision time per turn so the lead measures it in the Chrome check. If most turns time out, the conversation stays coherent (D3) but rarely branches.
11. `sanitizeAnswer` (exam-flow.ts) copies only `mediaAssetId` from the stored answer, and the autosave writes from a read taken earlier: it would drop or overwrite `answer.turns`. The existing `mediaAssetId` copy has the same window in theory. Dialogue answers are server-written under a row lock and the autosave ignores dialogue items (P1.4).
12. `close-expired.ts` salvage attaches a salvaged recording to `answer.mediaAssetId`; `exam-results.ts` `gradingInputReady`, `spokenAnswer`, `openEmptyTeilGrading`, `failGradingsWithoutTranscript`, `panel.ts`, `detail-model.ts` and `hasAnswer` all read `answer.mediaAssetId` only. Each becomes dialogue-aware through `answerMediaIds` (F2) in its package.
13. `isServableSet` checks audio only on stimuli with speakers; partner lines are not stimuli (D1). F6 adds the DIALOG key check.
14. The import stamps `origin: "TEACHER"` on non-AI sources; a card-based dialogue's script is model-written (D9, P5.1).
15. Step-4 tests pin the deferred parts ("exactly the DIALOG parts") and the totals 99/131/185/205/250; they change in F to: nothing deferred by format, totals 105/138/196/221/263, and D10 deferral by stock.
16. The wizard says "Dialogue parts come later" (`teil-invite.*.json` `deferred`); after this step a deferred dialogue part means "no task written yet" (F3 changes the three strings).
17. NOT VERIFIED: that `ELEVENLABS_API_KEY` is set on the review server and on production. Without it every decision is `STT_FAILED` and the default plays (correct, but no branching).

## Package map

| Package | Owns (creates or modifies; nobody else touches these) | Needs |
|---|---|---|
| F Foundation | `src/lib/exam/types.ts`, new `src/lib/exam/dialog-answer.ts` (+test), new `src/lib/exam/teil/dialog.ts` (+test), `src/lib/exam/teil/{format,config,stock,draw,check,set-file,set-file.examples}.ts` and their tests, `src/lib/exam/validate.ts`, `src/lib/exam/item-scoring.ts`, `src/server/teil-sets.ts` (+test), `src/db/schema/{assessment,enums}.ts`, `drizzle/migrations/<next>_teil_dialog.sql` + meta, `src/app/(manager)/exam/students/new/actions.ts` (the `freezeTeil` call only), `src/lib/exam/integration.ts` (the `freezeTeil` call only), `src/i18n/messages/teil-invite.{tr,en,de}.json` (`deferred` only), `docs/TEIL-SETS.md` | step 4 merged (it is) |
| P1 Turns and recordings (server) | new `src/server/dialog-turn.ts` (+test), new `src/app/api/c/[token]/exam/dialog/turn/route.ts`, new `src/app/api/c/[token]/exam/dialog/close/route.ts` (+route tests), `src/app/api/c/[token]/exam/media/init/route.ts` (+test), `src/lib/candidate-media.ts`, `src/solutions/language-exam/module.ts`, `src/lib/close-expired.ts`, `src/lib/exam-flow.ts`, `src/lib/transcription.ts` (+test), `src/server/simulate.ts`, `scripts/verify-exam-flow.ts`, new `src/lib/exam-flow.dialog.test.ts` | F |
| P2 Grading | `src/lib/exam-results.ts`, `src/lib/exam/teil/rubric-grading.ts` (+test), new `src/lib/exam-results.dialog.test.ts` | F |
| P3 Candidate screen | `src/lib/exam/safe.ts` (+test), `src/components/candidate/exam/MediaItems.tsx`, new `src/components/candidate/exam/{DialogTask.tsx,dialog-flow.ts,dialog-flow.test.ts}`, `src/components/candidate/exam/{answer-progress.ts,ItemView.tsx,teil-screens.ts,SectionIntro.tsx}` (+tests), `src/i18n/messages/candidate-teil-exam.{tr,en,de,es,ar}.json` | F (types, request/response shapes) |
| P4 Teacher result and report | `src/server/panel.ts`, `src/components/panel/teil/{teil-result-page,task-block}.tsx`, new `src/components/panel/teil/{dialog-view.ts,dialog-view.test.ts,dialog-exchange.tsx}`, `src/components/panel/report/detail-model.ts` (+test), `src/app/(manager)/exam/students/[id]/report/page.tsx`, `src/i18n/messages/teil-panel.{tr,en,de}.json` | F |
| P5 Intake, audio, review tooling, follow-up sets, writer rules | `src/server/teil-import.ts` (+test), `src/server/bank-import.ts` (dialogue functions only), `scripts/bank-tts.ts`, `scripts/teil-report.ts`, new `src/lib/exam/teil/dialog-review.ts` (+test), new `scripts/teil-dialog-blind.ts`, new `scripts/teil-dialog-check.ts`, `package.json` (two script lines), new `content/teil-sets/ai/DIALOG-WRITING-RULES.md`, new `content/teil-sets/ai/b1/s4-dialog-rueckfragen-{1,2,3}.set.json`, new `content/teil-sets/ai/b2/s4-dialog-rueckfragen-{1,2,3}.set.json`, new test `src/lib/exam/teil/dialog-content.test.ts` | F. Never touches `content/teil-sets/ai/topics.tsv` (another session is editing it) |

Points that must be dialogue-aware (each owner): `hasAnswer`, `scoreItem` (F); `sanitizeAnswer`, `planTeilSection` timers, media init, `onMediaComplete`, salvage (P1); `teilAnswerText`, `gradingInputReady`, `openEmptyTeilGrading`, `failGradingsWithoutTranscript`, `gradeAfterTranscript`, `runTeilGrading` (P2); `toCandidateItem`, answer progress, filled check (P3); `panel.ts` media load, task block, report transcripts (P4); import, TTS, report (P5); `isServableSet`, stock, freeze, draw (F).

---

## FOUNDATION (one agent, merged before P1-P5 start)

### F1 Types: `src/lib/exam/types.ts`

```ts
/** Voices of `src/lib/tts.ts` VOICES (A Kore, B Charon, C Puck, D Leda). */
export type DialogVoice = "A" | "B" | "C" | "D";
/** A phrase rule on the previous answer: some `any` phrase occurs, no `none` phrase occurs (dialog.ts D17). */
export type DialogRule = { any: string[]; none?: string[] };
/** A partner line. `audioKey`/`audioMs` are written by `pnpm bank:tts`, never by a set file. */
export type DialogLine = { say: string; audioKey?: string; audioMs?: number };
export type DialogTurnKey = { line: DialogLine; alt?: { line: DialogLine; when: DialogRule } };

// ItemContent, kind "SPEAKING", new optional field (what the candidate may know):
//   dialog?: { partner: string; turns: Array<{ answerSeconds: number }> };
// ItemKey, new member (server only):
//   | { kind: "DIALOG"; voice: DialogVoice; turns: DialogTurnKey[] }
export type DialogKey = Extract<ItemKey, { kind: "DIALOG" }>;

export type DialogBranchReason = "NO_ALT" | "MATCH" | "NO_MATCH" | "NO_ANSWER" | "TIMEOUT" | "STT_FAILED";
/** Server only: which line the partner said before this turn's answer, why, and how often it was served. */
export type DialogPartnerTurn = { line: "DEFAULT" | "ALT"; reason: DialogBranchReason; from: "TRANSCRIPT" | "TYPED" | null; ms: number; at: string; serves: number; shownAsText?: boolean };
export type DialogTurnAnswer = { partner?: DialogPartnerTurn; mediaAssetId?: string; text?: string; closedEmpty?: boolean };
// ItemAnswer, new optional field (written by the server only):
//   turns?: DialogTurnAnswer[];
```

### F2 Pure dialogue logic

`src/lib/exam/teil/dialog.ts` (+test):

```ts
export type DialogShape = { turns: number; thinkSeconds: number; answerSeconds: number; branching: boolean; lineWords: { min: number; max: number }; followUpOf: string | null };
export const TEIL_DIALOG_SHAPES: Readonly<Record<string, DialogShape>>; // keys "A1:S3" ... exactly the table above
export function dialogShape(level: string, part: string): DialogShape | null;
export function isDialogPart(part: Pick<TeilPart, "components">): boolean; // every component DIALOG
export const DIALOG_TURN_OVERHEAD_SECONDS = 8;
export const DIALOG_EARLIEST_STOP_MS = 3000;
export function normalizeDialogText(text: string): string;
export function dialogRuleMatches(rule: DialogRule, text: string): boolean;
export function chooseDialogLine(turn: DialogTurnKey, previousAnswer: string | null): "DEFAULT" | "ALT"; // no alt or null answer -> DEFAULT
export function dialogLine(key: DialogKey, turn: number, choice: "DEFAULT" | "ALT"): DialogLine; // ALT without alt -> the default line
export function dialogExtraSeconds(key: DialogKey): number; // ceil(sum of default-line audioMs / 1000, alt counted when longer) + turns x overhead
export type DialogExchangeTurn = { partner: string; line: "DEFAULT" | "ALT" | null; answer: string; typed: boolean; empty: boolean; mediaAssetId: string | null; durationMs: number };
export function dialogExchange(key: DialogKey, answer: ItemAnswer | null, spoken: (mediaAssetId: string) => { text: string; durationMs: number } | null): { turns: DialogExchangeTurn[]; complete: boolean };
// complete = every turn with a recording has `spoken(...)`; a turn never served has line null and partner "".
```

`src/lib/exam/dialog-answer.ts` (+test), shared by server and client:

```ts
export function answerMediaIds(answer: ItemAnswer | null | undefined): string[]; // mediaAssetId plus every turn's, deduplicated
export function dialogTurnClosed(t: DialogTurnAnswer | undefined): boolean; // recording, non-empty text or closedEmpty
export function nextOpenTurn(answer: ItemAnswer | null | undefined, turns: number): number | null;
export function hasDialogAnswer(answer: ItemAnswer | null | undefined): boolean; // a turn with a recording or non-empty text
export function withTurnPartner(answer: ItemAnswer, turn: number, partner: DialogPartnerTurn): ItemAnswer; // an existing decision wins; only `serves`/`shownAsText` move
export function withTurnRecording(answer: ItemAnswer, turn: number, mediaAssetId: string): ItemAnswer; // clears closedEmpty
export function withTurnClosed(answer: ItemAnswer, turn: number, text: string | null): ItemAnswer; // unchanged when a recording is attached
export const DIALOG_TURN_PATH = "/exam/dialog/turn";
export const DIALOG_CLOSE_PATH = "/exam/dialog/close";
export type DialogTurnRequest = { sectionPosition: number; sequence: number; turn: number; failedLoad?: boolean };
export type DialogCloseRequest = { sectionPosition: number; sequence: number; turn: number; text?: string };
export type DialogTurnResponse = { turn: number; turns: number; answerSeconds: number; src: string | null; text: string | null; servesLeft: number };
export const DIALOG_ERROR_CODES = ["NOT_A_DIALOG", "TURN_OUT_OF_RANGE", "TURN_NOT_READY", "TURN_NOT_SERVED", "TURN_HAS_RECORDING", "NO_AUDIO", "NOT_AUDIO"] as const;
```

Tests: shapes equal the table and every DIALOG template part has one (and no other part); `normalizeDialogText("Nein, Mittwoch geht's ÜBERHAUPT nicht!")` = " nein mittwoch geht s ueberhaupt nicht "; "keine zeit" matches "Ich habe leider keine Zeit", not "keinen Zeitplan"; "teuer*" matches "teuere" and "teuer", not "teurer"; a `none` phrase vetoes; `chooseDialogLine` null answer -> DEFAULT; `dialogExtraSeconds` with and without audio; `dialogExchange` incomplete while a recorded turn lacks a transcript, typed turns complete, unserved turns; `withTurnPartner` keeps the first decision under a second call; `withTurnClosed` refuses over a recording; `nextOpenTurn` after mixed closures.

### F3 Format, freeze, stock, draw

- `format.ts`: `TEIL_FORMATS_NOT_BUILT: readonly TeilFormat[] = []`; `teilFormatOf`: SPEAKING_PROMPT with `content.dialog` -> "DIALOG", else "AUDIO".
- `config.ts`: `freezeTeil(purpose: TeilPurpose, level: TeilLevel, modules: readonly TeilSkill[], opts?: { defer?: readonly string[] }): ResolvedTeilConfig` (a part is frozen deferred when `isDeferredPart(p)` or its id is in `defer`); `teilSpeakingMinutes(templateMinutes: number, tasks: ReadonlyArray<{ thinkSeconds: number; answerSeconds: number; extraSeconds?: number }>): number` (extraSeconds replace the flat 60 s per task when given).
- `stock.ts`: `export const DEFER_UNSTOCKED_DIALOG = true;` `teilLevelStock`: a dialogue part with a component no servable set fills is listed in `deferredParts` (not `emptyParts`) while the flag is true; `export function teilDeferredParts(stock: readonly TeilModuleStock[]): string[]`.
- `actions.ts` and `integration.ts`: `freezeTeil(purpose, level, route.modules, { defer: teilDeferredParts(stockOfThatLevel) })`. `teil-invite.*.json` `deferred`: tr "Henüz görevi olmayan diyalog bölümleri bu sınavda yok: {parts}.", en "Dialogue parts without tasks yet are not in this exam: {parts}.", de "Dialogteile ohne Aufgaben sind nicht Teil dieser Prüfung: {parts}."
- `draw.ts`: a part whose `dialogShape(level, id)?.followUpOf` drew `setId: null` in the same call draws `setId: null` too.

Tests (update the step-4 pins, conflict 15): nothing is deferred by format; module minutes S A1 13, A2 16, B1 21, B2 24, C1 32, totals 105/138/196/221/263; `freezeTeil(..., { defer: ["S3"] })` marks only S3; stock: A2 with S1 S2 stocked and S3 empty -> S offered, deferredParts ["S3"]; with S3 stocked -> deferredParts []; with the flag false -> S not offered, emptyParts ["S3"]; draw: B1 S4 without S2 -> null, with S2 -> drawn; `teilSpeakingMinutes(16, [{120,150,extra 90}])` as computed.

### F4 Item rules: `validate.ts`, `item-scoring.ts`

- ITEM_SHAPES: SPEAKING_PROMPT pairs with key NONE, or DIALOG when `content.dialog` is set.
- New codes: `DIALOG_TURNS_COUNT` (2-6), `DIALOG_TURN_TIME` (whole 10-120 s each), `DIALOG_TURNS_SUM` (sum = `answerSeconds`), `DIALOG_KEY` (content.dialog without a DIALOG key or the reverse, or turn counts differ), `DIALOG_PARTNER` (name 1-40 chars), `DIALOG_LINE` (each `say` 3-400 chars), `DIALOG_RULE` (an alt on turn 1; an alt whose `any` is empty or holds a phrase under 2 characters after normalising), `DIALOG_WITH_STEPS` (dialog and steps together). `maxTakes` must be 1 for a dialogue (`DIALOG_TAKES`). Problem texts in `problemText`.
- `scoreItem`: `case "DIALOG": return null`. `hasAnswer` SPEAKING: `mediaAssetId` or text or `hasDialogAnswer`.

Tests: one failing case per code; the F5 example passes; a monologue with steps unchanged.

### F5 Set file and template check

- `set-file.ts`: `TeilSetFile.card?: { set: string; partnerSet?: string }`; key kinds include "DIALOG"; refinements: `card` only with format DIALOG; a key line in a file with `audioKey` or `audioMs` is refused ("audio is made by bank:tts"); `toCheckable` passes `card: !!file.card`.
- `check.ts`: `CheckableSet.card?: boolean`; new codes `DIALOG_ITEMS` (a DIALOG set holds exactly one item), `DIALOG_SHAPE` (turns, every turn's seconds, preparation or maxTakes differ from the shape), `DIALOG_BRANCH` (an alt on turn 1 or in a non-branching part), `DIALOG_LINE_WORDS` (a line outside the shape's words), `DIALOG_CARD` (an OFFICIAL or PUBLISHER DIALOG set without `card`, or an AI/SCHOOL set with one). These run for every source, before the "official keeps its counts" return.
- `set-file.examples.ts`: an invented A2 S3 DIALOG set, `source: "AI"`, partner "Jonas" voice C, 5 turns of 30 s, preparation 60, alternatives on turns 2 and 4, contentPoints and studentPoints, `blind.agreed`.

Tests: the example parses, checks clean, imports through `itemRows` with the key unchanged; each new code fails on one mutation; a DIALOG set at B2 S4 with an alt -> DIALOG_BRANCH; an OFFICIAL DIALOG set without card -> DIALOG_CARD; `teilFormatOf` of the example item "DIALOG".

### F6 Servable sets: `src/server/teil-sets.ts`

`isServableSet(set, items: ReadonlyArray<{ status: string; key?: ItemKey | null }>, stimuli)`: also false when a DIALOG key has any default or alternative line without `audioKey`. `servableSets` selects `items.answerKey`. Tests: unvoiced dialogue refused, voiced accepted, alt unvoiced refused.

### F7 Schema and migration (next free number; 0035 at the time of writing)

`media_assets.dialog_turn smallint` (nullable; comment "the dialogue turn this recording answers"); `ai_purpose` value `DIALOG_BRANCH` (comment: "a dialogue turn's answer transcribed during the exam to choose the partner's next line"). Additive only; `pnpm db:generate`, enum value handled like migration 0029; applied on a scratch `*_check` copy; a second `db:generate` shows no change.

### F8 Doc: `docs/TEIL-SETS.md`

New section "DIALOG (two-way speaking with a scripted partner)": the item (content.dialog, key DIALOG), the shapes table, rules (D17 normalisation, whole words, `*`), "the default line must fit after any answer", `card` for official cards (the card set first, then the dialogue next to it, outside the repo), audio by `pnpm bank:tts`, the whole example. The format line no longer says DIALOG is refused; "Sub-questions" keeps "Dialogue turns are never written as steps".

**Verify F:** `tsc`, `eslint`, full `pnpm test`, migration on a scratch copy. Commit on `platform/solutions`; P1-P5 branch from it.

---

## P1 Turns and recordings (server)

Consumes: F1 types, F2 `dialog.ts` and `dialog-answer.ts`, F7 column and purpose. Produces: the two dialogue routes, turn recordings, the stored decisions, dialogue-aware autosave, salvage and clock, the end-to-end script.

### P1.1 Decision and serve: `src/server/dialog-turn.ts` (+test)

```ts
export const DIALOG_LINE_SERVES = 2;
export function dialogBranchBudgetMs(env?: Record<string, string | undefined>): number; // DIALOG_BRANCH_BUDGET_MS, default 4000, clamped 0..8000
export type BranchDecision = { line: "DEFAULT" | "ALT"; reason: DialogBranchReason; from: "TRANSCRIPT" | "TYPED" | null; ms: number };
export async function decideDialogBranch(input: { orgId: string; turn: DialogTurnKey; previous: DialogTurnAnswer | undefined; transcriber: Transcriber; budgetMs: number; now?: () => number }): Promise<BranchDecision>;
export type ServeTurnResult = ({ ok: true } & DialogTurnResponse) | { ok: false; code: (typeof DIALOG_ERROR_CODES)[number] };
export async function serveDialogTurn(ctx: ExamCandidateContext, run: typeof sectionRuns.$inferSelect, response: typeof itemResponses.$inferSelect, turn: number, opts?: { failedLoad?: boolean; transcriber?: Transcriber; now?: () => number }): Promise<ServeTurnResult>;
export async function closeDialogTurn(ctx: ExamCandidateContext, run: typeof sectionRuns.$inferSelect, response: typeof itemResponses.$inferSelect, turn: number, text: string | null): Promise<{ ok: true } | { ok: false; code: (typeof DIALOG_ERROR_CODES)[number] }>;
export async function attachDialogRecording(asset: { id: string; itemResponseId: string | null; dialogTurn: number | null }): Promise<boolean>;
export async function updateDialogAnswer(responseId: string, change: (a: ItemAnswer) => ItemAnswer, x?: Executor): Promise<ItemAnswer | null>; // transaction, SELECT ... FOR UPDATE, writes only when changed
```

`decideDialogBranch`: no alt -> NO_ALT (no call). Previous typed -> rule on the text, from TYPED. Previous closedEmpty, or no recording, or the asset under 1 s -> NO_ANSWER. Budget 0 -> TIMEOUT without a call. Otherwise `transcriber.transcribe({ storageKey, mime, languageHint: "de", signal })` with an AbortController at the budget measured from the call's start: in time and with words -> MATCH/NO_MATCH from TRANSCRIPT, the transcript row inserted (`onConflictDoNothing`) and an `ai_runs` row (purpose DIALOG_BRANCH, model, inputRef storage key, outputRef transcript id, cost); empty transcript -> NO_ANSWER (row still written: "no speech" is a fact); abort -> TIMEOUT, error -> STT_FAILED, transcriber unavailable -> STT_FAILED, each with an `ai_runs` error row ("timeout after N ms" or the message). `ms` = elapsed. One log line `[dialog] response=<id> turn=<k> line=<DEFAULT|ALT> reason=<r> ms=<n>`.

`serveDialogTurn`: key not DIALOG -> NOT_A_DIALOG; turn outside the shape -> TURN_OUT_OF_RANGE; an earlier turn not closed -> TURN_NOT_READY. With no stored decision: decide without holding a lock, then `updateDialogAnswer(withTurnPartner(...))` (first writer wins; a concurrent request returns the stored one). Serves: below DIALOG_LINE_SERVES -> `serves + 1`, `src` = signed URL (120 s) of the chosen line's `audioKey` (none -> NO_AUDIO); at the limit with `failedLoad` -> `text` = the line, `shownAsText: true`; at the limit otherwise -> src and text null. `answerSeconds` from `content.dialog.turns[turn]`.

`closeDialogTurn`: turn not served -> TURN_NOT_SERVED; a recording attached -> TURN_HAS_RECORDING; else `withTurnClosed(text trimmed to 2000 or null)`. Idempotent.

Tests (fake db, fake transcriber, fake clock): MATCH plays ALT and writes one transcript and one ai_run; slow transcriber (resolves after the budget) -> TIMEOUT, DEFAULT, no transcript row, abort signal fired; throwing -> STT_FAILED; unavailable -> STT_FAILED; budget 0 -> no call; typed previous -> TYPED, no call; empty transcript -> NO_ANSWER; a second request returns the stored decision with no second call; two concurrent first requests -> one stored decision; turn 2 before turn 1 closed -> TURN_NOT_READY; third serve with failedLoad -> text and shownAsText; third serve without -> nulls; the response body holds none of the line strings (except the text case), no reason, no `audioKey`.

### P1.2 Routes

`src/app/api/c/[token]/exam/dialog/turn/route.ts` (POST `DialogTurnRequest`) and `.../dialog/close/route.ts` (POST `DialogCloseRequest`), shaped like `listening-audio/route.ts`: `withExamCandidate`, `checkWrite(ctx, sectionPosition, sequence)`, conflict with the code, `candidateJson(...)`. Route tests: wrong item -> ITEM_MISMATCH; a finished section refused; body walk finds no INTERNAL_FIELDS and no line string.

### P1.3 Turn recordings: media init, assets, completion, salvage

- `media/init/route.ts`: a dialogue item requires `turn` (number) with its partner served and the turn not closed, else TURN_NOT_SERVED / TURN_OUT_OF_RANGE / TURN_HAS_RECORDING; mime must be `audio/*` (else NOT_AUDIO, default `audio/webm`); one take per turn (`takeCount(responseId, turn) >= 1` -> TAKES_EXHAUSTED; a FAILED take does not count). Non-dialogue items unchanged.
- `candidate-media.ts`: `createMediaAsset(ctx, run, response, mime, opts?: { dialogTurn?: number })` writes `dialog_turn`; `takeCount(itemResponseId: string, dialogTurn?: number)`.
- `module.ts` `onMediaComplete`: `asset.dialogTurn !== null` -> `attachDialogRecording(asset)` then `reopenGradingForMedia`; else today's code.
- `close-expired.ts` salvage: same routing for a dialogue asset (attach to its turn unless that turn already has a recording).

Tests: init refuses a second take on the same turn, accepts the next turn; complete attaches to `turns[2]` and leaves `mediaAssetId` empty; salvage after the section closed attaches to its turn and reopens the grading; a monologue still attaches to `mediaAssetId`.

### P1.4 Autosave and clock: `src/lib/exam-flow.ts`

- `sanitizeAnswer` keeps `previous.turns` as they are; for a dialogue item the client's `text`, `usedTextAlternative` and `turns` are ignored (all dialogue writes go through P1.1). `saveDraft` writes nothing for a dialogue item.
- `planTeilSection`: selects `items.answerKey` with the content; a dialogue task's timer is `{ thinkSeconds, answerSeconds, extraSeconds: dialogExtraSeconds(key) }`.

Tests (`exam-flow.dialog.test.ts`): an autosave racing a completion keeps the turn; an old snapshot with deferred S3 plans S1, S2 only and its clock is the old one; a new A2 snapshot plans S1, S2, S3 with clock >= 16 min; B1 S4 planned only with S2.

### P1.5 Transcriber signal: `src/lib/transcription.ts`

`TranscriptionInput.signal?: AbortSignal`, passed to `fetch` (and to the local-storage read). Test: an aborted signal rejects without a response mapped.

### P1.6 End to end without a browser

`simulate.ts`: a dialogue item is answered turn by turn (`serveDialogTurn` with budget 0, `closeDialogTurn` with typed text), then committed. `scripts/verify-exam-flow.ts --teil A2`: needs the F5 example imported and voiced on the `_teil` copy (`--allow-unverified` not needed: AI with blind); asserts the S module has three parts, every dialogue serves exactly 5 turns, each turn has a stored decision, no student body holds a line string, the grading row opens once. Run by the lead.

**Verify P1:** `tsc`, `eslint`, new tests, existing `exam-flow.*.test.ts`, media and close-expired tests, full `pnpm test`.

---

## P2 Grading (server)

Consumes: F2 `dialogExchange`, `answerMediaIds`, F1 types. Produces: dialogue-aware grading input, one S_DIALOGUE proposal per dialogue.

### P2.1 Answer text: `exam-results.ts`

```ts
export async function teilAnswerText(response: { itemSnapshot: ItemSnapshot; answer: ItemAnswer | null }): Promise<{ text: string; words: TimedWord[]; durationMs: number; exchange?: DialogExchangeTurn[] } | null>;
```

Dialogue: load the transcripts and durations of `answerMediaIds(answer)`; `dialogExchange(...)`; null while not complete; `text` = the candidate's turns joined by "\n" (typed text included, empty turns left out); `words` concatenated with each turn's offsets shifted by the earlier turns' durations; `durationMs` = sum; `exchange` = the turns. Monologue unchanged.

### P2.2 Readiness, empty and stuck gradings

- `gradingInputReady`: a dialogue is ready when `dialogExchange(...).complete` and at least one turn is answered.
- `openEmptyTeilGrading`: a dialogue with no closed turn and no media asset -> rule zeros (today's path); with an asset that never attached -> AI_FAILED `RECORDING_NOT_ATTACHED_ERROR`.
- `failGradingsWithoutTranscript`: a dialogue whose attached turn asset is older than the cutoff and has no transcript -> AI_FAILED `NO_TRANSCRIPT_ERROR` (today's query joins `answer.mediaAssetId`; add the turns, in code after the query when simpler).
- `gradeAfterTranscript`: enqueue a dialogue's grading only when `gradingInputReady`.

### P2.3 Job and prompt: `rubric-grading.ts`

`TeilSpeakingJob.exchange?: Array<{ partner: string; answer: string; typed: boolean; empty: boolean }>`. For S_DIALOGUE with an exchange, `buildTeilRubricMessages` adds "Gesprächsverlauf" (per turn "Partner/in (<name>): ..." and "Kandidat/in: ..." or "(keine Antwort)" or "(getippt)"), and the rules: the partner is a recorded voice with a fixed script; a partner line that does not fit the previous answer is not the candidate's fault; `interaction` judges how the candidate reacts to what was said, asks back, proposes and agrees; quotes come only from the candidate's turns. Quote check and word count run on `transcript` (candidate only, as today). `runTeilGrading` passes `exchange` from `teilAnswerText`.

Tests (`exam-results.dialog.test.ts`, `rubric-grading.test.ts`): not ready until the last turn's transcript; typed turns ready; words offsets across turns; exchange uses the stored ALT line; empty dialogue -> rule zeros; unattached turn asset -> AI_FAILED; stuck turn transcript -> AI_FAILED with NO_TRANSCRIPT_ERROR; prompt contains every played line and "(keine Antwort)" for an empty turn; a model quote taken from a partner line is dropped; `intelligibility_fluency` from the model is nulled; monologue prompt byte-identical to before.

**Verify P2:** `tsc`, `eslint`, new tests, existing `exam-results.*.test.ts`, full `pnpm test`. Optional, report "NOT VERIFIED" if not run: one invented A2 exchange through the real model on the lead's key.

---

## P3 Candidate screen

Consumes: F1 types, F2 `dialog-answer.ts` (paths, request/response types, `nextOpenTurn`), P1's routes by contract. Read `docs/design/` and the Campus German look before UI; reuse SpeakingPanel parts (Steps, Clock ring, camera tile); no new visual language.

### P3.1 Payload: `safe.ts`

`CandidateContent` SPEAKING gains `dialog?: { partner: string; turns: Array<{ answerSeconds: number }>; next: number | null }` (`next = nextOpenTurn(answer, turns)`), copied field by field; nothing of the key. Tests: the candidate item of the F5 example has partner, five turns, next; `candidateSafe` walk finds no line string, no rule word list, no `audioKey`; a monologue item unchanged.

### P3.2 Flow: `dialog-flow.ts` (+test)

```ts
export type DialogPhase = "PREPARE" | "LOADING" | "LISTENING" | "ANSWERING" | "SAVING" | "FAILED" | "DONE";
export type DialogFlow = { phase: DialogPhase; turn: number; turns: number; since: number; lineText: string | null; heard: boolean; error: "LINE" | "SAVE" | "NETWORK" | null };
export type DialogEvent =
  | { type: "START"; at: number } | { type: "LINE"; src: string | null; text: string | null; at: number }
  | { type: "LINE_ENDED"; at: number } | { type: "LINE_FAILED"; at: number } | { type: "STOP"; at: number } | { type: "TIME_UP"; at: number }
  | { type: "SAVED"; at: number } | { type: "SAVE_FAILED"; at: number } | { type: "CLOSED"; at: number } | { type: "NETWORK_FAILED"; at: number };
export function initialDialogFlow(view: { turns: number; next: number | null }, now: number): DialogFlow; // next null -> DONE; next > 0 -> LOADING at next (resume)
export function dialogReducer(flow: DialogFlow, event: DialogEvent): DialogFlow;
export function answerLeftMs(flow: DialogFlow, answerSeconds: number, now: number): number;
export function canEndAnswer(flow: DialogFlow, now: number): boolean; // ANSWERING and >= DIALOG_EARLIEST_STOP_MS
```

Tests: full happy path over five turns ends DONE; src and text null (already heard) -> straight to ANSWERING with `heard`; LINE_FAILED -> LOADING again with failedLoad; TIME_UP behaves as STOP; SAVE_FAILED -> FAILED with the typed option; resume at turn 3.

### P3.3 `DialogTask.tsx`, dispatch in `MediaItems.tsx`

`SpeakingItem` renders `DialogTask` when `content.dialog` is present. Screen, one step at a time:

- Preparation: info box (D14) in the candidate's locale, the card (German prompt, pictures, studentPoints) in the task column, countdown ring, one button "Gespräch beginnen" (preparation end starts it too).
- Turn: counter "Gesprächsschritt 2 von 5"; partner tile with the partner's name. LOADING: "Lena überlegt ..." (first turn: "Das Gespräch beginnt ..."); LISTENING: the line plays by itself (an `<audio>` element, no controls), sound bars; if the browser blocks playback, one "Anhören" button (same play). ANSWERING: recording starts by itself with "Sie sind dran", ring for the turn's seconds, mic meter, one button "Antwort beenden" (enabled from 3 s). SAVING: "wird gespeichert". After the last turn: "Gespräch beendet", the item's "Weiter" becomes available.
- Recording: `ChunkedUploader.open(token, "/exam/media/init", { sectionPosition, sequence, turn }, pickRecorderMime("audio") || "audio/webm")`, audio tracks only, camera preview unchanged.
- Failure: recording or upload failed -> the existing fallback pattern ("Antwort schreiben" textarea, then `DIALOG_CLOSE_PATH` with text; or "Ohne Antwort weiter" with no text); line failed -> request again with `failedLoad`; a text line (after two failed serves) is shown in a quiet box labelled "Text der Gesprächspartnerin (Ton nicht verfügbar)".
- Never shown: line text (outside the failure case), transcript, branch.
- Reduced motion respected; `lang="de"` on German text.

### P3.4 Progress, filled, intro

`answer-progress.ts` and `ItemView.tsx`: a dialogue counts as filled when `dialog.next === null`. `teil-screens.ts` / `SectionIntro.tsx`: a part whose item format is DIALOG is listed as "Sprechen 3: Gespräch mit einer Computerstimme" (German label in every locale, the explanation in the candidate's locale).

Strings (`candidate-teil-exam.*.json`, all five locales): the info box (en base: "In the official exam you talk with a person here. In this exam a recorded voice takes that role and follows a fixed conversation. You hear each sentence once; then your answer is recorded."), the phase labels, turn counter, buttons, the text-line label, the fallback lines. Tests: static render of each phase from `dialog-flow` states; strings present in five locales, no em-dash.

**Verify P3:** pure and static render tests, `tsc`, `eslint`, full `pnpm test`. No browser (the lead's Chrome check covers it).

---

## P4 Teacher result and report

Consumes: F1 types, F2 `answerMediaIds`, `dialogLine`. Produces: the exchange on the result page and in the German report.

### P4.1 Loading: `panel.ts`

Media, signed URLs and transcripts for every id of `answerMediaIds(r.answer)` (today: `answer.mediaAssetId` only). Test: a dialogue response's five turn assets are loaded.

### P4.2 View model: `dialog-view.ts` (+test)

```ts
export type DialogTurnView = {
  index: number; partner: string; say: string | null; lineKind: "DEFAULT" | "ALT" | null; reason: DialogBranchReason | null; ms: number | null; shownAsText: boolean;
  answer: { kind: "RECORDING"; src: string | null; text: string; words: TranscriptWord[]; noSpeech: boolean } | { kind: "TYPED"; text: string } | { kind: "NONE" };
};
export function dialogTurnsView(input: { snapshot: ItemSnapshot; answer: ItemAnswer | null; mediaUrls: Record<string, string>; transcripts: ReadonlyArray<{ mediaAssetId: string; text: string; words: TranscriptWord[] | null }> }): DialogTurnView[] | null; // null for a monologue
```

Tests: ALT line text shown for a MATCH turn; TIMEOUT with ms; typed turn; unserved turn; shownAsText flag.

### P4.3 Screen: `task-block.tsx`, `dialog-exchange.tsx`, `teil-result-page.tsx`

A dialogue task block shows the card, then per turn: the partner line ("Lena: ...") with a small label "Standard" / "Alternative" and the reason and time ("Zeit überschritten, 4,0 s", "Treffer, 1,8 s", "kein Ton, als Text gezeigt"), then the answer (recording player with transcript, typed text, or "keine Antwort"). The grading editor stays as it is (S_DIALOGUE criteria; `intelligibility_fluency` highlighted with the players). Static render tests per locale.

### P4.4 German report: `detail-model.ts`, report page

The transcript block of a dialogue lists the exchange in German ("Partnerin: ... / Kandidat/in: ..."); the report page builds its transcript map from all turn media. Tests: no Turkish word, no em-dash, exchange order.

Strings: `teil-panel.*.json` (tr, en, de).

**Verify P4:** model and render tests, `tsc`, `eslint`, full `pnpm test`.

---

## P5 Intake, audio, review tooling, follow-up sets, writer rules

Consumes: F1-F5. Produces: importable and voiceable DIALOG sets, the blind-review tools, six follow-up sets, the writer rules file.

### P5.1 Import: `src/server/teil-import.ts` (+test)

```ts
export type CardSnapshot = { key: string; prompt: string; instruction: string; images: string[] /* storage keys in order */ };
export function dialogCardProblems(file: TeilSetFile, card: CardSnapshot | null, partnerCard: CardSnapshot | null, fileImages: string[]): string[]; // "CARD_NOT_FOUND: ...", "CARD_MISMATCH: prompt|instruction|pictures differ from <key>"
```

`importTeilSets`: for a DIALOG file with `card`, load the newest version of `card.set` (and `partnerSet`) by key from `teil_sets` with its single item (read-only, dry run too) and refuse on any problem; `itemRows` stamps `origin: "AI"` on every DIALOG item (conflict 14). Tests: missing card set, a changed prompt, pictures in another order, a match; AI dialogue without card imports; origin AI on an OFFICIAL dialogue.

### P5.2 Partner audio: `bank-import.ts`, `scripts/bank-tts.ts`

```ts
export async function dialogLinesWithoutAudio(x?: Executor): Promise<Array<{ itemId: string; orgId: string; setKey: string | null; partner: string; voice: DialogVoice; missing: Array<{ turn: number; which: "DEFAULT" | "ALT"; say: string }> }>>;
export async function writeDialogLineAudio(itemId: string, turn: number, which: "DEFAULT" | "ALT", audio: { key: string; durationMs: number | null }, x?: Executor): Promise<boolean>; // row lock, jsonb update of answer_key, no-op when already set
```

`bank:tts` second pass after the clips: `synthesize(`${partner}: ${say}`, [{ label: partner, voice }])`, `writeDialogLineAudio`, `recordAiRun` purpose TTS, inputRef `item:<id>:turn:<k>:<which>`, "(reused)" when cached; exit 1 on any failure; "NOT VERIFIED" without `GOOGLE_AI_API_KEY` as today. Tests (fake db): lines found per item, write idempotent, other keys untouched.

### P5.3 Report: `scripts/teil-report.ts` (coverage functions in teil-import.ts)

DIALOG parts show "n sets, m voiced" and list unvoiced keys. Test on the coverage text.

### P5.4 Blind review tools: `dialog-review.ts` (+test), two scripts, `package.json`

```ts
export function blindDialogFile(file: TeilSetFile): { key: string; level: string; part: string; card: string; instruction: string; partner: string; turns: Array<{ say: string; branches: boolean }> }; // default lines only; no alt line, no rule, no contentPoints
export type DialogSample = { turn: number; kind: "COOPERATIVE" | "CONTRARY"; answer: string }; // the answer to turn `turn`'s line
export function routeSamples(file: TeilSetFile, samples: readonly DialogSample[]): Array<DialogSample & { next: number | null; line: "DEFAULT" | "ALT"; say: string | null }>;
```

`pnpm teil:dialog-blind <set.json>` prints the blind view as JSON; `pnpm teil:dialog-check <set.json> --samples <samples.json>` prints per sample the line that would play next (uses F2 `chooseDialogLine`). Tests: blind view leaks no alt line or phrase; routing follows the rules; last turn's samples route to null.

### P5.5 Follow-up sets (D11): six files under `content/teil-sets/ai/b1/` and `.../b2/`

Keys `ai/b1/s4-dialog-rueckfragen-1..3`, `ai/b2/s4-dialog-rueckfragen-1..3`; `source: "AI"`, provider null, `sourceRef { file: "plan 2026-12-04 step 6", exam: "Campus German", part: "Sprechen 4" }`, licenseNote "Written for the school: generic follow-up questions (plan step 6).", answerSource "No key: rated by the rubric.", blind after the P5.6 review. B1: partner "Frau Berger", voice D, prep 15, 3 x 40 s; B2: partner "Herr Lorenz", voice B, prep 15, 3 x 45 s. Title "Sprechen 4: Fragen zu Ihrer Präsentation"; instruction "Beantworten Sie die Fragen zu Ihrer Präsentation aus Teil 2."; prompt B1 "Ihre Gesprächspartnerin hat Ihre Präsentation aus Teil 2 gehört. Sie stellt Ihnen jetzt drei Fragen dazu. Antworten Sie ausführlich und begründen Sie Ihre Meinung." (B2 the same with "Ihr Gesprächspartner", "Ihren Vortrag" and "Fassen Sie am Ende Ihre Position zusammen."); studentPoints ["auf jede Frage antworten", "Beispiele nennen", "die eigene Meinung begründen"] (B2 plus "zum Schluss zusammenfassen"); contentPoints per turn as below. No alternatives.

B1 S4:
- 1: (1) "Vielen Dank für Ihre Präsentation. Können Sie zu Ihrem Thema noch ein Beispiel aus Ihrem eigenen Leben erzählen?" (2) "Wenn Sie an diesem Thema etwas ändern könnten: Was wäre das?" (3) "Ich fand Ihre Präsentation interessant. Aber ich glaube, viele Leute sehen das anders als Sie. Was würden Sie diesen Leuten sagen?"
- 2: (1) "Danke schön. Was ist für Sie persönlich an diesem Thema am wichtigsten, und warum?" (2) "Haben Sie mit diesem Thema schon einmal eine schwierige Situation erlebt? Erzählen Sie bitte kurz." (3) "Das haben Sie gut erklärt. Ich sehe es aber ein bisschen kritischer. Warum finden Sie Ihre Meinung trotzdem richtig?"
- 3: (1) "Vielen Dank. Ein Freund fragt Sie zu diesem Thema um Rat. Was würden Sie ihm empfehlen?" (2) "Glauben Sie, dass sich bei diesem Thema in den nächsten Jahren etwas ändert? Warum?" (3) "Ihre Präsentation war klar. Nur ein Punkt war mir noch nicht ganz klar: Können Sie Ihren wichtigsten Gedanken noch einmal mit anderen Worten erklären?"

B2 S4:
- 1: (1) "Vielen Dank für Ihren Vortrag. Welche der Möglichkeiten, die Sie vorgestellt haben, würden Sie selbst wählen, und warum?" (2) "Manche würden sagen, Ihre Sicht ist im Alltag nicht realistisch. Was antworten Sie darauf?" (3) "Fassen Sie bitte zum Schluss Ihre Position in zwei oder drei Sätzen zusammen."
- 2: (1) "Danke. Welche Erfahrungen haben Sie selbst mit diesem Thema gemacht?" (2) "Sehen jüngere und ältere Menschen dieses Thema unterschiedlich? Woran könnte das liegen?" (3) "Bitte fassen Sie Ihre wichtigsten Argumente noch einmal kurz zusammen."
- 3: (1) "Vielen Dank. Welcher Punkt in Ihrem Vortrag ist Ihrer Meinung nach der wichtigste, und warum?" (2) "Wird dieses Thema in zehn Jahren noch genauso wichtig sein? Warum oder warum nicht?" (3) "Zum Schluss: Fassen Sie bitte in wenigen Sätzen zusammen, zu welchem Ergebnis Sie kommen."

Test `dialog-content.test.ts`: every `content/teil-sets/ai/**/s*-dialog-*.set.json` parses, `checkTeilSet` is clean, `itemProblems` empty, no em-dash, no `audioKey`.

### P5.6 Writer rules: `content/teil-sets/ai/DIALOG-WRITING-RULES.md`

For the writer agents of "Content work" (no official text in it). Sections:
1. What a dialogue is here (D1-D3), the shapes table, the per-part brief translated from the JSON: A1 S3 questions and requests (interaction, reaction, asking); A2 S3 a joint activity with two constraints (proposing, negotiating, deciding); B1 S3 a joint plan with constraints (proposing, objecting, agreeing); B2 S1 a short information conversation (explaining a need, answering); B2 S3 discussion and problem solving (counter-argument, negotiation); C1 S1 a phone or service conversation (register, quick reaction); C1 S4 discussion with a follow-up question and a counter-argument (interaction, justification, explanation). B1 S4 and B2 S4 are written (P5.5): do not write more.
2. The card: German, Sie-form instruction; situation, the candidate's role, the partner's role and 3-5 points to cover; never a model answer. Official card: copy nothing by hand; the card set must already be imported (`card.set`), the dialogue file sits next to it outside the repo, prompt, instruction and pictures byte-equal. A/B card pairs: the candidate gets card A, the partner's lines come from card B (`partnerSet`).
3. Lines: natural spoken German at the level, inside the shape's word range, one speaker, no stage directions, brackets, abbreviations, digits for times or prices (write "halb drei", "zwölf Euro"), no colon; each line asks or prompts something the candidate must answer; the partner never does the candidate's job (no full proposal list, no summary for them); where the card makes the candidate ask, the next line answers that expected question in a way that also works if the candidate asked something else; the last line still asks for an answer.
4. Branches: never on turn 1, never in follow-up parts; at A1-A2 one or two branching turns, at B1-C1 two or three; the default fits after any reasonable answer; the alternative is for one clear other answer (refusal, a different proposal, a misunderstanding); phrases lower case, 4-12 per rule, whole words, `*` for word stems, `none` for negations that flip the meaning ("nicht schlecht"); test them with `teil:dialog-check`.
5. Partner: a first name or a short role ("Frau Weber"), voice by gender (female D or A, male C or B; by ear, see tts.ts), du or Sie as the card says (A1-B1 friends du, services and C1 Sie).
6. Rubric: `contentPoints` per turn for the grader (what a full answer does), `studentPoints` 3-5 short German phrases without answers.
7. Topics: different from the level's existing sets (look at `content/teil-sets/ai/topics.tsv`; the lead adds rows), no exam-provider names, no real persons or brands.
8. Recipe: write, `pnpm teil:import <root> --dry-run`, hand the file to the reviewer (P5.4), fix, record `blind`.

**Verify P5:** unit and fake-db tests, `tsc`, `eslint`, full `pnpm test`; `pnpm teil:import content/teil-sets/ai --dry-run` lists the six follow-up sets as CREATE.

---

## Content work (after F and P5 are merged; run by the lead)

- Target: 3 sets per dialogue part, 27 in all: 6 follow-up sets from P5.5, 21 scenario sets (A1 S3, A2 S3, B1 S3, B2 S1, B2 S3, C1 S1, C1 S4).
- Order (ledger 3): official cards first. A2 S3 and C1 S1 already have cards (conflict 8). For the other five parts an intake agent per level transcribes up to 3 official two-person speaking cards found in `intake/mapping.tsv` as unserved AUDIO sets of the dialogue part (`waive: ["FORMAT_NOT_IN_PART"]`), with the existing intake recipe; `transcribe-rules.md` drops its "it is DIALOG, stays out" line for this run. Parts with fewer than 3 cards are filled with school-written cards.
- Writers: one writer agent per level (Opus), reading `DIALOG-WRITING-RULES.md`, `docs/TEIL-SETS.md` (DIALOG) and, for card-based sets, the card set files in `kademe-kaynaklar/sets`. Card-based dialogue files go next to their card outside the repo; school-card files to `content/teil-sets/ai/<level>/s<n>-dialog-<topic>.set.json`.
- Blind review per set: a separate reviewer agent that has not seen the writer's notes (a different model when available) gets `teil:dialog-blind` output, judges the card and lines (doable at the level, natural German, no line does the task), and writes per branching turn one cooperative and one contrary answer at the level; `teil:dialog-check` routes them; the reviewer marks each routed next line fits / does not fit. Agreed only when every routed line fits; then `blind: { agreed: true, solver, notes }`. The six follow-up sets are reviewed the same way against three different presentation topics.
- Then: `pnpm teil:import` (both roots, `kademe_teil`), `pnpm bank:tts`, `pnpm teil:report` (all DIALOG sets voiced). When every level has at least one voiced set per dialogue part, the lead decides whether to set `DEFER_UNSTOCKED_DIALOG = false`.

## Merge and integration (lead)

F first. P1-P5 merge in any order (disjoint files). After all: `tsc`, `eslint`, full `pnpm test`; on `kademe_teil`: `pnpm db:migrate`, `pnpm teil:import content/teil-sets/ai` (F5 example under a review root as well), `pnpm bank:tts`, `pnpm verify:exam --teil A2` and `--teil B1`. Then the Chrome check.

## Chrome check for the lead

Review server on 3150 against `kademe_teil`, fake camera and microphone flags, Claude in Chrome only. `ELEVENLABS_API_KEY` in the review server's env for the branch steps (if missing, step 3 shows only STT_FAILED defaults: say so). A wav of a German refusal for `--use-file-for-fake-audio-capture` if the browser can be started with it; otherwise the typed fallback.

1. `/exam/students/new` -> Kurs sonu sınavı -> A2: Sprechen offered with S1, S2, S3, 16 minutes; A1 (no dialogue stock): Sprechen offered, the summary names "Sprechen 3" as left out with the new wording. Invite one A2 and one B1 student.
2. A2 student, Sprechen: intro lists "Sprechen 3: Gespräch mit einer Computerstimme". S3: info box in the student's locale, German card, preparation ring, "Gespräch beginnen". Turn 1 plays by itself once; recording starts after it ("Sie sind dran"); "Antwort beenden" greys for 3 s; "wird gespeichert"; "Jonas überlegt ..." for at most about 6 s; counter "2 von 5". Network panel: turn responses hold `src`, no line text, no reason; media init body has `turn`, mime audio/webm.
3. Branch: answer turn 1 with the contrary wav (or, after a failed recording, type a refusal): turn 2 plays the alternative. Restart the server with `DIALOG_BRANCH_BUDGET_MS=0`, new student: every turn plays the default.
4. Reload during turn 3: resumes at turn 3, the line plays again; reload again: straight to answering with the "already heard" note.
5. B1 student: S2 presentation, S3 dialogue, S4 three generic questions, no waiting state longer than the save.
6. Teacher, A2 result, Sprechen tab: the dialogue block lists five turns with partner line, Standard/Alternative, reason and seconds (note the real decision times here: this is the latency measurement of conflict 10), a player and transcript per turn. The AI proposal appears once after the last transcript, S_DIALOGUE criteria, `intelligibility_fluency` empty; set it, confirm, finalize; the German report shows the exchange.
7. An invitation made before this step (deferred S3): Sprechen runs S1, S2 only, its clock and result unchanged, S3 named as omitted.

## Hooks for step 7 and later

- Placement on Teil sets (step 7) draws objective parts first; dialogue parts need no change to be left out (they are productive parts).
- Step 5's after-the-fact review list must include every DIALOG set (conflict 7); `items.origin = "AI"` marks the script.
- A later model-based classifier can replace `chooseDialogLine` behind `decideDialogBranch` without touching content: the rules stay as the fallback.
