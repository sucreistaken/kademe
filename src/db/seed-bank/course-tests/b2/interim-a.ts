import type { SeedCourseForm } from "../types";
import {
  announcementQuestion,
  clip,
  cloze3,
  introductionTask,
  presentationTask,
  readingText,
  REGISTER,
  sentence,
  tfng,
  whichText,
  writingTask,
} from "./builders";
import { INTERIM_SYLLABUS } from "./syllabus";

/**
 * Zwischentest B2.1, Form A (spec 2026-10-28). Tests the first half of the B2 list: Konnektoren und
 * Nebensätze, Passiv mit Modalverben und Passiversatz, Konjunktiv II der Vergangenheit, Relativsätze mit
 * wo(r)-Anschluss, Partizipialattribute, Nominalisierung und Genitivpräpositionen. Form B has the same
 * structure (interim-b.ts), no shared text or sentence.
 */

// ================================================================ READING (6)

const R1 = "course-b2-1-a-r1";
const R2 = "course-b2-1-a-r2";

const reading1 = readingText(
  R1,
  "Zeitungsartikel: Später zur Schule?",
  "Bildung und Gesundheit: Schulbeginn",
  `
Um Viertel vor acht sitzen in den meisten deutschen Schulen die ersten Klassen schon im Unterricht. Für viele Jugendliche heißt das: Der Wecker klingelt um halb sechs. Schlafforscher kritisieren diesen frühen Beginn seit Jahren. Sie erklären, dass sich die innere Uhr in der Pubertät nach hinten verschiebt. Jugendliche werden abends später müde und kommen morgens nur schwer in Gang. Wer trotzdem früh aufstehen muss, schläft deshalb oft zu wenig.

Eine Realschule in Niedersachsen hat vor zwei Jahren einen Versuch gestartet: Der Unterricht beginnt dort seitdem für alle Klassen erst um 8.30 Uhr. Die Schulleiterin Hatice Kaya zieht eine positive Bilanz. „Die Schülerinnen und Schüler wirken morgens ausgeschlafener, und die Zahl der Fehlstunden ist deutlich zurückgegangen“, sagt sie. Auch die Lehrkräfte hätten bemerkt, dass in der ersten Stunde konzentrierter gearbeitet werde. Damit der Schultag nicht zu lang wird, wurden die Pausen etwas verkürzt, und einige Arbeitsgemeinschaften finden jetzt in der Mittagspause statt.

Allerdings gibt es auch Schwierigkeiten. Viele Eltern müssen selbst früh zur Arbeit und können ihre Kinder morgens nicht mehr ein Stück begleiten. Außerdem richten sich die Busse in der Region noch nach dem alten Fahrplan, sodass manche Jugendliche eine halbe Stunde an der Haltestelle warten müssen. Der Landkreis hat angekündigt, den Fahrplan zu überprüfen; eine Entscheidung steht aber noch aus.

Bildungsforscher mahnen trotz der guten Erfahrungen zur Vorsicht. Ein späterer Beginn allein löse nicht alle Probleme, sagt der Pädagoge Marek Nowak von der Universität Hannover. Entscheidend sei, ob die Jugendlichen abends tatsächlich früher ins Bett gingen, statt länger am Handy zu sitzen. Er empfiehlt den Schulen, den neuen Rhythmus gemeinsam mit Eltern und Schülern zu erproben und die Ergebnisse regelmäßig zu prüfen. Die Realschule will nach dem dritten Schuljahr entscheiden, ob die neue Zeit dauerhaft gilt.
`,
);

