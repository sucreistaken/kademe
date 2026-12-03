import type { TfngValue } from "@/lib/exam/types";
import { cloze } from "../cloze";
import { cTest } from "../ctest";
import { img } from "../image";
import { wordBank } from "../wordbank";
import { LISTENING_RF, READING_RF } from "../instructions";
import { withParts, type LevelParts } from "../author";
import { A2_MORE } from "./a2-more";
import type { SeedItem, SeedStimulus } from "../types";

/*
 * A seed item's text is part of its seed key (seed-key.ts). Changing the
 * wording of an item here makes it a new item: the bank top-up then adds it
 * next to the old one in every organisation that already has the old one. To
 * fix wording, add a new item (and retire the old row) rather than editing.
 */

/**
 * A2 starter bank, written against docs/EXAM-BANK-RESEARCH.md (A2 section and
 * the item-writing rules). All texts are original. Grammar also holds three
 * MC cloze texts and three word banks (spec 2026-10-18).
 *
 * Single-choice items have four options (Goethe practice uses three; the
 * fourth, d, is an extra wrong distractor). The key position is given
 * explicitly and spread over a, b and c in every section.
 */

const LEVEL = "A2" as const;

type Within = NonNullable<SeedItem["within"]>;
type Pos = 0 | 1 | 2 | 3;
type Option4 = [string, string, string, string];

const IDS = ["a", "b", "c", "d"] as const;

function choiceContent(options: Option4, correct: Pos) {
  return {
    content: { kind: "CHOICE" as const, options: options.map((text, i) => ({ id: IDS[i], text })) },
    key: { kind: "CHOICE" as const, correct: [IDS[correct]] },
  };
}

function tfngContent(statements: Array<[string, TfngValue]>) {
  const ids = statements.map((_, i) => `s${i + 1}`);
  return {
    content: { kind: "TFNG" as const, statements: statements.map(([text], i) => ({ id: ids[i], text })), twoWay: true },
    key: { kind: "TFNG" as const, answers: Object.fromEntries(statements.map(([, v], i) => [ids[i], v])) },
  };
}

// ================================================================ GRAMMAR

function gChoice(skill: string, within: Within, prompt: string, options: Option4, correct: Pos, explanation: string): SeedItem {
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

/** One gap. With `choices` it is a drop-down, without it the student types. */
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
  // ---------------------------------------------------------------- EASY
  gChoice("perfekt", "EASY",
    "Am Samstag ___ wir mit dem Fahrrad an den See gefahren.",
    ["haben", "sind", "seid", "sein"], 1,
    "\"fahren\" ist ein Verb der Bewegung, das Perfekt bildet es mit \"sein\". Zu \"wir\" gehört \"sind\"; \"seid\" ist die ihr-Form."),
  gChoice("praeteritum", "EASY",
    "Gestern ___ ich keine Zeit, ich musste lange arbeiten.",
    ["habe", "hat", "hatte", "hattet"], 2,
    "\"Gestern\" verlangt Vergangenheit; bei \"haben\" nimmt man meist das Präteritum: ich hatte. \"habe\" ist Präsens, \"hat\" passt nicht zu \"ich\"."),
  gChoice("dativ", "EASY",
    "Kannst du ___ bitte den Zucker geben?",
    ["mir", "mich", "meiner", "ich"], 0,
    "\"geben\": Person im Dativ, Sache im Akkusativ (den Zucker). Dativ von \"ich\" ist \"mir\"; \"mich\" ist Akkusativ."),
  gChoice("wechselpraeposition", "EASY",
    "Der Schlüssel liegt ___ Tisch.",
    ["auf den", "auf das", "auf dem", "auf der"], 2,
    "\"liegen\" beschreibt eine Position (wo?), also Dativ: auf dem Tisch. \"auf den\" wäre Akkusativ (wohin?)."),
  gChoice("nebensatz", "EASY",
    "Meine Kollegin sagt, dass ___.",
    ["sie morgen später kommt", "sie kommt morgen später", "kommt sie morgen später", "sie morgen kommt später"], 0,
    "Im dass-Satz steht das konjugierte Verb am Ende. Die anderen Optionen haben das Verb an zweiter bzw. erster Stelle."),
  gChoice("konnektor", "EASY",
    "Mein Auto ist kaputt, deshalb ___ mit dem Bus.",
    ["fahre ich heute", "ich fahre heute", "ich heute fahre", "heute ich fahre"], 0,
    "Nach \"deshalb\" (Position 1) folgt das Verb, dann das Subjekt: deshalb fahre ich heute. \"deshalb\" leitet keinen Nebensatz ein, das Verb steht also nicht am Ende."),
  gChoice("komparativ", "EASY",
    "Im Sommer fahre ich ___ mit dem Fahrrad als mit dem Bus.",
    ["gerner", "am liebsten", "lieber", "gern"], 2,
    "Komparativ von \"gern\" ist unregelmäßig: gern, lieber, am liebsten. Mit \"als\" steht der Komparativ. \"gerner\" gibt es nicht."),
  gChoice("konjunktiv2", "EASY",
    "Kellner: Was möchten Sie trinken? Gast: Ich ___ gern ein Wasser.",
    ["hatte", "habe", "hätte", "wäre"], 2,
    "Höfliche Bestellung mit Konjunktiv II: Ich hätte gern ... \"hatte\" ist Präteritum, \"habe gern\" bedeutet etwas anderes (etwas mögen)."),

  // ---------------------------------------------------------------- MID
  gGap("perfekt", "MID",
    "Hast du die E-Mail von Frau Weber schon {{g1}}? (beantworten)",
    ["beantwortet"], undefined,
    "Verben mit untrennbarer Vorsilbe (be-, ver-, er- ...) bilden das Partizip II ohne ge-: beantwortet. Typische Fehler: gebeantwortet, beantwortest."),
  gChoice("praeteritum", "MID",
    "Letzte Woche ___ Samir nicht zum Kurs kommen, er war krank.",
    ["kann", "konnte", "könnte", "können"], 1,
    "Vergangenheit von Modalverben: Präteritum ohne Umlaut, er konnte. \"könnte\" ist Konjunktiv II, \"kann\" ist Präsens."),
  gGap("wechselpraeposition", "MID",
    "Stell die Flaschen bitte in {{g1}} Kühlschrank.",
    ["den"], ["dem", "der", "den"],
    "\"stellen\" zeigt eine Richtung (wohin?), also Akkusativ; \"Kühlschrank\" ist maskulin: in den Kühlschrank."),
  gChoice("nebensatz", "MID",
    "Die Kundin hat gefragt, ___ das Paket schon angekommen ist.",
    ["dass", "wenn", "ob", "was"], 2,
    "Indirekte Ja/Nein-Frage: \"ob\". Nach \"fragen\" steht kein \"dass\"; \"wenn\" ist eine Bedingung oder Zeitangabe, keine Frage."),
  gGap("konnektor", "MID",
    "Ich kann heute nicht kommen, {{g1}} ich arbeiten muss.",
    ["weil"], ["denn", "weil", "deshalb"],
    "Das Verb \"muss\" steht am Ende, also ein Nebensatz: \"weil\". Nach \"denn\" stünde \"denn ich muss arbeiten\", nach \"deshalb\" Verb an Position 2."),
  gGap("komparativ", "MID",
    "Mein Deutsch ist jetzt viel {{g1}} als vor einem Jahr. (gut)",
    ["besser"], undefined,
    "Unregelmäßiger Komparativ: gut, besser, am besten. Mit \"als\" steht der Komparativ."),
  gGap("verb-praeposition", "MID",
    "Wir warten schon zwanzig Minuten {{g1}} den Bus.",
    ["auf"], ["für", "an", "auf"],
    "Feste Verbindung: warten auf + Akkusativ. \"warten für\" ist ein typischer Fehler (Einfluss aus anderen Sprachen)."),
  gGap("adjektivendung", "MID",
    "Ich suche eine {{g1}} Wohnung mit Balkon.",
    ["kleine"], ["kleinen", "kleine", "kleiner"],
    "Unbestimmter Artikel, feminin, Akkusativ: eine kleine Wohnung (Endung -e wie im Nominativ)."),

  // ---------------------------------------------------------------- HARD
  gGap("praeteritum", "HARD",
    "Wo {{g1}} ihr letztes Wochenende? Ich habe euch oft angerufen. (sein)",
    ["wart"], undefined,
    "Präteritum von \"sein\", 2. Person Plural: ihr wart. \"seid\" ist Präsens und passt nicht zu \"letztes Wochenende\". \"ward\" ist ein häufiger Schreibfehler (eine veraltete Form von \"werden\", nicht von \"sein\")."),
  gGap("dativ", "HARD",
    "Ich schenke {{g1}} Vater ein Buch.",
    ["meinem"], ["meinen", "meinem", "meiner"],
    "\"schenken\": Person im Dativ, Sache im Akkusativ. \"Vater\" ist maskulin, Dativ: meinem. \"meinen\" ist Akkusativ."),
  gChoice("wechselpraeposition", "HARD",
    "Ich ___ die Jacke auf das Bett.",
    ["liege", "lege", "lag", "legt"], 1,
    "\"auf das Bett\" (Akkusativ) zeigt eine Richtung, also das Handlungsverb \"legen\". \"liegen\" (liege, lag) steht mit Dativ (wo?)."),
  gChoice("nebensatz", "MID",
    "Ich rufe dich an, wenn ___.",
    ["ich bin zu Hause", "ich zu Hause bin", "bin ich zu Hause", "zu Hause ich bin"], 1,
    "Im wenn-Satz steht das konjugierte Verb am Ende: wenn ich zu Hause bin."),
  gChoice("nebensatz", "HARD",
    "Wenn es morgen regnet, ___.",
    ["wir bleiben zu Hause", "bleiben wir zu Hause", "wir zu Hause bleiben", "zu Hause wir bleiben"], 1,
    "Steht der wenn-Satz am Anfang, ist er Position 1. Im Hauptsatz folgt sofort das Verb, dann das Subjekt: ..., bleiben wir zu Hause (Verb, Komma, Verb). Das Verb am Ende gehört nur in den Nebensatz."),
  gChoice("reflexiv", "HARD",
    "Vor dem Essen wasche ich ___ die Hände.",
    ["mir", "mich", "sich", "mein"], 0,
    "Gibt es schon ein Akkusativobjekt (die Hände), steht das Reflexivpronomen im Dativ: ich wasche mir die Hände. \"sich\" ist die 3. Person."),
  gChoice("adjektivendung", "HARD",
    "Ich habe einen ___ Laptop gekauft.",
    ["neuen", "neuer", "neues", "neue"], 0,
    "Unbestimmter Artikel, maskulin, Akkusativ (einen): Adjektivendung -en, einen neuen Laptop."),
  gGap("konjunktiv2", "HARD",
    "{{g1}} Sie mir bitte helfen? Die Tasche ist so schwer. (können, Konjunktiv II)",
    ["Könnten"], undefined,
    "Höfliche Bitte mit Konjunktiv II von \"können\": Könnten Sie ...? \"Konnten\" (Präteritum, ohne Umlaut) ist ein typischer Fehler."),
];

const grammarCTest = cTest(LEVEL, "MID", {
  first: "Seit einem Monat arbeite ich in einer kleinen Bäckerei in meiner Stadt.",
  body:
    "Ich stehe jeden Morgen sehr früh auf, denn wir beginnen schon um fünf Uhr. " +
    "Zuerst backen wir das Brot, dann die Kuchen. Um sieben kommen die ersten Kunden. " +
    "Nachmittags bin ich oft müde, aber ich habe früh Feierabend.",
  last: "Die Arbeit macht mir viel Spaß, und meine Kolleginnen und Kollegen helfen mir immer.",
  // g10 "da...": danach is as correct as dann; g14 "Kun...": Kundinnen is as correct as Kunden.
  variants: { 10: ["nach"], 14: ["dinnen"] },
  // Wrong parts by the gap whose stem they target.
  distractors: {
    1: ["eht"], 2: ["gens"], 3: ["ühe"], 4: ["r"],
    5: ["nnt"], 6: ["nd"], 7: ["hren"], 8: ["ke"],
    9: ["em"], 11: ["hens"], 12: ["bte"], 14: ["de"],
    15: ["ist"], 16: ["der"], 18: ["st"],
  },
});

// Moving into a new flat with a friend.
const grammarCTest2 = cTest(LEVEL, "MID", {
  first: "Letzten Monat bin ich mit meiner Freundin Sofia in eine neue Wohnung gezogen.",
  body:
    "Die Wohnung hat drei Zimmer, eine kleine Küche und einen Balkon. " +
    "Beim Umzug hat uns mein Bruder geholfen, weil die Möbel sehr schwer waren. " +
    "Am Abend waren wir ziemlich müde, aber wir haben noch zusammen auf dem Balkon gegessen.",
  last: "Jetzt fühlen wir uns schon wie zu Hause, und bald wollen wir unsere Freunde zu einem kleinen Fest einladen.",
  // Wrong parts by the gap whose stem they target.
  distractors: {
    1: ["nungen"], 2: ["itte"], 3: ["nem"], 4: ["chen"],
    5: ["ner"], 6: ["vor"], 7: ["aben"], 8: ["ine"],
    9: ["lft"], 12: ["r"], 13: ["ende"], 15: ["den"],
    16: ["er"], 18: ["us"], 19: ["kone"],
  },
});

// A day trip by train that went wrong.
const grammarCTest3 = cTest(LEVEL, "MID", {
  first: "Am Sonntag wollten Hao und seine Schwester Mei mit dem Zug ans Meer fahren, denn das Wetter sollte schön werden.",
  body:
    "Sie sind früh aufgestanden und pünktlich zum Bahnhof gegangen. Leider hatte ihr Zug eine Stunde Verspätung. " +
    "Unterwegs musste er zweimal lange halten, und die Fahrt hat vier Stunden gedauert. " +
    "Als sie endlich am Meer waren, hat es plötzlich angefangen zu regnen.",
  last: "Trotzdem haben sie in einem kleinen Café Kuchen gegessen und viel gelacht.",
  // g4 "Bah...": "zum Bahnsteig gegangen" is as correct as "zum Bahnhof gegangen".
  // g18 "h...": "Als sie endlich am Meer waren, hatte es ... angefangen" (als + Plusquamperfekt) is idiomatic too.
  variants: { 4: ["nsteig"], 18: ["atte"] },
  // Wrong parts by the gap whose stem they target.
  distractors: {
    1: ["ch"], 2: ["tehen"], 3: ["tliche"], 4: ["nhöfe"],
    6: ["hm"], 7: ["ner"], 8: ["ätungen"], 9: ["sten"],
    10: ["ite"], 11: ["te"], 12: ["as"], 13: ["aben"],
    15: ["ber"], 18: ["atten"], 20: ["um"],
  },
});

