import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ExamImage, ImageSrcContext } from "./ExamImage";

const image = { slot: "a", w: 400, h: 600, alt: "Anzeige mit Notizen" };

describe("ExamImage: the caller's fit wins (user 2026-12-15, a cut task picture)", () => {
  it("shows the whole picture when the caller asks for object-contain", () => {
    const html = renderToStaticMarkup(
      createElement(ImageSrcContext.Provider, { value: { token: "t", position: 0 } }, createElement(ExamImage, { sequence: 1, image, className: "max-h-[300px] object-contain" })),
    );
    expect(html).toContain("object-contain");
    expect(html).not.toContain("object-cover");
  });
});
