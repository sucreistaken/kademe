import { COURSE_TESTS } from "@/lib/exam/course/catalog";
import { courseKeyOfTemplate, courseTemplateKey } from "@/lib/exam/course/template-keys";
import { COURSE_KEYS } from "@/lib/exam/course/types";
import { SITTING_OF, teilSittings, TEIL_MODULE_ORDER, type TeilPurpose } from "@/lib/exam/teil/config";
import { teilOldExamExists, teilRoute, type TeilModuleStock, type TeilRoute } from "@/lib/exam/teil/stock";
import { isTeilLevel } from "@/lib/exam/teil/template";
import { TEIL_FINAL_TEMPLATE_KEY, TEIL_VERIFICATION_TEMPLATE_KEY } from "@/lib/exam/teil/templates";
import type { TeilLevel, TeilSkill } from "@/lib/exam/teil/types";
import { CEFR_LEVELS, type Cefr } from "@/lib/exam/types";

/*
 * The invite wizard's Teil step, pure (plan 2026-12-04, P6.4): which Teil exam a choice opens, which exam each level
 * of the list gets, and what the summary says about it. The wizard runs it live; the server runs it again on its own
 * stock (never the wizard's), so the routes the manager saw are the routes that are invited.
 */

/** What the wizard asks for: the modules (one choice for the whole list), the previous exam, the final exam's level. */
export type TeilInviteRequest = { level?: TeilLevel; modules: TeilSkill[]; preferOld: boolean };

/** The posted request with only known values in it (a server action's input is not typed at run time); null without one. */
export function cleanTeilRequest(raw: unknown): TeilInviteRequest | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as { level?: unknown; modules?: unknown; preferOld?: unknown };
  const asked = Array.isArray(r.modules) ? (r.modules as unknown[]) : [];
  const modules = TEIL_MODULE_ORDER.filter((m) => asked.includes(m));
  const level = typeof r.level === "string" && isTeilLevel(r.level) ? r.level : undefined;
  return { ...(level ? { level } : {}), modules, preferOld: r.preferOld === true };
}

/**
 * The Teil exam a ready-exam choice opens. `level`: the final exam's one level, or null when each row's claim is its
 * level (verification). `oldTemplate`: the previous exam a row falls back to, or null where there is none (C1 final).
 */
export type TeilTarget = { purpose: TeilPurpose; level: Cefr | null; oldTemplate: string | null };

/** The final course test of a level (A1 to B2), or null. */
const finalCourseTemplate = (level: Cefr): string | null => {
  const key = COURSE_KEYS.find((k) => COURSE_TESTS[k].kind === "FINAL" && COURSE_TESTS[k].level === level);
  return key ? courseTemplateKey(key) : null;
};

/**
 * Which Teil exam a template choice can open: the level check (and the Teil verification itself) a verification at
 * each row's claim; an Abschlusstest course (A1 to B2) a final exam at its level; the Teil final exam (C1, which has
 * no course test) the level the request names. Any other choice: none, the old path.
 */
export function teilTargetOf(templateKey: string, request: Pick<TeilInviteRequest, "level"> | null): TeilTarget | null {
  if (templateKey === "level-check" || templateKey === TEIL_VERIFICATION_TEMPLATE_KEY) return { purpose: "VERIFICATION", level: null, oldTemplate: "level-check" };
  const course = courseKeyOfTemplate(templateKey);
  if (course && COURSE_TESTS[course].kind === "FINAL") return { purpose: "FINAL", level: COURSE_TESTS[course].level, oldTemplate: templateKey };
  if (templateKey === TEIL_FINAL_TEMPLATE_KEY && request?.level) return { purpose: "FINAL", level: request.level, oldTemplate: finalCourseTemplate(request.level) };
  return null;
}

/** The level each row sits: the final exam's own level, or the row's claim (null when it has none yet). */
export const teilRowLevel = (target: TeilTarget, claim: Cefr | null): Cefr | null => target.level ?? claim;

const levelOrder = (a: Cefr, b: Cefr) => CEFR_LEVELS.indexOf(a) - CEFR_LEVELS.indexOf(b);

/** The distinct levels of the list, in CEFR order (rows without a level left out). */
export function teilListLevels(levels: ReadonlyArray<Cefr | null>): Cefr[] {
  return [...new Set(levels.filter((l): l is Cefr => l !== null))].sort(levelOrder);
}

/** The modules offered at at least one Teil level of the list: what the wizard checks before the manager touches it. */
export function teilDefaultModules(levels: readonly Cefr[], stock: Readonly<Record<TeilLevel, TeilModuleStock[]>>): TeilSkill[] {
  return TEIL_MODULE_ORDER.filter((m) => levels.some((l) => isTeilLevel(l) && stock[l]?.some((s) => s.skill === m && s.offered)));
}

/**
 * Whether the wizard asks about Teil at all: some level of the list has a stocked module, or a level has no previous
 * exam (then the manager must see why nothing can be invited). Otherwise the exam runs exactly as before.
 */
export function teilApplies(target: TeilTarget, levels: readonly Cefr[], stock: Readonly<Record<TeilLevel, TeilModuleStock[]>>): boolean {
  return levels.some((l) => !teilOldExamExists(target.purpose, l)) || teilDefaultModules(levels, stock).length > 0;
}

/** One level of the list as the summary shows it. `minutes` and `sittings` for a Teil route only. */
export type TeilLevelPlan = { level: Cefr; count: number; route: TeilRoute; minutes: number | null; sittings: [number, number] | null };

/** The route, the minutes and, at B2 and C1 with modules of both sittings, the minutes of each sitting, per level. */
export function teilLevelPlans(input: {
  target: TeilTarget;
  levels: ReadonlyArray<Cefr | null>;
  request: TeilInviteRequest;
  stock: Readonly<Record<TeilLevel, TeilModuleStock[]>>;
}): TeilLevelPlan[] {
  return teilListLevels(input.levels).map((level) => {
    const stock = isTeilLevel(level) ? (input.stock[level] ?? []) : [];
    const route = teilRoute({ purpose: input.target.purpose, level, modules: input.request.modules, stock, preferOld: input.request.preferOld });
    const count = input.levels.filter((l) => l === level).length;
    if (route.engine !== "TEIL" || !isTeilLevel(level)) return { level, count, route, minutes: null, sittings: null };
    const minutesOf = (skills: readonly TeilSkill[]) => skills.reduce((sum, m) => sum + (stock.find((s) => s.skill === m)?.minutes ?? 0), 0);
    const sittings: [number, number] | null =
      teilSittings(level, route.modules) === 2 ? [minutesOf(route.modules.filter((m) => SITTING_OF[m] === 1)), minutesOf(route.modules.filter((m) => SITTING_OF[m] === 2))] : null;
    return { level, count, route, minutes: minutesOf(route.modules), sittings };
  });
}
