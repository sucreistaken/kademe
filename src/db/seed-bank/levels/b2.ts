import type { TfngValue } from "@/lib/exam/types";
import { cloze } from "../cloze";
import { cTest } from "../ctest";
import { openCloze } from "../opencloze";
import { img } from "../image";
import { wordBank } from "../wordbank";
import { LISTENING_RFN, READING_RFN } from "../instructions";
import { withParts, type LevelParts } from "../author";
import { B2_MORE } from "./b2-more";
import type { SeedBankPart, SeedItem, SeedStimulus } from "../types";

/*
 * A seed item's text is part of its seed key (seed-key.ts). Changing the
 * wording of an item here makes it a new item: the bank top-up then adds it
 * next to the old one in every organisation that already has the old one. To
 * fix wording, add a new item (and retire the old row) rather than editing.
 *
 * Listening scripts are never updated in place (the audio is made from them):
 * a rewritten script gets a new stimulus key (suffix -v3).
 */

/**
 * B2 starter bank, written against docs/EXAM-BANK-RESEARCH.md (B2 section) and the
 * ÖSD / telc / TestDaF findings of 2026-10-19 (docs/research/exam-sources-2026-10-19):
 * - Grammar: 24 single items (8 EASY, 11 MID, 5 HARD) over the B2 inventory, plus three C-tests,
 *   three MC cloze texts and three word banks (spec 2026-10-18).
 * - Reading: 7 texts (opinion set, article, sentence-gap text, rules, ads with a two-constraint
 *   matching task, news item, blog post).
 * - Listening: 6 clips (expert interview, short lecture, conversation, voicemail with typed notes,
 *   station announcement, street interview).
 * - Writing: 8 prompts (forum opinions, formal messages, a complaint built on an ad plus notes).
 * - Speaking: 7 prompts (talks, discussions, report, message, assigned-role debate).
 * - Round 2 additions: reading insertion 5/7 (x3) and opinion matching (x3); listening who-says-what
 *   with three voices (x3) and play-once clips (x3); Sprachbausteine-15 word banks (x3, 10 gaps,
 *   5 distractors); open cloze (x3); speaking picture tasks (x4). Every cloze and word-bank gap
 *   carries a #topic.
 *
 * Single-choice options are four; the key position is set explicitly per item and spread over
 * a to d. True/false/not-in-text sets differ in how many NG statements they hold and where.
 */

const LEVEL = "B2" as const;

type Within = NonNullable<SeedItem["within"]>;
type Pos = 0 | 1 | 2 | 3;
const IDS = ["a", "b", "c", "d"] as const;

function choiceContent(options: [string, string, string, string], correct: Pos) {
  return {
    content: { kind: "CHOICE" as const, options: options.map((text, i) => ({ id: IDS[i], text })) },
    key: { kind: "CHOICE" as const, correct: [IDS[correct]] },
  };
}

function tfngContent(statements: Array<[string, TfngValue]>) {
  const ids = statements.map((_, i) => `s${i + 1}`);
  return {
    content: { kind: "TFNG" as const, statements: statements.map(([text], i) => ({ id: ids[i], text })) },
    key: { kind: "TFNG" as const, answers: Object.fromEntries(statements.map(([, v], i) => [ids[i], v])) },
  };
}

function matchContent(left: string[], right: string[], pairs: number[]) {
  return {
    content: {
      kind: "MATCHING" as const,
      left: left.map((text, i) => ({ id: `l${i + 1}`, text })),
      right: right.map((text, i) => ({ id: `r${i + 1}`, text })),
    },
    /** pairs[i] is the 1-based position in `right` that left row i belongs to. */
    key: { kind: "MATCHING" as const, pairs: Object.fromEntries(pairs.map((r, i) => [`l${i + 1}`, `r${r}`])) },
  };
}

// ================================================================ GRAMMAR

function gChoice(
  skill: string,
  within: Within,
  prompt: string,
  options: [string, string, string, string],
  correct: Pos,
  explanation: string,
): SeedItem {
  return {
    section: "GRAMMAR",
    level: LEVEL,
    type: "SINGLE_CHOICE",
    skillTag: `grammar.${skill}`,
    within,
    prompt,
    ...choiceContent(options, correct),
    explanation,
  };
}

/** One gap `{{g1}}`. With `choices` it is a drop-down, without it the student types. */
function gGap(
  skill: string,
  within: Within,
  prompt: string,
  answers: string[],
  choices: string[] | undefined,
  explanation: string,
): SeedItem {
  return {
    section: "GRAMMAR",
    level: LEVEL,
    type: "GAP_FILL",
    skillTag: `grammar.${skill}`,
    within,
    prompt,
    content: { kind: "GAP", gaps: [choices ? { id: "g1", choices } : { id: "g1" }] },
    key: { kind: "GAP", answers: { g1: answers } },
    explanation,
  };
}

const grammarItems: SeedItem[] = [
  // ------------------------------------------------------------ EASY
  gChoice("passiversatz", "EASY",
    "Das Problem mit dem Drucker ___ sich zum Glück schnell beheben.",
    ["ließ", "wurde", "hatte", "konnte"], 0,
    "Passiversatz mit „sich lassen“ + Infinitiv (= konnte behoben werden). „wurde sich“, „hatte sich ... beheben“ und „konnte sich ... beheben“ sind ohne „lassen“ nicht möglich."),
  gChoice("passiv", "EASY",
    "Der Vertrag ist erst gestern unterschrieben ___.",
    ["werden", "worden", "geworden", "wurden"], 1,
    "Perfekt Passiv: ist + Partizip II + worden. „werden“ ist der Infinitiv, „geworden“ gehört zum Vollverb „werden“ (Zustandsveränderung), „wurden“ ist Präteritum und passt nicht zu „ist“."),
  gChoice("konjunktiv2_vergangenheit", "EASY",
    "Wenn ich das gewusst ___, wäre ich früher gekommen.",
    ["wäre", "würde", "hätte", "hatte"], 2,
    "Irrealer Bedingungssatz der Vergangenheit: hätte/wäre + Partizip II. „wissen“ bildet das Perfekt mit „haben“, also „gewusst hätte“. „hatte“ ist Indikativ."),
  gChoice("konnektoren", "MID",
    "Ob wir mit dem Rad oder mit dem Bus fahren, entscheiden wir je ___, wie das Wetter wird.",
    ["danach", "davon", "dann", "nachdem"], 3,
    "Feste Wendung „je nachdem, wie ...“ (= abhängig davon, wie). „danach“, „davon“ und „dann“ bilden mit „je“ keine Wendung."),
  gChoice("funktionsverbgefuege", "EASY",
    "Bitte setzen Sie mich rechtzeitig in ___, falls sich der Termin ändert.",
    ["Kenntnis", "Wissen", "Erfahrung", "Gewissheit"], 0,
    "Feste Verbindung: jemanden von etwas in Kenntnis setzen (= informieren). Mit den anderen Nomen gibt es das Funktionsverbgefüge nicht (vgl. „in Erfahrung bringen“)."),
  gChoice("konnektoren", "MID",
    "Er hat nicht einmal angerufen, geschweige ___ sich entschuldigt.",
    ["wenn", "denn", "weil", "dass"], 1,
    "Feste Wendung „geschweige denn“ (= erst recht nicht). „wenn“, „weil“ und „dass“ sind keine Partner von „geschweige“."),
  gChoice("genitivpraepositionen", "EASY",
    "Die Abschiedsfeier findet bei gutem Wetter ___ des Gebäudes auf der Terrasse statt.",
    ["innerhalb", "oberhalb", "außerhalb", "unterhalb"], 2,
    "Die Terrasse liegt außerhalb des Gebäudes: „außerhalb“ + Genitiv. „innerhalb“ widerspricht „auf der Terrasse“, „oberhalb“ und „unterhalb“ beschreiben eine Lage über bzw. unter dem Gebäude."),
  gGap("nominalisierung", "EASY",
    "Ergänzen Sie das passende Nomen zu „ankommen“. Bei Ihrer {{g1}} im Hotel erhalten Sie sofort den Zimmerschlüssel.",
    ["Ankunft"], undefined,
    "Nominalisierung von „ankommen“: die Ankunft (Femininum, passt zu „Ihrer“ im Dativ)."),

  // ------------------------------------------------------------ MID
  gGap("passiversatz", "MID",
    "Der Ausweis ist bei jedem Besuch am Empfang {{g1}}.",
    ["vorzuzeigen"], ["vorzeigen", "vorzuzeigen", "vorgezeigt"],
    "Passiversatz sein + zu + Infinitiv (= muss vorgezeigt werden). Bei trennbaren Verben steht „zu“ zwischen Präfix und Stamm: vorzuzeigen. „ist vorgezeigt“ beschreibt einen Zustand und passt nicht zu „bei jedem Besuch“."),
  gGap("konjunktiv2_modal", "MID",
    "Ergänzen Sie die passende Form von „haben“. Ihr {{g1}} uns vorher Bescheid geben müssen. Jetzt ist es zu spät.",
    ["hättet"], undefined,
    "Konjunktiv II der Vergangenheit mit Modalverb: hätte + Infinitiv + Modalverb im Infinitiv (Ersatzinfinitiv). Zu „ihr“ gehört „hättet“."),
  gChoice("partizipattribut", "MID",
    "Wegen der ständig ___ Mieten suchen viele Familien eine kleinere Wohnung.",
    ["steigende", "gestiegen", "steigenden", "steigender"], 2,
    "Partizip I als Attribut wird wie ein Adjektiv dekliniert. Genitiv Plural nach bestimmtem Artikel: -en, also „der steigenden Mieten“."),
  gChoice("nominalisierung", "MID",
    "Welcher Satz hat dieselbe Bedeutung? „Weil der Zug Verspätung hatte, kam ich zu spät zur Arbeit.“",
    [
      "Trotz der Verspätung des Zuges kam ich zu spät zur Arbeit.",
      "Wegen der Verspätung des Zuges kam ich zu spät zur Arbeit.",
      "Seit der Verspätung des Zuges kam ich zu spät zur Arbeit.",
      "Ohne die Verspätung des Zuges kam ich zu spät zur Arbeit.",
    ], 1,
    "Ein kausaler weil-Satz wird nominal mit „wegen“ + Genitiv ausgedrückt. „trotz“ ist konzessiv, „seit“ temporal, „ohne“ drückt das Fehlen aus."),
  gChoice("funktionsverbgefuege", "MID",
    "Wir sollten auch eine Lösung ohne externe Beratung in Betracht ___.",
    ["nehmen", "ziehen", "bringen", "setzen"], 1,
    "Feste Verbindung: etwas in Betracht ziehen (= erwägen). „in Betracht nehmen“ ist eine typische Vermischung mit „in Kauf nehmen“."),
  gChoice("konnektoren", "MID",
    "Man kann im Büro viel Energie sparen, ___ man abends alle Geräte ausschaltet.",
    ["indem", "sodass", "damit", "obwohl"], 0,
    "„indem“ nennt das Mittel bzw. die Art und Weise (Wie spart man Energie?). „sodass“ (Folge) und „damit“ (Zweck) ergeben hier keinen Sinn."),
  gChoice("konnektoren", "MID",
    "Einerseits möchte ich mehr Zeit mit meiner Familie verbringen, ___ brauche ich das zusätzliche Geld.",
    ["deshalb", "sonst", "also", "andererseits"], 3,
    "Zweiteiliger Konnektor „einerseits ... andererseits“ stellt zwei Gesichtspunkte gegenüber. „deshalb“ und „also“ nennen eine Folge, „sonst“ eine Bedingung; mit „brauche ich das Geld“ ergeben sie keinen logischen Zusammenhang."),
  gChoice("relativsaetze", "MID",
    "Die Kollegin, ___ Projekt wir übernehmen, ist bis Freitag im Urlaub.",
    ["deren", "dessen", "der", "die"], 0,
    "Genitivattribut im Relativsatz: Bezugswort „Kollegin“ (feminin), also „deren Projekt“. „dessen“ bezieht sich auf maskuline oder neutrale Nomen; „der“ (Dativ) und „die“ (Nominativ/Akkusativ) drücken kein Besitzverhältnis aus."),
  gChoice("reflexivpronomen", "MID",
    "Ich habe ___ fest vorgenommen, ab Montag früher aufzustehen.",
    ["mich", "mir", "uns", "sich"], 1,
    "„sich etwas vornehmen“: Das Reflexivpronomen steht im Dativ, weil „etwas“ (hier der Infinitivsatz) das Akkusativobjekt ist. „mich“ wäre Akkusativ, „uns“ und „sich“ passen nicht zur 1. Person Singular."),
  gChoice("genitivpraepositionen", "MID",
    "___ eines einfachen Beispiels erklärte der Dozent das Verfahren.",
    ["Infolge", "Trotz", "Anhand", "Wegen"], 2,
    "„anhand“ + Genitiv nennt das Hilfsmittel, an dem man etwas zeigt. „infolge“ (Folge), „trotz“ (Gegensatz) und „wegen“ (Grund) ergeben mit „erklärte ... das Verfahren“ keinen sinnvollen Satz."),
  gGap("konjunktiv1", "MID",
    "Ergänzen Sie die indirekte Rede im Konjunktiv I. „Ich habe den Brief nicht erhalten.“ Sie sagt, sie {{g1}} den Brief nicht erhalten.",
    ["habe"], undefined,
    "Konjunktiv I, 3. Person Singular von „haben“: Stamm + e = „habe“. Die Form ist vom Indikativ („hat“) unterscheidbar, deshalb ist keine Ersatzform (Konjunktiv II) nötig."),

  // ------------------------------------------------------------ HARD
  gChoice("passiv", "HARD",
    "Der Fehler hätte viel früher bemerkt werden ___.",
    ["müssen", "gemusst", "musste", "müsste"], 0,
    "Konjunktiv II Vergangenheit Passiv mit Modalverb: hätte + Partizip II + werden + Modalverb im Infinitiv (Ersatzinfinitiv), nicht „gemusst“."),
  gGap("passiversatz", "HARD",
    "Ergänzen Sie ein Adjektiv auf -bar. Man kann dieses Problem nicht in einer Woche lösen. = Dieses Problem ist in einer Woche nicht {{g1}}.",
    ["lösbar"], undefined,
    "Passiversatz mit Adjektiv auf -bar: lösbar = kann gelöst werden."),
  gChoice("partizipattribut", "HARD",
    "Was bedeutet: „die von der Abteilung im letzten Quartal eingeführten Regeln“?",
    [
      "die Regeln, die die Abteilung im letzten Quartal einführen sollte",
      "die Regeln, die für die Abteilung schon vor dem letzten Quartal galten",
      "die Regeln, die die Abteilung im letzten Quartal eingeführt hat",
      "die Regeln, die die Abteilung im letzten Quartal abgeschafft hat",
    ], 2,
    "Erweitertes Partizipialattribut mit Partizip II: passivische, abgeschlossene Handlung; „von der Abteilung“ nennt den Handelnden. Auflösung als Relativsatz im Aktiv."),
  gChoice("konnektoren", "HARD",
    "Die Sitzung beginnt pünktlich um neun, ___ es gibt technische Probleme.",
    ["sofern", "es sei denn", "außer wenn", "obwohl"], 1,
    "Nach „es sei denn“ kann ein Hauptsatz mit Verb an zweiter Stelle folgen („es gibt“). „sofern“ und „außer wenn“ leiten Nebensätze ein und verlangen Verbendstellung."),
  gChoice("praepositionaladverbien", "HARD",
    "Es kommt ___ an, ob wir den Termin einhalten können.",
    ["davon", "dafür", "daran", "darauf"], 3,
    "„ankommen auf“ + Akkusativ: Das Präpositionaladverb vor dem ob-Satz lautet „darauf“. „davon“, „dafür“ und „daran“ gehören zu anderen Verben (abhängen von, sorgen für, liegen an)."),
];


const grammarCTest = cTest(LEVEL, "MID", {
  first: "Immer mehr Beschäftigte arbeiten heute zumindest teilweise von zu Hause aus.",
  body:
    "Für viele bedeutet das mehr Freiheit, weil sie sich ihre Zeit selbst einteilen können. " +
    "Gleichzeitig entstehen aber auch neue Probleme, denn die Grenze zwischen Beruf und Privatleben wird oft unscharf. " +
    "Wer nach Feierabend noch Nachrichten beantwortet, findet schwerer zur Ruhe.",
  last: "Fachleute empfehlen deshalb feste Arbeitszeiten und einen eigenen Arbeitsplatz in der Wohnung.",
  // g2 das/dies, g3 Freiheit/Freiheiten/Freizeit/Freiraum, g6 selbst/selber are equally correct here.
  // g14 wird/wirkt: "die Grenze ... wirkt oft unscharf" is grammatical and fits the context.
  // g19 schwerer/schwer: "findet schwer zur Ruhe" is equally idiomatic.
  variants: { 2: ["ies"], 3: ["zeit", "raum", "heiten"], 6: ["ber"], 14: ["rkt"], 19: ["er"] },
  // Wrong parts by the gap whose stem they target.
  distractors: {
    1: ["el"], 2: ["ass"], 3: ["tag"], 4: ["ind"],
    5: ["ren"], 6: ["be"], 7: ["nt"], 8: ["teht"],
    10: ["lem"], 11: ["en"], 13: ["nter"], 14: ["rken"],
    15: ["harfe"], 16: ["chts"], 18: ["worten"],
  },
});

// Friendship and social media.
const grammarCTest2 = cTest(LEVEL, "MID", {
  first:
    "Für viele Jugendliche gehören soziale Medien heute ganz selbstverständlich zum Alltag, vom ersten Blick aufs Handy am Morgen bis spät in die Nacht.",
  body:
    "Sie ermöglichen es, mit Freunden in Kontakt zu bleiben, auch wenn man sich selten sieht. " +
    "Allerdings kann eine kurze Nachricht kein echtes Gespräch ersetzen. " +
    "Wer ständig das eigene Leben mit den scheinbar perfekten Bildern anderer vergleicht, fühlt sich zudem oft unzufrieden.",
  last: "Für echte Freundschaften bleiben gemeinsame Erlebnisse deshalb auch im digitalen Zeitalter unverzichtbar.",
  // g7 selten/seltener: "wenn man sich seltener sieht" is equally correct.
  variants: { 7: ["tener"] },
  // Wrong parts by the gap whose stem they target.
  distractors: {
    1: ["licht"], 2: ["ir"], 3: ["st"], 4: ["um"],
    6: ["ich"], 7: ["tene"], 9: ["nen"], 10: ["richten"],
    11: ["te"], 12: ["tzt"], 13: ["ndige"], 14: ["enes"],
    15: ["ehr"], 17: ["der"], 19: ["nd"],
  },
});

// Volunteering in the neighbourhood.
const grammarCTest3 = cTest(LEVEL, "MID", {
  first: "In vielen Stadtvierteln engagieren sich Menschen ehrenamtlich für ihre Nachbarschaft.",
  body:
    "Sie helfen älteren Menschen beim Einkaufen oder kümmern sich um den Spielplatz. " +
    "Obwohl sie dafür kein Geld bekommen, empfinden die meisten ihren Einsatz als Bereicherung. " +
    "Wer sich für andere einsetzt, gewinnt nämlich nicht nur neue Kontakte, sondern auch mehr Selbstvertrauen.",
  last:
    "Gerade für Jugendliche ist ein Ehrenamt daher eine gute Gelegenheit, Verantwortung zu übernehmen und herauszufinden, was ihnen wirklich wichtig ist.",
  // g3 "Eink...": "beim Einkauf" is as correct as "beim Einkaufen".
  // g8 "ke...": "keinerlei Geld" is as correct as "kein Geld".
  variants: { 3: ["auf"], 8: ["inerlei"] },
  // Wrong parts by the gap whose stem they target.
  distractors: {
    1: ["fe"], 2: ["che"], 3: ["äufe"], 4: ["mert"],
    5: ["nd"], 6: ["plätze"], 7: ["ich"], 8: ["inen"],
    9: ["mmt"], 10: ["as"], 11: ["rem"], 12: ["n"],
    13: ["enn"], 15: ["etzen"], 17: ["ach"],
  },
});

