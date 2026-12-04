import { describe, expect, it } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import { audioHash } from "@/lib/tts";
import { teilClipNeedsAudio, teilTtsDecision } from "./teil-audio";

const dialect = new PgDialect();

describe("the Teil clips the TTS run selects", () => {
  it("are listening clips without audio in a live (APPROVED) set", () => {
    const q = dialect.sqlToQuery(teilClipNeedsAudio("org-1"));
    expect(q.sql).toContain('"stimuli"."audio_key" is null');
    expect(q.sql).toContain('"stimuli"."section" = $');
    expect(q.sql).toContain('"teil_sets"."status" = $');
    expect(q.sql).toContain('"stimuli"."org_id" = $');
    expect(q.params).toEqual(expect.arrayContaining(["LISTENING", "APPROVED", "org-1"]));
  });

  it("never selects through the bank pool: imported sets are outside it by design", () => {
    const q = dialect.sqlToQuery(teilClipNeedsAudio("org-1")).sql;
    expect(q).not.toContain("'SCHOOL'");
    expect(q).not.toContain('"course_form"');
  });
});

describe("whether a Teil clip can be voiced", () => {
  const speakers = [
    { label: "Anna", voice: "A" as const },
    { label: "Ben", voice: "B" as const },
  ];

  it("voices a clip with a transcript and declared speakers, keyed by the script and voices", () => {
    const body = "Anna: Hallo Ben.\nBen: Hallo Anna.";
    expect(teilTtsDecision({ body, speakers })).toEqual({ kind: "TTS", sourceHash: audioHash(body, speakers) });
  });

  it("names the reason when there is nothing to voice", () => {
    expect(teilTtsDecision({ body: "  ", speakers })).toEqual({ kind: "NONE", reason: "no transcript" });
    expect(teilTtsDecision({ body: "Anna: Hallo.", speakers: null })).toEqual({ kind: "NONE", reason: "no speakers declared" });
    expect(teilTtsDecision({ body: "Anna: Hallo.", speakers: [] })).toEqual({ kind: "NONE", reason: "no speakers declared" });
  });
});
