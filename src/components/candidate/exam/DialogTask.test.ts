import { createElement, type ComponentProps, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => undefined, refresh: () => undefined }) }));

import { CandidateIntl } from "@/components/candidate/Intl";
import { INITIAL_WARMUP } from "@/components/candidate/exam/warmup/warmup-state";
import { candidateT } from "@/i18n/candidate";
import { CANDIDATE_LOCALES, type CandidateLocale } from "@/i18n/locale";
import type { CandidateState, SectionSummary } from "@/lib/exam-flow";
import { mulberry32 } from "@/lib/exam/adaptive";
import { makePresentation, toCandidateItem, type CandidateItem } from "@/lib/exam/safe";
import { DIALOG_SET_EXAMPLE } from "@/lib/exam/teil/set-file.examples";
import type { DialogKey, ItemAnswer, ItemContent, ItemKey, ItemSnapshot } from "@/lib/exam/types";
import { DialogPanel, DialogTypedFallback } from "./DialogTask";
import { initialDialogFlow, type DialogFlow } from "./dialog-flow";
import { ImageSrcContext } from "./ExamImage";
import { hasAnyAnswer } from "./ItemView";
import { SpeakingItem } from "./MediaItems";
import { SectionIntro } from "./SectionIntro";

/*
 * The dialogue screen (plan 2026-12-04 step 6, P3.3 and P3.4), rendered with the real dictionaries in every candidate
 * language. The task is the docs' invented example set.
 */

const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#x27;");

const inLocale = (locale: CandidateLocale, node: ReactElement) =>
  renderToStaticMarkup(
    createElement(
      CandidateIntl,
      { locale, timeZone: "UTC" } as ComponentProps<typeof CandidateIntl>,
      createElement(ImageSrcContext.Provider, { value: { token: "tok", position: 5 } }, node),
    ),
  );

const example = DIALOG_SET_EXAMPLE.items[0];
const key = example.key as DialogKey;

function served(answer: ItemAnswer | null = null, level: "A2" | "B1" = "A2"): CandidateItem {
  const snap: ItemSnapshot = {
    id: "item-x",
    section: "SPEAKING",
    level,
    difficulty: 0,
    type: "SPEAKING_PROMPT",
    skillTag: example.skillTag,
    stimulusId: null,
    orderInStimulus: 0,
    prompt: example.prompt,
    content: example.content as ItemContent,
    key: example.key as ItemKey,
    rubric: example.rubric,
    points: 1,
    stimulus: null,
    teil: { setId: "s", setKey: DIALOG_SET_EXAMPLE.key, source: "AI", title: DIALOG_SET_EXAMPLE.title, instruction: DIALOG_SET_EXAMPLE.instruction, order: 3, part: "S3", format: "DIALOG" },
  };
  return toCandidateItem(snap, makePresentation(snap, mulberry32(2)), answer, 6, { maxPlays: 2, takesUsed: 0 });
}

/** Every line and rule phrase of the script: none of them may ever be on the page (outside the text-line case). */
const SCRIPT = key.turns.flatMap((t) => [t.line.say, ...(t.alt ? [t.alt.line.say, ...t.alt.when.any, ...(t.alt.when.none ?? [])] : [])]);

const filledButtons = (html: string) => [...html.matchAll(/<button[^>]*class="[^"]*\bbg-ex-yellow\b[^"]*"[^>]*>[^]*?<\/button>/g)].map((m) => m[0]);
const allButtons = (html: string) => [...html.matchAll(/<button[^>]*>[^]*?<\/button>/g)].map((m) => m[0]);

/** The page's visible words (tags dropped): a rule phrase such as "auto" must be looked for there, not in class names. */
const visibleText = (html: string) => html.replace(/<[^>]+>/g, " ");

function expectClean(html: string, locale: CandidateLocale) {
  expect(html, locale).not.toContain("teilDialog.");
  expect(html, locale).not.toContain("\u2014");
  const text = visibleText(html).toLowerCase();
  for (const s of SCRIPT) expect(text, `${locale}: ${s}`).not.toContain(escape(s).toLowerCase());
}

