import { describe, expect, it } from "vitest";
import { asksSelfName, readSelfName, shownStudentName } from "./student-name";

describe("readSelfName: what a nameless link's student types on the first page", () => {
  it("needs a usable name: two characters at least, no angle brackets or @, spaces collapsed", () => {
    expect(readSelfName({ fullName: "  Ayşe   Yılmaz ", email: "" }, "tr")).toEqual({ ok: true, fullName: "Ayşe Yılmaz", email: null });
    for (const fullName of ["", " ", "A", "<b>Ay</b>", "ayse@ornek.com", "x".repeat(121), 42, null, undefined]) {
      expect(readSelfName({ fullName, email: "" }, "tr")).toEqual({ ok: false, code: "STUDENT_NAME_REQUIRED" });
    }
  });

  it("gives a lower-case name its capitals by the screen's language", () => {
    expect(readSelfName({ fullName: "ilker şahin" }, "tr")).toMatchObject({ ok: true, fullName: "İlker Şahin" });
    expect(readSelfName({ fullName: "ilker weber" }, "de")).toMatchObject({ ok: true, fullName: "Ilker Weber" });
    expect(readSelfName({ fullName: "van der Berg" }, "en")).toMatchObject({ ok: true, fullName: "van der Berg" });
  });

  it("takes the e-mail when one is typed, and refuses one that is not an address", () => {
    expect(readSelfName({ fullName: "Can Demir", email: " can@ornek.com " }, "tr")).toEqual({ ok: true, fullName: "Can Demir", email: "can@ornek.com" });
    expect(readSelfName({ fullName: "Can Demir", email: 7 }, "tr")).toEqual({ ok: true, fullName: "Can Demir", email: null });
    for (const email of ["can", "can@ornek", "can @ornek.com", "<can@ornek.com>"]) {
      expect(readSelfName({ fullName: "Can Demir", email }, "tr")).toEqual({ ok: false, code: "STUDENT_EMAIL_INVALID" });
    }
  });

  it("asks for the name first when both are wrong", () => {
    expect(readSelfName({ fullName: "", email: "nope" }, "tr")).toEqual({ ok: false, code: "STUDENT_NAME_REQUIRED" });
  });
});

describe("asksSelfName", () => {
  const ctx = (solution: string, fullName: string | null) => ({ assessment: { solution }, candidate: { fullName } });

  it("asks on a language exam invitation without a name, never on a named one or another solution's", () => {
    expect(asksSelfName(ctx("LANGUAGE_EXAM", null))).toBe(true);
    expect(asksSelfName(ctx("LANGUAGE_EXAM", "  "))).toBe(true);
    expect(asksSelfName(ctx("LANGUAGE_EXAM", "Ayşe Yılmaz"))).toBe(false);
    expect(asksSelfName(ctx("HIRING", null))).toBe(false);
  });
});

describe("shownStudentName", () => {
  it("is the student's name, or the nameless link's label until there is one", () => {
    expect(shownStudentName("Ayşe Yılmaz", "İsimsiz (link)")).toBe("Ayşe Yılmaz");
    expect(shownStudentName(null, "İsimsiz (link)")).toBe("İsimsiz (link)");
    expect(shownStudentName(" ", "İsimsiz (link)")).toBe("İsimsiz (link)");
    expect(shownStudentName(undefined, "İsimsiz (link)")).toBe("İsimsiz (link)");
  });
});
