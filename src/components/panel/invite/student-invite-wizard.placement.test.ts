import { createElement, type FC, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The invite wizard's placement card, its settings and the summary, rendered on the server with the step taken from
 * a mocked hash and a fixed list (the wizard's list starts empty and the flow would stop on it).
 */
const h = vi.hoisted(() => ({ hash: "#exam" }));
vi.mock("@/lib/client/hash-step", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/client/hash-step")>()),
  noHash: () => h.hash,
}));
vi.mock("@/app/(manager)/exam/students/new/actions", () => ({ inviteStudentsAction: async () => ({ ok: false, code: "GENERIC" }) }));
vi.mock("@/app/(manager)/exam/students/new/rows", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/app/(manager)/exam/students/new/rows")>();
  return { ...real, parseStudentRows: () => real.parseStudentRows("Ayşe Yılmaz, ayse@ornek.com\nCan Demir, can@ornek.com", "tr") };
});

import { managerMessages } from "@/i18n/manager";
import { estimatedMinutes, enabledSections } from "@/lib/exam/blueprint";
import { examChoiceValue } from "@/lib/exam/exam-choice";
import { teilLevelsStock } from "@/lib/exam/teil/stock";
import { EXAM_TEMPLATES } from "@/lib/exam/templates";
import { StudentInviteWizard, type ExamOption } from "../student-invite-wizard";

const Provider = NextIntlClientProvider as unknown as FC<{ locale: string; messages: Record<string, unknown>; timeZone?: string; children?: ReactNode }>;
type Locale = "tr" | "en" | "de";

const NOW = "2026-12-04T09:00:00.000Z";
const options: ExamOption[] = EXAM_TEMPLATES.map((tpl) => ({
  value: examChoiceValue({ kind: "template", key: tpl.key }),
  group: "template" as const,
  templateKey: tpl.key,
  name: tpl.name.tr,
  summary: tpl.summary.tr,
  mode: tpl.mode,
  published: false,
  config: tpl.config,
  minutes: estimatedMinutes(tpl.config),
  sections: enabledSections(tpl.config).length,
}));

function wizard(locale: Locale, step: "exam" | "review", extra: Record<string, unknown> = {}): string {
  h.hash = `#${step}`;
  return renderToStaticMarkup(
    createElement(
      Provider,
      { locale, timeZone: "Europe/Istanbul", messages: managerMessages[locale] as unknown as Record<string, unknown> },
      createElement(StudentInviteWizard, {
        options,
        counts: [],
        teilStock: teilLevelsStock([]),
        openEmails: [],
        timeZone: "Europe/Istanbul",
        nowIso: NOW,
        school: "Okul",
        initialChoice: examChoiceValue({ kind: "template", key: "placement" }),
        ...extra,
      } as Parameters<typeof StudentInviteWizard>[0]),
    ),
  );
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(NOW) });
});
afterEach(() => {
  vi.useRealTimers();
});

describe("the placement in the invite wizard, switch off", () => {
  it("renders the exam step and the summary as before the Teil placement", async () => {
    for (const locale of ["tr", "en", "de"] as const) {
      await expect(wizard(locale, "exam")).toMatchFileSnapshot(`./__snapshots__/placement-off.exam.${locale}.html`);
      await expect(wizard(locale, "review")).toMatchFileSnapshot(`./__snapshots__/placement-off.review.${locale}.html`);
    }
  });
});
