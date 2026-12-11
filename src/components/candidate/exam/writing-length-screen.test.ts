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

import { CANDIDATE_LOCALES } from "@/i18n/locale";
import type { CandidateItem } from "@/lib/exam/safe";
import { WritingItem } from "./ItemView";
import { TaskExpectations } from "./TaskExpectations";

type Length = { minWords?: number; maxWords?: number; aboutWords?: number };

const SHAPES: Array<[string, Length]> = [
  ["range", { minWords: 40, maxWords: 60 }],
  ["minimum only", { minWords: 150 }],
  ["about N", { aboutWords: 80 }],
  ["no length", {}],
];

const box = (length: Length) => renderToStaticMarkup(createElement(TaskExpectations, { section: "WRITING", ...length }));

const writingItem = (length: Length): CandidateItem =>
  ({
    sequence: 1,
    section: "WRITING",
    type: "WRITING_PROMPT",
    prompt: "Schreiben Sie eine E-Mail an Ihre Freundin.",
    content: { kind: "WRITING", ...length },
    stimulus: null,
    answer: null,
  }) as CandidateItem;

const plain = (html: string) => html.replace(/<!-- -->/g, "").replace(/<[^>]*>/g, " ");

/** The word count under the box: [html, "text-muted" when it is quiet (outside the length) else "text-ink", its text]. */
const counter = (length: Length, text: string) => {
  const html = renderToStaticMarkup(createElement(WritingItem, { item: writingItem(length), answer: { text }, onChange: () => {}, disabled: false }));
  const m = html.match(/<span [^>]*class="([^"]*)" data-role="word-count">([\s\S]*?)<\/span><\/div>/);
  if (!m) return [];
  return [m[0], m[1].includes("bg-canvas") ? "text-muted" : "text-ink", plain(m[2]).replace(/\s+/g, " ").replace(/ ·/, " ·").trim()];
};

describe("a writing task's length on the candidate screen", () => {
  it.each(CANDIDATE_LOCALES)("%s: says each length with its number and no raw placeholder", (locale) => {
    current.locale = locale;
    for (const [name, length] of SHAPES) {
      const text = plain(box(length));
      expect(text, name).not.toMatch(/[{}]|undefined|NaN/);
      for (const n of Object.values(length)) expect(text, name).toContain(String(n));
      const [, , count] = counter(length, "eins zwei drei");
      expect(plain(count ?? ""), name).not.toMatch(/[{}]|undefined|NaN/);
      for (const n of Object.values(length)) expect(plain(count ?? ""), name).toContain(String(n));
    }
  });

  it("says the length line only when the task gives a length", () => {
    current.locale = "en";
    expect(plain(box({ minWords: 40, maxWords: 60 }))).toContain("Length: 40 to 60 words");
    expect(plain(box({ minWords: 150 }))).toContain("Length: at least 150 words");
    expect(plain(box({ aboutWords: 80 }))).toContain("Length: about 80 words");
    const none = box({});
    expect(none).not.toContain("Length");
    expect(none).toContain('data-role="assessment"');
  });

  it("counts against the length and goes quiet only outside a range or below a minimum", () => {
    current.locale = "en";
    const three = "eins zwei drei";
    expect(counter({ minWords: 40, maxWords: 60 }, three).slice(1)).toEqual(["text-muted", "3 words · 40 to 60 words"]);
    expect(counter({ minWords: 2, maxWords: 20 }, three)[1]).toBe("text-ink");
    expect(plain(counter({ minWords: 150 }, three)[2] ?? "")).toBe("3 words · at least 150 words");
    expect(counter({ minWords: 150 }, three)[1]).toBe("text-muted");
    expect(counter({ minWords: 3 }, three)[1]).toBe("text-ink");
    expect(plain(counter({ aboutWords: 80 }, three)[2] ?? "")).toBe("3 words · about 80 words");
    expect(counter({ aboutWords: 80 }, three)[1]).toBe("text-ink");
    expect(counter({}, three).slice(1)).toEqual(["text-ink", "3 words"]);
  });
});
