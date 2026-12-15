import { createElement, type ComponentProps, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => undefined, refresh: () => undefined }) }));

import { CandidateIntl } from "@/components/candidate/Intl";
import { IntroConsent } from "@/components/candidate/IntroConsent";
import { INITIAL_WARMUP } from "@/components/candidate/exam/warmup/warmup-state";
import { candidateT } from "@/i18n/candidate";
import { CANDIDATE_LOCALES, type CandidateLocale } from "@/i18n/locale";
import type { CandidateState, SectionSummary } from "@/lib/exam-flow";
import { mulberry32 } from "@/lib/exam/adaptive";
import { makePresentation, toCandidateItem, type CandidateItem } from "@/lib/exam/safe";
import { FORM_SET_EXAMPLE, FORMAT_EXAMPLES, SPEAKING_STEPS_SET_EXAMPLE } from "@/lib/exam/teil/set-file.examples";
import type { ItemContent, ItemKey, ItemSnapshot, Section } from "@/lib/exam/types";
import { PRESETS } from "@/lib/proctor/policy";
import { ImageSrcContext } from "./ExamImage";
import { NavStrip } from "./ExamNav";
import { ItemView } from "./ItemView";
import { MATCH_INSTRUCTION } from "./MatchingView";
import { SpeakingItem } from "./MediaItems";
import { PartHeader } from "./PartHeader";
import { PassageBody } from "./PassageBody";
import { ReadingPane } from "./ReadingPane";
import { SectionIntro } from "./SectionIntro";
import { SittingBreak } from "./SittingBreak";
import { SpeakingPanel, SpeakingStepList } from "./SpeakingPanel";
import { TaskExpectations } from "./TaskExpectations";
import { TaskSourceText } from "./TaskSource";

/*
 * The candidate screens of a Teil exam (plan 2026-12-04, P3), rendered with the real dictionaries. Every text in the
 * items is invented (the docs' example sets or written here).
 */

const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#x27;");

const inLocale = (locale: CandidateLocale, node: ReactElement) =>
  renderToStaticMarkup(
    createElement(
      CandidateIntl,
      { locale, timeZone: "UTC" } as ComponentProps<typeof CandidateIntl>,
      createElement(ImageSrcContext.Provider, { value: { token: "tok", position: 2 } }, node),
    ),
  );

const snapshotOf = (item: { type: string; skillTag: string; prompt: string; content: unknown; key: unknown }, section: Section, extra: Partial<ItemSnapshot> = {}): ItemSnapshot => ({
  id: "item-x",
  section,
  level: "A1",
  difficulty: 0,
  type: item.type as ItemSnapshot["type"],
  skillTag: item.skillTag,
  stimulusId: null,
  orderInStimulus: 0,
  prompt: item.prompt,
  content: item.content as ItemContent,
  key: item.key as ItemKey,
  rubric: null,
  points: 1,
  stimulus: null,
  ...extra,
});

const candidate = (snap: ItemSnapshot, sequence = 7): CandidateItem => toCandidateItem(snap, makePresentation(snap, mulberry32(3)), null, sequence, { maxPlays: 2 });

const radios = (html: string) => html.match(/role="radio"/g)?.length ?? 0;

describe("a choice with two options (MC2)", () => {
  const two = candidate(snapshotOf(FORMAT_EXAMPLES.MC2, "LISTENING"));
  const three = candidate(snapshotOf(FORMAT_EXAMPLES.MC3, "READING"));

  it("renders like any choice: the same option rows, lettered A and B, one radio group", () => {
    const html2 = inLocale("en", createElement(ItemView, { item: two, answer: {}, onChange: () => {} }));
    const html3 = inLocale("en", createElement(ItemView, { item: three, answer: {}, onChange: () => {} }));
    expect(radios(html2)).toBe(2);
    expect(radios(html3)).toBe(3);
    expect(html2).toContain('role="radiogroup"');
    expect(html2).toContain("Am Montag.");
    expect(html2).toContain("Am Dienstag.");
    expect(html2).toMatch(/>A<\/span>[\s\S]*>B<\/span>/);
    expect(html2).not.toMatch(/>C<\/span>/);
    // Same row classes as a three-option choice: nothing special about two.
    const rowClass = (html: string) => html.match(/<button type="button" role="radio"[^>]*class="([^"]+)"/)?.[1];
    expect(rowClass(html2)).toBe(rowClass(html3));
    expect(html2).toContain(escape(candidateT("en")("exam.pickOne")));
  });

  it("keeps a picked option marked", () => {
    const picked = two.content.kind === "CHOICE" ? two.content.options[1].id : "";
    const html = inLocale("en", createElement(ItemView, { item: two, answer: { choiceIds: [picked] }, onChange: () => {} }));
    expect(html.match(/aria-checked="true"/g)).toHaveLength(1);
  });
});

