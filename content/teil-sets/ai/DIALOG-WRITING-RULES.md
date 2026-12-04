# Writing dialogue sets (read fully before starting)

Campus German's Teil exams have nine dialogue parts. In each the candidate talks with a recorded voice that follows a
fixed script: the partner's line plays once (made in advance by TTS), then the candidate's answer is recorded for a
fixed number of seconds; the partner's next line is chosen from what the candidate said. You write the dialogues for
ONE level, three per dialogue part of that level. Owner rulings, not to be reopened: scripted partner, the same number
of turns for every candidate, at most two lines per turn (a default and one alternative), the default plays whenever
the answer cannot be read in time, one rubric rating (S_DIALOGUE) on the whole exchange, AI sets go live at once and a
teacher reviews them afterwards. A weak dialogue reaches real candidates: write like an experienced writer of Goethe /
telc / ÖSD speaking tasks. K = ~/Desktop/Projects/kademe-kaynaklar, REPO = /Users/sucreistaken/Desktop/Projects/recruitement.

Read first: `REPO/docs/TEIL-SETS.md`, sections "The set file", "DIALOG" (the whole example) and "AI sets".

## 1. What a dialogue is here

- One set = one `SPEAKING_PROMPT` item. `content.dialog` is what the candidate may know (the partner's name, the
  seconds of each turn); `key` (`kind: "DIALOG"`) is the script, which the candidate never sees: the voice and per turn
  a default `line` and at most one `alt` (a line with a phrase rule, `when`).
- Turn k: the partner's line of turn k plays, the candidate answers. Turn k+1 plays its alternative when the
  alternative's rule matches the answer to turn k, otherwise its default. The default also plays after silence, after
  an answer the transcriber did not return within about four seconds, and after any failure. So the default line must
  fit after ANY reasonable answer; most candidates will hear defaults only.
- Every turn's line asks or prompts something; the last line too (the candidate answers after it).
- The shape of each part binds every set (the import refuses anything else):

| Part | Turns | Preparation (s) | Seconds per turn | Alternatives | Words per line | Follow-up of | Template minutes |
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

  `content.thinkSeconds` = preparation, every `turns[].answerSeconds` = seconds per turn, `answerSeconds` = their sum,
  `maxTakes` 1. Count the words of every line (default and alternative); the check counts whitespace-separated tokens
  that contain a letter or digit.
