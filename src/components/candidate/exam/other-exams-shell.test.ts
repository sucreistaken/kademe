import { describe, expect, it, vi } from "vitest";
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("@/i18n/candidate-client", () => ({
  useT: () => (key: string, values?: Record<string, unknown>) => (values ? `${key}(${Object.values(values).join(",")})` : key),
}));

// The dialog is portalled in the browser; here its content is drawn in place so its classes can be read.
vi.mock("@/components/ui/dialog", () => {
  const pass = (tag: string) => {
    function Passed({ children, className }: { children?: ReactNode; className?: string }) {
      return createElement(tag, { className }, children);
    }
    return Passed;
  };
  return {
    Dialog: ({ children }: { children?: ReactNode }) => createElement("div", null, children),
    DialogContent: pass("section"),
    DialogTitle: pass("h2"),
    DialogDescription: pass("p"),
  };
});

import { ConfirmDialog } from "./ExamNav";
import { ItemHeading } from "./ItemHeading";

/*
 * The screens every exam shares outside the Teil pages (pool level check and placement, course tests; user
 * 2026-12-14: "every screen must be this understandable"): yellow only says "empty", so Mark and the finish dialog
 * never use it for anything else, and the dialog carries the exam's own look although it is portalled.
 */

const heading = (variant: "group" | "single", flagged: boolean) =>
  renderToStaticMarkup(
    createElement(ItemHeading, {
      variant,
      id: "h",
      label: "Question 3",
      progress: { filled: 0, total: 1 },
      flagged,
      onToggleFlag: variant === "group" ? () => {} : undefined,
    }),
  );

describe("Mark on a question heading", () => {
  it("is the outlined ink pill of the exam (MarkToggle), ink-filled once marked, never yellow", () => {
    const off = heading("group", false);
    const on = heading("group", true);
    expect(off).toMatch(/<button[^>]*aria-pressed="false"[^>]*class="[^"]*border-ex-ink[^"]*bg-white/);
    expect(on).toMatch(/<button[^>]*aria-pressed="true"[^>]*class="[^"]*bg-ex-ink text-white/);
    for (const html of [off, on]) expect(html).not.toMatch(/sun-|bg-ex-empty|bg-ex-yellow/);
  });

  it("shows a marked single question with an ink tag, not a yellow one", () => {
    const html = heading("single", true);
    expect(html).toMatch(/data-role="marked-tag"/);
    expect(html).toMatch(/class="[^"]*bg-ex-ink[^"]*text-white[^"]*" data-role="marked-tag"/);
    expect(html).not.toMatch(/sun-/);
  });
});

describe("the finish and skip confirmation", () => {
  const html = renderToStaticMarkup(
    createElement(ConfirmDialog, {
      open: true,
      title: "Finish the section?",
      body: "You cannot come back.",
      confirmLabel: "Finish",
      cancelLabel: "Back to the exam",
      busy: false,
      onConfirm: () => {},
      onCancel: () => {},
    }),
  );

  it("carries the exam theme itself, white with the exam's heading font", () => {
    expect(html).toMatch(/<section class="exam-theme [^"]*bg-white/);
    expect(html).toMatch(/<h2 class="font-exam-head[^"]*text-ex-ink">Finish the section\?<\/h2>/);
  });

  it("offers the safe choice as the outlined pill and goes on with the yellow pill in ink, never the panel's brand button", () => {
    const back = html.match(/<button[^>]*class="([^"]*)">Back to the exam<\/button>/)?.[1] ?? "";
    const finish = html.match(/<button[^>]*class="([^"]*)">Finish<\/button>/)?.[1] ?? "";
    expect(back).toContain("border-ex-ink");
    expect(back).toContain("bg-white");
    expect(finish).toContain("bg-ex-yellow");
    expect(finish).toContain("text-ex-ink");
    expect(finish).not.toContain("text-white");
    expect(html).not.toContain("bg-brand");
    expect(html.indexOf("Back to the exam")).toBeLessThan(html.indexOf(">Finish<"));
  });
});
