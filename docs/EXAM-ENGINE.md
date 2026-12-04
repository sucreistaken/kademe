# Sınav motoru

Kademe'nin seviye ölçümü nasıl çalışır, hangi seçimler yapıldı, sınırları nerede.
Kod: `src/lib/exam/` (saf, veritabanısız, vitest ile test edilir).

## Model

- **Rasch (1PL) + EAP.** Her sorunun tek parametresi var: zorluk `b` (logit). Öğrencinin
  yeteneği `theta`. Doğru cevap olasılığı `1 / (1 + e^-(theta - b))`.
  EAP tahmini -4..4 arasında 81 noktalı ızgarada hesaplanır (`adaptive.ts: eap`).
  Neden: banka küçük ve kalibre edilmemiş; daha çok parametreli bir model gürültüye uyar.
  EAP, hepsi doğru cevaplarda sonsuza kaçmaz.
- **CEFR bantları** (`cefr.ts`): her seviye 1 logit genişliğinde. Merkezler A1 -2.5,
  A2 -1.5, B1 -0.5, B2 0.5, C1 1.5, C2 2.5; kesim noktaları -2, -1, 0, 1, 2.
  **Bu bir kalibrasyon değil, bir sözleşmedir.** Gerçek öğrenci verisiyle hiç ayarlanmadı.
  A1 bandının altı (theta < -3, `PRE_A1_CUT`) sonuçta A0'dır (Pre-A1, 2026-10-24, aşağıda "Sonuç");
  madde ve görev seçimi A1'de taban yapar (`levelFromTheta`), A0 için madde yazılmaz.
- **Soru zorluğu** seviyesinden gelir: `thetaForLevel(level, EASY|MID|HARD)`, bant
  merkezinin ±0.3'ü.
