import { createElement, type ComponentProps, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { CandidateIntl } from "@/components/candidate/Intl";
import { mulberry32 } from "@/lib/exam/adaptive";
import { makePresentation, toCandidateItem, type CandidateItem } from "@/lib/exam/safe";
import type { ItemAnswer, ItemContent, ItemKey, ItemSnapshot } from "@/lib/exam/types";
import { ListeningNowContext, ListeningQuestion } from "./ListeningQuestion";
import { MatchUiProvider } from "./match-ui";

/*
 * One question of a Teil listening page (ListeningQuestion), drawn with the German dictionary as on the exam's question
 * screens: the choice of pictures, the yellow and blue boxes of every kind, and the red "now playing" look (owner
 * 2026-12-15). Every text is invented.
 */

function item(sequence: number, content: ItemContent, prompt: string): CandidateItem {
  const snap: ItemSnapshot = {
    id: `i${sequence}`,
    section: "LISTENING",
    level: "A1",
    difficulty: 0,
    type: content.kind === "TFNG" ? "TRUE_FALSE_NG" : content.kind === "SHORT_TEXT" ? "SHORT_TEXT" : content.kind === "MATCHING" ? "MATCHING" : "SINGLE_CHOICE",
    skillTag: "x",
    stimulusId: null,
    orderInStimulus: 0,
    prompt,
    content,
    key: (content.kind === "TFNG"
      ? { kind: "TFNG", answers: { s1: "R", s2: "F" } }
      : content.kind === "SHORT_TEXT"
        ? { kind: "SHORT_TEXT", accepted: ["Montag"] }
        : content.kind === "MATCHING"
          ? { kind: "MATCHING", pairs: { p1: "a", p2: "b" } }
          : { kind: "CHOICE", correct: ["a"] }) as ItemKey,
    rubric: null,
    points: 1,
    stimulus: null,
  };
  return toCandidateItem(snap, makePresentation(snap, mulberry32(3)), null, sequence, { maxPlays: 2 });
}

const draw = (it: CandidateItem, answer: ItemAnswer, now?: { playing: number[]; chipAt: number | null }, done = false) => {
  const question = createElement(ListeningQuestion, {
    item: it,
    number: it.sequence,
    label: `Frage ${it.sequence}`,
    labelId: `item-${it.sequence}-label`,
    answer,
    onChange: () => undefined,
    done,
    flagged: false,
    fallback: createElement("div", { "data-role": "own-view" }, createElement("input", { className: "bg-ex-empty" })),
  });
  const inner: ReactNode = now ? createElement(ListeningNowContext.Provider, { value: { playing: new Set(now.playing), chipAt: now.chipAt } }, question) : question;
  return renderToStaticMarkup(
    createElement(CandidateIntl, { locale: "de", timeZone: "UTC" } as ComponentProps<typeof CandidateIntl>, createElement(MatchUiProvider, null, inner)),
  );
};

const count = (html: string, needle: string) => html.split(needle).length - 1;

const pic = (id: string, text: string, w: number, h: number) => ({ id, text, image: { storageKey: `k/${id}`, w, h, alt: `Ein Bild ${id}` } });
const covers = item(
  2,
  {
    kind: "CHOICE",
    options: [pic("a", "Kapitel eins.", 200, 300), pic("b", "die Seiten 5 bis 9.", 200, 260), pic("c", "Bild C", 200, 320)],
  },
  "Was muss sie lesen?",
);

describe("a choice of pictures on a Teil listening page (owner 2026-12-15: the labels stood at different heights)", () => {
  it("draws the pictures side by side in one box, every picture in a well of one shape, its letter and words under it", () => {
    const h = draw(covers, {});
    expect(h).toContain('data-listen-row="pictures"');
    // The question's box: yellow while open, the stem on top.
    expect(h).toMatch(/<div class="[^"]*bg-ex-empty[^"]*" data-listen-row="pictures" data-state="empty"/);
    expect(h).toContain("2.</span> Was muss sie lesen?");
    // Three white cards, three across; every well has the same shape (square: the covers are portrait).
    expect(count(h, 'role="radio"')).toBe(3);
    expect(h).toMatch(/class="[^"]*grid-cols-2 sm:grid-cols-3[^"]*" data-role="picture-options"/);
    const wells = [...h.matchAll(/style="aspect-ratio:([^"]+)" data-role="picture-well"/g)].map((m) => m[1]);
    expect(wells).toEqual(["1 / 1", "1 / 1", "1 / 1"]);
    // Each label under its well: the letter, then the option's own words; "Bild C" only repeats the letter.
    const labels = [...h.matchAll(/data-role="picture-letter">([A-C])<\/span>(.*?)<\/span><\/button>/g)].map((m) => m[1]);
    expect(labels).toEqual(["A", "B", "C"]);
    expect(h).toContain("Kapitel eins.");
    expect(h).toContain("die Seiten 5 bis 9.");
    expect(h).not.toContain(">Bild C<");
    expect(h).toContain('aria-label="C: Ein Bild c"');
    expect(h).not.toContain("data-picked");
  });

  it("shows the pick with a 2px ink edge and its letter as an ink disc, the picture uncovered, and turns the box blue", () => {
    const b = covers.content.kind === "CHOICE" ? covers.content.options[1].id : "";
    const h = draw(covers, { choiceIds: [b] }, undefined, true);
    expect(h).toMatch(/<div class="[^"]*bg-ex-done[^"]*" data-listen-row="pictures" data-state="done"/);
    expect(count(h, "data-picked=")).toBe(1);
    const button = h
      .split("<button")
      .slice(1)
      .find((b) => b.includes('data-picked=""'))!
      .split("</button>")[0];
    expect(button).toContain('aria-checked="true"');
    expect(button).toMatch(/class="[^"]*border-ex-ink shadow-\[0_0_0_1px_var\(--color-ex-ink\)\]/);
    expect(button).toMatch(/class="[^"]*border-ex-ink bg-ex-ink text-white[^"]*" data-role="picture-letter">B</);
    expect(button).toContain("lucide-check");
    // The picture is not washed over: no ink fill on the card or its well.
    expect(button.split('data-role="picture-well"')[0]).not.toContain("bg-ex-ink");
  });
});

