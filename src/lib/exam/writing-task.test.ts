import { describe, expect, it } from "vitest";
import { layoutTaskBlocks, parseTaskPrompt, presentTask } from "@/lib/exam/task-prompt";
import { checklistKey, readTicks, writingTaskLayout } from "./writing-task";

const ZIMMER =
  "Schreiben Sie an den Wohnungsservice.\nSchreiben Sie in Ihrem Brief etwas zu den folgenden vier Punkten:\n\n– Zeitraum, für den Sie ein Zimmer suchen (Wann? Wie lange?)\n– Preise und Kosten?\n– Bad? Küche? Waschmaschine?\n– Fragen Sie nach weiteren Details (z. B. Einrichtung, Garage, Balkon … )\n\nÜberlegen Sie sich dabei eine passende Reihenfolge der Punkte.\nVergessen Sie Datum und Anrede nicht und schreiben Sie auch eine passende Einleitung und einen passenden Schluss.";
const KRANK =
  "Sie sind krank und können morgen nicht in den Deutschkurs kommen. Schreiben Sie eine E-Mail an Ihre Kursleiterin, Frau Wagner (circa 30 Wörter).\n\n- Sagen Sie: Sie kommen morgen nicht.\n- Warum nicht?\n- Fragen Sie nach den Hausaufgaben.\n\nSchreiben Sie auch eine Anrede und einen Gruß.";
const MARIE =
  "Deine Mitschülerin Marie schickt dir eine SMS und lädt dich zu ihrer Gartenparty am Freitag um 19 Uhr ein. Antworte Marie mit einer SMS.\n– Bedanke dich für die Einladung und sag, dass du später kommen wirst.\n– Schreib, warum du später kommst.\n– Frag nach der Adresse.\nSchreib 20–30 Wörter.\nSchreib zu allen drei Punkten.";
const FITNESS =
  "Sie sind seit zwei Wochen Mitglied in einem Fitnessstudio und berichten einem Freund/einer Freundin von Ihren Erfahrungen.\n\n- Beschreiben Sie, wie es Ihnen gefällt.\n- Begründen Sie: Was machen Sie besonders gern und warum?\n- Schlagen Sie Ihrem Freund/Ihrer Freundin vor, einmal mitzukommen.\n\nSchreiben Sie eine E-Mail (circa 80 Wörter).";
const MUSEUM =
  "Das Museum eröffnet im Mai eine neue Ausstellung. Sie erhalten das folgende Faktenblatt.\n\n- Titel: Sprung ins Blaue\n- Zeitraum: 14. Mai bis 30. September\n\nSchreiben Sie einen Text für die Website.";
const TIM =
  'Ihr Freund Tim hat Ihnen diese Nachricht geschickt:\n\n"Hallo! Am Samstag mache ich eine Grillparty im Park. Hast du Zeit?"\n\nSchreiben Sie Tim eine Antwort (circa 30 Wörter). Beantworten Sie alle Fragen.';