// MC cloze texts and word banks (spec 2026-10-18), each set easy to hard.
const grammarTexts: SeedItem[] = [
  cloze(LEVEL, "EASY", {
    title: "Lebensmittel retten",
    first: "In Deutschland landen jedes Jahr Millionen Tonnen Lebensmittel im Müll, obwohl vieles davon noch genießbar wäre.",
    body:
      "Viele dieser Lebensmittel [[werden|wird|worden|geworden#passiv.praesens]] schon in privaten Haushalten weggeworfen. " +
      "Manche Menschen kaufen mehr ein, [[als|wie|ob|dass#konnektor]] sie wirklich brauchen. " +
      "Außerdem verwechseln viele das Mindesthaltbarkeitsdatum [[mit|von|zu|für#verb_praeposition]] dem Verbrauchsdatum. " +
      "Dabei sind die meisten Produkte auch nach [[dem|den|der|des#praeposition]] angegebenen Datum noch in Ordnung. " +
      "Um das Problem zu verringern, [[haben|sind|wurden|werden#perfekt.hilfsverb]] einige Bäckereien eine einfache Idee entwickelt: " +
      "Sie verkaufen Brot vom Vortag [[zu|für|um|auf#praeposition]] einem deutlich niedrigeren Preis. " +
      "Kunden, [[denen|die|deren|dessen#relativsatz]] es auf jeden Euro ankommt, sparen so Geld, und weniger Brot landet im Müll, [[was|wer|wo|dass#relativsatz.was]] auch der Umwelt hilft. " +
      "Auch in Restaurants [[gibt|ist|hat|wird#praesens.vokalwechsel]] es noch viel Spielraum. " +
      "Viele Gäste trauen sich nicht, nach einer Box [[für|zu|an|mit#praeposition]] ihre Reste zu fragen. " +
      "[[Statt|Um|Außer|Bis#infinitiv]] das Essen auf dem Teller zu lassen, sollten sie ruhig fragen.",
    last: "Die meisten Restaurants geben ihren Gästen die Reste nämlich gern mit.",
    note: "Passiv im Präsens (g1), Vergleich mit als (g2), verwechseln mit (g3), nach + Dativ (g4), Perfekt mit haben (g5), zu einem Preis (g6), Relativpronomen im Dativ bei es kommt jemandem auf etwas an (g7), weiterführender Relativsatz mit was (g8), es gibt (g9), Box für + Akkusativ (g10), statt ... zu + Infinitiv (g11).",
  }),
  cloze(LEVEL, "MID", {
    title: "Ein Museum erfindet sich neu",
    first: "Das Stadtmuseum einer Kleinstadt am Rhein hatte lange mit sinkenden Besucherzahlen zu kämpfen.",
    body:
      "Vor zwei Jahren [[wurde|wird|würde|hat#passiv]] deshalb ein neues Konzept entwickelt. " +
      "Die seit Jahrzehnten kaum [[veränderte|verändernde|veränderten|verändert#partizipattribut]] Ausstellung wurde komplett neu gestaltet, und das Museum blieb dafür ein Jahr lang geschlossen. " +
      "Heute dürfen Besucher viele Objekte selbst [[anfassen|angefasst|anzufassen|anfasst#modalverb.satzklammer]] und ausprobieren. " +
      "Außerdem gibt es nun ein Café, [[in|an|auf|über#relativsatz.praeposition]] dem regelmäßig Lesungen und Konzerte stattfinden. " +
      "Besonders beliebt sind die Führungen für Familien, bei [[denen|die|deren|dem#relativsatz.praeposition]] Kinder in historische Kostüme schlüpfen dürfen. " +
      "[[Trotz|Wegen|Dank|Durch#genitiv.praeposition]] der hohen Kosten für den Umbau sind die Eintrittspreise kaum gestiegen. " +
      "Das liegt vor allem [[daran|darauf|dafür|davon#praepositionaladverb]], dass die Stadt einen großen Teil der Kosten übernommen hat. " +
      "Seit der Wiedereröffnung kommen dreimal so viele Besucher [[wie|als|denn|wenn#adjektiv.komparativ]] vorher. " +
      "Die Museumsleiterin freut sich [[über|auf|an|von#verb_praeposition]] diesen Erfolg und ist überzeugt, dass sich der Aufwand [[gelohnt|lohnte|lohnt|lohnen#perfekt.partizip]] hat.",
    last: "Inzwischen interessieren sich auch andere Museen der Region für das Konzept.",
    note: "Passiv im Präteritum (g1), Partizipialattribut (g2), Modalverb + Infinitiv (g3), Relativsatz mit Präposition (g4), Präposition + Relativpronomen im Dativ Plural (g5), trotz + Genitiv (g6), liegen an mit Präpositionaladverb (g7), so viele ... wie (g8), sich freuen über (g9), Partizip II im Perfekt (g10).",
  }),
  cloze(LEVEL, "HARD", {
    title: "Die Rückkehr der Nachtzüge",
    first: "Lange Zeit galten Nachtzüge in Europa als altmodisch und unwirtschaftlich.",
    body:
      "[[Nachdem|Bevor|Obwohl|Solange#konnektor]] viele Verbindungen in den vergangenen Jahrzehnten eingestellt worden waren, schien das Ende dieser Reiseform gekommen. " +
      "Doch seit einigen Jahren ist die Nachfrage wieder deutlich [[gestiegen|gestiegene|stieg|steigen#perfekt.partizip]]. " +
      "Immer mehr Reisende verzichten bewusst [[auf|für|an|von#verb_praeposition]] Kurzstreckenflüge und wählen stattdessen die Bahn. " +
      "[[Je|Desto|Umso|Mehr#konnektor.zweiteilig]] länger die Strecke ist, desto attraktiver wird der Nachtzug im Vergleich zum Flugzeug. " +
      "Die Betreiber stehen allerdings [[vor|von|bei|aus#praeposition]] großen Herausforderungen. " +
      "Viele der eingesetzten Waggons sind mehrere Jahrzehnte alt und müssen dringend [[ersetzt|ersetzen|ersetzten|ersetze#passiv.modal]] werden. " +
      "Neue Schlafwagen sind jedoch so teuer, [[dass|damit|ob|wenn#konnektor]] sich viele Unternehmen eine Bestellung gut überlegen. " +
      "Hinzu kommen hohe Gebühren für die Nutzung der Schienen, [[die|denen|deren|das#relativsatz]] in jedem Land anders ausfallen. " +
      "Fachleute fordern daher eine stärkere [[Förderung|Fördern|Förderer|fördernde#nominalisierung]] durch den Staat. " +
      "Ob sich das Angebot langfristig [[durchsetzt|durchsetzen|durchgesetzt|durchzusetzen#trennbares_verb]], hängt also nicht zuletzt [[von|an|auf|für#verb_praeposition]] politischen Entscheidungen ab.",
    last: "Für viele Reisende ist die Nacht im Zug jedenfalls schon heute eine echte Alternative.",
    note: "nachdem mit Plusquamperfekt Passiv (g1), Perfekt mit sein (g2), verzichten auf (g3), je ... desto (g4), stehen vor (g5), Passiv mit Modalverb (g6), so ... dass (g7), Relativpronomen im Nominativ Plural (g8), Nominalisierung (g9), ob-Satz mit trennbarem Verb (g10), abhängen von (g11).",
  }),
  wordBank(LEVEL, "EASY", {
    title: "Das Repair-Café",
    first: "In vielen Städten gibt es inzwischen Repair-Cafés, in denen Freiwillige kaputte Geräte gemeinsam mit ihren Besitzern reparieren.",
    body:
      "Die Idee ist einfach: Man bringt einen defekten Toaster vorbei, [[anstatt#konnektor]] ihn wegzuwerfen. " +
      "Häufig ist nur ein kleines [[Bauteil#vocabulary]] beschädigt, das sich problemlos austauschen lässt. " +
      "Die Freiwilligen haben viel [[Erfahrung#vocabulary]], weil viele von ihnen früher in einem Handwerk gearbeitet haben. " +
      "Die Hilfe selbst ist [[kostenlos#vocabulary]], man zahlt nur [[für#praeposition]] die Materialien. " +
      "Viele Besucher [[genießen#vocabulary]] außerdem die Gelegenheit, mit Menschen aus der Nachbarschaft ins Gespräch zu kommen. " +
      "Für die Umwelt ist das Prinzip ein großer [[Gewinn#vocabulary]], [[denn#konnektor]] jedes reparierte Gerät bedeutet weniger Müll. " +
      "Kritiker bemängeln allerdings, dass viele moderne Geräte kaum zu öffnen sind. " +
      "Sie fordern deshalb strengere Vorschriften für die Hersteller.",
    last: "Bis es so weit ist, bleibt das Repair-Café für viele eine gute Alternative zum Neukauf.",
    distractors: ["durch", "vermeiden", "obwohl", "Müll", "teuer"],
  }),
  wordBank(LEVEL, "MID", {
    title: "Ein Garten für alle",
    first: "Auf einer ehemaligen Brachfläche mitten in Hannover ist vor drei Jahren ein Gemeinschaftsgarten entstanden.",
    body:
      "Rund vierzig Anwohnerinnen und Anwohner [[bewirtschaften#vocabulary]] die Beete gemeinsam und teilen sich die Ernte. " +
      "Wer mitmachen möchte, braucht kein [[Vorwissen#vocabulary]], [[da#konnektor]] erfahrene Mitglieder den Neuen alles zeigen. " +
      "Die Aufgaben werden in einem Plan [[festgelegt#vocabulary]], damit jeder weiß, wann er mit dem Gießen an der Reihe ist. " +
      "Viele berichten, dass ihnen die Gartenarbeit nach einem [[stressigen#vocabulary]] Arbeitstag hilft abzuschalten. " +
      "Die Stadt [[unterstützt#vocabulary]] das Projekt, indem sie das Grundstück kostenlos zur Verfügung stellt. " +
      "[[Dank#genitiv.praeposition]] dieser Hilfe bleiben die Beiträge für die Mitglieder niedrig. " +
      "Allerdings ist der Vertrag mit der Stadt zunächst auf fünf Jahre befristet, und die Mitglieder hoffen [[darauf#praepositionaladverb]], dass er verlängert wird.",
    last: "Ein Sommerfest soll zeigen, wie wichtig der Garten inzwischen für das ganze Viertel geworden ist.",
    distractors: ["obwohl", "vergessen", "mühelosen", "verhindert", "Trotz"],
  }),
  wordBank(LEVEL, "HARD", {
    title: "Lärm in der Stadt",
    first: "Verkehrslärm gehört in deutschen Großstädten zu den häufigsten Gründen für Beschwerden von Anwohnern.",
    body:
      "Dauerhafter Lärm ist [[keineswegs#negation]] nur lästig, sondern kann auch der Gesundheit erheblich schaden. " +
      "Studien [[zufolge#praeposition]] erhöht er unter anderem das Risiko für Bluthochdruck und Schlafstörungen. " +
      "Viele Städte haben deshalb Maßnahmen ergriffen, [[um#infinitiv.umzu]] die Belastung zu verringern. " +
      "Auf zahlreichen Hauptstraßen wurde die zulässige [[Geschwindigkeit#vocabulary]] nachts auf 30 km/h begrenzt. " +
      "Außerdem wird an besonders belasteten Stellen ein spezieller Asphalt [[verlegt#vocabulary]], der deutlich leiser ist. " +
      "Kritiker [[bezweifeln#vocabulary]] jedoch, dass solche Schritte ausreichen. " +
      "Sie verweisen darauf, dass der Lärm erst dann spürbar [[abnimmt#trennbares_verb]], wenn insgesamt weniger Autos unterwegs sind. " +
      "Eine dauerhafte [[Lösung#vocabulary]] sehen sie daher vor allem im Ausbau von Bus, Bahn und Radwegen.",
    last: "Ob sich diese Forderung politisch durchsetzen lässt, wird sich in den kommenden Jahren zeigen.",
    distractors: ["gelegentlich", "damit", "Lautstärke", "entfernt", "befürchten"],
  }),
];

// Sprachbausteine-15 (telc style): ten gaps, a pool of fifteen words (five do not fit), function-word families.
const grammarSprachbausteine: SeedItem[] = [
  wordBank(LEVEL, "EASY", {
    title: "Mehr Platz für Fahrräder",
    first: "Immer mehr Städte wollen den Radverkehr fördern.",
    body:
      "In vielen Rathäusern wird [[darüber#praepositionaladverb]] gestritten, wie viel Straßenfläche den Fahrrädern zustehen soll. " +
      "Befürworter verweisen [[darauf#praepositionaladverb]], dass breite Radwege die Zahl der Unfälle verringern. " +
      "[[Während#praeposition.zeit]] der Hauptverkehrszeit sind manche Straßen so voll, dass Radfahrer kaum vorankommen. " +
      "Viele Menschen würden häufiger aufs Rad steigen, [[wenn#konnektor]] sie sich sicherer fühlten. " +
      "Gegner fürchten allerdings, dass zu viele Parkplätze wegfallen, [[sodass#konnektor]] Anwohner und Geschäfte darunter leiden. " +
      "Wer sein Rad abstellen will, [[muss#modalverb.konjugation]] oft lange nach einem freien Bügel suchen. " +
      "Deshalb [[müssen#modalverb.konjugation]] die Städte auch mehr sichere Abstellplätze bauen. " +
      "Eine Stadt im Norden hat [[dafür#praepositionaladverb]] bereits zwei Millionen Euro bereitgestellt. " +
      "[[Trotz#praeposition]] der hohen Kosten halten die meisten Verwaltungen an ihren Plänen fest. " +
      "Sie sind sich einig, [[dass#konnektor]] etwas geschehen muss.",
    last: "Wie schnell sich die Straßen verändern, hängt am Ende von den Wählerinnen und Wählern ab.",
    distractors: ["entlang", "darin", "bevor", "Anstatt", "weder"],
    note: "Präpositionaladverbien (g1, g2, g8), Zeitpräposition (g3), wenn und sodass (g4, g5), Verbform nach Subjekt (g6, g7), trotz + Genitiv (g9), dass-Satz (g10).",
  }),
  wordBank(LEVEL, "MID", {
    title: "Gebraucht statt neu kaufen",
    first: "Der Handel mit gebrauchten Waren wächst seit einigen Jahren stark.",
    body:
      "Ein Grund liegt [[darin#praepositionaladverb]], dass viele Menschen nachhaltiger leben möchten. " +
      "[[Angesichts#genitiv.praeposition]] steigender Preise schauen viele zuerst auf Online-Plattformen für Gebrauchtes. " +
      "Manche Käufer verkaufen ihre alten Geräte, [[bevor#konnektor]] sie ein neues Modell bestellen. " +
      "Andere sparen Geld, [[indem#konnektor.modal]] sie Kleidung tauschen, statt sie neu zu kaufen. " +
      "Händler berichten, dass sie [[dadurch#praepositionaladverb]] neue Kundschaft gewinnen. " +
      "Kritiker weisen allerdings [[darauf#praepositionaladverb]] hin, dass nicht jedes Angebot seriös ist. " +
      "Man sollte beim Kauf vorsichtig sein, [[zumal#konnektor]] Fälschungen im Internet häufig vorkommen. " +
      "[[Mithilfe#genitiv.praeposition]] einer einfachen Checkliste lässt sich vieles schnell prüfen. " +
      "Das Angebot wächst so schnell, [[dass#konnektor]] kaum jemand den Überblick behält. " +
      "[[Seitdem#konnektor]] viele Plattformen eine Käufergarantie anbieten, ist das Vertrauen der Kunden jedoch gestiegen.",
    last: "Gebrauchtes zu kaufen ist damit für viele längst keine Notlösung mehr.",
    distractors: ["woran", "Gegenüber", "weder", "Ob", "worauf"],
    note: "liegen in (g1), Genitivpräpositionen angesichts und mithilfe (g2, g8), bevor, indem, zumal, seitdem (g3, g4, g7, g10), dadurch und hinweisen auf (g5, g6), so ... dass (g9).",
  }),
  wordBank(LEVEL, "HARD", {
    title: "Hitze in der Stadt",
    first: "Im Sommer heizen sich Innenstädte deutlich stärker auf als das Umland.",
    body:
      "Das liegt vor allem [[daran#praepositionaladverb]], dass Beton und Asphalt die Wärme speichern und nachts nur langsam abgeben. " +
      "[[Aufgrund#genitiv.praeposition]] der dichten Bebauung kann die Luft kaum zirkulieren. " +
      "[[Folglich#konnektor]] kühlen viele Straßen auch nach Sonnenuntergang kaum ab. " +
      "Besonders ältere Menschen leiden [[darunter#praepositionaladverb]], weil sie schlechter schlafen und häufiger Kreislaufprobleme bekommen. " +
      "Mehrere Städte pflanzen deshalb neue Bäume, [[wohingegen#konnektor]] andere vor allem Fassaden und Dächer begrünen. " +
      "[[Dennoch#konnektor.konzessiv]] reichen diese Maßnahmen allein nicht aus. " +
      "Auch Hausbesitzer [[können#modalverb.konjugation]] ihren Beitrag leisten, etwa durch helle Fassadenfarben. " +
      "Viele Fachleute fordern, bei Neubauten künftig mehr Grünflächen einzuplanen, [[andernfalls#konnektor]] werde sich das Problem verschärfen. " +
      "Außerdem sollten Anwohner [[dazu#praepositionaladverb]] ermutigt werden, Innenhöfe zu entsiegeln. " +
      "[[Sofern#konnektor]] die Kommunen dafür genug Geld bekommen, könnte sich die Lage in einigen Jahren spürbar verbessern.",
    last: "Bis dahin bleibt vielen Stadtbewohnern vor allem der Gang in den nächsten Park.",
    distractors: ["kann", "daraus", "Mithilfe", "Wovon", "hierfür"],
    note: "liegen an, leiden unter, ermutigen zu (g1, g4, g9), aufgrund + Genitiv (g2), Satzadverbien folglich, dennoch, andernfalls (g3, g6, g8), wohingegen (g5), Verbform nach Subjekt (g7), sofern mit Verbendstellung (g10).",
  }),
];

// Open cloze (ÖSD ZB2 / ZC1 style): the student types one word per gap.
const grammarOpen: SeedItem[] = [
  openCloze(LEVEL, "EASY", {
    title: "Ein Tag ohne Auto",
    first: "Letzten Monat haben wir in unserer Familie einen Tag ohne Auto ausprobiert.",
    body:
      "Normalerweise bringe ich meine Tochter [[mit#praeposition]] dem Auto zur Schule. " +
      "Diesmal haben wir uns [[für#verb_praeposition]] den Bus entschieden. " +
      "Der Bus fuhr allerdings schon um 7.10 Uhr ab, [[sodass/weshalb/weswegen/wodurch#konnektor]] wir früher aufstehen mussten. " +
      "Meine Tochter fand das zuerst nicht lustig, [[denn#konnektor]] sie schläft morgens gern lang. " +
      "Im Bus haben wir [[uns#reflexiv]] aber lange unterhalten, und sie hat mir von einem Streit erzählt, über [[den/welchen#relativsatz.praeposition]] sie sich schon lange ärgerte. " +
      "Abends war ich [[viel/deutlich/wesentlich/erheblich/weit/etwas/spürbar/merklich/bedeutend/tatsächlich/wirklich/sogar#adjektiv.komparativ]] weniger gestresst als sonst, weil ich keinen Parkplatz suchen [[musste#modalverb.konjugation]]. " +
      "Ich habe mir fest vorgenommen, das so bald [[wie/als#adjektiv.komparativ]] möglich zu wiederholen.",
    last: "Nur das frühe Aufstehen werde ich wahrscheinlich nie lieben.",
    note: "mit dem Auto, sich für etwas entscheiden, sodass, denn mit Hauptsatz, Reflexivpronomen, Relativpronomen mit Präposition, Steigerung mit viel, Modalverb im Präteritum, so bald wie möglich.",
  }),
  openCloze(LEVEL, "MID", {
    title: "Ein Tag im Tierheim",
    first: "Im Tierheim am Stadtrand arbeiten mehr als sechzig Ehrenamtliche.",
    body:
      "Viele von ihnen kommen jede Woche, [[obwohl/obgleich/wenngleich/obschon#konnektor.konzessiv]] sie dafür kein Geld bekommen. " +
      "Sie füttern die Tiere, reinigen die Käfige und gehen mit Hunden spazieren, [[die/welche#relativsatz]] sonst kaum Auslauf hätten. " +
      "Wer mitmachen möchte, muss zuerst eine Schulung besuchen, [[in/bei/auf#relativsatz.praeposition]] der gezeigt wird, wie man mit ängstlichen Tieren umgeht. " +
      "Das Tierheim ist [[auf#verb_praeposition]] Spenden angewiesen, weil es keine staatliche Unterstützung erhält. " +
      "Besonders gefragt sind Sachspenden, [[wie/etwa/beispielsweise/insbesondere/speziell/darunter/vorwiegend/hauptsächlich/namentlich#konnektor]] Decken oder Futter. " +
      "Wenn es mehr Geld [[gäbe/hätte/bekäme/erhielte#konjunktiv2]], könnte man ein zweites Gebäude bauen. " +
      "Im vergangenen Jahr [[wurden#passiv]] über vierhundert Tiere erfolgreich vermittelt. " +
      "Die Mitarbeitenden freuen sich [[über/auf#verb_praeposition]] jede Hilfe, denn das Wohl [[der/aller/unserer/dieser/ihrer#artikel]] Tiere steht für alle an erster Stelle. " +
      "Wer [[sich#reflexiv]] dafür interessiert, kann einfach vorbeikommen.",
    last: "Die Tür steht jeden Samstagvormittag offen.",
    note: "konzessiver Nebensatz, Relativpronomen im Nominativ Plural, Relativsatz mit Präposition, angewiesen auf, Vergleich mit wie, irrealer Wunsch im Konjunktiv II, Passiv im Präteritum, sich freuen über, Genitiv Plural, Reflexivpronomen.",
  }),
  openCloze(LEVEL, "HARD", {
    title: "Das Ende der Postkarte",
    first: "Früher gehörte die Postkarte zu jedem Urlaub, heute wird sie immer seltener verschickt.",
    body:
      "Die meisten Reisenden schicken stattdessen Fotos per Handy, [[was#relativsatz.was]] schneller und billiger ist. " +
      "Ein Grund [[dafür/hierfür#praepositionaladverb]] ist, dass Nachrichten innerhalb von Sekunden ankommen. " +
      "Eine Karte aus Spanien braucht [[dagegen/hingegen/jedoch/aber/allerdings/wiederum/indes/indessen/demgegenüber#konnektor]] oft mehr als eine Woche. " +
      "Die Zahl [[der/an/aller#artikel]] verschickten Karten sinkt seit Jahren. " +
      "Viele Verlage haben neue Motive entwickelt, [[die/welche#relativsatz]] man selbst gestalten kann. " +
      "Auf manchen Karten [[wird/ist#passiv.praesens]] heute zusätzlich ein QR-Code gedruckt, der zu einem Video führt. " +
      "Sammler schätzen vor allem handgeschriebene Grüße, [[deren#relativsatz]] Wert für sie weit über dem Preis einer Briefmarke liegt. " +
      "Viele halten [[an#verb_praeposition]] dieser Tradition fest, denn ohne diese Karten [[wäre#konjunktiv2.vergangenheit]] manche Reise nur halb so schön gewesen. " +
      "[[Trotz/Ungeachtet/Inmitten#praeposition]] der digitalen Konkurrenz bleibt der Briefkasten für viele ein Ort der Vorfreude.",
    last: "Und gerade das macht die Postkarte für sie unersetzlich.",
    note: "weiterführender Relativsatz mit was, Präpositionaladverb, Konnektor des Gegensatzes, Genitiv Plural, Relativpronomen im Akkusativ Plural, Passiv Präsens, Relativpronomen im Genitiv, festhalten an, Konjunktiv II der Vergangenheit, trotz + Genitiv.",
  }),
];

const grammar: SeedBankPart = {
  stimuli: [],
  items: [grammarCTest, grammarCTest2, grammarCTest3, ...grammarItems, ...grammarTexts, ...grammarSprachbausteine, ...grammarOpen],
};

// ================================================================ READING

type RSkill = "gist" | "detail" | "inference" | "vocabulary" | "structure";

function readingText(slug: string, title: string, topic: string, body: string): SeedStimulus {
  return { key: `v2-r-b2-${slug}`, section: "READING", level: LEVEL, title, topic, body: body.trim() };
}