describe("a choice with four options (MC4)", () => {
  it("renders like any choice: the same option rows, lettered A to D, one radio group", () => {
    const four = candidate(snapshotOf(FORMAT_EXAMPLES.MC4, "READING"));
    const three = candidate(snapshotOf(FORMAT_EXAMPLES.MC3, "READING"));
    const html4 = inLocale("en", createElement(ItemView, { item: four, answer: {}, onChange: () => {} }));
    const html3 = inLocale("en", createElement(ItemView, { item: three, answer: {}, onChange: () => {} }));
    expect(radios(html4)).toBe(4);
    expect(html4.match(/role="radiogroup"/g)).toHaveLength(1);
    const ex = FORMAT_EXAMPLES.MC4.content as { options: Array<{ text: string }> };
    for (const o of ex.options) expect(html4).toContain(escape(o.text));
    expect(html4).toMatch(/>A<\/span>[\s\S]*>B<\/span>[\s\S]*>C<\/span>[\s\S]*>D<\/span>/);
    expect(html4).not.toMatch(/>E<\/span>/);
    const rowClass = (html: string) => html.match(/<button type="button" role="radio"[^>]*class="([^"]+)"/)?.[1];
    expect(rowClass(html4)).toBe(rowClass(html3));
    expect(html4).toContain(escape(candidateT("en")("exam.pickOne")));
    const picked = four.content.kind === "CHOICE" ? four.content.options[3].id : "";
    const marked = inLocale("en", createElement(ItemView, { item: four, answer: { choiceIds: [picked] }, onChange: () => {} }));
    expect(marked.match(/aria-checked="true"/g)).toHaveLength(1);
  });
});

describe("a speaking task's times", () => {
  const times = (locale: CandidateLocale, think: number, answer: number) => inLocale(locale, createElement(TaskExpectations, { section: "SPEAKING", thinkSeconds: think, answerSeconds: answer }));

  it("say a think time of two minutes or more in minutes, never as seconds", () => {
    expect(times("en", 1200, 180)).toContain("20 min to think, 3 min to speak");
    expect(times("de", 1200, 180)).toContain("20 Min. zum Nachdenken, 3 Min. zum Sprechen");
    expect(times("tr", 1200, 180)).toContain("Düşünme süresi 20 dk, konuşma süresi 3 dk");
    expect(times("es", 1200, 90)).toContain("20 min para pensar, 90 s para hablar");
    expect(times("en", 150, 60)).toContain("2 min 30 s to think, 60 s to speak");
    for (const locale of CANDIDATE_LOCALES) {
      const html = times(locale, 1200, 180);
      expect(html).not.toContain("1200");
      expect(html).not.toContain("teilExam.");
    }
  });

  it("keep the line every exam had below two minutes", () => {
    expect(times("en", 30, 60)).toContain("30 s to think, 60 s to speak");
    expect(times("de", 119, 90)).toContain("119 s zum Nachdenken, 90 s zum Sprechen");
  });
});

