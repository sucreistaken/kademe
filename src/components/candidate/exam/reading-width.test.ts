import { describe, expect, it } from "vitest";
import { ADS_GRID_COLUMNS, READING_COLUMNS, READING_GUTTER, STATEMENTS_TWO_COLUMNS_MIN, TEXT_TWO_COLUMNS_MIN, textCardsClass } from "./reading-width";

describe("reading width", () => {
  it("keeps one text card at the pane's whole width and puts several in two columns from 1500px", () => {
    expect(textCardsClass(1)).toBe("");
    expect(textCardsClass(0)).toBe("");
    expect(textCardsClass(3)).toContain(`min-[${TEXT_TWO_COLUMNS_MIN}px]:grid-cols-[repeat(2,minmax(0,70ch))]`);
  });
  it("names its breakpoints in the classes", () => {
    expect(STATEMENTS_TWO_COLUMNS_MIN).toBe(1600);
    expect(READING_GUTTER).toBe("px-4 sm:px-6 min-[1600px]:px-8");
    expect(READING_COLUMNS).toContain("55fr");
    expect(ADS_GRID_COLUMNS).toContain("min-[1500px]:@min-[46rem]:grid-cols-4");
  });
});
