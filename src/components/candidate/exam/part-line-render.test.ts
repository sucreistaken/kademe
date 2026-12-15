import { createElement, type ComponentProps, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CandidateIntl } from "@/components/candidate/Intl";
import type { CandidateLocale } from "@/i18n/locale";
import type { CandidateItem } from "@/lib/exam/safe";
import { ExamChromeLanguage } from "./exam-language";
import { ItemView } from "./ItemView";
import { PartHelp, PartHelpBody, PartLine } from "./PartLine";

/*
 * The part's one line over a question screen and what its "?" opens (owner 2026-12-15), and the worked examples kept
 * off the question screen. Every text is invented.
 */

/** A question screen: the student's interface language around it, the screen's own words German. */
const screen = (node: ReactElement, locale: CandidateLocale = "en") =>
  renderToStaticMarkup(
    createElement(
      CandidateIntl,
      { locale, timeZone: "UTC" } as ComponentProps<typeof CandidateIntl>,
      createElement(ExamChromeLanguage, { german: true } as ComponentProps<typeof ExamChromeLanguage>, node),
    ),
  );

const INSTRUCTION = [
  "Lesen Sie zuerst den Artikel. Was sagt der Artikel? Wählen Sie die passende Antwort (A, B, C).",
  "Die Reihenfolge der Aufgaben ist nicht immer die Reihenfolge im Artikel.",
  "",
  "Beispiel: Im Stadtpark",
  "A) gibt es einen See.",
  "B) darf man grillen.",
  "Lösung: B",
].join("\n");

describe("the part line", () => {
  const html = screen(createElement(PartHelp.Provider, { value: () => undefined }, createElement(PartLine, { label: "Lesen 3", instruction: INSTRUCTION })));

  it("says the pill, the task in one line that never wraps, and a '?' named in German in any interface language", () => {
    expect(html).toMatch(/>Lesen 3<\/span><p title="[^"]*"[^>]*class="[^"]*\btruncate\b[^"]*"[^>]*data-role="set-instruction">Was sagt der Artikel\? Wählen Sie die passende Antwort \(A, B, C\)\.<\/p>/);
    expect(html).toMatch(/<button type="button" lang="de" aria-label="Hilfe zu dieser Aufgabe"[^>]*data-role="part-help"[^>]*>\?<\/button>/);
    expect(html).toContain('aria-haspopup="dialog"');
  });

  it("keeps the whole wording in the tooltip and the worked example off the screen", () => {
    const title = html.match(/<p title="([^"]*)"/)?.[1] ?? "";
    expect(title).toContain("Lesen Sie zuerst den Artikel.");
    expect(title).toContain("Die Reihenfolge der Aufgaben");
    expect(title).not.toContain("Beispiel");
    expect(html).not.toContain("Stadtpark");
    expect(html).not.toContain("Lösung");
  });

  it("is nothing without a name, an instruction or a video to show", () => {
    expect(screen(createElement(PartLine, { label: null, instruction: "" }))).toBe("");
  });
});

describe("what the '?' opens", () => {
  const body = (onVideo: (() => void) | null) =>
    screen(createElement(PartHelpBody, { label: "Lesen 3", full: "Erste Zeile.\nZweite Zeile.", example: "Beispiel: Im Stadtpark\nLösung: B", onVideo }));

  it("says the part, the whole instruction with its line breaks, the example under 'Beispiel' and the video button", () => {
    const html = body(() => undefined);
    expect(html).toContain(">Lesen 3</p>");
    expect(html).toMatch(/class="whitespace-pre-line[^"]*" data-role="help-instruction">Erste Zeile\.\nZweite Zeile\.<\/p>/);
    expect(html).toMatch(/data-role="help-example"><span[^>]*>Beispiel<\/span><p lang="de"[^>]*>Beispiel: Im Stadtpark\nLösung: B<\/p>/);
    expect(html).toMatch(/data-role="help-video">.*Einführungsvideo ansehen<\/button>/);
  });

  it("has no video button where no video can be opened", () => {
    expect(body(null)).not.toContain("help-video");
  });
});

describe("worked examples in an item's own words", () => {
  const render = (item: CandidateItem) => screen(createElement(ItemView, { item, answer: {}, onChange: () => {} }), "de");

  it("leaves a matching prompt's example out and keeps its question", () => {
    const html = render({
      sequence: 1,
      section: "READING",
      type: "MATCHING",
      prompt: "Welche Notiz passt zu welcher Person?\n\nBeispiel: 0 Lena sucht ein Rad. Lösung: Notiz C",
      content: {
        kind: "MATCHING",
        left: [
          { id: "l1", text: "Tom sucht ein Zimmer." },
          { id: "l2", text: "Mia sucht einen Kurs." },
        ],
        right: [
          { id: "r1", text: "Notiz A" },
          { id: "r2", text: "Notiz B" },
        ],
      },
      stimulus: null,
      answer: null,
    });
    expect(html).toContain("Welche Notiz passt zu welcher Person?");
    expect(html).not.toContain("Lena sucht ein Rad.");
    expect(html).not.toContain("Lösung");
  });

  it("writes a cloze's example gap as its word", () => {
    const html = render({
      sequence: 1,
      section: "GRAMMAR",
      type: "GAP_FILL",
      prompt: "Mit dem Projekt [Beispiel 0: wollen] die Schulen {{g1}} Kindern helfen.",
      content: { kind: "GAP", cloze: true, gaps: [{ id: "g1", choices: ["den", "dem", "des"] }] },
      stimulus: null,
      answer: null,
    } as CandidateItem);
    expect(html).toContain("Mit dem Projekt wollen die Schulen");
    expect(html).not.toContain("Beispiel");
  });
});
