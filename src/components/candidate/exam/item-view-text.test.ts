import { describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("@/i18n/candidate-client", () => ({
  useT: () => (key: string, values?: Record<string, unknown>) => (values ? `${key}(${Object.values(values).join(",")})` : key),
}));

// The multiple-choice cloze marks its interface texts with the page language.
vi.mock("next-intl", () => ({ useLocale: () => "en" }));

import { toCandidateItem, type CandidateItem } from "@/lib/exam/safe";
import type { ItemAnswer, ItemSnapshot } from "@/lib/exam/types";
import { CLOZE_SKILL_TAG, WORD_BANK_SKILL_TAG } from "@/lib/exam/types";
import { ItemView, hasAnyAnswer } from "./ItemView";

const render = (item: CandidateItem, answer: ItemAnswer = {}, disabled = false) =>
  renderToStaticMarkup(createElement(ItemView, { item, answer, onChange: () => {}, disabled }));

function snapshot(skillTag: string, prompt: string, content: ItemSnapshot["content"], key: ItemSnapshot["key"]): ItemSnapshot {
  return {
    id: "i1",
    section: "GRAMMAR",
    level: "B1",
    difficulty: 0,
    type: "GAP_FILL",
    skillTag,
    stimulusId: null,
    orderInStimulus: 0,
    prompt,
    content,
    key,
    rubric: null,
    points: 1,
    stimulus: null,
  };
}

/** A cloze text of `n` gaps, each with four words (`words` 3 for a course test's a/b/c gaps); served the way the server serves it. */
function cloze(n: number, words = 4): CandidateItem {
  const ids = Array.from({ length: n }, (_, i) => `g${i + 1}`);
  const text = ids.map((id, i) => `Satz ${i + 1} mit {{${id}}} und mehr Text.`).join(" ");
  return toCandidateItem(
    snapshot(
      CLOZE_SKILL_TAG,
      `Lesen Sie den Text. Wählen Sie für jede Lücke das passende Wort.\n\nMein Tag\n\n${text}`,
      { kind: "GAP", gaps: ids.map((id) => ({ id, choices: [`richtig${id}`, "falsch", "anders", "kurz"].slice(0, words) })) },
      { kind: "GAP", answers: Object.fromEntries(ids.map((id) => [id, [`richtig${id}`]])) },
    ),
    {},
    null,
    1,
    { maxPlays: 0 },
  );
}

function wordBank(title = ""): CandidateItem {
  return toCandidateItem(
    snapshot(
      WORD_BANK_SKILL_TAG,
      `Setzen Sie die passenden Wörter in die Lücken ein.\n\n${title ? `${title}\n\n` : ""}Ich {{g1}} Anna und {{g2}} in Berlin. Am Abend {{g3}} ich nach Hause.`,
      { kind: "GAP", gaps: [{ id: "g1" }, { id: "g2" }, { id: "g3" }] },
      { kind: "GAP", answers: { g1: ["heiße"], g2: ["wohne"], g3: ["gehe"] }, distractors: ["Hund", "blau", "gestern", "Straßenbahnhaltestelle"] },
    ),
    {},
    null,
    1,
    { maxPlays: 0 },
  );
}

describe("the title of a cloze and a word-bank text", () => {
  it("heads the cloze text as a heading, not as its first line", () => {
    const html = render(cloze(3));
    expect(html).toMatch(/<h3 class="mb-3 font-exam-head[^>]*>Mein Tag<\/h3>/);
    expect(html.indexOf("Mein Tag")).toBeLessThan(html.indexOf("Satz 1"));
    // The text paragraph starts with the first sentence.
    expect(html).toMatch(/<p class="whitespace-pre-line[^>]*><span>Satz 1 mit /);
  });

  it("heads the word-bank text as a heading and leaves a bank without a title as it was", () => {
    const html = render(wordBank("Mein Wochenende"));
    expect(html).toMatch(/<h3 class="mb-3 font-exam-head[^>]*>Mein Wochenende<\/h3>/);
    expect(html).toMatch(/<p class="whitespace-pre-line[^>]*><span>Ich /);
    expect(render(wordBank())).not.toMatch(/<h3 class="mb-3 font-exam-head/);
  });
});

describe("cloze item", () => {
  it("is not a C-test: no inputs, no drop-downs, no pool", () => {
    const html = render(cloze(3));
    expect(html).not.toContain("<input");
    expect(html).not.toContain("<select");
    expect(html).not.toContain("ctestPool");
    expect(html).not.toContain("wordPool");
  });

  it("draws the text in German with one numbered button per gap and the instruction apart", () => {
    const html = render(cloze(12));
    expect(html).toContain('lang="de"');
    expect(html).toContain("Wählen Sie für jede Lücke das passende Wort.");
    expect((html.match(/data-cloze-gap=/g) ?? []).length).toBe(12);
    for (const n of [1, 6, 12]) expect(html).toContain(`>${n}</span></button>`);
    expect(html).not.toContain("{{g1}}");
  });

  it("opens the first empty gap with its four options as radio buttons, numbered 1 to 4", () => {
    const html = render(cloze(3));
    expect(html).toContain("gapLabel(1)");
    const panel = html.slice(html.indexOf('role="radiogroup"'));
    expect((panel.match(/role="radio"/g) ?? []).length).toBe(4);
    for (const n of [1, 2, 3, 4]) expect(panel).toContain(`>${n}</span>`);
    expect(panel).toContain("clozeKeys");
    // Nothing is picked yet, the first radio is the only tab stop.
    expect(panel).not.toContain('aria-checked="true"');
    expect(panel.match(/tabindex="0"/g)?.length).toBe(1);
  });

  it("opens the next empty gap once earlier gaps are filled, and shows a filled gap's word", () => {
    const item = cloze(3);
    const html = render(item, { gaps: { g1: "falsch", g2: "anders" } });
    expect(html).toContain("gapLabel(3)");
    // The two filled gaps show the chosen word in the text.
    expect(html).toMatch(/data-cloze-gap="g1"[^>]*>(?:(?!<\/button>).)*<span lang="de">falsch<\/span><\/button>/);
    expect(html).toMatch(/data-cloze-gap="g2"[^>]*>(?:(?!<\/button>).)*<span lang="de">anders<\/span><\/button>/);
    expect(html).toMatch(/data-cloze-gap="g3"[^>]*><span[^>]*>3<\/span><\/button>/);
  });

  it("marks the open gap as pressed and the chosen option as checked when every gap is filled", () => {
    const item = cloze(2);
    const gaps = item.content.kind === "GAP" ? item.content.gaps : [];
    const answer = { gaps: { g1: gaps[0].choices![1], g2: gaps[1].choices![2] } };
    const html = render(item, answer);
    // All filled and nothing clicked: the first gap is open and its pick is checked.
    expect(html).toMatch(/data-cloze-gap="g1"/);
    expect((html.match(/aria-pressed="true"/g) ?? []).length).toBe(1);
    expect((html.match(/aria-checked="true"/g) ?? []).length).toBe(1);
  });

  it("disables gaps and options while inputs are off", () => {
    const html = render(cloze(2), {}, true);
    expect(html).not.toMatch(/<button[^>]*role="radio"(?![^>]*disabled)/);
    expect(html).not.toMatch(/<button(?![^>]*disabled)[^>]*data-cloze-gap/);
  });

  it("counts as answered once any gap has a word", () => {
    const item = cloze(3);
    expect(hasAnyAnswer(item, {})).toBe(false);
    expect(hasAnyAnswer(item, { gaps: { g2: "falsch" } })).toBe(true);
  });

  it("draws the text as one letter card, the open gap's words in a panel under it (2026-12-14 look)", () => {
    const html = render(cloze(12));
    expect(html).toContain('data-role="cloze-letter"');
    expect((html.match(/data-gap-pop=""/g) ?? []).length).toBe(1);
    expect(html).not.toContain("lg:sticky");
    // The open gap is ringed; the empty gaps are yellow.
    expect(html).toMatch(/aria-pressed="true"[^>]*data-cloze-gap="g1"[^>]*bg-ex-empty/);
  });
});

describe("cloze keyboard and announcements", () => {
  it("announces the open gap politely, with its place in the text", () => {
    const html = render(cloze(12), { gaps: { g1: "falsch" } });
    expect(html).toMatch(/<p lang="en" dir="ltr" role="status" class="sr-only">gapOf\(2,12\)<\/p>/);
  });

  it("adds the chosen word to the announcement when a filled gap is open", () => {
    const item = cloze(3);
    const word = item.content.kind === "GAP" ? item.content.gaps[0].choices![1] : "";
    const html = render(item, { gaps: { g1: word, g2: "anders", g3: "kurz" } });
    // Everything is filled and nothing was clicked, so gap 1 is open.
    expect(html).toContain(`gapOf(1,3), clozeChosen(${word})`);
  });

  it("links every gap to the option panel and makes the panel focusable by script", () => {
    const html = render(cloze(2));
    const panelId = html.match(/<div id="([^"]+)" data-gap-pop=""/)?.[1];
    expect(panelId).toBeTruthy();
    expect((html.match(new RegExp(`aria-controls="${panelId}"`, "g")) ?? []).length).toBe(2);
    expect(html).toMatch(/<h3[^>]*tabindex="-1"/);
  });

  it("does not bind arrow keys to a pick: options carry no radioKeys handler, only a Tab stop on one option", () => {
    const html = render(cloze(2));
    const panel = html.slice(html.indexOf('role="radiogroup"'));
    expect((panel.match(/tabindex="0"/g) ?? []).length).toBe(1);
    expect((panel.match(/tabindex="-1"/g) ?? []).length).toBe(3);
  });

  it("keeps a Tab stop when the saved word is not among the options (stale draft)", () => {
    const html = render(cloze(2), { gaps: { g1: "nicht dabei" } });
    const panel = html.slice(html.indexOf('role="radiogroup"'));
    expect((panel.match(/tabindex="0"/g) ?? []).length).toBe(1);
  });

  it("puts German only on the visible word of a gap, not on its Turkish or English label", () => {
    const html = render(cloze(2), { gaps: { g1: "falsch" } });
    expect(html).not.toMatch(/<button[^>]*lang="de"[^>]*data-cloze-gap/);
    expect(html).not.toMatch(/<button[^>]*data-cloze-gap[^>]*lang="de"/);
  });
});

describe("cloze item with three words per gap (a/b/c, course tests)", () => {
  const panelOf = (html: string) => html.slice(html.indexOf('role="radiogroup"'));

  it("opens a gap with three radio buttons numbered 1 to 3 and says the keys go to 3", () => {
    const panel = panelOf(render(cloze(3, 3)));
    expect((panel.match(/role="radio"/g) ?? []).length).toBe(3);
    for (const n of [1, 2, 3]) expect(panel).toContain(`>${n}</span>`);
    expect(panel).not.toContain(">4</span>");
    expect(panel).toContain("clozeKeys(3)");
    expect(panel).not.toContain("clozeKeys(4)");
  });

  it("the four-word gap of the bank still says 1 to 4", () => {
    const panel = panelOf(render(cloze(3)));
    expect((panel.match(/role="radio"/g) ?? []).length).toBe(4);
    expect(panel).toContain("clozeKeys(4)");
  });

  it("keeps one Tab stop on the three words and reaches the others by arrows", () => {
    const panel = panelOf(render(cloze(2, 3)));
    expect((panel.match(/tabindex="0"/g) ?? []).length).toBe(1);
    expect((panel.match(/tabindex="-1"/g) ?? []).length).toBe(2);
  });

  it("checks the picked word, and the text still shows one numbered button per gap", () => {
    const item = cloze(2, 3);
    const gaps = item.content.kind === "GAP" ? item.content.gaps : [];
    const html = render(item, { gaps: { g1: gaps[0].choices![2], g2: gaps[1].choices![0] } });
    expect((html.match(/aria-checked="true"/g) ?? []).length).toBe(1);
    expect((html.match(/data-cloze-gap=/g) ?? []).length).toBe(2);
    expect(html).toContain("gapOf(1,2)");
  });

  it("keeps the option panel's group labelled by the gap heading, as with four words", () => {
    const html = render(cloze(2, 3));
    const labelledBy = html.match(/role="radiogroup" aria-labelledby="([^"]+)"/)?.[1];
    expect(labelledBy).toBeTruthy();
    expect(html).toContain(`id="${labelledBy}"`);
  });
});

describe("word-bank item", () => {
  const panelOf = (html: string) => html.slice(html.indexOf('data-role="word-pool"'));
  const words = (html: string) => [...panelOf(html).matchAll(/<button[^>]*><span lang="de">([^<]+)<\/span>/g)].map((m) => m[1]);

  it("draws numbered slots without stems and opens the first empty one with every word in a panel under it (no tray, nothing to drag)", () => {
    const html = render(wordBank());
    expect((html.match(/data-gap-slot=/g) ?? []).length).toBe(3);
    expect(html).not.toContain("ctestPool");
    expect(html).not.toContain("<input");
    expect(html).not.toContain("<select");
    expect(html).not.toContain("cursor-grab");
    expect(html).toContain("gapLabel(1)");
    expect(html).toMatch(/aria-expanded="true"[^>]*data-gap-slot="g1"/);
    expect(words(html).sort()).toEqual(["Hund", "Straßenbahnhaltestelle", "blau", "gehe", "gestern", "heiße", "wohne"]);
  });

  it("keeps the text next to a slot as it is: no word stem is cut off the text before a gap", () => {
    const html = render(wordBank());
    expect(html).toContain("<span>Ich </span>");
    expect(html).toContain("<span> Anna und </span>");
  });

  it("sizes every slot for the longest pool word, so the width says nothing about the answer", () => {
    const html = render(wordBank());
    const widths = [...html.matchAll(/data-gap-slot="g\d"[^>]*style="min-width:([^"]+)"/g)].map((m) => m[1]);
    expect(widths).toEqual(["25ch", "25ch", "25ch"]);
  });

  it("keeps the stored instruction, not the C-test one", () => {
    const html = render(wordBank());
    expect(html).toContain("Setzen Sie die passenden Wörter in die Lücken ein.");
    expect(html).not.toContain("Wortteile");
  });

  it("shows a placed word in its blue slot and, in the next gap's panel, as dashed with the gap that holds it", () => {
    const html = render(wordBank(), { gaps: { g1: "heiße" } });
    expect(html).toMatch(/data-gap-slot="g1"[^>]*bg-ex-done[^>]*>(?:(?!<\/button>).)*<span lang="de">heiße<\/span><\/button>/);
    // Gap 2 is open now; heiße is still in the list, marked as used in gap 1.
    expect(html).toContain("gapLabel(2)");
    expect(words(html)).toContain("heiße");
    expect(panelOf(html)).toMatch(/border-dashed[^>]*><span lang="de">heiße<\/span><span[^>]*>insertUsedIn\(1\)<\/span>/);
  });

  it("a word that fits two gaps is two identical words; each placed copy says its gap", () => {
    const twice = toCandidateItem(
      snapshot(
        WORD_BANK_SKILL_TAG,
        "Setzen Sie die passenden Wörter in die Lücken ein.\n\nIch gehe {{g1}} Hause und du gehst {{g2}} Hause. Dann essen wir {{g3}}.",
        { kind: "GAP", gaps: [{ id: "g1" }, { id: "g2" }, { id: "g3" }] },
        { kind: "GAP", answers: { g1: ["nach"], g2: ["nach"], g3: ["Brot"] }, distractors: ["Hund", "blau", "gestern"] },
      ),
      {},
      null,
      1,
      { maxPlays: 0 },
    );
    expect(words(render(twice)).filter((w) => w === "nach")).toHaveLength(2);
    const both = render(twice, { gaps: { g1: "nach", g2: "nach" } });
    expect(panelOf(both).match(/insertUsedIn\(\d\)/g)?.sort()).toEqual(["insertUsedIn(1)", "insertUsedIn(2)"]);
  });

  it("serves the pool without telling which word fits which gap", () => {
    const json = JSON.stringify(wordBank());
    expect(json).not.toContain("answers");
    expect(json).not.toContain("distractors");
  });
});

describe("German answer groups in the cloze and the word bank (left to right on an Arabic page)", () => {
  const tagOf = (html: string, marker: string) => html.match(new RegExp(`<[a-z]+[^>]*${marker}[^>]*>`))?.[0] ?? "";

  it("the multiple-choice cloze grid and its option list are German; the interface texts inside carry their own language and direction", () => {
    const html = render(cloze(3));
    expect(html).toMatch(/<div lang="de" class="[^"]*" data-role="cloze-letter"/);
    expect(tagOf(html, 'role="radiogroup"')).toContain('lang="de"');
    expect(tagOf(html, 'role="status"')).toMatch(/lang="en" dir="ltr"/);
    expect(html).toMatch(/<h3 lang="en" dir="ltr"/);
  });

  it("the word-bank words sit in a German group whose heading is the interface's", () => {
    const html = render(wordBank());
    expect(html).toMatch(/role="group" aria-labelledby="[^"]+" lang="de"[^>]*data-role="word-pool"/);
    expect(html).toMatch(/<h3 lang="en" dir="ltr"[^>]*>gapLabel\(1\)<\/h3>/);
  });
});
