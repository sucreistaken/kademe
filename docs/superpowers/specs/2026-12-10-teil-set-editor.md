# Teil set editor in the panel (2026-12-10)

Owner, 2026-12-10 (translated): "Forget the second teacher review. Open an area where I can play with the questions
myself, the existing ones too. We will fix them ourselves." The scope below was decided by the lead in the round brief;
this note records how it is built.

## What the owner can do

- On a set page (`/exam/bank/teil/<setId>`) a user who may approve bank content (`bank:approve`: OWNER and MANAGER;
  a REVIEWER cannot) sees "Edit" on the newest version of any set: official, publisher, school or AI. It opens
  `/exam/bank/teil/<setId>/edit`.
- Editable: the set instruction; each stimulus title and, for a reading text or a writing info card, its body (with a
  help line for the presentation syntax and a live preview drawn by the candidate's own `PassageBody`); each stimulus
  picture's alt text, its `card` placement (a select of the text's card headings), removing it and adding a new one
  (converted as the import converts: EXIF-rotated, at most 1200 px wide, webp 78); each item's prompt, its option,
  statement, row and target texts, a cloze gap's choices, a word bank's spare words, and its answer key (the correct
  option, R / F / N per statement, the pairs, the gap answers, the accepted short answers).
- Read-only, said on the page: the number of items, gaps, options, rows, targets and statements, item types, points,
  recordings and transcripts (voicing needs the TTS pipeline), item pictures, writing and speaking rubrics and steps.
  A gap text keeps its gap markers: the prompt may change around them, not the markers. A dialogue set (DIALOG) is not
  edited at all: its blind review covers the whole set file (`dialogReviewProblems` compares the file hash), so any
  change would need a new review; the Edit action is shown disabled with that reason.

## Save is an import of a changed set

- The editor sends a patch (only the fields above, by row id). The server loads the stored rows of the version being
  edited, applies the patch to a copy (every other field, `content` and `key` included, stays byte for byte), and
  rebuilds the set as a set file (`fileOfRows`): stimulus refs `s1`, `s2` ..., pictures and recordings named by their
  storage keys, `answerSource` "panel".
- That file goes through `decideTeilFile`, the import's own decision: the template checker (`checkTeilSet`), the item
  rules (`itemProblemLines`, with MC2's two options) and `planSetImport`. Differences from a file import, each because
  the panel cannot know what the file knew: the blind-solve gate is off (`allowUnverified`, the owner is the reviewer);
  `waive` is the set of item problem codes the stored version already has (plus `FORMAT_NOT_IN_PART` for an unserved
  official set), which is never more than its file waived; a teacher-retired newest version may be edited (`revive`).
- A refusal returns every reason; the page shows each next to its field in plain words (item problems through the
  bank's `bankTools.p_*` sentences, a text's word count through its own sentence, anything else as a list).
- Accepted: one transaction writes version + 1 of the same key, `APPROVED`, with `edited_by` and `edited_at`, new
  stimulus and item rows (copied: audio keys, lengths and plays, origin, difficulty, points; no seed key, no course
  form), and retires the old version's set row and items. Rows are never edited in place. The newest row of the key is
  locked first and must still be the edited version, so two saves at once cannot both win.
- An AI set's edited version carries the editor's review (`FINE`, by him, now) so it does not return to the review
  queue; other sources keep no verdict, as imported.
- A school set (`SCHOOL`) tags rows of the school's own bank and course test forms. Its edit leaves those rows alone (no
  item is retired; the old engines, the bank screen and the course tests keep them) and writes Teil-only copies:
  `inBankPool()` lets a SCHOOL set's rows through only while the set was not written in the panel (`edited_at` null).

## History and restore

- The set page says "Edited in the panel by X on date" for a version written in the panel.
- Every older version's page offers "Restore this version": the old rows are written again as version + 1 (a panel
  write, `edited_by` / `edited_at` set, its content hash copied: same content), the current newest version retired.
  The existing teacher restore (`restoreTeilSet`) stays for its own case (a retired newest version).

## The import keeps panel edits

- `pnpm teil:import` refuses a changed file for a key whose newest version was written in the panel:
  `EDITED_IN_PANEL: edited in the panel on <date>; import with --overwrite-panel-edits to replace the panel's version`.
- A file unchanged since the import the panel edit started from (its hash equals the newest version not written in
  the panel) is kept, like an unchanged file is skipped: the report lists it as `KEEP`.
- `--overwrite-panel-edits` imports the file as a new version over the panel's.

## Running and finished sittings

A section freezes its item ids when it starts (`section_runs.item_plan`, `planTeilSection`), and each served item is
frozen whole into `item_responses.item_snapshot` (`buildSnapshot`, read by id with no status filter). A save writes new
rows and never changes the old ones, so a planned or served item keeps the old version's text and key; only a section
that starts after the save draws the new version (`loadServableSets` reads APPROVED sets, newest per key). The
candidate's exposure is per key (`teilSetsSeenBy`), so an edited set still counts as seen.

## Schema

Migration `0037_teil_set_edits`: `teil_sets.edited_by` (uuid, users, on delete set null) and `teil_sets.edited_at`
(timestamptz). No backfill: every existing row is an import or an audit tag.
