import { describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("@/i18n/candidate-client", () => ({
  useT: () => (key: string, values?: Record<string, unknown>) => (values ? `${key}(${Object.values(values).join(",")})` : key),
}));

import { TeilChips } from "./ExamBottomBar";
import { ItemCardButton } from "./ItemCards";
import { SpeakingPanel } from "./SpeakingPanel";

const card = (state: "EMPTY" | "COMPLETE", current = false) => ({
  sequence: 1,
  number: 1,
  state,
  progress: { filled: state === "EMPTY" ? 0 : 1, total: 1 },
  preview: state === "COMPLETE" ? "Richtig" : null,
  flagged: false,
  current,
});
const cardHtml = (state: "EMPTY" | "COMPLETE", current = false) =>
  renderToStaticMarkup(createElement(ItemCardButton, { card: card(state, current), disabled: false, onJump: () => {} }));

describe("colour rule on the shell", () => {
  it("keeps item cards white; only the small mark carries the state", () => {
    const empty = cardHtml("EMPTY");
    const done = cardHtml("COMPLETE", true);
    for (const html of [empty, done]) {
      expect(html).toMatch(/<button[^>]*class="[^"]*bg-white/);
      expect(html).not.toMatch(/<button[^>]*class="[^"]*bg-ex-(empty|done)\b/);
    }
    expect(empty).toContain('data-state-mark="empty"');
    expect(done).toContain('data-state-mark="done"');
    expect(done).toMatch(/<button[^>]*class="[^"]*border-ex-ink/);
  });

  it("keeps Teil chips white with a yellow count until complete, blue after", () => {
    const chips = [
      { part: "A", label: "Teil 1", answered: 2, total: 5, first: 1, current: true },
      { part: "B", label: "Teil 2", answered: 3, total: 3, first: 6, current: false },
    ];
    const html = renderToStaticMarkup(createElement(TeilChips, { chips, disabled: false, onJump: () => {} }));
    expect(html).toContain('data-teil-count="open"');
    expect(html).toContain('data-teil-count="done"');
    expect(html.match(/<button[^>]*class="[^"]*bg-white/g)).toHaveLength(2);
  });

  it("makes the speaking panel white with the state in a small pill", () => {
    const panel = (phase: "THINKING" | "RECORDING" | "DONE") =>
      renderToStaticMarkup(createElement(SpeakingPanel, { phase, leftMs: 1000, totalMs: 2000, video: null }));
    for (const phase of ["THINKING", "RECORDING", "DONE"] as const) {
      expect(panel(phase)).toMatch(/data-speaking-phase="[A-Z]+"[^>]*class="[^"]*bg-white/);
    }
    expect(panel("THINKING")).toMatch(/data-state="prepare"[^>]*class="[^"]*bg-ex-empty/);
    expect(panel("RECORDING")).toMatch(/data-state="recording"[^>]*>\s*<span[^>]*bg-danger/);
    expect(panel("DONE")).toMatch(/data-state="saved"[^>]*class="[^"]*bg-ex-done/);
  });
});
