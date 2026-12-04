# Teil template corrections (ledger 11: the template bends to the official exam)

The template (`src/lib/exam/teil/template.ts`) started as the owner's blueprint v2.0-pilot. A part is corrected when
the official set of its PRIMARY source (the blueprint's `reference_mapping`) was transcribed and differs in format,
unit count, plays or length. Minutes stay as they are (ledger 9). Each row names its evidence.

## Applied

| Date | Part | Blueprint | Now | Evidence |
|---|---|---|---|---|
| 2026-12-04 | B2 L1 | MATCH 8 | MATCH 5 (5 texts, 10 headings) | telc Deutsch B2 Uebungstest 1, Leseverstehen Teil 1 (transcribed, blind solve agreed) |
| 2026-12-04 | B2 SB1 | CLOZE_MC4 12 | CLOZE_MC3 10 (one text, a/b/c) | same test, Sprachbausteine Teil 1 |
| 2026-12-04 | B2 SB2 | WORDBANK 12 | WORDBANK 10 (one text, 15 words) | same test, Sprachbausteine Teil 2 |
| 2026-12-04 | A1 L1 | MC3 6 | TF 5 (five signs, richtig/falsch) | telc Deutsch A1 / Start Deutsch 1 Uebungstest 1, Lesen Teil 3 (the exam Goethe and telc share; primary G_A1 Lesen 3) |
| 2026-12-04 | A1 L3 | TF 4 + MC3 4 | TF 5 (two short texts) | same test, Lesen Teil 1; A1 reading has no three-option task |
| 2026-12-04 | A1 H3 | MC3 8 (4 dialogues x 2) | MC3 5 (five messages, one item each) | same test, Hoeren Teil 3 |
| 2026-12-04 | A1 L2 | MATCH 6 | MATCH 5 (5 situations, 6 adverts) | OESD Zertifikat A1 Modellsatz, Lesen Aufgabe 1 (primary O_A1) |
| 2026-12-04 | A2 L1 | MATCH 8 | MATCH 5 (5 texts, 10 headings) | OESD Zertifikat A2 Modellsatz, Lesen Aufgabe 1 (primary O_A2) |
| 2026-12-04 | C1 SB2 | WORDBANK 13 | CLOZE_MC4 8 (one text, four options) | Goethe-Zertifikat C1 modular Modellsatz (02/2023), Lesen Teil 1 (primary G_C1 Lesen 1) |
| 2026-12-04 | C1 L2 | MATCH 10 | MATCH 7 (statements to three texts, "fits none" allowed) | same Modellsatz, Lesen Teil 4 (primary G_C1 Lesen 4) |
| 2026-12-04 | B1 H1 | MC3 8, two plays | TF 5 (five short texts, each heard once) | telc Deutsch B1 Hoeren Teil 1 as printed in two telc B1 practice books (Cornelsen Pruefungstraining, Klett Mit Erfolg; primary T_B1 Hoeren 1). This is the ledger 11 example itself. The MC3 sets at B1 H1 (publisher and school) stay in the bank unserved |

Effect on unit totals: A1 Lesen 20 -> 15, A1 Hoeren 20 -> 17, A2 Lesen 24 -> 21, B2 Lesen 32 -> 29, B2 Sprachbausteine
24 -> 20, C1 Lesen 36 -> 33, C1 Sprachbausteine 26 -> 21, B1 Hoeren 30 -> 27. The 200-point result is a ratio per skill, so the pass rule
does not move. A1 and A2 have no Sprachbausteine in any official exam: SB1/SB2 there can only be school or AI sets.

## Seen, not applied yet

Counts of official sets that differ from the template but whose source is not the part's primary source, or whose
primary source is not transcribed yet. Official sets keep their own counts in any case; these rows only matter for AI
sets, which the template binds in every field.

| Part | Template | Official set seen | Source | Why open |
|---|---|---|---|---|
| A1 L1 | TF 5 | MATCH 5 texts to 6 pictures | OESD A1 Modellsatz Lesen 3 | not the primary source; the set stays a file, not imported |
| A1 H2 | SHORT 6 | TF 4 (announcements, one play) | Start Deutsch 1 Hoeren Teil 2 | primary is OESD A1 Hoeren 2 (no recording, no transcript on disk); the set stays a file |
| C1 H2 | MC3 10 | MC3 9 (two plays) and MC3 8 (four sections) | Goethe C1 modular Hoeren 2 and 3 (primary) | one part, two official tasks; decide with the engine whether a sitting serves one or both |
| C1 S3 | AUDIO, 4 min prep | 20 min prep shared with the discussion | Goethe C1 modular Sprechen 1 (primary) | the bank caps thinking time at 300 s; the two topic cards are refused until the cap is decided |
| B1 L2 | MATCH 10 | MATCH 7 | OESD B1 Modellsatz Lesen 3 | primary is telc B1 Lesen 3 |
| C1 L3 | TFN 6 + SENTENCE_GAP 6 + MC3 4 | TFN 10, MC3 10, SENTENCE_GAP 5 | TestDaF Musterpruefung 1, OESD C1 Modellsatz | primary is telc C1 Lesen 3 |
| C1 H3 | SHORT 10 | SHORT 8 | TestDaF Musterpruefung 1 Hoertext 1 | primary is telc C1 Hochschule Hoeren 3 |

## Formats the bank cannot hold yet (found during intake)

- Picture targets named by numbers (OESD A1): the bank wants a letter in the target text.
- A writing task with only a minimum length (OESD C1 Schreiben 2): the bank's writing shape needs a maximum.
- A grid of ticks and notes with a raw-to-points table (OESD B2 Hoeren 2 in "Das Testbuch").
- Short notes where the official key allows "any answer of the same meaning": the scorer matches literally.
- True/false listening at B2 and C1, open gaps without options, multi-select: no part in the template.
- A choice between two options (Start Deutsch 1 Lesen Teil 2: advert a or b): the bank needs at least three options.
- A writing task that prints "circa N Woerter" (OESD A1-C1, Goethe C1, Start Deutsch 1): same gap as the minimum-only
  task; no official writing task could be imported except telc B2, whose range comes from telc's own guide.
- A matching task where rows share targets (TestDaF Lesetext 1, Goethe C1 Lesen 4 and Hoeren 1) breaks the house rule
  MATCH_FEW_TARGETS; imported with that rule waived per set.