describe("writingTaskLayout", () => {
  it("splits the screenshot's task into the task lines, the four points and the notes after them", () => {
    const l = writingTaskLayout(ZIMMER)!;
    expect(l.material).toEqual([]);
    expect(l.task).toEqual([{ kind: "task", lines: [{ text: "Schreiben Sie an den Wohnungsservice." }, { text: "Schreiben Sie in Ihrem Brief etwas zu den folgenden vier Punkten:" }] }]);
    expect(l.checklist).toEqual({ ordered: false, fromPrompt: true, items: ["Zeitraum, für den Sie ein Zimmer suchen (Wann? Wie lange?)", "Preise und Kosten?", "Bad? Küche? Waschmaschine?", "Fragen Sie nach weiteren Details (z. B. Einrichtung, Garage, Balkon … )"] });
    expect(JSON.stringify(l.after)).toContain("Reihenfolge");
    expect(JSON.stringify(l.after)).toContain("Vergessen Sie Datum und Anrede nicht");
  });

  it("keeps the scene apart from the task", () => {
    const l = writingTaskLayout(KRANK)!;
    expect(l.material).toEqual([{ kind: "situation", lines: ["Sie sind krank und können morgen nicht in den Deutschkurs kommen."] }]);
    expect(l.checklist?.items).toHaveLength(3);
    expect(l.after).toEqual([{ kind: "note", lines: [{ text: "Schreiben Sie auch eine Anrede und einen Gruß." }] }]);
  });

  it("takes a prompt's only list as the points when no task line stands right over it (du-form tasks)", () => {
    const l = writingTaskLayout(MARIE)!;
    expect(l.checklist?.items[0]).toBe("Bedanke dich für die Einladung und sag, dass du später kommen wirst.");
    expect(JSON.stringify(l.after)).toContain("Schreib zu allen drei Punkten.");
  });

  it("moves a list of tasks that stands before the task line under it, and leaves a fact sheet in the material", () => {
    const fit = writingTaskLayout(FITNESS)!;
    expect(fit.checklist?.items).toHaveLength(3);
    expect(fit.material.some((v) => v.kind === "points")).toBe(false);
    const museum = writingTaskLayout(MUSEUM, ["den Titel nennen", "den Zeitraum nennen"])!;
    expect(museum.material.some((v) => v.kind === "points")).toBe(true);
    expect(museum.checklist).toEqual({ ordered: false, fromPrompt: false, items: ["den Titel nennen", "den Zeitraum nennen"] });
  });

  it("falls back on the student points, and has no checklist when there is nothing to tick", () => {
    expect(writingTaskLayout(TIM, ["Zeit", "Salat"])?.checklist).toBeNull();
    expect(writingTaskLayout("Ihr Chef ist krank.\n\nSchreiben Sie ihm eine Nachricht.", ["Gruß", "Grund"])?.checklist?.items).toEqual(["Gruß", "Grund"]);
    expect(writingTaskLayout("Ihr Chef ist krank.\n\nSchreiben Sie ihm eine Nachricht.")?.checklist).toBeNull();
  });

  it("loses and adds no piece of the prompt", () => {
    for (const p of [ZIMMER, KRANK, MARIE, FITNESS, MUSEUM, TIM]) {
      const views = presentTask(layoutTaskBlocks(parseTaskPrompt(p).blocks));
      const l = writingTaskLayout(p)!;
      // The checklist is one of the prompt's lists; every other piece keeps its place in the order.
      const isList = (v: unknown) => JSON.stringify(v) === JSON.stringify(l.checklist?.fromPrompt ? { kind: "points", ordered: l.checklist.ordered, items: l.checklist.items } : null);
      expect(views.filter(isList), p).toHaveLength(l.checklist?.fromPrompt ? 1 : 0);
      expect([...l.material, ...l.task, ...l.after], p).toEqual(views.filter((v) => !isList(v)));
    }
  });

  it("leaves slides, prompt cards and tables to the general task card", () => {
    expect(writingTaskLayout('Auf Ihrer Karte steht: "Mittagspause?"')).toBeNull();
    expect(writingTaskLayout("Schreiben Sie einen Leserbrief.\n\nJahr | 2014 | 2024\nAuto | 40 | 30")).toBeNull();
  });
});

describe("checklist ticks", () => {
  it("keys the ticks per link, section and question", () => {
    expect(checklistKey("abcdefghijklmnopqrstuvwxyz", 2, 7)).toBe("kademe.writingTicks.abcdefghijklmnop.2.7");
  });

  it("reads back only indexes of the list", () => {
    expect(readTicks(null, 4)).toEqual([]);
    expect(readTicks("not json", 4)).toEqual([]);
    expect(readTicks('{"a":1}', 4)).toEqual([]);
    expect(readTicks("[3,1,1,9,-1,2.5,\"2\"]", 4)).toEqual([1, 3]);
  });
});