describe("every listening question's box is yellow while open and blue once answered", () => {
  it("draws short answers and other kinds in a box with its own view, the writing field white in it", () => {
    const short = item(5, { kind: "SHORT_TEXT", maxChars: 60 }, "Wann beginnt der Kurs?");
    const open = draw(short, {});
    expect(open).toMatch(/<div class="[^"]*bg-ex-empty[^"]*" data-listen-row="other" data-state="empty" data-question-box=""/);
    expect(open).toContain("[&amp;_input]:bg-white");
    expect(open).toContain('data-role="own-view"');
    const answered = draw(short, { text: "Am Montag" }, undefined, true);
    expect(answered).toMatch(/<div class="[^"]*bg-ex-done[^"]*" data-listen-row="other" data-state="done"/);
  });

  it("puts people to statements in one box, yellow until every person has a statement", () => {
    const content: ItemContent = {
      kind: "MATCHING",
      left: [
        { id: "p1", text: "Person 1" },
        { id: "p2", text: "Person 2" },
      ],
      right: ["a", "b", "c", "d", "e"].map((l, i) => ({ id: l, text: `${l}: Ich fahre jeden Morgen mit dem Rad ${i + 1} Kilometer.` })),
    };
    const h = draw(item(7, content, "Welche Aussage passt?"), {});
    expect(h).toContain('data-listen-row="speakers"');
    expect(h).toMatch(/<div class="[^"]*bg-ex-empty[^"]*" data-state="empty" data-question-box=""/);
    // The slots stick at the top in the box's own colour.
    expect(h).toMatch(/class="sticky top-0 [^"]*bg-inherit[^"]*" data-role="speaker-head"/);
  });
});

describe("now playing in red (owner 2026-12-15: 'burası sanki ses geliyormuş gibi ... kırmızı gibi')", () => {
  const tf = item(
    3,
    {
      kind: "TFNG",
      twoWay: true,
      statements: [
        { id: "s1", text: "Der Zug kommt später." },
        { id: "s2", text: "Man soll am Gleis warten." },
      ],
    },
    "Richtig oder falsch?",
  );

  it("frames every box of the question heard in red, keeps its yellow fill, and puts one 'Läuft' chip on the first", () => {
    const h = draw(tf, {}, { playing: [3, 4], chipAt: 3 });
    expect(count(h, 'data-playing=""')).toBe(2);
    for (const row of h.split("data-statement=").slice(1)) expect(row).toMatch(/^"s\d" data-state="empty" data-question-box="" data-playing=""/);
    const rows = [...h.matchAll(/<div class="([^"]*)" data-statement=/g)].map((m) => m[1]);
    expect(rows).toHaveLength(2);
    for (const cls of rows) {
      expect(cls).toContain("border-red shadow-[0_0_0_1px_var(--color-red)]");
      expect(cls).toContain("bg-ex-empty");
      expect(cls).not.toContain("border-ex-empty-line");
    }
    // One chip, on the first row's top end, with the sound mark: German on the question screen.
    expect(count(h, 'data-role="now-playing"')).toBe(1);
    expect(h.split('data-statement="s2"')[0]).toContain('data-role="now-playing"');
    expect(h).toMatch(/class="[^"]*absolute end-3 top-0[^"]*bg-red-lip[^"]*text-white[^"]*" data-role="now-playing"><svg[^>]*lucide-audio-lines[^>]*>.*?<\/svg>Läuft<\/span>/);
  });

  it("frames the other questions of the text heard without a second chip, and nothing that is not heard", () => {
    const other = draw(tf, { tfng: { s1: "R" } }, { playing: [2, 3], chipAt: 2 });
    expect(count(other, 'data-playing=""')).toBe(2);
    expect(other).not.toContain('data-role="now-playing"');
    // The answered row stays blue inside the red edge.
    expect(other).toMatch(/<div class="[^"]*bg-ex-done[^"]*border-red[^"]*" data-statement="s1"|<div class="[^"]*border-red[^"]*bg-ex-done[^"]*" data-statement="s1"/);
    const quiet = draw(tf, {}, { playing: [9], chipAt: 9 });
    expect(quiet).not.toContain("border-red");
    expect(quiet).not.toContain("data-playing=");
    expect(quiet).not.toContain('data-role="now-playing"');
    // Outside a listening page (no provider): no red.
    expect(draw(tf, {})).not.toContain("border-red");
  });

  it("frames a choice of pictures as one box with its chip", () => {
    const h = draw(covers, {}, { playing: [2], chipAt: 2 });
    expect(h).toMatch(/<div class="[^"]*border-red[^"]*" data-listen-row="pictures" data-state="empty" data-question-box="" data-playing="">/);
    expect(count(h, 'data-role="now-playing"')).toBe(1);
  });
});
