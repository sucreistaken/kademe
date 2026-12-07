import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it } from "vitest";
import tr from "@/i18n/messages/candidate.tr.json";
import en from "@/i18n/messages/candidate.en.json";
import { DesktopOnlyGate } from "./DesktopOnlyGate";
import { deviceKind, examPageView, isMobileSignals, mobileMoment, policyForDevice, serverDeviceHint, type MobileMoment } from "./device";
import { policyFromPreset } from "@/lib/proctor/policy";
import { evaluateEnvironment } from "@/lib/proctor/environment";
import type { SectionSummary } from "@/lib/exam-flow";

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const ANDROID = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0.0.0 Mobile Safari/537.36";
const IPAD_DESKTOP_SITE = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15";
const IPAD = "Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const ANDROID_TABLET = "Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0.0.0 Safari/537.36";
const MAC_CHROME = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0.0.0 Safari/537.36";

const headersOf = (h: Record<string, string>) => ({ get: (name: string) => h[name] ?? null });

describe("deviceKind and isMobileSignals (the exam's own rule: no phone, 2026-12-07 tablets allowed)", () => {
  it("a phone is mobile", () => {
    expect(isMobileSignals({ uaMobile: true, hasDisplayMedia: false, coarsePointer: true, userAgent: ANDROID })).toBe(true);
    expect(isMobileSignals({ uaMobile: undefined, hasDisplayMedia: false, coarsePointer: true, userAgent: IPHONE })).toBe(true);
    // An iPhone asking for the desktop site says Macintosh too; its screen gives it away.
    expect(deviceKind({ uaMobile: undefined, hasDisplayMedia: false, coarsePointer: true, userAgent: IPAD_DESKTOP_SITE, maxTouchPoints: 5, screenShortSide: 393 })).toBe("phone");
  });

  it("a tablet is a tablet, not mobile", () => {
    const ipadDesktopSite = { uaMobile: undefined, hasDisplayMedia: false, coarsePointer: true, userAgent: IPAD_DESKTOP_SITE, maxTouchPoints: 5, screenShortSide: 820 };
    expect(deviceKind(ipadDesktopSite)).toBe("tablet");
    expect(isMobileSignals(ipadDesktopSite)).toBe(false);
    expect(deviceKind({ uaMobile: undefined, hasDisplayMedia: false, coarsePointer: true, userAgent: IPAD, maxTouchPoints: 5, screenShortSide: 744 })).toBe("tablet");
    // Chrome on an Android tablet says mobile: false, and may offer screen sharing.
    expect(deviceKind({ uaMobile: false, hasDisplayMedia: true, coarsePointer: true, userAgent: ANDROID_TABLET, maxTouchPoints: 10, screenShortSide: 800 })).toBe("tablet");
    // No screen size known: a tablet UA stays a tablet.
    expect(deviceKind({ uaMobile: undefined, hasDisplayMedia: false, coarsePointer: true, userAgent: IPAD })).toBe("tablet");
  });

  it("a tablet runs without screen sharing and fullscreen; camera, microphone and the rest stay", () => {
    const strict = policyFromPreset("STRICT");
    // Any browser: Chrome on an iPad runs Apple's engine and is never Chromium.
    expect(policyForDevice(strict, "tablet")).toEqual({ ...strict, screenShare: false, fullscreen: false, browserPolicy: "ANY_DESKTOP" });
    expect(policyForDevice(strict, "desktop")).toBe(strict);
    expect(policyForDevice(policyFromPreset("STANDARD"), "tablet")).toMatchObject({ camera: true, microphone: true, fullscreen: false });
    const off = policyFromPreset("OFF");
    expect(policyForDevice(off, "tablet")).toBe(off);
  });

  it("a computer is a desktop, a touch screen laptop included", () => {
    expect(deviceKind({ uaMobile: false, hasDisplayMedia: true, coarsePointer: false, userAgent: MAC_CHROME })).toBe("desktop");
    expect(deviceKind({ uaMobile: false, hasDisplayMedia: true, coarsePointer: true, userAgent: MAC_CHROME, maxTouchPoints: 0, screenShortSide: 900 })).toBe("desktop");
    expect(deviceKind({ uaMobile: undefined, hasDisplayMedia: true, coarsePointer: false, userAgent: IPAD_DESKTOP_SITE, maxTouchPoints: 0, screenShortSide: 900 })).toBe("desktop");
  });
});

