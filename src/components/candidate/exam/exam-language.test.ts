import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement, type ComponentProps, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

// What the proctor engine shows; each test sets it and afterEach clears it.
const proctor = vi.hoisted(() => ({ snap: null as unknown }));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => undefined, refresh: () => undefined }) }));
vi.mock("@/components/candidate/proctor/ProctorProvider", () => ({ useProctor: () => ({ engine: null, snap: proctor.snap }), environmentFacts: () => ({}) }));
// The dialog is portalled in the browser; here an open one is drawn in place so its language can be read.
vi.mock("@/components/ui/dialog", async () => {
  const { createElement: h } = await import("react");
  const pass = (tag: string) =>
    function Passed({ children, className, lang, dir }: { children?: ReactNode; className?: string; lang?: string; dir?: string }) {
      return h(tag, { className, lang, dir }, children);
    };
  return {
    Dialog: ({ open, children }: { open: boolean; children?: ReactNode }) => (open ? h("div", null, children) : null),
    DialogContent: pass("section"),
    DialogTitle: pass("h2"),
    DialogDescription: pass("p"),
  };
});

import { CandidateIntl } from "@/components/candidate/Intl";
import { messagesFor } from "@/i18n/candidate";
import type { CandidateLocale } from "@/i18n/locale";
import type { CandidateState } from "@/lib/exam-flow";
import { mulberry32 } from "@/lib/exam/adaptive";
import { navEntries } from "@/lib/exam/navigation";
import { makePresentation, toCandidateItem, type CandidateItem } from "@/lib/exam/safe";
import type { ItemContent, ItemKey, ItemSnapshot } from "@/lib/exam/types";
import { PRESETS } from "@/lib/proctor/policy";
import { ConfirmDialog } from "./ExamNav";
import { ExamChromeLanguage } from "./exam-language";
import { ExamRunner } from "./ExamRunner";

/*
 * A question screen's own words are German whatever language the invite chose (user 2026-12-15): the exam content is
 * German, and the interface around it in English, Turkish or Arabic read as a mix. What warns or explains stays in the
 * student's language: the proctoring warnings, the time-up and failure notices, the section introductions.
 */

afterEach(() => {
  proctor.snap = null;
});

const MC: ItemContent = { kind: "CHOICE", options: [{ id: "a", text: "eins" }, { id: "b", text: "zwei" }, { id: "c", text: "drei" }] };

function item(sequence: number): CandidateItem {
  const snap: ItemSnapshot = {
    id: `i${sequence}`,
    section: "READING",
    level: "B1",
    difficulty: 0,
    type: "SINGLE_CHOICE",
    skillTag: "x",
    stimulusId: null,
    orderInStimulus: 0,
    prompt: `Was passt in Satz ${sequence}?`,
    content: MC,
    key: { kind: "CHOICE", correct: ["a"] } as ItemKey,
    rubric: null,
    points: 1,
    stimulus: null,
  };
  return toCandidateItem(snap, makePresentation(snap, mulberry32(3)), null, sequence, { maxPlays: 2 });
}

const ITEMS = [item(1), item(2)];
const SERVER_NOW = "2026-12-15T10:00:00.000Z";

function state(o: { step?: "ITEM" | "SECTION_INTRO"; proctored?: boolean; timeUp?: boolean } = {}): CandidateState {
  const step = o.step ?? "ITEM";
  return {
    step,
    examName: "Einstufung",
    orgName: "Schule",
    mode: "LEVEL_VERIFICATION",
    claimedLevel: "B1",
    estimatedMinutes: 60,
    expiresAt: "2026-12-31T00:00:00.000Z",
    sections: [{ section: "READING", position: 1, minutes: 30, itemsLabel: "2", navigable: true, textOnly: false, textKinds: [], done: false }],
    proctoring: { ...(o.proctored ? PRESETS.STANDARD : PRESETS.OFF) },
    maxPlays: 2,
    current: {
      section: "READING",
      position: 1,
      total: 1,
      serverNow: SERVER_NOW,
      // The deadline already reached: the screen says time is up.
      deadlineAt: o.timeUp ? SERVER_NOW : null,
      remainingMs: null,
      answered: 0,
      itemTotal: ITEMS.length,
      item: step === "ITEM" ? ITEMS[0] : null,
      group: null,
      listening: null,
      // One part of two questions: the item card row shows both.
      nav: step === "ITEM" ? { entries: navEntries(ITEMS.map((i) => ({ sequence: i.sequence, content: i.content, answer: null, flagged: false, part: "L1" }))), review: false } : null,
    },
  };
}

const inLocale = (locale: CandidateLocale, node: ReturnType<typeof createElement>) =>
  renderToStaticMarkup(createElement(CandidateIntl, { locale, timeZone: "UTC" } as ComponentProps<typeof CandidateIntl>, node));

const render = (locale: CandidateLocale, s: CandidateState) => inLocale(locale, createElement(ExamRunner, { token: "tok", initial: s }));

/** The root of the exam screen. */
const rootTag = (html: string) => html.match(/^<div class="exam-theme relative min-h-dvh"[^>]*>/)?.[0] ?? "";

const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#x27;");

