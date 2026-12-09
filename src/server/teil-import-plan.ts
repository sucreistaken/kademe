import { TEIL_WAIVABLE_ISSUES, type TeilIssue } from "@/lib/exam/teil/check";
import type { TeilSetFile } from "@/lib/exam/teil/set-file";
import { setContentHash } from "@/lib/exam/teil/set-file";

/**
 * A stored version of a set; `reviewVerdict` is the teacher's after-the-fact review of it (review list R1); `editedAt`
 * is set when the version was written in the panel (set editor, spec 2026-12-10), null or absent for an import.
 */
export type ExistingSet = { key: string; version: number; contentHash: string; status: string; reviewVerdict: "FINE" | "RETIRED" | null; editedAt?: Date | null };

/** The refusal of a changed file whose newest version a teacher retired (review list R4). */
export const TEIL_RETIRED_BY_TEACHER = "RETIRED_BY_TEACHER: retired by a teacher; fix what the note names and import with --revive";

/** The day of a panel edit as the school reads it ("2026-12-10", Europe/Istanbul, like the panel's dates). */
const schoolDay = (at: Date) => new Intl.DateTimeFormat("sv-SE", { dateStyle: "short", timeZone: "Europe/Istanbul" }).format(at);

/** The refusal of a changed file whose newest version was written in the panel (set editor, spec 2026-12-10). */
export const teilEditedInPanel = (at: Date) =>
  `EDITED_IN_PANEL: edited in the panel on ${schoolDay(at)}; import with --overwrite-panel-edits to replace the panel's version`;

export type SetAction =
  | { kind: "CREATE"; version: 1 }
  /** UNCHANGED: the newest version has the file's content. PANEL_EDIT_KEPT: the newest version was written in the
   *  panel and the file is unchanged since the import that edit started from, so there is nothing to bring in. */
  | { kind: "SKIP"; reason: "UNCHANGED" | "PANEL_EDIT_KEPT" }
  | { kind: "NEW_VERSION"; version: number; retire: number } // retire = the version being replaced
  | { kind: "REFUSE"; reasons: string[] };

/** The problem code an item problem line starts with ("GAP_NO_MARKER: item 2: ..."), or null for a line without one. */
export function itemProblemCode(line: string): string | null {
  return /^([A-Z][A-Z0-9_]*):/.exec(line)?.[1] ?? null;
}

/**
 * What to do with one set file, never touching a stored row in place: a changed file becomes a new version.
 * `itemProblems` are lines starting with the validateItem problem code; the ones named in the file's `waive` are
 * accepted. Of the template `issues` only FORMAT_NOT_IN_PART can be waived, and only by an official or publisher set
 * (it is then imported unserved). Official and publisher sets also need an agreed blind solve unless `allowUnverified`.
 * A key whose newest version a teacher retired (review list R4) takes a changed file only with `revive`: the changed
 * file would otherwise come back APPROVED over his decision. An unchanged file is skipped as always.
 * A key whose newest version was written in the panel takes a changed file only with `overwritePanelEdits`; a file
 * equal to the newest version that was not written in the panel (what the edit started from) is kept as it is.
 */
export function planSetImport(
  file: TeilSetFile,
  existing: ExistingSet[],
  opts: { issues: TeilIssue[]; itemProblems: string[]; mediaProblems: string[]; allowUnverified: boolean; revive: boolean; overwritePanelEdits?: boolean },
): SetAction {
  const reasons: string[] = [];
  const waived = new Set(file.waive ?? []);
  const intake = file.source === "OFFICIAL" || file.source === "PUBLISHER";
  for (const i of opts.issues) {
    // FORMAT_NOT_IN_PART waived: an official or publisher set of another provider's format, kept unserved.
    if (intake && waived.has(i.code) && (TEIL_WAIVABLE_ISSUES as readonly string[]).includes(i.code)) continue;
    reasons.push(`${i.code}: ${i.message}`);
  }
  for (const p of opts.itemProblems) {
    const code = itemProblemCode(p);
    if (code === null || !waived.has(code)) reasons.push(p);
  }
  reasons.push(...opts.mediaProblems);
  if ((file.source === "OFFICIAL" || file.source === "PUBLISHER") && file.blind?.agreed !== true && !opts.allowUnverified) {
    reasons.push("no agreed blind solve: an official or publisher set needs one (blind.agreed true) before import");
  }
  // An AI set is served at once and reviewed afterwards (spec ledger 7), so its two gates have no switch: the
  // template binds it in every field (nothing waived) and a separate solver must have agreed with its key.
  if (file.source === "AI") {
    if (file.waive?.length) reasons.push("an AI set cannot waive anything: rewrite the set until it passes");
    if (file.blind?.agreed !== true) reasons.push("no agreed blind solve: an AI set always needs one (blind.agreed true)");
  }
  if (reasons.length) return { kind: "REFUSE", reasons };

  const versions = existing.filter((e) => e.key === file.key);
  if (versions.length === 0) return { kind: "CREATE", version: 1 };
  const newest = (rows: ExistingSet[]) => rows.reduce((a, b) => (b.version > a.version ? b : a));
  const latest = newest(versions);
  const hash = setContentHash(file);
  if (latest.contentHash === hash) return { kind: "SKIP", reason: "UNCHANGED" };
  if (latest.editedAt && !opts.overwritePanelEdits) {
    const imported = versions.filter((v) => !v.editedAt);
    if (imported.length && newest(imported).contentHash === hash) return { kind: "SKIP", reason: "PANEL_EDIT_KEPT" };
    return { kind: "REFUSE", reasons: [teilEditedInPanel(latest.editedAt)] };
  }
  if (latest.reviewVerdict === "RETIRED" && !opts.revive) return { kind: "REFUSE", reasons: [TEIL_RETIRED_BY_TEACHER] };
  return { kind: "NEW_VERSION", version: latest.version + 1, retire: latest.version };
}
