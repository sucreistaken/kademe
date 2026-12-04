import { createElement, type FC, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it } from "vitest";
import { teilLevelPlans, teilTargetOf } from "@/app/(manager)/exam/students/new/teil-plan";
import { managerMessages } from "@/i18n/manager";
import { teilLevelsStock } from "@/lib/exam/teil/stock";
import { teilParts } from "@/lib/exam/teil/template";
import type { TeilFormat, TeilLevel, TeilStockCount } from "@/lib/exam/teil/types";
import { TeilCourseKindChoice, TeilModulePicker, TeilPlanLines } from "./teil-modules";

// The real provider types `children` as required, which createElement's third argument cannot satisfy.
const Provider = NextIntlClientProvider as unknown as FC<{ locale: string; messages: Record<string, unknown>; timeZone?: string; children?: ReactNode }>;
const noop = () => {};
type Locale = "tr" | "en" | "de";
const render = (locale: Locale, child: ReactNode) =>
  renderToStaticMarkup(createElement(Provider, { locale, timeZone: "Europe/Berlin", messages: managerMessages[locale] as unknown as Record<string, unknown> }, child));

/** Every input of a group with its value, checked and disabled state (React does not keep prop order in the markup). */
function inputs(html: string, name: string) {
  return [...html.matchAll(/<input\b[^>]*>/g)]
    .map((m) => m[0])
    .filter((tag) => tag.includes(`name="${name}"`))
    .map((tag) => ({ value: /value="([^"]*)"/.exec(tag)?.[1] ?? "", checked: /\bchecked=""/.test(tag), disabled: /\bdisabled=""/.test(tag) }));
}

const sets = (level: TeilLevel, pairs: Array<[string, TeilFormat]>): TeilStockCount[] => pairs.map(([part, format]) => ({ level, part, format, sets: 1, bySource: { OFFICIAL: 1 } }));
const full = (level: TeilLevel): TeilStockCount[] =>
  sets(level, teilParts(level).flatMap((p) => p.components.filter((c) => c.format !== "DIALOG").map((c) => [p.id, c.format] as [string, TeilFormat])));
/** B2: Lesen without Lesen 2, Sprachbausteine and Sprechen 2 stocked. */
const B2 = teilLevelsStock(sets("B2", [["L1", "MATCH"], ["L3", "MC3"], ["L3", "SENTENCE_GAP"], ["SB1", "CLOZE_MC3"], ["SB2", "WORDBANK"], ["S2", "AUDIO"]]));

const picker = (locale: Locale, over: Partial<Parameters<typeof TeilModulePicker>[0]> = {}) =>
  render(
    locale,
    createElement(TeilModulePicker, {
      levels: ["B2"],
      stock: B2,
      value: ["SB", "S"],
      onChange: noop,
      preferOld: false,
      onPreferOld: noop,
      oldName: "Kurs sonu sınavı B2",
      oldOffered: true,
      ...over,
    }),
  );

describe("the module picker", () => {
  it("offers the stocked modules, checked, and closes the empty ones, naming their empty parts", () => {
    const html = picker("de");
    expect(inputs(html, "invite-teil-modules")).toEqual([
      { value: "L", checked: false, disabled: true },
      { value: "SB", checked: true, disabled: false },
      { value: "H", checked: false, disabled: true },
      { value: "W", checked: false, disabled: true },
      { value: "S", checked: true, disabled: false },
    ]);
    expect(html).toContain("Leer: Lesen 2");
    expect(html).toContain("Leer: Hören 1, Hören 2, Hören 3");
    expect(picker("tr")).toContain("Boş: Lesen 2");
    expect(picker("en")).toContain("Empty: Lesen 2");
  });

  it("names the dialogue parts as coming later", () => {
    expect(picker("tr")).toContain("Sprechen 1, Sprechen 3, Sprechen 4");
    expect(picker("en")).toContain("Dialogue parts come later");
  });

  it("gives a stocked module its section and minutes", () => {
    expect(picker("tr")).toContain("Konuşma · 8 dk");
    expect(picker("en")).toContain("Speaking · 8 min");
  });

  it("names each level's empty parts when the list has several", () => {
    const html = picker("en", { levels: ["B1", "B2"], stock: teilLevelsStock([...full("B1"), ...sets("B2", [["S2", "AUDIO"]])]) });
    expect(html).toContain("B2 empty: Lesen 1, Lesen 2, Lesen 3");
    expect(inputs(html, "invite-teil-modules").every((i) => !i.disabled)).toBe(true);
  });

  it("offers the previous exam only when asked to, and closes the modules once it is chosen", () => {
    expect(inputs(picker("tr"), "invite-teil-old")).toEqual([{ value: "old", checked: false, disabled: false }]);
    expect(picker("tr")).toContain("Kurs sonu sınavı B2");
    expect(inputs(picker("tr", { oldOffered: false }), "invite-teil-old")).toEqual([]);
    const chosen = picker("tr", { preferOld: true });
    expect(inputs(chosen, "invite-teil-old")[0].checked).toBe(true);
    expect(inputs(chosen, "invite-teil-modules").every((i) => i.disabled)).toBe(true);
  });

  it("has no em-dash in any language", () => {
    for (const locale of ["tr", "en", "de"] as const) expect(picker(locale)).not.toContain("\u2014");
  });
});

describe("the summary lines per level", () => {
  const lines = (locale: Locale, plans: Parameters<typeof TeilPlanLines>[0]["plans"]) => render(locale, createElement(TeilPlanLines, { plans }));

  it("B2 with both sittings: the modules and each sitting's minutes", () => {
    const plans = teilLevelPlans({ target: teilTargetOf("course-b2", null)!, levels: ["B2", "B2", "B2"], request: { modules: ["L", "SB", "H", "W", "S"], preferOld: false }, stock: teilLevelsStock(full("B2")) });
    expect(lines("en", plans)).toContain("B2 · 3 students: Teil exam, Lesen + Sprachbausteine + Hören + Schreiben + Sprechen, sitting 1 132 min, sitting 2 73 min");
  });

  it("a split list: Teil for one level, the previous exam with its empty parts for another", () => {
    const stock = teilLevelsStock(full("B1"));
    const plans = teilLevelPlans({ target: teilTargetOf("level-check", null)!, levels: ["B1", "B2", "C2"], request: { modules: ["L", "H", "SB"], preferOld: false }, stock });
    const html = lines("tr", plans);
    expect(html).toContain("B1 · 1 öğrenci: Teil sınavı, Lesen + Sprachbausteine + Hören, 120 dk");
    expect(html).toContain("B2 · 1 öğrenci: önceki sınav, boş: Lesen 1");
    expect(html).toContain("C2 · 1 öğrenci: önceki sınav (bu seviyenin Teil sınavı yok)");
  });

  it("the C1 Abschlusstest without stock cannot be invited; the previous exam by choice says so", () => {
    const none = teilLevelPlans({ target: teilTargetOf("teil-final", { level: "C1" })!, levels: ["C1"], request: { level: "C1", modules: [], preferOld: false }, stock: teilLevelsStock([]) });
    expect(lines("de", none)).toContain("C1 · 1 Lernende/r: keine Einladung möglich, leer: Lesen 1");
    const chosen = teilLevelPlans({ target: teilTargetOf("level-check", null)!, levels: ["B1"], request: { modules: ["L"], preferOld: true }, stock: teilLevelsStock(sets("B1", [["L1", "MATCH"], ["L2", "MATCH"], ["L3", "TF"], ["L3", "MC3"]])) });
    expect(lines("en", chosen)).toContain("B1 · 1 student: previous exam (your choice)");
  });
});

describe("the course test choice with the C1 Abschlusstest", () => {
  const kinds = (kind: "INTERIM" | "FINAL" | null, course: Parameters<typeof TeilCourseKindChoice>[0]["course"] = null) =>
    render("de", createElement(TeilCourseKindChoice, { kind, course, onKind: noop, onCourse: noop, onFinalC1: noop }));

  it("adds C1 to the Abschlusstest's courses only", () => {
    expect(inputs(kinds("FINAL"), "invite-course").map((r) => r.value)).toEqual(["A1", "A2", "B1", "B2", "C1"]);
    expect(inputs(kinds("INTERIM"), "invite-course").map((r) => r.value)).toEqual(["A1.1", "A2.1", "B1.1", "B2.1"]);
    expect(inputs(kinds(null), "invite-course")).toEqual([]);
  });

  it("marks C1 when it is the choice, and only C1", () => {
    expect(inputs(kinds("FINAL", "C1"), "invite-course").filter((r) => r.checked).map((r) => r.value)).toEqual(["C1"]);
    expect(inputs(kinds("FINAL", "B1"), "invite-course").filter((r) => r.checked).map((r) => r.value)).toEqual(["B1"]);
  });
});
