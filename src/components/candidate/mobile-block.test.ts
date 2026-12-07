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

describe("the phone screen states this exam's real reasons (2026-10-14, tablets since 2026-12-07)", () => {
  it("an exam that does not share the screen sends the phone to a computer or a tablet", () => {
    const out = html({ camera: true, screenShare: false, writing: true });
    expect(out).toContain(v.mobileTitleAny);
    expect(out).toContain(v.mobileWhyScreensAny);
    expect(out).not.toContain(v.mobileWhyShare);
    expect(out).not.toContain(v.mobileTitle);
    expect(out).not.toContain("ekran paylaşımını desteklemediği");
    // The camera is a step to prepare, not a reason a phone cannot do it.
    expect(out).toContain(v.mobileStepCameraAny);
    expect(out).toContain(v.mobileStepOpenAny);
  });

  it("a screen-sharing exam needs a computer, and says why", () => {
    const out = html({ screenShare: true, writing: true });
    expect(out).toContain(v.mobileTitle);
    expect(out).toContain(v.mobileWhyShare);
    expect(out).toContain(v.mobileWhyWriting);
    expect(out).toContain(v.mobileStepOpen);
    expect(out).not.toContain(v.mobileTitleAny);
  });

  it("an exam without proctoring or writing still gets one true reason and the way on", () => {
    const out = html();
    expect(out).toContain(v.mobileTitleAny);
    expect(out).toContain(v.mobileWhyScreensAny);
    expect(out).not.toContain(v.mobileWhyShare);
    expect(out).not.toContain(v.mobileStepCameraAny);
    expect(out).toContain(tr.check.copyLink);
  });

  it("says nothing has started, so the student is not worried about the clock", () => {
    expect(html()).toContain(v.mobileLeadAny);
    expect(v.mobileLeadAny).toMatch(/süreniz işlemiyor/);
    expect(html({ screenShare: true })).toContain(v.mobileLead);
  });
});
