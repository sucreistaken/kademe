# Sınav deneyimi ve bütünlük: sorunlar, mevcut durum, öneriler (2026-12-10)

Tartışma belgesi, henüz karar değil. Kaynaklar: sahibin gerçek öğrenci gözlemi, kod taraması (aşağıdaki dosya
referansları), iki bağımsız ikinci görüş (Fable ve Codex, aynı brief, birbirini görmeden). İkisi çoğu noktada aynı
sonuca vardı; ayrıştıkları yer ayrıca yazıldı.

## 1. Ekran düzeni: iki taraf birden kayıyor

**Sorun:** bilgisayara alışık olmayan ve tabletteki öğrenci, sol metin ve sağ sorular birlikte kayınca kayboluyor.
**Şu an:** tek sayfa kaydırma, bilgisayarda iki sütun (metin 3/5, sorular 2/5). Kısa sütun yalnız ekrana sığıyorsa
yapışkan (`split-layout.ts:51-58`). İki sütun da ekrandan uzunsa ikisi de sayfayla birlikte kayar: sahibin gördüğü tam
bu. 1024 px altında tek sütun, önce metin sonra sorular.
**Öneri:** "yalnız bir taraf hareket eder" kuralı.
- Bilgisayar ve yatay tablet: sayfa ekrana sabit. Solda metin kendi içinde kayar; sağda sorular küçük gruplar halinde
  (1-3 soru) İleri/Geri ile değişir, üstte numaralı soru şeridi (cevaplandı/boş). TOEFL ve bilgisayarlı IELTS böyle.
- Dikey tablet: "Metin | Sorular" sekmesi, ikisi aynı anda değil.
- Teil'den çıkarken "3 soru boş" kontrolü.
**Karar gerekiyor:** bu, 2026-12-10'daki "iç kaydırma alanı yok, tek sayfa kaydırma" kararını tersine çeviriyor.
**Risk:** %200 yakınlaştırma ve ekran klavyesinde sabit yükseklik bozulabilir; gerçek iPad'de denenmeli.

## 2. Bir Teil içinde iki bağlam (Lesen)

