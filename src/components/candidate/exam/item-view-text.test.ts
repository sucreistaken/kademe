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
  /** The answer sheet's row of one gap. */
  const rowOf = (html: string, gapId: string) => html.match(new RegExp(`<li[^>]*data-cloze-row="${gapId}"[\\s\\S]*?</li>`))?.[0] ?? "";
  const sheetOf = (html: string) => html.slice(html.indexOf('data-role="cloze-sheet"'));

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

  it("lists every gap on the answer sheet as a row with all its words in view, no floating panel (user 2026-12-14)", () => {
    const html = render(cloze(12));
    expect(html).toContain('data-role="cloze-letter"');
    expect(html).toContain('data-role="cloze-sheet"');
    expect(html).not.toContain("data-gap-pop");
    expect((html.match(/data-cloze-row=/g) ?? []).length).toBe(12);
    expect((html.match(/role="radiogroup"/g) ?? []).length).toBe(12);
    expect((html.match(/role="radio"/g) ?? []).length).toBe(48);
    // One short line on top names what to do; the keyboard hint is a small line at the foot of the sheet.
    const sheet = sheetOf(html);
    expect(sheet.indexOf("clozeSheetCue")).toBeLessThan(sheet.indexOf("data-cloze-row"));
    expect(sheet.indexOf("clozeKeys(4)")).toBeGreaterThan(sheet.lastIndexOf("data-cloze-row"));
    // The old cue about clicking a gap first is gone.
    expect(html).not.toContain("gapCue");
  });

  it("labels each row's radio group by its gap and keeps the words' order 1 to 4", () => {
    const html = render(cloze(3));
    for (const id of ["g1", "g2", "g3"]) {
      const row = rowOf(html, id);
      const labelledBy = row.match(/role="radiogroup" aria-labelledby="([^"]+)"/)?.[1];
      expect(labelledBy).toBeTruthy();
      expect(row).toContain(`id="${labelledBy}"`);
      expect(row).toContain(`gapLabel(${id.slice(1)})`);
    }
    const words = [...rowOf(html, "g1").matchAll(/data-demo-option="([^"]+)"/g)].map((m) => m[1]);
    expect(words).toEqual(["richtigg1", "falsch", "anders", "kurz"]);
  });

  it("makes the first empty gap current: its row ringed, its pill in the text ringed, its key numbers shown", () => {
    const html = render(cloze(3), { gaps: { g1: "falsch" } });
    expect(rowOf(html, "g2")).toMatch(/aria-current="step"[^>]*shadow-\[0_0_0_2px_var\(--color-ex-ink\)\]/);
    expect(rowOf(html, "g1")).not.toContain("aria-current");
    expect(html).toMatch(/aria-current="true"[^>]*data-cloze-gap="g2"/);
    expect((html.match(/aria-current="true"/g) ?? []).length).toBe(1);
    // The key numbers are shown on the current row and kept in place, invisible, on the others.
    expect(rowOf(html, "g2")).not.toContain("invisible");
    expect(rowOf(html, "g1")).toContain("invisible");
  });

  it("shows the state on the small things only: an empty row's number yellow, an answered one blue, the picked word blue with a check", () => {
    const html = render(cloze(3), { gaps: { g1: "falsch", g2: "anders" } });
    expect(rowOf(html, "g1")).toMatch(/data-state="DONE"/);
    expect(rowOf(html, "g1")).toMatch(/bg-ex-done[^>]*data-state="DONE"/);
    expect(rowOf(html, "g3")).toMatch(/bg-ex-empty[^>]*data-state="EMPTY"/);
    // The picked word: checked and ink (one pick look, user 2026-12-15); the others white.
    expect(rowOf(html, "g1")).toMatch(/aria-checked="true"[^>]*data-demo-option="falsch"[^>]*bg-ex-ink/);
    expect(rowOf(html, "g1")).toMatch(/aria-checked="false"[^>]*data-demo-option="anders"[^>]*bg-white/);
    // The filled gaps show their word in the text; the empty one its number.
    expect(html).toMatch(/data-cloze-gap="g1"[^>]*>(?:(?!<\/button>).)*<span lang="de">falsch<\/span><\/button>/);
    expect(html).toMatch(/data-cloze-gap="g2"[^>]*>(?:(?!<\/button>).)*<span lang="de">anders<\/span><\/button>/);
    expect(html).toMatch(/data-cloze-gap="g3"[^>]*><span[^>]*>3<\/span><\/button>/);
    // Containers stay white: the sheet and the letter carry no state colour.
    expect(html).toMatch(/<section[^>]*bg-white[^>]*data-role="cloze-sheet"/);
  });

  it("links every gap in the text to its row on the sheet", () => {
    const html = render(cloze(2));
    for (const id of ["g1", "g2"]) {
      const controls = html.match(new RegExp(`aria-controls="([^"]+)" data-cloze-gap="${id}"`))?.[1];
      expect(controls).toBeTruthy();
      expect(html).toContain(`id="${controls}" data-cloze-row="${id}"`);
    }
  });

  it("checks the chosen word of every filled row", () => {
    const item = cloze(2);
    const gaps = item.content.kind === "GAP" ? item.content.gaps : [];
    const html = render(item, { gaps: { g1: gaps[0].choices![1], g2: gaps[1].choices![2] } });
    expect((html.match(/aria-checked="true"/g) ?? []).length).toBe(2);
    // All filled and nothing clicked: the first gap is current.
    expect(rowOf(html, "g1")).toContain('aria-current="step"');
  });

  it("disables gaps and words while inputs are off", () => {
    const html = render(cloze(2), {}, true);
    expect(html).not.toMatch(/<button[^>]*role="radio"(?![^>]*disabled)/);
    expect(html).not.toMatch(/<button(?![^>]*disabled)[^>]*data-cloze-gap/);
  });

  it("counts as answered once any gap has a word", () => {
    const item = cloze(3);
    expect(hasAnyAnswer(item, {})).toBe(false);
    expect(hasAnyAnswer(item, { gaps: { g2: "falsch" } })).toBe(true);
  });
});

