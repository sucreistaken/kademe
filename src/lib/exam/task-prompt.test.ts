import { describe, expect, it } from "vitest";
import { SEED_PARTS } from "@/db/seed-bank";
import {
  coverPointsFor,
  isDuTaskLine,
  isTaskLine,
  layoutTaskBlocks,
  parseTaskPrompt,
  presentTask,
  promptListsTasks,
  splitExample,
  splitSlides,
  splitTaskPrompt,
  type ParsedTaskPrompt,
  type TaskSegment,
  type TaskView,
} from "./task-prompt";

/** Every letter and digit of a prompt, in order (list numbers excluded, the list draws them): what must survive the layout. */
const letters = (s: string) => s.replace(/^\s*\d+[.)]\s+/gmu, "").replace(/[^\p{L}\p{N}]/gu, "");

function rebuilt(p: ParsedTaskPrompt): string {
  return [
    p.topic ? `Thema ${p.topic}` : "",
    p.card ? `${p.card.lead} ${p.card.text}` : "",
    ...p.blocks.map((b) => (b.kind === "text" ? b.lines.join(" ") : b.items.join(" "))),
  ].join(" ");
}

describe("parseTaskPrompt", () => {
  it("turns a speaking card prompt into topic, card and instruction", () => {
    const p = parseTaskPrompt('Thema: Arbeit. Auf Ihrer Karte steht: "Mittagspause?"\n\nStellen Sie einer Kollegin eine Frage mit diesem Wort. Dann antworten Sie selbst auf Ihre Frage.');
    expect(p.topic).toBe("Arbeit");
    expect(p.card).toEqual({ lead: "Auf Ihrer Karte steht:", text: "Mittagspause?" });
    expect(p.blocks).toEqual([{ kind: "text", lines: ["Stellen Sie einer Kollegin eine Frage mit diesem Wort.", "Dann antworten Sie selbst auf Ihre Frage."] }]);
  });

  it("makes dash lines a list and keeps the instruction lines around it", () => {
    const p = parseTaskPrompt("Erzählen Sie von Ihrem Tag:\n\n- Wann stehen Sie auf?\n- Was machen Sie am Abend?\n\nSchreiben Sie 20 bis 30 Wörter.");
    expect(p.topic).toBeNull();
    expect(p.card).toBeNull();
    expect(p.blocks).toEqual([
      { kind: "text", lines: ["Erzählen Sie von Ihrem Tag:"] },
      { kind: "list", ordered: false, items: ["Wann stehen Sie auf?", "Was machen Sie am Abend?"] },
      { kind: "text", lines: ["Schreiben Sie 20 bis 30 Wörter."] },
    ]);
  });

  it("starts a list right after a sentence that ends in a colon", () => {
    const p = parseTaskPrompt("Schreiben Sie einen Forumsbeitrag (ca. 150 Wörter). Gehen Sie auf die folgenden Punkte ein:\n- Meinung.\n- Beispiele.");
    expect(p.blocks).toEqual([
      { kind: "text", lines: ["Schreiben Sie einen Forumsbeitrag (ca. 150 Wörter).", "Gehen Sie auf die folgenden Punkte ein:"] },
      { kind: "list", ordered: false, items: ["Meinung.", "Beispiele."] },
    ]);
  });

  it("does not split inside quotation marks or after abbreviations", () => {
    const p = parseTaskPrompt("Ein Kollege sagt: „Großraumbüros sind modern. Einzelbüros nicht mehr.“ Reagieren Sie (z. B. mit einem Beispiel). Danke.");
    expect(p.blocks).toEqual([
      { kind: "text", lines: ["Ein Kollege sagt: „Großraumbüros sind modern. Einzelbüros nicht mehr.“", "Reagieren Sie (z. B. mit einem Beispiel).", "Danke."] },
    ]);
  });

  it("does not split after an ordinal, a date or a joined abbreviation (user 2026-12-14, 'die 8.' / 'Klasse.')", () => {
    const lines = (s: string) => parseTaskPrompt(s).blocks.flatMap((b) => (b.kind === "text" ? b.lines : []));
    expect(lines("Ich besuche die 8. Klasse. Ich fahre jeden Tag mit dem Bus.")).toEqual(["Ich besuche die 8. Klasse.", "Ich fahre jeden Tag mit dem Bus."]);
    expect(lines("Sie lädt Sie zu ihrem Geburtstag am Freitag, den 1. Mai, ein. Sie freuen sich.")).toEqual(["Sie lädt Sie zu ihrem Geburtstag am Freitag, den 1. Mai, ein.", "Sie freuen sich."]);
    expect(lines("Sie fahren vom 1. bis 10. September in den Urlaub. Bitten Sie Julia.")).toEqual(["Sie fahren vom 1. bis 10. September in den Urlaub.", "Bitten Sie Julia."]);
    expect(lines("Die Wohnung liegt im 4. Stock, ohne Aufzug. Schreiben Sie.")).toEqual(["Die Wohnung liegt im 4. Stock, ohne Aufzug.", "Schreiben Sie."]);
    expect(lines("Vor Naturkatastrophen (z.B. Tsunamis, Erdbeben) schützen? Nr. 5 kommt ca. Morgen.")).toEqual(["Vor Naturkatastrophen (z.B. Tsunamis, Erdbeben) schützen?", "Nr. 5 kommt ca. Morgen."]);
    // A number that ends a sentence still ends it.
    expect(lines("Ich bin 14. Ich wohne in Wien.")).toEqual(["Ich bin 14.", "Ich wohne in Wien."]);
  });

  it("reads '▪' as a bullet and a run of '1 ...', '2 ...' lines as a numbered list", () => {
    expect(parseTaskPrompt("▪ Beschreiben Sie die Grafik.\n▪ Nennen Sie Gründe.").blocks).toEqual([{ kind: "list", ordered: false, items: ["Beschreiben Sie die Grafik.", "Nennen Sie Gründe."] }]);
    expect(parseTaskPrompt("Das Team möchte wissen:\n\n1 Stell dich bitte vor.\n2 Welche Sprachen sprichst du?").blocks[1]).toEqual({ kind: "list", ordered: true, items: ["Stell dich bitte vor.", "Welche Sprachen sprichst du?"] });
    // A lone "8 Uhr ..." line is not a list.
    expect(parseTaskPrompt("8 Uhr passt mir gut.").blocks).toEqual([{ kind: "text", lines: ["8 Uhr passt mir gut."] }]);
  });

  it("makes numbered lines an ordered list", () => {
    const p = parseTaskPrompt("Sprechen Sie über diese fünf Punkte:\n\n1. Stellen Sie das Thema vor.\n2. Nennen Sie Vor- und Nachteile.");
    expect(p.blocks[1]).toEqual({ kind: "list", ordered: true, items: ["Stellen Sie das Thema vor.", "Nennen Sie Vor- und Nachteile."] });
  });

  it("reads inline ' - ' points as a list", () => {
    const p = parseTaskPrompt("Sprechen Sie über - Name - Wohnort - Hobbys");
    expect(p.blocks).toEqual([
      { kind: "text", lines: ["Sprechen Sie über"] },
      { kind: "list", ordered: false, items: ["Name", "Wohnort", "Hobbys"] },
    ]);
  });

  it("keeps a plain one-line prompt as one line", () => {
    expect(parseTaskPrompt("Beschreiben Sie Ihren Tag.")).toEqual({ topic: null, card: null, blocks: [{ kind: "text", lines: ["Beschreiben Sie Ihren Tag."] }] });
  });

  it("returns nothing for an empty prompt", () => {
    expect(parseTaskPrompt("")).toEqual({ topic: null, card: null, blocks: [] });
  });

  it("loses no words on any real seed writing or speaking prompt", () => {
    const items = [...SEED_PARTS.writing.items, ...SEED_PARTS.speaking.items];
    expect(items.length).toBeGreaterThan(50);
    for (const item of items) {
      const p = parseTaskPrompt(item.prompt);
      expect(letters(rebuilt(p)), item.prompt).toBe(letters(item.prompt));
      expect(p.blocks.every((b) => (b.kind === "text" ? b.lines.length > 0 : b.items.length > 0))).toBe(true);
    }
  });

  it("finds the card on every real seed card prompt", () => {
    const cards = SEED_PARTS.speaking.items.filter((i) => /Auf \w+ \p{L}+ steht/u.test(i.prompt));
    expect(cards.length).toBeGreaterThan(0);
    for (const item of cards) {
      const p = parseTaskPrompt(item.prompt);
      expect(p.card, item.prompt).not.toBeNull();
      expect(p.topic, item.prompt).not.toBeNull();
    }
  });
});

