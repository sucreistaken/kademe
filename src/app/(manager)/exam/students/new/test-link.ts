import { orgDay } from "@/lib/org-timezone";
import { orgTime } from "@/lib/exam-window";
import { type StudentRow } from "./rows";

/**
 * The manager's own try-out ("Test sınavı", 2026-12-11), pure. One single-use link, named by the server so nobody is
 * asked for a name: "Test 2026-12-11 14:32" in the school's time. No e-mail, no claim of its own (a verification exam
 * takes the level the manager picks in the wizard).
 */
export const TEST_NAME_PREFIX = "Test";

/** "Test 2026-12-11 14:32": the day and minute the link was made, in the school's zone. */
export function testExamName(now: Date, timeZone: string): string {
  return `${TEST_NAME_PREFIX} ${orgDay(now, timeZone)} ${orgTime(now, timeZone)}`;
}

/** The one list row of a test link. */
export function testRow(now: Date, timeZone: string): StudentRow {
  return { line: 1, fullName: testExamName(now, timeZone), email: "", claimed: null, problem: null };
}
