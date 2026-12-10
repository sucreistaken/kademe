import { eq } from "drizzle-orm";
import { db } from "@/db";
import { organizations } from "@/db/schema";
import { ORG_TIMEZONE } from "@/lib/org-timezone";
import { StudentInviteWizard, type ExamOption } from "@/components/panel/student-invite-wizard";
import { estimatedMinutes, enabledSections, type BlueprintConfig } from "@/lib/exam/blueprint";
import { COURSE_TESTS } from "@/lib/exam/course/catalog";
import { courseKeyOfTemplate, courseTemplateKey } from "@/lib/exam/course/template-keys";
import { COURSE_KEYS } from "@/lib/exam/course/types";
import { examChoiceValue } from "@/lib/exam/exam-choice";
import { teilPlacementMinutes, teilPlacementRoute } from "@/lib/exam/teil/placement";
import { teilLevelsStock } from "@/lib/exam/teil/stock";
import { TEIL_FINAL_TEMPLATE_KEY, TEIL_PLACEMENT_TEMPLATE_KEY, TEIL_VERIFICATION_TEMPLATE_KEY } from "@/lib/exam/teil/templates";
import { EXAM_TEMPLATES } from "@/lib/exam/templates";
import { CEFR_LEVELS, type Cefr } from "@/lib/exam/types";
import { bankCounts, listStudents, publishedBlueprints } from "@/server/panel";
import { requireUser } from "@/server/session";
import { teilStockCounts } from "@/server/teil-sets";
import { isCurrentTemplate } from "@/server/template-blueprint";
import { managerLocale } from "@/i18n/manager-locale";
import { managerT } from "@/i18n/manager";
import { contentLocale } from "@/i18n/locale";
import { PLACEMENT_TEMPLATE_KEY } from "./placement-plan";
import { courseChoiceValue, courseTotals } from "./rows";

export const dynamic = "force-dynamic";

const shape = (config: BlueprintConfig) => ({ config, minutes: estimatedMinutes(config), sections: enabledSections(config).length });

/**
 * "Öğrenci davet et" as a guided flow (StudentInviteWizard). The school's
 * own published exams come first (the one it just made is usually what it
 * wants), then the ready templates, which are always there, so there is no
 * "create an exam first" state. A template the organisation already invited
 * with is `published`; the others are published on the first invite. The
 * template-made exams are not listed twice. An exam published from an older
 * version of a template does not count: the next invite replaces it with the
 * template as shown here (ensureTemplateBlueprint).
 */
