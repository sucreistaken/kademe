import { describe, expect, it } from "vitest";
import { bankCoverage, blueprintConfigSchema, estimatedMinutes } from "../blueprint";
import { courseExamTemplate } from "../course/templates";
import { examTemplateByKey, readyTemplateByKey, EXAM_TEMPLATES } from "../templates";
import { freezeTeil, resolvedTeil, teilSections, TEIL_MODULE_ORDER, TEIL_PURPOSES } from "./config";
import { freezeTeilPlacement, resolvedTeilPlacement, teilPlacementSections, teilPlacementSnapshot } from "./placement";
import {
  isTeilTemplateKey,
  teilExamTemplate,
  teilFinalGermanName,
  teilInvitationName,
  teilNameLocale,
  teilPlacementTemplate,
  teilPurposeOfTemplate,
  teilTemplateByKey,
  TEIL_FINAL_TEMPLATE_KEY,
  TEIL_PLACEMENT_TEMPLATE_KEY,
  TEIL_VERIFICATION_TEMPLATE_KEY,
} from "./templates";
import { TEIL_LEVELS, TEIL_SECTION } from "./types";

describe("teilExamTemplate", () => {
  it.each(TEIL_PURPOSES)("%s: a strict, fully visible, never auto-released exam that parses and has no level yet", (purpose) => {
    const t = teilExamTemplate(purpose);
    expect(t.key).toBe(purpose === "VERIFICATION" ? TEIL_VERIFICATION_TEMPLATE_KEY : TEIL_FINAL_TEMPLATE_KEY);
    expect(t.mode).toBe(purpose === "VERIFICATION" ? "LEVEL_VERIFICATION" : "COURSE_TEST");
    expect(() => blueprintConfigSchema.parse(t.config)).not.toThrow();
    expect(t.config.proctoring.preset).toBe("STRICT");
    expect(t.config.resultVisibility).toBe("FULL");
    expect(t.config.autoRelease).toBe(false);
    expect(t.config.course).toBeUndefined();
    expect(t.config.teil).toEqual({ purpose, level: null, modules: null, parts: null, sittings: null });
    // The published exam is not an invitation: the engine switch stays off until a level and modules are frozen.
    expect(resolvedTeil(t.config)).toBeNull();
  });

  it("has the five modules as placeholder sections in module order, each as long as its longest level", () => {
    const t = teilExamTemplate("FINAL");
    expect(t.config.sections.map((s) => s.section)).toEqual(TEIL_MODULE_ORDER.map((m) => TEIL_SECTION[m]));
    for (const s of t.config.sections) {
      const longest = Math.max(...TEIL_LEVELS.map((level) => teilSections(freezeTeil("FINAL", level, TEIL_MODULE_ORDER)).find((x) => x.section === s.section)!.durationMinutes));
      expect(s.durationMinutes, s.section).toBe(longest);
      expect(s.enabled).toBe(true);
    }
    // C1 is the longest level in every module, its dialogue parts included (step 6): 263 minutes in all.
    expect(estimatedMinutes(t.config)).toBe(263);
  });

  it("passes the bank coverage of publishing (the stock is checked per invitation instead)", () => {
    for (const purpose of TEIL_PURPOSES) {
      const t = teilExamTemplate(purpose);
      expect(bankCoverage([], t.config, t.mode, null).ok).toBe(true);
    }
  });

  it("is a copy: changing it never changes the next one", () => {
    const a = teilExamTemplate("VERIFICATION");
    a.config.sections[0].durationMinutes = 1;
    a.name.tr = "x";
    expect(teilExamTemplate("VERIFICATION").config.sections[0].durationMinutes).not.toBe(1);
    expect(teilExamTemplate("VERIFICATION").name.tr).not.toBe("x");
  });
});

describe("readyTemplateByKey and the template list", () => {
  it("finds both Teil templates, which never show as cards", () => {
    expect(readyTemplateByKey(TEIL_VERIFICATION_TEMPLATE_KEY)?.mode).toBe("LEVEL_VERIFICATION");
    expect(readyTemplateByKey(TEIL_FINAL_TEMPLATE_KEY)?.mode).toBe("COURSE_TEST");
    expect(EXAM_TEMPLATES.map((t) => t.key)).not.toContain(TEIL_VERIFICATION_TEMPLATE_KEY);
    expect(EXAM_TEMPLATES.map((t) => t.key)).not.toContain(TEIL_FINAL_TEMPLATE_KEY);
    expect(examTemplateByKey(TEIL_FINAL_TEMPLATE_KEY)).toBeNull();
  });

  it("still finds the old templates and the course tests", () => {
    expect(readyTemplateByKey("level-check")?.key).toBe("level-check");
    expect(readyTemplateByKey("course-b1")?.key).toBe("course-b1");
    expect(readyTemplateByKey("teil-nope")).toBeNull();
  });

  it("names its keys", () => {
    expect(isTeilTemplateKey("teil-final")).toBe(true);
    expect(isTeilTemplateKey("teil-verification")).toBe(true);
    expect(isTeilTemplateKey("level-check")).toBe(false);
    expect(teilPurposeOfTemplate("teil-final")).toBe("FINAL");
    expect(teilPurposeOfTemplate("teil-verification")).toBe("VERIFICATION");
    expect(teilPurposeOfTemplate("course-b1")).toBeNull();
  });
});

