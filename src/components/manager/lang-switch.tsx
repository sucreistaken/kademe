import { setManagerLocale } from "@/app/(manager)/locale-action";
import { PANEL_LOCALES, type PanelLocale } from "@/i18n/locale";
import { managerT } from "@/i18n/manager";
import { cn } from "@/lib/cn";

const LANGUAGE_LABEL = { tr: "nav.languageTr", en: "nav.languageEn", de: "nav.languageDe" } as const satisfies Record<PanelLocale, string>;

/**
 * Three words in the header, not a dropdown. It sits on the
 * ink side menu: the current language on a lighter tile, the others plain light
 * text, so nothing competes with the screen's single filled button.
 *
 * A form per locale rather than one select: it works before hydration, and the
 * switch is the kind of thing someone uses once.
 */
export function LangSwitch({ locale }: { locale: PanelLocale }) {
  const t = managerT(locale);

  return (
    <div className="flex items-center gap-0.5" role="group" aria-label={t("nav.language")}>
      {PANEL_LOCALES.map((code) => {
        const active = code === locale;
        return (
          <form key={code} action={setManagerLocale}>
            <input type="hidden" name="locale" value={code} />
            <button
              type="submit"
              aria-current={active ? "true" : undefined}
              className={cn(
                "rounded-[6px] px-1.5 py-1 text-[12px]",
                active
                  ? "bg-sidebar-accent font-medium text-white"
                  : "text-sidebar-foreground hover:bg-sidebar-accent hover:text-white",
              )}
            >
              {t(LANGUAGE_LABEL[code])}
            </button>
          </form>
        );
      })}
    </div>
  );
}
