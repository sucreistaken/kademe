import { createElement, type FC, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it, vi } from "vitest";

// The editor's actions are server functions; the screen only names them in its forms.
vi.mock("@/app/(manager)/exam/exams/actions", () => ({ archiveBlueprint: vi.fn(), copyBlueprint: vi.fn(), publishBlueprint: vi.fn(), saveBlueprint: vi.fn() }));

import { managerMessages } from "@/i18n/manager";
import { readyTemplateByKey } from "@/lib/exam/templates";
import { teilExamTemplate } from "@/lib/exam/teil/templates";
import { BlueprintEditor } from "./blueprint-editor";

// The real provider types `children` as required, which createElement's third argument cannot satisfy.
const Provider = NextIntlClientProvider as unknown as FC<{ locale: string; messages: Record<string, unknown>; timeZone?: string; children?: ReactNode }>;

const render = (template: NonNullable<ReturnType<typeof readyTemplateByKey>>, status: "DRAFT" | "PUBLISHED") =>
  renderToStaticMarkup(
    createElement(
      Provider,
      { locale: "tr", timeZone: "Europe/Istanbul", messages: managerMessages.tr as unknown as Record<string, unknown> },
      createElement(BlueprintEditor, { id: "b1", mode: template.mode, initialName: "Sınav", initialDescription: "", initialConfig: template.config, status, counts: [] }),
    ),
  );

const copyLabel = managerMessages.tr.exams.copyEdit;

describe("the exam editor's copy button", () => {
  it("is offered on a published level exam", () => {
    expect(render(readyTemplateByKey("level-check")!, "PUBLISHED")).toContain(copyLabel);
  });

  it("is never offered on a Teil exam, which the server refuses to copy", () => {
    for (const purpose of ["FINAL", "VERIFICATION"] as const) {
      const html = render(teilExamTemplate(purpose), "PUBLISHED");
      expect(html).not.toContain(copyLabel);
      // The archive link stays: only the copy goes.
      expect(html).toContain(managerMessages.tr.exams.archive);
    }
  });
});
