import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { TodayItem } from "@/solutions/types";

/**
 * Today (HIRING-VISUAL-FLOW 4.3, plan 2b Task 17). The page is the live exam's
 * daily screen, so the first block pins what the exam sees: the review queue's
 * rows (words, cells, "İncele", links, order) exactly as the dashboard drew
 * them before M2 (ruling C17: the rows only; the heading and the empty hint
 * change on purpose). The rest pins the new parts: one filled button, the next
 * task (accommodation only, ruling C6), the attention rows with their plain
 * note, the link to hiring's control view (H1) and the empty state.
 */
vi.mock("@/db", () => ({ db: {} }));
let items: TodayItem[] = [];
let role: "OWNER" | "MANAGER" | "REVIEWER" = "OWNER";
let locale: "tr" | "en" = "tr";
vi.mock("@/server/session", () => ({ requireUser: async () => ({ id: "u1", orgId: "o1", email: "", name: "", role }) }));
vi.mock("@/i18n/manager-locale", () => ({ managerLocale: async () => locale }));
vi.mock("@/server/links", () => ({ expiringLinks: async () => [{ link: { id: "l1", expiresAt: new Date("2026-10-07T10:00:00Z") }, name: "Ayşe Y." }] }));
vi.mock("@/app/(manager)/actions", () => ({ extendLink: async function extendLink() {} }));
vi.mock("@/solutions/registry.server", async () => {
  const { SOLUTION_MANIFESTS } = await import("@/solutions/registry");
  return { solutionModules: () => SOLUTION_MANIFESTS.map((m) => ({ ...m, today: async () => items.filter((i) => i.solution === m.key) })) };
});

import TodayPage from "./page";

const exam = (id: string, iso: string | null, n: number): TodayItem => ({
  id,
  solution: "language-exam",
  lane: "review",
  title: `Öğrenci ${n}`,
  subtitle: `Sınav ${n} · B2`,
  href: `/exam/students/s${n}/results`,
  sortAt: iso ? new Date(iso) : null,
  cells: [
    { kind: "text", text: `Detay ${n}` },
    { kind: "level", text: n % 2 ? "B1" : null, final: n % 3 === 0 },
    { kind: "dot", tone: "warn", text: "AI değerlendiriyor" },
    { kind: "dot", tone: "done", text: "Temiz" },
  ],
});
const running: TodayItem = { id: "run1", solution: "language-exam", lane: "running", title: "Koşan", subtitle: null, href: "/exam/students/run", sortAt: null, cells: [{ kind: "dot", tone: "active", text: "Okuma bölümünde" }] };
const EXAM = () => [exam("b", "2026-10-03T10:00:00Z", 2), running, exam("a", "2026-10-01T10:00:00Z", 1), exam("c", null, 3), exam("d", "2026-10-02T09:00:00Z", 4)];
const accommodation: TodayItem = { id: "hiring:request:1", solution: "hiring", lane: "task", task: "ACCOMMODATION", title: "Ece Bal bir uyarlama istedi", subtitle: "Ürün Tasarımcısı", detail: "Video yerine yazılı cevap verebilir miyim?", href: "/hiring/openings/op1/candidates", sortAt: new Date("2026-09-20T00:00:00Z"), cells: [] };
const requestsRow: TodayItem = { id: "hiring:requests:op1", solution: "hiring", lane: "attention", attention: "requests", title: "2 açık talep", subtitle: "Ürün Tasarımcısı", detail: "Biri veri hakkı talebi; panelden henüz kapatılmaz.", href: "/hiring/openings/op1/candidates", sortAt: new Date("2026-09-20T00:00:00Z"), cells: [] };
const draftRow: TodayItem = { id: "hiring:draft:op2", solution: "hiring", lane: "attention", attention: "draft", title: "Taslak v1 yayın bekliyor", subtitle: "Destek Uzmanı", actionLabel: "Kuruluma devam et", href: "/hiring/openings/op2", sortAt: null, cells: [] };

