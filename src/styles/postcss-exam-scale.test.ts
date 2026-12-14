import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { EXAM_SCALE, EXAM_TOP_BAR_FALLBACK, passageSize } from "@/components/candidate/exam/exam-look";
import examScale from "./postcss-exam-scale.cjs";

const { scaledValue } = examScale as unknown as { scaledValue: (selector: string, prop: string, value: string) => string | null };

describe("the exam scale PostCSS plugin", () => {
  it("scales a utility's own arbitrary px or rem size", () => {
    expect(scaledValue(".text-\\[15px\\]", "font-size", "15px")).toBe("calc(15px * var(--exam-scale, 1))");
    expect(scaledValue(".h-\\[13\\.5px\\]", "height", "13.5px")).toBe("calc(13.5px * var(--exam-scale, 1))");
    expect(scaledValue(".max-w-\\[34rem\\]", "max-width", "34rem")).toBe("calc(34rem * var(--exam-scale, 1))");
    expect(scaledValue(".rounded-t-\\[20px\\]", "border-top-left-radius", "20px")).toBe("calc(20px * var(--exam-scale, 1))");
    expect(scaledValue(".rounded-es-\\[8px\\]", "border-end-start-radius", "8px")).toBe("calc(8px * var(--exam-scale, 1))");
    expect(scaledValue(".leading-\\[26px\\]", "--tw-leading", "26px")).toBe("calc(26px * var(--exam-scale, 1))");
    expect(scaledValue(".sm\\:px-\\[18px\\]", "padding-inline", "18px")).toBe("calc(18px * var(--exam-scale, 1))");
    expect(scaledValue(".\\!text-\\[15px\\]", "font-size", "15px !important")).toBe("calc(15px * var(--exam-scale, 1)) !important");
  });

  it("leaves border widths, shadows, window-relative and computed values, and named utilities alone", () => {
    expect(scaledValue(".border-\\[1\\.5px\\]", "border-width", "1.5px")).toBeNull();
    expect(scaledValue(".shadow-\\[0_1px_3px_\\#1d23291f\\]", "box-shadow", "0 1px 3px #1d23291f")).toBeNull();
    expect(scaledValue(".h-\\[calc\\(100dvh-57px\\)\\]", "height", "calc(100dvh - 57px)")).toBeNull();
    expect(scaledValue(".h-\\[50\\%\\]", "height", "50%")).toBeNull();
    expect(scaledValue(".h-12", "height", "calc(var(--spacing) * 12)")).toBeNull();
    // A media variant's own px is a window width, not the utility's value.
    expect(scaledValue(".\\[\\@media\\(max-height\\:760px\\)\\]\\:mt-3", "margin-top", "calc(var(--spacing) * 3)")).toBeNull();
  });
});

describe("the exam scale in code and CSS", () => {
  it("says the same number in exam-look.ts and globals.css", () => {
    const css = readFileSync(path.resolve(__dirname, "../app/globals.css"), "utf8");
    const m = css.match(/html:has\(\.exam-theme\)\s*\{[^}]*--exam-scale:\s*([0-9.]+);/);
    expect(Number(m?.[1])).toBe(EXAM_SCALE);
    expect(EXAM_SCALE).toBeGreaterThanOrEqual(0.85);
    expect(EXAM_SCALE).toBeLessThanOrEqual(0.88);
  });

  it("runs the plugin after Tailwind in the PostCSS config", () => {
    const config = readFileSync(path.resolve(__dirname, "../../postcss.config.mjs"), "utf8");
    expect(config.indexOf("@tailwindcss/postcss")).toBeLessThan(config.indexOf("./src/styles/postcss-exam-scale.cjs"));
  });

  it("derives the header fallback and the text size from the scale", () => {
    expect(EXAM_TOP_BAR_FALLBACK).toBe(49);
    expect(passageSize(19)).toBe("calc(19px * var(--exam-scale, 1))");
  });
});