const reading2 = readingText(
  R2,
  "Vier Texte zum Thema Wohnen",
  "Wohnen: Hausmitteilung, Wohnform, Anzeige, Landleben",
  `
Text A: Aushang im Treppenhaus
Liebe Bewohnerinnen und Bewohner, vom 14. bis 18. Oktober wird die Fassade unseres Hauses erneuert. In dieser Zeit können die Balkone nicht benutzt werden. Bitte räumen Sie bis zum 13. Oktober alle Gegenstände von Ihrem Balkon, damit die Handwerker ungehindert arbeiten können. Die Haustür bleibt tagsüber unverschlossen, deshalb sollten Wertgegenstände nicht im Treppenhaus stehen. Wir bitten um Verständnis für den Lärm. Ihre Hausverwaltung

Text B: Beitrag in einem Wohnforum
Vor einem Monat bin ich in eine Wohngemeinschaft gezogen, und ich bereue es nicht. Meine Miete ist jetzt fast halb so hoch wie vorher, und abends ist immer jemand da, mit dem man kochen oder reden kann. Streit gibt es manchmal wegen des Putzplans, aber das lässt sich klären. Nur wer sehr empfindlich auf Lärm reagiert, sollte sich den Schritt gut überlegen. Jana

Text C: Wohnungsanzeige
Helle Zwei-Zimmer-Altbauwohnung, 58 Quadratmeter, in ruhiger Seitenstraße, zweiter Stock, Parkettboden, Einbauküche, Balkon zum Hof. Kaltmiete 640 Euro, dazu 150 Euro Nebenkosten. Vor dem Einzug ist eine Kaution von drei Monatsmieten zu hinterlegen. Haustiere sind nur nach Absprache erlaubt. Besichtigungen finden nur nach telefonischer Vereinbarung statt, werktags ab 17 Uhr.

Text D: Blogeintrag
Als ich vor drei Jahren aufs Land gezogen bin, war ich sicher, dass ich es nach einem Jahr bereuen würde: kein Kino, kaum Busse, und der nächste Supermarkt ist acht Kilometer entfernt. Heute sehe ich das anders. Ich habe einen Garten, kenne meine Nachbarn und fahre trotz der langen Wege viel entspannter zur Arbeit als früher in der überfüllten Stadtbahn. Natürlich ist nicht alles perfekt, aber zurück in die Stadt möchte ich nicht mehr. Murat
`,
);

// ================================================================ GRAMMAR (15)

const cloze = cloze3("MID", {
  title: "Das Café ohne Einwegbecher",
  first: "In Münster hat im vergangenen Jahr ein Café eröffnet, das ganz auf Einwegbecher verzichtet.",
  body:
    "Wer einen Kaffee zum Mitnehmen möchte, zahlt einen Euro Pfand für den Becher. " +
    "Viele Gäste kommen regelmäßig, [[obwohl|weil|damit#konnektor.konzessiv]] der Kaffee hier etwas teurer ist als anderswo. " +
    "Die Becher dürfen nach dem Gebrauch nicht einfach weggeworfen [[werden|worden|wurden#passiv.modal]], sondern werden zurückgebracht und gespült. " +
    "Die Besitzerin Sibel Arslan sagt, ohne ihre vielen Stammgäste [[hätte|wäre|würde#konjunktiv2.vergangenheit]] sie die ersten Monate nicht überstanden. " +
    "Besonders beliebt ist der frisch [[gebackene|backende|gebackenen#partizipattribut]] Kuchen von einem Bäcker aus der Nachbarschaft, [[mit dem|mit der|dessen#relativsatz.praeposition]] das Café eng zusammenarbeitet. " +
    "[[Aufgrund|Trotz|Anstelle#genitiv.praeposition]] des großen Erfolgs plant die Besitzerin bereits eine zweite Filiale.",
  last: "Ob das Konzept auch in anderen Städten funktioniert, wird sich bald zeigen.",
  note:
    "Lücke 1: konzessiver Nebensatz mit „obwohl“. Lücke 2: Passiv mit Modalverb (dürfen + Partizip II + werden). " +
    "Lücke 3: Konjunktiv II der Vergangenheit (hätte + Partizip II, „überstehen“ bildet das Perfekt mit „haben“). " +
    "Lücke 4: Partizip II als Attribut (Nominativ, bestimmter Artikel: -e). Lücke 5: Relativsatz mit Präposition („zusammenarbeiten mit“ + Dativ, maskulin). " +
    "Lücke 6: Genitivpräposition „aufgrund“.",
});