async function render(given: TodayItem[], as: typeof role = "OWNER", lang: typeof locale = "tr") {
  items = given;
  role = as;
  locale = lang;
  return renderToStaticMarkup((await TodayPage({ searchParams: Promise.resolve({}) })) as never);
}
const text = (html: string) => html.replace(/<[^>]+>/g, "\n").replace(/&quot;/g, '"').replace(/\n+/g, "\n").trim();
/** One box of the page by its id, up to the end of its section. */
const box = (html: string, id: string) => html.match(new RegExp(`<section id="${id}"[\\s\\S]*?</section>`))?.[0] ?? "";
/** The next task's tinted row, the first of the manager's list. */
const nextRow = (html: string) => html.match(/<div data-testid="today-next"[\s\S]*?<\/a><\/span><\/div>/)?.[0] ?? "";
/** The manager's other rows: the links of the list that are not the next task's button. */
function queueRows(html: string) {
  return (box(html, "today-you").match(/<a [\s\S]*?<\/a>/g) ?? [])
    .filter((a) => !a.includes("today-next-action") && !a.includes("?tab=review"))
    .map((a) => ({ href: a.match(/href="([^"]*)"/)?.[1], text: text(a) }));
}
const filled = (html: string) => html.match(/data-variant="primary"/g)?.length ?? 0;
const between = (html: string, from: string, to: string) => html.slice(html.indexOf(from), to ? html.indexOf(to) : undefined);

beforeEach(() => {
  // Waiting times are read against "now"; the fixtures' dates are early October 2026.
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-10-07T12:00:00Z") });
  items = [];
  role = "OWNER";
  locale = "tr";
});

afterEach(() => vi.useRealTimers());

describe("what the live exam sees on Today", () => {
  // The oldest (an undated one first) is the next task's card; the others follow in order: name, what it is, what it needs, how long it waits (a clean integrity says nothing).
  const ROWS = [
    { href: "/exam/students/s1/results", text: "Öğrenci 1\nDetay 1\nAI değerlendiriyor\n6 gündür bekliyor" },
    { href: "/exam/students/s4/results", text: "Öğrenci 4\nDetay 4\nAI değerlendiriyor\n5 gündür bekliyor" },
    { href: "/exam/students/s2/results", text: "Öğrenci 2\nDetay 2\nAI değerlendiriyor\n4 gündür bekliyor" },
  ];

  it("lists the review queue without the next task: words, pills, links and order", async () => {
    expect(queueRows(await render(EXAM()))).toEqual(ROWS);
    expect(queueRows(await render(EXAM(), "REVIEWER"))).toEqual(ROWS);
    // Hiring's rows never enter the exam's queue.
    // With a hiring task first, the exam's oldest row is back in the list.
    expect(queueRows(await render([...EXAM(), accommodation, requestsRow, draftRow])).map((r) => r.href)).toEqual(["/exam/students/s3/results", ...ROWS.map((r) => r.href)]);
  });

  it("keeps an empty queue's row count at zero and the expiring links' '7 gün uzat'", async () => {
    const html = await render([running]);
    expect(queueRows(html)).toEqual([]);
    expect(text(box(html, "today-expiring"))).toContain("Ayşe Y.\n07 Eki 13:00\n7 gün uzat");
    expect(html).toContain('<input type="hidden" name="back" value="/dashboard"/>');
  });

  it("says the head in sen, counts the queue and points at the oldest row as the next task", async () => {
    const html = await render(EXAM());
    expect(text(between(html, "<h1", "<section"))).toContain("Bugün\n4 iş senin kararını bekliyor.");
    const card = nextRow(html);
    expect(card).toContain("Öğrenci 3");
    expect(card).toContain('href="/exam/students/s3/results"');
    expect(text(card)).toContain("İncele");
    // Said once: the next task is not listed again under its own card.
    expect(queueRows(html).some((r) => r.text.startsWith("Öğrenci 3"))).toBe(false);
  });

  it("lists the exams in progress in their own box, each with where the student is", async () => {
    const running = box(await render(EXAM()), "today-running");
    expect(text(running)).toBe("Süren sınavlar\n1\nKoşan\nOkuma bölümünde");
    expect(running).toContain('href="/exam/students/run"');
  });

});

describe("one filled button on Today (RULES 2, 4.3)", () => {
  it("gives it to the next task and turns the invite outline", async () => {
    const html = await render([...EXAM(), accommodation, requestsRow]);
    expect(filled(html)).toBe(1);
    expect(nextRow(html)).toContain('data-variant="primary"');
    expect(html).toMatch(/id="today-invite"[^>]*data-variant="secondary"|data-variant="secondary"[^>]*id="today-invite"/);
  });

  it("fills the invite when only attention rows wait", async () => {
    const html = await render([draftRow]);
    expect(filled(html)).toBe(1);
    expect(nextRow(html)).toBe("");
    expect(html).toMatch(/id="today-invite"[^>]*data-variant="primary"|data-variant="primary"[^>]*id="today-invite"/);
  });

  it("moves the invite into the empty state when nothing waits, nothing filled in the header", async () => {
    const html = await render([running]);
    expect(filled(html)).toBe(1);
    expect(text(html)).toContain("Bugün bekleyen iş yok.\nYeni bir aday ya da öğrenci davet edebilirsin.");
    expect(between(html, "<h1", "Bugün bekleyen iş yok.")).not.toContain("today-invite");
    expect(text(between(html, "<h1", "<section"))).toContain("Bekleyen iş yok.");
  });

  it("states the reason next to a disabled invite (a reviewer may invite for nothing)", async () => {
    const html = await render([running], "REVIEWER");
    expect(html).toContain('aria-describedby="today-invite-why"');
    expect(text(html)).toContain("Rolün davet açamaz.");
  });
});

describe("hiring's rows on Today", () => {
  it("makes the accommodation request the next task, quoted, with 'Talebe bak' to the Candidates tab", async () => {
    const html = await render([...EXAM(), accommodation, requestsRow]);
    const card = nextRow(html);
    expect(text(card)).toContain("Sıradaki iş\nEce Bal bir uyarlama istedi\nİşe alım · Ürün Tasarımcısı\n“Video yerine yazılı cevap verebilir miyim?”");
    expect(card).toContain('href="/hiring/openings/op1/candidates"');
    expect(text(card)).toContain("Talebe bak");
  });

  it("counts the accommodation request once in the head (its task and its opening's requests row)", async () => {
    const html = await render([accommodation, requestsRow]);
    expect(text(between(html, "<h1", "<section"))).toContain("1 iş senin kararını bekliyor.");
  });

  it("lists attention rows as links with the data-rights note as plain text, no button (C6)", async () => {
    const html = await render([accommodation, requestsRow, draftRow]);
    const list = box(html, "today-attention");
    expect(text(list)).toContain("2 açık talep\nÜrün Tasarımcısı\nBiri veri hakkı talebi; panelden henüz kapatılmaz.");
    expect(text(list)).toContain("Taslak v1 yayın bekliyor\nDestek Uzmanı");
    expect(list).not.toContain("<button");
    expect(list).not.toContain("data-variant");
  });

  it("reads in English with the same parts", async () => {
    const html = await render([accommodation, requestsRow], "OWNER", "en");
    expect(text(html)).toContain("Today\n1 thing waits for you.");
    expect(text(html)).toContain("Next up\n");
    expect(text(html)).toContain("Look at the request");
    expect(text(html)).toContain("Needs attention");
  });

  it("gives every attention row its icon and its own link", async () => {
    const list = box(await render([accommodation, requestsRow, draftRow]), "today-attention");
    expect(list).toContain("lucide-inbox");
    expect(list).toContain("lucide-file-pen-line");
    expect(list).toContain('href="/hiring/openings/op1/candidates"');
    expect(list).toContain('href="/hiring/openings/op2"');
  });
});

describe("Today at one look", () => {
  const aiExam = (n: number): TodayItem => ({ ...exam(`ai${n}`, `2026-10-0${n}T10:00:00Z`, 10 + n), waitingOn: "ai" });

  it("keeps the AI's unfinished results out of the manager's list and counts them apart", async () => {
    const html = await render([...EXAM(), aiExam(1), aiExam(2)]);
    expect(queueRows(html)).toHaveLength(3);
    expect(text(html)).toContain("Senin kararını bekleyenler\n4");
    expect(text(html)).toContain("AI hazırlıyor\n2");
    expect(text(box(html, "today-you"))).not.toContain("Öğrenci 11");
  });

  it("draws no part that has nothing in it", async () => {
    const html = text(await render(EXAM()));
    expect(html).not.toContain("AI hazırlıyor");
    expect(html).not.toContain("Dikkat isteyenler");
    const quiet = text(await render([draftRow]));
    expect(quiet).not.toContain("Senin kararını bekleyenler");
    expect(quiet).not.toContain("Süren sınavlar");
  });

  it("says a warning once as a second line, and never a pill on every row", async () => {
    const warned = { ...exam("w", "2026-10-04T10:00:00Z", 5), cells: [{ kind: "text", text: "Seviye tespiti" }, { kind: "dot", tone: "warn", text: "3 AI önerisi onay bekliyor" }, { kind: "dot", tone: "warn", text: "Dikkatle inceleyin" }] } as TodayItem;
    const html = await render([...EXAM(), warned]);
    expect(queueRows(html).at(-1)?.text).toBe("Öğrenci 5\nSeviye tespiti\n3 AI önerisi onay bekliyor\nDikkatle inceleyin\n3 gündür bekliyor");
  });

  it("shows only the first eight decisions and links to the rest", async () => {
    const many = Array.from({ length: 11 }, (_, i) => exam(`m${i}`, `2026-10-01T0${i % 10}:00:00Z`, 20 + i));
    const html = await render(many);
    expect(queueRows(html)).toHaveLength(8);
    expect(text(html)).toContain("Tümünü gör (11)");
    expect(html).toContain('href="/exam/students?tab=review"');
  });
});
