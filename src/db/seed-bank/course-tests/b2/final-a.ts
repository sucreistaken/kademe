import type { SeedCourseForm } from "../types";
import {
  announcementQuestion,
  clip,
  cloze3,
  introductionTask,
  presentationTask,
  proposalTask,
  readingText,
  REGISTER,
  sentence,
  tfng,
  whichText,
  writingTask,
} from "./builders";
import { FINAL_SYLLABUS } from "./syllabus";

/**
 * Abschlusstest B2, Form A (spec 2026-10-28). Tests the whole B2 list, about half from each half: the cloze
 * has five gaps from the first half and five from the second, the sentences seven and eight. Form B has the
 * same structure (final-b.ts), no shared text or sentence, and the Zwischentest B2.1 shares no item with it.
 */

// ================================================================ READING (10)

const R1 = "course-b2-a-r1";
const R2 = "course-b2-a-r2";

const reading1 = readingText(
  R1,
  "Zeitungsartikel: Abschalten, bevor es zu viel wird",
  "Medien: Nachrichtenkonsum und Nachrichtenmüdigkeit",
  `
Wer morgens den Fernseher einschaltet oder aufs Handy schaut, bekommt oft zuerst schlechte Nachrichten: Kriege, Krisen, Katastrophen. Immer mehr Menschen reagieren darauf mit Rückzug. In einer internationalen Umfrage gab fast jeder Dritte an, Nachrichten manchmal oder sogar häufig zu meiden. Als Grund nannten viele Befragte, dass die Berichte sie belasteten und dass sie ohnehin nichts ändern könnten.

Die Kommunikationswissenschaftlerin Selma Yilmaz untersucht dieses Phänomen seit mehreren Jahren. Sie warnt davor, Nachrichtenmüdigkeit vorschnell als Desinteresse zu deuten. „Viele Menschen interessieren sich durchaus für das Weltgeschehen“, sagt sie. „Sie haben nur das Gefühl, dass die Menge an Informationen nicht mehr zu bewältigen ist.“ Besonders schwierig sei, dass Meldungen heute rund um die Uhr auf dem Smartphone eingingen, oft ohne Einordnung.

Medienhäuser reagieren auf diese Entwicklung unterschiedlich. Einige Redaktionen bieten inzwischen Zusammenfassungen am Morgen und am Abend an, damit sich niemand durch einen endlosen Strom von Eilmeldungen arbeiten muss. Andere setzen auf sogenannten lösungsorientierten Journalismus: Sie berichten nicht nur über ein Problem, sondern auch darüber, wie Menschen oder Städte es zu lösen versuchen. Erste Auswertungen zeigen, dass solche Beiträge von den Leserinnen und Lesern länger gelesen werden.

Kritiker bemängeln allerdings, dass dieser Ansatz die Realität verharmlosen könne. Journalismus solle nicht trösten, sondern informieren, heißt es. Yilmaz sieht das gelassener: Entscheidend sei die Qualität der Recherche, nicht die Stimmung des Textes. Sie rät, sich bewusst feste Zeiten für Nachrichten zu nehmen, statt ständig verfügbar zu sein, und Quellen zu bevorzugen, die Hintergründe erklären. Sie selbst lese morgens eine Zusammenfassung und habe die Eilmeldungen auf ihrem Handy ausgeschaltet. Wer so vorgehe, bleibe informiert, ohne sich überfordert zu fühlen.
`,
);

