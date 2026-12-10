import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement, type ComponentProps, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => undefined, refresh: () => undefined }) }));

import { CandidateIntl } from "@/components/candidate/Intl";
import { INITIAL_WARMUP } from "@/components/candidate/exam/warmup/warmup-state";
import { messagesFor } from "@/i18n/candidate";
import { CANDIDATE_LOCALES, type CandidateLocale } from "@/i18n/locale";
import type { CandidateState } from "@/lib/exam-flow";
import { SectionIntro } from "./SectionIntro";

/**
 * The calm note on a section intro (2026-12-11): a voice, a glance away, a phone or another person no longer
 * interrupt the student live; the next intro says once, quietly, that the AI noted moments for a teacher.
 */

const inLocale = (locale: CandidateLocale, node: ReactElement) =>
  renderToStaticMarkup(createElement(CandidateIntl, { locale, timeZone: "UTC" } as ComponentProps<typeof CandidateIntl>, node));

const SECTIONS: CandidateState["sections"] = (["READING", "GRAMMAR"] as const).map((section, i) => ({
  section,
  position: i + 1,
  minutes: 15,
  itemsLabel: "10",
  navigable: true,
  textOnly: false,
  textKinds: [],
  done: i === 0,
}));

const cur: NonNullable<CandidateState["current"]> = {
  section: "GRAMMAR",
  position: 2,
  total: 2,
  serverNow: "2026-12-11T10:00:00.000Z",
  deadlineAt: null,
  remainingMs: null,
  answered: 0,
  itemTotal: null,
  item: null,
  group: null,
  listening: null,
  nav: null,
};

const intro = (noted: boolean, locale: CandidateLocale = "en") =>
  inLocale(
    locale,
    createElement(SectionIntro, {
      sections: SECTIONS,
      cur,
      maxPlays: 2,
      mode: "PLACEMENT",
      claimedLevel: null,
      clipboardBlock: true,
      warmHere: INITIAL_WARMUP,
      warmDo: () => undefined,
      busy: false,
      onStart: () => undefined,
      failure: null,
      headingRef: null,
      noted,
    }),
  );

const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#x27;");

describe("the calm note on the next section's intro", () => {
  it("is absent when nothing was noted", () => {
    expect(intro(false)).not.toContain(escape(messagesFor("en").examFlow.notedNote));
  });

  it.each(CANDIDATE_LOCALES)("%s: one yellow-soft status line with ink text, never red", (locale) => {
    const text = messagesFor(locale).examFlow.notedNote;
    const html = intro(true, locale);
    const note = html.match(/<p role="status" class="([^"]*)">(.*?)<\/p>/);
    expect(note?.[1]).toContain("bg-yellow-soft");
    expect(note?.[1]).toContain("text-ink");
    expect(note?.[1]).not.toMatch(/red|danger|error/);
    expect(note?.[2]).toContain(escape(text));
    expect(text).not.toContain("\u2014");
  });

  it("says the AI noted it automatically and a teacher reviews it; no score promise, no threat, no detector names", () => {
    const en = messagesFor("en").examFlow.notedNote;
    expect(en).toMatch(/AI automatically noted/);
    expect(en).toMatch(/teacher will review/);
    expect(en).not.toMatch(/score|cancel|terminat|warning|detector|seconds|microphone|camera/i);
    expect(messagesFor("tr").examFlow.notedNote).toMatch(/öğretmen inceleyecek/);
  });

  it("is wired from the engine's count of this section's noteworthy events", () => {
    const src = readFileSync(path.resolve(__dirname, "ExamRunner.tsx"), "utf8");
    expect(src).toContain("noted: introAt > 1 && (snap?.notedThisPart ?? 0) > 0");
    expect(src).toContain("noted={partNote?.position === cur.position && partNote.noted}");
    // The count restarts when an intro opens and when the section starts.
    expect(src.match(/engine\?\.startPart\(\)/g)).toHaveLength(2);
  });
});
