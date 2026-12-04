import { describe, expect, it } from "vitest";
import type { TeilPlacementRoute } from "@/lib/exam/teil/placement";
import { placementEmptyPartsText, placementOffersOld, placementRouteShown, placementRouteWithChoice } from "./placement-plan";

const TEIL: TeilPlacementRoute = { engine: "TEIL" };
const OFF: TeilPlacementRoute = { engine: "OLD", reason: "SWITCH_OFF", emptyParts: [] };
const STOCK: TeilPlacementRoute = { engine: "OLD", reason: "STOCK", emptyParts: [{ level: "B2", part: "L2" }] };

describe("placementRouteWithChoice", () => {
  it("turns a possible Teil placement into the teacher's previous test, and leaves every other route alone", () => {
    expect(placementRouteWithChoice(TEIL, false)).toEqual(TEIL);
    expect(placementRouteWithChoice(TEIL, true)).toEqual({ engine: "OLD", reason: "TEACHER_CHOICE", emptyParts: [] });
    expect(placementRouteWithChoice(STOCK, true)).toEqual(STOCK);
    expect(placementRouteWithChoice(OFF, true)).toEqual(OFF);
  });
});

describe("what the wizard shows", () => {
  it("nothing while the switch is off; the route otherwise; the previous test only while Teil is possible", () => {
    expect(placementRouteShown(OFF)).toBe(false);
    expect(placementRouteShown(STOCK)).toBe(true);
    expect(placementRouteShown(TEIL)).toBe(true);
    expect(placementRouteShown(placementRouteWithChoice(TEIL, true))).toBe(true);
    expect([TEIL, STOCK, OFF, placementRouteWithChoice(TEIL, true)].map(placementOffersOld)).toEqual([true, false, false, false]);
  });

  it("names the empty parts by level and German part name, three at most, the rest counted", () => {
    expect(placementEmptyPartsText([])).toBe("");
    expect(placementEmptyPartsText([{ level: "B2", part: "L2" }, { level: "A2", part: "H2" }])).toBe("B2 Lesen 2, A2 Hören 2");
    expect(
      placementEmptyPartsText([
        { level: "A1", part: "SB2" },
        { level: "B1", part: "SB2" },
        { level: "C1", part: "W1" },
        { level: "A1", part: "S1" },
        { level: "A1", part: "S2" },
      ]),
    ).toBe("A1 Sprachbausteine 2, B1 Sprachbausteine 2, C1 Schreiben 1 +2");
  });
});
