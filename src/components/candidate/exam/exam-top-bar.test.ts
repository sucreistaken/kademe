import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

// What the proctor engine currently shows; each test sets it and afterEach clears it.
const proctor = vi.hoisted(() => ({ snap: null as unknown }));

vi.mock("next-intl", () => ({ useTranslations: () => (key: string) => key }));
vi.mock("@/i18n/candidate-client", () => ({ useT: () => (key: string) => key }));
vi.mock("@/components/candidate/proctor/ProctorProvider", () => ({ useProctor: () => ({ snap: proctor.snap }) }));
vi.mock("@/components/candidate/LanguagePicker", () => ({ LanguagePicker: () => null }));

import { readFileSync } from "node:fs";
import path from "node:path";
import { CANDIDATE_LOCALES } from "@/i18n/locale";
import { messagesFor } from "@/i18n/candidate";
import { ExamTopBar, recordingChipKind } from "./ExamTopBar";

afterEach(() => {
  proctor.snap = null;
});

describe("ExamTopBar left group and section path", () => {
  it("shows the petals and the exam's name (cut with an ellipsis, hidden below xl) on the dark bar", () => {
    const html = bar({ inQuestion: true, examTitle: "German B1 level exam" });
    expect(html).toMatch(/data-role="exam-bar"/);
    expect(html).toMatch(/<div class="flex h-14 items-center gap-4 bg-ex-ink/);
    expect(html).toMatch(/<span title="German B1 level exam" class="hidden min-w-0 truncate whitespace-nowrap xl:inline">German B1 level exam<\/span>/);
    expect(html).toContain('class="fill-red"');
  });

  it("lists every section with the open one a yellow pill that is status, not a link or a button", () => {
    const sections = [
      { key: "1", name: "Lesen", current: false },
      { key: "2", name: "Hören", current: true },
      { key: "3", name: "Schreiben", current: false },
    ];
    const html = bar({ inQuestion: true, sections });
    const path = html.split('aria-label="sectionsLabel"')[1].split("</ol>")[0];
    expect(path.match(/<li /g)).toHaveLength(3);
    expect(path).toMatch(/<li aria-current="step" title="Hören" class="[^"]*bg-ex-yellow[^"]*text-ex-ink">Hören<\/li>/);
    expect(path).not.toMatch(/<a |<button /);
  });

  it("falls back to the open section's name alone (the tutorial's demo bar)", () => {
    const html = bar({ inQuestion: true });
    expect(html).toMatch(/<li aria-current="step" title="Lesen"[^>]*>Lesen<\/li>/);
  });
});

const base = {
  sectionName: "Lesen",
  counter: "Frage 3 von 20",
  wide: false,
  showLanguagePicker: false,
  lang: "de",
  locales: [],
  proctored: false,
  recLabel: null,
  screenShare: false,
  remainingMs: 600_000,
  sectionMs: 1_200_000,
  token: "t",
  sectionPosition: 1,
};
const bar = (props: Record<string, unknown>) => renderToStaticMarkup(createElement(ExamTopBar, { ...base, ...props } as never));

describe("ExamTopBar help and text size pills", () => {
  it("shows Help on a question screen, opening the how-it-works video, and not on the introduction", () => {
    const html = bar({ inQuestion: true, onWatchTutorial: () => {} });
    expect(html).toMatch(/<button type="button" title="howItWorks" class="[^"]*rounded-full border[^"]*">help<\/button>/);
    expect(bar({ inQuestion: false, onWatchTutorial: () => {} })).not.toContain("howItWorks");
  });

  it("is absent in the tutorial's own demo bar (no handler)", () => {
    expect(bar({ inQuestion: true })).not.toContain("howItWorks");
  });

  it("offers A+ only where the size changes something, saying the size in use", () => {
    const html = bar({ inQuestion: true, textSize: { value: 19, onChange: () => {} } });
    expect(html).toMatch(/<button type="button" aria-label="textSize: textSizeLarger"[^>]*data-role="text-size" data-size="19"/);
    expect(html).toContain(">A+<");
    expect(bar({ inQuestion: true })).not.toContain('data-role="text-size"');
  });

  it("hangs the item card row under the dark bar, inside the measured header", () => {
    const html = bar({ inQuestion: true, itemRow: createElement("div", { "data-role": "item-cards" }) });
    expect(html.indexOf('data-role="exam-bar"')).toBeLessThan(html.indexOf('data-role="item-cards"'));
    expect(html.indexOf('data-role="item-cards"')).toBeLessThan(html.indexOf("</header>"));
  });
});

describe("the exam runner's how-it-works video", () => {
  const here = (f: string) => readFileSync(path.resolve(__dirname, f), "utf8");

  it("opens the current section's player with the clock note, only on the question screen", () => {
    const runner = here("ExamRunner.tsx");
    expect(runner).toContain("onWatchTutorial={() => setReplayFor(cur.position)}");
    expect(runner).toContain('<TutorialReplay section={cur.section} open={replayFor === cur.position && state.step === "ITEM" && !timeUp}');
    const replay = here("tutorial/TutorialReplay.tsx");
    expect(replay).toContain("script={TUTORIAL_SCRIPTS[section]}");
    expect(replay).toContain('note={tt("clockRunning")}');
  });

  it("uses the shared suppression hook and closes the dialog when the section time runs out", () => {
    expect(here("tutorial/TutorialReplay.tsx")).toContain("useTutorialSuppression(open);");
    expect(here("ExamRunner.tsx")).toContain('open={replayFor === cur.position && state.step === "ITEM" && !timeUp}');
  });
});

describe("ExamTopBar right group", () => {
  it("has unshrinkable tool pills and the recording said once, in the chip", () => {
    const html = bar({ inQuestion: true, proctored: true, recLabel: null, onWatchTutorial: () => {} });
    expect(html).toMatch(/<button[^>]*class="[^"]*\bshrink-0\b/);
    expect(html.match(/data-recording-chip/g)).toHaveLength(1);
    expect(html.match(/>cameraOn</g)).toHaveLength(1);
  });
});

