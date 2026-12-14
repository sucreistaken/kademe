/**
 * A reading text's title that only says "this is a text" ("Texte", "Lesetext", "Text", "Die Texte", "Texte A bis E"):
 * the exam does not show it (UX review 2026-12-14: a heading that names nothing). A real title ("Kurzmeldungen",
 * "Text 2: Durchsage im Zug") stays. The title still keys the student's notes and is read by the passage parser.
 */
const GENERIC = /^(?:die\s+)?(?:lese)?texte?(?:\s+[a-z0-9]+\s*(?:bis|[-–])\s*[a-z0-9]+)?[.:]?$/i;

export function genericTitle(title: string): boolean {
  return GENERIC.test(title.trim().replace(/\s+/g, " "));
}