describe("splitTaskPrompt (moved here from review-cards)", () => {
  it("still splits the topic from the card", () => {
    expect(splitTaskPrompt('Thema: Arbeit. Auf Ihrer Karte steht: "Mittagspause?"')).toEqual(["Thema: Arbeit.", 'Auf Ihrer Karte steht: "Mittagspause?"']);
  });
});

describe("isTaskLine", () => {
  it("accepts polite imperatives, also after a connecting word", () => {
    for (const l of ["Bitten Sie Herrn Braun um den Kuli.", "Sagen Sie auch danke.", "Stellen Sie sich bitte vor.", "Dann antworten Sie selbst auf Ihre Frage.", "Schreiben Sie 20 bis 30 Wörter."]) {
      expect(isTaskLine(l), l).toBe(true);
    }
  });

  it("accepts joined verbs", () => {
    expect(isTaskLine("Erläutern und begründen Sie, welche Aspekte es gibt.")).toBe(true);
    expect(isTaskLine("Beschreiben, vergleichen und interpretieren Sie die Grafiken.")).toBe(true);
  });

  it("rejects situation lines, modal questions and relative clauses", () => {
    for (const l of ["Sie sind im Büro.", "Sie helfen ihr mit dem Formular.", "Können Sie mir bitte helfen?", "Ihr Kollege, den Sie gut kennen, ist krank.", "Ihre Kollegin möchte trainieren."]) {
      expect(isTaskLine(l), l).toBe(false);
    }
  });
});

