"use client";

import { courseKeysOfKind, COURSE_KINDS } from "@/app/(manager)/exam/students/new/rows";
import type { TeilLevelPlan } from "@/app/(manager)/exam/students/new/teil-plan";
import { ChoiceCardGroup } from "@/components/visual/choice-card";
import { useMT } from "@/i18n/manager-client";
import { cn } from "@/lib/cn";
import type { CourseKey, CourseTestKind } from "@/lib/exam/course/types";
import { TEIL_MODULE_ORDER } from "@/lib/exam/teil/config";
import { TEIL_MODULE_DE, teilPartLabel } from "@/lib/exam/teil/labels";
import type { TeilModuleStock } from "@/lib/exam/teil/stock";
import { TEIL_SECTION, type TeilLevel, type TeilSkill } from "@/lib/exam/teil/types";

/*
 * The invite wizard's Teil parts (plan 2026-12-04, P6.4), drawn in the wizard's own language: the module picker under
 * the level (one choice for the whole list), the "previous exam" box, and the summary lines per level. The caller owns
 * the state and the routes (teil-plan.ts); these only draw and report.
 */

const parts = (ids: readonly string[]) => ids.map(teilPartLabel).join(", ");

/** One description line per module card: its section and minutes, or which levels lack which parts. */
function useModuleLine() {
  const ti = useMT("teilInvite");
  const sec = useMT("sectionName");
  return (skill: TeilSkill, levels: readonly TeilLevel[], stock: Readonly<Record<TeilLevel, TeilModuleStock[]>>): string => {
    const at = levels.map((level) => ({ level, m: stock[level]?.find((s) => s.skill === skill) }));
    const section = sec(TEIL_SECTION[skill]);
    if (levels.length === 1) {
      const m = at[0].m;
      return m?.offered ? ti("moduleMeta", { section, minutes: m.minutes }) : ti("empty", { parts: parts(m?.emptyParts ?? []) });
    }
    const empty = at.filter((x) => !x.m?.offered).map((x) => ti("emptyAt", { level: x.level, parts: parts(x.m?.emptyParts ?? []) }));
    return [section, ...empty].join(" · ");
  };
}

/**
 * "Modüller": the five modules as check cards. A module stocked at no level of the list is closed (dashed) and its
 * card says which parts are empty; dialogue parts are named as coming later. Below, "Önceki sınavı kullan" while a
 * level of the list is not fully stocked and has a previous exam. With the previous exam chosen and no level fully
 * stocked, the modules no longer matter and close.
 */
export function TeilModulePicker({
  levels,
  stock,
  value,
  onChange,
  preferOld,
  onPreferOld,
  oldName,
  oldOffered,
}: {
  /** The Teil levels of the list, in CEFR order. */
  levels: readonly TeilLevel[];
  stock: Readonly<Record<TeilLevel, TeilModuleStock[]>>;
  value: readonly TeilSkill[];
  onChange(next: TeilSkill[]): void;
  preferOld: boolean;
  onPreferOld(next: boolean): void;
  /** The previous exam's name, for the box's hint. */
  oldName: string;
  /** Some level of the list has a previous exam and is not fully stocked: the box is shown. */
  oldOffered: boolean;
}) {
  const ti = useMT("teilInvite");
  const line = useModuleLine();
  const offered = (skill: TeilSkill) => levels.some((l) => stock[l]?.some((s) => s.skill === skill && s.offered));
  const fullyStocked = levels.some((l) => (stock[l] ?? []).length > 0 && stock[l].every((s) => s.offered));
  const deferred = levels
    .map((level) => ({ level, ids: (stock[level] ?? []).flatMap((s) => s.deferredParts) }))
    .filter((d) => d.ids.length > 0)
    .map((d) => (levels.length === 1 ? parts(d.ids) : `${d.level} ${parts(d.ids)}`));
  return (
    <fieldset className="space-y-2">
      <legend id="invite-teil-modules" className="text-[14px] font-medium text-ink">
        {ti("modulesLegend")}
      </legend>
      <ChoiceCardGroup
        type="multi"
        name="invite-teil-modules"
        labelledBy="invite-teil-modules"
        describedBy="invite-teil-modules-hint"
        look="panel"
        columns={levels.length === 1 ? 2 : 1}
        disabled={preferOld && !fullyStocked}
        value={[...value]}
        onChange={(next) => onChange(TEIL_MODULE_ORDER.filter((m) => next.includes(m)))}
        items={TEIL_MODULE_ORDER.map((skill) => ({ value: skill, label: TEIL_MODULE_DE[skill], description: line(skill, levels, stock), disabled: !offered(skill) }))}
      />
      <p id="invite-teil-modules-hint" className="text-[13px] leading-5 text-muted">
        {ti("modulesHint")}
        {deferred.length ? ` ${ti("deferred", { parts: deferred.join(" · ") })}` : ""}
      </p>
      {oldOffered ? (
        <div className="pt-2">
          <ChoiceCardGroup
            type="multi"
            name="invite-teil-old"
            look="panel"
            value={preferOld ? ["old"] : []}
            onChange={(next) => onPreferOld(next.includes("old"))}
            items={[{ value: "old", label: ti("preferOld"), description: ti("preferOldHint", { exam: oldName }) }]}
          />
        </div>
      ) : null}
    </fieldset>
  );
}