describe("cloze keyboard and announcements", () => {
  const rowOf = (html: string, gapId: string) => html.match(new RegExp(`<li[^>]*data-cloze-row="${gapId}"[\\s\\S]*?</li>`))?.[0] ?? "";

  it("announces the current gap politely, with its place in the text", () => {
    const html = render(cloze(12), { gaps: { g1: "falsch" } });
    expect(html).toMatch(/<p role="status" class="sr-only">gapOf\(2,12\)<\/p>/);
  });

  it("adds the chosen word to the announcement when the current gap is filled", () => {
    const item = cloze(3);
    const word = item.content.kind === "GAP" ? item.content.gaps[0].choices![1] : "";
    const html = render(item, { gaps: { g1: word, g2: "anders", g3: "kurz" } });
    // Everything is filled and nothing was clicked, so gap 1 is current.
    expect(html).toContain(`gapOf(1,3), clozeChosen(${word})`);
  });

  it("gives every row one Tab stop; arrows reach the other words", () => {
    const html = render(cloze(2));
    for (const id of ["g1", "g2"]) {
      expect((rowOf(html, id).match(/tabindex="0"/g) ?? []).length).toBe(1);
      expect((rowOf(html, id).match(/tabindex="-1"/g) ?? []).length).toBe(3);
    }
  });

  it("keeps a Tab stop when the saved word is not among the options (stale draft)", () => {
    const html = render(cloze(2), { gaps: { g1: "nicht dabei" } });
    expect((rowOf(html, "g1").match(/tabindex="0"/g) ?? []).length).toBe(1);
  });

  it("puts German only on the visible word of a gap, not on its Turkish or English label", () => {
    const html = render(cloze(2), { gaps: { g1: "falsch" } });
    expect(html).not.toMatch(/<button[^>]*lang="de"[^>]*data-cloze-gap/);
    expect(html).not.toMatch(/<button[^>]*data-cloze-gap[^>]*lang="de"/);
  });
});