// MC cloze texts and word banks (spec 2026-10-18), each set easy to hard.
const grammarTexts: SeedItem[] = [
  cloze(LEVEL, "EASY", {
    title: "Ein Wochenende in Berlin",
    first: "Letztes Wochenende war ich mit meinem Bruder in Berlin.",
    body:
      "Wir [[sind|haben|hatten|seid#perfekt.hilfsverb]] [[am|um|im|an#praeposition.zeit]] Freitagabend mit dem Zug hingefahren. " +
      "Das Hotel lag nicht weit [[von|zu|bei|aus#praeposition]] der Innenstadt. " +
      "Am Samstag haben wir den Fernsehturm [[besichtigt|besichtigen|besichtige|besichtigte#perfekt.partizip]]. " +
      "Danach sind wir in [[ein|einem|einen|eine#wechselpraeposition]] Museum gegangen. Das Museum war sehr [[interessant|interessiert|interessante|interessieren#adjektiv]]. " +
      "Am Abend haben wir in einem kleinen Restaurant gegessen. " +
      "Das Essen war gut und sogar [[billiger|billig|am billigsten|so billig#adjektiv.komparativ]] als in München. " +
      "Wir [[wollten|wollen|wollte|gewollt#modalverb]] danach noch ins Theater gehen, aber es gab keine Karten mehr. " +
      "Am Sonntag sind wir im Hotel geblieben, [[weil|denn|deshalb|obwohl#konnektor]] es den ganzen Tag geregnet hat. " +
      "Ich habe [[meiner|meine|meinem|meinen#dativ]] Mutter eine Karte geschrieben. " +
      "Die Reise hat [[uns|wir|unser|unsere#dativ]] sehr gut gefallen.",
    last: "Im Sommer möchten wir noch einmal nach Berlin fahren.",
    note: "Hilfsverb sein im Perfekt (g1), Zeitangabe am + Wochentagsteil (g2), von nach weit (g3), Partizip II (g4), in + Akkusativ bei Richtung (g5), prädikatives Adjektiv (g6), Komparativ mit als (g7), Modalverb im Präteritum (g8), weil mit Verb am Ende (g9), Dativ der Person bei schreiben (g10), gefallen + Dativ (g11).",
  }),
  cloze(LEVEL, "MID", {
    title: "Die neue Stelle",
    first: "Seit zwei Wochen arbeitet Marco in einer großen Firma in Stuttgart.",
    body:
      "Früher [[musste|muss|müsste|musst#modalverb]] er jeden Tag eine Stunde mit dem Bus fahren. Jetzt ist der Weg viel [[kürzer|kurz|kürzeste|kurzer#adjektiv.komparativ]]. " +
      "Er freut [[sich|ihn|ihm|er#reflexiv]] jeden Morgen auf die Arbeit. " +
      "Am [[ersten|erste|erster|erstes#adjektivendung]] Tag hat er [[den|dem|der|die#akkusativ]] Chef kennengelernt. " +
      "Der Chef hat gesagt, [[dass|das|wenn|ob#nebensatz]] Marco sehr gut ins Team passt. " +
      "Die Kollegen sind nett und helfen [[ihm|ihn|er|sein#dativ]] oft. Mittags essen alle zusammen [[in|im|auf|zu#praeposition.ort]] der Kantine. " +
      "Wenn Marco eine Frage hat, [[fragt|fragen|fragte|gefragt#wortstellung.inversion]] er seine Kollegin Anna, [[die|der|den|das#relativsatz]] schon [[seit|vor|für|ab#praeposition.zeit]] zehn Jahren in der Firma arbeitet.",
    last: "Der Wechsel war für ihn die richtige Entscheidung.",
    note: "Modalverb im Präteritum (g1), Komparativ (g2), Reflexivpronomen (g3), Adjektivendung nach am (g4), Akkusativ bei kennenlernen (g5), dass-Satz (g6), helfen + Dativ (g7), in + Dativ (g8), Verb an erster Stelle nach dem Nebensatz (g9), Relativpronomen (g10), seit + Dativ (g11).",
  }),
  cloze(LEVEL, "HARD", {
    title: "Das Paket",
    first: "Letzte Woche hat Frau Berger im Internet eine neue Kaffeemaschine bestellt.",
    body:
      "Das Paket sollte [[am|um|im|an#praeposition.zeit]] Dienstag kommen, aber sie hat den ganzen Tag umsonst [[gewartet|warten|wartete|erwartet#perfekt.partizip]]. " +
      "Am Mittwoch war ein Zettel in [[ihrem|ihren|ihrer|ihr#possessiv]] Briefkasten. " +
      "Auf dem Zettel stand, dass das Paket bei [[der|die|dem|den#dativ]] Nachbarin im dritten Stock ist. " +
      "Frau Berger wollte es sofort [[abholen|abgeholt|abholt|abholte#modalverb.satzklammer]]. " +
      "Leider war die Nachbarin nicht da, [[deshalb|weil|denn|obwohl#konnektor]] musste sie bis zum Abend warten. " +
      "Am Abend hat sie das Paket endlich bekommen. [[Als|Wenn|Wann|Ob#konnektor.als_wenn]] sie es öffnete, war die Maschine kaputt. " +
      "Frau Berger hat [[sich|ihr|ihm|ihre#reflexiv]] sehr geärgert. " +
      "Sie hat beim Kundenservice angerufen und gefragt, [[ob|dass|wenn|weil#nebensatz]] sie die Maschine zurückschicken kann. " +
      "Der Mitarbeiter war sehr [[freundlich|freundlicher|Freundlichkeit|freundlichen#adjektiv]] und hat sofort eine neue Maschine geschickt. " +
      "Jetzt trinkt sie jeden Morgen einen [[heißen|heiße|heißer|heißes#adjektivendung]] Kaffee.",
    last: "Beim nächsten Mal kauft sie aber lieber im Geschäft ein.",
    note: "Zeitangabe mit am (g1), Partizip II von warten (g2), Possessivartikel im Dativ (g3), bei + Dativ (g4), Modalverb mit Infinitiv (g5), deshalb mit Inversion (g6), als bei einem einmaligen Ereignis in der Vergangenheit (g7), Reflexivpronomen (g8), indirekte Ja/Nein-Frage mit ob (g9), prädikatives Adjektiv (g10), Adjektivendung im Akkusativ (g11).",
  }),
  wordBank(LEVEL, "EASY", {
    title: "Beim Arzt",
    first: "Vor zwei Wochen ist Jan mit starken Kopfschmerzen aufgewacht.",
    body:
      "Er hat sofort in der [[Praxis#vocabulary]] von Dr. Wolf angerufen. Die Frau am Telefon hat ihm einen [[Termin#vocabulary]] um zehn Uhr gegeben. " +
      "Im [[Wartezimmer#vocabulary]] waren schon viele Leute. Die Ärztin hat ihn genau [[untersucht#vocabulary]]. " +
      "Sie hat gesagt, dass er hohes [[Fieber#vocabulary]] hat. Er soll drei Tage im Bett [[bleiben#vocabulary]]. " +
      "Außerdem hat sie ihm ein [[Medikament#vocabulary]] verschrieben. Er muss es dreimal am Tag [[nehmen#vocabulary]].",
    last: "Nach einer Woche war Jan wieder gesund.",
    distractors: ["Rücken", "Wartezeit", "untersuchen", "geblieben", "Husten"],
  }),
  wordBank(LEVEL, "MID", {
    title: "Der Umzug",
    first: "Im März ist Selin mit ihrer Familie in eine größere Wohnung umgezogen.",
    body:
      "Die alte Wohnung war zu [[eng#vocabulary]] für vier Personen. Die neue Wohnung liegt in einem ruhigen [[Stadtteil#vocabulary]] am Stadtrand. " +
      "Selin hat zwei Wochen lang viele [[Kartons#vocabulary]] gepackt. Am Samstag haben ihre Freunde beim Umzug [[geholfen#vocabulary]]. " +
      "Leider gibt es im Haus keinen Aufzug, [[deshalb#konnektor]] mussten sie alles in den vierten Stock tragen. " +
      "Am Abend waren alle sehr [[müde#vocabulary]]. Selin hat für alle Pizza [[bestellt#vocabulary]]. Jetzt hat jedes Kind ein eigenes [[Zimmer#vocabulary]].",
    last: "Die ganze Familie fühlt sich in der neuen Wohnung sehr wohl.",
    distractors: ["Treppe", "weil", "gewaschen", "breit", "Küchen"],
  }),
  wordBank(LEVEL, "HARD", {
    title: "Eine Radtour",
    first: "Am letzten Wochenende haben Tom und Lisa eine Radtour an der Elbe gemacht.",
    body:
      "Vorher haben sie den [[Wetterbericht#vocabulary]] gelesen, [[denn#konnektor]] sie wollten nicht nass werden. " +
      "Am Morgen war der Himmel noch [[bewölkt#vocabulary]], aber später hat die Sonne geschienen. " +
      "Insgesamt sind sie ungefähr fünfzig [[Kilometer#vocabulary]] gefahren. Unterwegs haben sie in einem kleinen Dorf eine [[Pause#vocabulary]] gemacht. " +
      "Dort haben sie Kaffee getrunken und frischen Kuchen gegessen. Am Nachmittag war plötzlich ein Reifen kaputt. " +
      "Zum Glück hatte Tom sein [[Werkzeug#vocabulary]] dabei, und er hat den Reifen schnell [[repariert#vocabulary]]. " +
      "Am Abend waren beide [[erschöpft#vocabulary]], aber sehr zufrieden.",
    last: "Im Sommer wollen sie eine längere Tour machen.",
    distractors: ["weil", "Fahrkarte", "geschwommen", "teuer", "Brille"],
  }),
];

// ================================================================ READING

type RSkill = "gist" | "detail" | "inference" | "vocabulary" | "structure";

function forText(stimulusKey: string) {
  const base = (skill: RSkill, within: Within, prompt: string, explanation: string) => ({
    section: "READING" as const,
    level: LEVEL,
    skillTag: `reading.${skill}`,
    within,
    stimulusKey,
    prompt,
    explanation,
  });
  return {
    choice(skill: RSkill, within: Within, prompt: string, options: Option4, correct: Pos, explanation: string): SeedItem {
      return { ...base(skill, within, prompt, explanation), type: "SINGLE_CHOICE", ...choiceContent(options, correct) };
    },
    tfng(skill: RSkill, within: Within, statements: Array<[string, TfngValue]>, explanation: string): SeedItem {
      return {
        ...base(skill, within, READING_RF, explanation),
        type: "TRUE_FALSE_NG",
        ...tfngContent(statements),
      };
    },
    match(
      skill: RSkill,
      within: Within,
      prompt: string,
      left: string[],
      right: string[],
      /** pairs[i] is the 1-based position in `right` that left row i belongs to. */
      pairs: number[],
      explanation: string,
    ): SeedItem {
      return {
        ...base(skill, within, prompt, explanation),
        type: "MATCHING",
        content: {
          kind: "MATCHING",
          left: left.map((text, i) => ({ id: `l${i + 1}`, text })),
          right: right.map((text, i) => ({ id: `r${i + 1}`, text })),
        },
        key: { kind: "MATCHING", pairs: Object.fromEntries(pairs.map((r, i) => [`l${i + 1}`, `r${r}`])) },
      };
    },
  };
}

const readingText = (key: string, title: string, topic: string, body: string): SeedStimulus => ({
  key,
  section: "READING",
  level: LEVEL,
  title,
  topic,
  body: body.trim(),
});

const R_EMAIL = "v2-r-a2-email-neue-stelle";
const R_BIB = "v2-r-a2-bibliothek-abends";
const R_KURS = "v2-r-a2-weiterbildung-programm";
const R_ANZ = "v2-r-a2-anzeigen";
const R_NEWS = "v3-r-a2-kurznachrichten";
const R_POOL = "v3-r-a2-hallenbad-hinweise";
const R_FERIEN = "v3-r-a2-ferienwohnung-bewertung";
const R_ANZ2 = "v4-r-a2-angebote-stadtteil";
const R_NEWS2 = "v4-r-a2-kurznachrichten-landkreis";
const R_HAUS = "v4-r-a2-aushaenge-treppenhaus";
const R_WETTER = "v4-r-a2-wetterbericht-wochenende";

