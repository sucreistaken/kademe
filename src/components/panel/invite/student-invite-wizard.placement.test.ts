import { createElement, type FC, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The invite wizard's placement card, its settings and the summary (plan 2026-12-04-teil-placement, P3), rendered on
 * the server with the step taken from a mocked hash and a fixed list (the wizard's list starts empty and the flow
 * would stop on it). The switch-off files under __snapshots__ were written by the wizard before the Teil placement
 * existed (commit "Pin today's placement invite, wizard and CRM"), so the switch-off render is compared with today's.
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
import { teilPlacementMinutes, teilPlacementStock, type TeilPlacementRoute } from "@/lib/exam/teil/placement";
import { teilLevelsStock } from "@/lib/exam/teil/stock";
import { EXAM_TEMPLATES } from "@/lib/exam/templates";
import { StudentInviteWizard, type ExamOption } from "../student-invite-wizard";
import { PlacementPreferOld, usePlacementLine } from "./placement-route";

const Provider = NextIntlClientProvider as unknown as FC<{ locale: string; messages: Record<string, unknown>; timeZone?: string; children?: ReactNode }>;
type Locale = "tr" | "en" | "de";
const LOCALES = ["tr", "en", "de"] as const;
const render = (locale: Locale, child: ReactNode) =>
  renderToStaticMarkup(createElement(Provider, { locale, timeZone: "Europe/Istanbul", messages: managerMessages[locale] as unknown as Record<string, unknown> }, child));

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

const MINUTES = teilPlacementMinutes();
const OFF: TeilPlacementRoute = { engine: "OLD", reason: "SWITCH_OFF", emptyParts: [] };
const TEIL: TeilPlacementRoute = { engine: "TEIL" };
/** The route the server gives with two placement parts empty, as `teilPlacementStock` names them. */
const STOCK: TeilPlacementRoute = { engine: "OLD", reason: "STOCK", emptyParts: [{ level: "A2", part: "H2" }, { level: "B2", part: "L2" }] };

function wizard(locale: Locale, step: "exam" | "review", route: TeilPlacementRoute = OFF, choice = "placement"): string {
  h.hash = `#${step}`;
  return render(
    locale,
    createElement(StudentInviteWizard, {
      options,
      counts: [],
      teilStock: teilLevelsStock([]),
      teilPlacement: { route, minutes: MINUTES },
      openEmails: [],
      timeZone: "Europe/Istanbul",
      nowIso: NOW,
      school: "Okul",
      initialChoice: examChoiceValue({ kind: "template", key: choice }),
      // The named list (the snapshots were written for it); nameless links have their own test (student-invite-wizard.links.test.ts).
      initialListMode: "list",
    }),
  );
}

/** The markup's text, one space between pieces. */
const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(NOW) });
});
afterEach(() => {
  vi.useRealTimers();
});

describe("the placement in the invite wizard, switch off", () => {
  it("renders the exam step and the summary exactly as before the Teil placement", async () => {
    for (const locale of LOCALES) {
      await expect(wizard(locale, "exam")).toMatchFileSnapshot(`./__snapshots__/placement-off.exam.${locale}.html`);
      await expect(wizard(locale, "review")).toMatchFileSnapshot(`./__snapshots__/placement-off.review.${locale}.html`);
    }
  });

  it("has nothing new: no route line, no previous-test choice, the old bank still checked", () => {
    const html = wizard("tr", "exam");
    expect(html).not.toContain("invite-placement-old");
    expect(text(html)).not.toContain("Teil");
    expect(text(html)).toContain("Seviye tespiti · Tahmini 77 dk · 5 bölüm · gözetim: Sıkı");
  });
});

