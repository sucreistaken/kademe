import type { PanelLocale } from "@/i18n/locale";
import { managerT } from "@/i18n/manager";
import { imageRefsOf } from "@/lib/exam/image-refs";
import { teilPartLabel } from "@/lib/exam/teil/labels";
import type { TeilFormat } from "@/lib/exam/teil/types";
import { editSetOf, type StoredVersion } from "@/server/teil-edit";
import { formatText, TEIL_BANK_PATH } from "@/components/panel/teil-bank/model";
import type { EditorProps } from "./model";

/**
 * What the editor page hands the client: the version as the editor reads it, its header facts and a URL for every
 * picture of its texts and questions (`sign`: a signed storage URL by key).
 */
export async function editorPropsOf(stored: Pick<StoredVersion, "set" | "stimuli" | "items">, locale: PanelLocale, sign: (key: string) => Promise<string>): Promise<EditorProps> {
  const t = managerT(locale);
  const { set } = stored;
  const base = editSetOf(stored);
  const keys = new Set<string>([...base.stimuli.flatMap((s) => s.images.map((i) => i.storageKey)), ...base.items.flatMap((i) => imageRefsOf(i.content).map((r) => r.storageKey))]);
  const pictures: Record<string, string> = {};
  for (const key of keys) pictures[key] = await sign(key);
  return {
    base,
    heading: `${set.level} · ${teilPartLabel(set.part)}`,
    sub: [formatText(set.format as TeilFormat, locale), [t(`teilBank.source${set.source}`), set.provider].filter(Boolean).join(" · "), t("teilBank.versionTag", { n: set.version })].join(" · "),
    title: set.title,
    pictures,
    backHref: `${TEIL_BANK_PATH}/${set.id}`,
    nextVersion: set.version + 1,
  };
}
