import { describe, expect, it } from "vitest";
import { isIntroduction, isKeywordLine, isTopicTitle, listColumns, speakingCard } from "./speaking-task";

const PICTURE =
  "Sehen Sie das Bild an. Beschreiben Sie das Bild in einfachen Sätzen. Diese Fragen helfen Ihnen:\n\n- Wo sind die Menschen?\n- Wer ist auf dem Bild?\n- Was machen die Personen?";

/** Every word of the prompt lands somewhere on the card (presentation only). */
function words(card: NonNullable<ReturnType<typeof speakingCard>>): string {
  const views = [...card.material, ...card.more, ...card.after].flatMap((v) =>
    v.kind === "points" ? v.items : v.lines.map((l) => (typeof l === "string" ? l : `${l.text} ${l.example ?? ""}`)),
  );
  return [...card.kicker, ...card.headline.map((l) => l.text), ...card.scene, ...views, card.lead ?? "", ...(card.list?.items ?? [])].join(" ");
}

describe("speakingCard", () => {
  it("sets a picture task's two sentences as the headline and its own lead-in over the questions", () => {
    const card = speakingCard(PICTURE, undefined, null)!;
    expect(card.headline.map((l) => l.text)).toEqual(["Sehen Sie das Bild an.", "Beschreiben Sie das Bild in einfachen Sätzen."]);
    expect(card.lead).toBe("Diese Fragen helfen Ihnen:");
    expect(card.list).toEqual({ ordered: false, items: ["Wo sind die Menschen?", "Wer ist auf dem Bild?", "Was machen die Personen?"], fromPrompt: true });
    expect(card.more).toEqual([]);
  });

  it("keeps an introduction's topics as the list, the task as the headline", () => {
    const card = speakingCard("Bitte stellen Sie sich vor.\n\n- Name\n- Wohnort (Stadt oder Region)\n- Familie\n- Beruf oder Tätigkeit\n- Hobbys", undefined, null)!;
    expect(card.headline).toEqual([{ text: "Bitte stellen Sie sich vor." }]);
    expect(card.lead).toBeNull();
    expect(card.list?.items).toHaveLength(5);
  });

  it("takes a lead-in that is the headline's second line over the list, keeping the first as the headline", () => {
    const card = speakingCard("Erzählen Sie uns bitte etwas über sich.\n\nSprechen Sie über diese Punkte:\n- Ihr Name\n- Ihre Hobbys", undefined, null)!;
    expect(card.headline).toEqual([{ text: "Erzählen Sie uns bitte etwas über sich." }]);
    expect(card.lead).toBe("Sprechen Sie über diese Punkte:");
  });

  it("keeps a lead-in that is the only task line as the headline", () => {
    const card = speakingCard("Sprechen Sie über das Bild:\n• Was sehen Sie?\n• Wo sind diese Personen?", undefined, null)!;
    expect(card.headline).toEqual([{ text: "Sprechen Sie über das Bild:" }]);
    expect(card.lead).toBeNull();
    expect(card.list?.items).toEqual(["Was sehen Sie?", "Wo sind diese Personen?"]);
  });

  it("reads topic words written as running text as the list, the question over them as the headline", () => {
    const prompt = "Kandidat 1: von sich erzählen\n\nWas machen Sie am Feierabend?\n\nKinder?\nAusruhen?\nFreunde?\nWann?";
    const card = speakingCard(prompt, undefined, null)!;
    expect(card.kicker).toEqual(["Kandidat 1: von sich erzählen"]);
    expect(card.headline).toEqual([{ text: "Was machen Sie am Feierabend?" }]);
    expect(card.list?.items).toEqual(["Kinder?", "Ausruhen?", "Freunde?", "Wann?"]);
    expect(card.more).toEqual([]);
  });

  it("puts a sentence over running topic words as their lead-in, and an examiner's questions after the list", () => {
    const helped = speakingCard("Bitte stellen Sie sich jetzt vor. Diese Wörter können Ihnen helfen.\n\nName?\nAlter?\nLand?\nWohnort?", undefined, null)!;
    expect(helped.headline).toEqual([{ text: "Bitte stellen Sie sich jetzt vor." }]);
    expect(helped.lead).toBe("Diese Wörter können Ihnen helfen.");
    expect(helped.list?.items).toEqual(["Name?", "Alter?", "Land?", "Wohnort?"]);

    const asked = speakingCard(
      "Wie sieht dein Tag aus, wenn du aus der Schule kommst?\n\nTelefonieren?\nTraining?\nInternet?\nFamilie?\n\nFragen von der Prüferin / vom Prüfer:\nWie viel Zeit hast du pro Tag für deine Hobbys?",
      undefined,
      null,
    )!;
    expect(asked.headline).toEqual([{ text: "Wie sieht dein Tag aus, wenn du aus der Schule kommst?" }]);
    expect(asked.list?.items).toEqual(["Telefonieren?", "Training?", "Internet?", "Familie?"]);
    expect(asked.after).toEqual([{ kind: "text", lines: ["Fragen von der Prüferin / vom Prüfer:", "Wie viel Zeit hast du pro Tag für deine Hobbys?"] }]);
  });

  it("lets the part's instruction say the task when the prompt is only a list of topics", () => {
    const card = speakingCard("Name?\nAlter?\nLand?\nWohnort?\nHobby?", undefined, "Stellen Sie sich vor.")!;
    expect(card.headline).toEqual([{ text: "Stellen Sie sich vor." }]);
    expect(card.scene).toEqual([]);
    expect(card.list?.items).toEqual(["Name?", "Alter?", "Land?", "Wohnort?", "Hobby?"]);
  });

  it("keeps the part's instruction as the scene when the prompt says the task itself", () => {
    const card = speakingCard(PICTURE, undefined, "Sie sind im Kurs.")!;
    expect(card.scene).toEqual(["Sie sind im Kurs."]);
    expect(card.headline[0].text).toBe("Sehen Sie das Bild an.");
  });

  it("shows the student points as the list when the prompt lists nothing", () => {
    const card = speakingCard("Erzählen Sie von Ihrem Wochenende.", ["Samstag", "Sonntag"], null)!;
    expect(card.list).toEqual({ ordered: false, items: ["Samstag", "Sonntag"], fromPrompt: false });
    expect(card.lead).toBeNull();
  });

  it("leaves slides, a prompt card and a table to the general task card", () => {
    expect(speakingCard("Folie 1:\nTHEMA\n- Stellen Sie Ihr Thema vor.\n\nFolie 2:\nTHEMA\n- Berichten Sie.", undefined, null)).toBeNull();
    expect(speakingCard('Thema: Arbeit. Auf Ihrer Karte steht: "Mittagspause?"', undefined, null)).toBeNull();
  });

  it("drops no word of the prompt", () => {
    const prompts = [
      PICTURE,
      "Kandidat 1: von sich erzählen\n\nWas machen Sie am Feierabend?\n\nKinder?\nAusruhen?\nFreunde?\nWann?",
      "Halten Sie bitte eine kurze Präsentation.\n\nThema: „Wohnen“\nSprechen Sie ungefähr zwei Minuten zu allen vier Punkten:\n- Eins?\n- Zwei?",
    ];
    for (const p of prompts) {
      const shown = words(speakingCard(p, undefined, null)!);
      for (const w of p.replace(/^[-•]\s*/gmu, "").split(/\s+/u).filter(Boolean)) expect(shown).toContain(w);
    }
  });
});

