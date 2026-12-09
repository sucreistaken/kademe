import { describe, expect, it } from "vitest";
import { parseTeilSetFile, setContentHash, type TeilSetFile } from "@/lib/exam/teil/set-file";
import { planSetImport, type ExistingSet } from "./teil-import-plan";

function file(patch: Record<string, unknown> = {}): TeilSetFile {
  const r = parseTeilSetFile({
    schema: 1,
    key: "publisher/invented/lesen-3",
    level: "B1",
    part: "L3",
    format: "TF",
    source: "OFFICIAL",
    provider: null,
    sourceRef: { file: "invented.pdf", exam: "Test 1", part: "Lesen 3" },
    licenseNote: "",
    title: "Lesen 3",
    instruction: "",
    stimuli: [{ ref: "t1", title: "T", body: "Ein Text." }],
    items: [
      {
        stimulus: "t1",
        type: "TRUE_FALSE_NG",
        skillTag: "reading.detail",
        prompt: "Richtig oder falsch?",
        content: { kind: "TFNG", twoWay: true, statements: [{ id: "s1", text: "Aussage" }] },
        key: { kind: "TFNG", answers: { s1: "R" } },
      },
    ],
    answerSource: "Lösungen",
    blind: { agreed: true, solver: "x" },
    ...patch,
  });
  if (!r.ok) throw new Error(r.errors.join("; "));
  return r.file;
}

const clean = { issues: [], itemProblems: [], mediaProblems: [], allowUnverified: false, revive: false };
const stored = (f: TeilSetFile, version: number, hash = setContentHash(f), reviewVerdict: ExistingSet["reviewVerdict"] = null): ExistingSet => ({
  key: f.key,
  version,
  contentHash: hash,
  status: reviewVerdict === "RETIRED" ? "RETIRED" : "APPROVED",
  reviewVerdict,
});