function forText(stimulus: SeedStimulus) {
  const base = (skill: RSkill, within: Within, prompt: string, explanation: string) => ({
    section: "READING" as const,
    level: LEVEL,
    skillTag: `reading.${skill}`,
    within,
    stimulusKey: stimulus.key,
    prompt,
    explanation,
  });
  return {
    choice: (
      skill: RSkill,
      within: Within,
      prompt: string,
      options: [string, string, string, string],
      correct: Pos,
      explanation: string,
    ): SeedItem => ({ ...base(skill, within, prompt, explanation), type: "SINGLE_CHOICE", ...choiceContent(options, correct) }),
    tfng: (
      skill: RSkill,
      within: Within,
      statements: Array<[string, TfngValue]>,
      explanation: string,
      prompt = READING_RFN,
    ): SeedItem => ({ ...base(skill, within, prompt, explanation), type: "TRUE_FALSE_NG", ...tfngContent(statements) }),
    match: (
      skill: RSkill,
      within: Within,
      prompt: string,
      left: string[],
      right: string[],
      pairs: number[],
      explanation: string,
    ): SeedItem => ({ ...base(skill, within, prompt, explanation), type: "MATCHING", ...matchContent(left, right, pairs) }),
  };
}

// ---------------------------------------------------------------- Text 1: opinion set

const rViertage = readingText(
  "viertagewoche",
  "Forum: Vier Tage arbeiten, drei Tage frei?",
  "Arbeit: Arbeitszeitmodelle",
  `
Ein Wirtschaftsmagazin hat seine Leserinnen und Leser gefragt: Ist die Vier-Tage-Woche ein Modell für alle? Hier sind fünf Antworten.

Selin K., Teamleiterin in einem Softwareunternehmen
Wir haben die Vier-Tage-Woche in meinem Team ein halbes Jahr lang getestet. Das Ergebnis hat mich überrascht: Die Arbeitsleistung ist gleich geblieben, die Krankmeldungen sind sogar zurückgegangen. Allerdings mussten wir vorher jede regelmäßige Besprechung auf den Prüfstand stellen und viele davon streichen. Meine Erfahrung ist: Das Modell funktioniert nur, wenn eine Firma ihre Leute an den Ergebnissen misst und nicht an den Stunden, die sie am Schreibtisch sitzen.

Jonas M., Inhaber einer Tischlerei mit sechs Beschäftigten
In großen Büros mag das klappen, in einem Handwerksbetrieb wie meinem sieht es anders aus. Unsere Kundschaft erwartet, dass wir an fünf Tagen erreichbar sind und Aufträge pünktlich fertig werden. Dafür bräuchte ich mindestens zwei zusätzliche Fachkräfte. Wir suchen aber schon seit über einem Jahr eine weitere Tischlerin oder einen Tischler, bisher ohne Erfolg. Solange sich daran nichts ändert, kann ich meinem Team diesen Wunsch leider nicht erfüllen.

Amira H., Berufseinsteigerin im Marketing
Ich finde die Idee grundsätzlich gut, denn mit einem freien Tag mehr könnte ich endlich meine Weiterbildung abschließen. Trotzdem sollte man nicht so tun, als ob alle das Gleiche wollten. Manche Kolleginnen arbeiten lieber an fünf kürzeren Tagen, weil zehn Stunden am Stück für sie zu anstrengend sind. Ich wünsche mir deshalb, dass jede und jeder selbst wählen kann, statt dass ein Modell für die ganze Belegschaft vorgeschrieben wird.

Piotr W., Personalreferent bei einem Versicherungsunternehmen
Seit wir die Vier-Tage-Woche in unseren Stellenanzeigen nennen, bekommen wir deutlich mehr Bewerbungen. Für die Personalgewinnung ist das also ein echter Vorteil. Ich beobachte aber auch etwas, das mir Sorgen macht: Einige Kolleginnen und Kollegen lesen am freien Freitag trotzdem ihre E-Mails oder nehmen an Videokonferenzen teil, „nur kurz“, wie sie sagen. Wenn das zur Gewohnheit wird, hat am Ende niemand etwas gewonnen.

Lena S., Verkäuferin in einem Möbelhaus
Bei uns im Handel wird ohnehin im Schichtsystem gearbeitet. Eine Vier-Tage-Woche würde für mich bedeuten, dass ich an diesen vier Tagen deutlich länger im Geschäft stehe. Am Gehalt würde sich zwar nichts ändern, aber nach acht Stunden auf den Beinen bin ich jetzt schon müde. Viel wichtiger als ein zusätzlicher freier Tag wäre mir, dass die Dienstpläne früher feststehen und nicht ständig kurzfristig geändert werden.
`,
);

const r1 = forText(rViertage);
const rViertageItems: SeedItem[] = [
  r1.match("gist", "HARD",
    "Lesen Sie die Beiträge der fünf Personen. Wer sagt was? Ordnen Sie jeder Aussage eine Person zu. Eine Person passt zu keiner Aussage.",
    [
      "Diese Person hält eine einheitliche Regelung für alle im Betrieb für den falschen Weg.",
      "Diese Person sieht kritisch, dass manche den zusätzlichen freien Tag trotzdem dienstlich nutzen.",
      "Diese Person macht den Erfolg des Modells davon abhängig, woran die Leistung gemessen wird.",
      "Diese Person kann dem Wunsch der Belegschaft nicht nachkommen, solange geeignete Bewerber fehlen.",
    ],
    ["Selin K.", "Jonas M.", "Amira H.", "Piotr W.", "Lena S."],
    [3, 4, 1, 2],
    "Amira: Jede und jeder soll wählen können, kein Modell für alle. Piotr: Mails und Videokonferenzen am freien Freitag. Selin: Messen an Ergebnissen statt an Stunden. Jonas: findet seit über einem Jahr keine Fachkraft. Lena passt zu keiner Aussage (sie wünscht sich verlässliche Dienstpläne)."),
  r1.choice("inference", "MID",
    "Welche Haltung hat Lena S. zur Vier-Tage-Woche?",
    [
      "Sie lehnt sie ab, weil sie befürchtet, dass sich das Modell negativ auf ihr Gehalt auswirkt.",
      "Sie ist skeptisch, weil die Arbeitstage im Geschäft dadurch noch länger würden, als sie jetzt sind.",
      "Sie befürwortet sie grundsätzlich, verlangt aber zuerst gerechter verteilte Schichten im Geschäft.",
      "Sie ist begeistert, weil ein zusätzlicher freier Tag ihr deutlich mehr Zeit zur Erholung ließe.",
    ], 1,
    "Lena wäre schon nach acht Stunden müde und müsste an vier Tagen länger arbeiten; das Gehalt bliebe laut Text gleich. Verlässliche Dienstpläne sind ihr wichtiger als ein freier Tag, sie macht sie aber nicht zur Bedingung."),
  r1.choice("vocabulary", "EASY",
    "Selin schreibt: „Allerdings mussten wir vorher jede regelmäßige Besprechung auf den Prüfstand stellen.“ Was bedeutet „auf den Prüfstand stellen“ hier?",
    ["kritisch auf Sinn prüfen", "endgültig abschaffen", "schriftlich festhalten", "für alle sichtbar machen"], 0,
    "„auf den Prüfstand stellen“ = genau prüfen, ob etwas noch sinnvoll ist. Das Streichen ist erst die Folge der Prüfung („viele davon streichen“)."),
  r1.tfng("detail", "MID",
    [
      ["Selins Team hat nach dem Test beschlossen, die Vier-Tage-Woche dauerhaft einzuführen.", "NG"],
      ["Piotr W. sieht den Nutzen der Vier-Tage-Woche für sein Unternehmen vor allem bei den Krankmeldungen.", "F"],
      ["Selins Team hat während der Testphase nicht weniger geleistet als vorher.", "R"],
    ],
    "1: Ob Selins Team das Modell behält, wird nicht gesagt. 2: Der Vorteil, den Piotr nennt, sind mehr Bewerbungen; die geringeren Krankmeldungen berichtet Selin. 3: „Die Arbeitsleistung ist gleich geblieben.“"),
];

// ---------------------------------------------------------------- Text 2: article

const rMicrolearning = readingText(
  "microlearning",
  "Lernen in kleinen Portionen",
  "Aus- und Weiterbildung: digitales Lernen im Beruf",
  `
Fünf Minuten in der Straßenbahn, zehn Minuten nach der Mittagspause: Immer mehr Unternehmen setzen bei der Weiterbildung ihrer Beschäftigten auf sogenanntes Microlearning. Statt zwei Tage in einem Seminarraum zu verbringen, bearbeiten die Mitarbeitenden kurze Lerneinheiten am Smartphone oder Laptop, oft nur wenige Minuten lang. Die Idee klingt verlockend: Lernen soll sich nahtlos in den Arbeitsalltag einfügen, ohne dass jemand für längere Zeit am Arbeitsplatz fehlt.

Die Bildungsforscherin Miriam Altun beobachtet den Trend seit einigen Jahren. „Kurze Einheiten haben einen klaren Vorteil“, sagt sie. „Wer neues Wissen in Abständen wiederholt, behält es nachweislich länger als jemand, der alles an einem einzigen Tag aufnimmt.“ Dieses Prinzip des verteilten Lernens sei in der Gedächtnisforschung gut belegt. Allerdings warnt Altun davor, Microlearning als Wundermittel zu betrachten. Für überschaubare Inhalte, etwa neue Sicherheitsvorschriften oder die Funktionen einer Software, eigne es sich hervorragend. Komplexe Fähigkeiten wie Verhandlungsführung oder der Umgang mit Konflikten im Team ließen sich dagegen kaum in Fünf-Minuten-Häppchen vermitteln. „Dafür braucht man Übung, Rückmeldung und den Austausch mit anderen.“

Auch in der Praxis zeigt sich ein gemischtes Bild. Ein mittelständischer Logistikbetrieb hat vor zwei Jahren alle Pflichtschulungen auf eine Lern-App umgestellt. Die Personalleiterin zieht eine überwiegend positive Bilanz: Die Teilnahmequote sei deutlich gestiegen, und die Kosten für Reisen und Seminarräume seien gesunken. Gleichzeitig räumt sie ein, dass einige Beschäftigte anfangs Schwierigkeiten mit der Technik gehabt hätten. Das Unternehmen bietet deshalb inzwischen Sprechstunden an, in denen sich Kolleginnen und Kollegen gegenseitig helfen.

Kritisch sehen manche Gewerkschaften eine andere Entwicklung. Wenn Lernen jederzeit und überall möglich ist, verschwimmt die Grenze zwischen Arbeitszeit und Freizeit. „Es darf nicht passieren, dass Beschäftigte ihre Schulungen abends auf dem Sofa erledigen, weil im Arbeitsalltag keine Zeit dafür bleibt“, heißt es in einer Stellungnahme. Lernzeit müsse als Arbeitszeit gelten.

Altun teilt diese Sorge zumindest teilweise. Entscheidend sei, ob Unternehmen ihren Beschäftigten tatsächlich Freiräume zum Lernen schaffen. „Eine App allein verändert noch keine Lernkultur“, sagt sie. Am erfolgreichsten seien Betriebe, die kurze digitale Einheiten mit gelegentlichen Treffen vor Ort verbinden, bei denen das Gelernte angewendet und besprochen wird. So entstehe eine Mischung, die sowohl flexibel als auch nachhaltig sei.

Für die Beschäftigten selbst lohnt sich ein genauer Blick auf das Angebot. Wer eine Lern-App nutzt, sollte prüfen, ob die Inhalte wirklich zur eigenen Tätigkeit passen und ob die Lernzeit vom Arbeitgeber anerkannt wird. Denn auch wenige Minuten summieren sich: Bei täglicher Nutzung kommen im Jahr schnell mehr als zwanzig Stunden zusammen.
`,
);

const r2 = forText(rMicrolearning);
const rMicrolearningItems: SeedItem[] = [
  r2.choice("gist", "MID",
    "Welche Aussage fasst die Position von Miriam Altun am besten zusammen?",
    [
      "Kurze digitale Lerneinheiten sind bei fast allen Inhalten wirksamer als ein klassisches Seminar.",
      "Wissen aus kurzen Einheiten bleibt kaum im Gedächtnis, weshalb man Seminare vorziehen sollte.",
      "Microlearning passt gut zu überschaubaren Inhalten, ersetzt aber nicht jede andere Lernform.",
      "Microlearning wird Seminare in absehbarer Zeit vollständig ersetzen, weil es Kosten spart.",
    ], 2,
    "Altun nennt Vorteile (verteiltes Lernen), warnt aber vor dem „Wundermittel“ und empfiehlt eine Mischung mit Treffen vor Ort. Die übrigen Optionen übertreiben oder kehren ihre Aussage um."),
  r2.choice("detail", "EASY",
    "Warum bietet der Logistikbetrieb Sprechstunden an?",
    [
      "Weil die Gewerkschaft verlangt hatte, dass Lernzeit als Arbeitszeit anerkannt wird.",
      "Weil nach der Umstellung auf die App weniger Beschäftigte an den Pflichtschulungen teilnahmen.",
      "Weil die Kosten für Seminarräume und Reisen trotz der App weiter gestiegen waren.",
      "Weil manche Beschäftigte anfangs Probleme mit der Technik der neuen Lern-App hatten.",
    ], 3,
    "Einige Beschäftigte hatten anfangs Schwierigkeiten mit der Technik, „deshalb“ gibt es Sprechstunden. Die Forderung der Gewerkschaften steht an anderer Stelle; Teilnahmequote und Kosten haben sich laut Text positiv entwickelt."),
  r2.choice("inference", "HARD",
    "Wozu dient der Hinweis auf mehr als zwanzig Stunden im Jahr am Ende des Textes?",
    [
      "Er belegt, dass tägliches Lernen mit der App für einen sicheren Lernerfolg ausreicht.",
      "Er zeigt, dass auch kurze Einheiten viel Zeit ergeben und die Anerkennung der Lernzeit deshalb wichtig ist.",
      "Er erklärt, warum klassische Seminare mit mehr als zwanzig Stunden pro Jahr überflüssig werden.",
      "Er soll zeigen, dass Beschäftigte ihre Lernzeit meist freiwillig in der Freizeit verbringen.",
    ], 1,
    "Der Satz begründet („Denn“) den Rat, die Anerkennung der Lernzeit zu prüfen: Wenige Minuten summieren sich zu über zwanzig Stunden im Jahr. Zum Lernerfolg, zu Seminaren oder zur Freiwilligkeit sagt der Text hier nichts."),
  r2.tfng("detail", "MID",
    [
      ["Nach Aussage der Forscherin bleibt Wissen besser im Gedächtnis, wenn man es mehrfach in zeitlichem Abstand auffrischt.", "R"],
      ["Laut Altun eignet sich Microlearning besonders gut, um den Umgang mit Konflikten im Team zu üben.", "F"],
      ["Der Logistikbetrieb will die Lern-App künftig auch für freiwillige Fortbildungen nutzen.", "NG"],
      ["Die Gewerkschaften befürchten, dass Schulungen in die Freizeit der Beschäftigten verlagert werden könnten.", "R"],
    ],
    "1: verteiltes Lernen, „behält es nachweislich länger“. 2: Komplexe Fähigkeiten wie der Umgang mit Konflikten lassen sich laut Altun kaum in Häppchen vermitteln. 3: Pläne des Betriebs für die App werden nicht genannt. 4: „Schulungen abends auf dem Sofa“, Lernzeit soll Arbeitszeit sein."),
];

// ---------------------------------------------------------------- Text 3: sentence-gap text

const rPendeln = readingText(
  "fahrgemeinschaft",
  "Gemeinsam zur Arbeit",
  "Mobilität: Pendeln und Fahrgemeinschaften",
  `
Jeden Morgen dasselbe Bild: Im Berufsverkehr sitzen Tausende Menschen allein in ihren Autos, und neben ihnen bleibt der Beifahrersitz leer. Dabei wären Fahrgemeinschaften eine naheliegende Alternative. [Lücke 1] Trotzdem fahren nur wenige Beschäftigte regelmäßig gemeinsam zur Arbeit.

Woran liegt das? Eine Umfrage unter Pendlerinnen und Pendlern liefert einige Antworten. Am häufigsten nannten die Befragten unterschiedliche Arbeitszeiten. [Lücke 2] Wer dagegen feste Dienstzeiten hat, findet leichter jemanden mit demselben Weg.

Ein zweiter Grund ist überraschend persönlich: Viele schätzen die Fahrt im eigenen Auto als Zeit für sich. Sie hören Musik, telefonieren oder denken in Ruhe über den Tag nach. [Lücke 3] Das hat ein Pilotprojekt in einem Gewerbegebiet gezeigt, bei dem Beschäftigte mehrerer Firmen über eine gemeinsame App Mitfahrgelegenheiten suchen konnten. Nach einigen Wochen gaben viele Teilnehmende an, die Gespräche während der Fahrt als angenehm zu empfinden.

Damit solche Angebote funktionieren, müssen allerdings auch die Arbeitgeber mitmachen. [Lücke 4] Manche Unternehmen reservieren die besten Parkplätze direkt vor dem Eingang für Fahrgemeinschaften, andere garantieren eine Heimfahrt mit dem Taxi, falls die Fahrerin oder der Fahrer einmal unerwartet länger arbeiten muss. Solche Maßnahmen kosten wenig, nehmen den Beschäftigten aber eine wichtige Sorge.
`,
);

const r3 = forText(rPendeln);
const rPendelnItems: SeedItem[] = [
  r3.match("structure", "HARD",
    "Lesen Sie den Text. Vier Sätze fehlen. Welcher Satz passt in welche Lücke? Jeder Satz passt nur einmal. Zwei Sätze passen nicht.",
    ["Lücke 1", "Lücke 2", "Lücke 3", "Lücke 4"],
    [
      "Diese Vorteile kennen allerdings die wenigsten Pendlerinnen und Pendler.",
      "Viele fürchten außerdem, im Auto zum Gespräch mit Fremden gezwungen zu sein, doch diese Sorge ist oft unbegründet.",
      "Wer zu zweit oder zu dritt fährt, spart Geld, entlastet die Straßen und schont die Umwelt.",
      "Sie können Anreize schaffen, die den Beschäftigten das gemeinsame Fahren erleichtern.",
      "Viele Pendler haben dafür allerdings gar keine Zeit, weil sie morgens früh mit der Arbeit beginnen.",
      "Wer im Schichtdienst oder mit flexiblen Zeiten arbeitet, weiß morgens oft noch nicht, wann er abends heimfährt.",
    ],
    [3, 6, 2, 4],
    "1: Vorteile, danach „Trotzdem“. 2: erklärt das Problem unterschiedlicher Zeiten, Kontrast „Wer dagegen feste Dienstzeiten hat“. 3: „Das hat ein Pilotprojekt gezeigt“ bezieht sich auf die unbegründete Sorge vor Gesprächen. 4: „Sie“ = die Arbeitgeber, leitet zu den Beispielen über. Der Satz mit „Diese Vorteile“ passt in keine Lücke, weil vorher keine Vorteile genannt werden; der Zeit-Satz hat keinen Bezug zu „Wer dagegen feste Dienstzeiten hat“."),
  r3.choice("detail", "EASY",
    "Was war laut Umfrage der häufigste Grund, nicht in einer Fahrgemeinschaft zu fahren?",
    [
      "Viele Beschäftigte möchten die Fahrt im Auto als Zeit für sich nutzen, ohne jemanden zu treffen.",
      "Am Arbeitsplatz gibt es für Fahrgemeinschaften zu wenige reservierte Parkplätze in der Nähe.",
      "Die Beschäftigten beginnen und beenden ihre Arbeit zu sehr unterschiedlichen Zeiten.",
      "Der Weg zur Arbeit ist für die meisten Befragten für eine gemeinsame Fahrt zu weit.",
    ], 2,
    "„Am häufigsten nannten die Befragten unterschiedliche Arbeitszeiten.“ Die Zeit für sich ist der zweite Grund, Parkplätze werden nur als Maßnahme einiger Arbeitgeber genannt, zur Entfernung steht nichts im Text."),
  r3.choice("vocabulary", "MID",
    "Was bedeutet „naheliegend“ im ersten Absatz?",
    [
      "räumlich in der Nähe gelegen und leicht erreichbar",
      "als Lösung offensichtlich und leicht zu erkennen",
      "nur für kurze Zeit nutzbar und deshalb unsicher",
      "mit hohen Kosten und viel Aufwand verbunden",
    ], 1,
    "„naheliegend“ = sich als Lösung anbietend, offensichtlich. Die wörtliche räumliche Bedeutung ist der typische Fehlschluss."),
  r3.tfng("detail", "MID",
    [
      ["An dem Pilotprojekt beteiligten sich Beschäftigte aus einem einzelnen Unternehmen im Gewerbegebiet.", "F"],
      ["Nach einigen Wochen bewerteten viele Teilnehmende die Gespräche im Auto positiv.", "R"],
      ["Manche Arbeitgeber sorgen dafür, dass Mitfahrende sicher heimkommen, auch wenn die Fahrerin oder der Fahrer länger bleiben muss.", "R"],
      ["Manche Unternehmen reservieren für Fahrgemeinschaften Parkplätze am Rand des Betriebsgeländes.", "F"],
    ],
    "1: „Beschäftigte mehrerer Firmen“. 2: „die Gespräche ... als angenehm zu empfinden“. 3: Taxi-Heimfahrt. 4: Die Parkplätze liegen „direkt vor dem Eingang“, nicht am Rand des Geländes."),
];

// ---------------------------------------------------------------- Text 4: rules

