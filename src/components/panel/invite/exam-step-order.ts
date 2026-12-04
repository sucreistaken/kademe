/** A block of the invite wizard's exam step: an exam group, or the chosen exam's settings. */
export type ExamStepBlock = "template" | "course" | "own" | "settings";

/**
 * The invite wizard's exam step, top to bottom: the ready exams, the course tests, the school's own exams, and the
 * chosen exam's settings (claimed level, Teil modules or the placement's previous test, difficulty, course form, a
 * bank shortfall) right under the group the exam was picked in, so the choice reads top to bottom instead of ending
 * below an unrelated list. The C1 Abschlusstest ("teil") is picked among the course tests' chips. Nothing chosen: no
 * settings.
 */
export function examStepBlocks(chosen: "template" | "course" | "own" | "teil" | null): ExamStepBlock[] {
  const at = chosen === "teil" ? "course" : chosen;
  return (["template", "course", "own"] as const).flatMap((g): ExamStepBlock[] => (g === at ? [g, "settings"] : [g]));
}