const reading2 = readingText(
  R2,
  "Vier Texte zum Thema Mobilität und Reisen",
  "Umwelt und Reisen: Mitfahrbörse, Verzicht auf Flüge, Regionalticket, Radurlaub",
  `
Text A: Aushang am Schwarzen Brett
Gemeinsam statt allein zur Arbeit: Ab Januar richtet das Umweltteam eine Mitfahrbörse ein. Wer bislang allein mit dem Auto pendelt, kann sich in eine Liste eintragen und Kolleginnen und Kollegen aus demselben Stadtteil mitnehmen; die Teilnahme ist selbstverständlich kostenlos. Wer mindestens dreimal pro Woche Mitfahrende hat, bekommt als Dankeschön einen reservierten Parkplatz direkt am Haupteingang. Wie die Vermittlung im Einzelnen funktioniert, erklären wir bei einer Informationsveranstaltung am 12. Dezember um 16 Uhr in Besprechungsraum 2. Da die Zahl der Plätze begrenzt ist, melden Sie sich bitte bis zum 9. Dezember im Büro des Umweltteams an.

Text B: Beitrag in einem Reiseforum
Seit zwei Jahren steige ich in kein Flugzeug mehr. Den Ausschlag hat ein CO2-Rechner gegeben, der mir vor Augen geführt hat, wie viel ein einziger Wochenendtrip mit dem Flugzeug verursacht. Früher habe ich solche Billigflüge gebucht, ohne lange nachzudenken; heute nehme ich den Zug, auch wenn ich dafür oft einen Tag länger unterwegs bin. Ich vermisse dabei kaum etwas. Wer im Zug ein gutes Buch dabeihat, erlebt die Fahrt nicht als verlorene Zeit, sondern als Teil des Urlaubs. Lena

Text C: Anzeige
Mit dem Regionalticket „Nordland“ sind Sie einen ganzen Monat lang in allen Bussen und Regionalzügen der Region unterwegs, so oft Sie wollen. Der Preis von 49 Euro rechnet sich bereits, wenn Sie mehr als zweimal pro Woche fahren. Studierende und Auszubildende zahlen lediglich 29 Euro, sofern sie einen gültigen Nachweis vorlegen. Das Ticket ist monatlich kündbar und in allen Kundenzentren sowie in unserer App erhältlich. Am Wochenende reist Ihr Fahrrad kostenlos mit.

Text D: Blogeintrag
Zwei Wochen mit dem Rad an der Donau entlang, das Gepäck wird von Hotel zu Hotel gebracht: Ich gebe zu, dass ich das für eine Art Pauschalurlaub für Bequeme hielt. Umso überraschter war ich, wie sehr mich schon die ersten Etappen gefordert haben, und wie angenehm es war, abends ohne schwere Taschen anzukommen. Billig war die Reise nicht, allein der Gepäcktransport kostete 150 Euro extra, aber das war es mir wert. Die Unterkünfte waren schlicht, das Essen dafür hervorragend. Ob ich es wiederholen würde? Unbedingt, allerdings nur mit vorherigem Training. Marek
`,
);

// ================================================================ GRAMMAR (25)

const cloze = cloze3("MID", {
  title: "Ein Laden für das ganze Dorf",
  first: "Als der letzte Supermarkt in einem kleinen Dorf in Thüringen schloss, mussten die Einwohner zum Einkaufen mehr als zehn Kilometer fahren.",
  body:
    "Besonders ältere Menschen ohne Auto hatten es schwer. Deshalb gründeten einige Einwohner eine Genossenschaft und eröffneten einen eigenen Laden. " +
    "Der Laden kann nur bestehen, [[sofern|obwohl|ohne dass#konnektor]] genügend Kundinnen und Kunden regelmäßig dort einkaufen. " +
    "Ohne die Spenden der Einwohner [[wäre|hätte|würde#konjunktiv2.vergangenheit]] das Projekt schon in den ersten Monaten gescheitert. " +
    "Die Genossenschaft hat inzwischen über zweihundert Mitglieder, [[von denen|von die|von deren#relativsatz.praeposition]] viele ehrenamtlich mithelfen. " +
    "Die [[angebotenen|anbietenden|angebotene#partizipattribut]] Produkte stammen überwiegend von Betrieben aus der Umgebung, und die Preise sind an einer Tafel am Eingang [[abzulesen|abgelesen|ablesen#passiversatz]]. " +
    "Der Laden verkauft [[nicht nur|entweder|weder#konnektor.zweiteilig]] Lebensmittel, sondern auch Zeitungen und Bastelmaterial. " +
    "Wer möchte, kann sich [[an|zu|in#verb_praeposition]] der Genossenschaft beteiligen. " +
    "Besonders freut sich die Ladenleiterin über den neuen [[Praktikanten|Praktikant|Praktikantes#n_deklination]], der jeden Samstag mithilft. " +
    "Der Vorsitzende betont, der Laden [[sei|seien|seiest#konjunktiv_i]] längst mehr als nur ein Geschäft, nämlich ein Treffpunkt für das ganze Dorf. " +
    "Nach Angaben der Genossenschaft [[soll|will|darf#modalverb_subjektiv]] der Umsatz im letzten Jahr um zehn Prozent gestiegen sein.",
  last: "Andere Dörfer in der Region prüfen deshalb, ob sie das Modell übernehmen können.",
  note:
    "Lücke 1: Konnektor „sofern“ (Bedingung). Lücke 2: Konjunktiv II der Vergangenheit („scheitern“ bildet das Perfekt mit „sein“). " +
    "Lücke 3: Relativsatz mit Präposition (partitiv „von denen“, Dativ Plural). Lücke 4: Partizip II als Attribut (Nominativ Plural: -en). " +
    "Lücke 5: Passiversatz sein + zu + Infinitiv (trennbares Verb). Lücke 6: zweiteiliger Konnektor „nicht nur ... sondern auch“. " +
    "Lücke 7: Verb mit Präposition („sich beteiligen an“ + Dativ). Lücke 8: n-Deklination (Akkusativ Singular: den Praktikanten). " +
    "Lücke 9: Konjunktiv I in der indirekten Rede (3. Person Singular: „sei“). Lücke 10: subjektiver Gebrauch von „sollen“ (Aussage Dritter, „nach Angaben“).",
});

