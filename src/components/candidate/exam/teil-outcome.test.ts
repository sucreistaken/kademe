import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CandidateIntl } from "@/components/candidate/Intl";
import { Finished } from "@/components/candidate/Finished";
import { candidateT } from "@/i18n/candidate";
import { CANDIDATE_LOCALES, type CandidateLocale } from "@/i18n/locale";
import { candidateSafe } from "@/lib/candidate-safe";
import type { StudentResult } from "@/lib/exam-flow";
import { computeTeilResult, type TeilPartInput, type TeilResultInput } from "@/lib/exam/teil/scoring";
import { studentTeilResult, type StudentTeilResult } from "@/lib/exam/teil/student-view";
import type { TeilSkill } from "@/lib/exam/teil/types";
import { AnalysisView } from "./AnalysisView";
import { StudentSheet } from "./student-sheet";
import { teilNumberText, TeilOutcome, type TeilTr } from "./teil-outcome";

/**
 * The released Teil exam in the student's language (plan 2026-12-04, P5.2): outcome and band, points per module with the
 * minimum, total, the next course, the skills and parts to practise. Never a level, a percentage or a colour for the
 * outcome, and nothing `candidateSafe` would strip.
 */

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

const input: TeilResultInput = {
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
};

const computed = computeTeilResult(input);
const full = studentTeilResult(computed, "PASS", "FULL") as StudentTeilResult;

const released = (teil: StudentTeilResult | undefined, over: Partial<StudentResult> = {}): StudentResult => ({
  visibility: "FULL",
  released: true,
  awaitingTeacher: false,
  levelShown: false,
  teil,
  ...over,
});

const teilT = (locale: CandidateLocale): TeilTr => (key, values) => candidateT(locale)(`teilOutcome.${key}` as never, values as never);

function view(result: StudentResult, locale: CandidateLocale) {
  const t = candidateT(locale);
  return renderToStaticMarkup(
    createElement(AnalysisView, {
      result,
      t: (k: string, v?: Record<string, string | number>) => t(`analysis.${k}` as never, v as never),
      sectionName: (s: string) => t(`section.${s}` as never),
      teil: { t: teilT(locale), locale },
    } as never),
  );
}

describe("TeilOutcome", () => {
  it("renders the outcome, the module rows with their minimum, the total and the next course in every locale", () => {
    for (const locale of CANDIDATE_LOCALES) {
      const t = candidateT(locale);
      const out = text(view(released(full), locale));
      expect(out, locale).toContain(t("teilOutcome.bandBESTANDEN"));
      expect(out, locale).toContain(t("teilOutcome.total", { points: teilNumberText(145.6, locale), max: "200" }));
      expect(out, locale).toContain(t("teilOutcome.next", { course: "B2.1" }));
      expect(out, locale).toContain(t("teilOutcome.skillPoints", { points: teilNumberText(26.6, locale), max: "40" }));
      expect(out, locale).toContain(t("teilOutcome.skillMinimum", { minimum: "24" }));
      expect(out, locale).toContain(t("teilOutcome.caution"));
      expect(out, locale).toContain("Lesen 2");
      expect(out, locale).toContain(t("teilOutcome.omitted", { parts: "Sprechen 3" }));
      expect(out, locale).not.toContain("%");
      expect(out, locale).not.toMatch(/\{|\}/);
      expect(out, locale).not.toContain("—");
    }
  });

  it("writes the decimal comma in German and Turkish and the point in English", () => {
    expect(text(view(released(full), "de"))).toContain("145,6");
    expect(text(view(released(full), "tr"))).toContain("145,6");
    expect(text(view(released(full), "en"))).toContain("145.6");
  });

  it("not passed reads as one calm box without a course or a colour", () => {
    const failed = studentTeilResult(computeTeilResult({ ...input, purpose: "VERIFICATION" }), "FAIL", "FULL") as StudentTeilResult;
    const html = view(released(failed), "en");
    expect(text(html)).toContain("Not passed");
    expect(text(html)).not.toContain("Course to continue in");
    expect(html).not.toMatch(/(text|bg)-(error|red|success)/);
  });

  it("overall visibility shows the decision and the total only", () => {
    const overall = studentTeilResult(computed, "PASS", "OVERALL") as StudentTeilResult;
    const out = text(view(released(overall, { visibility: "OVERALL" }), "en"));
    expect(out).toContain("Passed");
    expect(out).toContain("Total: 145.6 of 200 points");
    expect(out).not.toContain("By module");
    expect(out).not.toContain("Parts to practise");
  });

  it("is drawn by the student sheet and the finish screen as well, with no level", () => {
    for (const locale of CANDIDATE_LOCALES) {
      const t = candidateT(locale);
      const sheet = text(
        renderToStaticMarkup(
          createElement(StudentSheet, { schoolName: "Sprachschule Muster", studentName: "Ada", examName: "Abschlusstest B1", date: null, result: released(full), locale }),
        ),
      );
      expect(sheet, locale).toContain(t("teilOutcome.bandBESTANDEN"));
      expect(sheet, locale).not.toContain(t("analysis.levelLabel"));

      const done = text(
        renderToStaticMarkup(
          createElement(CandidateIntl, { locale, timeZone: "UTC" } as ComponentProps<typeof CandidateIntl>, [
            createElement(Finished, {
              key: "f",
              token: "t".repeat(43),
              name: "Ada",
              result: released(full),
              terminated: false,
              terminationReason: null,
              contactEmail: null,
              feedbackAnswered: true,
              mode: "COURSE_TEST",
              teil: true,
            }),
          ]),
        ),
      );
      expect(done, locale).toContain(t("teilOutcome.total", { points: teilNumberText(145.6, locale), max: "200" }));
    }
  });

  it("the finish screen says the teacher is working until the result is released, and honours visibility NONE", () => {
    const render = (result: StudentResult, locale: CandidateLocale = "en") =>
      text(
        renderToStaticMarkup(
          createElement(CandidateIntl, { locale, timeZone: "UTC" } as ComponentProps<typeof CandidateIntl>, [
            createElement(Finished, { key: "f", token: "t".repeat(43), name: "Ada", result, terminated: false, terminationReason: null, contactEmail: null, feedbackAnswered: true, teil: true }),
          ]),
        ),
      );
    const waiting: StudentResult = { visibility: "FULL", released: false, awaitingTeacher: true, levelShown: false };
    expect(render(waiting)).toContain(candidateT("en")("teilOutcome.wait"));
    expect(render(waiting)).not.toContain("Your level");
    expect(render({ ...waiting, visibility: "NONE" })).toContain(candidateT("en")("result.none"));
  });
});

describe("a Teil result on the student surface", () => {
  it("candidateSafe keeps every field of the student result", () => {
    expect(candidateSafe(full)).toEqual(full);
    const result = released(full);
    expect(candidateSafe(result)).toEqual(result);
    expect(Object.keys(candidateSafe(full)).sort()).toEqual(Object.keys(full).sort());
  });

  it("the TeilOutcome component alone renders without an analysis", () => {
    const html = renderToStaticMarkup(
      createElement(TeilOutcome, { teil: full, t: teilT("en"), locale: "en", sectionName: (s: string) => candidateT("en")(`section.${s}` as never) } as never),
    );
    expect(text(html)).toContain("Passed");
  });
});