describe("cloze item with three words per gap (a/b/c, course tests)", () => {
  const rowOf = (html: string, gapId: string) => html.match(new RegExp(`<li[^>]*data-cloze-row="${gapId}"[\\s\\S]*?</li>`))?.[0] ?? "";

  it("draws each row with three radio buttons numbered 1 to 3 and says the keys go to 3", () => {
    const html = render(cloze(3, 3));
    const row = rowOf(html, "g1");
    expect((row.match(/role="radio"/g) ?? []).length).toBe(3);
    for (const n of [1, 2, 3]) expect(row).toContain(`>${n}</span>`);
    expect(row).not.toContain(">4</span>");
    expect(html).toContain("clozeKeys(3)");
    expect(html).not.toContain("clozeKeys(4)");
  });

  it("the four-word gap of the bank still says 1 to 4", () => {
    const html = render(cloze(3));
    expect((rowOf(html, "g1").match(/role="radio"/g) ?? []).length).toBe(4);
    expect(html).toContain("clozeKeys(4)");
  });

  it("keeps one Tab stop on the three words and reaches the others by arrows", () => {
    const row = rowOf(render(cloze(2, 3)), "g1");
    expect((row.match(/tabindex="0"/g) ?? []).length).toBe(1);
    expect((row.match(/tabindex="-1"/g) ?? []).length).toBe(2);
  });

  it("checks the picked word, and the text still shows one numbered button per gap", () => {
    const item = cloze(2, 3);
    const gaps = item.content.kind === "GAP" ? item.content.gaps : [];
    const html = render(item, { gaps: { g1: gaps[0].choices![2] } });
    expect((html.match(/aria-checked="true"/g) ?? []).length).toBe(1);
    expect((html.match(/data-cloze-gap=/g) ?? []).length).toBe(2);
    expect(html).toContain("gapOf(2,2)");
  });
});

