import { intlTag } from "@/lib/format";

/*
 * How a Teil exam's points read on the teacher's screen (plan 2026-12-04, D8): floored to one decimal, never rounded up,
 * so a shown value never reaches a threshold the decision missed (139.96 reads "139,9", not "140,0"). Kept free of the
 * scoring module's imports (it pulls in the whole template) so the client grading editor can use it; the floor is
 * the same formula as `displayScore` in src/lib/exam/teil/scoring.ts, which numbers.test.ts pins.
 */

/** One decimal, floored: `displayScore` without its module's imports. */
export const floorTenth = (n: number): number => Math.floor(n * 10 + 1e-6) / 10;

/** A score, always with one decimal: "145,6" in German and Turkish, "145.6" in English, "32,0" for 32. */
export function teilScoreText(n: number, locale: string): string {
  return new Intl.NumberFormat(intlTag(locale), { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(floorTenth(n));
}

/** Raw points or a maximum: floored to one decimal, written without a trailing zero ("20", "2,6", "140"). */
export function teilPointsText(n: number, locale: string): string {
  return new Intl.NumberFormat(intlTag(locale), { maximumFractionDigits: 1 }).format(floorTenth(n));
}