describe("a topic title over topic words (user 2026-12-14, 'is this understandable?')", () => {
  const KEYWORDS = "Name?\nAlter?\nLand?\nWohnort?\nSchule?\nSprachen?\nHobby?";

  it("makes 'Sich vorstellen' the small title and asks the screen to say 'talk about yourself'", () => {
    // The part's instruction names the topic, the prompt is only the words (the A1 card the user asked about).
    const fromPart = speakingCard(KEYWORDS, undefined, "Sich vorstellen")!;
    expect(fromPart.title).toBe("Sich vorstellen");
    expect(fromPart.headline).toEqual([]);
    expect(fromPart.say).toBe("introduce");
    expect(fromPart.list?.items).toEqual(["Name?", "Alter?", "Land?", "Wohnort?", "Schule?", "Sprachen?", "Hobby?"]);

    // The prompt names it itself, with a full stop.
    const inPrompt = speakingCard(`Sich vorstellen.\n\n${KEYWORDS}`, undefined, "Sich vorstellen.")!;
    expect(inPrompt.title).toBe("Sich vorstellen.");
    expect(inPrompt.headline).toEqual([]);
    expect(inPrompt.say).toBe("introduce");
  });

  it("asks for the generic line for any other topic", () => {
    const card = speakingCard("Mein Tag\n\nAufstehen?\nFrühstück?\nArbeit?\nAbend?", undefined, null)!;
    expect(card.title).toBe("Mein Tag");
    expect(card.say).toBe("topic");
    expect(speakingCard("Freizeit\n\nSport?\nMusik?\nFreunde?", undefined, null)!.say).toBe("topic");
  });

  it("says nothing extra when the German prompt has its own instruction", () => {
    const card = speakingCard(`Stellen Sie sich bitte kurz vor.\n\n${KEYWORDS}`, undefined, null)!;
    expect(card.headline).toEqual([{ text: "Stellen Sie sich bitte kurz vor." }]);
    expect(card.title).toBeNull();
    expect(card.say).toBeNull();
    // A picture task's questions are not topic words.
    expect(speakingCard(PICTURE, undefined, null)!.say).toBeNull();
  });

  it("splits a topic title off an instruction under it, and adds no line then", () => {
    const card = speakingCard(KEYWORDS, undefined, "Sich vorstellen.\nSagen Sie etwas über sich: Wie heißen Sie? Wie alt sind Sie? …")!;
    expect(card.title).toBe("Sich vorstellen.");
    expect(card.headline).toEqual([{ text: "Sagen Sie etwas über sich: Wie heißen Sie? Wie alt sind Sie? …" }]);
    expect(card.say).toBeNull();
  });

  it("keeps the prompt's 'Thema:' line as the title, and its plain task sentence as the headline", () => {
    const card = speakingCard(
      "Thema: UNICEF\n\nSie halten einen Kurzvortrag von ca. 5 Minuten zum Thema des Textes.",
      undefined,
      "Sie halten einen Kurzvortrag von ca. 5 Minuten zum Thema des Textes. Sie haben eine Vorbereitungszeit von 15 Minuten.",
    )!;
    expect(card.title).toBe("Thema: UNICEF");
    expect(card.headline).toEqual([{ text: "Sie halten einen Kurzvortrag von ca. 5 Minuten zum Thema des Textes." }]);
    expect(card.scene).toEqual(["Sie haben eine Vorbereitungszeit von 15 Minuten."]);
    expect(card.more).toEqual([]);
  });

  it("keeps a topic the instruction introduces under the instruction", () => {
    const card = speakingCard(
      "Ein Film, den Sie gesehen haben (Thema und Handlung, Schauspieler, Ihre Meinung usw.)",
      undefined,
      "Sie sollen kurz Ihrem Partner das folgende Thema präsentieren.",
    )!;
    expect(card.headline).toEqual([{ text: "Sie sollen kurz Ihrem Partner das folgende Thema präsentieren." }]);
    expect(card.more).toEqual([{ kind: "text", lines: ["Ein Film, den Sie gesehen haben (Thema und Handlung, Schauspieler, Ihre Meinung usw.)"] }]);
  });
});

