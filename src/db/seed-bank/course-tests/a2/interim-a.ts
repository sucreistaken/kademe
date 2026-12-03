import type { SeedCourseForm } from "../types";
import { INTRO_EXPLANATION, INTRO_POINTS, INTRO_PROMPT, INTRO_TIME, LIFE_TIME, WRITING_WORDS, a, choice3, cloze3, interimSyllabus, stimuliOf, writingPrompt } from "./kit";

/**
 * Zwischentest A2.1, form A (spec 2026-10-28). Netzwerk neu A2, Kapitel 1-6. Grammar blueprint shared with form B
 * (same phenomena, same order): the cloze tests Perfekt mit sein, Dativ, Präteritum der Modalverben, Komparativ,
 * reflexive Verben and Adjektivendungen; the nine sentences Partizip II, weil, werden, Superlativ, dass, wenn,
 * höfliche Bitten mit könnte, mit + Dativ and Adjektive nach ein.
 */
const s = stimuliOf("ct-a2i-a");

// ================================================================ READING

const baeckerin = s.text(
  "baeckerin",
  "Von der Schulbank in die Backstube",
  "Schule und Beruf",
  `
Nilay Kaya arbeitet als Bäckerin in einer kleinen Bäckerei in Kassel. Sie steht jeden Morgen um vier Uhr auf, denn die ersten Kunden kommen schon um sechs.

In der Schule war Nilay nicht besonders gut. Mathe und Englisch mochte sie nicht, aber Kunst und Sport waren ihre Lieblingsfächer. Nach dem Abschluss wollte sie zuerst Erzieherin werden. Dann hat sie in den Ferien ein Praktikum in einer Bäckerei gemacht. „Das hat mir sofort gefallen“, erzählt sie, „weil man mit den Händen arbeitet und am Ende des Tages sieht, was man geschafft hat.“

Die Ausbildung hat drei Jahre gedauert. Im ersten Jahr musste Nilay viel lernen, zum Beispiel die Namen der Brotsorten und die Preise. Ihre Chefin, Frau Brandt, hat ihr oft geholfen. Heute ist Nilay froh, dass sie sich damals so entschieden hat. Nur das frühe Aufstehen findet sie noch immer schwer. Am Wochenende schläft sie deshalb lange und trifft danach ihre Freunde.
`,
);

const viertel = s.text(
  "viertel",
  "Aushang, Forum, Anzeige und Blog",
  "Nachbarschaft und Alltag",
  `
Text A - Aushang im Hausflur
Hoffest am Samstag, 15. Juni! Wir feiern ab 15 Uhr im Hof. Jede Familie bringt etwas zu essen mit, zum Beispiel einen Salat oder einen Kuchen. Getränke gibt es vom Hausmeister. Wenn es regnet, feiern wir im Keller. Bitte tragen Sie sich bis Mittwoch in die Liste an der Haustür ein. Familie Okafor, Hausnummer 14

Text B - Beitrag im Forum
Hallo zusammen, mein Handy ist drei Jahre alt und leider sehr langsam. Ich möchte ein neues kaufen, aber es soll nicht mehr als 300 Euro kosten. Wichtig ist mir eine gute Kamera, weil ich viele Fotos mache. Habt ihr einen Tipp für mich? Danke und viele Grüße, Tarik

Text C - Stellenanzeige
Café Sonne sucht eine Aushilfe! Sie bedienen unsere Gäste und arbeiten von Montag bis Freitag am Nachmittag. Sie sind freundlich und sprechen gut Deutsch? Erfahrung ist nicht nötig. Wir bezahlen 13 Euro pro Stunde. Rufen Sie uns an: 0123 / 456 789. Café Sonne, Bahnhofstraße 8

Text D - Blogeintrag
Heute war ich zum ersten Mal im Bürgeramt. Ich musste meine neue Adresse anmelden. Ohne Termin geht das nicht, das wusste ich nicht! Aber die Frau am Schalter war sehr nett und hat mir geholfen. Jetzt habe ich einen Termin für Donnerstag um 9 Uhr. Hoffentlich geht dann alles schnell. Mehr dazu im nächsten Beitrag! Eure Mei
`,
);

const rBaeckerin = a.forText(baeckerin);