const readingStimuli: SeedStimulus[] = [
  readingText(R_EMAIL, "Eine E-Mail von Lena", "Arbeit und Wohnen", `
Liebe Aylin,

wie geht es dir? Ich habe lange nichts geschrieben, aber bei mir war viel los. Seit dem ersten Oktober arbeite ich in einer neuen Firma. Ich bin jetzt im Büro von einem Möbelhaus und schreibe Rechnungen und E-Mails an Kunden. Die Arbeit gefällt mir gut, und meine Kolleginnen und Kollegen sind sehr freundlich.

Leider ist der Weg ziemlich lang. Ich fahre jeden Tag fast eine Stunde mit der S-Bahn. Deshalb suche ich jetzt eine Wohnung näher an der Firma. Am Wochenende habe ich zwei Wohnungen angesehen, aber beide waren zu teuer.

Hast du am Samstag, dem zwölften, Zeit? Ich möchte dich gern zum Essen einladen, denn ich habe meine neue Stelle noch nicht richtig gefeiert. Wir könnten um sieben Uhr in das neue Restaurant am Marktplatz gehen. Bitte schreib mir bis Donnerstag.

Liebe Grüße
Lena
`),
  readingText(R_BIB, "Neu in der Stadtbibliothek: Lernen nach der Arbeit", "Bibliothek und Lernen", `
Neu in der Stadtbibliothek: Lernen nach der Arbeit

Viele Menschen möchten etwas Neues lernen, haben aber tagsüber keine Zeit. Deshalb hat die Stadtbibliothek ab November auch abends geöffnet. Von Montag bis Donnerstag können Besucherinnen und Besucher bis 22 Uhr in der Bibliothek lernen. Am Freitag schließt sie wie bisher um 18 Uhr.

Im ersten Stock gibt es jetzt einen ruhigen Lernraum mit dreißig Plätzen und kostenlosem WLAN. Wer einen Computer braucht, kann dort einen Laptop für drei Stunden ausleihen. Dafür braucht man nur einen Bibliotheksausweis. Der Ausweis kostet für Erwachsene zehn Euro im Jahr. Für Schülerinnen, Schüler und Studierende ist er kostenlos.

Jeden Dienstag um 19 Uhr gibt es außerdem ein Sprachcafé. Dort sprechen Menschen aus vielen Ländern miteinander Deutsch. Eine Anmeldung ist nicht nötig. „Die Bibliothek soll ein Ort für alle sein“, sagt die Leiterin, Frau Brandt.
`),
  readingText(R_KURS, "Weiterbildung im Herbst", "Weiterbildung im Betrieb", `
Berger Logistik: Weiterbildung im Herbst

Kurs 1: Excel für Anfänger
Montag, 6. und 13. Oktober, 9 bis 12 Uhr, Raum 104
Tabellen und einfache Rechnungen am Computer. Bitte bringen Sie Ihren Laptop mit.

Kurs 2: Erste Hilfe im Betrieb
Mittwoch, 15. Oktober, 8 bis 16 Uhr, Kantine (Erdgeschoss)
Für alle neuen Mitarbeiterinnen und Mitarbeiter im Lager ist dieser Kurs Pflicht. Das Mittagessen ist inklusive.

Kurs 3: Deutsch am Telefon
Jeden Donnerstag im Oktober, 16 bis 17.30 Uhr, Raum 210
Für Mitarbeiterinnen und Mitarbeiter mit Deutsch als Fremdsprache. Nur acht Plätze.

Kurs 4: Gesund am Schreibtisch
Freitag, 24. Oktober, 13 bis 14 Uhr, online
Übungen für Rücken und Augen. Sie brauchen nur einen Computer mit Kamera.

Anmeldung bis zum 1. Oktober bei Frau Demir in der Personalabteilung, Telefon 233, oder per E-Mail.
`),
  readingText(R_ANZ, "Kleinanzeigen: Arbeit, Lernen, Wohnen", "Kleinanzeigen: Arbeit, Lernen, Wohnen", `
A
Café am Stadtpark sucht Aushilfe für Samstag und Sonntag, 10 bis 18 Uhr. Erfahrung nicht nötig, freundlich sein ist wichtig! Bewerbung bitte per E-Mail.

B
Wir suchen eine Fahrerin oder einen Fahrer für Lieferungen in der Stadt. Montag bis Freitag, 7 bis 15 Uhr. Führerschein nötig. Arbeitsbeginn: sofort.

C
Ich gebe Nachhilfe in Mathematik und Englisch für Schülerinnen und Schüler der Klassen 5 bis 10. Auch online möglich. 15 Euro pro Stunde.

D
Deutschkurs am Abend (Niveau A2): dienstags und donnerstags, 18.30 bis 20 Uhr. Kleine Gruppen, die erste Stunde ist kostenlos.

E
Schöne 2-Zimmer-Wohnung, 55 Quadratmeter, mit Balkon, nah am Bahnhof. Frei ab 1. Dezember. Keine Haustiere.

F
Arztpraxis sucht Mitarbeiterin oder Mitarbeiter für die Anmeldung, 20 Stunden pro Woche, nur vormittags. Gute Deutschkenntnisse und Computerkenntnisse nötig.
`),
  readingText(R_NEWS, "Kurznachrichten aus der Stadt", "Kurznachrichten aus der Stadt", `
Text 1
Eine Studie zeigt: Wer jeden Tag mit dem Fahrrad zur Arbeit oder zur Schule fährt, ist seltener krank. Schon zwanzig Minuten pro Tag reichen aus, sagen die Ärzte. Rücken und Herz bleiben gesund, wenn man regelmäßig fährt.

Text 2
Das Rad ist kaputt? In der Stadtteilwerkstatt in der Mühlenstraße helfen Freiwillige jeden Samstag von 10 bis 14 Uhr. Man bringt sein Fahrrad mit, und die Helferinnen und Helfer zeigen, wie man einen Reifen wechselt oder eine Bremse einstellt. Werkzeug ist vorhanden.

Text 3
Die Stadt Waldkirchen sucht Freiwillige für den Frühjahrsputz. Am ersten Samstag im April sollen Parks, Spielplätze und das Flussufer wieder sauber werden. Müllsäcke und Handschuhe gibt es vor Ort. Danach lädt die Stadt alle zu einer Suppe im Rathaus ein.

Text 4
Ab Montag fährt die Buslinie 14 nicht mehr zum Hauptbahnhof, sondern nur noch bis zum Marktplatz. Der Grund sind Bauarbeiten in der Bahnhofstraße. Fahrgäste steigen am Marktplatz in die Straßenbahn um. Die Arbeiten dauern wahrscheinlich bis Ende Mai.

Text 5
Das Freibad am See hat seit gestern wieder geöffnet. Bei sonnigem Wetter ist es täglich von 9 bis 20 Uhr offen. Neu ist ein Kinderbecken mit einer Rutsche. Der Eintritt kostet vier Euro.
`),
  readingText(R_POOL, "Hinweise im Hallenbad", "Sport und Freizeit", `
Hallenbad Stadtgarten: Wichtige Hinweise

Öffnungszeiten: Montag bis Freitag 6.30 bis 21 Uhr, Samstag und Sonntag 9 bis 18 Uhr.

Bitte duschen Sie vor dem Schwimmen. Wer lange Haare hat, trägt im Wasser eine Badekappe.

Die Schließfächer funktionieren mit einer Ein-Euro-Münze. Sie bekommen die Münze zurück, wenn Sie das Fach wieder aufschließen.

Am Mittwoch von 12 bis 14 Uhr gehört das große Becken der Wassergymnastik für Gruppen. Einzelne Gäste können in dieser Zeit das kleine Becken benutzen.

Essen und Trinken ist nur im Café im Erdgeschoss erlaubt.
`),
  readingText(R_FERIEN, "Bewertung: Ferienwohnung Seeblick", "Reisen und Urlaub", `
Ferienwohnung Seeblick in Bad Wiesen: 4 von 5 Sternen

Wir waren im Mai eine Woche mit zwei Kindern in der Wohnung. Die Lage ist super: Der See ist nur fünf Minuten zu Fuß entfernt, und im Dorf gibt es einen Bäcker und einen kleinen Supermarkt. Die Wohnung war sauber, aber die Betten waren ziemlich hart, und das WLAN hat nur im Wohnzimmer funktioniert. Der Vermieter, Herr Keller, war sehr nett und hat uns Fahrräder geliehen. Wir kommen bestimmt wieder, aber dann im Juni, denn im Mai war das Wasser im See noch zu kalt.
`),
  readingText(R_ANZ2, "Angebote im Stadtteil", "Freizeit im Stadtteil", `
A
Töpferkurs für Anfänger, jeden Mittwoch von 18 bis 20 Uhr in der Volkshochschule. 12 Euro pro Abend, das Material ist im Preis enthalten.

B
Flohmarkt auf dem Schulhof am Samstag, dem 14. Juni, von 9 bis 15 Uhr. Ein Standplatz kostet 5 Euro. Kaffee und Kuchen gibt es vom Elternverein.

C
Der Wanderverein sucht neue Mitglieder. Wir treffen uns jeden ersten Sonntag im Monat um 8 Uhr am Bahnhof. Anfänger sind willkommen, Mindestalter 16 Jahre.

D
Kinderyoga für Kinder von 5 bis 8 Jahren, dienstags um 16 Uhr in der Turnhalle der Grundschule. Die Probestunde ist kostenlos.

E
Gitarrenunterricht für Erwachsene, nur Einzelunterricht, 25 Euro für 45 Minuten. Bei Ihnen zu Hause oder in der Musikschule.

F
Repair-Café im Gemeindehaus: jeden zweiten Freitag von 15 bis 18 Uhr. Gemeinsam reparieren wir Lampen, Radios und Spielzeug. Alles ist kostenlos, über eine Spende freuen wir uns.
`),
  readingText(R_NEWS2, "Kurznachrichten aus dem Landkreis", "Kurznachrichten aus dem Landkreis", `
Text 1
Am Wochenende spielen beim Stadtfest auf drei Bühnen Bands aus der Region. Der Eintritt ist frei. Die Innenstadt ist gesperrt. Wer mit dem Auto kommt, parkt am besten auf dem großen Parkplatz am Fluss.

Text 2
Im Zoo ist ein kleiner Elefant geboren. Er wiegt schon hundert Kilo und trinkt viel Milch. Ab nächster Woche kann man das Tier jeden Tag von 10 bis 16 Uhr im Freigehege sehen.

Text 3
Die Bücherei zieht um. Vom 3. bis zum 14. März bleibt sie deshalb geschlossen. Ab dem 17. März findet man alle Bücher im neuen Haus am Marktplatz. Wer Bücher ausgeliehen hat, darf sie bis dahin behalten.

Text 4
Nach dem starken Regen ist der Wanderweg am Fluss gesperrt, denn es fallen Steine vom Hang. Wanderer nehmen bitte den Weg über den Berg. Er ist etwa eine Stunde länger. Schilder zeigen den Weg.

Text 5
Ab Januar kommt die Müllabfuhr nicht mehr dienstags, sondern donnerstags. Der gelbe Sack wird weiter alle zwei Wochen abgeholt. Neue Kalender gibt es im Rathaus.
`),
  readingText(R_HAUS, "Aushänge im Treppenhaus", "Wohnen im Mietshaus", `
Text 1
Am Donnerstag wird in unserem Haus von 8 bis 12 Uhr das Wasser abgestellt. Bitte füllen Sie vorher Flaschen oder Eimer. Danach funktioniert alles wieder wie immer.

Text 2
Im Hausflur stehen zu viele Fahrräder. Im Notfall kommt die Feuerwehr nicht durch. Bitte stellen Sie Ihr Rad in den Fahrradkeller. Der Schlüssel hängt beim Hausmeister.

Text 3
Wir feiern am 20. Juli ab 15 Uhr im Hof. Alle Mieterinnen und Mieter sind eingeladen. Jeder bringt etwas zu essen mit. Die Getränke bezahlt die Hausverwaltung.

Text 4
Seit dem 1. Juni ist Frau Ivanova unsere neue Hausmeisterin. Sie ist montags und mittwochs von 16 bis 17 Uhr im Keller, Raum 3, zu erreichen. Dort können Sie Schäden im Haus melden.
`),
  readingText(R_WETTER, "Das Wetter am Wochenende", "Wetter und Jahreszeiten", `
Das Wetter am Wochenende

Am Samstag ist es im Norden des Landes bewölkt. Ab Mittag fängt es an zu regnen, am Nachmittag besonders stark. Im Süden scheint dagegen die Sonne, und es wird bis zu 22 Grad warm.

Am Sonntag wird es überall kälter. Im Norden weht ein starker Wind, und die Temperatur steigt nur auf 12 Grad. Im Süden bleibt es trocken, aber der Himmel ist bewölkt.

Zu Beginn der neuen Woche kommt die Sonne zurück.
`),
];

const rEmail = forText(R_EMAIL);
const rBib = forText(R_BIB);
const rKurs = forText(R_KURS);
const rAnz = forText(R_ANZ);
const rNews = forText(R_NEWS);
const rPool = forText(R_POOL);
const rFerien = forText(R_FERIEN);
const rAnz2 = forText(R_ANZ2);
const rNews2 = forText(R_NEWS2);
const rHaus = forText(R_HAUS);
const rWetter = forText(R_WETTER);