const rCoworking = readingText(
  "coworking-regeln",
  "Nutzungsbedingungen im Coworking-Space",
  "Arbeit: Regeln am Arbeitsplatz",
  `
Willkommen im Coworking-Space! Damit sich alle bei uns wohlfühlen, bitten wir Sie, die folgenden Regeln zu beachten.

Abschnitt 1
Mitglieder mit Monatskarte können die Räume rund um die Uhr nutzen. Mit einer Tageskarte ist der Zugang von 8 bis 20 Uhr möglich. Man betritt das Haus mit einer persönlichen Chipkarte, die nicht an andere Personen weitergegeben werden darf. Bei Verlust der Karte wird eine Gebühr von 25 Euro fällig.

Abschnitt 2
Feste Schreibtische sind Mitgliedern mit Monatskarte vorbehalten. Alle anderen Plätze im offenen Bereich können frei genutzt werden, sind aber am Ende des Tages vollständig zu räumen. Persönliche Gegenstände, die über Nacht liegen bleiben, werden von unserem Team eingesammelt und eine Woche lang am Empfang aufbewahrt.

Abschnitt 3
Die beiden Besprechungsräume können über unsere App für höchstens drei Stunden am Stück gebucht werden. Stornierungen sind bis 24 Stunden vor Beginn kostenlos; danach wird die Buchung voll berechnet. Bitte verlassen Sie den Raum so, wie Sie ihn vorgefunden haben.

Abschnitt 4
Telefonate und Videokonferenzen führen Sie bitte ausschließlich in den Telefonkabinen. Kurze Absprachen in normaler Lautstärke sind im offenen Bereich erlaubt. In der Ruhezone im ersten Stock sind Gespräche jeder Art zu vermeiden.

Abschnitt 5
Die Küche steht allen zur Verfügung, Kaffee und Tee sind im Preis enthalten. Benutztes Geschirr ist in die Spülmaschine zu stellen. Lebensmittel im Kühlschrank beschriften Sie bitte mit Namen und Datum, denn der Kühlschrank wird jeden Freitag geleert.
`,
);

const r4 = forText(rCoworking);
const rCoworkingItems: SeedItem[] = [
  r4.match("gist", "EASY",
    "Lesen Sie die Abschnitte 1 bis 5 und die Überschriften. Welche Überschrift passt zu welchem Abschnitt? Jede Überschrift passt nur einmal. Drei Überschriften bleiben übrig.",
    ["Abschnitt 1", "Abschnitt 2", "Abschnitt 3", "Abschnitt 4", "Abschnitt 5"],
    [
      "Beiträge und Rabatte für Mitglieder",
      "Plätze im offenen Bereich und Aufräumpflicht",
      "Mitgliedschaft beenden und Chipkarte zurückgeben",
      "Wann und womit man das Gebäude betreten darf",
      "Essen, Getränke und Geschirr",
      "Meetingräume buchen und absagen",
      "Besuch einladen und anmelden",
      "Wo man laut sprechen darf und wo nicht",
    ],
    [4, 2, 6, 8, 5],
    "Jeder Abschnitt hat genau ein Thema: Zugang (1), Plätze und liegen gebliebene Sachen (2), Buchung der Räume (3), Telefonate und Ruhezone (4), Küche (5). Beiträge, Kündigung und Besuch kommen im Text nicht vor; „Chipkarte“ und „Mitglieder“ kommen zwar in Abschnitt 1 und 2 vor, sind aber nicht deren Thema."),
  r4.choice("detail", "MID",
    "Was passiert mit Sachen, die über Nacht auf einem Platz im offenen Bereich liegen bleiben?",
    [
      "Das Team nimmt sie mit und bewahrt sie eine Woche lang am Empfang für die Besitzer auf.",
      "Sie bleiben liegen, bis die Mitglieder am nächsten Morgen wiederkommen und sie abholen.",
      "Sie werden in ein persönliches Fach gelegt, das nur mit der Chipkarte zu öffnen ist.",
      "Das Team schickt sie den Mitgliedern nach einer Woche per Post an die Wohnadresse.",
    ], 0,
    "Abschnitt 2: Das Team sammelt sie ein und bewahrt sie eine Woche am Empfang auf. Persönliche Fächer und Postversand werden nicht erwähnt."),
  r4.choice("inference", "HARD",
    "Herr Braun hat eine Tageskarte. Was ist für ihn nach den Regeln möglich?",
    [
      "um 21 Uhr noch an seinem Platz im offenen Bereich weiterarbeiten, wenn er leise bleibt",
      "sich einen festen Schreibtisch im Voraus für die ganze Woche reservieren",
      "in der Ruhezone im ersten Stock kurz mit einer Kundin telefonieren",
      "im offenen Bereich in normaler Lautstärke kurz etwas mit einer Kollegin absprechen",
    ], 3,
    "Kurze Absprachen in normaler Lautstärke sind im offenen Bereich für alle erlaubt (Abschnitt 4). Mit Tageskarte gilt der Zugang nur bis 20 Uhr, feste Schreibtische sind Monatskarten vorbehalten, in der Ruhezone sind Gespräche jeder Art zu vermeiden."),
];

// ---------------------------------------------------------------- Text 5: housing ads with a two-constraint matching

const rWohnungen = readingText(
  "wohnungsanzeigen",
  "Wohnungsanzeigen aus der Zeitung",
  "Wohnen: Anzeigen für Wohnungen und Zimmer",
  `
Anzeige A
Helle Zwei-Zimmer-Wohnung im Altbau, 58 m², dritter Stock ohne Aufzug, direkt am Hauptbahnhof. 780 Euro warm, Haustiere nach Absprache. Frei ab 1. Dezember, unbefristeter Vertrag.

Anzeige B
Zimmer (16 m²) in einer Vierer-WG in der Südstadt. 340 Euro warm mit Internet, Küche und Bad werden geteilt. Haustiere leider nicht möglich. Einzug sofort, unbefristet.

Anzeige C
Neubau mit Garten: drei Zimmer, 85 m², Erdgeschoss, ruhiger Vorort mit S-Bahn-Anschluss (25 Minuten bis zum Zentrum). 1.150 Euro kalt. Hunde und Katzen sind willkommen. Ab sofort frei.

Anzeige D
Möbliertes Apartment, 30 m², mitten in der Innenstadt, mit Aufzug und Waschmaschine im Haus. 650 Euro warm, Haustiere nicht gestattet. Mietvertrag befristet bis Ende Mai.

Anzeige E
Ruhige Wohnung in der Stadtmitte, 45 m², Souterrain, 520 Euro warm, Haustiere erlaubt. Kein Aufzug. Einzug ab 1. Januar, unbefristet.

Anzeige F
Zwei-Zimmer-Dachgeschosswohnung in der Innenstadt, 62 m², mit Balkon und Aufzug. 890 Euro warm. Keine Haustiere. Unbefristet, ab sofort.
`,
);

const r5 = forText(rWohnungen);
const rWohnungenItems: SeedItem[] = [
  r5.match("detail", "HARD",
    "Lesen Sie die Anzeigen A bis F. Welche Anzeige passt zu welcher Person? Beide Bedingungen müssen erfüllt sein. Jede Anzeige passt nur einmal. Zu einer Person passt keine Anzeige, eine Anzeige bleibt übrig.",
    [
      "Ein Gastdozent bleibt nur bis Ende Mai in der Stadt und möchte zentral wohnen, ohne selbst Möbel zu kaufen.",
      "Herr Vogt hat einen großen Hund und wünscht sich eine Wohnung mit eigenem Garten.",
      "Frau Köhler will mit ihrer Katze in der Stadtmitte wohnen und höchstens 600 Euro warm bezahlen.",
      "Herr Weber transportiert täglich schwere Kisten und sucht eine unbefristete Wohnung in der Innenstadt mit Aufzug.",
      "Frau Lehmann möchte so günstig wie möglich wohnen, am liebsten in einer WG, und sofort einziehen.",
      "Frau Neumann sucht für ihre Wohngemeinschaft eine Wohnung mit vier Zimmern, die ab sofort frei ist.",
    ],
    ["Anzeige A", "Anzeige B", "Anzeige C", "Anzeige D", "Anzeige E", "Anzeige F", "Keine Anzeige passt"],
    [4, 3, 5, 6, 2, 7],
    "Gastdozent: zentral + befristet + möbliert = D (A, E, F sind zentral, aber unbefristet und unmöbliert). Vogt: Hund + Garten = C (A erlaubt Tiere nur nach Absprache und hat keinen Garten, E hat keinen Garten). Köhler: Stadtmitte + Katze + höchstens 600 Euro = E (A kostet 780, D erlaubt keine Tiere). Weber: Innenstadt + Aufzug + unbefristet = F (D hat Aufzug, ist aber befristet; A hat keinen Aufzug). Lehmann: günstiges WG-Zimmer, sofort = B. Neumann: kein Angebot mit vier Zimmern, also „Keine Anzeige passt“. Anzeige A bleibt übrig."),
];

// ---------------------------------------------------------------- Text 6: news item

const rBibliothek = readingText(
  "bibliothek-abendoeffnung",
  "Stadtbibliothek länger geöffnet",
  "Kultur: Öffnungszeiten der Stadtbibliothek",
  `
Rheinfeld. Die Stadtbibliothek am Marktplatz bleibt ab Oktober an zwei Abenden pro Woche bis 22 Uhr geöffnet. Zunächst gilt die Regelung für ein halbes Jahr als Testphase, danach entscheidet der Stadtrat über eine Verlängerung.

Auslöser war eine Umfrage unter Nutzerinnen und Nutzern: Fast jede zweite befragte Person gab an, wegen langer Wege oder fester Arbeitszeiten nur selten vor 18 Uhr in die Bibliothek zu kommen. Am Donnerstag und Freitag stehen deshalb auch die Lesesäle im ersten Stock offen, die bisher um 19 Uhr schlossen. Das Ausleihen und Zurückgeben ist abends allerdings nur an den Automaten im Erdgeschoss möglich, weil das Personal weiterhin um 19 Uhr Feierabend hat.

Bibliotheksleiterin Marta Kowal rechnet damit, dass vor allem Studierende und Berufstätige das neue Angebot nutzen. Wer abends lernen möchte, sollte seinen Ausweis dabeihaben, da der Eingang nach 19 Uhr nur mit Karte geöffnet wird.
`,
);

const r6 = forText(rBibliothek);
const rBibliothekItems: SeedItem[] = [
  r6.choice("detail", "MID",
    "Was ist an den neuen langen Abenden möglich?",
    [
      "Man kann Medien auch am Schalter ausleihen, weil das Personal bis 22 Uhr im Haus bleibt.",
      "Man kann die Lesesäle nutzen, muss sich dafür aber vorher beim Personal anmelden.",
      "Man kann in den Lesesälen lernen, Bücher aber nur selbst an den Automaten ausleihen.",
      "Man kann nur im Erdgeschoss bleiben, weil die oberen Räume weiterhin um 19 Uhr schließen.",
    ], 2,
    "Die Lesesäle im ersten Stock bleiben offen; Ausleihe und Rückgabe gehen abends nur an den Automaten, weil das Personal um 19 Uhr geht. Eine Anmeldung wird nicht verlangt, nur die Karte für den Eingang."),
  r6.tfng("detail", "MID",
    [
      ["Die längeren Öffnungszeiten werden zunächst nur ausprobiert.", "R"],
      ["Während der Abendöffnung sind auch Veranstaltungen für Kinder geplant.", "NG"],
      ["Auslöser der neuen Abendöffnung war eine Umfrage unter den Mitarbeitenden der Bibliothek.", "F"],
    ],
    "1: Testphase für ein halbes Jahr. 2: Über Veranstaltungen sagt der Text nichts. 3: Die Umfrage lief unter Nutzerinnen und Nutzern, nicht unter dem Personal."),
];

// ---------------------------------------------------------------- Text 7: blog post

const rRadtour = readingText(
  "radtour-blog",
  "Blog: Meine erste mehrtägige Radtour",
  "Reisen: Radurlaub an der Mosel",
  `
Vorletzte Woche habe ich meine erste mehrtägige Radtour gemacht, und ich muss gestehen: Ich hatte die Strecke unterschätzt. Geplant waren 60 Kilometer pro Tag am Fluss entlang, flach, hieß es im Reiseführer. Flach war es auch, aber der Gegenwind vom zweiten Tag an hat mir die Freude ordentlich verdorben. Gerettet hat mich eine Pension in Zell, deren Wirtin mir ungefragt eine Thermoskanne Kaffee in die Satteltasche gepackt hat. „Den brauchen Sie heute“, sagte sie. Sie hatte recht.

Was ich anderen raten würde? Erstens: das Gepäck vorausschicken. Viele Unterkünfte bieten das für zehn bis fünfzehn Euro an, und ich hätte mir einen halben Tag Schweiß erspart. Zweitens: die Tagesetappen lieber kürzer planen, als man denkt. Ich wollte unbedingt jeden Abend in einer anderen Stadt schlafen, habe aber am Ende kaum etwas gesehen, weil ich nur zum Ziel gehetzt bin. Drittens: Der Zug ist kein Zeichen von Schwäche. Auf dem letzten Stück bin ich mit dem Regionalzug gefahren. Das war kein Problem, denn die Räder dürfen kostenlos mitfahren, und ich habe es keine Minute bereut.

Nächstes Jahr komme ich wieder, dann mit besserer Planung und, wenn ich Glück habe, mit Rückenwind.
`,
);

const r7 = forText(rRadtour);
const rRadtourItems: SeedItem[] = [
  r7.choice("gist", "MID",
    "Wie bewertet der Autor seine Tour im Rückblick?",
    [
      "Sie war anstrengender als gedacht, aber er möchte sie mit besserer Planung wiederholen.",
      "Sie war insgesamt eine Enttäuschung, deshalb will er künftig lieber mit dem Zug reisen.",
      "Sie verlief genau wie im Reiseführer beschrieben, nur die Unterkünfte waren zu teuer.",
      "Sie war so leicht, dass er nächstes Jahr eine deutlich längere Strecke fahren will.",
    ], 0,
    "Er hat die Strecke unterschätzt (Gegenwind), plant aber, mit besserer Planung wiederzukommen. Eine Enttäuschung, ein Verlauf „wie beschrieben“ oder eine leichte Tour werden nicht gesagt."),
  r7.choice("inference", "HARD",
    "Warum erwähnt der Autor die Wirtin der Pension in Zell?",
    [
      "Sie hat ihm geraten, seine Tagesetappen kürzer zu planen und mehr Pausen zu machen.",
      "Sie hat sein Gepäck zum nächsten Ziel vorausgeschickt und ihm so Zeit gespart.",
      "Ihre Pension war nach seiner Meinung die beste Unterkunft der gesamten Tour.",
      "Ihre kleine Geste hat ihm an einem besonders anstrengenden Tag sehr geholfen.",
    ], 3,
    "Die Wirtin packte ungefragt Kaffee ein, das „hat ihn gerettet“. Die Tipps zu Etappen und Gepäck gibt der Autor selbst; ein Urteil über die beste Unterkunft steht nicht im Text."),
];

// ---------------------------------------------------------------- Insertion 5 of 7 (three texts, one per form)

/** Gap row labels and the lettered sentences of an insertion task: five places, seven sentences, two spare. */
const INSERT_PROMPT =
  "Lesen Sie den Text. Fünf Sätze fehlen. Welcher Satz (A bis G) passt in welche Lücke (1 bis 5)? Jeder Satz passt nur einmal. Zwei Sätze passen nicht.";
const INSERT_ROWS = ["Lücke (1)", "Lücke (2)", "Lücke (3)", "Lücke (4)", "Lücke (5)"];
const insertTargets = (sentences: string[]) => sentences.map((s, i) => `${String.fromCharCode(65 + i)}: ${s}`);

const rImker = readingText(
  "stadtimker-dach",
  "Honig vom Hotelhochhaus",
  "Natur: Bienen in der Stadt",
  `
Auf dem Dach eines Hotels in der Innenstadt stehen zwölf weiße Holzkästen, aus denen es leise summt. Seit drei Jahren hält die Hobbyimkerin Carla Demir hier Bienen. (1) ________ Auf den Feldern gibt es nach der Rapsblüte nämlich oft wochenlang kaum Nahrung, in der Stadt dagegen blüht vom Frühjahr bis in den Herbst immer irgendwo etwas.

Viele Menschen glauben, dass Stadthonig nach Abgasen schmeckt. (2) ________ Der Grund dafür ist einfach: Die Bienen sammeln Nektar aus Blüten und nicht von der Straße.

Ein einfaches Hobby ist die Imkerei auf dem Dach trotzdem nicht. (3) ________ Deshalb besucht Carla Demir ihre Völker im Sommer täglich und spannt Planen über die Kästen.

Das Hotel hat von dem Projekt gleich zwei Vorteile. (4) ________ Außerdem steht der Honig jeden Morgen auf dem Frühstücksbüfett, und viele Gäste fragen, ob sie ein Glas kaufen können.

Carla Demir will ihre Imkerei im nächsten Jahr vergrößern. (5) ________ Ob das klappt, entscheidet sich im Frühjahr.
`,
);
const rBuecher = readingText(
  "buecherschrank-ecke",
  "Ein Schrank voller Bücher",
  "Kultur: offene Bücherschränke",
  `
In vielen Städten stehen an Straßenecken und vor Bahnhöfen offene Bücherschränke, aus denen jeder Bücher mitnehmen darf. (1) ________ Die Regeln sind bewusst einfach gehalten: Wer ein Buch gelesen hat, stellt es zurück oder legt ein anderes hinein.

Dass die Schränke meist ordentlich aussehen, ist kein Zufall. (2) ________ Sie räumen auf, sortieren Beschädigtes aus und achten darauf, dass alles trocken bleibt.

Ganz ohne Probleme geht es allerdings nicht. (3) ________ In solchen Fällen helfen kleine Schilder, die erklären, was erwünscht ist.

Viele Nutzerinnen und Nutzer greifen zu Büchern, die sie sich nie gekauft hätten. (4) ________ Deshalb sehen manche Stadtbibliotheken die Schränke eher als willkommene Ergänzung denn als Konkurrenz.

Im nächsten Jahr sollen drei weitere Schränke dazukommen. (5) ________ Dafür hat die Stadt bereits einen Zuschuss bewilligt.
`,
);
const rSchlaf = readingText(
  "teenager-schlaf",
  "Warum Teenager morgens müde sind",
  "Gesundheit: Schlaf und Jugendliche",
  `
Um sieben Uhr morgens sitzen viele Jugendliche mit schweren Augen in der Schule, und Erwachsene erklären das gern mit einem Satz: zu spät ins Bett gegangen. (1) ________ In der Pubertät verschiebt sich nämlich die innere Uhr um etwa zwei Stunden nach hinten.

Das Hormon Melatonin, das müde macht, wird bei Jugendlichen abends später ausgeschüttet als bei Kindern. (2) ________ Wer um elf Uhr noch hellwach ist, handelt also nicht unvernünftig, sondern folgt seiner Biologie.

Der Unterricht beginnt aber an den meisten Schulen um acht Uhr oder früher. (3) ________ Die Folgen zeigen sich vor allem in der Konzentration am Vormittag.

Einige Schulen haben den Beginn deshalb auf neun Uhr verschoben. (4) ________ Auch die Noten verbesserten sich leicht, und weniger Jugendliche meldeten sich krank.

Für Eltern bedeutet das: Strenge Schlafenszeiten helfen wenig. (5) ________ Dazu gehört ein abgedunkeltes Zimmer und, so schwer es fällt, ein Handy, das nachts nicht neben dem Bett liegt.
`,
);

const rIm1 = forText(rImker);
const rIm2 = forText(rBuecher);
const rIm3 = forText(rSchlaf);
const insertionItems: SeedItem[] = [
  rIm1.match("structure", "MID", INSERT_PROMPT, INSERT_ROWS,
    insertTargets([
      "Wer Honig kaufen möchte, sollte auf das Etikett und das Siegel achten.",
      "Zum einen bestäuben die Bienen die Pflanzen auf der Terrasse, die dadurch deutlich mehr Früchte tragen.",
      "Das überrascht viele: In der Stadt geht es Bienen oft besser als auf dem Land.",
      "Im Winter bleiben die Bienen in ihren Kästen und leben von ihren Vorräten.",
      "Auf der Dachfläche wird es im Sommer so heiß, dass die Völker ohne Schutz kaum überleben würden.",
      "Dafür sucht sie jetzt weitere Dächer in der Nachbarschaft.",
      "Messungen in mehreren Städten haben jedoch gezeigt, dass der Honig nicht stärker belastet ist als Honig vom Land.",
    ]),
    [3, 7, 5, 2, 6],
    "1: „nämlich“ begründet die Aussage über Stadt und Land. 2: Gegensatz („jedoch“) zur Befürchtung, „Der Grund dafür“ erklärt das Messergebnis. 3: Hitze auf dem Dach, „Deshalb ... täglich“. 4: „Zum einen“ wird von „Außerdem“ fortgesetzt. 5: „Dafür“ bezieht sich auf die geplante Vergrößerung. Die Sätze über Etikett und Winter haben keinen Bezug zu den Nachbarsätzen."),
  rIm1.choice("detail", "EASY",
    "Warum finden Bienen in der Stadt oft mehr Nahrung als auf den Feldern?",
    [
      "In der Stadt gibt es keine Rapsfelder, die den Bienen den Platz wegnehmen.",
      "Städtische Imker füttern ihre Bienen zusätzlich mit selbst gemachtem Zuckerwasser.",
      "In der Stadt gibt es über viele Monate hinweg ständig blühende Pflanzen.",
      "Auf dem Land halten die Imker deutlich weniger Völker als in der Stadt.",
    ], 2,
    "Auf den Feldern gibt es nach der Rapsblüte oft wochenlang kaum Nahrung, in der Stadt blüht dagegen von Frühjahr bis Herbst immer irgendwo etwas. Die anderen Gründe stehen nicht im Text."),
  rIm2.match("structure", "HARD", INSERT_PROMPT, INSERT_ROWS,
    insertTargets([
      "Wer einen besonders wertvollen Band findet, kann ihn von der Stadtbibliothek schätzen lassen.",
      "Manchmal landen dort aber auch kaputte Elektrogeräte oder alte Zeitschriften.",
      "Kinderbücher sind meist schnell vergriffen, Fachbücher bleiben dagegen lange stehen.",
      "Eine Gebühr, einen Ausweis oder eine Leihfrist gibt es dabei nicht.",
      "Einer davon soll in einer ausgedienten Telefonzelle entstehen.",
      "Fast jeder Schrank hat Paten, die ihn regelmäßig kontrollieren.",
      "Einer Befragung zufolge ist die Mehrheit von ihnen zugleich Mitglied einer Bibliothek.",
    ]),
    [4, 6, 2, 7, 5],
    "1: „Die Regeln sind bewusst einfach“ knüpft an das Fehlen von Gebühr, Ausweis und Frist an. 2: „Sie“ in der Folge sind die Paten. 3: „In solchen Fällen“ meint den Müll im Schrank. 4: Weil viele Nutzer auch Bibliotheksmitglieder sind, gibt es keine Konkurrenz („Deshalb“). 5: „Einer davon“ gehört zu den drei neuen Schränken, „Dafür“ nennt den Zuschuss. Die Sätze über den wertvollen Band und über Kinderbücher haben keinen Anschluss."),
  rIm2.choice("detail", "MID",
    "Was hilft, wenn Dinge im Schrank landen, die nicht hineingehören?",
    [
      "Die Paten schließen den Schrank dauerhaft ab, bis er gereinigt ist.",
      "Hinweisschilder zeigen, was in den Schrank gelegt werden darf.",
      "Die Stadt entfernt jeden Schrank, in dem Müll gefunden wird.",
      "Nutzer zahlen eine kleine Gebühr, wenn sie etwas hineinlegen.",
    ], 1,
    "„In solchen Fällen helfen kleine Schilder, die erklären, was erwünscht ist.“ Abschließen, Entfernen und Gebühren kommen im Text nicht vor (Gebühren gibt es ausdrücklich nicht)."),
  rIm3.match("structure", "MID", INSERT_PROMPT, INSERT_ROWS,
    insertTargets([
      "Wichtiger ist, dass das Schlafzimmer ein Ort der Ruhe bleibt.",
      "Erwachsene brauchen im Durchschnitt sieben bis acht Stunden Schlaf pro Nacht.",
      "Die Schlafforschung sieht das inzwischen differenzierter.",
      "Nach dem Wechsel schliefen die Jugendlichen im Durchschnitt fast eine Stunde länger pro Nacht.",
      "Viele Sportvereine legen ihre Trainingszeiten deshalb auf den späten Nachmittag.",
      "Viele Jugendliche können deshalb vor Mitternacht schlicht nicht einschlafen, selbst wenn sie es versuchen.",
      "Studien zufolge schlafen sie dadurch an Schultagen im Schnitt ein bis zwei Stunden weniger, als sie bräuchten.",
    ]),
    [3, 6, 7, 4, 1],
    "1: „differenzierter“ wird durch „nämlich“ begründet. 2: „deshalb“ folgt aus dem späten Melatonin. 3: „sie“ sind die Jugendlichen, „Die Folgen“ nennt die Wirkung des frühen Unterrichts. 4: „Auch die Noten“ setzt eine erste Verbesserung voraus. 5: „Wichtiger ist“ vergleicht mit den Schlafenszeiten, „Dazu“ führt es aus. Die Sätze über Erwachsene und Sportvereine passen zu keinem Nachbarsatz."),
  rIm3.choice("detail", "MID",
    "Was hat sich an den Schulen verbessert, die den Unterrichtsbeginn nach hinten verlegten?",
    [
      "Die Jugendlichen gingen früher ins Bett und schliefen weniger lang.",
      "Die Leistungen stiegen leicht, und es gab weniger Krankmeldungen.",
      "Die Eltern bestimmten die Schlafenszeiten nun streng und gemeinsam.",
      "Die Unterrichtsstunden wurden kürzer, damit der Tag früher endete.",
    ], 1,
    "Nach dem Wechsel wurden die Noten leicht besser und weniger Jugendliche meldeten sich krank. Die Schlafenszeiten werden im Text sogar als wenig hilfreich genannt."),
];

