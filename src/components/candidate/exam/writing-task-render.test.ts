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

/** The A1 task of the user's screenshot (2026-12-14): the length rule is the part's instruction, "Sagen Sie:" leads in. */
const einladung: CandidateItem = {
  sequence: 1,
  section: "WRITING",
  type: "WRITING_PROMPT",
  prompt: "Schreiben Sie an Ihre Freunde eine Einladung zu einer Party.\nSagen Sie:\n– Warum Sie eine Party machen.\n– Wann Sie Ihre Party machen.\n– Die Freunde sollen Essen und Getränke mitbringen.",
  content: { kind: "WRITING", aboutWords: 30 },
  stimulus: null,
  answer: null,
  part: { id: "p1", label: "Teil 1", title: "Teil 1", instruction: "Schreiben Sie zu jedem Punkt ein bis zwei Sätze (circa 30 Wörter)." },
} as CandidateItem;

const render = (props: { item?: CandidateItem; fill?: boolean; text?: string; strip?: boolean }) =>
  renderToStaticMarkup(
    createElement(WritingTask, {
      item: props.item ?? zimmer,
      answer: { text: props.text ?? "" },
      onChange: () => {},
      fill: props.fill,
      heading: createElement("h2", null, "HEADING"),
      textSize: 19,
      strip: props.strip,
    }),
  );

const plain = (html: string) => html.replace(/<!-- -->/g, "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");
const at = (html: string, s: string) => {
  const i = html.indexOf(s);
  expect(i, s).toBeGreaterThan(-1);
  return i;
};
const inOrder = (html: string, parts: string[]) => {
  const order = parts.map((s) => at(html, s));
  expect(order).toEqual([...order].sort((a, b) => a - b));
};

describe("the writing task page on a computer (two fixed panes)", () => {
  current.locale = "en";
  const html = render({ fill: true });
  const material = html.slice(at(html, 'data-role="material-scroll"'), at(html, 'data-role="task-pane"'));
  const task = html.slice(at(html, 'data-role="task-pane"'));

  it("reads like a card: the task sentence, the scene, the advert as a letter, the four points to tick, the rules, the assessment", () => {
    expect(html).toContain('data-role="writing-page"');
    expect(html).toMatch(/data-role="writing-page" class="[^"]*flex-col" style="height:calc\(100dvh - 49px - var\(--step-footer-space, 112px\) \+ 24px\)"/);
    expect(material).toContain("overflow-y-auto");
    expect(material).not.toContain("<textarea");
    inOrder(material, [
      'data-role="task-card"',
      "Your task",
      "Schreiben Sie an den Wohnungsservice.",
      "Sie suchen für einen Monat ein Zimmer in Zürich.",
      'data-role="task-source"',
      "Anzeige: Wohnungsservice Zürich",
      "Write about these 4 points:",
      "Preise und Kosten?",
      "Vergessen Sie Datum und Anrede nicht",
      "Tick a point once you have written about it.",
      "How it is assessed",
    ]);
    // The task sentence is the card's headline; the scene stands in the same card under it.
    const card = material.slice(at(material, 'data-role="task-card"'), at(material, 'data-role="task-source"'));
    expect(card).toMatch(/data-role="task"><p>Schreiben Sie an den Wohnungsservice\.<\/p><\/div>/);
    expect(card).toContain("Sie suchen für einen Monat ein Zimmer in Zürich.");
    // The lead-in that only announces the points is said once, by the heading over them.
    expect(html).not.toContain("Schreiben Sie in Ihrem Brief etwas zu den folgenden vier Punkten:");
    expect(material.match(/<input type="checkbox"/g)).toHaveLength(4);
    expect(material).toContain("0/4");
    // The text size of the top bar's A A A reaches the advert.
    expect(html).toContain("--text-passage:calc(19px * var(--exam-scale, 1))");
    // The scene is said once.
    expect(html.split("Sie suchen für einen Monat").length).toBe(2);
  });

  it("numbers the points and puts the box to tick at the end of each row", () => {
    const rows = material.match(/<label[^>]*data-role="point">[^]*?<\/label>/g) ?? [];
    expect(rows).toHaveLength(4);
    rows.forEach((row, i) => {
      expect(row).toMatch(new RegExp(`^<label[^>]*><span aria-hidden="true" class="[^"]*">${i + 1}</span><span lang="de"`));
      expect(row).toMatch(/<input type="checkbox"[^>]*><span aria-hidden="true" class="[^"]*" data-role="tick"><\/span><\/label>$/);
    });
  });

  it("puts only the box in the end pane, filling its height, with the keys and the count under it", () => {
    expect(task).not.toContain("Write about these");
    expect(task).not.toContain("Your task");
    // The box takes the room left in the pane and is never resized by hand there.
    expect(task).toMatch(/<textarea[^>]*class="[^"]*min-h-0 flex-1 resize-none"/);
    expect(task).not.toMatch(/<textarea[^>]*rows=/);
    expect(task).toMatch(/<textarea[^>]*placeholder="Write your answer in German here\."/);
    expect(task).toMatch(/data-role="answer-dock">[^]*<textarea[^]*data-demo="writing-tools"/);
    // The part's name and the heading stay put over both panes.
    expect(html.indexOf("Schreiben 1")).toBeLessThan(html.indexOf('data-role="material-scroll"'));
    expect(html.indexOf("HEADING")).toBeLessThan(html.indexOf('data-role="material-scroll"'));
    // On a wide screen the two columns stay at most 1600px wide, centred.
    expect(html).toMatch(/class="mx-auto grid [^"]*max-w-\[1600px\]/);
  });

  it("folds the assessment criteria into one line and keeps the count under the box", () => {
    expect(material).toMatch(/<details[^>]*data-role="assessment">/);
    expect(html).not.toMatch(/<details[^>]*open/);
    expect(plain(task)).toContain("0 words");
  });
});

