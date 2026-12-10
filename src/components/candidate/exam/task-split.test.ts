import { describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createTranslator } from "next-intl";
import { candidateMessages } from "@/i18n/candidate";
import { CANDIDATE_LOCALES } from "@/i18n/locale";

vi.mock("@/i18n/candidate-client", () => ({
  useT: () => (key: string) => key,
}));
vi.mock("next-intl", async (orig) => ({ ...(await orig<typeof import("next-intl")>()), useLocale: () => "en" }));

import type { CandidateItem } from "@/lib/exam/safe";
import { WritingItem } from "./ItemView";
import { TASK_LEFT, TASK_RIGHT, TASK_SPLIT } from "./item-parts";

describe("invite section task count", () => {
  const count = (locale: (typeof CANDIDATE_LOCALES)[number], n: number) =>
    createTranslator({ locale, messages: candidateMessages[locale] })(
      "exam.tasks" as never,
      { n } as never,
    );
  it("is a singular form for one in English, German and Spanish", () => {
    expect(count("en", 1)).toBe("1 task");
    expect(count("de", 1)).toBe("1 Aufgabe");
    expect(count("es", 1)).toBe("1 tarea");
    expect(count("en", 3)).toBe("3 tasks");
  });
  it("covers the Arabic plural categories and the Turkish single form", () => {
    expect(count("ar", 1)).toBe("مهمة واحدة");
    expect(count("ar", 2)).toBe("مهمتان");
    expect(count("ar", 3)).toBe("3 مهام");
    expect(count("tr", 1)).toBe("1 görev");
    expect(count("tr", 4)).toBe("4 görev");
  });
});

describe("writing task layout", () => {
  const item = {
    sequence: 1,
    section: "WRITING",
    type: "WRITING_PROMPT",
    prompt: "Ihr Chef ist krank.\n\nSchreiben Sie ihm eine Nachricht.",
    content: { kind: "WRITING", minWords: 40, maxWords: 80 },
  } as unknown as CandidateItem;
  const html = renderToStaticMarkup(createElement(WritingItem, { item, answer: {}, onChange: () => {}, disabled: false }));

  it("puts the task beside the answer from lg, in the page's one scroll: nothing scrolls on its own (owner 2026-12-10)", () => {
    // Two columns on a computer, stacked below lg (the task first).
    expect(TASK_SPLIT).toMatch(/^flex flex-col /);
    expect(TASK_SPLIT).toContain("lg:grid lg:grid-cols-[");
    expect(TASK_SPLIT).toContain("lg:items-start");
    for (const c of [TASK_SPLIT, TASK_LEFT, TASK_RIGHT]) {
      expect(c).not.toContain("overflow");
      expect(c).not.toMatch(/\bh-\[/);
      expect(c).not.toContain("max-h");
    }
    expect(html).toContain(`<div class="${TASK_SPLIT}"><div class="${TASK_LEFT}"`);
    expect(html.indexOf("Schreiben Sie ihm eine Nachricht.")).toBeLessThan(html.indexOf("<textarea"));
    expect(html).toMatch(/<textarea[^>]*rows="14"/);
    // From lg the box only gets a minimum height from the viewport (it fills the visible height beside the task); never a
    // fixed or maximum height that would make the answer column taller than the view or scroll on its own.
    const box = /<textarea[^>]*class="([^"]*)"/.exec(html)?.[1] ?? "";
    expect(box.split(/\s+/).filter((c) => c.startsWith("lg:"))).toEqual(["lg:min-h-[calc(100dvh-17rem)]"]);
    // Nothing sticks before the columns are measured in the browser.
    expect(html).not.toContain("sticky");
    expect(html).not.toContain("data-stuck");
  });

  it("marks the task as the text the back button returns to, and the answer as the place it comes back to", () => {
    expect(html).toMatch(/<div class="min-w-0 scroll-mt-20" data-demo-task="" data-back-anchor="task" data-back-kind="task">/);
    expect(html).toContain('id="task-1-answer" data-back-for="task"');
  });

  it("uses logical, dash-free classes", () => {
    for (const c of [TASK_SPLIT, TASK_LEFT, TASK_RIGHT]) expect(c).not.toMatch(/\b(pl|pr|ml|mr|left|right|text-left|text-right)-/);
  });
});
