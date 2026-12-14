import { describe, expect, it } from "vitest";
import { layoutTaskBlocks, parseTaskPrompt, presentTask } from "@/lib/exam/task-prompt";
import { checklistKey, readTicks, splitLetter, writingCard, writingTaskLayout, writingTaskLine } from "./writing-task";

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
      const blocks = parseTaskPrompt(p).blocks;
      const views = presentTask(layoutTaskBlocks(blocks, writingTaskLine(blocks.flatMap((b) => (b.kind === "text" ? b.lines : [])))));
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

const EINLADUNG =
  "Schreiben Sie an Ihre Freunde eine Einladung zu einer Party.\nSagen Sie:\n– Warum Sie eine Party machen.\n– Wann Sie Ihre Party machen.\n– Die Freunde sollen Essen und Getränke mitbringen.";
const TOURIST =
  "Sie möchten im Sommer in München Urlaub machen.\nSchreiben Sie an die Touristeninformation:\n\nWarum schreiben Sie?\nGünstige Hotels?\nSehenswürdigkeiten?\n\nSchreiben Sie zu jedem Punkt ein bis zwei Sätze (ca. 30 Wörter).\nSchreiben Sie auch eine Anrede und einen Gruß.";
const KOMMENTAR =
  "Verfassen Sie nun für ein Seminar einen schriftlichen Kommentar zu diesem Text.\nSchreiben Sie mindestens 250 Wörter und gehen Sie dabei auf folgende Punkte ein:\n• Wie ist Ihre Meinung?\n• Wie ist es in Ihrem Land?";
const card = (prompt: string, instruction: string | null = null) => writingCard(writingTaskLayout(prompt)!, instruction, prompt);
const texts = (lines: { text: string }[]) => lines.map((l) => l.text);

describe("writingCard", () => {
  it("takes the A1 invitation apart into the task sentence, the points and the rule from the part's instruction", () => {
    const c = card(EINLADUNG, "Schreiben Sie zu jedem Punkt ein bis zwei Sätze (circa 30 Wörter).");
    expect(texts(c.headline)).toEqual(["Schreiben Sie an Ihre Freunde eine Einladung zu einer Party."]);
    // "Sagen Sie:" only announces the points: the screen's heading says it.
    expect(JSON.stringify(c)).not.toContain("Sagen Sie");
    expect(c.scene).toEqual([]);
    expect(c.more).toEqual([]);
    expect(c.rules).toEqual(["Schreiben Sie zu jedem Punkt ein bis zwei Sätze (circa 30 Wörter)."]);
  });

  it("keeps the scene of the part's instruction, without what the prompt says already", () => {
    const c = card(ZIMMER, "Sie suchen ein Zimmer. Schreiben Sie an den Wohnungsservice.");
    expect(c.scene).toEqual(["Sie suchen ein Zimmer."]);
    expect(texts(c.headline)).toEqual(["Schreiben Sie an den Wohnungsservice."]);
    expect(c.rules[0]).toContain("Reihenfolge");
    expect(c.rules[1]).toContain("Vergessen Sie Datum und Anrede nicht");
  });

  it("moves length rules out of the headline but never empties it", () => {
    expect(texts(card(FITNESS).headline)).toEqual(["Schreiben Sie eine E-Mail (circa 80 Wörter)."]);
    expect(texts(card("Antworten Sie Rafaela.\nSchreiben Sie circa 30 Wörter.\n\n- Beantworten Sie alle Fragen.\n- Schreiben Sie am Ende einen Gruß.").headline)).toEqual(["Antworten Sie Rafaela."]);
    // A lead-in that carries the length goes to the rules, not the headline.
    const k = card(KOMMENTAR);
    expect(texts(k.headline)).toEqual(["Verfassen Sie nun für ein Seminar einen schriftlichen Kommentar zu diesem Text."]);
    expect(k.rules).toEqual(["Schreiben Sie mindestens 250 Wörter und gehen Sie dabei auf folgende Punkte ein:"]);
  });

  it("takes bare short questions under a lead-in as the points, and the lines after them as rules", () => {
    const l = writingTaskLayout(TOURIST)!;
    expect(l.checklist?.items).toEqual(["Warum schreiben Sie?", "Günstige Hotels?", "Sehenswürdigkeiten?"]);
    const c = card(TOURIST);
    expect(texts(c.headline)).toEqual(["Schreiben Sie an die Touristeninformation:"]);
    expect(c.material).toEqual([{ kind: "situation", lines: ["Sie möchten im Sommer in München Urlaub machen."] }]);
    expect(c.rules).toEqual(["Schreiben Sie zu jedem Punkt ein bis zwei Sätze (ca. 30 Wörter).", "Schreiben Sie auch eine Anrede und einen Gruß."]);
  });

  it("sends a du-form length rule after the points to the rules", () => {
    const c = card(MARIE);
    expect(c.rules).toEqual(["Schreib 20–30 Wörter.", "Schreib zu allen drei Punkten."]);
    expect(c.after).toEqual([]);
  });
});