const grammar = [
  cloze,
  sentence("partizipattribut", "HARD",
    "Die im Hof laut ____ Kinder störten den Unterricht.",
    ["spielende", "gespielten", "spielenden", "zu spielenden"], 2,
    "Erweitertes Partizipialattribut mit Partizip I (gleichzeitige, aktive Handlung)"),
  sentence("konjunktiv_i", "MID",
    "Der Zeuge sagte, er ____ den Mann nie zuvor gesehen (Konjunktiv I).",
    ["hatte", "habe", "hätte", "hat"], 1,
    "Konjunktiv I in der indirekten Rede (3. Person Singular, Perfekt: habe + Partizip II)"),
  sentence("konnektor", "MID",
    "Die Mieten in der Innenstadt sind stark gestiegen. ____ ziehen immer mehr Familien in die günstigeren Randbezirke.",
    ["Dennoch", "Andernfalls", "Stattdessen", "Infolgedessen"], 3,
    "Adverbkonnektor mit konsekutiver Bedeutung („infolgedessen“) und Inversion"),
  sentence("konnektor.zweiteilig", "MID",
    "Die Wohnung ist ____ klein, ____ sie liegt sehr zentral.",
    ["zwar ... aber", "entweder ... oder", "weder ... noch", "je ... desto"], 0,
    "Zweiteiliger Konnektor „zwar ... aber“ (Einräumung und Gegensatz)"),
  sentence("passiv.modal", "MID",
    "Ich weiß nicht, ob der Termin noch ____ kann.",
    ["wird verschoben", "werden verschoben", "verschoben werden", "verschoben wird"], 2,
    "Passiv mit Modalverb im Nebensatz (Satzklammer: verschoben werden kann)"),
  sentence("futur2", "HARD",
    "Kemal antwortet nicht auf meine Nachricht. Er ____ sie wohl noch nicht gelesen haben.",
    ["hat", "hätte", "ist", "wird"], 3,
    "Futur II als Vermutung über Vergangenes (wird ... gelesen haben)"),
  sentence("relativsatz", "MID",
    "Das ist der Kollege, ____ Idee uns den Auftrag gebracht hat.",
    ["dessen", "deren", "dem", "den"], 0,
    "Relativsatz mit Genitivpronomen („dessen“, Bezugswort maskulin)"),
  sentence("verb_praeposition", "MID",
    "Die Studie weist ____ einen Zusammenhang zwischen Schlaf und Lernerfolg hin.",
    ["an", "auf", "zu", "mit"], 1,
    "Verb mit Präposition („hinweisen auf“ + Akkusativ)"),
  sentence("konjunktiv2.vergangenheit", "MID",
    "Ich wünschte, ich ____ damals nicht so schnell aufgegeben.",
    ["wäre", "hatte", "würde", "hätte"], 3,
    "Konjunktiv II der Vergangenheit im irrealen Wunschsatz (hätte + Partizip II)"),
  sentence("n_deklination", "MID",
    "Der Service richtet sich nach den Wünschen des ____.",
    ["Kundes", "Kunde", "Kunden", "Kundens"], 2,
    "n-Deklination (Genitiv Singular: des Kunden)"),
  sentence("konnektor", "MID",
    "Die Stadt will den Verkehr verringern, ____ sie das Parken im Zentrum teurer macht.",
    ["indem", "damit", "falls", "obwohl"], 0,
    "Modaler Nebensatz mit „indem“ (Mittel, mit dem ein Ziel erreicht wird)"),
  sentence("nominal_verbalstil", "MID",
    "Nach der Ankunft der Gäste begann das Fest. Anders gesagt: ____ die Gäste angekommen waren, begann das Fest.",
    ["Bevor", "Nachdem", "Während", "Seitdem"], 1,
    "Nominalstil zu Verbalstil: „nach der Ankunft“ wird zum temporalen Nebensatz mit „nachdem“ und Plusquamperfekt"),
  sentence("modalpartikel", "MID",
    "Ich muss los, aber wo ist ____ mein Schlüssel?",
    ["ja", "mal", "halt", "denn"], 3,
    "Modalpartikel „denn“ in der W-Frage (Interesse, leichte Ungeduld)"),
  sentence("genitiv.praeposition", "MID",
    "____ eines Spezialprogramms lassen sich die Daten in wenigen Minuten auswerten.",
    ["Trotz", "Mithilfe", "Außerhalb", "Angesichts"], 1,
    "Genitivpräposition „mithilfe“ (Mittel)"),
  sentence("konjunktiv_i", "HARD",
    "Die Ministerin betonte, die Lage ____ nicht so ernst, wie viele glaubten (Konjunktiv I).",
    ["ist", "wäre", "sei", "war"], 2,
    "Konjunktiv I in der indirekten Rede (3. Person Singular von „sein“: sei)"),
];

