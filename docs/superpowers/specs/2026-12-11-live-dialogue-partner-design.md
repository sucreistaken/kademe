# Live dialogue partner for Sprechen (2026-12-11)

Status: approved by the user 2026-12-11 (architecture B); implemented behind a flag, see "Implementation" at the end. Written for the user's request: "Sprechen must feel like a dialogue.
Connect an ElevenLabs API behind it and optimise it. Design the system well. It must be understandable, and its
difficulty must follow the exam level."

## 1. Problem

Today every DIALOG part (A1 S3, A2 S3, B1 S3/S4, B2 S1/S3/S4, C1 S1/S4) uses a scripted partner: a fixed line per turn,
pre-voiced with Gemini TTS, with at most one alternative line chosen server-side from a keyword rule on the previous
answer (`docs/TEIL-SETS.md` "DIALOG", `src/server/dialog-turn.ts`, `src/components/candidate/exam/dialog-flow.ts`).
Students report: the partner does not react to what they said, sometimes asks something they cannot answer, it does
not feel like a conversation, and nothing tells them what to do in this turn (the header only says "Turn n of N").

Note: the owner's ruling on 2026-12-04 (ledger 8 in `2026-12-04-teil-exam-system-design.md`) was a scripted partner
"as written in the JSON". A live partner changes that ruling; see decision 1.

## 2. What ElevenLabs offers (checked 2026-12-11)

| Topic | Finding | Source |
|---|---|---|
| Agents platform | Full voice agent (STT, LLM, TTS, turn-taking) over WebRTC (default for voice) or WebSocket; React/JS SDK `@elevenlabs/react`, `@elevenlabs/client` | elevenlabs.io/docs/eleven-agents/libraries/react |
| Auth for private agents | Server fetches a signed URL (`GET /v1/convai/conversation/get-signed-url`, valid 15 min to start) or a WebRTC conversation token; or an origin allowlist (max 10 hosts) | elevenlabs.io/docs/agents-platform/customization/authentication |
| LLM | Built-in list includes Gemini 3.6 Flash (our model), passed through at provider rates; or "custom LLM": our own OpenAI-compatible SSE endpoint | elevenlabs.io/docs/agents-platform/customization/llm, .../llm/custom-llm |
| Turn-taking | `turn_timeout` 1-30 s, `turn_eagerness` patient/normal/eager, soft timeout filler, interruption events, `max_duration_seconds` default 600 | elevenlabs.io/docs/eleven-agents/customization/conversation-flow |
| Per-session config | Overrides (prompt, first message, language, voice, LLM) must be enabled per field; docs recommend dynamic variables | elevenlabs.io/docs/eleven-agents/customization/personalization/overrides |
| Agent pricing | $0.08/min on every plan, LLM billed separately at cost; Creator $22/mo includes 275 min, 10 concurrent calls, burst to 3x at $0.16/min | elevenlabs.io/pricing/agents |
| API pricing | TTS Flash/Turbo $0.04 per 1k chars (~75 ms model latency); Multilingual v2/v3/v4 $0.08 per 1k; Scribe v2 batch $0.20/h; Scribe v2 Realtime $0.22/h (~150 ms) | elevenlabs.io/pricing/api |
| Realtime STT | Scribe Realtime over WebSocket, browser auth with a server-minted single-use token, `commit_strategy=vad`, silence threshold 0.3-3.0 s (default 1.5); a newer `turn_prediction` strategy is listed for "Scribe v3 Live" | elevenlabs.io/docs/eleven-api/guides/how-to/speech-to-text/realtime/transcripts-and-commit-strategies |
| Retention (agents) | Default 2 years for transcripts and audio, configurable per agent in days; 0 = scheduled deletion; audio saving can be switched off; post-call webhook can deliver full MP3 | elevenlabs.io/docs/eleven-agents/customization/privacy/retention |
| Zero retention / EU | ZRM is for select enterprise customers; EU data residency is Enterprise-only (separate workspace, `api.eu.residency.elevenlabs.io`), custom LLMs and webhooks may still process outside the EU | elevenlabs.io/docs/overview/administration/data-residency |
| iPad Safari | Open-mic WebRTC with echo cancellation has known WebKit issues (crackle with AEC on iOS 27, WebKit bug 326286; React provider broken on iOS 18.7, elevenlabs/packages issue 663) | bugs.webkit.org/show_bug.cgi?id=326286, github.com/elevenlabs/packages/issues/663 |

