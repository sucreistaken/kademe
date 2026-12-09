import { notFound } from "next/navigation";
import { z } from "zod";
import { restoreTeilSet } from "@/app/(manager)/exam/bank/teil-actions";
import { TeilSetView, type SetPageNotice } from "@/components/panel/teil-bank/set-page";
import { teilSetPageView } from "@/components/panel/teil-bank/set-model";
import { UndoStrip } from "@/components/ui/undo-strip";
import { managerLocale } from "@/i18n/manager-locale";
import { managerT } from "@/i18n/manager";
import { can } from "@/lib/authorize";
import { loadTeilSetPreview } from "@/server/teil-review";
import { requireUser } from "@/server/session";

export const dynamic = "force-dynamic";

const DONE = {
  fine: "teilBank.doneFine",
  retired: "teilBank.doneRetired",
  restored: "teilBank.doneRestored",
  edited: "teilEditor.doneEdited",
  restoredVersion: "teilEditor.doneRestoredVersion",
} as const;
const ERROR = {
  reason: "teilBank.errorReason",
  note: "teilBank.errorNote",
  state: "teilBank.errorState",
  newer: "teilBank.errorNewer",
  stale: "teilEditor.errorStale",
} as const;

/**
 * One Teil set as the candidate meets it, the key filled in, with its source, versions, usage and review on the right
 * (plan 2026-12-04-teil-review-list, B4). Another org's set, or an id that is not one, is not found.
 */
export default async function TeilSetPage({ params, searchParams }: { params: Promise<{ setId: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requireUser();
  const locale = await managerLocale();
  const t = managerT(locale);
  const { setId } = await params;
  const sp = await searchParams;
  if (!z.uuid().safeParse(setId).success) notFound();
  const preview = await loadTeilSetPreview(user.orgId, setId);
  if (!preview) notFound();
  const view = teilSetPageView(preview, locale, { canApprove: can(user, "bank:approve") });
  const done = sp.done && sp.done in DONE ? DONE[sp.done as keyof typeof DONE] : null;
  const error = sp.error && sp.error in ERROR ? ERROR[sp.error as keyof typeof ERROR] : null;
  // Right after a retirement the undo strip says what happened (and offers it back); the line would repeat it.
  const undo = sp.done === "retired" && view.actions.restore === "OK";
  const notice: SetPageNotice = error ? { tone: "error", text: t(error) } : done && !undo ? { tone: "done", text: t(done) } : null;

  return (
    <>
      <TeilSetView view={view} t={t} notice={notice} />
      {undo ? <UndoStrip message={t("teilBank.doneRetired")} action={restoreTeilSet} hiddenFields={{ setId: view.id }} /> : null}
    </>
  );
}
