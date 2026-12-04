import { describe, expect, it } from "vitest";
import { teilPart } from "@/lib/exam/teil/template";
import { teilRuleProposal, type TeilRubricProposal } from "@/lib/exam/teil/rubric";
import {
  bandField,
  bandsPoints,
  confirmTeilBands,
  readTeilBands,
  startingBands,
  teilEditorAction,
  teilEditorCriteria,
  teilNeedsReason,
  wholeBand,
  type TeilEditorState,
} from "./grading-model";

const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [k, v] of Object.entries(fields)) data.append(k, v);
  return data;
};

const B1_S2 = teilPart("B1", "S2")!.criteria!;
const B1_W1 = teilPart("B1", "W1")!.criteria!;

const speaking = (bands: Array<number | null> = [3, 2, 4, 1, null]): TeilRubricProposal => ({
  kind: "TEIL_RUBRIC",
  scoring: "S_MONOLOGUE",
  criteria: ["task_content", "coherence_fluency", "lexis", "grammar", "intelligibility"].map((id, i) => ({ id, band: bands[i], rationale: `Begründung ${id}` })),
  advice: "Mehr Konnektoren.",
});
const writing = (bands = [3, 2, 2, 1, 2]): TeilRubricProposal => ({
  kind: "TEIL_RUBRIC",
  scoring: "W_TEXT",
  criteria: ["task_content", "coherence", "lexis", "grammar", "register"].map((id, i) => ({ id, band: bands[i], rationale: "ok" })),
  wordCount: 84,
  advice: "Absätze nutzen.",
});

describe("reading bands from a form", () => {
  it("takes one whole band 0-4 per criterion", () => {
    expect(wholeBand("0")).toBe(0);
    expect(wholeBand("4")).toBe(4);
    for (const bad of ["5", "-1", "2.5", "", " 3", "a"]) expect(wholeBand(bad), bad).toBeNull();
    const all = { [bandField("task_content")]: "3", [bandField("coherence")]: "2", [bandField("lexis")]: "4", [bandField("grammar")]: "1", [bandField("register")]: "0" };
    expect(readTeilBands("W_TEXT", form(all))).toEqual({ ok: true, bands: { task_content: 3, coherence: 2, lexis: 4, grammar: 1, register: 0 } });
  });

  it("refuses band 5, a missing criterion and one the scoring kind lacks", () => {
    const base = { [bandField("task_content")]: "3", [bandField("coherence")]: "2", [bandField("lexis")]: "4", [bandField("grammar")]: "1", [bandField("register")]: "0" };
    expect(readTeilBands("W_TEXT", form({ ...base, [bandField("lexis")]: "5" })).ok).toBe(false);
    const missing: Record<string, string> = { ...base };
    delete missing[bandField("register")];
    expect(readTeilBands("W_TEXT", form(missing)).ok).toBe(false);
    expect(readTeilBands("W_TEXT", form({ ...base, [bandField("intelligibility")]: "2" })).ok).toBe(false);
  });
});

describe("confirming the AI's bands", () => {
  it("is refused while intelligibility has no band", () => {
    expect(confirmTeilBands("S_MONOLOGUE", speaking(), form({}))).toEqual({ ok: false, code: "OPEN" });
  });

  it("takes the teacher's intelligibility band and keeps the AI's others", () => {
    expect(confirmTeilBands("S_MONOLOGUE", speaking(), form({ [bandField("intelligibility")]: "3" }))).toEqual({
      ok: true,
      bands: { task_content: 3, coherence_fluency: 2, lexis: 4, grammar: 1, intelligibility: 3 },
      filled: ["intelligibility"],
    });
  });

  it("calls another band for a judged criterion a change", () => {
    expect(confirmTeilBands("W_TEXT", writing(), form({ [bandField("lexis")]: "4" }))).toEqual({ ok: false, code: "CHANGED" });
    expect(confirmTeilBands("W_TEXT", writing(), form({ [bandField("lexis")]: "2" })).ok).toBe(true);
  });

  it("confirms a rule's zero proposal for an empty task as it stands", () => {
    expect(confirmTeilBands("S_MONOLOGUE", teilRuleProposal("S_MONOLOGUE"), form({}))).toMatchObject({ ok: true, filled: [] });
  });
});

