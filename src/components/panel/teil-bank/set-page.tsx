import Link from "next/link";
import { Dot } from "@/components/panel/bits";
import { Notice } from "@/components/ui/notice";
import type { managerT } from "@/i18n/manager";
import { TEIL_BANK_PATH } from "./model";
import { TeilSetAside } from "./review-form";
import type { SetPageView } from "./set-model";
import { TeilSetPreview } from "./set-preview";

type T = ReturnType<typeof managerT>;

/** What the last action left to say: a done line, or a yellow-soft notice for a refusal. */
export type SetPageNotice = { tone: "done" | "error"; text: string } | null;

/**
 * One Teil set: the back link, the level and part with the set's state, then the preview on the left and the vault
 * on the right (as the bank's item page). Editing happens on the set editor's own page (the vault's "Düzenle").
 */
export function TeilSetView({ view, t, notice }: { view: SetPageView; t: T; notice: SetPageNotice }) {
  return (
    <main className="mx-auto w-full max-w-[1360px] px-4 py-6 sm:px-6 sm:py-8">
      <Link href={TEIL_BANK_PATH} className="text-[13px] text-muted hover:text-ink">
        {t("teilBank.backToList")}
      </Link>
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
        <h1 lang="de" className="text-headline text-ink">
          {view.heading}
        </h1>
        <Dot tone={view.servability.tone}>{view.servability.text}</Dot>
      </div>
      <p className="mt-1 text-[13px] text-muted">{view.sub}</p>
      {notice ? (
        notice.tone === "error" ? (
          <Notice role="alert" className="mt-3">
            {notice.text}
          </Notice>
        ) : (
          <p role="status" className="mt-3 text-[13.5px] font-medium text-ink">
            {notice.text}
          </p>
        )
      ) : null}
      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <TeilSetPreview view={view} t={t} />
        <TeilSetAside view={view} t={t} />
      </div>
    </main>
  );
}
