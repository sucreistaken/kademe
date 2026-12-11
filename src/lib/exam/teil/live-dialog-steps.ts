import type { CandidateLocale } from "@/i18n/locale";

/*
 * The "Now: ..." line of every step of the live dialogue pilot sets (spec 2026-12-11, section 4 `doNow`), in the five
 * candidate languages. Kept beside the set files instead of inside them: a set's content hash binds its blind review,
 * and this line is screen copy, not exam content. One entry per set key, one line per turn, in turn order; the turn's
 * goal itself is the set's `rubric.contentPoints[k]`. A set without an entry here is never served with a live partner.
 *
 * Each line says what to do in the step, never how to say it in German: no German phrase, no sample answer.
 */

export type StepLine = Record<CandidateLocale, string>;

const s = (de: string, tr: string, en: string, es: string, ar: string): StepLine => ({ de, tr, en, es, ar });

export const LIVE_DIALOG_STEPS: Readonly<Record<string, readonly StepLine[]>> = Object.freeze({
  "ai/a2-s3-dialog/abschiedsgeschenk-kollegin": [
    s("Schlagen Sie ein Geschenk für Sandra vor.", "Sandra için bir hediye önerin.", "Suggest a present for Sandra.", "Proponga un regalo para Sandra.", "اقترح هدية لساندرا."),
    s("Sagen Sie, wie viel Geld Sie ausgeben möchten.", "Ne kadar para harcamak istediğinizi söyleyin.", "Say how much money you want to spend.", "Diga cuánto dinero quiere gastar.", "قل كم من المال تريد أن تنفق."),
    s("Schlagen Sie einen Tag und eine Zeit zum Einkaufen vor.", "Alışveriş için bir gün ve saat önerin.", "Suggest a day and a time to go shopping.", "Proponga un día y una hora para ir de compras.", "اقترح يومًا ووقتًا للتسوق."),
    s("Sagen Sie, ob Sie eine Karte schreiben und was darauf steht.", "Kart yazıp yazmayacağınızı ve üzerinde ne yazacağını söyleyin.", "Say whether you write a card and what it says.", "Diga si escriben una tarjeta y qué pone en ella.", "قل هل ستكتبان بطاقة وماذا سيُكتب فيها."),
    s("Schlagen Sie vor, wann Sie Sandra das Geschenk geben.", "Hediyeyi Sandra'ya ne zaman vereceğinizi önerin.", "Suggest when you give Sandra the present.", "Proponga cuándo le dan el regalo a Sandra.", "اقترح متى تعطيان ساندرا الهدية."),
  ],
  "ai/a2-s3-dialog/krankenbesuch": [
    s("Sagen Sie, wann Sie diese Woche Zeit haben.", "Bu hafta ne zaman vaktiniz olduğunu söyleyin.", "Say when you have time this week.", "Diga cuándo tiene tiempo esta semana.", "قل متى يكون لديك وقت هذا الأسبوع."),
    s("Wählen Sie einen Tag, der für Sie beide passt, oder schlagen Sie einen anderen vor.", "İkinize de uyan bir gün seçin ya da başka bir gün önerin.", "Choose a day that suits you both, or suggest another one.", "Elija un día que les venga bien a los dos o proponga otro.", "اختر يومًا يناسبكما، أو اقترح يومًا آخر."),
    s("Schlagen Sie vor, was Sie mitbringen.", "Ne götüreceğinizi önerin.", "Suggest what you bring along.", "Proponga qué llevan.", "اقترح ما ستحضرانه معكما."),
    s("Schlagen Sie vor, wie Sie zum Krankenhaus fahren.", "Hastaneye nasıl gideceğinizi önerin.", "Suggest how you get to the hospital.", "Proponga cómo van al hospital.", "اقترح كيف تذهبان إلى المستشفى."),
    s("Nennen Sie einen Treffpunkt und eine Uhrzeit.", "Bir buluşma yeri ve saat söyleyin.", "Name a meeting place and a time.", "Diga un lugar de encuentro y una hora.", "حدد مكانًا ووقتًا للقاء."),
  ],
  "ai/a2-s3-dialog/wohnung-streichen": [
    s("Sagen Sie, wann Sie am Wochenende kommen können.", "Hafta sonu ne zaman gelebileceğinizi söyleyin.", "Say when you can come at the weekend.", "Diga cuándo puede venir el fin de semana.", "قل متى يمكنك أن تأتي في عطلة نهاية الأسبوع."),
    s("Sagen Sie, wer Farbe und Pinsel kauft.", "Boyayı ve fırçaları kimin alacağını söyleyin.", "Say who buys the paint and the brushes.", "Diga quién compra la pintura y las brochas.", "قل من سيشتري الطلاء والفُرَش."),
    s("Schlagen Sie eine Farbe vor und sagen Sie, warum.", "Bir renk önerin ve nedenini söyleyin.", "Suggest a colour and say why.", "Proponga un color y diga por qué.", "اقترح لونًا وقل لماذا."),
    s("Machen Sie einen Vorschlag zum Essen.", "Yemek için bir öneride bulunun.", "Make a suggestion about food.", "Haga una propuesta sobre la comida.", "قدّم اقتراحًا بخصوص الطعام."),
    s("Schlagen Sie vor, was Sie mit den Möbeln machen.", "Mobilyalarla ne yapacağınızı önerin.", "Suggest what you do with the furniture.", "Proponga qué hacen con los muebles.", "اقترح ماذا تفعلان بالأثاث."),
  ],
  "ai/b1-s3-dialog/fahrgemeinschaft": [
    s("Schlagen Sie vor, wer an welchen Tagen fährt.", "Hangi günlerde kimin araba kullanacağını önerin.", "Suggest who drives on which days.", "Proponga quién conduce qué días.", "اقترح من يقود السيارة في أي أيام."),
    s("Schlagen Sie eine Lösung für den Montag vor.", "Pazartesi için bir çözüm önerin.", "Suggest a solution for Monday.", "Proponga una solución para el lunes.", "اقترح حلًا ليوم الاثنين."),
    s("Schlagen Sie einen Treffpunkt vor und begründen Sie ihn.", "Bir buluşma yeri önerin ve gerekçesini söyleyin.", "Suggest a meeting point and give a reason.", "Proponga un punto de encuentro y explique por qué.", "اقترح مكانًا للقاء واذكر السبب."),
    s("Machen Sie einen fairen Vorschlag zu den Kosten.", "Masraflar için adil bir öneride bulunun.", "Make a fair suggestion about the costs.", "Haga una propuesta justa sobre los gastos.", "قدّم اقتراحًا عادلًا بخصوص التكاليف."),
    s("Finden Sie eine Lösung für den Freitag.", "Cuma günü için bir çözüm bulun.", "Find a solution for Friday.", "Encuentre una solución para el viernes.", "جد حلًا ليوم الجمعة."),
  ],
  "ai/b1-s3-dialog/sprachtandem": [
    s("Sagen Sie, wie oft und wann Sie sich treffen können.", "Ne sıklıkla ve ne zaman buluşabileceğinizi söyleyin.", "Say how often and when you can meet.", "Diga con qué frecuencia y cuándo pueden verse.", "قل كم مرة ومتى يمكنكما أن تلتقيا."),
    s("Reagieren Sie auf Hannahs Vorschlag und begründen Sie Ihre Meinung.", "Hannah'nın önerisine cevap verin ve görüşünüzü gerekçelendirin.", "React to Hannah's suggestion and give reasons for your opinion.", "Reaccione a la propuesta de Hannah y justifique su opinión.", "ردّ على اقتراح هانا وعلّل رأيك."),
    s("Schlagen Sie einen Treffpunkt vor und begründen Sie ihn.", "Bir buluşma yeri önerin ve gerekçesini söyleyin.", "Suggest a meeting place and give a reason.", "Proponga un lugar de encuentro y explique por qué.", "اقترح مكانًا للقاء واذكر السبب."),
    s("Schlagen Sie vor, wie Sie die Zeit zwischen den Sprachen aufteilen.", "Zamanı iki dil arasında nasıl paylaştıracağınızı önerin.", "Suggest how you share the time between the two languages.", "Proponga cómo reparten el tiempo entre los dos idiomas.", "اقترح كيف تقسمان الوقت بين اللغتين."),
    s("Schlagen Sie Aktivitäten für die Treffen vor und begründen Sie sie.", "Buluşmalar için etkinlikler önerin ve gerekçesini söyleyin.", "Suggest activities for your meetings and give reasons.", "Proponga actividades para los encuentros y explique por qué.", "اقترح أنشطة للقاءات واذكر السبب."),
  ],
  "ai/b1-s3-dialog/wg-putzplan": [
    s("Beschreiben Sie, was Sie in der Wohnung stört.", "Evde sizi neyin rahatsız ettiğini anlatın.", "Describe what bothers you in the flat.", "Describa qué le molesta en el piso.", "صف ما يزعجك في الشقة."),
    s("Schlagen Sie vor, wie Sie die Arbeit verteilen.", "İşleri nasıl paylaşacağınızı önerin.", "Suggest how you share out the work.", "Proponga cómo reparten el trabajo.", "اقترح كيف توزعون العمل."),
    s("Sagen Sie, wie oft geputzt werden soll, und begründen Sie es.", "Ne sıklıkla temizlik yapılması gerektiğini söyleyin ve gerekçelendirin.", "Say how often you should clean and give a reason.", "Diga con qué frecuencia hay que limpiar y explique por qué.", "قل كم مرة يجب التنظيف واذكر السبب."),
    s("Schlagen Sie eine Regel vor, wenn jemand nicht putzt.", "Biri temizlik yapmazsa ne olacağına dair bir kural önerin.", "Suggest a rule for when someone does not clean.", "Proponga una regla para cuando alguien no limpia.", "اقترح قاعدة لمن لا يقوم بالتنظيف."),
    s("Schlagen Sie eine Lösung für die Putzmittel vor und begründen Sie sie.", "Temizlik malzemeleri için bir çözüm önerin ve gerekçelendirin.", "Suggest a solution for the cleaning products and give a reason.", "Proponga una solución para los productos de limpieza y explique por qué.", "اقترح حلًا لمواد التنظيف واذكر السبب."),
  ],
});

/** The step lines of a set, or null when the set has none (it is then never live). */
export function liveDialogSteps(setKey: string | undefined | null): readonly StepLine[] | null {
  if (!setKey) return null;
  return LIVE_DIALOG_STEPS[setKey] ?? null;
}