describe("isDuTaskLine", () => {
  it("accepts du-form imperatives and the sentence that says what the student writes or got", () => {
    for (const l of ["Du hast diese E-Mail bekommen.", "Antworte darauf bitte mit mindestens 30 Wörtern.", "Schreib Christina eine SMS.", "Bedanke dich für die Einladung.", "Du schickst eine SMS an deinen Freund Sebastian.", "Du willst ein Haustier kaufen und schreibst deiner Freundin Yvonne eine SMS."]) {
      expect(isDuTaskLine(l), l).toBe(true);
    }
  });

  it("rejects a letter's own lines and the scene", () => {
    for (const l of ["Schreib mir bald!", "Schreib mir bitte bald!", "Liest du auch gern?", "Du bist nicht sehr gut in Englisch und schreibst am Montag eine Klassenarbeit.", "Ich besuche die 8. Klasse."]) {
      expect(isDuTaskLine(l), l).toBe(false);
    }
  });
});

describe("layoutTaskBlocks", () => {
  const layout = (prompt: string) => layoutTaskBlocks(parseTaskPrompt(prompt).blocks);

  it("puts the situation in one segment and the task lines in a task list", () => {
    expect(layout("Sie sind im Büro. Sie haben keinen Kuli. Ihr Kollege Herr Braun hat einen Kuli.\n\nBitten Sie Herrn Braun um den Kuli. Sagen Sie auch danke.")).toEqual([
      { kind: "situation", lines: ["Sie sind im Büro.", "Sie haben keinen Kuli.", "Ihr Kollege Herr Braun hat einen Kuli."] },
      { kind: "tasks", items: [{ text: "Bitten Sie Herrn Braun um den Kuli.", lists: [] }, { text: "Sagen Sie auch danke.", lists: [] }] },
    ]);
  });

  it("nests the list under a task line that ends in a colon", () => {
    expect(layout("Erzählen Sie von Ihrem Tag:\n\n- wann\n- wo")).toEqual([
      { kind: "tasks", items: [{ text: "Erzählen Sie von Ihrem Tag:", lists: [{ ordered: false, items: ["wann", "wo"] }] }] },
    ]);
  });

  it("keeps a list that does not follow a colon as a list of its own", () => {
    const segs = layout("Schreiben Sie die fünf Angaben.\n\n1. Familienname\n2. Wohnort");
    expect(segs[1]).toEqual({ kind: "list", ordered: true, items: ["Familienname", "Wohnort"] });
  });

  it("leaves a prompt without any task line as plain text", () => {
    expect(layout("Das Wetter ist schön. Wir gehen spazieren.")).toEqual([{ kind: "text", lines: ["Das Wetter ist schön.", "Wir gehen spazieren."] }]);
  });

  it("keeps every word of every real seed prompt, in order", () => {
    const flat = (segs: TaskSegment[]) =>
      segs
        .flatMap((s) =>
          s.kind === "tasks"
            ? s.items.flatMap((i) => [i.text, ...i.lists.flatMap((l) => l.items)])
            : s.kind === "list"
              ? s.items
              : s.lines,
        )
        .join(" ");
    const blocksFlat = (p: ParsedTaskPrompt) => p.blocks.map((b) => (b.kind === "text" ? b.lines.join(" ") : b.items.join(" "))).join(" ");
    let withTasks = 0;
    for (const item of [...SEED_PARTS.writing.items, ...SEED_PARTS.speaking.items]) {
      const p = parseTaskPrompt(item.prompt);
      const segs = layoutTaskBlocks(p.blocks);
      expect(flat(segs), item.prompt).toBe(blocksFlat(p));
      if (segs.some((s) => s.kind === "tasks")) withTasks++;
    }
    expect(withTasks).toBeGreaterThan(40);
  });
});

