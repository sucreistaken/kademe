import { renderToStaticMarkup } from "react-dom/server";
import { createElement, type ComponentProps } from "react";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it, vi } from "vitest";

// The page imports the save action (which imports the database) and the router: neither runs in a static render.
vi.mock("@/app/(manager)/exam/bank/teil-edit-actions", () => ({ saveTeilSetEditAction: async () => ({ ok: false, code: "BAD_INPUT" }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => undefined }) }));

import { managerMessagesFor, managerT } from "@/i18n/manager";
import type { EditItem, EditProblem, EditSet } from "@/lib/exam/teil/edit";
import { FORMAT_EXAMPLES, type BuiltFormat } from "@/lib/exam/teil/set-file.examples";
import type { ItemContent, ItemKey, ItemType } from "@/lib/exam/types";
import {
  choiceKey,
  clozeAnswer,
  clozeAnswerIndex,
  clozeChoiceText,
  draftOf,
  draftSet,
  gapAccepted,
  groupsOf,
  itemFields,
  matchKey,
  placeKey,
  problemLine,
  problemsByPlace,
  rowText,
  shortAccepted,
  spareWord,
  tfngOptions,
  withCard,
  type EditorProps,
} from "./model";
import { TeilSetEditor } from "./teil-editor";

const KEY_A = `bank/images/${"aa".repeat(8)}.webp`;

const item = (format: BuiltFormat, id = "it1", stimulusId: string | null = "st1"): EditItem => {
  const ex = FORMAT_EXAMPLES[format];
  return {
    id,
    stimulusId,
    type: ex.type as ItemType,
    skillTag: ex.skillTag,
    prompt: ex.prompt,
    content: structuredClone(ex.content) as ItemContent,
    key: structuredClone(ex.key) as ItemKey,
    rubric: (ex.rubric ?? null) as EditItem["rubric"],
  };
};

const base = (over: Partial<EditSet> = {}): EditSet => ({
  id: "6f1d3b8e-8f43-4a8c-9f0e-0a9a7c1e2b3d",
  key: "official/invented/lesen-1",
  version: 2,
  level: "B1",
  part: "L1",
  format: "MATCH",
  source: "OFFICIAL",
  instruction: "Lesen Sie die Anzeigen.",
  stimuli: [
    {
      id: "st1",
      title: "Anzeigen",
      body: "Anzeige A\nVerkaufe gebrauchtes Rad.\n\nAnzeige B\nWir tragen Kisten.",
      spoken: false,
      images: [{ storageKey: KEY_A, w: 640, h: 480, alt: "Ein Fahrrad", card: "Anzeige A" }],
      maxPlays: null,
      hasAudio: false,
      speakers: 0,
      audioDurationMs: null,
    },
  ],
  items: [item("MATCH")],
  ...over,
});

describe("which fields an item shows", () => {
  it("follows the format: choice, multi choice, statements, cloze, word bank, typed gaps, matching, short answer, task", () => {
    const fields = (f: BuiltFormat, over: Partial<EditItem> = {}) => itemFields({ ...item(f), ...over });
    expect(fields("MC3")).toBe("CHOICE");
    expect(fields("MC3", { type: "MULTI_CHOICE" })).toBe("MULTI_CHOICE");
    expect(fields("TFN")).toBe("TFNG");
    expect(fields("CLOZE_MC4")).toBe("CLOZE");
    expect(fields("WORDBANK")).toBe("WORDBANK");
    expect(fields("FORM")).toBe("TYPED_GAPS");
    expect(fields("MATCH")).toBe("MATCHING");
    expect(fields("SENTENCE_GAP")).toBe("MATCHING");
    expect(fields("SHORT")).toBe("SHORT");
    expect(fields("TEXT")).toBe("TASK");
    expect(fields("AUDIO")).toBe("TASK");
  });
});

describe("the draft", () => {
  it("starts as a copy of the stored version and reads back as an EditSet", () => {
    const b = base();
    const d = draftOf(b);
    (d.items[0].content as Extract<ItemContent, { kind: "MATCHING" }>).left[0].text = "geändert";
    expect((b.items[0].content as Extract<ItemContent, { kind: "MATCHING" }>).left[0].text).not.toBe("geändert");
    const set = draftSet(b, d);
    expect(set.items[0].content).toBe(d.items[0].content);
    expect(set.stimuli[0].spoken).toBe(false);
  });

  it("groups the questions under the text they read, a question without a text on its own", () => {
    const b = base({ stimuli: [...base().stimuli, { ...base().stimuli[0], id: "st2", images: [] }], items: [item("MATCH", "a"), item("MATCH", "b"), item("MC3", "c", "st2"), item("TEXT", "d", null)] });
    expect(groupsOf(b)).toEqual([
      { stimulus: 0, items: [0, 1] },
      { stimulus: 1, items: [2] },
      { stimulus: null, items: [3] },
    ]);
    expect(groupsOf(base({ items: [] }))).toEqual([{ stimulus: 0, items: [] }]);
    // Questions of a text that come back after another text's keep the text's fields in its first group.
    const two = base({ stimuli: [...base().stimuli, { ...base().stimuli[0], id: "st2", images: [] }], items: [item("MATCH", "a"), item("MC3", "b", "st2"), item("MATCH", "c")] });
    expect(groupsOf(two)).toEqual([
      { stimulus: 0, items: [0] },
      { stimulus: 1, items: [1] },
      { stimulus: 0, items: [2], again: true },
    ]);
  });
});