/** The task's first sentence (the card lays the prompt out in blocks). */
const FIRST_SENTENCE = "Sie möchten mit Ihrem Freund Jonas am Wochenende einen Ausflug machen.";

/** The `lang` of the nearest element before `needle` that names one. */
const langAt = (html: string, needle: string) => [...html.slice(0, html.indexOf(needle)).matchAll(/lang="(\w+)"/g)].at(-1)?.[1];

describe("a dialogue task while preparing", () => {
  it.each(CANDIDATE_LOCALES)("%s: says what this part is, shows the German card and offers one button to begin", (locale) => {
    const t = candidateT(locale);
    const html = inLocale(locale, createElement(SpeakingItem, { token: "tok", sectionPosition: 5, item: served(), answer: {}, onChange: () => {}, engine: null }));
    expect(html).toContain('data-role="dialog-info"');
    expect(html).toContain(escape(t("teilDialog.info")));
    expect(html).toContain(escape(FIRST_SENTENCE));
    expect(langAt(html, escape(FIRST_SENTENCE))).toBe("de");
    for (const p of example.rubric.studentPoints) expect(html).toContain(escape(p));
    expect(html).toContain('data-dialog-phase="PREPARE"');
    expect(html).not.toContain("data-speaking-phase");
    const filled = filledButtons(html);
    expect(filled).toHaveLength(1);
    expect(filled[0]).toContain(escape(t("teilDialog.begin")));
    expect(html).toContain(escape(t("teilDialog.prepareHint")));
    expect(html).toContain(escape(t("teilDialog.prepareTitle")));
    expect(html).toContain(escape(t("exam.speakingPrepareLabel")));
    expect(html).toContain(">1:00<");
    expect(html).toContain(escape(t("teilDialog.times", { think: t("teilExam.durSeconds", { n: 60 }), turns: 5, answer: t("teilExam.durSeconds", { n: 30 }) })));
    expect(html).toContain(escape(t("teilDialog.assessInteraction")));
    // Five turns ahead, none begun.
    expect(html.match(/data-state="todo"/g)).toHaveLength(5);
    // The conversation is empty and says who starts it; the points are a box of their own.
    expect(html).toContain('data-role="dialog-empty"');
    expect(html).toContain(escape(t("teilDialog.emptyThread", { partner: "Jonas" })));
    expect(html).toContain(escape(t("teilDialog.pointsTitle", { n: example.rubric.studentPoints.length })));
    // The task is open while preparing (the narrow-screen toggle says "Hide").
    expect(html).toMatch(/<button type="button" aria-expanded="true"[^>]*data-role="dialog-task-toggle"/);
    expect(html).toContain(escape(t("teilDialog.hideTask")));
    // The camera is a small picture in the card's corner.
    expect(html).toContain('data-role="dialog-camera"');
    expectClean(html, locale);
  });

  it("shows the Redemittel card on a B1 dialogue and not on an A2 one", () => {
    const render = (level: "A2" | "B1") =>
      inLocale("tr", createElement(SpeakingItem, { token: "tok", sectionPosition: 5, item: served(null, level), answer: {}, onChange: () => {}, engine: null }));
    const b1 = render("B1");
    expect(b1).toContain('data-role="dialog-redemittel"');
    expect(b1).toContain("Ich schlage vor, dass wir …");
    expect(b1).toContain("Vorschlagen");
    expect(langAt(b1, "Ich schlage vor")).toBe("de");
    expect(b1.indexOf('data-role="dialog-redemittel"')).toBeGreaterThan(b1.indexOf('data-role="dialog-points"'));
    expect(render("A2")).not.toContain('data-role="dialog-redemittel"');
  });

  it("puts the German card in German and the explanation in the candidate's language", () => {
    const html = inLocale("tr", createElement(SpeakingItem, { token: "tok", sectionPosition: 5, item: served(), answer: {}, onChange: () => {}, engine: null }));
    expect(html).toContain("Resmî sınavda bu bölümde bir kişiyle konuşursunuz.");
    expect(html).toContain("Konuşmayı başlat");
    expect(langAt(html, escape(FIRST_SENTENCE))).toBe("de");
    // The explanation is not marked German: it is read in the page's own language.
    expect(html).toMatch(/<section aria-label="[^"]*" class="[^"]*" data-role="dialog-info">/);
  });

  it("resumes without the preparation after a reload in the middle, and ends when every turn is closed", () => {
    const resumed = inLocale(
      "en",
      createElement(SpeakingItem, { token: "tok", sectionPosition: 5, item: served({ turns: [{ mediaAssetId: "m0" }, { closedEmpty: true }] }), answer: {}, onChange: () => {}, engine: null }),
    );
    expect(resumed).toContain('data-dialog-phase="LOADING"');
    expect(resumed).toContain("Turn 3 of 5");
    expect(resumed).not.toContain('data-role="dialog-info"');
    expect(filledButtons(resumed)).toHaveLength(0);
    // The two closed turns are one "saved" line; the task is folded on a narrow screen once the conversation runs.
    expect(resumed).toContain("Your earlier answers are saved.");
    expect(resumed).toContain("Jonas is thinking …");
    expect(resumed).toMatch(/aria-expanded="false"[^>]*data-role="dialog-task-toggle"/);
    expect(resumed).toMatch(/class="max-lg:hidden" data-role="dialog-task"/);
    const closed: ItemAnswer = { turns: [{ mediaAssetId: "a" }, { closedEmpty: true }, { text: "Ja." }, { mediaAssetId: "b" }, { mediaAssetId: "c" }] };
    const done = inLocale("en", createElement(SpeakingItem, { token: "tok", sectionPosition: 5, item: served(closed), answer: {}, onChange: () => {}, engine: null }));
    expect(done).toContain('data-dialog-phase="DONE"');
    expect(done).toContain("Conversation finished");
    expect(done.match(/data-state="done"/g)).toHaveLength(5);
  });
});