export default async function InvitePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser("student:invite");
  const locale = await managerLocale();
  const t = managerT(locale);
  const [blueprints, counts, students, teilCounts] = await Promise.all([publishedBlueprints(user.orgId), bankCounts(user.orgId), listStudents(user.orgId), teilStockCounts(user.orgId)]);
  const publishedTemplates = new Set(
    blueprints.flatMap((b) => {
      const tpl = b.templateKey ? EXAM_TEMPLATES.find((x) => x.key === b.templateKey) : undefined;
      return tpl && isCurrentTemplate(b, tpl) ? [tpl.key] : [];
    }),
  );
  const options: ExamOption[] = [
    ...blueprints
      .filter((b) => !b.templateKey)
      // The newest first: the exam just made is usually the one wanted.
      .sort((a, b) => (b.publishedAt?.getTime() ?? 0) - (a.publishedAt?.getTime() ?? 0))
      .map((b) => ({
        value: examChoiceValue({ kind: "blueprint", id: b.id }),
        group: "own" as const,
        name: b.name,
        summary: null,
        mode: b.mode,
        published: true,
        ...shape(b.config),
      })),
    ...EXAM_TEMPLATES.map((tpl) => ({
      value: examChoiceValue({ kind: "template", key: tpl.key }),
      group: "template" as const,
      templateKey: tpl.key,
      name: tpl.name[contentLocale(locale)],
      summary: tpl.summary[contentLocale(locale)],
      mode: tpl.mode,
      published: publishedTemplates.has(tpl.key),
      ...shape(tpl.config),
    })),
    // The eight course tests (spec 2026-10-28). The wizard shows them as a kind and then a course, not as cards of their own; their sections come from the catalog, not from a blueprint config.
    ...COURSE_KEYS.map((key) => {
      const { points, minutes } = courseTotals(key);
      return {
        value: courseChoiceValue(key),
        group: "course" as const,
        templateKey: courseTemplateKey(key),
        name: `${t(`courseInvite.kind${COURSE_TESTS[key].kind}`)} ${key}`,
        summary: null,
        mode: "COURSE_TEST" as const,
        published: blueprints.some((b) => b.templateKey === courseTemplateKey(key)),
        config: null,
        minutes,
        sections: 5,
        course: { key, points },
      };
    }),
    // The Teil Abschlusstest at C1 (plan 2026-12-04, P6.4): no course test to fall back on, so it is the Teil exam itself. Picked as the course kind's C1 chip, never as a card; its length depends on the modules (the summary per level says it).
    {
      value: examChoiceValue({ kind: "template", key: TEIL_FINAL_TEMPLATE_KEY }),
      group: "teil" as const,
      templateKey: TEIL_FINAL_TEMPLATE_KEY,
      name: `${t("courseInvite.kindFINAL")} C1`,
      summary: null,
      mode: "COURSE_TEST" as const,
      published: blueprints.some((b) => b.templateKey === TEIL_FINAL_TEMPLATE_KEY),
      config: null,
      minutes: 0,
      sections: 5,
    },
  ];
  // The exam wizard and Advanced "create" send a just-published exam here (`?exam=<id>&claimed=<level>`); a course test's exam page sends its own blueprint, which is the course's ready exam. The published Teil exams open the level check card and the C1 Abschlusstest, whose Teil steps they are; the Teil placement opens the placement card.
  const sp = await searchParams;
  const fromTemplate = typeof sp.exam === "string" ? (blueprints.find((b) => b.id === sp.exam)?.templateKey ?? "") : "";
  const courseBlueprintKey = courseKeyOfTemplate(fromTemplate);
  const wanted =
    fromTemplate === TEIL_VERIFICATION_TEMPLATE_KEY
      ? examChoiceValue({ kind: "template", key: "level-check" })
      : fromTemplate === TEIL_PLACEMENT_TEMPLATE_KEY
        ? examChoiceValue({ kind: "template", key: PLACEMENT_TEMPLATE_KEY })
      : fromTemplate === TEIL_FINAL_TEMPLATE_KEY
        ? examChoiceValue({ kind: "template", key: TEIL_FINAL_TEMPLATE_KEY })
        : courseBlueprintKey
        ? courseChoiceValue(courseBlueprintKey)
        : typeof sp.exam === "string"
          ? examChoiceValue({ kind: "blueprint", id: sp.exam })
          : null;
  const initialChoice = wanted && options.some((o) => o.value === wanted) ? wanted : undefined;
  const initialClaimed = typeof sp.claimed === "string" && (CEFR_LEVELS as readonly string[]).includes(sp.claimed) ? (sp.claimed as Cefr) : undefined;
  // A student who still has a link to use: a new invitation would be a second exam, so the last step names them.
  const openEmails = students.filter((s) => (s.status === "NOT_STARTED" || s.status === "IN_EXAM") && s.email).map((s) => s.email.toLowerCase());
  const now = new Date();
  // The ready messages name the school; the window's times are the school's (ORG_TIMEZONE).
  const [org] = await db.select({ name: organizations.name }).from(organizations).where(eq(organizations.id, user.orgId));
  // The placement card's route (plan 2026-12-04-teil-placement, T10): the switch is read here, on the server; SWITCH_OFF shows nothing new.
  const teilPlacement = { route: teilPlacementRoute({ counts: teilCounts, preferOld: false }), minutes: teilPlacementMinutes() };
  // The flow draws its own head (the flow's name and "Çık") and its steps' titles, as the hiring invite.
  return (
    <main className="mx-auto max-w-[1080px] px-page pt-6">
      <StudentInviteWizard options={options} counts={counts} teilStock={teilLevelsStock(teilCounts)} teilPlacement={teilPlacement} openEmails={openEmails} timeZone={ORG_TIMEZONE} nowIso={now.toISOString()} school={org?.name ?? ""} initialChoice={initialChoice} initialClaimed={initialClaimed} testMode={sp.test === "1"} />
    </main>
  );
}