const reading = [
  rBaeckerin.tfng(
    "detail",
    "MID",
    [
      ["Nilay mochte Sport in der Schule sehr gern.", "R"],
      ["Nach dem Abschluss wollte Nilay sofort Bäckerin werden.", "F"],
      ["Das frühe Aufstehen ist für Nilay auch heute noch schwer.", "R"],
    ],
    "1 R: Kunst und Sport waren ihre Lieblingsfächer. 2 F: Sie wollte zuerst Erzieherin werden, das Praktikum in der Bäckerei kam danach. 3 R: Nur das frühe Aufstehen findet sie noch immer schwer.",
  ),
  choice3(
    viertel,
    "detail",
    "MID",
    "In welchem Text steht, wie viel Geld man für eine Stunde Arbeit bekommt?",
    "Text C",
    ["Text A", "Text B"],
    2,
    "Text C nennt 13 Euro pro Stunde. In Text B steht auch ein Geldbetrag (300 Euro), aber das ist der Preis für ein Handy. Text A nennt kein Geld.",
  ),
  choice3(
    viertel,
    "detail",
    "MID",
    "Wo soll man etwas zu essen mitbringen?",
    "Text A",
    ["Text C", "Text D"],
    0,
    "Text A: Jede Familie bringt etwas zu essen mit. Text C ist ein Café, das Gäste bedient, und Text D erzählt von einem Amt. Von Essen zum Mitbringen steht dort nichts.",
  ),
  choice3(
    viertel,
    "detail",
    "MID",
    "Wer war heute auf einem Amt?",
    "Text D",
    ["Text B", "Text A"],
    1,
    "Text D: Die Schreiberin war im Bürgeramt (ein Amt) und hat dort einen Termin für Donnerstag bekommen. Text A und Text B sprechen nicht von einem Amt.",
  ),
];

// ================================================================ GRAMMAR

const cloze = cloze3("MID", {
  title: "Eine Nachricht aus Wien",
  first: "Liebe Jana, ich wohne jetzt seit zwei Wochen in Wien.",
  body:
    "Ich [[bin|habe|hatte#perfekt.hilfsverb]] an einem Samstag mit dem Zug angekommen und wohne im Moment bei [[meiner|meine|meinem#dativ]] Tante. " +
    "In der ersten Woche [[musste|muss|müsste#praeteritum]] ich viele Formulare ausfüllen, aber jetzt ist alles fertig. " +
    "Wien ist viel [[größer|groß|am größten#adjektiv.komparativ]] als Graz, aber ich finde die Stadt sehr schön. " +
    "Am Wochenende treffen meine Tante und ich [[uns|euch|sich#reflexiv]] mit ein paar Freunden und gehen in die [[neue|neuen|neues#adjektivendung]] Bar am Fluss.",
  last: "Schreib mir bald, wie es dir in Graz geht!",
  note: "Perfekt mit „sein“ bei ankommen (g1), Possessivartikel im Dativ nach „bei“ (g2), Modalverb im Präteritum (g3), Komparativ mit „als“ (g4), Reflexivpronomen zu „meine Tante und ich“ (g5), Adjektivendung nach dem bestimmten Artikel (g6).",
});