describe("key edits per format", () => {
  it("marks the correct option, one for a single choice and several for a multi choice", () => {
    const k: ItemKey = { kind: "CHOICE", correct: ["b"] };
    expect(choiceKey(k, "c", false)).toEqual({ kind: "CHOICE", correct: ["c"] });
    expect(choiceKey(k, "c", true)).toEqual({ kind: "CHOICE", correct: ["b", "c"] });
    expect(choiceKey({ kind: "CHOICE", correct: ["b", "c"] }, "b", true)).toEqual({ kind: "CHOICE", correct: ["c"] });
  });

  it("offers R / F, R / F / N and the Ja / Nein wording as the candidate sees them", () => {
    expect(tfngOptions({ kind: "TFNG", twoWay: true, statements: [] }).map(([v]) => v)).toEqual(["R", "F"]);
    expect(tfngOptions({ kind: "TFNG", statements: [] }).map(([, l]) => l)).toEqual(["Richtig", "Falsch", "Nicht im Text"]);
    expect(tfngOptions({ kind: "TFNG", wording: "JA_NEIN", statements: [] }).map(([, l]) => l)).toEqual(["Ja", "Nein", "Text sagt dazu nichts"]);
  });

  it("lets a cloze gap's answer follow its right choice when that choice's word changes", () => {
    const it = item("CLOZE_MC3");
    const r = clozeChoiceText(it.content, it.key, "g1", 0, "wurde");
    expect((r.content as Extract<ItemContent, { kind: "GAP" }>).gaps[0].choices).toEqual(["wurde", "bin", "habe"]);
    expect((r.key as Extract<ItemKey, { kind: "GAP" }>).answers.g1).toEqual(["wurde"]);
    // A wrong choice's word changes alone.
    const other = clozeChoiceText(it.content, it.key, "g1", 1, "ist");
    expect((other.key as Extract<ItemKey, { kind: "GAP" }>).answers.g1).toEqual(["war"]);
    expect(clozeAnswerIndex(it.content, it.key, "g2")).toBe(0);
    expect(clozeAnswerIndex(it.content, clozeAnswer(it.content, it.key, "g2", 2), "g2")).toBe(2);
  });

  it("splits accepted answers on |, keeps a word bank's pool size, sets a pair and a row text", () => {
    const form = item("FORM");
    expect((gapAccepted(form.key, "f4", " 24 | vierundzwanzig |  ") as Extract<ItemKey, { kind: "GAP" }>).answers.f4).toEqual(["24", "vierundzwanzig"]);
    expect(shortAccepted({ kind: "SHORT_TEXT", accepted: [] }, "Bahnhofstraße|Bahnhofstrasse")).toEqual({ kind: "SHORT_TEXT", accepted: ["Bahnhofstraße", "Bahnhofstrasse"] });
    const wb = item("WORDBANK").key;
    expect(spareWord(wb, 1, "blau")).toMatchObject({ distractors: ["Tisch", "blau", "morgen"] });
    expect(spareWord(wb, 9, "blau")).toBe(wb);
    expect(matchKey(item("MATCH").key, "l1", "r4")).toMatchObject({ pairs: { l1: "r4", l2: "r2", l3: "r3" } });
    const c = rowText(item("MATCH").content, "right", "r2", "B: Umzugshilfe");
    expect((c as Extract<ItemContent, { kind: "MATCHING" }>).right[1].text).toBe("B: Umzugshilfe");
  });

  it("puts a picture in a card or back above the text", () => {
    const img = { storageKey: KEY_A, w: 1, h: 1, alt: "x", card: "Anzeige A" };
    expect(withCard(img, "Anzeige B")).toEqual({ ...img, card: "Anzeige B" });
    expect(withCard(img, "")).toEqual({ storageKey: KEY_A, w: 1, h: 1, alt: "x" });
  });
});

