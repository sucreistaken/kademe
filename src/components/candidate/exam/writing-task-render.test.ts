import { describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { CandidateLocale } from "@/i18n/locale";

const current = vi.hoisted(() => ({ locale: "en" as CandidateLocale }));

// The real dictionaries, in the locale the test sets, so every candidate language is rendered as the screen does.
vi.mock("@/i18n/candidate-client", async () => {
  const { createTranslator } = await import("next-intl");
  const { candidateMessages } = await import("@/i18n/candidate");
  return {
    useT: (namespace: string) => (key: string, values?: Record<string, unknown>) =>
      createTranslator({ locale: current.locale, messages: candidateMessages[current.locale], namespace: namespace as never })(key as never, values as never),
  };
});
vi.mock("next-intl", async (orig) => ({ ...(await orig<typeof import("next-intl")>()), useLocale: () => current.locale }));

import { candidateMessages } from "@/i18n/candidate";
import { CANDIDATE_LOCALES } from "@/i18n/locale";
import type { CandidateItem } from "@/lib/exam/safe";
import { WritingTask } from "./WritingTask";

/** The task of the user's screenshot (telc B1 Schreiben, 2026-12-11): the scene in the part, an advert as the source. */
const zimmer: CandidateItem = {
  sequence: 1,
  section: "WRITING",
  type: "WRITING_PROMPT",
  prompt:
    "Schreiben Sie an den Wohnungsservice.\nSchreiben Sie in Ihrem Brief etwas zu den folgenden vier Punkten:\n\n– Zeitraum, für den Sie ein Zimmer suchen (Wann? Wie lange?)\n– Preise und Kosten?\n– Bad? Küche? Waschmaschine?\n– Fragen Sie nach weiteren Details (z. B. Einrichtung, Garage, Balkon … )\n\nÜberlegen Sie sich dabei eine passende Reihenfolge der Punkte.\nVergessen Sie Datum und Anrede nicht und schreiben Sie auch eine passende Einleitung und einen passenden Schluss.",
  content: { kind: "WRITING" },
  stimulus: { kind: "READING", title: "Anzeige: Wohnungsservice Zürich", text: "Wohnungsservice Zürich\nSuchen Sie ein Zuhause auf Zeit?\nWir vermitteln seit zwei Jahrzehnten befristet Privatwohnungen." },
  answer: null,
  part: { id: "p1", label: "Schreiben 1", title: "Schreiben 1", instruction: "Sie suchen für einen Monat ein Zimmer in Zürich. Ihr Schweizer Freund hat Ihnen folgende Anzeige geschickt." },
} as CandidateItem;

const render = (props: { item?: CandidateItem; fill?: boolean; text?: string }) =>
  renderToStaticMarkup(
    createElement(WritingTask, {
      item: props.item ?? zimmer,
      answer: { text: props.text ?? "" },
      onChange: () => {},
      fill: props.fill,
      heading: createElement("h2", null, "HEADING"),
      textSize: 19,
    }),
  );

const plain = (html: string) => html.replace(/<!-- -->/g, "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");
const at = (html: string, s: string) => {
  const i = html.indexOf(s);
  expect(i, s).toBeGreaterThan(-1);
  return i;
};

describe("the writing task page on a computer (two fixed panes)", () => {
  current.locale = "en";
  const html = render({ fill: true });
  const material = html.slice(at(html, 'data-role="material-scroll"'), at(html, 'data-role="task-pane"'));
  const task = html.slice(at(html, 'data-role="task-pane"'));

  it("puts the scene and the advert in the start pane, scrolling on its own, and nothing else", () => {
    expect(html).toContain('data-role="writing-page"');
    expect(html).toMatch(/data-role="writing-page" class="[^"]*flex-col" style="height:calc\(100dvh - 57px - var\(--step-footer-space, 112px\) \+ 24px\)"/);
    expect(material).toContain("Sie suchen für einen Monat ein Zimmer in Zürich.");
    expect(material).toContain("Anzeige: Wohnungsservice Zürich");
    expect(material).toContain("overflow-y-auto");
    expect(material).not.toContain("<textarea");
    expect(material).not.toContain("Preise und Kosten?");
    // The text size of the top bar's A A A reaches the advert.
    expect(html).toContain("--text-passage:19px");
    // The scene is said once: not again in a part header over the task.
    expect(html.split("Sie suchen für einen Monat").length).toBe(2);
  });

  it("puts the task, the four points as boxes to tick, the notes and the box in the end pane, in that order", () => {
    const order = ["Your task", "Schreiben Sie an den Wohnungsservice.", "Cover these 4 points", "Preise und Kosten?", "Vergessen Sie Datum und Anrede nicht", "<textarea"].map((s) => at(task, s));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(task.match(/<input type="checkbox"/g)).toHaveLength(4);
    expect(task).toContain("0/4");
    // The box takes the room left in the pane and is never resized by hand there.
    expect(task).toMatch(/<textarea[^>]*class="[^"]*min-h-0 flex-1 resize-none"/);
    expect(task).not.toMatch(/<textarea[^>]*rows=/);
    // On a short window the box docks at the pane's foot at its smallest height and the points scroll above it.
    expect(task).toMatch(/<div class="sticky bottom-0 [^"]*min-h-\[13\.5rem\] flex-1[^"]*" data-role="answer-dock">[^]*<textarea/);
    // The part's name and the heading stay put over both panes.
    expect(html.indexOf("Schreiben 1")).toBeLessThan(html.indexOf('data-role="material-scroll"'));
    expect(html.indexOf("HEADING")).toBeLessThan(html.indexOf('data-role="material-scroll"'));
  });

  it("folds the assessment criteria into one line and keeps the count beside the box", () => {
    expect(material).toMatch(/<details[^>]*data-role="assessment">/);
    expect(html).not.toMatch(/<details[^>]*open/);
    expect(plain(task)).toContain("0 words");
  });
});

describe("the writing task in one column (a group page, the tutorial)", () => {
  it("reads scene, task, points, notes, text, box", () => {
    current.locale = "en";
    const html = render({});
    expect(html).not.toContain('data-role="writing-page"');
    const order = ["Sie suchen für einen Monat", "Schreiben Sie an den Wohnungsservice.", "Cover these 4 points", "Vergessen Sie Datum", "Anzeige: Wohnungsservice Zürich", "<textarea", "How it is assessed"].map((s) => at(html, s));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(html).toMatch(/<textarea[^>]*rows="12"/);
    // The back button finds the task and comes back to the box.
    expect(html).toContain('data-back-anchor="task"');
    expect(html).toContain('id="task-1-answer" data-back-for="task"');
  });

  it("keeps a task with nothing to read beside it in one column on the exam page too", () => {
    const html = render({ fill: true, item: { ...zimmer, part: undefined, stimulus: null, prompt: "Schreiben Sie Ihrem Freund eine Nachricht." } });
    expect(html).not.toContain('data-role="writing-page"');
    expect(html).toContain("max-w-[760px]");
  });
});

describe("the writing task in every candidate language", () => {
  it.each(CANDIDATE_LOCALES)("%s: says the checklist and the panes with no raw key or placeholder", (locale) => {
    current.locale = locale;
    const html = render({ fill: true, text: "Sehr geehrte Damen und Herren" });
    const text = plain(html);
    expect(text).not.toMatch(/[{}]|undefined|NaN|teilWriting|checklistTitle/);
    expect(text).toContain("4");
    expect(html).toContain(`lang="${locale}" dir="${locale === "ar" ? "rtl" : "ltr"}"`);
    // The German content keeps its language and direction in an Arabic interface.
    expect(html).toMatch(/<span lang="de" class="[^"]*">Preise und Kosten\?<\/span>/);
    current.locale = "en";
  });

  it("has the new strings in all five files, without the long dash", () => {
    for (const locale of CANDIDATE_LOCALES) {
      const w = candidateMessages[locale].teilWriting;
      for (const v of Object.values(w)) {
        expect(v.trim(), locale).not.toBe("");
        expect(v, locale).not.toContain("\u2014");
      }
    }
  });
});
