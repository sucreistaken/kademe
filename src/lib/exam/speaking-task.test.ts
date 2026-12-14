import { describe, expect, it } from "vitest";
import { isKeywordLine, listColumns, speakingCard } from "./speaking-task";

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