describe("a question screen speaks German whatever the interface language", () => {
  it.each(["en", "ar", "tr"] as const)("%s interface: the bars, the heading and the question's cue are German, marked lang=de left to right", (locale) => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const html = render(locale, state());
    // Every key the German screen asks for is in the German dictionary: next-intl reports a missing one.
    expect(errors.mock.calls.flat().join(" ")).not.toContain("MISSING_MESSAGE");
    errors.mockRestore();

    expect(rootTag(html)).toContain('lang="de" dir="ltr"');
    // The heading, the item cards, Mark, Back and the Next that names where it goes.
    expect(html).toContain("Frage 1 von 2");
    expect(html).toContain(">Frage 1<");
    expect(html).toContain("Markieren");
    expect(html).toMatch(/<button type="button"[^>]*>(?:<svg[^]*?<\/svg>)?Zurück<\/button>/);
    expect(html).toMatch(/id="next-item"[^>]*><span class="truncate">Weiter: Frage 2<\/span>/);
    // The top bar: the exam's name, the section, Help; the question's cue.
    expect(html).toContain("Deutschprüfung Niveau B1");
    expect(html).toContain(">Lesen</li>");
    expect(html).toContain(">Hilfe</button>");
    expect(html).toContain(messagesFor("de").exam.pickOne);

    // None of the interface language's own words for the same things.
    const own = messagesFor(locale);
    for (const text of [own.examNav.back, own.examNav.flag, own.examShell.help, own.section.READING, own.exam.pickOne]) {
      expect(html, `${locale}: ${text}`).not.toContain(`>${escape(text)}<`);
    }
    expect(html).not.toContain(escape(own.exam.questionOf.replace("{n}", "1").replace("{total}", "2")));
  });

  it("keeps a section introduction in the student's language, with no German marking", () => {
    const html = render("en", state({ step: "SECTION_INTRO" }));
    expect(rootTag(html)).not.toContain("lang=");
    expect(rootTag(html)).not.toContain("dir=");
    expect(html).toContain(">Reading</li>");
    expect(html).not.toContain(">Lesen</li>");
    expect(html).not.toContain("Deutschprüfung");
  });

  it.each([
    ["en", "ltr"],
    ["ar", "rtl"],
  ] as const)("%s interface: a cheat warning and the proctor's notice on a question screen stay in the student's language", (locale, dir) => {
    proctor.snap = {
      warning: { kind: "LEFT_EXAM", count: 1, at: 0, persistent: false, resolved: true },
      banner: { kind: "act", reason: "NO_FACE" },
    };
    const html = render(locale, state({ proctored: true }));
    const own = messagesFor(locale);
    // The overlay, inside its own language's wrapper (lang and dir for a screen reader and an Arabic page).
    const warning = html.split(`<div lang="${locale}" dir="${dir}" class="contents"><div class="fixed inset-0 z-50`)[1] ?? "";
    expect(warning).toContain(escape(own.cheatWarning.titleLEFT_EXAM));
    expect(html).not.toContain(escape(messagesFor("de").cheatWarning.titleLEFT_EXAM));
    // The proctor's notice under the top bar.
    const notice = html.split(`<div lang="${locale}" dir="${dir}" class="contents"><div role="status" aria-live="polite"`)[1] ?? "";
    expect(notice).toContain(escape(own.proctor.NO_FACE));
    // The screen around them stays German.
    expect(rootTag(html)).toContain('lang="de" dir="ltr"');
    expect(html).toContain("Frage 1 von 2");
  });

  it.each([
    ["en", "ltr"],
    ["ar", "rtl"],
  ] as const)("%s interface: the time-up notice over the German bottom bar is in the student's language", (locale, dir) => {
    const html = render(locale, state({ timeUp: true }));
    const own = messagesFor(locale);
    const notice = html.split("data-step-footer-notice=")[1]?.split("</p>")[0] ?? "";
    expect(notice).toContain(`<div lang="${locale}" dir="${dir}" class="contents"><p role="status"`);
    expect(notice).toContain(escape(own.examNav.timeUpSaving));
    expect(html).not.toContain(escape(messagesFor("de").examNav.timeUpSaving));
    expect(html).toMatch(/>(?:<svg[^]*?<\/svg>)?Zurück<\/button>/);
  });
});

describe("the German screen on an Arabic page is left to right all the way down", () => {
  it("lets rtl: and ltr: follow the nearest dir (:dir()), not any right-to-left ancestor", () => {
    // Tailwind's own rtl: also matches `[dir="rtl"] *`: the Back arrow and the listening page's arrows would flip.
    const css = readFileSync(path.resolve(__dirname, "../../../app/globals.css"), "utf8");
    expect(css).toContain("@custom-variant rtl (&:where(:dir(rtl)));");
    expect(css).toContain("@custom-variant ltr (&:where(:dir(ltr)));");
  });
});

describe("a dialog portalled out of the exam screen says its own language", () => {
  const dialog = (locale: CandidateLocale, german: boolean) =>
    inLocale(
      locale,
      createElement(
        ExamChromeLanguage,
        { german } as ComponentProps<typeof ExamChromeLanguage>,
        createElement(ConfirmDialog, { open: true, title: "t", body: "b", confirmLabel: "ok", busy: false, onConfirm: () => undefined, onCancel: () => undefined }),
      ),
    );

  it("is German and left to right on a question screen of an Arabic interface (<html> says Arabic there)", () => {
    const html = dialog("ar", true);
    expect(html).toMatch(/<section class="exam-theme[^"]*" lang="de" dir="ltr">/);
    expect(html).toContain(`>${messagesFor("de").examNav.cancel}</button>`);
  });

  it("follows the student's language elsewhere", () => {
    const html = dialog("ar", false);
    expect(html).toMatch(/<section class="exam-theme[^"]*" lang="ar" dir="rtl">/);
    expect(html).toContain(`>${messagesFor("ar").examNav.cancel}</button>`);
  });
});