// ================================================================ LISTENING (10)

const L1 = "course-b2-a-l1-v2";
const L2 = "course-b2-a-l2-v2";
const L3 = "course-b2-a-l3-v2";
const L4 = "course-b2-a-l4-v2";
const L5 = "course-b2-a-l5-v2";
const L6 = "course-b2-a-l6";

const listening1 = clip(
  L1,
  "Telefonansage des Bürgeramts",
  "Dienstleistungen: Behörde und Termine",
  [{ label: "Ansage", voice: "B" }],
  [
    "Ansage: Sie haben das Bürgeramt Süd erreicht. Unsere Telefonzeiten sind montags bis freitags von acht bis zwölf Uhr. Termine für Reisepässe und Personalausweise buchen Sie bitte online, auf der Seite der Stadt. Telefonisch vergeben wir dafür keine Termine mehr.",
    "Ansage: Für dringende Fälle, zum Beispiel wenn Ihr Pass innerhalb von zwei Tagen abläuft, gab es bisher eine offene Sprechstunde. Diese fällt im März wegen Personalmangels aus. Wenn es bei Ihnen eilt, rufen Sie deshalb bitte unter der Durchwahl zwei, drei, vier an. Wir geben Ihnen dann einen Notfalltermin, denn online sind solche Termine nicht zu finden. Kommen Sie bitte nicht ohne Termin vorbei. Bitte halten Sie Ihren Personalausweis bereit.",
  ],
  2,
);

const listening2 = clip(
  L2,
  "Wetterbericht im Radio",
  "Klima und Wetter: Wettervorhersage",
  [{ label: "Sprecherin", voice: "D" }],
  [
    "Sprecherin: Und nun das Wetter für morgen. Im Nordwesten bleibt es regnerisch, bei höchstens zwölf Grad. Für die Mitte Deutschlands hatten wir gestern noch viel Sonne und bis zu zwanzig Grad angekündigt. Daraus wird leider nichts: Dort ziehen schon am Vormittag dichte Wolken auf, und statt zwanzig werden höchstens fünfzehn Grad erreicht. Im Süden bleibt es dagegen beim Sonnenschein, mit Höchstwerten um zweiundzwanzig Grad.",
    "Sprecherin: Am Abend zieht dann von Westen her ein Gewitter auf, das den Süden aber erst am Donnerstag erreicht. Der Wind weht überwiegend schwach. Am Freitag ist schließlich im ganzen Land mit Regen zu rechnen.",
  ],
  2,
);

const listening3 = clip(
  L3,
  "Ansage in der Stadtbibliothek",
  "Bildung und Freizeit: Bibliothek",
  [{ label: "Ansage", voice: "A" }],
  [
    "Ansage: Liebe Besucherinnen und Besucher der Stadtbibliothek, in zwanzig Minuten schließen wir. Bitte bringen Sie Ihre Medien jetzt zur Ausleihe. Ab kommendem Montag können Sie Bücher, CDs und Spiele rund um die Uhr an unserem neuen Rückgabeautomaten vor dem Eingang zurückgeben. Unter der Woche öffnen wir weiterhin um neun Uhr.",
    "Ansage: Und noch ein Hinweis zum Samstag: Auf unseren Plakaten steht, dass wir wegen einer Lesung erst um zwölf Uhr öffnen. Die Lesung wurde aber auf den Abend verschoben. Wir öffnen also wie gewohnt um zehn Uhr, und die Lesung beginnt um neunzehn Uhr im Lesesaal. Karten dafür bekommen Sie an der Information.",
  ],
  2,
);