describe("a form (FORM)", () => {
  const form = candidate(snapshotOf(FORM_SET_EXAMPLE.items[0], "WRITING"));

  it("renders labelled rows, one typed field per label, under the situation as the instruction", () => {
    const html = inLocale("de", createElement(ItemView, { item: form, answer: { gaps: { f1: "Lena" } }, onChange: () => {} }));
    expect(html).toContain('data-layout="form"');
    expect(html).toContain('role="group" aria-label="Formular"');
    for (const label of ["Vorname", "Familienname", "Wohnort", "Alter", "Kurs"]) expect(html).toMatch(new RegExp(`<span id="[^"]+"[^>]*>${label}</span>`));
    expect(html.match(/<input /g)).toHaveLength(5);
    expect(html.match(/aria-labelledby="[^"]+"/g)).toHaveLength(5);
    expect(html).toContain('value="Lena"');
    expect(html).toContain("Füllen Sie das Anmeldeformular für sie aus.");
    expect(html).not.toContain("{{f");
    expect(html.match(/spellcheck="false"/gi)).toHaveLength(5);
  });

  it("turns every marked line into a field, also without a colon, and keeps the header lines out of the instruction", () => {
    const prompt = [
      "Tragen Sie die fünf fehlenden Angaben in das Formular ein.",
      "",
      "www.pension-seeblick.example",
      "Pension Seeblick",
      "",
      "Ankunft: 12.05.",
      "Abreise: {{f1}}",
      "Kinder: {{f2}}",
      "Essen Frühstück ☑  Abendessen ☐",
      "Nachname {{f3}}",
      "Vorname Mira",
      "Ort {{f4}}",
      "Land {{f5}} (5)",
    ].join("\n");
    const item = candidate(snapshotOf({ ...FORM_SET_EXAMPLE.items[0], prompt }, "WRITING"));
    const html = inLocale("de", createElement(ItemView, { item, answer: { gaps: { f3: "Berg" } }, onChange: () => {} }));
    expect(html).not.toContain("{{");
    expect(html.match(/<input /g)).toHaveLength(5);
    for (const label of ["Abreise", "Kinder", "Nachname", "Ort", "Land"]) expect(html).toMatch(new RegExp(`<span id="[^"]+"[^>]*>${label}</span>`));
    expect(html).toContain('value="Berg"');
    const [before, form] = html.split('data-layout="form"');
    expect(before).toContain("Tragen Sie die fünf fehlenden Angaben in das Formular ein.");
    expect(before).not.toContain("Pension Seeblick");
    expect(form).toContain("www.pension-seeblick.example");
    expect(form).toMatch(/Pension Seeblick[\s\S]*Ankunft[\s\S]*12\.05\.[\s\S]*Abreise[\s\S]*Vorname Mira[\s\S]*Ort/);
    expect(form).toContain("(5)");
  });

  it("reads as one card: header lines on top, given and blank rows in the same label and value columns, tick boxes drawn", () => {
    const prompt = "Füllen Sie das Formular aus.\n\nPension Seeblick\nBuchungsanfrage\n\nAnkunft: 12.05.\nAbreise: {{f1}}\nEssen Frühstück ☑  Abendessen ☐\nKinder: {{f2}}\nOrt: {{f3}}";
    const item = candidate(snapshotOf({ ...FORM_SET_EXAMPLE.items[0], prompt, content: { kind: "GAP", gaps: [{ id: "f1" }, { id: "f2" }, { id: "f3" }] } }, "WRITING"));
    const html = inLocale("de", createElement(ItemView, { item, answer: {}, onChange: () => {} }));
    const instructionBlocks = html.split('data-layout="form"')[0].match(/<p [^>]*>[^<]*<\/p>/g) ?? [];
    expect(instructionBlocks.join("")).toContain("Füllen Sie das Formular aus.");
    expect(instructionBlocks.join("")).not.toMatch(/Pension|Buchungsanfrage/);
    expect(html.match(/data-layout="form"/g)).toHaveLength(1);
    expect(html.match(/<p data-row="header"[^>]*>(Pension Seeblick|Buchungsanfrage)<\/p>/g)).toHaveLength(2);
    // A given row and a field row: the same label class, then the value column (the given value in normal ink).
    const given = html.match(/<div class="contents"><span class="([^"]+)">Ankunft<\/span><span class="([^"]+)">12\.05\.<\/span><\/div>/);
    const field = html.match(/<div class="contents"><span id="[^"]+" class="([^"]+)">Abreise<\/span><span class="[^"]+"><input /);
    expect(given).not.toBeNull();
    expect(field).not.toBeNull();
    expect(given?.[1]).toBe(field?.[1]);
    expect(given?.[2]).toContain("text-ink");
    expect(given?.[2]).not.toContain("text-ink-2");
    expect(html).not.toMatch(/[☐☑]/);
    expect(html.match(/role="checkbox" aria-checked="true" aria-disabled="true"/g)).toHaveLength(1);
    expect(html.match(/role="checkbox" aria-checked="false" aria-disabled="true"/g)).toHaveLength(1);
    expect(html.match(/<input /g)).toHaveLength(3);
  });

  it("puts the info card beside it as the reading text, with the form's own fields only", () => {
    const withCard = candidate(
      snapshotOf(FORM_SET_EXAMPLE.items[0], "WRITING", {
        stimulus: { id: "s", section: "READING", level: "A1", title: "Lena", body: FORM_SET_EXAMPLE.stimuli[0].body, audioKey: null, audioDurationMs: null },
      }),
    );
    expect(withCard.stimulus).toMatchObject({ kind: "READING", title: "Lena" });
    const pane = inLocale("de", createElement(ReadingPane, { title: "Lena", text: FORM_SET_EXAMPLE.stimuli[0].body, token: "tok", sectionPosition: 2, sequence: 7 }));
    expect(pane).toContain("Lena Hoffmann ist 24 Jahre alt");
  });
});

describe("a part header", () => {
  it("names the part in German and gives the set's instruction", () => {
    const html = inLocale("en", createElement(PartHeader, { part: { id: "L2", label: "Lesen 2", title: "Lesen 2: Anzeigen", instruction: "Lesen Sie die Anzeigen." } }));
    expect(html).toContain('lang="de"');
    expect(html).toContain(">Lesen 2<");
    expect(html).toContain("Lesen Sie die Anzeigen.");
  });
});

describe("a part instruction the item's prompt repeats", () => {
  const tag = (part: string, format: string, instruction: string): ItemSnapshot["teil"] =>
    ({ setId: "x", setKey: "k", source: "PUBLISHER", part, format, title: part, instruction, order: 1 }) as ItemSnapshot["teil"];
  /** The page as the runner draws a reading item: the part header over the item, given the item's prompt. */
  const page = (item: CandidateItem) =>
    inLocale("de", createElement("div", null, createElement(PartHeader, { part: item.part!, prompt: item.prompt }), createElement(ItemView, { item, answer: {}, onChange: () => {} })));
  const times = (html: string, text: string) => html.split(escape(text)).length - 1;

  it("is said once when both are the same text, whatever the line breaks", () => {
    const item = candidate(snapshotOf(FORMAT_EXAMPLES.MATCH, "READING", { teil: tag("L1", "MATCH", "Welche Anzeige passt zu welcher Person?\n\n  Eine Anzeige bleibt übrig.") }));
    const html = page(item);
    expect(times(html, "Welche Anzeige passt zu welcher Person?")).toBe(1);
    expect(times(html, "Eine Anzeige bleibt übrig.")).toBe(1);
    expect(html).toContain(">Lesen 1<");
    // The prompt is the one kept: the item and its pick note read as before.
    expect(html).toContain(escape(MATCH_INSTRUCTION));
  });

  it("gives way to a prompt that says it and more, never cutting the prompt", () => {
    const item = candidate(
      snapshotOf({ ...FORMAT_EXAMPLES.TEXT, prompt: "Sie haben eine Einladung bekommen. Schreiben Sie eine Antwort." }, "WRITING", { teil: tag("W2", "TEXT", "Schreiben Sie eine Antwort.") }),
    );
    const html = inLocale("de", createElement(ItemView, { item, answer: {}, onChange: () => {} }));
    expect(times(html, "Schreiben Sie eine Antwort.")).toBe(1);
    expect(html).toContain("Sie haben eine Einladung bekommen.");
  });

  it("stays whole and drops a true/false prompt it already says", () => {
    const item = candidate(snapshotOf(FORMAT_EXAMPLES.TF, "READING", { teil: tag("L3", "TF", "Lesen Sie den Text. Richtig oder falsch?") }));
    const html = page(item);
    expect(times(html, "Richtig oder falsch?")).toBe(1);
    expect(html).toContain("Lesen Sie den Text.");
    expect(html).toContain("Das Fest findet im Park statt.");
  });

  it("drops a matching prompt it already says, but keeps the note on how to pick", () => {
    const item = candidate(snapshotOf(FORMAT_EXAMPLES.MATCH, "READING", { teil: tag("L2", "MATCH", "Lesen Sie die Anzeigen. Welche Anzeige passt zu welcher Person? Eine Anzeige bleibt übrig.") }));
    const html = page(item);
    expect(times(html, "Eine Anzeige bleibt übrig.")).toBe(1);
    expect(html).toContain("Lesen Sie die Anzeigen.");
    expect(html).toContain(escape(MATCH_INSTRUCTION));
  });

  it("never drops a question stem, even when the instruction's example opens with it", () => {
    const item = candidate(snapshotOf(FORMAT_EXAMPLES.MC3, "READING", { teil: tag("L3", "MC3", "Beispiel: Wann öffnet die Bibliothek am Samstag? a) ... Markieren Sie a, b oder c.") }));
    const html = page(item);
    expect(times(html, "Wann öffnet die Bibliothek am Samstag?")).toBe(2);
    expect(radios(html)).toBe(3);
  });

  it("keeps both when each says something the other does not", () => {
    const item = candidate(snapshotOf(FORMAT_EXAMPLES.TF, "READING", { teil: tag("L3", "TF", "Lesen Sie den Text über das Stadtfest.") }));
    const html = page(item);
    expect(html).toContain("Lesen Sie den Text über das Stadtfest.");
    expect(html).toContain("Richtig oder falsch?");
  });
});

describe("pictures of a text", () => {
  it("are drawn in the reading pane under the title, in order, with their alt text and slot URLs", () => {
    const html = inLocale(
      "en",
      createElement(ReadingPane, {
        title: "Am Museum",
        text: "Montag geschlossen.",
        token: "tok",
        sectionPosition: 2,
        sequence: 7,
        images: [
          { slot: "s0", w: 600, h: 400, alt: "Ein Schild an der Tür" },
          { slot: "s1", w: 600, h: 300, alt: "Ein Plan" },
        ],
      }),
    );
    // React also hoists a preload link per eager image: look at the <img> elements themselves.
    const first = html.indexOf('src="/api/c/tok/exam/image/2/7/s0"');
    expect(first).toBeGreaterThan(html.indexOf(">Am Museum<"));
    expect(html.indexOf('src="/api/c/tok/exam/image/2/7/s1"')).toBeGreaterThan(first);
    expect(html).toContain('alt="Ein Schild an der Tür"');
    expect(html.indexOf("Montag geschlossen.")).toBeGreaterThan(first);
  });

  it("go inside the card their card names, after its lines; the others stay under the title", () => {
    const html = inLocale(
      "en",
      createElement(ReadingPane, {
        title: "Lesen im Alltag",
        text: "Text A\nEine Umfrage.\n\nText B\nDie Grafik zeigt es.\n\n### Umfrage 2024\nViele lesen.",
        token: "tok",
        sectionPosition: 2,
        sequence: 7,
        images: [
          { slot: "s0", w: 600, h: 400, alt: "Ein Foto" },
          { slot: "s1", w: 600, h: 300, alt: "Eine Grafik", card: "Text B" },
          { slot: "s2", w: 600, h: 300, alt: "Ein Diagramm", card: "### Umfrage 2024" },
          { slot: "s3", w: 600, h: 300, alt: "Ein Plan", card: "Text Z" },
        ],
      }),
    );
    const img = (slot: string) => html.indexOf(`src="/api/c/tok/exam/image/2/7/${slot}"`);
    const cardB = html.indexOf("Die Grafik zeigt es.");
    // Above the text: the picture without a card and the one whose card names no card.
    expect(img("s0")).toBeLessThan(html.indexOf("Eine Umfrage."));
    expect(img("s3")).toBeLessThan(html.indexOf("Eine Umfrage."));
    // In card B after its line, before the next card; in the ### card after its line.
    expect(img("s1")).toBeGreaterThan(cardB);
    expect(img("s1")).toBeLessThan(html.indexOf("Umfrage 2024"));
    expect(img("s2")).toBeGreaterThan(html.indexOf("Viele lesen."));
    expect(html.split("<img").length - 1).toBe(4);
    // The note marks never count a picture's alt text.
    expect(html).toContain('<div data-notes-skip=""><div class="flex flex-col gap-3 mt-3" data-role="stimulus-images">');
  });

  it("leave a pane without pictures as it was", () => {
    const html = inLocale("en", createElement(ReadingPane, { title: "Am Museum", text: "Montag geschlossen.", token: "tok", sectionPosition: 2, sequence: 7 }));
    expect(html).not.toContain("<img");
    expect(html).not.toContain("stimulus-images");
  });
});

describe("the presentation syntax of a text", () => {
  const pane = (text: string) => inLocale("en", createElement(ReadingPane, { title: "Leserbriefe", text, token: "tok", sectionPosition: 2, sequence: 7 }));

  it("draws a '### <title>' block as a card headed by its title, never showing the marker", () => {
    const html = pane("Was denken Sie über Handys?\n\n### Stefan, 19, Graz\nIch finde Handys gut.\n\n### Mia, 45, Wien\nIch nicht.");
    expect(html).not.toContain("###");
    expect(html.match(/data-role="passage-card"/g)).toHaveLength(2);
    expect(html).toContain(">Stefan, 19, Graz</h3>");
    expect(html.indexOf(">Stefan, 19, Graz</h3>")).toBeLessThan(html.indexOf("Ich finde Handys gut."));
    // No letter disc on such a card.
    expect(html).not.toContain("size-9 shrink-0 items-center justify-center rounded-full");
  });

  const WITH_EXAMPLE = "Beispiel: Kino\n0 Das Kino ist montags zu.\nLösung: Ja\n\nText A\nEins.\n\nText B\nZwei.";

  it("leaves the worked example off a question screen's text and keeps its cards (owner 2026-12-15)", () => {
    const html = inLocale("tr", createElement(ReadingPane, { title: "T", text: WITH_EXAMPLE, token: "tok", sectionPosition: 2, sequence: 7 }));
    expect(html).not.toContain('data-role="passage-example"');
    expect(html).not.toContain("Das Kino ist montags zu.");
    expect(html).not.toContain("Lösung: Ja");
    expect(html.match(/data-role="passage-card"/g)).toHaveLength(2);
  });

  it("draws the worked example elsewhere as a muted card labelled Beispiel in German, its solution inside it", () => {
    const html = inLocale("tr", createElement(PassageBody, { title: "T", text: WITH_EXAMPLE, sequence: 7, examLook: true }));
    const example = html.split('data-role="passage-example"')[1]?.split("</section>")[0] ?? "";
    expect(example).toContain(">Beispiel<");
    expect(example).toContain(">Kino</h3>");
    expect(example).toContain("Lösung: Ja");
    expect(example).not.toContain("Beispiel:");
    // The exam look: the prototype's dashed warm edge on the cream ground, no panel fill.
    expect(html.split('data-role="passage-example"')[0]).toMatch(/border-dashed[^"]*border-\[#8c815f\][^"]*"\s*$/);
    expect(html.split('data-role="passage-example"')[0]).not.toMatch(/bg-canvas[^"]*"\s*$/);
    expect(html.match(/data-role="passage-card"/g)).toHaveLength(2);
  });
});

describe("a task with a source", () => {
  const writing = (stimulus: ItemSnapshot["stimulus"]) =>
    candidate(snapshotOf(FORMAT_EXAMPLES.TEXT, "WRITING", { stimulus, teil: { setId: "x", setKey: "k", source: "PUBLISHER", part: "W2", format: "TEXT", title: "Schreiben 2", instruction: "Lesen Sie die E-Mail und antworten Sie.", order: 1 } }));

  it("shows the source text with its pictures in the task column, after the task", () => {
    const item = writing({
      id: "s",
      section: "READING",
      level: "A1",
      title: "Eine E-Mail von Tom",
      body: "Hallo, ich feiere am Samstag. Kommst du?",
      audioKey: null,
      audioDurationMs: null,
      images: [{ storageKey: `bank/images/${"a".repeat(16)}.webp`, w: 400, h: 300, alt: "Eine Einladung" }],
    });
    const html = inLocale("en", createElement(ItemView, { item, answer: {}, onChange: () => {} }));
    expect(html).toContain('data-role="task-source"');
    expect(html).toContain(escape(candidateT("en")("teilExam.sourceText")));
    expect(html).toContain("Eine E-Mail von Tom");
    expect(html).toContain("Hallo, ich feiere am Samstag.");
    expect(html).toContain("/exam/image/2/7/s0");
    expect(html.indexOf("Hallo, ich feiere")).toBeGreaterThan(html.indexOf("Sie haben einen Freund"));
    expect(html).toContain(">Schreiben 2<");
    expect(html).toContain("Lesen Sie die E-Mail und antworten Sie.");
    expect(html).not.toContain("bank/images");
  });

  it("draws nothing extra for a task without a source", () => {
    const html = inLocale("en", createElement(ItemView, { item: candidate(snapshotOf(FORMAT_EXAMPLES.TEXT, "WRITING")), answer: {}, onChange: () => {} }));
    expect(html).not.toContain("task-source");
    expect(html).not.toContain("part-header");
    expect(inLocale("en", createElement(TaskSourceText, { item: candidate(snapshotOf(FORMAT_EXAMPLES.TEXT, "WRITING")) }))).toBe("");
  });

  it("plays a recording as the source before the preparation time, with its play limit", () => {
    const speaking = candidate(
      snapshotOf(FORMAT_EXAMPLES.AUDIO, "SPEAKING", {
        stimulus: { id: "s", section: "LISTENING", level: "C1", title: "Ein Vortrag", body: "transcript", audioKey: "bank/org/audio/x.mp3", audioDurationMs: 90_000, maxPlays: 1 },
      }),
    );
    const html = inLocale("en", createElement(SpeakingItem, { token: "tok", sectionPosition: 5, item: speaking, answer: {}, onChange: () => {}, engine: null }));
    const t = candidateT("en");
    expect(html).toContain('data-role="task-source-audio"');
    expect(html).toContain(escape(t("teilExam.sourceAudio")));
    expect(html).toContain(escape(t("teilExam.sourceFirst")));
    expect(html.indexOf("task-source-audio")).toBeLessThan(html.indexOf("Stellen Sie sich vor"));
    expect(html).not.toContain("transcript");
  });
});

describe("speaking sub-questions", () => {
  const steps = SPEAKING_STEPS_SET_EXAMPLE.items[0].content.steps;

  it("are all listed in the task column while preparing", () => {
    const item = candidate(snapshotOf(SPEAKING_STEPS_SET_EXAMPLE.items[0], "SPEAKING"));
    const html = inLocale("de", createElement(SpeakingItem, { token: "tok", sectionPosition: 5, item, answer: {}, onChange: () => {}, engine: null }));
    expect(html).toContain('data-role="speaking-steps"');
    for (const s of steps) expect(html).toContain(escape(s.text));
    const list = html.slice(html.indexOf('data-role="speaking-steps"'), html.indexOf("</section>", html.indexOf('data-role="speaking-steps"')));
    expect(list.match(/data-state="todo"/g)).toHaveLength(3);
    expect(html).not.toContain(escape(candidateT("de")("teilExam.nextQuestion")));
  });

  it("mark the one being answered in the list", () => {
    const html = inLocale("en", createElement(SpeakingStepList, { steps, current: 1 }));
    expect(html.match(/data-state="(\w+)"/g)).toEqual(['data-state="done"', 'data-state="active"', 'data-state="todo"']);
  });

  it("show the current question, its own time and 'Next question' while recording, beside the stop button", () => {
    const html = inLocale(
      "de",
      createElement(SpeakingPanel, {
        phase: "RECORDING",
        leftMs: 50_000,
        totalMs: 75_000,
        video: createElement("video"),
        step: { index: 1, total: 3, text: steps[1].text, leftMs: 20_000 },
        onNextStep: () => undefined,
      }),
    );
    expect(html).toContain("Frage 2 von 3");
    expect(html).toContain(escape(steps[1].text));
    expect(html).toContain("0:20 für diese Frage");
    expect(html).toContain(">Nächste Frage<");
    const buttons = [...html.matchAll(/<button[^>]*>[\s\S]*?<\/button>/g)].map((m) => m[0]);
    expect(buttons).toHaveLength(2);
    // The exam look (2026-12-14): while recording both are outlined pills; no yellow button competes with the voice.
    expect(buttons.filter((b) => b.includes("bg-ex-yellow"))).toHaveLength(0);
    expect(buttons.filter((b) => b.includes("border-ex-ink"))).toHaveLength(2);
    expect(html).toMatch(/aria-live="polite"[^>]*>Wo wohnen Sie und mit wem\?/);
  });

  it("offer no 'Next question' on the last one, and nothing while preparing", () => {
    const base = { leftMs: 20_000, totalMs: 75_000, video: createElement("video"), onNextStep: () => undefined };
    const last = inLocale("en", createElement(SpeakingPanel, { ...base, phase: "RECORDING", step: { index: 2, total: 3, text: steps[2].text, leftMs: 20_000 } }));
    expect(last).toContain("Question 3 of 3");
    expect(last).not.toContain("Next question");
    const preparing = inLocale("en", createElement(SpeakingPanel, { ...base, phase: "THINKING", step: { index: 0, total: 3, text: steps[0].text, leftMs: 25_000 } }));
    expect(preparing).not.toContain("speaking-step");
  });

  it("switch 'Next question' off while it may not be pressed", () => {
    const html = inLocale("en", createElement(SpeakingPanel, { phase: "RECORDING", leftMs: 74_000, totalMs: 75_000, video: createElement("video"), step: { index: 0, total: 3, text: steps[0].text, leftMs: 24_000 }, onNextStep: null }));
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Next question<\/button>/);
  });
});

const summary = (section: SectionSummary["section"], position: number, minutes: number, extra: Partial<SectionSummary> = {}): SectionSummary => ({
  section,
  position,
  minutes,
  itemsLabel: "3",
  navigable: section !== "WRITING" && section !== "SPEAKING",
  textOnly: false,
  textKinds: [],
  done: false,
  ...extra,
});

const B2: SectionSummary[] = [
  summary("READING", 1, 57, { parts: [{ id: "L1", label: "Lesen 1" }, { id: "L2", label: "Lesen 2" }, { id: "L3", label: "Lesen 3" }] }),
  summary("GRAMMAR", 2, 30, { parts: [{ id: "SB1", label: "Sprachbausteine 1" }, { id: "SB2", label: "Sprachbausteine 2" }] }),
  summary("LISTENING", 3, 45, { parts: [{ id: "H1", label: "Hören 1" }, { id: "H2", label: "Hören 2" }, { id: "H3", label: "Hören 3" }] }),
  summary("WRITING", 4, 65, { itemsLabel: "2", parts: [{ id: "W1", label: "Schreiben 1" }, { id: "W2", label: "Schreiben 2" }] }),
  summary("SPEAKING", 5, 8, { itemsLabel: "1", parts: [{ id: "S2", label: "Sprechen 2" }], omittedParts: ["Sprechen 1", "Sprechen 3", "Sprechen 4"] }),
];

const teilB2: CandidateState["teil"] = { purpose: "FINAL", level: "B2", sittings: 2, sitting: 1 };

function intro(section: Section, teil: CandidateState["teil"] | undefined, locale: CandidateLocale = "en") {
  const s = B2.find((x) => x.section === section)!;
  return inLocale(
    locale,
    createElement(SectionIntro, {
      sections: B2,
      cur: { section, position: s.position, total: 5, serverNow: "2026-12-04T10:00:00.000Z", deadlineAt: null, remainingMs: null, answered: 0, itemTotal: null, item: null, group: null, listening: null, nav: null },
      maxPlays: 2,
      mode: "COURSE_TEST",
      claimedLevel: null,
      teil,
      clipboardBlock: true,
      warmHere: INITIAL_WARMUP,
      warmDo: () => undefined,
      busy: false,
      onStart: () => undefined,
      failure: null,
      headingRef: null,
    }),
  );
}

describe("a Teil module's introduction", () => {
  it("lists its parts by their German names and counts parts, not questions", () => {
    const html = intro("READING", teilB2);
    expect(html).toContain('data-role="teil-parts"');
    for (const label of ["Lesen 1", "Lesen 2", "Lesen 3"]) expect(html).toContain(`>${label}</li>`);
    expect(html).toContain("3 parts");
    expect(html).not.toContain("3 questions");
  });

  it("says the sitting at B2 and C1", () => {
    expect(intro("READING", teilB2)).toContain("Section 1 of 5 · Sitting 1 of 2");
    expect(intro("WRITING", { ...teilB2, sitting: 2 })).toContain("Section 4 of 5 · Sitting 2 of 2");
    expect(intro("READING", { ...teilB2, level: "B1", sittings: 1 })).not.toContain("Sitting");
  });

  it("names the parts not in this exam", () => {
    const html = intro("SPEAKING", { ...teilB2, sitting: 2 }, "de");
    expect(html).toContain("Nicht Teil dieser Prüfung: Sprechen 1, Sprechen 3, Sprechen 4");
    expect(html).toContain(escape(candidateT("de")("teilExam.ruleSpeaking")));
  });

  it.each(CANDIDATE_LOCALES)("%s: never uses the course test's or the placement's rules", (locale) => {
    const t = candidateT(locale);
    const grammar = intro("GRAMMAR", teilB2, locale);
    expect(grammar).toContain(escape(t("teilExam.ruleGrammar")));
    expect(grammar).not.toContain(escape(t("examNav.ruleGRAMMARFixed")));
    expect(grammar).not.toContain(escape(t("examNav.ruleGRAMMARCourse")));
    const listening = intro("LISTENING", teilB2, locale);
    expect(listening).toContain(escape(t("teilExam.ruleListening")));
    expect(listening).not.toContain(escape(t("section.ruleLISTENINGCourse", { plays: 2 })));
    expect(grammar).not.toContain("teilExam.");
  });

  it("is unchanged without a Teil exam", () => {
    const html = intro("GRAMMAR", undefined);
    expect(html).not.toContain("teil-parts");
    expect(html).not.toContain("Sitting");
    expect(html).toContain(escape(candidateT("en")("examNav.ruleGRAMMARCourse")));
  });
});

/** A Teil placement's sections as loadState gives them: objective sections carry their route's parts, no `teil`. */
const PLACEMENT: SectionSummary[] = [
  summary("GRAMMAR", 1, 23, { itemsLabel: "2", parts: [{ id: "Teil 1", label: "Teil 1" }, { id: "Teil 2", label: "Teil 2" }] }),
  summary("READING", 2, 27, { itemsLabel: "2", parts: [{ id: "Teil 1", label: "Teil 1" }, { id: "Teil 2", label: "Teil 2" }] }),
  summary("LISTENING", 3, 22, { itemsLabel: "2", parts: [{ id: "Teil 1", label: "Teil 1" }, { id: "Teil 2", label: "Teil 2" }] }),
  summary("WRITING", 4, 10, { itemsLabel: "1" }),
  summary("SPEAKING", 5, 10, { itemsLabel: "2" }),
];

describe("a Teil placement's introductions (plan 2026-12-04-teil-placement, seam: no promised question count)", () => {
  const placementIntro = (section: Section, locale: CandidateLocale = "en") => {
    const s = PLACEMENT.find((x) => x.section === section)!;
    return inLocale(
      locale,
      createElement(SectionIntro, {
        sections: PLACEMENT,
        cur: { section, position: s.position, total: 5, serverNow: "2026-12-04T10:00:00.000Z", deadlineAt: null, remainingMs: null, answered: 0, itemTotal: null, item: null, group: null, listening: null, nav: null },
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
      }),
    );
  };

  it("counts an objective section's parts and its minutes, never a number of questions, with today's placement rules", () => {
    const html = placementIntro("GRAMMAR");
    expect(html).toContain("2 parts");
    expect(html).toContain("23 min");
    expect(html).not.toMatch(/\d+ questions/);
    expect(html).not.toContain("teil-parts");
    expect(html).toContain(escape(candidateT("en")("examNav.ruleGRAMMARFixed")));
    expect(placementIntro("WRITING")).toContain("1 task");
  });

  it.each(CANDIDATE_LOCALES)("%s: has every text in the dictionary and names no level", (locale) => {
    for (const section of ["GRAMMAR", "READING", "LISTENING", "WRITING", "SPEAKING"] as const) {
      const html = placementIntro(section, locale);
      expect(html).not.toContain("teilExam.");
      expect(html).not.toMatch(/\b(?:A1|A2|B1|B2|C1|C2)\b/);
    }
  });

  it("counts parts on the consent tiles too", () => {
    const html = consent(undefined, "en", { mode: "PLACEMENT", sections: PLACEMENT, estimatedMinutes: 108 });
    expect(html.match(/2 parts/g)).toHaveLength(3);
    expect(html).not.toMatch(/\d+ questions/);
    expect(html).toContain("1 task");
  });
});

function consent(teil: CandidateState["teil"] | undefined, locale: CandidateLocale = "en", over: Partial<CandidateState> = {}) {
  const state: CandidateState = {
    step: "CONSENT",
    examName: "",
    orgName: "Campus German",
    mode: teil?.purpose === "VERIFICATION" ? "LEVEL_VERIFICATION" : "COURSE_TEST",
    claimedLevel: teil?.purpose === "VERIFICATION" ? teil.level : null,
    estimatedMinutes: 205,
    expiresAt: "2026-12-20T22:59:00.000Z",
    sections: B2,
    proctoring: PRESETS.OFF,
    maxPlays: 2,
    ...(teil ? { teil } : {}),
    ...over,
  };
  return inLocale(
    locale,
    createElement(IntroConsent, { token: "t".repeat(43), locale, state, consent: { version: 1, body: "Consent text", shown: "en", turkishBody: null }, supportEmail: null, mediaRetentionDays: 30 }),
  );
}

describe("the first screen of a Teil exam", () => {
  it("is named by purpose and level, not as the course test", () => {
    const html = consent({ ...teilB2, sitting: null });
    expect(html).toContain("German B2 final test");
    expect(html).not.toContain("German course test");
    expect(consent({ ...teilB2, sitting: null }, "de")).toContain("Deutsch B2 Abschlusstest");
    const verification = consent({ purpose: "VERIFICATION", level: "B1", sittings: 1, sitting: null }, "en", { sections: B2.slice(0, 3), estimatedMinutes: 132 });
    expect(verification).toContain("German B1 level verification");
  });

  it("shows the minutes of each sitting at B2 and C1, and the longest one as the time to keep free", () => {
    const html = consent({ ...teilB2, sitting: null });
    expect(html).toContain("Sitting 1: 132 min");
    expect(html).toContain("Sitting 2: 73 min");
    expect(html).toContain(escape(candidateT("en")("teilExam.sittingsNote")));
    expect(html).toContain("About 132 minutes without interruption");
    expect(html).toContain("About 205 minutes in total");
  });

  it("counts parts on the module tiles", () => {
    const html = consent({ ...teilB2, sitting: null });
    expect(html).toContain("3 parts");
    expect(html).toContain("1 part");
  });

  it("has no sitting line with one sitting", () => {
    const html = consent({ purpose: "FINAL", level: "B1", sittings: 1, sitting: null });
    expect(html).not.toContain("teil-sitting");
    expect(html).toContain("About 205 minutes without interruption");
  });
});

describe("between the two sittings", () => {
  const brk = (locale: CandidateLocale) =>
    inLocale(locale, createElement(SittingBreak, { sections: ["WRITING", "SPEAKING"], minutes: 73, lastDay: "20 Dec", onContinue: () => undefined }));

  it("says sitting 1 is done, that a break is fine, what sitting 2 holds and its last day, with one button", () => {
    const html = brk("en");
    const t = candidateT("en");
    expect(html).toContain(escape(t("teilExam.breakTitle")));
    expect(html).toContain(escape(t("teilExam.breakPause")));
    expect(html).toContain("Sitting 2 (Writing, Speaking, about 73 min) starts after a new device check and a new photo of you.");
    expect(html).toContain("You can come back with the same link until 20 Dec.");
    const buttons = [...html.matchAll(/<button[^>]*>[\s\S]*?<\/button>/g)];
    expect(buttons).toHaveLength(1);
    expect(buttons[0][0]).toContain(escape(t("teilExam.breakStart")));
    expect(buttons[0][0]).not.toContain('disabled=""');
  });

  it.each(CANDIDATE_LOCALES)("%s: has every text in the dictionary", (locale) => {
    const html = brk(locale);
    expect(html).not.toContain("teilExam.");
    expect(html).toContain(escape(candidateT(locale)("section.WRITING")));
  });
});

describe("the progress strip of a Teil module", () => {
  const entry = (sequence: number, part?: string) => ({ sequence, filled: 0, total: 1, flagged: false, ...(part ? { part } : {}) });

  it("draws a divider where a part begins and names the part on its first cell", () => {
    const html = inLocale("en", createElement(NavStrip, { entries: [entry(1, "L1"), entry(2, "L1"), entry(3, "L2"), entry(4, "L2")], current: 1, disabled: false, onJump: () => {}, onReview: null, compact: true }));
    expect(html.match(/data-role="part-divider"/g)).toHaveLength(1);
    expect(html).toMatch(/aria-label="Lesen 1, Question 1,/);
    // Every part counts from 1 (user 2026-12-15): Lesen 2 opens with Question 1, not 3.
    expect(html).toMatch(/aria-label="Lesen 2, Question 1,/);
    expect(html).not.toMatch(/aria-label="Lesen 2, Question 2,/);
    expect(html).toMatch(/aria-label="Question 2,/);
  });

  it("is unchanged when the entries name no parts", () => {
    const html = inLocale("en", createElement(NavStrip, { entries: [entry(1), entry(2)], current: 1, disabled: false, onJump: () => {}, onReview: null, compact: true }));
    expect(html).not.toContain("part-divider");
    expect(html).not.toContain("Lesen");
  });
});
