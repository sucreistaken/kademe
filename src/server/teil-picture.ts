import { createHash } from "node:crypto";
import sharp from "sharp";
import { BANK_IMAGE_KEY } from "@/lib/exam/image-refs";
import { signLocalKey, verifyLocalKeySignature } from "@/lib/storage";

/*
 * A picture of a Teil set, converted the one way both the import and the panel's set editor convert it: as
 * scripts/bank-images.ts does it for scene pictures, EXIF-rotated, at most 1200 px wide, webp quality 78, stored under a
 * content-addressed bank key ("bank/images/<sha16>.webp").
 */

const IMAGE_WIDTH = 1200;
const IMAGE_QUALITY = 78;

export type ConvertedPicture = { storageKey: string; w: number; h: number; bytes: Uint8Array; mime: "image/webp" };

/** Converts a picture file (a path) or its bytes. Throws when sharp cannot read it. */
export async function convertTeilPicture(input: string | Uint8Array): Promise<ConvertedPicture> {
  const webp = await sharp(input).rotate().resize({ width: IMAGE_WIDTH, withoutEnlargement: true }).webp({ quality: IMAGE_QUALITY }).toBuffer();
  const meta = await sharp(webp).metadata();
  const storageKey = `bank/images/${createHash("sha256").update(webp).digest("hex").slice(0, 16)}.webp`;
  if (!BANK_IMAGE_KEY.test(storageKey)) throw new Error(`picture key ${storageKey} is not a bank picture key`);
  return { storageKey, w: meta.width ?? 0, h: meta.height ?? 0, bytes: new Uint8Array(webp), mime: "image/webp" };
}

/** How long an uploaded picture may wait in the editor before its save. */
const TOKEN_MS = 24 * 60 * 60 * 1000;

type Measured = { storageKey: string; w: number; h: number };
const signed = (p: Measured) => `teil-picture:${p.storageKey}:${p.w}x${p.h}`;

/**
 * The editor's proof that a picture came through its upload with this key and size: "<expires>.<hmac>". A save takes a
 * picture the stored version does not have only with a valid proof, so a request cannot point a set at an arbitrary
 * stored object or claim another size.
 */
export function pictureToken(p: Measured, now = Date.now()): string {
  const expires = now + TOKEN_MS;
  return `${expires}.${signLocalKey(signed(p), expires)}`;
}

export function pictureTokenValid(p: Measured, token: string | undefined): boolean {
  if (!token || !BANK_IMAGE_KEY.test(p.storageKey)) return false;
  const dot = token.indexOf(".");
  if (dot <= 0) return false;
  return verifyLocalKeySignature(signed(p), Number(token.slice(0, dot)), token.slice(dot + 1));
}
