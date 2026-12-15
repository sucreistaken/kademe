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
import type { ItemContent, ItemKey, ItemSnapshot, Section, StimulusSnapshot } from "@/lib/exam/types";
import { PRESETS } from "@/lib/proctor/policy";
import { ExamRunner } from "./ExamRunner";
import { ItemCardRow, MatchCardRow } from "./ItemCards";
import { ListeningSpeakers } from "./ListeningSpeakers";
import { MatchUiProvider } from "./match-ui";
import { READING_SPLIT } from "./SplitRow";

/*
 * One page per Teil part (owner 2026-12-07), rendered with the real dictionaries through the exam screen itself, an
 * English interface: a question screen's own words are German whatever the interface language (user 2026-12-15). Every
 * text is invented.
 */

const TF: ItemContent = { kind: "TFNG", twoWay: true, statements: [{ id: "s1", text: "Die Aussage stimmt." }] };
const MC: ItemContent = { kind: "CHOICE", options: [{ id: "a", text: "eins" }, { id: "b", text: "zwei" }, { id: "c", text: "drei" }] };

const tag = (setId: string, part: string, instruction: string): TeilItemTag => ({
  setId,
  setKey: `k/${setId}`,
  source: "SCHOOL",
  level: "B1",
  part,
  format: "TF",
  title: "",
  instruction,
  order: 0,
});

const stimulus = (id: string, section: "READING" | "LISTENING", title: string, body: string): StimulusSnapshot => ({
  id,
  section,
  level: "B1",
  title,
  body,
  audioKey: section === "LISTENING" ? `audio/${id}.mp3` : null,
  audioDurationMs: 30_000,
});

function item(sequence: number, section: Section, o: { content: ItemContent; prompt: string; stimulus: StimulusSnapshot | null; teil?: TeilItemTag }): CandidateItem {
  const snap: ItemSnapshot = {
    id: `i${sequence}`,
    section,
    level: "B1",
    difficulty: 0,
    type: o.content.kind === "TFNG" ? "TRUE_FALSE_NG" : o.content.kind === "MATCHING" ? "MATCHING" : "SINGLE_CHOICE",
    skillTag: "x",
    stimulusId: o.stimulus?.id ?? null,
    orderInStimulus: 0,
    prompt: o.prompt,
    content: o.content,
    key: (o.content.kind === "TFNG"
      ? { kind: "TFNG", answers: { s1: "R" } }
      : o.content.kind === "MATCHING"
        ? { kind: "MATCHING", pairs: { l1: "a", l2: "b" } }
        : { kind: "CHOICE", correct: ["a"] }) as ItemKey,
    rubric: null,
    points: 1,
    stimulus: o.stimulus,
    ...(o.teil ? { teil: o.teil } : {}),
  };
  return toCandidateItem(snap, makePresentation(snap, mulberry32(3)), null, sequence, { maxPlays: 2 });
}

function state(section: Section, items: CandidateItem[], anchor: number, group: CandidateItem[] | null, blocks: CandidateState["current"] extends infer C ? (C extends { blocks?: infer B } ? B : never) : never): CandidateState {
  return {
    step: "ITEM",
    examName: "Teil",
    orgName: "Schule",
    mode: "LEVEL_VERIFICATION",
    claimedLevel: "B1",
    estimatedMinutes: 60,
    expiresAt: "2026-12-31T00:00:00.000Z",
    sections: [{ section, position: 1, minutes: 30, itemsLabel: "3", navigable: true, textOnly: false, textKinds: [], done: false }],
    proctoring: { ...PRESETS.OFF },
    maxPlays: 2,
    current: {
      section,
      position: 1,
      total: 1,
      serverNow: "2026-12-07T10:00:00.000Z",
      deadlineAt: null,
      remainingMs: null,
      answered: 0,
      itemTotal: items.length,
      item: items.find((i) => i.sequence === anchor)!,
      group,
      blocks,
      listening: null,
      nav: { entries: navEntries(items.map((i) => ({ sequence: i.sequence, content: i.content, answer: null, flagged: false, part: "L3" }))), review: false },
    },
  };
}

const render = (s: CandidateState) =>
  renderToStaticMarkup(createElement(CandidateIntl, { locale: "en", timeZone: "UTC" } as ComponentProps<typeof CandidateIntl>, createElement(ExamRunner, { token: "tok", initial: s })));

const count = (html: string, needle: string) => html.split(needle).length - 1;

describe("a Teil reading part of two sets on one page", () => {
  // B1 Lesen 3: a true/false set over two short texts, then a choice set over one text.
  const tfInstr = "Lesen Sie die Texte. Richtig oder falsch?";
  const mcInstr = "Lesen Sie den Text. Wählen Sie a, b oder c.";
  const items = [
    item(1, "READING", { content: TF, prompt: "Richtig oder falsch?", stimulus: stimulus("t1", "READING", "Am Bahnhof", "Rauchen ist verboten."), teil: tag("S1", "L3", tfInstr) }),
    item(2, "READING", { content: TF, prompt: "Richtig oder falsch?", stimulus: stimulus("t2", "READING", "An der Post", "Geöffnet bis 18 Uhr."), teil: tag("S1", "L3", tfInstr) }),
    item(3, "READING", { content: MC, prompt: "Was macht Anna?", stimulus: stimulus("t3", "READING", "Annas Tag", "Anna arbeitet viel."), teil: tag("S2", "L3", mcInstr) }),
    item(4, "READING", { content: MC, prompt: "Wann beginnt sie?", stimulus: stimulus("t3", "READING", "Annas Tag", "Anna arbeitet viel."), teil: tag("S2", "L3", mcInstr) }),
  ];
  const html = render(
    state("READING", items, 3, items, [
      { sequences: [1], listening: null },
      { sequences: [2], listening: null },
      { sequences: [3, 4], listening: null },
    ]),
  );

  it("is one fixed page: the text pane scrolls, the questions page, nothing else scrolls", () => {
    // Approved 2026-12-11 (replaces the 2026-12-10 one-scroll page): the page fills the window under the bars.
    expect(count(html, 'data-role="reading-part"')).toBe(1);
    expect(html).toMatch(/data-role="reading-part"[^>]*style="height:calc\(100dvh - 49px - var\(--step-footer-space, 112px\) \+ 24px\)"/);
    // The text scrolls; the question list is paged and scrolls only when one question is taller than the pane, with a
    // "more below" hint then (user rule 2026-12-11).
    expect(count(html, "overflow-y-auto")).toBe(2);
    expect(html).toMatch(/data-role="text-scroll" class="reading-scroll absolute inset-0 overflow-y-auto/);
    expect(html).toContain(`class="reading-scroll absolute inset-0 overflow-y-auto" data-role="question-list"`);
    expect(html).toContain('data-role="list-scroll-hint"');
    // Text on the start side, questions on the end side, about half each (2026-12-14 prototype), the bars' width.
    expect(html).toContain("grid-cols-[minmax(0,55fr)_minmax(0,45fr)]");
    // The page has no content max-width: it fills the window between 24px gutters (32px from 1600px).
    expect(html).not.toContain("max-w-[1280px]");
    expect(html).toContain("gap-x-6 px-4 sm:px-6 min-[1600px]:px-8");
    expect(html).not.toContain('data-role="split-row"');
    expect(html).not.toContain(READING_SPLIT);
    // There is more of the text: said plainly at its foot (it fades once the end is in view).
    expect(html).toContain("Der Text geht unten weiter");
  });

  it("shows one text and only its questions: the text the question asked for, no text tabs (the top bar's item cards reach the others)", () => {
    // Question 3 asked for: text C (Annas Tag) and its questions 3 and 4.
    expect(count(html, 'data-role="reading-text"')).toBe(1);
    expect(count(html, "Anna arbeitet viel.")).toBe(1);
    expect(html).not.toContain("Rauchen ist verboten.");
    expect(html).not.toContain("Geöffnet bis 18 Uhr.");
    // No tabs of its own since the 2026-12-14 shell: the item card row in the top bar reaches every question.
    expect(count(html, "data-text-tab=")).toBe(0);
    // The text names itself at the top of its card.
    expect(html).toContain('<p class="font-exam-head text-[19px] font-semibold text-ex-ink">Text C</p>');
    // Every question is in the page once; only the shown text's are on screen, the others hidden and inert.
    for (const n of [1, 2, 3, 4]) expect(count(html, `id="item-${n}"`)).toBe(1);
    const card = (n: number) => html.match(new RegExp(`<div data-page-question="${n}"[^>]*>`))?.[0] ?? "";
    expect(card(3)).not.toContain("inert");
    expect(card(4)).not.toContain("inert");
    expect(card(1)).toContain("inert");
    expect(card(1)).toContain("invisible absolute");
    expect(card(2)).toContain('aria-hidden="true"');
    // The pane says which questions are on screen, of which, and about which text, to a screen reader only (lead review
    // 2026-12-14: the card row and the chips show it, the questions get the room).
    const title = html.split('data-role="question-page-title"')[1]?.split("</p>")[0] ?? "";
    expect(title).toContain("Fragen 3-4 von 1-4, zu Text C");
    expect(html).toMatch(/<p aria-live="polite" class="sr-only" data-role="question-page-title">/);
    // No visible question header rows: the number is a small line (the part has several questions), Mark is in the card row.
    expect(html).toContain(">Frage 3</h2>");
    expect(count(html, 'id="flag-item"')).toBe(1);
  });

  it("draws an open choice question as a light yellow card whose small pill says 'Leer' (Empty; user 2026-12-15)", () => {
    const card = html.match(/<div data-page-question="3"[^>]*>/)?.[0] ?? "";
    expect(card).toContain("bg-ex-empty");
    expect(card).not.toContain("bg-white");
    const head = html.split('id="item-3"')[1]?.split("</h2>")[1]?.split("</div>")[0] ?? "";
    expect(head).toMatch(/class="[^"]*bg-ex-empty[^"]*" data-role="question-state">Leer<\/span>/);
  });

  it("says the part and the shown set's instruction once per width: in the card row on wide screens, over the panes on narrow ones", () => {
    expect(count(html, 'data-role="part-header"')).toBe(1);
    const line = html.split('data-role="part-header"')[1].split("</div></div>")[0];
    // One line (owner 2026-12-15): the task only, the whole wording in its tooltip and behind its "?".
    expect(line).toMatch(/<p title="Lesen Sie den Text\. Wählen Sie a, b oder c\."[^>]*data-role="set-instruction">Wählen Sie a, b oder c\.<\/p>/);
    expect(line).toMatch(/aria-label="Hilfe zu dieser Aufgabe"[^>]*data-role="part-help"[^>]*>\?<\/button>/);
    // User 2026-12-15: beside the cards (wide), so the page's own line is hidden there.
    expect(html).toMatch(/<div class="lg:hidden"><div lang="de" class="[^"]*" data-role="part-header">/);
    const lead = html.split('data-role="card-row-lead"')[1]?.split("</nav>")[0] ?? "";
    expect(lead).toMatch(/>Lesen \d<\/span>/);
    expect(count(lead, mcInstr)).toBe(1);
    expect(html).toMatch(/class="min-w-0 flex-1 max-lg:hidden" data-role="card-row-lead"/);
    // The true/false set's instruction belongs to texts A and B: not on screen with text C.
    expect(count(html, mcInstr)).toBe(2);
    expect(count(html, tfInstr)).toBe(0);
  });

  it("has no back-to-text marks and no link from a question to its place in the text", () => {
    expect(html).not.toContain("data-back-anchor=");
    expect(html).not.toContain("data-back-for=");
    expect(count(html, 'data-role="text-chip"')).toBe(0);
  });

  it("offers the A+ text size in the top bar, saying the size in use", () => {
    expect(count(html, 'data-role="text-size"')).toBe(1);
    expect(html).toMatch(/<button type="button" aria-label="Schriftgröße: Normale Schrift"[^>]*data-role="text-size" data-size="17"/);
    // The text's own size follows it.
    expect(html).toContain("--text-passage:calc(17px * var(--exam-scale, 1))");
  });

  it("opens the first text when its question is asked for, the next text named only by Next", () => {
    const first = render(
      state("READING", items, 1, items, [
        { sequences: [1], listening: null },
        { sequences: [2], listening: null },
        { sequences: [3, 4], listening: null },
      ]),
    );
    expect(first).toContain("Rauchen ist verboten.");
    expect(first).not.toContain("Anna arbeitet viel.");
    expect(first.split('data-role="question-page-title"')[1]?.split("</p>")[0]).toContain("Frage 1 von 1-4");
    // No second "Weiter: Text B und seine Fragen" pill under the questions (user 2026-12-15): the bottom bar says it.
    expect(first).not.toContain("und seine Fragen");
    // Back is still there (shown disabled at the start of the section); Next walks the question pages first.
    // The yellow button names where it goes (2026-12-14 redesign): the next text of the part.
    expect(first).toMatch(/<button type="button" id="next-item"[^>]*><span class="truncate">Weiter: Text B<\/span><\/button>/);
    // Unseen question pages remain in the part: Next is softly ringed.
    expect(first).toMatch(/<button type="button" id="next-item" data-slot="button" class="[^"]*ring-4 ring-ex-yellow\/45/);
  });

  it("counts the questions still to come on later pages of the same text", () => {
    const single = [1, 2, 3].map((n) =>
      item(n, "READING", { content: MC, prompt: `Frage ${n}?`, stimulus: stimulus("t3", "READING", "Annas Tag", "Anna arbeitet viel."), teil: tag("S2", "L3", mcInstr) }),
    );
    const html1 = render(state("READING", single, 1, single, [{ sequences: [1, 2, 3], listening: null }]));
    // One text: no tabs; before measuring every question of the text is one page, so nothing more to say yet.
    expect(html1).not.toContain("data-text-tab=");
    expect(html1).toContain(">Fragen 1-3 von 1-3<");
    expect(html1).not.toContain("weitere Frage");
  });

  it("keeps each text's note tools at its own top, sticking under the top bar", () => {
    // The tools render once the browser says it can mark (after mount); the server markup has the texts without them.
    expect(html).not.toContain("lg:sticky");
    expect(html).not.toContain("lg:max-h-");
  });

  it("shows one item card per question of the part under the top bar, the page's questions current", () => {
    const row = html.split('data-role="item-cards"')[1]?.split("</nav>")[0] ?? "";
    expect(count(row, "data-card-state=")).toBe(4);
    expect(count(row, 'aria-current="step"')).toBe(2);
    expect(row).toContain('data-card-state="EMPTY"');
    expect(html).toContain(">Frage 4<");
  });
});