- **Kısmi puan** (3 boşluktan 2'si doğru) kesirli Bernoulli olarak girer. Gerçek bir
  kısmi puan modeli değil ama tahmini doğru yöne doğru miktarda iter.
- **C-test ağırlığı (2026-10-15).** Bir C-test metni, tek bir süper madde olarak girer:
  ağırlığı `max(1, boşluk / 4)` (`C_TEST_GAPS_PER_WEIGHT = 4`; `adaptive.ts: itemWeight`,
  `observationOf`, `replayResponseOf`). 20 boşluklu bir metin 5 ağırlığındadır. Neden: aynı
  metindeki boşluklar bağımsız değil (aynı okuma, aynı bağlam); her boşluğu ayrı madde
  saymak tahmini olduğundan kesin gösterirdi, tek madde saymak ise 20 boşluklu metni 1
  soruluk ağırlığa indirirdi. `4` bir kalibrasyon değil, gerçek veriyle hiç ayarlanmadı.
  Gerçek veri birikince yerini bir kısmi puan modeli (boşluk başına kategori) almalı.
  Ağırlık yalnız `cTestLevels`, `texts` ya da `relativeTexts` olan bölümde uygulanır (`blueprint.ts: weighsTexts`);
  eski `cTest: true` bölümü ağırlık 1 kalır. Neden: 2026-10-15 öncesi sınavların kayıtlı tahminleri
  ağırlık 1 ile hesaplandı; bir öğretmen tek boşluğu kabul edip `reestimateRun` çalışınca sonuç
  başka bir sebeple kaymamalı. 2026-10-18'den beri aynı ağırlık çoktan seçmeli boşluklu metne
  (11 boşluk: 2.75) ve kelime havuzuna (8 boşluk: 2) da uygulanır.
- **Tahmin tabanı (2026-10-18).** Seçenekli boşluk tahminle de doğru olabilir. Boşluklu metin
  ve kelime havuzu için doğru olasılığı `p = c + (1 - c) * sigma(theta - b)` (`adaptive.ts:
  pWithGuess`, `guessOf`): çoktan seçmeli boşlukta `c = 1/4`, kelime havuzunda `c = 1 / havuzdaki
  kelime sayısı` (bankada 12-13), diğer her madde türünde `c = 0`. `c = 0` iken formül tam olarak
  eski `pCorrect`; eski denemeler bit bit aynı yeniden tahmin edilir. Sıradan çoktan seçmeli
  maddelere (dilbilgisi, okuma, dinleme) taban verilmez: tahmin onlarda düzeltilmez (aşağıdaki
  simülasyon bunun bedelini gösterir).
- **Testlet bağımlılığı** (aynı metne bağlı sorular) yok sayılır; bu, okuma/dinleme
  hassasiyetini olduğundan biraz iyi gösterir.

## Uyarlanabilir seçim

`selectNext`: tahmine en yakın zorluktaki ilk 3 aday arasından rastgele (maruz kalma
kontrolü), sık görülen beceri etiketine küçük ceza. Okuma ve dinlemede birim, metin ya da
kayıttır: bütün soruları sırayla sunulur. Durma: `maxItems`, ya da `minItems` sonrası
`sd <= targetSe`, ya da havuz biter. Durum her istekte kayıtlı cevaplardan yeniden
kurulur (`replay`), istemciye hiç güvenilmez.

Doğrulama sınavında başlangıç tahmini beyan seviyesinin merkezi, seviye tespitinde B1;
ikisinde de sd 1.5 (birkaç cevap önseli aşar).

## Ölçülen doğruluk (simülasyon)

Başlangıç bankası üzerinde, bilinen seviyedeki sanal öğrenciler, her hücre 200 koşu
(2026-09-30). "tam / ±1 seviye (ortalama soru)":

| Bölüm | A1 | A2 | B1 | B2 | C1 | C2 |
|---|---|---|---|---|---|---|
| Dilbilgisi (10-18 soru) | 72/100 | 71/100 | 77/100 | 74/100 | 67/100 | 62/99 |
| Okuma (6-12, testlet) | 62/99 | 60/100 | 69/100 | 66/100 | 63/100 | 59/99 |
| Dinleme (6-9, testlet) | 56/95 | 56/99 | 62/99 | 56/99 | 52/97 | 42/90 |

Tek bir beceri tek başına ~%60-75 tam isabet verir; genel seviye birkaç becerinin alt
medyanı olduğu için daha kararlıdır. Dinleme varsayılanı bu yüzden 12 soruya çıkarıldı.
25 soruluk dilbilgisi bölümü %73-82 tam isabete çıkar.

## Sabit form

Uyarlanabilir kapalıysa `sampleFixedForm` seviye başına istenen sayıda soru çeker
(okuma/dinlemede bütün metinler), kolaydan zora sıralar. Doğrulamada dağılım beyana
göredir (bir alt / beyan / bir üst). Ulaşılmayan planlı sorular 0 puan alır: erken
bitirmek cevaplamaktan kârlı olamaz.

**Gezinme (2026-10-14).** Sabit formlu bir bölüm (planı olan objektif bölüm ve yazma;
konuşma hariç) başlarken `navigable` işaretlenir ve bütün planı tek seferde sunar.
Öğrenci her soruya gidebilir, cevabını değiştirebilir (taslak olarak saklanır) ve soruyu
işaretleyebilir; imleç ve işaretler sunucuda durur. Bölüm yalnızca gözden geçirme
adımından ya da süre dolunca kapanır; o an kaydedilmiş bütün taslaklar puanlanır ve
öğretmenin gidişat grafiği sıra düzeninde yeniden çizilir. Uyarlanabilir bölümler ve
konuşma tek yönlü kalır. Kurallar `src/lib/exam/navigation.ts` içinde, veritabanısız
test edilir.

**C-test düzeni (2026-10-15).** Bir DILBILGISI bölümü `cTestLevels` alabilir (ör.
`["A1","A2","B1","B2","C1","C2"]`): bölüm, listelenen her seviyeden bankadan bir C-test ile
açılır, kolaydan zora. Bankada o seviyede C-test yoksa seviye atlanır. Eski `cTest: true`
hâlâ çalışır ve çapa seviyede tek C-test demektir (`blueprint.ts: cTestLevelsOf`,
`textOpenings`, `isTextOnly`).

**Boşluklu metin ve kelime havuzu (2026-10-18).** Spec
`docs/superpowers/specs/2026-10-18-grammar-cloze-wordbank-design.md`. Bir DILBILGISI bölümü
`texts` alabilir: `{ level, kind: "CLOZE" | "WORDBANK" }` listesi. Varsa `cTestLevels` ve
`cTest` yerine geçer (`blueprint.ts: textPlanOf`). Bölüm önce boşluklu metinlerle, sonra kelime
havuzlarıyla açılır, her tür kolaydan zora. Puanlama boşluk başına değişmedi (doğru boşlukların
oranı). Eski sınavlar kayıtlı yapılandırmasını (ve davet edilmiş öğrenci `blueprint_snapshot`'ını)
korur; C-testler bankada ACTIVE kalır.

**Seviye kontrolünde dilbilgisi boşluklu metindir (2026-10-26).** Sahip, seviye kontrolünün en çok
kullanacakları sınav olduğunu ve dilbilgisinin yerleştirmedeki gibi doğrudan metin üzerinde boşluk
doldurularak ölçülmesini istedi (12 tek cümle yerine). Bölüm `relativeTexts` alır (yalnız DILBILGISI):
`{ offset: -2..2, kind: "CLOZE" | "WORDBANK" | "OPEN" }` listesi. Her metnin seviyesi çapadan hesaplanır:
`shiftLevel(çapa, offset)`; çapa doğrulamada beyan edilen seviye, yerleştirmede (ve beyansız doğrulamada) B1
(`blueprint.ts: anchorLevel`). Ölçeğin ucundan taşan offset uca katlanır (`resolveDistribution` gibi) ve aynı
tür ve seviyeye düşen girdiler bir kez sunulur; sıra `texts` ile aynıdır (boşluklu metin, kelime havuzu, açık
boşluk; her tür kolaydan zora), `textPlanOf` hesaplar. `texts` ile birlikte verilemez (şema reddeder; ikisi de
varsa `texts` kazanır). Alanı olmayan eski yapılandırmalar bit bit aynı planlanır (`blueprint-legacy.test.ts`).
Alanı gören yerler: `weighsTexts` (ağırlıklı süper madde), `isTextOnly` ve `textKindsOf` (öğrenci girişi,
ısınma), kapsam denetimi (`bankCoverage`: beyansız doğrulamada altı beyanın birleşimi, yani her seviyede
boşluklu metin ve kelime havuzu ister), yeni sınav sihirbazı (`wizard-model.ts: sectionKind`, `textCount`; metin
sayısı B1 çevresinde sayılır, ucundaki beyan bir eksik alır) ve yapay zekâ sınav oluşturucunun süre
ölçekleyicisi (`exam-config.ts: relativeTextsFor`: süre azalınca önce kelime havuzu, sonra beyandan en uzak
boşluklu metin düşer, beyan en son gider; süre artınca her aralık önce yukarı sonra aşağı genişler, ±2 ile
sınırlı). Zorluk kaydırması (`difficultyOffset`) `texts` gibi bu metinleri kaydırmaz; bu yüzden seviye kaydırma
kapsamından çıkar (`levelShiftScope`: seviye kontrolünde yalnız okuma ve dinleme kayar; davet ekranı
etkilenen bölümleri Okuma, Dinleme diye sayar, `inviteShiftHint`).

Seviye kontrolü şablonu: DILBILGISI 15 dk, sıradan madde yok; çoktan seçmeli boşluklu metin L-1, L, L+1 ve
kelime havuzu L (A1 beyanı: A1, A2 boşluklu metin + A1 kelime havuzu; C2 beyanı: C1, C2 boşluklu metin + C2
kelime havuzu); toplam yine 97 dk. Puanlama yerleştirmedeki metinlerle aynıdır (ağırlık 2.75 ve 2, tahmin
tabanı). Eski dilbilgisi: seviye başına 3 / 6 / 3, yani 12 sıradan madde. Sıradan madde kalmadığı için
dilbilgisinin biçim karışımı (aşağıda, "Biçim karışımı") artık yok; metinler forma hiç çekilmez, her metin
türü kendi havuzundan rastgele seçilir. `pnpm exam:form-timing` seviye kontrolü dilbilgisi (p50 / p95; metin,
puanlanan parça, okunan kelime): A1 3 / 3, 29 / 30, 404 / 448; A2 4 / 4, 40 / 41, 625 / 673; B1 4 / 4, 42 / 43,
739 / 813; B2 4 / 4, 42 / 43, 794 / 869; C1 4 / 4, 41 / 41, 813 / 871; C2 3 / 3, 30 / 30, 602 / 615. Yerleştirme
dilbilgisi 30 dk için 90 / 92 parça ve 1490 / 1570 kelime (dakikada 3 parça, 50-52 kelime); seviye kontrolü B2 ve
C1'de dakikada yaklaşık 2.8 parça ve 53-58 kelime, yani aynı yük. Banka sınırı: boşluklu metin A1, C1, C2'de ve
kelime havuzu A1, A2, C1, C2'de tam üçer tane var, bu üç ardışık formu yinelemesiz doldurur
(`forms.test.ts`: dört form hâlâ tam, üç formdan sonra yineleme beklenir).

Yayınlanmış sınavlar: `ensureTemplateBlueprint` (`server/template-blueprint.ts`) yayınlı şablon sınavının
`mode` ve `config` değerini koddaki şablonla `canonicalJson` ile karşılaştırır (`isCurrentTemplate`); fark
varsa (burada DILBILGISI bölümü değişti) eski sınavı ARCHIVED yapar, güncel şablonu aynı işlemde yayınlar ve
`blueprint.archive` denetim satırı yazar (`template-blueprint.test.ts`: "retires a level check published before
2026-10-26"). Davet edilmiş öğrenciler `blueprint_snapshot` ile gönderildikleri formu korur; veri göçü yok.
Banka güncel şablonu karşılamazsa (beyansız kontrol: her seviyede boşluklu metin ve kelime havuzu) eski sınav
yayınlı kalır ve davet `TEMPLATE_COVERAGE` verir.

Simülasyon (`scripts/simulate-placement.ts`, son tablo, 4000 öğrenci, tohum 2026 / 7, yazma ve konuşma
öğrencinin gerçek seviyesinde): sayılar aşağıda, "Şans kuralıyla genel seviye" maddesinde (A1 ve A2 beyanı).
Aynı `simulateFixedForm` çağrısıyla altı beyan için (tohum 2026 / 7, tahmin eden öğrenci; yazma ve konuşma
gerçek seviyede, şans kuralı açık): beyan bandının merkezindeki öğrenci FAIL: A1 %10.0 / 9.1 (önce 7.9 / 8.3),
A2-C2 %0.6-0.9 (önce 0.2-0.4); beyanın bir altındaki öğrenci %100 FAIL (değişmedi), bir üstündeki %0.0-0.3 FAIL;
birleşik objektif seviye beyan seviyesinde tam isabet %60-66 (önce %49-53; C2 beyanı hariç, orada %98-99), ±1
%99.8-100. Bilmediği boşlukları boş bırakan öğrenci (tahmin etmez) kendi beyanında daha çok FAIL alır: A2-C2
beyanlarında %11.6-14.7 (önce %6.3-8.5), A1'de %10.4 / 10.3 (önce 9.5 / 10.4). Neden: bir metin boşluğunun tahmini
şansla doğru olmayı bekler (tahmin tabanı); boş bırakan öğrencinin doğruları bu beklentinin altında kalır, tahmin
düşük çıkar. Aynı etki yerleştirmede var ("Tabanın etkisi", aşağıda), sıradan maddelerde yoktu. Denenen ama
seçilmeyen (yalnız tohum 2026, A2, B1, C1 beyanı): kelime havuzunu L ve L+1'de (5 metin) ya da L-1, L, L+1'de
(6 metin) vermek bu oranı yalnız yaklaşık 1 puan azalttı (boş: %12.9-13.7), tam isabeti 1-3 puan artırdı ve 15
dakikaya sığmaz; seçilen dört metin kalır.

Hazır şablonlar sabit formdur (2026-10-18). Yerleştirme: DILBILGISI = A1'den B2'ye dört
çoktan seçmeli boşluklu metin, A2, B1, B2 kelime havuzu ve C1, C2'de iki açık boşluklu metin
(`OPEN`, 2026-10-23; öncesinde A1-C2 altı çoktan seçmeli boşluklu metin), 30 dk; A2-C1 okuma ve
A2-B2 dinleme (seviye başına bir metin ya da kayıt); toplam 77 dk. Hızlı seviye taraması: A1-B2 dört boşluklu
metin ve A1-B1 üç kelime havuzu, 25 dk (spec'in başlangıcı 15 dk idi, kapıdan geçmedi; aşağıda).
Okuma süresi varsayımı: boşluklu metin yaklaşık 3.5 dk, kelime havuzu 3 dk, açık boşluklu metin
de 3.5 dk (doğrulanmadı: yazılan boşluk seçmekten yavaş, okunacak seçenek yok), beşe yuvarlanır.
AI oluşturucu şablonu süre oranıyla seçer (`exam-config.ts: examTemplateFor`): süre uyumu puanı
`30 * |log2(şablon dakikası / hedef)|`. Hızlı tarama bu karşılaştırmada hâlâ 15 dakika sayılır
(`MATCH_MINUTES`), bu yüzden beceri söylenmediğinde hızlı tarama ile yerleştirme (77) arasındaki
sınır eskisi gibi yaklaşık 34 dakikadır: 40 dakikalık istek dört becerili yerleştirme biçimini
alır (son inceleme kararı, 2026-10-18). Yeniden ölçeklemede (`exam-config.ts: textsFor`) süre
artınca her tür kendi sayısını süre oranıyla `round` eder ve aralığı önce yukarı sonra aşağı
genişletir. Açık boşluklu metinler boşluklu metinlerle aynı merdivendedir, her seviye kendi türünü
korur (2026-10-23). Süre azalınca bölüm `round(metin * oran)` metin tutar (en az bir): önce kelime
havuzları, sonra merdivenin en düşük metinleri düşer; B2 ve B1 en son gider ve aralığın tepesi
önce kesilmez (hızlı tarama 20 dk: A1-B2 boşluklu metin + A2, B1 kelime havuzu; 15 dk: A1-B2
boşluklu metin; 10 dk: A2-B2). Yeniden ölçeklenmiş formlar simüle edilmedi, yalnız şablonların
kendisi. Eski `cTestLevels` bölümü hâlâ `floor(dakika / 5)`
metin tutar (`cTestLevelsFor`).

Simülasyon ve kapı (`scripts/simulate-placement.ts`, 2026-10-18; seviye başına 4000 sanal
öğrenci, bant içinde düzgün; birleşik objektif seviye). Cevaplar tahminle üretilir: her sıradan
çoktan seçmeli madde (dilbilgisi, okuma, dinleme) `c = 0.25`, boşluklu metin boşluğu 0.25,
kelime havuzu boşluğu `1 / (8 + 4)` (bankadaki 13'lük havuzdan biraz cömert), C-test 0; bir
metnin boşlukları sd 0.5 rastgele metin etkisini paylaşır. Motor sıradan maddelere taban vermez,
boşluklu metin ve kelime havuzuna verir; "tahminde taban yok" satırları tabanı yalnız tahminden
çıkarır (düzeltmenin etkisi). (a) onSET öncesi çoktan seçmeli form (`3c4fd3c^`: yerleştirmede
seviye başına 3 madde + açılışta tek B1 C-test, ağırlık 1; hızlı taramada seviye başına 4 madde),
(b) bugünkü C-test formu, (c) boşluklu metin bileşimleri. Kapı, A1-C1: (c) tam isabet >= (a) - 2
puan ve ±1 >= (a) - 1 puan; A1'de üst yerleştirme <= (b) + 5 puan (`form-simulation.ts:
gateFailures`). Bir bileşim iki tohumda da (2026 ve 7) geçmeli; geçenlerin en kısası seçilir.
Hücreler "tam / ±1 / üste yerleştirme", %, tohum 2026.

Yerleştirme:

| Form | A1 | A2 | B1 | B2 | C1 | C2 |
|---|---|---|---|---|---|---|
| (a) çoktan seçmeli, onSET öncesi | 0.3 / 40.8 / 99.8 | 6.7 / 89.5 / 93.3 | 31.9 / 98.5 / 68.0 | 63.3 / 99.9 / 35.9 | 83.0 / 100.0 / 10.2 | 62.8 / 100.0 / 0.0 |
| (b) C-test, bugünkü | 6.4 / 93.1 / 93.6 | 34.9 / 99.8 / 65.0 | 66.2 / 100.0 / 33.2 | 84.3 / 100.0 / 12.4 | 84.1 / 100.0 / 3.0 | 58.6 / 100.0 / 0.0 |
| (c) 6 boşluklu metin A1-C2 + 3 kelime havuzu A2-B2, 30 dk | 2.4 / 76.4 / 97.6 | 23.4 / 98.5 / 76.6 | 57.7 / 100.0 / 41.9 | 80.0 / 100.0 / 16.7 | 82.8 / 100.0 / 2.0 | 43.8 / 99.9 / 0.0 |
| (c) aynı, tahminde taban yok | 0.0 / 50.8 / 100.0 | 6.5 / 95.4 / 93.5 | 34.9 / 99.6 / 65.1 | 67.4 / 100.0 / 32.0 | 88.8 / 100.0 / 6.4 | 67.2 / 100.0 / 0.0 |
| (c) aynı, metin başına 14 boşluk (varsayım), 40 dk | 2.8 / 79.7 / 97.2 | 24.0 / 99.0 / 75.9 | 61.0 / 100.0 / 38.6 | 82.0 / 100.0 / 14.9 | 83.2 / 100.0 / 2.3 | 46.7 / 99.9 / 0.0 |
| (c) aynı, tahminde taban yok | 0.2 / 50.8 / 99.8 | 4.8 / 94.4 / 95.2 | 33.6 / 99.6 / 66.4 | 65.9 / 100.0 / 34.0 | 87.4 / 100.0 / 8.6 | 72.3 / 100.0 / 0.0 |
| (c) 6 boşluklu metin + 4 kelime havuzu A2-C1, 35 dk | 2.1 / 77.4 / 97.9 | 21.9 / 98.7 / 78.0 | 59.2 / 100.0 / 40.3 | 82.1 / 100.0 / 14.9 | 82.8 / 100.0 / 2.3 | 46.8 / 99.9 / 0.0 |
| (c) aynı, tahminde taban yok | 0.0 / 52.5 / 100.0 | 6.2 / 95.1 / 93.8 | 35.8 / 99.7 / 64.2 | 68.9 / 100.0 / 30.6 | 87.7 / 100.0 / 7.4 | 70.0 / 100.0 / 0.0 |

Hızlı tarama:

| Form | A1 | A2 | B1 | B2 | C1 | C2 |
|---|---|---|---|---|---|---|
| (a) çoktan seçmeli, onSET öncesi | 2.5 / 41.3 / 97.5 | 11.6 / 70.5 / 88.2 | 28.0 / 87.4 / 70.8 | 44.6 / 93.3 / 51.8 | 52.6 / 99.9 / 37.5 | 82.8 / 99.7 / 0.0 |
| (b) C-test, bugünkü | 64.8 / 99.7 / 35.1 | 75.3 / 100.0 / 17.5 | 69.8 / 100.0 / 15.2 | 75.6 / 99.9 / 7.2 | 60.4 / 100.0 / 2.1 | 27.6 / 98.0 / 0.0 |
| (c) 3 boşluklu metin A2-B2 + kelime havuzu B1, 15 dk | 33.9 / 99.0 / 66.1 | 73.0 / 99.9 / 22.2 | 70.2 / 99.8 / 11.2 | 65.1 / 99.7 / 5.8 | 46.9 / 98.9 / 0.0 | 0.0 / 91.3 / 0.0 |
| (c) aynı, tahminde taban yok | 1.1 / 70.4 / 99.0 | 21.4 / 95.7 / 78.5 | 53.4 / 99.4 / 46.0 | 76.4 / 100.0 / 18.7 | 76.4 / 100.0 / 0.0 | 0.0 / 98.8 / 0.0 |
| (c) aynı, metin başına 14 boşluk (varsayım), 20 dk | 42.8 / 99.3 / 57.2 | 73.0 / 99.9 / 20.9 | 72.2 / 99.9 / 10.8 | 68.6 / 99.8 / 4.8 | 47.9 / 99.1 / 0.0 | 0.0 / 93.5 / 0.0 |
| (c) aynı, tahminde taban yok | 0.6 / 65.5 / 99.4 | 16.4 / 97.7 / 83.6 | 56.6 / 99.6 / 43.0 | 73.5 / 100.0 / 21.9 | 80.5 / 100.0 / 0.7 | 10.0 / 99.6 / 0.0 |
| (c) 4 boşluklu metin A1-B2 + kelime havuzu B1, 20 dk | 51.4 / 99.4 / 48.6 | 71.8 / 99.8 / 22.5 | 73.0 / 99.9 / 11.5 | 68.7 / 99.8 / 4.5 | 46.7 / 99.4 / 0.0 | 0.0 / 90.4 / 0.0 |
| (c) aynı, tahminde taban yok | 3.3 / 83.5 / 96.7 | 25.4 / 97.1 / 74.5 | 53.9 / 99.6 / 45.2 | 79.5 / 100.0 / 16.3 | 72.9 / 100.0 / 1.8 | 14.3 / 98.3 / 0.0 |
| (c) 3 boşluklu metin A2-B2 + kelime havuzu A2, B1, 20 dk | 49.8 / 99.6 / 50.2 | 72.6 / 99.9 / 21.3 | 72.9 / 100.0 / 11.6 | 71.2 / 99.8 / 3.9 | 44.2 / 99.5 / 0.0 | 0.0 / 90.8 / 0.0 |
| (c) aynı, tahminde taban yok | 2.1 / 86.3 / 97.9 | 29.1 / 98.9 / 70.8 | 61.8 / 99.6 / 37.3 | 73.4 / 100.0 / 20.9 | 79.8 / 100.0 / 1.1 | 13.6 / 99.4 / 0.0 |
| (c) 3 boşluklu metin A2-B2 + kelime havuzu A1-B1, 20 dk | 58.9 / 99.8 / 41.1 | 73.0 / 100.0 / 20.7 | 74.2 / 100.0 / 12.4 | 70.0 / 99.9 / 5.3 | 50.8 / 99.7 / 0.0 | 0.0 / 94.1 / 0.0 |
| (c) aynı, tahminde taban yok | 7.0 / 90.1 / 93.0 | 31.4 / 99.1 / 68.5 | 60.4 / 99.6 / 39.1 | 76.2 / 100.0 / 18.5 | 78.1 / 100.0 / 1.1 | 12.3 / 99.4 / 0.0 |
| (c) 3 boşluklu metin A2-B2 + kelime havuzu A2-B2, 20 dk | 53.1 / 99.7 / 46.9 | 74.5 / 99.9 / 19.0 | 74.0 / 100.0 / 11.3 | 71.0 / 100.0 / 4.8 | 54.9 / 99.8 / 0.2 | 6.4 / 97.1 / 0.0 |
| (c) aynı, tahminde taban yok | 3.0 / 84.0 / 97.0 | 25.8 / 99.3 / 74.1 | 62.6 / 99.6 / 37.0 | 75.8 / 100.0 / 18.9 | 83.8 / 100.0 / 1.1 | 20.5 / 99.8 / 0.0 |
| (c) 4 boşluklu metin A1-B2 + kelime havuzu A1, A2, 20 dk | 61.1 / 99.8 / 38.9 | 71.7 / 99.9 / 21.8 | 74.7 / 100.0 / 11.9 | 69.7 / 99.9 / 3.7 | 41.5 / 99.3 / 0.0 | 0.0 / 87.7 / 0.0 |
| (c) aynı, tahminde taban yok | 8.0 / 91.7 / 92.0 | 32.5 / 98.3 / 67.5 | 57.3 / 99.5 / 41.8 | 74.8 / 100.0 / 20.5 | 79.7 / 100.0 / 0.0 | 0.0 / 99.2 / 0.0 |
| (c) 4 boşluklu metin A1-B2 + kelime havuzu A1, B2, 20 dk | 55.4 / 99.6 / 44.6 | 72.6 / 100.0 / 21.9 | 74.5 / 99.9 / 11.1 | 68.0 / 99.9 / 4.3 | 51.0 / 99.3 / 0.0 | 0.0 / 94.0 / 0.0 |
| (c) aynı, tahminde taban yok | 5.5 / 87.8 / 94.5 | 29.3 / 98.3 / 70.7 | 59.2 / 99.8 / 40.1 | 77.2 / 100.0 / 17.7 | 75.7 / 100.0 / 2.5 | 26.2 / 99.5 / 0.0 |
| (c) 4 boşluklu metin A2-C1 + kelime havuzu A1, A2, 20 dk | 53.3 / 99.3 / 46.7 | 72.0 / 99.9 / 21.7 | 73.8 / 100.0 / 11.2 | 67.7 / 99.8 / 3.7 | 47.1 / 99.2 / 0.4 | 10.5 / 94.3 / 0.0 |
| (c) aynı, tahminde taban yok | 1.9 / 71.0 / 98.1 | 15.5 / 94.0 / 84.4 | 41.2 / 99.1 / 58.6 | 70.2 / 99.9 / 28.0 | 83.7 / 100.0 / 4.2 | 40.0 / 99.9 / 0.0 |
| (c) 4 boşluklu metin A2-C1 + kelime havuzu A1, B1, 20 dk | 48.9 / 99.3 / 51.0 | 73.5 / 100.0 / 20.8 | 74.1 / 100.0 / 10.4 | 67.5 / 99.8 / 4.1 | 50.0 / 99.4 / 0.3 | 8.8 / 95.6 / 0.0 |
| (c) aynı, tahminde taban yok | 0.8 / 63.2 / 99.2 | 12.9 / 95.8 / 87.1 | 46.9 / 99.0 / 52.9 | 69.8 / 99.9 / 27.8 | 82.4 / 100.0 / 6.9 | 53.5 / 99.9 / 0.0 |
| (c) 4 boşluklu metin A1, B1-C1 + kelime havuzu A1, A2, 20 dk | 53.7 / 99.4 / 46.3 | 70.8 / 99.9 / 23.5 | 74.9 / 100.0 / 11.3 | 66.3 / 99.8 / 3.5 | 43.8 / 98.9 / 0.1 | 2.8 / 93.0 / 0.0 |
| (c) aynı, tahminde taban yok | 2.4 / 72.0 / 97.6 | 16.3 / 92.3 / 83.7 | 38.9 / 99.2 / 60.8 | 74.1 / 99.9 / 23.8 | 79.6 / 100.0 / 4.8 | 41.8 / 99.7 / 0.0 |
| (c) 3 boşluklu metin A2-B2 + kelime havuzu A1, B1, B2, 20 dk | 51.8 / 99.8 / 48.2 | 74.0 / 100.0 / 19.9 | 73.6 / 100.0 / 11.1 | 69.6 / 99.9 / 5.7 | 56.7 / 99.8 / 0.2 | 6.8 / 97.5 / 0.0 |
| (c) aynı, tahminde taban yok | 2.6 / 86.4 / 97.4 | 28.5 / 99.1 / 71.5 | 62.0 / 99.8 / 37.4 | 78.1 / 100.0 / 16.1 | 77.7 / 100.0 / 1.3 | 21.6 / 99.7 / 0.0 |
| (c) 3 boşluklu metin A2-B2 + kelime havuzu A1, A2, B2, 20 dk | 55.6 / 99.7 / 44.4 | 73.0 / 100.0 / 20.6 | 74.7 / 100.0 / 11.5 | 69.6 / 99.9 / 5.1 | 52.2 / 99.7 / 0.0 | 0.0 / 95.5 / 0.0 |
| (c) aynı, tahminde taban yok | 5.5 / 89.4 / 94.5 | 31.6 / 98.8 / 68.3 | 57.8 / 99.7 / 41.6 | 80.5 / 100.0 / 15.1 | 74.1 / 100.0 / 2.2 | 25.1 / 99.5 / 0.0 |
| (c) 4 boşluklu metin A1-B2 + kelime havuzu A1-B1, 25 dk | 65.7 / 99.9 / 34.3 | 74.0 / 99.9 / 19.4 | 75.3 / 100.0 / 12.1 | 71.0 / 100.0 / 5.7 | 53.4 / 99.8 / 0.0 | 0.0 / 95.0 / 0.0 |
| (c) aynı, tahminde taban yok | 7.2 / 94.5 / 92.8 | 35.3 / 99.1 / 64.7 | 60.9 / 99.8 / 38.6 | 79.6 / 100.0 / 15.7 | 76.5 / 100.0 / 1.0 | 11.8 / 99.5 / 0.0 |
| (c) 5 boşluklu metin A1-C1 + kelime havuzu A1-B1, 30 dk | 66.6 / 99.9 / 33.4 | 74.3 / 100.0 / 19.1 | 78.1 / 99.9 / 9.5 | 72.8 / 100.0 / 4.4 | 54.2 / 99.7 / 0.5 | 13.9 / 97.5 / 0.0 |
| (c) aynı, tahminde taban yok | 3.7 / 88.3 / 96.3 | 21.8 / 97.9 / 78.2 | 48.7 / 99.7 / 51.0 | 70.9 / 99.9 / 27.7 | 84.5 / 100.0 / 5.5 | 49.8 / 100.0 / 0.0 |

Kapı sonucu: yerleştirmede spec'in başlangıcı (6 boşluklu metin + 3 kelime
havuzu, 30 dk) iki tohumda geçti, seçildi. Hızlı taramada 15 dakikalık başlangıç geçmedi (A1'in %66'sı üste,
(b)'de %35; C1 tam %47, sınır %51); 20 dakikalık on iki bileşimden (biri 14 boşluk varsayımı) hiçbiri iki tohumda geçmedi
("3 boşluklu metin A2-B2 + kelime havuzu A1-B1" tohum 7'de geçti, 2026'da A1 üst 41.1 > 40.1);
ilk geçen 25 dakikalık "4 boşluklu metin A1-B2 + kelime havuzu A1-B1" seçildi. Metin başına 14
boşluk satırları varsayımdır: bankada 11 boşluklu metinler var. İkinci bir B1 boşluklu metni
`texts` ile ifade edilemez (tür ve seviye başına bir metin), denenmedi.

**Açık boşluklu metin yerleştirmede (2026-10-23).** Bankada B2, C1 ve C2'de üçer açık boşluklu
metin var (9-11 yazılan boşluk, tahmin tabanı yok). `scripts/simulate-placement.ts` iki bileşimi
aynı kapıyla denedi (simülasyonda açık boşluklu metin 10 boşluk): (a) C1 ve C2 çoktan seçmeli
boşluklu metinlerin yerine açık boşluklu metin, aynı 30 dk; (b) bugünkü forma C1 ve C2 açık
boşluklu metin eklemek (40 dk). İkisi de iki tohumda geçti; (a) aynı sürede geçtiği için seçildi.
Tohum 2026 (tam / ±1 / üste, %):

| Form | A1 | A2 | B1 | B2 | C1 | C2 |
|---|---|---|---|---|---|---|
| önceki: 6 boşluklu metin A1-C2 + 3 kelime havuzu A2-B2, 30 dk | 2.4 / 76.4 / 97.6 | 23.4 / 98.5 / 76.6 | 57.7 / 100.0 / 41.9 | 80.0 / 100.0 / 16.7 | 82.8 / 100.0 / 2.0 | 43.8 / 99.9 / 0.0 |
| (a) 4 boşluklu metin A1-B2 + 3 kelime havuzu + açık C1, C2, 30 dk | 2.6 / 79.3 / 97.4 | 24.4 / 98.7 / 75.5 | 60.1 / 100.0 / 39.6 | 82.7 / 100.0 / 13.9 | 82.0 / 100.0 / 2.8 | 48.8 / 100.0 / 0.0 |
| (b) 6 boşluklu metin + 3 kelime havuzu + açık C1, C2, 40 dk | 2.5 / 79.0 / 97.5 | 24.3 / 99.3 / 75.7 | 59.6 / 100.0 / 40.0 | 82.3 / 100.0 / 14.4 | 83.8 / 100.0 / 2.5 | 54.9 / 100.0 / 0.0 |

Tohum 7'de (a) A1 2.5 / 79.3 / 97.5, C1 84.0 / 100.0 / 2.2, C2 48.8 / 99.9 / 0.0; geçti.
`pnpm exam:form-timing` yerleştirme dilbilgisi (p50 / p95): önceki 9 metin, 91 / 93 puanlanan
parça, 1577 / 1632 okunan kelime; (a) 9 metin, 89 / 92 parça, 1453 / 1513 kelime; (b) 11 metin,
111 / 114 parça, 1901 / 1958 kelime (önceki 30 dakikanın oranıyla yaklaşık 36-37 dk, beşe
yuvarlanınca 40).

Notlar:
- Yerleştirmede A1 ve A2 tam isabetinin düşük olması (a, b ve c'de) okuma ve dinleme maddelerinde
  tahmin yüzündendir: motor onlara taban vermez, şanslı tahmin öğrenciyi yukarı iter. Bu,
  C-test formunda da vardı; tahminsiz eski simülasyon (A1 %70) bunu göstermiyordu.
- Duyarlılık (`ITEM_GUESS=0`, sıradan maddeler tahminsiz, metin tahmini aynı): yerleştirmede
  seçilen form kapıyı az farkla geçemez (A1 üst %35.1 > %34.6 ve tohum 7'de %35.2 > %34.3; tohum
  7'de C1 tam %66.3 < %66.5); yalnız 14 boşluk varsayımı (40 dk) iki tohumda geçer. Hızlı taramada
  25 dk tohum 7'de C1 tam %52.4 < %53.4 ile kalır; 30 dk "5 boşluklu metin A1-C1 + kelime havuzu
  A1-B1" iki tohumda geçer. Kapı spec'teki gibi tahminli cevaplarla uygulandı.
- Tabanın etkisi: tabansız tahminde hızlı taramanın 15 dakikalık formu A1 öğrencisini %99
  üste koyuyor, tabanla %66; yerleştirmede A1 ±1 %51'den %76'ya çıkıyor.
- C2: yerleştirmede tam isabet %59'dan (b) %44'e düştü; hızlı taramada en zor metin B2 olduğu
  için C2 öğrencisi hep C1'e yerleşir (tam %0, C-test formunda %28; ±1 %95). Kapı C2'yi ölçmez.
- Yalnız Rasch modeli, metin etkisi ve tahmin varsayımı; gerçek öğrenci verisi yok.
Mevcut sınavlar kayıtlı yapılandırmasını korur: yeni şekil için okul şablondan yeni sınav açar.

## Sınav turu eklemeleri (2026-10-23)

**Görülen soruları kaçınma (avoid / maruz kalma).** Aynı öğrenci (kuruluş içinde e-posta, büyük
küçük harf fark etmez) başka bir sınavda yeniden gelirse yeni form daha önce gördüğü sorulardan
kaçınır. `server/exam-exposure.ts: seenBy`, öğrencinin diğer sınavlarındaki bütün `item_responses`
satırlarından `Avoid` (soru ve metin kimlikleri) kurar; e-posta yoksa boş küme döner. `Avoid`
doluyken `sampleFixedForm`, `textOpenings` ve `pickProductive` önce görülmemiş birimi seçer
(`blueprint.ts: freshFirst`; `sampleFixedForm`'da görülmemiş birimler arasında biçimler de karışır,
`textOpenings` ve `pickProductive` biçim karıştırmaz), hepsi görülmüşse en az maruz kalanı (`exposureCount`).
Boş `Avoid` ile açılış metinleri ve yazma / konuşma görevleri eskisiyle bit bit aynıdır; sabit form
2026-10-24'ten beri ilk kez gelen öğrencide de biçimleri karıştırır (aşağıda, "Biçim karışımı";
`blueprint-avoid.test.ts` neyin aynı kaldığını sabitler).
`not_reached` satırlar da sayılır: bölüm kapanırken hem hiç gösterilmemiş planlı soru hem
cevapsız kalmış tek yönlü soru aynı bayrakla yazılır ve satırdan ayırt edilemez; fazladan saymak
yalnızca birkaç soruyu daha atlatır, güvenli taraftır.

**Biçim karışımı (2026-10-24).** Canlı denemeden sonra sahibi soruların hep aynı biçimde göründüğünü
söyledi. Neden: biçim karışımı yalnız dönen öğrencinin çekilişindeydi; ilk kez gelen öğrencinin okuma
ve dinlemesi düz karıştırmaydı, bir seviye çoğu kez yalnız çoktan seçmeliydi. Artık her sabit form
biçimleri karıştırır (`blueprint.ts: mixFormats`). Biçim (`item-format.ts: itemFormatOf`): madde türü,
Ja / Nein ifadesi, boşluklu metin türü, eşleştirme alt türü (yalnız harf: "Anzeige A", "Person B",
"Bild C" ya da açıklamalı resim galerisi; ya da yazılı hedef: başlık, cümle, isim), resim var / yok ve
tick-n (`pick`). Okul bankasında biçim, sabit objektif bölüm başlarken `content`'ten çıkarılır
(`exam-flow.ts: formatsOf`); içeriği bozuk bir madde türüne düşer (`drawFormatOf`), bölümün başlamasını
engellemez. Her seviyede birimler
karıştırılır, aynı biçim kümesine sahip birimler bir grup olur (çoktan seçmeli + doğru/yanlış sorulu
metin bir grup, yalnız çoktan seçmeli metin başka bir grup). Her grup rastgele bir başlangıç alır, k'ıncı
birimi `(k + başlangıç) / boyut^0.75` sırasına girer (`FORMAT_SPREAD`); birimler bu sırayla çekilir. Böylece
her biçim bazı formlarda erken, bazılarında geç gelir, büyük grup küçükten sık gelir, grup içinde sıra
karıştırmadır. Düz sıralı dağıtım (0) her grubu ilk turda alırdı: bankada tek metni olan bir biçim, seviye
biçim sayısı kadar metin çektiğinde her forma girerdi (seviye kontrolü A1 dinleme: tek kayıt formların
%100'ünde; ilk denemede sahip bunu kabul etmedi, maruz kalma). Okuma ve dinlemede seviyenin çektiği
birimler tek biçim gösterirse ve en az iki görülmemiş birim bunu ikiye çıkarabiliyorsa bunlardan ilki öne
alınır (`twoFormatsFirst`, `MIN_SECOND_FORMAT_UNITS`). Böyle tek bir birim varsa öne alınmaz: alınsa o
seviyenin her formuna girerdi; maruz kalma ikinci biçimden önce gelir (yönetici kararı, 2026-10-24), o
seviye bazı formlarda tek biçim gösterebilir. Dilbilgisi tek maddeleri yalnız karışır, öne alma yoktur
(seviye kontrolü dilbilgisi 2026-10-26'dan beri yalnız metindir, forma tek madde girmez; bu bölümdeki dilbilgisi
ölçümleri o tarihten öncesidir).
Sayılar ve
seviyeler değişmedi (metin bütün çekilir, sayı dolana kadar); açılış metinleri ve yazma / konuşma görevleri
aynıdır. Dönen öğrencide görülmemiş birimler yine önce gelir, karışım onların içinde yapılır.
Ölçüm (`format-mix.test.ts`, başlangıç bankası, bağlam başına 200 ilk form; yerleştirme ve seviye
kontrolünün altı beyan seviyesi): seviye başına ortalama biçim okumada 2.66'dan 2.84'e, dinlemede
2.32'den 2.58'e; en az iki biçim gösteren seviye okumada %94'ten, dinlemede %85'ten %100'e; bölüm
başına biçim okumada 4.04'ten 4.27'ye, dinlemede 3.79'dan 4.12'ye; seviye kontrolü dilbilgisinde seviye
başına 1.75'ten 1.98'e, iki biçim gösteren seviye %75'ten %98'e. Bir metnin, kaydın ya da maddenin
girdiği en yüksek form payı bağlam başına %31-48 (önce %30-43); test %60'ı aşmasına izin vermez. İki
seviye ortalaması (seviye kontrolü A2 ve B2, B1 dinleme) 2.48'den 2.46 ve 2.45'e iner: tek kayıt çeken,
eşit büyüklükte iki gruplu seviye, beklenen değer düz karıştırmayla aynı (2.5), fark örnekleme. `pnpm
exam:form-timing` yerleştirme dinleme p50 / p95 duyulan kelime 927 / 1198'den 928 / 1162'ye; seviye kontrolü
B1 dinleme 669 / 881'den 718 / 934'e, C1 1153 / 1450'den 1222 / 1456'ya. Tabloyu basmak için:
`FORMAT_MIX_TABLE=1 npx vitest run src/lib/exam/format-mix.test.ts --reporter=verbose`.

**Konuşmada ilk görev resimlidir.** `pickProductive`: ilk sıra `speaking.picture` görevidir
(`PICTURE_TASK_TAG`), sonraki sıralar resimli görevden kaçınır. `Avoid` doluyken ilk sıra görülmemiş
bir resimli görev seçer, hepsi görülmüşse en az maruz kalan resimli görevi; yalnızca o seviyede hiç
resimli görev yoksa herhangi bir göreve düşer. Öğrenci bütün resimli görevleri görmüş olsa bile
ilk görev resimli kalır.

**Kayıt başına dinleme hakkı.** Sınav ayarı (`listening.maxPlays`, 1-3) bütün kayıtlar için tavandır;
bir kayıt kendi `maxPlays` değeriyle bunu düşürebilir, yükseltemez, 1'in altına inmez
(`listening-plays.ts: playsAllowed`). B2 ve üstü bazı kayıtlar bir kez çalar. Bölüm girişi, sınav
ayarı 1'den büyükse ve bölümün çekebileceği seviyeler B2'ye ulaşıyorsa "bazı kayıtlar yalnızca bir
kez çalar" kuralını söyler (`introNeedsMixedPlaysRule`, anahtar `section.ruleLISTENINGMixed`).
Oynatıcı kalan hakkı gösterir.

**Açık boşluklu metin (OPEN).** `texts` içinde `kind: "OPEN"` (beceri etiketi `grammar.open`): öğrenci
her boşluğa bir kelime yazar, seçenek yoktur. Sıra: boşluklu metin, kelime havuzu, açık boşluk; her tür
kolaydan zora. Puanlama diğer yazılan boşluklarla aynıdır (`typedMatches`); bir boşluk birden çok
yazımı kabul edebilir. Doğrulama (`validate.ts`): açık boşlukta `choices` olamaz (`OPEN_CHOICES`) ve
kabul edilen her cevap tek kelime olmalı (`OPEN_ANSWER_NOT_WORD`). Banka düzenleyicisi açık boşluk için
seçenek düğmesini sunmaz; banka listesi ve madde sayfası bu maddeleri "Açık boşluklar (yazılan)" diye
adlandırır.

**Tick-n (çoktan seçmeli, tam n işaret).** `MULTI_CHOICE` içeriğinde `pick`: öğrenci "Kreuzen Sie n
Antworten an" ve `k/n` sayacını görür. `pick` kadar kutu işaretliyken yeni kutu işaretlenmez (`ItemView.tsx:
toggleTick`); işareti kaldırmak her zaman çalışır. Sayaç kısa süre kalın olur ve ekran okuyucuya
"dolu" duyurulur (`exam.pickFull`); kırmızı durum yoktur. Puanlama değişmedi, `pick` yalnızca sunumu sınırlar.

**Ja / Nein ifadesi.** `TFNG` içeriğinde `wording: "JA_NEIN"` Richtig / Falsch / Nicht im Text yerine Ja /
Nein / Text sagt dazu nichts gösterir. Saklanan değerler R / F / NG kalır, bu yüzden puanlama ve eski
kayıtlar etkilenmez. `twoWay` ile birleşebilir (NG yok). Banka madde sayfası bu ifadeyi ve `pick` değerini
gösterir.

**Eşleştirme ve metne yerleştirme ekranı (tur 3, 2026-10-25).** Cevap biçimi (`answer.matches`: satır ->
hedef) ve puanlama değişmedi; yalnız ekran. Sürükle-bırak ve yapışkan harf tepsisi kalktı (kelime havuzu ve
C-testi sürüklemesi `GapItem`'de durur). Her seçim tek bir listeden yapılır (`MatchPicker.tsx`: Radix
açılır pencere içinde `role="listbox"`; oklar, Home, End, yazılan harf, Enter/Boşluk, Esc; kapanınca odak
düğmeye döner). Başka satırda seçili hedefler listenin altına iner, soluk görünür ve nerede olduğunu söyler
("in Lücke 2", "bei Nr. 2"); yine seçilebilir (seçmek taşır). "0 / hiçbirine uymaz" hedefi hiç kullanılmış
sayılmaz (`match-options.ts`). *Metne yerleştirme:* satırları "Lücke 1", "Lücke (1)", "Lücke [1]" olan
eşleştirme maddesinin boşlukları okuma metninde (`PassageBody`) düğmeye dönüşür; metindeki işaret
"(1) ________", "[1] ___" ya da "[Lücke 1]" olabilir (`insertion-gaps.ts: linkInsertion`, tohum bankasının
12 maddesi testle bağlanır). Hepsi bulunamaz ya da belirsizse (tüm satırlar ya da hiçbiri) madde satır başına
bir açılır listeye düşer. Soru sütununda yalnız yönerge ve A-G cümle listesi kalır, kullanılan cümle soluk
görünür ve "-> 2" der; açık bir boşluk varken listeden bir cümleye tıklamak onu o boşluğa koyar. Okuma
bölmesi ile soru sütunu açık listeyi `match-ui.tsx` bağlamı (`MatchUiScope`, ExamRunner'da) üzerinden paylaşır.
*Öteki eşleştirme* (kişi-ilan, başlık, görüş, resim): numaralı satır, altında tek "Seç" düğmesi; ilan
harfleri metindeki kartın başlığıyla gösterilir (`cardTitles`). Doğru/yanlış satırları numaralı, üç parçalı
eşit genişlikte düğme grubudur. İlan kartları dar okuma bölmesinde tek sütundur (`@container`, iki sütun
yalnız 46rem'den geniş metinde). Öğretici (okuma): bir boşluğa tıklar, listeyi açar, cümleyi seçer
(`DemoAction.click.opens`, `DemoState.open`).

**Boşluk konuları.** Boşluklu metin ve kelime havuzu boşluklarına anahtarda (`key.topics`: boşluk
kimliği -> konu kimliği) konu bağlanır; konu kataloğu `topics.ts` içindedir ve her tohum beceri etiketi
ile boşluk konusu orada çözülmek zorundadır (`topics.test.ts`). Hangi boşluğun hangi konuya bağlı olduğu
anahtarda durur ve sınav sırasında tarayıcıya gitmez. Sonuçta öğrenci analizi konu başına yalnızca etiketi ve
sayıları gösterir (bkz. Sonuç); katalogdaki konu kimlikleri (ör. `akkusativ`) analizle birlikte tarayıcıya
gider ve orada liste anahtarı olarak kullanılır, gizli değildir. Biçim konuları ("Boşluklu metin")
öğrencinin çalışabileceği bir konu sayılmaz ve analizden çıkarılır.

**Öğrenci analizi.** Ayrıntı "Sonuç" bölümünde. Panel öğrenci kopyası (`?copy=student`) seviye
gösterilince doğrulama sonucu satırını da basar; öğrenciye giden not yalnızca güçlü yönleri, konu +
gerekçeyi ve sonraki adımı taşır, öğrencinin yanlış biçimi ile doğrusunu (örnekler) taşımaz
(`student-feedback.ts: StudentNote`, `example?: never` ile tipte de engellenir).

**Form zamanlaması.** Sınav saati (üstte ortada) bölümün kalan süresini gösterir. Kalan süre 5 dakikaya
inince ("low", bölüm 10 dakikadan uzunsa) ve 2 dakikaya inince ("last") saatin altında sarı-yumuşak, hiç
yanıp sönmeyen bir bildirim bir kez çıkar; bölüm çalışması başına bir kez gösterilir ve
`sessionStorage`'da (`time-cue.ts`) hatırlanır, sayfa yenilenince tekrarlanmaz. Bölüm girişi, boşluklu
metin türlerinde "metin başına yaklaşık n dakika" der (bölüm süresi / metin sayısı, en az 1).

## Sonuç

`result.ts: computeResult`
- Objektif beceri seviyesi = EAP ortalamasının bandı.
- Yazma/konuşma seviyesi = görevlerin seviyelerinin alt medyanı; her görevin seviyesi
  öğretmen kararı, yoksa AI önerisi.
- Genel seviye = beceri seviyelerinin alt medyanı (öğretmen gerekçeyle değiştirebilir).
- Doğrulama sonucu: PASS / FAIL / INCONCLUSIVE, gerekçe kodlarıyla. Puanlama bekleyen
  ya da yetersiz kanıtlı bölüm varsa INCONCLUSIVE. "Tutma olasılığı" objektif
  bölümlerin hassasiyet ağırlıklı birleşik tahmininden `P(theta >= beyan alt sınırı)`.
- Sonuç, ilgili bir satır her değiştiğinde yeniden hesaplanır; kesinleşince donar.

**A0 (Pre-A1, 2026-10-24).** CEFR Companion Volume'un (2020) A1 öncesi bandı; ekranda ve kâğıtta
"A0 (Pre-A1)". Sonuç seviyeleri `RESULT_LEVELS` (A0-C2, `ResultLevel`); madde, metin, görev seviyesi ve
beyan edilen seviye `CEFR_LEVELS` (A1-C2) kalır. Veritabanında ayrı `result_level` enum'u yalnız sonuç
kolonlarındadır (`exam_results.final_overall`, `overall_override`, `response_gradings.ai_level`,
`final_level`; göç 0027, yalnız tür dönüşümü); `cefr_level` değişmedi, bir madde A0 olamaz.
- Objektif bölüm: tahmin A1 bandının altındaysa (`belowScale`) A0 (`result.ts: objectiveLevel`), iki istisnayla
  A1 tabanında kalır: asgariye ulaşmadan duran (INSUFFICIENT) bölüm, ve cevapları şansın güvenilir biçimde
  üstünde olan bölüm (2026-10-24, ikinci tur: A0 "Almanca göstermiyor" demektir; boşluklar tahminde yanlış
  sayıldığı için birkaç boşluğu doğru doldurup gerisini boş bırakan öğrenci bandın altına düşebilir). Öğretmen
  yine A0 verebilir.
- Şans kuralı (2026-10-24, `chance.ts`; ikinci turda yalnız cevaplanan birimlere geçti): bölümün cevapları saf
  tahminin verebileceğinin güvenilir biçimde üstünde değilse bölüm, bandı ne derse desin A0'dır, gerekçe
  `AT_CHANCE`; öğretmen öğrenci sayfasında test edilen sayıyı (A1-A2'de cevaplanan birimlerin kaçı doğru) ya da
  "boş bırakıldı" görür. Doğru cevap her yerde Almanca kanıtıdır, boşluk hiçbir şeyin kanıtı değildir. Cevap
  birimleri: tek seçimli madde 1 birim (şans 1/seçenek), Richtig/Falsch ifadesi 1/3 (iki yönlüde 1/2), eşleştirme
  çifti 1/sağ sütun, boşluklu metin boşluğu 1/4, kelime havuzu boşluğu 1/havuz, yazılan cevap 0, tick-n kutusu
  doğru/seçenek (biraz cömert, güvenli taraf); birim, içine bir şey yazılmış ya da seçilmişse cevaplanmıştır. Saf
  tahminde cevaplanan birimler içindeki doğru sayısının beklentisi şansların toplamı, varyansı p(1-p) toplamı;
  `doğru <= beklenen + 2.054 * sd` (tek yönlü %98; hiç cevaplanan birim yoksa kendiliğinden) ise şanstan iyi
  değildir. Bölüm şans düzeyindedir, eğer HEM A1-A2 maddelerinde cevaplanan birimler HEM de bölümün bütün
  cevaplanan birimleri şanstan iyi değilse (B1 ve üstündeki doğrular da sayılır) ve bölüm en az 16 A1-A2 birimi
  sunmuşsa (cevaplanmış olsun olmasın). Hiçbir şey cevaplanmamış bölüm, seviyesi ne olursa olsun en az 8 sunulan
  birimle şans düzeyindedir. Neden A1-A2 ve 16: gerçek bir A1 öğrencisi B1-C2 malzemede de şansa yakındır,
  tek kısa A1/A2 metni (bankada 3-10 birim) A0'ı A1'den ayıramaz. Yerleştirme dilbilgisi 30, hızlı tarama 38
  A1-A2 birimi sunar; yerleştirmede okuma ve dinleme (tek A2 metni ya da kaydı) bu kurala yalnız tamamen boşsa
  girer. Seviye kontrolünün bölümleri küçüktür (simülasyonda madde başına bir birimle A1 beyanında 9-12, A2
  beyanında 7-9 A1-A2 birimi); gerçek bankada Richtig/Falsch ve eşleştirme maddeleri birden çok birim sayar.
  Yalnız dilbilgisi 2026-10-26'dan beri A1 ve A2 beyanında 30 A1-A2 birimi sunar (A1 ve A2 boşluklu metin 22 birim,
  kelime havuzu 8; A2 beyanında B1 metni sayılmaz) ve kurala girer; eskiden 12 sıradan maddeyle girmezdi.
  `AT_CHANCE`, asgariye ulaşmayan bölümün A1 tabanını da geçer (bölüm yine A0'dır); böyle bir sonuç zaten hiçbir
  zaman kendiliğinden kesinleşmez (eksik kanıt), öğretmene gider. Öğretmen bölüme seviye verirse gerekçe düşer.
- `CHANCE_BELOW_POOLED` (2026-10-24): şans düzeyindeki bir bölüm genel seviyeyi A0'a çekerken birleşik tahmin
  A1 bandında ya da üstündeyse (`pooled >= -3`) sonuç bu inceleme gerekçesini taşır (`computed.reviewReasons`);
  `isUncertainResult` hem yerleştirmede hem seviye doğrulamada doğrudur, sonuç kendiliğinden kesinleşmez ve
  yayınlanmaz (hızlı taramanın otomatik yayını dahil), öğretmen karar verir; sayfada gerekçe yazar.
- Yazma/konuşma: puanlanabilir Almanca yoksa (boş, Almanca değil) görev A0 olabilir. AI A0'ı yalnız EMPTY
  ya da NOT_GERMAN bayrağıyla ve cevapta hiç Almanca cümle yokken önerebilir; aksi halde A0, A1'e çıkarılır ve
  `A0_RAISED` ile işaretlenir (`grading.ts: guardPreA1`). Almanca cümle denetimi bir sezgidir
  (`hasGermanSentence`: üç ya da daha çok kelimeli bir cümlede İngilizce ya da Türkçe olmayan iki Almanca işaret
  kelimesi), "Almanca var" tarafına yanılır. Boş, görev metni olan, Almanca olmayan ya da birkaç sözcükten ibaret
  cevapta AI çağrılmaz; sabit kural A0 önerir (`grading-rules.ts`, "AI puanlama" bölümü), öğretmen onaylar ya da seçim
  listesinden değiştirir. Eskiden boş cevap `AI_FAILED` idi ve görev seviyesiz kalıyordu; artık A0 önerisi var, yani
  hiç Almanca bilmeyen ve her şeyi boş bırakan öğrenci seviye kontrolünde `INCONCLUSIVE` değil `FAIL` alır
  (`scripts/verify-no-german.ts`, 2026-10-25).
- Genel seviye: aynı alt medyan kuralı, A0 dahil. Doğrulamada A0 her beyanın altındadır (FAIL, aynı
  gerekçe kodları); A1 beyanının "tutma olasılığı" artık `P(theta >= -3)` (önceden A1 için hep 1'di).
- Yerleştirme: A0/A1 kesimi (-3) diğer kesimler gibi sınırda kuralına girer (`NEAR_CUT`, ±0.25; alt aday
  A0), yani -3 çevresindeki sonuç öğretmene gider. A0'ın kendi sınıfı yoktur: önerilen sınıf ilk kurs,
  A1.1 (`placement.ts: recommendedClassOf`, `FIRST_CLASS`); ara seviye A1 altında da A1.1'dir.
- Simülasyon (`scripts/simulate-placement.ts`, tohum 2026 ve 7, 4000): yerleştirme tablolarında hiçbir A1-C2
  hücresi değişmedi; hızlı taramada A1 tam isabet 0.1-0.3 puan düştü (A0'a yerleşen A1 öğrencileri), ±1
  ve kapı kararları aynı. A0 bandındaki (-4 ile -3) öğrenci yerleştirme şablonunda %0 A0 alır (tahminle
  %85'i A2 ve üstü), hızlı taramada %10; hiç Almancası olmayan, yalnız tahmin eden öğrenci (theta -8)
  yerleştirmede %0 (sıradan maddelerde tahmin etmezse %16-18), hızlı taramada %86 A0. Neden: okuma (A2-C1) ve dinleme
  (A2-B2) A1 altını ölçemez, önsel B1 (sd 1.5) ve sıradan maddelerde tahmin tahmini yukarı çeker. Her şeyi
  boş bırakan yerleştirme öğrencisi: dilbilgisi A0 (-3.34), okuma ve dinleme A1 (-2.95, -2.93), birleşik
  -3.13; yazma ve konuşma A0 ise genel A0 ve `NEAR_CUT` ile öğretmene gider. Yukarıdaki sayılar birleşik
  tahminin bandıdır, şans kuralından öncedir.
- Şans kuralıyla genel seviye (aynı betik, son tablo; `computeResult` ile: bölüm seviyeleri, yazma ve konuşma
  öğrencinin gerçek seviyesinde yani doğru karar veren bir değerlendirici, şablonun geçme kuralları ve beyan;
  4000 öğrenci, tohum 2026 / 7). İki davranış: "tahmin" her şeyi cevaplar, "boş" yalnız bildiğini cevaplar.
  Hiç Almancası olmayan öğrenci (theta -8) A0 alır: yerleştirmede tahminle %95.0 / %95.5, boşla %100; hızlı
  taramada tahminle %95.5 / %94.9, boşla %93.8 / %93.6; seviye kontrolü A1 beyanında %99.7 / %99.6 (2026-10-26
  öncesi, dilbilgisi 12 sıradan madde iken: %95.9 / %95.5) ve boşla %100; A2 beyanında tahminle %97.6 / %97.6
  (öncesi yalnız %45.5 / %47.1, hedefi tutmuyordu), boşla %100; doğrulama sonucu %100 FAIL.
  Yanlış A0, A1 bant merkezi ve A1 bandının tamamı: yerleştirmede %0.0, hızlı taramada tahminle %0.8 ve %1.7-1.8,
  boşla %0.0; seviye kontrolünde en çok %0.1 (öncesi %0.4). Beyan merkezinde FAIL: A1 beyanı tahminle %10.0 / %9.1
  (kuralsız %10.8 / %9.8; öncesi %7.9 / %8.3), boşla %10.4 / %10.3 (kuralsız %49.0 / %47.0; öncesi %9.5 / %10.4 ve
  %40.5 / %40.0: cevaplarında Almanca olan bölümü bant A0'ına düşürmeme kuralı sayesinde); A2 beyanı tahminle
  %0.6 / %0.9 ve boşla %14.3 / %13.7 (kuralsız hemen aynı; öncesi %0.2 ve %7.9 / %8.1). Boşla satırlarındaki artış
  metin boşluğunun tahmin tabanından gelir (yukarıda, "Seviye kontrolünde dilbilgisi boşluklu metindir"). Kapı
  tabloları değişmedi. Yerleştirmede tahmin
  eden öğrencinin A0'ı yazma ve konuşmanın A0 olmasına dayanır (yalnız objektif bölümlerle %0.1-0.4). Asgariyi 8
  birime indirmek A2 beyanında tahmin edeni %100 A0 yapar ama A1 beyanının merkezinde FAIL'i %8'den %73'e çıkarır;
  12 birim A2 beyanında bir şey değiştirmez, A1 beyanında FAIL'i %41'e çıkarır (1000 öğrenci, tohum 2026; bu
  denemeler seviye kontrolü dilbilgisi 12 sıradan maddeyken yapıldı); en iyi seçenek bugünkü ayardır. Birinci tur denemeleri (bütün
  bölüm, z ve asgari değişkenleri) ve seçim gerekçesi aynen geçerli: bütün bölüm z 1.645 yerleştirmede A1
  merkezinde %3.5-6.9 yanlış A0 veriyordu; seçilen A1-A2 birimleri, z 2.054, en az 16.

Belirsiz sonuç öğretmene gider (2026-10-18): yazma ve konuşması olmayan bir sınav (ör. hızlı tarama) eskiden
bitince kendiliğinden kesinleşirdi. Artık hesaplanan sonuç sınırda (`NEAR_CUT`, `HIGH_UNCERTAINTY` ya da
üretken beceri farkı) ya da önerilen seviye hesaplanan seviyeden farklıysa (`result.ts: isUncertainResult`)
kesinleşmez, `AWAITING_REVIEW` kalır ve öğretmen karar verir; net sonuç yine kendiliğinden kesinleşir.
Öğretmen nedeni öğrenci sayfasında (sınırda bayrağı ve gerekçeler) ve Bugün listesinde görür; öğrenci bitiş
ekranında sonucun öğretmen tarafından inceleneceğini okur (`awaitingTeacher`, `waitingFor: "REVIEW"`).
Seviye doğrulama sonucunda yerleştirme bayrağı yoktur, davranışı değişmedi.

Öğrenciye analiz verilir, soru verilmez (2026-10-23): öğretmen sonucu yayınlayınca bitiş ekranı ve
`/a/[token]/done/print` bölüm başına doğru/yanlış/boş sayılarını, kaçırılan ve iyi giden konuları
(`student-analysis.ts`, boşluk konuları + `topicOf`, biçim konuları hariç) ve onaylı AI notunu gösterir;
soru metni, seçenek, cevap ve anahtar hiçbir zaman yoktur. Seviyeyi göstermek öğretmenin kararıdır:
`exam_results.level_shown` (yayınlarken kutu, sonradan değiştirilebilir, denetim kaydı); boşsa sınavın
`resultVisibility` değeri belirler. Yazma ve konuşma "öğretmen değerlendirir" satırıdır. Panelde rapor
sayfası iki kopya verir: öğrenci kopyası (`?copy=student`) ve soru soru öğretmen kopyası. AI not taslağı
öğrencinin dilinde yazılır.

### Seviye doğrulama kararı (2026-11-24)

Seviye doğrulamasında (`LEVEL_VERIFICATION`) karar artık yetenek kestirimiyle (theta) verilmez. Neden: nesnel
bölümler geniş bir önselle EAP ile puanlanır ve kolay maddelerde neredeyse tam doğru bir örüntü B2 veya C1
çıkarır (tavan etkisi). Gerçek vaka: A2 beyanı, okuma A1 ve A2 birimlerinde 10,67/11 ("B2"), dinleme hep doğru
("C1"), konuşmada alt medyan A1 çıktığı için sonuç FAIL oldu; öğrenci ve okul B2/C1 harfini gördü. Yerleştirme
(`PLACEMENT`) ve kurs sınavı (`COURSE_TEST`) aynen eskisi gibidir. Kod: `src/lib/exam/verification.ts`
(kurallar), `result.ts` (`verifyClaim`), `verification-view.ts` (ekranlar için "ulaşıldı / ulaşılamadı /
öğretmen incelemesi").

**Nesnel beceri (okuma, dinleme, dilbilgisi)** ham puanla karar verir. Birimler `chance.ts` ile aynıdır (seçmeli
madde başına bir, boşluk başına bir, doğru/yanlış ifadesi başına bir, eşleştirme satırı başına bir). Boş ve
ulaşılamamış birim 0 sayılır. Birimler maddenin seviyesine göre beyana göre gruplanır: altı (beyan-1), beyan
seviyesi, üstü (beyan+1). A1 beyanında "alt" A1'e katlanır, hepsi beyan seviyesindedir; C2'de üst yoktur.
Dilbilgisinde beyan+1 cloze yalnız "üst" kanıtıdır; beyan-1 ve beyan cloze ile kelime bankası karara girer.

| Sonuç | Koşul |
|---|---|
| PASS | (alt + beyan) kazanılan/sunulan >= %60 VE yalnız beyan seviyesi >= %50 |
| BORDERLINE | (alt + beyan) %50-59, ya da (alt + beyan) >= %60 iken beyan seviyesi koruması tutmadı |
| FAIL | (alt + beyan) < %50 |
| INCONCLUSIVE | beyan seviyesinde 4'ten az sunulan birim (`FEW_AT_CLAIM_UNITS`) |

`AT_CHANCE` kuralı (`chance.ts`) yine FAIL'e zorlar. Yüzde karşılaştırmaları ondalık yuvarlama payıyla yapılır
(tam %60 geçer).

**Üretken beceri (yazma, konuşma)**, görevler beyan seviyesinde yazıldığı için görev başına seviyeye bakar
(öğretmenin son seviyesi, yoksa AI seviyesi, `gradingLevel`): tüm görevler >= beyan ise PASS; hepsi beyanın
altındaysa ya da herhangi biri iki veya daha fazla seviye altındaysa FAIL; bir kısmı >= beyan, bir kısmı tam bir
seviye altındaysa SPLIT (otomatik karar yok, öğretmen karar verir). Konuşma kaydı cevap süresi sınırına
ulaştıysa (`media_assets.duration_ms >= answerSeconds*1000 - 1500`, `reachedAnswerCap`) o alıştırma TRUNCATED
sayılır: tek başına FAIL vermez, beceriyi öğretmene gönderir (öğretmen o görevi kendisi onaylamışsa bayrak kalkar).
Not verilmemiş görev varsa `AWAITING_GRADING` (eskisi gibi). `medianLevel` değişmedi; yalnız bu mod dallanır.

**Genel karar (mevcut `PASS / FAIL / INCONCLUSIVE` değerleri, veritabanı enum'u değişmedi):**

Tek bir nesnel bölüm birkaç birimden ibarettir (zor bir cloze metni payı %20 oynatır), bu yüzden nesnel beceriler
birlikte karar verir: tüm nesnel bölümlerin beyan-1 ve beyan birimleri toplanır (havuz) ve aynı eşiklerle
(%60 / beyan seviyesi %50 / %50 altı FAIL) değerlendirilir.

- FAIL: havuz FAIL; ya da iki veya daha fazla nesnel beceri FAIL; ya da bir nesnel bölüm şans düzeyinde
  (`AT_CHANCE`) veya %25'in altında (`CLEAR_FAIL_POOLED`); ya da yazma/konuşma FAIL; ya da öğretmenin beyan altı
  bir beceri düzeyi.
- PASS: havuz PASS ve en fazla bir "zorunlu olmayan" nesnel beceri BORDERLINE, gerisi PASS.
- INCONCLUSIVE (öğretmen incelemesi): geri kalan her şey. Havuz geçerken tek bir nesnel becerinin FAIL olması
  da buraya düşer (gürültü olabilir). SPLIT, TRUNCATED, az birimli beceri, BORDERLINE/SPLIT/TRUNCATED olan zorunlu
  beceri, bekleyen not da. INCONCLUSIVE sonuç kendiliğinden finalize olmaz (`isUncertainResult`), öğrenci
  "öğretmen karar verecek" görür.
- Nedenler: `SKILL_FAIL`, `SKILL_BORDERLINE`, `SKILL_SPLIT`, `TRUNCATED_TAKE`, `FEW_AT_CLAIM_UNITS` (`:BECERI`),
  `REQUIRED_SKILL_BELOW`, `TEACHER_DECISION`.
- Öğretmen kararı kuralları yener: bir beceri düzeyi (`skillOverrides`) >= beyan ise PASS, altındaysa FAIL; "genel
  seviye" değiştirme formu doğrulamada beyan hakkındaki karardır (>= beyan PASS, altı FAIL, neden zorunlu).
- `minSkillOffset`, `minHoldProbability`, `overallAtLeastClaimed` bu modda artık karar vermez (saklı
  taslaklarda durur, şema geriye uyumludur); `requiredSkills` geçerlidir. `holdProbability` hesaplanmaz.
- Theta hesaplanıp saklanır (yörünge grafiği), harf olarak gösterilmez.
- Öğretmene ipucu: tüm nesnel becerilerin beyan+1 birimleri birlikte >= %75 kazanılmış (en az 4 sunulan birim),
  tüm nesnel beceriler PASS ve yazma/konuşma FAIL değilse (kesilmiş bir konuşma kaydı beyan+1 hakkında bir şey
  söylemez) `verification.hint = "ABOVE_CLAIM_POSSIBLE"` ("B1 olabilir, daha yüksek seviyeli bir
  sınav düşünün"). C2 beyanında yoktur.

**Gösterim:** doğrulamada hiçbir ekran harf göstermez. Öğrenci: beceri başına "ulaşıldı / ulaşılamadı" (puan ve
harf yok), genel "seviye doğrulandı / doğrulanamadı / öğretmen karar verecek". Öğretmen ek olarak beceri başına
alt/beyan/üst kazanılan/sunulan puanı, ipucunu ve bayrakları (sınırda, bölünmüş, kesilmiş kayıt) görür.
Yerleştirme ve kurs sınavı ekranları harflerini korur.

**Eşikler bir kabuldür (konvansiyon), standart belirleme (standard setting) sonucu değildir.** %60 / %50 / %75
Goethe'nin A2'yi %60'ta geçirmesinden esinlenmiştir; hiçbir gerçek öğrenci verisiyle ayarlanmadı. Rasch
simülasyonunda (`templates.test.ts`; gerçek veri değil, 1000 öğrenci), yazma/konuşma beyan seviyesinde iken: beyan
seviyesinin tam merkezindeki öğrenci A2 ve üstünde yaklaşık %4 FAIL, %36 öğretmen, %60 PASS; A1 beyanında (daha
kolay seviye yok) %17 FAIL. Bir seviye aşağıdaki öğrencinin nesnel kısmı yaklaşık %5 PASS verir (konuşma ve yazma
da beyanın altındaysa sonuç FAIL olur). Bölüm başına "herhangi bir FAIL, sınav FAIL" kuralı merkezdeki öğrencinin
%26'sını düşürüyordu, havuz bu yüzden var. Gerçek verilerle ayarlanmadan sabit sayılmamalıdır.

Eski sonuçlar: dondurulmuş (FINAL) sonuçların `finalOutcome` ve `finalSkills` alanlarına dokunulmaz. FINAL
olmayanlar `pnpm exam:recompute-verification --confirm-db=<host:port/db> [--dry-run]` ile yeniden hesaplanır
(öncesi/sonrası çıktı, finalize etmez).

## AI puanlama

`grading.ts` (istem, şema, kontroller), `grade-answer.ts` (cevaptan öneriye giden yol; iş de kalibrasyon de bunu
kullanır), `grading-rules.ts` (sayarak karar verilen durumlar), `structure-counts.ts` (dilbilgisi örüntü sayımı):
kriter bazlı öneri (görev, tutarlılık, çeşitlilik, doğruluk; konuşmada akıcılık ve telaffuz). Güvenceler:
- AI yalnızca önerir (`AI_PROPOSED`); nihai seviye öğretmen eylemiyle yazılır.
- Alıntılanan her kanıt cevabın içinde aranır, bulunamayan silinir ve işaretlenir.
- Seviye, görev seviyesinin bir üstüyle sınırlanır (`LEVEL_CAPPED`).
- Nesnel durumlar modele sorulmaz, sabit kuralla A0 önerilir (`grading-rules.ts: ruleVerdict`, `ai_model = 'rule'`,
  AI çağrısı yok, yine `AI_PROPOSED`, öğretmen onaylar): hiçbir şey yazılmamış ya da söylenmemiş (`EMPTY`), cevap
  görev metninin kendisi (üç sözcüklük dizilerin %80'i görevde var, `COPIED_TASK`), cevap Almanca değil (İngilizce,
  Türkçe, İspanyolca işlev sözcükleri ya da Arap yazısı payı %25 ve üstü, Almanca cümle yok, `NOT_GERMAN`), ya da
  en fazla 8 sözcük ve içinde Almanca cümle yok (`TOO_SHORT`; form görevlerinde ve 20 sözcükten kısa asgarili
  görevlerde uygulanmaz, çünkü cevap alan değeridir; form görevinde kopya testi de yoktur, çünkü doğru bir form
  görevdeki etiketleri tekrar eder, bankadaki formlarda mükemmel cevabın %52-67'si). Boş cevap eskiden `AI_FAILED: EMPTY` idi ve bölüm seviyesiz
  kalıyordu (seviye kontrolü `INCONCLUSIVE`); artık A0 önerisi olur (`openGradings`), geç gelen kayıt bunu yeniden açar
  (`reopenGradingForMedia`).
- `TOO_SHORT` modelin değil kodun bayrağıdır: yazılı cevap asgarinin yarısından kısaysa.
- Modelin A0'ı yalnız EMPTY ya da NOT_GERMAN bayrağıyla ve cevapta Almanca cümle yokken geçer; yoksa A1 yapılır ve
  `A0_RAISED` ile işaretlenir. Değerlendirilemeyen kriter (telaffuz) A0 sınırına ve tavana girmez.
- Telaffuz transkriptten ölçülemez: her zaman `assessable: false`.
- Her model çağrısı `ai_runs`'a yazılır (kural önerileri yazmaz, çünkü çağrı yoktur).

**Standartlar ve kalibrasyon (2026-10-25).** Sahibin sorusu: AI yazma ve konuşmayı sabit ölçütlere göre doğru mu
puanlıyor? `src/lib/exam/grading-calibration/` 85 özgün öğrenci cevabı tutar (12 yazma, 6 konuşma görevi, hepsi
başlangıç bankasından; A0'dan C2'ye, ayrıca tuzaklar: konu dışı ama akıcı, ezberlenmiş şablon, çok uzun ama hatalı, kısa
ama mükemmel, görev metni geri yapıştırılmış, tavanı aşan). Her cevabın hedef seviyesi, beklenen bayrakları ve tek satır
gerekçesi vardır; hedefler bağımsız ve kör çalışan üç Opus değerlendiricisiyle de karşılaştırıldı (`blind-ratings.ts`,
%84 tam, %99 bir seviye içinde). `pnpm grading:calibrate -- --label ad [--runs 3 --samples 1 --temperature t]` her cevabı
gerçek model yoluyla (`gradeAnswer`, yani işin kullandığı fonksiyon, veritabanı yazısı yok) N kez koşar ve tam uyum,
bir seviye içinde uyum, hedef seviyeye göre ortalama sapma, tekrar koşuların uyumu, bayrak kesinliği ve kapsamı, A0
hedefli ama A0 olmayan cevaplar ve tavanı aşan öneriler için rapor yazar (`docs/research/grading-calibration-2026-10-25/`).
Hedefler: tam uyum en az %70, bir seviye içinde en az %95, her A0 cevabı A0, tavanı aşan öneri yok, tekrar koşuların
uyumu en az %90. İstem değişirse ya da model değişirse yeniden koşulur; sonuçlar turlara göre `docs/research/grading-calibration-2026-10-25/README.md` içindedir.
Son tur (`gemini-3.6-flash`, 3 koşu): tam uyum %83,5 (kör değerlendiricinin de tuttuğu 71 cevapta %87,8), bir seviye
içinde %100, 17 A0 cevabının hepsi her koşuda A0, tavanı aşan öneri yok, koşular arası uyum %92,2; ilk durum (aynı
sabit küme, eski istem) %49,4 / %96,5 / 10 A0 kaçağı idi. Üretimde tek model cevabı ve sağlayıcının varsayılan
örnekleme ayarı kullanılır: sıcaklık 0 ve üç cevabın medyanı ölçüldü, koşular arası uyumu artırmadı (kalan oynaklık
iki seviye arasında kalan sınır cevaplardadır, öğretmen kararı oradadır). Kalan sapma küçük ve yukarı yönlüdür
(B2 cevaplarının yaklaşık yarısına C1 verir, kör değerlendiricilerin de üçünde C1 dediği cevaplar dahil).
- İstemin ilkeleri (`commonRules`): seviyeler mutlaktır (kolay bir görevi eksiksiz yapmak seviyeyi yükseltmez), hatasız
  basit dil hâlâ basit dildir, şüphede alt seviye, ACCURACY en çok RANGE'in bir üstü, uzunluk seviye değildir,
  ezberlenmiş ya da görev metninden alınmış parçalar sayılmaz, konu dışı metin için TASK_ACHIEVEMENT en çok A1 ama dil
  diğer kriterlerde değerlendirilir, `overallLevel` kriterlerin alt medyanıdır. Seviye başına betimleyiciler Almanca
  yapı ve hata işaretleri taşır (`cefr-descriptors.ts`), her seviye için bir örnek cevap (çapa) vardır; çapalar ne
  bankadaki görevlerde ne kalibrasyon cevaplarındadır.
- Kullanıcı mesajı, modelin yanlış sayamayacağı olguları da taşır: sözcük sayısı (asgarinin yüzdesi), konuşmada
  ölçülen zamanlama ve `structure-counts.ts` ile örüntü sayımı (yan cümle türleri, ilgi cümlesi, Konjunktiv II, Partizip,
  zu-Infinitiv, çift bağlaç, uzun sözcük). Sayımlar yaklaşıktır ve yalnız RANGE'e destektir; kodda seviye belirlemez.

## Başlangıç bankası

`src/db/seed-bank/`: elle yazılmış, özgün Almanca içerik, 402 soru, 42 metin ve kayıt (2026-10-15 sayımı).
Dilbilgisi 162 (18'i C-test: seviye başına 3), okuma 96, dinleme 72, yazma 36, konuşma 36.
C-test'ler her seviyede 15-20 yazılan boşluktur ve 12 yeni metin iş dışı konulardadır.
Bağımsız bir kör çözümde 229 boşlukta 2 eksik kabul bulundu (`andern`, `Einkauf`), düzeltildi;
`hatte`, `keinerlei`, `Freizeitbetätigung` de kabul edilir.
Almanca kontrolünü bir öğretmen yapmadı; bankada "başlangıç içeriği" etiketiyle durur.
`bank-seed.test.ts` sayıları, anahtar geçerliliğini, doğru şık dağılımını ve em-dash
yokluğunu denetler.

## Kurs sınavları (2026-10-28)

Spec: `docs/superpowers/specs/2026-10-28-course-tests-design.md`. Üçüncü sınav türü `COURSE_TEST`: kurs ara sınavı
(Zwischentest A1.1, A2.1, B1.1, B2.1) ve kurs sonu sınavı (Abschlusstest A1, A2, B1, B2), her biri A ve B formuyla.
Kaynak: Campus German öğretmeninin B1 sınavı ve değerlendirme formu; A1-B1 müfredatı Netzwerk neu (.1 = Kap. 1-6),
B2 kitapsız (Goethe/telc B2 listeleri).

- **Seviye tahmini yok.** Rasch/EAP, A0 ve şans kuralı kurs sınavında çalışmaz. Her puanlanan birim (boşluk,
  Richtig/Falsch ifadesi, soru) 1 puandır (`course/units.ts`); yarım puan yok. Bölüm üst sınırı formdaki birim
  sayısıdır, ulaşılmayan ve boş birim 0.
- **Formlar sabittir.** Sorular ve metinler `items.course_form` / `stimuli.course_form` (`B1.1:A`) ve
  `course_order` ile saklanır; bölüm planı bu sıradır, rastgelelik ve tekrar kaçınması yok. Kurs satırları hiçbir
  rastgele çekilişe, banka kapsamına, AI üretimine ya da banka ekranına girmez (`isNull(course_form)`).
  Form davetle atanır: listede A, B, A, B; aynı e-postayla birini görmüş öğrenci diğerini alır; öğretmen zorlayabilir.
- **Yazma ve konuşma** ölçüt puanıyla: yazma İNHALT, WORTSCHATZ, GRAMMATIK 0-3 (en çok 9), konuşma her görevde 5 ölçüt
  0-4; bölüm puanı görev toplamlarının ortalamasının tabanı (en çok 20). AI (`COURSE_RUBRIC`, Almanca) önerir,
  öğretmen onaylar ya da gerekçeyle değiştirir. AUSSPRACHE dökümden ölçülemezse boş gelir ve öğretmen girer.
  Boş görev kuraldan 0, yükleme ya da döküm hatası asla 0 değil.
- **Karar** (`course/result.ts`): eşik `puan >= tavan(yüzde * üst sınır / 100)`. Ara sınav %60 ve İNHALT > 0; kurs
  sonu %65, konuşma %60, İNHALT > 0. Kurs sonunda geçemeyen: %59-65 L.2, %43.75-59 L.1, altı bir alt seviyenin .2'si
  (A1 altı A1.1); yalnız konuşma ya da İNHALT yüzünden kalan L.2 ve "Schwerpunkt". Geçen: ara sınav L.2, kurs sonu
  üst seviyenin .1'i. Sonuç, her üretken puan kararlaşana kadar `AWAITING_REVIEW` kalır, kendiliğinden kesinleşmez.
- **İçerik kontrolü:** her form `course-forms.test.ts` kurallarından ve bağımsız kör çözümden geçer
  (`pnpm bank:blind-export --course all`). Dinleme metni değişirse anahtarı da değişir (`bank:lock-listening`).

## Teil setleriyle yerleştirme (Placement on Teil sets, 2026-12-04)

Plan: `docs/superpowers/plans/2026-12-04-teil-placement.md`. Kod: `src/lib/exam/teil/placement.ts` (kısa parçalar,
rota, stok, anahtar), `placement-estimate.ts` (tahmin, C1 tavanı), `placement-simulation.ts` (simülasyon, kapı).
**Anahtar:** bir yerleştirme daveti yalnız sunucuda `TEIL_PLACEMENT=on` iken ve 25 parçanın her birinde
sunulabilir set varken Teil setlerine gider (`teilPlacementRoute`); aksi halde her davet bugünkü yerleştirmeyi alır.
Karar (kullanıcı, 2026-12-05, sahibin "teil kısımları ayrı olsun, sistem belli olsun" mesajı üzerine): yerleştirme de
Teil sistemine geçer, canlıya çıkışta `TEIL_PLACEMENT=on` verilir. Eski yerleştirme kodda kalır; anahtarı kaldırmak geri
döner. Aşağıdaki ölçümler simülasyondur, gerçek adaylarla izlenecek.

- **Rota.** Dilbilgisi her adaya A1 SB2 + B1 SB2 (kelime havuzu, 23 dk, 20 boşluk). Okuma ve dinleme, o ana kadarki
  havuzlanmış tahminin iki yanındaki iki seviyeden birer kısa parça (`bracketLevels`), yazma ve konuşma tahminin
  seviyesinde (`placementLevelOf`, en fazla C1). Kısa parça tablosu (`TEIL_PLACEMENT_PARTS`) şablondan bir testle
  yeniden türetilir. Süre (parçaların şablon dakikaları) 76-108; bugünkü yerleştirme herkese 77.
- **Konuşma süresi ve giriş ekranı** (entegrasyon, 2026-12-04). Stoktaki resmî konuşma setleri basılı hazırlık
  süreleriyle gelir (B1'de 900 s'ye, C1'de 1200 s'ye kadar). Çekiliş, kendi süreleri (düşünme + cevap + görev başına
  bir dakika, `teilSpeakingMinutes`) parçanın şablon dakikasına sığan setleri seçer (`preferFittingSets`); sığan set
  yoksa herhangi bir sunulabilir seti alır ve bölüm saati çekilen görevi izler. Yazma setlerinin kendi süresi yok.
  2026-12-04 stoğunda her konuşma parçasında sığan set var (A1 Sprechen 1 6/15, Sprechen 2 8/8; A2 13/14, 29/35; B1
  5/5, 10/27; B2 Sprechen 2 23/88; C1 Sprechen 3 1/50), bu yüzden 76-108 gerçek aralık: sihirbaz, davet mesajı
  (en uzun, 108), onay ekranı ve sınav listesi (`estimatedMinutes`) aynı sayıyı söyler. Bölüm girişi ve onay ekranı
  nesnel bölümü soru sayısıyla değil parça sayısıyla duyurur ("2 kısım"): çekilen set şablondan az birim taşıyabilir.
- **Tahmin.** Bölüm başına `eap`, önsel B1 merkezi, sd 1.5 (bugünkü PLACEMENT). Her madde bir gözlem: `b` set
  seviyesinin bant merkezi, ağırlık birim sayısı (10 satırlık eşleştirme 10), tahmin tabanı birim başına şans
  (`chanceUnitsOf`). Boşluklu metin `max(1, boşluk / 2)` (`TEIL_PLACEMENT_GAPS_PER_WEIGHT`): plan bugünkü
  `boşluk / 4`'ü yazmıştı; simülasyonda `/ 2` her seviyede, iki tohumda, tahmin eden ve boş bırakan öğrencide eşit ya
  da daha iyi yerleştirdi, süre aynı. Kalibrasyon değil.
- **Simülasyon** (`pnpm tsx scripts/simulate-placement.ts --teil`): seviye başına 3000 öğrenci, bantlarına yayılmış;
  bir parçanın birimleri ortak bir etki paylaşır (sd 0.5); yerleşen seviye havuzlanmış nesnel tahminin seviyesi, C2
  C1 okunur. Bugünkü yerleştirme `simulateFixedForm` ile, rehber sınavının ayarlarıyla (okuma ve dinleme maddelerine
  ortak etki vermez: karşılaştırmada bugünkünü biraz kayırır). "Tahmin eden": bilmediğini tahminle cevaplar; "boş
  bırakan": yalnız bildiğini cevaplar.

Tam / ±1 seviye / yüksek / düşük, %; son sütun A1-C1 tam ortalaması. Tohum 2026 (tohum 7 en çok 3 puan farklı):

| Form, öğrenci | A0 | A1 | A2 | B1 | B2 | C1 | C2 | Ort. |
|---|---|---|---|---|---|---|---|---|
| Bugün, tahmin eden | 0/15/100/0 | 3/79/97/0 | 24/99/76/0 | 61/100/38/1 | 82/100/15/3 | 83/100/2/14 | 48/100/0/52 | 50.8 |
| Teil, tahmin eden | 18/98/82/0 | 64/100/35/1 | 74/100/20/7 | 77/100/12/11 | 73/100/7/20 | 66/100/0/34 | 0/99/0/100 | 70.7 |
| Bugün, boş bırakan | 13/100/87/0 | 82/100/18/0 | 80/100/9/11 | 78/100/5/17 | 75/100/3/23 | 63/100/0/37 | 33/100/0/68 | 75.4 |
| Teil, boş bırakan | 66/100/34/0 | 81/100/13/7 | 72/100/9/19 | 70/100/6/24 | 67/100/4/30 | 54/99/0/46 | 0/98/0/100 | 68.8 |

Tohum 7, tam: bugün tahmin eden 0, 3, 24, 59, 81, 84, 49 (ort. 49.9); Teil tahmin eden 17, 62, 73, 75, 73, 67, 0
(69.9); bugün boş bırakan 12, 81, 81, 79, 75, 63, 33 (75.9); Teil boş bırakan 66, 78, 72, 71, 66, 55, 0 (68.6).
Teil süresi gerçek seviyeye göre ortalama (en az-en çok): A0 84 (76-88), A1 82 (76-93), A2 83 (76-98), B1 90
(76-108), B2 102 (82-108), C1 102 (86-108), C2 101 (98-108) dakika.

Denenen ayarlar, tahmin eden öğrenci, tam % (tohum 2026; ortalamada parantez tohum 7):

| Ayar | A0 | A1 | A2 | B1 | B2 | C1 | Ort. |
|---|---|---|---|---|---|---|---|
| Plan yazıldığı gibi (boşluk / 4) | 12 | 61 | 72 | 75 | 73 | 65 | 69.1 (68.5) |
| **Varsayılan (boşluk / 2)** | 18 | 64 | 74 | 77 | 73 | 66 | 70.7 (69.9) |
| Dilbilgisi A1 + B2 (/ 4) | 12 | 57 | 72 | 74 | 70 | 64 | 67.5 (67.1) |
| Tahmin tabanı yok (/ 4) | 3 | 31 | 62 | 70 | 73 | 79 | 63.1 (63.6) |
| Boşluk / 1 | 31 | 67 | 74 | 74 | 73 | 68 | 71.4 (70.9) |
| Boşluk / 1, dilbilgisi A2 + B2 (+2 dk) | 20 | 65 | 71 | 74 | 74 | 72 | 71.0 (70.8) |
| Ayar değil, ne olurdu: bölüm önseli sd 2.0 | 40 | 72 | 71 | 72 | 72 | 75 | 72.3 (71.6) |

- **Sonuç.** Tahmin eden öğrencide Teil yerleştirmesi A0-B1'de çok daha isabetli (A1 3 -> 64, A2 24 -> 74), B2'de
  8, C1'de 17 puan geride; plan ayarlarının (hangi parça, kaç seviye, taban, ağırlık) hiçbiri B2/C1 kaybını
  kapatmıyor. Boş bırakan öğrencide bugünkü yerleştirme A1-C1'in her seviyesinde daha isabetli (A1'de 1-3, A2-C1'de
  8-9 puan), yalnız A0'da değil: Teil tahmini tahmin edilen cevabı bekler (taban), boşu yanlış sayar ve öğrenciyi
  aşağı yerleştirir.
- **Neden B2/C1.** Her bölüm aynı geniş önselle başlar ve havuzlama onu üç kez sayar (`poolPosteriors`); Teil
  bölümü bugünkünden az birim taşır (dilbilgisi 20 boşluk = 10 ağırlık), bu yüzden tahmin B1'e doğru çekilir.
  Bölüm önselini genişletmek (son satır) C1'i 75'e çıkarır, B1'i 72'ye indirir; bu plan dışı bir motor kararıdır.
- **Kapı** (plan çatışma 2: A1-C1 tam en az %55, ±1 en çok 1 puan düşük, yüksek yerleştirme en çok 1 puan fazla,
  tam ortalaması en az 5 puan yüksek): tahmin eden öğrencide iki tohumda geçer (`placement-simulation.test.ts`), boş
  bırakan öğrencide geçmez (ortalama 68.8 < 80.4).
- **A0 ve C2.** A0 öğrencinin %17-18'i (tahmin eden) ya da %66'sı (boş bırakan) A0 çıkar (havuzlanmış bant). Şans kuralı
  bir Teil bölümünde, tamamen boş bölüm dışında, karar veremez: hiçbir rota 16 A1-A2 birimi sunmaz (plan çatışma 3).
  C2 öğrenci her zaman C1 okunur.
- **Sadeleştirmeler.** Eşleştirmede şans 1 / (satır + 2), cümle boşluğunda 1 / (boşluk + 1), kelime havuzunda 4 fazla
  kelime; her madde set seviyesinin bant merkezinde. Gerçek adayla doğrulanmadı.

### Ayar turu 2026-12-04: önsel bir kez, boş bırakma, onay aşaması, Goethe benzeri rota

Hedef (sahip): A1-B1 kazancı kalsın, B2/C1 kaybı dursun; ölçüt, A1-C1'in her seviyesinde, iki öğrenci tipinde,
bugünden en çok 2 puan düşük tam yerleştirme, süre en çok yaklaşık 100 dk. **Hiçbir varyant ölçütü tutmadı;
varsayılanlar değişmedi** (motor bugünkü `poolPosteriors` havuzlamasıyla, anahtar kapalı). Varyantlar
`scripts/simulate-placement.ts --teil` tablosunda satır olarak duruyor (simülasyon seçenekleri `pooling`,
`floorsFromBlanks`, `confirm`; motora bağlı değil).

- **Önsel bir kez** (`poolTeilPlacementPosteriors`, placement-estimate.ts): her bölümün kendi kanıtı (sonsal / önsel,
  normal yaklaşım) önselle bir kez çarpılır. Tahmin eden öğrencide A0 18 -> 53, C1 66 -> 78, ama A2 74 -> 70, B1 77 ->
  70, B2 73 -> 70; boş bırakan öğrencide A1 81 -> 68, A2 72 -> 61: üç kez sayılan önsel, boşu yanlış tahmin sayan
  tabanın aşağı itişini tesadüfen dengeliyordu.
- **(c) Boştan taban** (`guessingShare`): bölümde boş birim varsa tahmin tabanı, bilinmeyen birimlerin tahmin edilen
  payıyla (yanlış / (1 - taban) karşısında boş) çarpılır; hiç boş yoksa değişmez. Tahmin eden öğrenci aynı kalır.
- **(a) Onay aşaması**: dinlemeden sonra havuzlanmış tahmin B2 ya da üstündeyse bir seviye yukarı ek kısa parça (C1
  Hören 2, 15 dk); (a') yalnız C1 tahmininde B2 Hören 2 (13 dk).
- **(b) Goethe benzeri çok aşamalı rota**: dilbilgisi tek yönlendirme bloğu (B1 SB2, 15 dk), okuma ve dinleme bugünkü
  gibi, sonra tahmin seviyesinde bir onay bloğu (C1 tahmininde B2 Hören 2, B2 altında A2 Hören 1).

Tam %, tohum 2026; "en kötü" A1-C1'de bugünle en büyük fark, iki tohum ve iki öğrenci tipi üzerinden:

| Varyant | Tahmin eden A0 / A1 / A2 / B1 / B2 / C1 | Boş bırakan A0 / A1 / A2 / B1 / B2 / C1 | En kötü | Süre (ort., B2 / C1) |
|---|---|---|---|---|
| Bugün | 0 / 3 / 24 / 61 / 82 / 83 | 13 / 82 / 80 / 78 / 75 / 63 | | 77 / 77 |
| Teil varsayılan | 18 / 64 / 74 / 77 / 73 / 66 | 66 / 81 / 72 / 70 / 67 / 54 | -17.5 | 102 / 102 |
| Önsel bir kez | 53 / 73 / 70 / 70 / 70 / 78 | 91 / 68 / 61 / 66 / 65 / 70 | -19.8 | 102 / 102 |
| (c) önsel bir kez + boştan taban | 53 / 73 / 70 / 70 / 70 / 78 | 66 / 71 / 72 / 71 / 72 / 79 | -12.0 | 102 / 102 |
| (a) (c) + C1 onayı, B2 ve üstü | 54 / 73 / 70 / 72 / 68 / 82 | 68 / 71 / 72 / 74 / 68 / 83 | -14.3 | 114 / 116 |
| (a') (c) + B2 onayı, C1'de | 53 / 73 / 70 / 70 / 72 / 78 | 67 / 71 / 72 / 71 / 74 / 77 | -10.7 | 104 / 112 |
| (b) çok aşamalı (c ile) | 42 / 75 / 69 / 66 / 74 / 78 | 63 / 75 / 72 / 68 / 78 / 78 | -10.6 | 98 / 104 |

- **Neden tutmuyor.** Teil tahmininin isabeti iç seviyelerde %70 civarında simetrik (yüksek ve düşük hata yaklaşık
  %15'er): üç kısa nesnel bölüm ve bir parçanın birimlerinin paylaştığı etki (sd 0.5) hassasiyeti sınırlıyor.
  Bugünkü yerleştirmenin tahmin eden öğrencideki B2/C1 sayıları yukarı yanlılıktan geliyor (A1'in %97'si, A2'nin
  %76'sı yüksek yerleşir); o yanlılığı kopyalamadan B2'de 80'e varmak bu sürede ölçülmedi. Ek onay bloğu B2 ya da
  C1'i birkaç puan kaldırıyor ama süreyi 104-116'ya çıkarıyor ve diğer seviyeyi düşürüyor.
- **Duyarlılık** (tek tohum, 1500 öğrenci, ayar değil): parça etkisi 0 alınırsa (bugünkü formun varsayımı) (c)
  tahmin edende B2 74, boş bırakanda A1 76; ölçüt yine tutmuyor.
- **Goethe Einstufungstest** (web, 2026-12-04; goethe.de sayfaları doğrudan okunamadı, bilgiler arama özetinden):
  çevrimiçi, çoktan seçmeli okuma ve dilbilgisi/kelime (bazı ülkelerde dinleme), genelde 15-20 dk (ülkeye göre 30-60),
  sonuç A1.2 gibi alt seviye, ardından öğretmenle 5-15 dk görüşme kursu belirler; Letonya sayfası "Adaptiver
  Einstufungstest" diyor, nasıl uyarladığı, madde sayısı, kesim puanları ve C1/C2 işleyişi bulunamadı. Yani Goethe'nin
  kendisi de kesin seviyeyi testle değil test + kısa görüşmeyle veriyor.

## Sonraki adım

Gerçek sınav verisi birikince `b` değerlerini veriden kestirmek (Rasch kalibrasyonu),
kesim noktalarını bilinen seviyedeki öğrencilerle ayarlamak.
