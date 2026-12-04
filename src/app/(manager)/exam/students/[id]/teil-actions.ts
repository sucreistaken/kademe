"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { withQuery } from "@/lib/redirect";
import { requireUser } from "@/server/session";
import {
  closeTeilResultAs,
  confirmTeilGradingAs,
  endTeilSittingAs,
  markTeilShortsCheckedAs,
  setTeilGradingBandsAs,
  type TeilDecisionOutcome,
} from "@/server/teil-decisions";

/**
 * Teacher decisions on a Teil exam (plan 2026-12-04, P4.2 to P4.4): the rubric bands of a writing or speaking answer,
 * closing a result whose invited modules were never sat, ending a second sitting that is still awaited, and marking
 * the unmatched short answers as checked. The rules and the writes live in `src/server/teil-decisions.ts`; these
 * actions check the teacher's capability, refresh the page and send the teacher on.
 *
 * A refusal comes back as `?error=CODE` on the same page (bands, changed, open, reason, running, notOpen).
 */

const back = (assessmentId: string, tab?: string) => `/exam/students/${assessmentId}${tab ? `?tab=${tab}` : ""}`;

function follow(outcome: TeilDecisionOutcome): never {
  if (outcome.assessmentId === null) redirect("/exam/students");
  if (outcome.changed) revalidatePath(back(outcome.assessmentId));
  redirect(outcome.error ? withQuery(back(outcome.assessmentId, outcome.tab), { error: outcome.error }) : back(outcome.assessmentId, outcome.tab));
}

/** Confirms the AI's bands as they stand; a teacher-only criterion takes the band the form sends (CONFIRMED). */
export async function confirmTeilGrading(formData: FormData): Promise<void> {
  const user = await requireUser("result:grade");
  follow(await confirmTeilGradingAs(user, formData));
}

/** The teacher's own bands for every criterion (whole 0-4), with a reason of at least three characters. OVERRIDDEN. */
export async function setTeilGradingBands(formData: FormData): Promise<void> {
  const user = await requireUser("result:grade");
  follow(await setTeilGradingBandsAs(user, formData));
}

/** Closes a result whose invited modules were never sat, as a partial exam or as not passed (plan D14). */
export async function closeTeilResult(formData: FormData): Promise<void> {
  const user = await requireUser("result:finalize");
  follow(await closeTeilResultAs(user, { assessmentId: String(formData.get("assessmentId")), as: String(formData.get("as") ?? ""), reason: String(formData.get("reason") ?? "") }));
}

/** Ends an attempt whose second sitting is still awaited (plan D13). */
export async function endTeilSitting(formData: FormData): Promise<void> {
  const user = await requireUser("result:finalize");
  follow(await endTeilSittingAs(user, { assessmentId: String(formData.get("assessmentId")) }));
}

/** The teacher looked at the unmatched short answers (plan D11): clears the SHORT_CHECK blocker. */
export async function markTeilShortsChecked(formData: FormData): Promise<void> {
  const user = await requireUser("result:grade");
  follow(await markTeilShortsCheckedAs(user, { assessmentId: String(formData.get("assessmentId")) }));
}
