"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Briefcase, FileText, IdCard, Library, Settings, Sun, Target, Users, type LucideIcon } from "lucide-react";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar";
import { BrandLockup } from "@/components/visual/brand-mark";
import { cn } from "@/lib/cn";
import type { NavGroupView } from "@/solutions/registry";
import type { NavIcon } from "@/solutions/types";

/**
 * P1: each menu item's 18px icon, by the name the registry gives it. The size
 * goes on the button as `[&_svg]:size-[18px]` so tailwind-merge replaces
 * SidebarMenuButton's `[&_svg]:size-4`; a class on the icon alone loses to it.
 */
const ICONS: Record<NavIcon, LucideIcon> = {
  sun: Sun,
  briefcase: Briefcase,
  users: Users,
  "file-text": FileText,
  library: Library,
  "id-card": IdCard,
  target: Target,
  settings: Settings,
};

/**
 * HIRING-UX 4.1: one panel, a grouped side menu, no mode switch. The menu is the exam's dark bar stood upright
 * (user 2026-12-18): ink ground, light text, and the current place is the exam's yellow pill with ink text.
 *
 * The classes use the same `data-active:` variant as SidebarMenuButton's base
 * classes, so tailwind-merge replaces them instead of leaving two rules to
 * fight in the cascade. shadcn's `data-active` variant sits in `:where()` (no
 * specificity), so the base `hover:` ground would win on the active item; the
 * `data-active:hover:` pair keeps the active look under the pointer.
 */
const ACTIVE =
  "relative rounded-full px-3 data-active:bg-sidebar-primary data-active:font-semibold data-active:text-sidebar-primary-foreground " +
  "data-active:hover:bg-sidebar-primary data-active:hover:text-sidebar-primary-foreground";

export function ManagerNav({
  groups,
  footer,
  mobileTitle,
  mobileDescription,
  byline,
}: {
  groups: NavGroupView[];
  footer: React.ReactNode;
  /** "a Campus German product", already in the panel's language. */
  byline: string;
  /** Screen-reader title and description of the sheet the menu becomes below 1024px. */
  mobileTitle: string;
  mobileDescription: string;
}) {
  const pathname = usePathname();
  return (
    <Sidebar mobileTitle={mobileTitle} mobileDescription={mobileDescription}>
      <SidebarHeader className="flex-row items-center px-4 py-4">
        <Link href="/dashboard">
          <BrandLockup byline={byline} onInk />
        </Link>
      </SidebarHeader>
      <SidebarContent>
        {groups.map((group) => (
          <SidebarGroup key={group.key} className={group.key === "settings" ? "mt-auto border-t border-sidebar-border" : undefined}>
            {group.label ? (
              <SidebarGroupLabel className="px-3 text-[13px] font-semibold text-sidebar-foreground/80">
                {group.label}
              </SidebarGroupLabel>
            ) : null}
            <SidebarGroupContent>
              <SidebarMenu>
                {group.items.map((item) => {
                  const active = [item.href, ...(item.activeFor ?? [])].some((p) => pathname === p || pathname.startsWith(`${p}/`));
                  const Icon = ICONS[item.icon];
                  return (
                    <SidebarMenuItem key={item.href}>
                      <SidebarMenuButton asChild isActive={active} className={cn("h-10 text-[15px] text-sidebar-foreground [&_svg]:size-[18px]", ACTIVE)}>
                        <Link href={item.href} aria-current={active ? "page" : undefined}>
                          <Icon className="size-[18px] shrink-0" strokeWidth={1.75} aria-hidden />
                          {item.label}
                        </Link>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  );
                })}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}
      </SidebarContent>
      <SidebarFooter className="border-t border-sidebar-border px-4 py-3">{footer}</SidebarFooter>
    </Sidebar>
  );
}