const grammar = [
  cloze,
  sentence("konjunktiv2.vergangenheit", "MID",
    "Wenn der Bus gestern nicht ausgefallen ____, wäre ich pünktlich zur Besprechung gekommen.",
    ["war", "hätte", "wäre", "würde"], 2,
    "Konjunktiv II der Vergangenheit: „wäre“ + Partizip II („ausfallen“ bildet das Perfekt mit „sein“)"),
  sentence("konnektor", "MID",
    "Wir haben den Antrag rechtzeitig abgegeben. ____ wurde er abgelehnt.",
    ["Trotzdem", "Deshalb", "Außerdem", "Sonst"], 0,
    "Adverbkonnektor mit konzessiver Bedeutung („trotzdem“) und Inversion"),
  sentence("passiv.modal", "MID",
    "Der Fehler in der Abrechnung hat leider nicht mehr ____ werden können.",
    ["korrigieren", "zu korrigieren", "korrigierend", "korrigiert"], 3,
    "Passiv Perfekt mit Modalverb (hat ... korrigiert werden können)"),
  sentence("relativsatz.praeposition", "MID",
    "Im Anhang steht alles, ____ es in dem Vertrag geht.",
    ["wofür", "worum", "woran", "worauf"], 1,
    "Relativsatz mit wo(r)-Anschluss nach „alles“ („es geht um“ führt zu „worum“)"),
  sentence("partizipattribut", "HARD",
    "Die von der Kundin gestern ____ Unterlagen liegen auf Ihrem Schreibtisch.",
    ["eingereichten", "einreichenden", "einzureichenden", "eingereicht"], 0,
    "Erweitertes Partizipialattribut mit Partizip II (abgeschlossene Handlung, Passivbedeutung)"),
  sentence("konnektor", "MID",
    "Er tut so, ____ er alles verstanden hätte.",
    ["falls", "obwohl", "als ob", "damit"], 2,
    "Konnektor „als ob“ mit Konjunktiv II (irrealer Vergleich)"),
  sentence("passiversatz", "MID",
    "Die ausgefüllten Formulare sind ab sofort im Sekretariat ____.",
    ["abgeben", "abgegeben", "zu abgeben", "abzugeben"], 3,
    "Passiversatz: sein + zu + Infinitiv (trennbares Verb: „abzugeben“)"),
  sentence("konjunktiv2.modal", "MID",
    "Ich hätte dir die Wahrheit früher sagen ____.",
    ["gesollt", "sollen", "sollte", "sollend"], 1,
    "Konjunktiv II der Vergangenheit mit Modalverb (Ersatzinfinitiv: hätte ... sagen sollen)"),
  sentence("nominalisierung", "MID",
    "Die ____ der Anträge (bearbeiten) dauert in der Regel etwa zwei Wochen.",
    ["Bearbeiter", "Bearbeitete", "Bearbeitung", "Bearbeiten"], 2,
    "Nominalisierung: Verb „bearbeiten“ wird zum Nomen „die Bearbeitung“"),
];

// ================================================================ LISTENING (6)

const L1 = "course-b2-1-a-l1-v2";
const L2 = "course-b2-1-a-l2-v2";
const L3 = "course-b2-1-a-l3-v2";
const L4 = "course-b2-1-a-l4-v2";

const listening1 = clip(
  L1,
  "Ansage auf dem Anrufbeantworter einer Praxis",
  "Gesundheit: Praxis und Termine",
  [{ label: "Ansage", voice: "A" }],
  [
    "Ansage: Praxis Doktor Lindner, guten Tag. Sie rufen außerhalb unserer Sprechzeiten an. Vom ersten bis zum fünfzehnten November ist die Praxis nachmittags geschlossen, weil sich das ganze Team fortbildet. Vormittags sind wir wie gewohnt von acht bis zwölf Uhr für Sie da.",
    "Ansage: Zur Grippeimpfung: Sie war für den zwölften November geplant, wird aber auf den neunzehnten verschoben, weil der Impfstoff später geliefert wird. Wer schon für den zwölften eingetragen ist, muss nichts tun. Wir melden uns bei Ihnen und nennen Ihnen eine neue Uhrzeit.",
    "Ansage: Wer am neunzehnten keine Zeit hat, schreibt uns bitte eine E-Mail über unsere Internetseite. Rufen Sie dafür bitte nicht vormittags in der Praxis an, damit die Leitung für kranke Patienten frei bleibt. In dringenden Fällen wählen Sie die Nummer des ärztlichen Bereitschaftsdienstes: einhundertsechzehn einhundertsiebzehn.",
  ],
  2,
);

