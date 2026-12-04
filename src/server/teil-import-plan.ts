import type { TeilIssue } from "@/lib/exam/teil/check";
import type { TeilSetFile } from "@/lib/exam/teil/set-file";
import { setContentHash } from "@/lib/exam/teil/set-file";

export type ExistingSet = { key: string; version: number; contentHash: string; status: string };

export type SetAction =
  | { kind: "CREATE"; version: 1 }
  | { kind: "SKIP"; reason: "UNCHANGED" }
  | { kind: "NEW_VERSION"; version: number; retire: number } // retire = the version being replaced
  | { kind: "REFUSE"; reasons: string[] };

/** The problem code an item problem line starts with ("GAP_NO_MARKER: item 2: ..."), or null for a line without one. */
export function itemProblemCode(line: string): string | null {
  return /^([A-Z][A-Z0-9_]*):/.exec(line)?.[1] ?? null;
}

/**
 * What to do with one set file, never touching a stored row in place: a changed file becomes a new version.
 * `itemProblems` are lines starting with the validateItem problem code; the ones named in the file's `waive` are
 * accepted. Official and publisher sets also need an agreed blind solve unless `allowUnverified`.
 */
export function planSetImport(
  file: TeilSetFile,
  existing: ExistingSet[],
  opts: { issues: TeilIssue[]; itemProblems: string[]; mediaProblems: string[]; allowUnverified: boolean },
): SetAction {
  const reasons: string[] = [];
  for (const i of opts.issues) reasons.push(`${i.code}: ${i.message}`);
  const waived = new Set(file.waive ?? []);
  for (const p of opts.itemProblems) {
    const code = itemProblemCode(p);
    if (code === null || !waived.has(code)) reasons.push(p);
  }
  reasons.push(...opts.mediaProblems);
  if ((file.source === "OFFICIAL" || file.source === "PUBLISHER") && file.blind?.agreed !== true && !opts.allowUnverified) {
    reasons.push("no agreed blind solve: an official or publisher set needs one (blind.agreed true) before import");
  }
  if (reasons.length) return { kind: "REFUSE", reasons };

  const versions = existing.filter((e) => e.key === file.key);
  if (versions.length === 0) return { kind: "CREATE", version: 1 };
  const latest = versions.reduce((a, b) => (b.version > a.version ? b : a));
  if (latest.contentHash === setContentHash(file)) return { kind: "SKIP", reason: "UNCHANGED" };
  return { kind: "NEW_VERSION", version: latest.version + 1, retire: latest.version };
}