describe("serverDeviceHint", () => {
  it("names only a definite phone; everything else waits for the browser", () => {
    expect(serverDeviceHint(headersOf({ "user-agent": IPHONE }))).toBe("mobile");
    expect(serverDeviceHint(headersOf({ "user-agent": ANDROID }))).toBe("mobile");
    expect(serverDeviceHint(headersOf({ "user-agent": MAC_CHROME, "sec-ch-ua-mobile": "?1" }))).toBe("mobile");
    expect(serverDeviceHint(headersOf({ "user-agent": MAC_CHROME, "sec-ch-ua-mobile": "?0" }))).toBe("unknown");
    expect(serverDeviceHint(headersOf({ "user-agent": IPAD_DESKTOP_SITE }))).toBe("unknown");
    expect(serverDeviceHint(null)).toBe("unknown");
  });
});

describe("examPageView and mobileMoment", () => {
  it("shows the exam only once the device is known to be a computer", () => {
    expect(examPageView("mobile")).toBe("block");
    expect(examPageView("unknown")).toBe("wait");
    expect(examPageView("desktop")).toBe("exam");
  });

  const sections = (done: boolean[]) => done.map((d, i) => ({ section: "GRAMMAR", position: i + 1, minutes: 10, itemsLabel: "12", navigable: true, done: d }) as SectionSummary);
  it("says where the student stands", () => {
    expect(mobileMoment({ step: "SECTION_INTRO", sections: sections([false, false]) })).toBe("start");
    expect(mobileMoment({ step: "SECTION_INTRO", sections: sections([true, false]) })).toBe("between");
    expect(mobileMoment({ step: "ITEM", sections: sections([false, false]) })).toBe("running");
  });
});

/**
 * The gate as the server renders it (renderToStaticMarkup takes the server
 * snapshot, as the first paint and hydration do): the exam is never rendered
 * before the browser has decided.
 */
const RUNNER = "EXAM_RUNNER_RENDERED";
const gate = (serverHint: "mobile" | "unknown", moment: MobileMoment, messages: typeof tr = tr) =>
  renderToStaticMarkup(
    createElement(
      NextIntlClientProvider,
      { locale: messages === tr ? "tr" : "en", messages, timeZone: "Europe/Istanbul" } as never,
      createElement(DesktopOnlyGate, { token: "t".repeat(43), serverHint, need: { writing: true }, moment }, createElement("p", null, RUNNER)),
    ),
  );

describe("DesktopOnlyGate on the exam page", () => {
  it("renders nothing, not the exam, while the device is unknown", () => {
    expect(gate("unknown", "start")).toBe("");
  });

  it("a phone gets the desktop-only screen and never the exam", () => {
    const out = gate("mobile", "start");
    expect(out).not.toContain(RUNNER);
    // No screen sharing in this exam: "a computer or a tablet".
    expect(out).toContain(tr.visual.mobileTitleAny);
    expect(out).toContain(tr.visual.mobileLeadAny);
    expect(out).toContain(tr.check.copyLink);
  });

  it("between sections it says finished sections are kept, not that nothing has started", () => {
    const out = gate("mobile", "between");
    expect(out).toContain(tr.examDevice.leadBetweenAny);
    expect(out).not.toContain(tr.visual.mobileLeadAny);
    expect(out).toContain(tr.visual.mobileStepQuiet);
  });

  it("inside a running section it says the clock runs and drops the no-hurry step", () => {
    const out = gate("mobile", "running");
    expect(out).toContain(tr.examDevice.leadRunningAny);
    expect(out).not.toContain(tr.visual.mobileLeadAny);
    expect(out).not.toContain(tr.visual.mobileStepQuiet);
    // The markup escapes the apostrophe in "section's".
    expect(gate("mobile", "running", en as typeof tr)).toContain(en.examDevice.leadRunningAny.replace(/'/g, "&#x27;"));
  });
});

describe("a tablet passes the browser check of every preset (2026-12-07: iPad Safari and iPad Chrome were told to open Chrome)", () => {
  // What iPad Safari and iPad Chrome report: no Chromium brand, no screen sharing, no Window Management, MediaRecorder and WebAssembly present.
  const ipad = { mobile: false, getDisplayMedia: false, isExtendedSupported: false, isExtended: null, fullscreenEnabled: false, mediaRecorder: true, wasm: true, chromium: false };
  it.each(["OFF", "STANDARD", "STRICT"] as const)("%s", (preset) => {
    const verdict = evaluateEnvironment(ipad, policyForDevice(policyFromPreset(preset), "tablet"));
    expect(verdict.blockers).toEqual([]);
  });
  it("the same browser on a computer under STRICT is still sent to Chrome", () => {
    expect(evaluateEnvironment({ ...ipad, getDisplayMedia: true, fullscreenEnabled: true }, policyFromPreset("STRICT")).blockers).toContain("BROWSER_NOT_SUPPORTED");
  });
});
