import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { managerT } from "@/i18n/manager";
import { computeTeilResult, type TeilPartInput, type TeilResultInput } from "@/lib/exam/teil/scoring";
import type { TeilSkill } from "@/lib/exam/teil/types";
import { TEACHER_COPY_LOCALE } from "./model";
import { buildTeilReport } from "./teil-model";
import { TeilReportSheet } from "./teil-report-sheet";
import teilReportTr from "@/i18n/messages/teil-report.tr.json";
import teilReportEn from "@/i18n/messages/teil-report.en.json";
import teilReportDe from "@/i18n/messages/teil-report.de.json";

/** The German Teil sheet the way the report page renders it. */

const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ");

const part = (skill: TeilSkill, id: string, points: number | null, max: number, over: Partial<TeilPartInput> = {}): TeilPartInput => ({
  part: id,
  skill,
  kind: skill === "W" || skill === "S" ? "PRODUCTIVE" : "OBJECTIVE",
  deferred: false,
  served: true,
  right: points ?? 0,
  wrong: 0,
  blank: 0,
  units: max,
  points,
  max,
  unmatchedShort: 0,
  ...over,
});

const input = (over: Partial<TeilResultInput> = {}): TeilResultInput => ({
  purpose: "FINAL",
  level: "B1",
  modules: ["L", "H", "SB", "W", "S"],
  states: { L: "SAT", H: "SAT", SB: "SAT", W: "SAT", S: "SAT" },
  parts: [
    part("L", "L1", 17, 20),
    part("L", "L2", 3, 10),
    part("H", "H1", 24, 30),
    part("SB", "SB1", 18, 24),
    part("W", "W1", 38, 50),
    part("S", "S2", 34, 50),
    part("S", "S3", null, 15, { deferred: true }),
  ],
  close: null,
  ended: true,
  ...over,
});

function sheet(over: Partial<TeilResultInput> = {}, finalOutcome: string | null = "PASS") {
  const teil = computeTeilResult(input(over));
  const built = buildTeilReport(
    {
      status: "FINAL",
      schoolName: "Sprachschule Muster",
      studentName: "Ada Lovelace",
      examDate: new Date("2026-12-01T09:00:00Z"),
      teacherName: "Frau Beispiel",
      finalizedAt: new Date("2026-12-02T09:00:00Z"),
      attemptId: "7f0c2c1e-1111-4222-8333-444455556666",
      teil,
      finalOutcome,
    },
    "test-secret",
  );
  if (!built.ok) throw new Error("expected a model");
  return renderToStaticMarkup(createElement(TeilReportSheet, { model: built.model, t: managerT(TEACHER_COPY_LOCALE), locale: TEACHER_COPY_LOCALE }));
}

describe("the German Teil sheet", () => {
  it("prints the example with decimal commas, the band, the recommendation and the omitted part", () => {
    const out = text(sheet());
    expect(out).toContain("145,6 / 200");
    expect(out).toContain("26,6 / 40");
    expect(out).toContain("Abschlusstest B1");
    expect(out).toContain("Bestanden");
    expect(out).toContain("Empfehlung: B2.1");
    expect(out).toContain("Sprechen 3");
    expect(out).toContain("Eine einzelne Prüfung erlaubt keine sichere Diagnose; Teile mit weniger als 5 Aufgaben sind nicht aussagekräftig.");
    expect(out).toContain("Mehrere Bedingungen abwägen");
    expect(out).toContain("Unterschrift Lehrkraft");
    // No number is written with a decimal point ("2.1" in "B2.1" is a course name, not a number).
    expect(out).not.toMatch(/(?<![A-Z]\d)\b\d+\.\d\b/);
  });

  it("a failed exam says why and shows no recommendation of a pass", () => {
    const out = text(
      sheet({ parts: [part("L", "L1", 28, 40), part("H", "H1", 28, 40), part("SB", "SB1", 14, 20), part("W", "W1", 34.96, 50), part("S", "S2", 35, 50)] }, "FAIL"),
    );
    expect(out).toContain("139,9");
    expect(out).not.toContain("140,0");
    expect(out).toContain("Nicht bestanden");
    expect(out).toContain("unter 70 % der Höchstpunktzahl");
  });

  it("has no em-dash and no Turkish text anywhere on the German sheet", () => {
    const out = text(sheet());
    expect(out).not.toContain("—");
    expect(out).not.toMatch(/[ışğİŞĞ]/);
    // Every Turkish string of the sheet's namespace, as written in the panel's Turkish: none of them may appear.
    const de = teilReportDe.teilReport as Record<string, string>;
    for (const [key, value] of Object.entries(teilReportTr.teilReport as Record<string, string>)) {
      const plain = value.replace(/\{[^}]+\}/g, "").trim();
      if (plain.length < 4 || (de[key] ?? "").includes(plain)) continue;
      expect(out, key).not.toContain(plain);
    }
  });

  it("keeps the three manager locales in step and free of em-dashes", () => {
    const keys = (o: object) => Object.keys(o).sort();
    expect(keys(teilReportEn.teilReport)).toEqual(keys(teilReportTr.teilReport));
    expect(keys(teilReportDe.teilReport)).toEqual(keys(teilReportTr.teilReport));
    for (const dict of [teilReportTr, teilReportEn, teilReportDe]) expect(JSON.stringify(dict)).not.toContain("—");
  });
});
