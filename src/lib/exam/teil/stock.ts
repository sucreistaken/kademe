import type { Cefr } from "../types";
import { isDeferredPart, TEIL_MODULE_ORDER, type TeilPurpose } from "./config";
import { isTeilLevel, teilParts } from "./template";
import { TEIL_LEVELS, type TeilLevel, type TeilSkill, type TeilStockCount } from "./types";

/*
 * The stock rule and the engine switch per invitation (plan 2026-12-04, P6.2, decision D3). Pure: the counts come from
 * `teilStockCounts` (src/server/teil-sets.ts), which counts only sets the exam can serve.
 *
 * A module is offered at a level when it has at least one part the engine builds and every such part has a servable
 * set for each of its components (deferred dialogue parts are left out, see "DIALOG parts until step 6"). An
 * invitation runs the Teil exam when every chosen module is offered at its level; otherwise it runs the previous exam,
 * whole and unchanged (the two engines score incompatibly, so they are never mixed in one result), or it is refused
 * where there is no previous exam (the C1 Abschlusstest). The previous exam stays selectable for a level until all
 * five modules are stocked there.
 */

export type TeilModuleStock = {
  skill: TeilSkill;
  offered: boolean;
  /** Non-deferred parts with a component no servable set fills, in template order. */
  emptyParts: string[];
  /** Parts left out until their format is built (today: the dialogue parts of Sprechen). */
  deferredParts: string[];
  /** The module's clock at this level: its non-deferred parts' template minutes. */
  minutes: number;
};

/** The five modules at one level, in module order. */
export function teilLevelStock(counts: readonly TeilStockCount[], level: TeilLevel): TeilModuleStock[] {
  const has = (part: string, format: string) => counts.some((c) => c.level === level && c.part === part && c.format === format && c.sets > 0);
  return TEIL_MODULE_ORDER.map((skill) => {
    const parts = teilParts(level, skill);
    const built = parts.filter((p) => !isDeferredPart(p));
    const emptyParts = built.filter((p) => p.components.some((c) => !has(p.id, c.format))).map((p) => p.id);
    return {
      skill,
      offered: built.length > 0 && emptyParts.length === 0,
      emptyParts,
      deferredParts: parts.filter((p) => isDeferredPart(p)).map((p) => p.id),
      minutes: built.reduce((sum, p) => sum + p.minutes, 0),
    };
  });
}

/** `teilLevelStock` for every Teil level, as the invite page hands it to the wizard. */
export function teilLevelsStock(counts: readonly TeilStockCount[]): Record<TeilLevel, TeilModuleStock[]> {
  return Object.fromEntries(TEIL_LEVELS.map((level) => [level, teilLevelStock(counts, level)])) as Record<TeilLevel, TeilModuleStock[]>;
}

/** Levels with a course test to fall back on for the Abschlusstest (COURSE_KEYS ends at B2). */
const FINAL_OLD_LEVELS: readonly Cefr[] = ["A1", "A2", "B1", "B2"];

/** Whether the previous exam exists: the level check for every claim, the course test's Abschlusstest A1 to B2. */
export function teilOldExamExists(purpose: TeilPurpose, level: Cefr): boolean {
  return purpose === "VERIFICATION" || FINAL_OLD_LEVELS.includes(level);
}

export type TeilRoute =
  | { engine: "TEIL"; modules: TeilSkill[] }
  | { engine: "OLD"; reason: "NOT_TEIL_LEVEL" | "STOCK" | "TEACHER_CHOICE"; emptyParts: string[] }
  | { engine: "NONE"; emptyParts: string[] };

/**
 * Which exam one invitation gets. TEIL: every chosen module is offered (modules deduplicated, in module order). OLD:
 * the previous exam, because the level has no Teil exam (C2), a chosen module is not stocked, no module was chosen, or
 * the teacher asked for it while the level is not fully stocked. NONE: no previous exam to fall back on. `emptyParts`
 * names the empty parts of the chosen modules that are not offered (of all five when none was chosen).
 */
export function teilRoute(input: { purpose: TeilPurpose; level: Cefr; modules: readonly TeilSkill[]; stock: readonly TeilModuleStock[]; preferOld: boolean }): TeilRoute {
  const old = teilOldExamExists(input.purpose, input.level);
  if (!isTeilLevel(input.level)) return old ? { engine: "OLD", reason: "NOT_TEIL_LEVEL", emptyParts: [] } : { engine: "NONE", emptyParts: [] };
  const offered = (skill: TeilSkill) => input.stock.find((m) => m.skill === skill)?.offered === true;
  const chosen = TEIL_MODULE_ORDER.filter((m) => input.modules.includes(m));
  const emptyParts = (chosen.length > 0 ? chosen : TEIL_MODULE_ORDER).flatMap((skill) => (offered(skill) ? [] : (input.stock.find((m) => m.skill === skill)?.emptyParts ?? [])));
  const fullyStocked = TEIL_MODULE_ORDER.every(offered);

  if (input.preferOld && old && !fullyStocked) return { engine: "OLD", reason: "TEACHER_CHOICE", emptyParts };
  if (chosen.length > 0 && chosen.every(offered)) return { engine: "TEIL", modules: chosen };
  if (!old) return { engine: "NONE", emptyParts };
  return { engine: "OLD", reason: chosen.length === 0 && TEIL_MODULE_ORDER.some(offered) ? "TEACHER_CHOICE" : "STOCK", emptyParts };
}