describe("recordingChipKind", () => {
  it("names the screen whenever the screen is recorded, otherwise the camera", () => {
    expect(recordingChipKind("cameraAudioScreen", false)).toBe("screen");
    expect(recordingChipKind("cameraScreen", false)).toBe("screen");
    expect(recordingChipKind("screen", false)).toBe("screen");
    expect(recordingChipKind("cameraAudio", true)).toBe("camera");
    expect(recordingChipKind("camera", true)).toBe("camera");
  });
  it("falls back to the policy when the engine reports nothing yet", () => {
    expect(recordingChipKind(null, true)).toBe("screen");
    expect(recordingChipKind(null, false)).toBe("camera");
  });
});

describe("ExamTopBar recording chip", () => {
  it("sits right after the clock, with the full text in its tooltip", () => {
    const html = bar({ inQuestion: true, proctored: true, recLabel: "cameraAudioScreen" });
    expect(html).toMatch(/data-cue="normal"[^>]*>[^<]*<\/span><span title="cameraAudioScreen" data-recording-chip/);
    expect(html.match(/data-recording-chip/g)).toHaveLength(1);
    // Short words for the bar, the whole list for the tooltip and for a screen reader.
    expect(html).toMatch(/<span aria-hidden="true" class="min-w-0 truncate">recordingChipScreen<\/span><span class="sr-only">cameraAudioScreen<\/span>/);
  });

  it("talks about the camera when no screen is recorded", () => {
    const html = bar({ inQuestion: true, proctored: true, recLabel: "cameraAudio" });
    expect(html).toContain(">recordingChipCamera<");
    expect(html).not.toContain("recordingChipScreen");
    expect(bar({ inQuestion: true, proctored: true, recLabel: null, screenShare: true })).toContain(">recordingChipScreen<");
  });

  it("has a red dot that breathes only when motion is allowed, on an outlined chip on the dark bar", () => {
    const html = bar({ inQuestion: true, proctored: true, recLabel: "screen" });
    expect(html).toMatch(/<span aria-hidden="true" class="size-2\.5 shrink-0 rounded-full bg-red motion-safe:animate-\[rec-pulse_1\.6s_ease-in-out_infinite\]">/);
    expect(html).not.toMatch(/(?<!motion-safe:)animate-/);
    const chip = html.match(/<span title="screen" data-recording-chip="true" class="([^"]*)"/)?.[1] ?? "";
    expect(chip).toContain("text-white");
    expect(chip).toContain("border");
    expect(chip).not.toMatch(/danger|red/);
  });

  it("is capped and cut with an ellipsis rather than running into the neighbours, and hidden below md as before", () => {
    const html = bar({ inQuestion: true, proctored: true, recLabel: "screen" });
    const chip = html.match(/data-recording-chip="true" class="([^"]*)"/)?.[1] ?? "";
    expect(chip).toMatch(/\bhidden\b.*\bmd:inline-flex\b/);
    expect(chip).toContain("max-w-[210px]");
    expect(chip).toContain("whitespace-nowrap");
    expect(html).toMatch(/class="min-w-0 truncate">recordingChipScreen/);
  });

  it("shows only when the exam is proctored", () => {
    expect(bar({ inQuestion: true, proctored: false, recLabel: "screen" })).not.toContain("data-recording-chip");
    expect(bar({ inQuestion: false, proctored: false })).not.toContain("data-recording-chip");
  });

  it("stands alone where the clock will be on a section introduction", () => {
    const html = bar({ inQuestion: false, proctored: true, recLabel: "screen" });
    expect(html).not.toContain("data-cue");
    expect(html).toMatch(/<\/ol><span title="screen" data-recording-chip/);
  });

  it("uses words short enough for the middle of a 1366px bar in all five languages", () => {
    // Room between the clock and the how-it-works button is about 200px; 24 characters at 13px stay well inside it.
    for (const locale of CANDIDATE_LOCALES) {
      const exam = messagesFor(locale).exam;
      for (const text of [exam.recordingChipScreen, exam.recordingChipCamera]) {
        expect(text.length, `${locale}: ${text}`).toBeLessThanOrEqual(24);
        expect(text).not.toContain("\u2014");
      }
    }
  });

  it("follows the text direction: logical offsets only, so Arabic mirrors the bar", () => {
    const pill = readFileSync(path.resolve(__dirname, "TimerPill.tsx"), "utf8");
    expect(pill).toContain("absolute end-0 top-full");
    expect(pill).not.toMatch(/\b(left|right)-/);
  });
});