const listening4 = clip(
  L4,
  "Verbraucherinformation im Radio",
  "Konsum: Rückruf eines Lebensmittels",
  [{ label: "Sprecher", voice: "C" }],
  [
    "Sprecher: Eine Verbraucherinformation. Der Hersteller Bergquell ruft Fruchtjoghurt zurück, weil in einzelnen Bechern kleine Plastikteile enthalten sein können. Heute Morgen hatten wir gemeldet, betroffen sei die Sorte Kirsche mit dem Mindesthaltbarkeitsdatum zwölfter November. Der Hersteller hat das inzwischen korrigiert: Die Sorte stimmt, das Datum aber nicht. Betroffen ist Kirsche mit dem einundzwanzigsten November.",
    "Sprecher: Joghurt der Sorte Zitrone mit dem zwölften November ist ebenfalls nicht betroffen, auch wenn das in einigen Zeitungen stand. Wer betroffenen Joghurt gekauft hat, kann ihn in jeder Filiale zurückgeben, auch ohne Kassenbon.",
  ],
  2,
);

const listening5 = clip(
  L5,
  "Ansage im Kino",
  "Freizeit: Kino und Kundenservice",
  [{ label: "Ansage", voice: "D" }],
  [
    "Ansage: Guten Abend, meine Damen und Herren. Die Vorstellung im Kino Zwei beginnt mit etwa zwanzig Minuten Verspätung, weil der Projektor gerade repariert wird. Wer nicht warten möchte, kann sein Ticket an der Kasse zurückgeben und bekommt das Geld zurück.",
    "Ansage: Allen, die warten, hatten wir vorhin einen Gutschein für einen weiteren Film versprochen. Das geht leider nicht, denn unser Gutscheinsystem funktioniert heute nicht. Stattdessen bekommen Sie gleich ein kostenloses Getränk an der Bar, bitte zeigen Sie dort Ihr Ticket. Die Vorstellung endet dadurch erst gegen dreiundzwanzig Uhr. Wir bitten um Ihr Verständnis.",
  ],
  2,
);

const listening6 = clip(
  L6,
  "Gespräch: Spanisch lernen mit App oder Kurs?",
  "Sprache und Kommunikation: Fremdsprachen lernen",
  [
    { label: "Elena", voice: "D" },
    { label: "Tomasz", voice: "C" },
  ],
  [
    "Elena: Na, Tomasz, wie läuft dein Spanisch? Ich habe gehört, du lernst jetzt jeden Tag.",
    "Tomasz: Ja, seit drei Monaten. Jeden Morgen zwanzig Minuten mit einer App, in der Bahn. Es macht wirklich Spaß, ich habe schon fast neunzig Tage ohne Pause geschafft.",
    "Elena: Beeindruckend. Und kannst du dich schon unterhalten?",
    "Tomasz: Na ja, eher nicht. Ich verstehe Texte ganz gut und kann Sätze bilden. Aber als ich neulich mit einer Kollegin gesprochen habe, die Spanisch als Muttersprache spricht, habe ich nach drei Sätzen den Faden verloren. Sie spricht viel schneller, als ich es aus der App kenne.",
    "Elena: Das ist typisch. Die Apps trainieren Vokabeln, aber kaum das Sprechen. Ich habe vor zwei Jahren Italienisch gelernt, erst auch nur mit einer App, und dann habe ich einen Abendkurs gebucht. Der Unterschied war riesig.",
    "Tomasz: Weil man dort mit Menschen redet?",
    "Elena: Genau. Und weil man Fehler macht, ohne dass es peinlich ist. Die Lehrerin hat mich ständig korrigiert, das hat anfangs genervt, aber es hat mich weitergebracht.",
    "Tomasz: Ein Kurs ist aber teurer. Und ich weiß nicht, ob ich nach der Arbeit noch zweimal pro Woche in einen Raum fahren will. Außerdem brauche ich Spanisch eigentlich nur für meinen Urlaub im Mai, in Andalusien. Bis dahin reicht es vielleicht auch so.",
    "Elena: Dann such dir doch einen Tandempartner. Es gibt Plattformen, da findest du jemanden, der Spanisch spricht und Deutsch lernen will. Ihr trefft euch online oder im Café und redet abwechselnd in beiden Sprachen.",
    "Tomasz: Das klingt nach einer guten Mischung. Kostenlos, flexibel, und ich müsste mich nicht in einen Kurs setzen.",
    "Elena: Ja, aber verlass dich nicht nur darauf. Eine Freundin von mir hat es versucht, und nach drei Wochen waren beide zu beschäftigt. Setzt euch feste Termine, sonst versandet das.",
    "Tomasz: Gut, dann probiere ich es aus. Ich schreibe heute Abend gleich ein Profil.",
  ],
  1,
);

