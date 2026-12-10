# Owner feedback round, 2026-12-10: clean presentation, clean recordings, one scroll, owner editor

Source: the school owner's voice message (2026-12-08) and WhatsApp messages (2026-12-10, 01:26-01:28 and later),
passed on by the user with "do what he says, send him screenshots, ask if anything is unclear". Translated and
condensed; the interpretation of each point is the lead's and is marked as such.

## Owner points and what was built

| # | Owner point (condensed) | Interpretation | Built |
|---|---|---|---|
| 1 | The questions are fine, but texts typed from book pages carry layout leftovers: line numbers 1-54 in the text, a chart not processed and shown apart from its text ("should be in B's context"). "Adapting them to your own format is enough, but it must be clean." | Presentation may change, questions and keys never. Every set file is checked, not only the examples he named. | Presentation cleanup of all 1263 set files under a guard; card syntax; pictures inside their card; slides as cards; repeated instructions dropped. |
| 2 | (Voice message) a listening part announces a different part number ("Teil 2" heard in our Hören 3). | Every exam-narrator announcement contradicts our screen; recordings must be content only. | 561 clips re-cut, narrator removed, one play, `maxPlays` from the source. |
| 3 | "These kids may not get left/right"; no two scrolling panes; one scroll like Hören; a button back to the marked place, the last place or the top. | One page scroll everywhere. Later (user, 2026-12-10): on a computer use the width; empty sides look bad. | Two columns from `lg` inside one page scroll (no pane scrolls on its own), the shorter column sticky when it fits; back-to-text button kept. |
| 4 | "Forget the second teacher review; open an area where I can play with the questions myself, existing ones too." | A panel editor for every set, versioned, safe for running exams. | `/exam/bank/teil/<setId>/edit` (spec `2026-12-10-teil-set-editor.md`). |

## 1. Presentation cleanup (content, outside the repo)

- Guard `kademe-kaynaklar/tools/cleanup_guard.py` against the snapshot `work/sets-before-2026-12-10/`: keys, ids,
  item order, types, keys, rubrics, points and gap markers are frozen; a text field may only lose words (plus a short
  list of presentation words such as card headings, "Beispiel", "Lösung"). A QA mode allows spelling fixes and a
  reworded answer instruction, as warnings. Final run: 1263 files, 0 errors.
- Removed: line numbers, book item numbers and ranges ("Aufgaben 20-26"), page and section headings, paper wording
  ("Antwortbogen", "kreuzen Sie an"), source part references.
- Presentation syntax (docs/TEIL-SETS.md): blank-line blocks; existing card headings (`Text 1`, `Anzeige A`, a lone
  letter); `### title` for a new card; `Beispiel` card with a `Lösung:` line; a stimulus picture with `"card":
  "<heading>"` is drawn inside that card (the owner's chart example).
- Slides: presentation tasks (Goethe/ÖSD B1 Sprechen 2, 19 sets) typed as loose "Folie N:" lines are drawn as one
  card of slides (`splitSlides`, display only; the title every slide repeats is shown once).
- A prompt paragraph that repeats part of the set instruction is dropped (28 prompts,
  `tools/drop_repeated_instruction.py`). Not when the first prompt holds the whole instruction: the screen already
  hides the instruction then (`partInstructionShown`), so dropping would create the repeat.
- Owner questions found on the way (not changed): see "Open" below.

## 2. Recordings

- 561 clips in 225 set files: 560 cut to `<stem>-content.mp3` (31 re-cut as `-content2.mp3` after an audit found a
  narrator fragment at an edge), 1 already clean, 0 refused. Old recordings kept on disk.
- One play per clip, at most ~0.6 s silence at each end; `maxPlays` 1 -> 2 on 174 clips whose track held two plays.
- 15 clips had narrator lines spliced out of the middle (ÖSD B2 "Abschnitt N", telc B1 "Nummer 41", two Hueber B2
  old-format task instructions).
- 24 clips where the source plays the opening of the same dialogue as the worked example: the opening is joined to
  the rest as one conversation (`-dialog.mp3`), so the clip matches its transcript and does not start mid-dialogue.
- Every cut transcribed with local Whisper (never an external service) and checked for narrator words inside and at
  the edges. Not listened to by ear: music or room sound inside a scene stays.
- Plan file `kademe-kaynaklar/work/audio-announce-2026-12-10.tsv`.

## 3. Layout

- Reading, writing and speaking: two columns from `lg` (1024 px) inside the page's one scroll, container up to
  1280 px; the column that fits in the visible height sticks under the top bar (`split-layout.ts`, measured with a
  ResizeObserver); below `lg` one column.
- Matching whose rows are the text's cards: each row's picker at the bottom of its card, the headings list sticky on
  the right. Adverts left, situations right.
- Writing box fills the visible height beside the task. Neutral hint strings in five languages (no "text on the
  left"); tutorial narration re-recorded.

## 4. Owner editor

See `2026-12-10-teil-set-editor.md`. Migration 0037 (`teil_sets.edited_by`, `edited_at`). `teil:import` keeps a
panel-edited set (`EDITED_IN_PANEL`) unless `--overwrite-panel-edits`.

## Verification

- `tsc` clean, `eslint` 0 errors; vitest: see the STATUS entry for the final count.
- Local content DB `kademe_teil`: import 962 new versions, 230 unchanged, 71 refused (70 without an agreed blind
  solve, 1 word bank whose spare word equals an answer; the same 71 as before the round).
- Chrome (review server, fake camera): B1 reading, listening and speaking at 1366x768 and 1512 px; slides card;
  writing box; editor page loads.

## Open

- Owner questions on content (unchanged, need his word): a question naming a person the dialogue does not have
  (Cornelsen Start Deutsch 1, MT1 Hören 1 item 4); a weekday in a question that differs from the recording (MT4
  Hören 3 item 5); a Klett B1 Kurztest 4 Lesen 1 example text that is scored as an item; ELTE/Eötvös tasks that said
  "drei Bilder" were adapted to one picture; du/Sie kept as each exam has it.
- Not seen in the browser: saving an edit in the editor, RTL (ar) at the new width, 1920 px, the panel set preview
  after its change. Writing and speaking tasks in the panel set preview are still the compact review card (no slide
  card there).
