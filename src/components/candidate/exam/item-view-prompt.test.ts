import { describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("@/i18n/candidate-client", () => ({
  useT: () => (key: string, values?: Record<string, unknown>) => (values ? `${key}(${Object.values(values).join(",")})` : key),
}));

// The task card marks its interface label with the page language.
const uiLocale = vi.hoisted(() => ({ value: "en" }));
vi.mock("next-intl", () => ({ useLocale: () => uiLocale.value }));

import type { CandidateItem } from "@/lib/exam/safe";
import { ItemView } from "./ItemView";
import { TaskExpectations } from "./TaskExpectations";
import { TaskPromptCard } from "./TaskPromptCard";

const render = (item: CandidateItem) => renderToStaticMarkup(createElement(ItemView, { item, answer: {}, onChange: () => {} }));

const base = { sequence: 1, stimulus: null, answer: null } as const;

const choice: CandidateItem = {
  ...base,
  section: "READING",
  type: "SINGLE_CHOICE",
  prompt: "Wann fährt der Zug ab?",
  content: { kind: "CHOICE", multiple: false, options: [{ id: "oa", text: "um acht" }] },
};

const gap: CandidateItem = {
  ...base,
  section: "GRAMMAR",
  type: "GAP_FILL",
  prompt: "Ergänzen Sie das fehlende Wort.\n\nGestern habe ich mit dem {{g1}} gesprochen.",
  content: { kind: "GAP", gaps: [{ id: "g1", choices: null }] },
};

/** The speaking screen needs a camera, so its prompt and expectations are drawn on their own, as SpeakingItem does. */
const speakingHtml = () =>
  renderToStaticMarkup(
    createElement("div", null, [
      createElement(TaskPromptCard, {
        key: "p",
        text: "Sie sind im Büro. Ihr Kollege Herr Braun hat einen Kuli.\n\nBitten Sie Herrn Braun um den Kuli. Sagen Sie auch danke.",
      }),
      createElement(TaskExpectations, { key: "e", section: "SPEAKING", thinkSeconds: 30, answerSeconds: 60 }),
    ]),
  );

const writing: CandidateItem = {
  ...base,
  section: "WRITING",
  type: "WRITING_PROMPT",
  prompt: "Ihr Chef ist krank.\n\nSchreiben Sie ihm eine Nachricht. Gehen Sie auf diese Punkte ein:\n- Wünsche\n- Frage",
  content: { kind: "WRITING", minWords: 40, maxWords: 80 },
};

describe("question typography", () => {
  it("sets a plain question stem in the heading face at 18px semibold ink with no instruction block", () => {
    const html = render(choice);
    expect(html).toContain('class="whitespace-pre-line font-exam-head text-[18px] font-semibold leading-[1.4] text-ex-ink">Wann fährt der Zug ab?</p>');
    expect(html).not.toContain("border-l-[3px]");
  });

  it("sets options at 16px ink instead of ink-2", () => {
    const html = render(choice);
    expect(html).toContain("text-[16px]");
    expect(html).toContain("bg-white text-ex-ink");
    expect(html).not.toContain("text-ink-2");
  });

  it("sets the question of a matching prompt as a stem between ruled instructions", () => {
    const html = render({
      ...base,
      section: "READING",
      type: "MATCHING",
      prompt: "Lesen Sie die Situationen. Welche Anzeige passt? Jede Anzeige passt höchstens einmal.",
      content: { kind: "MATCHING", left: [{ id: "l1", text: "Sie suchen einen Kurs." }], right: [{ id: "oaaaaa", text: "Anzeige A" }] },
    });
    expect(html).toMatch(/border-s-\[3px\] border-brand[^>]*>Lesen Sie die Situationen\.<\/p>/);
    expect(html).toContain('class="whitespace-pre-line font-exam-head text-[18px] font-semibold leading-[1.4] text-ex-ink">Welche Anzeige passt?</p>');
    expect(html).toMatch(/border-s-\[3px\] border-brand[^>]*>Jede Anzeige passt höchstens einmal\.<\/p>/);
  });

  it("draws a gap instruction as a ruled block above the sentence", () => {
    const html = render(gap);
    expect(html).toMatch(/border-s-\[3px\] border-brand[^>]*>Ergänzen Sie das fehlende Wort\.<\/p>/);
    expect(html).toContain("font-semibold");
    expect(html.indexOf("Ergänzen Sie")).toBeLessThan(html.indexOf("Gestern habe ich"));
    expect(html).not.toContain("{{g1}}");
  });
});

describe("what writing and speaking expect", () => {
  it("splits the situation from the task lines and says how the task is assessed", () => {
    const html = speakingHtml();
    // The scene stands in a white card of its own (exam look 2026-12-14).
    expect(html).toMatch(/class="[^"]*bg-white[^"]*" data-role="situation"/);
    expect(html).toMatch(/data-role="situation"><div class="[^"]*"><p>Sie sind im Büro\.<\/p><p>Ihr Kollege Herr Braun hat einen Kuli\.<\/p>/);
    expect(html).toContain("taskHeading");
    // The task lines are one block of semibold lines, not a bulleted list.
    expect(html).toMatch(/data-role="task"><p>Bitten Sie Herrn Braun um den Kuli\.<\/p><p>Sagen Sie auch danke\.<\/p>/);
    expect(html).toContain("assessTitle");
    for (const k of ["assessTask", "assessCoherent", "assessRange", "assessAccuracy", "assessFluency", "assessPronunciation"]) {
      expect(html).toContain(k);
    }
    expect(html).toContain("expectTimes(30,60)");
    expect(html).not.toContain("assessOrganised");
  });

  // The writing screen (WritingTask, user 2026-12-11): the task, the points as a checklist, the box with its count.
  it("puts the writing points in a checklist under the task line and the word target beside the box", () => {
    const html = render(writing);
    const task = html.indexOf("Schreiben Sie ihm eine Nachricht.");
    const list = html.indexOf('data-role="checklist"');
    // The lead-in that only announces the points is said by the checklist's own heading instead (user 2026-12-14).
    expect(html).not.toContain("Gehen Sie auf diese Punkte ein:");
    expect(task).toBeGreaterThan(-1);
    expect(list).toBeGreaterThan(task);
    expect(html.indexOf("<textarea")).toBeGreaterThan(list);
    expect(html).toContain("checklistTitle(2)");
    // One box to tick per point, the point itself German.
    expect(html.match(/<input type="checkbox"/g)).toHaveLength(2);
    expect(html).toMatch(/<span lang="de" class="[^"]*">Wünsche<\/span>[^]*<span lang="de" class="[^"]*">Frage<\/span>/);
    // The list is said once: not also as the bulleted points of the task card.
    expect(html).not.toContain('data-role="items"');
    // The count and the target sit right under the box.
    expect(html).toMatch(/data-role="word-count">words\(0\)<span[^>]*> · wordsRange\(40,80\)<\/span><\/span>/);
    // What it is assessed on: folded, the writing criteria only.
    expect(html).toMatch(/<details[^>]*data-role="assessment"><summary[^>]*>[^]*assessTitle<\/summary>/);
    for (const k of ["assessTask", "assessOrganised", "assessRange", "assessAccuracy"]) expect(html).toContain(k);
    expect(html).not.toContain("assessFluency");
    expect(html).not.toContain("assessPronunciation");
  });

  it("labels the writing field with the task and describes it with the checklist and the word count", () => {
    const html = render(writing);
    const labelledBy = html.match(/<textarea[^>]*aria-labelledby="([^"]+)"/)?.[1];
    const describedBy = html.match(/<textarea[^>]*aria-describedby="([^"]+)"/)?.[1].split(" ") ?? [];
    expect(html.slice(html.indexOf(`id="${labelledBy}"`))).toMatch(/^id="[^"]+" lang="de"[^>]*data-role="your-task">[^]*?Schreiben Sie ihm eine Nachricht\./);
    expect(describedBy).toHaveLength(2);
    expect(html).toMatch(new RegExp(`<section id="${describedBy[0]}"[^>]*data-role="checklist"`));
    expect(html).toMatch(new RegExp(`id="${describedBy[1]}"[^>]*data-role="word-count">[^]*?wordsRange\\(40,80\\)`));
  });

  it("gives the task label the interface language and direction inside the German task", () => {
    expect(render(writing)).toMatch(/<div lang="en" dir="ltr" class="[^"]*">taskHeading<\/div>/);
    uiLocale.value = "ar";
    try {
      const html = render(writing);
      expect(html).toMatch(/<div lang="ar" dir="rtl" class="[^"]*">taskHeading<\/div>/);
      expect(html).toMatch(/<h3 [^>]*lang="ar" dir="rtl" class="[^"]*">checklistTitle\(2\)<\/h3>/);
      // The task itself stays German.
      expect(html).toMatch(/<div id="[^"]+" lang="de" class="[^"]*" data-role="your-task">/);
    } finally {
      uiLocale.value = "en";
    }
  });

  const withPoints = (prompt: string): CandidateItem => ({
    ...writing,
    prompt,
    content: { kind: "WRITING", minWords: 40, maxWords: 80, studentPoints: ["Begrüßung", "einen Grund nennen"] },
  });
  // One task sentence and no list: the points add what the prompt does not spell out.
  const openTask = withPoints("Ihr Chef ist krank.\n\nSchreiben Sie ihm eine Nachricht.");

  it("makes the student points the checklist when the prompt lists nothing, after the task and before the box", () => {
    const html = render(openTask);
    const task = html.indexOf("Schreiben Sie ihm eine Nachricht.");
    const points = html.indexOf("checklistTitle(2)");
    expect(task).toBeGreaterThan(-1);
    expect(points).toBeGreaterThan(task);
    expect(html.indexOf("Begrüßung")).toBeGreaterThan(points);
    expect(html.indexOf("<textarea")).toBeGreaterThan(html.indexOf("einen Grund nennen"));
    expect(html.indexOf("assessTitle")).toBeGreaterThan(html.indexOf("<textarea"));
    expect(html).not.toMatch(/\b[ABC][12]\b/);
    expect(html.toLowerCase()).not.toMatch(/level|score|contentpoints|register/);
  });

  it("takes the prompt's own list over the student points, and shows none when the prompt asks in sentences", () => {
    const listed = render(withPoints(writing.prompt));
    expect(listed).toContain("Wünsche");
    expect(listed).not.toContain("Begrüßung");
    // Two task sentences and no list: nothing to tick.
    const sentences = render(withPoints("Ihr Chef ist krank.\n\nSchreiben Sie ihm eine Nachricht. Fragen Sie, wann er zurückkommt."));
    expect(sentences).not.toContain("checklistTitle");
    expect(sentences.match(/<textarea[^>]*aria-describedby="([^"]+)"/)?.[1].split(" ")).toHaveLength(1);
    // A list of questions under the task line is the checklist.
    const questions = render(withPoints("Schreiben Sie Nina.\n\n- Wo arbeiten Sie?\n- Wann arbeiten Sie?"));
    expect(questions).toContain("checklistTitle(2)");
    expect(questions).toContain("Wann arbeiten Sie?");
    expect(questions).not.toContain("Begrüßung");
  });

  it("shows no checklist when there is nothing to tick", () => {
    expect(render({ ...writing, prompt: "Ihr Chef ist krank.\n\nSchreiben Sie ihm eine Nachricht." })).not.toContain("checklistTitle");
    expect(speakingHtml()).not.toContain("coverPoints");
  });

  it("names no level, score or grading guidance", () => {
    for (const html of [speakingHtml(), render(writing)]) {
      expect(html).not.toMatch(/\b[ABC][12]\b/);
      expect(html.toLowerCase()).not.toMatch(/level|score|points|contentpoints|register/);
    }
  });
});
