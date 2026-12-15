/*
 * A part's instruction as one short line over a question screen (owner 2026-12-15: "keep the explanations as short as
 * possible or down to one line; for details and the example the student can watch the introduction video again via a
 * ? sign"; "no more examples, the section intros are fine"). The line says only what to do; the "?" beside it opens
 * the full instruction (without its worked example) and the example on its own. Pure text work, deterministic, no
 * model: it never changes the stored instruction, the keys or the scoring.
 */

export type InstructionLine = {
  /** One line that says the task ("Welche Anzeige passt zu welcher Situation?"); "" only for an empty instruction. */
  short: string;
  /** The instruction as written without its worked example, line breaks kept. */
  full: string;
  /** The worked example ("Beispiel: ... Lösung: C"), line breaks kept, or null when it has none. */
  example: string | null;
  /**
   * Content the instruction carries that the student works with while answering, not a how-to: the terms written up
   * before a lecture, a presentation's outline, the parts of a brochure, an introduction (DSH / telc C1 / Goethe B2 old
   * format Hören). It stays on screen in full under the short line; null for a plain instruction.
   */
  material: string | null;
};

/** A material block needs at least this much text, so a short second how-to line never counts. */
const MATERIAL_MIN = 120;

/** A how-to sentence opens with one of these ("Sie hören ...", "Lesen Sie ...", "Wählen Sie ..."). */
const HOW_TO_START = /^(?:Sie\b|Lesen\b|Hören\b|Wählen\b|Ordnen\b|Ergänzen\b|Kreuzen\b|Markieren\b|Entscheiden\b|Schreiben\b|Notieren\b|Verbessern\b|Beantworten\b)/u;
/** A short heading line: no sentence end, no lead colon, not a how-to ("Silvesterreise Wien", "Einleitung", "Vortrag"). */
const isTitle = (l: string) => l.length <= 70 && !/[.!?:]$/u.test(l) && !HOW_TO_START.test(l);
/** "Hippokrates: griechischer Arzt", "sesshaft werden: sich niederlassen". */
const DEFINITION = /^[^.:!?]{1,60}:\s?\S/u;
const linesOf = (p: string) => p.split("\n").map((l) => l.trim()).filter(Boolean);

/**
 * A paragraph the student answers from rather than a how-to: a list after its lead line ("Folgende Begriffe werden
 * vor dem Vortrag angeschrieben:" then the terms), a list of terms with their meanings, a table, or a block under a
 * short heading (a brochure's part, an "Einleitung", a presentation's slide). A paragraph that opens with a sentence
 * ("Die Moderatorin der Sendung ... diskutiert mit ...") is context, not material: it goes behind the "?".
 */
function isMaterial(paragraph: string): boolean {
  const lines = linesOf(paragraph);
  if (lines.length < 2) return false;
  if (lines[0].endsWith(":") && lines.length >= 3) return true;
  if (lines.length >= 3 && lines.filter((l) => DEFINITION.test(l)).length / lines.length >= 0.6) return true;
  if (lines.some((l) => l.includes("|"))) return true;
  return isTitle(lines[0]);
}

/**
 * The instruction split into its how-to and its material (`material` above), paragraph by paragraph. A one-line
 * heading paragraph right before material ("Präsentation") goes with it. Material shorter than MATERIAL_MIN is none.
 */
export function splitMaterial(full: string): { howTo: string; material: string | null } {
  const paragraphs = full.split(/\n\s*\n/u).map((p) => p.trim()).filter(Boolean);
  const kinds = paragraphs.map(isMaterial);
  paragraphs.forEach((p, i) => {
    if (!kinds[i] && kinds[i + 1] && linesOf(p).length === 1 && isTitle(linesOf(p)[0])) kinds[i] = true;
  });
  const material = paragraphs.filter((_, i) => kinds[i]).join("\n\n");
  if (material.replace(/\s+/gu, " ").length < MATERIAL_MIN) return { howTo: full, material: null };
  return { howTo: paragraphs.filter((_, i) => !kinds[i]).join("\n\n"), material: inlineExamplesAsText(material) };
}

/**
 * The first line of a worked example: "Beispiel", "Beispiel:", "Beispiel 0", "Beispiel 0:", "Beispiel (0)",
 * "Beispiele:", "Beispiel zu Anzeige 1:", then anything. Not "Beispieltext", not "Beispielsweise", and not a sentence
 * that only names the example ("Das Angebot im Beispiel ..." does not start with it).
 */
