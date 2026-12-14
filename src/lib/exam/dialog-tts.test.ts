import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/storage", () => ({
  getStorage: () => ({
    openStream: async () => {
      throw new Error("not stored");
    },
    putObject: async () => undefined,
  }),
}));

import { DIALOG_VOICE_DEFAULT_FEMALE, DIALOG_VOICE_DEFAULT_MALE, dialogTtsConfig, liveVoiceId, synthesizeDialogLine, voiceGender } from "./dialog-tts";

/*
 * The live partner's voice (2026-12-15): German-native defaults per gender, the gender from the script's voice letter
 * as the Gemini clips have it (A Kore and D Leda female, B Charon and C Puck male), and a dialogue's own voice kept.
 */

const config = dialogTtsConfig({ ELEVENLABS_API_KEY: "sk_test" })!;

function fakeFetch() {
  const urls: string[] = [];
  const fetcher = (async (url: string | URL) => {
    urls.push(String(url));
    return new Response(new Uint8Array(4000), { status: 200, headers: { "Content-Type": "audio/mpeg" } });
  }) as typeof fetch;
  return { urls, fetcher };
}

describe("the live partner's voice", () => {
  it("defaults to one German library voice per gender, replaced by the env", () => {
    expect(config.female).toBe(DIALOG_VOICE_DEFAULT_FEMALE);
    expect(config.male).toBe(DIALOG_VOICE_DEFAULT_MALE);
    // Not the premade Matilda (American) and Daniel (British) any more.
    expect([config.female, config.male]).not.toContain("XrExE9yKIg1WjnnlVkGX");
    expect([config.female, config.male]).not.toContain("onwK4e9ZLuTAKqWW03F9");
    const env = dialogTtsConfig({ ELEVENLABS_API_KEY: "sk_test", ELEVENLABS_DIALOG_VOICE_FEMALE: "f1", ELEVENLABS_DIALOG_VOICE_MALE: " m1 " })!;
    expect([env.female, env.male]).toEqual(["f1", "m1"]);
  });

  it("takes the gender of the script's voice letter, as the Gemini clips have it", () => {
    expect((["A", "B", "C", "D"] as const).map(voiceGender)).toEqual(["female", "male", "male", "female"]);
    expect(liveVoiceId(config, "A")).toBe(DIALOG_VOICE_DEFAULT_FEMALE);
    expect(liveVoiceId(config, "D")).toBe(DIALOG_VOICE_DEFAULT_FEMALE);
    expect(liveVoiceId(config, "B")).toBe(DIALOG_VOICE_DEFAULT_MALE);
    expect(liveVoiceId(config, "C")).toBe(DIALOG_VOICE_DEFAULT_MALE);
  });

  it("speaks in the dialogue's own voice when given, else the configured voice of the gender", async () => {
    const { urls, fetcher } = fakeFetch();
    const a = await synthesizeDialogLine({ text: "Hallo, wann hast du Zeit?", voice: "C", speed: 0.9 }, config, fetcher);
    expect(a.voiceId).toBe(DIALOG_VOICE_DEFAULT_MALE);
    const b = await synthesizeDialogLine({ text: "Hallo, wann hast du Zeit?", voice: "C", speed: 0.9, voiceId: "begun-with" }, config, fetcher);
    expect(b.voiceId).toBe("begun-with");
    expect(urls.map((u) => u.split("/text-to-speech/")[1].split("?")[0])).toEqual([DIALOG_VOICE_DEFAULT_MALE, "begun-with"]);
    // The stored line is keyed by its voice too: the same text in two voices is two files.
    expect(a.key).not.toBe(b.key);
  });
});
