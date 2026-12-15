import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => undefined, refresh: () => undefined }) }));

import { CandidateIntl } from "@/components/candidate/Intl";
import type { CandidateState } from "@/lib/exam-flow";
import { mulberry32 } from "@/lib/exam/adaptive";
import { navEntries } from "@/lib/exam/navigation";
import { makePresentation, toCandidateItem, type CandidateItem } from "@/lib/exam/safe";
import type { TeilItemTag } from "@/lib/exam/teil/types";
import type { ItemAnswer, ItemContent, ItemKey, ItemSnapshot, StimulusSnapshot } from "@/lib/exam/types";
import { PRESETS } from "@/lib/proctor/policy";
import { ExamRunner } from "./ExamRunner";
import { READING_COLUMNS, READING_COLUMNS_SLIM } from "./reading-width";

/*
 * B1 Lesen 3 shaped part (letters to the editor, "Ist die Person für ein Verbot?"): each statement names one letter, so
 * it is answered in the head of that letter's card (user 2026-12-14). Rendered through the exam screen with the real
 * dictionaries, an English interface: a question screen's own words are German whatever the interface language (user
 * 2026-12-15). Every text is invented.
 */

const INSTRUCTION = "Lesen Sie die Texte. Ist die Person für ein Verbot?";
const PROMPT = "Ist die Person für ein Verbot?";

const LETTERS_A = [
  "Beispiel: Karl, 30 Jahre, Köln",
  "Man muss von Fall zu Fall entscheiden.",
  "Lösung: Nein",
  "",
  "### Karin, 17 Jahre, Köln",
  "Ein klingelndes Handy stört mich beim Lernen.",
  "",
  "### Ingolf, 40 Jahre, Bonn",
  "Handys gehören nicht in den Unterricht.",
].join("\n");

const LETTERS_B = ["### Otto, 48 Jahre, Köln", "Wir brauchen kein Verbot.", "", "### Nena, 15 Jahre, Köln", "Regeln wären besser."].join("\n");

const tag = (setId: string): TeilItemTag => ({
  setId,
  setKey: `k/${setId}`,
  source: "SCHOOL",
  level: "B1",
  part: "L3",
  format: "TF",
  title: "",
  instruction: INSTRUCTION,
  order: 0,
});

const stimulus = (id: string, body: string): StimulusSnapshot => ({ id, section: "READING", level: "B1", title: "Leserbriefe", body, audioKey: null, audioDurationMs: 0 });

function tfItem(sequence: number, statements: string[], body: string, answer: ItemAnswer | null = null): CandidateItem {
  const content: ItemContent = { kind: "TFNG", twoWay: true, wording: "JA_NEIN", statements: statements.map((text, i) => ({ id: `s${i + 1}`, text })) };
  const snap: ItemSnapshot = {
    id: `i${sequence}`,
    section: "READING",
    level: "B1",
    difficulty: 0,
    type: "TRUE_FALSE_NG",
    skillTag: "x",
    stimulusId: `t${sequence}`,
    orderInStimulus: 0,
    prompt: PROMPT,
    content,
    key: { kind: "TFNG", answers: { s1: "R" } } as ItemKey,
    rubric: null,
    points: 1,
    stimulus: stimulus(`t${sequence}`, body),
    teil: tag(`S${sequence}`),
  };
  return toCandidateItem(snap, makePresentation(snap, mulberry32(3)), answer, sequence, { maxPlays: 2 });
}

function render(items: CandidateItem[], anchor: number): string {
  const s: CandidateState = {
    step: "ITEM",
    examName: "Teil",
    orgName: "Schule",
    mode: "LEVEL_VERIFICATION",
    claimedLevel: "B1",
    estimatedMinutes: 60,
    expiresAt: "2026-12-31T00:00:00.000Z",
    sections: [{ section: "READING", position: 1, minutes: 30, itemsLabel: "2", navigable: true, textOnly: false, textKinds: [], done: false }],
    proctoring: { ...PRESETS.OFF },
    maxPlays: 2,
    current: {
      section: "READING",
      position: 1,
      total: 1,
      serverNow: "2026-12-07T10:00:00.000Z",
      deadlineAt: null,
      remainingMs: null,
      answered: 0,
      itemTotal: items.length,
      item: items.find((i) => i.sequence === anchor)!,
      group: items,
      blocks: items.map((i) => ({ sequences: [i.sequence], listening: null })),
      listening: null,
      nav: { entries: navEntries(items.map((i) => ({ sequence: i.sequence, content: i.content, answer: null, flagged: false, part: "L3" }))), review: false },
    },
  };
  return renderToStaticMarkup(
    createElement(CandidateIntl, { locale: "en", timeZone: "UTC" } as ComponentProps<typeof CandidateIntl>, createElement(ExamRunner, { token: "tok", initial: s })),
  );
}

const count = (html: string, needle: string) => html.split(needle).length - 1;
/** The markup of the card answered for statement `id`, up to its first paragraph. */
const cardHead = (html: string, id: string) => html.split(`data-statement-card="${id}"`)[1]?.split(/<p[ >]/)[0] ?? "";