/** The summary's lines, one per level of the list: which exam it gets, how long, and why not the Teil exam. */
export function TeilPlanLines({ plans }: { plans: readonly TeilLevelPlan[] }) {
  const ti = useMT("teilInvite");
  const text = (p: TeilLevelPlan): string => {
    const head = { level: p.level, count: p.count };
    const r = p.route;
    if (r.engine === "TEIL") {
      const modules = r.modules.map((m) => TEIL_MODULE_DE[m]).join(" + ");
      return p.sittings
        ? ti("lineTeilSittings", { ...head, modules, first: p.sittings[0], second: p.sittings[1] })
        : ti("lineTeil", { ...head, modules, minutes: p.minutes ?? 0 });
    }
    if (r.engine === "NONE") return ti("lineNone", { ...head, parts: parts(r.emptyParts) });
    if (r.reason === "NOT_TEIL_LEVEL") return ti("lineOldLevel", head);
    if (r.reason === "TEACHER_CHOICE") return ti("lineOldChoice", head);
    return r.emptyParts.length ? ti("lineOldStock", { ...head, parts: parts(r.emptyParts) }) : ti("lineOld", head);
  };
  return (
    <>
      {plans.map((p) => (
        <span key={p.level} className="tnum block">
          {text(p)}
        </span>
      ))}
    </>
  );
}

const CHIP =
  "flex h-11 cursor-pointer items-center justify-center rounded-[10px] border px-4 text-[14px] font-semibold has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent";
const chip = (on: boolean) => cn(CHIP, on ? "border-accent bg-accent-soft text-ink" : "border-line bg-surface text-ink-2 hover:bg-canvas");

/** The course chips' extra level: the Abschlusstest at C1 exists only as a Teil exam (there is no C1 course test). */
export const TEIL_FINAL_EXTRA_LEVEL = "C1" as const satisfies TeilLevel;

/**
 * The course tests on the exam step, as `CourseKindChoice` (course/invite-choice.tsx) draws them, with C1 added to the
 * Abschlusstest's chips (plan 2026-12-04, P6.4). TEIL-MERGE: fold the C1 chip into CourseKindChoice and drop this copy
 * (that file is outside package P6).
 */
export function TeilCourseKindChoice({
  kind,
  course,
  onKind,
  onCourse,
  onFinalC1,
}: {
  kind: CourseTestKind | null;
  /** The chosen course, or "C1" for the Teil Abschlusstest. */
  course: CourseKey | typeof TEIL_FINAL_EXTRA_LEVEL | null;
  onKind(kind: CourseTestKind): void;
  onCourse(course: CourseKey): void;
  onFinalC1(): void;
}) {
  const cw = useMT("courseInvite");
  return (
    <div className="space-y-2">
      <p id="invite-exam-course" className="text-[13px] font-medium text-muted">
        {cw("group")}
      </p>
      <ChoiceCardGroup
        type="single"
        name="invite-course-kind"
        labelledBy="invite-exam-course"
        look="panel"
        columns={2}
        value={kind ? [kind] : []}
        onChange={([v]) => onKind(v === "FINAL" ? "FINAL" : "INTERIM")}
        items={COURSE_KINDS.map((k) => ({ value: k, label: cw(`kind${k}`), description: cw(`kind${k}Hint`) }))}
      />
      {kind ? (
        <fieldset className="space-y-2 pt-1">
          <legend className="text-[14px] font-medium text-ink">{cw("courseLegend")}</legend>
          <div className="flex flex-wrap gap-1.5">
            {courseKeysOfKind(kind).map((key) => (
              <label key={key} className={cn(chip(course === key), "tnum min-w-16 px-3")}>
                <input type="radio" name="invite-course" value={key} className="sr-only" checked={course === key} onChange={() => onCourse(key)} />
                {key}
              </label>
            ))}
            {kind === "FINAL" ? (
              <label className={cn(chip(course === TEIL_FINAL_EXTRA_LEVEL), "tnum min-w-16 px-3")}>
                <input type="radio" name="invite-course" value={TEIL_FINAL_EXTRA_LEVEL} className="sr-only" checked={course === TEIL_FINAL_EXTRA_LEVEL} onChange={onFinalC1} />
                {TEIL_FINAL_EXTRA_LEVEL}
              </label>
            ) : null}
          </div>
          <p className="text-[13px] text-muted">{cw(`courseHint${kind}`)}</p>
        </fieldset>
      ) : null}
    </div>
  );
}
