import { describe, expect, it } from "vitest";
import { arePartners, firstTaskNumber, partnerBaseKey, partnersOf, promisedTasksPerText, promiseShortfall, promiseShortfallReport } from "./partner";

const half = (key: string, format: string, over: Partial<{ level: string; part: string }> = {}) => ({ key, format, level: "B1", part: "H1", ...over });

describe("partnerBaseKey", () => {
  it("drops the trailing format segment of the key", () => {
    expect(partnerBaseKey(half("publisher/x-modelltest-1/hoeren-1-tf", "TF"))).toBe("publisher/x-modelltest-1/hoeren-1");
    expect(partnerBaseKey(half("publisher/x-modelltest-1/hoeren-1-mc3", "MC3"))).toBe("publisher/x-modelltest-1/hoeren-1");
    expect(partnerBaseKey(half("publisher/dsh-10/hoerverstehen-short", "SHORT"))).toBe("publisher/dsh-10/hoerverstehen");
    expect(partnerBaseKey(half("publisher/a/lesen-2-sentence-gap", "SENTENCE_GAP"))).toBe("publisher/a/lesen-2");
    expect(partnerBaseKey(half("publisher/a/lesen-2-sentence_gap", "SENTENCE_GAP"))).toBe("publisher/a/lesen-2");
  });

  it("is null for a key that does not end in its own format", () => {
    expect(partnerBaseKey(half("publisher/x/hoeren-1", "TF"))).toBeNull();
    expect(partnerBaseKey(half("publisher/x/hoeren-1-mc3", "TF"))).toBeNull();
    expect(partnerBaseKey(half("-tf", "TF"))).toBeNull();
  });
});

describe("arePartners", () => {
  const tf = half("publisher/x/hoeren-1-tf", "TF");
  it("pairs the two format halves of one task at one level and part", () => {
    expect(arePartners(tf, half("publisher/x/hoeren-1-mc3", "MC3"))).toBe(true);
  });

  it("never pairs another task, another part or level, the same format, or a key without its format", () => {
    expect(arePartners(tf, half("publisher/y/hoeren-1-mc3", "MC3"))).toBe(false);
    expect(arePartners(tf, half("publisher/x/hoeren-1-mc3", "MC3", { part: "H2" }))).toBe(false);
    expect(arePartners(tf, half("publisher/x/hoeren-1-mc3", "MC3", { level: "B2" }))).toBe(false);
    expect(arePartners(tf, half("publisher/x/hoeren-1-tf", "TF"))).toBe(false);
    expect(arePartners(half("publisher/x/hoeren-1", "TF"), half("publisher/x/hoeren-1-mc3", "MC3"))).toBe(false);
  });
});

describe("partnersOf", () => {
  it("takes the halves the part does not serve, in key order, and leaves a served half to its own component", () => {
    const drawn = half("publisher/x/hoeren-1-short", "SHORT", { level: "C1", part: "H3" });
    const tfn = half("publisher/x/hoeren-1-tfn", "TFN", { level: "C1", part: "H3" });
    const tf = half("publisher/x/hoeren-1-tf", "TF", { level: "C1", part: "H3" });
    const mc3 = half("publisher/x/hoeren-1-mc3", "MC3", { level: "C1", part: "H3" });
    expect(partnersOf(drawn, [tfn, mc3, tf], ["SHORT", "MC3"])).toEqual([tf, tfn]);
    expect(partnersOf(drawn, [], ["SHORT", "MC3"])).toEqual([]);
  });
});

describe("firstTaskNumber", () => {
  it("reads the first task number the source prints", () => {
    expect(firstTaskNumber({ part: "Hören Teil 1 (Richtig/Falsch: Aufgaben 1, 3, 5, 7, 9)" })).toBe(1);
    expect(firstTaskNumber({ part: "Hören Teil 1 (a/b/c: Aufgaben 2, 4, 6, 8, 10)" })).toBe(2);
    expect(firstTaskNumber({ part: "Hörverstehen, Aufgabe 6" })).toBe(6);
    expect(firstTaskNumber({ part: "Verstehen und Verarbeiten eines Hörtextes, Aufgaben 3 and 5" })).toBe(3);
  });

  it("is null without a task number or a reference", () => {
    expect(firstTaskNumber({ part: "Hören Teil 1" })).toBeNull();
    expect(firstTaskNumber({})).toBeNull();
    expect(firstTaskNumber(null)).toBeNull();
    expect(firstTaskNumber("Aufgabe 1")).toBeNull();
  });
});