describe("isTopicTitle", () => {
  it("takes a short phrase with no instruction in it", () => {
    for (const t of ["Sich vorstellen", "Sich vorstellen.", "Mein Tag", "Freizeit", "Über sich sprechen"]) expect(isTopicTitle(t), t).toBe(true);
  });
  it("refuses instructions, questions, lead-ins and long sentences", () => {
    for (const t of [
      "Stellen Sie sich bitte kurz vor.",
      "Stell dich vor.",
      "Was machen Sie am Feierabend?",
      "Sprechen Sie über das Bild:",
      "Kandidat 1: von sich erzählen",
      "Auf eine vorgegebene Situation sprachlich reagieren.",
      "Sich vorstellen. Sagen Sie etwas.",
    ])
      expect(isTopicTitle(t), t).toBe(false);
  });
});

describe("isIntroduction", () => {
  it("knows the words of a task about the student", () => {
    expect(isIntroduction("Sich vorstellen")).toBe(true);
    expect(isIntroduction("Über sich sprechen")).toBe(true);
    expect(isIntroduction("Erzähl über dich")).toBe(true);
    expect(isIntroduction("Mein Tag")).toBe(false);
  });
});

describe("isKeywordLine", () => {
  it("takes short questions and topic words, never a lead-in or a sentence", () => {
    expect(isKeywordLine("Name?")).toBe(true);
    expect(isKeywordLine("In der Stadt oder auf dem Land?")).toBe(true);
    expect(isKeywordLine("... mache gern ...")).toBe(true);
    expect(isKeywordLine("Hobby")).toBe(true);
    expect(isKeywordLine("Fragen von der Prüferin:")).toBe(false);
    expect(isKeywordLine("Sie sollen auf diese Fragen antworten.")).toBe(false);
  });
});

describe("listColumns", () => {
  it("uses two columns for three or more short items, one for sentences or a short list", () => {
    expect(listColumns(["Name", "Wohnort", "Familie", "Beruf", "Hobbys"])).toBe(2);
    expect(listColumns(["Wo sind die Menschen?", "Wer ist auf dem Bild?", "Was machen die Personen?"])).toBe(2);
    expect(listColumns(["Name", "Alter"])).toBe(1);
    expect(listColumns(["Name", "Welchen Sport machen Sie, oder wie bewegen Sie sich im Alltag?", "Wo?"])).toBe(1);
  });
});