const sentences = [
  a.grammarChoice(
    "perfekt.partizip",
    "EASY",
    "Am Samstag haben wir die ganze Wohnung ____.",
    "aufgeräumt",
    ["geaufräumt", "aufräumt", "aufräumen"],
    2,
    "Perfekt: Partizip II eines trennbaren Verbs (aufräumen: aufgeräumt)",
  ),
  a.grammarChoice(
    "nebensatz",
    "MID",
    "Ich bin heute sehr müde, weil ich gestern lange ____.",
    "gearbeitet habe",
    ["habe gearbeitet", "gearbeitet", "arbeite"],
    0,
    "Nebensatz mit „weil“: Das konjugierte Verb steht am Ende, im Perfekt nach dem Partizip II",
  ),
  a.grammarChoice(
    "werden",
    "MID",
    "Mein Sohn möchte später Pilot ____.",
    "werden",
    ["wird", "geworden", "wurde"],
    3,
    "Das Verb „werden“ im Infinitiv nach einem Modalverb (Berufswunsch)",
  ),
  a.grammarChoice(
    "adjektiv.superlativ",
    "MID",
    "Von allen Kindern in der Klasse läuft Lena ____.",
    "am schnellsten",
    ["schnellsten", "schneller", "am schnell"],
    1,
    "Superlativ mit „am“ (am schnellsten)",
  ),
  a.grammarChoice(
    "nebensatz",
    "MID",
    "Mein Bruder glaubt, dass ____.",
    "das Internet für Kinder gefährlich ist",
    ["das Internet ist für Kinder gefährlich", "ist das Internet für Kinder gefährlich", "das Internet für Kinder ist gefährlich"],
    1,
    "Nebensatz mit „dass“: Das konjugierte Verb steht am Ende",
  ),
  a.grammarChoice(
    "wortstellung.inversion",
    "MID",
    "Wenn ich müde bin, ____.",
    "gehe ich früh ins Bett",
    ["ich gehe früh ins Bett", "früh gehe ich ins Bett", "ich früh ins Bett gehe"],
    0,
    "Hauptsatz nach einem vorangestellten „wenn“-Satz: Das Verb steht an erster Stelle des Hauptsatzes",
  ),
  a.grammarChoice(
    "konjunktiv2.modal",
    "MID",
    "____ du mir bitte helfen?",
    "Könntest",
    ["Könnte", "Könnten", "Könntet"],
    2,
    "Höfliche Bitte mit Konjunktiv II: „könntest“ gehört zu „du“",
  ),
  a.grammarChoice(
    "praeposition",
    "MID",
    "Mein Vater fährt jeden Tag mit ____ Fahrrad zur Arbeit.",
    "seinem",
    ["sein", "seinen", "seiner"],
    3,
    "Die Präposition „mit“ verlangt den Dativ (mit seinem Fahrrad)",
  ),
  a.grammarChoice(
    "adjektivendung",
    "MID",
    "Wir suchen ein ____ Zimmer in der Stadtmitte.",
    "günstiges",
    ["günstige", "günstigen", "günstiger"],
    0,
    "Adjektivendung nach dem unbestimmten Artikel (ein günstiges Zimmer, Neutrum, Akkusativ)",
  ),
];

// ================================================================ LISTENING

const buergeramt = s.clip("buergeramt-v2", "Nachricht vom Bürgeramt", "Behörde und Termin", [{ label: "Frau Weber", voice: "A" }], [
  "Frau Weber: Guten Tag, Frau Yilmaz, hier ist das Bürgeramt Nord, Weber am Apparat. Sie haben einen Termin für Ihren neuen Pass, am Dienstag um zehn Uhr. Leider ist meine Kollegin krank, deshalb müssen wir den Termin verschieben. Ich kann Ihnen Mittwoch um halb zwölf anbieten. Ach nein, Moment, da ist schon jemand eingetragen. Aber um zwölf Uhr ist am Mittwoch noch frei. Wenn auch das nicht geht, rufen Sie mich bitte bis Montag an. Bitte bringen Sie ein Foto mit, aber nicht Ihr altes Foto, sondern ein neues. Das Bürgeramt ist am Mittwoch übrigens bis achtzehn Uhr geöffnet, an den anderen Tagen nur bis sechzehn Uhr. Vielen Dank und auf Wiederhören!",
]);

const kino = s.clip("kino-v2", "Durchsage im Kino", "Kino und Film", [{ label: "Durchsage", voice: "B" }], [
  "Durchsage: Guten Abend, liebe Gäste, und herzlich willkommen im Kino Rex! Zuerst eine Änderung im Programm: Der Krimi um zweiundzwanzig Uhr läuft heute leider nicht, weil der Film nicht rechtzeitig angekommen ist. Wir zeigen ihn dafür morgen. Auf unserer Webseite steht noch einundzwanzig Uhr dreißig, das stimmt aber nicht mehr: Der Krimi beginnt morgen schon um zwanzig Uhr, die Komödie läuft morgen dafür später. Am Donnerstag gibt es keine Vorstellung, da ist der Saal für eine Firma reserviert. Wer schon eine Karte gekauft hat, kann sie morgen benutzen oder das Geld an der Kasse zurückbekommen. Heute beginnt die Komödie „Das Geburtstagsgeschenk“ wie geplant um zwanzig Uhr in Saal drei. Am Samstag und am Sonntag gibt es Popcorn und Getränke zum halben Preis. Wir wünschen Ihnen einen schönen Abend!",
]);

