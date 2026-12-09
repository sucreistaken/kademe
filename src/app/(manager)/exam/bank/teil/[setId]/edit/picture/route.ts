import type { NextRequest } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { teilSets } from "@/db/schema";
import { can } from "@/lib/authorize";
import { getStorage } from "@/lib/storage";
import { convertTeilPicture, pictureToken } from "@/server/teil-picture";
import { currentUser } from "@/server/session";

export const dynamic = "force-dynamic";

/** A phone photo fits; anything larger is not a picture for an exam text. */
const MAX_BYTES = 15 * 1024 * 1024;
const PREVIEW_SECONDS = 3600;

/**
 * A picture the owner adds to a text in the set editor (spec 2026-12-10-teil-set-editor): converted as the import
 * converts it (`convertTeilPicture`), stored under its content-addressed bank key, and answered with its size, a
 * preview URL and the upload proof the save asks for (`pictureToken`). Nothing is written to the set: the picture joins
 * it only when the edit is saved. A route rather than a server action, so a photo is not held to the 1 MB action body.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ setId: string }> }) {
  const user = await currentUser();
  if (!user) return Response.json({ error: "unauthorized" }, { status: 401 });
  if (!can(user, "bank:approve")) return Response.json({ error: "forbidden" }, { status: 403 });
  const { setId } = await params;
  if (!z.uuid().safeParse(setId).success) return Response.json({ error: "not found" }, { status: 404 });
  const [set] = await db.select({ id: teilSets.id }).from(teilSets).where(and(eq(teilSets.id, setId), eq(teilSets.orgId, user.orgId)));
  if (!set) return Response.json({ error: "not found" }, { status: 404 });

  let file: FormDataEntryValue | null = null;
  try {
    file = (await req.formData()).get("file");
  } catch {
    file = null;
  }
  if (!(file instanceof File)) return Response.json({ error: "no file" }, { status: 400 });
  if (file.size > MAX_BYTES) return Response.json({ error: "too large" }, { status: 413 });

  let picture;
  try {
    picture = await convertTeilPicture(new Uint8Array(await file.arrayBuffer()));
  } catch {
    return Response.json({ error: "unreadable" }, { status: 422 });
  }
  const storage = getStorage();
  await storage.putObject(picture.storageKey, picture.mime, picture.bytes);
  const measured = { storageKey: picture.storageKey, w: picture.w, h: picture.h };
  return Response.json({ ...measured, url: await storage.getSignedUrl(picture.storageKey, PREVIEW_SECONDS), token: pictureToken(measured) });
}