/** Fit in Deutsch 1, Schreiben (user 2026-12-14, "is this understandable?"): the task, then the email it refers to. */
const LIAM =
  "Du hast diese E-Mail bekommen. Antworte darauf bitte mit mindestens 30 Wörtern.\n\nHallo!\nMein Name ist Liam und ich bin 14 Jahre alt. Ich komme aus den USA und wohne in New York. Ich besuche die 8. Klasse. Ich fahre jeden Tag mit dem Schulbus zur Schule, dafür brauche ich 40 Minuten. Im Bus lese ich gern Bücher, am liebsten Comics. Liest du auch gern?\nSchreib mir bald!\nliamanderson@example.com";
const LIAM_TASK = "Du hast diese E-Mail bekommen. Antworte darauf bitte mit mindestens 30 Wörtern.";

describe("du-form tasks and letters in the prompt", () => {
  it("sets the Liam task as the headline and the email apart as a letter, in its own lines", () => {
    const l = writingTaskLayout(LIAM)!;
    expect(l.letter).toEqual({
      from: "liamanderson@example.com",
      lines: [
        "Hallo!",
        "Mein Name ist Liam und ich bin 14 Jahre alt. Ich komme aus den USA und wohne in New York. Ich besuche die 8. Klasse. Ich fahre jeden Tag mit dem Schulbus zur Schule, dafür brauche ich 40 Minuten. Im Bus lese ich gern Bücher, am liebsten Comics. Liest du auch gern?",
        "Schreib mir bald!",
      ],
    });
    const c = card(LIAM, LIAM_TASK);
    expect(texts(c.headline)).toEqual(["Du hast diese E-Mail bekommen.", "Antworte darauf bitte mit mindestens 30 Wörtern."]);
    // The part's instruction says the same: it is not repeated as a scene.
    expect(c.scene).toEqual([]);
    expect(c.material).toEqual([]);
    expect(c.more).toEqual([]);
    expect(JSON.stringify(c)).not.toContain("Hallo!");
  });

  it("takes the headline from the part's instruction when the prompt is the email only", () => {
    const natalie = "Hallo!\nIch heiße Natalie und bin 15 Jahre alt.\nIch freue mich auf deine E-Mail!\nnataliebrehier@example.com";
    const l = writingTaskLayout(natalie)!;
    expect(l.letter?.from).toBe("nataliebrehier@example.com");
    const c = card(natalie, LIAM_TASK);
    expect(texts(c.headline)).toEqual(["Du hast diese E-Mail bekommen.", "Antworte darauf bitte mit mindestens 30 Wörtern."]);
    expect(c.scene).toEqual([]);
  });

  it("finds a letter after a Sie scene, without an address, and leaves a quoted message alone", () => {
    const erik = "Situation: Ihr Freund Erik hat Sie eingeladen und Sie bekommen folgende E-Mail:\n\nHallo!\nDu möchtest mich besuchen. Toll!\nViele Grüße\nErik\n\nAntworten Sie Erik.";
    const { prompt, letter } = splitLetter(erik);
    expect(letter).toEqual({ from: null, lines: ["Hallo!", "Du möchtest mich besuchen. Toll!", "Viele Grüße", "Erik"] });
    expect(prompt).toBe("Situation: Ihr Freund Erik hat Sie eingeladen und Sie bekommen folgende E-Mail:\n\nAntworten Sie Erik.");
    expect(texts(card(erik).headline)).toEqual(["Antworten Sie Erik."]);
    expect(splitLetter(TIM).letter).toBeNull();
  });

  it("heads a du-form SMS task with its task sentence and keeps the scene apart", () => {
    const c = card(MARIE);
    expect(texts(c.headline)).toEqual(["Antworte Marie mit einer SMS."]);
    expect(c.material).toEqual([{ kind: "situation", lines: ["Deine Mitschülerin Marie schickt dir eine SMS und lädt dich zu ihrer Gartenparty am Freitag um 19 Uhr ein."] }]);
    const sebastian = card("Du bist nicht sehr gut in Englisch und schreibst am kommenden Montag eine Klassenarbeit. Du schickst eine SMS an deinen Freund Sebastian.\n– Sag Sebastian, warum du ihm schreibst.\n– Frag, ob er dir helfen kann.\n\nSchreib 20–30 Wörter.");
    expect(texts(sebastian.headline)).toEqual(["Du schickst eine SMS an deinen Freund Sebastian."]);
    expect(sebastian.rules).toEqual(["Schreib 20–30 Wörter."]);
  });

  it("does not take an advert's slogan as the task (ÖSD B2, 'Genießen Sie.')", () => {
    const party =
      "Situation: Sie möchten eine große Party feiern und beauftragen einen Partyservice:\n\nGenießen Sie. Wir machen den Rest.\n\nErfahren Sie mehr auf unserer Website.\n\nIhre Notizen:\nunfreundliche Bedienung\nKeine Desserts\n\nDa Sie sich sehr geärgert haben, schreiben Sie nun ein E-Mail an den Partyservice. Gehen Sie in Ihrem E-Mail auf Ihre Notizen (siehe oben) ein und schreiben Sie mindestens 120 Wörter.";
    const c = card(party, "Schreiben Sie ein E-Mail an den Partyservice. Gehen Sie in Ihrem E-Mail auf Ihre Notizen ein und schreiben Sie mindestens 120 Wörter.");
    expect(texts(c.headline)[0]).toBe("Da Sie sich sehr geärgert haben, schreiben Sie nun ein E-Mail an den Partyservice.");
    expect(JSON.stringify(c.material)).toContain("Genießen Sie.");
    expect(JSON.stringify(c.material)).toContain("Erfahren Sie mehr");
    // The instruction repeats the prompt nearly word for word: no scene line.
    expect(c.scene).toEqual([]);
  });

  it("starts the task at the line that asks for the text when the first only says to read", () => {
    const c = card("Lesen Sie folgende Werbeanzeige:\n\nSie haben die Anzeige gelesen.\n\nSchreiben Sie einen Brief an den Verein.");
    expect(texts(c.headline)).toEqual(["Schreiben Sie einen Brief an den Verein."]);
    expect(c.material).toEqual([
      { kind: "situation", lines: ["Lesen Sie folgende Werbeanzeige:"] },
      { kind: "text", lines: ["Sie haben die Anzeige gelesen."] },
    ]);
  });

  it("drops an instruction sentence the prompt says with another ending, keeps one that adds a word", () => {
    const michael = "Situation: Sie bekommen von Ihrem Freund Michael folgendes E-Mail:\n\nSchreiben Sie ein E-Mail an Michael.";
    expect(card(michael, "Sie bekommen von Ihrem Freund Michael folgende E-Mail.").scene).toEqual([]);
    expect(card("Schreiben Sie ihm eine E-Mail.", "Sie schreiben eine formelle E-Mail.").scene).toEqual(["Sie schreiben eine formelle E-Mail."]);
  });
});

describe("writingTaskLayout keeps every word", () => {
  const words = (s: string) =>
    (s.match(/[\p{L}\d@.-]+/gu) ?? [])
      .map((w) => w.replace(/^[.-]+|[.-]+$/g, ""))
      .filter(Boolean)
      .sort();
  const strings = (v: unknown): string[] =>
    typeof v === "string"
      ? [v]
      : Array.isArray(v)
        ? v.flatMap(strings)
        : v && typeof v === "object"
          ? Object.entries(v).flatMap(([k, x]) => (k === "kind" || k === "ordered" || k === "fromPrompt" ? [] : strings(x)))
          : [];
  it.each([LIAM, MARIE, ZIMMER, KRANK, TIM, "Lesen Sie folgende Werbeanzeige:\n\nSie haben die Anzeige gelesen.\n\nSchreiben Sie einen Brief an den Verein."])("%s", (p) => {
    const l = writingTaskLayout(p)!;
    const shown = strings([l.topic, l.material, l.task, l.checklist?.fromPrompt ? l.checklist.items : [], l.after, l.letter]).join(" ");
    expect(words(shown)).toEqual(words(p));
  });
});