// ================================================================ WRITING (1)

const writing = writingTask(
  "opinion",
  "MID",
  "In einem Online-Forum Ihrer Stadt wird diskutiert: „Soll in allen Wohngebieten Tempo 30 gelten?“ Schreiben Sie einen Beitrag für das Forum.\n\n" +
    "- Äußern Sie Ihre Meinung und begründen Sie sie mit einem Beispiel.\n" +
    "- Nennen Sie ein Gegenargument und gehen Sie darauf ein.\n" +
    "- Machen Sie einen Vorschlag, wie man den Verkehr in Wohngebieten aus Ihrer Sicht sinnvoll regeln könnte, und erklären Sie, welchen Nutzen das hätte.\n\n" +
    "Schreiben Sie ca. 120-150 Wörter. Denken Sie an eine passende Einleitung und einen Schluss.",
  [
    "Eigene Meinung zu Tempo 30 klar formuliert UND mit einem konkreten Beispiel begründet (z. B. Sicherheit der Kinder, Lärm, Fahrzeit)",
    "Ein Gegenargument genannt (z. B. längere Fahrzeiten, mehr Stau, Nachteile für Handwerk und Handel) UND darauf eingegangen (entkräftet oder relativiert)",
    "Vorschlag zur Regelung des Verkehrs in Wohngebieten genannt, passend zur eigenen Meinung (z. B. Tempo 30 nur vor Schulen oder nachts, Probephase, mehr Kontrollen, Zebrastreifen, Tempo 50 beibehalten) UND den Nutzen des Vorschlags erklärt",
  ],
  [
    "Ihre Meinung mit einem Beispiel begründen",
    "ein Gegenargument nennen und darauf eingehen",
    "einen Vorschlag zur Regelung machen und seinen Nutzen erklären",
  ],
  REGISTER.forum,
  "Forumsbeitrag mit Meinung: drei Leitpunkte mit je zwei Teilaspekten, Einleitung und Schluss erwartet, keine formelle Anrede nötig. Erwartet werden Konnektoren, Nebensätze, Konjunktiv II für Vorschläge und abwägende Formulierungen.",
);

// ================================================================ SPEAKING (3)

const speaking = [
  introductionTask(
    ["Name", "Stadt oder Region, in der Sie leben", "beruflicher Werdegang (Ausbildung, Stationen)", "ein Hobby, das Ihnen wichtig ist", "Sprachen und Ihre Ziele mit Deutsch"],
    [
      "Name und Stadt oder Region genannt",
      "beruflicher Werdegang mit Ausbildung und mindestens einer Station",
      "ein Hobby genannt und erklärt, warum es wichtig ist",
      "Sprachen genannt, Ziele mit Deutsch beschrieben",
    ],
  ),
  presentationTask(
    "Reparieren oder neu kaufen?",
    [
      "Was haben Sie zuletzt reparieren lassen oder neu gekauft? Erzählen Sie kurz.",
      "Welche Vor- und Nachteile hat es, defekte Dinge zu reparieren?",
      "Welche Rolle spielen Preis, Umwelt und Bequemlichkeit bei Ihrer Entscheidung?",
      "Was sollten Hersteller und Politik tun, damit sich Reparaturen mehr lohnen? Begründen Sie Ihre Meinung.",
    ],
    [
      "Thema vorgestellt, eigenes Beispiel für Reparatur oder Neukauf",
      "Vor- und Nachteile des Reparierens mit Beispielen",
      "Preis, Umwelt und Bequemlichkeit abgewogen",
      "Vorschläge an Hersteller oder Politik mit Begründung und Schluss",
    ],
  ),
  proposalTask(
    "Sprechen Sie bitte über einen Vorschlag. Ihr Team möchte einmal im Quartal einen Freiwilligentag einführen: An diesem Tag helfen alle während der Arbeitszeit bei einem sozialen Projekt. Was halten Sie davon?",
    [
      "Nennen Sie Argumente dafür.",
      "Nennen Sie Argumente dagegen.",
      "Machen Sie einen eigenen Vorschlag, wie man beide Seiten berücksichtigen könnte.",
      "Kommen Sie zu einem Ergebnis: Würden Sie den Vorschlag unterstützen? Warum?",
    ],
    [
      "mindestens zwei Argumente für den Vorschlag (z. B. Teamgeist, gesellschaftliche Verantwortung)",
      "mindestens zwei Argumente dagegen (z. B. Arbeitszeit, Kosten, Terminplanung)",
      "eigener Vorschlag oder Kompromiss (z. B. freiwillige Teilnahme, kleinere Gruppen)",
      "klares Ergebnis mit Begründung",
    ],
  ),
];