describe("the placement in the invite wizard, switch on", () => {
  it("Teil possible: the card and the summary name Teil sets and their minutes; one choice offers the previous test", () => {
    const exam = text(wizard("tr", "exam", TEIL));
    expect(exam).toContain(`Seviye tespiti · Teil setleriyle, ${MINUTES.min}-${MINUTES.max} dk (seviyeye göre)`);
    expect(exam).toContain("Önceki yerleştirme sınavını kullan");
    expect(exam).toContain("Herkes için aynı, 77 dk. Teil setleri bu davette kullanılmaz.");
    // The Teil placement does not draw from the old bank, so the old bank's shortfall does not stop it.
    expect(exam).not.toContain("Bu hazır sınav ilk kez kullanılacak");
    const html = wizard("tr", "exam", TEIL);
    const choice = [...html.matchAll(/<input\b[^>]*>/g)].map((m) => m[0]).filter((tag) => tag.includes('name="invite-placement-old"'));
    expect(choice).toHaveLength(1);
    expect(choice[0]).toContain('type="checkbox"');
    expect(choice[0]).not.toMatch(/\bchecked=""/);
    const review = text(wizard("tr", "review", TEIL));
    expect(review).toContain(`Yerleştirme sınavı Teil setleriyle, ${MINUTES.min}-${MINUTES.max} dk (seviyeye göre)`);
    expect(review).not.toContain("Bankada bu sınav için yeterli soru yok.");
  });

  it("a placement part empty: the card names the previous test and the empty parts, no choice, the old bank checked", () => {
    const exam = wizard("tr", "exam", STOCK);
    expect(text(exam)).toContain("Seviye tespiti · Önceki yerleştirme sınavı, 77 dk; Teil için eksik: A2 Hören 2, B2 Lesen 2");
    expect(exam).not.toContain("invite-placement-old");
    expect(text(exam)).toContain("Bu hazır sınav ilk kez kullanılacak");
    expect(text(wizard("tr", "review", STOCK))).toContain("Yerleştirme sınavı Önceki yerleştirme sınavı, 77 dk; Teil için eksik: A2 Hören 2, B2 Lesen 2");
  });

  it("another exam chosen: its own line and settings, the placement card still names the route", () => {
    const html = wizard("tr", "exam", TEIL, "level-check");
    expect(html).not.toContain("invite-placement-old");
    expect(text(html)).toContain("Seviye doğrulama · Tahmini 97 dk · 5 bölüm · gözetim: Sıkı");
    expect(text(html)).toContain(`Seviye tespiti · Teil setleriyle, ${MINUTES.min}-${MINUTES.max} dk (seviyeye göre)`);
  });

  it("says the route in every panel language", () => {
    const line = (locale: Locale) => (route: TeilPlacementRoute) => {
      const Probe = () => createElement("p", null, usePlacementLine()(route, MINUTES, 77));
      return text(render(locale, createElement(Probe))).trim();
    };
    const choice: TeilPlacementRoute = { engine: "OLD", reason: "TEACHER_CHOICE", emptyParts: [] };
    expect([TEIL, choice, STOCK, OFF].map(line("tr"))).toEqual([
      "Teil setleriyle, 76-108 dk (seviyeye göre)",
      "Önceki yerleştirme sınavı, 77 dk (senin seçimin)",
      "Önceki yerleştirme sınavı, 77 dk; Teil için eksik: A2 Hören 2, B2 Lesen 2",
      "",
    ]);
    expect([TEIL, choice, STOCK].map(line("en"))).toEqual([
      "On Teil sets, 76-108 min (by level)",
      "Previous placement test, 77 min (your choice)",
      "Previous placement test, 77 min; missing for Teil: A2 Hören 2, B2 Lesen 2",
    ]);
    expect([TEIL, choice, STOCK].map(line("de"))).toEqual([
      "Mit Teil-Sätzen, 76-108 Min. (je nach Niveau)",
      "Bisheriger Einstufungstest, 77 Min. (Ihre Wahl)",
      "Bisheriger Einstufungstest, 77 Min.; für Teil fehlt: A2 Hören 2, B2 Lesen 2",
    ]);
  });

  it("the previous-test card in every panel language, checked when chosen", () => {
    const card = (locale: Locale, checked: boolean) => render(locale, createElement(PlacementPreferOld, { checked, onChange: () => {}, minutes: 77 }));
    expect(text(card("en", false))).toContain("Use the previous placement test The same for everyone, 77 min. Teil sets are not used in this invitation.");
    expect(text(card("de", false))).toContain("Bisherigen Einstufungstest verwenden Für alle gleich, 77 Min. Teil-Sätze werden in dieser Einladung nicht verwendet.");
    expect(card("tr", true)).toMatch(/<input[^>]*checked=""[^>]*name="invite-placement-old"|<input[^>]*name="invite-placement-old"[^>]*checked=""/);
  });

  it("the empty parts come in the order the stock rule names them", () => {
    const { emptyParts } = teilPlacementStock([]);
    expect(emptyParts.slice(0, 3)).toEqual([
      { level: "A1", part: "SB2" },
      { level: "B1", part: "SB2" },
      { level: "A1", part: "L2" },
    ]);
    expect(text(wizard("en", "exam", { engine: "OLD", reason: "STOCK", emptyParts }))).toContain(
      "Placement · Previous placement test, 77 min; missing for Teil: A1 Sprachbausteine 2, B1 Sprachbausteine 2, A1 Lesen 2 +22",
    );
  });
});