describe("a Teil reading part whose matching rows are the cards of its text (headings to texts)", () => {
  const MATCH: ItemContent = {
    kind: "MATCHING",
    left: [
      { id: "l1", text: "Text 1" },
      { id: "l2", text: "Text 2" },
    ],
    right: [
      { id: "a", text: "A: Neue Buslinie zum Bahnhof" },
      { id: "b", text: "B: Bibliothek länger geöffnet" },
      { id: "c", text: "C: Konzert im Stadtpark" },
    ],
  };
  const body = "Text 1\nDie Linie 7 fährt ab Mai bis zum Bahnhof.\n\nText 2\nDie Bibliothek öffnet donnerstags bis 20 Uhr.";
  const instr = "Lesen Sie die Texte und die Überschriften. Welche Überschrift passt zu welchem Text?";
  const one = item(1, "READING", { content: MATCH, prompt: "Welche Überschrift passt zu welchem Text?", stimulus: stimulus("t1", "READING", "Kurzmeldungen", body), teil: tag("S1", "L1", instr) });
  // Text 2 already has heading B (the server's aliased id of target "b").
  const right = one.content.kind === "MATCHING" ? one.content.right : [];
  const bId = right.find((r) => r.text.startsWith("B:"))!.id;
  const items = [{ ...one, answer: { matches: { l2: bId } } }];
  const html = render(state("READING", items, 1, items, [{ sequences: [1], listening: null }]));
  const cards = html.split('data-role="passage-card"').slice(1);

  it("draws each row's choice at the head of its own card, in the text", () => {
    expect(cards).toHaveLength(2);
    expect(cards[0]).toContain("Die Linie 7");
    // At the head (lead review 2026-12-14): the pick is seen without scrolling to the card's end.
    expect(cards[0].indexOf('data-card-picker="l1"')).toBeGreaterThan(-1);
    expect(cards[0].indexOf('data-card-picker="l1"')).toBeLessThan(cards[0].indexOf("Die Linie 7"));
    expect(cards[0]).not.toContain('data-card-picker="l2"');
    expect(cards[1]).toContain('data-card-picker="l2"');
    // The row's own label, and the row's answer as before (keyed by its id): text 2 shows heading B.
    expect(cards[0]).toMatch(/<span id="[^"]+-label" lang="de"[^>]*>Text 1<\/span>/);
    const trigger = (id: string) => html.match(new RegExp(`<button[^>]*data-match-trigger="${id}"[\\s\\S]*?</button>`))?.[0] ?? "";
    expect(trigger("l2")).toContain("Bibliothek länger geöffnet");
    expect(trigger("l1")).toContain("Überschrift wählen");
    expect(trigger("l1")).not.toContain("Bibliothek");
  });

  it("lists the headings beside the text for the first text without one, saying where each other one went, and no row list", () => {
    const side = html.split(`data-role="question-pane"`)[1];
    expect(side).toContain("data-card-rows");
    expect(side).toContain("Was passt zu Text 1?");
    expect(count(side, "data-insert-sentence=")).toBe(3);
    // Heading B is Text 2's: dashed, named, still pickable; the others are free.
    expect(side).toContain("(Text 2)");
    expect(count(side, 'aria-pressed="true"')).toBe(0);
    expect(html).not.toContain("data-match-row=");
    // The list's title says what to do; no extra note under the prompt.
    expect(html).not.toContain("Wählen Sie unter jedem Text");
  });

  it("stands the text cards straight on the cream ground, as tall as their own text, one card look (UX review 2026-12-14)", () => {
    const text = html.split('data-role="reading-text"')[1] ?? "";
    // No white pane card around the cards: the article is flat and holds no paper box.
    expect(html).toMatch(/<article class="scroll-mt-20" data-role="reading-text" data-flat="">/);
    expect(text.split("<section")[0]).not.toContain("bg-white");
    // Each card: a 1px rim, the soft shadow, 18px corners, yellow while its row has no heading (user 2026-12-15); the grid does not stretch a short card.
    const card = html.match(/<section class="([^"]*)" data-role="passage-card"/)?.[1] ?? "";
    expect(card).toContain("rounded-[18px]");
    expect(card).toContain("border-ex-empty-line");
    expect(card).toContain("bg-ex-empty");
    expect(card).toContain("shadow-[0_1px_3px_#1d23291f]");
    expect(html).toMatch(/class="grid gap-4 items-start[^"]*"><section/);
  });

  it("gives the text 60 % and the heading list 40 % (user 2026-12-15)", () => {
    const h = render(state("READING", items, 1, items, [{ sequences: [1], listening: null }]));
    expect(h).toContain("grid-cols-[minmax(0,60fr)_minmax(0,40fr)]");
  });

  it("shows the heading chosen for the current text in the ink pick with a check, every heading whole (wrapping)", () => {
    const aId = right.find((r) => r.text.startsWith("A:"))!.id;
    const chosen = { ...items[0], answer: { matches: { l1: bId, l2: aId } } };
    const h = render(state("READING", [chosen], 1, [chosen], [{ sequences: [1], listening: null }]));
    const side = h.split(`data-role="question-pane"`)[1];
    // Every text holds a heading, so the first text is current: Text 1 holds B.
    const pressed = side.match(/<button[^>]*aria-pressed="true"[^>]*>[\s\S]*?<\/button>/)?.[0] ?? "";
    expect(pressed).toContain("Bibliothek länger geöffnet");
    // The one pick look (user 2026-12-15): ink, white text.
    expect(pressed).toContain("border-ex-ink bg-ex-ink font-semibold text-white");
    expect(pressed).not.toContain("bg-ex-done");
    expect(pressed).toMatch(/title="[^"]*Bibliothek länger geöffnet"/);
    // Every row at least one line high; a long heading wraps and is never cut (user 2026-12-15).
    for (const b of side.match(/<button[^>]*data-demo-option=[^>]*>/g) ?? []) expect(b).toContain("min-h-[42px]");
    expect(side).toMatch(/<span lang="de" class="min-w-0 flex-1">/);
    expect(side).not.toMatch(/<span lang="de" class="min-w-0 flex-1 truncate">/);
  });

  it("keeps its one question block at the top of the question pane", () => {
    expect(html).toMatch(/<div data-page-question="1"[^>]*class="[^"]*sticky top-0/);
  });

  it("says a prompt that holds the whole instruction in the line with the part's name, and not again over the list", () => {
    const wording = `${instr} Jede Überschrift passt nur einmal.`;
    const said = { ...items[0], prompt: wording };
    const h = render(state("READING", [said], 1, [said], [{ sequences: [1], listening: null }]));
    const line = h.split('data-role="part-header"')[1].split("</div></div>")[0];
    // The part's chip, then the task in the one line, the whole wording in its tooltip.
    expect(line).toMatch(/>Lesen 1<\/span><p title="[^"]*Jede Überschrift passt nur einmal\."[^>]*data-role="set-instruction">Welche Überschrift passt zu welchem Text\?<\/p>/);
    // Once in the card row (wide screens) and once in the page's line (narrow screens, hidden on wide ones).
    expect(count(h, "Jede Überschrift passt nur einmal.")).toBe(2);
    expect(count(h.split('data-role="question-pane"')[1], "Jede Überschrift passt nur einmal.")).toBe(0);
    expect(h.split('data-role="question-pane"')[1]).toContain("Was passt zu Text 1?");
  });

  it("does not show a title that only says 'Texte'; a real title stays", () => {
    expect(html).toContain(">Kurzmeldungen</div>");
    const generic = { ...items[0], stimulus: items[0].stimulus && { ...items[0].stimulus, title: "Texte" } };
    const plain = render(state("READING", [generic], 1, [generic], [{ sequences: [1], listening: null }]));
    expect(plain).toContain("Die Linie 7");
    expect(plain.split('data-role="reading-text"')[1]).not.toContain(">Texte<");
  });
});

