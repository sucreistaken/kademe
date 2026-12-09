import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { TEIL_BANK_PATH } from "@/components/panel/teil-bank/model";
import { editorPropsOf } from "@/components/panel/teil-editor/props";
import { TeilSetEditor } from "@/components/panel/teil-editor/teil-editor";
import { managerLocale } from "@/i18n/manager-locale";
import { getStorage } from "@/lib/storage";
import { editRefusal, loadStoredVersion } from "@/server/teil-edit";
import { requireUser } from "@/server/session";

export const dynamic = "force-dynamic";

/** Signed picture URLs live this long on the editor page. */
const MEDIA_SECONDS = 3600;

/**
 * The Teil set editor (spec 2026-12-10-teil-set-editor) for a user who may approve bank content. Only the newest
 * version of a key opens here, never a dialogue; anything else goes back to the set page, which says why. Another
 * org's set, or an id that is not one, is not found.
 */
export default async function TeilSetEditPage({ params }: { params: Promise<{ setId: string }> }) {
  const user = await requireUser("bank:approve");
  const locale = await managerLocale();
  const { setId } = await params;
  if (!z.uuid().safeParse(setId).success) notFound();
  const stored = await loadStoredVersion(user.orgId, setId);
  if (!stored) notFound();
  if (editRefusal(stored)) redirect(`${TEIL_BANK_PATH}/${setId}`);
  const storage = getStorage();
  const props = await editorPropsOf(stored, locale, (key) => storage.getSignedUrl(key, MEDIA_SECONDS));
  return <TeilSetEditor {...props} />;
}
