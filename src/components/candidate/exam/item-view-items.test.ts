import { describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("@/i18n/candidate-client", () => ({
  useT: () => (key: string, values?: Record<string, unknown>) => (values ? `${key}(${Object.values(values).join(",")})` : key),
}));

import type { CandidateItem } from "@/lib/exam/safe";
import type { ItemAnswer } from "@/lib/exam/types";
import { ItemView, hasAnyAnswer, poolPlacement, toggleTick, withMatch } from "./ItemView";

const render = (item: CandidateItem, answer: ItemAnswer = {}) =>
  renderToStaticMarkup(createElement(ItemView, { item, answer, onChange: () => {} }));

/** Every radio group in the markup, as the HTML between its opening tag and the next group. */
const groups = (html: string) => html.split('role="radiogroup"').slice(1);

function matchingItem(right: Array<{ id: string; text: string }>): CandidateItem {
  return {
    sequence: 1,
    section: "READING",
    type: "MATCHING",
    prompt: "Welche Anzeige passt?",
    content: {
      kind: "MATCHING",
      left: [
        { id: "l1", text: "Sie suchen einen Sprachkurs." },
        { id: "l2", text: "Sie möchten ein Fahrrad kaufen." },
        { id: "l3", text: "Sie suchen eine Wohnung." },
      ],
      right,
    },
    stimulus: null,
    answer: null,
  };
}

const sentences = matchingItem([
  { id: "ox1111", text: "Das spart Zeit und Geld." },
  { id: "ox2222", text: "Niemand hatte damit gerechnet." },
  { id: "ox3333", text: "Am Ende waren alle zufrieden." },
]);

describe("matching items", () => {
  it("removes a cleared row instead of storing an empty value", () => {
    expect(withMatch({ l1: "ox1111", l2: "ox2222" }, "l1", null)).toEqual({ l2: "ox2222" });
    expect(withMatch(undefined, "l1", "ox1111")).toEqual({ l1: "ox1111" });
    expect(withMatch({ l1: "ox1111" }, "l1", "")).toEqual({});
    expect(hasAnyAnswer(sentences, { matches: withMatch({ l1: "ox1111" }, "l1", null) })).toBe(false);
    expect(hasAnyAnswer(sentences, { matches: { l1: "" } })).toBe(false);
  });

  it("moves a target to the row picked when each target is used once (text insertion), and shares it otherwise", () => {
    expect(withMatch({ l1: "ox1111", l2: "ox2222" }, "l2", "ox1111", true)).toEqual({ l2: "ox1111" });
    expect(withMatch({ l1: "ox1111" }, "l1", "ox1111", true)).toEqual({ l1: "ox1111" });
    expect(withMatch({ l1: "ox1111" }, "l2", "ox1111")).toEqual({ l1: "ox1111", l2: "ox1111" });
    // Clearing never touches another row.
    expect(withMatch({ l1: "ox1111", l2: "ox1111" }, "l1", null, true)).toEqual({ l2: "ox1111" });
  });
});

function tfngItem(section: "READING" | "LISTENING"): CandidateItem {
  return {
    sequence: 1,
    section,
    type: "TRUE_FALSE_NG",
    prompt: "Richtig (R), falsch (F) oder nicht im Text (NG)?",
    content: {
      kind: "TFNG",
      statements: [
        { id: "s1", text: "Der Kurs beginnt am Montag." },
        { id: "s2", text: "Der Kurs kostet nichts." },
      ],
    },
    stimulus: null,
    answer: null,
  };
}

describe("hidePrompt", () => {
  const withHidden = (item: CandidateItem) =>
    renderToStaticMarkup(createElement(ItemView, { item, answer: {}, onChange: () => {}, hidePrompt: true }));

  it("leaves out the prompt in TFNG and MATCHING, and keeps it by default", () => {
    const tf = tfngItem("LISTENING");
    expect(render(tf)).toContain("Richtig (R), falsch (F) oder nicht im Text (NG)?");
    expect(withHidden(tf)).not.toContain("nicht im Text (NG)");
    expect(withHidden(tf)).toContain("Der Kurs beginnt am Montag.");
    expect(render(sentences)).toContain("Welche Anzeige passt?");
    expect(withHidden(sentences)).not.toContain("Welche Anzeige passt?");
    // The German note on how to answer goes with the prompt.
    expect(render(sentences)).toContain("Wählen Sie für jede Nummer die passende Antwort.");
    expect(withHidden(sentences)).not.toContain("Wählen Sie für jede Nummer");
  });

  it("keeps a choice group labelled for screen readers when the prompt is hidden", () => {
    const choice: CandidateItem = {
      sequence: 1,
      section: "LISTENING",
      type: "SINGLE_CHOICE",
      prompt: "Was ist richtig?",
      content: { kind: "CHOICE", multiple: false, options: [{ id: "a", text: "Eins" }, { id: "b", text: "Zwei" }] },
      stimulus: null,
      answer: null,
    };
    const html = withHidden(choice);
    const id = html.match(/aria-labelledby="([^"]+)"/)?.[1];
    expect(html).toContain(`id="${id}"`);
    expect(html).toContain("sr-only");
    expect(html).not.toContain("pickOne");
  });
});