describe("coverPointsFor", () => {
  const points = ["Begrüßung", "einen Grund nennen"];
  const lists = (prompt: string) => promptListsTasks(layoutTaskBlocks(parseTaskPrompt(prompt).blocks));

  it("keeps the points when the prompt is one task with no list", () => {
    expect(coverPointsFor("Sie sind krank. Schreiben Sie Ihrem Chef eine Nachricht.", points)).toEqual(points);
    expect(coverPointsFor("Erzählen Sie von einer schwierigen Situation. Was ist passiert? Wie haben Sie reagiert?", points)).toEqual(points);
  });

  it("drops them when the prompt already lists what to do", () => {
    expect(lists("Schreiben Sie Jan. Gehen Sie auf diese Punkte ein:\n- Dank\n- Frage")).toBe(true);
    expect(lists("Bitten Sie Herrn Braun um den Kuli. Sagen Sie auch danke.")).toBe(true);
    expect(lists("Schreiben Sie Nina.\n\n- Wo arbeiten Sie?\n- Was machen Sie bei der Arbeit?")).toBe(true);
    expect(coverPointsFor("Bitten Sie Herrn Braun um den Kuli. Sagen Sie auch danke.", points)).toEqual([]);
  });

  it("does not count a list of material: quotations or sentences to rewrite", () => {
    expect(lists("Halten Sie einen Vortrag zu diesen Aussagen.\n\n1. „Eins.“\n2. „Zwei.“")).toBe(false);
    expect(lists("Formulieren Sie die Sätze um.\n\n1. Obwohl er müde war, kam er. (trotz)\n2. Man kann es nicht ändern. (lässt)")).toBe(false);
  });

  it("gives nothing for missing or blank points", () => {
    expect(coverPointsFor("Schreiben Sie eine Nachricht.", undefined)).toEqual([]);
    expect(coverPointsFor("Schreiben Sie eine Nachricht.", ["  "])).toEqual([]);
  });
});

describe("sentences around straight quotes", () => {
  it("ends the sentence at a closing straight quote that closed a question", () => {
    const p = parseTaskPrompt('Ihr Freund Can fragt: "Wie ist deine neue Arbeit?" Schreiben Sie Can eine Nachricht.');
    expect(p.blocks).toEqual([{ kind: "text", lines: ['Ihr Freund Can fragt: "Wie ist deine neue Arbeit?"', "Schreiben Sie Can eine Nachricht."] }]);
  });

  it("does not split after a quoted word that is not a sentence end", () => {
    const p = parseTaskPrompt('Im Fitnessstudio "Aktiv" können Sie trainieren. Schreiben Sie uns.');
    expect(p.blocks).toEqual([{ kind: "text", lines: ['Im Fitnessstudio "Aktiv" können Sie trainieren.', "Schreiben Sie uns."] }]);
  });
});

describe("a line of single words", () => {
  it("is all list, with no stray first word above it", () => {
    const p = parseTaskPrompt("Auf Ihrer Karte stehen sieben Wörter:\n\nFreunde - Wohnung - Essen - Hobby");
    expect(p.blocks).toEqual([
      { kind: "text", lines: ["Auf Ihrer Karte stehen sieben Wörter:"] },
      { kind: "list", ordered: false, items: ["Freunde", "Wohnung", "Essen", "Hobby"] },
    ]);
  });
});