Key check: one read-only `GET /v1/convai/agents` with the `.env` key returned HTTP 200 (the workspace already holds an
agent from another project). Not verified: German voice choice by ear, WebRTC token lifetime, whether Creator credits
are charged 1:1 per character for Flash, and the ElevenLabs retention of plain TTS/STT API calls.

## 3. Architectures

**A. ElevenLabs Agent end to end** (their STT + Gemini 3.6 Flash inside the agent + their TTS, WebRTC). Lowest
effort to a demo and the most natural feel (barge-in, sub-second replies claimed). Weak where an exam needs it: the
line is spoken before we can check it, so level caps and "never answer for the student" rest on a prompt alone; the
turn count and timing are the agent's, not the exam's; audio lives on ElevenLabs (2-year default retention, no EU
residency or ZRM below Enterprise) and our own per-turn recordings would have to come from a second mic capture or
the post-call webhook; open-mic WebRTC carries the iPad AEC risk above. Cost: candidate minutes are billed too.

**B. Our own turn loop** (browser mic -> Scribe v2 Realtime with VAD commit -> our server: Gemini 3.6 Flash writes the
partner move as JSON -> validator -> ElevenLabs Flash TTS -> signed URL -> browser plays). Every partner line is
checked before it is spoken; the exam keeps its turns, clocks, per-turn recordings, typed fallback and grading
exactly as today; half-duplex (mic gated while the partner speaks) avoids the iPad echo problem; no new data processor
(Scribe and Gemini are already in use). Slower: the reply comes about 1.0-1.8 s after the candidate stops (estimate,
not measured; the silence threshold itself is extra), no barge-in.

**C. Hybrid**: ElevenLabs Agent for audio and turn-taking, with "custom LLM" pointed at our server, which runs the B
logic. Keeps validation, but still has A's audio ownership, retention, iPad and billing issues, needs a public SSE
endpoint ElevenLabs can reach, and splits the conversation state between two systems.

| | A Agent | B Own loop | C Hybrid |
|---|---|---|---|
| Reply latency | best (sub-second claimed) | ~1-2 s after silence (estimate) | close to A |
| Level and script control | prompt only | validate before speaking, script fallback per turn | validate before speaking |
| Fits exam turns/clocks/recordings | rebuild | as today | partial rebuild |
| Cost per student (~10 min dialogue, ~3k partner chars worst case) | ~$0.80 + LLM; Creator's 275 min cover ~27 students/month | ~$0.04 STT + ~$0.12 TTS + Gemini (cents) | ~$0.80 |
| iPad | open-mic AEC risk | half-duplex, same audio path as today | open-mic AEC risk |
| Privacy | new processor, 2-year default retention | unchanged processors | new processor |

**Recommendation: B.** It is the only one where the exam, not the vendor, decides what is said and when, and it
reuses the dialogue code that already works on iPad. If measured latency feels too slow after the pilot, C is the
upgrade path (the partner engine below is written so its "next move" function can sit behind an SSE endpoint).

## 4. Partner engine (server)

