# Listening audit (2026-12-03)

Owner feedback: "listening çok kolay, herkes hepsini doğru yapıyor". Three checks before rewriting.

## 1. Production answers (read-only query, 14 listening runs)
Single choice correct: A1 88 %, A2 52 %, B1 32 %, B2+ about 0 %. Course tests 50-83 % per run, one level check
100 %. Too few runs to calibrate; several runs at 0 % are blank partial runs.

## 2. No-script guess check (an Opus solver saw only the clip title, the question and the options)
Items fully right without listening:

| Bank | Right / items | Course | Right units / units |
|---|---|---|---|
| A1 | 15/28 (54 %) | A1 | 17/32 (53 %) |
| A2 | 20/35 (57 %) | A2 | 26/32 (81 %) |
| B1 | 19/36 (53 %) | B1 | 25/32 (78 %) |
| B2 | 25/35 (71 %) | B2 | 31/32 (97 %) |
| C1 | 21/33 (64 %) | | |
| C2 | 22/28 (79 %) | | |

Chance for a 3- or 4-option item is 25-33 %, for one two-way statement 50 %. The course tests' listening and the
bank's B2-C2 items are largely answerable without hearing the clip. Per item: `guessable.md`.

## 3. Text audit (`npx tsx scripts/listening-audit.ts [--course]`)
Correction cues, key vs distractor overlap with the script, longest-key cue, verdict per clip:
`audit-bank.md`, `audit-course.md`. Regex based, a rough screen only.

## Decision (user, 2026-12-03)
Rewrite in two steps (A1-B1 bank and course first, then B2-C2 and course B2) with a graduated ladder: A1 one
correction per clip, A2 corrections plus a changed plan and paraphrased keys, B1 2-3 contradictions, B2 every option
heard and only one valid, C1-C2 irony and indirect meaning. Audio stays on Gemini TTS. No engine change.