- What each part measures (template focus; the primary source in brackets):
  - A1 S3: questions and requests in everyday situations; interaction, reacting, asking (Goethe A1 Sprechen 2/3).
  - A2 S3: a joint activity with two constraints; proposing, negotiating, deciding together (Goethe A2 Sprechen 3).
  - B1 S3: a joint plan with constraints; proposing, objecting, agreeing (Goethe B1 Sprechen 1).
  - B2 S1: a short information conversation; explaining a need, answering questions (ÖSD B2 Sprechen 1).
  - B2 S3: discussion and problem solving; counter-argument, negotiation (Goethe B2 Sprechen 2).
  - C1 S1: a phone or service conversation; register, quick reaction (ÖSD C1 Sprechen 1).
  - C1 S4: discussion with a follow-up question and a counter-argument; interaction, justification (Goethe C1 Sprechen 2).
  - B1 S4 and B2 S4 (questions about the candidate's own presentation) are written: `ai/b1/` and `ai/b2/`
    `s4-dialog-rueckfragen-1..3`. Do not write more.

## 2. The card

- German, Sie-form instruction. The card (`prompt`) gives the situation, the candidate's role, the partner's role and
  name, and 3 to 5 points to cover (or the constraints to negotiate). Never a model answer, never the partner's lines.
  `instruction` is one short sentence ("Planen Sie mit Jonas einen Ausflug."). `studentPoints`: 3 to 5 short German
  phrases without answers ("einen Termin finden").
- A card the school writes: you write it. Before writing a part, read the official card sets of your level and part
  in the bank if there are any (grep `K/sets` for `"level": "A2"` and `"part": "S3"`): copy the METHOD (what the
  candidate must do, how the constraints work), never the content.
- An official card (only where the lead says so; today A2 S3 and C1 S1 have imported cards): copy nothing by hand.
  The card set must already be in the bank. Start the dialogue file as a copy of the card's set file (`cp`) in the
  same folder of `K/sets`, named `<card file name>-dialog.set.json`; change `key` to `<card key>-dialog`, `format` to
  `DIALOG`, add `"card": { "set": "<card key>" }`, remove `waive` and `blind`, and replace the item's `content`
  (keep `images` exactly), `key`, `rubric` and `skillTag`. Leave `prompt`, `instruction`, `source`, `provider`,
  `sourceRef` and the picture paths untouched: the import refuses the dialogue unless they equal the card set's
  (`CARD_MISMATCH`). For an A/B card pair the candidate gets card A (the file you copy) and the partner's lines follow
  card B: add `"partnerSet": "<card B key>"`.

## 3. Lines

- Natural spoken German at the level, one speaker, inside the part's words per line. A1/A2: short main clauses and
  everyday words; B1: everyday and work topics, simple subordinate clauses; B2: arguments and nuance; C1: precise,
  register-aware.
- No stage directions, no brackets, no abbreviations ("z. B."), no digits (write "halb drei", "zwölf Euro",
  "zweitausendzwanzig"), no colon, no quotation marks, no slash: the voice reads them badly. The content test refuses
  digits, colons, brackets and similar characters.
- Every line asks or prompts something the candidate must answer, the last line too. The partner never does the
  candidate's job: no full list of proposals, no decision on the candidate's behalf, no summary for them.
- Where the card makes the candidate ask something, the next line answers the expected question in a way that still
  works if the candidate asked something else ("Das Kino fängt um acht an, und die Karten kosten zehn Euro. Passt dir
  das?" answers both "Wann?" and "Wie teuer?").
- A default line that fits any answer:
  - Open with a neutral acknowledgement that neither judges nor repeats the answer: "Okay.", "Gut.", "Verstehe.",
    "Danke.", "Ach so." Not "Super Idee!" (wrong after a refusal), not "Dann treffen wir uns um drei." (the candidate
    may have said four).
  - Then move the task forward with something from the partner's side: their own constraint, the next point of the
    card, a new question. "Am Samstagvormittag muss ich aber arbeiten. Wann wollen wir uns treffen?"
  - Never presuppose a decision the candidate may not have made ("wenn es am Sonntag regnet" after a turn where the
    candidate could have chosen Saturday: write "am Wochenende").
  - Read every default after three answers: a full cooperative one, a refusal or other proposal, and "weiß nicht".
    It must make sense after all three. The review tests exactly these kinds (lead decision 2026-12-04): it does not
    test requests to repeat, questions back or answers that settle a later turn early, because the candidate is told
    that the voice follows a fixed conversation. Do not spend alternatives on those cases.
  - Keep the partner's own limits out of the candidate's way: say the limit in the same line that asks ("Am Samstag
    muss ich arbeiten. Wann hast du am Sonntag Zeit?"), never in a later line where an earlier answer may already
    have broken it.

## 4. Alternatives and their rules

- Never on turn 1, never in B1 S4 or B2 S4. A1 and A2: one or two turns with an alternative; B1, B2 and C1: two or
  three. A turn without a natural fork gets no alternative.
- Choose the alternative for the one clearly different answer after which the default would sound wrong, the most
  likely one at that point: a refusal ("Nein, das geht nicht"), a counter-proposal, "ich weiß nicht / entscheide du",
  a misunderstanding, the candidate offering what the partner said they lack. One alternative per turn, never a
  second one.
- The alternative reacts to that answer and then asks the same next question as the default, so turn k+2 fits after
  either line and the conversation keeps its length.
- The rule `when`: `any` holds 4 to 12 lower-case phrases; the rule matches when one of them occurs in the answer as
  whole words and no `none` phrase occurs. `ä ö ü ß` and `ae oe ue ss` are read the same, punctuation is ignored. A
  phrase ending in `*` takes its last word as a stem ("vorschlag*" matches "Vorschlag", "Vorschläge" is NOT matched
  because "ä" becomes "ae": add "vorschlaeg*"). Write what candidates and the transcriber produce: "keine ahnung",
  "weiß nicht", "egal", "entscheide du", "geht nicht", "kann nicht", "lieber*", "keine lust".
- Use `none` for negations that flip the meaning: a refusal rule with "problem" needs `none: ["kein problem"]`; a rule
  for "auto" needs `none: ["kein auto", "ohne auto"]`. Avoid one-word phrases that also occur in cooperative answers
  ("nein" in "nein, warum nicht, gern"); prefer two-word phrases.
- Test your routing yourself before the review: write a samples file (section 7) with your own answers, at least per
  rule two answers that should trigger it, one cooperative answer that contains a trigger word, and one negated
  trigger, and run `pnpm -s teil:dialog-check <set.json> --samples <your samples.json>`. Fix the rule until every
  answer goes where you meant. Your own samples never count as the review.

## 5. Partner

- A first name for friends and colleagues ("Jonas", "Mira"), "Frau Weber" / "Herr Aydin" for service and formal
  roles; at most 40 characters; no real persons. The card names the partner.
- `voice`: female D (Leda) or A (Kore), male C (Puck) or B (Charon); the gender is by ear (`src/lib/tts.ts`).
- du or Sie as the card says: friends and classmates du at A1 to B1, services, offices and all of C1 Sie. `rubric.register`
  says which ("informell (du)", "formell (Sie)").

## 6. Rubric

- `rubric.contentPoints`: one per turn, for the grader, what a full answer to that turn does ("Schritt 2: einen Tag
  nennen, der für beide passt"). `rubric.studentPoints` as in section 2. `skillTag`: `"speaking.dialogue"`.

## 7. Files and fields

- A card the school writes: `REPO/content/teil-sets/ai/<level lower>/s<n>-dialog-<topic-slug>.set.json`, key
  `ai/<level lower>-s<n>-dialog/<topic-slug>`, `"source": "AI"`, `"provider": "campus-german"`,
  `"licenseNote": "Written for Campus German Academy with AI (Claude), 2026-12. Reviewed after the fact."`,
  `"sourceRef": { "file": "src/lib/exam/teil/dialog.ts", "exam": "Campus German Teil template", "part": "<LEVEL> S<n>, component DIALOG (<turns> turns of <s> s, <prep> s preparation)" }`,
  `"answerSource": "No key: rated by the rubric."`, `"stimuli": []`, title `"Sprechen <n>: <short German title>"`.
- An official card: section 2.
- Never write `blind`, `audioKey` or `audioMs` by hand: `teil:dialog-check --record` writes `blind`, `pnpm bank:tts`
  writes the audio after the import. No `waive` in an AI set, ever. No em-dash character (U+2014) anywhere.
- Topics: different from the topics of your level's existing sets (read `REPO/content/teil-sets/ai/topics.tsv`, do
  not edit it: the lead adds your rows from your report), adult and current, no exam-provider names, no real persons,
  no brand as the subject.

## 8. Recipe, for every set (finish a set before starting the next)

1. Write the file. Dry run from REPO (the only refusals left must be `DIALOG_REVIEW` and "no agreed blind solve"):
   `DATABASE_URL=postgresql://kademe:kademe@localhost:5434/kademe_teil pnpm teil:import "<folder of the file>" --dry-run`
2. Content test (school cards only): `pnpm vitest run src/lib/exam/teil/dialog-content.test.ts`. Everything but "has
   a recorded blind review" must pass.
3. Your routing test (section 4).
4. Blind review: `pnpm -s teil:dialog-blind <set.json> --out K/blind/dialog-<your tag>/<level lower>/<name>.blind.json`,
   then ONE sub-agent (Agent tool, `model: "sonnet"`, a model other than yours) with the brief of section 9, filled
   in. Never show it the set file, your samples or your notes.
5. If the reviewer marks every routed line and the whole card as fitting:
   `pnpm -s teil:dialog-check <set.json> --samples <the reviewer's samples.json> --record`. It writes
   `<name>.dialog-review.json` next to the set and the `blind` block into it. Do not edit either file afterwards: any
   change to the set makes the review stale and the import refuses it.
   If anything does not fit, the line or the rule is at fault: rewrite it (a more general default, a wider or
   narrower rule, another alternative) and run a FRESH reviewer on the changed set (step 4 again, new samples file).
   Never argue with the reviewer and never change their verdicts or answers.
6. Content test again (all green), then import from REPO without `--dry-run`:
   `DATABASE_URL=postgresql://kademe:kademe@localhost:5434/kademe_teil pnpm teil:import "<folder of the file>"`
   Do not run `pnpm bank:tts`: the lead voices every new dialogue at once (`pnpm bank:tts --dialog-only`).

## 9. The reviewer's brief (copy into the sub-agent's prompt, fill in the <...>)

> You review a dialogue for a German speaking exam, blind. Read only `<path>.blind.json`: the card the candidate reads
> (`card`, `instruction`, `studentPoints`), the partner's name and the partner's default line of each turn (`turns`).
> The candidate hears a line, then answers for `answerSeconds`; `branches: true` on a turn means its line may be
> replaced by another one chosen from the answer before. Level <LEVEL>, part <PART>. Do not open any other file of this
> set or its folder.
>
> 1. Judge the card and the lines as a whole: doable at the level in the given seconds, natural German without errors,
>    every line asks something the candidate must answer, no line does the candidate's task, no line presupposes a
>    decision the candidate may not have made.
> 2. Write `<K>/blind/dialog-<tag>/<level lower>/<name>.samples.json`:
>    `{ "solver": "sonnet-dialog-review-<tag>", "overall": { "fits": <true|false>, "note": "<one sentence>" }, "samples": [...] }`.
>    For every turn except the last write two answers a real candidate at this level might give, in natural spoken
>    German at that level (small learner errors are fine): one COOPERATIVE (does what the card asks) and one CONTRARY
>    (refuses, proposes something else, or says "weiß nicht" / "mir egal"). Stay inside what a candidate does in this
>    exam: the candidate is told beforehand that the voice follows a fixed conversation and cannot answer questions,
>    so do NOT write answers that ask the partner to repeat or explain ("Wie bitte?", "Was meinst du?"), that only
>    ask a question back, that settle a later turn's question in advance, or that are silence. Each sample:
>    `{ "turn": <turn number from 1>, "kind": "COOPERATIVE" | "CONTRARY", "answer": "..." }`. <For a follow-up part
>    (B1 S4, B2 S4): imagine three different presentation topics; for every turn except the last write one answer per
>    topic (at least one COOPERATIVE and one CONTRARY among them) and add `"topic": "<the topic>"` to each.>
>    Write all answers BEFORE step 3.
> 3. Run from REPO: `pnpm -s teil:dialog-check <set.json> --samples <your samples.json>`. It prints per answer the
>    line the candidate would hear next, and what the answers still lack. If it says a line was never reached, add an
>    answer a candidate could plausibly give at that point that you think should lead elsewhere, and run it again
>    (you never see the rules; do not guess words to game them).
> 4. Judge every routed line as a teacher sitting next to the candidate would: `"fits": true` when the line can be
>    the partner's next sentence after that answer: it does not contradict what the candidate just said, does not
>    presuppose a decision the candidate did not make, and gives the candidate something to answer. A line that
>    moves on without taking up a detail of the answer still fits (add a `"note"` if you want the teacher to see
>    it). `"fits": false` with a `"note"` only when the line contradicts the answer, presupposes what the answer
>    denied, or leaves the candidate nothing sensible to say. Set `overall.fits`. Run the check once more.
> 5. Do not run it with `--record` and do not edit the set file. Report: the samples file path, every `fits: false`
>    with its note, your overall note.

## 10. Report (under 300 words)

Per set: part, topic, key, file, official card or school card, which turns have an alternative and whether the
reviewer reached it, review rounds needed (and what you changed), anything you think a teacher might not accept,
rough minutes per set. Then the import lines (`CREATE ...`) and the content test result.

## Limits

- You change no file of the repository except your new set files and their `.dialog-review.json` files under
  `content/teil-sets/ai/<your level>/`. No git commands. Never touch `kademe_platform`, never `db:reset` or `db:seed`.
- Nothing from K (official text) goes into the repository; a dialogue on an official card stays in K.