const readingItems: SeedItem[] = [
  // ---------------------------------------------------------------- E-Mail
  rEmail.choice("gist", "EASY",
    "Warum schreibt Lena die E-Mail?",
    [
      "Sie bittet Aylin um Hilfe bei der Suche nach einer neuen Wohnung.",
      "Sie sagt Aylin, dass sie am Samstag leider keine Zeit zum Essen hat.",
      "Sie erzählt von ihrer neuen Arbeit im Möbelhaus und lädt Aylin zu einem Essen ein.",
      "Sie fragt Aylin, ob sie auch im Möbelhaus arbeiten möchte.",
    ], 2,
    "Lena berichtet von der neuen Stelle und lädt Aylin zum Essen ein. Die Wohnungssuche wird nur erwähnt, um Hilfe bittet sie nicht; das Treffen sagt sie nicht ab, sie schlägt es vor; eine Stelle für Aylin ist kein Thema."),
  rEmail.choice("detail", "MID",
    "Was macht Lena in der neuen Firma?",
    [
      "Sie berät Kundinnen und Kunden im Möbelhaus und verkauft Möbel.",
      "Sie erledigt im Möbelhaus die Büroarbeit, zum Beispiel Rechnungen.",
      "Sie fährt Möbel mit dem Lieferwagen zu den Kundinnen und Kunden nach Hause.",
      "Sie repariert kaputte Möbel in der Werkstatt des Möbelhauses.",
    ], 1,
    "Im Text: \"Ich bin jetzt im Büro von einem Möbelhaus und schreibe Rechnungen und E-Mails.\" Beratung und Verkauf, Lieferung und Reparatur kommen nicht vor."),
  rEmail.tfng("detail", "MID",
    [
      ["Lena hat schon eine günstige Wohnung in der Nähe der Firma gefunden.", "F"],
      ["Der Weg zur Arbeit dauert für Lena fast eine Stunde.", "R"],
      ["Aylin soll Lena bis Donnerstag antworten.", "R"],
    ],
    "1 F: Beide angesehenen Wohnungen waren zu teuer, Lena sucht noch. 2 R: \"fast eine Stunde mit der S-Bahn\". 3 R: \"Bitte schreib mir bis Donnerstag.\""),

  // ---------------------------------------------------------------- Bibliothek
  rBib.choice("gist", "EASY",
    "Worum geht es in dem Text?",
    [
      "Die Bibliothek hat ab November längere Öffnungszeiten und neue Angebote.",
      "Die Bibliothek sucht ab November neue Mitarbeiterinnen und Mitarbeiter für den Abend.",
      "Die Bibliothek bleibt im November am Abend geschlossen und öffnet erst später wieder.",
      "Die Bibliothek ändert ab November die Preise für den Ausweis und für die Laptops.",
    ], 0,
    "Der Text informiert über die Öffnung am Abend, den Lernraum, die Laptops und das Sprachcafé. Mitarbeitersuche und Preisänderung stehen nicht im Text; der Ausweis wird nur erklärt."),
  rBib.tfng("detail", "MID",
    [
      ["Für das Ausleihen eines Laptops muss man einen Ausweis der Bibliothek haben.", "R"],
      ["Am Freitag ist die Bibliothek genauso lange geöffnet wie von Montag bis Donnerstag.", "F"],
      ["Studierende zahlen für den Ausweis kein Geld.", "R"],
    ],
    "1 R: \"Dafür braucht man nur einen Bibliotheksausweis.\" 2 F: Am Freitag schließt die Bibliothek um 18 Uhr, von Montag bis Donnerstag um 22 Uhr. 3 R: Für Studierende ist der Ausweis kostenlos."),
  rBib.choice("detail", "MID",
    "Was gibt es jeden Dienstagabend in der Bibliothek?",
    [
      "Einen Kurs, in dem man mit dem Laptop der Bibliothek das Arbeiten am Computer lernt.",
      "Eine Führung durch den neuen Lernraum im ersten Stock mit der Leiterin Frau Brandt.",
      "Ein Treffen, bei dem Menschen aus verschiedenen Ländern zusammen Deutsch sprechen.",
      "Ein Fest für alle Kinder der Stadt mit Spielen im Lernraum und im Erdgeschoss.",
    ], 2,
    "Sprachcafé am Dienstag um 19 Uhr: Menschen aus vielen Ländern sprechen miteinander Deutsch. Das Wort \"Sprachcafé\" wird in der richtigen Option umschrieben. Laptops, Lernraum und Frau Brandt kommen im Text vor, gehören aber nicht zum Dienstagstermin."),

  // ---------------------------------------------------------------- Weiterbildung
  rKurs.choice("detail", "MID",
    "Wer muss den Kurs \"Erste Hilfe im Betrieb\" besuchen?",
    [
      "Alle Beschäftigten, die in der Kantine im Erdgeschoss arbeiten.",
      "Beschäftigte, die neu im Lager der Firma angefangen haben.",
      "Alle, die im Oktober in der Personalabteilung neu anfangen.",
      "Jede Person, die auch am Excel-Kurs im Oktober teilnimmt.",
    ], 1,
    "\"Für alle neuen Mitarbeiterinnen und Mitarbeiter im Lager ist dieser Kurs Pflicht.\" Die Kantine ist nur der Kursort, die Personalabteilung nimmt nur die Anmeldungen an."),
  rKurs.tfng("detail", "MID",
    [
      ["Der Excel-Kurs hat zwei Termine.", "R"],
      ["Im Telefonkurs gibt es zwölf Plätze.", "F"],
      ["Den Kurs am 24. Oktober besucht man im Gebäude der Firma.", "F"],
    ],
    "1 R: Kurs 1 ist am 6. und am 13. Oktober. 2 F: \"Nur acht Plätze.\" 3 F: Kurs 4 ist online."),
  rKurs.choice("inference", "HARD",
    "Frau Okafor arbeitet nur am Donnerstag und am Freitag, immer von 8 bis 14 Uhr. Sie möchte einen Kurs in ihrer Arbeitszeit machen. Welcher Kurs passt?",
    ["Kurs 4", "Kurs 3", "Kurs 1", "Kurs 2"], 0,
    "Kurs 4 ist am Freitag von 13 bis 14 Uhr. Kurs 3 ist zwar donnerstags, aber erst von 16 bis 17.30 Uhr; Kurs 1 ist montags, Kurs 2 mittwochs."),

  // ---------------------------------------------------------------- Anzeigen
  rAnz.match("gist", "MID",
    "Lesen Sie die Anzeigen A bis F. Welche Anzeige passt zu welcher Person? Jede Anzeige passt nur einmal. Drei Anzeigen bleiben übrig.",
    [
      "Jonas studiert von Montag bis Freitag. Am Wochenende möchte er Geld verdienen.",
      "Frau Lorenz hat nur bis zwölf Uhr Zeit und arbeitet gern am PC.",
      "Herr Haddad arbeitet tagsüber und möchte nach der Arbeit sein Deutsch verbessern.",
    ],
    ["Anzeige A", "Anzeige B", "Anzeige C", "Anzeige D", "Anzeige E", "Anzeige F"],
    [1, 6, 4],
    "Jonas: A (Aushilfe Samstag und Sonntag). Frau Lorenz: F (nur vormittags, Computerkenntnisse). Herr Haddad: D (Deutschkurs am Abend). B ist werktags, C ist ein Angebot für Schüler, E ist eine Wohnung."),
  rAnz.choice("detail", "EASY",
    "Was steht in Anzeige B?",
    [
      "Die Arbeit findet samstags und sonntags statt und beginnt sofort.",
      "Die Arbeit beginnt erst im Dezember und endet am späten Abend.",
      "Die Arbeit beginnt sofort und endet um 15 Uhr, am Wochenende hat man frei.",
      "Die Arbeit beginnt sofort, aber man braucht keinen Führerschein.",
    ], 2,
    "\"Montag bis Freitag, 7 bis 15 Uhr\" und \"Arbeitsbeginn: sofort\": sofort anfangen, am frühen Nachmittag Feierabend. Ein Führerschein ist nötig; Dezember gehört zur Wohnung in Anzeige E."),
  rAnz.tfng("detail", "MID",
    [
      ["Man kann ab dem ersten Dezember in die Wohnung aus Anzeige E einziehen.", "R"],
      ["In der Wohnung aus Anzeige E darf man ein Haustier haben.", "F"],
    ],
    "1 R: \"Frei ab 1. Dezember.\" 2 F: \"Keine Haustiere.\""),

  // ---------------------------------------------------------------- Kurznachrichten (Überschriften)
  rNews.match("gist", "MID",
    "Lesen Sie die Texte 1 bis 5 und die Überschriften A bis H. Welche Überschrift passt zu welchem Text? Jede Überschrift passt nur einmal. Drei Überschriften bleiben übrig.",
    ["Text 1", "Text 2", "Text 3", "Text 4", "Text 5"],
    [
      "A: Fahrrad fahren hält gesund",
      "B: Fahrrad kaputt? Hier gibt es Hilfe",
      "C: Fahrräder im Bus: Das ändert sich ab Montag",
      "D: Freiwillige für einen sauberen Frühling gesucht",
      "E: Linie 14 endet am Marktplatz",
      "F: Freibad öffnet mit neuem Kinderbecken",
      "G: Neue Kurse im Hallenbad für Anfänger",
      "H: Sauberes Wasser: Stadt baut neue Kläranlage",
    ],
    [1, 2, 4, 5, 6],
    "Text 1 (Radfahren und Gesundheit): A. Text 2 (Reparaturhilfe für Fahrräder): B. Text 3 (Freiwillige für die Stadtreinigung): D. Text 4 (Buslinie endet früher): E. Text 5 (Freibad hat geöffnet): F. C teilt \"Fahrrad\" mit Text 1 und 2 und \"Bus\" mit Text 4, G teilt das Thema Schwimmbad mit Text 5, H teilt \"sauber\" mit Text 3; zum Hauptthema passt keine dieser Überschriften."),
  rNews.choice("detail", "MID",
    "Wann kann man in der Stadtteilwerkstatt Hilfe bekommen?",
    [
      "Jeden Samstag, am Vormittag und am frühen Nachmittag.",
      "Jeden Samstag von zwölf bis sechzehn Uhr in der Mühlenstraße.",
      "Am ersten Samstag im Monat von zehn bis vierzehn Uhr.",
      "Jeden Sonntag von zehn Uhr bis zum Abend im Stadtteil.",
    ], 0,
    "Text 2: \"jeden Samstag von 10 bis 14 Uhr\", das heißt vormittags und bis in den frühen Nachmittag. Der erste Samstag im April gehört zum Frühjahrsputz (Text 3)."),
  rNews.tfng("detail", "MID",
    [
      ["Der Eintritt ins Freibad kostet fünf Euro.", "F"],
      ["Wegen einer Baustelle fährt die Linie 14 im Moment nicht mehr bis zum Hauptbahnhof.", "R"],
      ["Das Freibad ist nur am Wochenende geöffnet.", "F"],
    ],
    "1 F: Der Eintritt kostet vier Euro. 2 R: Wegen Bauarbeiten in der Bahnhofstraße endet die Linie 14 am Marktplatz. 3 F: Das Freibad ist bei sonnigem Wetter täglich geöffnet."),

  // ---------------------------------------------------------------- Hallenbad
  rPool.choice("detail", "MID",
    "Sie möchten am Mittwoch um 13 Uhr allein schwimmen. Was gilt für Sie?",
    [
      "Sie müssen bis 14 Uhr warten, weil das ganze Hallenbad geschlossen ist.",
      "Sie dürfen im großen Becken schwimmen, wenn Sie eine Badekappe tragen.",
      "Sie können nur an der Wassergymnastik für Gruppen teilnehmen.",
      "Sie dürfen in dieser Zeit nur im kleinen Becken schwimmen.",
    ], 3,
    "Am Mittwoch von 12 bis 14 Uhr ist das große Becken für die Gruppen reserviert, einzelne Gäste dürfen das kleine Becken benutzen. Das Bad bleibt also geöffnet; die Badekappe ist keine Bedingung für das große Becken."),
  rPool.choice("detail", "MID",
    "Was gilt für die Schließfächer?",
    [
      "Man zahlt zwei Euro und bekommt davon einen Euro zurück, wenn man geht.",
      "Man zahlt einen Euro für jede Stunde, die man im Hallenbad bleibt.",
      "Man wirft eine Münze mit einem Euro ein und bekommt sie später wieder.",
      "Man zahlt einen Euro und bekommt dafür einen Gutschein für das Café.",
    ], 2,
    "Die Ein-Euro-Münze funktioniert wie ein Pfand: Wer das Fach wieder aufschließt, bekommt sie zurück. Von zwei Euro, einem Preis pro Stunde oder einem Gutschein steht nichts im Text."),
  rPool.tfng("detail", "MID",
    [
      ["Am Sonntag schließt das Hallenbad später als am Freitag.", "F"],
      ["Die Wassergymnastik für Gruppen gibt es jeden Tag um die Mittagszeit.", "F"],
      ["Wer im Hallenbad etwas essen möchte, kann das im Erdgeschoss tun.", "R"],
    ],
    "1 F: Sonntag bis 18 Uhr, Freitag bis 21 Uhr, also früher. 2 F: Die Gruppen haben nur am Mittwoch von 12 bis 14 Uhr das große Becken. 3 R: Essen und Trinken ist nur im Café im Erdgeschoss erlaubt."),

  // ---------------------------------------------------------------- Ferienwohnung
  rFerien.choice("detail", "MID",
    "Was hat den Gästen an der Wohnung nicht gefallen?",
    [
      "Der Weg zum See war ziemlich lang, und im Dorf gab es weder einen Bäcker noch einen Supermarkt.",
      "Die Betten waren ziemlich hart, und das Internet funktionierte nur in einem Zimmer.",
      "Die Wohnung war nicht sauber, und der Vermieter war am Wochenende nie zu erreichen.",
      "Das Wasser im See war noch kalt, und die Betten waren zu weich für die Kinder.",
    ], 1,
    "Kritik an der Wohnung: harte Betten und WLAN nur im Wohnzimmer. Der See liegt nah, im Dorf gibt es Bäcker und Supermarkt, die Wohnung war sauber. Das kalte Wasser betrifft den See, nicht die Wohnung, und die Betten waren hart, nicht weich."),
  rFerien.choice("detail", "HARD",
    "Wann möchte die Familie wiederkommen?",
    [
      "Im Juni, weil dann das Wasser im See wärmer ist.",
      "Im Mai, weil dann weniger Gäste im Dorf sind und alles ruhiger ist.",
      "Im Juli, weil dann die Fahrräder des Vermieters wieder frei sind.",
      "Im Juni, weil dann die Betten in der Wohnung neu sind.",
    ], 0,
    "\"Wir kommen bestimmt wieder, aber dann im Juni, denn im Mai war das Wasser im See noch zu kalt.\" Die anderen Gründe stehen nicht im Text."),
  rFerien.tfng("detail", "EASY",
    [
      ["Die Familie hat eine Woche in der Wohnung verbracht.", "R"],
      ["Die Gäste konnten von Herrn Keller Fahrräder bekommen.", "R"],
      ["Zum See muss man mit dem Auto fahren.", "F"],
    ],
    "1 R: Die Familie war eine Woche dort. 2 R: Der Vermieter hat Fahrräder geliehen. 3 F: Der See ist nur fünf Minuten zu Fuß entfernt."),

  // ---------------------------------------------------------------- Anzeigen, "Keine Anzeige passt"
  rAnz.match("detail", "MID",
    "Lesen Sie die Anzeigen A bis F. Welche Anzeige passt zu welcher Person? Jede Anzeige passt nur einmal. Wenn keine Anzeige passt, wählen Sie „Keine Anzeige passt“.",
    [
      "Frau Kowalski sucht eine Wohnung mit Garten.",
      "Mehmet hat einen Führerschein, fährt gern Auto und möchte sofort mit einer Arbeit am Vormittag und frühen Nachmittag anfangen.",
      "Lea geht in die neunte Klasse und braucht Hilfe in Englisch.",
    ],
    ["Anzeige A", "Anzeige B", "Anzeige C", "Anzeige D", "Anzeige E", "Anzeige F", "Keine Anzeige passt"],
    [7, 2, 3],
    "Frau Kowalski: Anzeige E hat nur einen Balkon, einen Garten gibt es nirgends, also \"Keine Anzeige passt\". Mehmet: B (Fahrer, 7 bis 15 Uhr, sofort). Lea: C (Nachhilfe für Klasse 5 bis 10, auch Englisch)."),
  rAnz2.match("detail", "MID",
    "Lesen Sie die Anzeigen A bis F. Welche Anzeige passt zu welcher Person? Jede Anzeige passt nur einmal. Wenn keine Anzeige passt, wählen Sie „Keine Anzeige passt“.",
    [
      "Herr Brandt hat zwei Kinder, sechs und acht Jahre alt, und sucht ein Bewegungsangebot für sie.",
      "Frau Scholz hat zu Hause viele alte Sachen und möchte sie am Wochenende verkaufen.",
      "Nuri arbeitet als Krankenpfleger und möchte ein Instrument lernen, aber nicht in einer Gruppe.",
      "Frau Peters sucht einen Schwimmkurs für Erwachsene.",
    ],
    ["Anzeige A", "Anzeige B", "Anzeige C", "Anzeige D", "Anzeige E", "Anzeige F", "Keine Anzeige passt"],
    [4, 2, 5, 7],
    "Herr Brandt: D (Kinderyoga für 5 bis 8 Jahre). Frau Scholz: B (Flohmarkt am Samstag). Nuri: E (nur Einzelunterricht). Frau Peters: Es gibt kein Schwimmangebot, also \"Keine Anzeige passt\"."),
  rAnz2.choice("detail", "MID",
    "Was muss man im Repair-Café bezahlen?",
    [
      "Man bezahlt fünf Euro für jeden Gegenstand, den man mitbringt.",
      "Man bezahlt zwölf Euro pro Termin, dafür ist das Material dabei.",
      "Man bezahlt nichts für die Reparatur, kann aber freiwillig Geld spenden.",
      "Man bezahlt nur, wenn die Reparatur länger als eine Stunde dauert.",
    ], 2,
    "Anzeige F: \"Alles ist kostenlos, über eine Spende freuen wir uns.\" Die fünf Euro gehören zum Standplatz auf dem Flohmarkt (B), die zwölf Euro zum Töpferkurs (A)."),

  // ---------------------------------------------------------------- Kurznachrichten Landkreis (Überschriften)
  rNews2.match("gist", "MID",
    "Lesen Sie die Texte 1 bis 5 und die Überschriften A bis H. Welche Überschrift passt zu welchem Text? Jede Überschrift passt nur einmal. Drei Überschriften bleiben übrig.",
    ["Text 1", "Text 2", "Text 3", "Text 4", "Text 5"],
    [
      "A: Drei Bühnen, kein Eintritt: Am Wochenende wird gefeiert",
      "B: Bücherei bekommt neue Öffnungszeiten",
      "C: Großer Nachwuchs im Tierpark",
      "D: Bücher bald am Marktplatz",
      "E: Wanderer müssen einen Umweg machen",
      "F: Zoo hat jetzt länger geöffnet",
      "G: Neuer Abholtag für den Müll",
      "H: Karten für das Konzert sind schon ausverkauft",
    ],
    [1, 3, 4, 5, 7],
    "Text 1 (Stadtfest mit freiem Eintritt): A. Text 2 (Elefantenbaby im Zoo): C. Text 3 (Umzug der Bücherei an den Marktplatz): D. Text 4 (gesperrter Weg, Ersatzweg über den Berg): E. Text 5 (Müllabfuhr kommt donnerstags): G. B und F klingen nach Text 3 und Text 2, aber dort geht es um Umzug und Schließung bzw. um das Tier, nicht um Öffnungszeiten. H kommt in keinem Text vor."),
  rNews2.tfng("detail", "MID",
    [
      ["Das Elefantenbaby ist schon in dieser Woche im Freigehege zu sehen.", "F"],
      ["Wer Bücher ausgeliehen hat, muss sie während des Umzugs nicht zurückgeben.", "R"],
      ["Der gelbe Sack wird ab Januar jede Woche abgeholt.", "F"],
    ],
    "1 F: Das Tier ist erst ab nächster Woche zu sehen. 2 R: \"Wer Bücher ausgeliehen hat, darf sie bis dahin behalten.\" 3 F: Der gelbe Sack wird weiter alle zwei Wochen abgeholt, nur die Müllabfuhr kommt an einem anderen Tag."),

  // ---------------------------------------------------------------- Aushänge (Überschriften)
  rHaus.match("gist", "MID",
    "Lesen Sie die Aushänge 1 bis 4 und die Überschriften A bis G. Welche Überschrift passt zu welchem Aushang? Jede Überschrift passt nur einmal. Drei Überschriften bleiben übrig.",
    ["Text 1", "Text 2", "Text 3", "Text 4"],
    [
      "A: Einladung zum Sommerfest im Hof",
      "B: Der Aufzug ist wieder in Betrieb",
      "C: Am Donnerstag gibt es morgens kein Wasser",
      "D: Der Hausmeister hat im Juni Urlaub",
      "E: Das Haus hat eine neue Hausmeisterin",
      "F: Am Donnerstag kommt der Schornsteinfeger",
      "G: Fahrräder gehören in den Keller",
    ],
    [3, 7, 1, 5],
    "Text 1 (Wasser abgestellt): C. Text 2 (Fahrräder im Hausflur): G. Text 3 (Fest im Hof): A. Text 4 (neue Hausmeisterin): E. B, D und F passen zu keinem Text (D klingt nach Text 4, dort geht es aber um eine neue Hausmeisterin, nicht um Urlaub)."),
  rHaus.choice("detail", "MID",
    "Was sollen die Mieterinnen und Mieter zum Hoffest mitbringen?",
    [
      "Getränke für alle Gäste, weil die Hausverwaltung nichts bezahlt.",
      "Geld für das Fest, das der Hausmeister einsammelt.",
      "Stühle und Tische für den Hof, denn dort gibt es keine.",
      "Etwas zu essen, das alle zusammen probieren können.",
    ], 3,
    "\"Jeder bringt etwas zu essen mit. Die Getränke bezahlt die Hausverwaltung.\" Von Geld, Stühlen oder Tischen steht nichts im Text."),

  // ---------------------------------------------------------------- Wetterbericht
  rWetter.choice("detail", "EASY",
    "Sie wohnen im Süden. Wie ist das Wetter am Samstag?",
    [
      "Es regnet am Nachmittag besonders stark, und es ist sehr kalt.",
      "Es ist den ganzen Tag sonnig und ziemlich warm.",
      "Der Himmel ist bewölkt, aber es bleibt den ganzen Tag trocken.",
      "Es weht ein starker Wind, und die Temperatur bleibt unter 15 Grad.",
    ], 1,
    "Im Süden \"scheint die Sonne, und es wird bis zu 22 Grad warm\". Regen und Wind gehören zum Norden, der bewölkte, trockene Himmel zum Sonntag im Süden."),
  rWetter.tfng("detail", "MID",
    [
      ["Am Sonntag wird es im ganzen Land wärmer als am Samstag.", "F"],
      ["Im Norden regnet es am Samstag schon am Vormittag.", "F"],
      ["Am Montag soll die Sonne wieder scheinen.", "R"],
    ],
    "1 F: Am Sonntag wird es überall kälter. 2 F: Der Regen beginnt erst ab Mittag. 3 R: \"Zu Beginn der neuen Woche kommt die Sonne zurück.\""),
];

// ================================================================ LISTENING

type LSkill = "gist" | "detail" | "attitude" | "inference";

function clip(
  key: string,
  title: string,
  topic: string,
  speakers: Array<{ label: string; voice: "A" | "B" | "C" | "D" }>,
  lines: string[],
): SeedStimulus {
  return { key, section: "LISTENING", level: LEVEL, title, topic, speakers, body: lines.join("\n") };
}

function lChoice(
  stimulusKey: string,
  skill: LSkill,
  within: Within,
  prompt: string,
  options: Option4,
  correct: Pos,
  explanation: string,
): SeedItem {
  return {
    section: "LISTENING",
    level: LEVEL,
    type: "SINGLE_CHOICE",
    skillTag: `listening.${skill}`,
    within,
    stimulusKey,
    prompt,
    ...choiceContent(options, correct),
    explanation,
  };
}

