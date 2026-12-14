import { describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("@/i18n/candidate-client", () => ({
  useT: () => (key: string, values?: Record<string, unknown>) => (values ? `${key}(${Object.values(values).join(",")})` : key),
}));
vi.mock("next-intl", () => ({ useLocale: () => "en" }));

import type { CandidateItem } from "@/lib/exam/safe";
import { ImageSrcContext } from "./ExamImage";
import { SpeakingTaskCard } from "./SpeakingTaskCard";
import { SPEAKING_VIDEO, SpeakingPanel } from "./SpeakingPanel";
import ar from "@/i18n/messages/candidate.ar.json";
import de from "@/i18n/messages/candidate.de.json";
import en from "@/i18n/messages/candidate.en.json";
import es from "@/i18n/messages/candidate.es.json";
import tr from "@/i18n/messages/candidate.tr.json";

const picture: CandidateItem = {
  sequence: 2,
  stimulus: null,
  answer: null,
  section: "SPEAKING",
  type: "SPEAKING_PROMPT",
  prompt:
    "Sehen Sie das Bild an. Beschreiben Sie das Bild in einfachen Sätzen. Diese Fragen helfen Ihnen:\n\n- Wo sind die Menschen?\n- Wer ist auf dem Bild?\n- Was machen die Personen?",
  part: { label: "Teil 2", instruction: "" },
  content: { kind: "SPEAKING", thinkSeconds: 45, answerSeconds: 90, maxTakes: 1, images: [{ slot: "s0", alt: "Ein Café", w: 1200, h: 800 }] },
} as unknown as CandidateItem;

const render = (item: CandidateItem) =>
  renderToStaticMarkup(createElement(ImageSrcContext.Provider, { value: { token: "tok", position: 5 } }, createElement(SpeakingTaskCard, { item })));

describe("the speaking task card", () => {
  const html = render(picture);

  it("reads top to bottom: Your task, the task as the headline, the picture inside the card, the lead-in and the questions", () => {
    const at = (s: string) => html.indexOf(s);
    expect(html).toContain('data-role="task-card"');
    expect(at("taskHeading")).toBeGreaterThan(-1);
    expect(at("taskHeading")).toBeLessThan(at("Sehen Sie das Bild an. Beschreiben Sie das Bild in einfachen Sätzen."));
    expect(at("Beschreiben Sie das Bild")).toBeLessThan(at("<img"));
    expect(at("<img")).toBeLessThan(at("Diese Fragen helfen Ihnen:"));
    expect(at("Diese Fragen helfen Ihnen:")).toBeLessThan(at("Wo sind die Menschen?"));
    // The picture is inside the one card, not above it.
    expect(at('data-role="task-card"')).toBeLessThan(at("<img"));
  });

  it("sizes the picture to the window: never wider than the card, at most 38% of its height, whole and centred", () => {
    const img = html.match(/<img[^>]*>/)?.[0] ?? "";
    expect(img).toContain("max-h-[min(38dvh,440px)]");
    expect(img).toContain("max-w-full");
    // The box keeps the picture's own ratio, so the whole picture shows.
    expect(img).toContain("aspect-ratio:1200 / 800");
    expect(img).toContain("w-auto");
    expect(img).toContain("mx-auto");
  });

  it("sets short questions in two columns", () => {
    expect(html).toContain('data-columns="2"');
    expect(html).toContain("sm:grid-cols-2");
  });

  it("draws the general card for slides, as before", () => {
    const slides = render({ ...picture, prompt: "Folie 1:\nTHEMA\n- Stellen Sie Ihr Thema vor.\n\nFolie 2:\nTHEMA\n- Berichten Sie." } as CandidateItem);
    expect(slides).toContain('data-role="task-card-general"');
    expect(slides).toContain('data-role="slides"');
    expect(slides).toContain("/exam/image/5/2/s0");
  });
});

describe("an introduction card with only topic words (user 2026-12-14, 'is this understandable?')", () => {
  const intro = {
    ...picture,
    prompt: "Name?\nAlter?\nLand?\nWohnort?\nSchule?\nSprachen?\nHobby?",
    part: { label: "Teil 1", instruction: "Sich vorstellen" },
    content: { kind: "SPEAKING", thinkSeconds: 30, answerSeconds: 60, maxTakes: 1 },
  } as unknown as CandidateItem;
  const at = (html: string, s: string) => html.indexOf(s);

  it("reads: Your task, the topic as a small title, what to do in the UI language with the time, then the words", () => {
    const html = render(intro);
    expect(at(html, "taskHeading")).toBeLessThan(at(html, 'data-role="task-title"'));
    expect(at(html, ">Sich vorstellen<")).toBeLessThan(at(html, "sayIntroduce"));
    expect(at(html, "sayIntroduce")).toBeLessThan(at(html, "speakAbout(durSeconds(60))"));
    expect(at(html, "speakAbout(durSeconds(60))")).toBeLessThan(at(html, ">Name?<"));
    // The instruction is UI text: it carries the UI language, not the German of the card.
    expect(html).toMatch(/<div lang="en" dir="ltr"[^>]*data-role="task-say"/);
    // No German headline was made up.
    expect(html).not.toContain('data-role="task"');
  });

  it("shows the words as chips with the question mark kept, no bullet and no tick", () => {
    const html = render(intro);
    expect(html).toContain('data-kind="chips"');
    for (const w of ["Name?", "Alter?", "Schule?", "Hobby?"]) expect(html).toContain(`>${w}<`);
    expect(html).not.toContain("rounded-full bg-ex-ink/55");
    expect(html).not.toContain('type="checkbox"');
  });

  it("says nothing extra when the German prompt has its own instruction", () => {
    const html = render({ ...intro, prompt: "Stellen Sie sich bitte kurz vor.\n\nName?\nAlter?\nLand?", part: { label: "Teil 1", instruction: "" } } as CandidateItem);
    expect(html).toContain("Stellen Sie sich bitte kurz vor.");
    expect(html).not.toContain("sayIntroduce");
    expect(html).not.toContain("speakAbout");
  });

  it("points down to the recorder only when asked (the recorder is not beside the card)", () => {
    expect(render(intro)).not.toContain("start-cue");
    const html = renderToStaticMarkup(
      createElement(ImageSrcContext.Provider, { value: { token: "tok", position: 5 } }, createElement(SpeakingTaskCard, { item: intro, startCue: true })),
    );
    expect(html).toContain('data-role="start-cue"');
    expect(html).toContain("startCueBelow(speakingStart)");
    // From lg up the stacked layout sits side by side, so the cue hides there.
    expect(html).toMatch(/class="[^"]*lg:hidden[^"]*" data-role="start-cue"/);
  });
});

describe("the recorder on the speaking page", () => {
  const video = createElement("video", { className: SPEAKING_VIDEO });
  const panel = (extra: Partial<Parameters<typeof SpeakingPanel>[0]>) =>
    renderToStaticMarkup(createElement(SpeakingPanel, { phase: "THINKING", leftMs: 40_000, totalMs: 45_000, video, ...extra }));

  it("puts the camera beside the clock and the button, the steps over them and the times at the foot", () => {
    const html = panel({ wide: true, times: "45 s to think, 90 s to speak" });
    const at = (s: string) => html.indexOf(s);
    expect(html).toContain('data-layout="wide"');
    expect(at('data-step="prepare"')).toBeLessThan(at('data-role="camera-box"'));
    expect(at('data-role="camera-box"')).toBeLessThan(at('role="timer"'));
    expect(at("speakingStart")).toBeLessThan(at("45 s to think, 90 s to speak"));
  });

  it("always shows its steps, status and action, with a calm cover while the camera is not there", () => {
    for (const camera of ["starting", "blocked"] as const) {
      const html = panel({ wide: true, camera });
      expect(html).toContain('data-step="prepare"');
      expect(html).toContain('data-role="status-pill"');
      expect(html).toContain("speakingStart");
      expect(html).toContain(`data-role="camera-cover" data-state="${camera}"`);
      expect(html).toContain(camera === "starting" ? "speakingCameraStarting" : "speakingCameraAllow");
    }
    expect(panel({})).not.toContain("camera-cover");
  });
});

describe("the card's new lines in the five candidate languages", () => {
  const dicts = { tr, en, de, es, ar } as Record<string, { examItems: Record<string, string> }>;
  it.each(Object.keys(dicts))("%s says what to do, the time and the cue, with their placeholders", (locale) => {
    const t = dicts[locale].examItems;
    for (const key of ["sayIntroduce", "sayTopic", "speakAbout", "startCueBelow"]) {
      expect(t[key]?.trim(), `${locale} ${key}`).toBeTruthy();
      expect(t[key]).not.toContain(String.fromCharCode(0x2014));
    }
    expect(t.speakAbout).toContain("{time}");
    expect(t.startCueBelow).toContain("{button}");
  });
});
