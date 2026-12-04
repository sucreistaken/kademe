import { teilPart } from "./template";
import type { TeilLevel, TeilSkill } from "./types";

/*
 * Names of Teil modules, parts and their diagnostic focus (plan 2026-12-04, F5). Part names are German in every
 * interface language, like official part names ("Lesen 2"). The focus is the template's `focus` (JSON
 * `diagnostic_focus`, Turkish) for tr, and short noun phrases authored here for de and en (conflict 13).
 */

export const TEIL_MODULE_DE: Record<TeilSkill, string> = {
  L: "Lesen",
  H: "Hören",
  SB: "Sprachbausteine",
  W: "Schreiben",
  S: "Sprechen",
};

const PART_ID = /^(SB|L|H|W|S)(\d+)$/;

/** "L2" -> "Lesen 2", "SB1" -> "Sprachbausteine 1". An id that is not a part id comes back unchanged. */
export function teilPartLabel(partId: string): string {
  const m = PART_ID.exec(partId);
  if (!m) return partId;
  return `${TEIL_MODULE_DE[m[1] as TeilSkill]} ${m[2]}`;
}

type FocusRow = { de: string; en: string };

/** de and en focus per level and part; tr is the template's own `focus`. */
const FOCUS: Record<TeilLevel, Record<string, FocusRow>> = {
  A1: {
    L1: { de: "Hauptaussage, Funktion des Textes", en: "Main purpose, function of the text" },
    L2: { de: "Uhrzeit, Ort, Preis, Bedingung", en: "Time, place, price, condition" },
    L3: { de: "Verneinung, Details, Zeit", en: "Negation, detail, time" },
    H1: { de: "Thema, Sprechabsicht", en: "Topic, speaker's purpose" },
    H2: { de: "Zahlen, Daten, Uhrzeiten, Namen", en: "Numbers, dates, times, names" },
    H3: { de: "Details, Korrekturen, Auswahl", en: "Detail, corrections, choice" },
    SB1: { de: "Artikel, Präsens, Akkusativ, Wortstellung in Fragen", en: "Articles, present tense, accusative, question word order" },
    SB2: { de: "Alltagswortschatz, Verben, feste Wendungen", en: "Everyday vocabulary, verbs, set phrases" },
    W1: { de: "Persönliche Angaben übertragen", en: "Transferring personal details" },
    W2: { de: "Bitte, Einladung, Entschuldigung, passende Anrede", en: "Request, invitation, apology, suitable form of address" },
    S1: { de: "Sich vorstellen, Verständlichkeit", en: "Introducing oneself, intelligibility" },
    S2: { de: "Beschreiben, einfache Sätze", en: "Describing, basic sentences" },
    S3: { de: "Interaktion, Reaktion, Fragen", en: "Interaction, response, questions" },
  },
  A2: {
    L1: { de: "Hauptgedanke und Überschrift", en: "Main idea and heading" },
    L2: { de: "Bedingung, Zeit, Ort, Eignung", en: "Condition, time, place, suitability" },
    L3: { de: "Details, Ursache und Folge, Vergangenheit", en: "Detail, cause and effect, past events" },
    H1: { de: "Thema, Absicht, Kernaussage", en: "Topic, purpose, main message" },
    H2: { de: "Gezielte Information, Vorlieben", en: "Specific information, preferences" },
    H3: { de: "Details, zeitliche Abfolge, Einstellung", en: "Detail, sequence of events, attitude" },
    SB1: { de: "Perfekt, Dativ, Modalverben, Präpositionen", en: "Present perfect, dative, modal verbs, prepositions" },
    SB2: { de: "Alltagsverben, Wortverbindungen", en: "Everyday verbs, collocations" },
    W1: { de: "Entschuldigung, Planänderung", en: "Apology, change of plan" },
    W2: { de: "Informieren, Anfrage, passender Stil", en: "Giving information, request, style suited to the context" },
    S1: { de: "Alltag, Vergangenes, Vorlieben", en: "Routine, past events, preferences" },
    S2: { de: "Zusammenhängend erzählen, zeitliche Abfolge", en: "Connected narration, sequence of events" },
    S3: { de: "Vorschläge, Aushandeln, gemeinsame Entscheidung", en: "Suggestions, negotiating, joint decision" },
  },
  B1: {
    L1: { de: "Hauptgedanke, Zusammenfassung", en: "Main idea, summary" },
    L2: { de: "Mehrere Bedingungen abwägen", en: "Weighing several conditions together" },
    L3: { de: "Details, Schlussfolgerung, Konnektoren, Regeln", en: "Detail, inference, connectors, rules" },
    H1: { de: "Globalverstehen, Sprechabsicht", en: "Gist, communicative purpose" },
    H2: { de: "Meinungen oder gezielte Informationen erkennen", en: "Picking out opinions or target information" },
    H3: { de: "Details, Ursache und Folge, Informationsübertragung", en: "Detail, cause and effect, information transfer" },
    SB1: { de: "Nebensatz, Relativsatz, Konjunktiv II, Kasus", en: "Subordinate clauses, relative clauses, Konjunktiv II, case" },
    SB2: { de: "Konnektoren, Kollokationen, Wortwahl", en: "Connectors, collocations, word choice" },
    W1: { de: "Erfahrung, Wunsch, Vorschlag", en: "Experience, wish, suggestion" },
    W2: { de: "Meinung, Begründung, Beispiel", en: "Opinion, reasons, example" },
    W3: { de: "Entschuldigung, formelle Anrede", en: "Apology, formal address" },
    S1: { de: "Kennenlernen, Auskunft geben", en: "Getting acquainted, giving information" },
    S2: { de: "Thema strukturieren, Begründung", en: "Structuring a topic, reasons" },
    S3: { de: "Vorschlag, Einwand, Einigung", en: "Suggestion, objection, agreement" },
    S4: { de: "Spontane Antwort, Bedeutung erklären", en: "Spontaneous answer, explaining meaning" },
  },
  B2: {
    L1: { de: "Hauptaussage, Absicht des Autors", en: "Main view, author's purpose" },
    L2: { de: "Meinung, Haltung, Vergleich", en: "Opinion, attitude, comparison" },
    L3: { de: "Schlussfolgerung, Kohäsion, Textverweise", en: "Inference, cohesion, reference" },
    H1: { de: "Grundhaltung, Sprechabsicht", en: "Overall attitude, speaker's purpose" },
    H2: { de: "Selektives Verstehen, Gegenposition", en: "Selective listening, opposing view" },
    H3: { de: "Details, Schlussfolgerung, Informationsübertragung", en: "Detail, inference, information transfer" },
    SB1: { de: "Passiv, Nominalisierung, Konnektoren, Konjunktiv", en: "Passive, nominalisation, connectors, subjunctive" },
    SB2: { de: "Kollokationen, Wortschatz im Kontext", en: "Collocations, vocabulary in context" },
    W1: { de: "Anliegen, Beschwerde, Lösung, Register", en: "Request, complaint, solution, register" },
    W2: { de: "Vor- und Nachteile, Gegenargument, Fazit", en: "Advantages and disadvantages, counter-argument, conclusion" },
    S1: { de: "Anliegen erklären, Antworten", en: "Explaining needs, responding" },
    S2: { de: "Strukturierte Präsentation, Optionen abwägen", en: "Structured presentation, weighing options" },
    S3: { de: "Gegenargument, Verhandeln", en: "Counter-argument, negotiating" },
    S4: { de: "Spontane Erklärung, Reaktion", en: "Spontaneous explanation, reaction" },
  },
  C1: {
    L1: { de: "Hauptgedanke, rhetorische Funktion", en: "Main idea, rhetorical function" },
    L2: { de: "Implizite Haltung, Vergleich verschiedener Quellen", en: "Implicit attitude, comparing sources" },
    L3: { de: "Schlussfolgerung, Logik, Kohärenz, explizite und implizite Information", en: "Inference, logic, coherence, explicit and implicit information" },
    H1: { de: "Hauptaussage und Sprechabsicht", en: "Main view and communicative purpose" },
    H2: { de: "Selektive Information und Meinung, implizite Bedeutung", en: "Selective information and opinion, implied meaning" },
    H3: { de: "Akademische Notizen, Informationsübertragung, Argumentation", en: "Academic notes, information transfer, argument" },
    SB1: { de: "Komplexe Syntax, Partizipialattribute, Nominalstil", en: "Complex syntax, participial attributes, nominal style" },
    SB2: { de: "Kollokationen, Register, akademischer Wortschatz", en: "Collocations, register, academic vocabulary" },
    W1: { de: "Stil, Anliegen, Begründung", en: "Style, request, reasons" },
    W2: { de: "Standpunkt, Gegenargument, Fazit", en: "Position, counter-argument, conclusion" },
    W3: { de: "Quellentreue, Synthese, eigene Worte", en: "Faithfulness to the source, synthesis, own words" },
    S1: { de: "Register, schnelle Reaktion", en: "Register, quick response" },
    S2: { de: "Sprachmittlung, genaue Wiedergabe der Quelle", en: "Mediation, accuracy to the source" },
    S3: { de: "Argumentation, Präsentation", en: "Argumentation, presentation" },
    S4: { de: "Interaktion, Begründung, Erklärung", en: "Interaction, reasons, explanation" },
    S5: { de: "Argumente genau wiedergeben, Stellung nehmen", en: "Reporting an argument accurately, taking a position" },
  },
};

/** What a part measures, in the panel's or report's language. An unknown part gives its own label. */
export function teilFocusLabel(level: TeilLevel, partId: string, locale: "de" | "en" | "tr"): string {
  if (locale === "tr") return teilPart(level, partId)?.focus ?? teilPartLabel(partId);
  return FOCUS[level]?.[partId]?.[locale] ?? teilPartLabel(partId);
}