const listening2 = clip(
  L2,
  "Durchsage im Bahnhof",
  "Reise: Zugverkehr",
  [{ label: "Durchsage", voice: "B" }],
  [
    "Durchsage: Meine Damen und Herren, eine Information für die Reisenden nach Hamburg. Der Intercity um vierzehn Uhr zwölf hat heute etwa zehn Minuten Verspätung. In einer früheren Durchsage hieß es, er werde deshalb auf Gleis elf umgeleitet. Diese Meldung ist überholt: Der Zug fährt wie im Fahrplan vorgesehen von Gleis acht ab. Auf Gleis elf steht stattdessen der Regionalexpress nach Bremen.",
    "Durchsage: Reisende, die in Hamburg den Anschluss nach Kiel erreichen müssen, können auch den Sprinter um vierzehn Uhr zwanzig von Gleis sechzehn nehmen, ihre Fahrkarte gilt dort ohne Aufpreis. Der Aufzug zu den Bahnsteigen ist zurzeit außer Betrieb, bitte benutzen Sie die Rolltreppe am Ende der Halle. Wir bitten um Entschuldigung.",
  ],
  2,
);

const listening3 = clip(
  L3,
  "Hinweis der Stadtwerke im Radio",
  "Wohnen: Wasserversorgung",
  [{ label: "Sprecherin", voice: "D" }],
  [
    "Sprecherin: Und noch eine Meldung für alle Haushalte im Stadtteil Nordend. Wegen Bauarbeiten an einer Hauptleitung wird morgen zwischen neun und fünfzehn Uhr das Wasser abgestellt. Die Stadtwerke empfehlen, sich am Abend vorher einen Vorrat anzulegen, etwa zehn Liter pro Person. Wer aus gesundheitlichen Gründen auf Wasser angewiesen ist, meldet sich bitte unter null vier null drei, acht acht, sieben sieben. Dann wird eine Notversorgung organisiert.",
    "Sprecherin: Nach den Arbeiten kann das Wasser eine Zeit lang bräunlich aussehen. Eigentlich reicht es dann, den Hahn einige Minuten laufen zu lassen. Diesmal wird die Leitung aber zusätzlich gereinigt. Deshalb bitten die Stadtwerke, Trinkwasser bis Freitag abzukochen. Zum Duschen und Waschen können Sie das Wasser ganz normal nutzen.",
  ],
  2,
);

const listening4 = clip(
  L4,
  "Gespräch: Eine Pause von sozialen Netzwerken",
  "Medien: Digital Detox",
  [
    { label: "Leyla", voice: "D" },
    { label: "Jonas", voice: "C" },
  ],
  [
    "Leyla: Sag mal, Jonas, du bist seit Tagen kaum online. Hast du mein Foto gar nicht gesehen?",
    "Jonas: Doch, aber erst heute. Ich mache gerade einen Versuch: zwei Wochen lang keine sozialen Netzwerke, nur Mail und Telefon.",
    "Leyla: Zwei Wochen? Letzten Sonntag hast du noch von einer Woche gesprochen.",
    "Jonas: Ja, ursprünglich war eine Woche geplant. Aber die erste Woche lief so gut, dass ich verlängert habe.",
    "Leyla: Und warum das Ganze?",
    "Jonas: Mir ist aufgefallen, dass ich morgens als Erstes zum Handy greife, noch vor dem Zähneputzen. Und abends wird es oft Mitternacht, weil ich einfach weiterscrolle.",
    "Leyla: Kenn ich. Aber gleich alles zu löschen, ist das nicht ein bisschen extrem?",
    "Jonas: Gelöscht habe ich gar nichts. Die Apps sind nur vom Handy runter. Am Laptop könnte ich mich einloggen, aber das ist so umständlich, dass ich es lasse.",
    "Leyla: Und, bringt es was?",
    "Jonas: Beim Schlafen merke ich ehrlich gesagt keinen Unterschied. Aber ich lese wieder: Gestern habe ich zum ersten Mal seit Monaten ein Buch zu Ende gelesen. Allerdings verpasse ich auch einiges. Meine Kollegen verabreden das Mittagessen in der Gruppe, und gestern saß ich plötzlich allein in der Kantine.",
    "Leyla: Ich könnte nicht ganz verzichten, ich bekomme als Fotografin über meine Konten Aufträge. Ich würde mir eher feste Zeiten setzen, zum Beispiel eine Stunde am Tag.",
    "Jonas: Das habe ich auch überlegt. Aber bei mir werden aus einer Stunde drei.",
    "Leyla: Und die Gruppe mit den Kollegen? Die gehört doch eigentlich zur Arbeit.",
    "Jonas: Da hast du nicht ganz unrecht. Die Gruppe lese ich ab Montag wieder, aber nur am Laptop im Büro. Alles andere bleibt aus.",
    "Leyla: Na gut. Erzählst du mir danach, ob du durchgehalten hast?",
    "Jonas: Klar, und dann gehen wir zusammen essen. Ohne Handy auf dem Tisch.",
  ],
  1,
);

