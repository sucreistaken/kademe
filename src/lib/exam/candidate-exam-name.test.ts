import { describe, expect, it } from "vitest";
import { candidateT } from "@/i18n/candidate";
import { EXAM_TEMPLATES } from "@/lib/exam/templates";
import { teilInvitationName } from "@/lib/exam/teil/templates";
import { candidateExamName } from "./candidate-exam-name";

/** What the exam creator writes for a template exam: the name, then the length (defaultExamName). */
const defaultExamName = (name: string, minutes: number, locale: "tr" | "en") => `${name}, ${minutes} ${locale === "tr" ? "dk" : "min"}`;

describe("the exam name a student reads", () => {
  const placement = EXAM_TEMPLATES.find((x) => x.key === "placement")!;

  it("a template published in Turkish reads in English for an English student", () => {
    expect(candidateExamName("Yerleştirme sınavı", "en")).toBe("Placement test");
  });

  it("a template published in English reads in Turkish for a Turkish student", () => {
    expect(candidateExamName("Placement test", "tr")).toBe("Yerleştirme sınavı");
  });

  it("the default name with minutes takes the minutes in the student's language", () => {
    expect(candidateExamName(defaultExamName(placement.name.tr, 45, "tr"), "en")).toBe("Placement test, 45 min");
    expect(candidateExamName(defaultExamName(placement.name.en, 45, "en"), "tr")).toBe("Yerleştirme sınavı, 45 dk");
  });

  it("every template name is found in both manager languages, for all five student languages", () => {
    for (const template of EXAM_TEMPLATES) {
      for (const from of ["tr", "en"] as const) {
        for (const to of ["tr", "en", "de", "es", "ar"] as const) {
          const t = candidateT(to);
          const key = { "quick-screen": "quickScreen", placement: "placement", "level-check": "levelCheck" }[template.key] as "placement";
          expect(candidateExamName(template.name[from], to)).toBe(t(`examNames.${key}`));
          expect(candidateExamName(defaultExamName(template.name[from], 30, from), to)).toBe(`${t(`examNames.${key}`)}, ${t("exam.minutes", { n: 30 })}`);
        }
      }
    }
  });

  it("the dictionary names match the templates' own names in Turkish and English", () => {
    for (const template of EXAM_TEMPLATES) {
      const key = { "quick-screen": "quickScreen", placement: "placement", "level-check": "levelCheck" }[template.key] as "placement";
      expect(candidateT("tr")(`examNames.${key}`)).toBe(template.name.tr);
      expect(candidateT("en")(`examNames.${key}`)).toBe(template.name.en);
    }
  });

  it("a name the manager typed or edited is shown as stored", () => {
    expect(candidateExamName("Yerleştirme sınavı (Ekim grubu)", "en")).toBe("Yerleştirme sınavı (Ekim grubu)");
    expect(candidateExamName("Placement test, extended", "tr")).toBe("Placement test, extended");
    expect(candidateExamName("Placement test, 45 minutes", "tr")).toBe("Placement test, 45 minutes");
    expect(candidateExamName("Ekim grubu", "ar")).toBe("Ekim grubu");
  });

  it("German, Spanish and Arabic have their own words for the template names and the consent note, not the English text", () => {
    const en = candidateT("en");
    for (const locale of ["de", "es", "ar"] as const) {
      const t = candidateT(locale);
      for (const key of ["examNames.quickScreen", "examNames.placement", "examNames.levelCheck", "exam.consentFallbackNote", "exam.consentShowTurkish", "exam.consentShowEnglish"] as const) {
        expect(t(key), `${locale} ${key}`).not.toBe(en(key));
      }
    }
  });

  it("the seeded placement exam name reads in the student's language", () => {
    expect(candidateExamName("Almanca seviye tespit sınavı", "de")).toBe("Einstufungstest Deutsch");
    expect(candidateExamName("Almanca seviye tespit sınavı", "es")).toBe("Examen de nivel de alemán");
    expect(candidateExamName("Almanca seviye tespit sınavı", "en")).toBe("German placement exam");
    expect(candidateExamName("German placement exam", "tr")).toBe("Almanca seviye tespit sınavı");
  });

  it("the level check stored in Turkish (the owner's printed report) reads in German, with or without the length", () => {
    expect(candidateExamName("Dört beceride seviye kontrolü", "de")).toBe("Niveaukontrolle in vier Fertigkeiten");
    expect(candidateExamName("Dört beceride seviye kontrolü, 75 dk", "de")).toBe("Niveaukontrolle in vier Fertigkeiten, 75 Min.");
    expect(candidateExamName("Four-skill level check", "de")).toBe("Niveaukontrolle in vier Fertigkeiten");
    expect(candidateExamName("Four-skill level check, 75 min", "de")).toBe("Niveaukontrolle in vier Fertigkeiten, 75 Min.");
  });

  it("is idempotent: a name that was already mapped stays as it is", () => {
    for (const locale of ["tr", "en", "de", "es", "ar"] as const) {
      const once = candidateExamName("Dört beceride seviye kontrolü, 75 dk", locale);
      expect(candidateExamName(once, locale)).toBe(once);
    }
  });
});

describe("the exam name a student reads: Teil exams (plan 2026-12-04, P6.1)", () => {
  it("a final Teil exam reads 'Abschlusstest <level>' in every language, C1 included", () => {
    for (const level of ["A1", "A2", "B1", "B2", "C1"] as const) {
      for (const panel of ["tr", "en", "de"] as const) {
        for (const locale of ["tr", "en", "de", "es", "ar"] as const) {
          expect(candidateExamName(teilInvitationName("FINAL", level, panel), locale)).toBe(`Abschlusstest ${level}`);
        }
      }
    }
  });

  it("a Teil verification keeps today's name, the level check's, in the student's language", () => {
    expect(candidateExamName(teilInvitationName("VERIFICATION", "B1", "tr"), "de")).toBe(candidateT("de")("examNames.levelCheck"));
    expect(candidateExamName(teilInvitationName("VERIFICATION", "C1", "en"), "tr")).toBe("Dört beceride seviye kontrolü");
  });

  it("a C1 name the manager typed is still shown as stored", () => {
    expect(candidateExamName("Kurs sonu sınavı C1 (Ekim)", "de")).toBe("Kurs sonu sınavı C1 (Ekim)");
  });
});
