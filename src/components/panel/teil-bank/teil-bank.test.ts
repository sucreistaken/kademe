import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { describe, expect, it, vi } from "vitest";

// The set page imports the review actions, which import the database: nothing below touches it.
vi.mock("@/db", () => ({ db: {} }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("next/navigation", () => ({ redirect: () => undefined }));
vi.mock("@/server/session", () => ({ requireUser: async () => ({ id: "u1", orgId: "o1", role: "MANAGER" }) }));

import { managerT } from "@/i18n/manager";
import { teilCoverage, type TeilCoverageInput } from "@/lib/exam/teil/coverage";
import { BUILT_FORMATS, FORMAT_EXAMPLES, type ExampleItem } from "@/lib/exam/teil/set-file.examples";
import { teilPart } from "@/lib/exam/teil/template";
import type { ItemSnapshot } from "@/lib/exam/types";
import type { TeilReviewRow, TeilSetPreview } from "@/server/teil-review";
import { TeilCoverageCard } from "./coverage-card";
import { coverageCells, coverageGaps, coverageStrip, reviewRowView, teilBankFilter, teilBankHref } from "./model";
import { TeilSetList } from "./set-list";
import { TeilSetView } from "./set-page";
import { teilSetPageView } from "./set-model";
import { BankViewSwitch } from "./switch";

const t = managerT("tr");
const text = (markup: string) => markup.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

const input = (over: Partial<TeilCoverageInput>): TeilCoverageInput => ({
  key: "k",
  version: 1,
  level: "B1",
  part: "L1",
  format: "MATCH",
  source: "OFFICIAL",
  status: "APPROVED",
  servability: "SERVABLE",
  verdict: null,
  sittings: 1,
  ...over,
});

const coverage = teilCoverage([
  input({ key: "o1" }),
  input({ key: "o2" }),
  input({ key: "a1", source: "AI", sittings: 0 }),
  input({ key: "a2", source: "AI", status: "RETIRED", servability: "NOT_APPROVED", verdict: "RETIRED" }),
  input({ key: "h1", part: "H1", format: "TF", servability: "NO_AUDIO" }),
  input({ key: "b1l3", part: "L3", format: "TF" }),
  input({ key: "b1sb2", part: "SB2", format: "WORDBANK", source: "AI" }),
]);

describe("coverageCells", () => {
  const rows = coverageCells(coverage, "tr", { level: "B1", part: "SB2" });

  it("has one row per part id, in module order, one cell per level", () => {
    expect(rows.map((r) => r[0].part)).toEqual(["L1", "L2", "L3", "SB1", "SB2", "H1", "H2", "H3", "W1", "W2", "W3", "S1", "S2", "S3", "S4", "S5"]);
    expect(rows[0].map((c) => c.level)).toEqual(["A1", "A2", "B1", "B2", "C1"]);
    expect(rows[0][0].label).toBe("Lesen 1");
  });

  it("marks a part the level does not have, a dialogue part and an empty part apart", () => {
    const at = (part: string, level: string) => rows.find((r) => r[0].part === part)!.find((c) => c.level === level)!;
    expect(at("W3", "A1").kind).toBe("NONE");
    expect(at("S3", "B1").kind).toBe("DEFERRED");
    expect(at("L1", "A1")).toMatchObject({ kind: "PART", count: 0, empty: true });
  });

  it("counts servable sets with their sources, the unserved and the target", () => {
    const b1 = (part: string) => rows.find((r) => r[0].part === part)!.find((c) => c.level === "B1")!;
    expect(b1("L1")).toMatchObject({ kind: "PART", count: 3, empty: false, belowTarget: false, sources: "R 2 · AI 1", extra: 0, href: "/exam/bank/teil?level=B1&part=L1&review=ALL", selected: false });
    expect(b1("H1")).toMatchObject({ kind: "PART", count: 0, empty: true, extra: 1 });
    // B1 L3 is TF + MC3: only TF has a set, so the part counts 0.
    expect(b1("L3")).toMatchObject({ kind: "PART", count: 0, empty: true });
    expect(b1("SB2")).toMatchObject({ kind: "PART", count: 1, belowTarget: true, sources: "AI 1", selected: true });
  });

  it("renders the counts, the sources, the empty chip and the legend", () => {
    const html = text(renderToStaticMarkup(createElement(TeilCoverageCard, { rows, t })));
    expect(html).toContain("R 2 · AI 1");
    expect(html).toContain("boş");
    expect(html).toContain("1 /3");
    expect(html).toContain("sunulmuyor: diyalog kısmı");
    expect(html).not.toContain("\u2014");
  });
});

describe("coverage gaps", () => {
  const rows = coverageCells(coverage, "tr");

  it("marks the parts below the target, names their sources in full words and lists them level by level", () => {
    const b1 = (part: string) => rows.find((r) => r[0].part === part)!.find((c) => c.level === "B1")!;
    expect(b1("L1")).toMatchObject({ gap: false, sourcesTitle: "Resmi 2, AI 1" });
    expect(b1("SB2")).toMatchObject({ gap: true, sourcesTitle: "AI 1" });
    expect(b1("H1")).toMatchObject({ gap: true, sourcesTitle: "1 sunulmuyor" });
    expect(coverageCells(coverage, "en")[0].find((c) => c.level === "B1")).toMatchObject({ sourcesTitle: "Official 2, AI 1" });
    const gaps = coverageGaps(rows);
    expect(gaps.every((c) => c.gap)).toBe(true);
    expect(gaps.some((c) => c.level === "B1" && c.part === "L1")).toBe(false);
    expect(gaps[0]).toMatchObject({ level: "A1", part: "L1" });
    expect(gaps.map((c) => c.level)).toEqual([...gaps.map((c) => c.level)].sort());
  });
});

describe("TeilCoverageCard", () => {
  const card = (selected?: { level: string; part: string }) => renderToStaticMarkup(createElement(TeilCoverageCard, { rows: coverageCells(coverage, "tr", selected), t }));

  it("opens on the parts below the target, level by level, and keeps the whole table behind Tüm kapsam", () => {
    const [short, table] = card().split("<details");
    const gaps = coverageGaps(coverageCells(coverage, "tr"));
    expect(text(short)).toContain(`Hedefin (3 set) altındaki kısımlar: ${gaps.length}`);
    expect(short).toMatch(/<ul aria-label="B1"[^>]*>.*Sprachbausteine 2.*?<\/ul>/);
    expect(text(short)).toContain("Sprachbausteine 2 · 1 /3");
    expect(short).not.toContain('aria-label="B1 Lesen 1: 3 set"');
    // Collapsed by default, the full table inside.
    expect(table).toMatch(/^ class="[^"]*">/);
    expect(text(table)).toContain("Tüm kapsam");
    expect(table).toContain("<table");
    expect(table).toContain('aria-label="B1 Lesen 1: 3 set"');
  });

  it("opens the table while a cell is chosen", () => {
    expect(card({ level: "B1", part: "SB2" })).toContain('<details open=""');
  });

  it("gives a part below the target the yellow-soft fill and a full part none", () => {
    const out = card();
    const links = (label: string) => out.match(new RegExp(`<a[^>]*aria-label="${label}"[^>]*>`, "g")) ?? [];
    expect(links("B1 Sprachbausteine 2: 1 set")).toHaveLength(2);
    for (const a of links("B1 Sprachbausteine 2: 1 set")) expect(a).toContain("bg-yellow-soft");
    for (const a of links("A1 Lesen 1: 0 set")) expect(a).toContain("bg-yellow-soft");
    expect(links("B1 Lesen 1: 3 set")).toHaveLength(1);
    expect(links("B1 Lesen 1: 3 set")[0]).not.toContain("bg-yellow-soft");
  });

  it("reads yok for a part the level lacks, sunulmuyor for a dialogue part, and titles the source line in full words", () => {
    const table = card().split("<details")[1];
    expect(table).toMatch(/<td[^>]*>yok<\/td>/);
    expect(table).toMatch(/<td[^>]*>sunulmuyor<\/td>/);
    expect(table).not.toMatch(/<td[^>]*>-<\/td>/);
    expect(table).toContain('title="Resmi 2, AI 1"');
    expect(table).toContain('title="1 sunulmuyor"');
    expect(text(table)).toContain("yok: bu seviyede böyle bir kısım yok");
    const en = renderToStaticMarkup(createElement(TeilCoverageCard, { rows: coverageCells(coverage, "en"), t: managerT("en") }));
    expect(en).toMatch(/<td[^>]*>n\/a<\/td>/);
    expect(en).toMatch(/<td[^>]*>not served<\/td>/);
    expect(text(en)).toContain("Full coverage");
  });

  it("says so when every part reaches the target", () => {
    const full = coverageCells(coverage, "tr").map((r) => r.filter((c) => c.kind !== "PART" || !c.gap));
    expect(text(renderToStaticMarkup(createElement(TeilCoverageCard, { rows: full.filter((r) => r.length), t })))).toContain("Her kısımda en az 3 set var.");
  });
});

describe("coverageStrip", () => {
  it("says in one line what a part holds", () => {
    const b1l1 = coverage.find((r) => r.level === "B1" && r.part === "L1")!;
    expect(coverageStrip(b1l1, "tr")).toBe("B1 Lesen 1: 3 sunulabilir set (resmi 2, AI 1); hiç sunulmamış 1; öğretmenin çıkardığı 1; gözden geçirilecek 1");
    const b1h1 = coverage.find((r) => r.level === "B1" && r.part === "H1")!;
    expect(coverageStrip(b1h1, "tr")).toBe("B1 Hören 1: 0 sunulabilir set; bankada ama sunulmayan 1 (ses yok 1)");
    const b1l3 = coverage.find((r) => r.level === "B1" && r.part === "L3")!;
    expect(coverageStrip(b1l3, "en")).toBe("B1 Lesen 3: 0 servable sets; per component TF 1, MC3 0");
  });
});

const usage = { sittings: 0, lastServedAt: null, objective: { share: null, units: 0 }, productive: null };
const reviewRow = (over: Partial<TeilReviewRow> = {}): TeilReviewRow => ({
  id: "6f1d3b8e-8f43-4a8c-9f0e-0a9a7c1e2b3d",
  key: "ai/b1-sb2/sommer",
  version: 1,
  level: "B1",
  part: "SB2",
  format: "WORDBANK",
  source: "AI",
  provider: null,
  title: "Sprachbausteine 2: Im Sommer",
  status: "APPROVED",
  servability: "SERVABLE",
  verdict: null,
  note: null,
  reviewedAt: null,
  reviewer: null,
  createdAt: new Date("2026-12-04T09:00:00Z"),
  usage,
  ...over,
});

describe("reviewRowView", () => {
  it("names an open AI set to review, served 0 times, no score yet", () => {
    expect(reviewRowView(reviewRow(), "tr")).toMatchObject({ part: "Sprachbausteine 2", format: "kelime havuzu", source: "AI", served: "0 kez", score: "-", state: { text: "gözden geçirilecek", tone: "warn" }, unserved: null });
  });

  it("names who marked it fine and when, the score and why a set is not served", () => {
    const fine = reviewRowView(reviewRow({ verdict: "FINE", reviewer: "Halil", reviewedAt: new Date("2026-12-04T09:00:00Z"), usage: { ...usage, sittings: 3, objective: { share: 0.6667, units: 18 } } }), "tr");
    expect(fine.state).toEqual({ text: "iyi, Halil 4 Ara", tone: "done" });
    expect(fine).toMatchObject({ served: "3 kez", score: "%67" });
    expect(reviewRowView(reviewRow({ source: "OFFICIAL", provider: "telc", servability: "NO_AUDIO" }), "tr")).toMatchObject({ source: "resmi · telc", state: null, unserved: "ses yok" });
    expect(reviewRowView(reviewRow({ status: "RETIRED", verdict: "RETIRED", servability: "NOT_APPROVED" }), "tr")).toMatchObject({ state: { text: "çıkarıldı" }, unserved: null });
  });

  it("renders the rows and an empty state that points at the next step", () => {
    const html = text(renderToStaticMarkup(createElement(TeilSetList, { rows: [reviewRowView(reviewRow(), "tr")], t, emptyText: "x", emptyHint: "y" })));
    expect(html).toContain("Sprachbausteine 2: Im Sommer");
    expect(html).toContain("gözden geçirilecek");
    const empty = text(renderToStaticMarkup(createElement(TeilSetList, { rows: [], t, emptyText: t("teilBank.emptyOpen"), emptyHint: t("teilBank.emptyOpenHint") })));
    expect(empty).toContain("Gözden geçirilecek AI seti yok.");
    expect(empty).toContain("kapsam boş kısımları");
  });
});

describe("the list's filter", () => {
  it("opens on the AI sets to review", () => {
    expect(teilBankFilter({})).toEqual({ level: undefined, part: undefined, source: "AI", review: "OPEN" });
    expect(teilBankHref({ source: "AI", review: "OPEN" })).toBe("/exam/bank/teil");
  });

  it("reads level, part, source and review from the address and ignores anything else", () => {
    expect(teilBankFilter({ level: "B1", part: "SB2", review: "ALL" })).toEqual({ level: "B1", part: "SB2", source: undefined, review: "ALL" });
    expect(teilBankFilter({ level: "C2", part: "X1", source: "NOPE", review: "MAYBE" })).toEqual({ level: undefined, part: undefined, source: undefined, review: "OPEN" });
    expect(teilBankHref({ level: "B1", part: "SB2", review: "ALL" })).toBe("/exam/bank/teil?level=B1&part=SB2&review=ALL");
    expect(teilBankHref({ review: "OPEN" })).toBe("/exam/bank/teil?review=OPEN");
  });
});

describe("the bank's switch", () => {
  it("names the open review count on the Teil side", () => {
    const html = text(renderToStaticMarkup(createElement(BankViewSwitch, { active: "items", openCount: 12, t })));
    expect(html).toContain("Sorular");
    expect(html).toContain("Teil setleri · 12 gözden geçirilecek");
  });
});

// ------------------------------------------------------------------- the set page

const snap = (f: (typeof BUILT_FORMATS)[number], id: string, over: Partial<ItemSnapshot> = {}): ItemSnapshot => {
  const item: ExampleItem = FORMAT_EXAMPLES[f];
  return {
    id,
    section: "GRAMMAR",
    level: "B1",
    difficulty: 0,
    type: item.type,
    skillTag: item.skillTag,
    stimulusId: null,
    orderInStimulus: 0,
    prompt: item.prompt,
    content: item.content,
    key: item.key,
    rubric: null,
    points: 1,
    stimulus: null,
    ...over,
  } as ItemSnapshot;
};

const preview = (over: Omit<Partial<TeilSetPreview>, "row"> & { row?: Partial<TeilReviewRow> } = {}): TeilSetPreview => {
  const row = reviewRow(over.row);
  return {
    part: teilPart(row.level, row.part)!,
    instruction: "Lesen Sie den Text.",
    licenseNote: "",
    sourceRef: null,
    blind: { agreed: true, solver: "zweiter Löser" },
    edited: null,
    versions: [{ id: row.id, version: row.version, status: row.status, verdict: row.verdict, editedAt: null, contentHash: "h1" }],
    snapshots: [snap("WORDBANK", "i1")],
    media: {},
    ...over,
    row,
  };
};

const page = (p: TeilSetPreview, canApprove = true) => renderToStaticMarkup(createElement(TeilSetView, { view: teilSetPageView(p, "tr", { canApprove }), t, notice: null }));

describe("the set page", () => {
  it("shows an AI word-bank set with every key word in its gap and the pool, and offers İyi and Düzenle", () => {
    const html = page(preview());
    const words = text(html);
    expect(words).toContain("Sprachbausteine 2: Im Sommer");
    expect(words).toMatch(/1 schwimmen/);
    expect(words).toMatch(/2 Eis/);
    expect(words).toContain("Kelime havuzu: Eis · gelb · morgen · schwimmen · Tisch");
    expect(html).toMatch(/<button type="submit"[^>]*>İyi<\/button>/);
    expect(html).not.toMatch(/<button[^>]*\sdisabled=""[^>]*>İyi/);
    expect(words).toContain("Çıkar");
    // The set editor opens on the newest version (spec 2026-12-10-teil-set-editor).
    expect(html).toMatch(/<a [^>]*href="\/exam\/bank\/teil\/6f1d3b8e-8f43-4a8c-9f0e-0a9a7c1e2b3d\/edit"[^>]*>Düzenle<\/a>/);
  });

  it("shows an MC cloze set with the key option of every gap marked", () => {
    const words = text(page(preview({ row: { part: "SB1", format: "CLOZE_MC3" }, snapshots: [snap("CLOZE_MC3", "i1")] })));
    expect(words).toMatch(/1 war/);
    expect(words).toMatch(/2 sehr/);
    expect(words).toContain("war (anahtar)");
  });

  it("shows an unserved official four-option (MC4) set with all four options, the key marked, and why it is not served", () => {
    const mc4 = preview({
      row: { source: "OFFICIAL", provider: "invented", level: "B2", part: "L3", format: "MC4", servability: "FORMAT_NOT_IN_PART" },
      snapshots: [snap("MC4", "i1", { section: "READING", level: "B2" })],
    });
    const words = text(page(mc4));
    const ex = FORMAT_EXAMPLES.MC4 as { content: { options: Array<{ id: string; text: string }> }; key: { correct: string[] } };
    for (const o of ex.content.options) expect(words).toContain(o.text);
    const key = ex.content.options.find((o) => o.id === ex.key.correct[0])!;
    expect(words).toContain(`${key.text} ✓ anahtar`);
    expect(words).toMatch(/A [\s\S]* B [\s\S]* C [\s\S]* D /);
    expect(words).toContain("4 seçenek");
    expect(words).toContain("biçimi bu kısma ait değil");
    expect(reviewRowView(reviewRow({ source: "OFFICIAL", provider: "invented", level: "B2", part: "L3", format: "MC4", servability: "FORMAT_NOT_IN_PART" }), "tr")).toMatchObject({
      format: "4 seçenek",
      unserved: "biçimi bu kısma ait değil",
    });
  });

  it("offers Geri al and Düzenle on a retired official set, and says an edit writes a new version", () => {
    const retired = preview({
      row: { source: "OFFICIAL", provider: "telc", part: "L3", format: "TF", status: "RETIRED", verdict: "RETIRED", servability: "NOT_APPROVED", reviewer: "Halil", reviewedAt: new Date("2026-12-04T09:00:00Z"), note: "Bild fehlt." },
      snapshots: [snap("TF", "i1", { section: "READING" })],
    });
    const html = page(retired);
    const words = text(html);
    expect(words).toContain("Geri al");
    expect(words).not.toContain("Çıkar ");
    expect(html).not.toMatch(/>İyi</);
    expect(html).toContain("/edit");
    expect(words).toContain("Resmi set: bir düzenleme yeni bir sürüm yazar, eski sürüm geçmişte kalır.");
    expect(words).toContain("Not: Bild fehlt.");
    expect(words).toContain("Das Fest findet im Park statt. Doğru");
  });

  it("does not offer Geri al when a newer version exists", () => {
    const base = preview({ row: { status: "RETIRED", verdict: "RETIRED", servability: "NOT_APPROVED", version: 1 } });
    const html = page({ ...base, versions: [{ id: "newer", version: 2, status: "APPROVED", verdict: null, editedAt: null, contentHash: "h2" }, ...base.versions] });
    const words = text(html);
    expect(words).not.toContain("Geri al");
    expect(words).toContain("Daha yeni bir sürüm var");
    // An older version is not edited: it comes back as a new version.
    expect(html).not.toContain("/edit");
    expect(words).toContain("Bu sürüme dön");
  });

  it("says who edited a version in the panel and when, and which older version the panel replaced", () => {
    const edited = preview({ row: { version: 3 }, edited: { by: "İhsan", at: new Date("2026-12-10T09:00:00Z") } });
    const words = text(
      page({
        ...edited,
        versions: [
          { id: edited.row.id, version: 3, status: "APPROVED", verdict: null, editedAt: new Date("2026-12-10T09:00:00Z"), contentHash: "h3" },
          { id: "v2", version: 2, status: "RETIRED", verdict: null, editedAt: null, contentHash: "h2" },
          { id: "v1", version: 1, status: "RETIRED", verdict: null, editedAt: null, contentHash: "h1" },
        ],
      }),
    );
    expect(words).toContain("Panelde düzenleme İhsan, 10 Ara 2026");
    expect(words).toContain("Sürüm 2 · panelde değişti");
    expect(words).toContain("Sürüm 1 · içe aktarmada değişti");
    expect(words).not.toContain("Bu sürüme dön");
  });

  it("offers an older version back as a new version, and keeps a dialogue out of the editor with the reason", () => {
    const older = preview({ row: { status: "RETIRED", servability: "NOT_APPROVED", version: 1 } });
    const restore = page({ ...older, versions: [{ id: "newer", version: 2, status: "APPROVED", verdict: null, editedAt: new Date(), contentHash: "h2" }, ...older.versions] });
    expect(text(restore)).toContain("Bu sürüme dön");
    expect(restore).toContain('name="setId" value="6f1d3b8e-8f43-4a8c-9f0e-0a9a7c1e2b3d"');
    // A version that holds what the newest one holds (restored before) has nothing to bring back.
    const same = page({ ...older, versions: [{ id: "newer", version: 2, status: "APPROVED", verdict: null, editedAt: new Date(), contentHash: "h1" }, ...older.versions] });
    expect(text(same)).not.toContain("Bu sürüme dön");
    const dialogue = page(preview({ row: { level: "A2", part: "S3", format: "DIALOG", servability: "NO_AUDIO" }, snapshots: [snap("DIALOG", "i1", { section: "SPEAKING" })] }));
    expect(dialogue).not.toContain("/edit");
    expect(dialogue).toContain('aria-disabled="true"');
    expect(text(dialogue)).toContain("Diyaloglar burada düzenlenmez: kör incelemeleri bütün seti kapsar.");
    // A school set its part no longer takes would be refused whole: the button says so instead.
    const unserved = page(preview({ row: { source: "SCHOOL", part: "H1", format: "MC3", servability: "FORMAT_NOT_IN_PART" }, snapshots: [snap("MC3", "i1")] }));
    expect(unserved).not.toContain("/edit");
    expect(text(unserved)).toContain("Bu set sunulmuyor: biçimi bu kısma artık ait değil.");
    // An official set of another provider's format stays editable (it rides along as a partner).
    expect(page(preview({ row: { source: "OFFICIAL", part: "H1", format: "MC3", servability: "FORMAT_NOT_IN_PART" }, snapshots: [snap("MC3", "i1")] }))).toContain("/edit");
  });

  it("shows a listening set without audio as such: no player, the script behind a toggle", () => {
    const stimulus = { id: "st1", section: "LISTENING" as const, level: "B1" as const, title: "Durchsage", body: "Achtung, der Zug fährt heute später ab.", audioKey: null, audioDurationMs: null };
    const hoeren = preview({ row: { part: "H1", format: "TF", servability: "NO_AUDIO" }, snapshots: [snap("TF", "i1", { section: "LISTENING", stimulusId: "st1", stimulus })] });
    const html = page(hoeren);
    expect(text(html)).toContain("Ses yok: bu set sunulmuyor.");
    expect(html).not.toContain("<audio");
    expect(html).toContain("<details>");
  });

  it("plays a listening set's recording from its signed address", () => {
    const stimulus = { id: "st1", section: "LISTENING" as const, level: "B1" as const, title: "Durchsage", body: "Text", audioKey: "bank/audio/a.mp3", audioDurationMs: 9000 };
    const html = page(preview({ row: { part: "H1", format: "TF" }, snapshots: [snap("TF", "i1", { section: "LISTENING", stimulusId: "st1", stimulus })], media: { st1: { audioUrl: "https://signed/a.mp3", imageUrls: {} } } }));
    expect(html).toContain('<audio controls="" preload="none" src="https://signed/a.mp3"');
  });

  it("offers Çıkar but not İyi on a live official set", () => {
    const html = page(preview({ row: { source: "OFFICIAL", provider: "telc", part: "L3", format: "TF" }, snapshots: [snap("TF", "i1", { section: "READING" })] }));
    expect(html).not.toMatch(/>İyi</);
    expect(html).toContain("retire-reason");
  });

  it("shows a dialogue set's script for the review: every default line, the alternative with its phrases, the recordings", () => {
    const item = snap("DIALOG", "i1", { section: "SPEAKING" });
    const key = item.key as Extract<ItemSnapshot["key"], { kind: "DIALOG" }>;
    // Voiced except the alternative of turn 4.
    const voiced = {
      ...key,
      turns: key.turns.map((t, i) => ({
        line: { ...t.line, audioKey: `bank/audio/l${i}.wav`, audioMs: 5000 },
        ...(t.alt ? { alt: { ...t.alt, line: i === 3 ? t.alt.line : { ...t.alt.line, audioKey: `bank/audio/a${i}.wav`, audioMs: 6000 } } } : {}),
      })),
    };
    const lineUrls = Object.fromEntries(voiced.turns.flatMap((t) => [t.line.audioKey, t.alt?.line.audioKey]).filter((k): k is string => !!k).map((k) => [k, `https://signed/${k}`]));
    const html = page(preview({ row: { level: "A2", part: "S3", format: "DIALOG", servability: "NO_AUDIO" }, snapshots: [{ ...item, key: voiced }], media: { i1: { audioUrl: null, imageUrls: {}, lineUrls } } }));
    const words = text(html).replace(/&quot;/g, '"');
    expect(words).toContain("Konuşma partneri: Jonas.");
    for (const t of key.turns) expect(words).toContain(t.line.say);
    expect(words).toContain(key.turns[1].alt!.line.say);
    expect(words).toContain('"weiß nicht", "keine ahnung"');
    expect(words).toContain('şunlar geçmiyorsa: "kein auto", "ohne auto"');
    expect(words).toContain("Adım 5 · cevap 30 sn");
    expect(html.match(/<audio /g)).toHaveLength(6);
    expect(html).toContain('src="https://signed/bank/audio/a1.wav"');
    expect(words).toContain("Bu repliğin sesi yok.");
  });

  it("shows no action to a user who may not approve", () => {
    const html = page(preview(), false);
    expect(html).not.toMatch(/>İyi</);
    expect(html).not.toContain("retire-reason");
    expect(html).not.toContain("/edit");
    expect(text(html)).not.toContain("Düzenle");
  });
});