describe("true / false / not given", () => {
  it("puts the German words on the buttons, in reading and listening alike", () => {
    for (const section of ["READING", "LISTENING"] as const) {
      const html = render(tfngItem(section));
      for (const word of ["Richtig", "Falsch", "Nicht im Text"]) {
        expect(html).toMatch(new RegExp(`lang="de"[^>]*>${word}</button>`));
      }
    }
  });

  it("shows Ja / Nein / Text sagt dazu nichts for Ja/Nein items, and drops the third for two-way ones", () => {
    const base = tfngItem("READING");
    if (base.content.kind !== "TFNG") throw new Error("not tfng");
    const ja: CandidateItem = { ...base, content: { ...base.content, wording: "JA_NEIN" } };
    const html = render(ja);
    for (const word of ["Ja", "Nein", "Text sagt dazu nichts"]) expect(html).toMatch(new RegExp(`lang="de"[^>]*>${word}</button>`));
    expect(html).not.toContain(">Richtig<");
    const two: CandidateItem = { ...base, content: { ...base.content, wording: "JA_NEIN", twoWay: true } };
    expect(render(two)).not.toContain("Text sagt dazu nichts");
    expect(render(two)).toContain(">Nein</button>");
  });

  it("labels each statement's group by the statement and keeps one tab stop", () => {
    const html = render(tfngItem("READING"), { tfng: { s2: "F" } });
    const gs = groups(html).map((g) => g.split("</div>")[0]);
    expect(gs).toHaveLength(2);
    for (const [i, text] of ["Der Kurs beginnt am Montag.", "Der Kurs kostet nichts."].entries()) {
      const id = gs[i].match(/^ aria-labelledby="([^"]+)"/)?.[1];
      expect(html).toContain(`id="${id}" lang="de" class="text-[16px] leading-[1.45] text-ex-ink">${text}</p>`);
      expect(gs[i].match(/tabindex="0"/g)).toHaveLength(1);
    }
    expect(gs[1]).toMatch(/aria-checked="true" lang="de" tabindex="0"[^>]*>Falsch<\/button>/);
  });
});

describe("gap labels", () => {
  it("names each gap by its position and uses a 16px font", () => {
    const item: CandidateItem = {
      sequence: 1,
      section: "GRAMMAR",
      type: "GAP_FILL",
      prompt: "Ich fahre {{g1}} Bus und warte {{g2}} dich.",
      content: { kind: "GAP", gaps: [{ id: "g1", choices: ["mit dem", "mit den"] }, { id: "g2", choices: null }] },
      stimulus: null,
      answer: null,
    };
    const html = render(item);
    expect(html).toMatch(/<select aria-label="gapLabel\(1\)"[^>]*text-\[16px\]/);
    expect(html).toMatch(/<input[^>]*aria-label="gapLabel\(2\)"[^>]*text-\[16px\]/);
  });
});

