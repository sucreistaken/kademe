"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Camera, Check, ChevronDown, Clock, Laptop, ShieldCheck, VolumeX, type LucideIcon } from "lucide-react";
import { CandidateColumn } from "@/components/candidate/Shell";
import { MobileBlock } from "@/components/candidate/MobileBlock";
import { currentDeviceKind, deviceBlocked, type DeviceKind } from "@/components/candidate/device";
import { buttonVariants } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Notice } from "@/components/ui/notice";
import { Mascot } from "@/components/visual/mascot";
import { SectionTile } from "@/components/visual/section-look";
import { apiSend } from "@/lib/client/api";
import { stepPath } from "@/lib/candidate-routes";
import { cn } from "@/lib/cn";
import type { CandidateState } from "@/lib/exam-flow";
import { useT } from "@/i18n/candidate-client";
import type { CandidateLocale } from "@/i18n/locale";
import { readSelfName } from "@/lib/student-name";
import { sittingSummary } from "@/components/candidate/exam/teil-screens";

/**
 * The first screen: what this exam is, how long it takes, and exactly what is
 * watched and why, before a single question is shown. Honest disclosure first;
 * the one button comes after the student has read it.
 *
 * Soft look: the sections as one row of coloured tiles (each section keeps its
 * colour through the exam), what is needed as a small checklist, and the
 * consent as one large tick box, all on one laptop screen without scrolling
 * (user request 2026-10-15). Nothing here says anything about a result.
 *
 * The exam runs on a computer or a tablet (user decisions 2026-10-14 and
 * 2026-12-07): a phone gets the MobileBlock instead, whatever the proctoring,
 * and so does a tablet when the exam shares the screen, with the real reasons.
 *
 * A Teil exam (`state.teil`) is named by its purpose and level (a Teil Abschlusstest is a COURSE_TEST, but not the
 * course test), counts parts instead of questions, and at B2 and C1 says the minutes of each of its two sittings.
 *
 * A nameless link (`askName`, the invite wizard's "Link oluştur", 2026-12-07) asks the student's name (required) and
 * e-mail (optional) right above the consent box; they go with the consent, which the server refuses without a name.
 */