describe("the editor rows and points", () => {
  it("names every criterion in German with its maximum, the AI's band and the teacher-only mark", () => {
    const rows = teilEditorCriteria("S_MONOLOGUE", B1_S2, speaking());
    expect(rows.map((r) => [r.id, r.label, r.max, r.proposed, r.teacherOnly])).toEqual([
      ["task_content", "Aufgabenerfüllung und Inhalt", 6, 3, false],
      ["coherence_fluency", "Kohärenz und Flüssigkeit", 5, 2, false],
      ["lexis", "Wortschatz", 3, 4, false],
      ["grammar", "Grammatik", 3, 1, false],
      ["intelligibility", "Verständlichkeit und Aussprache", 3, null, true],
    ]);
  });

  it("adds band points up to the template maximum", () => {
    expect(bandsPoints(B1_W1, { task_content: 4, coherence: 4, lexis: 4, grammar: 4, register: 4 })).toBe(20);
    expect(bandsPoints(B1_W1, { task_content: 3, coherence: 2, lexis: 2, grammar: 1, register: 2 })).toBe(4.5 + 2 + 2 + 1 + 1);
    expect(bandsPoints(B1_W1, { task_content: 3 })).toBeNull();
  });
});

describe("the editor's one button", () => {
  const state = (over: Partial<TeilEditorState>): TeilEditorState => ({ scoring: "S_MONOLOGUE", status: "AI_PROPOSED", proposal: speaking(), decided: null, picks: {}, reason: "", ...over });

  it("starts from the AI's bands, intelligibility empty", () => {
    expect(startingBands(state({}))).toEqual({ task_content: 3, coherence_fluency: 2, lexis: 4, grammar: 1 });
  });

  it("waits for every band, confirms when only the open one was filled, asks a reason for a change", () => {
    const start = startingBands(state({}));
    expect(teilEditorAction(state({ picks: start }))).toEqual({ kind: "none", why: "INCOMPLETE" });
    expect(teilEditorAction(state({ picks: { ...start, intelligibility: 2 } }))).toEqual({ kind: "confirm" });
    expect(teilNeedsReason(state({ picks: { ...start, intelligibility: 2 } }))).toBe(false);
    const changed = { ...start, intelligibility: 2, lexis: 3 };
    expect(teilNeedsReason(state({ picks: changed }))).toBe(true);
    expect(teilEditorAction(state({ picks: changed }))).toEqual({ kind: "none", why: "REASON" });
    expect(teilEditorAction(state({ picks: changed, reason: "zu hoch" }))).toEqual({ kind: "change" });
  });

  it("on a decided task offers a change only when a band moved", () => {
    const decided = { task_content: 3, coherence_fluency: 2, lexis: 4, grammar: 1, intelligibility: 2 };
    expect(teilEditorAction(state({ status: "CONFIRMED", decided, picks: { ...decided } }))).toEqual({ kind: "none", why: "NO_CHANGE" });
    expect(teilEditorAction(state({ status: "CONFIRMED", decided, picks: { ...decided, grammar: 2 }, reason: "Fehler übersehen" }))).toEqual({ kind: "change" });
  });

  it("without a proposal (AI failed) the teacher grades with a reason", () => {
    const picks = { task_content: 1, coherence_fluency: 1, lexis: 1, grammar: 1, intelligibility: 1 };
    expect(teilNeedsReason(state({ status: "AI_FAILED", proposal: null, picks }))).toBe(true);
    expect(teilEditorAction(state({ status: "AI_FAILED", proposal: null, picks, reason: "KI fehlgeschlagen" }))).toEqual({ kind: "change" });
  });
});
