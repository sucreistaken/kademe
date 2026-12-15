import { matchingTargets, type CandidateItem } from "@/lib/exam/safe";
import { gapRowNumber } from "@/lib/exam/insertion-gaps";
import type { ItemAnswer } from "@/lib/exam/types";
import { partInstructionShown, promptSaidByPart } from "./part-instruction";
import { withMatch, type TargetView } from "./match-targets";
import { nextEmptyRow } from "./match-ui";

/*
 * The plain question rows of a Teil listening page (prototype 2026-12-14, `.box.lq`): one row per statement or
 * question, coloured by its state (yellow open, blue answered), the stem on the start side, a small state word, the
 * options as white buttons on the end side (under the stem when the row is narrow). Pure helpers, so the row look can be
 * tested without a browser.
 */

/**
 * How a listening question is drawn: true/false rows, a one-answer choice row, a one-answer choice of pictures (A1 and
 * A2 Hören: three pictures side by side, `pictureWell`), "who says what" rows (matching whose targets are words, every
 * target a button), people to statements (the people as slots, the statements once as one list,
 * `speakersToStatements`), picture matching (a strip of the pictures and a row of letters per person,
 * ListeningPictureMatch), or the full question view.
 */
export type ListenRowKind = "tf" | "choice" | "pictures" | "match" | "speakers" | "picture" | "other";

export function listenRowKind(item: Pick<CandidateItem, "content">): ListenRowKind {
  const c = item.content;
  if (c.kind === "TFNG") return "tf";
  if (c.kind === "CHOICE" && !c.multiple) return c.options.some((o) => o.image) ? "pictures" : "choice";
  // Pictures keep their gallery; gap rows ("Lücke 1") are a text insertion, which uses each sentence once.
  if (c.kind === "MATCHING" && c.left.length > 0 && c.right.length > 0 && !c.right.some((r) => r.image) && !c.left.every((l) => gapRowNumber(l.text) !== null))
    return speakersToStatements(c) ? "speakers" : "match";
  // Pictures to people (A2 Hören "Gespräch"): every target a picture, rows that are not gaps.
  if (c.kind === "MATCHING" && c.left.length > 0 && c.right.length > 0 && c.right.every((r) => r.image) && !c.left.every((l) => gapRowNumber(l.text) !== null))
    return "picture";
  return "other";
}

/** A target that is a statement to read, not a name or a few words: this many words or more ("Im Moment ist alles günstiger."). */
const STATEMENT_WORDS = 4;

/**
 * People to statements (B2 Hören 1 "Welche Aussage (a bis j) passt zu welcher Person?", C1 Hören 1 and 2B, B1 Hören 2
 * "Welche Aussage passt zu welcher Ansage?"): more targets than rows, most of them whole statements. As buttons on every
 * row the same ten sentences stood under each person, so each person read as a new question with the same options
 * (owner 2026-12-15: "inanılmaz soft, no-brainer olmalı"); they are listed once instead. Measured on the bank
 * (2026-12-15), the other listening matching keeps its buttons: three speakers for many statements (B1 Hören 4, B2
 * Hören 3), three verdicts for four people (C1 Hören 2A), tasks of a word or two (B1 Hören 2 "Dekoration", "Grill").
 */
export function speakersToStatements(c: { left: ReadonlyArray<unknown>; right: ReadonlyArray<{ text: string; image?: unknown }> }): boolean {
  if (c.right.length <= c.left.length || c.right.some((r) => r.image)) return false;
  // A target's words after the set's own letter: "a: Meine Frau ist froh ..." is counted without the "a:".
  const statements = matchingTargets([...c.right]).filter((r) => r.label.split(/\s+/u).filter(Boolean).length >= STATEMENT_WORDS).length;
  return statements * 2 > c.right.length;
}