const bahnhof = s.clip("bahnhof-v2", "Ansage am Bahnhof", "Reisen mit der Bahn", [{ label: "Ansage", voice: "D" }], [
  "Ansage: Achtung an Gleis fünf! Der Regionalexpress nach Würzburg fährt heute nicht von Gleis fünf, sondern von Gleis zwei. Bitte nehmen Sie die Treppe oder den Aufzug zum anderen Gleis. Auf Gleis sieben steht heute ein Sonderzug, der nicht mitfährt. Ich wiederhole: Würzburg, Gleis zwei. Der Zug hat etwa zehn Minuten Verspätung, weil ein Zug vor ihm technische Probleme hatte. Reisende nach Fulda nehmen bitte nicht diesen Zug, sondern den Zug auf Gleis neun. Er fährt pünktlich ab. Wir bitten um Entschuldigung und wünschen Ihnen eine gute Reise.",
]);

const geburtstag = s.clip(
  "geburtstag-v2",
  "Ein Geburtstag im Restaurant",
  "Feiern und Essen gehen",
  [
    { label: "Selin", voice: "A" },
    { label: "Jonas", voice: "B" },
  ],
  [
    "Selin: Hallo Jonas, hier ist Selin. Hast du kurz Zeit?",
    "Jonas: Hallo Selin! Ja, klar. Ich sitze gerade im Bus.",
    "Selin: Du hast ja bald Geburtstag. Wie feierst du denn?",
    "Jonas: Am Samstag, mit sechs Freunden. Zu Hause ist die Wohnung zu klein, also gehen wir essen. Ich habe schon einen Tisch im „Da Luigi“ reserviert, für sieben Uhr.",
    "Selin: Hm, ich war letzte Woche dort. Das Essen war gut, aber es war sehr laut, und ich habe fast zwanzig Euro für eine Pizza bezahlt!",
    "Jonas: Echt? Dann rufe ich lieber im „Café Mondo“ an. Ach nein, das hat am Samstagabend gar nicht offen. Wir bleiben beim „Da Luigi“.",
    "Selin: Okay. Und ihr seid sechs? Dein Cousin und seine Frau kommen doch auch, oder?",
    "Jonas: Nein, die sind im Urlaub. Es bleibt bei sechs.",
    "Selin: Ach so. Und sieben Uhr, bleibt das auch so?",
    "Jonas: Nein, ich habe den Tisch auf halb acht verschoben. Mein Bruder arbeitet bis sieben. Kommst du denn auch?",
    "Selin: Ja, gern! Soll ich einen Kuchen mitbringen?",
    "Jonas: Lieber nicht, das Restaurant macht einen Nachtisch. Bring einfach gute Laune mit!",
    "Selin: Gut, dann bis Samstag!",
  ],
);

const lGeburtstag = a.forClip(geburtstag);

const listening = [
  choice3(
    buergeramt,
    "detail",
    "MID",
    "Wann soll Frau Yilmaz zum Bürgeramt kommen?",
    "Am Mittwoch um zwölf Uhr.",
    ["Am Dienstag um zehn Uhr.", "Am Mittwoch um halb zwölf."],
    2,
    "Der Termin am Dienstag um zehn Uhr fällt aus (die Kollegin ist krank). Mittwoch um halb zwölf wird zuerst genannt, geht aber nicht, weil schon jemand eingetragen ist. Frei ist Mittwoch um zwölf Uhr.",
  ),
  choice3(
    kino,
    "detail",
    "MID",
    "Wann läuft der Krimi stattdessen?",
    "Morgen um 20.00 Uhr.",
    ["Morgen um 21.30 Uhr.", "Am Donnerstag um 22.00 Uhr."],
    0,
    "Heute um 22 Uhr war der alte Termin, er fällt aus. Morgen um 21.30 Uhr steht noch auf der Webseite, das stimmt aber nicht mehr. Am Donnerstag gibt es keine Vorstellung. Der Krimi läuft morgen schon um zwanzig Uhr.",
  ),
  choice3(
    bahnhof,
    "detail",
    "MID",
    "Wo steigen die Reisenden nach Würzburg ein?",
    "Auf Gleis zwei.",
    ["Auf Gleis neun.", "Auf Gleis fünf."],
    0,
    "Gleis fünf ist das Gleis der Ansage, der Zug fährt aber von Gleis zwei. Gleis neun gilt für die Reisenden nach Fulda. Der Sonderzug auf Gleis sieben fährt nicht mit.",
  ),
  lGeburtstag.tfng(
    "detail",
    "MID",
    [
      ["Jonas will zuerst ein anderes Lokal anrufen, aber die Feier bleibt im „Da Luigi“.", "R"],
      ["Jonas' Cousin und seine Frau feiern auch mit.", "F"],
      ["Die Feier beginnt später als geplant, und Selin muss nichts mitbringen.", "R"],
    ],
    "1 R: Nach Selins Kritik will Jonas im „Café Mondo“ anrufen, aber das hat am Samstagabend zu, also bleibt es beim „Da Luigi“. 2 F: Selin glaubt, dass der Cousin und seine Frau kommen, aber sie sind im Urlaub; es bleibt bei sechs. 3 R: Der Tisch ist jetzt um halb acht statt um sieben (der Bruder arbeitet bis sieben), und den Kuchen soll Selin nicht mitbringen, das Restaurant macht einen Nachtisch.",
  ),
];

