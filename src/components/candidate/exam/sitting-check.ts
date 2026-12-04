/**
 * The second sitting's device check (Teil exams at B2 and C1, plan 2026-12-04, P3.7), the parts decided without a
 * browser: taking the identity (reference) photo, and the address the check reloads to when the tab still ran the
 * first sitting's proctoring.
 */

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Takes a new reference photo, every time the check is passed: never skipped because an earlier one exists (the
 * second sitting needs one taken after the first sitting ended). A camera that has no frame yet (the picture is still
 * starting) gets a few more tries a moment apart. True once a frame was taken and sent.
 */
export async function captureReference(
  capture: () => Promise<boolean>,
  opts: { tries?: number; waitMs?: number; sleep?: (ms: number) => Promise<void> } = {},
): Promise<boolean> {
  const tries = Math.max(1, opts.tries ?? 3);
  const sleep = opts.sleep ?? pause;
  for (let i = 0; i < tries; i++) {
    if (await capture()) return true;
    if (i < tries - 1) await sleep(opts.waitMs ?? 700);
  }
  return false;
}

/** The query that opens the second sitting's check without its break screen (after the reload that starts it). */
export const SITTING_TWO_QUERY = { key: "sitting", value: "2" } as const;

/** The check page, straight to the device check of sitting 2. */
export function sittingTwoCheckPath(token: string): string {
  return `/a/${encodeURIComponent(token)}/check?${SITTING_TWO_QUERY.key}=${SITTING_TWO_QUERY.value}`;
}

/** Whether the check page was opened that way. */
export function skipsBreak(params: Record<string, string | string[] | undefined>): boolean {
  const v = params[SITTING_TWO_QUERY.key];
  return (Array.isArray(v) ? v[0] : v) === SITTING_TWO_QUERY.value;
}
