import Link from "next/link";
import { markTeilSetFine, restoreTeilSet, retireTeilSet } from "@/app/(manager)/exam/bank/teil-actions";
import { restoreTeilSetVersionAction } from "@/app/(manager)/exam/bank/teil-edit-actions";
import { buttonVariants } from "@/components/ui/button";
import type { managerT } from "@/i18n/manager";
import { cn } from "@/lib/cn";
import type { SetPageView } from "./set-model";

type T = ReturnType<typeof managerT>;

const QUIET = "inline-flex h-10 items-center justify-center rounded-[10px] border border-vault-line px-4 text-[13.5px] font-medium hover:bg-vault-box";

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="text-[11.5px] text-vault-label">{label}</div>
      <div className="mt-1 text-[13.5px]">{children}</div>
    </div>
  );
}

/**
 * The right-hand vault of the set page: where the set comes from, its versions, whether the exam serves it, how it
 * was used, the review so far, and the actions. "İyi" is the screen's one filled button; "Düzenle" opens the set
 * editor on the newest version (a dialogue says why not); "Çıkar" opens a reason field first (no "are you sure"); a
 * retired set offers "Geri al" while it is the newest version; an older version offers "Bu sürüme dön".
 */
export function TeilSetAside({ view, t }: { view: SetPageView; t: T }) {
  const a = view.aside;
  const { actions } = view;
  return (
    <aside className="flex flex-col gap-4 rounded-[14px] bg-vault p-5 text-vault-text">
      <Fact label={t("teilBank.asideServability")}>{view.servability.text}</Fact>
      <Fact label={t("teilBank.asideSource")}>{a.source}</Fact>
      {a.sourceRef ? <Fact label={t("teilBank.asideSourceRef")}>{a.sourceRef}</Fact> : null}
      {a.license ? <Fact label={t("teilBank.asideLicense")}>{a.license}</Fact> : null}
      <Fact label={t("teilBank.asideBlind")}>
        {a.blind.text}
        {a.blind.notes ? <span className="mt-1 block text-[12.5px] text-vault-label">{a.blind.notes}</span> : null}
      </Fact>
      <Fact label={t("teilBank.asideVersions")}>
        <ul className="flex flex-col gap-0.5">
          {a.versions.map((v) => (
            <li key={v.id} className="tnum">
              {v.href ? (
                <Link href={v.href} className="underline underline-offset-2">
                  {v.label}
                </Link>
              ) : (
                <span className="font-semibold">{v.label}</span>
              )}
              <span className="text-vault-label"> · {v.note}</span>
            </li>
          ))}
        </ul>
      </Fact>
      {a.edited ? <Fact label={t("teilEditor.asideEdited")}>{a.edited}</Fact> : null}
      <Fact label={t("teilBank.asideUsage")}>
        <span className="tnum">{a.usage.join(" · ")}</span>
      </Fact>
      <Fact label={t("teilBank.asideReview")}>
        {a.review.text}
        {a.review.note ? (
          <span className="mt-1 block text-[12.5px] text-vault-label">
            {t("teilBank.reviewNoteLabel")}: {a.review.note}
          </span>
        ) : null}
      </Fact>
      {view.line ? <p className="text-[12.5px] leading-[1.5] text-vault-label">{view.line}</p> : null}

      {actions.fine || actions.retire || actions.restore || (actions.edit !== null && actions.edit !== "NOT_NEWEST") || actions.restoreVersion ? (
        <div className="mt-1 flex flex-col gap-2 border-t border-vault-line pt-4">
          {actions.edit === "OK" ? (
            <Link href={view.editHref} className={cn(QUIET, "w-full")}>
              {t("teilEditor.edit")}
            </Link>
          ) : actions.edit === "DIALOG" || actions.edit === "UNSERVED" ? (
            <div className="flex flex-col gap-1">
              <span aria-disabled="true" className={cn(QUIET, "w-full cursor-not-allowed opacity-60 hover:bg-transparent")}>
                {t("teilEditor.edit")}
              </span>
              <p className="text-[12.5px] text-vault-label">{actions.edit === "DIALOG" ? t("teilEditor.editDialog") : t("teilEditor.editUnserved")}</p>
            </div>
          ) : null}
          {actions.restoreVersion ? (
            <form action={restoreTeilSetVersionAction} className="flex flex-col gap-1">
              <input type="hidden" name="setId" value={view.id} />
              <button type="submit" className={cn(QUIET, "w-full")}>
                {t("teilEditor.restoreVersion")}
              </button>
              <p className="text-[12.5px] text-vault-label">{t("teilEditor.restoreVersionNote")}</p>
            </form>
          ) : null}
          {actions.fine ? (
            <form action={markTeilSetFine}>
              <input type="hidden" name="setId" value={view.id} />
              <button type="submit" className={cn(buttonVariants({ variant: "primary", size: "lg" }), "h-10 w-full")}>
                {t("teilBank.fine")}
              </button>
            </form>
          ) : null}
          {actions.retire ? (
            <details className="group">
              <summary className={cn(QUIET, "w-full cursor-pointer list-none [&::-webkit-details-marker]:hidden")}>{t("teilBank.retire")}</summary>
              <form action={retireTeilSet} className="mt-3 flex flex-col gap-2">
                <input type="hidden" name="setId" value={view.id} />
                <label htmlFor="retire-reason" className="text-[12.5px] text-vault-label">
                  {t("teilBank.retireReason")}
                </label>
                <textarea
                  id="retire-reason"
                  name="reason"
                  required
                  minLength={3}
                  maxLength={500}
                  rows={3}
                  className="rounded-[10px] border border-vault-line bg-vault-box px-3 py-2 text-[13.5px] text-vault-text"
                />
                <button type="submit" className={QUIET}>
                  {t("teilBank.retireConfirm")}
                </button>
              </form>
            </details>
          ) : null}
          {actions.restore === "OK" ? (
            <form action={restoreTeilSet}>
              <input type="hidden" name="setId" value={view.id} />
              <button type="submit" className={cn(QUIET, "w-full")}>
                {t("teilBank.restore")}
              </button>
            </form>
          ) : actions.restore === "NEWER" ? (
            <p className="text-[12.5px] text-vault-label">{t("teilBank.restoreNewer")}</p>
          ) : null}
        </div>
      ) : null}
    </aside>
  );
}