describe("a Teil reading part of one matching question: the card row has a card per row (lead review 2026-12-14)", () => {
  const MATCH: ItemContent = {
    kind: "MATCHING",
    left: [
      { id: "l1", text: "Text 1" },
      { id: "l2", text: "Text 2" },
    ],
    right: [
      { id: "a", text: "A: Neue Buslinie zum Bahnhof" },
      { id: "b", text: "B: Bibliothek länger geöffnet" },
      { id: "c", text: "C: Konzert im Stadtpark" },
    ],
  };
  const body = "Text 1\nDie Linie 7 fährt ab Mai bis zum Bahnhof.\n\nText 2\nDie Bibliothek öffnet donnerstags bis 20 Uhr.";
  const one = item(1, "READING", { content: MATCH, prompt: "Welche Überschrift passt?", stimulus: stimulus("t1", "READING", "Kurzmeldungen", body), teil: tag("S1", "L1", "Lesen Sie die Texte.") });
  const items = [one];
  const html = render(state("READING", items, 1, items, [{ sequences: [1], listening: null }]));

  it("shows Text 1 and Text 2 as cards, the first empty one current, with Mark beside them", () => {
    const row = html.split('data-role="item-cards"')[1]?.split("</nav>")[0] ?? "";
    expect(count(row, "data-match-card=")).toBe(2);
    expect(row).toMatch(/aria-current="step"[^>]*data-card-state="EMPTY" data-match-card="l1"/);
    expect(row).toContain(">Text 2<");
    expect(count(html, 'id="flag-item"')).toBe(1);
    // No page title row, no question header, no hint line under a part of one question.
    expect(html).not.toContain('data-role="question-page-hint"');
    expect(html).not.toContain("0/2");
  });
});

describe("a Teil reading part of situations to adverts (B1 Lesen 2 layout, lead review 2026-12-14)", () => {
  const MATCH: ItemContent = {
    kind: "MATCHING",
    left: [
      { id: "l1", text: "Juan kann nur am Abend einen Kurs besuchen." },
      { id: "l2", text: "Giovanna sucht Hörbücher." },
    ],
    right: [
      { id: "ra", text: "Anzeige A" },
      { id: "rb", text: "Anzeige B" },
      { id: "r0", text: "Keine Anzeige passt" },
    ],
  };
  const body = "Anzeige A\nSprachkurse am Abend\nDienstags ab 18 Uhr.\n\nAnzeige B\nHörbücher für Lernende\nLeichte Romane zum Hören.";
  const one = item(1, "READING", { content: MATCH, prompt: "Welche Anzeige passt?", stimulus: stimulus("t2", "READING", "Anzeigen", body), teil: tag("S2", "L2", "Lesen Sie die Situationen und die Anzeigen.") });
  const right = one.content.kind === "MATCHING" ? one.content.right : [];
  const aId = right.find((r) => r.text === "Anzeige A")!.id;
  const items = [{ ...one, answer: { matches: { l1: aId } } }];
  const html = render(state("READING", items, 1, items, [{ sequences: [1], listening: null }]));

  const list = html.split('data-role="situation-list"')[1]?.split("</ol>")[0] ?? "";
  const rowsOf = (h: string) => h.split('data-role="situation-row"').slice(1);

  it("lists ALL situations as question boxes with their full sentence (yellow open, blue answered), the first empty one current", () => {
    const rows = rowsOf(list);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toContain("Juan kann nur am Abend einen Kurs besuchen.");
    expect(rows[1]).toContain("Giovanna sucht Hörbücher.");
    // Colour rule (user 2026-12-15): the row is the question's box, blue once answered, yellow while open; the current one has the 2px ink ring.
    const classes = [...list.matchAll(/<li data-row="[^"]*" data-role="situation-row"(?: aria-current="step")? class="([^"]*)"/g)].map((m) => m[1]);
    expect(classes).toHaveLength(2);
    expect(classes[0]).toMatch(/border-ex-done-line bg-ex-done/);
    expect(classes[1]).toMatch(/bg-ex-empty/);
    expect(list).toMatch(/data-row="l2" data-role="situation-row" aria-current="step" class="[^"]*shadow-\[0_0_0_2px_var\(--color-ex-ink\)\]/);
    expect(list).not.toMatch(/data-row="l1" data-role="situation-row" aria-current/);
    // The old single situation card and its "Situation 2/2" header are gone.
    expect(html).not.toContain('data-role="situation-card"');
    expect(html).not.toContain("Situation 2/2");
  });

  it("shows each answer slot: the advert's letter in an ink pill with a clear button, a white '?' pill while open", () => {
    const [first, second] = rowsOf(list);
    expect(first).toMatch(/class="[^"]*bg-ex-ink[^"]*text-white[^"]*" data-role="situation-slot" data-state="DONE"><span>A<\/span><button[^>]*aria-label="Antwort für Situation 1 entfernen"/);
    expect(second).toMatch(/class="[^"]*border-dashed[^"]*bg-white[^"]*" data-role="situation-slot" data-state="EMPTY"><span aria-hidden="true">\?<\/span><span class="sr-only">Leer<\/span>/);
    expect(second).not.toContain('data-role="slot-clear"');
  });

  it("offers 'no ad fits' as a small outlined button under the current situation only, never a field", () => {
    expect(count(html, 'data-role="no-ad"')).toBe(1);
    const current = rowsOf(list)[1];
    const button = current.match(/<button type="button" aria-pressed="false" data-ad-choice="[^"]*" data-role="no-ad" class="([^"]*)"/)?.[1] ?? "";
    expect(button).toContain("rounded-full");
    expect(button).toContain("border-[#bfb490] bg-white");
    expect(button).not.toMatch(/w-full|rounded-\[12px\]/);
    expect(current).toContain("Keine Anzeige passt");
    expect(rowsOf(list)[0]).not.toContain("Keine Anzeige passt");
  });

  it("names what to click over the adverts and tags the advert situation 1 holds with a small ink '1' under its title", () => {
    expect(html).toContain('data-role="ads-hint">Klicken Sie auf die Anzeige, die zu Situation 2 passt</p>');
    expect(count(html, 'data-role="ad-card"')).toBe(2);
    expect(html).toContain("Sprachkurse am Abend");
    const tags = html.split('data-role="ad-tags"')[1] ?? "";
    expect(tags).toMatch(/^><span title="Situation 1" class="[^"]*bg-ex-ink[^"]*text-white[^"]*" data-role="ad-tag"><span class="sr-only">Situation 1<\/span><span aria-hidden="true">1<\/span>/);
    expect(count(html, 'data-role="ad-tag"')).toBe(1);
    // The tags sit on their own line after the title (never beside it), and the title can hyphenate.
    const card = html.split('data-role="ad-card"')[1]?.split("</button>")[0] ?? "";
    expect(card.indexOf("Sprachkurse am Abend")).toBeLessThan(card.indexOf('data-role="ad-tags"'));
    expect(card).toMatch(/<\/b><\/span><span lang="[^"]*" class="mt-1\.5 flex flex-wrap[^"]*" data-role="ad-tags"/);
    expect(card).toContain("hyphens-auto");
    // No worked example on this page.
    expect(html).not.toContain('data-role="passage-example"');
    // No reading pane, no row list of the other matching layouts.
    expect(html).not.toContain('data-role="question-pane"');
    expect(html).not.toContain("data-match-row=");
  });

  it("lays the page out as two columns, the situations about 40 % and the adverts about 60 %", () => {
    expect(html).toMatch(/class="grid min-h-0 flex-1 gap-x-6 gap-y-3 pb-3 grid-cols-\[minmax\(0,2fr\)_minmax\(0,3fr\)\]"[^>]*data-role="ads-match"/);
    // Each column scrolls inside: the situation list and the advert grid.
    expect(html).toMatch(/class="reading-scroll [^"]*overflow-y-auto[^"]*" data-role="situation-list"/);
    expect(html).toMatch(/class="reading-scroll [^"]*overflow-y-auto[^"]*" data-role="text-scroll"/);
  });

  it("has a card per situation in the top bar, the answered one naming its advert", () => {
    const row = html.split('data-role="item-cards"')[1]?.split("</nav>")[0] ?? "";
    expect(count(row, "data-match-card=")).toBe(2);
    expect(row).toContain("A: Sprachkurse am Abend");
    expect(row).toContain("Situation 2");
  });

  it("has the prototype's look: advert columns by container width, white adverts that lift", () => {
    expect(html).toMatch(/class="grid grid-cols-1 gap-3 @min-\[30rem\]:grid-cols-2 @min-\[46rem\]:grid-cols-3 min-\[1500px\]:@min-\[46rem\]:grid-cols-4" style="font-size:calc\(var\(--text-passage\) \* 0.82\)" data-role="ad-grid"/);
    // Every advert is white with a hover lift; situation 2 holds nothing, so none is ink-rimmed or ink-filled.
    const ads = [...html.matchAll(/data-role="ad-card" class="([^"]*)"/g)].map((m) => m[1]);
    expect(ads).toHaveLength(2);
    for (const c of ads) {
      expect(c).toContain("bg-white");
      expect(c).toContain("hover:-translate-y-0.5");
      expect(c).not.toContain("bg-ex-ink");
    }
  });
});

describe("situations to adverts: the advert the current situation holds", () => {
  const MATCH: ItemContent = {
    kind: "MATCHING",
    left: [{ id: "l1", text: "Juan kann nur am Abend einen Kurs besuchen." }],
    right: [
      { id: "ra", text: "Anzeige A" },
      { id: "rb", text: "Anzeige B" },
    ],
  };
  const body = "Anzeige A\nSprachkurse am Abend\nDienstags ab 18 Uhr.\n\nAnzeige B\nHörbücher für Lernende\nLeichte Romane zum Hören.";
  const one = item(1, "READING", { content: MATCH, prompt: "Welche Anzeige passt?", stimulus: stimulus("t3", "READING", "Anzeigen", body), teil: tag("S2", "L2", "Lesen Sie die Situationen und die Anzeigen.") });
  const right = one.content.kind === "MATCHING" ? one.content.right : [];
  const aId = right.find((r) => r.text === "Anzeige A")!.id;
  const items = [{ ...one, answer: { matches: { l1: aId } } }];
  const html = render(state("READING", items, 1, items, [{ sequences: [1], listening: null }]));

  it("stays white with a 2px ink ring and a blue '1' tag; the current row's slot says 'A'", () => {
    const card = html.match(/aria-pressed="true"[^>]*data-role="ad-card" class="([^"]*)"/)?.[1] ?? "";
    expect(card).toContain("bg-white");
    expect(card).toContain("shadow-[0_0_0_2px_var(--color-ex-ink)]");
    expect(card).not.toContain("bg-ex-ink");
    expect(html).toMatch(/data-role="ad-tag"><span class="sr-only">Situation 1<\/span><span aria-hidden="true">1<\/span>/);
    // Every row is filled, so the first row stays current (nothing jumps) and its slot shows the letter.
    expect(html).toMatch(/data-row="l1" data-role="situation-row" aria-current="step"/);
    expect(html).toMatch(/data-role="situation-slot" data-state="DONE"><span>A<\/span>/);
  });
});