/** The letter and the words of a statement as the list shows them: the set's own letter when the label prints it ("e) ..."). */
export function statementParts(v: Pick<TargetView, "badge" | "label" | "ownLetter" | "numbered">): { letter: string; text: string } {
  const own = v.ownLetter && !v.numbered ? /^([A-Za-z])(?:[).:]\s*|\s+)(\S[\s\S]*)$/u.exec(v.label.trim()) : null;
  return own ? { letter: own[1], text: own[2] } : { letter: v.badge, text: v.label };
}

/** A person (or a speaker) named by a role and a number: "Person 3", "Sprecher/in 1", "Teilnehmerin 2". */
const PERSON = /^(?:person|sprecher|sprecherin|teilnehmer|teilnehmerin|hörer|hörerin|anrufer|anruferin|gast)(?:\/-?in)?(?![\p{L}])/iu;
/** A row that names a numbered thing: "Ansage 2", "Text 3", "Nachricht 1" (or a person, see PERSON). */
const NUMBERED = /^\p{L}+\s+\d{1,2}$/u;

/** The line over the statements: "Was sagt Person 3?", or "Was passt zu Ansage 2?" when the rows are not people. */
export function speakerTitleKey(rowText: string): "speakerRowsTitle" | "cardRowsTitle" {
  const t = rowText.trim();
  return NUMBERED.test(t) && !PERSON.test(t) ? "cardRowsTitle" : "speakerRowsTitle";
}

/**
 * Whether a people-to-statements question says its own prompt over its people. The slots and "Was sagt Person 3?" say
 * what to do and the set's instruction over the page says the rules ("zwei Aussagen passen zu keiner Person"), so a
 * prompt such as "Aufnahme 2: Welche Aussage passt zu Person 3, welche zu Person 4?" only repeats them. It stays when the
 * page shows no instruction of the set: then it is the only place the rules are said.
 */
export function speakerPromptShown(item: Pick<CandidateItem, "part" | "prompt">): boolean {
  if (!item.prompt.trim()) return false;
  const part = item.part;
  return !(part && part.instruction.trim() && partInstructionShown(part, item.prompt));
}

/**
 * A statement clicked while `now` is the current person (people to statements): the answer after it and the person
 * current after it. The statement goes to `now` (their own pick clicked again takes it back) and the next person of the
 * question without one becomes current; `now` stays current after taking a statement back, or when every other person
 * has one. A statement another person holds stays theirs too: the answer keeps one statement per person, nothing more.
 */
export function pickStatement(
  matches: Readonly<Record<string, string>>,
  rowIds: readonly string[],
  now: string,
  targetId: string,
): { matches: Record<string, string>; current: string } {
  const next = matches[now] === targetId ? null : targetId;
  const after = withMatch({ ...matches }, now, next);
  return { matches: after, current: next === null ? now : nextEmptyRow(rowIds, after, now) };
}

/** A statement's own words, folded, to find it in another question of the part: target ids are aliased per question. */
export const statementKey = (text: string): string => text.replace(/\s+/gu, " ").trim().toLocaleLowerCase("de");

/**
 * Who holds each statement in the other people-to-statements questions of the part (B2 Hören 1: one question per
 * recording, all with the same statements a to j; Person 1 of Aufnahme 1 holds c while Aufnahme 2 is answered): the
 * statement's key (`statementKey`) to the words of the rows that hold it ("Person 1"), in page order.
 */
export function heldInOthers(
  item: Pick<CandidateItem, "sequence" | "part">,
  others: ReadonlyArray<{ item: Pick<CandidateItem, "sequence" | "content" | "part">; answer: ItemAnswer | null | undefined }>,
): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const o of others) {
    const c = o.item.content;
    if (o.item.sequence === item.sequence || c.kind !== "MATCHING" || o.item.part?.id !== item.part?.id || listenRowKind(o.item) !== "speakers") continue;
    const matches = o.answer?.matches ?? {};
    for (const row of c.left) {
      const target = c.right.find((r) => r.id === matches[row.id]);
      if (!target) continue;
      const key = statementKey(target.text);
      out.set(key, [...(out.get(key) ?? []), row.text.trim()]);
    }
  }
  return out;
}

