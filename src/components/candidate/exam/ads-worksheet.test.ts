import { describe, expect, it } from "vitest";
import { clearSituation, noneWording, pickForSituation, slotMark } from "./ads-worksheet";

describe("pickForSituation", () => {
  const ids = ["s1", "s2", "s3", "s4"];

  it("answers the current situation and makes the next empty one current", () => {
    expect(pickForSituation({}, ids, "s1", "a")).toEqual({ matches: { s1: "a" }, next: "s2" });
  });

  it("skips situations that already hold an answer", () => {
    expect(pickForSituation({ s2: "b", s3: "c" }, ids, "s1", "a")).toEqual({ matches: { s2: "b", s3: "c", s1: "a" }, next: "s4" });
  });

  it("wraps round to an empty situation before the current one", () => {
    expect(pickForSituation({ s1: "a" }, ids.slice(0, 3), "s3", "c").next).toBe("s2");
  });

  it("stays put when every other situation is filled: nothing jumps", () => {
    expect(pickForSituation({ s1: "a", s2: "b", s4: "d" }, ids, "s3", "none").next).toBeNull();
  });

  it("does not walk through filled rows on repeated 'no ad fits' clicks", () => {
    // s1 gets 'none', s2 becomes current; a second click answers s2 and moves to s3, never back to s1.
    let state = pickForSituation({}, ["s1", "s2", "s3"], "s1", "none");
    expect(state.next).toBe("s2");
    state = pickForSituation(state.matches, ["s1", "s2", "s3"], "s2", "none");
    expect(state.next).toBe("s3");
    state = pickForSituation(state.matches, ["s1", "s2", "s3"], "s3", "none");
    expect(state.next).toBeNull();
  });

  it("changing a filled situation moves to the next EMPTY one", () => {
    expect(pickForSituation({ s1: "a", s2: "b" }, ids, "s1", "c")).toEqual({ matches: { s1: "c", s2: "b" }, next: "s3" });
  });

  it("takes back the situation's own choice and keeps it current", () => {
    expect(pickForSituation({ s1: "a", s2: "b" }, ids, "s1", "a")).toEqual({ matches: { s2: "b" }, next: null });
  });

  it("lets two situations hold the same advert (the answer shape is unchanged)", () => {
    expect(pickForSituation({ s1: "a" }, ids, "s2", "a").matches).toEqual({ s1: "a", s2: "a" });
  });

  it("does not change the answer it was given", () => {
    const held = { s1: "a" };
    pickForSituation(held, ids, "s2", "b");
    pickForSituation(held, ids, "s1", "a");
    expect(held).toEqual({ s1: "a" });
  });
});

describe("clearSituation", () => {
  it("removes one situation's choice only", () => {
    const held = { s1: "a", s2: "b" };
    expect(clearSituation(held, "s1")).toEqual({ s2: "b" });
    expect(held).toEqual({ s1: "a", s2: "b" });
  });
});

describe("slotMark", () => {
  it("shows ? while empty, – for no ad, the letter for an advert", () => {
    expect(slotMark(undefined, "r0", undefined)).toBe("?");
    expect(slotMark({ badge: "0" }, "r0", "r0")).toBe("–");
    expect(slotMark({ badge: "D" }, "r0", "rd")).toBe("D");
  });
});

describe("noneWording", () => {
  it("drops a placeholder badge the set prints before the words", () => {
    expect(noneWording("–: keine passende Anzeige")).toBe("keine passende Anzeige");
    expect(noneWording("X) keine Lösung")).toBe("keine Lösung");
    expect(noneWording("Keine Anzeige passt")).toBe("Keine Anzeige passt");
  });
});
