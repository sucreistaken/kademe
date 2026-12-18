import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { RouteTabs } from "./route-tabs";
import { tabClearsHash } from "./route-tab-link";

/**
 * B-M8: a route tab to the page already shown, pressed while a hash step is
 * open there (settings#team-members, the overview's #publish): next/link
 * changes the address without a hashchange, so the step would stay on screen.
 * The tab takes the hash away instead, and the page's view comes back.
 */
describe("a route tab pressed on its own page while a hash step is open", () => {
  it("clears the hash only for a tab to this very path while the address has one", () => {
    const here = (pathname: string, hash: string) => ({ pathname, hash });
    expect(tabClearsHash("/hiring/openings/o1/settings", here("/hiring/openings/o1/settings", "#team-members"))).toBe(true);
    expect(tabClearsHash("/hiring/openings/o1", here("/hiring/openings/o1", "#publish"))).toBe(true);
    expect(tabClearsHash("/hiring/openings/o1/settings", here("/hiring/openings/o1/settings", ""))).toBe(false);
    expect(tabClearsHash("/hiring/openings/o1/candidates", here("/hiring/openings/o1/settings", "#team-members"))).toBe(false);
    expect(tabClearsHash("/hiring/openings/o1", here("/hiring/openings/o1/settings", "#team-members"))).toBe(false);
  });

  it("fills the current tab with ink and marks it for assistive technology; a second row only edges it", () => {
    const render = (size?: "sm") =>
      renderToStaticMarkup(
        createElement(RouteTabs, {
          label: "Alım sekmeleri",
          size,
          items: [
            { href: "/x", label: "Genel bakış", active: true },
            { href: "/x/settings", label: "Ekip ve kurallar", active: false },
          ],
        }),
      );
    const tag = (html: string, href: string) => (html.match(/<a [^>]*>/g) ?? []).find((a) => a.includes(`href="${href}"`)) ?? "";
    expect(tag(render(), "/x")).toContain('aria-current="page"');
    expect(tag(render(), "/x")).toContain("bg-ink");
    expect(tag(render(), "/x/settings")).not.toMatch(/aria-current|bg-ink/);
    expect(tag(render("sm"), "/x")).toContain("border-ink");
    expect(tag(render("sm"), "/x")).not.toContain("bg-ink");
  });
});