describe("situations to adverts: a situation answered 'no ad fits'", () => {
  const MATCH: ItemContent = {
    kind: "MATCHING",
    left: [
      { id: "l1", text: "Juan kann nur am Abend einen Kurs besuchen." },
      { id: "l2", text: "Giovanna sucht Hörbücher." },
    ],
    right: [
      { id: "ra", text: "Anzeige A" },
      { id: "rb", text: "Anzeige B" },
      { id: "r0", text: "Keine Anzeige passt" },
    ],
  };
  const body = "Anzeige A\nSprachkurse am Abend\nDienstags ab 18 Uhr.\n\nAnzeige B\nHörbücher für Lernende\nLeichte Romane zum Hören.";
  const one = item(1, "READING", { content: MATCH, prompt: "Welche Anzeige passt?", stimulus: stimulus("t4", "READING", "Anzeigen", body), teil: tag("S2", "L2", "Lesen Sie die Situationen und die Anzeigen.") });
  const right = one.content.kind === "MATCHING" ? one.content.right : [];
  const noneId = right.find((r) => r.text === "Keine Anzeige passt")!.id;
  const items = [{ ...one, answer: { matches: { l1: noneId } } }];
  const html = render(state("READING", items, 1, items, [{ sequences: [1], listening: null }]));

  it("shows '–' in the blue slot and no advert tag; the next empty situation is current", () => {
    const first = html.split('data-row="l1" data-role="situation-row"')[1]?.split("</li>")[0] ?? "";
    expect(first).toMatch(/class="[^"]*bg-ex-ink[^"]*" data-role="situation-slot" data-state="DONE"><span>–<\/span>/);
    expect(count(html, 'data-role="ad-tag"')).toBe(0);
    expect(html).toMatch(/data-row="l2" data-role="situation-row" aria-current="step"/);
    expect(html).toContain('data-role="ads-hint">Klicken Sie auf die Anzeige, die zu Situation 2 passt</p>');
  });
});

