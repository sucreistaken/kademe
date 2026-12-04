# Teil exam system: official sets, fixed parts, 200-point result (2026-12-04)

The owner sent a blueprint (`Campus_German_Academy_Pruefungssystem_A1_C1_v2 (1).json`, in the user's Downloads, not
in the repo; called "the JSON" below) and a Drive folder of official exam material (`Prüfungsmaterialien`, folders
per level and provider; on 2026-12-04 it held two Prüfungsziele PDFs, the upload was still running). After a call
with the owner the user pasted the meeting notes and ruled on every open point. Status: APPROVED by the user on
2026-12-04 ("tamam ... öyle onayla"); no implementation plan written yet.

## Why

- Owner: "Lesen 1'imiz belli değil, Lesen 2'miz belli değil ... uygulanandan ne almak istediğimiz belli değil."
  Today a section is a random mix of formats; no part has a fixed text type, task type or measured skill.
- Meeting note: C1 results flatter candidates because texts are short. Measured in the seed bank: C1 reading
  median 245 words, longest 569; the JSON asks 750-1000 for C1 L3.
- The fix is a fixed part ("Teil") template per level, filled first with real exam sets, later with AI sets
  written to the same template.

## Ledger (the user's words, then the decision)

1. "atılan jsonu baz al", twice for the two contradictions: the JSON wins. C1 L1 stays heading matching although the
   meeting said otherwise; levels are A1-C1, C2 is not part of the new system.
2. "soruları alıp direkt koy onayını aldık bi problem yok": official Goethe/telc/ÖSD/TestDaF sets go into the bank
   verbatim. This overrides the bank's originality rule for these sets only. The JSON itself says original-only
   (`bank_design.source_use_policy`); the owner's ruling stands, the conflict is recorded here.
3. "ilk önce o soruları direkt alacaz sonrasında ... AI bankadaki örneklerden güncel konuları üretecek": order is
   official sets first, AI sets second.
4. "sesi olmayan hörenlara transkriptini bulabilirsen direkt google tts ile üret": Hören with a recording uses the
   recording; without one but with a transcript, the audio is made with Gemini TTS; with neither, the set is skipped.
5. Five independent modules (Lesen, Hören, Sprachbausteine, Schreiben, Sprechen), each split into its Teile; a
   candidate can sit one module alone.
6. "mevcut sınavlar zaten güncellenecek ... yeni yapı diğerlerinin yerini alacak": the Teil structure replaces how
   the existing exams are built; it is not a fourth exam beside them.
7. "2. aşama direkt canlıya alalım en son halil kontrol eder": AI sets go live without waiting for approval; Halil
   Bey reviews afterwards. This reverses, for this work, the standing rule that no AI item reaches a candidate
   unapproved. His "enough for this level" remains the acceptance test.
8. "karşılıklı konuşma muhabbeti jsonda yazdığı gibi olsun google tts var zaten": dialogue speaking tasks get a
   scripted partner voiced by TTS, with the JSON's fixed scenario branches.
9. "süre jsonda yazana bir bak ama sen ne kadar uygun görüyorsan onu ver": durations are the lead's call.
10. "bizim öncelik soru bankamızda": the bank comes first.
11. "soruları değiştirme, soru kalitesi kalsın; JSON'daki bazı kurallar değişebilir, önemli olan sorular ve
    methodology": where an official part and its JSON part disagree (format, unit count, plays, length), the
    official set is kept untouched and the template part is corrected to the official exam. Example: the JSON
    wants B1 H1 as MC3, its source telc B1 Hören 1 is Richtig/Falsch, so B1 H1 becomes Richtig/Falsch. The type
    of a part stays fixed for every candidate, which is what the owner asked for.

## The template

One code constant, generated from the JSON and then owned by the repo (the JSON file is not read at run time):
`level x part` for A1-C1 with parts L1-L3, H1-H3, SB1-SB2, W1-W3, S1-S5 (71 parts). Per part: skill, components
(`format` and unit count, e.g. B1 L3 = 6 TF + 6 MC3), input spec (words per text, clip seconds, plays), minutes,
measured skill (`diagnostic_focus`), raw maximum, and the official exam parts that feed it (`reference_mapping`,
e.g. B1 L1 <- telc B1 Lesen 1; B1 L3 <- Goethe B1 Lesen 1, 2, 5). The extracted table is in the 2026-12-04 session
scratchpad (`teil-table.txt`); the builder regenerates it from the JSON.