const video = createElement("video");
const at = (phase: DialogFlow["phase"], extra: Partial<DialogFlow> = {}): DialogFlow => ({ ...initialDialogFlow({ turns: 5, next: 0 }, 0), phase, turn: 1, ...extra });
const panel = (locale: CandidateLocale, flow: DialogFlow, extra: Partial<ComponentProps<typeof DialogPanel>> = {}) =>
  inLocale(locale, createElement(DialogPanel, { flow, partner: "Jonas", leftMs: 24_000, totalMs: 30_000, video, ...extra }));

describe("the dialogue panel, one phase at a time", () => {
  it.each(CANDIDATE_LOCALES)("%s: never shows more than one filled button, and every text is translated", (locale) => {
    const flows: Array<[DialogFlow, Partial<ComponentProps<typeof DialogPanel>>]> = [
      [at("PREPARE", { turn: 0 }), {}],
      [at("LOADING", { turn: 0 }), {}],
      [at("LOADING"), {}],
      [at("LOADING", { error: "LINE", failedLoad: true }), {}],
      [at("LISTENING"), {}],
      [at("LISTENING"), { blocked: true }],
      [at("ANSWERING"), {}],
      [at("ANSWERING", { live: true }), {}],
      [at("ANSWERING", { live: true }), { canEnd: true }],
      [at("ANSWERING", { live: true, heard: true }), { canEnd: true }],
      [at("ANSWERING", { live: true, lineText: "Wann hast du Zeit?" }), {}],
      [at("SAVING"), {}],
      [at("FAILED", { error: "NETWORK" }), {}],
      [at("FAILED", { error: "SAVE" }), { fallback: createElement(DialogTypedFallback, { value: "Ich komme gern.", onChange: () => {}, onSend: () => {}, onSkip: () => {}, sending: false, sendFailed: false }) }],
      [at("DONE", { turn: 5 }), {}],
    ];
    for (const [flow, extra] of flows) {
      const html = panel(locale, flow, extra);
      expect(filledButtons(html).length, `${locale} ${flow.phase}`).toBeLessThanOrEqual(1);
      expectClean(html, locale);
    }
  });

  it("while the partner thinks: the partner and what is happening, no button", () => {
    expect(panel("en", at("LOADING", { turn: 0 }))).toContain("The conversation is starting …");
    const thinking = panel("de", at("LOADING", { turn: 2 }));
    expect(thinking).toContain("Jonas überlegt …");
    expect(thinking).toContain("Gesprächsschritt 3 von 5");
    expect(thinking).toContain('data-role="dialog-partner"');
    expect(allButtons(thinking)).toHaveLength(0);
    expect(panel("en", at("LOADING", { error: "LINE", failedLoad: true }))).toContain("Loading the sentence again …");
  });

  it("while the line plays: it plays by itself; only a blocked browser gets the 'Listen' button", () => {
    const playing = panel("en", at("LISTENING"));
    expect(playing).toContain("Jonas is speaking");
    expect(playing).toContain("data-speaking");
    expect(allButtons(playing)).toHaveLength(0);
    const blocked = panel("de", at("LISTENING"), { blocked: true });
    expect(filledButtons(blocked)).toHaveLength(1);
    expect(filledButtons(blocked)[0]).toContain("Anhören");
    expect(blocked).toContain(escape(candidateT("de")("teilDialog.listenBlocked")));
  });

  it.each(CANDIDATE_LOCALES)("%s: reads as a conversation: the partner's lines and the candidate's answers, newest last", (locale) => {
    const t = candidateT(locale);
    const log = { 0: { answer: { kind: "recorded" as const, ms: 12_400 } }, 1: { answer: { kind: "typed" as const, text: "Am Sonntag geht es." } }, 2: { answer: { kind: "empty" as const } } };
    const html = panel(locale, at("LISTENING", { turn: 3 }), { log, firstTurn: 0 });
    const partner = [...html.matchAll(/data-role="bubble-partner"/g)].length;
    const you = [...html.matchAll(/data-role="bubble-you"/g)].length;
    expect(partner).toBe(4);
    expect(you).toBe(3);
    expect(html).toContain(escape(t("teilDialog.answerRecorded")));
    expect(html).toContain(">0:12<");
    expect(html).toMatch(/<p lang="de"[^>]*>Am Sonntag geht es\.<\/p>/);
    expect(html).toContain(escape(t("teilDialog.answerEmpty")));
    expect(html).toContain(escape(t("teilDialog.lineHeard")));
    // The newest is the partner speaking, at the bottom; the strip says so too.
    expect(html.lastIndexOf('data-role="bubble-partner"')).toBeGreaterThan(html.lastIndexOf('data-role="bubble-you"'));
    expect(html).toMatch(/data-role="bubble-partner" data-state="speaking"/);
    expect(html).toContain(escape(t("teilDialog.listenOnce")));
    expect(filledButtons(html)).toHaveLength(0);
    expectClean(html, locale);
  });

  it("a live line: its words in the partner's bubble (A1 to B1), or a quiet 'Show text' (B2 and C1), and the coach line", () => {
    const move = { step: 1, steps: 5, doNow: "Schlagen Sie einen Termin vor.", say: "Wann hast du Zeit?", showText: true, endSilenceMs: 2200, end: false };
    const said = panel("en", at("ANSWERING", { live: true, liveMode: true, move }), { canEnd: true, autoEnd: true });
    expect(said).toMatch(/<p lang="de"[^>]*data-role="dialog-line">Wann hast du Zeit\?<\/p>/);
    expect(said).toContain("Now: Schlagen Sie einen Termin vor.");
    expect(said).toContain(escape(candidateT("en")("teilDialog.autoEndHint")));
    expect(said).not.toContain("dialog-show-text");
    const hidden = panel("en", at("LISTENING", { liveMode: true, move: { ...move, say: null, showText: false } }), { onShowText: () => {} });
    expect(hidden).toContain('data-role="dialog-show-text"');
    expect(hidden).not.toContain("Wann hast du Zeit?");
  });

  it("while answering: waits for the recorder, then the time, the recording dot and 'I'm done' from 3 s on", () => {
    const starting = panel("en", at("ANSWERING"));
    expect(starting).toContain("The recording is starting …");
    expect(allButtons(starting)).toHaveLength(0);
    expect(starting).not.toContain(escape(candidateT("en")("exam.speakingRecording")));

    const early = panel("de", at("ANSWERING", { live: true }), { micLevel: 0.2 });
    expect(early).toContain("Jetzt Sie: Antworten Sie laut");
    expect(early).toContain('role="timer"');
    expect(early).toContain(">0:24<");
    expect(early).toContain(escape(candidateT("de")("exam.speakingRecording")));
    // The microphone level, so the candidate sees they are heard.
    expect(early).toContain('role="meter"');
    expect(early).toContain("Die Balken bewegen sich, wenn wir Sie hören.");
    expect(early).toMatch(/<button[^>]*disabled=""[^>]*>Ich bin fertig<\/button>/);
    expect(early).toContain("Sie können Ihre Antwort nach 3 Sekunden beenden.");

    const later = panel("de", at("ANSWERING", { live: true }), { canEnd: true });
    expect(later).toMatch(/<button type="button" class="[^"]*bg-ex-yellow[^"]*"[^>]*>Ich bin fertig<\/button>/);
    expect(later).not.toContain("nach 3 Sekunden");
    // The recording dot sits on the small camera picture, nowhere else.
    expect(later.match(/bg-danger/g)).toHaveLength(1);
    expect(later.indexOf("bg-danger")).toBeGreaterThan(later.indexOf('data-role="dialog-camera"'));
  });

  it("says when the line was already heard, and shows a line as text only when the server sent it as text", () => {
    expect(panel("en", at("ANSWERING", { live: true, heard: true }))).toContain(escape(candidateT("en")("teilDialog.heard")));
    const text = panel("en", at("ANSWERING", { live: true, lineText: "Wann hast du Zeit?" }));
    expect(text).toContain('data-role="dialog-line-text"');
    expect(text).toContain("What Jonas says (sound not available)");
    expect(text).toMatch(/<p lang="de"[^>]*>Wann hast du Zeit\?<\/p>/);
    expect(panel("en", at("ANSWERING", { live: true }))).not.toContain("dialog-line-text");
  });

  it("while saving and at the end: no button in the panel (the bottom bar goes on)", () => {
    const saving = panel("en", at("SAVING"));
    expect(saving).toContain(escape(candidateT("en")("exam.saving")));
    expect(allButtons(saving)).toHaveLength(0);
    const done = panel("ar", at("DONE", { turn: 5 }));
    expect(done).toContain(escape(candidateT("ar")("teilDialog.doneTitle")));
    expect(done).toContain(escape(candidateT("ar")("teilDialog.turnOf", { n: 5, total: 5 })));
    expect(allButtons(done)).toHaveLength(0);
  });

  it("after a failure: a retry for a lost request; typing or going on for a lost answer", () => {
    const network = panel("es", at("FAILED", { error: "NETWORK" }));
    expect(network).toContain(escape(candidateT("es")("teilDialog.networkFailed")));
    expect(filledButtons(network)[0]).toContain(escape(candidateT("es")("exam.retry")));

    const fallback = (value: string) =>
      createElement(DialogTypedFallback, { value, onChange: () => {}, onSend: () => {}, onSkip: () => {}, sending: false, sendFailed: false });
    const empty = panel("en", at("FAILED", { error: "SAVE" }), { fallback: fallback("") });
    expect(empty).toContain("Your answer could not be recorded.");
    expect(empty).toMatch(/<textarea lang="de"/);
    expect(empty).toMatch(/<button type="button" disabled=""[^>]*>Send answer<\/button>/);
    expect(empty).toContain("Type your answer first.");
    expect(empty).toContain("Go on without an answer");
    const typed = panel("en", at("FAILED", { error: "SAVE" }), { fallback: fallback("Am Samstag geht es nicht.") });
    expect(typed).toMatch(/<button type="button" class="[^"]*bg-ex-yellow[^"]*">Send answer<\/button>/);
    expect(typed).not.toContain("Type your answer first.");
    // The fallback belongs to a lost answer only.
    expect(panel("en", at("FAILED", { error: "NETWORK" }), { fallback: fallback("") })).not.toContain("<textarea");
  });

  it("says the failed send in a yellow notice, never in red", () => {
    const html = inLocale("en", createElement(DialogTypedFallback, { value: "Ja.", onChange: () => {}, onSend: () => {}, onSkip: () => {}, sending: false, sendFailed: true }));
    expect(html).toContain("That did not get through. Please try again.");
    expect(html).toContain("bg-yellow-soft");
    expect(html).not.toMatch(/text-danger|bg-danger|border-danger/);
  });
});

