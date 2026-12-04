import type { PanelLocale } from "@/i18n/locale";
import { PRESETS } from "@/lib/proctor/policy";
import type { BlueprintConfig, PassRules, SectionConfig } from "../blueprint";
import type { ReadyExamTemplate } from "../templates";
import { freezeTeil, teilSections, TEIL_MODULE_ORDER, type TeilPurpose } from "./config";
import { teilPlacementMinutes, teilPlacementSections } from "./placement";
import { TEIL_LEVELS, type TeilLevel } from "./types";

/*
 * The two published exams of the Teil engine (plan 2026-12-04, P6.1, decision D2): one for a level verification, one
 * for the Abschlusstest. Never shown as cards: the invite wizard reaches them through the level check card and the
 * "Kurs sonu sınavı" kind, and an invitation freezes the level and the modules into its own copy (`freezeTeil` +
 * `teilSnapshot`). `readyTemplateByKey` (templates.ts) finds them; they stay out of EXAM_TEMPLATES, which the exam
 * wizard and the AI exam creator list.
 *
 * Only types are imported from templates.ts, which imports this file at run time.
 */

export const TEIL_VERIFICATION_TEMPLATE_KEY = "teil-verification";
export const TEIL_FINAL_TEMPLATE_KEY = "teil-final";
/** The placement on Teil sets (plan 2026-12-04-teil-placement, F3): reached only through `teilPlacementRoute`. */
export const TEIL_PLACEMENT_TEMPLATE_KEY = "teil-placement";

const KEY_OF: Record<TeilPurpose, string> = { VERIFICATION: TEIL_VERIFICATION_TEMPLATE_KEY, FINAL: TEIL_FINAL_TEMPLATE_KEY };

/** A Teil template key: never invited by its key, only through the level check, the Kurs sonu card or the placement route. */
export const isTeilTemplateKey = (key: string): boolean =>
  key === TEIL_VERIFICATION_TEMPLATE_KEY || key === TEIL_FINAL_TEMPLATE_KEY || key === TEIL_PLACEMENT_TEMPLATE_KEY;

/** The purpose a Teil template key stands for, or null for any other key. */
export function teilPurposeOfTemplate(key: string): TeilPurpose | null {
  if (key === TEIL_VERIFICATION_TEMPLATE_KEY) return "VERIFICATION";
  if (key === TEIL_FINAL_TEMPLATE_KEY) return "FINAL";
  return null;
}

type Text = { tr: string; en: string };

/** The published exams' names (the exam list and the exam page show them; an invitation has its own name). */
const TEMPLATE_NAME: Record<TeilPurpose, Text> = {
  VERIFICATION: { tr: "Seviye doğrulama (Teil sınavı)", en: "Level verification (Teil exam)" },
  FINAL: { tr: "Kurs sonu sınavı (Teil sınavı)", en: "End-of-course test (Teil exam)" },
};

const TEMPLATE_SUMMARY: Record<TeilPurpose, Text> = {
  VERIFICATION: {
    tr: "Telc düzeninde modüller: Lesen, Sprachbausteine, Hören, Schreiben, Sprechen. Seviye ve modüller her davette seçilir; yalnız bankada seti olan modüller sunulur. 200 puan kuralı: her modül barajında ve toplam en az %70. Yazma ve konuşma puanlarını yapay zeka önerir, öğretmen onaylar.",
    en: "Modules in the telc order: Lesen, Sprachbausteine, Hören, Schreiben, Sprechen. The level and the modules are chosen per invitation; only modules the bank has sets for are offered. The 200-point rule: every module at its minimum and at least 70% in all. The AI proposes the writing and speaking points; a teacher confirms them.",
  },
  FINAL: {
    tr: "Kursun sonunda yapılır. Telc düzeninde modüller: Lesen, Sprachbausteine, Hören, Schreiben, Sprechen; yalnız bankada seti olan modüller sunulur. 200 puan kuralı: her modül barajında ve toplam en az %70. Geçemeyen öğrenci için hangi kursa döneceği önerilir. Yazma ve konuşma puanlarını yapay zeka önerir, öğretmen onaylar.",
    en: "Taken at the end of the level. Modules in the telc order: Lesen, Sprachbausteine, Hören, Schreiben, Sprechen; only modules the bank has sets for are offered. The 200-point rule: every module at its minimum and at least 70% in all. A student who does not pass is advised which course to join next. The AI proposes the writing and speaking points; a teacher confirms them.",
  },
};

/**
 * The five modules as placeholder sections in module order, each as long as its longest level (and with as many
 * writing or speaking tasks), so the published exam never names less time than an invitation gets. An invitation
 * replaces them with its own level's sections (`teilSnapshot`).
 */
function placeholderSections(purpose: TeilPurpose): SectionConfig[] {
  const perLevel = TEIL_LEVELS.map((level) => teilSections(freezeTeil(purpose, level, TEIL_MODULE_ORDER)));
  return perLevel[0].map((first) => {
    const same = perLevel.map((sections) => sections.find((s) => s.section === first.section)!);
    return {
      ...first,
      durationMinutes: Math.max(...same.map((s) => s.durationMinutes)),
      tasks: Math.max(...same.map((s) => s.tasks)),
    };
  });
}