function lTfng(
  stimulusKey: string,
  skill: LSkill,
  within: Within,
  statements: Array<[string, TfngValue]>,
  explanation: string,
): SeedItem {
  return {
    section: "LISTENING",
    level: LEVEL,
    type: "TRUE_FALSE_NG",
    skillTag: `listening.${skill}`,
    within,
    stimulusKey,
    prompt: LISTENING_RF,
    ...tfngContent(statements),
    explanation,
  };
}

/** Typed day and time answers are also right with a leading "am" or "um". */
const onDay = (days: string[]) => [...days, ...days.map((d) => `am ${d}`)];
const atTime = (times: string[]) => [...times, ...times.map((t) => `um ${t}`)];

/** A note-taking item: the student types what they hear into labelled gaps. */
function lGap(
  stimulusKey: string,
  within: Within,
  prompt: string,
  answers: Record<string, string[]>,
  explanation: string,
): SeedItem {
  return {
    section: "LISTENING",
    level: LEVEL,
    type: "GAP_FILL",
    skillTag: "listening.detail",
    within,
    stimulusKey,
    prompt,
    content: { kind: "GAP", gaps: Object.keys(answers).map((id) => ({ id })) },
    key: { kind: "GAP", answers },
    explanation,
  };
}

/** "Which picture?": three pictures from one category, the student picks the one that fits what they hear. */
function lPicture(
  stimulusKey: string,
  within: Within,
  prompt: string,
  pictures: [string, string, string],
  correct: 0 | 1 | 2,
  explanation: string,
): SeedItem {
  const ids = ["a", "b", "c"] as const;
  return {
    section: "LISTENING",
    level: LEVEL,
    type: "SINGLE_CHOICE",
    skillTag: "listening.detail",
    within,
    stimulusKey,
    prompt,
    content: { kind: "CHOICE", options: pictures.map((p, i) => ({ id: ids[i], text: `Bild ${ids[i].toUpperCase()}`, image: img(p) })) },
    key: { kind: "CHOICE", correct: [ids[correct]] },
    explanation,
  };
}

/** "Tick 4 of 8": eight short options, exactly `correct.length` of them are right (pick = 4). */
function lTick(
  stimulusKey: string,
  within: Within,
  prompt: string,
  options: string[],
  correct: number[],
  explanation: string,
): SeedItem {
  const ids = ["a", "b", "c", "d", "e", "f", "g", "h"];
  return {
    section: "LISTENING",
    level: LEVEL,
    type: "MULTI_CHOICE",
    skillTag: "listening.detail",
    within,
    stimulusKey,
    prompt,
    content: { kind: "CHOICE", pick: correct.length, options: options.map((text, i) => ({ id: ids[i], text })) },
    key: { kind: "CHOICE", correct: correct.map((i) => ids[i]) },
    explanation,
  };
}

// A changed listening script gets a new key (audio is made from the script), hence the v7 keys.
const L_MAILBOX = "v7-l-a2-mailbox-vorstellungsgespraech";
const L_ABSCHIED = "v7-l-a2-abschied-planen";
const L_INT_A = "v7-l-a2-interview-gaertnerei-1";
const L_INT_B = "v7-l-a2-interview-gaertnerei-2";
const L_BAHNHOF = "v7-l-a2-ansage-regionalexpress";
const L_ARZT = "v7-l-a2-mailbox-arztpraxis";
const L_BILD_WETTER = "v7-l-a2-bild-wetter-grillen";
const L_BILD_SEE = "v7-l-a2-bild-fahrt-zum-see";
const L_BILD_CAFE = "v7-l-a2-bild-bestellung-im-cafe";
const L_TICK_WANDERUNG = "v7-l-a2-wanderung-mitbringen";
const L_TICK_UMZUG = "v7-l-a2-umzug-vorbereitung";
const L_TICK_REISE = "v7-l-a2-staedtereise-preis";

const listeningStimuli: SeedStimulus[] = [
  clip(L_MAILBOX, "Nachricht auf der Mailbox", "Arbeitssuche",
    [{ label: "Frau Kraus", voice: "A" }],
    [
      "Frau Kraus: Guten Tag, Herr Rahimi, hier ist Sabine Kraus von der Firma Lindner Elektro. Sie haben sich bei uns als Lagerarbeiter beworben, und wir möchten Sie gern kennenlernen.",
      "Frau Kraus: Wir wollten Sie zuerst am Dienstag einladen. Unser Chef ist da zwar im Haus, aber ich bin den ganzen Tag auf einer Schulung, und ich möchte beim Gespräch gern dabei sein. Können Sie auch am Mittwoch? Um halb zehn? Das passt gut, denn um elf Uhr haben wir Teamsitzung.",
      "Frau Kraus: Wir sind in der Hafenstraße siebzehn. Am Haupteingang wird gerade gebaut. Gehen Sie bitte durch den Seiteneingang in der Gartenstraße.",
      "Frau Kraus: Ach so, bringen Sie bitte Ihren Ausweis mit. Ihren Lebenslauf haben wir per E-Mail bekommen, aber die Datei geht leider nicht auf. Bringen Sie ihn deshalb bitte auf Papier mit. Die Zeugnisse brauchen wir erst später, und ein Foto brauchen wir gar nicht.",
      "Frau Kraus: Rufen Sie mich bitte kurz zurück. Meine Nummer ist null vier null, fünf fünf, drei acht, zwei eins. Noch einmal: null vier null, fünf fünf, drei acht, zwei eins. Vielen Dank, auf Wiederhören!",
    ]),
  clip(L_ABSCHIED, "Eine Feier im Büro planen", "Feier und Geschenk",
    [
      { label: "Mira", voice: "A" },
      { label: "Daniel", voice: "B" },
    ],
    [
      "Mira: Daniel, hast du kurz Zeit? Paula hört Ende Oktober bei uns auf. Ich möchte eine kleine Feier für sie organisieren.",
      "Daniel: Oh, schade! Aber gute Idee. Ein Essen im Restaurant? Oder ein Frühstück in der Kantine?",
      "Mira: Ein Restaurant ist für zwanzig Leute zu teuer. In der Kantine ist es nicht gemütlich, und meine Wohnung ist zu klein.",
      "Daniel: Und das Café neben der Firma? Das hat hinten einen Raum für Gruppen.",
      "Mira: Stimmt, der ist groß genug. Gut, dann lieber dort, mit Kaffee und Kuchen.",
      "Daniel: Und wann? Am letzten Freitag im Oktober?",
      "Mira: Nein, da hat Paula schon frei. Am Donnerstag davor, um drei.",
      "Daniel: Moment, am Donnerstag ist doch die Teambesprechung.",
      "Mira: Die ist diesmal erst um fünf, das geht also. Es bleibt beim Donnerstag.",
      "Daniel: Gut. Soll ich den Raum reservieren?",
      "Mira: Nein, das macht Ahmet. Kannst du ein Geschenk besorgen? Wir sammeln von jedem fünf Euro.",
      "Daniel: Klar. Paula fotografiert doch so gern. Wie wäre es mit einer Kamera?",
      "Mira: Das Geld reicht schon, wir sind ja zwanzig Leute. Aber Paula hat im Sommer erst eine neue gekauft.",
      "Daniel: Ach so. Dann einen Gutschein für einen Fotokurs?",
      "Mira: Super Idee! Aber Paula darf natürlich nichts wissen.",
    ]),
  clip(L_INT_A, "Radiointerview: Vom Supermarkt in die Gärtnerei", "Berufswechsel",
    [
      { label: "Moderatorin", voice: "A" },
      { label: "Herr Nowak", voice: "B" },
    ],
    [
      "Moderatorin: Guten Morgen und willkommen bei „Arbeit heute“. Bei mir im Studio ist Tomasz Nowak. Er hat den Beruf gewechselt und wird jetzt Gärtner. Herr Nowak, was haben Sie vorher gemacht?",
      "Herr Nowak: Guten Morgen. Ich habe zehn Jahre im Supermarkt gearbeitet, erst an der Kasse, dann im Lager. Mit dem Geld war ich zufrieden, und die Kollegen waren nett. Ich dachte, ich bleibe dort bis zur Rente.",
      "Moderatorin: Sie wollten sicher mehr an der frischen Luft arbeiten?",
      "Herr Nowak: Das denken viele, aber im Lager war ich oft draußen bei den Lieferwagen. Nein, unser Supermarkt hat vor zwei Jahren zugemacht. Mein Schwager hat eine Gärtnerei, und er hat mir die Ausbildung angeboten.",
      "Moderatorin: Dann arbeiten Sie sicher fünf Tage pro Woche in der Gärtnerei?",
      "Herr Nowak: Nein, vier Tage. Im ersten Jahr war ich zwei Tage pro Woche in der Berufsschule, jetzt nur noch einen.",
      "Moderatorin: Und was machen Sie dort?",
      "Herr Nowak: Im Moment pflanzen wir für einen neuen Park, aber nicht Bäume, sondern Büsche und Blumen. Die Bäume kommen erst im Herbst.",
    ]),
  clip(L_INT_B, "Radiointerview: Die Ausbildung zum Gärtner", "Berufswechsel",
    [
      { label: "Moderatorin", voice: "A" },
      { label: "Herr Nowak", voice: "B" },
    ],
    [
      "Moderatorin: Herr Nowak, Sie verdienen in der Ausbildung sicher viel weniger. Ist das Geld das größte Problem?",
      "Herr Nowak: Nein, das geht. Meine Frau arbeitet auch, und wir haben vorher etwas gespart. Früh aufstehen kenne ich auch vom Supermarkt. Schwer ist für mich eigentlich nur eine Sache: die Namen der Pflanzen, oft auf Latein. Die lerne ich jeden Abend. Bei den Computerprogrammen helfen mir meine Mitschüler, und ich helfe ihnen dafür in Mathe.",
      "Moderatorin: Haben Sie einmal daran gedacht aufzuhören? Vielleicht im ersten Winter?",
      "Herr Nowak: Nein, nie, auch nicht im Winter. Ich würde es sofort wieder machen. Nur meine alten Kollegen aus dem Supermarkt fehlen mir manchmal. Wir haben zehn Jahre zusammen gearbeitet.",
      "Moderatorin: Und wie geht es weiter?",
      "Herr Nowak: Vielleicht habe ich später eine eigene kleine Gärtnerei. Aber erst nach ein paar Jahren Erfahrung.",
      "Moderatorin: Vielen Dank, Herr Nowak, und viel Erfolg!",
    ]),
  clip(L_BAHNHOF, "Ansage am Bahnhof", "Reisen",
    [{ label: "Ansage", voice: "A" }],
    [
      "Ansage: Achtung an Gleis vier! Wir haben Informationen zu zwei Zügen. Der Intercity nach Berlin fährt heute nicht um vierzehn Uhr zwanzig von Gleis fünf, sondern erst um vierzehn Uhr fünfundvierzig. Grund ist eine technische Störung. Der Regionalexpress nach Leipzig fährt pünktlich um vierzehn Uhr fünfunddreißig ab, aber heute nicht hier von Gleis vier, sondern von Gleis sechs, gleich gegenüber. Im Regionalexpress steht der Fahrradwagen vorne, direkt hinter der Lok, die erste Klasse finden Sie am Ende des Zuges. Wir bitten um Entschuldigung.",
    ]),
  clip(L_ARZT, "Nachricht von der Arztpraxis", "Gesundheit",
    [{ label: "Frau Berg", voice: "A" }],
    [
      "Frau Berg: Guten Tag, Frau Aydin, hier ist die Praxis von Doktor Wolf, Berg am Apparat. Ihr Termin am Montag muss leider ausfallen. Die Ärztin ist da, aber unser Ultraschallgerät ist kaputt, und der Techniker kommt erst Mitte der Woche. Der Mittwoch ist leider schon voll, deshalb schlage ich Ihnen den Donnerstag vor. Normalerweise gibt es um Viertel nach drei einen Termin, aber donnerstags ist die Ärztin nur bis drei Uhr da. Ich habe Sie deshalb für zwei Uhr eingetragen.",
      "Frau Berg: Ihre Versichertenkarte brauchen wir diesmal nicht, die haben wir diesen Monat schon gesehen. Bringen Sie aber bitte Ihren Impfpass mit, die Ärztin möchte ihn ansehen. Den Brief von Ihrem Hausarzt haben wir schon. Wenn der Termin nicht passt, rufen Sie uns an. Unsere Nummer ist null zwei null drei, vier sieben, neun eins. Ich wiederhole: null zwei null drei, vier sieben, neun eins. Danke und bis bald!",
    ]),
  clip(L_BILD_WETTER, "Grillen am Sonntag", "Wetter und Verabredung",
    [
      { label: "Hanna", voice: "A" },
      { label: "Ben", voice: "B" },
    ],
    [
      "Hanna: Ben, hast du schon den Wetterbericht gesehen? Wir wollen doch morgen grillen.",
      "Ben: Ja. Also, morgen Vormittag regnet es noch, ziemlich stark sogar. Am Nachmittag wird es besser, dann scheint die Sonne.",
      "Hanna: Prima, Sonne am Nachmittag! Dann grillen wir um vier, ja?",
      "Ben: Das war die Vorhersage von gestern. In der neuen steht: Am Nachmittag ist es trocken, aber es gibt starken Wind. Die Sonne kommt erst am Abend.",
      "Hanna: Oje, Wind ist schlecht beim Grillen. Dann lieber bei mir im Garten hinter dem Haus. Da steht das Haus im Weg, das geht. Um vier?",
      "Ben: Gut, um vier. Ich bringe die Würstchen mit.",
    ]),
  clip(L_BILD_SEE, "Wie kommen wir zum See?", "Ausflug zum See",
    [
      { label: "Karin", voice: "A" },
      { label: "Yusuf", voice: "B" },
    ],
    [
      "Karin: Yusuf, wie kommen wir am Samstag zum Badesee? Mit dem Bus, Linie fünf? Der fährt doch direkt bis zum See.",
      "Yusuf: Das dachte ich auch. Aber ich habe gerade gelesen: Am Samstag fährt die Linie fünf wegen einer Baustelle nicht.",
      "Karin: Oh. Und mit dem Fahrrad? Das ist doch schön.",
      "Yusuf: Na ja, das sind mehr als zwanzig Kilometer. Mit den vielen Taschen ist das zu weit.",
      "Karin: Und die Straßenbahn?",
      "Yusuf: Die fährt nur bis zum Stadtrand. Dann müssen wir noch zwei Kilometer laufen. Aber das geht, bei dem schönen Wetter.",
      "Karin: Gut, dann nehmen wir die Bahn. Um zehn Uhr am Marktplatz?",
      "Yusuf: Nein, die fährt nicht am Marktplatz ab, sondern am Bahnhof. Also um zehn Uhr am Bahnhof.",
    ]),
  clip(L_BILD_CAFE, "Bestellung im Café", "Café und Essen",
    [
      { label: "Kellner", voice: "B" },
      { label: "Frau Weiß", voice: "A" },
    ],
    [
      "Kellner: Guten Tag, was darf es sein?",
      "Frau Weiß: Guten Tag. Ich hätte gern einen Kaffee und etwas Warmes. Ich habe heute noch nichts gegessen. Haben Sie eine Suppe?",
      "Kellner: Die Tomatensuppe ist leider schon aus. Aber Kuchen haben wir noch, Apfelkuchen oder Käsekuchen.",
      "Frau Weiß: Hm, Kuchen esse ich lieber am Nachmittag. Und Pizza?",
      "Kellner: Pizza gibt es erst ab sechs Uhr. Ach, Moment, ich sehe gerade: Kartoffelsuppe ist noch da.",
      "Frau Weiß: Wunderbar, dann eine Kartoffelsuppe, bitte. Und den Kaffee dazu.",
    ]),
  clip(L_TICK_WANDERUNG, "Informationen zur Wanderung", "Wanderung und Ausrüstung",
    [
      { label: "Frau Dietrich", voice: "A" },
      { label: "Emre", voice: "B" },
      { label: "Sofia", voice: "D" },
      { label: "Herr Voss", voice: "C" },
    ],
    [
      "Frau Dietrich: So, liebe Leute, noch ein paar Informationen für die Wanderung am Samstag. Wir treffen uns um Viertel vor acht am Hauptbahnhof.",
      "Emre: Am Hauptbahnhof? Ich dachte, die Wanderbusse fahren am Busbahnhof ab.",
      "Frau Dietrich: Normalerweise ja, aber diesmal holt uns der Bus am Hauptbahnhof ab. Und ich habe mich bei der Zeit vertan: nicht Viertel vor acht, sondern Viertel nach sieben.",
      "Emre: Und was müssen wir mitbringen?",
      "Frau Dietrich: Ganz wichtig sind richtige Wanderschuhe, Turnschuhe sind auf dem Berg zu glatt. Es wird sonnig und warm, bringen Sie also Sonnencreme mit.",
      "Sofia: Brauchen wir keine Regenjacke? Oder einen Schirm?",
      "Frau Dietrich: Nein, beides nicht, es regnet den ganzen Tag nicht.",
      "Herr Voss: Und Essen und Trinken? Wir essen doch im Gasthaus am Gipfel, oder?",
      "Frau Dietrich: Das Gasthaus hat am Samstag zu. Bitte bringen Sie Ihr Mittagessen selbst mit. Wasser bringt der Verein für alle mit, das steht im Bus.",
      "Emre: Und ein Handtuch?",
      "Frau Dietrich: Ja, bitte. Am Nachmittag machen wir Pause an einem See, da gehen wir schwimmen. Ein Fernglas brauchen Sie nicht, ich habe zwei für die Gruppe.",
      "Herr Voss: Gut zu wissen. Dann bis Samstag!",
    ]),
  clip(L_TICK_UMZUG, "Der Umzug am Samstag", "Umzug und Wohnen",
    [
      { label: "Jana", voice: "A" },
      { label: "Omar", voice: "B" },
      { label: "Frau Pohl", voice: "D" },
    ],
    [
      "Jana: Omar, am Samstag ist der Umzug. Haben wir alles geschafft? Ich mache mal eine Liste.",
      "Omar: Ja, gut. Die Kartons sind fast alle gepackt, nur die Küche fehlt noch. Die packe ich heute Abend.",
      "Jana: Und den Lieferwagen? Hast du den schon gemietet?",
      "Omar: Ja, vorgestern. Den holen wir am Samstag um acht ab.",
      "Jana: Gut. Den Strom habe ich heute Morgen ummelden lassen. Und Internet haben wir vor einer Woche bestellt, der Techniker kommt am Montag.",
      "Omar: Prima. Putzen wir die alte Wohnung am Samstagabend?",
      "Jana: Nein, erst am Sonntag, die Schlüssel geben wir ja auch erst dann ab. Und Gardinen kaufen wir nächste Woche. Und die Helfer? Hast du gefragt?",
      "Omar: Ja, Karim und Lisa kommen beide am Samstag um neun. Karim bringt Kuchen und Klebeband mit, und Lisa holt Brötchen beim Bäcker.",
      "Jana: Ach, da kommt Frau Pohl.",
      "Frau Pohl: Entschuldigung, ich habe gehört, Sie ziehen am Samstag um. Soll ich Ihnen Kaffee und Brötchen bringen?",
      "Jana: Kaffee wäre toll! Aber Brötchen bitte nicht, die holt schon eine Freundin.",
      "Frau Pohl: Gut, dann mache ich lieber ein paar belegte Brote.",
    ]),
  clip(L_TICK_REISE, "Anruf im Reisebüro", "Reise und Urlaub",
    [
      { label: "Frau Lenz", voice: "A" },
      { label: "Herr Baran", voice: "B" },
    ],
    [
      "Frau Lenz: Reisebüro Sonnenweg, Lenz, guten Tag.",
      "Herr Baran: Guten Tag, hier ist Baran. Ich möchte für meine Frau und mich ein Wochenende im Mai in Wien buchen. Was ist denn alles im Preis dabei?",
      "Frau Lenz: Drei Tage und zwei Nächte im Hotel mit Frühstück. Die Zugfahrt, hin und zurück, ist im Preis. Die Stadtführung am Samstag kostet zwölf Euro extra, den Eintritt für Museen zahlen Sie auch selbst.",
      "Herr Baran: Und wie komme ich in Wien vom Bahnhof zum Hotel?",
      "Frau Lenz: Sie bekommen eine Fahrkarte für Bus und Bahn für alle drei Tage, die ist im Preis. Eine Reiseversicherung gehört sonst nicht dazu, aber im Mai ist sie bei uns gratis. Einen Parkplatz brauchen Sie ja nicht.",
      "Herr Baran: Im Prospekt steht dreihundertneunzig Euro pro Person. Stimmt das?",
      "Frau Lenz: Das ist der Frühlingspreis, der gilt nur bis Ende April. Im Mai gilt schon der Sommerpreis, vierhundertvierzig Euro. Im Winter wären es dreihundertvierzig.",
      "Herr Baran: Und kann man das Abendessen dazubuchen?",
      "Frau Lenz: Ja, dann sind es vierhundertneunzig Euro.",
      "Herr Baran: Nein, danke, abends essen wir lieber in der Stadt. Dann buchen Sie bitte ohne Abendessen.",
    ]),
];

