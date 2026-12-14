import { describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("@/i18n/candidate-client", () => ({
  useT: () => (key: string, values?: Record<string, unknown>) => (values ? `${key}(${Object.values(values).join(",")})` : key),
}));

import { SPEAKING_VIDEO, SpeakingPanel } from "./SpeakingPanel";
import type { SpeakingPhase } from "./speaking-flow";

const video = createElement("video", { className: SPEAKING_VIDEO });

function panel(phase: SpeakingPhase, extra: Partial<Parameters<typeof SpeakingPanel>[0]> = {}) {
  return renderToStaticMarkup(createElement(SpeakingPanel, { phase, leftMs: 26_000, totalMs: 30_000, video, ...extra }));
}

const buttons = (html: string) => [...html.matchAll(/<button[^>]*>[^]*?<\/button>/g)].map((m) => m[0]);

describe("the note that nothing is recorded yet", () => {
  it("shows by the start button, with a ring on it, while preparing and speaking", () => {
    const html = panel("THINKING", { speaking: true });
    expect(html).toContain('data-role="prepare-speech-note"');
    expect(html).toContain("speakingPrepareSpeech(speakingStart)");
    expect(html.indexOf("prepare-speech-note")).toBeLessThan(html.indexOf("<button"));
    expect(buttons(html)[0]).toContain("ring-4");
  });

  it("is absent by default, while recording and in a look-only panel", () => {
    expect(panel("THINKING")).not.toContain("prepare-speech-note");
    expect(buttons(panel("THINKING"))[0]).not.toContain("ring-4");
    expect(panel("RECORDING", { speaking: true })).not.toContain("prepare-speech-note");
    expect(panel("THINKING", { speaking: true, disabled: true })).not.toContain("prepare-speech-note");
  });
});
