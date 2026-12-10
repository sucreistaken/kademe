import { describe, expect, it } from "vitest";
import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ManagerIntl } from "@/components/manager/Intl";
import { TextStimulus } from "./text-stimulus";
import type { StimulusView } from "./set-model";

// No mock of the candidate dictionary: PassageBody runs under the panel's own provider, as on the set page.
const BODY = ["Intro line.", "", "Text 1", "First card.", "", "Text 3", "Third card.", "", "### Umfrage", "A survey.", "", "Beispiel", "Done."].join("\n");

const pic = (n: number, card?: string) => ({ url: `https://signed.test/${n}.png`, alt: `alt${n}`, w: 100, h: 50, ...(card ? { card } : {}) });

function render(pictures: StimulusView["pictures"], body = BODY) {
  const s: StimulusView = { id: "s1", title: "Lesen", kind: "TEXT", body, audioUrl: null, noAudio: false, pictures };
  return renderToStaticMarkup(createElement(ManagerIntl, { locale: "en", timeZone: "Europe/Berlin" } as unknown as ComponentProps<typeof ManagerIntl>, createElement(TextStimulus, { s })));
}

describe("TextStimulus (panel)", () => {
  it("renders under the manager provider without a missing-messages error", () => {
    expect(() => render([])).not.toThrow();
  });

  it("draws cards, the example card and no raw ### marker", () => {
    const html = render([]);
    expect(html).toContain('data-role="passage-card"');
    expect(html).toContain('data-role="passage-example"');
    expect(html).toContain("Umfrage");
    expect(html).not.toContain("###");
  });

  it("puts a picture with a card inside that card, with its signed URL", () => {
    const html = render([pic(1, "Text 3")]);
    const cards = html.split('data-role="passage-card"');
    const textThree = cards.findIndex((c) => c.includes("Third card."));
    expect(cards[textThree]).toContain("https://signed.test/1.png");
    expect(cards.filter((c) => c.includes("signed.test/1.png"))).toHaveLength(1);
  });

  it("keeps a picture without a card, or with an unknown card, above the text", () => {
    const html = render([pic(2), pic(3, "Text 9")]);
    const firstCard = html.indexOf('data-role="passage-card"');
    expect(html.indexOf("signed.test/2.png")).toBeLessThan(firstCard);
    expect(html.indexOf("signed.test/3.png")).toBeLessThan(firstCard);
  });

  it("draws a picture of the Beispiel card inside it", () => {
    const html = render([pic(4, "Beispiel")]);
    const example = html.slice(html.indexOf('data-role="passage-example"'));
    expect(example).toContain("signed.test/4.png");
  });
});