describe("a dialogue counts as answered", () => {
  it("only once every turn is closed (P3.4)", () => {
    expect(hasAnyAnswer(served(), {})).toBe(false);
    expect(hasAnyAnswer(served(), { text: "Hallo" })).toBe(false);
    expect(hasAnyAnswer(served(), { turns: [{ mediaAssetId: "a" }, { closedEmpty: true }, { text: "Ja." }, { mediaAssetId: "b" }] })).toBe(false);
    expect(hasAnyAnswer(served(), { turns: [{ mediaAssetId: "a" }, { closedEmpty: true }, { text: "Ja." }, { mediaAssetId: "b" }, { closedEmpty: true }] })).toBe(true);
    const finished = served({ turns: [{ mediaAssetId: "a" }, { closedEmpty: true }, { text: "Ja." }, { mediaAssetId: "b" }, { mediaAssetId: "c" }] });
    expect(hasAnyAnswer(finished, {})).toBe(true);
  });
});

describe("a Speaking module with a dialogue part, introduced", () => {
  const summary = (extra: Partial<SectionSummary>): SectionSummary => ({
    section: "SPEAKING",
    position: 5,
    minutes: 16,
    itemsLabel: "3",
    navigable: false,
    textOnly: false,
    textKinds: [],
    done: false,
    ...extra,
  });
  const intro = (locale: CandidateLocale, s: SectionSummary, level: "A2" | "B1" = "A2") =>
    inLocale(
      locale,
      createElement(SectionIntro, {
        sections: [s],
        cur: { section: "SPEAKING", position: 5, total: 5, serverNow: "2026-12-04T10:00:00.000Z", deadlineAt: null, remainingMs: null, answered: 0, itemTotal: null, item: null, group: null, listening: null, nav: null },
        maxPlays: 2,
        mode: "COURSE_TEST",
        claimedLevel: null,
        teil: { purpose: "FINAL", level, sittings: 1, sitting: 1 } satisfies CandidateState["teil"],
        clipboardBlock: true,
        warmHere: INITIAL_WARMUP,
        warmDo: () => undefined,
        busy: false,
        onStart: () => undefined,
        failure: null,
        headingRef: null,
      }),
    );
  const a2 = summary({ parts: [{ id: "S1", label: "Sprechen 1" }, { id: "S2", label: "Sprechen 2" }, { id: "S3", label: "Sprechen 3" }] });

  it.each(CANDIDATE_LOCALES)("%s: names the dialogue part in German and explains it in the candidate's language", (locale) => {
    const html = intro(locale, a2);
    expect(html).toContain(">Sprechen 3: Gespräch mit einer Computerstimme</li>");
    expect(html).toContain(">Sprechen 1</li>");
    expect(html).toContain(escape(candidateT(locale)("teilDialog.introNote")));
    expect(html.match(/data-dialog=""/g)).toHaveLength(1);
    expect(html).not.toContain("teilDialog.");
  });

  it("says nothing about a dialogue when the dialogue part is left out of the exam", () => {
    const html = intro("en", summary({ itemsLabel: "2", parts: [{ id: "S1", label: "Sprechen 1" }, { id: "S2", label: "Sprechen 2" }], omittedParts: ["Sprechen 3"] }));
    expect(html).not.toContain("Gespräch mit einer Computerstimme");
    expect(html).not.toContain("teil-dialog-note");
    expect(html).toContain("Not part of this exam: Sprechen 3");
  });
});
