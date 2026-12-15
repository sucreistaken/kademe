import type { CandidateItem, CandidatePart } from "@/lib/exam/safe";
import { withoutExample } from "./instruction-line";

/*
 * A Teil item shows its part's instruction above it (PartHeader, PartLine) and its own prompt below. Official sets often carry
 * the same sentences in both (seen on a B2 Lesen 1 matching item and on Sprechen 2): the text is said once. Compared
 * with all whitespace collapsed, so a line break in one of them does not count as a difference.
 */

const flat = (s: string) => s.replace(/\s+/gu, " ").trim();

/** The part header shows its instruction unless the prompt drawn under it already says all of it (equal or longer). */
export function partInstructionShown(part: Pick<CandidatePart, "instruction">, prompt?: string): boolean {
  const instruction = flat(part.instruction);
  if (!instruction) return false;
  return prompt === undefined || !flat(prompt).includes(instruction);
}

/**
 * The part instruction above says all of the item's prompt and more: the prompt adds nothing. Only a prompt that just
 * says how to answer (true/false, matching) is then left out (ItemView); a question stem, a gap text or a task stays,
 * because it is the item itself even when its words also appear in the instruction (an instruction's worked example
 * can open with the very stem of the first question). The prompt's own worked example does not count (owner
 * 2026-12-15: no examples on a question screen): a how-to prompt that is only an example ("Beispiel: 0 Lena, Lösung:
 * c") adds nothing either.
 */
export function promptSaidByPart(item: Pick<CandidateItem, "part" | "prompt">): boolean {
  const instruction = flat(item.part?.instruction ?? "");
  const prompt = flat(withoutExample(item.prompt));
  if (prompt === "") return flat(item.prompt) !== "";
  return instruction !== prompt && instruction.includes(prompt);
}

/**
 * A gap text's own how-to line ("Lesen Sie den Text. Wählen Sie für jede Lücke das passende Wort.") under the part's
 * own instruction ("Lesen Sie die zwei Texte. Wählen Sie für jede Lücke das passende Wort: a, b oder c.") says the same
 * thing twice in other words (user 2026-12-15: "çift başlıklar"). When the part header shows its instruction, the
 * item's own line is left out and the part's official wording stays; without one the item keeps its line. The part
 * line says only the task now (PartLine, owner 2026-12-15), its full wording one click away under its "?": the
 * item's line still stays out, or the screen would say the task twice again.
 */
export function ownInstruction(item: Pick<CandidateItem, "part" | "prompt">, instruction: string | null): string | null {
  if (!item.part) return instruction;
  // The question screen's one-line part line (owner 2026-12-15) carries the instruction whenever the part has one,
  // also when the prompt repeats it: the item's own how-to would say it a second time in full.
  return partInstructionShown(item.part, item.prompt) || flat(item.part.instruction) ? null : instruction;
}
