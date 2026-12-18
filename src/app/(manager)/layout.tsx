import Link from "next/link";
import { requireUser } from "@/server/session";
import { ManagerNav } from "@/components/manager/nav";
import { LangSwitch } from "@/components/manager/lang-switch";
import { ManagerIntl } from "@/components/manager/Intl";
import { ORG_TIMEZONE } from "@/lib/org-timezone";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { managerLocale } from "@/i18n/manager-locale";
import { managerT } from "@/i18n/manager";
import { buildNav } from "@/solutions/registry";
import { contentLocale } from "@/i18n/locale";

/**
 * Panel shell (HIRING-UX 4.1): a 240px grouped side menu (Today, one group per
 * solution, Advanced, Settings) and the page. Below 1024px the menu
 * becomes a sheet opened from a top bar. The menu comes from the solution registry and lists
 * only routes that exist; a test checks every entry against its page file.
 */
export default async function ManagerLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const locale = await managerLocale();
  const t = managerT(locale);
  // Locale aware on purpose: `toUpperCase()` turns "İpek" into "IPEK".
  const initials = user.name
    .split(" ")
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toLocaleUpperCase(locale);
  const groups = buildNav(contentLocale(locale), { today: t("nav.dashboard"), settings: t("nav.settings"), advanced: t("nav.advanced") });

  return (
    <SidebarProvider lang={locale} className="panel-theme" style={{ "--sidebar-width": "240px" } as React.CSSProperties}>
      <ManagerNav
        groups={groups}
        mobileTitle={t("nav.menuTitle")}
        mobileDescription={t("nav.menuDescription")}
        byline={t("brand.byline")}
        footer={
          <div className="flex items-center gap-2.5">
            <LangSwitch locale={locale} />
            <span className="truncate text-[13px] text-sidebar-foreground">{user.name}</span>
            <span
              className="ml-auto grid size-7 shrink-0 place-items-center rounded-full bg-sidebar-accent text-[11px] font-semibold text-white"
              aria-hidden
            >
              {initials}
            </span>
          </div>
        }
      />
      <div className="flex min-h-screen min-w-0 flex-1 flex-col">
        <header className="flex h-14 items-center gap-3 bg-sidebar px-4 text-white lg:hidden">
          <SidebarTrigger aria-label={t("nav.openMenu")} className="text-white hover:bg-sidebar-accent hover:text-white" />
          <Link href="/dashboard" className="font-exam-head text-[17px] font-semibold">
            Kademe
          </Link>
        </header>
        <ManagerIntl locale={locale} timeZone={ORG_TIMEZONE}>{children}</ManagerIntl>
      </div>
    </SidebarProvider>
  );
}
