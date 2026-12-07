import { createElement, type FC, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The invite wizard's first step with its two ways (owner request 2026-12-07): "Link oluştur" (nameless links, the
 * default) and the named list, rendered on the server with the step taken from a mocked hash, as the placement test
 * does. The list path itself is pinned byte for byte by student-invite-wizard.placement.test.ts.
 */
const h = vi.hoisted(() => ({ hash: "#list" }));
vi.mock("@/lib/client/hash-step", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/client/hash-step")>()),
  noHash: () => h.hash,
}));
vi.mock("@/app/(manager)/exam/students/new/actions", () => ({ inviteStudentsAction: async () => ({ ok: false, code: "GENERIC" }) }));

import { managerMessages } from "@/i18n/manager";
import { estimatedMinutes, enabledSections } from "@/lib/exam/blueprint";
import { examChoiceValue } from "@/lib/exam/exam-choice";
import { teilPlacementMinutes } from "@/lib/exam/teil/placement";
import { teilLevelsStock } from "@/lib/exam/teil/stock";
import { EXAM_TEMPLATES } from "@/lib/exam/templates";
import type { InviteListMode } from "@/app/(manager)/exam/students/new/rows";
import { StudentInviteWizard, type ExamOption } from "../student-invite-wizard";

const Provider = NextIntlClientProvider as unknown as FC<{ locale: string; messages: Record<string, unknown>; timeZone?: string; children?: ReactNode }>;
type Locale = "tr" | "en" | "de";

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

function wizard(locale: Locale, step: "list" | "review", mode?: InviteListMode): string {
  h.hash = `#${step}`;
  return renderToStaticMarkup(
    createElement(
      Provider,
      { locale, timeZone: "Europe/Istanbul", messages: managerMessages[locale] as unknown as Record<string, unknown> },
      createElement(StudentInviteWizard, {
        options,
        counts: [],
        teilStock: teilLevelsStock([]),
        teilPlacement: { route: { engine: "OLD", reason: "SWITCH_OFF", emptyParts: [] }, minutes: teilPlacementMinutes() },
        openEmails: [],
        timeZone: "Europe/Istanbul",
        nowIso: "2026-12-07T09:00:00.000Z",
        school: "Okul",
        initialChoice: examChoiceValue({ kind: "template", key: "placement" }),
        ...(mode ? { initialListMode: mode } : {}),
      }),
    ),
  );
}

const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-07T09:00:00.000Z") });
});
afterEach(() => {
  vi.useRealTimers();
});

describe("the invite wizard's first step", () => {
  it("opens on nameless links: two ways, the link count at 1, no list box and no long lead", () => {
    const html = wizard("tr", "list");
    const shown = text(html);
    expect(shown).toContain("Nasıl davet edeceksin?");
    expect(shown).toContain("Link oluştur");
    expect(shown).toContain("İsimle davet et");
    expect(shown).toContain("Kaç link?");
    expect(html).toMatch(/<input[^>]*id="invite-count"[^>]*value="1"/);
    expect(html).toMatch(/<input type="radio"[^>]*name="invite-mode" checked="" value="links"/);
    expect(html).not.toContain("<textarea");
    expect(shown).not.toContain("WhatsApp");
    // The link step needs nothing typed: its button is not waiting.
    expect(html).not.toContain('id="invite-next-why"');
  });

  it("the named list keeps its box and the CSV upload, the CSV as a small link with one line of help", () => {
    const html = wizard("tr", "list", "list");
    const shown = text(html);
    expect(html).toMatch(/<textarea[^>]*id="invite-list"/);
    expect(shown).toContain("CSV dosyası yükle");
    expect(shown).toContain("Excel'den ad ve e-posta sütunlarını yapıştırabilirsin. En fazla 100 öğrenci.");
    expect(html).not.toContain('id="invite-count"');
  });

  it("the summary names the links and the button makes them", () => {
    const shown = text(wizard("tr", "review"));
    expect(shown).toContain("1 isimsiz link");
    expect(shown).toContain("Öğrenci adını sınavın başında yazar.");
    expect(shown).toContain("Linki oluştur");
  });

  it.each(["en", "de"] as const)("speaks %s with no key left raw", (locale) => {
    for (const step of ["list", "review"] as const) {
      const shown = text(wizard(locale, step));
      expect(shown).not.toMatch(/linkInvite\.|examWizard\.|invite\./);
    }
    expect(text(wizard("en", "list"))).toContain("Create links");
    expect(text(wizard("de", "review"))).toContain("1 Link ohne Namen");
  });
});