// ---------------------------------------------------------------- Opinion matching (comments under an article)

const OPINION_PROMPT =
  "Lesen Sie die Beiträge der vier Personen. Wer sagt was? Ordnen Sie jeder Aussage eine Person zu. Eine Aussage passt zu keiner der vier Personen.";

const rTempo = readingText(
  "kommentare-tempolimit",
  "Kommentare: Tempolimit auf Autobahnen?",
  "Verkehr: Tempolimit auf Autobahnen",
  `
Unter einem Zeitungsartikel zum Thema „Tempolimit auf Autobahnen?“ haben Leserinnen und Leser kommentiert.

Heike R.
Ich fahre jeden Tag fünfzig Kilometer zur Arbeit und mag es, wenn es zügig vorangeht. Aber im letzten Winter wäre ich im Nebel fast in ein Stauende gefahren, bei Tempo hundertvierzig. Seitdem sehe ich das anders: Ein festes Limit würde nur wenige Minuten kosten, und im Gegenzug fährt der ganze Verkehr gleichmäßiger.

Dirk F.
Ein einheitliches Limit für das ganze Land halte ich für zu grob. Nachts auf einer leeren Strecke ist hundertdreißig sinnvoll, bei Regen oder in Baustellen dagegen viel zu schnell. Besser wären elektronische Schilder, die das erlaubte Tempo je nach Wetter und Verkehr anpassen. Dann würden die Regeln auch eher akzeptiert.

Mirjam T.
Ich glaube, dass die Debatte vom eigentlichen Problem ablenkt. Ein Limit würde den Ausstoß von Abgasen nur geringfügig senken. Wer wirklich etwas für Klima und Sicherheit tun will, sollte das Geld lieber in bessere Bahnverbindungen stecken, damit weniger Leute überhaupt das Auto nehmen müssen.

Jonas B.
Es gibt längst viele Begrenzungen, an die sich kaum jemand hält. Mehr Schilder bringen also nichts. Ich wünsche mir, dass vorhandene Regeln endlich ernst genommen werden: mehr Kontrollen, auch mit Blitzern an unauffälligen Stellen, und spürbare Strafen für Raser.
`,
);
const rBargeld = readingText(
  "kommentare-bargeld",
  "Kommentare: Nur noch Kartenzahlung?",
  "Alltag: Bargeld und Kartenzahlung",
  `
Ein Café in der Innenstadt nimmt seit Kurzem kein Bargeld mehr an. Unter dem Bericht der Lokalzeitung haben Leserinnen und Leser kommentiert.

Renate L.
Ich zahle bewusst mit Münzen und Scheinen. Wenn ich sehe, wie das Geld im Portemonnaie weniger wird, überlege ich mir jeden Kauf zweimal. Mit der Karte verliere ich schnell den Überblick und schaue am Monatsende überrascht auf den Kontostand.

Tim S.
Ich habe seit Jahren kein Bargeld mehr dabei. Mit dem Handy bezahle ich in zwei Sekunden, das spart vor allem an der Kasse Zeit, wenn hinter einem zehn Leute warten. Das Café macht es richtig, und ich verstehe die Aufregung nicht.

Sofia M.
Mich stört, dass jeder Kauf gespeichert wird. Aus den Daten kann man ablesen, wo ich bin, was ich esse und wie oft ich ausgehe. Bargeld ist anonym, und ich möchte selbst entscheiden, wer das alles erfährt.

Wolfgang E.
Ich führe selbst einen kleinen Laden. Jede Kartenzahlung kostet mich eine Gebühr, und bei Kleinbeträgen bleibt kaum etwas übrig. Trotzdem biete ich beides an, weil ich meine Kundschaft nicht ausschließen möchte. Entscheiden sollten die Kunden und nicht die Betreiber.
`,
);
const rBildschirm = readingText(
  "kommentare-bildschirmzeit",
  "Kommentare: Bildschirmzeit bei Kindern",
  "Familie: Bildschirmzeit bei Kindern",
  `
Unter dem Artikel „Wie viel Bildschirmzeit ist für Kinder in Ordnung?“ schreiben Eltern und andere Leserinnen und Leser:

Katrin V.
Bei uns gelten feste Regeln: eine Stunde pro Tag, kein Handy am Esstisch, keine Geräte im Schlafzimmer. Das funktioniert aber nur, weil wir Eltern uns auch daran halten. Wer selbst beim Abendessen auf das Telefon schaut, kann von den Kindern nichts anderes verlangen.

Lukas H.
Ich finde die Frage nach den Minuten zweitrangig. Mein Sohn baut auf dem Tablet Modelle und lernt Programmieren, das ist etwas völlig anderes, als zwei Stunden lang Videos anzuschauen. Entscheidend ist, was die Kinder mit der Zeit anfangen.

Petra W.
Als Kind habe ich ganze Nachmittage im Garten verbracht und mich manchmal gelangweilt. Genau daraus sind meine besten Ideen entstanden. Heute sind die Terminkalender der Kinder voll, und wenn doch Zeit bleibt, greifen sie zum Gerät. Ich wünsche mir für sie mehr Stunden ohne Programm und ohne Technik.

Mehmet K.
Mein Sohn nutzt das Handy fast nur, um sich mit Freunden zu verabreden. Als wir es ihm eine Woche lang weggenommen haben, wurde er aus der Klassengruppe ausgeschlossen. Seitdem setze ich lieber auf Gespräche und Vertrauen als auf Verbote.
`,
);

const rOp1 = forText(rTempo);
const rOp2 = forText(rBargeld);
const rOp3 = forText(rBildschirm);
const opinionItems: SeedItem[] = [
  rOp1.match("inference", "MID", OPINION_PROMPT,
    [
      "Diese Person hält ein Tempolimit für wenig wirksam und will lieber andere Verkehrsmittel stärken.",
      "Diese Person schlägt vor, auf Autobahnen eine eigene Spur für Lastwagen einzurichten.",
      "Diese Person begründet ihre Meinung mit einem eigenen Erlebnis.",
      "Diese Person verlangt, dass bestehende Vorschriften strenger überwacht werden.",
      "Diese Person möchte das erlaubte Tempo nicht pauschal festlegen, sondern der Lage anpassen.",
    ],
    ["Heike R.", "Dirk F.", "Mirjam T.", "Jonas B.", "Keine der vier Personen"],
    [3, 5, 1, 4, 2],
    "Mirjam: Limit senkt Abgase kaum, besser Bahn. Lastwagenspur: wird von niemandem genannt. Heike: Beinaheunfall im Nebel. Jonas: mehr Kontrollen und Strafen. Dirk: elektronische Schilder, die das Tempo je nach Wetter und Verkehr anpassen."),
  rOp2.match("inference", "MID", OPINION_PROMPT,
    [
      "Diese Person sorgt sich um den Schutz persönlicher Daten.",
      "Diese Person nennt die Kosten, die Kartenzahlungen für Geschäfte verursachen.",
      "Diese Person rät dazu, nach jeder Kartenzahlung einen Beleg zu verlangen.",
      "Diese Person schätzt vor allem, dass das Bezahlen schneller geht.",
      "Diese Person behält mit Bargeld besser den Überblick über ihre Ausgaben.",
    ],
    ["Renate L.", "Tim S.", "Sofia M.", "Wolfgang E.", "Keine der vier Personen"],
    [3, 4, 5, 2, 1],
    "Sofia: Kaufdaten werden gespeichert. Wolfgang: Gebühr pro Kartenzahlung. Belege: werden nicht erwähnt. Tim: spart Zeit an der Kasse. Renate: Überblick durch Münzen und Scheine."),
  rOp3.match("inference", "HARD", OPINION_PROMPT,
    [
      "Diese Person warnt davor, dass ein Verbot Kinder sozial ausgrenzen kann.",
      "Diese Person hält die Art der Nutzung für wichtiger als deren Dauer.",
      "Diese Person fordert, dass Hersteller Kinder-Apps besser auf Sicherheit prüfen lassen.",
      "Diese Person findet, dass Kinder auch unverplante Zeit ohne Geräte brauchen.",
      "Diese Person verlangt, dass auch die Erwachsenen die Regeln einhalten.",
    ],
    ["Katrin V.", "Lukas H.", "Petra W.", "Mehmet K.", "Keine der vier Personen"],
    [4, 2, 5, 3, 1],
    "Mehmet: Ausschluss aus der Klassengruppe nach dem Handyentzug. Lukas: „was die Kinder mit der Zeit anfangen“. Sicherheit von Apps: wird nicht erwähnt. Petra: Stunden ohne Programm und Technik. Katrin: Eltern halten sich auch an die Regeln."),
];

const reading: SeedBankPart = {
  stimuli: [
    rViertage, rMicrolearning, rPendeln, rCoworking, rWohnungen, rBibliothek, rRadtour,
    rImker, rBuecher, rSchlaf, rTempo, rBargeld, rBildschirm,
  ],
  items: [
    ...insertionItems,
    ...opinionItems,
    ...rViertageItems,
    ...rMicrolearningItems,
    ...rPendelnItems,
    ...rCoworkingItems,
    ...rWohnungenItems,
    ...rBibliothekItems,
    ...rRadtourItems,
  ],
};

// ================================================================ LISTENING

type LSkill = "gist" | "detail" | "attitude" | "inference" | "notes";

/** A rewritten script gets a new key (suffix -v3): the bank sync never edits a script in place. */
function clip(
  slug: string,
  title: string,
  topic: string,
  speakers: Array<{ label: string; voice: "A" | "B" | "C" | "D" }>,
  lines: string[],
  maxPlays?: 1 | 2 | 3,
): SeedStimulus {
  return {
    key: `v2-l-b2-${slug}`,
    section: "LISTENING",
    level: LEVEL,
    title,
    topic,
    speakers,
    body: lines.join("\n"),
    ...(maxPlays ? { maxPlays } : {}),
  };
}

function forClip(stimulus: SeedStimulus) {
  const base = (skill: LSkill, within: Within, prompt: string, explanation: string) => ({
    section: "LISTENING" as const,
    level: LEVEL,
    skillTag: `listening.${skill}`,
    within,
    stimulusKey: stimulus.key,
    prompt,
    explanation,
  });
  return {
    choice: (
      skill: LSkill,
      within: Within,
      prompt: string,
      options: [string, string, string, string],
      correct: Pos,
      explanation: string,
    ): SeedItem => ({ ...base(skill, within, prompt, explanation), type: "SINGLE_CHOICE", ...choiceContent(options, correct) }),
    /** "Who says what": statements (rows) matched to speakers (targets, a speaker may take two rows). */
    match: (
      skill: LSkill,
      within: Within,
      prompt: string,
      left: string[],
      right: string[],
      pairs: number[],
      explanation: string,
    ): SeedItem => ({ ...base(skill, within, prompt, explanation), type: "MATCHING", ...matchContent(left, right, pairs) }),
    tfng: (skill: LSkill, within: Within, statements: Array<[string, TfngValue]>, explanation: string): SeedItem => ({
      ...base(skill, within, LISTENING_RFN, explanation),
      type: "TRUE_FALSE_NG",
      ...tfngContent(statements),
    }),
    /** Note-taking: typed gaps, every acceptable spelling listed per gap. */
    notes: (within: Within, prompt: string, answers: Record<string, string[]>, explanation: string): SeedItem => ({
      ...base("notes", within, prompt, explanation),
      type: "GAP_FILL",
      content: { kind: "GAP", gaps: Object.keys(answers).map((id) => ({ id })) },
      key: { kind: "GAP", answers },
    }),
  };
}

// ---------------------------------------------------------------- Clip 1: expert interview

const lPausen = clip(
  "pausen-interview-v5",
  "Radiointerview: Warum Pausen keine verlorene Zeit sind",
  "Gesundheit: Pausen und Erholung",
  [
    { label: "Moderatorin", voice: "A" },
    { label: "Dr. Brandt", voice: "B" },
  ],
  [
    "Moderatorin: Willkommen zu unserer Sendung. Heute geht es um Pausen. Mein Gast ist der Arbeitspsychologe Doktor Jonas Brandt. Herr Brandt, viele essen mittags am Schreibtisch und arbeiten durch. Sie halten das für einen Fehler?",
    "Dr. Brandt: Fehler ist mir zu streng. Sagen wir: Es kostet mehr, als es bringt. In unseren Messungen ließ die Aufmerksamkeit bei normaler Büroarbeit nach etwa siebzig Minuten deutlich nach, bei sehr monotonen Aufgaben schon nach fünfzig.",
    "Moderatorin: Ich habe oft gelesen, dass es neunzig Minuten sind.",
    "Dr. Brandt: Die neunzig stammen aus der Schlafforschung. Für das Büro bleibe ich bei siebzig. Das Tückische ist: Man merkt es nicht. Man arbeitet weiter, nur langsamer.",
    "Moderatorin: Sie haben dazu auch eine Studie gemacht.",
    "Dr. Brandt: Ja, mit zwei Gruppen, eine mit kurzen Pausen, eine ohne. Wir hatten erwartet, dass die Gruppe mit Pausen am Abend mehr geschafft hat. Das war nicht so, geschafft hatten beide ungefähr gleich viel. Und weniger erschöpft war die Gruppe mit Pausen auch nicht, das hat uns überrascht. Der Unterschied lag bei den Fehlern: Sie machte deutlich weniger.",
    "Moderatorin: Was heißt denn kurz? Fünf Minuten? Zehn?",
    "Dr. Brandt: Fünf Minuten reichen, wenn man wirklich aufsteht. Wer zehn Minuten am Handy Nachrichten liest, hat sich nicht erholt, auch wenn die Pause länger war.",
    "Moderatorin: Und im Homeoffice? Da holt einen ja niemand zur Kantine ab.",
    "Dr. Brandt: Genau. Früher habe ich einen Wecker empfohlen. Davon bin ich abgekommen, den drückt man einfach weg. Heute sage ich: die Pause wie einen Termin in den Kalender eintragen, am besten mit jemandem zusammen.",
    "Moderatorin: Eine letzte Frage. Ratgeber empfehlen für das Mittagessen meist eine halbe Stunde, also dreißig Minuten. Viele sagen aber, eine Viertelstunde genügt.",
    "Dr. Brandt: Ehrlich gesagt ist mir die Länge fast egal. Eine Viertelstunde, in der man wirklich weg vom Bildschirm ist, bringt mehr als eine ganze Stunde, in der man nebenbei E-Mails liest. Wer lieber länger Pause macht, soll das tun. Entscheidend ist, was man in der Pause macht.",
    "Moderatorin: Herr Brandt, vielen Dank für das Gespräch.",
  ],
);

const l1 = forClip(lPausen);
const lPausenItems: SeedItem[] = [
  l1.choice("detail", "MID",
    "Nach wie vielen Minuten lässt die Aufmerksamkeit bei normaler Büroarbeit laut Dr. Brandts Messungen deutlich nach?",
    ["nach etwa neunzig Minuten", "nach etwa fünfzig Minuten", "nach etwa siebzig Minuten", "nach etwa dreißig Minuten"], 2,
    "„bei normaler Büroarbeit nach etwa siebzig Minuten“, und auf den Einwand der Moderatorin: „Für das Büro bleibe ich bei siebzig.“ Neunzig ist die Zahl der Moderatorin (aus der Schlafforschung), fünfzig gilt für sehr monotone Aufgaben, dreißig Minuten (eine halbe Stunde) nennt er nur für die Mittagspause."),
  l1.choice("detail", "MID",
    "Was hat die Studie über die Gruppe mit Pausen ergeben?",
    [
      "Sie machte weniger Fehler, war aber genauso erschöpft.",
      "Sie war weniger erschöpft, hatte aber weniger geschafft.",
      "Sie machte weniger Fehler und war weniger erschöpft.",
      "Sie hatte am Abend mehr geschafft als die andere Gruppe.",
    ], 0,
    "Geschafft hatten beide Gruppen gleich viel, „weniger erschöpft war die Gruppe mit Pausen auch nicht“, der Unterschied lag bei den Fehlern. „Mehr geschafft“ war nur die Erwartung vor der Studie; „weniger erschöpft“ wird ausdrücklich verneint."),
  l1.tfng("detail", "MID",
    [
      ["Fünf Minuten Pause sind für Dr. Brandt zu kurz, um sich zu erholen.", "F"],
      ["Dr. Brandt rät, in der Pause möglichst an die frische Luft zu gehen.", "NG"],
      ["Für das Homeoffice empfiehlt Dr. Brandt einen Wecker als Erinnerung.", "F"],
      ["Die Pause soll man laut Dr. Brandt wie einen Termin in den Kalender eintragen.", "R"],
    ],
    "1: „Fünf Minuten reichen, wenn man wirklich aufsteht.“ 2: Er sagt nur, man soll aufstehen und weg vom Bildschirm sein; von frischer Luft oder draußen spricht er nicht. 3: Den Wecker hat er „früher“ empfohlen, „davon bin ich abgekommen“, man drückt ihn einfach weg. 4: „die Pause wie einen Termin in den Kalender eintragen“."),
  l1.choice("attitude", "HARD",
    "Wie steht Dr. Brandt zur Länge der Mittagspause?",
    [
      "Eine Viertelstunde ist ihm zu wenig, es muss eine halbe Stunde sein.",
      "Eine halbe Stunde wäre ihm lieber, aber wichtiger ist, was man macht.",
      "Die Länge ist ihm fast egal, wenn man dabei weg vom Bildschirm ist.",
      "Eine ganze Stunde ist ihm am liebsten, wenn man keine E-Mails liest.",
    ], 2,
    "„Ehrlich gesagt ist mir die Länge fast egal.“ Eine Viertelstunde weg vom Bildschirm bringt mehr als eine ganze Stunde mit E-Mails. Die halbe Stunde empfehlen die Ratgeber, nicht er; wer länger Pause machen will, „soll das tun“, eine Vorliebe dafür hat er nicht. Die ganze Stunde nennt er nur als schlechtes Beispiel."),
];

// ---------------------------------------------------------------- Clip 2: short lecture

const lAufschieben = clip(
  "vortrag-aufschieben-v5",
  "Kurzvortrag: Was wir aufschieben und warum",
  "Psychologie: Selbstorganisation",
  [{ label: "Referentin", voice: "A" }],
  [
    "Referentin: Guten Tag, meine Damen und Herren. Heute geht es um das Aufschieben. Angekündigt waren drei Teile: unsere Befragung, zwei verbreitete Irrtümer und einige Strategien. Die Strategien werden aus Zeitgründen auf nächste Woche verschoben, das Handout dazu bekommen Sie dann auch.",
    "Referentin: Wir haben im letzten Semester gut vierhundert Studierende gefragt, welche Aufgaben sie am häufigsten aufschieben. Wir hatten erwartet: langweilige Aufgaben, also Formulare, Literaturlisten und Ähnliches. Die kamen aber nur auf Platz zwei. Ganz oben standen Aufgaben mit unklarem Ziel, bei denen man nicht genau weiß, was am Ende herauskommen soll. Schwierige Aufgaben lagen auf Platz drei, und sehr große Aufgaben, die man nicht an einem Tag schaffen kann, erst auf Platz vier.",
    "Referentin: Interessant war auch die Tageszeit. Die meisten sagten, sie schieben vor allem am Vormittag auf, einige nannten den Abend. In den Tagebüchern sah es anders aus: Die meisten aufgeschobenen Aufgaben waren für den späten Nachmittag geplant. Die Wochenenden haben wir übrigens nicht abgefragt.",
    "Referentin: Nun zu den Irrtümern. Erstens: Unter Zeitdruck arbeite ich am besten. Viele glauben, sie seien unter Druck wenigstens konzentrierter. Auch das stimmt nach unseren Daten nicht: Konzentriert waren sie unter Druck eher weniger, es blieb keine Zeit für Korrekturen, und die Noten waren im Durchschnitt etwas schlechter.",
    "Referentin: Zweitens: Wer aufschiebt, ist eben unorganisiert. Die meisten, die bei uns viel aufschieben, hatten sehr ordentliche Pläne. Sie fingen nur nicht an.",
    "Referentin: Ein letzter Gedanke. Wer sich für das Aufschieben streng kritisiert, schiebt danach eher mehr auf, nicht weniger. Strenge mit sich selbst hilft also weniger, als viele glauben. Vielen Dank.",
  ],
);