describe("ExamTopBar proctor notice (voice, no face)", () => {
  const show = (banner: unknown, props: Record<string, unknown> = {}) => {
    proctor.snap = { banner };
    return bar({ inQuestion: true, proctored: true, recLabel: "screen", ...props });
  };

  it("keeps an empty live region in the page while nothing is wrong, so the first notice is announced", () => {
    const html = bar({ inQuestion: true, proctored: true, recLabel: "screen" });
    expect(html).toMatch(/<div role="status" aria-live="polite" aria-atomic="true" class="pointer-events-none absolute inset-x-0 top-full flex justify-center px-7"><\/div>/);
    expect(html).not.toContain("data-proctor-notice");
  });

  it("shows a missing face as a large card with a face glyph, a 19px semibold line and a second line", () => {
    const html = show({ kind: "act", reason: "NO_FACE" });
    const card = html.match(/<div data-proctor-notice="NO_FACE" class="([^"]*)">(.*?)<\/div><\/div><\/div>/);
    expect(card?.[1]).toContain("bg-ex-empty");
    expect(card?.[1]).toContain("border-2 border-ex-empty-line");
    expect(card?.[1]).toContain("shadow-overlay");
    expect(card?.[1]).toContain("py-4");
    expect(card?.[2]).toContain("lucide-user-round");
    expect(card?.[2]).toMatch(/<p class="font-exam-head text-\[19px\] font-semibold leading-\[26px\] text-ex-ink">NO_FACE<\/p>/);
    expect(card?.[2]).toMatch(/<p class="mt-0\.5 text-\[16px\] leading-\[22px\] text-ex-soft">NO_FACEHint<\/p>/);
  });

  it("sits inside the live region, ahead of the bar's row, and never takes a click", () => {
    const html = show({ kind: "act", reason: "NO_FACE" });
    const region = html.indexOf('aria-live="polite"');
    expect(region).toBeGreaterThan(-1);
    expect(region).toBeLessThan(html.indexOf('data-proctor-notice="NO_FACE"'));
    expect(html.indexOf('data-proctor-notice="NO_FACE"')).toBeLessThan(html.indexOf('data-role="exam-bar"'));
    expect(html).toContain("pointer-events-none absolute inset-x-0 top-full");
    // One region carries the notice (the clock keeps its own for the time callout), and its text is on the page once.
    expect(html.match(/aria-atomic="true"/g)).toHaveLength(1);
    expect(html.match(/>NO_FACE</g)).toHaveLength(1);
  });

  it("is never red, and its attention animation only runs when motion is allowed", () => {
    const html = show({ kind: "act", reason: "NO_FACE" });
    const card = html.match(/<div data-proctor-notice="NO_FACE" class="([^"]*)"/)?.[1] ?? "";
    expect(card).toContain("motion-safe:animate-[pop-in_");
    expect(card).not.toMatch(/danger|red|error/);
    expect(html).not.toMatch(/(?<!motion-safe:)animate-/);
  });

  it("renders the same markup when the engine re-sends the same banner (nothing new to announce)", () => {
    expect(show({ kind: "act", reason: "NO_FACE" })).toBe(show({ kind: "act", reason: "NO_FACE" }));
  });

  it("leaves the quieter notices as the thin line, and a recover banner to the recover panel", () => {
    const info = show({ kind: "info", reason: "SECOND_SCREEN" });
    expect(info).not.toContain("data-proctor-notice");
    expect(info).toMatch(/<div role="status" class="border-t border-hairline bg-canvas"><p class="[^"]*text-\[13px\][^"]*">SECOND_SCREEN<\/p><\/div>/);
    const recover = show({ kind: "recover", reason: "FULLSCREEN" });
    expect(recover).not.toContain("data-proctor-notice");
    expect(recover).not.toContain("FULLSCREEN");
  });

  it("has real second lines in all five languages", () => {
    for (const locale of CANDIDATE_LOCALES) {
      const p = messagesFor(locale).proctor;
      for (const text of [p.NO_FACEHint]) {
        expect(text.length, locale).toBeGreaterThan(20);
        expect(text, locale).not.toContain("\u2014");
      }
    }
  });
});