describe("teilPlacementTemplate", () => {
  it("is the placement test by name and rules, on the placement sections, with no parts frozen yet", () => {
    const t = teilPlacementTemplate();
    const placement = examTemplateByKey("placement")!;
    expect(t.key).toBe(TEIL_PLACEMENT_TEMPLATE_KEY);
    expect(t.mode).toBe("PLACEMENT");
    expect(t.name).toEqual(placement.name);
    expect(t.config.passRules).toEqual(placement.config.passRules);
    expect(t.config).toMatchObject({ resultVisibility: "OVERALL", autoRelease: false, difficultyOffset: 0, listening: { maxPlays: 2 } });
    expect(t.config.proctoring.preset).toBe("STRICT");
    expect(t.config.sections).toEqual(teilPlacementSections());
    expect(t.config.teilPlacement).toEqual({ version: 1, parts: null });
    expect(t.config.teil).toBeUndefined();
    expect(() => blueprintConfigSchema.parse(t.config)).not.toThrow();
    expect(resolvedTeilPlacement(t.config)).toBeNull();
    expect(resolvedTeil(t.config)).toBeNull();
    expect(t.summary.en).toContain("76-108 minutes");
    expect(t.summary.tr).toContain("76-108 dakika");
    // Its length is the longest route (what the wizard, the message and the consent screen say), not 23 + 30 + 22 + 25 + 10.
    expect(estimatedMinutes(t.config)).toBe(108);
    expect(estimatedMinutes(teilPlacementSnapshot(t.config, freezeTeilPlacement()))).toBe(108);
    expect(JSON.stringify([t.name, t.summary])).not.toContain("—");
  });

  it("passes the coverage of publishing, is found by its key and never listed or invited by it", () => {
    const t = teilPlacementTemplate();
    expect(bankCoverage([], t.config, t.mode, null)).toEqual({ ok: true, rows: [] });
    expect(teilTemplateByKey(TEIL_PLACEMENT_TEMPLATE_KEY)).toEqual(t);
    expect(readyTemplateByKey(TEIL_PLACEMENT_TEMPLATE_KEY)?.mode).toBe("PLACEMENT");
    expect(isTeilTemplateKey(TEIL_PLACEMENT_TEMPLATE_KEY)).toBe(true);
    expect(teilPurposeOfTemplate(TEIL_PLACEMENT_TEMPLATE_KEY)).toBeNull();
    expect(EXAM_TEMPLATES.map((x) => x.key)).not.toContain(TEIL_PLACEMENT_TEMPLATE_KEY);
    expect(examTemplateByKey(TEIL_PLACEMENT_TEMPLATE_KEY)).toBeNull();
  });

  it("is a copy", () => {
    const a = teilPlacementTemplate();
    a.config.sections[0].durationMinutes = 1;
    a.name.tr = "x";
    expect(teilPlacementTemplate().config.sections[0].durationMinutes).toBe(23);
    expect(teilPlacementTemplate().name.tr).toBe("Yerleştirme sınavı");
  });
});

describe("teilInvitationName", () => {
  it("names a final exam by its level, the course tests' way", () => {
    expect(teilInvitationName("FINAL", "B1", "tr")).toBe("Kurs sonu sınavı B1");
    expect(teilInvitationName("FINAL", "B1", "en")).toBe("End-of-course test B1");
    expect(teilInvitationName("FINAL", "C1", "de")).toBe("Abschlusstest C1");
    // A1 to B2 are the course tests' own names, so the panel reads one name for one course.
    for (const level of ["A1", "A2", "B1", "B2"] as const) {
      expect(teilInvitationName("FINAL", level, "tr")).toBe(courseExamTemplate(level).name.tr);
      expect(teilInvitationName("FINAL", level, "en")).toBe(courseExamTemplate(level).name.en);
    }
  });

  it("keeps today's name for a verification: the level check's, in the panel's language", () => {
    const levelCheck = examTemplateByKey("level-check")!;
    expect(teilInvitationName("VERIFICATION", "B1", "tr")).toBe(levelCheck.name.tr);
    expect(teilInvitationName("VERIFICATION", "C1", "en")).toBe(levelCheck.name.en);
    expect(teilInvitationName("VERIFICATION", "A2", "de")).toBe(levelCheck.name.en);
  });

  it("reads the panel language from the published Teil exam's name", () => {
    for (const purpose of TEIL_PURPOSES) {
      const t = teilExamTemplate(purpose);
      expect(teilNameLocale(purpose, t.name.en)).toBe("en");
      expect(teilNameLocale(purpose, t.name.tr)).toBe("tr");
      expect(teilNameLocale(purpose, "something else")).toBe("tr");
    }
  });

  it("no name has an em-dash", () => {
    for (const purpose of TEIL_PURPOSES) {
      const t = teilExamTemplate(purpose);
      expect(JSON.stringify([t.name, t.summary])).not.toContain("\u2014");
    }
  });
});

describe("teilFinalGermanName", () => {
  it("is the German name of a final exam in any panel language, C1 included", () => {
    expect(teilFinalGermanName("Kurs sonu sınavı C1")).toBe("Abschlusstest C1");
    expect(teilFinalGermanName("End-of-course test C1")).toBe("Abschlusstest C1");
    expect(teilFinalGermanName("Abschlusstest B2")).toBe("Abschlusstest B2");
    expect(teilFinalGermanName("Kurs sonu sınavı C2")).toBeNull();
    expect(teilFinalGermanName("Kurs sonu sınavı C1 (Ekim)")).toBeNull();
    expect(teilFinalGermanName("Dört beceride seviye kontrolü")).toBeNull();
  });
});
