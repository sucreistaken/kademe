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

Effect on B2 totals: Lesen 32 -> 29 units, Sprachbausteine 24 -> 20. The 200-point result is a ratio per skill, so
the pass rule does not move.

## Seen, not applied yet

Counts of official sets that differ from the template but whose source is not the part's primary source, or whose
primary source is not transcribed yet. Official sets keep their own counts in any case; these rows only matter for AI
sets, which the template binds in every field.

| Part | Template | Official set seen | Source | Why open |
|---|---|---|---|---|
| A2 L1 | MATCH 8 | MATCH 5 | OESD A2 Modellsatz Lesen 1 (primary O_A2) | apply with the A2 round |
| A1 L1 | MC3 6 | MATCH 5 texts to 6 pictures | OESD A1 Modellsatz Lesen 3 | primary is Goethe A1 Lesen 3, not read yet; the set is refused until decided |
| B1 L2 | MATCH 10 | MATCH 7 | OESD B1 Modellsatz Lesen 3 | primary is telc B1 Lesen 3 |
| C1 L3 | TFN 6 + SENTENCE_GAP 6 + MC3 4 | TFN 10, MC3 10, SENTENCE_GAP 5 | TestDaF Musterpruefung 1, OESD C1 Modellsatz | primary is telc C1 Lesen 3 |
| C1 H3 | SHORT 10 | SHORT 8 | TestDaF Musterpruefung 1 Hoertext 1 | primary is telc C1 Hochschule Hoeren 3 |

## Formats the bank cannot hold yet (found during intake)

- Picture targets named by numbers (OESD A1): the bank wants a letter in the target text.
- A writing task with only a minimum length (OESD C1 Schreiben 2): the bank's writing shape needs a maximum.
- A grid of ticks and notes with a raw-to-points table (OESD B2 Hoeren 2 in "Das Testbuch").
- Short notes where the official key allows "any answer of the same meaning": the scorer matches literally.
- True/false listening at B2 and C1, open gaps without options, multi-select: no part in the template.
