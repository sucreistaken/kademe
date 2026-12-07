/**
 * A student's name and e-mail, pure: the rules the invite list checks a row by, and the same rules for a student who
 * types their own name on a nameless link's first page (the consent screen). One place, so a name the panel would have
 * refused in a list is refused on the link too.
 */

export const MAX_NAME_LENGTH = 120;
const MAX_EMAIL_LENGTH = 254;
const EMAIL_RE = /^[^@\s<>",;]+@[^@\s<>",;.]+(\.[^@\s<>",;.]+)+$/;

export const isEmail = (value: string): boolean => {
  const v = value.trim();
  return v.length <= MAX_EMAIL_LENGTH && EMAIL_RE.test(v);
};

/** Spaces collapsed, 2 to MAX_NAME_LENGTH characters (an emoji is one), no angle brackets and no "@". The cleaned name, or null. */
export function cleanStudentName(value: string): string | null {
  const name = value.replace(/\s+/g, " ").trim();
  const length = Array.from(name).length;
  return length >= 2 && length <= MAX_NAME_LENGTH && !/[<>@]/.test(name) ? name : null;
}

/**
 * A name typed all in lower case ("kadir ay") is written the usual way
 * ("Kadir Ay"), each word and each part after a hyphen starting with a
 * capital. A name with any capital letter is kept exactly as typed: the
 * teacher chose it (van der Berg, McDonald, KADİR AY). `locale` decides the
 * dotted i: "ilker" is "İlker" in Turkish and "Ilker" in English.
 */
export function tidyStudentName(name: string, locale: "tr" | "en"): string {
  if (name !== name.toLocaleLowerCase(locale)) return name;
  return name.replace(/(^|[\s-])(\p{Ll})/gu, (_, before: string, letter: string) => before + letter.toLocaleUpperCase(locale));
}

/** Why a student's own name and e-mail cannot be saved: the name is missing or unusable, or an e-mail was typed and is not one. */
export type SelfNameProblem = "STUDENT_NAME_REQUIRED" | "STUDENT_EMAIL_INVALID";

/**
 * What a student typed on a nameless link's first page: the name is required (the list's rules, lower case tidied
 * by the student's language: Turkish capitals for a Turkish screen), the e-mail optional (empty is null). Anything that
 * is not a string reads as empty.
 */
export function readSelfName(input: { fullName?: unknown; email?: unknown }, locale: string): { ok: true; fullName: string; email: string | null } | { ok: false; code: SelfNameProblem } {
  const raw = typeof input.fullName === "string" ? input.fullName : "";
  const name = cleanStudentName(raw);
  if (!name) return { ok: false, code: "STUDENT_NAME_REQUIRED" };
  const email = typeof input.email === "string" ? input.email.trim() : "";
  if (email && !isEmail(email)) return { ok: false, code: "STUDENT_EMAIL_INVALID" };
  return { ok: true, fullName: tidyStudentName(name, locale === "tr" ? "tr" : "en"), email: email || null };
}

/** A language exam invitation without a name (a nameless link, decision 2026-12-07): its student types the name on the first page. */
export function asksSelfName(ctx: { assessment: { solution: string }; candidate: { fullName: string | null } }): boolean {
  return ctx.assessment.solution === "LANGUAGE_EXAM" && !ctx.candidate.fullName?.trim();
}

/** The name the panel shows: the student's, or the nameless link's label until the student types one. */
export function shownStudentName(name: string | null | undefined, nameless: string): string {
  return name?.trim() ? name : nameless;
}