const EXAMPLE_START = /^Beispiele?(?:\s*\(?\d{1,2}\)?)?\s*(?::|\.(?=\s|$)|$)|^Beispiele?\s+\d{1,2}\b|^Beispiele?\s[^.?!:\n]{1,30}:/u;
/** A line that says the example's solution: "Lösung: C", "Lösung C", "Lösung i: um 9 Uhr". */
const SOLUTION = /\bLösung\b/u;
/** A line that still belongs to the example after its solution line: an option ("a) ...", "b [X] ..."). */
const OPTION_LINE = /^(?:[A-Ia-i]|\d{1,2})(?:\)|\.|\s*\[|\s{2,}|\s*:)/u;

/** "zum Beispiel" and "z. B." inside a sentence are not the worked example. */
const PLAIN_EXAMPLE_WORDS = /\bzum\s+Beispiel\b(?!\p{L})|\bz\.\s?B\./gu;
/** "(siehe Beispiel)" in a task sentence: only a pointer to the example, left out of the short line. */
const EXAMPLE_POINTER = /\s*\([^()]*Beispiel[^()]*\)/gu;
/** A clause that only refers to the worked example ("Die Anzeige aus dem Beispiel kannst du nicht mehr wählen."). */
const REFERS_TO_EXAMPLE = /Beispiel/u;

/** Reading, listening or looking: how to go about the part, never the task itself ("Lesen Sie zuerst die Anzeigen."). */
const READ = /^(?:Bitte\s+)?(?:(?:lesen|hören|sehen|schauen)(?:\s+bitte)?\s+Sie\b|(?:lies|hör|höre|sieh|schau)\b(?!\s+Sie\b))/iu;
/** "Lösen Sie dann die Aufgaben.", "Bearbeiten Sie anschließend die Aufgaben.": a task only when nothing else says one. */
const FILLER =
  /^(?:Bitte\s+)?(?:(?:lösen|bearbeiten)(?:\s+bitte)?\s+Sie|löse|bearbeite)\s+(?:bitte\s+)?(?:dann\s+|jetzt\s+|nun\s+|anschließend\s+)?(?:die\s+)?(?:\S+\s+)?Aufgaben\b[^,:;]*$/iu;
/**
 * The rule for a row without an answer ("Wählen Sie dann X.", "Markiere so: X.", "Wählen Sie in diesem Fall „x: keine
 * Lösung“."): it leans on the sentence before it, so the short line says it only when nothing else is a task.
 */
const NO_ANSWER_RULE = /\bin\s+diesem\s+Fall\b|\bso\s*:?\s*[„"“]?[xX0]\b|\bhier\s+den\s+Buchstaben\b|\bdann\s+(?:[„"“]|[xX0I]\b)/u;
/** What the recording does or what the student reads: the player and the page say it ("Sie hören den Text zweimal."). */
const SETTING =
  /^(?:Situation\s*:\s*)?(?:Sie\s+(?:hören|lesen|sehen|erhalten)|Du\s+(?:hörst|liest|siehst)|Ihr\s+hört|Dazu\s+(?:haben\s+Sie|gibt\s+es)|Dafür\s+haben\s+Sie|Sie\s+haben\s+(?:dafür\s+)?\S+\s+(?:Sekunden|Minuten)|Zu\s+(?:jedem|diesem|jeder)\s+\p{L}+\s+gibt\s+es|Zu\s+Beginn\b|Danach\s+hören\b|Dann\s+hören\b)/iu;
/** "Die Reihenfolge der Aufgaben ist nicht immer identisch mit der Reihenfolge im Text." */
const ORDER_NOTE = /\bReihenfolge\b/u;
/** A paper exam's answer sheet: there is none on screen. */
const PAPER_SHEET = /\bAntwortbogen|\bAntwortblatt|(?<!\p{L})übertragen\s+Sie\b/iu;

/** A polite imperative ("Wählen Sie ...", "Kreuzen Sie ... an"); modal and auxiliary verbs open a question instead. */
const IMPERATIVE_SIE =
  /^(?:Bitte\s+)?(?!(?:Können|Könnten|Müssen|Wollen|Sollen|Dürfen|Möchten|Mögen|Haben|Hätten|Werden|Würden|Wären|Sind|Gibt)\s)\p{Lu}\p{L}+(?:en|ln|rn)(?:\s+bitte)?\s+Sie\b/u;
/** The informal imperatives of the youth sets ("Wähle ...", "Kreuze ... an", "Ordne zu"). */
const IMPERATIVE_DU =
  /^(?:Bitte\s+)?(?:Wähle|Kreuze|Ordne|Ergänze|Entscheide|Markiere|Verwende|Klicke|Finde|Notiere|Schreibe|Schreib|Beantworte|Setze|Bringe|Ziehe|Fülle|Trage|Suche|Löse|Gib|Nenne|Achte|Beachte|Prüfe|Verbinde|Unterstreiche|Antworte|Füge|Verbessere|Bearbeite)\b(?!\s+Sie\b)/u;
