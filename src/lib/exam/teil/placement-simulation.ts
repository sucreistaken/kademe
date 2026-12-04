import { eap, mulberry32, pCorrect, pWithGuess, type Observation, type Posterior } from "../adaptive";
import { BAND_CENTER, PRE_A1_CUT, levelIndex, resultLevelFromTheta } from "../cefr";
import { GATE_LEVELS, type FormAccuracy } from "../form-simulation";
import { poolPosteriors } from "../result";
import { CEFR_LEVELS, isObjectiveSection, type ResultLevel } from "../types";
import type { TeilFrozenPart } from "./config";
import { freezeTeilPlacement, teilPlacementStage, TEIL_PLACEMENT_SECTIONS, type ResolvedTeilPlacement } from "./placement";
import { guessingShare, poolTeilPlacementPosteriors, TEIL_PLACEMENT_GAPS_PER_WEIGHT, type GuessTally } from "./placement-estimate";
import type { TeilFormat } from "./types";

/*
 * Simulated students of known level take the Teil placement (plan 2026-12-04-teil-placement, P2). Each objective
 * section is routed as the engine routes it (`teilPlacementStage`, everything stocked, from the pooled posterior of the
 * sections before it), answered unit by unit and estimated as the engine estimates it (`eap` from the PLACEMENT prior,
 * B1 centre, sd 1.5, with the weights and guessing floors of `teilPlacementObservation`, which `simulatedPartUnits`
 * mirrors; a test pins the two together). The placed level is the result level of the pooled objective posterior
 * (`poolPosteriors`), C2 read as C1 (`capPlacementAtC1`), as `simulateFixedForm` places today's placement.
 *
 * Answers: a unit of a part at level L is right with p = c + (1 - c) * sigma(theta + e - b), b = BAND_CENTER[L] (the
 * import writes the set level's band centre as every item's difficulty), c the unit's guessing floor and e a part
 * effect shared by the units of one part (sd `partEffectSd`: a part's units are not independent, like a text's gaps in
 * `simulateFixedForm`). "BLANK": the student answers only what they know (right with sigma(theta + e - b)) and leaves the
 * rest blank (scored 0). Students are spread over their band as in `simulateFixedForm` (A0: the logit below the A1
 * band). Writing and speaking are routed for their minutes only; they do not enter the pooled level.
 *
 * Simplifications: a matching part's guess is 1 / (rows + 2) and a sentence gap's 1 / (gaps + 1), whatever a set's own
 * number of targets; a word bank has four distractors; every item of a part sits at the band centre. Today's placement
 * (`simulateFixedForm`) gives its reading and listening items no shared effect, which favours it in a comparison.
 */

/** One answer unit of a part as the simulation counts it: its guessing floor and its weight in the estimate. */
export type SimulatedUnit = { guess: number; weight: number };

/** Weight of one gap of a text (cloze, word bank), as `teilPlacementObservation` weighs a text. */
const GAP_WEIGHT = 1 / TEIL_PLACEMENT_GAPS_PER_WEIGHT;
/** Distractors of a simulated word bank's pool, besides one word per gap. */
const WORD_BANK_DISTRACTORS = 4;

const isGapFormat = (format: TeilFormat): boolean => format === "CLOZE_MC3" || format === "CLOZE_MC4" || format === "WORDBANK";

function componentUnit(format: TeilFormat, units: number): SimulatedUnit {
  switch (format) {
    case "MC3":
    case "TFN":
      return { guess: 1 / 3, weight: 1 };
    case "MC2":
    case "TF":
      return { guess: 1 / 2, weight: 1 };
    case "MC4":
      return { guess: 1 / 4, weight: 1 };
    case "MATCH":
      return { guess: 1 / (units + 2), weight: 1 };
    case "SENTENCE_GAP":
      return { guess: 1 / (units + 1), weight: 1 };
    case "CLOZE_MC3":
      return { guess: 1 / 3, weight: GAP_WEIGHT };
    case "CLOZE_MC4":
      return { guess: 1 / 4, weight: GAP_WEIGHT };
    case "WORDBANK":
      return { guess: 1 / (units + WORD_BANK_DISTRACTORS), weight: GAP_WEIGHT };
    default:
      // Typed (SHORT, FORM) and productive formats: no guessing, one unit each.
      return { guess: 0, weight: 1 };
  }
}