describe("the A1 invitation of the user's screenshot", () => {
  current.locale = "en";
  const html = render({ item: einladung, fill: true, strip: false });
  const material = html.slice(at(html, 'data-role="material-scroll"'), at(html, 'data-role="task-pane"'));

  it("opens with the task sentence, then the three numbered points, then the length rule with the tick note", () => {
    inOrder(material, ["Your task", "Schreiben Sie an Ihre Freunde eine Einladung zu einer Party.", "Write about these 3 points:", "Warum Sie eine Party machen.", "Die Freunde sollen Essen und Getränke mitbringen.", 'data-role="rules"', "Schreiben Sie zu jedem Punkt ein bis zwei Sätze (circa 30 Wörter).", "Tick a point once you have written about it."]);
    // No dangling "Sagen Sie:", no loose rule over the task, no empty scene or source slot.
    expect(html).not.toContain("Sagen Sie:");
    expect(html.split("ein bis zwei Sätze").length).toBe(2);
    expect(material).not.toContain('data-role="scene"');
    expect(material).not.toContain('data-role="task-source"');
    expect(material).not.toContain('data-role="task-images"');
    // The rule is German, the note the interface language.
    expect(material).toMatch(/data-role="rules"><span lang="de">Schreiben Sie zu jedem Punkt[^<]*<\/span> <span lang="en" dir="ltr">Tick a point/);
  });

  it("stands beside its box though it has nothing to read, and draws no part strip when the part has this one question", () => {
    expect(html).toContain('data-role="writing-page"');
    expect(html).not.toContain('data-role="part-header"');
    expect(html).not.toContain(">Teil 1<");
    // The heading is still there (ExamRunner makes it a screen-reader one).
    expect(html).toContain("HEADING");
  });
});

describe("the writing task in one column (a group page, the tutorial)", () => {
  it("reads task card, letter, points, rules, box", () => {
    current.locale = "en";
    const html = render({});
    expect(html).not.toContain('data-role="writing-page"');
    inOrder(html, ["Schreiben Sie an den Wohnungsservice.", "Sie suchen für einen Monat", "Anzeige: Wohnungsservice Zürich", "Write about these 4 points:", "Vergessen Sie Datum", "<textarea", "How it is assessed"]);
    expect(html).toMatch(/<textarea[^>]*rows="12"/);
    // The back button finds the task and comes back to the box.
    expect(html).toContain('data-back-anchor="task"');
    expect(html).toContain('id="task-1-answer" data-back-for="task"');
  });
});

/** Fit in Deutsch 1 (user 2026-12-14, "is this understandable?"): a du-form task over the email it refers to. */
const liam: CandidateItem = {
  sequence: 1,
  section: "WRITING",
  type: "WRITING_PROMPT",
  prompt:
    "Du hast diese E-Mail bekommen. Antworte darauf bitte mit mindestens 30 Wörtern.\n\nHallo!\nMein Name ist Liam und ich bin 14 Jahre alt. Ich besuche die 8. Klasse. Liest du auch gern?\nSchreib mir bald!\nliamanderson@example.com",
  content: { kind: "WRITING", minWords: 30 },
  stimulus: null,
  answer: null,
  part: { id: "p1", label: "Schreiben", title: "Schreiben", instruction: "Du hast diese E-Mail bekommen. Antworte darauf bitte mit mindestens 30 Wörtern." },
} as CandidateItem;

describe("a du-form task with the email in its prompt", () => {
  it("heads the card with the task and draws the email as a letter under it, from its address, in its own lines", () => {
    current.locale = "en";
    const html = render({ item: liam, fill: true });
    const card = html.slice(at(html, 'data-role="task-card"'), at(html, 'data-role="task-source"'));
    expect(card).toContain("Du hast diese E-Mail bekommen.");
    expect(card).toContain("Antworte darauf bitte mit mindestens 30 Wörtern.");
    expect(card).not.toContain("Hallo!");
    inOrder(html, ['data-role="task-card"', "Text for this task", 'data-role="sender">liamanderson@example.com', 'data-role="letter"', "<p>Hallo!</p>", "die 8. Klasse. Liest du auch gern?</p>", "<p>Schreib mir bald!</p>", "<textarea"]);
    // The address is the sender line only, not a line of the letter too.
    expect(html.split("liamanderson@example.com").length).toBe(2);
  });
});

describe("the writing task in every candidate language", () => {
  it.each(CANDIDATE_LOCALES)("%s: says the checklist and the panes with no raw key or placeholder", (locale) => {
    current.locale = locale;
    const html = render({ fill: true, text: "Sehr geehrte Damen und Herren" });
    const text = plain(html);
    expect(text).not.toMatch(/[{}]|undefined|NaN|teilWriting|checklistTitle/);
    expect(text).toContain("4");
    expect(text).not.toContain(":}");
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