const listeningItems: SeedItem[] = [
  // ---------------------------------------------------------------- Mailbox
  lChoice(L_MAILBOX, "detail", "MID",
    "Warum schlägt Frau Kraus einen anderen Tag vor?",
    [
      "Der Chef ist am Dienstag nicht im Haus.",
      "Frau Kraus hat am Dienstag eine Schulung.",
      "Am Dienstag ist eine wichtige Teamsitzung.",
      "Am Dienstag hat die Firma geschlossen.",
    ], 1,
    "Frau Kraus ist am Dienstag den ganzen Tag auf einer Schulung und möchte beim Gespräch dabei sein. Der Chef ist am Dienstag da; die Teamsitzung ist am Mittwoch um elf Uhr; die Firma ist am Dienstag offen, die Baustelle betrifft nur den Weg ins Haus."),
  lChoice(L_MAILBOX, "detail", "MID",
    "Was soll Herr Rahimi mitbringen?",
    [
      "Seinen Ausweis und seine Zeugnisse.",
      "Seinen Lebenslauf und ein aktuelles Foto.",
      "Seinen Ausweis und seinen Lebenslauf.",
      "Seine Zeugnisse und ein Foto.",
    ], 2,
    "Den Ausweis und den Lebenslauf auf Papier, weil die Datei aus der E-Mail nicht aufgeht. Die Zeugnisse braucht die Firma erst später, ein Foto gar nicht."),
  lGap(L_MAILBOX, "HARD",
    "Hören Sie die Nachricht. Ergänzen Sie die Notizen.\n\nTag des Gesprächs: {{g1}}\nUhrzeit: {{g2}}\nTelefonnummer von Frau Kraus: {{g3}}",
    {
      g1: onDay(["Mittwoch", "Mi"]),
      g2: atTime(["9.30", "9 Uhr 30", "neun Uhr dreißig", "halb zehn", "halb 10"]),
      g3: ["040553821"],
    },
    "Die Firma hatte zuerst Dienstag gedacht, der Vorschlag gilt dann für Mittwoch. Der Termin ist um halb zehn, um elf Uhr ist die Teamsitzung. Die Nummer wird zweimal gesprochen: null vier null, fünf fünf, drei acht, zwei eins. Bei der Telefonnummer zählen nur die Ziffern (Leerzeichen und Striche spielen keine Rolle); Tag und Uhrzeit gelten auch mit \"am\" oder \"um\" davor."),

  // ---------------------------------------------------------------- Abschied
  lChoice(L_ABSCHIED, "detail", "EASY",
    "Wo soll die Feier für Paula stattfinden?",
    [
      "In einem Restaurant in der Stadt.",
      "In der Kantine der Firma.",
      "In Miras Wohnung.",
      "Im Café neben der Firma.",
    ], 3,
    "Das Restaurant ist für zwanzig Leute zu teuer, die Kantine ist nicht gemütlich, Miras Wohnung ist zu klein. Das Café neben der Firma hat hinten einen Raum für Gruppen, dort feiern sie."),
  lTfng(L_ABSCHIED, "detail", "MID",
    [
      ["Die Feier ist an einem Donnerstag.", "R"],
      ["Ahmet kümmert sich um den Raum.", "R"],
      ["Jeder Kollege gibt zehn Euro für das Geschenk.", "F"],
    ],
    "1 R: Daniel denkt an die Teambesprechung am Donnerstag, aber die ist diesmal erst um fünf; es bleibt beim Donnerstag um drei. Der Freitag geht nicht, da hat Paula frei. 2 R: Daniel fragt, ob er reservieren soll; Mira sagt: \"Das macht Ahmet.\" 3 F: Sie sammeln von jedem fünf Euro."),
  lChoice(L_ABSCHIED, "inference", "HARD",
    "Warum möchte Mira Paula keine Kamera schenken?",
    [
      "Das Geld von allen reicht dafür nicht.",
      "Paula hat schon eine neue Kamera.",
      "Paula fotografiert lieber mit dem Handy.",
      "Ein Fotokurs ist für Paula nützlicher.",
    ], 1,
    "Mira sagt, das Geld reicht, aber Paula hat im Sommer erst eine neue Kamera gekauft; eine zweite braucht sie also nicht. Das Handy kommt nicht vor; den Fotokurs schlägt Daniel erst danach vor, er ist nicht der Grund gegen die Kamera."),

  // ---------------------------------------------------------------- Interview Teil 1
  lChoice(L_INT_A, "detail", "EASY",
    "Warum hat Herr Nowak den Beruf gewechselt?",
    [
      "Er war bei der Arbeit fast nie draußen.",
      "Sein Supermarkt hat ganz zugemacht.",
      "Er war mit dem Geld nicht zufrieden.",
      "Er verstand sich nicht mit den Kollegen.",
    ], 1,
    "Der Supermarkt hat vor zwei Jahren zugemacht, dann hat ihm sein Schwager die Ausbildung angeboten. Die frische Luft vermutet nur die Moderatorin, er war im Lager oft draußen; mit dem Geld war er zufrieden, und die Kollegen waren nett."),
  lChoice(L_INT_A, "detail", "MID",
    "Wie sieht Herrn Nowaks Woche in der Ausbildung heute aus?",
    [
      "Drei Tage arbeitet er im Betrieb, zwei Tage ist er in der Schule.",
      "Vier Tage lernt er in der Schule, einen Tag arbeitet er im Betrieb.",
      "Fünf Tage arbeitet er im Betrieb, am Abend lernt er zu Hause.",
      "Nur an einem Tag ist Unterricht, an den anderen arbeitet er.",
    ], 3,
    "Im ersten Jahr waren es zwei Schultage pro Woche, jetzt nur noch einer, die anderen vier Tage arbeitet er in der Gärtnerei. Die erste Option beschreibt die Woche im ersten Jahr, fünf Tage vermutet die Moderatorin."),
  lTfng(L_INT_A, "detail", "MID",
    [
      ["Im Supermarkt hat Herr Nowak zuerst im Lager gearbeitet.", "F"],
      ["Die Idee mit der Gärtnerei kam aus seiner Familie.", "R"],
      ["Für den neuen Park pflanzt er zurzeit Bäume.", "F"],
    ],
    "1 F: Erst war er an der Kasse, dann im Lager. 2 R: Sein Schwager hat eine Gärtnerei und hat ihm die Ausbildung angeboten. 3 F: Jetzt sind es Büsche und Blumen, die Bäume kommen erst im Herbst."),

  // ---------------------------------------------------------------- Interview Teil 2
  lChoice(L_INT_B, "detail", "MID",
    "Was ist für Herrn Nowak in der Ausbildung am schwersten?",
    [
      "Er verdient viel weniger als früher.",
      "Er muss die Namen der Pflanzen lernen.",
      "Er versteht die Computerprogramme nicht.",
      "Er muss jeden Morgen sehr früh aufstehen.",
    ], 1,
    "Schwer sind für ihn die Namen der Pflanzen, oft auf Latein. Das Geld vermutet die Moderatorin, er sagt: \"Das geht.\" Früh aufstehen kennt er vom Supermarkt; bei den Computerprogrammen helfen ihm die Mitschüler."),
  lChoice(L_INT_B, "attitude", "HARD",
    "Wie denkt Herr Nowak heute über seine Entscheidung?",
    [
      "Er hatte im Winter Zweifel, heute ist er sicher.",
      "Er ist froh, aber das Geld macht ihm Sorgen.",
      "Er ist froh, vermisst aber die alten Kollegen.",
      "Er weiß nicht, ob er die Ausbildung schafft.",
    ], 2,
    "Er wollte nie aufhören, auch nicht im Winter (das vermutet nur die Moderatorin), und würde es sofort wieder machen. Nur die Kollegen aus dem Supermarkt fehlen ihm manchmal. Das Geld ist für ihn kein Problem."),
  lTfng(L_INT_B, "detail", "MID",
    [
      ["Herr Nowak und seine Frau haben vor der Ausbildung Geld gespart.", "R"],
      ["Bei den Computerprogrammen hilft er seinen Mitschülern.", "F"],
      ["Eine eigene Gärtnerei ist für ihn kein Ziel.", "F"],
    ],
    "1 R: \"Wir haben vorher etwas gespart.\" 2 F: Die Mitschüler helfen ihm bei den Computerprogrammen, er hilft ihnen in Mathe. 3 F: Er möchte vielleicht später eine eigene kleine Gärtnerei, aber erst nach ein paar Jahren."),

  // ---------------------------------------------------------------- Bahnhof
  lChoice(L_BAHNHOF, "detail", "EASY",
    "Wann fährt der Zug nach Leipzig ab?",
    ["Um zwanzig nach zwei.", "Um fünf nach halb drei.", "Um Viertel vor drei.", "Um fünfundzwanzig nach zwei."], 1,
    "Der Regionalexpress nach Leipzig fährt pünktlich um 14.35 Uhr, also um fünf nach halb drei. 14.20 Uhr und 14.45 Uhr sind die alte und die neue Zeit des Intercity nach Berlin."),
  lChoice(L_BAHNHOF, "detail", "MID",
    "Von welchem Gleis fährt der Zug nach Leipzig?",
    ["Von Gleis 3.", "Von Gleis 4.", "Von Gleis 5.", "Von Gleis 6."], 3,
    "Heute nicht von Gleis vier, sondern von Gleis sechs, gleich gegenüber. Gleis fünf ist das Gleis des Intercity nach Berlin."),
  lChoice(L_BAHNHOF, "detail", "MID",
    "Wo steht im Zug nach Leipzig der Wagen für Fahrräder?",
    [
      "Ganz vorne im Zug.",
      "In der Mitte des Zuges.",
      "Ganz hinten im Zug.",
      "Neben der ersten Klasse.",
    ], 0,
    "Der Fahrradwagen steht vorne, direkt hinter der Lok. Am Ende des Zuges ist die erste Klasse."),

  // ---------------------------------------------------------------- Arztpraxis
  lChoice(L_ARZT, "gist", "EASY",
    "Warum fällt der Termin am Montag aus?",
    [
      "Die Ärztin ist am Montag krank.",
      "Ein Gerät der Praxis ist kaputt.",
      "Die Praxis hat am Montag zu.",
      "Die Ärztin ist am Montag im Urlaub.",
    ], 1,
    "\"Die Ärztin ist da, aber unser Ultraschallgerät ist kaputt.\" Die Ärztin ist also weder krank noch im Urlaub, und die Praxis ist offen."),
  lChoice(L_ARZT, "detail", "MID",
    "Was soll Frau Aydin mitbringen?",
    [
      "Die Karte ihrer Krankenkasse.",
      "Ihren Impfpass.",
      "Einen Brief vom Hausarzt.",
      "Ihre alten Röntgenbilder.",
    ], 1,
    "Den Impfpass, die Ärztin möchte ihn ansehen. Die Versichertenkarte braucht die Praxis diesmal nicht, den Brief vom Hausarzt hat sie schon; von Röntgenbildern ist keine Rede."),
  lGap(L_ARZT, "HARD",
    "Hören Sie die Nachricht. Ergänzen Sie die Notizen.\n\nTag: {{g1}}\nUhrzeit: {{g2}}\nTelefonnummer der Praxis: {{g3}}",
    {
      g1: onDay(["Donnerstag", "Do"]),
      g2: atTime(["14", "14.00", "14 Uhr", "2", "2 Uhr", "zwei Uhr", "vierzehn Uhr", "zwei"]),
      g3: ["02034791"],
    },
    "Der Mittwoch ist voll, der Donnerstag um Viertel nach drei geht nicht, weil die Ärztin nur bis drei Uhr da ist. Der Termin ist Donnerstag um zwei Uhr (14 Uhr). Die Nummer wird zweimal gesprochen: null zwei null drei, vier sieben, neun eins. Bei der Telefonnummer zählen nur die Ziffern; Tag und Uhrzeit gelten auch mit \"am\" oder \"um\" davor."),

  // ---------------------------------------------------------------- Welches Bild? (drei Bilder)
  lPicture(L_BILD_WETTER, "EASY",
    "Hören Sie das Gespräch. Wie ist das Wetter morgen um vier Uhr, wenn Hanna und Ben grillen? Welches Bild passt?",
    ["obj.weather.rainy", "obj.weather.sunny", "obj.weather.windy"], 2,
    "Regen gibt es nur am Vormittag. Die erste Vorhersage (Sonne am Nachmittag) war von gestern; in der neuen steht: trocken, aber starker Wind, die Sonne kommt erst am Abend. Um vier Uhr ist es windig: Bild C."),
  lPicture(L_BILD_SEE, "MID",
    "Hören Sie das Gespräch. Wie fahren Karin und Yusuf am Samstag zum See? Welches Bild passt?",
    ["obj.transport.tram", "obj.transport.bicycle", "obj.transport.bus"], 0,
    "Der Bus fährt am Samstag wegen einer Baustelle nicht, mit dem Fahrrad ist es zu weit. Sie nehmen die Straßenbahn bis zum Stadtrand und laufen dann zwei Kilometer: Bild A."),
  lPicture(L_BILD_CAFE, "MID",
    "Hören Sie das Gespräch. Was bestellt Frau Weiß zum Essen? Welches Bild passt?",
    ["obj.food.soup", "obj.food.cake", "obj.food.pizza"], 0,
    "Die Tomatensuppe ist aus, Kuchen isst Frau Weiß lieber am Nachmittag, Pizza gibt es erst ab sechs. Dann ist doch noch Kartoffelsuppe da, die bestellt sie: Bild A."),

  // ---------------------------------------------------------------- Wanderung
  lTick(L_TICK_WANDERUNG, "MID",
    "Hören Sie den Text. Was müssen die Teilnehmer zur Wanderung mitbringen?",
    ["Handtuch", "Wanderschuhe", "Regenjacke", "Mittagessen", "Fernglas", "Sonnencreme", "Regenschirm", "Flasche mit Wasser"],
    [0, 1, 3, 5],
    "Richtig: Handtuch (Pause zum Schwimmen am See), Wanderschuhe, Mittagessen (das Gasthaus hat am Samstag zu), Sonnencreme (sonnig und warm). Keine Regenjacke und kein Schirm (es regnet nicht), kein Wasser (der Verein bringt es mit), kein Fernglas (Frau Dietrich hat zwei für die Gruppe)."),
  lChoice(L_TICK_WANDERUNG, "detail", "MID",
    "Wo und wann treffen sich die Wanderer am Samstag?",
    [
      "Am Hauptbahnhof um Viertel nach sieben.",
      "Am Hauptbahnhof um Viertel vor acht.",
      "Am Busbahnhof um Viertel nach sieben.",
      "Am Busbahnhof um Viertel vor acht.",
    ], 0,
    "Der Ort bleibt: Emre denkt an den Busbahnhof, aber diesmal holt der Bus die Gruppe am Hauptbahnhof ab. Die Zeit ändert sich: nicht Viertel vor acht, sondern Viertel nach sieben."),

  // ---------------------------------------------------------------- Umzug
  lTick(L_TICK_UMZUG, "HARD",
    "Hören Sie das Gespräch. Was ist vor dem Umzug schon erledigt?",
    ["Lieferwagen mieten", "Kartons packen", "Strom ummelden", "Wohnung putzen", "Internet bestellen", "Schlüssel abgeben", "Gardinen kaufen", "Helferinnen und Helfer fragen"],
    [0, 2, 4, 7],
    "Erledigt: Lieferwagen gemietet (vorgestern), Strom ummelden lassen, Internet bestellt, Helfer gefragt (Karim und Lisa). Noch offen: Kartons (die Küche fehlt noch), Putzen und Schlüssel (Sonntag), Gardinen (nächste Woche)."),
  lChoice(L_TICK_UMZUG, "detail", "MID",
    "Was bringt Frau Pohl am Samstag mit?",
    [
      "Kaffee und belegte Brote.",
      "Kaffee und Brötchen.",
      "Kuchen und Klebeband.",
      "Brötchen und Kuchen vom Bäcker.",
    ], 0,
    "Frau Pohl bietet Kaffee und Brötchen an. Jana nimmt den Kaffee, Brötchen holt schon Lisa; Frau Pohl macht dafür belegte Brote. Kuchen und Klebeband bringt Karim."),

  // ---------------------------------------------------------------- Städtereise
  lTick(L_TICK_REISE, "MID",
    "Hören Sie das Gespräch. Was ist im Preis der Reise enthalten?",
    ["Abendessen", "Frühstück", "Reiseversicherung", "Zugfahrt", "Stadtführung", "Eintritt in Museen", "Parkplatz", "Fahrkarte für Bus und Bahn"],
    [1, 2, 3, 7],
    "Im Preis: Frühstück, Zugfahrt, Reiseversicherung (im Mai gratis, sonst nicht dabei) und die Fahrkarte für Bus und Bahn. Extra: Stadtführung (zwölf Euro), Museumseintritt, Abendessen (nur gegen Aufpreis, Herr Baran bucht es nicht); einen Parkplatz braucht das Paar nicht."),
  lChoice(L_TICK_REISE, "detail", "HARD",
    "Was kostet die Reise, die Herr Baran bucht, pro Person?",
    [
      "Dreihundertvierzig Euro.",
      "Dreihundertneunzig Euro.",
      "Vierhundertvierzig Euro.",
      "Vierhundertneunzig Euro.",
    ], 2,
    "390 Euro im Prospekt ist der Frühlingspreis bis Ende April; im Mai gilt der Sommerpreis, 440 Euro. 340 Euro gilt im Winter, 490 Euro wäre der Preis mit Abendessen, aber Herr Baran bucht ohne Abendessen."),
];

