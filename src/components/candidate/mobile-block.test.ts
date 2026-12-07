import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it } from "vitest";
import tr from "@/i18n/messages/candidate.tr.json";
import { MobileBlock, type MobileNeeds } from "./MobileBlock";

const html = (need?: MobileNeeds) =>
  renderToStaticMarkup(
    // The provider's props type requires children; they come as the third argument.
    createElement(
      NextIntlClientProvider,
      { locale: "tr", messages: tr, timeZone: "Europe/Istanbul" } as never,
      createElement(MobileBlock, { token: "t".repeat(24), need }),
    ),
  );
const v = tr.visual;

describe("the phone screen states the real reason and the way on (2026-10-14, tablets since 2026-12-07)", () => {
  it("every exam sends the phone to a computer or a tablet, a screen-sharing one included", () => {
    for (const need of [{ camera: true, screenShare: false, writing: true }, { camera: true, screenShare: true, writing: true }, {}]) {
      const out = html(need);
      expect(out).toContain(v.mobileTitleAny);
      expect(out).toContain(v.mobileWhyScreensAny);
      expect(out).toContain(v.mobileStepOpenAny);
      expect(out).toContain(tr.check.copyLink);
      expect(out).not.toContain("ekran paylaşımını desteklemediği");
    }
  });

  it("the camera is a step to prepare only when the exam watches", () => {
    expect(html({ camera: true })).toContain(v.mobileStepCameraAny);
    expect(html()).not.toContain(v.mobileStepCameraAny);
  });

  it("says nothing has started, so the student is not worried about the clock", () => {
    expect(html()).toContain(v.mobileLeadAny);
    expect(v.mobileLeadAny).toMatch(/süreniz işlemiyor/);
  });
});