describe("planSetImport", () => {
  it("creates a new key as version 1", () => {
    expect(planSetImport(file(), [], clean)).toEqual({ kind: "CREATE", version: 1 });
    expect(planSetImport(file(), [{ key: "other", version: 3, contentHash: "x", status: "APPROVED", reviewVerdict: null }], clean)).toEqual({ kind: "CREATE", version: 1 });
  });

  it("skips when the highest version has the same hash, even if an older one differs", () => {
    const f = file();
    expect(planSetImport(f, [stored(f, 1, "old"), stored(f, 2)], clean)).toEqual({ kind: "SKIP", reason: "UNCHANGED" });
  });

  it("makes a new version when the hash differs, retiring the highest", () => {
    const f = file();
    expect(planSetImport(f, [stored(f, 1, "old"), stored(f, 2, "older")], clean)).toEqual({ kind: "NEW_VERSION", version: 3, retire: 2 });
  });

  it("refuses with a reason for any issue, media problem or unwaived item problem", () => {
    const f = file();
    const a = planSetImport(f, [], { ...clean, issues: [{ code: "UNITS", message: "wrong count" }] });
    expect(a).toMatchObject({ kind: "REFUSE" });
    const b = planSetImport(f, [], { ...clean, mediaProblems: ['media file "x.png" does not exist'] });
    expect(b).toMatchObject({ kind: "REFUSE" });
    const c = planSetImport(f, [], { ...clean, itemProblems: ["TFNG_EMPTY: item 1: statement 1 is empty"] });
    expect(c.kind === "REFUSE" && c.reasons[0]).toContain("TFNG_EMPTY");
  });

  it("accepts an item problem named in waive and refuses the others", () => {
    const f = file({ waive: ["WORDBANK_FEW_DISTRACTORS"] });
    expect(planSetImport(f, [], { ...clean, itemProblems: ["WORDBANK_FEW_DISTRACTORS: item 1: 2 distractors"] })).toEqual({ kind: "CREATE", version: 1 });
    expect(planSetImport(f, [], { ...clean, itemProblems: ["GAP_NO_MARKER: item 1: gap g1 has no marker"] }).kind).toBe("REFUSE");
  });

  it("imports an official or publisher set of another provider's format when it waives FORMAT_NOT_IN_PART", () => {
    const notInPart = { ...clean, issues: [{ code: "FORMAT_NOT_IN_PART" as const, message: "Format TF is not a component of A1 H2" }] };
    expect(planSetImport(file(), [], notInPart)).toMatchObject({ kind: "REFUSE", reasons: ["FORMAT_NOT_IN_PART: Format TF is not a component of A1 H2"] });
    for (const source of ["OFFICIAL", "PUBLISHER"]) {
      expect(planSetImport(file({ source, waive: ["FORMAT_NOT_IN_PART"] }), [], notInPart), source).toEqual({ kind: "CREATE", version: 1 });
    }
    // The waiver covers that one issue; any other issue still refuses.
    const more = { ...notInPart, issues: [...notInPart.issues, { code: "NO_AUDIO_SOURCE" as const, message: "no audio" }] };
    expect(planSetImport(file({ waive: ["FORMAT_NOT_IN_PART"] }), [], more)).toMatchObject({ kind: "REFUSE", reasons: ["NO_AUDIO_SOURCE: no audio"] });
    // Only FORMAT_NOT_IN_PART is waivable among the template issues.
    const units = { ...clean, issues: [{ code: "UNITS" as const, message: "wrong count" }] };
    expect(planSetImport({ ...file(), waive: ["UNITS"] }, [], units).kind).toBe("REFUSE");
  });

  it("never waives FORMAT_NOT_IN_PART for an AI or school set, even if one got past the file check", () => {
    const notInPart = { ...clean, issues: [{ code: "FORMAT_NOT_IN_PART" as const, message: "not a component" }] };
    for (const source of ["AI", "SCHOOL"] as const) {
      expect(planSetImport({ ...file(), source, waive: ["FORMAT_NOT_IN_PART"] }, [], notInPart).kind, source).toBe("REFUSE");
    }
  });

  it("accepts a long official think time and numbered pictures only when the file waives them", () => {
    const lines = ["SPEAKING_THINK_TIME: item 1: speaking think time must be 0 to 300 seconds", 'MATCH_IMAGE_NOT_LETTERED: item 2: picture target 1 needs a letter in its text, like "Bild A"'];
    expect(planSetImport(file(), [], { ...clean, itemProblems: lines })).toMatchObject({ kind: "REFUSE", reasons: lines });
    expect(planSetImport(file({ waive: ["SPEAKING_THINK_TIME", "MATCH_IMAGE_NOT_LETTERED"] }), [], { ...clean, itemProblems: lines })).toEqual({ kind: "CREATE", version: 1 });
  });

  it("refuses an official file without a blind solve, and accepts it with allowUnverified", () => {
    const f = file({ blind: undefined });
    const refused = planSetImport(f, [], clean);
    expect(refused.kind === "REFUSE" && refused.reasons.join(" ")).toMatch(/blind/);
    expect(planSetImport(f, [], { ...clean, allowUnverified: true })).toEqual({ kind: "CREATE", version: 1 });
    expect(planSetImport(file({ blind: { agreed: false, solver: "x" } }), [], clean).kind).toBe("REFUSE");
  });

  it("imports an AI file only with an agreed blind solve, whatever allowUnverified says", () => {
    expect(planSetImport(file({ source: "AI" }), [], clean)).toEqual({ kind: "CREATE", version: 1 });
    const unsolved = planSetImport(file({ source: "AI", blind: undefined }), [], { ...clean, allowUnverified: true });
    expect(unsolved.kind === "REFUSE" && unsolved.reasons.join(" ")).toMatch(/AI set always needs one/);
  });

  it("refuses an AI file that waives an item problem", () => {
    const r = planSetImport(file({ source: "AI", waive: ["MATCH_FEW_TARGETS"] }), [], clean);
    expect(r.kind === "REFUSE" && r.reasons.join(" ")).toMatch(/cannot waive anything/);
  });

  describe("a key whose newest version a teacher retired (review list R4)", () => {
    const f = file({ source: "AI" });

    it("skips an unchanged file", () => {
      expect(planSetImport(f, [stored(f, 1, "old"), stored(f, 2, setContentHash(f), "RETIRED")], clean)).toEqual({ kind: "SKIP", reason: "UNCHANGED" });
    });

    it("refuses a changed file without --revive, naming the teacher's retirement", () => {
      const r = planSetImport(f, [stored(f, 1, "old"), stored(f, 2, "older", "RETIRED")], clean);
      expect(r.kind).toBe("REFUSE");
      expect(r.kind === "REFUSE" && r.reasons).toHaveLength(1);
      expect(r.kind === "REFUSE" && r.reasons[0]).toMatch(/^RETIRED_BY_TEACHER/);
    });

    it("makes a new version of a changed file with --revive", () => {
      expect(planSetImport(f, [stored(f, 1, "old"), stored(f, 2, "older", "RETIRED")], { ...clean, revive: true })).toEqual({ kind: "NEW_VERSION", version: 3, retire: 2 });
    });

    it("lists a file's own problems before the retirement", () => {
      const r = planSetImport(f, [stored(f, 2, "older", "RETIRED")], { ...clean, issues: [{ code: "UNITS", message: "wrong count" }] });
      expect(r.kind === "REFUSE" && r.reasons).toEqual(["UNITS: wrong count"]);
    });

    it("only reads the newest version: an older retired one does not block", () => {
      expect(planSetImport(f, [stored(f, 1, "old", "RETIRED"), stored(f, 2, "older")], clean)).toEqual({ kind: "NEW_VERSION", version: 3, retire: 2 });
    });
  });

  it("makes a new, unreviewed version of a changed file the teacher marked fine", () => {
    const f = file({ source: "AI" });
    expect(planSetImport(f, [stored(f, 1, "older", "FINE")], clean)).toEqual({ kind: "NEW_VERSION", version: 2, retire: 1 });
  });

  it("needs no blind solve for a school file", () => {
    expect(planSetImport(file({ source: "SCHOOL", blind: undefined }), [], clean)).toEqual({ kind: "CREATE", version: 1 });
  });

  describe("a key whose newest version was written in the panel (set editor)", () => {
    const f = file();
    const editedAt = new Date("2026-12-10T09:00:00Z");
    const panel = (version: number, hash: string): ExistingSet => ({ key: f.key, version, contentHash: hash, status: "APPROVED", reviewVerdict: null, editedAt });
    const imported = (version: number, hash: string): ExistingSet => ({ ...stored(f, version, hash), status: "RETIRED", editedAt: null });

    it("refuses a changed file with EDITED_IN_PANEL and the school's date of the edit", () => {
      const r = planSetImport(f, [imported(1, "older"), panel(2, "panel-hash")], clean);
      expect(r).toEqual({
        kind: "REFUSE",
        reasons: ["EDITED_IN_PANEL: edited in the panel on 2026-12-10; import with --overwrite-panel-edits to replace the panel's version"],
      });
    });

    it("keeps the panel's version when the file is unchanged since the import the edit started from", () => {
      expect(planSetImport(f, [imported(1, setContentHash(f)), panel(2, "panel-hash")], clean)).toEqual({ kind: "SKIP", reason: "PANEL_EDIT_KEPT" });
      // Several panel versions in a row: the newest import is what they started from.
      expect(planSetImport(f, [imported(1, setContentHash(f)), panel(2, "a"), panel(3, "b")], clean)).toEqual({ kind: "SKIP", reason: "PANEL_EDIT_KEPT" });
      // An older import equal to the file does not count when a newer import differs.
      expect(planSetImport(f, [imported(1, setContentHash(f)), imported(2, "changed"), panel(3, "b")], clean).kind).toBe("REFUSE");
    });

    it("replaces the panel's version with --overwrite-panel-edits", () => {
      expect(planSetImport(f, [imported(1, "older"), panel(2, "panel-hash")], { ...clean, overwritePanelEdits: true })).toEqual({ kind: "NEW_VERSION", version: 3, retire: 2 });
    });

    it("skips a file equal to the panel's version, and lists a file's own problems first", () => {
      expect(planSetImport(f, [imported(1, "older"), panel(2, setContentHash(f))], clean)).toEqual({ kind: "SKIP", reason: "UNCHANGED" });
      const r = planSetImport(f, [panel(2, "panel-hash")], { ...clean, issues: [{ code: "UNITS", message: "wrong count" }] });
      expect(r).toEqual({ kind: "REFUSE", reasons: ["UNITS: wrong count"] });
    });

    it("only reads the newest version: an older panel version does not block", () => {
      expect(planSetImport(f, [panel(1, "a"), imported(2, "b")], clean)).toEqual({ kind: "NEW_VERSION", version: 3, retire: 2 });
    });

    it("dates the edit in the school's zone: 23:30 UTC is the next day in Istanbul", () => {
      const late = { ...panel(2, "panel-hash"), editedAt: new Date("2026-12-09T23:30:00Z") };
      const r = planSetImport(f, [imported(1, "older"), late], clean);
      expect(r.kind === "REFUSE" && r.reasons[0]).toContain("edited in the panel on 2026-12-10;");
    });
  });
});