The parts are hybrids: one JSON part can be fed by parts of different providers, and one JSON part can need two
or three official sub-sets (C1 L3: true/false/not given + sentence gaps + MC3). Eight parts name a primary source
that is an adaptation or has no official counterpart (A1/A2 SB1-SB2, B1 H1, B2 S4, C1 L1, C1 W3).

**Correcting the template (ledger 11).** The JSON is the starting point; the intake run settles each part. When
the mapped official part has another format, count, play rule or length, the template part takes the official
values and the change is written to a correction table in the spec folder (part, JSON value, official value,
source). When two providers feed one part with different formats, the JSON's primary source decides and the other
provider's sets stay in the bank unserved. Parts with no official counterpart keep the JSON values.

## Bank: sets

New entity **Teil set**: a stimulus (or stimulus group) with its questions, served whole, never split.

- Fields: level, part id, component format, source (`OFFICIAL` = a provider's own model or practice set,
  `PUBLISHER` = a practice book written to an exam's format, `SCHOOL`, `AI`), provider and source reference
  (file, exam part), license note, version, status (the existing item statuses). Items and stimuli point at their
  set and carry an order inside it. `course_form` / `course_order` are the model to generalise.
- Stimuli gain pictures (adverts, signs, forms) and accept an uploaded recording in the existing audio columns.
  Picture answer options already exist for catalog pictures; they are extended to imported pictures, so official
  A1/A2 sets with picture options are imported, not skipped. A TTS script stays optional; the listening lock covers TTS
  scripts only.
- An official or publisher set is never edited to fit. After the template is corrected (above) the template is
  binding for AI sets in every field, and for official sets in format only; their counts and lengths are theirs
  (scoring is a ratio per skill, so a different count does not distort the result).
- Tests: a template test replaces the per-text rules of `bank-quality.test.ts` for set content (word range, plays,
  format allowed at the level, units). `bank:originality` skips `OFFICIAL` sets and still guards everything else.

### Intake of official sets (phase 1)

Offline, per source file, outside the repo like `kademe-kaynaklar`: PDF to text and page images; each official part
is transcribed into a set (text as text, picture material as cropped images, the key from the official Lösungen,
the transcript from the booklet). Transcription may use a model; no question, text or key is written by a model.
Scope: everything the owner puts in the Drive folder plus the files on disk. A set is imported when its level and
format map to a template part (directly, or through the JSON's `reference_mapping`); material that maps to no
part (DTZ, ECL, DTB, DSH tasks without a counterpart) is listed in the report and left out.
Each set is then solved blind against the official key; a mismatch blocks the set. The run writes a report: sets
imported per level and part, sets skipped and why (no audio and no transcript, unreadable scan, no key). Imported
sets are `APPROVED` (ledger 2). The first run uses the 24 official files already on disk
(`~/Desktop/Projects/kademe-kaynaklar`), the Drive files when the upload is complete.

### Existing bank

Every current item is checked against the template. Content that fits a part is tagged into a `SCHOOL` set (the
cloze and word-bank texts become SB1/SB2, which also covers A1/A2 Sprachbausteine). Texts too short for their level
move to the level whose part they fit, or are retired. C2 items are retired from serving. Single-sentence grammar
items are not served by Teil exams. The list of moves goes to the user before it is applied.

All of this is tagging for Teil draws only. No status changes while an old engine still draws the item: the
current placement (including its C2 texts) and the Zwischentest keep their content until they are switched over.

### AI sets (phase 2)

Input: one template part, two or three official sets of that part as examples, a current topic. Output must pass
the template test, the blind solve and, for Hören, the no-script guess check. A passing set is `APPROVED` with
source `AI` and is served at once (ledger 7). The bank gets a "review after the fact" list per level and part;
Halil Bey marks a set fine or retires it. The first target is three sets per part.

**Stock rule.** A module is offered at a level once every one of its parts has at least one approved set; the
invite wizard names the empty parts otherwise. Verification and the Abschlusstest switch per level and module as
stock arrives, so step 4 does not wait for step 5. A candidate who has seen every set of a part gets the one seen
longest ago.

## Exam

One exam form for everything: **level + modules**. The engine draws one set (or the sets the components need) per
part, in JSON order, avoiding sets the candidate has seen. Lead: build it on the course-test machinery (ordered
fixed plans, raw points, rubric proposals confirmed by a teacher, German report), not on the blueprint sections.

| Today | Becomes |
|---|---|
| Level verification | Teil exam at the claimed level, modules selectable; result passed / not passed by the scoring below |
| Abschlusstest A1-B2 | Teil exam at that level (C1 added); Halil Bey's written forms stay in the bank as `SCHOOL` sets |
| Zwischentest | Unchanged for now: the JSON defines no half-level exam (open point 1) |
| Placement | Lead proposal: keeps its job (find the level, A0-C1) but draws only Teil sets, short parts first, across neighbouring levels. Built last; the current placement keeps running until then (open point 2) |

**Clock:** one clock per module, the sum of its parts' JSON minutes (A1 105, A2 138, B1 196, B2 221, C1 263
minutes for all five). B2 and C1 run as two sittings on one invitation: Lesen + Sprachbausteine + Hören, then
Schreiben + Sprechen; the second sitting repeats the device and identity check.

**Formats:** already there: MC3, matching with spare options, true/false (and "not in the text"), sentence gaps,
MC cloze, word bank, free writing, recorded speaking with preparation time, per-clip play limits. To build: the A1
form (five typed fields, 2 points each, key-scored inside Schreiben), accepted-variant lists for short answers
(the teacher's "accept as correct" stays), several timed sub-questions inside one speaking task, five speaking
tasks at C1, and the dialogue.

**Dialogue (ledger 8):** a fixed number of turns. Each turn: a partner line as pre-made TTS audio, then the
candidate's recorded answer. Where the scenario branches, the next partner line is chosen from the transcript of
the answer; if that takes longer than a few seconds or fails, the default branch plays. Every candidate gets the
same number of turns. Grading uses the JSON's dialogue rubric on the whole exchange.

Lead: official sets supply the task card only, so partner lines and branches are written in phase 2 (a model
drafts them from the card, at most two branches per turn). Follow-up tasks (B1 S4, B2 S4) use fixed generic
questions that fit any presentation. Choosing a branch needs a transcript during the exam; today transcription is
a batch job, so the dialogue adds a direct call for one short answer.

## Scoring and result (from the JSON)

- Objective: 1 point per unit, no negative marking, form fields 2. Productive: each criterion in bands 0-4, weighted
  (`rubric_weights_percent`), AI proposes and a teacher confirms as today.
- Per skill: `raw / raw max x weight`, weights L 40, H 40, SB 20, W 50, S 50 = 200. Pass: every sat skill at its
  minimum (24, 24, 10, 30, 30) and total >= 140; bands 140 Bestanden, 160 Gut, 180 Sehr gut. Decisions on unrounded
  values, one decimal on screen.
- Fewer than five modules (lead): the same rule in proportion. Every sat skill at its minimum and the sum at 70 %
  of the sat maximum (140 / 200); bands at 80 % and 90 %. One module alone therefore needs 70 % of that skill.
- An invited module that was never sat (the second sitting of B2/C1 not taken) leaves the result open, with the
  sat skills shown; the teacher closes it as a partial result or as not passed.
- The Abschlusstest keeps its class recommendation (next level, L.2, L.1, the level below, Schwerpunkt), computed
  from the total percentage with today's bands.
- Result page, German report and student copy show skill scores, total and passed / not passed. Placement keeps
  CEFR levels. The CRM API keeps its fields (`reached` = passed) and gains the scores; an invitation created
  through it gets all five modules. The API is switched off in production, so no consumer changes today.
- Per part: correct / wrong / blank and the part's measured skill, so the report says what was weak
  ("Lesen 2, selective reading"), with the JSON's caution that one sitting is not a diagnosis.

## Order of work

1. Template constant, set model and migration, template test.
2. Intake tool; first import from the files on disk; then Drive.
3. Audit and retagging of the existing bank.
4. Teil exam engine, scoring, result and report; verification and Abschlusstest switch to it.
5. AI set generation with the after-the-fact review list.
6. Dialogue speaking.
7. Placement on Teil sets.

Each step ends tested and checked in Chrome on a review server; nothing goes live without the user's "canlıya al".
Old invitations keep their snapshots and finish on the old engine.

## Not in this work

The JSON's psychometric pilot (item statistics, standard setting, equating), its target of 20 forms per level,
practice mode and provider simulation, two independent raters, an appeals channel.

## Open points (lead's choice stands until the owner says otherwise)

1. Zwischentest stays as it is.
2. Placement on Teil sets as proposed, top result C1.
3. Existing C2 items are retired from serving, not deleted.
4. Official sets are served as approved content without a licence on file (ledger 2).
5. Dialogue branching falls back to the default branch on any delay.
6. Partial exams pass at 70 % of what was sat, plus each skill's minimum.
7. Publisher practice books count as importable material next to the providers' own sets.
