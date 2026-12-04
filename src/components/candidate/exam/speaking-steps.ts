/**
 * Speaking sub-questions (Teil exams, plan D12): one think time, one recording, and inside that recording the
 * questions of the task shown one after another. Question i starts when question i-1's own time is up, or when the
 * candidate moved on early ("Next question"); the last question keeps the rest of the recording, so time saved by
 * moving on is not lost. The recording itself still stops at the task's answer time (the sum of the steps).
 *
 * Pure, so the timing is tested without a recorder; MediaItems feeds it the recording's elapsed time.
 */

export type SpeakingStepAt = {
  /** The question on screen (0-based). */
  index: number;
  /** Time left for that question. */
  remainingMs: number;
  /** When that question began, in recording time. */
  startedMs: number;
  /** The recording's time is over. */
  done: boolean;
};

/** A question has to be on screen this long before "Next question" counts (a double click never skips one). */
export const MIN_STEP_MS = 1500;

/**
 * Where the recording is after `elapsedMs`, given the steps' answer times and the moments (recording time) the
 * candidate pressed "Next question". A press only ends the question it was made on; one that is not yet in the past,
 * or made at the very moment a question began, counts for nothing.
 */
export function stepAt(elapsedMs: number, steps: ReadonlyArray<{ answerSeconds: number }>, advancedAt: readonly number[]): SpeakingStepAt {
  const cap = steps.reduce((sum, s) => sum + s.answerSeconds * 1000, 0);
  const presses = advancedAt.filter((p) => p <= elapsedMs).sort((a, b) => a - b);
  let start = 0;
  let k = 0;
  for (let i = 0; i < steps.length; i++) {
    const last = i === steps.length - 1;
    const natural = last ? cap : Math.min(cap, start + steps[i].answerSeconds * 1000);
    while (k < presses.length && presses[k] <= start) k++;
    let end = natural;
    if (!last && k < presses.length && presses[k] < natural) end = presses[k++];
    if (elapsedMs < end) return { index: i, remainingMs: end - elapsedMs, startedMs: start, done: false };
    if (last) return { index: i, remainingMs: 0, startedMs: start, done: true };
    start = end;
  }
  return { index: 0, remainingMs: 0, startedMs: 0, done: true };
}

/** Whether "Next question" may be pressed now: not on the last question, and not in its first moment. */
export function canAdvance(elapsedMs: number, steps: ReadonlyArray<{ answerSeconds: number }>, advancedAt: readonly number[]): boolean {
  const at = stepAt(elapsedMs, steps, advancedAt);
  return !at.done && at.index < steps.length - 1 && elapsedMs - at.startedMs >= MIN_STEP_MS;
}
