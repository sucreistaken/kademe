import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { closedState, pickForCard, MatchUiProvider, MatchUiScope, useMatchUi } from "./match-ui";

describe("closedState", () => {
  it("shuts the list of the row that asked, when it is the open one", () => {
    expect(closedState({ scope: 3, row: "l1" }, 3, "l1")).toEqual({ scope: 3, row: null });
  });

  it("leaves another row's list open: the old list closes after the click that opened the new one", () => {
    const open = { scope: 3, row: "l2" };
    expect(closedState(open, 3, "l1")).toBe(open);
  });

  it("leaves a list of another question alone", () => {
    const open = { scope: 3, row: "l1" };
    expect(closedState(open, 4, "l1")).toBe(open);
  });
});

function Probe() {
  const ui = useMatchUi();
  return createElement("span", null, `${ui.openRow ?? "none"}|${ui.inline}`);
}

describe("the shared open list", () => {
  it("starts closed, wherever it is provided or not", () => {
    expect(renderToStaticMarkup(createElement(Probe))).toBe("<span>none|false</span>");
    expect(renderToStaticMarkup(createElement(MatchUiScope, { scope: 1 }, createElement(Probe)))).toContain("none|false");
  });

  it("shows the row a script has opened, inline", () => {
    expect(renderToStaticMarkup(createElement(MatchUiProvider, { openRow: "g1", inline: true }, createElement(Probe)))).toBe("<span>g1|true</span>");
    expect(renderToStaticMarkup(createElement(MatchUiProvider, { openRow: null, inline: true }, createElement(Probe)))).toBe("<span>none|true</span>");
  });
});

describe("pickForCard", () => {
  const ids = ["l1", "l2", "l3"];

  it("sets the text and makes the next text without a heading current", () => {
    expect(pickForCard({}, ids, "l1", "a")).toEqual({ matches: { l1: "a" }, next: "l2" });
    expect(pickForCard({ l2: "b" }, ids, "l1", "a")).toEqual({ matches: { l2: "b", l1: "a" }, next: "l3" });
  });

  it("keeps the text itself current when every other text has a heading", () => {
    expect(pickForCard({ l2: "b", l3: "c" }, ids, "l1", "a").next).toBe("l1");
  });

  it("empties the text and moves nothing", () => {
    expect(pickForCard({ l1: "a", l2: "b" }, ids, "l1", null)).toEqual({ matches: { l2: "b" }, next: null });
  });

  it("does not change the answer it was given", () => {
    const held = { l1: "a" };
    pickForCard(held, ids, "l2", "b");
    expect(held).toEqual({ l1: "a" });
  });
});
