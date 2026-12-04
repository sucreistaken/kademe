import { describe, expect, it } from "vitest";
import { planAudit, type AuditInput } from "./audit";
import { auditSummary, auditTsv } from "./audit-report";

// Invented rows: one B2 cloze text that fits SB1, one four-option reading question, one course writing task.
const input: AuditInput = {
  stimuli: [
    {
      id: "s1",
      section: "READING",
      level: "B1",
      title: "Ein\tTitel",
      body: "Ein kurzer erfundener Text.",
      maxPlays: null,
      seconds: null,
      hasRecording: false,
      hasScript: false,
      courseForm: null,
      seedKey: "reading-b1-x",
    },
  ],
  items: [
    {
      id: "cloze",
      section: "GRAMMAR",
      level: "B2",
      type: "GAP_FILL",
      skillTag: "grammar.cloze",
      prompt: "Text {{g0}}",
      content: { kind: "GAP", gaps: Array.from({ length: 10 }, (_, i) => ({ id: `g${i}`, choices: ["a", "b", "c"] })) },
      key: { kind: "GAP", answers: Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`g${i}`, ["a"]])) },
      stimulusId: null,
      orderInStimulus: 0,
      courseForm: "B2:A",
      courseOrder: 1,
      status: "APPROVED",
      seedKey: "course-b2-a-cloze",
    },
    {
      id: "mc4",
      section: "READING",
      level: "B1",
      type: "SINGLE_CHOICE",
      skillTag: "reading.detail",
      prompt: "Was stimmt?",
      content: { kind: "CHOICE", options: ["a", "b", "c", "d"].map((id) => ({ id, text: id })) },
      key: { kind: "CHOICE", correct: ["a"] },
      stimulusId: "s1",
      orderInStimulus: 1,
      courseForm: null,
      courseOrder: null,
      status: "APPROVED",
      seedKey: "reading-b1-q",
    },
    {
      id: "write",
      section: "WRITING",
      level: "B1",
      type: "WRITING_PROMPT",
      skillTag: "writing.formal",
      prompt: "Schreiben Sie eine E-Mail.",
      content: { kind: "WRITING", minWords: 60, maxWords: 80 },
      key: { kind: "NONE" },
      stimulusId: null,
      orderInStimulus: 0,
      courseForm: "B1:A",
      courseOrder: 1,
      status: "APPROVED",
      seedKey: "course-b1-a-write",
    },
  ],
};

describe("audit report", () => {
  const plan = planAudit(input);

  it("writes one TSV row per item with the columns a reviewer needs, without stray tabs", () => {
    const lines = auditTsv(plan, input).trimEnd().split("\n");
    const header = lines[0].split("\t");
    expect(header).toEqual(expect.arrayContaining(["verdict", "reason", "set_key", "item_id", "stimulus_id", "level", "to_level", "to_part", "to_format", "units", "words", "detail"]));
    expect(lines).toHaveLength(1 + input.items.length);
    for (const line of lines) expect(line.split("\t")).toHaveLength(header.length);
    const row = (id: string) => Object.fromEntries(lines.find((l) => l.split("\t")[header.indexOf("item_id")] === id)!.split("\t").map((v, i) => [header[i], v]));
    expect(row("cloze")).toMatchObject({ verdict: "TAG", to_level: "B2", to_part: "SB1", to_format: "CLOZE_MC3", set_units: "10", origin: "course B2:A" });
    expect(row("mc4")).toMatchObject({ verdict: "LEAVE", reason: "FORMAT_MC4", stimulus_title: "Ein Titel", origin: "bank" });
    expect(row("write")).toMatchObject({ verdict: "LEAVE", reason: "WORDS", to_part: "W1", task: "asks 60-80 words" });
  });

  it("summarises sets per part, reasons and the parts the bank fills for the first time", () => {
    const text = auditSummary(plan, input, { title: "Audit", coverageBefore: new Map([["B2|SB2|WORDBANK", 1]]) });
    expect(text).toContain("Audited 3 items (1 bank, 2 course-form) and 1 stimuli.");
    expect(text).toContain("Proposed 1 SCHOOL sets (0 of them moved one level down).");
    expect(text).toMatch(/B2 SB1\s+CLOZE_MC3\s+1 set\(s\),\s+1 items/);
    expect(text).toMatch(/FORMAT_MC4\s+1\s+\(1 \/ 0\)/);
    expect(text).toMatch(/WORDS\s+1\s+\(0 \/ 1\)/);
    expect(text).toMatch(/now fills \(1\):\n {2}B2 SB1 CLOZE_MC3\n/);
    expect(text).not.toMatch(/now fills[^\n]*\n[^\n]*B2 SB2/);
  });
});
