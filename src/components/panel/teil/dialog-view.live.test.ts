import { describe, expect, it } from "vitest";
import { managerT } from "@/i18n/manager";
import { dialogExchange } from "@/lib/exam/teil/dialog";
import { pilotSnapshot } from "@/lib/exam/teil/live-dialog.fixture";
import type { DialogKey, DialogPartnerTurn, ItemAnswer } from "@/lib/exam/types";
import { dialogTurnNote, dialogTurnsView } from "./dialog-view";

/* A live dialogue for the teacher and the grader (spec 2026-12-11 section 7): one entry per move, as it was said. */

const snap = pilotSnapshot("a2/s3-dialog-abschiedsgeschenk-kollegin.set.json");
const key = snap.key as DialogKey;
const p = (step: number, extra: Partial<DialogPartnerTurn>): DialogPartnerTurn => ({ line: "DEFAULT", reason: "NO_ALT", from: null, ms: 0, at: "", serves: 1, step, ...extra });
const answer: ItemAnswer = {
  dialogLive: { on: true, at: "" },
  turns: [
    { partner: p(0, { say: key.turns[0].line.say, source: "SCRIPT", fallback: "FIRST_LINE", goalMet: "no" }), closedEmpty: true },
    { partner: p(0, { say: "Was schenken wir Sandra? Ein Buch oder Tee?", source: "LIVE", move: "REPROMPT", goalMet: "yes" }), text: "Ein Buch." },
    { partner: p(1, { say: "Okay. Wie viel möchtest du ausgeben?", source: "SCRIPT", fallback: "TIMEOUT", textShown: true }), text: "Zehn Euro." },
  ],
};

describe("a live dialogue for the teacher and the grader", () => {
  it("lists every move with the line as spoken, the step asked again and the goal marker", () => {
    const view = dialogTurnsView({ snapshot: snap, answer, mediaUrls: {}, transcripts: [] });
    expect(view?.map((v) => v.say)).toEqual([key.turns[0].line.say, "Was schenken wir Sandra? Ein Buch oder Tee?", "Okay. Wie viel möchtest du ausgeben?"]);
    expect(view?.map((v) => v.live?.extra)).toEqual([false, true, false]);
    const t = managerT("en");
    expect(dialogTurnNote(view![0], t)).toBe("AI marker: step goal not reached.");
    expect(dialogTurnNote(view![1], t)).toBe("The partner asked this step again. AI marker: step goal reached.");
    expect(dialogTurnNote(view![2], t)).toBe("Scripted line played (the live line was not usable). The candidate opened the text of this line.");
  });

  it("gives the grader one exchange entry per move", () => {
    const { turns, complete } = dialogExchange(key, answer, () => null);
    expect(complete).toBe(true);
    expect(turns.map((x) => [x.partner, x.answer, x.empty])).toEqual([
      [key.turns[0].line.say, "", true],
      ["Was schenken wir Sandra? Ein Buch oder Tee?", "Ein Buch.", false],
      ["Okay. Wie viel möchtest du ausgeben?", "Zehn Euro.", false],
    ]);
  });
});