// ================================================================ WRITING

const INFORMAL = "informell (du)";
const SEMIFORMAL = "halbformell (Sie)";

function writingTask(
  skill: "message" | "email",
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
    prompt: /Anrede/.test(prompt) ? prompt : `${prompt} Vergessen Sie Anrede und Gruß nicht.`,
    content: { kind: "WRITING", minWords: words[0], maxWords: words[1] },
    key: { kind: "NONE" },
    rubric: {
      // The student list and the grader agree on greeting and closing.
      contentPoints: contentPoints.some((c) => /Anrede/.test(c)) ? contentPoints : [...contentPoints, "Anrede und Gruß"],
      register,
      studentPoints,
    },
    explanation,
  };
}

const INFORMAL_WORDS: [number, number] = [20, 40];
const SEMIFORMAL_WORDS: [number, number] = [30, 40];

const writingItems: SeedItem[] = [
  writingTask("message", "EASY", INFORMAL_WORDS,
    "Sie ziehen am Samstag in eine neue Wohnung. Schreiben Sie Ihrem Freund Jan eine Nachricht.\n\n" +
      "- Bitten Sie Jan um Hilfe beim Umzug.\n" +
      "- Sagen Sie, wann er kommen soll.\n" +
      "- Was machen Sie nach dem Umzug zusammen?\n\n" +
      "Schreiben Sie 20 bis 30 Wörter.",
    [
      "Bitte um Hilfe beim Umzug am Samstag",
      "Uhrzeit (und eventuell Ort/Adresse) nennen",
      "Vorschlag für danach (z. B. zusammen essen, Pizza bestellen)",
    ],
    [
      "um Hilfe beim Umzug bitten",
      "sagen, wann Jan kommen soll",
      "was Sie nach dem Umzug zusammen machen",
      "Anrede und Gruß",
    ],
    INFORMAL,
    "Kontaktpflege wie im Goethe A2, Schreiben Teil 1. Alle drei Punkte müssen erkennbar sein; Anrede und Gruß gehören dazu."),
  writingTask("message", "EASY", INFORMAL_WORDS,
    "Ihre Kollegin Sara hat Sie für Freitagabend zum Essen eingeladen. Sie können nicht kommen. Schreiben Sie Sara eine Nachricht.\n\n" +
      "- Bedanken Sie sich für die Einladung.\n" +
      "- Warum können Sie nicht kommen?\n" +
      "- Schlagen Sie einen anderen Termin vor.\n\n" +
      "Schreiben Sie 20 bis 30 Wörter.",
    [
      "Dank für die Einladung",
      "Absage mit Grund (z. B. Termin, Besuch, krank)",
      "neuer Terminvorschlag (Tag und/oder Uhrzeit)",
    ],
    [
      "sich für die Einladung bedanken",
      "sagen, warum Sie nicht kommen können",
      "einen anderen Termin vorschlagen",
      "Anrede und Gruß",
    ],
    INFORMAL,
    "Erwartet werden einfache Sätze mit \"weil\" oder \"denn\" für den Grund. Fehlt ein Leitpunkt, ist die Aufgabe nur teilweise erfüllt."),
  writingTask("message", "MID", INFORMAL_WORDS,
    "Ihr Freund Can fragt: \"Wie ist deine neue Arbeit?\" Schreiben Sie Can eine Nachricht.\n\n" +
      "- Was machen Sie bei der Arbeit?\n" +
      "- Wie sind die Kolleginnen und Kollegen?\n" +
      "- Was gefällt Ihnen nicht so gut?\n\n" +
      "Schreiben Sie 20 bis 30 Wörter.",
    [
      "Tätigkeit bei der neuen Arbeit beschreiben",
      "etwas über Kolleginnen und Kollegen sagen",
      "einen Nachteil nennen (z. B. langer Weg, früh aufstehen)",
    ],
    [
      "was Sie bei der Arbeit machen",
      "wie die Kolleginnen und Kollegen sind",
      "was Ihnen nicht so gut gefällt",
      "Anrede und Gruß",
    ],
    INFORMAL,
    "Prüft Beschreiben und Bewerten im Alltag; Verben wie \"gefallen\" mit Dativ und \"aber\" oder \"trotzdem\" zeigen A2-Strukturen."),
  writingTask("email", "MID", SEMIFORMAL_WORDS,
    "Sie machen einen Schwimmkurs bei Herrn Aksoy. Am Donnerstag können Sie nicht zum Kurs kommen. Schreiben Sie Herrn Aksoy eine E-Mail.\n\n" +
      "- Entschuldigen Sie sich.\n" +
      "- Sagen Sie, warum Sie nicht kommen können.\n" +
      "- Fragen Sie, ob Sie die Stunde an einem anderen Tag nachholen können.\n\n" +
      "Schreiben Sie 30 bis 40 Wörter.",
    [
      "Entschuldigung, dass man am Donnerstag fehlt",
      "Grund nennen (z. B. Arbeit, Termin, Erkältung)",
      "Frage, ob man die Stunde an einem anderen Tag nachholen kann",
    ],
    [
      "sich entschuldigen",
      "sagen, warum Sie nicht kommen können",
      "fragen, ob Sie die Stunde nachholen können",
      "Anrede und Gruß",
    ],
    SEMIFORMAL,
    "Halbformelle Mitteilung wie im Goethe A2, Schreiben Teil 2: Anrede \"Sehr geehrter Herr Aksoy\", durchgehend Sie, passender Gruß."),
  writingTask("email", "HARD", SEMIFORMAL_WORDS,
    "In Ihrer Wohnung funktioniert die Heizung nicht. Schreiben Sie eine E-Mail an Ihren Vermieter, Herrn Schäfer.\n\n" +
      "- Beschreiben Sie das Problem.\n" +
      "- Seit wann gibt es das Problem?\n" +
      "- Bitten Sie um einen Termin mit einem Techniker.\n\n" +
      "Schreiben Sie 30 bis 40 Wörter.",
    [
      "Problem beschreiben (Heizung kalt / funktioniert nicht)",
      "Zeitangabe (z. B. seit Montag, seit zwei Tagen)",
      "höfliche Bitte um einen Termin, möglichst mit Konjunktiv II (Könnten Sie ...?)",
    ],
    [
      "das Problem beschreiben",
      "sagen, seit wann es das Problem gibt",
      "um einen Termin mit einem Techniker bitten",
      "Anrede und Gruß",
    ],
    SEMIFORMAL,
    "Handlungsregulierung im Bereich Wohnen. Für die volle Erfüllung braucht es eine klare Bitte und die formelle Anrede."),
  writingTask("email", "HARD", SEMIFORMAL_WORDS,
    "Sie möchten am nächsten Freitag einen Tag freinehmen. Schreiben Sie eine E-Mail an Ihre Chefin, Frau Yıldız.\n\n" +
      "- Bitten Sie um einen freien Tag.\n" +
      "- Warum brauchen Sie den Tag?\n" +
      "- Machen Sie einen Vorschlag: An welchem anderen Tag können Sie die Arbeit machen?\n\n" +
      "Schreiben Sie 30 bis 40 Wörter.",
    [
      "höfliche Bitte um einen freien Tag am Freitag",
      "Grund nennen",
      "Angebot, die Stunden oder Aufgaben an einem anderen Tag nachzuholen",
    ],
    [
      "um einen freien Tag bitten",
      "sagen, warum Sie den Tag brauchen",
      "einen anderen Arbeitstag vorschlagen",
      "Anrede und Gruß",
    ],
    SEMIFORMAL,
    "Arbeitskontext. Erwartet werden Höflichkeitsformen (Ich würde gern ..., Wäre das möglich?) und ein klarer Vorschlag."),
  writingTask("message", "MID", [40, 60],
    "Ihr Freund Murat schreibt Ihnen:\n\n" +
      "\u201EHallo! Ich fahre am Sonntag mit dem Rad an den See und möchte nicht allein fahren. " +
      "Hast du Lust mitzukommen? Wann hast du Zeit? Hast du ein Fahrrad? " +
      "Was sollen wir mitnehmen? Und wo wollen wir uns treffen?\u201C\n\n" +
      "Schreiben Sie Murat eine Antwort. Beantworten Sie alle fünf Fragen und schreiben Sie etwa 50 Wörter.",
    [
      "sagen, ob man mitkommen möchte",
      "Zeit nennen (Uhrzeit oder ab wann man kann)",
      "sagen, ob man ein Fahrrad hat",
      "Vorschlag, was man mitnimmt (z. B. Essen, Getränke, Badesachen)",
      "Treffpunkt vorschlagen",
    ],
    [
      "sagen, ob Sie mitkommen",
      "sagen, wann Sie Zeit haben",
      "sagen, ob Sie ein Fahrrad haben",
      "vorschlagen, was Sie mitnehmen",
      "einen Treffpunkt vorschlagen",
      "Anrede und Gruß",
    ],
    INFORMAL,
    "Antwort auf eine Nachricht wie im ÖSD-A2-Schreiben: Alle fünf Fragen müssen beantwortet werden, dazu Anrede und Gruß. Fehlt eine Antwort, ist der Punkt nicht erfüllt. Etwa 50 Wörter; deutlich weniger als die Hälfte erfüllt die Aufgabe nicht."),
];

// ================================================================ SPEAKING