export function IntroConsent({
  token,
  locale,
  state,
  consent,
  supportEmail,
  mediaRetentionDays,
  askName = false,
}: {
  token: string;
  locale: CandidateLocale;
  state: CandidateState;
  /** The invitation has no name yet: the student types it here (src/lib/student-name.ts, asksSelfName). */
  askName?: boolean;
  /**
   * The consent text on screen and the language it is in. `turkishBody` is set
   * for a student whose language has no consent text of its own: they read the
   * English text, and may switch to the Turkish one.
   */
  consent: { version: number; body: string; shown: "tr" | "en"; turkishBody: string | null };
  supportEmail: string | null;
  mediaRetentionDays: number;
}) {
  const router = useRouter();
  const t = useT("exam");
  const nav = useT("examNav");
  const sec = useT("section");
  const common = useT("common");
  const res = useT("result");
  const v = useT("visual");
  const te = useT("teilExam");
  const ns = useT("nameStep");
  const [accepted, setAccepted] = useState(false);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  // The server's own rules, run as the student types; the hint under the button names what is missing.
  const typed = askName ? readSelfName({ fullName, email }, locale) : null;
  const nameReason = typed && !typed.ok ? (typed.code === "STUDENT_NAME_REQUIRED" ? ns("nameHint") : ns("emailHint")) : null;
  const [showDetails, setShowDetails] = useState(false);
  const [showTurkish, setShowTurkish] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [kind, setKind] = useState<DeviceKind>("desktop");
  const p = state.proctoring;
  const proctored = p.preset !== "OFF";

  useEffect(() => {
    // Read once after mount: the server cannot know the device.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setKind(currentDeviceKind());
  }, []);
  // A phone never; a tablet unless the exam shares the screen (2026-12-07).
  const computerOnly = proctored && p.screenShare;
  const mobile = deviceBlocked(kind, { screenShare: computerOnly });

  const readingTurkish = showTurkish && consent.turkishBody !== null;
  const consentBody = readingTurkish ? consent.turkishBody : consent.body;

  async function start() {
    setBusy(true);
    setError(null);
    try {
      // The record names the language of the text that was on screen, so say which one it was.
      const next = await apiSend<CandidateState>(token, "/consent", { accepted: true, ...(readingTurkish ? { shown: "tr" } : {}), ...(askName ? { fullName, email } : {}) });
      router.push(stepPath(token, next));
    } catch (err) {
      setError(err instanceof Error ? err.message : common("somethingWrong"));
      setBusy(false);
    }
  }

  if (mobile) {
    return (
      <MobileBlock
        token={token}
        need={{
          camera: proctored && p.camera,
          screenShare: proctored && p.screenShare,
          writing: state.sections.some((s) => s.section === "WRITING"),
        }}
      />
    );
  }

  // A course test claims no level and estimates none: it is a course test, called by its German name above (enter() sets it).
  // A Teil exam is a level's final test or its verification, whatever its mode.
  const teil = state.teil;
  const title = teil
    ? teil.purpose === "FINAL"
      ? te("titleFinal", { level: teil.level })
      : t("titleVerification", { level: teil.level })
    : state.mode === "COURSE_TEST"
      ? t("titleCourseTest")
      : state.mode === "LEVEL_VERIFICATION" && state.claimedLevel
        ? t("titleVerification", { level: state.claimedLevel })
        : t("titlePlacement");

  // Two sittings (B2 and C1): each one's minutes; the longest is the time to keep free in one go.
  const sittings = teil?.sittings === 2 ? sittingSummary(state.sections, 2) : [];
  const unbroken = sittings.length > 1 ? Math.max(...sittings.map((s) => s.minutes)) : state.estimatedMinutes;

  // What to bring: a computer (or a tablet unless the screen is shared), a camera when the exam watches.
  const needs: Array<{ icon: LucideIcon; text: string }> = [
    { icon: Laptop, text: computerOnly ? t("needComputer") : t("needComputerOrTablet") },
    ...(proctored && p.camera ? [{ icon: Camera, text: t("needCamera") }] : []),
    { icon: VolumeX, text: t("needQuiet") },
    { icon: Clock, text: t("needTime", { n: unbroken }) },
  ];

  // The amount on a section tile: "10 soru", "6 metin", "2 görev". An adaptive
  // range reads "12-18 soru" here (short enough for one line); the exam's own
  // section intro explains that it depends on the answers. A Teil module, and a Teil placement's objective section, count parts.
  const amount = (s: CandidateState["sections"][number]) =>
    teil || s.parts
      ? te("parts", { n: s.parts?.length ?? Number(s.itemsLabel) })
      : s.itemsLabel.includes("-")
        ? t("items", { n: s.itemsLabel })
        : s.section === "WRITING" || s.section === "SPEAKING"
          ? t("tasks", { n: s.itemsLabel })
          : s.textOnly
            ? nav("texts", { n: s.itemsLabel })
            : t("items", { n: s.itemsLabel });

  return (
    <CandidateColumn width={1000} padding="px-7 pt-5 pb-5">
      {/* One screen, no scrolling at 1366x768: the header, the sections as one
          row of tiles, then the disclosure on the left and preparation, consent
          and the one button on the right. */}
      <div className="flex items-end justify-between gap-6">
        <div className="min-w-0">
          <Badge tone="mint" size="md">{v("orgPill", { org: state.orgName })}</Badge>
          {/* The exam's own name is the heading; the generic kind of exam sits under it. */}
          <h1 className="mt-2 text-[30px] font-extrabold leading-[1.15] tracking-[-0.02em] text-ink">{state.examName || title}</h1>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
            {state.examName ? <p className="text-[15px] font-bold text-muted">{title}</p> : null}
            <Badge tone="outline" className="tnum">
              <Clock aria-hidden strokeWidth={2.25} />
              {t("total", { n: state.estimatedMinutes })}
            </Badge>
            {sittings.length > 1
              ? sittings.map((s) => (
                  <Badge key={s.sitting} tone="outline" className="tnum" data-role="teil-sitting">
                    {te("sittingMinutes", { n: s.sitting, minutes: s.minutes })}
                  </Badge>
                ))
              : null}
          </div>
          {sittings.length > 1 ? <p className="mt-1.5 text-[13.5px] text-muted">{te("sittingsNote")}</p> : null}
          <p className="mt-2 text-[15px] leading-[1.6] text-ink-2">{t("lead", { org: state.orgName })}</p>
        </div>
        <Mascot pose="wave" size="small" className="-mb-1 hidden sm:block" />
      </div>

      <h2 className="sr-only">{v("sectionsTitle")}</h2>
      <ol
        className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5"
      >
        {/* The order reads left to right; the section number stays for screen readers. */}
        {state.sections.map((s) => (
          <li key={s.section} className="flex flex-col gap-1 rounded-xl border border-line bg-surface px-3 py-2 shadow-card">
            <div className="flex items-center gap-2.5">
              <SectionTile section={s.section} className="size-8 rounded-lg [&_svg]:size-4" />
              <div className="min-w-0 text-[15px] font-bold leading-5 text-ink">
                <span className="sr-only">{v("sectionNumber", { n: s.position })}: </span>
                {sec(s.section)}
              </div>
            </div>
            {/* Never cut off: the line wraps if it must, and the minutes stay together. */}
            <div className="tnum text-[12.5px] font-semibold leading-[1.35] text-ink-2">
              {amount(s)} · <span className="whitespace-nowrap">{t("minutes", { n: s.minutes })}</span>
            </div>
          </li>
        ))}
      </ol>

      <div className="mt-4 grid items-start gap-5 lg:grid-cols-2">
        <div className="rounded-xl border border-line bg-surface px-5 py-4 shadow-card">
          <div className="flex items-center gap-3">
            <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-lg bg-sky-soft text-sky">
              <ShieldCheck className="size-[17px]" strokeWidth={2} />
            </span>
            <h2 className="text-[15px] font-bold text-ink">{proctored ? t("proctoredTitle") : t("notProctored")}</h2>
          </div>
          {proctored ? (
            <ul className="mt-2.5 flex flex-col gap-1.5 text-[13.5px] leading-[1.5] text-ink-2">
              {[
                ...(p.camera ? [t("proctoredCamera")] : []),
                ...(p.screenShare ? [t("proctoredScreen")] : []),
                // A tablet runs without fullscreen (policyForDevice).
                ...(p.fullscreen && kind !== "tablet" ? [t("proctoredFullscreen")] : []),
                ...(p.camera || p.screenShare ? [t("proctoredNoCalls")] : []),
                t("proctoredAi"),
                t("proctoredRetention", { days: mediaRetentionDays }),
              ].map((line) => (
                <li key={line} className="flex gap-2.5">
                  <span aria-hidden className="mt-[8px] size-1.5 shrink-0 rounded-full bg-sky-fill" />
                  {line}
                </li>
              ))}
            </ul>
          ) : null}
          <button
            type="button"
            onClick={() => setShowDetails((open) => !open)}
            aria-expanded={showDetails}
            className="mt-2.5 inline-flex items-center gap-1 rounded-md text-[13px] font-bold text-ink underline decoration-underline underline-offset-2 hover:decoration-ink"
          >
            {t("details")}
            <ChevronDown aria-hidden className={cn("size-4 transition-transform motion-reduce:transition-none", showDetails && "rotate-180")} strokeWidth={2.25} />
          </button>
          {/* No consent text in this language: say so, and offer the Turkish one next to the English one. Never translated by machine. */}
          {consent.turkishBody !== null ? (
            <p className="mt-2 text-[13px] leading-[1.5] text-ink-2">
              {t("consentFallbackNote")}{" "}
              <button
                type="button"
                onClick={() => {
                  setShowTurkish((on) => !on);
                  setShowDetails(true);
                }}
                className="rounded-md font-bold text-ink underline decoration-underline underline-offset-2 hover:decoration-ink"
              >
                {showTurkish ? t("consentShowEnglish") : t("consentShowTurkish")}
              </button>
            </p>
          ) : null}
          {/* The full text scrolls inside the card, so opening it never pushes the button off the screen. */}
          {showDetails ? (
            <p
              lang={readingTurkish ? "tr" : consent.shown}
              dir="ltr"
              className="mt-2.5 max-h-[28vh] overflow-y-auto whitespace-pre-line border-t border-row-line pe-1 pt-2.5 text-start text-[13px] leading-[1.6] text-ink-2"
            >
              {consentBody}
            </p>
          ) : null}
        </div>

        <div>
          <h2 className="text-[15px] font-extrabold text-ink">{v("needTitle")}</h2>
          <ul className="mt-2 grid grid-cols-2 gap-x-4 gap-y-2">
            {needs.map(({ icon: Icon, text }) => (
              <li key={text} className="flex items-center gap-2.5 text-[13px] leading-[1.35] text-ink-2">
                <span aria-hidden className="grid size-7 shrink-0 place-items-center rounded-md bg-accent-soft text-accent">
                  <Icon className="size-[15px]" strokeWidth={2} />
                </span>
                <span className={Icon === Clock ? "tnum" : undefined}>{text}</span>
              </li>
            ))}
          </ul>

          {askName ? (
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <SelfField id="self-name" label={ns("nameLabel")} value={fullName} onChange={setFullName} autoComplete="name" required />
              <SelfField id="self-email" label={ns("emailLabel")} hint={ns("optional")} value={email} onChange={setEmail} autoComplete="email" type="email" dir="ltr" invalid={typed?.ok === false && typed.code === "STUDENT_EMAIL_INVALID"} />
            </div>
          ) : null}

          <label
            className={cn(
              "mt-3 flex cursor-pointer items-start gap-3 rounded-xl border-2 px-4 py-3 transition-colors motion-reduce:transition-none",
              accepted ? "border-accent bg-accent-soft" : "border-line bg-surface hover:border-line-strong",
            )}
          >
            <input type="checkbox" checked={accepted} onChange={(e) => setAccepted(e.target.checked)} className="peer sr-only" />
            <span
              aria-hidden
              className="mt-px grid size-6 shrink-0 place-items-center rounded-sm border-2 border-line-mute bg-surface text-transparent transition-colors peer-checked:border-accent peer-checked:bg-accent peer-checked:text-white peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent motion-reduce:transition-none"
            >
              <Check className="size-4" strokeWidth={3} />
            </span>
            <span className="text-[15px] font-semibold leading-[1.5] text-ink">{t("consentLabel")}</span>
          </label>

          <button
            type="button"
            onClick={start}
            disabled={!accepted || busy || nameReason !== null}
            aria-describedby={!accepted || nameReason ? "start-why" : undefined}
            className={cn(buttonVariants({ variant: "primary", size: "lg" }), "mt-3 h-12 w-full text-[16px]")}
          >
            {busy ? t("starting") : t("start")}
          </button>
          {/* What still keeps the button closed: the name (it sits above the box), then the box. */}
          {nameReason || !accepted ? (
            <p id="start-why" className="mt-2 text-center text-[13px] text-muted">
              {nameReason ?? v("consentHint")}
            </p>
          ) : null}
          {error ? (
            <Notice role="alert" className="mt-2.5 justify-center text-center">
              {error}
            </Notice>
          ) : null}
        </div>
      </div>

      {supportEmail ? (
        <p className="mt-4 text-center text-[13px] text-muted">
          <a className="underline decoration-underline underline-offset-2 hover:text-ink" href={`mailto:${supportEmail}`}>
            {supportEmail}
          </a>
          {" · "}
          <a className="underline decoration-underline underline-offset-2 hover:text-ink" href={`/a/${encodeURIComponent(token)}/rights`}>
            {res("rights")}
          </a>
        </p>
      ) : null}
    </CandidateColumn>
  );
}

/** One field of the name step, the details form's look (InfoForm): the label above, an optional word after it. */
function SelfField({
  id,
  label,
  hint,
  value,
  onChange,
  type = "text",
  autoComplete,
  dir,
  required = false,
  invalid = false,
}: {
  id: string;
  label: string;
  hint?: string;
  value: string;
  onChange: (value: string) => void;
  type?: "text" | "email";
  autoComplete?: string;
  dir?: "ltr";
  required?: boolean;
  invalid?: boolean;
}) {
  return (
    <div>
      <label htmlFor={id} className="text-[13px] font-semibold text-ink">
        {label}
        {hint ? <span className="ms-1.5 font-normal text-muted">{hint}</span> : null}
      </label>
      <input
        id={id}
        type={type}
        value={value}
        dir={dir}
        autoComplete={autoComplete}
        required={required}
        aria-invalid={invalid || undefined}
        spellCheck={false}
        onChange={(e) => onChange(e.target.value)}
        className={cn(
          "mt-1 h-11 w-full rounded-[10px] border bg-surface px-3.5 text-[15px] text-ink outline-none focus:border-ink/40",
          invalid ? "border-2 border-yellow-lip" : "border-line-strong",
        )}
      />
    </div>
  );
}