export const FINAL_A: SeedCourseForm = {
  key: "B2",
  form: "A",
  syllabus: FINAL_SYLLABUS,
  sections: [
    {
      section: "READING",
      stimuli: [reading1, reading2],
      items: [
        tfng("READING", R1, "detail", "MID",
          [
            ["Viele Menschen, die Nachrichten meiden, begründen das damit, dass die Berichte sie belasten.", "R"],
            ["Die Umfrage wurde in mehr als zehn Ländern durchgeführt.", "NG"],
            ["Selma Yilmaz sieht in der Nachrichtenmüdigkeit vor allem mangelndes Interesse am Weltgeschehen.", "F"],
            ["Lösungsorientierte Beiträge sind für die Redaktionen aufwendiger als herkömmliche Berichte.", "NG"],
            ["Beiträge, die auch Lösungsansätze zeigen, werden nach ersten Auswertungen länger gelesen.", "R"],
          ],
          "1: „Als Grund nannten viele Befragte, dass die Berichte sie belasteten.“ 2: Der Text nennt die Umfrage „international“, aber keine Zahl von Ländern. 3: Yilmaz warnt davor, Nachrichtenmüdigkeit „als Desinteresse zu deuten“. 4: Über den Aufwand für die Redaktionen sagt der Text nichts. 5: „Erste Auswertungen zeigen, dass solche Beiträge ... länger gelesen werden.“"),
        whichText(R2, "detail", "MID",
          "Welcher Text nennt eine Ermäßigung für bestimmte Personengruppen?",
          ["Text A", "Text B", "Text C"], 2,
          "Text C: Studierende und Auszubildende zahlen lediglich 29 statt 49 Euro. Text A nennt eine kostenlose Teilnahme für alle, Text B erwähnt Billigflüge, aber keinen Preisnachlass für eine Gruppe."),
        whichText(R2, "detail", "MID",
          "Welcher Text nennt einen Termin, für den man rechtzeitig Bescheid geben muss?",
          ["Text A", "Text B", "Text D"], 0,
          "Text A: Informationsveranstaltung am 12. Dezember, Anmeldung bis zum 9. Dezember. Text B und Text D nennen keinen Termin."),
        whichText(R2, "inference", "MID",
          "Wessen Vorstellung von einer Reise hat sich als falsch erwiesen?",
          ["Text A", "Text C", "Text D"], 2,
          "Text D: Der Verfasser hielt die Radreise „für eine Art Pauschalurlaub für Bequeme“ und war überrascht, wie anstrengend sie war. Text A und Text C sind Mitteilung und Anzeige ohne eigene Erfahrung."),
        whichText(R2, "gist", "MID",
          "Wer hat seine Reisegewohnheiten aus ökologischen Gründen umgestellt?",
          ["Text A", "Text B", "Text C"], 1,
          "Text B: Die Verfasserin fliegt nach einem Blick in einen CO2-Rechner nicht mehr und fährt mit dem Zug. Text A ruft erst zu Fahrgemeinschaften auf, Text C wirbt für ein Ticket."),
        whichText(R2, "detail", "MID",
          "Wo werden Personen belohnt, die ihr Auto mit anderen teilen?",
          ["Text A", "Text C", "Text D"], 0,
          "Text A: Wer mindestens dreimal pro Woche Mitfahrende hat, bekommt einen reservierten Parkplatz. In Text C reist nur das Fahrrad kostenlos mit."),
      ],
    },
    {
      section: "GRAMMAR",
      stimuli: [],
      items: grammar,
    },
    {
      section: "LISTENING",
      stimuli: [listening1, listening2, listening3, listening4, listening5, listening6],
      items: [
        announcementQuestion(L1, "detail", "MID",
          "Was sollen Bürger tun, deren Reisepass in den nächsten zwei Tagen abläuft?",
          [
            "Sie buchen online einen Termin.",
            "Sie rufen unter der Durchwahl an.",
            "Sie kommen in die offene Sprechstunde.",
          ], 1,
          "Die offene Sprechstunde „fällt im März wegen Personalmangels aus“. Eilige Fälle rufen unter der Durchwahl zwei, drei, vier an und bekommen einen Notfalltermin; online sind solche Termine „nicht zu finden“, dort gibt es nur normale Termine."),
        announcementQuestion(L2, "detail", "MID",
          "Wo wird es morgen am wärmsten?",
          [
            "Im Nordwesten.",
            "Im Süden.",
            "In der Mitte.",
          ], 1,
          "Im Süden bleibt es beim Sonnenschein mit etwa zweiundzwanzig Grad. Die zwanzig Grad für die Mitte waren die Vorhersage von gestern, dort werden höchstens fünfzehn Grad erreicht. Im Nordwesten höchstens zwölf Grad."),
        announcementQuestion(L3, "detail", "MID",
          "Wann öffnet die Bibliothek am kommenden Samstag?",
          [
            "Um zwölf Uhr.",
            "Um zehn Uhr.",
            "Um neun Uhr.",
          ], 1,
          "Die Plakate nennen zwölf Uhr, die Lesung ist aber auf den Abend verschoben, deshalb öffnet die Bibliothek „wie gewohnt um zehn Uhr“. Um neun Uhr öffnet sie unter der Woche."),
        announcementQuestion(L4, "detail", "MID",
          "Welcher Joghurt ist vom Rückruf betroffen?",
          [
            "Zitrone, 12. November",
            "Kirsche, 12. November",
            "Kirsche, 21. November",
          ], 2,
          "Die Sorte Kirsche stimmt, das Datum der ersten Meldung (zwölfter November) nicht: betroffen ist Kirsche mit dem einundzwanzigsten November. Zitrone mit dem zwölften November ist nicht betroffen, auch wenn es in Zeitungen stand."),
        announcementQuestion(L5, "detail", "MID",
          "Was bekommen Besucher, die auf den Beginn der Vorstellung warten?",
          [
            "Ein kostenloses Getränk an der Bar.",
            "Das Geld für ihr Ticket zurück.",
            "Einen Gutschein für einen weiteren Film.",
          ], 0,
          "Der versprochene Gutschein fällt aus, weil das Gutscheinsystem heute nicht funktioniert; stattdessen bekommen die Wartenden gleich ein kostenloses Getränk an der Bar. Das Geld zurück bekommt nur, wer nicht wartet und das Ticket zurückgibt."),
        tfng("LISTENING", L6, "detail", "MID",
          [
            ["Tomasz lernt jeden Morgen eine halbe Stunde mit der App.", "F"],
            ["Beim Gespräch mit seiner Kollegin kam Tomasz vor allem mit ihrem Sprechtempo nicht zurecht.", "R"],
            ["Die ständigen Korrekturen ihrer Lehrerin haben Elena zunächst gestört.", "R"],
            ["Tomasz war schon einmal in Andalusien im Urlaub.", "NG"],
            ["Tomasz will sich erst nach seinem Urlaub einen Tandempartner suchen.", "F"],
          ],
          "1: „Jeden Morgen zwanzig Minuten mit einer App“, nicht eine halbe Stunde. 2: „Sie spricht viel schneller, als ich es aus der App kenne.“ 3: „Das hat anfangs genervt, aber es hat mich weitergebracht.“ 4: Tomasz plant einen Urlaub im Mai in Andalusien, ob er schon einmal dort war, sagt er nicht. 5: „Ich schreibe heute Abend gleich ein Profil.“"),
      ],
    },
    { section: "WRITING", stimuli: [], items: [writing] },
    { section: "SPEAKING", stimuli: [], items: speaking },
  ],
};