const l2 = forClip(lAufschieben);
const lAufschiebenItems: SeedItem[] = [
  l2.choice("detail", "MID",
    "Welche Aufgaben schieben die befragten Studierenden am häufigsten auf?",
    ["schwierige Aufgaben", "Aufgaben mit unklarem Ziel", "langweilige Routineaufgaben", "sehr große Aufgaben"], 1,
    "„Ganz oben standen Aufgaben mit unklarem Ziel.“ Langweilige Aufgaben waren die Erwartung, kamen aber nur auf Platz zwei; schwierige Aufgaben auf Platz drei, sehr große auf Platz vier."),
  l2.choice("inference", "HARD",
    "Für welche Tageszeit waren die meisten aufgeschobenen Aufgaben geplant?",
    ["für den Abend", "für den Nachmittag", "für die Wochenenden", "für den Vormittag"], 1,
    "Die Befragten nannten den Vormittag oder den Abend, die Tagebücher zeigen aber: Die meisten aufgeschobenen Aufgaben waren für den späten Nachmittag geplant. Die Wochenenden wurden nicht abgefragt."),
  l2.choice("attitude", "MID",
    "Wie beurteilt die Referentin den Satz „Unter Zeitdruck arbeite ich am besten“?",
    [
      "Man ist unter Druck konzentrierter, die Noten sind aber schlechter.",
      "Man ist unter Druck weniger konzentriert, hat aber Zeit für Korrekturen.",
      "Man ist unter Druck konzentrierter, deshalb sind die Noten besser.",
      "Man ist unter Druck weniger konzentriert, die Noten sind schlechter.",
    ], 3,
    "Sie widerspricht in beiden Punkten: Auch „konzentrierter“ stimmt nach ihren Daten nicht („eher weniger“), und die Noten waren im Durchschnitt etwas schlechter. Zeit für Korrekturen blieb keine."),
  l2.tfng("detail", "HARD",
    [
      ["Die angekündigten Strategien behandelt die Referentin erst in der nächsten Sitzung.", "R"],
      ["An der Befragung nahmen nur Studierende eines einzigen Fachs teil.", "NG"],
      ["Wer viel aufschiebt, hat laut Befragung meistens keine ordentlichen Pläne.", "F"],
      ["Wer sich streng kritisiert, schiebt danach laut Referentin eher mehr auf.", "R"],
    ],
    "1: Die Strategien werden „auf nächste Woche verschoben“. 2: Welche Fächer die Studierenden hatten, sagt sie nicht. 3: Die meisten hatten „sehr ordentliche Pläne“, fingen nur nicht an. 4: „schiebt danach eher mehr auf, nicht weniger“."),
];

// ---------------------------------------------------------------- Clip 3: everyday conversation

const lTermin = clip(
  "kollegen-termin-v5",
  "Gespräch unter Kollegen: Ein Termin wird verschoben",
  "Arbeit: Termine und Absprachen",
  [
    { label: "Nina", voice: "A" },
    { label: "Tarek", voice: "B" },
  ],
  [
    "Nina: Tarek, hast du kurz Zeit? Es geht um den Termin mit Frau Okafor nächste Woche.",
    "Tarek: Dienstag um zehn, oder? So steht es bei mir im Kalender.",
    "Nina: So stand es. Sie hat heute Morgen angerufen, am Dienstag ist sie auf einer Messe in Köln. Sie hat Montag vorgeschlagen.",
    "Tarek: Montag geht bei uns nicht, da ist die Teambesprechung.",
    "Nina: Das habe ich ihr auch gesagt. Dann hat sie Donnerstag angeboten, um zehn oder um vierzehn Uhr.",
    "Tarek: Nachmittags habe ich einen Arzttermin. Also zehn?",
    "Nina: Hätte ich auch gesagt, aber um zehn ist der große Besprechungsraum belegt, und für sechs Leute brauchen wir den. Ich habe ihn für vierzehn Uhr reserviert. Kannst du den Arzttermin verschieben?",
    "Tarek: Das ist nur eine Kontrolle, die lege ich auf Freitag. Gut, dann Donnerstag vierzehn Uhr.",
    "Nina: Danke. Und sie will jetzt auch die Zahlen vom letzten Quartal sehen.",
    "Tarek: Die hat Sabine. Ich frage sie.",
    "Nina: Sabine ist bis Mittwoch im Urlaub. Frag lieber Herrn Lenz, der hat die Zahlen auch.",
    "Tarek: Bei Herrn Lenz liegt nur die alte Fassung. Die korrigierte hat Sabine kurz vor ihrem Urlaub fertig gemacht. Ich schreibe ihr, dass ich sie am Mittwoch brauche, das reicht ja für Donnerstag.",
    "Nina: Stimmt, dann warte auf Sabine. Sollen wir am Mittwoch noch mal alles durchgehen? Um drei?",
    "Tarek: Um drei habe ich eigentlich die Technikbesprechung. Lass uns vier sagen, oder halb vier … Ach nein, warte, die Technikbesprechung fällt diese Woche aus, das hat Jan heute geschrieben. Also doch um drei.",
    "Nina: Gut, Mittwoch um drei.",
  ],
);

const l3 = forClip(lTermin);
const lTerminItems: SeedItem[] = [
  l3.choice("detail", "HARD",
    "Wann findet der Termin mit Frau Okafor jetzt statt?",
    ["am Dienstag um zehn", "am Donnerstag um zehn", "am Freitag nach dem Arzttermin", "am Donnerstag um vierzehn Uhr"], 3,
    "Frau Okafor bietet Donnerstag um zehn oder vierzehn Uhr an; um zehn ist der große Raum belegt, also Donnerstag vierzehn Uhr. Dienstag um zehn war der alte Termin; auf Freitag legt Tarek nur seinen Arzttermin."),
  l3.choice("inference", "MID",
    "Von wem will Tarek die Zahlen vom letzten Quartal bekommen?",
    ["von Herrn Lenz", "von Jan", "von Sabine", "von Nina"], 2,
    "Nina schlägt Herrn Lenz vor, weil Sabine im Urlaub ist. Tarek widerspricht: Bei Herrn Lenz liegt nur die alte Fassung, die korrigierte hat Sabine; er schreibt ihr und wartet bis Mittwoch, Nina ist einverstanden. Jan wird nur wegen der Technikbesprechung genannt; Nina fragt selbst nach den Zahlen."),
  l3.choice("detail", "MID",
    "Wann wollen Nina und Tarek vor dem Kundentermin noch einmal alles durchgehen?",
    ["Mittwoch um vier", "Freitag um drei", "Mittwoch um halb vier", "Mittwoch um drei"], 3,
    "Nina schlägt Mittwoch um drei vor. Tarek will wegen der Technikbesprechung erst vier oder halb vier, aber die Besprechung fällt aus: „Also doch um drei.“ Am Freitag hat Tarek seinen Arzttermin."),
];

// ---------------------------------------------------------------- Clip 4: voicemail with typed notes

const lZahnarzt = clip(
  "voicemail-zahnarzt-v5",
  "Nachricht auf dem Anrufbeantworter",
  "Gesundheit: Termin in der Zahnarztpraxis",
  [{ label: "Frau Winter", voice: "A" }],
  [
    "Frau Winter: Guten Tag, hier ist die Zahnarztpraxis Doktor Merz, Winter am Apparat. Es geht um Ihren Kontrolltermin am Dienstag. Doktor Merz ist an dem Tag auf einer Fortbildung, deshalb müssen wir den Termin leider verschieben.",
    "Frau Winter: Sie haben gestern schon einen Brief von uns bekommen, darin steht Mittwoch. Der Tag im Brief ist leider falsch, mittwochs ist die Praxis nachmittags geschlossen. Die Uhrzeit des neuen Termins im Brief stimmt aber, und auch der Name des Zahnarztes, das bleibt ja Doktor Merz. Richtig ist also Donnerstag, vierzehn Uhr dreißig, bei Doktor Merz.",
    "Frau Winter: Wenn Sie lieber früher kommen möchten, geht auch der Dienstag, dann aber bei seiner Kollegin, Frau Doktor Albers. Für eine Kontrolle ist das kein Problem.",
    "Frau Winter: Bitte rufen Sie uns bis morgen Mittag zurück, nicht per E-Mail, das Postfach lesen wir diese Woche kaum. Unsere Nummer: null vier eins eins, fünf fünf acht, sieben drei zwei. Ich wiederhole: null vier eins eins, fünf fünf acht, sieben drei zwei.",
  ],
);

const l4 = forClip(lZahnarzt);
const lZahnarztItems: SeedItem[] = [
  l4.choice("inference", "MID",
    "Welche Angabe im Brief der Praxis ist falsch?",
    ["die Uhrzeit des neuen Termins", "der Tag des neuen Termins", "der Name des Zahnarztes", "die Nummer der Praxis"], 1,
    "„Der Tag im Brief ist leider falsch.“ Uhrzeit und Name des Zahnarztes stimmen ausdrücklich; die Telefonnummer wird zweimal genannt, von einem Fehler ist keine Rede."),
  l4.notes("EASY",
    "Hören Sie die Nachricht. Ergänzen Sie die Notizen.\n\nNeuer Termin bei Doktor Merz: {{g1}}, {{g2}} Uhr\nRückruf bis morgen Mittag unter der Nummer: {{g3}}",
    {
      g1: ["Donnerstag", "Do", "am Donnerstag", "am Do"],
      g2: ["14:30", "14.30", "14 30", "14:30 Uhr", "14.30 Uhr", "14 Uhr 30", "halb drei", "halb 3", "vierzehn Uhr dreißig", "vierzehn dreißig", "um 14:30", "um 14.30", "um 14:30 Uhr", "um 14.30 Uhr", "um halb drei", "um halb 3", "halb drei Uhr", "halb 3 Uhr", "14.30h"],
      g3: ["0411 558732"],
    },
    "Im Brief stand Mittwoch, das war falsch: Richtig ist Donnerstag. Der Dienstag gilt nur bei der Kollegin, nicht bei Doktor Merz. Uhrzeit: vierzehn Uhr dreißig (14:30, halb drei). Telefonnummer: 0411 558732, zur Kontrolle wiederholt (der Scorer vergleicht Ziffern, Leerzeichen und Striche sind egal)."),
];

// ---------------------------------------------------------------- Clip 5: station announcement

const lDurchsage = clip(
  "bahn-durchsage-v5",
  "Durchsage am Bahnhof",
  "Reisen: Zugausfall und Ersatzverkehr",
  [{ label: "Durchsage", voice: "A" }],
  [
    "Durchsage: Achtung auf Gleis vier! Der Regionalexpress nach Hannover, planmäßige Abfahrt vierzehn Uhr zwölf, fällt heute aus. Grund ist ein technischer Defekt am Zug.",
    "Durchsage: Reisende nach Hannover nutzen bitte den Intercity um vierzehn Uhr zweiunddreißig. Bitte beachten Sie: Auf der Anzeige steht für den Intercity Gleis sieben. Das ist ein Fehler, er fährt wie gewohnt von Gleis neun. Sie können mit Ihrer Fahrkarte ohne Aufpreis in den Intercity einsteigen.",
    "Durchsage: Reisende nach Celle: Der Intercity hält nicht in Celle. Bitte nutzen Sie den Ersatzbus um vierzehn Uhr fünfzehn von Haltestelle B vor dem Bahnhof. Wer den Bus verpasst, muss auf den nächsten Regionalexpress warten, er fährt erst um fünfzehn Uhr zwölf von Gleis vier. Wir bitten um Ihr Verständnis.",
  ],
);

const l5 = forClip(lDurchsage);
const lDurchsageItems: SeedItem[] = [
  l5.choice("detail", "MID",
    "Was sollen Reisende nach Hannover tun?",
    [
      "auf Gleis neun in den Intercity einsteigen",
      "auf Gleis vier den nächsten Regionalexpress nehmen",
      "auf Gleis sieben in den Intercity einsteigen",
      "an Haltestelle B in den Ersatzbus einsteigen",
    ], 0,
    "Gleis sieben steht nur auf der Anzeige, „das ist ein Fehler, er fährt wie gewohnt von Gleis neun“. Der Ersatzbus und der nächste Regionalexpress auf Gleis vier gelten für Reisende nach Celle."),
  l5.choice("inference", "HARD",
    "Frau Sander will nach Celle und ist um 14.05 Uhr am Bahnhof. Was bedeutet die Durchsage für sie?",
    [
      "Sie kann mit dem Intercity bis nach Celle fahren.",
      "Sie erreicht den Ersatzbus vor dem Bahnhof noch.",
      "Sie muss auf den nächsten Regionalexpress warten.",
      "Sie nimmt den Regionalexpress um vierzehn Uhr zwölf.",
    ], 1,
    "Der Ersatzbus nach Celle fährt um 14.15 Uhr, um 14.05 Uhr ist sie also rechtzeitig da. Der Intercity hält nicht in Celle, der Regionalexpress um 14.12 Uhr fällt aus; warten muss nur, wer den Bus verpasst (Regionalexpress um 15.12 Uhr)."),
];

// ---------------------------------------------------------------- Clip 6: street interview

const lUmfrage = clip(
  "umfrage-nachrichten-v5",
  "Straßenumfrage: Wie informieren Sie sich?",
  "Medien: Nachrichten und Podcasts",
  [
    { label: "Reporter", voice: "B" },
    { label: "Frau Berger", voice: "A" },
  ],
  [
    "Reporter: Wir fragen heute auf dem Marktplatz: Wie informieren Sie sich über das Tagesgeschehen? Entschuldigung, haben Sie kurz Zeit?",
    "Frau Berger: Ja, gern.",
    "Reporter: Lassen Sie mich raten: mit dem Handy?",
    "Frau Berger: Nein, gerade nicht. Am Handy schaue ich höchstens das Wetter an. Morgens auf dem Rad höre ich Podcasts mit Nachrichten, gut dreißig Minuten, und am Wochenende kaufe ich mir die Zeitung.",
    "Reporter: Und Fernsehen?",
    "Frau Berger: Früher jeden Abend die Nachrichten um acht. Seit ich Kinder habe, schaffe ich das nicht mehr. Ehrlich gesagt vermisse ich es auch nicht.",
    "Reporter: Warum Podcasts und nicht jeden Tag die Zeitung?",
    "Frau Berger: Viele denken, das ist eine Frage der Zeit. Bei mir nicht, eine Viertelstunde zum Lesen finde ich immer. Mir ist die Zeitung unter der Woche einfach zu langsam: Was morgens drinsteht, habe ich am Abend vorher schon gehört. Am Wochenende ist das anders, da lese ich die langen Reportagen gern.",
    "Reporter: Und ein Abo?",
    "Frau Berger: Lohnt sich für zwei Tage nicht, das ist mir zu teuer.",
    "Reporter: Und Nachrichten im Internet?",
    "Frau Berger: Da bin ich vorsichtig. Viele sagen, im Internet ist mehr falsch. Das glaube ich gar nicht. Und wer dahintersteckt, sehe ich meistens im Impressum. Mich stört die Werbung: Man klickt auf eine Meldung und bekommt erst einmal drei Anzeigen. Kurze Meldungen sind mir dagegen sogar recht, ich will ja nur das Wichtigste.",
    "Reporter: Vielen Dank Ihnen.",
  ],
);

const l6 = forClip(lUmfrage);
const lUmfrageItems: SeedItem[] = [
  l6.choice("attitude", "MID",
    "Wie steht Frau Berger zur Zeitung?",
    [
      "Unter der Woche fehlt ihr die Zeit, sie in Ruhe zu lesen.",
      "Ein Abo wäre ihr lieber, aber es ist ihr zu teuer.",
      "Sie vermisst die Zeitung nicht, seit sie Kinder hat.",
      "Unter der Woche bringt sie ihr kaum etwas Neues.",
    ], 3,
    "Unter der Woche ist ihr die Zeitung „zu langsam“: Was drinsteht, hat sie schon am Abend vorher gehört. Zeit ist ausdrücklich nicht der Grund („eine Viertelstunde … finde ich immer“). Ein Abo will sie gar nicht, es lohnt sich für sie nicht. Nicht vermissen sagt sie über das Fernsehen, seit sie Kinder hat."),
  l6.choice("detail", "HARD",
    "Was sagt Frau Berger über Nachrichten im Internet?",
    [
      "Dort ist mehr falsch als in der Zeitung.",
      "Die Meldungen sind ihr meist zu kurz.",
      "Ihr ist oft unklar, wer dahintersteckt.",
      "Die viele Werbung dort stört sie sehr.",
    ], 3,
    "„Mich stört die Werbung“: Auf eine Meldung kommen erst einmal drei Anzeigen. Dass mehr falsch ist, sagen „viele“, sie glaubt es nicht; wer dahintersteckt, sieht sie meistens im Impressum; kurze Meldungen sind ihr „sogar recht“."),
];

// ---------------------------------------------------------------- Who says what (three voices, one clip per form)

const WSW_PROMPT =
  "Hören Sie das Gespräch. Wer sagt was? Ordnen Sie jeder Aussage eine Person zu. Eine Aussage passt zu keiner der drei Personen.";

const lUrlaub = clip(
  "urlaub-wer-sagt-was-v5",
  "Gespräch unter Freunden: Wohin im Herbst?",
  "Reisen: Urlaubsplanung unter Freunden",
  [
    { label: "Lena", voice: "A" },
    { label: "Murat", voice: "B" },
    { label: "Josefine", voice: "D" },
  ],
  [
    "Lena: Also, wir müssen langsam entscheiden, wohin es im Herbst geht. Ich wäre für Portugal.",
    "Murat: Portugal kenne ich schon, da war es mir zu voll. Ich würde gern etwas Neues sehen, Slowenien zum Beispiel. Seen, Berge, kleine Dörfer.",
    "Josefine: Slowenien klingt gut, nur bitte nicht jeden Tag wandern. Ich will auch mal einfach am Wasser liegen und lesen.",
    "Lena: Am Wasser liegen geht in Portugal am besten. Ich habe schon nachgesehen: Der Flug nach Faro kostet hin und zurück hundertachtundachtzig Euro.",
    "Josefine: Mit Unterkunft wird das knapp. Ich kann für die ganze Reise höchstens fünfhundert Euro ausgeben, mehr ist nicht drin.",
    "Murat: Nach Slowenien könnten wir mit dem Zug fahren, das ist billiger. Mit dem Auto wären es nur zehn Stunden, aber von uns hat ja keiner eins. Der Zug braucht vierzehn Stunden, in Wien steigen wir um.",
    "Lena: Vierzehn Stunden im Zug? Das dauert mir zu lange. Dann lieber fliegen.",
    "Josefine: Ich fände den Zug gar nicht schlimm, da kann ich lesen. Und wir könnten in Wien eine Nacht bleiben, statt dort nur umzusteigen.",
    "Murat: Gute Idee. Lena, was meinst du?",
    "Lena: Na gut. Wenn wir in Wien übernachten, bin ich dabei. Portugal machen wir dann im Frühjahr.",
    "Josefine: Ich suche heute Abend Unterkünfte in Wien und am See raus.",
  ],
);
const lw1 = forClip(lUrlaub);
const lUrlaubItems: SeedItem[] = [
  lw1.match("detail", "MID", WSW_PROMPT,
    [
      "Diese Person kennt eines der Reiseziele schon.",
      "Diese Person muss bei den Kosten auf eine feste Grenze achten.",
      "Diese Person würde am liebsten mit dem Auto fahren.",
      "Diese Person ändert im Gespräch ihre Meinung.",
    ],
    ["Lena", "Murat", "Josefine", "Keine der drei Personen"],
    [2, 3, 4, 1],
    "Murat: In Portugal war er schon. Josefine: höchstens fünfhundert Euro. Auto: Murat nennt nur die Fahrzeit, keiner hat eins, niemand will so fahren. Lena: will erst fliegen, ist dann mit dem Zug über Wien einverstanden."),
  lw1.choice("inference", "MID",
    "Wie reisen die drei im Herbst?",
    [
      "Sie fliegen nach Faro und liegen dort am Wasser.",
      "Sie fahren nach Slowenien und übernachten in Wien.",
      "Sie fahren mit dem Zug und steigen in Wien nur um.",
      "Sie fliegen nach Slowenien, weil der Zug zu lange braucht.",
    ], 1,
    "Josefine schlägt vor, in Wien eine Nacht zu bleiben, statt nur umzusteigen; Lena: „Wenn wir in Wien übernachten, bin ich dabei.“ Portugal (Faro) wird auf das Frühjahr verschoben; Fliegen war nur Lenas erste Reaktion."),
];

