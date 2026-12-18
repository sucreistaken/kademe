import Link from "next/link";
import type { managerT } from "@/i18n/manager";
import { tabLook } from "@/components/panel/tab-look";
import { TEIL_BANK_PATH } from "./model";

type T = ReturnType<typeof managerT>;

/**
 * The bank's two views, under its title: the questions and the Teil sets. The Teil side names how many AI sets wait
 * for the teacher's review. Drawn like the bank's tabs (tabLook).
 */
export function BankViewSwitch({ active, openCount, t }: { active: "items" | "sets"; openCount: number; t: T }) {
  return (
    <nav aria-label={t("teilBank.switchLabel")} className="mt-4 flex flex-wrap gap-1">
      <Link href="/exam/bank" aria-current={active === "items" ? "page" : undefined} className={tabLook(active === "items")}>
        {t("teilBank.switchItems")}
      </Link>
      <Link href={TEIL_BANK_PATH} aria-current={active === "sets" ? "page" : undefined} className={tabLook(active === "sets")}>
        {t("teilBank.switchSets")}
        {openCount > 0 ? <span className="tnum ml-1.5 font-normal">· {t("teilBank.switchOpen", { n: openCount })}</span> : null}
      </Link>
    </nav>
  );
}
