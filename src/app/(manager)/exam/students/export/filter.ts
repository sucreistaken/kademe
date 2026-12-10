import { courseSearchText } from "@/components/panel/students/course-row";
import { teilSearchText } from "@/components/panel/students/teil-row";
import { shownStudentName } from "@/lib/student-name";
import type { StudentRow } from "@/server/panel";

/**
 * The student list's filter, shared by the page and the download so the file is
 * exactly the rows on screen: a tab and a search over name, e-mail and, for a
 * course test, its course ("B1.1") and form; for a Teil exam, its level and modules
 * ("B2 Lesen Hören"). The page has no exam or date filter.
 */
export const TABS = ["all", "review", "running", "final", "test"] as const;
export type Tab = (typeof TABS)[number];

/** The manager's own test links (`isTest`) live on the "test" tab only; every other tab is students. */
export function inTab(r: Pick<StudentRow, "status"> & { isTest?: boolean }, tab: Tab): boolean {
  if (tab === "test") return r.isTest === true;
  if (r.isTest === true) return false;
  if (tab === "all") return true;
  if (tab === "review") return r.status === "AWAITING_REVIEW" || r.status === "AWAITING_GRADING";
  if (tab === "running") return r.status === "IN_EXAM" || r.status === "NOT_STARTED";
  return r.status === "FINAL" || r.status === "RELEASED";
}

export const parseTab = (value: string | null | undefined): Tab => ((TABS as readonly string[]).includes(value ?? "") ? (value as Tab) : "all");

/**
 * `nameless`: the label a nameless link shows until its student types a name ("İsimsiz (link)"), so searching for it
 * finds those rows, and a missing name never reads as the word "null".
 */
export function filterStudents<T extends Pick<StudentRow, "status" | "name" | "email"> & { isTest?: boolean; course?: StudentRow["course"]; teil?: StudentRow["teil"] }>(
  all: readonly T[],
  tab: Tab,
  query: string,
  locale: string,
  nameless = "",
): T[] {
  const q = query.trim().toLocaleLowerCase(locale);
  return all.filter((r) => inTab(r, tab) && (!q || `${shownStudentName(r.name, nameless)} ${r.email} ${courseSearchText(r.course)} ${teilSearchText(r.teil)}`.toLocaleLowerCase(locale).includes(q)));
}
