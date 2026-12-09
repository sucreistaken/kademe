"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { EDIT_LIMITS, type EditDraft } from "@/lib/exam/teil/edit";
import { BANK_IMAGE_KEY } from "@/lib/exam/image-refs";
import type { ItemContent, ItemKey } from "@/lib/exam/types";
import { restoreTeilSetVersion, saveTeilSetEdit, type SaveEditResult } from "@/server/teil-edit";
import { requireUser } from "@/server/session";

/*
 * The panel's Teil set editor (spec 2026-12-10-teil-set-editor): save an edit as a new version of the set, and write an
 * older version again as the newest. Both need `bank:approve` (OWNER, MANAGER) and stay inside the user's org.
 */

const LIST = "/exam/bank/teil";

function refresh(...ids: string[]) {
  revalidatePath(LIST);
  revalidatePath("/exam/bank");
  for (const id of ids) revalidatePath(`${LIST}/${id}`);
}

const picture = z.object({
  storageKey: z.string().regex(BANK_IMAGE_KEY),
  w: z.number().int().min(1).max(20000),
  h: z.number().int().min(1).max(20000),
  alt: z.string().max(EDIT_LIMITS.alt),
  card: z.string().max(EDIT_LIMITS.title).optional(),
});

/** Content and key are checked field by field against the stored item (`editProblems`); here only their outline. */
const json = z.looseObject({ kind: z.string() });

const inputSchema = z.object({
  setId: z.uuid(),
  draft: z.object({
    instruction: z.string().max(EDIT_LIMITS.instruction),
    stimuli: z
      .array(
        z.object({
          id: z.uuid(),
          title: z.string().max(EDIT_LIMITS.title),
          body: z.string().max(EDIT_LIMITS.body),
          images: z.array(picture).max(12),
        }),
      )
      .max(40),
    items: z.array(z.object({ id: z.uuid(), prompt: z.string().max(EDIT_LIMITS.prompt), content: json, key: json })).max(200),
  }),
  pictures: z.record(z.string().regex(BANK_IMAGE_KEY), z.string().max(200)),
});

export type SaveTeilEditState = SaveEditResult | { ok: false; code: "BAD_INPUT" };

/** Saves the editor's draft of a set version; on success the new version's page is the place to go. */
export async function saveTeilSetEditAction(input: unknown): Promise<SaveTeilEditState> {
  const user = await requireUser("bank:approve");
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, code: "BAD_INPUT" };
  const { setId, draft, pictures } = parsed.data;
  const typed: EditDraft = {
    instruction: draft.instruction,
    stimuli: draft.stimuli,
    items: draft.items.map((i) => ({ id: i.id, prompt: i.prompt, content: i.content as unknown as ItemContent, key: i.key as unknown as ItemKey })),
  };
  const res = await saveTeilSetEdit(user, setId, typed, pictures);
  if (res.ok) refresh(setId, res.setId);
  return res;
}

const RESTORE_ERROR = { NOT_FOUND: null, NEWEST: "state", SAME: "state", STALE: "stale" } as const;

/** "Restore this version" on an older version's page: its rows written again as the newest version. */
export async function restoreTeilSetVersionAction(formData: FormData): Promise<void> {
  const user = await requireUser("bank:approve");
  const id = String(formData.get("setId") ?? "");
  if (!z.uuid().safeParse(id).success) redirect(LIST);
  const res = await restoreTeilSetVersion(user, id);
  if (!res.ok) {
    const error = RESTORE_ERROR[res.code];
    redirect(error ? `${LIST}/${id}?error=${error}` : LIST);
  }
  refresh(id, res.setId);
  redirect(`${LIST}/${res.setId}?done=restoredVersion`);
}