describe("C-test word-part pool", () => {
  const ctest = (pool?: string[]): CandidateItem => ({
    sequence: 1,
    section: "GRAMMAR",
    type: "GAP_FILL",
    prompt: "Ergänzen Sie.\n\nIch bin 24 Jahre alt und arb{{g1}} in Köln. Das ist sch{{g2}}.",
    content: {
      kind: "GAP",
      attached: true,
      gaps: [
        { id: "g1", choices: null },
        { id: "g2", choices: null },
      ],
      ...(pool ? { pool } : {}),
    },
    stimulus: null,
    answer: null,
  });
  const pool = ["eite", "ön", "eiten", "ö"];
  const chips = (html: string) =>
    [...html.matchAll(/<button type="button" lang="de"[^>]*cursor-grab[^>]*>([^<]*)<\/button>/g)].map((m) => m[1]);

  it("draws empty slots after the stems and every chip in the pool, with no inputs or umlaut bar", () => {
    const html = render(ctest(pool));
    expect(html).not.toContain("<input");
    expect(html).not.toContain("umlautBar");
    // The German pool instruction says it; no second Turkish line.
    expect(html).not.toContain("ctestHint");
    expect(html).toContain('aria-label="ctestPool"');
    expect(html).toMatch(/arb<button[^>]*aria-label="gapLabel\(1\): gapEmpty"/);
    expect(chips(html)).toEqual(pool);
  });

  it("gives every slot the same width, from the longest chip, whatever the stem", () => {
    const html = render(ctest(pool));
    const widths = [...html.matchAll(/data-gap-slot="[^"]+"[^>]*style="min-width:([^"]+)"/g)].map((m) => m[1]);
    expect(widths).toEqual(["7ch", "7ch"]);
    const short = render(ctest(["a", "b"]));
    expect([...short.matchAll(/style="min-width:([^"]+)"/g)].map((m) => m[1])).toEqual(["6ch", "6ch"]);
  });

  it("shows a placed chip in its slot and takes it out of the pool", () => {
    const html = render(ctest(pool), { gaps: { g2: "ön" } });
    expect(html).toMatch(/aria-label="gapLabel\(2\): ön"[^>]*>ön<\/button>/);
    expect(chips(html)).toEqual(["eite", "eiten", "ö"]);
  });

  it("tracks duplicate chips by index", () => {
    const html = render(ctest(["en", "en", "er"]), { gaps: { g1: "en" } });
    expect(chips(html)).toEqual(["en", "er"]);
  });

  it("shows an old typed answer that is not in the pool, and keeps the whole pool", () => {
    const html = render(ctest(pool), { gaps: { g1: "eit" } });
    expect(html).toMatch(/aria-label="gapLabel\(1\): eit"[^>]*>eit<\/button>/);
    expect(chips(html)).toEqual(pool);
  });

  it("falls back to typing when no pool was sent", () => {
    expect(render(ctest())).toContain("<input");
  });

  it("rebuilds placement from saved strings, first unused equal entry first", () => {
    const { used, at } = poolPlacement(["en", "er", "en"], ["g1", "g2", "g3"], { g1: "en", g2: "en", g3: "xx" });
    expect([...used].sort()).toEqual([0, 2]);
    expect(at.get("g1")).toBe(0);
    expect(at.get("g2")).toBe(2);
    expect(at.has("g3")).toBe(false);
  });
});

/** The opening tags of every element with this role. */
const openingTags = (html: string, role: string) => [...html.matchAll(new RegExp(`<[a-z]+[^>]*role="${role}"[^>]*>`, "g"))].map((m) => m[0]);

describe("German answer groups stay left to right on an Arabic page (the [dir=rtl] [lang=de] rule needs lang=\"de\" on the group)", () => {
  it("multiple-choice options are one German group", () => {
    const choice: CandidateItem = {
      sequence: 1,
      section: "READING",
      type: "SINGLE_CHOICE",
      prompt: "Was ist richtig?",
      content: { kind: "CHOICE", multiple: false, options: [{ id: "a", text: "Eins" }, { id: "b", text: "Zwei" }] },
      stimulus: null,
      answer: null,
    };
    const tags = openingTags(render(choice), "radiogroup");
    expect(tags).toHaveLength(1);
    expect(tags[0]).toContain('lang="de"');
  });

  it("each true/false statement and its answer buttons sit in one German row", () => {
    const html = render(tfngItem("READING"));
    // The row is a white card; the state sits on the small number chip and the answer buttons (colour rule 2026-12-14).
    expect(html.match(/<li[^>]*lang="de"[^>]*class="flex [^"]*rounded-\[14px\] border [^"]*bg-white/g)).toHaveLength(2);
    expect(html).not.toMatch(/<li[^>]*bg-ex-(empty|done)/);
    expect(html.match(/role="radio"[^>]*bg-ex-empty/g)?.length).toBeGreaterThan(0);
    expect(openingTags(html, "radiogroup")).toHaveLength(2);
  });

  it("a matching row is left to right, with only its statement and chosen text German (the button's words are the page's language)", () => {
    const html = render(sentences, { matches: { l1: "ox1111" } });
    const rows = [...html.matchAll(/<li[^>]*data-match-row="[^"]+"[^>]*>/g)].map((m) => m[0]);
    expect(rows).toHaveLength(3);
    for (const row of rows) {
      expect(row).toContain('dir="ltr"');
      expect(row).not.toContain('lang="de"');
    }
    expect(html).toMatch(/<p id="[^"]+" lang="de"[^>]*>Sie suchen einen Sprachkurs\.<\/p>/);
    expect(html).toMatch(/<span lang="de" class="min-w-0 flex-1 truncate font-semibold">Das spart Zeit und Geld\.<\/span>/);
  });
});

describe("tick n multiple choice", () => {
  const multi = (pick?: number): CandidateItem => ({
    sequence: 1,
    section: "LISTENING",
    type: "MULTI_CHOICE",
    prompt: "Was passt zum Text?",
    content: {
      kind: "CHOICE",
      multiple: true,
      options: ["a", "b", "c", "d", "e"].map((id) => ({ id, text: `Option ${id}` })),
      ...(pick ? { pick } : {}),
    },
    stimulus: null,
    answer: null,
  });

  it("says how many to tick and counts live", () => {
    const html = render(multi(3), { choiceIds: ["a", "c"] });
    expect(html).toContain("Kreuzen Sie 3 Antworten an.");
    expect(html).toMatch(/aria-live="polite"[^>]*>2\/3</);
    expect(html).not.toContain("pickMany");
  });

  it("keeps today's hint and no counter without pick", () => {
    const html = render(multi());
    expect(html).toContain("pickMany");
    expect(html).not.toContain("aria-live");
    expect(html).not.toContain("Kreuzen Sie");
  });

  it("blocks an extra tick once full and always allows unticking", () => {
    expect(toggleTick(["a", "b"], "c", 3)).toEqual(["a", "b", "c"]);
    const full = ["a", "b", "c"];
    expect(toggleTick(full, "d", 3)).toBe(full);
    expect(toggleTick(full, "b", 3)).toEqual(["a", "c"]);
    expect(toggleTick(full, "d")).toEqual(["a", "b", "c", "d"]);
  });
});

describe("open cloze", () => {
  const open: CandidateItem = {
    sequence: 1,
    section: "GRAMMAR",
    type: "GAP_FILL",
    prompt: "Lesen Sie den Text. Schreiben Sie in jede Lücke ein passendes Wort.\n\nEin Regentag\n\nHeute regnet es. Wir bleiben zu Hause, {{g1}} es regnet. Am Abend schlafen wir.",
    content: { kind: "GAP", gaps: [{ id: "g1", choices: null }], open: true },
    stimulus: null,
    answer: null,
  };

  it("heads the text with its title and draws one typed input per gap, no pool and no select", () => {
    const html = render(open, { gaps: { g1: "weil" } });
    expect(html).toContain(">Ein Regentag</h3>");
    expect(html).toMatch(/<input[^>]*value="weil"/);
    expect(html).not.toContain("<select");
    expect(html).not.toContain("wordPool");
    expect(html).toContain("Wir bleiben zu Hause,");
  });

  it("gives every empty gap the same width whatever the answer", () => {
    const two: CandidateItem = { ...open, content: { kind: "GAP", gaps: [{ id: "g1", choices: null }, { id: "g2", choices: null }], open: true }, prompt: open.prompt.replace("Am Abend", "{{g2}} Abend") };
    const sizes = [...render(two).matchAll(/size="(\d+)"/g)].map((m) => m[1]);
    expect(sizes).toEqual(["10", "10"]);
  });
});