const lHof = clip(
  "hausversammlung-hof-wer-sagt-was-v5",
  "Hausversammlung: Was soll in den Innenhof?",
  "Wohnen: Gestaltung des Innenhofs",
  [
    { label: "Frau Albers", voice: "A" },
    { label: "Herr Lindner", voice: "B" },
    { label: "Frau Seidel", voice: "D" },
  ],
  [
    "Frau Albers: So, dann zum Innenhof. Die Hausverwaltung gibt uns sechshundert Euro, und wir sollen sagen, was damit passiert.",
    "Herr Lindner: Für mich ist das klar: ein Fahrradständer. Im Flur stehen sechzehn Räder, ich stolpere jeden Morgen darüber.",
    "Frau Albers: Ein Ständer ist sinnvoll. Ich hätte aber auch gern Hochbeete, für Kräuter und Tomaten. Das Gießen könnten wir abwechselnd übernehmen, ich schreibe einen Plan.",
    "Frau Seidel: Hochbeete finde ich schön, aber wer gießt im August, wenn alle im Urlaub sind? Mir wären zwei Bänke wichtiger, einfach ein ruhiger Platz zum Sitzen.",
    "Herr Lindner: Bänke, na ja. Dann sitzen da abends Leute, und es wird laut. Ich wohne im Erdgeschoss.",
    "Frau Seidel: Ein Spielplatz wäre lauter, und den will ja keiner von uns.",
    "Frau Albers: Also, die Zahlen: Ein Ständer für zwanzig Räder kostet etwa vierhundert Euro, zwei Bänke zusammen ungefähr dreihundert, die Hochbeete zweihundert.",
    "Herr Lindner: Dann reicht es nicht für alles. Ständer und Beete wären genau sechshundert.",
    "Frau Seidel: Oder Ständer und eine Bank statt zwei? Das wären etwa fünfhundertfünfzig.",
    "Frau Albers: Noch mal zum Gießen: Ich bin im August gar nicht weg, Familie Yilmaz aus dem dritten Stock auch nicht. Das schaffen wir.",
    "Frau Seidel: Na gut, wenn das so ist. Eine Bank allein bringt ohnehin wenig. Dann verzichte ich darauf, also Ständer und Beete.",
    "Herr Lindner: Damit kann ich leben. Und ruhig bleibt es auch.",
  ],
);
const lw2 = forClip(lHof);
const lHofItems: SeedItem[] = [
  lw2.match("detail", "MID", WSW_PROMPT,
    [
      "Diese Person bietet an, das Gießen zu organisieren.",
      "Diese Person möchte im Hof einen Spielplatz anlegen.",
      "Diese Person befürchtet Lärm, wenn im Hof Bänke stehen.",
      "Diese Person zweifelt, ob sich im Sommer jemand um Pflanzen kümmert.",
    ],
    ["Frau Albers", "Herr Lindner", "Frau Seidel", "Keine der drei Personen"],
    [1, 4, 2, 3],
    "Frau Albers: „Das Gießen könnten wir abwechselnd übernehmen, ich schreibe einen Plan.“ Spielplatz: „den will ja keiner von uns“. Herr Lindner: abends Leute auf den Bänken, es wird laut. Frau Seidel: „wer gießt im August?“"),
  lw2.choice("inference", "HARD",
    "Was soll von dem Geld gekauft werden?",
    ["ein Fahrradständer und zwei Bänke", "ein Fahrradständer und Hochbeete", "ein Fahrradständer und eine Bank", "zwei Bänke und auch Hochbeete"], 1,
    "Herr Lindner rechnet Ständer und Beete vor (genau sechshundert Euro). Frau Seidel schlägt zuerst Ständer und eine Bank vor, verzichtet dann aber, weil Frau Albers das Gießen im August übernehmen kann: „also Ständer und Beete“. Ständer und zwei Bänke wären zu teuer (siebenhundert); zwei Bänke und Beete schlägt niemand vor."),
];

const lFilm = clip(
  "kino-wer-sagt-was-v5",
  "Nach dem Kino: Eine Romanverfilmung",
  "Kultur: Verfilmung eines Romans",
  [
    { label: "Nora", voice: "A" },
    { label: "Ben", voice: "B" },
    { label: "Cem", voice: "C" },
  ],
  [
    "Nora: So, das war er also. Ich kannte die Geschichte vorher gar nicht, ich war einfach gespannt.",
    "Ben: Ich auch nicht. Aber das Ende hat mich ziemlich mitgenommen.",
    "Cem: Mich auch, obwohl ich wusste, was kommt. Ich habe das Buch vor ein paar Jahren gelesen. Nur der Hauptdarsteller war mir zu blass, ich habe ihm die Figur nicht geglaubt.",
    "Nora: Blass? Ich fand ihn eigentlich gut. Vielleicht liegt es am Drehbuch, er hatte ja kaum Text.",
    "Cem: Hm, stimmt. Im Buch ist die Figur viel vielschichtiger, im Film haben sie die Hälfte gestrichen. So habe ich das nicht gesehen, dann nehme ich das zurück. Da kann der Darsteller nicht viel machen.",
    "Ben: Mich hat vor allem die Musik gestört, viel zu laut und fast ohne Pause. Die Länge fand ich dagegen in Ordnung.",
    "Nora: Mir war er zu lang, ehrlich gesagt. Ab der Mitte habe ich dauernd auf die Uhr gesehen. Die Musik fand ich dagegen wunderbar.",
    "Cem: Die Musik war das Beste am ganzen Film. Ich lese das Buch jetzt noch mal, mal sehen, wie mir der Schluss dort gefällt.",
    "Ben: Ein zweites Mal würde ich mir den Film jedenfalls nicht ansehen. Und jetzt gehen wir noch etwas essen, oder?",
  ],
);
const lw3 = forClip(lFilm);
const lFilmItems: SeedItem[] = [
  lw3.match("detail", "HARD", WSW_PROMPT,
    [
      "Diese Person kannte die Geschichte schon vor dem Kino.",
      "Diese Person kritisiert die Musik des Films.",
      "Diese Person fand den Film zu lang.",
      "Diese Person möchte den Film noch einmal sehen.",
    ],
    ["Nora", "Ben", "Cem", "Keine der drei Personen"],
    [3, 2, 1, 4],
    "Cem hat das Buch vor ein paar Jahren gelesen; Nora und Ben kannten die Geschichte nicht. Ben: Die Musik war „viel zu laut“, Nora und Cem loben sie. Nora: „Mir war er zu lang“, Ben fand die Länge in Ordnung. Ein zweites Mal ansehen will niemand, Ben sagt das Gegenteil; Cem will nur das Buch noch einmal lesen."),
  lw3.choice("attitude", "HARD",
    "Wie reagiert Cem auf Noras Meinung über den Hauptdarsteller?",
    [
      "Er findet den Darsteller weiter zu blass.",
      "Er hält das Drehbuch für kein Problem.",
      "Er stimmt ihr nur beim Drehbuch teilweise zu.",
      "Er nimmt seine Kritik vollständig zurück.",
    ], 3,
    "Nora sieht das Problem im Drehbuch. Cem: „stimmt … So habe ich das nicht gesehen, dann nehme ich das zurück. Da kann der Darsteller nicht viel machen.“ Er gibt ihr also ganz recht, nicht nur teilweise; „zu blass“ war seine erste Meinung."),
];

// ---------------------------------------------------------------- Play once (announcements and news, one per form)

const lBruecke = clip(
  "nachrichten-bruecke-einmal-v5",
  "Radionachrichten: Brücke gesperrt",
  "Verkehr: Brückensperrung",
  [{ label: "Nachrichtensprecher", voice: "B" }],
  [
    "Nachrichtensprecher: Und nun zum Verkehr. Die Rheinbrücke zwischen Rheinfeld und Auenau wird ab kommendem Montag für voraussichtlich fünf Wochen gesperrt. Grund sind Schäden an den Fahrbahnplatten. Nach Angaben der Stadt liegt das nicht an den vielen schweren Lastwagen und auch nicht am Hochwasser im letzten Frühjahr. Am Alter der Brücke liegt es ebenfalls nicht, sie ist erst zwanzig Jahre alt. Schuld ist Streusalz, das über viele Winter in den Beton eingedrungen ist.",
    "Nachrichtensprecher: Autos werden über die Umleitung am Hafen geführt, das kostet etwa fünfzehn Minuten mehr. Lastwagen über siebeneinhalb Tonnen dürfen die Umleitung nicht nutzen und fahren über die Autobahn.",
    "Nachrichtensprecher: Fußgänger können die Brücke wie bisher benutzen. Anders als zunächst gemeldet müssen Radfahrer nicht absteigen und schieben: Für sie bleibt ein eigener Streifen frei. Die Buslinien sieben und zwölf enden an der Haltestelle Rheinufer, dort können Sie in einen Ersatzbus umsteigen. Fahrräder nimmt der Ersatzbus allerdings nicht mit.",
  ],
  1,
);
const lo1 = forClip(lBruecke);
const lBrueckeItems: SeedItem[] = [
  lo1.choice("detail", "MID",
    "Was ist laut Stadt die Ursache der Schäden an der Rheinbrücke?",
    [
      "zu viele schwere Lastwagen",
      "das Hochwasser im letzten Frühjahr",
      "Streusalz aus vielen Wintern",
      "das hohe Alter der Brücke",
    ], 2,
    "„Schuld ist Streusalz, das über viele Winter in den Beton eingedrungen ist.“ Lastwagen und Hochwasser schließt die Stadt ausdrücklich aus, das Alter auch: Die Brücke ist erst zwanzig Jahre alt."),
  lo1.choice("inference", "HARD",
    "Was bedeutet die Sperrung für Radfahrer?",
    [
      "Sie fahren wie die Autos über die Umleitung am Hafen.",
      "Sie müssen auf der Brücke absteigen und ihr Rad schieben.",
      "Sie steigen an der Haltestelle Rheinufer in den Ersatzbus.",
      "Sie fahren auf einem eigenen Streifen über die Brücke.",
    ], 3,
    "„Anders als zunächst gemeldet müssen Radfahrer nicht absteigen und schieben: Für sie bleibt ein eigener Streifen frei.“ Schieben war die erste Meldung. Die Umleitung am Hafen gilt für Autos; der Ersatzbus nimmt keine Fahrräder mit."),
];

const lSchwimmbad = clip(
  "durchsage-schwimmbad-einmal-v5",
  "Durchsage im Schwimmbad",
  "Freizeit: Schwimmbad und Öffnungszeiten",
  [{ label: "Durchsage", voice: "A" }],
  [
    "Durchsage: Liebe Badegäste, eine Information zum heutigen Programm. Das Sportbecken ist laut Plan von vierzehn bis sechzehn Uhr wegen eines Schulschwimmkurses nur eingeschränkt nutzbar, zwei Bahnen bleiben für Sie frei.",
    "Durchsage: Am Eingang hängt ein Aushang, nach dem der Aqua-Fitness-Kurs um fünfzehn Uhr ins Lehrschwimmbecken im Untergeschoss ausweicht. Der Aushang ist nicht mehr aktuell: Der Schulkurs endet heute schon um halb drei. Der Kurs findet deshalb wie gewohnt im Sportbecken statt, Treffpunkt am Eingang der Umkleiden. Die Rückengymnastik im Kursraum fällt heute aus.",
    "Durchsage: Das Außenbecken bleibt wegen der niedrigen Temperaturen geschlossen. Und noch ein Hinweis: Das Bistro schließt heute schon um achtzehn Uhr, eine Stunde früher als sonst, also nicht um neunzehn Uhr.",
  ],
  1,
);
const lo2 = forClip(lSchwimmbad);
const lSchwimmbadItems: SeedItem[] = [
  lo2.choice("inference", "MID",
    "Wo findet der Aqua-Fitness-Kurs heute statt?",
    ["im Lehrschwimmbecken", "im Kursraum", "im Sportbecken", "im Außenbecken"], 2,
    "Der Aushang (Lehrschwimmbecken) ist nicht mehr aktuell, weil der Schulkurs schon um halb drei endet: Der Kurs findet „wie gewohnt im Sportbecken“ statt. Im Kursraum fällt die Rückengymnastik aus, das Außenbecken ist geschlossen."),
  lo2.choice("detail", "MID",
    "Bis wann hat das Bistro heute geöffnet?",
    ["bis achtzehn Uhr", "bis neunzehn Uhr", "bis sechzehn Uhr", "bis vierzehn Uhr"], 0,
    "„Das Bistro schließt heute schon um achtzehn Uhr … also nicht um neunzehn Uhr.“ Vierzehn und sechzehn Uhr sind Anfang und Ende des Schulkurses laut Plan."),
];

const lStadtfest = clip(
  "radiotipp-stadtfest-einmal-v5",
  "Radiotipp: Das Altstadtfest",
  "Kultur: Stadtfest am Wochenende",
  [{ label: "Moderatorin", voice: "D" }],
  [
    "Moderatorin: Und noch ein Tipp fürs Wochenende: In Rheinfeld beginnt am Freitag das Altstadtfest, um neunzehn Uhr auf dem Marktplatz. Der Eintritt ist an allen Tagen frei, nur für das Konzert am Samstagabend im Schlosshof braucht man eine Karte für zwölf Euro.",
    "Moderatorin: Die Stadt bittet, nicht mit dem Auto zu kommen. In der Altstadt gibt es keine Parkplätze, und auf dem Messegelände ist am Samstag meist schon mittags alles voll. Der Shuttlebus vom Messegelände fährt außerdem nur am Sonntag. Am ganzen Wochenende fahren die Straßenbahnen alle zehn Minuten, und am Bahnhof gibt es einen kostenlosen Fahrradparkplatz.",
    "Moderatorin: Und falls es am Samstag regnet: Die Bühnen auf dem Marktplatz sind überdacht, dort läuft alles weiter. Auch der Flohmarkt am Fluss findet statt, die Händler haben Zelte. Nur das Konzert im Schlosshof wird dann auf Sonntagabend verschoben, die Karten bleiben gültig.",
  ],
  1,
);
const lo3 = forClip(lStadtfest);
const lStadtfestItems: SeedItem[] = [
  lo3.choice("detail", "MID",
    "Wann fährt der Shuttlebus vom Messegelände?",
    ["nur am Samstag", "an allen Tagen", "nur am Freitag", "nur am Sonntag"], 3,
    "„Der Shuttlebus vom Messegelände fährt außerdem nur am Sonntag.“ An allen Tagen ist der Eintritt frei; am Samstag ist das Messegelände voll; am Freitag beginnt das Fest."),
  lo3.choice("inference", "HARD",
    "Was passiert, wenn es am Samstag regnet?",
    [
      "Der Flohmarkt am Fluss findet erst am Sonntag statt.",
      "Die Karten für das Konzert werden zurückgezahlt.",
      "Das Programm auf den Bühnen wird unterbrochen.",
      "Das Konzert im Schlosshof wird auf Sonntag verlegt.",
    ], 3,
    "„Nur das Konzert im Schlosshof wird dann auf Sonntagabend verschoben, die Karten bleiben gültig.“ Die Bühnen sind überdacht, „dort läuft alles weiter“; der Flohmarkt findet statt, die Händler haben Zelte."),
];

const listening: SeedBankPart = {
  stimuli: [
    lPausen, lAufschieben, lTermin, lZahnarzt, lDurchsage, lUmfrage,
    lUrlaub, lHof, lFilm, lBruecke, lSchwimmbad, lStadtfest,
  ],
  items: [
    ...lPausenItems, ...lAufschiebenItems, ...lTerminItems, ...lZahnarztItems, ...lDurchsageItems, ...lUmfrageItems,
    ...lUrlaubItems, ...lHofItems, ...lFilmItems, ...lBrueckeItems, ...lSchwimmbadItems, ...lStadtfestItems,
  ],
};

// ================================================================ WRITING

const FORUM = "neutral/sachlich (Forumsbeitrag)";
const FORMAL = "formell (Sie)";

function writingTask(
  skill: string,
  within: Within,
  words: [number, number],
  prompt: string,
  contentPoints: string[],
  studentPoints: string[],
  register: string,
  explanation: string,
): SeedItem {
  return {
    section: "WRITING",
    level: LEVEL,
    type: "WRITING_PROMPT",
    skillTag: `writing.${skill}`,
    within,
    prompt,
    content: { kind: "WRITING", minWords: words[0], maxWords: words[1] },
    key: { kind: "NONE" },
    rubric: { contentPoints, register, studentPoints },
    explanation,
  };
}

const FORUM_WORDS: [number, number] = [120, 200];
const MESSAGE_WORDS: [number, number] = [80, 140];
const COMPLAINT_WORDS: [number, number] = [100, 170];
const FORUM_EXPLANATION =
  "Bewertung nach Erfüllung (alle vier Punkte, Textsorte, Länge ca. 150 Wörter), Kohärenz (Einleitung, Schluss, Verknüpfung), Wortschatz und Strukturen. Weniger als die Hälfte der Wortzahl oder Themaverfehlung: Erfüllung E, Aufgabe 0 Punkte.";
const MESSAGE_EXPLANATION =
  "Bewertung nach Erfüllung (alle Punkte, formelle Anrede und Gruß, Länge ca. 100 Wörter), Kohärenz, Wortschatz und Strukturen; höfliche Bitten (Konjunktiv II) werden erwartet.";

const writingItems: SeedItem[] = [
  writingTask("opinion", "MID", FORUM_WORDS,
    "Sie lesen in einem Online-Forum die Frage: „Sollen alle Beschäftigten das Recht haben, von zu Hause aus zu arbeiten?“\n\n" +
      "Schreiben Sie einen Forumsbeitrag (ca. 150 Wörter). Gehen Sie auf die folgenden Punkte ein:\n" +
      "- Äußern Sie Ihre Meinung zu einem Recht auf Homeoffice.\n" +
      "- Nennen Sie Vor- und Nachteile des Homeoffice für Beschäftigte.\n" +
      "- Für welche Berufe kommt Homeoffice nicht in Frage? Nennen Sie Beispiele.\n" +
      "- Schlagen Sie eine andere Möglichkeit vor, Arbeit flexibler zu gestalten.\n\n" +
      "Schreiben Sie eine passende Einleitung und einen Schluss.",
    [
      "eigene, begründete Meinung zu einem Recht auf Homeoffice",
      "mindestens ein Vorteil und ein Nachteil für Beschäftigte",
      "Berufe, in denen Homeoffice nicht möglich ist, mit Beispiel",
      "Vorschlag für eine andere flexible Arbeitsform (z. B. Gleitzeit, Teilzeit, Arbeitszeitkonto)",
    ],
    [
      "Ihre Meinung zu einem Recht auf Homeoffice",
      "Vor- und Nachteile für Beschäftigte",
      "Berufe ohne Homeoffice, mit Beispielen",
      "eine andere Möglichkeit für flexibles Arbeiten",
      "Einleitung und Schluss",
    ],
    FORUM, FORUM_EXPLANATION),
  writingTask("opinion", "HARD", FORUM_WORDS,
    "In einem Forum für Berufstätige wird diskutiert: „Wer soll für berufliche Weiterbildung bezahlen: die Beschäftigten selbst oder die Arbeitgeber?“\n\n" +
      "Schreiben Sie einen Forumsbeitrag (ca. 150 Wörter). Gehen Sie auf die folgenden Punkte ein:\n" +
      "- Warum ist Weiterbildung heute im Beruf wichtig?\n" +
      "- Welche Vorteile haben Arbeitgeber von gut ausgebildeten Beschäftigten?\n" +
      "- Nennen Sie ein Beispiel aus Ihrer eigenen Erfahrung oder Ihrem Umfeld.\n" +
      "- Wer sollte Ihrer Meinung nach die Kosten tragen? Begründen Sie.\n\n" +
      "Schreiben Sie eine passende Einleitung und einen Schluss.",
    [
      "Bedeutung von Weiterbildung heute (z. B. Digitalisierung, neue Anforderungen)",
      "Nutzen für Arbeitgeber",
      "konkretes Beispiel aus eigener Erfahrung oder Umfeld",
      "eigene begründete Position zur Kostenfrage, ggf. mit Kompromiss",
    ],
    [
      "warum Weiterbildung heute wichtig ist",
      "Vorteile für Arbeitgeber",
      "ein Beispiel aus Ihrer Erfahrung oder Ihrem Umfeld",
      "wer die Kosten tragen sollte, mit Begründung",
      "Einleitung und Schluss",
    ],
    FORUM, FORUM_EXPLANATION),
  writingTask("opinion", "MID", FORUM_WORDS,
    "In einem Online-Forum wird gefragt: „Sollen Geschäfte auch sonntags öffnen dürfen?“\n\n" +
      "Schreiben Sie einen Forumsbeitrag (ca. 150 Wörter). Gehen Sie auf die folgenden Punkte ein:\n" +
      "- Welche Vorteile hätten offene Geschäfte am Sonntag für Kundinnen und Kunden?\n" +
      "- Welche Nachteile könnte das für die Beschäftigten im Handel haben?\n" +
      "- Wie ist die Situation in Ihrer Stadt oder Region?\n" +
      "- Wie sollte eine gute Regelung Ihrer Meinung nach aussehen?\n\n" +
      "Schreiben Sie eine passende Einleitung und einen Schluss.",
    [
      "Vorteile für Kundschaft (z. B. Flexibilität, Zeit zum Einkaufen)",
      "Nachteile für Beschäftigte (z. B. Familienzeit, Erholung, Schichtarbeit)",
      "Situation in der eigenen Stadt oder Region (Öffnungszeiten, Gewohnheiten)",
      "eigener Vorschlag für eine Regelung mit Begründung",
    ],
    [
      "Vorteile für die Kundschaft",
      "Nachteile für die Beschäftigten",
      "die Situation in Ihrer Stadt oder Region",
      "Ihr Vorschlag für eine gute Regelung",
      "Einleitung und Schluss",
    ],
    FORUM, FORUM_EXPLANATION),
  writingTask("formal", "EASY", MESSAGE_WORDS,
    "Sie besuchen einen Weiterbildungskurs zum Thema Projektmanagement. Wegen einer Dienstreise können Sie an den nächsten beiden Terminen nicht teilnehmen. Schreiben Sie eine E-Mail an die Kursleiterin, Frau Lorenz (ca. 100 Wörter).\n\n" +
      "- Erklären Sie Ihre Situation.\n" +
      "- Fragen Sie, wie Sie den verpassten Stoff nachholen können.\n" +
      "- Machen Sie einen Vorschlag, wie Sie trotzdem teilnehmen könnten.\n" +
      "- Fragen Sie, ob Sie das Zertifikat trotzdem bekommen.",
    [
      "Erklärung: Dienstreise, zwei Termine verpasst",
      "Frage nach dem Nachholen des Stoffes (z. B. Unterlagen, Aufzeichnung)",
      "konkreter Vorschlag (z. B. Online-Teilnahme, Zusatzaufgabe)",
      "Frage nach dem Zertifikat; formelle Anrede und Gruß",
    ],
    [
      "Ihre Situation erklären",
      "fragen, wie Sie den Stoff nachholen können",
      "vorschlagen, wie Sie trotzdem teilnehmen könnten",
      "nach dem Zertifikat fragen",
      "Anrede und Gruß",
    ],
    FORMAL, MESSAGE_EXPLANATION),
  writingTask("formal", "MID", MESSAGE_WORDS,
    "Sie möchten ab dem nächsten Monat einen Abendkurs besuchen, der zweimal pro Woche um 17 Uhr beginnt. Schreiben Sie Ihrem Vorgesetzten, Herrn Okafor, eine E-Mail (ca. 100 Wörter).\n\n" +
      "- Bitten Sie um eine Änderung Ihrer Arbeitszeiten.\n" +
      "- Beschreiben Sie den Kurs und warum er für Sie wichtig ist.\n" +
      "- Machen Sie einen konkreten Vorschlag für Ihre neuen Arbeitszeiten.\n" +
      "- Erklären Sie, wie Ihre Aufgaben im Team trotzdem erledigt werden.",
    [
      "höfliche Bitte um geänderte Arbeitszeiten",
      "Kurs beschrieben und Nutzen begründet",
      "konkreter Zeitvorschlag (z. B. früher anfangen, früher gehen)",
      "Lösung für das Team (Vertretung, Erreichbarkeit); formelle Anrede und Gruß",
    ],
    [
      "um eine Änderung der Arbeitszeiten bitten",
      "den Kurs beschreiben und warum er wichtig ist",
      "neue Arbeitszeiten konkret vorschlagen",
      "wie die Aufgaben im Team erledigt werden",
      "Anrede und Gruß",
    ],
    FORMAL, MESSAGE_EXPLANATION),
  writingTask("formal", "HARD", MESSAGE_WORDS,
    "Sie haben im Auftrag Ihrer Firma an einer zweitägigen Fachtagung teilgenommen. Leider gab es einige organisatorische Probleme. Schreiben Sie eine E-Mail an den Veranstalter (ca. 100 Wörter).\n\n" +
      "- Beschreiben Sie, welche Probleme es gab.\n" +
      "- Zeigen Sie Verständnis für die Situation des Veranstalters.\n" +
      "- Fordern Sie eine angemessene Lösung, zum Beispiel eine teilweise Erstattung.\n" +
      "- Machen Sie einen Vorschlag für zukünftige Veranstaltungen.",
    [
      "mindestens zwei konkrete Probleme sachlich beschrieben",
      "Verständnis gezeigt, ohne die Kritik zurückzunehmen",
      "klare, höfliche Forderung (z. B. teilweise Erstattung, Gutschein)",
      "konstruktiver Vorschlag für die Zukunft; formelle Anrede und Gruß",
    ],
    [
      "die Probleme beschreiben",
      "Verständnis für den Veranstalter zeigen",
      "eine angemessene Lösung fordern",
      "einen Vorschlag für künftige Veranstaltungen machen",
      "Anrede und Gruß",
    ],
    FORMAL, MESSAGE_EXPLANATION),
  writingTask("complaint", "MID", COMPLAINT_WORDS,
    "Sie haben ein Wellness-Wochenende gebucht, das in einer Anzeige beworben wurde. Leider war nicht alles so, wie versprochen. Lesen Sie die Anzeige und Ihre Notizen und schreiben Sie eine E-Mail an das Hotel (ca. 120 Wörter).\n\n" +
      "Anzeige: „Seehotel Seeblick: Wellness-Wochenende für 189 Euro pro Person. Zwei Nächte im Doppelzimmer mit Seeblick, reichhaltiges Frühstücksbuffet bis 11 Uhr, freier Eintritt in die Saunalandschaft. Garantiert ruhige Lage!“\n\n" +
      "Ihre Notizen:\n" +
      "- Zimmer zur Straße, kein Seeblick\n" +
      "- ab 7 Uhr Baulärm vor dem Haus\n" +
      "- Frühstücksbuffet um 10 Uhr fast leer\n" +
      "- Sauna wegen Reparatur geschlossen\n\n" +
      "Beschreiben Sie alle vier Punkte aus Ihren Notizen und sagen Sie, was Sie vom Hotel erwarten.",
    [
      "Bezug auf die Anzeige und das gebuchte Angebot",
      "alle vier Mängel sachlich beschrieben (Zimmer, Lärm, Frühstück, Sauna)",
      "klare, höfliche Forderung (z. B. teilweise Erstattung, Gutschein) mit Begründung",
      "formelle Anrede und Gruß, ruhiger Ton ohne Beleidigungen",
    ],
    [
      "sich auf die Anzeige beziehen",
      "alle vier Mängel aus Ihren Notizen beschreiben",
      "eine Lösung verlangen",
      "Anrede und Gruß",
    ],
    FORMAL,
    "Beschwerde auf der Grundlage einer Anzeige und von Randnotizen (ÖSD-Muster Schreiben 1). Bewertung: Erfüllung (alle Notizen aufgegriffen), Kohärenz, Wortschatz, Strukturen; Anrede und Gruß sind Pflicht."),
  writingTask("opinion", "MID", FORUM_WORDS,
    "In einer Zeitschrift lesen Sie die Überschrift: „Immer mehr Menschen verzichten auf ein eigenes Auto.“ Schreiben Sie dazu einen Leserbrief (ca. 150 Wörter). Gehen Sie auf die folgenden Punkte ein:\n" +
      "- Wie finden Sie diese Entwicklung?\n" +
      "- Welche Erfahrungen haben Sie oder Ihr Umfeld mit Bus, Bahn, Fahrrad oder Carsharing?\n" +
      "- Wie ist die Situation in Ihrer Stadt oder Region?\n" +
      "- Was sollte sich ändern, damit mehr Menschen auf das Auto verzichten?\n\n" +
      "Schreiben Sie eine passende Einleitung und einen Schluss.",
    [
      "eigene, begründete Meinung zur Entwicklung",
      "konkrete Erfahrung mit anderen Verkehrsmitteln",
      "Vergleich mit der Situation in der eigenen Stadt oder Region (Verkehrsangebot, Gewohnheiten)",
      "Vorschlag, was sich ändern sollte, mit Begründung",
    ],
    [
      "Ihre Meinung zu dieser Entwicklung",
      "eigene Erfahrungen mit anderen Verkehrsmitteln",
      "die Situation in Ihrer Stadt oder Region",
      "ein Vorschlag, was sich ändern sollte",
      "Einleitung und Schluss",
    ],
    "neutral/sachlich (Leserbrief)", FORUM_EXPLANATION),
];