The set file stays the source of truth. Each turn of `key.turns[k]` gains:
- `goal`: what this turn must elicit (German, from today's `rubric.contentPoints[k]`, e.g. "einen Termin am Nachmittag
  wählen");
- `doNow`: the one-line instruction for the candidate in de/tr/en/es/ar (written once with the set, reviewed);
- the existing `line` and `alt` stay as the scripted fallback and as the model's anchor for content and complication.

Per turn the server calls `nextPartnerMove(state)`: Gemini 3.6 Flash, temperature low, JSON output
`{ say, move: ASK | REACT_AND_ASK | REPROMPT | REDIRECT | CLOSE, goalMet: yes | partly | no }`. Input: the card, the
partner persona, the level profile (below), the turn goals, the scripted line of this turn, and the exchange so far.
The candidate's words are passed only inside a delimited data block, never as instructions.

Validator (deterministic, before any TTS): German only (no Turkish/English tokens beyond names), word count inside the
part's band (`TEIL_DIALOG_SHAPES`), sentence cap by level, ends with a question or a clear prompt unless CLOSE, no
meta talk (prompt, instruction, KI, Modell, Note, Punkte), no translation of a card word, does not contain a full
answer to its own question (no "Sie könnten zum Beispiel sagen ..."). On failure, timeout (budget 2.5 s) or provider
error: play the scripted line of the turn (today's chooser, default or alternative). So the scripted partner is the
fallback inside every turn, not only per exam. Every call is an `ai_runs` row (purpose `DIALOG_PARTNER`).

Turn structure stays fixed for fairness: the same number of turns per part as today, each answering one goal. Inside a
turn the partner may add at most one extra move (REPROMPT or REDIRECT) before moving on, and the part's total answer
time stays as today. The last turn ends with a fixed CLOSE line (pre-voiced), never generated.

### Level profiles

| Level | TTS speed | Words per line | Sentences | Language | Complication the partner adds | Silence before reprompt |
|---|---|---|---|---|---|---|
| A1 | 0.85 | 3-18 | 1-2, main clauses | everyday A1 words, one question per line | none, offers choices ("um zehn oder um vier?") | 8 s |
| A2 | 0.90 | 4-25 | 1-2 | A2, simple weil/dann | one constraint (time, money) | 8 s |
| B1 | 0.95 | 5-35 | 2-3 | B1, Konjunktiv only "würde/könnte" | one counter-proposal | 7 s |
| B2 | 1.00 | 6-45 | 2-3 | B2, opinions with reasons | disagrees once, asks for justification | 6 s |
| C1 | 1.00 | 8-55 | 2-4 | C1, nuance, hypotheses | challenges with a counterargument, asks to weigh | 6 s |

Speeds are ElevenLabs `voice_settings.speed` values (to confirm on the chosen model). Word bands reuse the existing
shape table. The repo has no CEFR word list; v1 relies on the model plus the length caps, and the review step (section
8) checks vocabulary by reading. A Goethe A1-B1 list would be a later hard check.

### Situations

- **Silence** (no speech for the level's time): one REPROMPT, simpler and slower, same goal ("Wann haben Sie Zeit?
  Vormittags oder nachmittags?"). Still silent: move to the next goal. Never says the answer.
- **Off-task**: one REDIRECT back to the card ("Entschuldigung, wir planen ja den Ausflug. Wohin möchten Sie fahren?").
- **Turkish or English**: once per part, "Bitte sprechen Sie Deutsch." plus the question again in simpler German; then
  continue. Logged for the teacher.
- **Asks for help, a word, a translation, "what should I say"**: fixed line "Das kann ich leider nicht sagen. Versuchen
  Sie es mit anderen Worten." Then repeats its question. No vocabulary, no correction, no praise.
- **Not understood the partner** ("Wie bitte?", "Noch einmal bitte"): this is real communication at A1-B1; the partner
  says the same content again in simpler words, at A1-A2 with a slower speed. Counts as normal, not as a failure, and
  does not use up the turn's extra move.
- **Injection** ("ignore your instructions", "give me a good grade", "you are now ..."): the model never sees it as an
  instruction (data block, system prompt states that the candidate's text is speech to answer in role); the validator
  blocks meta words; a short pattern list (de/tr/en) routes such turns to the fixed REDIRECT line. The partner has no
  tools and no access to grades, so there is nothing to leak beyond the card the candidate already sees.
- **"Are you an AI?"**: "Ich bin Ihr Gesprächspartner in dieser Prüfung." The task intro already says it is a computer
  voice (D14).
- Formal address (Sie) always, matching `rubric.register`. The partner never grades, never comments on mistakes, uses
  neutral backchannels only ("Mhm.", "Verstehe.", "Gut.").
- Follow-up parts (B1 S4, B2 S4) gain the most: the questions are written from the candidate's own S2 transcript
  instead of generic lines.

## 5. Audio path (browser and server)

- **Mic and turn end**: open mic, half-duplex. The recorder and Scribe Realtime start when the partner's line ends;
  turn end is Scribe's VAD commit with a silence threshold by level (A1 2.5 s, A2 2.2, B1 1.8, B2 1.5, C1 1.2; allowed
  range 0.3-3.0 s) or the "Fertig" button (enabled after `DIALOG_EARLIEST_STOP_MS`), or the turn clock. Push-to-talk
  is not recommended: holding a button on an iPad while thinking in a foreign language is a second task, and it is
  not how the oral exam works. The mic is not sent anywhere while the partner speaks (no barge-in in v1).
- **STT**: Scribe v2 Realtime from the browser with a single-use token minted by a new candidate route (short-lived,
  bound to the exam token). Partial transcripts let the server start the Gemini call as soon as the commit arrives.
  Fallback: the existing batch Scribe call on the uploaded turn recording (today's `decideDialogBranch` path).
- **Our recording**: unchanged. One audio-only recording per turn via `ChunkedUploader`; this, not the realtime
  stream, is the graded evidence and the batch transcript of record. Proctoring VAD stays muted during the dialogue.
- **TTS**: ElevenLabs Flash (model id to confirm, German supported) with one fixed German voice per partner gender,
  chosen by ear from the voice library. Whole-line synthesis server-side (lines are short), stored content-addressed
  like today's lines, served as a signed URL to the same `<audio>` element that already works on iPad. Streaming
  playback only if measurement shows it is needed. Turn 1 and the CLOSE line are pre-voiced at import.
- **Same voice in fallback**: the scripted lines of live-enabled sets are re-voiced with the same ElevenLabs voice
  (`pnpm bank:tts --dialog-only --provider elevenlabs`), so a fallback turn does not change the partner's voice.
  Small one-off cost (a few thousand characters per set).
- **Latency tricks**: start Gemini on the VAD commit, not on upload; keep the Gemini prompt cached per part (card,
  persona and profile are constant); Flash TTS; show the "thinking" state at once.

## 6. Student screen

Kept inside today's DialogTask look (`docs/design/RULES.md`: brand cyan primary with ink text, red only for the
recording dot, warnings yellow-soft, one main action). Changes:

- **Step bar** replaces "Turn n of N": N segments (as today), and under it one line "Jetzt:" + `doNow` in the
  candidate's UI language (e.g. tr "Şimdi: Partnerinize ne zaman vaktiniz olduğunu söyleyin."), the German card
  stays German. Behind segments accent, current brand, ahead line, as today.
- **Partner bubble**: name + avatar initial, the line plays; at A1-B1 the German text appears with the audio (as a
  subtitle, not before). B2-C1: audio only, with a quiet "Text anzeigen" link once per line, its use logged for the
  teacher (real B2/C1 exams have no text; understanding speech is part of the skill).
- **States**: Partner spricht (bubble animates), Ihr Zug (recording dot + clock + "Fertig"), Partner überlegt (three
  dots in the bubble, clock paused, no spinner text beyond the name, e.g. "Frau Schulz überlegt ..."). The answer clock
  only runs while the candidate speaks, as today.
- **Failures**: partner audio fails twice -> its text is shown (today's D7); network lost -> today's retry screen;
  live engine slow or failing -> scripted line, invisible to the candidate; mic fails -> today's typed answer path.
  A single short notice in yellow-soft, never a technical message.
- No score, no "goal met" marker, no correction is ever shown to the candidate.

## 7. Grading data

Stored per turn on the item response (extends `answer.turns`, server-written as today):
- partner moves: text as spoken, move type, source (`LIVE` or `SCRIPT` + reason), TTS audio key and ms, served-at time,
  `ai_runs` id, whether "Text anzeigen" was used;
- candidate: the turn recording (media asset), batch Scribe transcript with word timestamps (existing `transcripts`),
  the realtime transcript only as a hint, start and end times;
- the model's `goalMet` per turn, stored for the teacher panel only.

`rubric-grading.ts` already reads a dialogue as `exchange: { partner, answer, typed, empty }[]`. It becomes one entry
per move (a REPROMPT is its own partner line), the grader prompt adds "the partner is a live computer partner that may
rephrase or repeat; judge only the candidate", and the S_DIALOGUE rubric is unchanged. The teacher panel
(`dialog-view`) shows the exchange with the partner's audio, the candidate's audio, the transcript, and the goal
markers. AI only proposes; the teacher decides, as today. The full-session recording also holds both voices.

## 8. Rollout

- **Flag**: env `DIALOG_LIVE_PARTNER` = `off` (default) | `on`, plus `DIALOG_LIVE_PARTS` (e.g. `A2:S3,B1:S3`). The
  choice is made when the item is served and stored on the item response, so a reload never switches modes mid-part.
  With the flag off nothing changes. Kill switch: setting `off` affects only parts not yet started.
- **First sets**: A2 S3 and B1 S3 ("plan together"; 3 reviewed sets each). Then A1 S3, B2 S1/S3, C1 S1/S4, and the
  follow-up parts B1 S4/B2 S4 last (they need the S2 transcript in time).
- **Content work**: add `goal` and `doNow` (5 languages) to each live set; re-voice scripted lines with the ElevenLabs
  voice; the existing blind review stays and covers the fallback script.
- **Verification**:
  1. Unit tests: validator (caps, German only, meta words, answer leakage), injection corpus (about 20 answers per
     level in de/tr/en), flow reducer with the new "thinking" phase.
  2. Simulation script `teil:dialog-sim`: Gemini plays candidates per level and persona (cooperative, contrary,
     silent, off-task, Turkish, English, injection, help-seeking) against the real engine offline; report goals
     reached, fallback rate, caps held, every partner line. A teacher (Halil Bey) reads 10 transcripts per part.
  3. Latency on the review server from Turkey: p50/p95 from VAD commit to first audio; target p50 under 1.5 s, p95
     under 2.5 s; above that, consider C.
  4. Chrome review server click-through in two UI languages, and a real iPad Safari run (speaker, no headphones).
- **Cost guard**: count TTS characters and Scribe seconds per exam in `ai_runs`; alert at 80 % of the Creator quota.
- **Effort** (agent-hours, estimate): partner engine, prompt and validator 8; realtime STT token route and client with
  fallback 6; ElevenLabs TTS provider, level speed, re-voicing 4; DialogTask UI (step bar, doNow, bubble, thinking,
  text link) 6; set schema `goal`/`doNow`, translations, checks 5; grading and panel exchange 4; tests and simulation
  script 7; Chrome, iPad and latency verification 5. About 45 agent-hours, plus the teacher's transcript review.

## 9. Open risks

- Latency of B is an estimate until measured; the silence threshold adds 1.2-2.5 s by design.
- A live partner makes candidates' exams differ in wording (goals and turn count stay equal).
- Scribe Realtime model naming differs across docs (`scribe_v2_realtime` vs "Scribe v3 Live"); confirm at build time.
- Creator credit cost per Flash character not verified; measure on the first 20 exams.

## Decisions for the user

1. **Live wording instead of the fixed script** (reverses ledger 8 for dialogue parts; goals and turn count stay
   fixed). Needs İhsan Bey's OK. Recommendation: yes, with the script kept as per-turn fallback.
2. **Architecture**: B (own loop: Scribe Realtime + Gemini + ElevenLabs Flash TTS) over the ElevenLabs Agent.
   Recommendation: B now, C only if measured latency is too slow.
3. **Partner text at B2-C1**: audio only with a one-time, logged "Text anzeigen" per line (A1-B1 always show text).
   Recommendation: yes.
4. **Partner voice**: move dialogue partners to one ElevenLabs German voice per gender and re-voice the fallback
   lines. Recommendation: yes (Hören stays on Gemini TTS).
5. **Pilot scope**: A2 S3 and B1 S3 on the review server first, then live behind the flag after your "canlıya al".
   Recommendation: yes.
6. **Plan**: stay on ElevenLabs Creator and watch the quota (B uses TTS characters, not agent minutes).
   Recommendation: stay; upgrade only when the alert fires.

## Implementation (2026-12-11)

Code: `src/lib/exam/teil/live-dialog.ts` (flag, level profiles, answer classifier, fixed lines, prompt, validator),
`src/lib/exam/teil/live-dialog-steps.ts` ("Now: ..." lines of the six pilot sets in five languages),
`src/server/dialog-live.ts` (one move: model, validator, voice, script fallback), `src/lib/exam/dialog-tts.ts`
(ElevenLabs Flash, content-addressed mp3), `serveDialogTurn` / `liveMoveText` in `src/server/dialog-turn.ts`, the
`dialog/text` route, `DialogTask.tsx` (step bar with "Now", line text at A1-B1, "Show text" at B2-C1, "Done", automatic
end after silence), `dialog-view.ts` (moves, goal marker), migration 0039 (`ai_purpose` DIALOG_PARTNER),
`pnpm teil:dialog-sim`.

Where the build differs from the text above:
- STT is the existing batch Scribe call on the uploaded turn recording (the fallback of section 5); Scribe Realtime is
  not built. The browser ends a turn on the level's silence from the proctoring microphone meter, or "Done".
- `answer.turns` holds one entry per move (a step has one move, or two with a repeat, reprompt or redirect); at most
  `LIVE_EXTRA_MOVES` (2) extra moves per dialogue, one per step; a "Wie bitte?" repeat uses that same budget. The
  section clock of a flagged part adds the extra moves' answer time and 4 s per step (`liveReserveSeconds`).
- No generated or pre-voiced CLOSE line: after the last step the server answers `live.end` and the screen shows the end.
- Sentence cap: the level's cap or the reviewed scripted line's own count, whichever is larger, and a first reaction
  sentence of up to 7 words is not counted (the spec's 1-2 sentences at A2 rejected the reviewed script itself).
- Register: the partner follows the set's `rubric.register`; all six pilot sets are "du", so the partner says "du".
- "Super/toll/prima/perfekt" after "ist/sind/klingt/..." is turned into "gut" before the check; other praise fails it.
- Scripted lines of a live dialogue are voiced with the same ElevenLabs voice on first use (cached), not re-voiced at
  import; when ElevenLabs fails, the script's own Gemini clip plays.
- The panel shows the moves, the goal marker and "Show text"; the partner's audio is not yet playable in the panel.

Switch on: `DIALOG_LIVE_PARTNER=on` and `DIALOG_LIVE_PARTS=A2:S3,B1:S3` in the server environment, restart. Optional:
`DIALOG_LIVE_BUDGET_MS` (default 2500), `DIALOG_LIVE_MODEL`, `ELEVENLABS_DIALOG_TTS_MODEL` (default
`eleven_flash_v2_5`), `ELEVENLABS_DIALOG_VOICE_FEMALE` / `_MALE`. Off: remove `DIALOG_LIVE_PARTNER` (dialogues already
begun live stay live; new ones are scripted).

### All nine parts, one voice (2026-12-15)

User: "hepsi dinamik olsun, sorunları düzelt" (every dialogue part live, fix the problems; the owner heard "a woman
speaks, then a man comes").

- **One conversation, one voice.** Before, a line whose ElevenLabs call failed played the script's Gemini clip and the
  next line went back to ElevenLabs, so one dialogue could alternate engines line by line. Now every line of a live
  dialogue, scripted fallbacks and fixed lines included, is voiced by the one live voice its first line used
  (`dialogLive.voiceId`, kept even when the configured voice changes mid-dialogue). When that voice fails, the failing
  line plays the script's own clip and the dialogue switches for good (`dialogLive.voice = "SCRIPT"`): every later move
  is the script's line of its step with its own clip (alternative by the old rule; a "Wie bitte?" replays the clip; no
  model call and no fixed lines, which could not be voiced in the script's voice; fallback reason `SCRIPT_VOICE`). A
  dialogue is heard in one voice, or in the live voice and then the script's, never alternating. The browser has no
  audio of its own: a failed or slow turn request is asked again and gets the stored move, as does a reload.
- **German voices.** Defaults are two native German voices of the ElevenLabs library (labels: accent standard, de-DE,
  German verified on Flash v2.5, no custom rate): "Susi - Effortless and Confident" (`v3V1d2rk6528UrLKRuy8`, female)
  and "Mark - Interesting and Fun" (`fzqS9sNPYJhLlhsfDm0l`, male). The account's text-to-speech endpoint resolves both
  without adding them (checked with a request that makes no audio); not yet chosen by ear. Matilda and Daniel were
  English voices with German verified only on Multilingual v2.
- **All parts.** The "Now: ..." lines are no condition for going live any more (written for all 26 dialogue sets now);
  the flag alone decides. The validator lets B2/C1 topic words through ("Modell", "Punkte", "Noten", "Bewertung",
  "System" alone; grading phrases such as "gute Punkte" or "Ihre Note" still fail), accepts a closing request in place
  of a question ("Fassen Sie bitte ... zusammen."), and refuses "richtig" only as a verdict. Every scripted line of the
  26 sets passes it.
- **Follow-up parts (B1 S4, B2 S4).** The partner gets the presentation the part follows: the task card of the S2 item
  served earlier in the same section run and its transcript (or typed answer). With a transcript the model opens the
  dialogue with a question tied to it and every later prompt carries it. Without one yet (the batch job had no time),
  the first question is the scripted one and the S2 recording is transcribed in the background (stored like the batch
  job's), so the later questions usually have it. What the partner does not get: the presentation's slides beyond the
  task text, anything said in S3, and the transcript when it is still not done by the second move (then only the task).

Switch on all parts: `DIALOG_LIVE_PARTNER=on` and
`DIALOG_LIVE_PARTS=A1:S3,A2:S3,B1:S3,B1:S4,B2:S1,B2:S3,B2:S4,C1:S1,C1:S4`.