describe("word-bank item", () => {
  const panelOf = (html: string) => html.slice(html.indexOf('data-role="word-pool"'));
  const words = (html: string) => [...panelOf(html).matchAll(/<button[^>]*>(?:<span class="[^"]*">[a-z]<span aria-hidden="true">\)<\/span><\/span>)?<span lang="de">([^<]+)<\/span>/g)].map((m) => m[1]);
  /** A box word's button, found by its word. */
  const wordButton = (html: string, word: string) => panelOf(html).match(new RegExp(`<button[^>]*>(?:(?!</button>).)*<span lang="de">${word}</span>(?:(?!</button>).)*</button>`))?.[0] ?? "";

  it("draws numbered slots without stems and the box with every word always in view, no floating panel (user 2026-12-14)", () => {
    const html = render(wordBank());
    expect((html.match(/data-gap-slot=/g) ?? []).length).toBe(3);
    expect(html).not.toContain("ctestPool");
    expect(html).not.toContain("<input");
    expect(html).not.toContain("<select");
    expect(html).not.toContain("cursor-grab");
    expect(html).not.toContain("data-gap-pop");
    expect(html).not.toContain("aria-expanded");
    expect(html).toContain('data-role="word-box"');
    expect(words(html).sort()).toEqual(["Hund", "Straßenbahnhaltestelle", "blau", "gehe", "gestern", "heiße", "wohne"]);
  });

  it("makes the first empty gap current (ink ring) and names what to do in one line above the words", () => {
    const html = render(wordBank(), { gaps: { g1: "heiße" } });
    expect(html).toMatch(/aria-current="true"[^>]*data-gap-slot="g2"/);
    expect(html).not.toMatch(/aria-current="true"[^>]*data-gap-slot="g1"/);
    expect(html).toContain("gapOf(2,3)");
    const box = html.slice(html.indexOf('data-role="word-box"'));
    expect(box.indexOf("gapCue")).toBeLessThan(box.indexOf('data-role="word-pool"'));
  });

  it("says 'each word once' only when the instruction does not already say it", () => {
    expect(render(wordBank())).toContain("bankOnce");
    const said = toCandidateItem(
      snapshot(
        WORD_BANK_SKILL_TAG,
        "Setzen Sie die passenden Wörter ein. Jedes Wort passt nur in eine Lücke, einige Wörter bleiben übrig.\n\nIch {{g1}} Anna.",
        { kind: "GAP", gaps: [{ id: "g1" }] },
        { kind: "GAP", answers: { g1: ["heiße"] }, distractors: ["Hund", "blau"] },
      ),
      {},
      null,
      1,
      { maxPlays: 0 },
    );
    expect(render(said)).not.toContain("bankOnce");
  });

  it("shows the box words without letters even when the instruction names the box by letters (Kasten a-o)", () => {
    const lettered = toCandidateItem(
      snapshot(
        WORD_BANK_SKILL_TAG,
        "Entscheiden Sie, welches Wort aus dem Kasten (a-o) in die Lücken passt.\n\nIch {{g1}} Anna und {{g2}} in Berlin.",
        { kind: "GAP", gaps: [{ id: "g1" }, { id: "g2" }] },
        { kind: "GAP", answers: { g1: ["heiße"], g2: ["wohne"] }, distractors: ["Hund"] },
      ),
      {},
      null,
      1,
      { maxPlays: 0 },
    );
    const html = render(lettered);
    // The student clicks the word itself; a letter would only add noise (user ruling 2026-12-14).
    expect(panelOf(html)).not.toContain('<span aria-hidden="true">)</span>');
    expect(panelOf(render(wordBank()))).not.toContain('<span aria-hidden="true">)</span>');
  });

  it("is a group of buttons: a used word says its gap, the current gap's own word is pressed", () => {
    const html = render(wordBank(), { gaps: { g1: "heiße", g3: "gehe" } });
    // Gap 2 is current; heiße and gehe are used, white and quieter, each with a small blue tag of its gap's number.
    const heisse = wordButton(html, "heiße");
    expect(heisse).toContain('aria-pressed="false"');
    expect(heisse).toContain("text-ex-soft");
    expect(heisse).toMatch(/bg-ex-done[^>]*><span aria-hidden="true">1<\/span><span class="sr-only">insertUsedIn\(1\)<\/span>/);
    expect(wordButton(html, "gehe")).toContain("insertUsedIn(3)");
    // A free word: white, ink text, no tag.
    const hund = wordButton(html, "Hund");
    expect(hund).toContain("bg-white text-ex-ink");
    expect(hund).not.toContain("insertUsedIn");
    // With gap 1 current (nothing empty before it), its own word is pressed and blue.
    const own = render(wordBank(), { gaps: { g1: "heiße", g2: "wohne", g3: "gehe" } });
    expect(wordButton(own, "heiße")).toContain('aria-pressed="true"');
    expect(wordButton(own, "heiße")).toContain("bg-ex-done");
  });

  it("shows a bank printed in capitals in normal spelling and keeps the stored word", () => {
    const caps = toCandidateItem(
      snapshot(
        WORD_BANK_SKILL_TAG,
        "Setzen Sie die passenden Wörter in die Lücken ein.\n\n{{g1}} bin ich da. Das ist {{g2}} Erfolg.",
        { kind: "GAP", gaps: [{ id: "g1" }, { id: "g2" }] },
        { kind: "GAP", answers: { g1: ["AUSSERDEM"], g2: ["GROSS"] }, distractors: ["ERFOLG", "LEBEN"] },
      ),
      {},
      null,
      1,
      { maxPlays: 0 },
    );
    const html = render(caps, { gaps: { g1: "AUSSERDEM" } });
    expect(html).toContain("<span lang=\"de\">Außerdem</span>");
    expect(html).toContain("<span lang=\"de\">groß</span>");
    expect(html).toContain("<span lang=\"de\">Erfolg</span>");
    expect(html).not.toContain(">GROSS<");
    expect(html).not.toContain(">AUSSERDEM<");
    // A bank that is not in capitals is shown as written.
    expect(render(wordBank())).toContain("<span lang=\"de\">Straßenbahnhaltestelle</span>");
  });

  it("lays a bank with a reading text out as text, box and letter; one without as letter and box", () => {
    const plain = render(wordBank());
    expect(plain).toContain('data-layout="letter-box"');
    expect(plain).not.toContain('data-role="bank-text-scroll"');
    const withText = renderToStaticMarkup(
      createElement(ItemView, { item: wordBank(), answer: {}, onChange: () => {}, textPane: createElement("p", null, "ANZEIGE") }),
    );
    expect(withText).toContain('data-layout="text-letter-box"');
    expect(withText).toMatch(/data-role="bank-text-scroll"[^>]*><p>ANZEIGE<\/p>/);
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

  it("shows a placed word in its blue slot and, in the box, still there with the gap that holds it", () => {
    const html = render(wordBank(), { gaps: { g1: "heiße" } });
    expect(html).toMatch(/data-gap-slot="g1"[^>]*bg-ex-done[^>]*>(?:(?!<\/button>).)*<span lang="de">heiße<\/span><\/button>/);
    expect(words(html)).toContain("heiße");
    expect(wordButton(html, "heiße")).toContain("insertUsedIn(1)");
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
    // The answer sheet (its cue, its announcements, its key hint) says the interface's language and direction.
    expect(tagOf(html, 'data-role="cloze-sheet"')).toMatch(/lang="en" dir="ltr"/);
  });

  it("the word-bank words sit in a German group inside a box that says the interface's language and direction", () => {
    const html = render(wordBank());
    expect(html).toMatch(/role="group" aria-label="wordPool" lang="de"[^>]*data-role="word-pool"/);
    expect(tagOf(html, 'data-role="word-box"')).toMatch(/lang="en" dir="ltr"/);
  });
});
