"use client";

import { useT } from "@/i18n/candidate-client";

const UMLAUTS = ["ä", "ö", "ü", "ß", "Ä", "Ö", "Ü"];

/** Inserts a character at the caret of the last focused field. */
export function UmlautBar({ onInsert }: { onInsert: (ch: string) => void }) {
  const t = useT("exam");
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2" aria-label={t("umlautBar")} data-role="umlaut-keys">
      {UMLAUTS.map((ch) => (
        <button
          key={ch}
          type="button"
          // Keep focus in the field so the character lands at the caret.
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onInsert(ch)}
          className="size-[38px] rounded-[9px] border border-[#b9ab78] bg-white text-[17px] text-ex-ink hover:border-ex-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ex-teal max-sm:h-11 max-sm:w-10"
        >
          {ch}
        </button>
      ))}
    </div>
  );
}

export function insertAt(el: HTMLInputElement | HTMLTextAreaElement | null, ch: string, current: string) {
  if (!el) return current + ch;
  const start = el.selectionStart ?? current.length;
  const end = el.selectionEnd ?? current.length;
  const next = current.slice(0, start) + ch + current.slice(end);
  requestAnimationFrame(() => {
    el.focus();
    el.setSelectionRange(start + ch.length, start + ch.length);
  });
  return next;
}