/**
 * A part's answer units, component by component: MC3 and TFN a third, MC2 and TF a half, MC4 a quarter; MATCH 1 / (units + 2); SENTENCE_GAP
 * 1 / (units + 1); CLOZE_MC3 a third and CLOZE_MC4 a quarter, WORDBANK 1 / (units + 4), each gap weighing
 * 1 / TEIL_PLACEMENT_GAPS_PER_WEIGHT; every other format weight 1 and no guess.
 */
export function simulatedPartUnits(part: Pick<TeilFrozenPart, "components">): SimulatedUnit[] {
  return part.components.flatMap((c) => Array.from({ length: c.units }, () => componentUnit(c.format, c.units)));
}

export type TeilPlacementSimOptions = {
  runs: number;
  seed: number;
  /** Sd in logits of the effect shared by the units of one part. */
  partEffectSd: number;
  /** True levels in this order (default A1 to C2); each draws from the one random stream in turn. */
  trueLevels?: readonly ResultLevel[];
  /** How the student answers what they do not know. Default "GUESS". */
  behaviour?: "GUESS" | "BLANK";
  /** The frozen parts (default `freezeTeilPlacement()`): tuning variants pass others. */
  placement?: ResolvedTeilPlacement;
  /** Whether the estimate knows the guessing floors (the engine does). Default true. */
  estimateGuess?: boolean;
  /** What-if: the weight of one text gap in the estimate instead of the engine's 1 / TEIL_PLACEMENT_GAPS_PER_WEIGHT. */
  gapWeight?: number;
  /** What-if: the prior sd of each section's estimate instead of the engine's PLACEMENT prior, 1.5. */
  priorSd?: number;
  /**
   * What-if: how the sections are pooled. "SECTIONS" (the engine, `poolPosteriors`: each section's prior counted once
   * per section) or "PRIOR_ONCE" (`poolTeilPlacementPosteriors`: the shared prior counted once). Default "SECTIONS".
   */
  pooling?: "SECTIONS" | "PRIOR_ONCE";
  /** What-if: scale a section's guessing floors by the share of unknown units the student guessed (`guessingShare`). */
  floorsFromBlanks?: boolean;
  /**
   * What-if: an extra objective block after listening, from the pooled estimate then (a confirmation stage); its
   * minutes are added and it is estimated as one more section.
   */
  confirm?: (pooled: Posterior | null) => readonly TeilFrozenPart[];
};

/** Accuracy per true level, as `simulateFixedForm` gives it, and the routes' template minutes per true level. */
export type TeilPlacementSimResult = {
  accuracy: FormAccuracy;
  minutes: Partial<Record<ResultLevel, { mean: number; min: number; max: number }>>;
};

function normal(rng: () => number): number {
  const u = Math.max(rng(), 1e-12);
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng());
}