**Sorun:** farklı sınavlardan alınan bazı metinlerde bir Teil'de iki bağlam var, öğrenci ikinciyi kaçırıyor.
**Şu an:** bir Teil = bir sayfa; birden fazla metin varsa alt alta bloklar, aralarında yalnız ince çizgi
(`ExamRunner.tsx:987-1040`).
**Öneri:** bu ekran değil içerik modeli sorunu. Kural: bir metin = bir adım. İki bağlamlı Teil "Metin 1/2",
"Metin 2/2" olarak iki adıma bölünür, her biri kendi sorularıyla. Tüm setleri tarayan bir kontrol (birden fazla bağlam
içeren Teil'i listeler) ve sahibin tek tek onayı.
**İstisna:** öğrencinin metinleri karşılaştırdığı eşleştirme görevleri bölünmez.

## 3. Hören: bir Teil'de birden fazla oynatıcı

**Sorun:** CD parçaları ayrı ayrı oynatıcı olarak geliyor; gerçek sınavda tek kesintisiz kayıt var. Öğrenci atlıyor.
**Şu an:** her klip için ayrı oynatıcı, ayrı dinleme hakkı, ayrı "önce soruları okuyun" kapısı
(`ExamRunner.tsx:907-950`, `listening-gate.ts`). Klipleri birleştiren araç yok.
**Öneri:** Teil başına tek "Başlat". Arkada sırayla: okuma süresi, klip 1, (kaynak tekrar diyorsa) tekrar, klip 2...
Duraklatma ve ileri sarma yok. Ekranda "Text 2/4" ve o klibin soruları vurgulu, diğerleri soluk.
- Anlatıcı yok (2026-12-10 kararı korunur): klip geçişi ekranda yazı + kısa sessizlik ile.
- Teknik tercih: sunucuda ffmpeg ile tek dosya + geçiş zamanları. Tarayıcıda oynatma listesi daha ucuz ama iPad'in
  otomatik oynatma kuralları yüzünden riskli.
- Modül başında zorunlu ses kontrolü; bağlantı koparsa o klibin başından devam, kayda düşer.
**Ek risk:** TTS ile seslendirilen çok konuşmacılı metinler tek sesle okunursa zorluk değişir; farklı sesler gerekli.

## 4. Bütünlük uyarıları: sınav ortasında rahatsız etmek

**Sorun:** öksürme, yemek, tuvalet doğal; sürekli "sessiz olun" penceresi deneyimi itici yapıyor.
**Şu an:** canlı uyarılar (`cheat-warning.ts`, `engine.ts:894-914`): telefon, birden fazla yüz, yüz yok, sekmeden
çıkma büyük pencere; ses ikinci olaydan itibaren 6 sn bant; STRICT politikada bakış 6 sn sonra büyük pencere. Modül
geçiş ekranında (`SectionIntro`) gözetim notu yok.
**Öneri (sahiple aynı yönde, üç düzeltmeyle):**
- Canlı kalacaklar yalnız kanıtı bozanlar: kamera kapandı, yüz uzun süre yok, ekran paylaşımı durdu, sekmeden
  çıkıldı. Bunlar "düzeltin" türü teknik uyarı.
- Ses, bakış, telefon: canlı uyarı kalkar, yalnız kayda ve öğretmen zaman çizelgesine düşer.
- Modül geçişinde sakin not: "Önceki bölümde kamera bir süre sizi göremedi. Lütfen sonraki bölümde ekranın karşısında
  kalın. Kayıtlar öğretmen tarafından incelenir." Algılayıcının adı ve eşiği söylenmez (öğrenciye eşiği öğretir).
- Sınav öncesi 5 kutu (telefonu başka odaya koyun, kimseyle konuşmayın, başka uygulama yok, yardım almayın, ara
  kuralı). Biri İngilizce örnek: "Put your phone in another room. If you use or look at a phone, your result can be
  cancelled after review."

**Sahibin önerisinde düzeltilmesi gerekenler:**
1. "Telefona bakarsan sınavın iptal edilir" yazamayız: işaretler otomatik başarısız saymıyor (bağlayıcı karar) ve
   telefon algılama eşiği gerçek kamerada kanıtlanmadı. Doğrusu: "inceleme sonrası iptal edilebilir".
2. "Bu sınavına yansımayacak" diye söz veremeyiz: öğretmen sonradan geçersiz sayabilir. Doğrusu: "öğretmen inceler".
3. 3-5 sn ses tek başına konuşma ya da yardım kanıtı değil; zaten 3,5 sn pencere var. Uyarı değil, kayıt.
**Yeni öneri:** modüller arası resmi ara (süre durur, tuvalet/su). Doğal davranışa yasal bir yer açar.

## 5. Schreiben: klavye mi kağıt mı

**Sorun:** yazarken öğrenci klavyeye bakıyor, duraksıyor; bu kopya gibi görünüyor ve değerlendirmeyi etkiliyor.
**Şu an:** yalnız metin kutusu, umlaut çubuğu, kelime sayacı (`ItemView.tsx:864-886`). Bakış muafiyeti yalnız tuşa
basıldıktan sonraki 2 sn; düşünürken klavyeye bakmak bakış olayı üretir (`signals.ts:149-160`).
**Öneri:** kağıt modu önerilmiyor (iki görüş de aynı fikirde):
- Tek dizüstü kamerası yüzü ve kağıdı birlikte gösteremez; tablette daha kötü.
- Önceden yazılmış not ile dürüst yazı kamerada ayırt edilemez.
- El yazısını okumak ve puanlamak öğretmene ek iş; el yazısı ile daktilo aynı ölçülmüyor.
- "Parmaklarını göremiyoruz" uyarısı, kaldırmak istediğimiz rahatsız etme sorununu geri getirir.
Bunun yerine: Schreiben sırasında bakış algılama kapalı, öğrenciye açıkça "klavyeye bakmak serbest" yazılır,
yapıştırma zaten kayıtlı. Kağıt yalnız öğretmen onaylı istisna (engel, özel durum).
**Not:** sorunun kökü öğrenci değil, bakışı değerlendirmeye karıştıran süreç (madde 7).

## 6. Sprechen: partner soru sormuyor

**Sorun:** senaryolu partner öğrencinin anlayıp karşılık verebileceği soru sormuyor; diyalog gibi hissettirmiyor.
Sınıfta hoca "şimdi soru sor", "özetle" diye yönlendirir.
**Şu an:** üstte "Tur n / N" ve tur noktaları zaten var (`DialogTask.tsx:97-120`). Eksik olan: tura özel talimat
yok, tüm görev için tek kart; partnerin cümlesi ekranda yazmıyor (yalnız ses iki kez başarısız olursa).
**Öneri:**
- Her turun üstünde tek satır "Şimdi ne yapacaksınız" (ör. "Partnerinize bir saat önerin"), adaylar dilinde.
- Partner replikleri her cevaba uyan sorulara çevrilir ("Wann hast du Zeit?", "Was bringen wir mit?").
- Partnerin cümlesi oynarken ekranda da yazsın (A1-B1 için kesin; B2+ için karar).
- Dürüst ad: "yönlendirmeli konuşma"; ölçemediği etkileşim becerisi puanlanmaz.
- Sınırda kalan ya da işaretli öğrenci için öğretmenle 5 dakikalık kısa görüntülü konuşma (kimlik + seviye teyidi).
- Canlı AI partner şimdilik yok: düşük seviye konuşmayı yanlış anlama, gecikme, standart olmayan zorluk.

## 7. "Üçüncü yol": kopyayı yakalamaya değil, adil sonuca odaklanmak

Tek web kamerası ikinci cihazı ya da kadraj dışındaki yardımcıyı göremez; daha fazla algılayıcı bunu çözmez.
1. **Kör puanlama:** dili puanlayan öğretmen videoyu ve işaretleri görmez, yalnız metin ve sesi görür. Bütünlük ayrı
   bir bakışta değerlendirilir. "Bakış kaçınca farklı değerlendiriyoruz" sorunu neredeyse bedavaya kalkar.
2. **Beceriler arası tutarsızlık işareti:** C1 Schreiben ile A2 Sprechen gibi uçurumlar bakıştan çok daha güçlü ve
   açıklanabilir bir sinyal.
3. **Sonuç üç durumdan biri:** kabul / teyit gerekli / ihlal kanıtlandı. Sayısal "kopya puanı" yok, itiraz hakkı var.
4. **Teyit:** "teyit gerekli" olanlara kısa sözlü görüşme (madde 6 ile aynı).
5. **Kademeli sıkılık:** yerleştirme hafif (kopya çeken yalnız zor sınıfa düşer); seviye belgesi sıkı + sözlü teyit.

## Hukuki not
Tam kayıt, yüz ve ses analizi için kişisel veri değerlendirmesi (KVKK/GDPR, veri koruma etki analizi, saklama süresi,
reşit olmayanlar) gerekli; kutu işaretletmek açık rıza yerine geçmez. Kaynaklı CD kayıtlarının kullanım hakkı ayrıca
konu. Hukuk görüşü değildir; avukata sorulmalı.

## Etki / emek sırası
| Sıra | Değişiklik | Etki | Emek |
|---|---|---|---|
| 1 | Kör puanlama + tutarsızlık işareti | çok yüksek | küçük |
| 2 | Canlı uyarıları azalt, 5 kutulu kural ekranı, geçiş notu, modül arası ara | çok yüksek | küçük-orta |
| 3 | Hören: Teil başına tek akış | yüksek | orta |
| 4 | Okuma: tek taraf kayar + bir metin bir adım + boş soru kontrolü | yüksek | orta |
| 5 | Sprechen tur talimatı + soru biçimli replikler; Schreiben'de bakış kapalı | orta-yüksek | küçük-orta |

## Sahibe sorulacak kararlar
1. Okumada iç kaydırma alanına (yalnız metin kayar) izin veriyor muyuz? (eski kararı değiştirir)
2. Modüller arası süre durduran resmi ara olsun mu?
3. Kağıda yazma modu düşsün mü, yalnız istisna mı?
4. Ses, bakış, telefon canlı uyarıları kalksın mı (yalnız kayıt + geçiş notu)?
5. İşaretli / sınırdaki öğrenciye 5 dakikalık öğretmen görüşmesi yapılabilir mi (personel zamanı)?

## Yan bulgu
`candidate.en.json` içindeki `check.mobileBody` hâlâ "tablet ekran paylaşamaz, bilgisayar kullanın" diyor; tablet
2026-12-07'den beri izinli. Metin eski görünüyor.
