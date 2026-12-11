import { describe, expect, it } from "vitest";
import { createTranslator } from "next-intl";
import { candidateMessages } from "@/i18n/candidate";
import { CANDIDATE_LOCALES } from "@/i18n/locale";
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

describe("speaking task layout", () => {
  it("puts the task beside the recorder from lg, in the page's one scroll: nothing scrolls on its own (owner 2026-12-10)", () => {
    // Two columns on a computer, stacked below lg (the task first). A writing task has its own page (WritingTask).
    expect(TASK_SPLIT).toMatch(/^flex flex-col /);
    expect(TASK_SPLIT).toContain("lg:grid lg:grid-cols-[");
    expect(TASK_SPLIT).toContain("lg:items-start");
    for (const c of [TASK_SPLIT, TASK_LEFT, TASK_RIGHT]) {
      expect(c).not.toContain("overflow");
      expect(c).not.toMatch(/\bh-\[/);
      expect(c).not.toContain("max-h");
    }
  });

  it("uses logical, dash-free classes", () => {
    for (const c of [TASK_SPLIT, TASK_LEFT, TASK_RIGHT]) expect(c).not.toMatch(/\b(pl|pr|ml|mr|left|right|text-left|text-right)-/);
  });
});