describe("promisedTasksPerText", () => {
  it("reads the number of tasks the instruction promises per text, recording or section", () => {
    expect(promisedTasksPerText("Sie hören nun fünf kurze Texte. Sie hören jeden Text zweimal. Zu jedem Text lösen Sie zwei Aufgaben. Wählen Sie bei jeder Aufgabe die richtige Lösung.")).toBe(2);
    expect(promisedTasksPerText("Sie hören fünf Gespräche und Äußerungen. Sie hören jeden Text einmal. Zu jedem Text lösen Sie zwei Aufgaben.")).toBe(2);
    expect(promisedTasksPerText("Sie hören den Text in vier Abschnitten jeweils einmal. Zu jedem Abschnitt gibt es zwei Aufgaben.")).toBe(2);
    expect(promisedTasksPerText("Situation: Sie lesen drei Anzeigen. Dazu gibt es je 2 Fragen. Antworten Sie mit JA oder NEIN.")).toBe(2);
    expect(promisedTasksPerText("Sie hören zwei Texte. Zu jedem Text gibt es drei Aufgaben. Notieren Sie die fehlenden Informationen.")).toBe(3);
    expect(promisedTasksPerText("Sie hören zwei Ansagen. Zu jedem Text\nlösen Sie fünf Aufgaben.")).toBe(5);
  });

  it("is null when the instruction names no number per text", () => {
    expect(promisedTasksPerText("Zu jedem Text gibt es eine Aufgabe. Kreuzen Sie an.")).toBeNull();
    expect(promisedTasksPerText("Sie hören vier Gespräche. Zu jedem Gespräch gibt es Aufgaben.")).toBeNull();
    expect(promisedTasksPerText("Hören Sie dann die drei kurzen Texte einmal. Lösen Sie beim Hören die drei Aufgaben.")).toBeNull();
    expect(promisedTasksPerText("Sie hören nun fünf kurze Texte. Dazu sollen Sie fünf Aufgaben lösen.")).toBeNull();
    expect(promisedTasksPerText("Stellen Sie sich vor. Beantworten Sie die drei Fragen nacheinander.")).toBeNull();
    expect(promisedTasksPerText("Schreiben Sie zu jedem Punkt ein bis zwei Sätze.")).toBeNull();
    expect(promisedTasksPerText("")).toBeNull();
  });
});

describe("promiseShortfall", () => {
  const TWO = "Zu jedem Text lösen Sie zwei Aufgaben.";
  it("flags a set whose every text holds fewer tasks than promised and that has no partner", () => {
    expect(promiseShortfall(TWO, [1, 1, 1, 1, 1], false)).toEqual({ promised: 2, holds: 1 });
  });

  it("leaves a set with a partner, a set that keeps its promise, and a set that promises one or nothing", () => {
    expect(promiseShortfall(TWO, [1, 1, 1, 1, 1], true)).toBeNull();
    expect(promiseShortfall(TWO, [2, 2, 2], false)).toBeNull();
    expect(promiseShortfall(TWO, [1, 2], false)).toBeNull();
    expect(promiseShortfall("Zu jedem Text gibt es eine Aufgabe.", [1], false)).toBeNull();
    expect(promiseShortfall("Sie hören fünf Texte.", [1], false)).toBeNull();
    expect(promiseShortfall(TWO, [], false)).toBeNull();
  });
});

describe("promiseShortfallReport", () => {
  it("counts the pairs and the short sets per level and part, then names each short set", () => {
    const text = promiseShortfallReport(
      [{ level: "B2", part: "H2", format: "MC3", key: "publisher/c/hoeren-1-mc3", source: "PUBLISHER", promised: 2, holds: 1 }],
      [
        { level: "B1", part: "H1" },
        { level: "B1", part: "H1" },
        { level: "B2", part: "H2" },
      ],
    );
    expect(text).toContain("  B1 H1: 2 pair(s)\n  B2 H2: 1 pair(s)\n");
    expect(text).toContain("  B2 H2: 1 set(s)\n  B2 H2 MC3 publisher/c/hoeren-1-mc3 (PUBLISHER): promises 2 per text, holds 1\n");
    expect(promiseShortfallReport([], [])).toContain("drawn only when nothing else is left):\n  none\n");
  });
});