const writing: SeedBankPart = { stimuli: [], items: writingItems };

// ================================================================ SPEAKING

const TALK = { thinkSeconds: 180, answerSeconds: 300, maxTakes: 1 };
const DEBATE = { thinkSeconds: 60, answerSeconds: 180, maxTakes: 1 };
const DISCUSSION = { thinkSeconds: 60, answerSeconds: 150, maxTakes: 1 };
const SHORT = { thinkSeconds: 60, answerSeconds: 120, maxTakes: 2 };

function speakingTask(
  skill: string,
  within: Within,
  timing: { thinkSeconds: number; answerSeconds: number; maxTakes: number },
  prompt: string,
  contentPoints: string[],
  studentPoints: string[],
  register: string | undefined,
  explanation: string,
): SeedItem {
  return {
    section: "SPEAKING",
    level: LEVEL,
    type: "SPEAKING_PROMPT",
    skillTag: `speaking.${skill}`,
    within,
    prompt,
    content: { kind: "SPEAKING", ...timing },
    key: { kind: "NONE" },
    rubric: register ? { contentPoints, register, studentPoints } : { contentPoints, studentPoints },
    explanation,
  };
}

const TALK_EXPLANATION =
  "Vortrag mit Struktur (Einleitung, Beschreibung, Argumentation, Schluss). Bewertung: Erfüllung, Kohärenz, Wortschatz, Strukturen, Aussprache.";
const DISCUSSION_EXPLANATION =
  "Diskussionsbeitrag als Reaktion auf eine Gegenposition. Bewertung: Erfüllung, Interaktion (auf das Argument eingehen), Wortschatz, Strukturen, Aussprache.";

const speakingItems: SeedItem[] = [
  speakingTask("presentation", "MID", TALK,
    "Halten Sie einen kurzen Vortrag (3 bis 4 Minuten) zum Thema „Lebenslanges Lernen: Muss man im Beruf ständig dazulernen?“\n\n" +
      "- Stellen Sie das Thema vor und erklären Sie, worum es geht.\n" +
      "- Berichten Sie von Ihren eigenen Erfahrungen mit Lernen oder Weiterbildung.\n" +
      "- Nennen Sie Vor- und Nachteile und geben Sie Beispiele.\n" +
      "- Sagen Sie Ihre Meinung und kommen Sie zu einem Schluss.",
    [
      "Einleitung: Thema genannt und kurz erklärt",
      "eigene Erfahrung mit Lernen oder Weiterbildung",
      "Vor- und Nachteile mit Beispielen",
      "begründete Meinung und klarer Schluss",
    ],
    [
      "das Thema vorstellen und erklären",
      "eigene Erfahrungen mit Lernen oder Weiterbildung",
      "Vor- und Nachteile mit Beispielen",
      "Ihre Meinung und ein Schluss",
    ],
    undefined, TALK_EXPLANATION),
  speakingTask("presentation", "HARD", TALK,
    "Halten Sie einen kurzen Vortrag (3 bis 4 Minuten) zum Thema „Mehrmals im Leben den Beruf wechseln: Chance oder Risiko?“\n\n" +
      "- Stellen Sie das Thema vor.\n" +
      "- Beschreiben Sie, warum Menschen heute ihren Beruf wechseln.\n" +
      "- Wägen Sie Chancen und Risiken gegeneinander ab.\n" +
      "- Sagen Sie Ihre Meinung und fassen Sie am Ende zusammen.",
    [
      "Einleitung mit Thema und Aufbau des Vortrags",
      "Gründe für einen Berufswechsel (z. B. Technik, Interessen, Arbeitsmarkt)",
      "Chancen und Risiken gegeneinander abgewogen",
      "eigene Position und Zusammenfassung",
    ],
    [
      "das Thema vorstellen",
      "warum Menschen heute den Beruf wechseln",
      "Chancen und Risiken abwägen",
      "Ihre Meinung und eine Zusammenfassung",
    ],
    undefined, TALK_EXPLANATION),
  speakingTask("discussion", "MID", DISCUSSION,
    "Ein Kollege sagt in einer Diskussion: „Großraumbüros sind modern und fördern die Zusammenarbeit. Einzelbüros sind nicht mehr zeitgemäß.“\n\n" +
      "Reagieren Sie auf diese Aussage. Sagen Sie, ob Sie zustimmen, begründen Sie Ihre Position mit Argumenten und Beispielen, gehen Sie auf sein Argument ein und machen Sie einen Kompromissvorschlag.",
    [
      "klare Reaktion auf die Aussage (Zustimmung, Widerspruch oder teilweise)",
      "mindestens zwei Argumente mit Beispiel",
      "Eingehen auf das Argument der Zusammenarbeit",
      "Kompromissvorschlag (z. B. Ruhezonen, Mischformen)",
    ],
    [
      "ob Sie zustimmen",
      "Argumente und Beispiele",
      "auf das Argument des Kollegen eingehen",
      "ein Kompromissvorschlag",
    ],
    undefined, DISCUSSION_EXPLANATION),
  speakingTask("discussion", "HARD", DISCUSSION,
    "Eine Gesprächspartnerin sagt: „Bei der Auswahl neuer Mitarbeiter sollten Unternehmen mehr auf die Persönlichkeit achten als auf Zeugnisse und Abschlüsse.“\n\n" +
      "Nehmen Sie Stellung. Begründen Sie Ihre Meinung, nennen Sie ein Gegenargument und entkräften oder relativieren Sie es, und fassen Sie Ihre Position am Ende zusammen.",
    [
      "eigene Position klar formuliert",
      "Begründung mit Argumenten und Beispiel",
      "Gegenargument genannt und darauf reagiert",
      "Zusammenfassung der Position",
    ],
    [
      "Ihre Meinung mit Begründung",
      "ein Gegenargument nennen und darauf reagieren",
      "Ihre Position am Ende zusammenfassen",
    ],
    undefined, DISCUSSION_EXPLANATION),
  speakingTask("description", "EASY", SHORT,
    "Erzählen Sie von einer schwierigen Situation in Ihrem Berufs-, Studien- oder Schulalltag. Was ist passiert? Wie haben Sie reagiert? Was war das Ergebnis, und was haben Sie daraus gelernt?",
    [
      "Situation verständlich beschrieben",
      "eigene Reaktion und Vorgehen",
      "Ergebnis der Situation",
      "Lehre oder Rückblick (z. B. was man heute anders machen würde)",
    ],
    [
      "was passiert ist",
      "wie Sie reagiert haben",
      "was das Ergebnis war",
      "was Sie daraus gelernt haben",
    ],
    undefined,
    "Zusammenhängende Erzählung in der Vergangenheit; erwartet werden Zeitformen (Perfekt, Präteritum), Konnektoren und ggf. Konjunktiv II (\"würde heute anders ...\")."),
  speakingTask("message", "MID", SHORT,
    "Ihnen ist im Team ein Problem im Arbeitsablauf aufgefallen (zum Beispiel doppelte Arbeit oder lange Wartezeiten). Hinterlassen Sie Ihrer Teamleiterin, Frau Rossi, eine Sprachnachricht.\n\n" +
      "- Beschreiben Sie das Problem.\n" +
      "- Schlagen Sie eine Lösung vor.\n" +
      "- Erklären Sie, welche Vorteile Ihre Lösung hätte.\n" +
      "- Bitten Sie um einen Gesprächstermin.",
    [
      "Problem konkret beschrieben",
      "realistischer Lösungsvorschlag",
      "Vorteile der Lösung begründet",
      "höfliche Bitte um einen Termin, passende Begrüßung und Verabschiedung",
    ],
    [
      "das Problem beschreiben",
      "eine Lösung vorschlagen",
      "die Vorteile Ihrer Lösung erklären",
      "um einen Gesprächstermin bitten",
      "Begrüßung und Verabschiedung",
    ],
    FORMAL,
    "Höfliche, formelle Sprachnachricht an eine Vorgesetzte. Bewertung: Erfüllung, Kohärenz, Register (Sie, Konjunktiv II), Wortschatz, Strukturen, Aussprache."),
  speakingTask("debate", "HARD", DEBATE,
    "Rollengespräch. Die Stadt plant, die Innenstadt für private Autos zu sperren. Sie nehmen an einer Diskussion teil und vertreten die Position DAFÜR. Ihr Gesprächspartner sagt: „Die Geschäfte verlieren ihre Kundschaft, Lieferungen werden teurer, und wer vom Land kommt, fährt künftig lieber gleich in die Stadt nebenan.“\n\n" +
      "Bleiben Sie in Ihrer Rolle. Gehen Sie auf alle drei Einwände ein und bringen Sie mindestens zwei neue Argumente, die Ihr Gesprächspartner noch nicht genannt hat. Nennen Sie ein Beispiel aus einer Stadt, die Sie kennen, und machen Sie am Ende einen Kompromissvorschlag.",
    [
      "Rolle (dafür) klar eingehalten",
      "auf die drei Einwände eingegangen",
      "mindestens zwei neue Argumente mit Begründung",
      "Beispiel aus einer bekannten Stadt",
      "Kompromissvorschlag am Ende",
    ],
    [
      "Ihre Position vertreten",
      "auf alle drei Einwände reagieren",
      "neue Argumente nennen",
      "ein Beispiel aus einer Stadt, die Sie kennen",
      "einen Kompromiss vorschlagen",
    ],
    undefined,
    "Rollengebundene Diskussion (ÖSD-Muster Sprechen 3): Die Rolle ist vorgegeben, bewertet wird auch, ob neue Argumente statt bloßer Wiederholung kommen. Bewertung: Erfüllung, Interaktion, Wortschatz, Strukturen, Aussprache."),
];

// ---------------------------------------------------------------- Picture tasks (describe, interpret, give an opinion)

const PICTURE = { thinkSeconds: 60, answerSeconds: 150, maxTakes: 2 };
const PICTURE_EXPLANATION =
  "Bildbeschreibung mit Deutung und Meinung. Bewertung: Erfüllung (beschreiben, deuten, Stellung nehmen), Kohärenz, Wortschatz, Strukturen, Aussprache. Die Bewertung stützt sich auf die Bildbeschreibung in den Inhaltspunkten.";

function pictureTask(
  within: Within,
  imageId: string,
  prompt: string,
  contentPoints: string[],
  studentPoints: string[],
): SeedItem {
  return {
    section: "SPEAKING",
    level: LEVEL,
    type: "SPEAKING_PROMPT",
    skillTag: "speaking.picture",
    within,
    prompt,
    content: { kind: "SPEAKING", ...PICTURE, images: [img(imageId)] },
    key: { kind: "NONE" },
    rubric: { contentPoints, studentPoints },
    explanation: PICTURE_EXPLANATION,
  };
}

const pictureItems: SeedItem[] = [
  pictureTask("MID", "scene.b2.car-sharing",
    "Sehen Sie sich das Bild an und sprechen Sie etwa zwei Minuten.\n\n" +
      "- Beschreiben Sie, was Sie auf dem Bild sehen.\n" +
      "- Erklären Sie, wofür das Bild stehen könnte.\n" +
      "- Nennen Sie Vor- und Nachteile von Elektroautos.\n" +
      "- Wie ist die Situation in Ihrer Stadt oder Region, und was ist Ihre Meinung dazu?",
    [
      "Beschreibung: ein Elektroauto wird an einer Ladesäule aufgeladen",
      "Deutung: Wandel in der Mobilität, Klimaschutz, Alternative zum Verbrennungsmotor",
      "Vorteile (z. B. weniger Abgase, leise) und Nachteile (z. B. Ladezeit, Reichweite, Preis)",
      "Situation in der eigenen Stadt oder Region (Ladestationen, Nutzung von Elektroautos)",
      "eigene, begründete Meinung",
    ],
    [
      "beschreiben, was auf dem Bild zu sehen ist",
      "erklären, wofür das Bild stehen könnte",
      "Vor- und Nachteile nennen",
      "die Situation in Ihrer Stadt oder Region",
      "Ihre Meinung mit Begründung",
    ]),
  pictureTask("MID", "scene.b2.crowded-tram",
    "Sehen Sie sich das Bild an und sprechen Sie etwa zwei Minuten.\n\n" +
      "- Beschreiben Sie die Situation auf dem Bild.\n" +
      "- Was könnte der Grund dafür sein, dass der Bus so voll ist?\n" +
      "- Welche Folgen hat das für die Fahrgäste?\n" +
      "- Was sollte sich Ihrer Meinung nach im öffentlichen Nahverkehr ändern? Wie ist es in Ihrer Stadt oder Region?",
    [
      "Beschreibung: Fahrgäste stehen dicht gedrängt in einem vollen Bus",
      "mögliche Gründe (z. B. Berufsverkehr, zu wenige Fahrzeuge, seltene Verbindungen)",
      "Folgen für die Fahrgäste (z. B. Stress, Verspätung, kein Sitzplatz, Ansteckungsgefahr)",
      "eigener Vorschlag für Verbesserungen (z. B. dichtere Takte, mehr Busse, günstigere Tickets)",
      "Vergleich mit der Situation in der eigenen Stadt oder Region",
    ],
    [
      "die Situation beschreiben",
      "mögliche Gründe für den vollen Bus nennen",
      "Folgen für die Fahrgäste erklären",
      "Verbesserungen vorschlagen",
      "die Situation in Ihrer Stadt oder Region",
    ]),
  pictureTask("HARD", "scene.b2.senior-with-tablet",
    "Sehen Sie sich das Bild an und sprechen Sie etwa zwei Minuten.\n\n" +
      "- Beschreiben Sie, was Sie sehen.\n" +
      "- Was kann ein Tablet oder Smartphone im Alltag für Menschen bedeuten, die nicht mit digitalen Geräten aufgewachsen sind?\n" +
      "- Welche Chancen und welche Probleme sehen Sie dabei?\n" +
      "- Wer sollte helfen, damit alle digitale Angebote nutzen können? Nehmen Sie Stellung.",
    [
      "Beschreibung: ein älterer Mann sitzt auf dem Sofa und benutzt ein Tablet",
      "Deutung: Technik im Alltag, Kontakt zur Familie, Information, Unterhaltung",
      "Chancen (z. B. Verbindung mit anderen, Selbstständigkeit) und Probleme (z. B. Überforderung, Betrug, fehlende Hilfe)",
      "Vorschlag, wer unterstützen sollte (Familie, Kurse, Bibliotheken, Stadt)",
      "begründete eigene Stellungnahme, ggf. Beispiel aus der Stadt oder Region",
    ],
    [
      "beschreiben, was auf dem Bild zu sehen ist",
      "was digitale Geräte im Alltag bedeuten können",
      "Chancen und Probleme abwägen",
      "wer helfen sollte",
      "Ihre Stellungnahme mit Begründung",
    ]),
  pictureTask("EASY", "scene.b2.waste-sorting",
    "Sehen Sie sich das Bild an und sprechen Sie etwa zwei Minuten.\n\n" +
      "- Beschreiben Sie, was auf dem Bild zu sehen ist.\n" +
      "- Wofür sind diese Tonnen gedacht, und wie funktioniert das System?\n" +
      "- Warum ist Mülltrennung sinnvoll, und wo gibt es Schwierigkeiten?\n" +
      "- Wie wird in Ihrer Stadt oder Region mit Müll umgegangen, und was ist Ihre Meinung dazu?",
    [
      "Beschreibung: vier bunte Mülltonnen stehen nebeneinander zur Mülltrennung",
      "Erklärung: verschiedene Tonnen für verschiedene Abfälle (Glas, Verpackungen, Papier und Pappe, Bioabfall; die Aufschriften auf den Tonnen sind spanisch)",
      "Vorteile der Mülltrennung (Recycling, Umweltschutz) und mögliche Schwierigkeiten (z. B. Unsicherheit, falsch sortierter Müll)",
      "Situation in der eigenen Stadt oder Region",
      "eigene, begründete Meinung oder Verbesserungsvorschlag",
    ],
    [
      "beschreiben, was auf dem Bild zu sehen ist",
      "erklären, wofür die Tonnen gedacht sind und wie das System funktioniert",
      "Vorteile und Schwierigkeiten nennen",
      "die Situation in Ihrer Stadt oder Region",
      "Ihre Meinung mit Begründung",
    ]),
];

const speaking: SeedBankPart = { stimuli: [], items: [...speakingItems, ...pictureItems] };

const B2_BASE: LevelParts = { grammar, reading, listening, writing, speaking };

/** The base units above plus the round 3 additions (b2-more.ts). */
export const B2_PARTS: LevelParts = withParts(B2_BASE, B2_MORE);
