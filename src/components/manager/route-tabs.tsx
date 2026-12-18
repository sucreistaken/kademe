import { tabLook } from "@/components/panel/tab-look";
import { cn } from "@/lib/cn";
import { RouteTabLink } from "./route-tab-link";

/**
 * Tabs that are routes (HIRING-UX 5.4 "route sekmeleri"). The active tab is
 * the ink pill of every panel tab (tabLook). Each tab is a RouteTabLink: on its
 * own page with a hash step open, it brings the page's view back (B-M8).
 */
export function RouteTabs({
  label,
  items,
  size = "md",
}: {
  label: string;
  items: Array<{ href: string; label: string; active: boolean }>;
  size?: "md" | "sm";
}) {
  return (
    <nav aria-label={label} className="flex gap-1 overflow-x-auto">
      {items.map((item) => (
        <RouteTabLink
          key={item.href}
          href={item.href}
          aria-current={item.active ? "page" : undefined}
          className={cn(tabLook(item.active, size === "sm" ? "sub" : "main"), "shrink-0")}
        >
          {item.label}
        </RouteTabLink>
      ))}
    </nav>
  );
}