// ================================================================ WRITING (1)

const writing = writingTask(
  "formal",
  "MID",
  "Sie haben vor zehn Tagen bei dem Online-Händler „Technikwelt24“ einen Wasserkocher bestellt. Das Gerät ist beschädigt angekommen. Schreiben Sie eine E-Mail an den Kundenservice.\n\n" +
    "- Schildern Sie das Problem und erklären Sie, welche Folgen es für Sie hat.\n" +
    "- Berichten Sie, was Sie bisher unternommen haben, und erklären Sie, warum das nicht geholfen hat.\n" +
    "- Schlagen Sie eine Lösung vor und bitten Sie um eine Antwort bis zu einem bestimmten Termin.\n\n" +
    "Schreiben Sie ca. 120-150 Wörter. Vergessen Sie die formelle Anrede und die Grußformel nicht.",
  [
    "Problem schildern (Wasserkocher beschädigt angekommen, konkret beschrieben) UND Folgen für die Person nennen (z. B. Gerät unbrauchbar, Mehraufwand, fehlender Ersatz)",
    "Bisherige Schritte nennen (z. B. Anruf bei der Hotline, E-Mail, Rücksendeversuch) UND erklären, warum das nicht geholfen hat (z. B. niemand erreichbar, keine Antwort, kein Rücksendeschein)",
    "Lösung vorschlagen (Ersatzlieferung oder Erstattung) UND um eine Antwort bis zu einem genannten Termin bitten (konkrete Frist)",
  ],
  [
    "Problem und Folgen schildern",
    "bisherige Schritte und warum sie nicht halfen",
    "Lösung vorschlagen und Frist nennen",
  ],
  REGISTER.formal,
  "Formelle Beschwerde-E-Mail: drei Leitpunkte mit je zwei Teilaspekten, formelle Anrede und Grußformel, durchgehend Sie. Erwartet werden Konnektoren, Nebensätze und höfliche Formen (Konjunktiv II).",
);

// ================================================================ SPEAKING (2)

const speaking = [
  introductionTask(
    ["Name", "Wohnort (Stadt oder Region)", "Beruf, Studium oder Tätigkeit", "Freizeit und Interessen", "Sprachen und Deutsch lernen"],
    [
      "Name und Wohnort (Stadt oder Region) genannt",
      "Beruf, Studium oder Tätigkeit genannt und kurz beschrieben",
      "Freizeit oder Interessen mit mindestens einem Beispiel",
      "Sprachen genannt, Grund für das Deutschlernen",
    ],
  ),
  presentationTask(
    "Gesund leben im Alltag",
    [
      "Was gehört für Sie zu einem gesunden Alltag? Nennen Sie Beispiele.",
      "Welche Hindernisse gibt es im Berufs- oder Studienalltag?",
      "Wie können Arbeitgeber oder Schulen die Gesundheit unterstützen? Was wäre noch sinnvoll?",
      "Was würden Sie jemandem raten, der gesünder leben möchte? Begründen Sie Ihre Meinung.",
    ],
    [
      "Thema vorgestellt, eigene Beispiele für einen gesunden Alltag",
      "Hindernisse im Berufs- oder Studienalltag mit Beispiel",
      "Unterstützung durch Arbeitgeber oder Schulen, eigene Ideen",
      "Ratschlag mit Begründung und Schluss",
    ],
  ),
];