/** Where a sentence holds two clauses: "... und kreuzen Sie an", "... und wähle ...", "... die Aufgaben: Wählen Sie ...". */
const CLAUSE_BREAK =
  /,?\s+und\s+(?=\p{Ll}\p{L}*(?:en|ln|rn)(?:\s+bitte)?\s+Sie\b|(?:wähle|kreuze|ordne|ergänze|entscheide|markiere|notiere|schreibe|löse|lies|finde|verbinde|bearbeite)\b)|:\s+(?=\p{Lu})/gu;
/**
 * Abbreviations whose full stop does not end a sentence ("bzw.", "z. B.", "ca.", "Nr."). A lone letter is not one:
 * "Lesen Sie die Anzeigen a bis h. Welche Anzeige passt?" is two sentences.
 */
const ABBREVIATION = /(?:\b(?:bzw|ca|Nr|usw|evtl|ggf|inkl|Dr|Prof|St|Str|Tel|Abb|Kap|vgl|Chr|max|min|Hr|Fr)|\b(?:z\.\s?B|d\.\s?h|u\.\s?a|o\.\s?ä|u\.\s?ä))\.$/u;

/** The line is long enough: keep only the first task when the tasks together are longer. */
const SHORT_MAX = 110;

const tidy = (s: string) =>
  s
    .replace(/\r\n?/gu, "\n")
    .split("\n")
    .map((l) => l.trimEnd())
    .join("\n")
    .replace(/\n{3,}/gu, "\n\n")
    .trim();

/** The instruction's lines split into the worked example(s) and the rest. */
function splitExample(text: string): { rest: string[]; example: string[][] } {
  const lines = text.split("\n");
  const rest: string[] = [];
  const example: string[][] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i].trim();
    if (!EXAMPLE_START.test(line)) {
      rest.push(lines[i]);
      i++;
      continue;
    }
    // The example runs to the end of its paragraph, or up to its solution line and the option lines right after it.
    const block = [line];
    let solved = SOLUTION.test(line);
    i++;
    while (i < lines.length && lines[i].trim() !== "") {
      const next = lines[i].trim();
      if (solved && !/^Lösung\b/u.test(next) && !OPTION_LINE.test(next)) break;
      block.push(next);
      if (SOLUTION.test(next)) solved = true;
      i++;
    }
    example.push(block);
  }
  return { rest, example };
}

