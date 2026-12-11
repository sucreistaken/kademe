import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { WritingProcessCard } from "@/components/panel/result/writing-process-card";
import { managerT } from "@/i18n/manager";
import { analyzeWritingProcess } from "@/lib/writing-process/analysis";
import { buildTimeline, type EditOp } from "@/lib/writing-process/log";

function view(verdict: boolean) {
  const edits: EditOp[] = [];
  let t = 0;
  for (const ch of "Ich komme gern.") edits.push([(t += 200), "i", edits.length, 1, ch]);
  edits.push([(t += 300), "i", 15, 40, " Bitte schicken Sie mir die Adresse bald."]);
  const timeline = buildTimeline([{ id: "c", session: "s", seq: 0, startedAt: 0, initial: "", edits, gaze: [] }])!;
  const analysis = analyzeWritingProcess(timeline, { verdict });
  return { timeline, events: [], analysis, final: "", verdictOn: verdict };
}

const text = (markup: string) => markup.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

describe("WritingProcessCard", () => {
  it("shows the replay and the German summary, and no level while the flag is off", () => {
    const out = text(renderToStaticMarkup(createElement(WritingProcessCard, { t: managerT("de"), view: view(false), proctored: true })));
    expect(out).toContain("Schreibprozess");
    expect(out).toContain("Zeichen in etwa 1 Minute geschrieben");
    expect(out).toContain("Ein eingefügter Textblock oder Einfügeversuch.");
    expect(out).toContain("Keine Blickdaten.");
    expect(out).toContain("noch nicht kalibriert");
    expect(out).not.toContain("Prüfen");
    expect(out).toContain("Ich komme gern. Bitte schicken Sie mir die Adresse bald.");
  });

  it("shows the level and its reasons with the flag on, and says it never changes the grade", () => {
    const out = text(renderToStaticMarkup(createElement(WritingProcessCard, { t: managerT("tr"), view: view(true), proctored: true })));
    expect(out).toContain("Yazma süreci");
    expect(out).toContain("Bakılmalı");
    expect(out).toContain("Yapıştırılmış metin");
    expect(out).toContain("Not değiştirmez");
  });

  it("says when nothing was recorded, and draws nothing for an exam that was not proctored", () => {
    expect(text(renderToStaticMarkup(createElement(WritingProcessCard, { t: managerT("en"), view: null, proctored: true })))).toContain("No writing process was recorded");
    expect(renderToStaticMarkup(createElement(WritingProcessCard, { t: managerT("en"), view: null, proctored: false }))).toBe("");
  });
});