describe("problems on the page", () => {
  const t = managerT("de");
  const tr = (key: string, values?: Record<string, string | number>) => t(`teilEditor.${key}` as never, values as never);
  const bank = (key: string, values?: Record<string, string | number>) => t(`bankTools.${key}` as never, values as never);

  it("files each problem at its place: the set, a text, a picture or a question", () => {
    const problems: EditProblem[] = [
      { code: "TEMPLATE", at: {}, message: "UNITS: x" },
      { code: "TEXT_EMPTY", at: { stimulus: "st1" } },
      { code: "PICTURE_ALT", at: { stimulus: "st1", image: KEY_A } },
      { code: "LOCKED", at: { item: "it1" } },
    ];
    const by = problemsByPlace(problems);
    expect([...by.keys()]).toEqual(["set", "stimulus:st1", `image:st1:${KEY_A}`, "item:it1"]);
    expect(placeKey({ item: "it1", stimulus: "st1" })).toBe("item:it1");
  });

  it("says each problem in the panel's language, an item rule with the bank's sentence", () => {
    expect(problemLine(tr, bank, { code: "WORDS", at: { stimulus: "st1" }, n: 30, min: 50, max: 90, label: null, total: false })).toBe("Der Text hat 30 Wörter; dieser Teil verlangt 50 bis 90.");
    expect(problemLine(tr, bank, { code: "WORDS", at: {}, n: 300, min: 400, max: 650, label: null, total: true })).toContain("zusammen 300 Wörter");
    expect(problemLine(tr, bank, { code: "PICTURE_CARD", at: {}, card: "Text 9" })).toContain("„Text 9“");
    expect(problemLine(tr, bank, { code: "GAP_MARKERS", at: {} })).toContain("Lückenmarken");
    expect(problemLine(tr, bank, { code: "ITEM", at: {}, problem: { code: "SHORT_NO_ANSWER" } })).toBe(t("bankTools.p_SHORT_NO_ANSWER" as never));
  });
});

describe("the editor page", () => {
  const props: EditorProps = {
    base: base(),
    heading: "B1 · Lesen 1",
    sub: "eşleştirme · resmi · Sürüm 2",
    title: "Lesen 1: Anzeigen",
    pictures: { [KEY_A]: "https://signed/a.webp" },
    backHref: "/exam/bank/teil/6f1d3b8e-8f43-4a8c-9f0e-0a9a7c1e2b3d",
    nextVersion: 3,
  };
  const render = (p: EditorProps, locale: "tr" | "de" = "de") =>
    renderToStaticMarkup(
      createElement(
        NextIntlClientProvider,
        // The children go as createElement's third argument (react/no-children-prop), which the props type does not see.
        { locale, messages: managerMessagesFor(locale), timeZone: "Europe/Istanbul" } as unknown as ComponentProps<typeof NextIntlClientProvider>,
        createElement(TeilSetEditor, p),
      ),
    );

  it("shows the text with its preview drawn as the candidate's cards, its picture placed in its card, and the questions' keys", () => {
    const html = render(props);
    expect(html).toContain("Set bearbeiten");
    expect(html).toContain("So sieht es die Prüfungsperson");
    // PassageBody draws "Anzeige A" and "Anzeige B" as lettered cards.
    expect(html.match(/rounded-\[22px\] border-2/g)?.length).toBe(2);
    // The picture sits inside its card (no separate "in card" list): after the card's heading, before the next card.
    expect(html).not.toContain("In der Karte „Anzeige A“");
    const previewFrom = html.indexOf('data-role="passage-card"');
    const firstCard = html.slice(previewFrom, html.indexOf('data-role="passage-card"', previewFrom + 1));
    expect(firstCard).toContain('src="https://signed/a.webp"');
    expect(html).toContain('<option value="Anzeige A" lang="de" selected="">Anzeige A</option>');
    // Every row's target is a select with the key chosen.
    expect(html).toMatch(/<option value="r1" lang="de" selected="">A · /);
    expect(html).toContain("Als Version 3 speichern");
    // Nothing changed yet: the one button waits and says why.
    expect(html.match(/<button[^>]*id="te-save"[^>]*>/)?.[0]).toContain('disabled=""');
    expect(html).toContain("Noch keine Änderung.");
  });

  it("names a problem under its field and keeps the save waiting with it", () => {
    // An AI set keeps nothing its stored version had: a pair to a target that is not one is the bank's rule.
    const broken = base({ source: "AI", items: [{ ...item("MATCH"), key: { kind: "MATCHING", pairs: { l1: "r9", l2: "r2", l3: "r3" } } }] });
    const html = render({ ...props, base: broken }, "tr");
    expect(html).toMatch(/Önce düzeltilecek: [0-9]/);
    expect(html).toContain(managerT("tr")("bankTools.p_MATCH_ROW_NO_TARGET" as never, { n: 1, ids: "l1", detail: "" } as never));
    expect(html.match(/<button[^>]*id="te-save"[^>]*>/)?.[0]).toContain('disabled=""');
  });

  it("keeps a recording's transcript out of the form", () => {
    const listening = base({
      part: "H2",
      stimuli: [{ ...base().stimuli[0], spoken: true, hasAudio: true, speakers: 2, images: [], body: "A: Hallo.\nB: Tag." }],
    });
    const html = render({ ...props, base: listening });
    expect(html).toContain("Aufnahme und Transkript werden hier nicht geändert.");
    expect(html).not.toContain('id="te-s0-body"');
  });
});
