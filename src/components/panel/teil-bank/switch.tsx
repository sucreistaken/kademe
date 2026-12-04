import Link from "next/link";
import type { managerT } from "@/i18n/manager";
import { cn } from "@/lib/cn";
import { TEIL_BANK_PATH } from "./model";

type T = ReturnType<typeof managerT>;

/**
 * The bank's two views, under its title: the questions and the Teil sets. The Teil side names how many AI sets wait
 * for the teacher's review. Drawn like the bank's tabs (accent-soft pill for the current one).
 */
export function BankViewSwitch({ active, openCount, t }: { active: "items" | "sets"; openCount: number; t: T }) {
  const tab = (on: boolean) => cn("inline-flex min-h-10 items-center rounded-[8px] px-3 py-1.5 text-[14px]", on ? "bg-accent-soft font-semibold text-accent" : "text-muted hover:bg-canvas hover:text-ink");
  return (
    <nav aria-label={t("teilBank.switchLabel")} className="mt-4 flex flex-wrap gap-1">
      <Link href="/exam/bank" aria-current={active === "items" ? "page" : undefined} className={tab(active === "items")}>
        {t("teilBank.switchItems")}
      </Link>
      <Link href={TEIL_BANK_PATH} aria-current={active === "sets" ? "page" : undefined} className={tab(active === "sets")}>
        {t("teilBank.switchSets")}
        {openCount > 0 ? <span className="tnum ml-1.5 font-normal">· {t("teilBank.switchOpen", { n: openCount })}</span> : null}
      </Link>
    </nav>
  );
}