/** `simulateTeilPlacement` with the minutes each true level's routes took. */
export function runTeilPlacementSimulation(o: TeilPlacementSimOptions): TeilPlacementSimResult {
  const rng = mulberry32(o.seed);
  const tp = o.placement ?? freezeTeilPlacement();
  const blanks = o.behaviour === "BLANK";
  const floors = o.estimateGuess !== false;
  const prior: Posterior = { mean: BAND_CENTER.B1, sd: o.priorSd ?? 1.5 };
  const accuracy = {} as FormAccuracy;
  const minutes: TeilPlacementSimResult["minutes"] = {};
  for (const level of o.trueLevels ?? CEFR_LEVELS) {
    let exact = 0;
    let withinOne = 0;
    let over = 0;
    let a0 = 0;
    let total = 0;
    let min = Infinity;
    let max = -Infinity;
    for (let r = 0; r < o.runs; r++) {
      const draw = rng();
      const theta = level === "A0" ? PRE_A1_CUT - 1 + draw : BAND_CENTER[level] - 0.5 + draw;
      const posteriors: Posterior[] = [];
      const pool = (): Posterior | null => (o.pooling === "PRIOR_ONCE" ? poolTeilPlacementPosteriors(posteriors, prior) : poolPosteriors(posteriors));
      const take = (parts: readonly TeilFrozenPart[]) => {
        const observations: Observation[] = [];
        const tallies: GuessTally[] = [];
        for (const part of parts) {
          const b = BAND_CENTER[part.level];
          const onThisPart = theta + o.partEffectSd * normal(rng);
          for (const c of part.components) {
            const unit = componentUnit(c.format, c.units);
            let right = 0;
            for (let u = 0; u < c.units; u++) right += rng() < (blanks ? pCorrect(onThisPart, b) : pWithGuess(onThisPart, b, unit.guess)) ? 1 : 0;
            // One observation per component: its units share b and floor, so this is their summed likelihood.
            const guess = floors ? unit.guess : 0;
            const weight = (isGapFormat(c.format) && o.gapWeight !== undefined ? o.gapWeight : unit.weight) * c.units;
            observations.push({ b, score: right / c.units, weight, ...(guess > 0 ? { guess } : {}) });
            // A student who leaves blanks answers only right units; one who guesses leaves nothing blank.
            tallies.push({ guess: unit.guess, wrong: blanks ? 0 : c.units - right, blank: blanks ? c.units - right : 0 });
          }
        }
        if (o.floorsFromBlanks) {
          const share = guessingShare(tallies);
          for (const ob of observations) if (ob.guess) ob.guess *= share;
        }
        if (observations.length > 0) posteriors.push(eap(observations, prior));
      };
      let taken = 0;
      for (const section of TEIL_PLACEMENT_SECTIONS) {
        const stage = teilPlacementStage(tp, section, pool()?.mean ?? null);
        taken += stage.minutes;
        if (isObjectiveSection(section)) take(stage.parts);
        const extra = section === "LISTENING" && o.confirm ? o.confirm(pool()) : [];
        if (extra.length > 0) {
          taken += extra.reduce((sum, p) => sum + p.minutes, 0);
          take(extra);
        }
      }
      const pooled = pool();
      const raw: ResultLevel = pooled ? resultLevelFromTheta(pooled.mean) : "A0";
      const got: ResultLevel = raw === "C2" ? "C1" : raw;
      const signed = levelIndex(got) - levelIndex(level);
      if (signed === 0) exact++;
      if (Math.abs(signed) <= 1) withinOne++;
      if (signed > 0) over++;
      if (got === "A0") a0++;
      total += taken;
      min = Math.min(min, taken);
      max = Math.max(max, taken);
    }
    accuracy[level] = { exact: exact / o.runs, withinOne: withinOne / o.runs, over: over / o.runs, a0: a0 / o.runs, fail: 0, review: 0 };
    minutes[level] = { mean: total / o.runs, min, max };
  }
  return { accuracy, minutes };
}

/** Simulated students through the Teil placement: accuracy per true level (see the file comment). */
export function simulateTeilPlacement(o: TeilPlacementSimOptions): FormAccuracy {
  return runTeilPlacementSimulation(o).accuracy;
}

/**
 * The placement gate on Teil sets (plan conflict 2) as the reasons it fails (empty: it passes), A1 to C1 against
 * today's placement simulated for the same levels: exact at least 55 % at every level; within one level at most 1 point
 * below today; placed too high at most 1 point above today; mean exact over A1 to C1 at least 5 points above today's.
 */
export function teilPlacementGateFailures(today: FormAccuracy, teil: FormAccuracy): string[] {
  const out: string[] = [];
  const pts = (x: number) => (x * 100).toFixed(2);
  // Shares are counts over runs; the tolerance only absorbs float rounding of the margins.
  const eps = 1e-9;
  for (const l of GATE_LEVELS) {
    if (teil[l].exact < 0.55 - eps) out.push(`${l} exact ${pts(teil[l].exact)} < 55.00`);
    if (teil[l].withinOne < today[l].withinOne - 0.01 - eps) out.push(`${l} within one ${pts(teil[l].withinOne)} < ${pts(today[l].withinOne - 0.01)}`);
    if (teil[l].over > today[l].over + 0.01 + eps) out.push(`${l} over ${pts(teil[l].over)} > ${pts(today[l].over + 0.01)}`);
  }
  const mean = (a: FormAccuracy) => GATE_LEVELS.reduce((s, l) => s + a[l].exact, 0) / GATE_LEVELS.length;
  if (mean(teil) < mean(today) + 0.05 - eps) out.push(`mean exact ${pts(mean(teil))} < ${pts(mean(today) + 0.05)}`);
  return out;
}
