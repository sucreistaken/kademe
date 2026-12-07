/**
 * The language exam runs on a computer or a tablet, never on a phone (user
 * decisions 2026-10-14 "desktop only", widened 2026-12-07 "tablette de
 * açabilsinler"; a tablet runs without screen sharing, policyForDevice). These are the pure halves of that rule, shared by the
 * browser check (isMobileDevice in MobileBlock.tsx) and the exam page's gate
 * (DesktopOnlyGate). "Mobile" in this code means a phone.
 */
import type { ProctoringPolicy } from "@/lib/proctor/policy";

/** What the browser says about itself. */
export type BrowserSignals = {
  /** navigator.userAgentData.mobile; undefined where the browser has no userAgentData (Safari, Firefox). */
  uaMobile: boolean | undefined;
  hasDisplayMedia: boolean;
  coarsePointer: boolean;
  userAgent: string;
  /** navigator.maxTouchPoints; 0 on a Mac, above 1 on an iPad asking for the desktop site. */
  maxTouchPoints?: number;
  /** The screen's short side in CSS pixels: below PHONE_SHORT_SIDE is a phone, whatever the UA claims. */
  screenShortSide?: number;
};

export type DeviceKind = "phone" | "tablet" | "desktop";

/** The smallest tablet (iPad mini) is 744 CSS pixels on its short side, the largest phones about 440. */
export const PHONE_SHORT_SIDE = 600;

const PHONE_UA = /iPhone|iPod|Windows Phone|Android.*Mobile/i;
const TABLET_UA = /iPad|Android(?!.*Mobile)/i;

/**
 * 1. The browser says mobile (Chrome on an Android phone; an Android tablet
 *    says false), or a phone UA: a phone.
 * 2. A tablet UA (iPad, Android without "Mobile", or a Mac UA with touch
 *    points, which is iPadOS asking for the desktop site), or a touch-only
 *    browser that cannot share a screen: a tablet, unless its screen is
 *    phone-sized (an iPhone asking for the desktop site also says Macintosh).
 * 3. Everything else is a computer, a touch screen laptop included.
 */
export function deviceKind(s: BrowserSignals): DeviceKind {
  if (s.uaMobile || PHONE_UA.test(s.userAgent)) return "phone";
  const tabletUa = TABLET_UA.test(s.userAgent) || (/Macintosh/.test(s.userAgent) && (s.maxTouchPoints ?? 0) > 1);
  const touchOnly = !s.hasDisplayMedia && s.coarsePointer;
  if (!tabletUa && !touchOnly) return "desktop";
  return s.screenShortSide !== undefined && s.screenShortSide > 0 && s.screenShortSide < PHONE_SHORT_SIDE ? "phone" : "tablet";
}

/** A phone: the only device that gets the "use a computer or a tablet" screen. */
export function isMobileSignals(s: BrowserSignals): boolean {
  return deviceKind(s) === "phone";
}

/**
 * The proctoring a tablet actually runs (user 2026-12-07: "tablette ekran
 * paylaşmasın"): the camera, the microphone and leaving the page are watched
 * as on a computer; the screen is not shared (a tablet browser cannot) and
 * fullscreen is not asked (iPhone has no Fullscreen API, iPadOS a partial one
 * with an overlay button and a swipe that leaves it), so neither blocks nor
 * flags a tablet student for something they could not do. Any browser is
 * accepted: on an iPad every browser, Chrome included, runs Apple's engine
 * and never counts as Chromium, so STRICT's CHROMIUM_ONLY told a student who
 * had installed Chrome to "open it in Chrome" (2026-12-07, real iPad).
 */
export function policyForDevice<P extends Pick<ProctoringPolicy, "fullscreen" | "screenShare" | "browserPolicy">>(policy: P, kind: DeviceKind): P {
  if (kind !== "tablet") return policy;
  if (!policy.fullscreen && !policy.screenShare && policy.browserPolicy === "ANY_DESKTOP") return policy;
  return { ...policy, fullscreen: false, screenShare: false, browserPolicy: "ANY_DESKTOP" };
}

/** The browser's own reading of the device; a computer outside the browser. */
export function currentDeviceKind(): DeviceKind {
  if (typeof navigator === "undefined" || typeof window === "undefined") return "desktop";
  const uaData = (navigator as Navigator & { userAgentData?: { mobile?: boolean } }).userAgentData;
  return deviceKind({
    uaMobile: uaData?.mobile,
    hasDisplayMedia: !!navigator.mediaDevices && "getDisplayMedia" in navigator.mediaDevices,
    coarsePointer: window.matchMedia?.("(pointer: coarse)").matches ?? false,
    userAgent: navigator.userAgent,
    maxTouchPoints: navigator.maxTouchPoints ?? 0,
    screenShortSide: Math.min(window.screen?.width ?? 0, window.screen?.height ?? 0),
  });
}

/**
 * The server's reading of the request: only a definite phone signal
 * (Sec-CH-UA-Mobile ?1 or a phone UA) is "mobile", so a phone sees the
 * desktop-only screen in the first paint. Anything else is "unknown" and the
 * browser decides (an iPad asking for the desktop site says "Macintosh").
 */
export function serverDeviceHint(h: { get(name: string): string | null } | null): "mobile" | "unknown" {
  if (!h) return "unknown";
  return h.get("sec-ch-ua-mobile") === "?1" || PHONE_UA.test(h.get("user-agent") ?? "") ? "mobile" : "unknown";
}

/** What the exam page shows for a device verdict: nothing at all until the device is known. */
export function examPageView(device: "mobile" | "desktop" | "unknown"): "block" | "exam" | "wait" {
  return device === "mobile" ? "block" : device === "desktop" ? "exam" : "wait";
}

/**
 * Where the student stands, for the phone screen's lead: before the first
 * section (nothing has started), between sections (finished ones are kept,
 * the next clock waits), or inside a running section (its clock runs).
 */
export type MobileMoment = "start" | "between" | "running";

export function mobileMoment(state: { step: string; sections: ReadonlyArray<{ done: boolean }> }): MobileMoment {
  if (state.step === "ITEM") return "running";
  return state.sections.some((s) => s.done) ? "between" : "start";
}