function speakingTask(
  skill: "introduction" | "monologue" | "planning" | "request",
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

/** Picture task: describe a scene.a2.* picture, then say what you would do or have done. */
function pictureTask(
  within: Within,
  timing: { thinkSeconds: number; answerSeconds: number; maxTakes: number },
  pictureId: string,
  prompt: string,
  contentPoints: string[],
  studentPoints: string[],
  explanation: string,
): SeedItem {
  return {
    section: "SPEAKING",
    level: LEVEL,
    type: "SPEAKING_PROMPT",
    skillTag: "speaking.picture",
    within,
    prompt,
    content: { kind: "SPEAKING", ...timing, images: [img(pictureId)] },
    key: { kind: "NONE" },
    rubric: { contentPoints, studentPoints },
    explanation,
  };
}

const SHORT = { thinkSeconds: 30, answerSeconds: 60, maxTakes: 2 };
const LONG = { thinkSeconds: 45, answerSeconds: 90, maxTakes: 2 };

const speakingItems: SeedItem[] = [
  speakingTask("introduction", "EASY", SHORT,
    "Stellen Sie sich vor. Sprechen Sie über diese Punkte:\n\n" +
      "- Name und Wohnort\n" +
      "- Arbeit, Schule oder Ausbildung\n" +
      "- Sprachen\n" +
      "- Freizeit und Hobbys",
    [
      "Name und Wohnort",
      "Arbeit, Schule oder Ausbildung",
      "Sprachen (welche, wie gut, seit wann Deutsch)",
      "Freizeit/Hobbys mit mindestens einem Detail",
    ],
    [
      "Name und Wohnort",
      "Arbeit, Schule oder Ausbildung",
      "Sprachen",
      "Freizeit und Hobbys",
    ],
    undefined,
    "Wie Goethe A2, Sprechen Teil 1, als Monolog. A2 zeigt sich an zusammenhängenden Sätzen und Details (seit wann, wie oft), nicht nur an Stichworten. Alter, Herkunft o. Ä. werden nicht erwartet und nicht bewertet."),
  speakingTask("monologue", "MID", LONG,
    "Erzählen Sie über Ihren Alltag. Wie sieht ein normaler Tag bei Ihnen aus?\n\n" +
      "- Wann stehen Sie auf?\n" +
      "- Wie kommen Sie zur Arbeit, zur Schule oder zum Kurs?\n" +
      "- Was machen Sie dort?\n" +
      "- Was machen Sie am Abend?",
    [
      "Tagesablauf in zeitlicher Reihenfolge (zuerst, dann, danach)",
      "Weg zur Arbeit, zur Schule oder zum Kurs",
      "Tätigkeiten dort (Arbeit, Schule oder Kurs)",
      "Abend oder Freizeit",
    ],
    [
      "wann Sie aufstehen",
      "wie Sie zur Arbeit, zur Schule oder zum Kurs kommen",
      "was Sie dort machen",
      "was Sie am Abend machen",
    ],
    undefined,
    "Entspricht Goethe A2, Sprechen Teil 2 (über das eigene Leben erzählen, etwa 90 Sekunden). Achten auf Verbindungswörter und trennbare Verben."),
  speakingTask("monologue", "MID", LONG,
    "Erzählen Sie über Ihr letztes Wochenende.\n\n" +
      "- Was haben Sie am Samstag gemacht?\n" +
      "- Was haben Sie am Sonntag gemacht?\n" +
      "- Wo waren Sie, oder wohin sind Sie gegangen oder gefahren?\n" +
      "- Was hat Ihnen besonders gut gefallen?",
    [
      "Aktivitäten am Samstag im Perfekt",
      "Aktivitäten am Sonntag im Perfekt",
      "Ort: wo man war oder wohin man gegangen oder gefahren ist",
      "Bewertung: was gut gefallen hat und warum",
    ],
    [
      "was Sie am Samstag gemacht haben",
      "was Sie am Sonntag gemacht haben",
      "wo Sie waren oder wohin Sie gegangen oder gefahren sind",
      "was Ihnen besonders gut gefallen hat",
    ],
    undefined,
    "Prüft vor allem das Perfekt (haben/sein) und Präteritum von sein/haben. Häufige Fehler beim Hilfsverb sind A2-typisch, solange man versteht."),
  speakingTask("planning", "MID", SHORT,
    "Ihr Kollege Paul möchte mit Ihnen nach der Arbeit essen gehen. Er geht nicht ans Telefon. Sprechen Sie ihm eine Nachricht auf die Mailbox.\n\n" +
      "- Sagen Sie, dass Sie gern mitkommen.\n" +
      "- Schlagen Sie einen Tag und eine Uhrzeit vor.\n" +
      "- Schlagen Sie einen Ort vor.\n" +
      "- Bitten Sie Paul um eine Antwort.",
    [
      "Zusage, dass man gern mitkommt",
      "konkreter Tag und Uhrzeit",
      "Vorschlag für einen Ort (Restaurant, Kantine, Café ...)",
      "Bitte um Rückruf oder Nachricht",
    ],
    [
      "sagen, dass Sie gern mitkommen",
      "einen Tag und eine Uhrzeit vorschlagen",
      "einen Ort vorschlagen",
      "Paul um eine Antwort bitten",
    ],
    INFORMAL,
    "Ersatz für Goethe A2, Sprechen Teil 3 (gemeinsam planen) in Monologform. Vorschläge mit \"Wollen wir ...?\", \"Wie wäre es mit ...?\" oder \"Hast du Zeit ...?\"."),
  speakingTask("request", "HARD", SHORT,
    "Sie sollen am Samstag arbeiten, aber an diesem Tag haben Sie einen wichtigen Termin. Rufen Sie Ihre Chefin, Frau Berger, an.\n\n" +
      "- Erklären Sie das Problem.\n" +
      "- Bitten Sie höflich um einen anderen Arbeitstag.\n" +
      "- Machen Sie einen Vorschlag.",
    [
      "Problem nennen: Termin am Samstag",
      "höfliche Bitte, möglichst mit Konjunktiv II (Könnte ich ...? Wäre es möglich ...?)",
      "konkreter Gegenvorschlag (anderer Tag, Tausch mit Kollegin/Kollege)",
    ],
    [
      "das Problem erklären",
      "höflich um einen anderen Arbeitstag bitten",
      "einen Vorschlag machen",
    ],
    "formell (Sie)",
    "Bitten und Vorschläge im Arbeitskontext. Volle Erfüllung nur mit erkennbar höflicher Form und konkretem Vorschlag."),
  speakingTask("monologue", "HARD", LONG,
    "Wohnen Sie lieber in der Stadt oder auf dem Land? Erzählen Sie.\n\n" +
      "- Wo wohnen Sie jetzt?\n" +
      "- Was gefällt Ihnen dort, was nicht?\n" +
      "- Wo möchten Sie später gern wohnen? Warum?",
    [
      "aktuelle Wohnsituation beschreiben",
      "Vor- und Nachteile nennen",
      "Wunsch für später mit Begründung (weil ..., denn ...)",
      "Vergleich mit Komparativ (ruhiger, teurer, lieber ...)",
    ],
    [
      "wo Sie jetzt wohnen",
      "was Ihnen dort gefällt und was nicht",
      "wo Sie später gern wohnen möchten, und warum",
    ],
    undefined,
    "Zusammenhängendes Sprechen mit Begründung und Vergleich. Komparativ und weil-Sätze sind die Zielstrukturen dieser Aufgabe."),
  speakingTask("planning", "MID", LONG,
    "Ihre Deutschklasse macht am Ende des Monats einen gemeinsamen Ausflug. Ihre Kurskollegin Lena sagt: " +
      "\u201EIch möchte am Samstag ins Museum gehen. Wir fahren mit dem Bus, oder?\u201C\n\n" +
      "Antworten Sie Lena. Reagieren Sie auf ihren Vorschlag und sprechen Sie über alle vier Punkte. Sie können auch eigene Ideen nennen.\n\n" +
      "Wohin? Freizeitpark, Museum, Wanderung, Schwimmbad\n" +
      "Wann? Samstag, Sonntag, nach dem Kurs unter der Woche\n" +
      "Wie kommen wir hin? Bus, Zug, Fahrgemeinschaft mit dem Auto\n" +
      "Was nehmen wir mit? Essen, Getränke, Kamera, Regenjacke",
    [
      "reagiert auf Lenas Vorschlag (zustimmen oder höflich etwas anderes vorschlagen)",
      "einen Ort nennen und begründen",
      "Tag (und eventuell Uhrzeit) vorschlagen",
      "sagen, wie die Gruppe hinkommt",
      "sagen, was alle mitnehmen",
    ],
    [
      "auf Lenas Vorschlag reagieren",
      "einen Ort nennen",
      "einen Tag vorschlagen",
      "sagen, wie Sie hinkommen",
      "sagen, was Sie mitnehmen",
    ],
    INFORMAL,
    "Planen mit Optionskarte wie im ÖSD-A2-Sprechen (Teil 2), als Antwort auf den Vorschlag einer Kurskollegin. Prüft Zustimmung oder Gegenvorschlag, Vorschläge (Wollen wir ...? Wie wäre es mit ...?) und Begründungen mit weil. Die Karte nennt die Punkte, nicht die Entscheidung."),

  // ---------------------------------------------------------------- Bildaufgaben
  pictureTask("EASY", LONG, "scene.a2.birthday-party",
    "Sehen Sie sich das Bild an. Beschreiben Sie, was Sie sehen. Erzählen Sie dann von Ihrem letzten Geburtstag oder von einer anderen Feier.\n\n" +
      "- Wer ist auf dem Bild? Was machen die Leute?\n" +
      "- Wie ist die Stimmung?\n" +
      "- Erzählen Sie von Ihrem letzten Geburtstag oder von einer anderen Feier: Wo und mit wem haben Sie gefeiert?",
    [
      "beschreibt, was zu sehen ist: Freunde, ein Geburtstag, ein Kuchen",
      "sagt etwas über die Stimmung oder die Personen (fröhlich, zusammen, feiern)",
      "erzählt im Perfekt von der eigenen letzten Geburtstagsfeier oder einer anderen Feier (wo, mit wem, was gegessen oder gemacht)",
      "mindestens ein Detail oder eine Bewertung (zum Beispiel was besonders schön war)",
    ],
    [
      "beschreiben, was auf dem Bild zu sehen ist",
      "sagen, wie die Stimmung ist",
      "von einer Feier erzählen, an der Sie teilgenommen haben",
    ],
    "Bildbeschreibung mit Bezug zur eigenen Erfahrung (Präsens für das Bild, Perfekt für die eigene Feier). Wer nur Dinge aufzählt, erfüllt die Aufgabe nur teilweise."),
  pictureTask("MID", LONG, "scene.a2.cooking-together",
    "Sehen Sie sich das Bild an. Beschreiben Sie, was Sie sehen. Sprechen Sie dann über Ihr eigenes Kochen.\n\n" +
      "- Was machen die beiden Personen?\n" +
      "- Kochen Sie gern allein oder mit anderen? Warum?\n" +
      "- Was würden Sie heute Abend gern kochen?",
    [
      "beschreibt, was zu sehen ist: ein Mann und eine Frau kochen gemeinsam in der Küche",
      "nennt Einzelheiten (Küche, Zutaten, Zusammenarbeit)",
      "sagt, ob und mit wem man selbst gern kocht, mit Begründung (weil ..., denn ...)",
      "formuliert einen Wunsch mit \"würde\" oder \"möchte\" (heute Abend gern kochen)",
    ],
    [
      "beschreiben, was die Personen machen",
      "sagen, ob Sie gern allein oder mit anderen kochen, und warum",
      "sagen, was Sie heute Abend gern kochen würden",
    ],
    "Bild und eigene Vorlieben verbinden. Zielstrukturen sind Begründungen mit weil und Wünsche mit \"würde ... gern\" oder \"möchte\"."),
  pictureTask("MID", LONG, "scene.a2.doctor-waiting",
    "Sehen Sie sich das Bild an. Beschreiben Sie, was Sie sehen. Sprechen Sie dann über das Warten und über Arzttermine in Ihrer Stadt oder Region.\n\n" +
      "- Wo sind die Personen? Was machen sie?\n" +
      "- Was machen Sie, wenn Sie lange warten müssen?\n" +
      "- Wie bekommt man in Ihrer Stadt oder Region einen Termin bei der Ärztin oder beim Arzt? Erklären Sie.",
    [
      "beschreibt, was zu sehen ist: zwei Personen warten in einer Arztpraxis",
      "sagt, was man selbst beim Warten macht (zum Beispiel lesen, Handy, Musik hören)",
      "erklärt, wie man einen Arzttermin bekommt (anrufen, online, persönlich, Wartezeit), im Präsens oder Perfekt",
      "mindestens ein Detail zum Ablauf (Termin vereinbaren, Versichertenkarte, Wartezimmer)",
    ],
    [
      "beschreiben, wo die Personen sind und was sie machen",
      "sagen, was Sie beim Warten machen",
      "sagen, wie man einen Arzttermin bekommt",
    ],
    "Bildbeschreibung plus Erklärung eines Alltagsablaufs. Es wird nicht nach der eigenen Gesundheit gefragt. Wortschatz rund um Praxis und Termin (Termin, Praxis, Wartezimmer) wird erwartet."),
  pictureTask("HARD", LONG, "scene.a2.moving-house",
    "Sehen Sie sich das Bild an. Beschreiben Sie, was Sie sehen. Sprechen Sie dann über einen Umzug.\n\n" +
      "- Was machen die beiden Personen?\n" +
      "- Sind Sie schon einmal umgezogen? Erzählen Sie, was Sie gemacht haben. Wenn nicht: Erzählen Sie vom Umzug einer Freundin, eines Freundes oder aus Ihrer Familie.\n" +
      "- Was ist bei einem Umzug besonders anstrengend? Und was ist schön?",
    [
      "beschreibt, was zu sehen ist: ein Paar packt Umzugskartons aus",
      "erzählt im Perfekt von einem eigenen Umzug (oder sagt, dass man noch nie umgezogen ist, und erzählt dann vom Umzug einer anderen Person)",
      "nennt etwas Anstrengendes und etwas Schönes und begründet es",
      "verbindet Sätze (und, aber, weil, danach, zuerst)",
    ],
    [
      "beschreiben, was die Personen machen",
      "von einem Umzug erzählen (Ihrem oder dem einer anderen Person)",
      "sagen, was anstrengend und was schön ist",
    ],
    "Anspruchsvoller, weil drei Teile verbunden werden müssen: beschreiben, erzählen, bewerten. Wer noch nie umgezogen ist, darf von einer anderen Person erzählen."),
  pictureTask("HARD", LONG, "scene.a2.train-platform",
    "Sehen Sie sich das Bild an. Beschreiben Sie, was Sie sehen. Sagen Sie dann, was Sie in dieser Situation tun würden.\n\n" +
      "- Wo sind die Menschen? Worauf warten sie?\n" +
      "- Der Zug hat eine Stunde Verspätung. Was würden Sie tun?\n" +
      "- Wohin fahren Sie gern mit dem Zug?",
    [
      "beschreibt, was zu sehen ist: Menschen warten am Bahnsteig auf den Zug",
      "sagt, was man bei einer Verspätung tun würde (zum Beispiel anrufen, ein Café suchen, den Fahrplan prüfen)",
      "verwendet Konjunktiv II oder Vorschläge (Ich würde ..., Ich könnte ...)",
      "nennt ein Reiseziel und einen Grund",
    ],
    [
      "beschreiben, wo die Menschen sind und worauf sie warten",
      "sagen, was Sie bei einer Verspätung tun würden",
      "sagen, wohin Sie gern mit dem Zug fahren",
    ],
    "Bild, hypothetische Situation (würde-Form) und persönliche Vorliebe. Die würde-Form ist das Hauptziel dieser Aufgabe."),
];

// ================================================================ EXPORT

const A2_BASE: LevelParts = {
  grammar: { stimuli: [], items: [...grammarItems, grammarCTest, grammarCTest2, grammarCTest3, ...grammarTexts] },
  reading: { stimuli: readingStimuli, items: readingItems },
  listening: { stimuli: listeningStimuli, items: listeningItems },
  writing: { stimuli: [], items: writingItems },
  speaking: { stimuli: [], items: speakingItems },
};

/** The base units above plus the round 3 additions (a2-more.ts). */
export const A2_PARTS: LevelParts = withParts(A2_BASE, A2_MORE);