/** The sentences of a text: each line, then each sentence ending in . ? ! before a capital or a quote. */
function sentences(text: string): string[] {
  return text.split("\n").flatMap((line) => {
    const out: string[] = [];
    for (const piece of line.split(/(?<=[.?!…])\s+(?=[\p{Lu}„"“(])/u)) {
      const last = out.length - 1;
      if (last >= 0 && ABBREVIATION.test(out[last])) out[last] = `${out[last]} ${piece}`;
      else out.push(piece);
    }
    return out.map((s) => s.trim()).filter(Boolean);
  });
}

const capital = (s: string) => s.charAt(0).toLocaleUpperCase("de") + s.slice(1);

/** A clause that tells how to go about the part, not what to do: left out of the short line. */
function aside(clause: string): boolean {
  const c = capital(clause.trim());
  return (
    READ.test(c) ||
    SETTING.test(c) ||
    ORDER_NOTE.test(c) ||
    PAPER_SHEET.test(c) ||
    REFERS_TO_EXAMPLE.test(c.replace(PLAIN_EXAMPLE_WORDS, "").replace(EXAMPLE_POINTER, ""))
  );
}

/**
 * The part of a sentence that says the task; `head`: its first clause alone, before a second "... und tragen Sie ...
 * ein"; `weak`: a mere "solve the tasks" (1) or the rule for a row without an answer (2), said only when nothing
 * stronger is.
 */
type Task = { text: string; head: string; weak: 0 | 1 | 2 };

/** A cut piece of a sentence as its own sentence: a capital first, a full stop at the end when it lost its own. */
function asSentence(piece: string, cut: boolean): string {
  const t = piece.trim();
  return capital(cut || !/[.?!…]$/u.test(t) ? `${t.replace(/[\s,;:]+$/u, "")}.` : t);
}

/**
 * The task in one sentence: from its first task clause (an imperative, or the question that closes it) up to the next
 * clause that only tells how to go about it ("Lesen Sie den Text und entscheiden Sie, welches Wort passt." gives
 * "Entscheiden Sie, welches Wort passt."). Null when the sentence says no task.
 */
function taskOf(sentence: string): Task | null {
  const s = sentence.replace(EXAMPLE_POINTER, "");
  const clauses: Array<{ from: number; to: number; text: string; and: boolean }> = [];
  let from = 0;
  for (const m of s.matchAll(CLAUSE_BREAK)) {
    clauses.push({ from, to: m.index, text: s.slice(from, m.index), and: !m[0].startsWith(":") });
    from = m.index + m[0].length;
  }
  clauses.push({ from, to: s.length, text: s.slice(from), and: false });
  const isTask = (text: string, last: boolean) => {
    if (aside(text)) return false;
    const t = capital(text.trim());
    return IMPERATIVE_SIE.test(t) || IMPERATIVE_DU.test(t) || (last && t.endsWith("?"));
  };
  const taskAt = clauses.flatMap((c, i) => (isTask(c.text, i === clauses.length - 1) ? [i] : []));
  if (taskAt.length === 0) return null;
  // "Lösen Sie dann die Aufgaben: Wählen Sie die richtige Antwort." says its task in the second clause.
  const first = taskAt.find((i) => !FILLER.test(capital(clauses[i].text.trim()).replace(/[.?!]$/u, ""))) ?? taskAt[0];
  // Up to the next clause that only tells how to go about it: the sentence ends there.
  let end = first;
  while (end + 1 < clauses.length && !aside(clauses[end + 1].text)) end++;
  // The head stops at the first "und" that joins a second imperative ("Kreuzen Sie an: a, b oder c." stays whole).
  let head = first;
  while (head < end && !clauses[head].and) head++;
  const text = asSentence(s.slice(clauses[first].from, clauses[end].to), end < clauses.length - 1);
  const weak = NO_ANSWER_RULE.test(text) ? 2 : FILLER.test(text.replace(/[.?!]$/u, "")) ? 1 : 0;
  // On its own line the task needs no "then" ("Ordnen Sie dann den Texten ... zu." reads "Ordnen Sie den Texten ... zu.").
  const alone = (t: string) => (weak === 2 || !(IMPERATIVE_SIE.test(t) || IMPERATIVE_DU.test(t)) ? t : t.replace(THEN, "$1"));
  return { text: alone(text), head: alone(asSentence(s.slice(clauses[first].from, clauses[head].to), head < clauses.length - 1)), weak };
}

/** "Wählen Sie dann ...", "Entscheiden Sie dann, ...", "Wähle dann ...": the "dann" that followed the reading order. */
const THEN = /^(\S+(?:\s+bitte)?(?:\s+Sie)?)\s+dann\b/u;

/** A sentence as written: three words or more, closed by . ? ! (not a heading, a list line or a lone initial "T."). */
const ends = (s: string) => /[.?!…]$/u.test(s) && s.split(/\s+/u).length >= 3;

/** The one line of an instruction: its task sentence(s), short; never empty for a non-empty instruction. */
function shortOf(full: string): string {
  const all = sentences(full);
  if (all.length === 0) return "";
  const found = all.map(taskOf).filter((t): t is Task => t !== null);
  const strongest = Math.min(...found.map((t) => t.weak));
  const tasks = found.filter((t) => t.weak === strongest);
  if (tasks.length > 0) {
    const joined = tasks.map((t) => t.text).join(" ");
    if (joined.length <= SHORT_MAX) return joined;
    return tasks[0].text.length <= SHORT_MAX ? tasks[0].text : tasks[0].head;
  }
  // No task said: the first plain sentence, else the first that ends like one (not a heading or a list line).
  return all.find((s) => ends(s) && !aside(s)) ?? all.find(ends) ?? all[0];
}

/** The instruction as a short line, its full wording without the worked example, and the example on its own. */
export function instructionLine(instruction: string | null | undefined): InstructionLine {
  const text = tidy(instruction ?? "");
  if (!text) return { short: "", full: "", example: null, material: null };
  const { rest, example } = splitExample(text);
  const full = tidy(rest.join("\n"));
  const { howTo, material } = splitMaterial(full);
  return {
    short: shortOf(howTo || full || text),
    full,
    example: example.length > 0 ? example.map((b) => b.join("\n")).join("\n\n") : null,
    material,
  };
}

/** The text without its worked example (an item prompt that closes with one); line breaks kept. */
export function withoutExample(text: string): string {
  return instructionLine(text).full;
}

/** A gap text's worked example written in its place: "[Beispiel: wollen]", "[Beispiel 0: wollen]". */
const INLINE_EXAMPLE = /\[\s*Beispiel(?:\s*\(?\d{1,2}\)?)?\s*:\s*([^\]\n]+?)\s*\]/gu;

/**
 * A gap text with its worked example as plain words ("Mit dem Projekt [Beispiel 0: wollen] die Schulen ..." reads "Mit
 * dem Projekt wollen die Schulen ..."): the sentence stays whole, nothing marks it as an example. The gaps to answer
 * (`{{g1}}`) are untouched.
 */
export function inlineExamplesAsText(text: string): string {
  return text.replace(INLINE_EXAMPLE, "$1");
}