function teilConfig(purpose: TeilPurpose): BlueprintConfig {
  return {
    version: 1,
    sections: placeholderSections(purpose),
    difficultyOffset: 0,
    resultVisibility: "FULL",
    autoRelease: false,
    // Neutral: the 200-point rule decides a Teil exam (scoring.ts), as in teilSnapshot.
    passRules: { overallAtLeastClaimed: false, minSkillOffset: null, requiredSkills: [], minHoldProbability: null },
    proctoring: structuredClone(PRESETS.STRICT),
    listening: { maxPlays: 2 },
    teil: { purpose, level: null, modules: null, parts: null, sittings: null },
  };
}

/** The published Teil exam of a purpose, as a fresh copy. */
export function teilExamTemplate(purpose: TeilPurpose): ReadyExamTemplate {
  return {
    key: KEY_OF[purpose],
    mode: purpose === "VERIFICATION" ? "LEVEL_VERIFICATION" : "COURSE_TEST",
    name: { ...TEMPLATE_NAME[purpose] },
    summary: { ...TEMPLATE_SUMMARY[purpose] },
    config: teilConfig(purpose),
  };
}

/**
 * The placement template's name (templates.ts "placement"), kept here as text because templates.ts imports this file;
 * teil/templates.test.ts pins the two equal. A Teil placement is the placement test to everyone who sees it.
 */
const PLACEMENT_NAME: Text = { tr: "Yerleştirme sınavı", en: "Placement test" };

/** The placement's pass rules (templates.ts `placementRules`, pinned equal by the test); they only matter if the mode changes. */
const PLACEMENT_RULES: PassRules = { overallAtLeastClaimed: true, minSkillOffset: -1, requiredSkills: [], minHoldProbability: 0.5 };

function placementSummary(): Text {
  const { min, max } = teilPlacementMinutes();
  return {
    tr: `Teil setlerinin kısa bölümleriyle dört beceri, seviyeye göre ${min}-${max} dakika. Dilbilgisinden sonra her bölüm, o ana kadarki tahminin çevresindeki iki seviyeden sunulur. Sonuç CEFR seviyesi ve önerilen sınıftır (en fazla C1); öğretmen onaylar.`,
    en: `Four skills on short parts of Teil sets, ${min}-${max} minutes by level. After grammar every section is served at the two levels around the estimate so far. The result is a CEFR level and a recommended class (up to C1); a teacher confirms it.`,
  };
}

/**
 * The published placement on Teil sets (F3): mode PLACEMENT, the placement's name, strict proctoring, the overall level
 * shown, never released by itself, the placement's pass rules, the five placement sections at their longest routes and
 * `teilPlacement` without parts. An invitation freezes the parts (`freezeTeilPlacement` + `teilPlacementSnapshot`).
 */
export function teilPlacementTemplate(): ReadyExamTemplate {
  return {
    key: TEIL_PLACEMENT_TEMPLATE_KEY,
    mode: "PLACEMENT",
    name: { ...PLACEMENT_NAME },
    summary: placementSummary(),
    config: {
      version: 1,
      sections: teilPlacementSections(),
      difficultyOffset: 0,
      resultVisibility: "OVERALL",
      autoRelease: false,
      passRules: structuredClone(PLACEMENT_RULES),
      proctoring: structuredClone(PRESETS.STRICT),
      listening: { maxPlays: 2 },
      teilPlacement: { version: 1, parts: null },
    },
  };
}

/** The Teil template a ready-exam key names, or null. */
export function teilTemplateByKey(key: string): ReadyExamTemplate | null {
  if (key === TEIL_PLACEMENT_TEMPLATE_KEY) return teilPlacementTemplate();
  const purpose = teilPurposeOfTemplate(key);
  return purpose ? teilExamTemplate(purpose) : null;
}

/** The final exam's name per panel language: the course tests' words (course/templates.ts), so A1 to B2 read the same. */
const FINAL_NAME: Record<PanelLocale, string> = { tr: "Kurs sonu sınavı", en: "End-of-course test", de: "Abschlusstest" };

/**
 * The level check's name (templates.ts "level-check"), kept here as text because templates.ts imports this file;
 * teil/templates.test.ts pins the two equal.
 */
const LEVEL_CHECK_NAME: Text = { tr: "Dört beceride seviye kontrolü", en: "Four-skill level check" };

/**
 * The name an invitation stores (`exam_assessments.blueprint_name`). A final exam is named by its level, as the course
 * tests are ("Kurs sonu sınavı B1"; the student reads "Abschlusstest B1", candidate-exam-name.ts). A verification keeps
 * today's name, the level check's (the claimed level stands beside it, as today), so the student reads it in their own
 * language. The panel's German falls back to the English name there (the level check has no German name).
 */
export function teilInvitationName(purpose: TeilPurpose, level: TeilLevel, locale: PanelLocale): string {
  if (purpose === "FINAL") return `${FINAL_NAME[locale]} ${level}`;
  return locale === "tr" ? LEVEL_CHECK_NAME.tr : LEVEL_CHECK_NAME.en;
}

/** The panel language a published Teil exam was named in (`ensureTemplateBlueprint` stores tr or en); tr when unknown. */
export function teilNameLocale(purpose: TeilPurpose, storedName: string): "tr" | "en" {
  return storedName === TEMPLATE_NAME[purpose].en ? "en" : "tr";
}

/** "Abschlusstest <level>" for a final exam's invitation name in any panel language, or null. C1 has no course test. */
export function teilFinalGermanName(stored: string): string | null {
  for (const prefix of Object.values(FINAL_NAME)) {
    if (!stored.startsWith(`${prefix} `)) continue;
    const level = stored.slice(prefix.length + 1);
    if ((TEIL_LEVELS as readonly string[]).includes(level)) return `${FINAL_NAME.de} ${level}`;
  }
  return null;
}