// ================================================================ WRITING

const writing = a.writing(
  "email",
  "MID",
  WRITING_WORDS,
  writingPrompt(
    "Sie haben eine neue Wohnung und möchten am Samstag mit Freunden feiern. Schreiben Sie Ihrer Freundin Lara eine E-Mail.",
    ["Laden Sie Lara zur Party ein.", "Sagen Sie, wann und wo die Party ist.", "Fragen Sie Lara, was sie mitbringen kann."],
    false,
  ),
  [
    "Lara zur Party einladen (die Einladung ist klar erkennbar)",
    "Zeit UND Ort der Party nennen (Samstag mit Uhrzeit, Adresse oder Wohnung)",
    "Lara fragen, was sie mitbringen kann (Frage oder Bitte zu Essen, Getränken o. Ä.)",
  ],
  ["zur Party einladen", "Wann und wo?", "Was kann Lara mitbringen?"],
  "informell (du)",
  "Einladung per E-Mail an eine Freundin (Kapitel 4: Feste, Einladen). Alle drei Punkte müssen erkennbar sein; Anrede und Gruß gehören dazu. Erwartet werden einfache Sätze mit „weil“ oder „wenn“ und ein Fragesatz.",
);

// ================================================================ SPEAKING

const speaking = [
  a.speaking("introduction", "EASY", INTRO_TIME, INTRO_PROMPT, INTRO_POINTS, [], INTRO_EXPLANATION),
  a.speaking(
    "monologue",
    "MID",
    LIFE_TIME,
    "Erzählen Sie bitte von Ihrer ersten Arbeit oder von Ihrem ersten Kurs.\n\n- Was haben Sie dort gemacht?\n- Wo war das, und wie lange?\n- Wie waren die Menschen dort?\n- Was war gut, was war schwierig?",
    [
      "Sagen, was man dort gemacht hat (Aufgaben bei der Arbeit oder im Kurs)",
      "Ort und Dauer nennen",
      "Die Menschen dort beschreiben (Kollegen, Lehrerinnen und Lehrer, andere Teilnehmende)",
      "Etwas Gutes und etwas Schwieriges nennen",
    ],
    [],
    "Über das eigene Leben sprechen (Kapitel 2 und 6: Erfahrungen in Schule, Ausbildung und Arbeit). Erwartet werden Vergangenheitsformen (Präteritum von sein und haben, Modalverben, Perfekt) und Begründungen mit „weil“; die Karte setzt keine bestimmte Schulbildung voraus.",
  ),
];

export const A2_INTERIM_A: SeedCourseForm = {
  key: "A2.1",
  form: "A",
  syllabus: interimSyllabus(),
  sections: [
    { section: "READING", stimuli: [baeckerin, viertel], items: reading },
    { section: "GRAMMAR", stimuli: [], items: [cloze, ...sentences] },
    { section: "LISTENING", stimuli: [buergeramt, kino, bahnhof, geburtstag], items: listening },
    { section: "WRITING", stimuli: [], items: [writing] },
    { section: "SPEAKING", stimuli: [], items: speaking },
  ],
};
