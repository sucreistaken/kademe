import type { CandidateLocale } from "@/i18n/locale";

/*
 * The "Now: ..." line of every step of the live dialogue sets (spec 2026-12-11, section 4 `doNow`), in the five
 * candidate languages: the six pilot sets (2026-12-11) and the other twenty dialogue sets of all nine dialogue parts
 * (2026-12-15). Kept beside the set files instead of inside them: a set's content hash binds its blind review, and this
 * line is screen copy, not exam content. One entry per set key, one line per turn, in turn order; the turn's goal
 * itself is the set's `rubric.contentPoints[k]`. A set without an entry here still runs live; its steps show no line.
 *
 * Each line says what to do in the step, never how to say it in German: no German phrase, no sample answer, no grader
 * note of the content point. The follow-up sets (S4 "rueckfragen") stay general, since the live partner words its
 * questions about the candidate's own presentation.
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
  "ai/a1-s3-dialog/friseurtermin": [
    s("Sagen Sie, was Sie möchten, und bitten Sie um einen Termin.", "Ne istediğinizi söyleyin ve bir randevu isteyin.", "Say what you want and ask for an appointment.", "Diga qué quiere y pida una cita.", "قل ما تريد واطلب موعدًا."),
    s("Wählen Sie einen Termin, der Ihnen passt, oder schlagen Sie einen anderen vor.", "Size uyan bir saati seçin ya da başka bir zaman önerin.", "Choose a time that suits you, or suggest another one.", "Elija una hora que le venga bien o proponga otra.", "اختر موعدًا يناسبك، أو اقترح موعدًا آخر."),
    s("Sagen Sie Frau Schulz Ihren Namen.", "Bayan Schulz'a adınızı söyleyin.", "Tell Ms Schulz your name.", "Dígale su nombre a la señora Schulz.", "أخبر السيدة شولتس باسمك."),
    s("Fragen Sie, ob Sie mit Karte bezahlen können.", "Kartla ödeyip ödeyemeyeceğinizi sorun.", "Ask whether you can pay by card.", "Pregunte si puede pagar con tarjeta.", "اسأل هل يمكنك الدفع بالبطاقة."),
  ],
  "ai/a1-s3-dialog/nachbarin-urlaub": [
    s("Bitten Sie Frau Hoffmann, Ihre Blumen zu gießen und Ihre Post zu nehmen.", "Bayan Hoffmann'dan çiçeklerinizi sulamasını ve postanızı almasını rica edin.", "Ask Ms Hoffmann to water your flowers and take in your post.", "Pídale a la señora Hoffmann que riegue sus flores y recoja su correo.", "اطلب من السيدة هوفمان أن تسقي زهورك وأن تأخذ بريدك."),
    s("Sagen Sie, wann Sie Frau Hoffmann den Schlüssel bringen.", "Anahtarı Bayan Hoffmann'a ne zaman getireceğinizi söyleyin.", "Say when you bring Ms Hoffmann the key.", "Diga cuándo le lleva la llave a la señora Hoffmann.", "قل متى ستحضر المفتاح للسيدة هوفمان."),
    s("Sagen Sie, wohin und mit wem Sie in Urlaub fahren.", "Tatile nereye ve kiminle gideceğinizi söyleyin.", "Say where you are going on holiday and with whom.", "Diga adónde va de vacaciones y con quién.", "قل إلى أين ستسافر في عطلتك ومع من."),
    s("Sagen Sie Frau Hoffmann Ihre Handynummer.", "Bayan Hoffmann'a cep telefonu numaranızı söyleyin.", "Tell Ms Hoffmann your mobile number.", "Dígale a la señora Hoffmann su número de móvil.", "أخبر السيدة هوفمان برقم هاتفك المحمول."),
  ],
  "ai/a1-s3-dialog/pullover-kaufen": [
    s("Sagen Sie, was für einen Pullover Sie suchen.", "Nasıl bir kazak aradığınızı söyleyin.", "Say what kind of pullover you are looking for.", "Diga qué tipo de jersey busca.", "قل ما نوع الكنزة التي تبحث عنها."),
    s("Sagen Sie, welche Größe Sie brauchen.", "Hangi bedene ihtiyacınız olduğunu söyleyin.", "Say what size you need.", "Diga qué talla necesita.", "قل ما المقاس الذي تحتاجه."),
    s("Sagen Sie, welcher Pullover Ihnen gefällt, oder fragen Sie nach einer anderen Farbe.", "Hangi kazağı beğendiğinizi söyleyin ya da başka renk olup olmadığını sorun.", "Say which pullover you like, or ask about another colour.", "Diga qué jersey le gusta o pregunte por otro color.", "قل أي كنزة تعجبك، أو اسأل عن لون آخر."),
    s("Fragen Sie, ob Sie den Pullover zurückbringen können, wenn er nicht passt.", "Kazak olmazsa onu geri getirip getiremeyeceğinizi sorun.", "Ask whether you can bring the pullover back if it does not fit.", "Pregunte si puede devolver el jersey si no le queda bien.", "اسأل هل يمكنك إرجاع الكنزة إذا لم تكن على مقاسك."),
  ],
  "ai/b1-s4-dialog/rueckfragen-1": [
    s("Erzählen Sie ein Beispiel aus Ihrem eigenen Leben zu Ihrem Thema.", "Konunuzla ilgili kendi hayatınızdan bir örnek anlatın.", "Give an example from your own life about your topic.", "Cuente un ejemplo de su propia vida sobre su tema.", "احكِ مثالًا من حياتك الشخصية عن موضوعك."),
    s("Sagen Sie, was Sie bei dem Thema ändern würden, und begründen Sie es.", "Bu konuda neyi değiştirmek istediğinizi söyleyin ve gerekçelendirin.", "Say what you would change about the topic and give a reason.", "Diga qué cambiaría en este tema y explique por qué.", "قل ما الذي ستغيّره في هذا الموضوع واذكر السبب."),
    s("Reagieren Sie auf die andere Sicht und verteidigen Sie Ihre Meinung mit Gründen.", "Farklı görüşe cevap verin ve kendi görüşünüzü gerekçelerle savunun.", "React to the other view and defend your opinion with reasons.", "Reaccione a la otra opinión y defienda la suya con razones.", "ردّ على الرأي الآخر ودافع عن رأيك بالحجج."),
  ],
  "ai/b1-s4-dialog/rueckfragen-2": [
    s("Sagen Sie, was Ihnen an dem Thema am wichtigsten ist, und begründen Sie es.", "Bu konuda sizin için en önemli şeyin ne olduğunu söyleyin ve gerekçelendirin.", "Say what matters most to you about the topic and give a reason.", "Diga qué es lo más importante del tema para usted y explique por qué.", "قل ما الأهم بالنسبة لك في هذا الموضوع واذكر السبب."),
    s("Erzählen Sie von guten oder schlechten Erfahrungen anderer Menschen mit dem Thema.", "Başka insanların bu konudaki iyi ya da kötü deneyimlerini anlatın.", "Talk about other people's good or bad experiences with the topic.", "Hable de las experiencias buenas o malas de otras personas con el tema.", "تحدّث عن تجارب جيدة أو سيئة مرّ بها أشخاص آخرون مع هذا الموضوع."),
    s("Gehen Sie auf die andere Meinung ein und verteidigen Sie Ihre Meinung mit Gründen.", "Farklı görüşe değinin ve kendi görüşünüzü gerekçelerle savunun.", "Respond to the other opinion and defend yours with reasons.", "Responda a la opinión distinta y defienda la suya con argumentos.", "تناول الرأي المختلف ودافع عن رأيك بالحجج."),
  ],
  "ai/b1-s4-dialog/rueckfragen-3": [
    s("Geben Sie einem Freund einen Rat zum Thema und begründen Sie ihn.", "Bir arkadaşınıza bu konuda tavsiye verin ve gerekçesini söyleyin.", "Give a friend advice on the topic and explain why.", "Dé un consejo a un amigo sobre el tema y explique por qué.", "قدّم نصيحة لصديق حول الموضوع واذكر السبب."),
    s("Sagen Sie, ob sich bei dem Thema in Zukunft etwas ändert, und begründen Sie es.", "Bu konuda gelecekte bir şeyin değişip değişmeyeceğini söyleyin ve gerekçelendirin.", "Say whether you think this will change in the future and give a reason.", "Diga si cree que esto cambiará en el futuro y explique por qué.", "قل هل تتوقع أن يتغير شيء في هذا الموضوع مستقبلًا واذكر السبب."),
    s("Erklären Sie Ihren wichtigsten Punkt noch einmal mit anderen Worten und einem Beispiel.", "En önemli noktanızı başka kelimelerle ve bir örnekle yeniden açıklayın.", "Explain your main point again in other words, with an example.", "Explique de nuevo su idea principal con otras palabras y un ejemplo.", "اشرح فكرتك الأهم مرة أخرى بكلمات أخرى ومع مثال."),
  ],
  "ai/b2-s1-dialog/energieberatung-heizkosten": [
    s("Schildern Sie Ihr Problem mit den Heizkosten und fragen Sie, was die Beratung kostet.", "Isınma giderlerinizle ilgili sorununuzu anlatın ve danışmanlığın ücretini sorun.", "Describe your heating cost problem and ask what the advice costs.", "Describa su problema con los gastos de calefacción y pregunte cuánto cuesta el asesoramiento.", "اشرح مشكلتك مع تكاليف التدفئة واسأل عن تكلفة الاستشارة."),
    s("Beschreiben Sie Ihre Wohnung und sagen Sie, wie Sie heizen und lüften.", "Evinizi tarif edin ve nasıl ısıttığınızı ve havalandırdığınızı söyleyin.", "Describe your flat and say how you heat and ventilate it.", "Describa su piso y diga cómo lo calienta y lo ventila.", "صف شقتك وقل كيف تدفئها وتهوّيها."),
    s("Wählen Sie die Beratungsstelle oder den Hausbesuch und begründen Sie Ihre Wahl.", "Danışma merkezi ile ev ziyareti arasında seçim yapın ve gerekçelendirin.", "Choose the advice centre or the home visit and give your reasons.", "Elija entre el centro de asesoramiento y la visita a domicilio y justifique su elección.", "اختر بين مركز الاستشارة والزيارة المنزلية، وعلّل اختيارك."),
  ],
  "ai/b2-s1-dialog/freiwilligenagentur-ehrenamt": [
    s("Erklären Sie, warum und in welchem Bereich Sie sich engagieren möchten.", "Neden ve hangi alanda gönüllü çalışmak istediğinizi açıklayın.", "Explain why and in which area you want to volunteer.", "Explique por qué y en qué ámbito quiere hacer voluntariado.", "اشرح لماذا تريد التطوع وفي أي مجال."),
    s("Sagen Sie, was Sie gut können und ob Sie damit schon Erfahrung haben.", "Neyi iyi yaptığınızı ve bu konuda deneyiminiz olup olmadığını söyleyin.", "Say what you are good at and whether you have experience with it.", "Diga qué se le da bien y si ya tiene experiencia en ello.", "قل ما الذي تجيده وهل لديك خبرة في ذلك."),
    s("Wählen Sie eines der beiden Angebote und begründen Sie Ihre Wahl.", "İki tekliften birini seçin ve gerekçesini söyleyin.", "Choose one of the two offers and give your reasons.", "Elija una de las dos ofertas y justifique su elección.", "اختر أحد العرضين وعلّل اختيارك."),
  ],
  "ai/b2-s1-dialog/weiterbildungsberatung-quereinstieg": [
    s("Beschreiben Sie Ihre jetzige Arbeit und sagen Sie, wohin Sie wechseln möchten und warum.", "Şu anki işinizi anlatın ve hangi alana neden geçmek istediğinizi söyleyin.", "Describe your current job and say which field you want to move into and why.", "Describa su trabajo actual y diga a qué ámbito quiere cambiar y por qué.", "صف عملك الحالي وقل إلى أي مجال تريد الانتقال ولماذا."),
    s("Sagen Sie, welche Erfahrungen Ihnen helfen und was die größte Herausforderung wäre.", "Hangi deneyimlerinizin işe yarayacağını ve en büyük zorluğun ne olacağını söyleyin.", "Say which experience will help you and what the biggest challenge would be.", "Diga qué experiencia le ayudará y cuál sería el mayor reto.", "قل أي خبراتك ستساعدك وما أكبر تحدٍّ ستواجهه."),
    s("Wählen Sie die Umschulung oder den Abendkurs und begründen Sie Ihre Wahl.", "Tam zamanlı yeniden eğitim ile akşam kursu arasında seçim yapın ve gerekçelendirin.", "Choose full-time retraining or the evening course and give your reasons.", "Elija entre la formación a tiempo completo y el curso nocturno y justifique su elección.", "اختر بين التأهيل المهني بدوام كامل والدورة المسائية، وعلّل اختيارك."),
  ],
  "ai/b2-s3-dialog/autofreie-innenstadt": [
    s("Sagen Sie Ihre Meinung zur autofreien Altstadt und begründen Sie sie.", "Eski şehrin araçsız olması konusundaki görüşünüzü söyleyin ve gerekçelendirin.", "Give your opinion on a car-free old town and justify it.", "Dé su opinión sobre un casco antiguo sin coches y justifíquela.", "أبدِ رأيك في جعل المدينة القديمة خالية من السيارات وعلّله."),
    s("Schlagen Sie vor, wie ältere Kunden in Zukunft zu den Geschäften kommen.", "Yaşlı müşterilerin gelecekte dükkânlara nasıl gelebileceğini önerin.", "Suggest how older customers can get to the shops in future.", "Proponga cómo pueden llegar los clientes mayores a las tiendas en el futuro.", "اقترح كيف يمكن للزبائن المسنّين الوصول إلى المتاجر مستقبلًا."),
    s("Schlagen Sie eine Lösung für die Anwohner vor oder begründen Sie, warum keine nötig ist.", "Eski şehirde oturanlar için bir çözüm önerin ya da neden gerekmediğini açıklayın.", "Suggest a solution for the residents, or explain why none is needed.", "Proponga una solución para los residentes o explique por qué no hace falta.", "اقترح حلًا لسكان المدينة القديمة، أو اشرح لماذا لا حاجة إليه."),
    s("Sagen Sie, was Ihnen beim gemeinsamen Vorschlag am wichtigsten ist, und begründen Sie es.", "Ortak öneride sizin için en önemli şeyin ne olduğunu söyleyin ve gerekçelendirin.", "Say what matters most to you in the joint proposal and why.", "Diga qué es lo más importante para usted en la propuesta común y por qué.", "قل ما الأهم بالنسبة لك في الاقتراح المشترك ولماذا."),
    s("Fassen Sie Ihren gemeinsamen Vorschlag für den Stadtrat zusammen oder ergänzen Sie ihn.", "Belediye meclisine sunacağınız ortak öneriyi özetleyin ya da ona ekleme yapın.", "Sum up your joint proposal for the city council, or add to it.", "Resuma su propuesta común para el ayuntamiento o complétela.", "لخّص اقتراحكما المشترك لمجلس المدينة أو أضف إليه."),
  ],
  "ai/b2-s3-dialog/soziales-pflichtjahr": [
    s("Sagen Sie Ihre Meinung zum sozialen Pflichtjahr und begründen Sie sie.", "Zorunlu sosyal hizmet yılı hakkındaki görüşünüzü söyleyin ve gerekçelendirin.", "Give your opinion on a compulsory social year and justify it.", "Dé su opinión sobre el año social obligatorio y justifíquela.", "أبدِ رأيك في سنة الخدمة الاجتماعية الإلزامية وعلّله."),
    s("Reagieren Sie auf dieses Argument und begründen Sie Ihre Sicht.", "Bu argümana cevap verin ve görüşünüzü gerekçelendirin.", "React to this argument and give reasons for your view.", "Reaccione a este argumento y justifique su postura.", "ردّ على هذه الحجة وعلّل وجهة نظرك."),
    s("Sagen Sie, was die jungen Leute verdienen sollen, wer das zahlt und warum.", "Gençlerin ne kazanması gerektiğini, bunu kimin ödeyeceğini ve nedenini söyleyin.", "Say what young people should earn, who pays and why.", "Diga cuánto deberían ganar los jóvenes, quién lo paga y por qué.", "قل كم يجب أن يكسب الشباب، ومن يدفع ذلك، ولماذا."),
    s("Bewerten Sie das freiwillige Jahr mit Bonus als Alternative und begründen Sie es.", "Bonuslu gönüllü yıl alternatifini değerlendirin ve gerekçelendirin.", "Assess the voluntary year with a bonus as an alternative, and say why.", "Valore el año voluntario con bonificación como alternativa y justifíquelo.", "قيّم السنة التطوعية مع المكافأة كبديل، وعلّل رأيك."),
    s("Fassen Sie Ihre gemeinsame Empfehlung für die Regierung kurz zusammen und begründen Sie sie.", "Hükümete ortak önerinizi kısaca özetleyin ve gerekçelendirin.", "Briefly sum up your joint recommendation for the government and why.", "Resuma brevemente su recomendación común para el Gobierno y justifíquela.", "لخّص باختصار توصيتكما المشتركة للحكومة وعلّلها."),
  ],
  "ai/b2-s4-dialog/rueckfragen-1": [
    s("Wählen Sie eine der vorgestellten Möglichkeiten und begründen Sie Ihre Wahl.", "Sunduğunuz seçeneklerden birini seçin ve gerekçesini söyleyin.", "Choose one of the options you presented and give your reasons.", "Elija una de las opciones que presentó y justifique su elección.", "اختر أحد الخيارات التي عرضتها وعلّل اختيارك."),
    s("Reagieren Sie auf den Einwand und halten Sie mit Argumenten und Beispielen dagegen.", "İtiraza cevap verin ve argümanlar ve örneklerle karşı çıkın.", "Respond to the objection and argue against it with examples.", "Responda a la objeción y rebátala con argumentos y ejemplos.", "ردّ على الاعتراض وفنّده بالحجج والأمثلة."),
    s("Fassen Sie Ihre wichtigsten Gedanken kurz zusammen.", "En önemli düşüncelerinizi kısaca özetleyin.", "Briefly sum up your main ideas.", "Resuma brevemente sus ideas principales.", "لخّص أهم أفكارك باختصار."),
  ],
  "ai/b2-s4-dialog/rueckfragen-2": [
    s("Erzählen Sie von Ihren eigenen Erfahrungen mit dem Thema.", "Bu konudaki kendi deneyimlerinizi anlatın.", "Talk about your own experiences with the topic.", "Hable de sus propias experiencias con el tema.", "تحدّث عن تجاربك الشخصية مع هذا الموضوع."),
    s("Schätzen Sie ein, ob Jüngere und Ältere das Thema unterschiedlich sehen, und warum.", "Gençlerin ve yaşlıların konuya farklı bakıp bakmadığını ve nedenini değerlendirin.", "Say whether younger and older people see it differently, and why.", "Valore si jóvenes y mayores lo ven de forma distinta y por qué.", "قيّم هل يرى الشباب وكبار السن الموضوع بشكل مختلف، ولماذا."),
    s("Fassen Sie Ihre wichtigsten Argumente kurz zusammen.", "En önemli argümanlarınızı kısaca özetleyin.", "Briefly sum up your main arguments.", "Resuma brevemente sus argumentos principales.", "لخّص أهم حججك باختصار."),
  ],
  "ai/b2-s4-dialog/rueckfragen-3": [
    s("Nennen Sie den wichtigsten Punkt und begründen Sie, warum er so wichtig ist.", "En önemli noktayı söyleyin ve neden bu kadar önemli olduğunu açıklayın.", "Name the most important point and explain why it matters.", "Diga cuál es el punto más importante y explique por qué.", "اذكر النقطة الأهم واشرح لماذا هي مهمة."),
    s("Sagen Sie, wie wichtig das Thema in Zukunft sein wird, und begründen Sie es.", "Konunun gelecekte ne kadar önemli olacağını söyleyin ve gerekçelendirin.", "Say how important the topic will be in future, and why.", "Diga qué importancia tendrá el tema en el futuro y por qué.", "قل ما مدى أهمية الموضوع في المستقبل، وعلّل رأيك."),
    s("Fassen Sie das Ergebnis Ihres Vortrags in wenigen Sätzen zusammen.", "Sunumunuzun sonucunu birkaç cümleyle özetleyin.", "Sum up the conclusion of your talk in a few sentences.", "Resuma en pocas frases la conclusión de su presentación.", "لخّص نتيجة عرضك في بضع جمل."),
  ],
  "ai/c1-s1-dialog/arbeitsvertrag-rueckfragen": [
    s("Bedanken Sie sich, erklären Sie die Kündigungsfrist und begründen Sie Ihre Bitte um einen späteren Beginn.", "Teşekkür edin, ihbar sürenizi açıklayın ve daha geç başlama isteğinizi gerekçelendirin.", "Say thank you, explain your notice period and why you need a later start.", "Dé las gracias, explique su plazo de preaviso y justifique por qué pide empezar más tarde.", "اشكرها على عرض العمل، واشرح فترة الإشعار، وعلّل طلبك البدء لاحقًا."),
    s("Sagen Sie, ob regelmäßige Dienstreisen für Sie möglich sind.", "Düzenli iş seyahatlerinin sizin için mümkün olup olmadığını söyleyin.", "Say whether regular business trips are possible for you.", "Diga si los viajes de trabajo regulares son posibles para usted.", "قل هل السفر المنتظم في مهام العمل ممكن بالنسبة لك."),
    s("Reagieren Sie auf die Einladung des Teams und nennen Sie einen Tag oder eine Alternative.", "Ekibin davetine cevap verin ve uygun bir gün ya da başka bir seçenek söyleyin.", "Respond to the team's invitation and suggest a day or an alternative.", "Responda a la invitación del equipo y proponga un día o una alternativa.", "ردّ على دعوة الفريق واقترح يومًا مناسبًا أو بديلًا."),
  ],
  "ai/c1-s1-dialog/fachtagung-vortrag-online": [
    s("Stellen Sie sich vor, erklären Sie Ihre Situation und fragen Sie nach Möglichkeiten und der Gebühr.", "Kendinizi tanıtın, durumunuzu açıklayın, seçenekleri ve ücretin durumunu sorun.", "Introduce yourself, explain your situation and ask about options and the fee.", "Preséntese, explique su situación y pregunte por las opciones y la cuota de inscripción.", "عرّف بنفسك، واشرح وضعك، واسأل عن الخيارات المتاحة وعن الرسوم."),
    s("Wählen Sie die Präsentation per Video oder eine Vertretung, oder lehnen Sie beides begründet ab.", "Video sunumu ya da yerinize birinin gelmesini seçin veya ikisini de gerekçeyle reddedin.", "Choose the video or a stand-in, or turn both down with reasons.", "Elija el vídeo o un sustituto, o rechace ambas opciones con argumentos.", "اختر العرض بالفيديو أو من ينوب عنك، أو ارفض الخيارين مع ذكر السبب."),
    s("Sagen Sie, ob Ihre Zusammenfassung im Tagungsband erscheinen soll, und begründen Sie es kurz.", "Özetinizin bildiri kitabında yer alıp almayacağını söyleyin ve kısaca gerekçelendirin.", "Say whether your abstract should appear in the proceedings, and briefly why.", "Diga si su resumen debe aparecer en las actas y explique brevemente por qué.", "قل هل يجب أن يُنشر ملخصك في كتاب أعمال المؤتمر، وعلّل ذلك باختصار."),
  ],
  "ai/c1-s1-dialog/wohnheim-schimmel-beschwerde": [
    s("Schildern Sie das Schimmelproblem und Ihre bisherigen Schritte und verlangen Sie eine schnelle Lösung.", "Küf sorununu ve şimdiye kadar ne yaptığınızı anlatın, hızlı bir çözüm isteyin.", "Describe the mould problem and what you have done, and demand a quick fix.", "Describa el problema del moho y lo que ya ha hecho, y exija una solución rápida.", "صف مشكلة العفن وما قمت به حتى الآن، واطلب حلًا سريعًا."),
    s("Sagen Sie, wann Sie zu Hause sind und ob man Ihr Zimmer ohne Sie betreten darf.", "Ne zaman evde olduğunuzu ve odanıza siz yokken girilip girilemeyeceğini söyleyin.", "Say when you are at home and whether they may enter your room without you.", "Diga cuándo está en casa y si pueden entrar en su habitación sin usted.", "قل متى تكون في البيت، وهل يمكنهم دخول غرفتك في غيابك."),
    s("Reagieren Sie auf den Terminvorschlag und machen Sie einen Gegenvorschlag oder stimmen Sie begründet zu.", "Randevu önerisine cevap verin, karşı öneride bulunun ya da gerekçeyle kabul edin.", "React to the proposed date, and make a counter-proposal or agree with reasons.", "Reaccione a la fecha propuesta y haga una contrapropuesta o acepte con argumentos.", "ردّ على الموعد المقترح، وقدّم اقتراحًا مضادًا أو وافق مع ذكر السبب."),
  ],
  "ai/c1-s4-dialog/anonymisierte-bewerbungen": [
    s("Nehmen Sie Stellung zu anonymisierten Bewerbungen und begründen Sie Ihre Position.", "Anonim başvurular hakkındaki tutumunuzu belirtin ve gerekçelendirin.", "State your position on anonymised applications and justify it.", "Exponga su postura sobre las candidaturas anónimas y justifíquela.", "حدّد موقفك من طلبات التوظيف مجهولة الهوية وعلّله."),
    s("Reagieren Sie auf das Argument von Frau Keller und begründen Sie Ihre Sicht.", "Bayan Keller'in argümanına cevap verin ve görüşünüzü gerekçelendirin.", "React to Ms Keller's argument and give reasons for your view.", "Reaccione al argumento de la señora Keller y justifique su postura.", "ردّ على حجة السيدة كيلر وعلّل وجهة نظرك."),
    s("Schlagen Sie vor, wie sich die Anonymisierung praktisch organisieren lässt.", "Anonimleştirmenin pratikte nasıl organize edilebileceğini önerin.", "Suggest how the anonymising could be organised in practice.", "Proponga cómo organizar la anonimización en la práctica.", "اقترح كيف يمكن تنظيم إخفاء الهوية عمليًا."),
    s("Sagen Sie, ob das Verfahren für alle Stellen gelten soll, und begründen Sie es.", "Yöntemin tüm pozisyonlar için geçerli olup olmaması gerektiğini söyleyin ve gerekçelendirin.", "Say whether the process should apply to all jobs, and why.", "Diga si el procedimiento debe aplicarse a todos los puestos y por qué.", "قل هل يجب تطبيق هذا الإجراء على كل الوظائف، ولماذا."),
    s("Reagieren Sie auf den Vorschlag und formulieren Sie eine gemeinsame Empfehlung.", "Öneriye cevap verin ve ortak bir tavsiye oluşturun.", "React to the proposal and formulate a joint recommendation.", "Reaccione a la propuesta y formule una recomendación común.", "ردّ على الاقتراح وصُغ توصية مشتركة."),
  ],
  "ai/c1-s4-dialog/anwesenheitspflicht-hochschule": [
    s("Nehmen Sie aus Sicht der Studierenden Stellung zur Anwesenheitspflicht und begründen Sie Ihre Position.", "Öğrenciler adına devam zorunluluğu hakkındaki tutumunuzu belirtin ve gerekçelendirin.", "Speaking for the students, state your position on compulsory attendance and justify it.", "En nombre de los estudiantes, exponga su postura sobre la asistencia obligatoria y justifíquela.", "باسم الطلاب، حدّد موقفك من الحضور الإلزامي وعلّله."),
    s("Bewerten Sie das Argument und stimmen Sie zu oder widersprechen Sie höflich.", "Bu argümanı değerlendirin, katılın ya da kibarca itiraz edin.", "Assess the argument, and agree or politely disagree.", "Valore el argumento y muestre su acuerdo o discrepe con cortesía.", "قيّم هذه الحجة، ووافق عليها أو اعترض بأدب."),
    s("Schlagen Sie eine faire Regelung für Studierende mit Job oder Kindern vor.", "Çalışan ya da çocuğu olan öğrenciler için adil bir kural önerin.", "Suggest a fair rule for students who work or have children.", "Proponga una regla justa para los estudiantes que trabajan o tienen hijos.", "اقترح قاعدة عادلة للطلاب الذين يعملون أو لديهم أطفال."),
    s("Erklären Sie, wie sich der Aufwand für Kontrollen vermeiden lässt.", "Kontrol yükünün nasıl önlenebileceğini açıklayın.", "Explain how the work of checking attendance could be avoided.", "Explique cómo se podría evitar el trabajo de control.", "اشرح كيف يمكن تجنّب عبء التحقق من الحضور."),
    s("Reagieren Sie auf den Kompromiss und formulieren Sie einen gemeinsamen Vorschlag für die Kommission.", "Uzlaşma önerisine cevap verin ve komisyon için ortak bir öneri oluşturun.", "React to the compromise and formulate a joint proposal for the committee.", "Reaccione al compromiso y formule una propuesta común para la comisión.", "ردّ على الحل الوسط وصُغ اقتراحًا مشتركًا للجنة."),
  ],
  "ai/c1-s4-dialog/unbezahlte-praktika": [
    s("Nehmen Sie Stellung zu unbezahlten Praktika und begründen Sie Ihre Position.", "Ücretsiz stajlar hakkındaki tutumunuzu belirtin ve gerekçelendirin.", "State your position on unpaid internships and justify it.", "Exponga su postura sobre las prácticas no remuneradas y justifíquela.", "حدّد موقفك من التدريب غير المدفوع الأجر وعلّله."),
    s("Beantworten Sie die Frage von Frau Novak und begründen Sie Ihre Einschätzung.", "Bayan Novak'ın sorusunu cevaplayın ve görüşünüzü gerekçelendirin.", "Answer Ms Novak's question and give reasons for your view.", "Responda a la pregunta de la señora Novak y justifique su opinión.", "أجب عن سؤال السيدة نوفاك وعلّل رأيك."),
    s("Sagen Sie, ob Pflichtpraktika andere Regeln brauchen als Praktika nach dem Abschluss, und warum.", "Zorunlu stajların mezuniyet sonrası stajlardan farklı kurallara ihtiyacı olup olmadığını ve nedenini söyleyin.", "Say whether compulsory internships need different rules from those after graduation, and why.", "Diga si las prácticas obligatorias y las posteriores al título necesitan reglas distintas, y por qué.", "قل هل يحتاج التدريب الإلزامي إلى قواعد مختلفة عن التدريب بعد التخرج، ولماذا."),
    s("Schätzen Sie ein, ob Praktikanten reguläre Stellen ersetzen und was der Verband tun kann.", "Stajyerlerin kadrolu işlerin yerini alıp almadığını ve derneğin ne yapabileceğini değerlendirin.", "Assess whether interns replace regular staff and say what the association can do.", "Valore si los becarios sustituyen puestos fijos y qué puede hacer la asociación.", "قيّم هل يحلّ المتدربون محلّ الوظائف الثابتة، وماذا يمكن للجمعية أن تفعل."),
    s("Fassen Sie Ihre gemeinsame Empfehlung zusammen und begründen Sie sie.", "Ortak tavsiyenizi özetleyin ve gerekçelendirin.", "Sum up your joint recommendation and justify it.", "Resuma su recomendación común y justifíquela.", "لخّص توصيتكما المشتركة وعلّلها."),
  ],
});

/** The step lines of a set, or null when the set has none (its live steps then show no "Now: ..." line). */
export function liveDialogSteps(setKey: string | undefined | null): readonly StepLine[] | null {
  if (!setKey) return null;
  return LIVE_DIALOG_STEPS[setKey] ?? null;
}