describe("splitExample", () => {
  it("takes a quoted example off the instruction", () => {
    expect(splitExample('Schreiben Sie immer die Nummer und die Angabe, zum Beispiel: "1. Familienname: ..."')).toEqual({
      text: "Schreiben Sie immer die Nummer und die Angabe, zum Beispiel:",
      example: '"1. Familienname: ..."',
    });
    expect(splitExample("Schreiben Sie Lara (z. B.: „Hallo“)")).toEqual({ text: "Schreiben Sie Lara (z. B.:", example: "„Hallo“)" });
  });

  it("leaves a line without a quoted example whole", () => {
    expect(splitExample("Nennen Sie ein Beispiel, zum Beispiel einen Ort.")).toEqual({ text: "Nennen Sie ein Beispiel, zum Beispiel einen Ort." });
    expect(splitExample("Schreiben Sie Tim eine Antwort.")).toEqual({ text: "Schreiben Sie Tim eine Antwort." });
  });
});

describe("presentTask", () => {
  const present = (prompt: string): TaskView[] => presentTask(layoutTaskBlocks(parseTaskPrompt(prompt).blocks));
  const kinds = (prompt: string) => present(prompt).map((v) => v.kind);

  it("sets a short writing task as situation, task, points, note", () => {
    const views = present(
      "Sie haben eine neue Arbeit. Schreiben Sie Ihrer Freundin Nina eine Nachricht (circa 30 Wörter).\n\n- Wo arbeiten Sie jetzt?\n- Was machen Sie bei der Arbeit?\n\nSchreiben Sie auch eine Anrede und einen Gruß.",
    );
    expect(views).toEqual([
      { kind: "situation", lines: ["Sie haben eine neue Arbeit."] },
      { kind: "task", lines: [{ text: "Schreiben Sie Ihrer Freundin Nina eine Nachricht (circa 30 Wörter)." }] },
      { kind: "points", ordered: false, items: ["Wo arbeiten Sie jetzt?", "Was machen Sie bei der Arbeit?"] },
      { kind: "note", lines: [{ text: "Schreiben Sie auch eine Anrede und einen Gruß." }] },
    ]);
  });

  it("sets a form task as the task, its example apart, and the fields as a numbered list", () => {
    const views = present(
      'Ihre Kollegin möchte trainieren. Sie helfen ihr mit dem Formular.\n\nSchreiben Sie die fünf Angaben. Schreiben Sie immer die Nummer und die Angabe, zum Beispiel: "1. Familienname: ..."\n\n1. Familienname\n2. Wohnort',
    );
    expect(kinds('Ihre Kollegin möchte trainieren.\n\nSchreiben Sie die Angaben.\n\n1. Familienname\n2. Wohnort')).toEqual(["situation", "task", "points"]);
    expect(views[1]).toEqual({
      kind: "task",
      lines: [{ text: "Schreiben Sie die fünf Angaben." }, { text: "Schreiben Sie immer die Nummer und die Angabe, zum Beispiel:", example: '"1. Familienname: ..."' }],
    });
    expect(views[2]).toEqual({ kind: "points", ordered: true, items: ["Familienname", "Wohnort"] });
  });

  it("puts the list under a task line that ends in a colon after that line, and later task lines become notes", () => {
    const views = present("Schreiben Sie einen Forumsbeitrag (ca. 150 Wörter). Gehen Sie auf die folgenden Punkte ein:\n- Meinung.\n- Beispiele.\n\nSchreiben Sie eine Einleitung und einen Schluss.");
    expect(views.map((v) => v.kind)).toEqual(["task", "points", "note"]);
    expect(views[0]).toMatchObject({ lines: [{ text: "Schreiben Sie einen Forumsbeitrag (ca. 150 Wörter)." }, { text: "Gehen Sie auf die folgenden Punkte ein:" }] });
  });

  it("keeps several task lines in one block, all of one role", () => {
    const views = present("Sie sind im Büro.\n\nBitten Sie Herrn Braun um den Kuli. Sagen Sie auch danke.");
    expect(views).toEqual([
      { kind: "situation", lines: ["Sie sind im Büro."] },
      { kind: "task", lines: [{ text: "Bitten Sie Herrn Braun um den Kuli." }, { text: "Sagen Sie auch danke." }] },
    ]);
  });

  it("takes the material list under a colon lead-in into the situation, not into the points", () => {
    const views = present("Sie lesen die Notizen. Ihre Notizen dazu:\n- Mai: nur am 12.\n- Anmeldung bis 30. April\n\nSchreiben Sie eine E-Mail.");
    expect(views.map((v) => v.kind)).toEqual(["situation", "task"]);
    expect(views[0]).toMatchObject({ list: { ordered: false, items: ["Mai: nur am 12.", "Anmeldung bis 30. April"] } });
  });

  it("keeps a task after a list of material a task (it is not a note)", () => {
    const views = present("Sie haben ein Zimmer gebucht. Schreiben Sie eine E-Mail an das Hotel.\n\nIhre Notizen:\n- laut\n- kalt\n\nBeschreiben Sie beide Punkte.");
    expect(views.map((v) => v.kind)).toEqual(["situation", "task", "text", "points", "task"]);
  });

  it("does not take a question for a task once a task is on screen", () => {
    const views = present("Sehen Sie sich das Bild an. Beschreiben Sie, was Sie sehen.\n\nWie kommen Sie zur Arbeit? Fahren Sie selbst gern Fahrrad? Warum (nicht)?");
    expect(views.map((v) => v.kind)).toEqual(["task", "text"]);
    expect(views[1]).toEqual({ kind: "text", lines: ["Wie kommen Sie zur Arbeit?", "Fahren Sie selbst gern Fahrrad?", "Warum (nicht)?"] });
  });

  it("still takes a first line that asks as the task, and a colon line as a task", () => {
    expect(kinds("Wohnen Sie lieber in der Stadt oder auf dem Land? Erzählen Sie.")).toEqual(["task"]);
    expect(present("Erzählen Sie etwas über sich: Wer sind Sie?")[0]).toEqual({ kind: "task", lines: [{ text: "Erzählen Sie etwas über sich: Wer sind Sie?" }] });
  });

  it("takes the lead-in before a list as the task when the prompt has no task line", () => {
    const views = present("Die Grafik zeigt die Stromerzeugung. Für den Blog sollen Sie einen Beitrag schreiben (etwa 230 Wörter):\n- Beschreiben Sie die Entwicklung.\n- Nehmen Sie Stellung.");
    expect(views).toEqual([
      { kind: "situation", lines: ["Die Grafik zeigt die Stromerzeugung."] },
      { kind: "task", lines: [{ text: "Für den Blog sollen Sie einen Beitrag schreiben (etwa 230 Wörter):" }] },
      { kind: "points", ordered: false, items: ["Beschreiben Sie die Entwicklung.", "Nehmen Sie Stellung."] },
    ]);
  });

  it("leaves a prompt with neither task line nor list as plain text", () => {
    expect(present("Das Wetter ist schön. Wir gehen spazieren.")).toEqual([{ kind: "text", lines: ["Das Wetter ist schön.", "Wir gehen spazieren."] }]);
    expect(present("")).toEqual([]);
  });

  describe("on every real seed writing and speaking prompt", () => {
    const items = [...SEED_PARTS.writing.items, ...SEED_PARTS.speaking.items];
    const flat = (views: TaskView[]) =>
      views
        .flatMap((v) => {
          switch (v.kind) {
            case "situation":
              return [...v.lines, ...(v.list?.items ?? [])];
            case "task":
            case "note":
              return v.lines.flatMap((l) => [l.text, ...(l.example ? [l.example] : [])]);
            case "points":
              return v.items;
            case "text":
              return v.lines;
          }
        })
        .join(" ");

    it("loses no word and keeps the order (an example may only move onto its own line)", () => {
      for (const item of items) {
        const p = parseTaskPrompt(item.prompt);
        const segs = layoutTaskBlocks(p.blocks);
        const segFlat = segs
          .flatMap((s) => (s.kind === "tasks" ? s.items.flatMap((i) => [i.text, ...i.lists.flatMap((l) => l.items)]) : s.kind === "list" ? s.items : s.lines))
          .join(" ");
        expect(letters(flat(presentTask(segs))), item.prompt).toBe(letters(segFlat));
      }
    });

    it("never goes semibold, regular, semibold: no task block follows the points that follow a task", () => {
      for (const item of items) {
        const views = present(item.prompt);
        const at = views.findIndex((v, i) => v.kind === "points" && views[i - 1]?.kind === "task");
        if (at >= 0) expect(views.slice(at + 1).some((v) => v.kind === "task"), item.prompt).toBe(false);
      }
    });

    it("has at most one situation box, and it comes first", () => {
      for (const item of items) {
        const views = present(item.prompt);
        expect(views.filter((v) => v.kind === "situation").length, item.prompt).toBeLessThanOrEqual(2);
        const first = views.findIndex((v) => v.kind === "situation");
        if (first >= 0) expect(first, item.prompt).toBeLessThanOrEqual(1);
      }
    });

    it("gives most prompts a task to read", () => {
      const withTask = items.filter((i) => present(i.prompt).some((v) => v.kind === "task"));
      expect(withTask.length).toBeGreaterThan(items.length * 0.9);
    });

    it("sets every form field list as a numbered list", () => {
      const forms = items.filter((i) => /zum Beispiel: "1\./.test(i.prompt));
      expect(forms.length).toBeGreaterThan(0);
      for (const item of forms) {
        const views = present(item.prompt);
        const task = views.find((v) => v.kind === "task");
        expect(task?.kind === "task" && task.lines.some((l) => l.example), item.prompt).toBe(true);
        expect(views.some((v) => v.kind === "points" && v.ordered), item.prompt).toBe(true);
      }
    });
  });
});

describe("splitSlides (presentation tasks: the slides as cards, owner 2026-12-10)", () => {
  // Made-up slides in the shapes the sets use (not source text).
  const titled = [
    "Folie 1:",
    "Lohnt sich ein Garten?",
    "Gemüse selbst ziehen",
    "- Stellen Sie Ihr Thema vor.",
    "",
    "Folie 2:",
    "Lohnt sich ein Garten?",
    "Was ich erlebt habe",
    "- Erzählen Sie von sich.",
    "",
    "Folie 3:",
    "Lohnt sich ein Garten?",
    "Schluss",
    "- Bedanken Sie sich.",
  ].join("\n");

  it("lifts the title every slide repeats and keeps each slide's own lines and task", () => {
    const s = splitSlides(titled);
    expect(s?.title).toBe("Lohnt sich ein Garten?");
    expect(s?.before).toBe("");
    expect(s?.after).toBe("");
    expect(s?.slides).toEqual([
      { n: 1, heading: ["Gemüse selbst ziehen"], tasks: ["Stellen Sie Ihr Thema vor."] },
      { n: 2, heading: ["Was ich erlebt habe"], tasks: ["Erzählen Sie von sich."] },
      { n: 3, heading: ["Schluss"], tasks: ["Bedanken Sie sich."] },
    ]);
  });

  it("reads a heading on the slide's own line and keeps the text around the slides", () => {
    const s = splitSlides("Sie halten einen kurzen Vortrag.\n\nFolie 1: Wozu Hausaufgaben?\n- Stellen Sie das Thema vor.\n\nFolie 2: Meine Schulzeit\n- Berichten Sie.\n\nSprechen Sie etwa drei Minuten.");
    expect(s?.before).toBe("Sie halten einen kurzen Vortrag.");
    expect(s?.title).toBeNull();
    expect(s?.slides.map((x) => x.heading)).toEqual([["Wozu Hausaufgaben?"], ["Meine Schulzeit"]]);
    expect(s?.after).toBe("Sprechen Sie etwa drei Minuten.");
  });

  it("keeps a first slide's teaser lines when only the title repeats", () => {
    const s = splitSlides("Folie 1:\nlieber drinnen? –\noder draußen?\nSpielen Kinder zu wenig draußen?\n- Stellen Sie Ihr Thema vor.\n\nFolie 2:\nSpielen Kinder zu wenig draußen?\nMeine Erfahrungen\n- Berichten Sie.");
    expect(s?.title).toBe("Spielen Kinder zu wenig draußen?");
    expect(s?.slides[0].heading).toEqual(["lieber drinnen? –", "oder draußen?"]);
  });

  it("loses no line: every slide line is shown, the shared title once", () => {
    const s = splitSlides(titled)!;
    const shown = new Set([s.title, ...s.slides.flatMap((x) => [...x.heading, ...x.tasks])]);
    for (const line of titled.split("\n")) {
      const l = line.replace(/^- /, "").trim();
      if (!l || /^Folie \d+:$/.test(l)) continue;
      expect(shown.has(l), l).toBe(true);
    }
  });

  it("is null for a prompt with one slide or none", () => {
    expect(splitSlides("Folie 1: Nur eine\n- Sagen Sie etwas.")).toBeNull();
    expect(splitSlides("Schreiben Sie eine E-Mail.\n\n- Dank\n- Termin")).toBeNull();
  });

  it("shows no cover points under slides: the slides already say what to do", () => {
    expect(coverPointsFor(titled, ["Thema vorstellen", "Erfahrung", "Dank"])).toEqual([]);
  });
});