describe("true/false statements that each name a letter: answered in the letter's card", () => {
  const items = [tfItem(1, ["20 Karin", "21 Ingolf"], LETTERS_A, { tfng: { s1: "R" } }), tfItem(2, ["Otto", "Nena"], LETTERS_B)];
  const html = render(items, 1);

  it("gives the text the width and the questions a slim column", () => {
    expect(html).toContain(READING_COLUMNS_SLIM);
    expect(html).not.toContain(READING_COLUMNS);
  });

  it("puts the title, 'Ihre Antwort' and the Ja / Nein buttons in each letter's head", () => {
    for (const id of ["s1", "s2"]) {
      const head = cardHead(html, id);
      expect(head).toContain('data-role="verdict-head"');
      expect(head).toContain("Ihre Antwort");
      expect(head).toMatch(/role="radio"[^>]*>(?:<svg[^]*?<\/svg>)?Ja<\/button>/);
      expect(head).toMatch(/role="radio"[^>]*>(?:<svg[^]*?<\/svg>)?Nein<\/button>/);
    }
    expect(cardHead(html, "s1")).toContain("Karin, 17 Jahre, Köln</h3>");
    expect(cardHead(html, "s2")).toContain("Ingolf, 40 Jahre, Bonn</h3>");
  });

  it("the card is the statement's box (yellow open, blue answered); its buttons are white and the picked one ink with a check", () => {
    const karin = cardHead(html, "s1");
    expect(karin).toMatch(/aria-checked="true"[^>]*class="[^"]*bg-ex-ink[^"]*"[^>]*><svg[^]*?<\/svg>Ja<\/button>/);
    const ingolf = cardHead(html, "s2");
    expect(ingolf).not.toContain('aria-checked="true"');
    expect(count(ingolf, "bg-ex-empty")).toBe(0);
    const open = html.match(/<section[^>]*data-statement-card="s2"[^>]*>/)?.[0] ?? "";
    expect(open).toContain("bg-ex-empty");
    expect(open).not.toMatch(/bg-white|shadow-\[0_0_0_2px/);
    const answered = html.match(/<section[^>]*data-statement-card="s1"[^>]*>/)?.[0] ?? "";
    expect(answered).toContain("bg-ex-done");
  });

  it("shows the worked example's solution on the same buttons, disabled, without repeating its solution line", () => {
    const ex = cardHead(html, "example");
    expect(ex).toContain("Beispiel");
    expect(ex).toContain("Karl, 30 Jahre, Köln</h3>");
    expect(count(ex, 'role="radio"')).toBe(2);
    expect(count(ex, "disabled")).toBeGreaterThanOrEqual(2);
    expect(ex).toMatch(/aria-checked="true"[^>]*disabled=""[^>]*><svg[^]*?<\/svg>Nein<\/button>/);
    expect(html).not.toContain("Lösung: Nein");
  });

  it("says the text's name and title on one line", () => {
    expect(html).toMatch(/data-role="text-head">Text A<span aria-hidden="true" class="px-2 text-ex-soft">·<\/span><span lang="de">Leserbriefe<\/span><\/p>/);
  });

  it("keeps the question and a compact progress list in the column, no statement buttons there", () => {
    const pane = html.split('data-role="question-pane"')[1] ?? "";
    const overview = pane.split('data-role="statement-overview"')[1]?.split("</ol>")[0] ?? "";
    expect(overview).toContain(PROMPT);
    expect(overview).toContain("Antworten Sie oben in jedem Text.");
    expect(overview).toMatch(/data-statement-row="s1"[^>]*>.*Karin<span aria-hidden="true" class="px-1.5 text-ex-soft">·<\/span><span class="font-semibold">Ja<\/span>/);
    expect(overview).toMatch(/data-statement-row="s2"[^>]*>.*Ingolf<\/span><\/button>/);
    expect(pane).not.toContain('role="radio"');
    expect(pane).not.toContain("Wählen Sie für jede Aussage eine Antwort.");
  });

  it("leaves 'Weiter: Text B' to the bottom bar, with no second pill in the column", () => {
    expect(html).not.toContain("Text B und seine Fragen");
    expect(html).toContain("Weiter: Text B");
  });
});

describe("statements that do not each name a card: today's layout", () => {
  const items = [tfItem(1, ["Karin ist dagegen.", "Ingolf ist dafür."], LETTERS_A)];
  const html = render(items, 1);

  it("keeps the statements with their buttons in the question pane and the half-and-half columns", () => {
    expect(html).toContain(READING_COLUMNS);
    expect(html).not.toContain(READING_COLUMNS_SLIM);
    expect(html).not.toContain('data-role="verdict-head"');
    expect(html).not.toContain('data-role="statement-overview"');
    expect(html).toContain("data-tfng-list");
    // The example keeps its own solution line.
    expect(html).toContain("Lösung: Nein");
  });
});