export const INTERIM_A: SeedCourseForm = {
  key: "B2.1",
  form: "A",
  syllabus: INTERIM_SYLLABUS,
  sections: [
    {
      section: "READING",
      stimuli: [reading1, reading2],
      items: [
        tfng("READING", R1, "detail", "MID",
          [
            ["Weil sich die innere Uhr in der Pubertät verschiebt, fällt vielen Jugendlichen das frühe Aufstehen schwer.", "R"],
            ["Seit der Umstellung schreiben die Schülerinnen und Schüler der Realschule bessere Noten.", "NG"],
            ["An der Realschule fehlen seit der Umstellung mehr Schülerinnen und Schüler im Unterricht als vorher.", "F"],
          ],
          "1: „die innere Uhr ... nach hinten verschiebt“, morgens nur schwer in Gang. 2: Von Noten ist im Text nicht die Rede (konzentrierteres Arbeiten ist keine Aussage über Noten). 3: „die Zahl der Fehlstunden ist deutlich zurückgegangen“."),
        whichText(R2, "detail", "MID",
          "Wo wird angekündigt, dass etwas vorübergehend nicht genutzt werden kann?",
          ["Text A", "Text C", "Text D"], 0,
          "Text A: Die Balkone können vom 14. bis 18. Oktober nicht benutzt werden. Text C nennt Bedingungen (Haustiere, Besichtigung), aber keine zeitlich begrenzte Sperrung."),
        whichText(R2, "inference", "MID",
          "Wer beurteilt seinen Wohnort heute anders als zu Beginn?",
          ["Text B", "Text C", "Text D"], 2,
          "Text D: „Heute sehe ich das anders“ nach der früheren Erwartung, es zu bereuen. Text B bereut den Umzug nicht, beschreibt aber keinen Meinungswechsel."),
        whichText(R2, "detail", "EASY",
          "Welcher Text nennt eine finanzielle Voraussetzung für den Einzug?",
          ["Text A", "Text C", "Text D"], 1,
          "Text C: Kaution von drei Monatsmieten vor dem Einzug. In Text B geht es nur um die niedrigere Miete, nicht um eine Voraussetzung."),
      ],
    },
    {
      section: "GRAMMAR",
      stimuli: [],
      items: grammar,
    },
    {
      section: "LISTENING",
      stimuli: [listening1, listening2, listening3, listening4],
      items: [
        announcementQuestion(L1, "detail", "MID",
          "Was sollen Patienten tun, die am neunzehnten November keine Zeit haben?",
          [
            "Vormittags in der Praxis anrufen.",
            "Der Praxis per E-Mail Bescheid geben.",
            "Warten, bis sich die Praxis bei ihnen meldet.",
          ], 1,
          "„Wer am neunzehnten keine Zeit hat, schreibt uns bitte eine E-Mail.“ Anrufen sollen sie ausdrücklich nicht, damit die Leitung frei bleibt; „Wir melden uns bei Ihnen“ gilt nur für alle, die schon für den zwölften eingetragen sind."),
        announcementQuestion(L2, "detail", "MID",
          "Von welchem Gleis fährt der Intercity nach Hamburg heute ab?",
          [
            "Von Gleis sechzehn.",
            "Von Gleis elf.",
            "Von Gleis acht.",
          ], 2,
          "Die frühere Meldung (Gleis elf) ist überholt, der Intercity fährt wie im Fahrplan von Gleis acht. Auf Gleis elf steht der Regionalexpress nach Bremen, Gleis sechzehn gilt für den Sprinter um vierzehn Uhr zwanzig."),
        announcementQuestion(L3, "detail", "MID",
          "Was sollen die Haushalte nach den Bauarbeiten mit dem Trinkwasser tun?",
          [
            "Den Hahn erst einige Minuten laufen lassen.",
            "Es bis Freitag vor dem Trinken abkochen.",
            "Bis Freitag weiter aus dem Vorrat trinken.",
          ], 1,
          "Laufenlassen reicht „eigentlich“, diesmal wird die Leitung aber gereinigt, deshalb soll man Trinkwasser bis Freitag abkochen. Der Vorrat ist für die Zeit der Bauarbeiten gedacht, nicht für die Tage danach."),
        tfng("LISTENING", L4, "inference", "MID",
          [
            ["Jonas hat seinen Versuch inzwischen länger angesetzt als ursprünglich geplant.", "R"],
            ["Seit dem Verzicht schläft Jonas besser.", "F"],
            ["Leyla überzeugt Jonas, die Gruppe der Kollegen ab Montag wieder auf dem Handy zu lesen.", "F"],
          ],
          "1: Geplant war eine Woche, jetzt sind es zwei („dass ich verlängert habe“). 2: „Beim Schlafen merke ich ehrlich gesagt keinen Unterschied.“ 3: Jonas gibt Leyla teilweise recht und liest die Gruppe wieder, aber „nur am Laptop im Büro“, nicht auf dem Handy."),
      ],
    },
    { section: "WRITING", stimuli: [], items: [writing] },
    { section: "SPEAKING", stimuli: [], items: speaking },
  ],
};