/** Options short enough (up to four, each 20 letters or fewer) to stand side by side; longer ones are stacked. */
export function sideBySide(texts: readonly string[]): boolean {
  return texts.length > 0 && texts.length <= 4 && texts.every((t) => t.trim().length <= 20);
}

/**
 * What waves when a card of the top bar brings `el` into view (a question's place on the page, or a matching row;
 * `.exam-wave`, user 2026-12-15): a box itself (a question's box, a matching row), else the question's boxes inside it
 * (a question of several statement rows waves all of them), else its matching rows (picture matching: the rows are its
 * boxes), else the element as a whole.
 */
export function waveBoxes<E extends { matches: (s: string) => boolean; querySelectorAll: (s: string) => ArrayLike<E> }>(el: E): E[] {
  if (el.matches("[data-question-box], [data-match-row]")) return [el];
  for (const inner of ["[data-question-box]", "[data-match-row]"]) {
    const found = Array.from(el.querySelectorAll(inner));
    if (found.length > 0) return found;
  }
  return [el];
}

/** The flattest and the tallest shape a picture well takes (height per width): 16:9 and a square. */
const WELL_FLAT = 9 / 16;
const WELL_TALL = 1;

/**
 * The shape (CSS aspect-ratio, "1 / 0.75") of the picture well every option of a choice of pictures shares (owner
 * 2026-12-15: under book covers of different heights the labels stood at different heights). One shape for all, as tall
 * as the tallest picture asks, kept between 16:9 and a square: each picture is shown whole in it and centred, and the
 * labels under the wells start on one line.
 */
export function pictureWell(images: ReadonlyArray<{ w: number; h: number } | null | undefined>): string {
  const ratios = images.flatMap((im) => (im && im.w > 0 && im.h > 0 ? [im.h / im.w] : []));
  const tallest = ratios.length > 0 ? Math.max(...ratios) : 3 / 4;
  const ratio = Math.min(WELL_TALL, Math.max(WELL_FLAT, tallest));
  return `1 / ${Number(ratio.toFixed(4))}`;
}

/** Prompts that only say how to answer a true/false row ("Richtig oder falsch?"): the buttons say it already. */
const ANSWER_HOW = /^(richtig\s+oder\s+falsch|ja\s+oder\s+nein|stimmt\s+das)\s*[?.!]?$/iu;

/**
 * Whether a true/false or "who says what" question's own prompt is shown above its statement rows: only when it adds something, not when
 * it just says "Richtig oder falsch?" or the part's instruction over the page says it already.
 */
export function tfPromptShown(item: Pick<CandidateItem, "part" | "prompt">): boolean {
  const p = item.prompt.replace(/\s+/gu, " ").trim();
  if (!p || ANSWER_HOW.test(p)) return false;
  return !promptSaidByPart(item);
}

/** The label before a statement: the question's number, and for a question of several statements its place in it. */
export function statementLabel(number: number, index: number, count: number): string {
  return count > 1 ? `${number}.${index + 1}` : String(number);
}

/**
 * The number a row of a listening matching question shows (row `index`, 0-based), so the card row of a part of one
 * matching question names its cards as the rows are numbered: a person of picture matching by their place ("2",
 * ListeningPictureMatch), a "who says what" statement as statementLabel ("1.2"). Null for a question drawn otherwise.
 */
export function matchRowLabel(item: Pick<CandidateItem, "content">, number: number, index: number): string | null {
  const kind = listenRowKind(item);
  if (item.content.kind !== "MATCHING" || (kind !== "match" && kind !== "speakers" && kind !== "picture")) return null;
  return kind === "picture" ? String(index + 1) : statementLabel(number, index, item.content.left.length);
}
