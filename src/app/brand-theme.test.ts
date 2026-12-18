import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/** The panel and the pages around the exam wear the exam's look (2026-12-18): its theme block takes the exam's tokens, and every text pair on it stays readable. */
const read = (file: string) => readFileSync(path.resolve(process.cwd(), file), "utf8");
const css = read("src/app/globals.css");

function vars(header: string): Record<string, string> {
  const start = css.indexOf(`\n${header} {`);
  expect(start, header).toBeGreaterThan(-1);
  const body = css.slice(start, css.indexOf("\n}", start));
  return Object.fromEntries([...body.matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/g)].map((m) => [m[1], m[2].trim().toLowerCase()]));
}
const base = vars("@theme");
const panel = vars("html:has(.brand-theme)");

function hex(name: string): string {
  const value = panel[name] ?? base[name];
  const ref = value?.match(/^var\((--[a-z0-9-]+)\)$/)?.[1];
  return ref ? (ref in base && !(ref in panel) ? base[ref] : hex(ref)) : value;
}
function contrast(a: string, b: string): number {
  const lum = (h: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

describe("the brand theme", () => {
  it("is worn by the manager shell, the sign-in pages and the pages around the exam", () => {
    for (const file of ["src/app/(manager)/layout.tsx", "src/app/(auth)/login/page.tsx", "src/app/(auth)/setup/[token]/page.tsx", "src/components/candidate/Shell.tsx", "src/components/hiring/candidate/frame.tsx"]) expect(read(file), file).toContain("brand-theme");
  });

  it("takes its ground, ink, primary fill and fonts from the exam", () => {
    expect(hex("--background")).toBe(base["--color-ex-bg"]);
    expect(hex("--color-ink")).toBe(base["--color-ex-ink"]);
    expect(hex("--color-brand")).toBe(base["--color-ex-yellow"]);
    expect(hex("--sidebar")).toBe(base["--color-surface"]);
    expect(hex("--sidebar-primary")).toBe(base["--color-ex-yellow"]);
    expect(panel["--font-sans"]).toBe("var(--font-exam-body)");
  });

  it.each([
    ["--color-ink", "--background"],
    ["--color-ink-2", "--background"],
    ["--color-muted", "--background"],
    ["--color-muted", "--color-canvas"],
    ["--color-muted", "--color-cream"],
    ["--color-muted", "--color-disabled"],
    ["--color-accent", "--background"],
    ["--color-accent", "--color-accent-soft"],
    ["--color-danger", "--background"],
    ["--color-on-brand", "--color-brand"],
    ["--color-ink", "--color-yellow-soft"],
    ["--sidebar-foreground", "--sidebar"],
    ["--sidebar-foreground", "--sidebar-accent"],
    ["--sidebar-primary-foreground", "--sidebar-primary"],
  ])("%s reads on %s (4.5:1)", (text, ground) => {
    expect(contrast(hex(text), hex(ground))).toBeGreaterThanOrEqual(4.5);
  });

  it("keeps field and control edges findable (3:1) on white and on the ground", () => {
    for (const ground of ["--background", "--color-surface"]) expect(contrast(hex("--color-edge"), hex(ground))).toBeGreaterThanOrEqual(3);
  });
});