describe("a Teil listening part with several recordings", () => {
  const instr = "Sie hören fünf kurze Texte. Richtig oder falsch?";
  const items = [
    item(1, "LISTENING", { content: TF, prompt: "Richtig oder falsch?", stimulus: stimulus("c1", "LISTENING", "Text 1", "A: Hallo."), teil: tag("H", "H1", instr) }),
    item(2, "LISTENING", { content: TF, prompt: "Richtig oder falsch?", stimulus: stimulus("c2", "LISTENING", "Text 2", "B: Tschüss."), teil: tag("H", "H1", instr) }),
    item(3, "LISTENING", { content: MC, prompt: "Wohin fährt er?", stimulus: stimulus("c2", "LISTENING", "Text 2", "B: Tschüss."), teil: tag("H", "H1", instr) }),
  ];
  const html = render(
    state("LISTENING", items, 1, items, [
      // Recordings 3 and 4 of the section's 9: the page counts them within the part.
      { sequences: [1], listening: { index: 3, total: 9 } },
      { sequences: [2, 3], listening: { index: 4, total: 9 } },
    ]),
  );

  it("is focus mode: one recording for the part, only the first text's questions in the reading time (mockup 2026-12-11)", () => {
    expect(count(html, 'data-role="listening-part"')).toBe(1);
    expect(count(html, "<audio")).toBe(1);
    // No per-clip players or gates, no notes.
    expect(html).not.toContain('data-role="clip-block"');
    expect(html).not.toContain("Ich habe die Fragen gelesen, Hören starten");
    // Big "now" line: the text being read, counted within the part, never the section-wide "Hörtext 1 von 9".
    expect(html).toContain("Lesen Sie die Aufgaben zu Teil 1 von 2");
    expect(html).toContain("Oder sie startet von selbst in 0:30");
    expect(html).not.toContain("Hörtext");
    expect(html).not.toContain(" von 9");
    // One card with only Text 1's question; Text 2's questions are not on the page yet.
    const card = html.split('data-role="question-card"')[1];
    expect(count(html, 'data-role="question-card"')).toBe(1);
    expect(card).toContain('id="item-1"');
    expect(html).not.toContain('id="item-2"');
    expect(html).not.toContain('id="item-3"');
    // No strip of texts in the player (user 2026-12-14: "very simple"); the pager goes on to Text 2's questions; the
    // start button is there from the first text on (user 2026-12-14: the student did not see how to start).
    expect(count(html, "data-strip-text=")).toBe(0);
    expect(html).not.toContain('data-role="text-strip"');
    expect(html).toContain("Nächste Aufgaben: Teil 2");
    expect(count(html, 'data-role="start-recording"')).toBe(1);
    // The A A A control is in the top bar here too.
    expect(html).toContain('data-role="text-size"');
  });

  it("draws each question as one plain row: yellow while open, the statement, a small Leer (Empty) word, Richtig and Falsch (prototype 2026-12-14)", () => {
    const card = html.split('data-role="question-card"')[1].split('data-role="card-scroll-hint"')[0];
    expect(card).toContain('data-listen-row="tf"');
    expect(card).toContain("Die Aussage stimmt.");
    // The layers that said the same thing again are gone: the visible "Frage 1" heading, the quoted prompt, the cue.
    expect(card).not.toContain("Richtig oder falsch?");
    expect(card).not.toContain("Wählen Sie für jede Aussage eine Antwort.");
    expect(card).toMatch(/<h2 id="item-1-label"[^>]*class="sr-only">Frage 1<\/h2>/);
    // The row carries the state (yellow while open) and says "Leer"; the two answers are plain white buttons.
    expect(card).toMatch(/<div class="[^"]*bg-ex-empty[^"]*" data-statement="s1" data-state="empty"[^>]*>/);
    expect(card).toMatch(/data-role="question-state">Leer<\/span>/);
    expect(count(card, 'role="radio" aria-checked="false"')).toBe(2);
    expect(card).not.toContain("data-picked=");
    // No Mark on the row: it is one outlined button beside the item cards in the top bar.
    expect(count(card, "data-demo-mark=")).toBe(0);
    expect(count(html, 'id="flag-item"')).toBe(1);
    // One yellow Next on the page: the next text's questions are an outlined button.
    expect(html).toMatch(/data-role="next-questions"/);
    expect(html.split('data-role="next-questions"')[0].split("<button").pop()).not.toContain("bg-ex-yellow");
  });

  it("heads the page with the recording's title and the part's one line; the item card row stands over it (user 2026-12-15)", () => {
    expect(count(html, 'data-role="part-header"')).toBe(1);
    expect(html).toMatch(/data-role="focus-heading">Teil 1<\/h2>/);
    // The part's line as on every question screen (owner 2026-12-15): its pill, the task, the "?"; the recording
    // sentence only in the whole wording (its tooltip and the "?").
    const line = html.split('data-role="set-line"')[1]?.split("</div>")[0] ?? "";
    expect(line).toMatch(/>Hören 1<\/span><p title="Sie hören fünf kurze Texte\. Richtig oder falsch\?"[^>]*data-role="set-instruction">Richtig oder falsch\?<\/p>/);
    expect(line).toContain('data-role="part-help"');
    expect(count(html, instr)).toBe(1);
    expect(count(html, 'data-role="item-cards"')).toBe(1);
  });

  it("has a card per question of the part top right (1 to 3 over both texts), each a button, Mark beside them, no sound mark before the recording", () => {
    const row = html.split('data-role="item-cards"')[1]?.split("</nav>")[0] ?? "";
    // One click target per question, numbered within the part, yellow dot while empty.
    expect([...row.matchAll(/<button type="button" aria-label="([^"]*)"/g)].map((m) => m[1])).toEqual(["Frage 1, leer", "Frage 2, leer", "Frage 3, leer"]);
    expect(count(row, 'data-state-mark="empty"')).toBe(3);
    expect(row).not.toContain("data-playing-mark");
    expect(row).not.toContain("data-playing=");
    // Mark stands at the row's end in the top bar, not in the bottom bar.
    expect(html.split('data-role="item-cards"')[1].split("</header>")[0]).toContain('id="flag-item"');
    expect(count(html, 'id="flag-item"')).toBe(1);
  });

  it("puts the player and the notes on the start side and the questions beside them (user 2026-12-15)", () => {
    const page = html.split('data-role="listening-part"')[1];
    const at = (s: string) => page.indexOf(s);
    expect(at('data-role="player-column"')).toBeGreaterThan(0);
    expect(at('data-role="player-column"')).toBeLessThan(at('data-role="focus-column"'));
    // The fixed column is the first one of the grid on a computer; no order classes, so below lg the player is on top.
    expect(page).toContain("lg:grid-cols-[290px_minmax(0,1fr)]");
    expect(page).toContain("min-[1241px]:grid-cols-[370px_minmax(0,1fr)]");
    expect(page.split('data-role="player-column"')[0].split("<div").pop()).not.toContain("order-");
    expect(page.split('data-role="focus-column"')[0].split("<div").pop()).not.toContain("order-");
    // The notes stay with the player, under it.
    const column = page.split('data-role="player-column"')[1].split('data-role="focus-column"')[0];
    expect(column.indexOf('data-role="player-card"')).toBeLessThan(column.indexOf('data-role="notes-plain"'));
    expect(column).toContain('data-role="notes-plain"');
  });

  it("counts the whole part as one track in the player: every text, its repeats and the pauses (user 2026-12-15)", () => {
    const player = html.split('data-role="player-card"')[1].split("</section>")[0];
    // Two texts of 30 s, each played twice: 30 + 5 + 30 + 8 s each, 146 s in all.
    expect(player).toMatch(/data-role="total-clock"><span>Gesamt<\/span><span class="[^"]*" data-role="total-time">0:00 \/ 2:26<\/span>/);
  });

  it("keeps the player and the notes plain: no Draw mode, no umlaut keys, a short not-graded line", () => {
    const player = html.split('data-role="player-card"')[1].split("</section>")[0];
    // Before anything plays: a grey wave, no clock and no track of the texts (the reading card is the tallest one).
    expect(player.split('data-role="wave"')[1].split('data-role="plays-left"')[0]).not.toContain("bg-ex-yellow");
    expect(player).not.toContain('data-role="clip-clock"');
    expect(player).not.toContain('data-role="text-track"');
    expect(player).toContain('data-role="plays-left"');
    expect(player).toContain('data-role="volume"');
    // Full volume: no low-volume note.
    expect(player).not.toContain('data-role="volume-low"');
    expect(count(html, 'data-role="notes-plain"')).toBe(1);
    expect(html).toContain("Ihre Notizen");
    expect(html).toContain("Notizen werden nicht bewertet.");
    expect(html).not.toContain(">Zeichnen<");
    expect(html).not.toContain("nach der Prüfung nicht gespeichert");
  });

  it("asks for sound before the recording: a sound check on top, then the full-width start button and its auto line", () => {
    const player = html.split('data-role="player-card"')[1].split("</section>")[0];
    expect(count(player, 'data-role="sound-check"')).toBe(1);
    expect(player).toContain("Schalten Sie den Ton ein");
    expect(player).toContain("Hören Sie den Ton? Wenn er leise ist, stellen Sie Ihren Computer lauter.");
    // The test button is outlined light, never the yellow main action.
    const test = player.split('data-role="test-sound"')[0].split("<button").pop() ?? "";
    expect(test).not.toContain("bg-ex-yellow");
    expect(player).toMatch(/data-role="test-sound">Ton testen<\/button>/);
    // Order: sound check, the line, the start button, "Or it starts by itself", the wave.
    const at = (s: string) => player.indexOf(s);
    expect(at('data-role="sound-check"')).toBeLessThan(at('data-role="now"'));
    expect(at('data-role="now"')).toBeLessThan(at('data-role="start-recording"'));
    expect(at('data-role="start-recording"')).toBeLessThan(at('data-role="auto-start"'));
    expect(at('data-role="auto-start"')).toBeLessThan(at('data-role="wave"'));
    expect(player.split('data-role="start-recording"')[0].split("<button").pop()).toContain("w-full");
  });

  const withPlays = (left: number[]) =>
    items.map((it, i) => (it.stimulus?.kind === "LISTENING" ? { ...it, stimulus: { ...it.stimulus, playsLeft: left[i] } } : it));
  const blocks = [
    { sequences: [1], listening: { index: 3, total: 9 } },
    { sequences: [2, 3], listening: { index: 4, total: 9 } },
  ];

  it("goes on after a reload at the clip whose plays are not used up, with the button to continue", () => {
    // Text 1 was heard once of twice: the page stops at its second play and shows Text 1's question.
    const its = withPlays([1, 2, 2]);
    const h = render(state("LISTENING", its, 1, its, blocks));
    expect(h).toContain("Die Aufnahme wurde unterbrochen");
    expect(h).toContain("Aufnahme fortsetzen");
    // Something has played already: no sound check, no start button; the wave and the volume stay.
    expect(h).not.toContain('data-role="sound-check"');
    expect(h).not.toContain('data-role="start-recording"');
    expect(h).toContain('data-role="wave"');
    expect(h).toContain('data-role="volume"');
    // Progress (user 2026-12-14: "nothing moves"): the second play of Text 1 waits at 0, so the wave is not lit yet, the
    // clock says 0:00 of the clip's 30 s, and the track of both texts has Text 1 half through (play 1 and its pause
    // heard: 35 s of 65 s) with the playhead and the bold number on it, Text 2 still grey.
    const player = h.split('data-role="player-card"')[1].split("</section>")[0];
    expect(player).toContain('data-lit="0"');
    expect(player).toMatch(/data-role="clip-clock">0:00 \/ 0:30</);
    expect(count(player, 'data-role="text-track"')).toBe(1);
    expect(count(player, "data-track-text=")).toBe(2);
    const fills = [...player.matchAll(/style="width:([\d.]+)%" data-role="track-fill"/g)].map((m) => Number(m[1]));
    expect(fills[0]).toBeCloseTo((35 / 65) * 100, 5);
    expect(fills[1]).toBe(0);
    expect(count(player, 'data-role="track-head"')).toBe(1);
    expect(player.split('data-track-text="2"')[0]).toContain('data-role="track-head"');
    expect(player).toMatch(/font-bold text-white underline[^"]*">1<\/span>/);
    expect(h).toContain('id="item-1"');
    expect(h).not.toContain('id="item-2"');
    // The whole part's clock stands at the same head: 35 s of 146 s.
    expect(player).toMatch(/data-role="total-time">0:35 \/ 2:26</);
    // Stopped after a reload: the item cards are still there, and nothing sounds, so no card wears the sound mark.
    expect(count(h, 'data-role="item-cards"')).toBe(1);
    expect(h).not.toContain("data-playing-mark");
    // Nothing sounds, so no question box is red and none says "Läuft".
    expect(h).not.toContain('data-role="now-playing"');
    expect(h.split('data-role="question-card"')[1]).not.toContain("border-red");
    // Read ahead (owner 2026-12-15): Text 2's questions are one outlined button away while the recording is under way.
    const pager = h.split('data-role="read-pager"')[1]?.split("</div>")[0] ?? "";
    expect(pager).toMatch(/data-role="read-ahead">Nächste Fragen lesen<svg/);
    expect(pager.split('data-role="read-ahead"')[0].split("<button").pop()).toContain("border-ex-ink bg-white");
    expect(pager).not.toContain('data-role="earlier-text"');
  });

  it("lists every text with all its questions once the recording has ended", () => {
    const its = withPlays([0, 0, 0]).map((it) => (it.sequence === 1 ? { ...it, answer: { tfng: { s1: "R" as const } } } : it));
    const h = render(state("LISTENING", its, 1, its, blocks));
    expect(h).toContain("Die Aufnahme ist zu Ende");
    expect(h).toContain("Prüfen Sie Ihre Antworten. Drücken Sie dann auf Weiter.");
    // Nothing can play any more: no wave, no volume, no sound check; the plays line says none are left.
    const player = h.split('data-role="player-card"')[1].split("</section>")[0];
    expect(player).not.toContain('data-role="wave"');
    expect(player).not.toContain('data-role="clip-clock"');
    expect(player).not.toContain('data-role="text-track"');
    expect(player).not.toContain('data-role="volume"');
    expect(player).not.toContain('data-role="sound-check"');
    expect(player).not.toContain('data-role="start-recording"');
    expect(player).not.toContain('data-role="total-clock"');
    expect(player).toContain("Keine Wiedergaben mehr");
    // The cards stay to jump through the texts: the answered one has its blue check.
    const row = h.split('data-role="item-cards"')[1]?.split("</nav>")[0] ?? "";
    expect(count(row, "<button")).toBe(3);
    expect(count(row, 'data-state-mark="done"')).toBe(1);
    // The a/b/c question of Text 2 is a choice row with its options open.
    expect(h).toContain('data-listen-row="choice"');
    // The question on top, its options one under the other below it (user 2026-12-15).
    expect(h).toMatch(/class="col-span-full flex flex-col gap-1\.5" data-role="choice-options"/);
    // No tab strip of texts: every text is on screen under its own name, with every question.
    expect(count(h, "data-end-row=")).toBe(0);
    expect(count(h, 'data-role="end-block-name"')).toBe(2);
    expect(h).toContain('data-end-block="0"');
    expect(h).toContain('data-end-block="1"');
    expect(h).toContain('id="item-1"');
    expect(h).toContain('id="item-2"');
    expect(h).toContain('id="item-3"');
    expect(count(h, 'data-role="focus-heading"')).toBe(0);
  });

  it("draws who-says-what as one row per statement with every person as a button, no dropdown", () => {
    const who: ItemContent = {
      kind: "MATCHING",
      left: [
        { id: "l1", text: "Kinder brauchen feste Zeiten." },
        { id: "l2", text: "Ein Verbot macht das Handy interessanter." },
      ],
      right: [
        { id: "a", text: "Moderatorin" },
        { id: "b", text: "Herr Kunz" },
        { id: "c", text: "Frau Adler" },
      ],
    };
    const talk = stimulus("c9", "LISTENING", "Diskussion: Kinder und Handys", "Moderatorin: Hallo.");
    const one = [item(1, "LISTENING", { content: who, prompt: "Wer sagt was?", stimulus: talk, teil: tag("W", "H4", "Sie hören eine Diskussion. Wer sagt was?") })];
    const h = render(state("LISTENING", one, 1, one, [{ sequences: [1], listening: null }]));
    const card = h.split('data-role="question-card"')[1].split('data-role="card-scroll-hint"')[0];
    // The heading is the recording's own title.
    expect(h).toMatch(/data-role="focus-heading">Diskussion: Kinder und Handys<\/h2>/);
    expect(card).toContain('data-listen-row="match"');
    expect(count(card, "data-match-row=")).toBe(2);
    expect(card).toContain("1.1.</span> Kinder brauchen feste Zeiten.");
    // Each row offers all three people as buttons (six in all); no select, no "Wählen" list.
    expect(count(card, 'role="radio"')).toBe(6);
    for (const name of ["Moderatorin", "Herr Kunz", "Frau Adler"]) expect(count(card, `>${name}</span>`)).toBe(2);
    expect(card).not.toContain("<select");
    expect(card).not.toContain("data-match-trigger");
    expect(card).not.toContain("Wählen");
    // A part of this one question still has its card row (user 2026-12-15): a card per statement, named as the rows.
    const row = h.split('data-role="item-cards"')[1]?.split("</nav>")[0] ?? "";
    expect([...row.matchAll(/data-match-card="([^"]+)"/g)].map((m) => m[1])).toEqual(["l1", "l2"]);
    expect([...row.matchAll(/<button type="button" aria-label="([^"]*)"/g)].map((m) => m[1])).toEqual(["Frage 1.1, Leer", "Frage 1.2, Leer"]);
    expect(row).not.toContain("data-playing-mark");
    expect(h.split('data-role="item-cards"')[1].split("</header>")[0]).toContain('id="flag-item"');
  });

  it("draws picture matching as pictures beside one row of letters per person, no dropdown and no number heading", () => {
    // A2 Hören "Gespräch" shape: the example's picture (E) is not one of the choices.
    const pic = (id: string) => ({ id, text: `Bild ${id}`, image: { storageKey: `k/${id}`, w: 327, h: 226, alt: `Bild ${id}` } });
    const pictures: ItemContent = {
      kind: "MATCHING",
      left: [
        { id: "p6", text: "6 Nora" },
        { id: "p7", text: "7 Milana" },
        { id: "p8", text: "8 Florian" },
      ],
      right: ["A", "B", "C", "D", "F", "G", "H", "I"].map(pic),
    };
    const instruction = [
      "Du hörst ein Gespräch. Du hörst den Text einmal.",
      "Warum können die Freunde nicht in den Park gehen?",
      "Wähle zu jeder Person ein passendes Bild aus A bis I. Wähle jeden Buchstaben nur einmal.",
      "",
      "Beispiel: Konstantin, Lösung: E",
    ].join("\n");
    const talk = stimulus("c10", "LISTENING", "Gespräch", "Marcel: Hallo.");
    const base = item(1, "LISTENING", { content: pictures, prompt: "Warum können die Freunde nicht in den Park gehen?", stimulus: talk, teil: tag("P", "H2", instruction) });
    if (base.content.kind !== "MATCHING") throw new Error("matching expected");
    const { left, right } = base.content;
    const c = right.find((r) => r.text === "Bild C")!;
    const one = [{ ...base, answer: { matches: { [left[1].id]: c.id } } }];
    const h = render(state("LISTENING", one, 1, one, [{ sequences: [1], listening: null }]));
    const card = h.split('data-role="question-card"')[1].split('data-role="card-scroll-hint"')[0];
    expect(card).toContain('data-listen-row="picture"');
    // The worked example is not drawn at all (owner 2026-12-15): eight tiles with their official letters, no E tile.
    expect([...card.matchAll(/data-picture="([A-Z])"/g)].map((m) => m[1]).join("")).toBe("ABCDFGHI");
    expect(card).not.toContain("Beispiel");
    expect(card).not.toContain("Konstantin");
    // One row per person, the book's own number left out; eight letters each, no select, no "Wählen", no "1." heading.
    expect(count(card, "data-match-row=")).toBe(3);
    expect(card).toContain("1.</span> Nora");
    expect(count(card, 'role="radio"')).toBe(24);
    expect(card).not.toContain("<select");
    expect(card).not.toContain("Wählen");
    expect(card).not.toContain("passende Bild");
    // The row is the question's box: Milana (row 2) chose C, so her row is blue and her C ink with a white letter; the
    // others are yellow. No visible state word, no check, no count badges: the state is said to a screen reader only.
    expect(count(card, 'data-state="done"')).toBe(1);
    expect(card).toMatch(/<div class="[^"]*bg-ex-done[^"]*" data-match-row="[^"]+" data-state="done">/);
    expect(count(card, 'data-state="empty"')).toBe(2);
    expect(count(card, "bg-ex-empty")).toBe(2);
    expect(count(card, "data-picked=")).toBe(1);
    expect(card).toMatch(/data-picked="" class="[^"]*bg-ex-ink[^"]*text-white[^"]*">C<\/button>/);
    expect(card).toContain('<span class="sr-only" data-role="question-state">Leer</span>');
    expect(card).toContain('<span class="sr-only" data-role="question-state">Beantwortet</span>');
    expect(count(card, ">Leer<")).toBe(count(card, 'data-role="question-state">Leer<'));
    expect(card).not.toContain("<svg");
    // The other rows' C is dashed and soft (held by row 2), still a button; it says whose it is to a screen reader only.
    expect(count(card, 'data-taken="2"')).toBe(2);
    expect(card).toMatch(/data-taken="2" class="[^"]*border-dashed[^"]*">C<span class="sr-only">bei Nr\. 2<\/span><\/button>/);
    // The current row (the first one open, Nora) has the 2px ink ring, the same row the card row marks.
    expect(count(card, "data-current=")).toBe(1);
    expect(card).toMatch(/shadow-\[0_0_0_2px_var\(--color-ex-ink\)\][^"]*" data-match-row="[^"]+" data-state="empty" data-current="" aria-current="step"><div[^>]*><p[^>]*><span class="tnum">1\.<\/span> Nora/);
    // C's tile: a thin ink border and one ink tag with the person's number, nothing else.
    expect(card).toMatch(/class="[^"]*border-ex-ink[^"]*" style="aspect-ratio:[^"]+" data-picture="C" data-held="2">/);
    expect(count(card, 'data-role="picture-tag"')).toBe(1);
    expect(card).toMatch(/bg-ex-ink[^"]*text-white" data-role="picture-tag"><span aria-hidden="true">2<\/span><span class="sr-only">bei Nr\. 2<\/span>/);
    // The line over the page: the task in one line, without the recording sentences or the example (both behind its "?").
    const line = h.split('data-role="set-instruction"')[1].split("</div>")[0];
    expect(line).toContain(">Warum können die Freunde nicht in den Park gehen?</p>");
    expect(line).not.toContain("Du hörst");
    expect(line).not.toContain("Beispiel");
    expect(h).not.toContain("Lösung: E");
    // A card per person top right, numbered as the rows (1 to 3); Milana's card has the blue check.
    const row = h.split('data-role="item-cards"')[1]?.split("</nav>")[0] ?? "";
    expect(count(row, "data-match-card=")).toBe(3);
    expect([...row.matchAll(/aria-label="(Frage \d)/g)].map((m) => m[1])).toEqual(["Frage 1", "Frage 2", "Frage 3"]);
    expect(count(row, 'data-state-mark="done"')).toBe(1);
    expect(row.split("data-match-card=")[2]).toContain('data-state-mark="done"');
  });

  it("shows a picked option blue with a check and turns its row blue", () => {
    const its = items.map((it) => (it.sequence === 1 ? { ...it, answer: { tfng: { s1: "R" as const } } } : it));
    const h = render(state("LISTENING", its, 1, its, blocks));
    const card = h.split('data-role="question-card"')[1].split('data-role="card-scroll-hint"')[0];
    expect(card).toMatch(/<div class="[^"]*bg-ex-done[^"]*" data-statement="s1" data-state="done"[^>]*>/);
    expect(card).toMatch(/data-picked="" class="[^"]*bg-ex-ink[^"]*"><span class="min-w-0 flex-1">Richtig<\/span><svg/);
    expect(count(card, "data-picked=")).toBe(1);
  });

  it("starts from the only text of a one-recording part", () => {
    const one = [items[0]];
    const h = render(state("LISTENING", one, 1, one, [{ sequences: [1], listening: null }]));
    expect(h).toContain("Lesen Sie die Aufgaben zu Teil 1 von 1");
    expect(count(h, 'data-role="start-recording"')).toBe(1);
    expect(h).toContain("Aufnahme starten");
    // The same page as a part of several recordings: the player on the start side, the part's whole length.
    const page = h.split('data-role="listening-part"')[1];
    expect(page.indexOf('data-role="player-column"')).toBeLessThan(page.indexOf('data-role="focus-column"'));
    expect(page).toMatch(/data-role="total-time">0:00 \/ 1:13</);
  });
});

describe("a Teil listening part of one long recording with several questions (B1 Hören 3 shape, user 2026-12-15)", () => {
  const talk = stimulus("c5", "LISTENING", "Interview", "A: Hallo.");
  const its = [1, 2, 3].map((n) => item(n, "LISTENING", { content: MC, prompt: `Frage ${n}?`, stimulus: talk, teil: tag("I", "H3", "Sie hören ein Interview.") }));
  const html = render(state("LISTENING", its, 1, its, [{ sequences: [1, 2, 3], listening: null }]));

  it("has the same page as every listening part: the card row 1 to 3, the player and notes on the start side, the whole length", () => {
    const row = html.split('data-role="item-cards"')[1]?.split("</nav>")[0] ?? "";
    expect([...row.matchAll(/<button type="button" aria-label="([^"]*)"/g)].map((m) => m[1])).toEqual(["Frage 1, leer", "Frage 2, leer", "Frage 3, leer"]);
    const page = html.split('data-role="listening-part"')[1];
    expect(page.indexOf('data-role="player-column"')).toBeLessThan(page.indexOf('data-role="focus-column"'));
    // One recording of 30 s played twice: 30 + 5 + 30 + 8 s.
    expect(page).toMatch(/data-role="total-time">0:00 \/ 1:13</);
    // Its one text: every question on screen, no pager to another text.
    for (const n of [1, 2, 3]) expect(html).toContain(`id="item-${n}"`);
    expect(html).not.toContain('data-role="next-questions"');
  });
});

describe("people to statements on a Teil listening part (B2 Hören 1 shape, owner 2026-12-15: 'no-brainer')", () => {
  const words = [
    "Ich gehe jeden Morgen mit dem Hund spazieren.",
    "Mein Garten ist mir wichtiger als mein Auto.",
    "Ohne Musik kann ich nicht gut arbeiten.",
    "Am Wochenende koche ich gern für Freunde.",
    "Ich habe das Rauchen schon zweimal aufgegeben.",
    "Mit dem Fahrrad bin ich schneller als mit dem Bus.",
    "Meine Kinder rufen mich fast jeden Tag an.",
    "Ich lese lieber Zeitung als Nachrichten im Internet.",
    "Im Urlaub fahre ich immer an denselben See.",
    "Neue Sprachen lerne ich am besten mit Filmen.",
  ];
  const letters = "abcdefghij".split("");
  const statements = letters.map((l, i) => ({ id: l, text: `${l}: ${words[i]}` }));
  const people = (...n: number[]): ItemContent => ({ kind: "MATCHING", left: n.map((k) => ({ id: `p${k}`, text: `Person ${k}` })), right: statements });
  const instruction =
    "Sie hören vier Personen. Sie hören jede Aufnahme nur einmal. Welche Aussage (a bis j) passt zu welcher Person? Jede Aussage passt höchstens zu einer Person. Lesen Sie zuerst die Aussagen a bis j.";
  const recording = (n: number, a: number, b: number) =>
    item(n, "LISTENING", {
      content: people(a, b),
      prompt: `Aufnahme ${n}: Welche Aussage passt zu Person ${a}, welche zu Person ${b}?`,
      stimulus: stimulus(`r${n}`, "LISTENING", `Aufnahme ${n}: Person ${a} und Person ${b}`, `Person ${a}: Hallo.`),
      teil: tag("R", "H1", instruction),
    });
  const base = [recording(1, 1, 2), recording(2, 3, 4)];
  const blocks = [
    { sequences: [1], listening: { index: 1, total: 2 } },
    { sequences: [2], listening: { index: 2, total: 2 } },
  ];
  /** The statement of `it` with its own letter (ids are aliased per question). */
  const idOf = (it: CandidateItem, letter: string) => (it.content.kind === "MATCHING" ? it.content.right.find((r) => r.text.startsWith(`${letter}: `))!.id : "");
  const answered = (its: CandidateItem[], picks: Record<number, Record<string, string>>) =>
    its.map((it) => (picks[it.sequence] ? { ...it, answer: { matches: Object.fromEntries(Object.entries(picks[it.sequence]).map(([row, l]) => [row, idOf(it, l)])) } } : it));
  const ended = (its: CandidateItem[]) => its.map((it) => (it.stimulus?.kind === "LISTENING" ? { ...it, stimulus: { ...it.stimulus, playsLeft: 0 } } : it));
  const cardOf = (h: string) => h.split('data-role="question-card"')[1].split('data-role="card-scroll-hint"')[0];
  /** The opening tag and content of the button that carries `attr`. */
  const buttonWith = (h: string, attr: string) => {
    const at = h.indexOf(attr);
    expect(at).toBeGreaterThan(-1);
    return h.slice(h.lastIndexOf("<button", at), h.indexOf("</button>", at));
  };
  const listOf = (h: string) => h.split('data-role="speaker-statements"')[1].split("</ol>")[0];

  it("puts the people as slots on top, one line that says what to do, and the statements once (no pills under every person)", () => {
    const card = cardOf(render(state("LISTENING", base, 1, base, blocks)));
    expect(card).toContain('data-listen-row="speakers"');
    expect(card).not.toContain('data-listen-row="match"');
    // The two people of the recording as slots, the first without an answer current with the ink ring.
    expect([...card.matchAll(/data-match-row="([^"]+)"/g)].map((m) => m[1])).toEqual(["p1", "p2"]);
    const first = buttonWith(card, 'data-match-row="p1"');
    expect(first).toContain('aria-label="Person 1, Leer"');
    expect(first).toContain("data-current=");
    expect(first).toContain("shadow-[0_0_0_2px_var(--color-ex-ink)]");
    expect(first).toContain(">Person 1</span>");
    // The slot is white: only its small box is yellow, with "?".
    expect(first.split(">")[0]).toContain("bg-white");
    expect(first.split(">")[0]).not.toContain("bg-ex-empty");
    expect(first).toMatch(/<span aria-hidden="true" class="[^"]*bg-ex-empty[^"]*" data-role="speaker-letter">\?<\/span>/);
    expect(buttonWith(card, 'data-match-row="p2"')).not.toContain("data-current=");
    // One line that says what to do, in German like the rest of the screen.
    expect(count(card, 'data-role="speaker-title"')).toBe(1);
    expect(card).toMatch(/data-role="speaker-title">Was sagt Person 1\?<\/h3>/);
    // Slots and line stay at the top of the question card while the statements scroll.
    expect(card).toMatch(/class="sticky top-0 [^"]*" data-role="speaker-head"/);
    // The ten statements once, one under the other, each with its own letter a to j and its whole text.
    const list = listOf(card);
    expect(count(list, "data-statement-option=")).toBe(10);
    expect([...list.matchAll(/data-statement-option="[^"]+"[^>]*><span class="[^"]*">([a-z])<\/span>/g)].map((m) => m[1]).join("")).toBe("abcdefghij");
    for (const w of words) expect(count(card, `>${w}</span>`)).toBe(1);
    expect(list).not.toContain(">a: ");
    expect(count(list, "w-full")).toBe(10);
    // No radio pills per person, no dropdown; nothing answered: no blue, no yellow wash on the list.
    expect(card).not.toContain('role="radio"');
    expect(card).not.toContain("<select");
    expect(list).not.toContain("bg-ex-empty");
    expect(list).not.toContain("bg-ex-done");
    // The question's own prompt says nothing the slots, the line and the set's instruction do not.
    expect(card).not.toContain("Welche Aussage passt zu Person 1");
  });

  it("shows a pick as the letter in the person's blue slot, with an x to clear it, and makes the next person current", () => {
    const its = answered(base, { 1: { p1: "c" } });
    const card = cardOf(render(state("LISTENING", its, 1, its, blocks)));
    const first = buttonWith(card, 'data-match-row="p1"');
    expect(first).toContain('data-state="done"');
    expect(first).toContain(`aria-label="Person 1, c: ${words[2]}"`);
    expect(first).toMatch(/<span aria-hidden="true" class="[^"]*bg-ex-done[^"]*" data-role="speaker-letter">c<\/span>/);
    expect(first).not.toContain("data-current=");
    expect(card).toMatch(/aria-label="Person 1: Auswahl löschen"[^>]*data-gap-clear=""/);
    expect(count(card, "data-gap-clear=")).toBe(1);
    // Person 2 has no statement yet: current, and the line asks for them.
    expect(buttonWith(card, 'data-match-row="p2"')).toContain("data-current=");
    expect(card).toMatch(/data-role="speaker-title">Was sagt Person 2\?<\/h3>/);
    // Statement c is Person 1's: dashed, it names them, and it can still be picked.
    const c = buttonWith(card, `data-statement-option="${idOf(its[0], "c")}"`);
    expect(c).toContain('data-held-by="Person 1"');
    expect(c).toContain("border-dashed");
    expect(c).toContain(">(Person 1)</span>");
    expect(c).toContain('aria-pressed="false"');
    expect(c).not.toContain(' disabled=""');
    expect(count(listOf(card), "data-held-by=")).toBe(1);
  });

  it("answers the current person's pick blue with a check (the person clicked is current)", () => {
    const [one] = answered(base, { 1: { p1: "c" } });
    const h = renderToStaticMarkup(
      createElement(
        CandidateIntl,
        { locale: "de", timeZone: "UTC" } as ComponentProps<typeof CandidateIntl>,
        createElement(MatchUiProvider, { openRow: "p1" }, createElement(ListeningSpeakers, { item: one, answer: one.answer!, onChange: () => {}, flagged: false })),
      ),
    );
    expect(buttonWith(h, 'data-match-row="p1"')).toContain("data-current=");
    expect(h).toMatch(/data-role="speaker-title">Was sagt Person 1\?<\/h3>/);
    const c = buttonWith(h, `data-statement-option="${idOf(one, "c")}"`);
    expect(c).toContain('aria-pressed="true"');
    expect(c).toContain("data-picked=");
    expect(c).toContain("border-ex-ink bg-ex-ink font-semibold text-white");
    expect(c).toContain("<svg");
    expect(c).not.toContain("(Person 1)");
    expect(count(h, "data-picked=")).toBe(1);
    expect(count(h, "data-held-by=")).toBe(0);
  });

  it("names the person of another recording who holds a statement (cross-question), and the same recording's other person", () => {
    const its = ended(answered(base, { 1: { p1: "c", p2: "f" }, 2: { p3: "a" } }));
    const h = render(state("LISTENING", its, 1, its, blocks));
    const second = h.split('id="item-2"')[1];
    // Aufnahme 2: Person 4 is current; c and f are held in Aufnahme 1, a by Person 3 of this recording.
    expect(second).toMatch(/data-role="speaker-title">Was sagt Person 4\?<\/h3>/);
    expect(buttonWith(second, `data-statement-option="${idOf(its[1], "c")}"`)).toContain('data-held-by="Person 1"');
    expect(buttonWith(second, `data-statement-option="${idOf(its[1], "f")}"`)).toContain(">(Person 2)</span>");
    expect(buttonWith(second, `data-statement-option="${idOf(its[1], "a")}"`)).toContain('data-held-by="Person 3"');
    expect(count(listOf(second), "data-held-by=")).toBe(3);
    // Aufnahme 1, both people answered: Person 1 is current with c picked; f is Person 2's, a is Person 3's (Aufnahme 2).
    const first = h.split('id="item-1"')[1].split('id="item-2"')[0];
    expect(buttonWith(first, `data-statement-option="${idOf(its[0], "c")}"`)).toContain("data-picked=");
    expect(buttonWith(first, `data-statement-option="${idOf(its[0], "f")}"`)).toContain('data-held-by="Person 2"');
    expect(buttonWith(first, `data-statement-option="${idOf(its[0], "a")}"`)).toContain('data-held-by="Person 3"');
  });

  it("draws one question of eight speakers (C1 Hören 1 shape) the same way, with a card per speaker in the top bar", () => {
    const content: ItemContent = { kind: "MATCHING", left: [1, 2, 3, 4, 5, 6, 7, 8].map((k) => ({ id: `s${k}`, text: `Sprecher/in ${k}` })), right: statements };
    const c1 = "Sie hören die Meinungen von acht Personen. Entscheiden Sie beim Hören, welche Aussage (a bis j) zu welcher Person passt. Zwei Aussagen passen nicht.";
    const one = [
      item(1, "LISTENING", {
        content,
        prompt: "Welche Aussage (a–j) passt zu welcher Person? Zwei Aussagen passen nicht.",
        stimulus: stimulus("m1", "LISTENING", "Meinungen", "Sprecher 1: Hallo."),
        teil: tag("M", "H1", c1),
      }),
    ];
    const h = render(state("LISTENING", one, 1, one, [{ sequences: [1], listening: null }]));
    const card = cardOf(h);
    expect(card).toContain('data-listen-row="speakers"');
    expect(count(card, "data-match-row=")).toBe(8);
    // Eight slots wrap onto a second line in a narrow column; they never push the page wider.
    expect(card).toMatch(/class="[^"]*flex-wrap[^"]*" data-role="speaker-slots"/);
    expect(card).toMatch(/data-role="speaker-title">Was sagt Sprecher\/in 1\?<\/h3>/);
    expect(count(listOf(card), "data-statement-option=")).toBe(10);
    expect(card).not.toContain("Zwei Aussagen passen nicht.</p>");
    // The top bar keeps a card per speaker; a click there makes that speaker current (the shared open row).
    const row = h.split('data-role="item-cards"')[1]?.split("</nav>")[0] ?? "";
    expect(count(row, "data-match-card=")).toBe(8);
  });

  it("asks what fits a numbered announcement (B1 Hören 2, Text 2)", () => {
    const content: ItemContent = { kind: "MATCHING", left: [1, 2, 3, 4, 5].map((k) => ({ id: `l${k}`, text: `Ansage ${k}` })), right: statements.slice(0, 7) };
    const [one] = [item(1, "LISTENING", { content, prompt: "Welche Aussage passt zu welcher Ansage?", stimulus: stimulus("a1", "LISTENING", "Ansagen", "A: Hallo."), teil: tag("A", "H2", "Ordnen Sie zu.") })];
    const h = renderToStaticMarkup(
      createElement(
        CandidateIntl,
        { locale: "de", timeZone: "UTC" } as ComponentProps<typeof CandidateIntl>,
        createElement(ListeningSpeakers, { item: one, answer: {}, onChange: () => {}, flagged: true }),
      ),
    );
    expect(h).toMatch(/data-role="speaker-title">Was passt zu Ansage 1\?<\/h3>/);
    expect(count(h, "data-match-row=")).toBe(5);
    // Marked for review: a small bookmark at the end of the slots.
    expect(h.split('data-role="speaker-slots"')[1].split('data-role="speaker-title"')[0]).toContain('data-role="question-marked"');
  });
});

describe("the sound mark on the item cards of the text being played (user 2026-12-15)", () => {
  const intl = (el: ReturnType<typeof createElement>) =>
    renderToStaticMarkup(createElement(CandidateIntl, { locale: "en", timeZone: "UTC" } as ComponentProps<typeof CandidateIntl>, el));
  const card = (sequence: number, playing: boolean, done = false) => ({
    sequence,
    number: sequence,
    state: done ? ("COMPLETE" as const) : ("EMPTY" as const),
    progress: { filled: done ? 1 : 0, total: 1 },
    preview: done ? "Richtig" : null,
    flagged: false,
    current: sequence === 1,
    ...(playing ? { playing: true } : {}),
  });

  it("marks only the cards of the text playing with a small red sound icon and says so; the answer colour stays", () => {
    const h = intl(createElement(ItemCardRow, { cards: [card(1, false), card(2, true), card(3, true, true)], disabled: false, onJump: () => {} }));
    const cards = h.split("<li").slice(1);
    expect(cards.map((c) => c.includes("data-playing-mark"))).toEqual([false, true, true]);
    expect(cards[1]).toContain('aria-label="Question 2, playing now, blank"');
    expect(cards[2]).toContain('aria-label="Question 3, playing now, answered, Richtig"');
    // A separate small element in the brand red of the page's "now playing" edge (owner 2026-12-15), never a wash: the
    // card stays white, its dot yellow or its check blue.
    expect(cards[1]).toMatch(/data-playing-mark="" class="[^"]*\btext-red\b[^"]*"><svg[^>]*motion-safe:animate-pulse/);
    expect(cards[1]).toMatch(/<button[^>]*class="[^"]*bg-white/);
    expect(cards[1]).not.toMatch(/<button[^>]*class="[^"]*bg-ex-(empty|done)\b/);
    expect(cards[1]).toContain('data-state-mark="empty"');
    expect(cards[2]).toContain('data-state-mark="done"');
  });

  it("marks every row card of a part of one matching question while its recording plays", () => {
    const who: ItemContent = {
      kind: "MATCHING",
      left: [
        { id: "l1", text: "Kinder brauchen feste Zeiten." },
        { id: "l2", text: "Ein Verbot macht das Handy interessanter." },
      ],
      right: [
        { id: "a", text: "Moderatorin" },
        { id: "b", text: "Herr Kunz" },
      ],
    };
    const it1 = item(1, "LISTENING", { content: who, prompt: "Wer sagt was?", stimulus: stimulus("c9", "LISTENING", "Diskussion", "A: Hallo."), teil: tag("W", "H4", "Wer sagt was?") });
    const h = intl(createElement(MatchCardRow, { item: it1, answer: undefined, disabled: false, playing: true, rowName: (i: number) => `Question 1.${i + 1}` }));
    expect(count(h, "data-match-card=")).toBe(2);
    expect(count(h, "data-playing-mark")).toBe(2);
    expect(h).toContain('aria-label="Question 1.1, playing now, Empty"');
  });
});

describe("pages outside a Teil part (pool level check and placement, course tests)", () => {
  it("a reading question of an exam without parts fills the window: its text and its question each scroll in a pane", () => {
    const items = [
      item(1, "READING", { content: MC, prompt: "Was macht Anna?", stimulus: stimulus("t3", "READING", "Annas Tag", "Anna arbeitet viel.") }),
      item(2, "READING", { content: MC, prompt: "Wann beginnt sie?", stimulus: stimulus("t3", "READING", "Annas Tag", "Anna arbeitet viel.") }),
    ];
    const html = render(state("READING", items, 2, null, null));
    expect(html).toContain("Frage 2 von 2");
    expect(html).not.toContain('data-role="reading-block"');
    expect(html).not.toContain('id="item-1"');
    // The Teil reading page's frame (user 2026-12-14: "every screen must be this understandable"), not the one page scroll.
    expect(html).not.toContain('data-role="split-row"');
    expect(count(html, 'data-role="cloze-page"')).toBe(1);
    expect(count(html, 'data-role="reading-question"')).toBe(1);
    expect(count(html, 'data-role="text-scroll"')).toBe(1);
    expect(count(html, 'data-role="question-scroll"')).toBe(1);
    expect(html.indexOf("Anna arbeitet viel.")).toBeLessThan(html.indexOf("Wann beginnt sie?"));
    // The text keeps its back anchor; the question needs no way back (the text is always in view).
    expect(html).toMatch(/<article[^>]*data-back-anchor="text-2"/);
    expect(html).not.toContain('data-back-for="text-2"');
    // The question is one card, yellow while open (colour rule 2026-12-15); the picked option is ink.
    const question = html.split('data-role="question-scroll"')[1];
    expect(question).toMatch(/^[^>]*><div class="rounded-\[14px\] border [^"]*border-ex-empty-line bg-ex-empty/);
    // The calm "more below" cue of the text pane, said in the screen's language (German on a question screen).
    expect(html).toContain("Der Text geht unten weiter");
  });

  it("a true/false question beside its text stands as its own rows, without a card around them", () => {
    const items = [item(1, "READING", { content: TF, prompt: "Richtig oder falsch?", stimulus: stimulus("t4", "READING", "Brief", "Lieber Max, ...") })];
    const html = render(state("READING", items, 1, null, null));
    const question = html.split('data-role="question-scroll"')[1];
    expect(question).toMatch(/^[^>]*><div class="rounded-\[14px\] px-0.5"/);
    expect(html).toContain("data-tfng-list");
  });

  it("a C-test fills the window: its text in one white card scrolling in its pane, the parts' box at the pane's foot", () => {
    const ctest: CandidateItem = {
      sequence: 1,
      section: "GRAMMAR",
      type: "GAP_FILL",
      prompt: "Ergänzen Sie die Wörter.\n\nIch bin 24 Jahre alt und arb{{g1}} in Köln. Das ist sch{{g2}}.",
      content: { kind: "GAP", attached: true, pool: ["eite", "ön", "eiten", "ö"], gaps: [{ id: "g1", choices: null }, { id: "g2", choices: null }] },
      stimulus: null,
      answer: null,
    };
    const html = render(state("GRAMMAR", [ctest], 1, null, null));
    expect(count(html, 'data-role="cloze-page"')).toBe(1);
    expect(count(html, 'data-role="gap-scroll"')).toBe(1);
    const pane = html.split('data-role="gap-scroll"')[1];
    expect(pane).toMatch(/^[^>]*><div class="rounded-\[14px\] border [^"]*border-ex-empty-line bg-ex-empty/);
    // The box sticks to the pane's own foot, not above the window's bottom bar.
    expect(pane).toMatch(/style="bottom:0(px)?"[^>]*data-role="gap-pool"/);
  });

  it("a sentence with a word-choice gap shows the words as buttons on its own page, never a drop-down", () => {
    const sentence: CandidateItem = {
      sequence: 1,
      section: "GRAMMAR",
      type: "GAP_FILL",
      prompt: "Jede Änderung dieses Vertrags bedarf {{g1}} Schriftform.",
      content: { kind: "GAP", gaps: [{ id: "g1", choices: ["die", "der", "zur", "in"] }] },
      stimulus: null,
      answer: null,
    };
    const html = render(state("GRAMMAR", [sentence], 1, null, null));
    expect(html).not.toContain("<select");
    expect(html).toContain("Wählen Sie das richtige Wort für die Lücke.");
    expect(html.split('data-role="gap-choices"')[1].match(/role="radio"/g)).toHaveLength(4);
  });

  it("a recording with its questions fills the window: the player column beside the questions as white cards", () => {
    const items = [
      item(1, "LISTENING", { content: TF, prompt: "Richtig oder falsch?", stimulus: stimulus("c1", "LISTENING", "Text 1", "A: Hallo.") }),
      item(2, "LISTENING", { content: MC, prompt: "Wohin?", stimulus: stimulus("c1", "LISTENING", "Text 1", "A: Hallo.") }),
    ];
    const html = render(state("LISTENING", items, 1, items, null));
    expect(count(html, "Ich habe die Fragen gelesen, Hören starten")).toBe(1);
    expect(html).not.toContain('data-role="clip-block"');
    expect(count(html.split('data-role="item-cards"')[1]?.split("</nav>")[0] ?? "", "data-card-state=")).toBe(2);
    expect(count(html, 'data-role="cloze-page"')).toBe(1);
    expect(count(html, 'data-role="listening-group"')).toBe(1);
    expect(count(html, 'data-role="player-column"')).toBe(1);
    expect(count(html, 'data-role="question-scroll"')).toBe(1);
    expect(count(html, 'data-role="question-card"')).toBe(2);
    // The player comes before the questions.
    expect(html.indexOf('data-role="player-column"')).toBeLessThan(html.indexOf('data-role="question-scroll"'));
  });
});
