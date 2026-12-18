# Kademe - durum ve devir belgesi
Bugün ekranı yeniden yerleşti (canlıda 2026-12-18 16:41 UTC, `main` `725bb805`, yedek `/root/kademe-backups/kademe-20261218-163425.dump`, önceki canlı commit `aba4877b`, göç yok): kullanıcı canlıdaki kalabalık veride "yerleşimi çok kötü" dedi. Solda tek liste (ilk satırı sıradaki iş, tek dolu düğme), her satır aynı üç sütun: kim ve ne, ne gerekiyor, kaç gündür bekliyor; tekrarlayan sarı haplar kalktı. Sağda aynı hizadan başlayan küçük kutular (dikkat isteyenler, süren sınavlar, dolacak linkler, AI hazırlıyor), başlık ve sayı kutunun içinde (`src/components/manager/today-cards.tsx`).
Yönetici paneli sınavın görünümünde (canlıda 2026-12-18 15:43 UTC, `main` `aba4877b`, yedek `/root/kademe-backups/kademe-20261218-153552.dump`, önceki canlı commit `dc361db0`, göç yok; sunucudaki klasör eski bir geri dönüşten dalsız kalmıştı, ilk deneme güncelleyemeyip eski sürüme döndü: site 15:28-15:35 ve 15:35-15:43 arasında iki kez kapalı kaldı; betik artık önce `main`'e geçiyor, olmazsa siteyi hiç kapatmıyor): kullanıcı "aynı format, aynı font, farklı marka dili olmasın, sade dursun". Kararlar: krem zemin (Ekim'deki panel kararı değişti), solda beyaz menü (önce koyu yapıldı, kullanıcı "siyah boğuyor" dedi), akışlara yalnız gerektiği yerde dokunmak. (1) `.brand-theme` (globals.css sonu): aynı jeton adları, sınavın değerleri; giriş ve parola kurma sayfaları da içinde, bütün panel sayfaları birlikte değişti. (2) Bugün: beş sayaç kutusu kalktı, sıradaki iş tek kart, aynı kişi listede ikinci kez yazılmaz, boş bölümler çizilmez. (3) Öğrenciler: Beyan sütunu sınav sütununa girdi, grup raporu tek satır, veri yoksa hap değil düz yazı. (4) Sonuç sayfaları (seviye, Teil, kurs): `ResultHead` ile ad ve sonuç en üstte büyük; beceriler yan sütunda bir kez, kontrol listesi satırında değeriyle. (5) Öğrencinin karşılama, bilgi, kontrol, bitiş ve hata sayfaları ile işe alım adayının sayfaları da aynı görünümde: koyu üst bar, krem zemin.
Sınav ekranları 3. tur (canlıda 2026-12-15 01:26 UTC, `main` `dc361db0`, yedek `/root/kademe-backups/kademe-20261215-012559.dump`, önceki canlı commit `3d5deffb`, göç yok, içerik değişmedi; `09f55dc4` (seçili şık siyah) de bu yüklemeyle canlıya çıktı). (1) Yönerge tek satır: Teil etiketi + görevi söyleyen kısa cümle + "?"; "?" tam yönergeyi, varsa örneğini ve "Einführungsvideo ansehen" düğmesini (bölüm tanıtım videosu) açar. Talimatın içinde içerik taşıyan 15 onaylı dinleme seti (DSH terim listeleri, B2 eski format broşür, C1 sunum planı) tek satırın altında tam görünür. (2) Soru ekranlarında örnek yok (yönerge örneği, Beispiel blokları, örnek ilan, örnek resim, örnek ifade kartı); bölüm girişleri kendi örneklerini tutar; anahtar ve puanlama değişmedi. (3) Her kısımda soru kutusu boşken sarı, cevaplanınca mavi; seçilen şık siyah, beyaz yazı. (4) Üstteki "Frage n" kartına tıklanınca soru kaydırılıp 0,5 sn dalgalı vurgulanır. (5) İlan sayfası: Beispiel satırı ve örnek ilan kalktı, durum numaraları başlığın altında siyah, uzun kelimeler kart içinde hecelenir ("metin kaymaları mevcut kutu içine" böyle yorumlandı: metin kutusundan taşmasın). (6) Dinleme: resimli şıkların etiketleri aynı hizada; çalan metnin soruları kırmızı çerçeve + "Läuft" (kırmızı yalnız "şu an çalıyor"); kayıt çalarken ileriki sorular açılıp cevaplanabilir ("Nächste Fragen lesen"), ses yeni metne geçince ekran yine onu izler. (7) Resimli eşleştirme: örnek resim yok, sayaç rozetleri yok, seçili harf siyah, başka kişinin aldığı harf kesik çizgili, resimde kişi numarası. (8) Sprachbausteine 2: kaynakta büyük harfle yazılmış kelime kutuları (11 set) ekranda normal yazımda (außerdem, groß, Erfahrung; anahtar ve kayıtlı cevap aynı), mektup geniş, ilan dar, paragraf boşlukları küçük: 1366x650'de tek ekran. DAĞITIM OLAYI: /clear öncesinden kalan eski bir "sınav bitince dağıt" görevi aynı betikle aynı anda çalıştı ve benim derlemem sürerken servisi başlattı; servis yaklaşık 01:28-01:34 UTC arası açılamadı (yaklaşık 6 dk kesinti), derleme bitince 01:34:56'da yeniden başlatıldı. Betik başta gerçek öğrenci sınavı olmadığını doğruladı; ikinci yedek `kademe-20261215-012706.dump` o görevden. Doğrulama: tsc temiz, eslint 0 hata, vitest 640 dosya / 9241 test; Chrome'da inceleme sunucusunda A1, A2, B1 test sınavları 1366x650: tek satır yönerge, "?" paneli ve video, ilan sayfası, metin kartında dalga, Sprachbausteine küçük harf ve tek ekran, A1 dinlemede hizalı resimler, kırmızı çerçeve ve ileriyi okuma, A2 resim eşleştirme. Canlıda: `/login` üç adreste 200, 6 zamanlayıcı aktif, yeni kod derlemede, PROCTOR_DEV_FAKE yok. Doğrulanmadı: canlıda gerçek oturum, tablet genişliği, Arapça (RTL) "?" paneli, verify:exam (yalnız ekran kodu değişti), C1/B2 içerik taşıyan yönergeler ekranda.
Okuma ekranı düzeltmeleri (canlıda 2026-12-14 23:57 UTC, `main` `3d5deffb`, yedek `/root/kademe-backups/kademe-20261214-235632.dump`, önceki commit `72ee8142`, göç yok; kullanıcı "canlıya al" dediğinde canlıda bir TEST sınavı sürüyordu (`a28b7686`, is_test), yükleme onu yaklaşık 4 dk kesti; dağıtım betiği artık yalnız gerçek öğrenci sınavında durur). Başlık sayfası metin %60 / başlıklar %40 (önce ters yapılmıştı); okuma soru kartı boşken açık sarı, cevaplanınca mavi; üstteki "Frage n" kartı soruyu yavaşça kaydırıp 2 sn çerçeveliyor; geniş ekranda Teil adı ve yönerge kart satırının solunda (telefonda eski yerinde). Canlıda: `/login` üç adreste 200, 6 zamanlayıcı aktif. Sonraki (canlıda değil, `09f55dc4`): seçili şık her yerde siyah, kutu sarı/mavi (mavi kutuda mavi şık ayırt edilmiyordu).
Sınav ekranları 2. tur ve tüm diyaloglar canlı (canlıda 2026-12-14 23:26 UTC, `main` `72ee8142`, yedek `/root/kademe-backups/kademe-20261214-232555.dump`, önceki commit `deploy-prev-20261214-232555.txt`, göç yok, içerik değişmedi; env yedeği `/etc/kademe/kademe.env.bak-20261214-232555`). (1) Ekran: soru kartları sağda ve küçük; soru ekranlarının arayüz yazıları her arayüz dilinde Almanca (bölüm girişi, gözetim uyarıları, bildirimler ve Yardım öğrencinin dilinde); her Teil soruları 1'den sayar; seçilen şık her yerde mavi (siyah dolgu yok). (2) Okuma: numaralı ilanlar (A1 Lesen 2) ilan kâğıdında; tüm kartları cümleyle başlayan setler (görüşler, mektuplar) Lesen 3 gibi düz metin; başlık eşleştirmede metin %40 / başlıklar %60, başlık kesilmez; bir metnin soruları alt alta, sayfalama yok; yönerge tam, "Show all" yok; "Wählen Sie eine Option" sayfada bir kez (yönerge zaten söylüyorsa hiç). HATA DÜZELTİLDİ: "Äußerung b (Ravi, Genf)" gibi harf+isimli hedefler kendi harfini almıyordu; sunucu sırayı karıştırdığı için ilan kâğıdında tıklanan kart ile kaydedilen cevap her oturumda rastgele eşleşiyordu (B2 Lesen 2, 5 set). Canlıda 14 Aralık 18:42'den beri tek etkilenen cevap bir test sınavında (`82b3f502`, is_test), gerçek öğrenci yok. (3) Dilbilgisi: boşluk doldurma sayfası tam genişlik, Teil adı ve yönerge tek satır; çift yönerge kalktı; dolu her boşlukta silme ×. (4) Dinleme: tüm Hören kısımlarında sağ üstte soru kartları ve çalan metnin işareti; oynatıcı ve notlar solda; toplam süre ("Gesamt"); kayıt bitmeden kısımdan çıkılmaz (yalnız bozuk seste "yine de çık"); kayıtlar "Teil n"; a/b/c şıkları sorunun altında; "kim ne diyor" (uzun ifadeler): kişi kutuları + ifadeler tek listede. (5) Yazma: görev resmi kesilmeden ve tıklayınca büyük; metin kartında sol çizgi yok. (6) Konuşma: hazırlıkta konuşunca "kayıt başlamadı" notu; B1/B2 diyaloglarında Redemittel kartı; canlı partner TÜM diyalog kısımlarında: `DIALOG_LIVE_PARTS=A1:S3,A2:S3,B1:S3,B1:S4,B2:S1,B2:S3,B2:S4,C1:S1,C1:S4`; bir konuşma tek ses (ElevenLabs düşerse konuşmanın kalanı senaryo sesine geçer, satır satır gidip gelmez); yeni Almanca sesler Susi (kadın) / Mark (erkek), kulakla dinlenmedi; S4 partneri S2 sunumunun dökümünü alır. Doğrulama: tsc temiz, vitest yeşil (templates.test.ts kararsız testi tek başına geçti); Chrome'da inceleme sunucusunda A1 ve B2 sınavı: ilan kâğıdı, Almanca ekran, dinleme kartları/çalma işareti/toplam/çıkış engeli, B2 Lesen 1 %40/%60, dilbilgisi tam genişlik ve ×. Canlıda: `/login` üç adreste 200, 6 zamanlayıcı aktif, yeni kod derlemede, PROCTOR_DEV_FAKE yok. Doğrulanmadı: yeni sesler kulakla ve gerçek mikrofonla canlı diyalog, gerçek S2 kaydıyla S4, "kim ne diyor" listesi ekranda, Redemittel kartı ekranda, görüş setinin düz metin hali ekranda, hazırlıkta konuşma notu gerçek mikrofonla. Açık: iki erkek set klibi kadın perdesinde ölçüldü (B2 S4 rueckfragen-1 1. satır, B2 S3 autofreie-innenstadt 2. tur), dinlenip gerekirse yeniden seslendirilecek.
Sınav ekranları yeniden tasarım (canlıda 2026-12-14 18:42 UTC, `main` `4d7baef6`, yedek `/root/kademe-backups/kademe-20261214-184242.dump`, önceki commit `deploy-prev-20261214-184242.txt`, göç yok, içerik değişmedi): kullanıcının verdiği prototip (campusgerman.com görünümü: krem zemin, sarı ana düğme, koyu üst çubuk, Outfit + Source Sans 3) aday sınav ekranlarına uygulandı, `.exam-theme` + `--exam-scale` 0.85, 1280x650'de belge kaymaz. Renk kuralı: kaplar beyaz, renk yalnız cevap kontrolünde (sarı boş, mavi cevaplı, mürekkep halka şu anki). Okuma: ilan eşleştirme çalışma kağıdı, Lesen 3 cevap mektup kartında. Dilbilgisi: çoktan seçmeli boşlukta cevap kağıdı, kelime kutusu hep açık (harfsiz), açılır menü yok. Dinleme: prototip satırları, kişi/resim eşleştirmede düğmeler, oynatıcıda her metinde başlat, ses testi, düşük ses notu, canlı ilerleme ve metin şeridi. Yazma: görev kartı + numaralı maddeler, du-biçimi e-posta mektup kutusunda, sıra sayısı bölünmesi düzeldi. Konuşma: görev kartı, notlar açık, kamera durumu. Diğer sınavlar (havuz, kurs, seviye doğrulama): kelime boşlukları düğme, okuma/dinleme sayfası pencereyi doldurur, kısa eşleştirme düğme. Açık: uzun/resimli havuz eşleştirmesi ve metne cümle ekleme hâlâ liste; Finished sayfası ve kurs maskotlu konuşma eski görünüm; konuşma alt çubuğu eski; gerçek mikrofonla konuşma ve resimli konuşma görevi ekranda görülmedi; canlıda gerçek bir oturumla bakılmadı.
Konuşma diyaloğu ekranı (canlıda 2026-12-11 12:31 UTC, `main` `cb8cba56`, yedek `/root/kademe-backups/kademe-20261211-123140.dump`, göç yok): kullanıcı "ekran anlaşılmıyor, karşılıklı konuşma olduğuna emin miyiz". Diyalog artık sohbet görünümünde: partnerin cümleleri solda, öğrencinin cevapları sağda balon; tek durum şeridi ("X konuşuyor" / "Sıra sizde: sesli cevap verin" + mikrofon çubukları + kalan süre + "Bitti" / "X düşünüyor"); kamera köşede küçük; konuşma sürerken pasif "Sonraki görev" gizli. Sustuktan sonra sıra kendiliğinden biter (tek tık sesi konuşma sayılmaz). Düzeltme: gözetimsiz sınavda (test linki) mikrofon ölçeri yoktu, sıra hiç kendiliğinden bitmiyor ve çubuklar görünmüyordu; diyalog artık kendi mikrofonunu ölçer (`mic-level.ts`). Partnerin son cümlesi kısa ekranda görünür kalır. Doğrulama: vitest 8868/8868; Chrome'da inceleme sunucusunda B1 test sınavı 1366x650, iki tam diyalog (Markus, Hannah) sesle verilen cevaplarla: sunucu kaydında hamleler `source=LIVE`, partner cevaba göre konuştu (konu dışı cevapta konuya döndürdü), sıra konuşma bitince 1,5-2 sn içinde kapandı, partnerin yanıtı ve sesi 8-15 sn (cümlenin çalınması dahil). Doğrulanmadı: gerçek mikrofon ve oda, iPad, Arapça. Test düzeneği notu: sesi hiç olmayan sahte mikrofonda Chrome kayıt karesi üretmediği için son sıra "kaydedilemedi" dedi; gerçek mikrofonda beklenmez, denenmedi.
Dinleme odak modu, yeni yazma sayfası, canlı konuşma partneri, yazma süreci kaydı (canlıda 2026-12-11 11:44 UTC, `main` `dc7bfbc0`, yedek `/root/kademe-backups/kademe-20261211-114420.dump`, önceki commit `deploy-prev-20261211-114420.txt`, göç 0039 `writing_process` + 0040 `ai_purpose` DIALOG_PARTNER; env yedeği `/etc/kademe/kademe.env.bak-20261211-1144`). (1) Teil dinleme odak modu: okuma süresinde sorular metin metin, kayıt çalarken ekranda yalnız o an duyulan metnin soruları ve ilerleme şeridi, ses sonraki metne geçince ekran da geçer, kayıt bitince her metin bir satır ("1 açık"). Önceki "tek kağıt" denemesi canlıya çıkmadı. (2) Teil yazma sayfası (kullanıcı: "çok anlaşılır durmuyor"): geniş ekranda solda durum ve kaynak metin (kendi içinde kayar), sağda görev, elle işaretlenen "Bu N noktayı yazın" listesi (yalnız öğrenci görür, puanı etkilemez) ve hep görünen yazı kutusu; dar ekranda tek sütun; değerlendirme ölçütleri katlı. (3) Sprechen canlı partner AÇIK: `DIALOG_LIVE_PARTNER=on`, `DIALOG_LIVE_PARTS=A2:S3,B1:S3`; partner öğrencinin cevabına göre konuşur (Scribe + Gemini + doğrulayıcı + ElevenLabs), model geç kalırsa ya da kural dışı cümle kurarsa senaryodaki cümle çalar; pilot setler "du" ile. Kapatmak: env'den iki satırı sil, servisi yeniden başlat. (4) Yazma süreci kaydı (yalnız gözetimli sınavlar): tuş vuruşu süreci arkada kaydedilir, öğretmen panelde tekrar oynatır; "Normal / İncele" düzeyi `WRITING_PROCESS_FLAG` kapalı olduğu için gösterilmez (eşikler personel denemesiyle ayarlanınca açılacak, `pnpm writing:calibrate`). (5) Bölüm girişi: okumada "yalnız metin kayar", konuşmada nötr partner cümlesi (5 dil). Doğrulama: tsc temiz, eslint 0 hata, vitest 8847/8847; `teil:dialog-sim --audio` gerçek API'lerle 2 set (sunucu tarafı hamle başına p50 2,6 sn, enjeksiyon ve Türkçe cevap senaryo cümlesine düştü); Chrome'da inceleme sunucusunda B1 test sınavı 1366x650: dinleme okuma süresi, çalma ve Text 1 -> Text 2 geçişi, yazma sayfası. Canlıda: `/login` iki adreste 200, 6 zamanlayıcı aktif, göçler uygulandı, bayraklar çalışan süreçte. Doğrulanmadı: tarayıcıda gerçek mikrofonla canlı diyalog, yazma kaydının gözetimli sınavda tarayıcıda çalışması ve panel tekrar oynatma, iPad ve Arapça (RTL) yeni sayfalar, canlıda bir sınav.
Sınav deneyimi ve bütünlük turu (canlıda 2026-12-11 01:15 UTC, `main` `4b2dd8e6`, yedek `/root/kademe-backups/kademe-20261211-011527.dump`, önceki commit `deploy-prev-20261211-011527.txt`, göç 0038; öneri ve kararlar `docs/superpowers/specs/2026-12-10-exam-ux-integrity-proposal.md`): sahibin gerçek öğrenci gözlemi. (1) Okuma (Teil) sayfası yeniden: sayfa kaymaz, yalnız metin kayar ("More text below" işareti), sorular ekrana sığdığı kadar sayfa sayfa gelir, iki metinli Teil'de tek metin ve yalnız onun soruları (A/B sekmeleri, "Now Text B" bildirimi), görülmemiş soru sayfası bırakmadan Teil'den çıkılmaz, üst çubukta yazı boyu A A A; tek sorulu Teil okuma sayfası da bu düzende (`page-group.ts`). 2026-12-10 "tek sayfa kaydırması" kararının yerine geçer (kullanıcı onayı, mockup). (2) Gözetim: canlı uyarı yalnız sekme/pencere değişimi, kamerada ikinci kişi, telefon, ikinci ekran, kopyala/yapıştır, ikinci sekme, uzun süre yüz yok; ses ve bakış sessiz (kayda geçer). Sonraki bölümün girişinde sakin not ("yapay zekâ birkaç anı not etti, öğretmen inceler"), algılayıcı adı yok. Sınav öncesi 5 kural tek tek işaretlenir (telefon başka odada, yalnız, başka uygulama/AI yok, kameranın önünde, yapay zekâ izler ve öğretmen inceler). (3) Yöneticiler için gözetimsiz test sınavı: Öğrenciler sayfasında "Test sınavı", isim sormaz, sonuç ayrı "Test" sekmesinde, sayımlara girmez (göç 0038 `assessments.is_test`). (4) Panelde tablet metni düzeltildi (tablet izinli). Doğrulama: tsc, eslint 0 hata, vitest 8738/8738; Chrome'da inceleme sunucusunda test linki uçtan uca, kural ekranı 1366x650 sığıyor, bölüm notu, B1 Lesen 1 yeni sayfa 1366x650. Canlıda: `/login` iki adreste 200, 6 zamanlayıcı aktif, göç uygulandı, yeni okuma kodu derlemede. Doğrulanmadı: gerçek iPad, Arapça (RTL) yeni okuma sayfası, es/ar çevirileri, canlıda tarayıcıda bir sınav. Canlıya ÇIKMAYANLAR (dalda, tarayıcıda denenmedi): dinleme ekranı (tek kağıt hali kullanıcıya karışık geldi, geri alındı; "odak modu" mockup'ı onay bekliyor), Sprechen canlı partner (`worktree-agent-aeabaf190670f934d`, bayrak arkasında, göç 0039), yazma süreci analizi (`worktree-agent-a4eed17d356f242ee`, göç 0039, iki dalın göç numarası çakışıyor).
Okul sahibi geri bildirim turu (canlıda 2026-12-10 09:40-09:55 UTC, `main` `f4ee7859`, yedek `/root/kademe-backups/kademe-20261210T094037Z.dump`, önceki commit `deploy-prev-20261210T094037Z.txt`, göç 0037; kayıt `docs/superpowers/specs/2026-12-10-owner-feedback-round.md`): sahibin sesli mesajı ve WhatsApp yazıları. (1) "Sorular tamam, kendi formatına uyarlasa yeter ama düzgün olmalı": 1263 set dosyasının sunumu temizlendi, soru ve anahtar değişmedi (koruyucu `kademe-kaynaklar/tools/cleanup_guard.py`, metin yalnız kelime kaybedebilir, son koşu 0 hata): satır numaraları, kitap madde numaraları, kağıt sınav sözleri, kaynak bölüm adları gitti; kart sözdizimi (`### başlık`, `Beispiel` kartı, resmin kendi kartında durması: grafik B metninin içinde); B1 konuşma sunumunun slaytları (19 set) düz satır yerine tek slayt kartı (`splitSlides`); yönergenin bir kısmını tekrar eden 28 görev paragrafı silindi (yönergenin tamamını içeren ilk görevde silinmez, ekran yönergeyi zaten gizler). (2) Dinleme kayıtlarındaki sınav anonsları ("Teil 2" duyulan Hören 3): 561 klipten 560'ı yalnız içerik olacak şekilde kesildi (1'i zaten temizdi), tek dinleme, kaynak iki kez çalıyorsa `maxPlays` 2 (174 klip), 15 klipte ortadaki anlatıcı satırları çıkarıldı, örnek olarak çalınan diyalog açılışı 24 klipte konuşmaya geri eklendi; her kesim yerel Whisper ile denetlendi, kulakla dinlenmedi. (3) Tek kaydırma: okuma, yazma, konuşma bilgisayarda (`lg`) tek sayfa kaydırması içinde iki sütun, kısa sütun sığarsa yapışık; eşleştirmede seçici her metin kartının altında; dar ekranda tek sütun; "metin solda" gibi ipuçları 5 dilde nötr, tanıtım anlatımı yeniden kaydedildi. (4) "Halil beyi boş ver, sorularla oynayabileceğim alan aç": panelde set düzenleyici (`/exam/bank/teil/<id>/edit`, her kayıt yeni sürüm, göç 0037), içe aktarma panelde düzenlenmiş seti ezmez. Yerel içerik `kademe_teil`: 962 yeni sürüm, 230 değişmedi, 71 reddedildi (öncekiyle aynı 71); `teil:tts` 162 klip (153 yeniden kullanım, 9 yeni). Doğrulama: tsc temiz, eslint 0 hata, vitest 8694/8694, `verify:exam --teil B1,A2,B2,C1` ve `--teil A1` geçti (`_check` kopyasında); Chrome'da B1 okuma, dinleme, konuşma (slayt kartı) 1366x768 ve 1512 px, yazma kutusu, düzenleyici sayfası. Doğrulanmadı: düzenleyicide kaydetme tarayıcıda, Arapça (RTL) yeni genişlikte, 1920 px, kesilmiş kayıtların kulakla dinlenmesi. Sahibe sorulacak (içerik değişmedi): bir soruda diyalogda olmayan bir kişi adı, bir soruda kayıttakinden farklı gün, puanlanan bir örnek metin; "drei Bilder" diyen görevler tek resme uyarlandı. Canlıya çıkış: kod (`1-deploy`, göç 0037 eklendi, `/login` iki adreste 200, 6 zamanlayıcı aktif), sonra içerik aynı betiklerle (satır kopyası yok; içerikten önce yedek `kademe-20261210T095307Z-before-content.dump`, onaylı set listesi `teil-approved-before-20261210T095307Z.txt`): set dosyaları ve adlarını verdikleri resim/kayıtlar (2559 dosya, 794 MB) sunucuya kondu, yerelde yapılan 9 yeni TTS klibi depoya eklendi, `teil:import --production` 962 yeni sürüm, 230 değişmedi, 0 panel düzenlemesi, 71 reddedildi (deneme koşusu ve yereldekiyle aynı); `teil:tts` yalnız yeniden kullanım (162 klip, Gemini çağrısı 0, 0 hata). Sonra: onaylı setler resmi 127, yayınevi 1065, AI 75, okul 70 (önceki gibi); sesi olmayan onaylı dinleme klibi 6 -> 0; onaylı setlerin 669 kayıt anahtarının hepsi depoda; 962 eski sürüm RETIRED; derlemede düzenleyici sayfası var; paket sunucudan silindi; disk 3,7 GB boş, depo 3,2 GB. Canlıda görülmedi: tarayıcıda bir sınav sayfası ve panel düzenleyici (panel şifresi gerekir). Geri dönüş: içerik için yeni sürümleri emekliye ayırıp `teil-approved-before-...txt` listesini yeniden onaylamak ya da yedek dump; kod için önceki commit `551e3696` (göç 0037 yalnız ekleme, geri almaya gerek yok).
Tablette tarayıcı engeli (canlıda 2026-12-07 17:43 UTC, `main` `551e3696`, yedek `/root/kademe-backups/kademe-20261207T174316Z.dump`, göç yok): gerçek iPad'de öğrenci Safari'den girdi, "Chrome'dan açın" dendi; Chrome'u indirdi, yine aynı uyarı. Sebep: STRICT şablonu `CHROMIUM_ONLY`; iPad'de Chrome dahil her tarayıcı Apple motoruyla çalışır ve Chromium sayılmaz. Tablette artık her tarayıcı kabul (`policyForDevice` `browserPolicy: ANY_DESKTOP` da verir). Tam ekran istenmeyen kontrolde son düğme "Sınavı başlat" der (eskiden her zaman "Tam ekrana geç ve sınavı başlat"; 5 dil, `examCheck.ctaPlain`). Doğrulama: vitest 8572/8572, üç ön ayarda tablet için ortam engeli yok testi; Chrome'da iPad Chrome taklidiyle (UA CriOS, Chromium markası yok, ekran paylaşımı ve pencere yönetimi yok, 820x1180, sahte kamera) onay, 3 adımlı sistem kontrolü ve ilk soruya kadar. Doğrulanmadı: gerçek iPad'de yeniden.
Tablet (canlıda 2026-12-07 17:20 UTC, `main` `56118ba0`, yedek `/root/kademe-backups/kademe-20261207T172021Z.dump`, önceki commit `deploy-prev-20261207T172021Z.txt`, göç yok): kullanıcı "laptopta açabiliyorlar, tablette de açabilsinler" ve "tablette ekran paylaşmasın". Sınav artık bilgisayar ve tablette açılır, yalnız telefon engellenir (`src/components/candidate/device.ts`, `deviceKind`: iPad, Android tablet, masaüstü sitesi isteyen iPad; ekranın kısa kenarı 600 px altıysa telefon). Tablette gözetim ekran paylaşımı ve tam ekran olmadan çalışır (`policyForDevice`; bütün şablonlar STRICT, tablet tarayıcısı ekran paylaşamıyor, iPadOS tam ekranı yarım); kamera, mikrofon, sayfadan ayrılma takibi bilgisayardaki gibi. Onay ekranı tablette "Bilgisayar ya da tablet" der, ekran paylaşımı ve tam ekran satırlarını göstermez; telefon ekranı her sınavda "bilgisayarda ya da tablette açın" der (5 dil). Oturum kaydına cihaz türü yazılır (`env.device`). Doğrulama: tsc, eslint, vitest 8568/8568; Chrome'da iPad taklidiyle (UA, dokunma, ekran paylaşımı yok, 820x1180) onay ekranı. Doğrulanmadı: gerçek bir iPad/Android tablette sistem kontrolü ve sınav (kamera izni, kayıt, dinleme sesi, sekme takibi), tablet dikey ekranda sınav sayfalarının düzeni. Açık: öğretmen raporunda "tablette yapıldı, ekran kaydı yok" notu yok (kullanıcı: bugünlük yalnız tablet kısmı).
İsimsiz davet linki (canlıda 2026-12-07 00:07 UTC, `main` `a7cb467f`, yedek `/root/kademe-backups/kademe-20261207T000727Z.dump`, göç yok): kullanıcı "burası daha kolay olsun, direkt link oluşturabilsinler, bir şey yazmadan da". Davet sihirbazı adım 1 iki kart: "Link oluştur" (varsayılan, kaç link: 1-100) ve "İsimle davet et" (eski liste/CSV aynen). İsimsiz link tek kullanımlık kişisel davettir (ad/e-posta boş, e-posta kuyruğu yok); öğrenci ilk sayfada onaydan önce adını (zorunlu) ve e-postasını (isteğe bağlı) yazar, 5 dilde; panel o zamana kadar "İsimsiz (link)" gösterir (liste, arama, CSV, öğrenci sayfası, Bugün). Tek link oluşunca son ekranda toplu kopyala/CSV düğmeleri yok. Doğrulama: tsc, eslint, vitest 8567/8567; Chrome'da (inceleme sunucusu, 1366 px) adım 1, özet "1 isimsiz link", son ekran, öğrencinin ad alanı ve kaydı ("deniz test" -> "Deniz Test"). Arapça sayfa ve canlıda gerçek bir isimsiz link denenmedi.
Teil sayfası ve başlık turu (canlıda 2026-12-06 23:33 UTC, `main` `a0b02f8b`, yedek `/root/kademe-backups/kademe-20261206T233258Z.dump`, önceki commit `deploy-prev-20261206T233258Z.txt`, göç yok, içerik değişmedi): okul sahibinin geri bildirimi (çift başlık, "1 metin 1 soru", ilanlar düz metin gibi). (1) Kaynak kitabın bölüm adı ("Leseverstehen Teil 3:") öğrenciye giden metin başlığından sunumda silinir (`src/lib/exam/teil/display-title.ts`, veri aynen kalır; 187 başlık). (2) Okuma ve dinlemede her Teil tek sayfa (`src/lib/exam/page-group.ts`): okumada metinler solda ("Text 2 · Questions 4-7"), her setin yönergesi kendi sorularının üstünde, soru başında metin çipi, soruya geçince sol panel o metne kayar; dinlemede klip başına satır ("Text 1 of 5"), aynı anda tek klip çalar. (3) Küçük harfli yayınevi ilanları (Anzeige a, a, a Name) ayrı kart, eşleştirme listesinde basılı harf. (4) İçe aktarımda formata göre ikiye bölünmüş resmi görevler (Goethe/ÖSD B1 Hören 1, Goethe B2 Hören 1, DSH Hörverstehen) birlikte sunulur (`src/lib/exam/teil/partner.ts`; B1 H1 4, B2 H2 4, C1 H3 5 çift); parça puanı şablon üst sınırında kalır (`countedUnits`). Yönergesi metin başına iki görev deyip tek görev tutan set en son çekilir (1 set). Sahip (WhatsApp 2026-12-07): Lesen 3 "10-16 D/Y + 2 puanlık başlık" genel anlatımdı, şablon değişmedi. Doğrulama: tsc, eslint 0 hata, vitest 8525 (6 dosya yük altında zaman aşımı, tek başına geçti), `verify:exam --teil B1,A2,B2,C1` geçti; Chrome'da B1 Lesen+Hören (1366 px iframe). Eski kalan iki hata (bu turdan önceki commit'te de aynı): `--teil A1` diyalog seti `ai/a1-s3-dialog/nachbarin-urlaub` (phrase "bitte" sızıntısı, partner alıntısı kalıyor) ve `--teil-placement` consent overview kontrolü.
Teil sınav sistemi CANLIDA (2026-12-04 ~21:56-22:18 UTC, `main` `d705820e` + bu kayıt). Kod ve göç 0033-0036 (`1-deploy`, yedek `/root/kademe-backups/kademe-20261204T215609Z.dump`, önceki commit `deploy-prev-20261204T215609Z.txt`). İçerik canlıda aynı betiklerle yeniden kuruldu (satır kopyası yok): yerelde yapılan 316 kayıt (173 dinleme klibi, 143 diyalog partner cümlesi, 42'si ElevenLabs) depoya kondu, `teil:audit` 70 SCHOOL set (yerelde 74: canlı bankanın okul dinleme setleri çıkmadı; eski motorların havuzu aynı satırlar, değişmedi), `teil:import` 1192 resmi/yayınevi seti (71 reddedildi, yereldeki gibi) + 75 AI seti, `teil:dialog-audio --apply` 143 cümle, `teil:tts` yalnız yeniden kullanım (191 klip, Gemini çağrısı 0; sesi olmayan 6 klip yerelde de sunulmuyor). Sayılar: resmi 127, yayınevi 1065, AI 75, okul 70, dinleme klibi 712 (6 sessiz), diyalog cümlesi 143/143 sesli; setlerin adını verdiği 1525 depo dosyasından eksik 0; 9/9 diyalog parçası sesli. İçerikten önce yedek `kademe-20261204T221011Z-before-teil.dump`. Yerleştirme Teil setleriyle AÇIK (`TEIL_PLACEMENT=on`, kullanıcı kararı 2026-12-05; env yedeği `/etc/kademe/kademe.env.bak-20261204-2218`, geri dönüş: yedeği geri koy + servisi yeniden başlat). Sunucuya ffmpeg kuruldu (kayıt uzunluğu için). Telifli paket sunucudan silindi; disk 4,6 GB boş. Canlıdan önce yerelde: Chrome'da Teil yerleştirmesi uçtan uca (sahte kamera), `verify:exam --teil-paths` (B2/C1 ikinci oturumu kaçırma + kısa cevap listesi), tam test 8408/8408. Düzeltmeler: başlangıç ekranı bölüm süreleri, ikinci oturuma girmeyen öğrenciye doğru metin, Teil sonuç metninde resmi hitap. Canlıda görülmedi: panel davet sihirbazında "Teil setleriyle" seçeneği ve gerçek bir Teil sınavı (panel şifresi gerekir); gerçek mikrofonla diyalog dallanması. Geri dönüş: içerik için `rollback-retire-teil.sql` (hiçbir şey silmez, setleri emekliye ayırır), eski kod için önce o SQL sonra önceki commit. Dikkat: canlıda düz `pnpm bank:tts` artık sesi olmayan 61 Teil kaydını Gemini'ye gönderir (6 dinleme klibi, 55 C1 konuşma görevi, hepsi sunulmuyor); banka yayınında `bank:tts`'i yalnız banka değiştiyse çalıştır.
Teil sınav sistemi, adım 3-7 (2026-12-04 gece, canlıya çıkışı yukarıda). Planlar `docs/superpowers/plans/2026-12-04-teil-{exam-engine,review-list,dialogue,placement}.md`. (3) Eski banka denetimi: `pnpm teil:audit`, 76 SCHOOL set. (4) Teil sınav motoru: seviye + modül, parça başına set çekimi, B2/C1 iki oturum, 200 puan, öğretmen bant onayı, Almanca rapor, öğrenci kopyası, CRM alanları; davet sihirbazında modül seçimi; `pnpm verify:exam --teil A1,A2,B1,B2,C1`. (5) Banka "Teil setleri" ekranı (`/exam/bank/teil`): kapsam, AI setleri sonradan inceleme, emekliye ayırma; göç 0035. (6) Diyalog konuşma: senaryolu partner (TTS), anahtar kelimeyle dallanma (Scribe, 4 sn sınır, ölçülen 0,8-1,3 sn), tur başına ses kaydı, tüm konuşmanın tek puanlaması; göç 0036; `pnpm teil:dialog-blind`, `teil:dialog-check`, `bank:tts --dialog-only`. (7) Yerleştirme Teil setleriyle: `TEIL_PLACEMENT=on` anahtarı arkasında, kodda varsayılan kapalı (ölçüm `docs/EXAM-ENGINE.md`: A0-B1 daha iyi, B2/C1 ve boş bırakan öğrencide daha kötü, en üst C1); kullanıcı kararı 2026-12-05: canlıya çıkışta AÇIK (`TEIL_PLACEMENT=on`). Ayrıca: yazma uzunluğu (min / circa / yok), sunulmayan setler, FORM, MC2, MC4, `pnpm teil:tts`, B1 Hören 1 şablon düzeltmesi (TF 5). İçerik (yalnız yerel `kademe_teil`, kaynak dosyaları `kademe-kaynaklar/sets`): 1300+ onaylı set (resmi ~127, yayınevi ~1065, okul 76, AI 49 + 26 diyalog), 278 dinleme setinin 742 klibinin hepsinde ses. Tarayıcıda görülen: B2 kurs sonu sınavı iki oturumu baştan sona, öğretmen puanlama ve Almanca rapor, banka Teil ekranı, B2 diyalog (yenileme sonrası kayıt ve "sonraki görev" hataları bulundu, düzeltildi, yeniden görüldü). Görülmeyen: A1 form ekranı, kısa cevap listesi, kısmi sonuç kapatma, yerleştirme anahtarı açıkken, gerçek mikrofonla diyalog dallanması. A2 ve B1 diyaloglarının 6 setinin 42 partner cümlesi Gemini kotası dolunca kullanıcının isteğiyle ElevenLabs ile seslendirildi (her diyalog tek ses; diğer setler Gemini). Açık: canlıda göç 0033-0036 hiç denenmedi, sahip kararları `kademe-kaynaklar/intake/review-notes.txt`.
Teil sınav sistemi, adım 1-2 (2026-12-04, canlıya çıkışı yukarıda; spec `docs/superpowers/specs/2026-12-04-teil-exam-system-design.md`, plan `docs/superpowers/plans/2026-12-04-teil-template-sets-intake.md`): okul sahibinin planındaki sabit parçalar (Lesen 1/2/3 vb.) kodda. (1) Şablon: A1-C1 için 71 parça tek sabitte (`src/lib/exam/teil/template.ts`; parça başına biçim, birim sayısı, süre, dinleme sayısı, kelime aralığı, kaynak eşlemesi). (2) Set: yeni tablo `teil_sets` ve `items` / `stimuli` üzerinde `teil_set_id`, `teil_order`, `stimuli.images` (göç 0033, yalnız ekleme). Eski sınavlar, banka ekranı ve seed güncellemesi tek koşuldan okuyor (`src/db/bank-pool.ts`, `inBankPool()`): içe aktarılan resmi setleri görmezler. (3) İçe aktarma: set dosyası biçimi `docs/TEIL-SETS.md`; `pnpm teil:import <klasör> [--dry-run]` dosyayı şablona ve banka kurallarına göre denetler, resim ve kaydı yükler, seti onaylı ekler; aynı dosya ikinci kez hiçbir şey değiştirmez, değişen dosya yeni sürüm olur (eskisi RETIRED); kör çözümü onaylanmamış resmi set reddedilir. `pnpm teil:report` parça başına set sayısını verir. (4) Kaynaklar: okulun Drive klasörü (100 dosya, 9,6 GB) ve eldeki 24 dosya depo DIŞINDA `~/Desktop/Projects/kademe-kaynaklar/` altında (telifli, asla commit edilmez); 57 taranmış kitap Almanca OCR'dan geçti; üç tarama tablosu 1857 sınav parçasını şablona eşledi (`intake/`). (5) İlk aktarım, yalnız yerel `kademe_teil` veritabanında: 71 set dosyası yazıldı (sayfa görüntüsünden, soru ve anahtar değiştirilmeden), 67'si içeride (66 resmi: ÖSD A1-C1 Modellsatz, telc A1 ve B2 Übungstest 1, TestDaF Musterprüfung 1-4, Goethe C1 modüler Modellsatz; 1 yayınevi), 198 soru; seviye başına set: A1 11, A2 3, B1 8, B2 17, C1 28. Anahtarı olan 50 setin hepsi anahtarı görmeyen ayrı bir çözücüye çözdürüldü: 46'sı resmi anahtarla birebir, 4 kısa-not dinleme seti aynı anlamda ama başka sözcüklerle (öğretmen onayı gerekir, puanlayıcı harfi harfine eşleştiriyor). 4 set reddedildi (iki seçenekli ya da numaralı resim eşleştirme, şablonda karşılığı olmayan doğru/yanlış dinleme, 20 dakikalık hazırlık süresi). (6) Şablon düzeltmeleri (sahip kararı: şablon resmi sınava uyar): 10 parça resmi sete göre düzeltildi, kayıt `docs/superpowers/specs/2026-12-04-teil-corrections.md` (örn. B2 Sprachbausteine 1 üç şıklı 10 boşluk, A1 Lesen 1 doğru/yanlış 5, C1 Sprachbausteine 2 dört şıklı 8 boşluk). Doğrulandı: `tsc` temiz, `eslint` 0 hata, `vitest` 7064/7064; `kademe_teil` üzerinde eski havuz aktarımdan önce ve sonra 754 onaylı soru; ikinci çalıştırmada 67 set "atlandı". Doğrulanmadı: tarayıcıda hiçbir ekran (bu adımların ekranı yok, banka ekranı Chrome'da açılmadı); hiçbir kayıt dinlenmedi (aktarılan dinleme setlerinin hepsi yalnız transkript, sesi yok; kayıtlı kitapların parça-kayıt eşlemesi tahmin); canlı veritabanında göç 0033 denenmedi. Bankanın henüz taşıyamadığı resmi görev türleri (düzeltme kaydının sonunda): form doldurma, karşılıklı konuşma, "yaklaşık N kelime" yazan yazma görevleri (resmi yazma görevlerinin neredeyse hepsi bu yüzden dışarıda), iki seçenekli seçim, işaret + not tabloları, B2/C1 doğru/yanlış dinleme, seçeneksiz boşluk. Sıradaki: spec adım 3-7 (mevcut bankanın denetimi, sınav motoru + 200 puanlık sonuç, AI setleri, diyalog, yerleştirme) ve kalan kaynakların yazımı (tablolarda 1368 aktarılabilir satır var, tablolar arası tekrarlar düşülmedi; çoğu yayınevi kitabı).
Dinleme bölümü zorlaştırıldı (canlıda 2026-12-03 ~21:20-21:35 UTC, `main` `2e40017`, yedek `/root/kademe-backups/kademe-20261203T211821Z.dump`, göç 0032 (CRM tablosu, aynı paket), geri dönüş listesi `/root/kademe-backups/seed-approved-before-20261203T212311Z.txt` ve bir sonraki): okul sahibi "dinleme çok kolay" dedi. Önce denetim (`docs/research/listening-audit-2026-12-03/`): kaydı duymadan yalnız soru ve şıklarla çözen bir çözücü kurs testlerinde %53-97, bankada %53-79 doğru yaptı. Bankanın 74 kaydı ve kurs testlerinin 80 kaydı kademeli olarak yeniden yazıldı (A1 kayıt başına bir düzeltme, A2 düzeltme + değişen plan, B1 2-3 çelişki, B2 bütün şıklar duyulur yalnız biri geçerli kalır, C1-C2 ironi, dolaylı ret, kısmi onay; düzeltme kalıbı çeşitli, bazen ilk değer geçerli). Sayılar, tipler, puanlar ve tek dinlemelik kayıtlar aynı. 146 yeni kayıt, sesler Gemini (bir kısmı yedek modellerle), yerelde üretildi ve sunucuya kopyalandı (`bank:tts` hepsini yeniden kullandı). Canlıda 185 banka + 75 kurs maddesi eklendi, eskileri RETIRED; onaylı sayılar 754 / 424 (öncekiyle aynı), sesi eksik onaylı kayıt 0. Yeni araçlar: `scripts/listening-audit.ts`, `bank:blind-export --listening-only --no-script`, `listening-quality.test.ts` (anahtar en uzun <= %30, en kısa <= %40, seviye başına). Son ölçüm (iki çözücü: normal ipuçları / ters ipuçları; puan birimi, şansa oranla): kurs A1-B2 ~1,0-1,4x, banka A1-A2 <=1,4x, B1 ~1,5x, B2 1,6x / 1,2x, C1 2,0x / 1,5x, C2 1,5x / 2,1x. Senaryoyla çözümde bütün anahtarlar doğrulandı. Sunucu diski 12 GB'tan 16 GB'a büyütüldü (boş 7,1 GB), apt ve pnpm önbelleği temizlendi. Doğrulandı: birim testleri (6982), 6 kaydın ElevenLabs ile yazıya dökümü senaryoyla eşleşti, canlıda `/login` 200 (iki adres). Doğrulanmadı: dinleme ekranı tarayıcıda uçtan uca, ana dili Almanca olan biri dinlemedi, konuşma hızı A1 için ~170 kelime/dk (eskisiyle aynı), C1/C2 kısmi puanlarda hâlâ şansın üstünde.
CRM entegrasyonu (2026-12-03, PR #1, dinleme turuyla birlikte canlıda 2026-12-03 ~21:20 UTC ama KAPALI: canlı env'de `INTEGRATION_API_KEY` yok, uç 503 döner; göç 0032 `integration_candidates` uygulandı): makine API'si `POST /api/integration/candidates` (externalId + sınav başına tek davet, link döner), `GET /api/integration/candidates/{id}` (durum, seviye/ulaşıldı bayrağı, rapor adresi), isteğe bağlı HMAC imzalı webhook `POST /api/integration/cron/webhooks` (dakikalık zamanlayıcı, CRON_SECRET). Ayrıntı ve ortam değişkenleri `docs/INTEGRATION.md`. Doğrulandı: birim testleri, boş bir Postgres'te göç + seed + gerçek çağrılarla oluştur/yeniden kullan/durum/webhook (dinleme sesi sahte anahtarla). Doğrulanmadı: canlıda, gerçek CRM'e webhook.
Seviye doğrulama kararı ve ses eşiği (canlıda 2026-11-24 ~00:20 UTC, `main` `ca29175`, yedek `/root/kademe-backups/kademe-20261124T002046Z.dump`, göç yok, banka: A2 doğum günü resim görevi 60 sn'den 90 sn'ye, eski satır RETIRED, geri dönüş listesi `/root/kademe-backups/seed-approved-before-20261124.txt`): seviye doğrulaması artık harf (C1, B2) göstermez; "seviye doğrulandı / doğrulanmadı / öğretmen karar verecek" der. Nesnel beceriler ham puanla, birlikte karar verir (beyan-1 ve beyan birimlerinin %60'ı ve beyan seviyesinin %50'si; tek bölüm kaçarsa öğretmene gider), yazma/konuşma görev başına (biri bir seviye altındaysa öğretmen, süre sınırına takılan kayıt otomatik düşürmez). Ayrıntı `docs/EXAM-ENGINE.md` "Seviye doğrulama kararı". Ses: olay 3,5 sn konuşmadan sonra açılır (eskiden 1,5 sn), sınavdaki ilk ses olayı uyarı göstermez. Kesinleşmemiş 3 doğrulama sonucu `pnpm exam:recompute-verification` ile yeniden hesaplandı (biri FAIL'den öğretmen incelemesine geçti). Doğrulandı: birim testleri (6938), yerelde Chrome'da öğretmen sonuç sayfası, canlıda `/login` 200 (iki adres). Doğrulanmadı: öğrencinin bitiş ekranı tarayıcıda, gerçek mikrofonda yeni ses eşiği.

Gözetim: iki kişi ve arka plan sesi (canlıda 2026-10-28 23:25 UTC, `main` `d5c5d2a`, yedek `/root/kademe-backups/kademe-20261028T232529Z.dump`, göç yok): ikinci kişi artık yüz modeline ek olarak nesne modelinin "person" sınıfıyla da sayılır (2 sn'de bir; zayıf, minik ve iç içe kutular sayılmaz) ve MULTIPLE_FACES 2 sn'lik pencerede karelerin %60'ıyla başlar (eskiden kesintisiz 2 sn). Ses: 1,5 sn'lik pencerede örneklerin %60'ı (heceler arası boşluk kesmez); taban son 30 sn sürekli yüksekse yükselir (klima, TV bir kez işaretlenir), kalibrasyonun altına inmez. Ayrıntı `docs/PROCTORING.md` sinyal tablosu. Birim testleri ve canlıda `/login` 200 (iki adres), yeni kod canlı pakette. Doğrulanmadı: gerçek kamerada ikinci kişi, gerçek odada ses, yavaş makinede ek model yükü.
E-posta ve panel dili (canlıda 2026-10-28, `main` `b62c619`, yedek `/root/kademe-backups/` altında o saatin dökümü, göç 0030 `message_outbox.error` + 0031 `users.locale`): (1) Sınav davetleri ve öğrenci sorun bildirimleri SMTP ile gönderilebiliyor (`src/server/mail.ts`, nodemailer). Sunucuda `SMTP_HOST`, `SMTP_USER`, `SMTP_PASS` yoksa hiçbir şey gönderilmez, panel eskisi gibi link kopyalatır; canlıda şu an tanımlı DEĞİL. Açmak için `/etc/kademe/kademe.env`'e `SMTP_HOST=smtp.hostinger.com`, `SMTP_PORT=465`, `SMTP_USER=exam@campusgerman.com`, `SMTP_PASS=...`, `MAIL_FROM="Campus German <exam@campusgerman.com>"` yazıp servisi yeniden başlat. Gönderim yanıttan sonra yapılır, link o anda yerine konur, satıra `sent_at` ya da `error` yazılır; davet sihirbazı "e-postayla da gönderiliyor" notu gösterir. İşe alım aday davetleri gönderilmez (yalnız sınav). Gerçek gönderim hiç denenmedi. (2) Giriş ekranında seçilen dil girişten sonra panelde kalır ve hesaba kaydedilir; çerezi olmayan yeni tarayıcıda kayıtlı dil açılır; panelin TR/EN/DE düğmesi de hesaba yazar. Panelde İspanyolca olmadığı için giriş ekranından İspanyolca kalktı. Canlıda giriş ekranının üç dili ve Türkçe'ye geçişi Chrome'da görüldü; girişten sonraki panel dili canlıda denenmedi (şifre yok), birim testleriyle kapsandı.
Alan adı (2026-10-28 ~14:41 UTC, `main` `01d6a54`, yedek `kademe-20261028-1441.dump`): okulun alan adı https://kademe.campusgerman.com aynı sunucuya bakıyor (DNS okul tarafında, 34.40.39.112). Caddy iki adı da sunuyor (`kademe.campusgerman.com, kademe.kadiray.com {`, Let's Encrypt sertifikası 2027-01-26'ya kadar), `APP_ORIGIN=https://kademe.campusgerman.com` (yeni davet linkleri bu adresle), `next.config.ts` server action izinli adreslerine eklendi. Eski adres yönlendirilmedi: gönderilmiş linkler ve süren sınavlar bozulmasın diye çalışmaya devam ediyor. Geri dönüş: `/etc/caddy/Caddyfile.bak-20261028-1440` ve `/etc/kademe/kademe.env.bak-20261028-1440`, Caddy reload ve servis yeniden başlatma.
Kurs sınavları (canlıda 2026-10-28 ~12:45 UTC, düzen düzeltmesiyle ~13:48 UTC `main` `848c9b7`, yedek `/root/kademe-backups/kademe-20261028-1245.dump`, göç 0029, banka +424 kurs sorusu): bkz. "Kurs sınavları: 2026-10-28" bölümü.
Tur 4, sahip geri bildirimi 2026-10-25 akşam (canlıda 2026-10-26 ~10:50 UTC, `main` `5e90445`, yedek `/root/kademe-backups/kademe-20261026-1049.dump`, göç yok, banka değişmedi): bkz. "Tur 4: 2026-10-26" bölümü.
Tur 3, sahip geri bildirimi 2026-10-25 (canlıda 2026-10-25, `main` `0d031ed`): bkz. "Tur 3: 2026-10-25" bölümü.
Tur 2, sahip geri bildirimi 2026-10-24 (canlıda 2026-10-24, `main` `7b9e05c`): bkz. "Tur 2: 2026-10-24" bölümü.
Ürün turu 2026-10-23 (canlıda 2026-10-23, `main` `1eafbb4`): bkz. "Ürün turu 2026-10-23" ve "Canlıya çıkış: 2026-10-23 ürün turu" bölümleri.
Campus German redesign, Plan 1 (2026-10-16, `platform/solutions`, canlıya çıkmadı): bkz. "Campus German redesign, Plan 1" bölümü.
Dilbilgisi boşluklu metin ve kelime havuzu (2026-10-18, `platform/solutions`, canlıya çıkmadı): bkz. "Dilbilgisi: boşluklu metin ve kelime havuzu" bölümü.
Gözetim: yanlış "sekmeden ayrıldınız" uyarısı ve Meet (2026-10-19, canlıda 2026-10-19): ayrıntı `docs/PROCTORING.md` "Sekmeden ve pencereden ayrılma" ve "Başka bir yerde ekran paylaşımı"; vaka dosyası `investigations/proctor-leave-warning-and-meet-share-investigation.md`.
Soru havuzu, gerçek sınavlara göre yenilendi (2026-10-19, canlıda 2026-10-19): bkz. "Soru havuzu: ÖSD, telc ve TestDaF dersleri" bölümü.
Belirsiz sonuç öğretmene gider (2026-10-18, `platform/solutions`, canlıya çıkmadı): sınırda ya da hassasiyeti düşük (yerleştirme bayrağı) objektif sonuç artık kendiliğinden kesinleşmez, `AWAITING_REVIEW` kalır; öğrenciye "öğretmen inceleyecek" denir; ayrıntı `docs/EXAM-ENGINE.md` "Sonuç".
Beş aday dili (tr/en/de/es/ar, göç 0025) ve öğrencinin sorun bildirimi (göç 0024), aynı dal: canlıya çıkış ve geri dönüş sırası "Canlıya çıkış planı: 2026-10-18 dalı" bölümünde.
Giriş kapısı İngilizce (2026-10-21, canlıda 2026-10-21, `main` `8ea4bfe`, yedek `/root/kademe-backups/kademe-20261021-1402.dump`, göç yok): `/login` ve `/setup/<token>` çerez yoksa İngilizce açılır, bayraklı seçiciyle English/Deutsch/Türkçe/Español (`auth.*.json`, `authT`, `authLocale`); Almanca/İspanyolca seçen panelde İngilizce görür. Öğrencinin geçersiz linki tarayıcının diline göre, hiçbiri değilse İngilizce (eskiden Türkçe); kök `<html lang="en">`, açıklama İngilizce. Okul revizesi: "Dile rağmen metinlerde Türkçe çıktısı var". Açık: öğrenciye gösterilen yer tutucu adresler `okul@kademe.local` / `destek@kademe.local` gerçek değil; de/es/ar onay metni İngilizce, "Türkçe metni göster" düğmesi duruyor.
Son güncelleme: 2026-10-07 (Gelişmiş: tek kutu, AI önce, `platform/solutions` dalında, yerelde gerçek Gemini ile denendi; canlıya çıkmadı). Önceki: 2026-10-06 (işe alım plan 2b, görsel akış ve rehberli panel, `platform/solutions` dalında; bulut oturumunda tip, lint, test ve build ile doğrulandı, veritabanı betikleri ve tarayıcı turu yerel oturumu bekliyor; canlıya çıkmadı).
Önceki: 2026-10-05 (işe alım plan 2, aday akışı, platform/solutions dalında, yerelde doğrulandı; canlıya çıkmadı); 2026-10-04 (çekirdek ayrımı ve işe alım plan 1, kütüphane ve alımlar, `platform/solutions` dalında, yerelde doğrulandı; canlıya çıkmadı).
**Canlıda**: https://kademe.kadiray.com, `main` commit `5e90445` (2026-10-26 ~10:50 UTC: tur 4; ayrıntı "Tur 4: 2026-10-26"). Önceki: `0d031ed` (2026-10-25 ~10:10 UTC: tur 3; ayrıntı "Tur 3: 2026-10-25"). Önceki: `7b9e05c` (2026-10-24 ~01:10 TSİ: tur 2; klavyeli not defteri, sağ üstte tanıtım düğmesi, format karışımı, A0 sonuç seviyesi; ayrıntı "Tur 2: 2026-10-24"). Önceki: `1eafbb4` (2026-10-23 ~20:00 UTC: ürün turu; yeni formatlar, resimler, seviye başına 3 form, öğrenci analizi, not araçları, anlatımlı tanıtımlar, Almanca panel; ayrıntı "Canlıya çıkış: 2026-10-23 ürün turu"). Önceki: `8ea4bfe` (2026-10-21 14:02 UTC: giriş ekranı İngilizce ve dört dilli bayrak seçici, öğrenci tarafında Türkçe sınav adı ve geçersiz link sızıntısı giderildi; HTTPS'te dört dil ve Almanca geçersiz link kontrol edildi). Önceki: `70912f7` (2026-10-19 11:49 UTC: soru havuzu ÖSD/telc/TestDaF derslerine göre yenilendi, Richtig/Falsch, yazılan numara ve saat eşleşmesi, gözetimde yanlış "sekmeden ayrıldınız" uyarısı ve Meet düzeltmesi; ayrıntı "Canlıya çıkış: 2026-10-19 soru havuzu ve gözetim"). Önceki: `bcc9d44` (2026-10-18 18:41 UTC: okul test revizyonu). Önceki: `2cf125c` (2026-10-16 18:45 UTC: krem zemin yerine Campus German beyazı ve soğuk griler; ondan önce `8e945da`, Campus German görünümü, Plan 1; ayrıntı "Canlıya çıkış: Campus German görünümü, Plan 1"). Önceki sürümler (aşağıdaki "Canlıya çıkış" bölümleri): `ab951b1` (okul yöneticisi geri bildirimi), `1d8d4c6` (onSET yerleştirme), `5a4f97e` (kurs grubu sürümü, 2026-10-14), `02760e3` (2026-10-07 akşam: Bugün yeni tasarım, 3 adımlı alım sihirbazı, "en az 2 değerlendirici" kuralı kaldırıldı, soru bankası v2; ayrıntı "Canlıya çıkış: sihirbaz ve banka v2"), `0142ff0` (Gelişmiş). Önceki not: commit `739f218` (`main`, 2026-10-05 sınav sıcak düzeltmesi; ayrıntı "Kararlar ve sapmalar"da).
Canlı veritabanı kullanıcı onayıyla sıfırlandı: eski işe alım verisi yok,
panel kullanıcıları (parolalarıyla) taşındı, banka ve iki sınav yüklendi.

## Kurs sınavları: 2026-10-28 (spec `docs/superpowers/specs/2026-10-28-course-tests-design.md`)

Kullanıcı: okulun öğretmeninin kur sonu sınavlarıyla sistemi besle, A1.1/A1.2/B1.1/B1.2 gibi modüller olsun; soru
turundan sonra "direkt bitirene kadar çalış, en sonda canlıya al, öğretmene bir şey sorma".

- **Yeni sınav türü `COURSE_TEST`** (göç 0029: `exam_mode`, `ai_purpose COURSE_RUBRIC`, `items/stimuli.course_form`,
  `items.course_order`, `response_gradings.course_proposal/course_points`). 8 sınav, her biri A ve B formu (16 form):
  kurs ara sınavı Zwischentest A1.1, A2.1, B1.1, B2.1; kurs sonu sınavı Abschlusstest A1, A2, B1, B2. Sınavlar telc
  sırasıyla Lesen, Sprachbausteine, Hören, Schreiben, Sprechen; ara 56, son 74 puan.
- **Puan ve karar:** her birim 1 puan; yazma 3 ölçüt x 0-3, konuşma görev başına 5 ölçüt x 0-4 (öğretmenin formu).
  Ara sınav %60, kurs sonu %65 + konuşma %60 + İnhalt > 0; kalanlara puan aralığına göre kurs önerisi (L.2, L.1, alt
  seviye) ve "Schwerpunkt". AI (Gemini) önerir, öğretmen onaylar; AUSSPRACHE dökümden ölçülemez, öğretmen girer.
- **Ekranlar:** davette "Kurs ara/sonu sınavı", kurs ve form seçimi (A/B sırayla, dönen öğrenciye görmediği form);
  öğrenci listesinde kurs, puan ve Bestanden; sonuç sayfası değerlendirme formu gibi (bölüm tablosu, ölçüt seçicileri,
  ana nokta kontrolü, hata listesi, en sık hatalar, sonucu gerekçeyle değiştirme); Almanca Bewertungsbogen raporu
  ve öğrenci kopyası; konuşma görevinde maskot görevi konuşma balonunda söyler (yalnız kurs sınavında). Boşluklu
  metin 3 seçenekli (a/b/c) de olabilir.
- **İçerik:** Abschlusstest B1 Form A öğretmenin yazılı sınavı (iki anahtarlı bir cümleye bağlam eklendi); diğer 15
  form öğretmenin formatında yazıldı (A1-B1 Netzwerk neu içindekiler, B2 Goethe/telc B2 listeleri). Her form
  bağımsız kör çözümde 576/576 anahtarla aynı; 80 dinleme kaydı üretildi ve kilitlendi.
- **Doğrulama:** `tsc` temiz, `eslint` 0 hata, `vitest` (aşağıdaki sayı). Gerçek veritabanı kopyasında uçtan uca:
  öğrenci B1 formunu çözdü, Gemini yazmayı 3/3/3 ve konuşmayı ölçütlerle puanladı, öğretmen kararı ve kesinleştirme
  sonucu %68.9 ama konuşma 8/20 yüzünden "Nicht bestanden, B1.2, Schwerpunkt Sprechen" verdi (öğretmenin kuralı).
  Panel sayfaları sunucuda hatasız oluştu. Chrome turu (bu Mac'in Chrome'u, yerel inceleme sunucusu, sahte kamera):
  davet sihirbazında Kurs sonu sınavı > B1, özet "74 puan, ~95 dk, A/B sırayla"; öğrenci girişi Abschlusstest B1,
  bölümler telc sırasıyla; okuma ve Sprachbausteine öğretmenin metinleri, boşlukta 3 seçenek; dinleme oynatıcısı;
  yazma görevi; konuşmada maskot cümleyi balonda yazıyor ("Stellen Sie sich bitte kurz vor."); bitiş ekranında
  puan yok; öğretmen ekranında AI önerisi, onay, kesinleştirme ("Not passed, Continue in course A2.2"), Almanca
  Bewertungsbogen ve öğrenci kopyası. Turda bulunan tek hata: 1280 px'de yazma/konuşma puanlama ekranı dar sol
  sütuna sıkışıyordu (ana nokta tablosu kelime kelime kırılıyordu); 2xl'e kadar alt alta, analiz tam genişlik
  (`848c9b7`, aynı gün canlıda, yedek `kademe-20261028-1348.dump`). **Doğrulanmadı:** gerçek mikrofonla konuşma
  kaydı, yazdırma (A4), canlıda bir kurs sınavı.
- **Sahibe açık sorular:** ara sınav %60 eşiği (öğretmenin değil, bizim seçimimiz); öğretmenin B1 sınavındaki kör
  çözüm notları (anahtar kelime eşleşmeleri, B2 seviyesinde bir Partizip, "zu kamen" türü çeldiriciler) aynen bırakıldı;
  B1 sözlü kartındaki "Herkunft" maddesi kullanılmadı; dinlemeler ve formlar bir Almanca öğretmeni tarafından
  okunmadı.
- **Doğrulama sayıları:** `vitest` 489 dosya 6891/6891, `tsc` temiz, `eslint` 0 hata (1 eski uyarı).
- **Canlıya çıkış (2026-10-28 ~12:45 UTC):** çalışan bölüm 0 iken `pg_dump` (`kademe-20261028-1245.dump`, 1.27 MB), servis
  ve 5 zamanlayıcı durdu, `git pull` (`e0edd14` -> `2df4790`), `pnpm install`, `db:migrate` (0029), build, `.next/cache`
  silindi, hepsi başladı; `/login` 127.0.0.1 ve HTTPS 200, `PROCTOR_DEV_FAKE` yok, build'de `Zwischentest`,
  `COURSE_RUBRIC`, `course_form` var. Banka: onaylı başlangıç listesi `seed-approved-before-20261028-1252.txt`;
  80 kurs sesi yerelde üretilip `/var/lib/kademe/storage/bank/audio/` altına kopyalandı; `bank:topup` 424 kurs sorusu ve
  112 metin/kayıt ekledi (form başına 21 ya da 32), `bank:tts` 80/80 (0 hata), `--retire-stale --sync-seed` 0
  değişiklik, sesi olmayan onaylı dinleme 0, banka 754 onaylı başlangıç sorusuyla aynen. Canlıda tarayıcı turu
  yapılmadı; kurs şablonu ilk kurs davetinde yayınlanır. Geri dönüş: servis ve zamanlayıcıları durdur,
  `git checkout e0edd14`, build, başlat (0029 geri alınmaz; eski kod yeni kolonları ve kurs satırlarını yok sayar, ama
  eski kod kurs satırlarını rastgele çekilişte görür: geri dönülürse önce `update items set status='RETIRED' where
  course_form is not null`).

## Tur 4: 2026-10-26 (sahip mesajları 2026-10-25 akşam, spec `docs/superpowers/specs/2026-10-26-exam-round-4.md`)

Sahip: okul en çok seviye doğrulamayı kullanacak, dilbilgisi yerleştirmedeki gibi metin üzerinden boşluk doldurma
olsun; A0 belgede ve değerlendirmede olabilsin, konuşma ve yazmada hiç yok; raporda Türkçe metin çıkıyor, rapor
tamamen Almanca olsun; bitince canlıya al.

- **Seviye doğrulama dilbilgisi (WP1):** `relativeTexts` (GRAMMAR, beyan edilen seviyeye göre ofset; ölçeğin
  ucunda A1/C2'ye katlanır, aynı tür ve seviye bir kez). Şablon: L-1, L, L+1 çoktan seçmeli boşluklu metin + L'de
  kelime havuzu, 15 dk (A1 ve C2 beyanında 3 metin). Eski yapılandırmalar aynen planlanır. Şablondan yayınlanmış
  eski seviye kontrolü ilk şablon davetinde emekliye ayrılır, yenisi yayınlanır (`ensureTemplateBlueprint`; yerel
  kopyada denendi). Gönderilmiş davetler eski formuyla kalır. Simülasyon (4000/hücre, tohum 2026 ve 7): Almancası
  olmayan A2 beyanı A0 %45-47 -> %97.6; beyan merkezinde tahmin eden öğrenci FAIL A1 %8 -> %9-10, A2 %0.2 -> %0.6-0.9;
  bilmediğini boş bırakan öğrenci A2 beyanında %8 -> %14 FAIL (metin boşluğu tahmin bekler; sahip kararı açık).
- **Almanca rapor (WP2):** öğretmen kopyası (özet + soru soru) panel dili ne olursa olsun Almanca: etiketler,
  tarih (de-DE), bölüm ve seviye adları; şablonun varsayılan adı Almanca adına çevrilir ("Niveaukontrolle in vier
  Fertigkeiten"), okulun yazdığı ad aynen. AI gerekçe ve özetleri artık her yeni puanlamada Almanca
  (`DEFAULT_RATIONALE_LOCALE`, kural metinleri de); eski Türkçe/İngilizce AI notları Almanca raporda basılmaz.
  Öğrenciye onaylı geri bildirim öğrencinin dilinde: Almanca değilse raporda yerine "öğrenci kopyasında" satırı.
  Öğrenci kopyası öğrencinin dilinde kalır, Türkçe şablon adı artık sızmaz. Seviye çubuğu A0..C2 (A0 kendi hücresi).
- **A0 yazma/konuşma (WP3):** iz: boş, atlanan, ulaşılmayan görev tur 3'ten beri kural A0 önerisi alıyor; sahibin
  23 Ekim sınavı bundan önce (boş cevap AI_FAILED, seviye "-"), geriye dönük düzeltilmedi. Düzeltilen: konuşma
  kaydının transkripti boş gelirse (sessizlik) boş transkript yazılır ve kural A0 önerir (eskiden sonsuza dek
  PENDING); 24 saatte transkripti gelmeyen kayıt AI_FAILED "seviyeyi siz belirleyin" olur (A0 uydurulmaz).
  Bitiş ekranında genel seviye "A0 (Pre-A1)".
- **Doğrulama:** `tsc` temiz, `eslint src scripts` 0 hata, `pnpm test` 452 dosya 5890/5890. Claude in Chrome
  (yerel inceleme sunucusu, kopya veritabanı): rapor Almanca, A0 hücresi; şablondan B1 seviye doğrulama daveti,
  dilbilgisi girişi "4 short texts ... 15 min", sunulan plan A2/B1/B2 boşluklu metin + B1 kelime havuzu.
  Doğrulanmadı: yeni Almanca gerekçe istemi gerçek modelle koşmadı (kalibrasyon yok), Scribe'ın sessiz kayda
  gerçek cevabı (taklit edildi), A4 sayfasının baskıda tek sayfaya sığması.
- **Canlıya çıkış (2026-10-26 ~10:50 UTC):** çalışan bölüm 0 iken `pg_dump` (`kademe-20261026-1049.dump`, 1.2 MB),
  servis ve 5 zamanlayıcı durdu, `git pull`, `pnpm install`, `db:migrate` (yeni göç yok), build, `.next/cache`
  silindi, hepsi başladı. `/login` 127.0.0.1 ve HTTPS 200; `PROCTOR_DEV_FAKE` yok; build'de `relativeTexts`,
  `feedbackOnStudentCopy`, `noSpeech` var. Canlıda tarayıcı turu yapılmadı. Canlıdaki şablon seviye kontrolü ilk
  şablon davetinde yenilenir (o ana kadar eski sınav yayında). Geri dönüş: `git checkout 660b62b` + build (göç yok).

## Tur 3: 2026-10-25 (sahibin gece turu, spec `docs/superpowers/specs/2026-10-25-exam-round-3.md`)

Sahip: başlamadan önce "uygulamaları kapatın, ekranınız görünür" uyarısı görünür olsun; kayıt göstergesi saatin
yanına; ses algılanınca uyarı büyük olsun; "Welcher Satz passt in welche Lücke?" akışı (metindeki boşluğa tıkla,
açılır liste, kullanılan cümle düşer); eşleştirme, Ja/Nein ve ilan kartları düzgün; yazma görevinin tipografisi;
konuşma ekranı; tanıtım videoları; sınav sonu anketi ve puan; kitaplardan yeni formatlar; AI değerlendirmesi
standartlara göre ve tekrar tekrar ölçülerek, A0 dahil. Hepsi yerleştirme VE seviye doğrulama için (ortak ekranlar).
Kullanıcı onayı: "bittikten sonra canlıya al", "tüm izni veriyorum".

- **Başlamadan önce (WP3):** sistem kontrolünün son adımı tek kart: sarı kutuda "diğer uygulama ve sekmeleri
  kapatın" ve politikaya göre "ekranınız/kameranız/sesiniz kaydedilir, öğretmeninize görünür"; altında kurallar;
  "Diğer uygulamaları kapattım" kutusu işaretlenmeden başlat düğmesi kapalı (tam ekran hareketi aynı tıklama).
  Kayıt göstergesi saatin sağında çip (kırmızı nokta, kısa metin, tam metin ipucu). VOICE ve NO_FACE artık üst
  çubuğun altında büyük sarı kart (`ProctorNotice.tsx`, 19px, ikonlu, tıklamayı engellemez, kırmızı değil);
  RECORDED/SECOND_SCREEN eski ince satır.
- **Eşleştirme (WP1):** metne yerleştirmede boşluk işaretleri metnin içinde düğme; tıklayınca cümle listesi
  (listbox), başka boşlukta kullanılan cümle alta iner ("1. boşlukta"), seçmek taşır. Diğer eşleştirmelerde her
  satıra tek "Seçin ..." listesi. Sürükle-bırak ve yapışkan şerit bu iki türde kalktı (C-test/kelime havuzu aynı).
  Bağlama hep ya hiç: işaret bulunamazsa satır başına liste. Richtig/Falsch ve Ja/Nein numaralı, eşit genişlikte
  bölmeli düğme. İlan kartlarında harf + başlık tek satır. Cevap biçimi ve puanlama değişmedi.
- **Konuşma ve yazma (WP2):** yazma/konuşma görevi rol başına tek ağırlık (`presentTask`); konuşmada sağda tek
  kayıt paneli (Hazırlanın -> Konuşun -> Kaydedildi, halka sayaç, tek büyük düğme, kayıt noktası ve mikrofon
  seviyesi); alt çubuk hazırlık/kayıtta "Boş bırak" göstermez. Kayıt ve yükleme mantığı değişmedi. Isınma
  ekranındaki konuşma önizlemesi aynı panel.
- **Anket (WP4):** bitiş ekranında isteğe bağlı kart (geniş ekranda kapanış kartının yanında): 1-5 yıldız, iki
  1-5 soru (talimatlar, ekran), teknik sorun evet/hayır, 1000 karakter yorum. `POST /api/c/[token]/exam/feedback`,
  ikinci gönderim ilkini korur. Göç 0028 `exam_feedback` (yalnız ekler; (assessment, org) bileşik FK). Panelde
  sonuç sayfasında "Rückmeldung des Prüflings", Gelişmiş altında `/exam/feedback` özeti. Sonlandırılmış sınavda yok.
  Saklama: aday kaydı silinince cascade ile gider.
- **Banka (WP6):** 94 yeni madde, 33 metin/kayıt (20 dinleme), 7 format/varyant: kısa duyurular (A1-B2, iki not
  alma), dört kişili "kim ne diyor" (A2-B1), basılı bilgiyi düzeltme (B2-C2), başlık eşleştirme (B1-C1),
  okur yorumları lehte/aleyhte Ja/Nein (B1-B2), mektup boşluklu metni ve "ilan + cevap" Sprachbausteine, yeni
  yazma/konuşma görevleri. 126 eski talimat tek üslupta yeniden yazıldı (istem seed anahtarının parçası: yeni
  madde olarak girer, eskisi `--retire-stale` ile emekliye). Yerelde: 1335 -> 1555 madde, onaylı başlangıç
  660 -> 880 -> (emeklilik) 754, metin/kayıt 190 -> 223. Kör çözüm 79/79. Ayrıntı ve tablolar
  `docs/research/formats-2026-10-25.md`. Yeni renderer isteyenler (yapılmadı): C2 düzeltme okuma, çok cevaplı
  tablo, "2 görevden birini seç".
- **AI puanlama (WP5):** kural katmanı (`grading-rules.ts`: boş, görevi kopyalama, Almanca değil, çok az kelime
  -> A0 önerisi, `ai_model='rule'`), sıkılaştırılmış istem (mutlak seviyeler, kriter başına Almanca yapı ve hata
  örüntüleri, seviye başına çapa cevap, uzunluk seviye değildir), `structure-counts.ts`. Kalibrasyon seti 85 özgün
  cevap (A0-C2, 25 tuzak), `pnpm grading:calibrate`. Gemini 3 koşu: tam uyum %49.4 -> %83.5, bir seviye içinde
  %96.5 -> %100, A0 kaçırma 10/17 -> 0/17, görev tavanını aşan 0, koşular arası uyum %92.2. Rapor
  `docs/research/grading-calibration-2026-10-25/`. **Davranış değişikliği:** boş yazma/konuşma cevabı artık
  `AI_FAILED` değil, kuralla A0 önerisi (öğretmen yine onaylar); boş üretken bölümlü seviye kontrolü
  INCONCLUSIVE yerine FAIL. `verify-no-german.ts`: 120 Almancasız simüle öğrencinin 118'i A0, seviye kontrolü
  hepsi FAIL.
- **Tanıtımlar:** okuma (boşluğa tıkla, seç, kullanılan alta iner), konuşma ve yazma yeni ekranları çiziyor;
  değişen 43 anlatım parçası üretildi (`tutorial:tts`, 0 hata), konuşma de/es 45 sn altına kısaltıldı.
- **Doğrulama:** `tsc` temiz; tam `pnpm test` yeşil; `verify:exam` atılabilir kopyada "All checks passed"
  (sızıntı kontrolü artık başka bir çoktan seçmeli maddenin şık metnini sızıntı saymıyor: "um 14.30 Uhr").
  Chrome'da (sahte kamera/ekran, 3150): Hazırsınız kartı ve kutu kilidi, saat yanındaki çip, büyük ses kartı
  (elle tetiklendi), yazma görevi, konuşma paneli üç durum, metindeki boşluk listesi ve "alta iner",
  eşleştirme listesi, Richtig/Falsch, okuma tanıtımı, C1 doğrulamada başlık eşleştirme, bitiş ekranı anketi.
- **Açık / doğrulanmadı:** gerçek mikrofonla ses uyarısı ve seviye göstergesi; 20 yeni dinleme kaydı ve yeni
  anlatımlar kimse tarafından dinlenmedi; yeni Almanca içerik ve puanlama çapaları ana dili Almanca biri
  tarafından okunmadı; yerleştirme okuması p50 2971 -> 3226 kelime, süre 18 dk (sahip kararı); kapalı uçlu
  konular: konu dışı ama akıcı metin dil seviyesini korur (OFF_TOPIC bayrağıyla), ezber kalıp sayılmaz.

**Canlıya çıkış 2026-10-25 (kullanıcı onayı: "bittikten sonra canlıya al"):** `7b9e05c` -> `0d031ed` hızlı ileri.
Ön kontrol: çalışan bölüm 0, `PROCTOR_DEV_FAKE` yok. Yedek `/root/kademe-backups/kademe-20261025-1010.dump`, geri
dönüş listesi `seed-approved-before-20261025-1015.txt`. Göç 0028 uygulandı (`exam_feedback` var). Banka: topup
(+220 madde, +33 metin/kayıt, onaylı başlangıç 660 -> 880) -> `bank:tts` 20 kayıt, 0 hata -> `--retire-stale
--sync-seed` (126 emekli, onaylı başlangıç 754: GRAMMAR 227, READING 194, LISTENING 195, WRITING 60, SPEAKING 78);
sesi olmayan onaylı dinleme 0. Servis ve 5 zamanlayıcı aktif, `/login` 200 (yerel ve https), disk 3.6 GB boş.
Derlemede "Klicken Sie auf eine Lücke", "Sınavı değerlendirin", "Ekranınız kaydediliyor", "Kayıt yapılıyor",
`data-proctor-notice`, `COPIED_TASK`; `/tutorial/en/READING/gap.mp3` 200. Canlıda Chrome turu yapılmadı (yerelde
yapıldı, yukarıda). Geri dönüş: önceki `main` `7b9e05c` (göç yalnız tablo ekler), banka için listeyi geri aç ve yeni
başlangıç maddelerini emekliye ayır.

## Ürün turu 2026-10-23 (`platform/solutions`, canlıya çıkmadı)

**Durum.** Aralık `95a5b91..` bu bölümün commit'i (son kod commit'i `778d259`), `platform/solutions` dalında.
Canlıya ÇIKMADI: canlı hâlâ `main` `8ea4bfe`. Canlıya almak sahibin tek satırlık "canlıya al" onayını ister;
sahip kararı: bu turun tamamı tek bir canlıya çıkışla gider. Spec:
`docs/superpowers/specs/2026-10-23-exam-product-round.md`.

**Neler geldi.**
- Sınav ekranı: "Flag" yerine "Mark" (yer imi ikonu; metin yalnız İngilizcede değişti); ortada süre hapı,
  5 ve 2 dakika kala bölüm başına birer kez çıkan ve 12 sn sonra kendiliğinden kapanan uyarı (hiç kırmızı
  değil); `DESIGN.md` tip ölçüleriyle büyüyen başlıklar; renkli ilan kartları (sahip istisnası); yazılan
  boşluklarda tablo ve form düzeni.
- Yeni biçimler: resimler (aday resim rotası bölüm sırası + soru sırası + slot ile; anahtar ve depo yolu
  tarayıcıya gitmez), Ja/Nein ifadesi, "n tanesini işaretleyin" (MULTI_CHOICE `pick`), açık boşluklu metin
  `OPEN` (yerleştirme şablonunda C1 ve C2, aşağıda), Sprachbausteine 15, metne yerleştirme 5/7, görüş
  eşleştirme, 3-4 sesli "kim ne diyor", tablo tamamlama, form doldurma, tabela-resim eşleştirme, resimli
  çoktan seçmeli, grafikle yazma ve konuşma (özgün SVG grafikler), konuşmada resimli ilk görev.
- Dinleme: kayıt başına dinleme hakkı (B2'den itibaren bir kez); dört TTS sesi (A Kore kadın, B Charon erkek,
  C Puck erkek, D Leda kadın).
- Motor: boşluk başına konu ve konu kataloğu; tekrar giren öğrenci (aynı kurum + e-posta) önce görmediği
  soruları alır (ilk kez girenin çekilişi aynı kaldı); konuşmada önce resimli görev.
- Sonuç: öğrenci analizi (bölüm başına doğru/yanlış/boş, çalışılacak ve iyi giden konular, örneksiz onaylı
  not); öğretmen her sonuçta seviyenin gösterilip gösterilmeyeceğini seçer (`exam_results.level_shown`,
  denetim satırı); öğrencinin yazdırma sayfası `/a/[token]/done/print`, panelde `?copy=student`; öğretmen
  soru soru kopyayı tutar.
- Sınav yardımcıları: not araçları (vurgulama, altını çizme, kalem, silgi, geri alınabilir temizleme; yalnız
  `sessionStorage`); anlatımlı "nasıl çalışır" turları (5 bölüm x 5 dil, `public/tutorial` altında 175 mp3,
  ses Kore).
- Diller: öğrenci varsayılanı İngilizce; yönetim paneli Almanca (Sie), sözlük `docs/i18n/glossary-de.md`.
- Banka: başlangıç bankası 660 madde ve 136 metin/kayıt (atılabilir `kademe_final_check` üstünde `db:seed`
  sayımı). İnceleyicinin yerel `bank:topup` sayımı: `kademe_platform`'da madde 849 -> 1334, metin/kayıt
  78 -> 190; 2026-10-23 akşamı orada 1339 madde (923 APPROVED, 411 RETIRED, 5 DRAFT) ve 190 metin/kayıt.
  Seviye başına 3 form hedefi; 89 resimlik katalog (83 fotoğraf Pexels/Unsplash, 6 özgün grafik); seviye
  başına iki Opus kör çözüm turu; özgünlük kontrolü 0 eşleşme.
- Göç 0026: `stimuli.max_plays` (CHECK 1..3), `candidates (org_id, lower(email))` dizini,
  `assessments.locale` varsayılanı `'en'`, `exam_results.level_shown`.

**Son düzeltme dalgası (2026-10-23).**
- Anlatım her karede duruyordu: `TutorialPlayer`'ın ses ref'i satır içi bir fonksiyondu, oynatıcı her
  animasyon karesinde yeniden çizildiği için React eski ref'i null ile çağırıp sesi durduruyordu. Artık id
  başına sabit bir ref var (`tutorial/audio-refs.ts`), sesler yalnız oynatıcı kapanınca durur (birim testi;
  tarayıcıda dinlenmedi).
- Demo resimleri bankada kullanılamaz: A1 "Zettel in der WG-Küche" artık resmi gitar yerine taksi (anahtar
  aynı; madde yeni seed key alır); katalogda üç demo resmi `reserved: "tutorial"`, `img()` onları reddeder;
  bir test `public/tutorial/img` baytlarını bankanın kullandığı her resimle karşılaştırır.
- AI öğrenci notu: resmi hitap (siz, Sie, usted, Arapçada resmi, İngilizcede nötr); modele genel ve bölüm
  seviyesi gitmez (öğretmen seviyeyi gizleyebilir).
- Yazdırma sayfası tarihi: sonucun kesinleştiği gün (yoksa sınav günü), paneldeki öğrenci kopyasıyla aynı
  kaynak (`sheet-date.ts`); eskiden yazdırıldığı gündü.
- `verify:exam`: kelime havuzu sözcükleri, açılır seçenekler ve öğrencinin kendi kaydedilmiş cevabı artık
  sızıntı sayılmıyor (eski betik aynı veritabanında "Erfahrung" için yanlış FAIL verdi); `storageKey` ve
  `bank/images/` taraması; resimli bir soru sunulunca resim rotası `image/webp` dönüyor mu (rota işleyicisi
  süreç içinde çağrılır). `kademe_final_check` üstünde 43 `ok`, 0 FAIL, "All checks passed".
- Açık boşluklu metin şablonda: `scripts/simulate-placement.ts` (a) C1 ve C2 boşluklu metin yerine açık
  boşluklu metin, aynı 30 dk ve (b) eski forma ek olarak (40 dk) denedi. İkisi de iki tohumda kapıdan geçti,
  (a) seçildi. Kapı satırları önce: "6 cloze A1-C2 + 3 word banks A2-B2, 30 min: PASS" (iki tohum); sonra:
  "(a) cloze A1-B2 + word banks A2-B2 + open C1, C2, 30 min: PASS" (iki tohum). Tablolar
  `docs/EXAM-ENGINE.md` "Açık boşluklu metin yerleştirmede". AI oluşturucunun yeniden ölçeklemesi açık
  boşluklu metni boşluklu metin merdivenine koyar (`exam-config.ts: textsFor`).
- Küçükler: süre uyarısı 12 sn (spec), kayıt testi `exam.pickFull`, `EXAM-ENGINE.md` konu kimliklerinin
  tarayıcıya gittiğini (gizli değil, yalnız etiket ve sayı gösterilir) söylüyor.
- Doğrulama: `tsc --noEmit` temiz; `eslint src scripts` 0 hata (1 eski uyarı, `exam/students/page.tsx`
  `StudentRow`); `pnpm test` 414 dosya, 5292 geçti + 4 todo; `pnpm build` geçti (Next.js 16.3.4 Turbopack,
  `::highlight` için 4 eski CSS uyarısı); `pnpm exam:form-timing` koştu.

**Canlıya çıkış tarifi (sırayla).**
1. Önce: çalışan bölüm yok; disk yeri (katalog resimleri depoya yaklaşık 6.5 MB, tutorial sesi checkout
   içinde yaklaşık 5.7 MB, yeni dinleme sesleri); ortamda `PROCTOR_DEV_FAKE` yok.
2. `pg_dump` ile yedek: `/root/kademe-backups/`.
3. Deploy betiği (git pull, install, göç 0026, build). Tutorial mp3'leri checkout ile gelir. `bank:images`
   canlıda ÇALIŞTIRILMAZ (yazarlık aracı; webp ve manifest commit'te).
4. Geri dönüş için onaylı başlangıç maddelerini kaydet:
   `\copy (select id from items where origin='SEED' and status='APPROVED') to '/tmp/seed-approved-before.csv'`
5. Yeni maddeleri ekle, henüz hiçbir şeyi emekliye ayırma:
   `pnpm bank:topup --production --confirm-db=127.0.0.1:5434/kademe` (yaklaşık 82 katalog resmini yükler,
   "images: N uploaded" yazar). Yerleştirme şablonu artık C1 ve C2 açık boşluklu metin ister; canlı bankada
   bu adımdan önce yoktur, o arada şablondan davet `TEMPLATE_COVERAGE` dönebilir (birim testine göre;
   canlıda denenmedi). 3 ile 5 arasında davet açılmasın.
6. `pnpm bank:tts`, "failed 0" görülene kadar (yerelde 64 kayıt flash-lite yedeğiyle üretildi; canlıda ses
   farklı çıkar: VM'de birkaç kayıt dinlenmeli).
7. `pnpm bank:topup --production --confirm-db=127.0.0.1:5434/kademe --retire-stale --sync-seed` (boşluk
   konularını ve dinleme haklarını taşır, yeniden kurgulanan kayıtları ve değişen A1 maddesinin eskisini
   emekliye ayırır).
8. Önerilir: bütün sırayı önce yerelde `kademe` kopyası bir `_check` veritabanında prova et, sayıları yaz.
9. Not: şablondan yayınlanmış eski yerleştirme sınavı, şablon değiştiği için ilk şablon davetinde emekliye
   ayrılır ve yenisi yayınlanır (`ensureTemplateBlueprint`, birim testleri; canlıda denenmedi).

**Duman testleri.** `/login` 200; `select count(*) from stimuli where section='LISTENING' and audio_key is
null` 0; şablon kapsamı tam (her şablondan bir davet `TEMPLATE_COVERAGE` dönmez); HTTPS üzerinden bir dev
linkinde resimli soru (resim rotası 200 `image/webp`); `/tutorial/en/GRAMMAR/gap.mp3` 200; sunulan CSS'te
`::highlight(kademe-mark-yellow)`; sunulan bir chunk'ta "Watch how it works" ve "Remove mark"; panel DE'ye
geçer.

**Geri dönüş.** Göç yalnız ekler (eski kod yeni şemada çalışır); resimler ve sesler içerik adreslidir,
kalabilir; 4. adımdaki listeyi geri aç (`update items set status='APPROVED' where id in (...)`) ve yeni
başlangıç maddelerini emekliye ayır; önceki `main` `8ea4bfe`.

**Açık sahip kararları.**
- Şablon süreleri: yerleştirme okuması `exam:form-timing` p50 20 madde / 2948 kelime (p95 23 / 3539) 18
  dakikada; dinleme 16 madde (şablon yorumu 12 der); seviye kontrolü okuması p50 C1 2662, C2 3080 kelime 25
  dakikada. `pnpm exam:form-timing` ile yeniden zamanlanmalı.
- Açık boşluklu metin: (a) seçildi; metin başına 3.5 dk yazma süresi varsayımı doğrulanmadı; daha temkinli
  seçenek (b), 40 dk dilbilgisi.
- `NONE` görünürlüklü ve otomatik yayınlı sınavlar artık analizi yayınlar (seviye gizli); daha önce yayınlanmış
  `NONE` sonuçlar da artık analizi gösterir.
- Resim lisansları (manifestte kaynaklar var).
- Tekrarlar: konuşma 4. denemeden itibaren bir resimli görevi tekrarlar; uyarlamalı bölümler önceki
  maddelerden kaçınmaz.
- Tutorial sırasında sekmeden ayrılmak kaydedilir ama uyarı verilmez.
- A1/A2 seviye kontrollerinde aynı nesne fotoğrafı iki farklı soruda görünebilir.

**Doğrulanmadı.** Chrome turu yok (en/de/ar, not araçları, tutorial ve anlatımın kesilmeden çalması, bitiş
ekranında seviye gösterili ve gizli, yazdırma kopyası ve tarihi, 1366'da Almanca panel, gözetim günlüğü):
Chrome uzantısı bağlantısı koptu, son düzeltme dalgasında da tarayıcı açılmadı. 175 anlatım parçası ve yeni
dinleme kayıtları dinlenmedi. Panelin ve yeni içeriğin ana dili Almanca olan biri tarafından okunması yok.
Açık boşluklu metnin gerçek süresi ve yeniden ölçeklenmiş AI formları simüle edilmedi. `verify:exam` yalnız
atılabilir `kademe_final_check` üstünde koştu (sonra silindi). Turbopack üretim build'i yerelde geçti; canlı
deploy betiğinin aynı build'i kullandığı denetlenmedi.

**Yeni betikler.** `bank:images`, `tutorial:tts`, `bank:originality`, `bank:blind-export` /
`bank:blind-compare`, `exam:form-timing`; `scripts/simulate-placement.ts` açık boşluk denemeleriyle ve
`verify:exam` resim rotası kontrolüyle genişledi.

## Ürün tek cümlede

Almanca dil okulları için web tabanlı sınav platformu: öğrencinin seviyesini A1-C2
arasında sıfırdan belirler (seviye tespiti) ya da beyan ettiği seviyeyi taşıyıp
taşımadığını ölçer (seviye doğrulama). Dilbilgisi, okuma, dinleme, yazma ve konuşma
(kayıtlı video) bölümleri; güçlü tarayıcı gözetimi; yazma ve konuşmada AI önerir,
öğretmen karar verir. Kurs önerisi yapmaz.

Eski işe alım ürünü kaldırıldı; son hali `610da60` commit'inde.

Belgeler: `docs/design/EXAM-UX.md` (ekranlar, Sally + airbnb-ux), `docs/EXAM-ENGINE.md`
(ölçme modeli ve doğruluğu), `docs/PROCTORING.md` (ne görülür, ne görülmez, uyum).
`docs/PLAN.md` eski ürünü anlatır, tarihçe olarak durur.

## Çalıştırma

```bash
docker compose up -d        # Postgres 5434
pnpm db:migrate             # sürümlü göçler (drizzle/migrations) + drizzle/sql
pnpm db:reset               # SADECE yerel DB (5434 değilse reddeder): şemayı sıfırlar, göçleri baştan uygular
pnpm db:seed                # banka + sınavlar + 3 öğrenci; dinleme sesleri önbellekten
pnpm dev --port 3100
```

- Şema değişikliği: `src/db/schema` düzenle, `pnpm db:generate --name <ad>`, üretilen SQL'i gözden geçir (veri taşıyan adım elle yazılır), `pnpm db:fingerprint` ile boş bir push veritabanına karşı karşılaştır. `drizzle-kit push` kalıcı bir veritabanında artık kullanılmaz.
- Push ile kurulmuş eski bir veritabanı: önce `pg_dump`, sonra bir kez `pnpm db:migrate --adopt-baseline`.
- Platform yapısı: çekirdek + çözümler. Çözümler `src/solutions/<ad>/`, kayıt `src/solutions/registry.ts` (istemci) ve `registry.server.ts` (sunucu). Çekirdek kodun çözüm klasörüne doğrudan import'u ESLint ile yasak.
- Panel: sınav sayfaları `/exam/students`, `/exam/exams`, `/exam/bank` (eski adresler 307 ile yönlenir). Yan menü HIRING-UX 4.1.
- Aday API: sınava özel uçlar `/api/c/[token]/exam/*`; eski yollar bir sürüm boyunca rewrite ile çalışır (`src/lib/legacy-routes.ts`, sonra silinecek).
- Rol adı: `TEACHER` artık `MANAGER` ("Yönetici").
- Ortak yerel `kademe` veritabanı hâlâ eski şemada (rolü hâlâ `TEACHER`). Bu dalı ona karşı çalıştırmak için orada da bir kez `pnpm db:migrate --adopt-baseline` gerekir; başka oturumlar da bu veritabanını kullandığı için karar kullanıcıda. Bu dalın doğrulamaları ayrı `kademe_platform` veritabanında yapıldı.
- `pnpm db:seed-library`: kütüphane başlangıç içeriği (5 seviyeli skala, 8 yetkinlik TR+EN, 1/3/5 çapaları, gözlem etiketleri). Yalnızca yerel 5434, `kademe` paylaşımlı veritabanını reddeder; kütüphane boşsa aynı içerik `/library/competencies`'teki "Başlangıç içeriğini ekle" ile de yazılır.
- `pnpm verify:hiring-immutability` ve `pnpm verify:hiring-setup`: yalnızca adı `_check` ile biten geçici bir veritabanında, her biri ayrı ve temiz bir veritabanında:
  ```bash
  docker exec kademe-db psql -U kademe -d postgres -c "drop database if exists kademe_hiring_check" -c "create database kademe_hiring_check"
  DATABASE_URL=postgresql://kademe:kademe@localhost:5434/kademe_hiring_check pnpm db:migrate
  DATABASE_URL=postgresql://kademe:kademe@localhost:5434/kademe_hiring_check pnpm verify:hiring-immutability   # ya da verify:hiring-setup
  docker exec kademe-db psql -U kademe -d postgres -c "drop database kademe_hiring_check"
  ```
- İşe alım paneli: `/hiring/openings` (Alımlar), bir alımın sekmeleri Genel bakış, Değerlendirme (Özet, Kurucu, AI taslağı, Puan kartı, Önizleme), Ekip ve kurallar. Kütüphane: `/library/positions`, `/library/competencies` (skalalar sekmesi dahil). Aday tarafı yok (plan 2).

- Panel: `kadiraycareer@gmail.com` / `kademe-dev-2026` (öğretmen: `ogretmen@kademe.local`, aynı parola)
- Yeni öğrenci linki: `pnpm dev:link` (seviye tespiti), `pnpm dev:link --claimed B1` (doğrulama)
- Sahte kamera/ekran yalnızca otomasyon testi için: `.env`'e YAZMAYIN; yalnızca dev sunucusunun kabuğunda `PROCTOR_DEV_FAKE=1 pnpm dev --port 3100` ile başlatın, iş bitince bayraksız yeniden başlatın. **Varsayılan kapalı.** Açıkken öğrenci sayfalarının üstünde kırmızı "DEV" şeridi çıkar; gerçek cihaz testinden önce kapatın. Üretimde hiç çalışmaz.
- Cron uçları (CRON_SECRET ile): `/api/cron/close-expired`, `/transcribe`, `/grade`,
  `/proctor-review`, `/purge-retention`
- Dinleme sesi eksikse: `pnpm bank:tts`

## Panel girişi (2026-10-06)

- `PANEL_PASSWORD_HASH` sunucu ortamında tanımlıysa giriş ekranı yalnızca "Panel şifresi" sorar; doğru şifre, kuruluşun oluşturulma tarihine göre ilk etkin OWNER hesabıyla oturum açar. Her giriş denetim kaydına `auth.panel_login` olarak yazılır (şifre asla yazılmaz).
- Tanımlı değilse eski e-posta + parola girişi aynen çalışır (yerel geliştirme ve testler bunu kullanır).
- Değeri üretmek: `pnpm panel:hash` (şifreyi iki kez gizli sorar) ya da `printf '%s' "$SIFRE" | pnpm -s panel:hash`. Çıktı tek satırdır: argon2id özetinin base64url hâli; bunu `PANEL_PASSWORD_HASH=<satır>` olarak ortam dosyasına (canlıda `/etc/kademe/kademe.env`) yazıp uygulamayı yeniden başlat. Ham `$argon2id$...` biçimi de kabul edilir, ama Next'in `.env` okuyucusu `$` işaretlerini tek tırnak içinde bile bozar; base64url biçimi bu yüzden var. Bozuk bir değer görülürse uygulama günlüğe hata yazar ve e-posta girişine düşer.
- Şifrenin kendisi depoya, testlere, günlüklere yazılmaz; yalnızca özet sunucu ortamında durur.
- Kaba kuvvet sınırı: aynı IP'den 15 dakikada 5 hatalı denemeden sonra 15 dakika kilit (IP, `X-Forwarded-For`'un son girdisi). Sayaç sunucu sürecinin belleğinde: yeniden başlatmada sıfırlanır, birden fazla süreç olursa her biri ayrı sayar.
- Bu kipte e-posta ile giriş kapalıdır: davetle eklenen MANAGER/REVIEWER kullanıcıları kurulum linkinden sonra tekrar giriş yapamaz, herkes OWNER olarak girer.

## Doğrulananlar (komut çıktısıyla)

| Ne | Kanıt |
|---|---|
| Tip, lint, test, build | `tsc` temiz, `eslint src scripts` temiz, `pnpm test` 467/467, `pnpm build` 51 rota |
| Uçtan uca sınav motoru | `pnpm verify:exam` tüm kontroller geçti: iki tam sınav, 95 durumda sızıntı taraması, sabit süre, yeniden yüklemede aynı soru, yanlış bölüm reddi, süre sonrası yazma reddi, dinleme hakkı sınırı, tek deneme |
| Uyarlanabilir doğruluk | simülasyon, `docs/EXAM-ENGINE.md` tablosu |
| Gerçek AI puanlama | `pnpm verify:grading`: Gemini `gemini-3.6-flash`, 10-13 sn, tüm kanıt alıntıları cevapta bulundu, telaffuz değerlendirilemez işaretli, ai_runs yazıldı |
| Gerçek AI gözetim ikinci bakışı | `pnpm verify:proctor`: 2 kare Gemini'ye gitti, 5 sn, "iki kişi" iddiasını düz karelerde doğrulamadı (UNCLEAR) |
| Dinleme sesleri | 18 kayıt Gemini TTS ile üretildi (49-110 sn), tarayıcıda gerçekten çaldı |
| Öğrenci akışı, Chrome'da (sahte medya) | onay, sistem kontrolü (7 satır sırayla), yeniden yükleme kapısı, uyarlanabilir dilbilgisi (doğru cevap sonrası B2 soru), okuma düzeni, dinleme, yazma (autosave, umlaut şeridi), konuşma kaydı + parçalı yükleme, bitiş ekranı, izlerin kapanması |
| Gözetim verisi, Chrome'dan | yapıştırma ve sağ tık engellendi, "birden fazla kişi" şeridi, olaylar ve kareler (başlangıç, periyodik, ihlal) veritabanına düştü, AI incelemesi kuyruğa girdi |
| MediaPipe modelleri | kendi sunucumuzdan yüklendi (`public/proctor/1.0.1`, sha256 sabit) |
| Öğretmen paneli, Chrome'da | Bugün kuyruğu, sonuç ekranı, AI önerisini onaylama, gerekçeyle değiştirme, kesinleştirme, bütünlük sekmesi ve işaret onaylama |
| Panel rotaları | 15 rota × TR/EN, hepsi 200 |
| Çekirdek ayrımı (yerel) | `tsc` temiz, `eslint src scripts` temiz, `pnpm test` 631/631, `pnpm build` 52 rota (`/_not-found` dahil); `pnpm verify:exam` ve `pnpm verify:guard` tüm kontroller geçti (`kademe_platform` veritabanında) |
| Göç provası (yerel 5434) | `kademe` yedeği geri yüklendi, `--adopt-baseline` ile 0001-0003 uygulandı, `verify:migration check` tüm satırlar ok (`dualWriteDrift` atlandı: 0001-0003 tek `db:migrate` içinde çalıştığı için eski kolonlar kontrolden önce silinmişti); yedek ikinci kez geri yüklenip aynı sayımlar alındı |
| Çekirdek ayrımı, Chrome'da (yerel, 2026-10-04) | Panel: `/students` 307 ile `/exam/students`'a gitti, sonuç ekranının özet, yazma, konuşma ve bütünlük sekmeleri açıldı, AI önerisi onaylandı (sayfa `/exam/students/<id>?tab=...` üstünde kaldı), davet linki bir kez gösterildi, `/exam/exams`, `/exam/exams/new`, `/exam/bank` ve bir soru açıldı, `/dashboard` açıldı, ayarlarda roller Sahip / Yönetici / Değerlendirici (EN: Owner / Manager / Reviewer). Aday (sahte medya, kırmızı DEV şeridi görünür): onay (davette ad ve e-posta olduğu için bilgi adımı atlandı), sistem kontrolü (7 satır; bu makinede ikinci monitör bağlı olduğundan tek ekran satırı sayfa içinden elle geçildi), dilbilgisi girişi, iki cevap, yeniden yüklemede aynı soru, bölümü erken bitirme, okuma girişi; istekler `/api/c/<token>/exam/answer`, `/exam/answer/commit`, `/exam/section/start`, `/exam/section/submit` yollarına, gözetim ve kalp atışı çekirdek yollara gitti, hiç 404 yok. Sahte medya kapatılınca DEV şeridi kalktı |
| Son inceleme düzeltmeleri (yerel, 2026-10-04) | Sınav paneli eylemleri (`exam/students/[id]/actions.ts`) artık her sorguda `assessments.solution = LANGUAGE_EXAM` ister; aynı kurumdaki bir HIRING davetinde hiçbir şey yazmadıklarını 7 eylem için birim testi gösterir. `/a/<token>/rights` kayıtlı modülü olmayan bir çözümün davetini bilinmeyen token gibi gösterir (birim testi + `verify:guard`: açık ve süresi dolmuş HIRING linki, bilinmeyen tokenla aynı durum kodu ve aynı görünen metin, ad yok; sınav linkinde form duruyor). `tsc` temiz, `eslint src scripts` temiz, `pnpm test` 649/649, `pnpm build` 52 rota, `pnpm verify:exam` ve `pnpm verify:guard` (31 kontrol) tüm kontroller geçti (`kademe_platform`) |
| Geri dönüş provası (yerel 5434, 2026-10-04) | `kademe`'nin yeni yedeği (`pg_dump` 17.11, 269177 bayt) geçici `kademe_rehearsal`'a yüklendi; `capture`, `lock_timeout=10s` ile `db:migrate --adopt-baseline`, `verify:migration check` 12 satır ok. Yalnız `pg_restore --clean --if-exists` ile geri dönüş BAŞARISIZ: 23 hata, ikinci `capture` eksik kolon hatasıyla durdu, şema yarı göçmüş, `drizzle.__drizzle_migrations` 4 satırla kaldı. Düzeltilmiş yol (önce `drizzle`, `pgboss`, `public` şemalarını düşür, `public`'i yarat, sonra `pg_restore --clean --if-exists --no-owner --exit-on-error`) temiz bir göçten sonra çıkış 0 verdi; ikinci `capture` ilkinin aynısı (`diff` boş), şema parmak izi göç öncesiyle aynı (536 satır), tam SQL dökümü satır sıralanınca aynı (yalnız `item_responses` içinde 8 satırın sırası farklı), göç günlüğü ve `exam_assessments` yok, bayraksız `pnpm db:migrate` "Refusing" ile 2 döndü. Aynı göçmüş kopyada `verify-retention.ts` kuru çalıştı ve hiçbir şeyi değiştirmedi, ama kesinleşmiş sonuca bağlı medya yoktu (birleşim denenmedi). Yalnız temel göç + `drizzle/sql` uygulanmış boş veritabanının parmak izi push ile kurulmuş kopyanınkiyle aynı. `kademe_rehearsal` sonunda silindi |
| İşe alım plan 1 (yerel, kademe_platform, 2026-10-04) | `tsc` temiz, `eslint src scripts` temiz, `pnpm test` 1413/1413 (111 dosya), `pnpm build` 67 rota (`/_not-found` dahil; 15'i yeni `/hiring` ve `/library` rotası). `pnpm verify:exam` tüm kontroller geçti (24 `ok`) ve `pnpm verify:guard` 31 `ok` (`kademe_platform`, dev sunucusu 3100). Temiz `kademe_hiring_check` üstünde 0000-0009 göçleri, sonra `verify:hiring-immutability` 43 `ok`; ayrı temiz bir `kademe_hiring_check` üstünde `verify:hiring-setup` 180 `ok`; ikisinde de FAIL yok, veritabanı sonunda silindi. Em-dash taraması (`git diff --name-only 992962d HEAD`, 240 dosya): eşleşme yok. Chrome turu (`kademe_platform`'un geçici kopyası `kademe_ui_check`, sonunda silindi): pozisyon oluşturma, "Bu pozisyon için alım aç", AI taslağı (1 canlı istek), iki aşama kabulü, tek seçimli soru ve doğru cevap, AI soru kontrolü (1 canlı istek), çapa Sheet'i ve Escape, ağırlıklar 60/10/10/10/10, masaüstü ve mobil önizleme, Ekip ve kurallar, beş hazırlık satırı "Tamam", Yayınla, salt okunur kurucu, "Düzenlemeye başla" ile v2; TR ile yürüdü, sonra EN'e geçilip 12 sayfa tarandı (her sayfada tek dolu buton, em-dash yok) |
| Geri dönüş provası 0009'a kadar (yerel 5434, 2026-10-04, son düzeltme dalgası) | `kademe`'nin yeni `pg_dump` yedeği (17.11, salt okuma, 269177 bayt, 39 tablo verisi) geçici `kademe_rehearsal`'a yüklendi. `capture`: assessments 9, attempts 7, media 1, events 41, users 2, managers 1. Bayraksız `db:migrate` "Refusing" ile 2 döndü; `lock_timeout=10s` ile `db:migrate --adopt-baseline` 0001-0009 + `drizzle/sql`'i uyguladı (çıkış 0, göç günlüğü 10 satır, 4 işe alım tetikleyicisi, 15 kütüphane ve işe alım tablosu). `verify:migration check` 12 satırın hepsi ok (`dualWriteDrift` beklendiği gibi atlandı). Göçmüş kopyanın parmak izi temiz bir `drizzle-kit push` + `drizzle/sql` veritabanınınkiyle aynı (785 / 785 satır, `diff` boş, push günlüğünde hata yok). Geri dönüş "Geri dönüş B" ile: `drizzle`, `pgboss`, `public` düşürüldü, `public` yaratıldı, `pg_restore --clean --if-exists --no-owner --exit-on-error` çıkış 0. İkinci `capture` ilkinin aynısı (`diff` boş), parmak izi göç öncesiyle aynı (536 satır), satır sıralı tam veri dökümü aynı (690 INSERT satırı, `diff` boş), göç günlüğü, `exam_assessments`, `hiring_versions`, `competencies` yok, bayraksız `db:migrate` yine "Refusing" ile 2. `kademe_rehearsal` ve push veritabanı silindi; `kademe`'ye yazılmadı |
| Son düzeltme dalgası (yerel, 2026-10-04) | `tsc` temiz, `eslint src scripts` temiz, `pnpm test` 1453/1453 (117 dosya), `pnpm build` 67 rota. `pnpm verify:exam` tüm kontroller geçti (24 `ok`), `pnpm verify:guard` 31 `ok` (`kademe_platform`, dev sunucusu 3100). Ayrı temiz `kademe_hiring_check` veritabanlarında `verify:hiring-immutability` 43 `ok`, `verify:hiring-setup` 188 `ok`, ikisi de 0 FAIL; veritabanları silindi. Chrome turu atılabilir `kademe_ui_check` kopyasında (sunucu `TZ=Asia/Tokyo`, AI anahtarları boş, canlı AI çağrısı yok), sonra silindi: değerlendirici kütüphanede yalnız üyesi olduğu alımı adıyla görüyor, diğeri sayı olarak (sayfa ve RSC içinde adı ve id'si yok); önizleme bitiş ekranında canlı bölge boş, odak başlıkta; önizlemeden sonra bir taslak düzenlemesi hazırlık satırını "Önerilir"e döndürüyor; AI taslağında kabul edilmiş aşamanın "Geri al"ı geri alma şeridi gösteriyor, şeritteki "Geri al" kurucuda düzenlenmiş hâliyle geri getiriyor, başka yerde silinmiş aşamanın işareti kalkıyor; 40 sn sonra bekleme satırı "Hâlâ çalışıyor" diyor; Tokyo saatinde çalışan sunucuda son tarih "31 Oct"; Yayınla, Kapat, Yeniden aç, Düzenlemeye başla bekleme metni + disabled + aria-busy; yayın ve kapatma bildirimi adres çubuğundan kalkıyor, yenilemede tekrar görünmüyor; dev günlüğünde `ENVIRONMENT_FALLBACK` yok |
| İşe alım plan 2, aday akışı (yerel, 2026-10-05) | Hepsi bu görevde (plan 2 Görev 21) `380c41f` üstünde çalıştırıldı. `kademe_platform`'da `db:migrate` (0000-0013, yeni göç yok). `tsc --noEmit` ve `eslint src scripts` çıktısız (çıkış 0), `pnpm test` 2164/2164 (169 dosya), `pnpm build` 79 rota (`/_not-found` dahil; yeni: `/a/[token]/practice`, `/a/[token]/stage/[n]`, `/hiring/invite`, `/hiring/openings/[id]/candidates` ve 8 `/api/c/[token]/hiring/*` rotası). Dev sunucusu 3100 `kademe_platform` üstünde: `verify:exam` 24 `ok`, "All checks passed"; `verify:guard` 107 `ok`, 0 FAIL (HIRING terimi olmayan davet her işe alım ucunda bilinmeyen token gibi 404). Ayrı temiz `*_check` veritabanlarında (0000-0013): `verify:hiring-flow` 152 `ok`, `verify:hiring-setup` 188 `ok`, `verify:hiring-immutability` 43 `ok`, üçü de 0 FAIL, "all checks passed"; veritabanları silindi. Parmak izi: `drizzle-kit push` günlüğü temiz, push ile göç veritabanı `IDENTICAL` (895 satır). Em-dash taraması (`git diff --name-only --diff-filter=d 794b363 HEAD`, 214 dosya): eşleşme yok. Yasak kelime taraması (aday mesajlarında `hiring*` ad alanları, 592 metin): 2 eşleşme, ikisi de İngilizce "while" içindeki "hile" (yanlış pozitif), gerçek eşleşme yok. Sayfa düzeyinde sızıntı taraması (C10, `dev:hiring-link --sentinels`, atılabilir `kademe_ui_check`, belge ve `RSC: 1`): giriş sayfası yazılı ve tam fikstürde LEAKVISIBLE 1/1, aşama 1 yazılı 4/4, tam 4/4, aşama 2 yazılı 1/1, bitiş 1/1; her birinde TEAMSECRET 0, ekip alan adları 0, yetkinlik id'si 0 (8 id arandı; veritabanında 3 etkinlikte TEAMSECRET değeri var). Genel bakış RSC'si (5 anket cevabı, tarih 2001-02-03'e çekildi): 3 yorum düz metin, `"rating"` 0, tarih 0, TEAMSECRET 0, ortalama 3/5. Chrome turu (Claude in Chrome, `kademe_ui_check`, PROCTOR_DEV_FAKE kapalı; gerçek cihaz değil, sentetik akış: kamera ve mikrofon yerine sayfa içi sentetik akış, gerçek izin istemi yok): A1 yazılı link açılıştan ilk soruya 21,9 sn, tam fikstürde cihaz kontrolü `/check` açılışından "Her şey hazır"a 49,5 sn (otomasyon süresi, insan süresi değil); A3 giriş sayfası aşama sayısı, tahmini süre, son gün, değerlendirici sayısı, AI'nın yaptığı ve yapmadığı, kaydedilenler, saklama (180 / 730 gün, "Ayrıntılar"), veri hakları linkini "Başlayalım"dan önce söylüyor; tam turda `media_assets`: AUDIO için `audio/webm;codecs=opus`, dosya sorusu için `application/pdf` (cevap dosyası), video yazılı alternatifle cevaplandığı için video kaydı yok, ısınma ve deneme kaydı 0 satır, gözetim satırı 0, `proctor_level` OFF; listede olmayan medya türü 0; A4 ısınmada sunucuya 0 istek; A5 düşünme süresi bitince `getUserMedia` çağrısı 2'den 2'de kaldı; A6 +%25 gerekçe alanı olmadan seçildi (15 → 19 dk, aşama 10 → 13 dk, veritabanında 25), sahip Adaylar sekmesinde yalnız "Süre uyarlaması uygulandı" gördü, RSC'de yüzde ve gerekçe 0 eşleşme; düzeltme: fikstürde davetin tek (atanmış) değerlendiricisi sahipti, yani bayrağı gören kişi o davetin değerlendiricisiydi (A6'ya aykırı, son inceleme I3; son düzeltme dalgasında giderildi: davetin panelindeki yürütücü artık görmez). Değerlendirici rolüyle bakılan hesap kopyada SQL ile alım ekibine eklenmişti ama davetin paneline atanmamıştı; onun satırında süre satırı yoktu; A7 tek tıkla yazılı alternatif, `used_text_alternative = t`; A8 9:19, yenileme, "Kaldığın yerden devam ediyorsun, 9:16 kaldı", ikinci yenileme 9:10 (ilk okumadan 9,1 sn sonra), cevap yerinde; A9 bitişte "12 Eki tarihine kadar sana dönülecek" ve `deniz@ornek.test`, aynı link `/done`'a gidiyor, durum satırı plan 3; A10 işlenmiş sayfalarda yasak kelime 0, em-dash 0; A11 axe-core 4.12.0 (cdnjs) giriş, kontrol, ısınma, aşama girişi, yazılı, tek seçim, video, dosya, bitiş sayfalarında serious/critical 0 (yalnız moderate `page-has-heading-one`), panelde genel bakış, kurallar, adaylar, davet sayfalarında serious/critical 0 (moderate `region`); R14 Bugün "Davet et"ten "Linki kopyala"ya 34,3 sn (otomasyon), form dolduktan sonra 2 tık. Ekran görüntüleri: oturum scratchpad'i `shots/p2t21-*` (34 dosya). `kademe_platform` satır sayıları sonunda başlangıçla aynı (`diff` boş, 51 tablo, işe alım satırı 0) |
| İşe alım plan 2b, görsel akış ve rehberli panel (bulut oturumu, 2026-10-06) | Görev 23'te `4c260ac` üstünde (Görev 1-22'nin kodu, bu görevin belge değişikliğinden önce), Claude Code web bulut kabında çalıştırıldı (Node 22.22, ICU 77; PostgreSQL ve Docker yok; tarayıcı yok). `tsc --noEmit` ve `eslint src scripts` çıktısız, çıkış 0. `vitest run` 2723 test, 220 dosya: 2722 geçti, 1 düştü: `src/solutions/hiring/rules/invitation.test.ts` "names the time and the zone" (ortam: bu kabın ICU 77'si "Türkiye Standart Saati" yerine "Türkiye Saati" yazar; önceki yerel oturumlarda geçti; kod değişmedi). Görev 1'in commit'inde (`057d268`) 2264 test vardı; plan boyunca sayı yalnız arttı, yeniden adlandırılan her test adı defterde kayıtlı. `pnpm build` (sahte `DATABASE_URL=postgresql://kademe:kademe@localhost:1/none`, defter hükmü, hiçbir yere bağlanılmaz) çıkış 0, 79 rota (`/_not-found` dahil), plan 2 ile aynı: `53acc8f` ile HEAD arasında `src/app` altında eklenen ya da silinen `page`/`route` dosyası yok (iki uçta 78 dosya; 12 sayfa yalnız değişti), akışlar hash'te (D13). Em-dash taraması (`git diff --name-only --diff-filter=d 53acc8f HEAD`, 203 dosya, bayt araması): 1 eşleşme, buluta devirde kopyalanan plan 2 defterinin başlığı (`docs/superpowers/ledgers/2026-10-05-hiring-candidate-flow/progress.md:1`); bu görevde virgülle düzeltildi, yeniden taramada eşleşme yok. `vitest run src/i18n` 4 dosya, 43 test geçti (aday metinlerinde yasak kelimeler, `flow` ve `today` dahil ortak panel ad alanlarında "sen", sözlüklerde em-dash, TR/EN anahtar eşitliği). Sızıntı kuralları için kısmi kanıt, **birim ve render testleri, sayfa taraması değil**: `src/solutions/hiring/candidate/pages.test.ts` (C10 nöbetçileri: TEAMSECRET 0, LEAKVISIBLE en az 1; telefon beş kapılı sayfanın hepsinde yalnız `DesktopOnlyScreen` görür, aşama adı ve soru yok, döndürülen ağacın tamamı taranır; sorun kartları yalnız aday bilgisi taşır), `candidate-safe.test.ts`, `candidate-state.test.ts`, `stage-layout.test.ts`, `api/c/[token]/hiring/stage/submit/route.test.ts`; H9 için `src/app/(manager)/hiring/openings/cockpit.test.ts` (değerlendirici: yalnız sayı, talep alanı yok, kurulum ve ekip satırı yok, her satır "Aç") ve `openings/[id]/page.test.ts` (değerlendiriciye yalnız dolan link sayısı, talepler hiç okunmaz, "Kopyala" ve kapatma sözü yok). D14 süreleri (Görev 18) yalnız sahte veritabanında, **sentetik**: ifade başına 3 ms gecikmeyle yaklaşık 360 ms; ilk taslağın kurulum yolu her zaman hesaplanır, 300 ms bütçesinden sonrakiler "Kuruluma devam et"e düşer; gerçek Postgres'te ölçülmedi. **Doğrulanmadı (bulut oturumu, Postgres yok):** `verify:exam`, `verify:guard`, temiz `*_check` veritabanlarında `db:migrate` ile `verify:hiring-flow`, `verify:hiring-setup`, `verify:hiring-immutability`, `kademe_platform`'un `audit_logs`, `message_outbox`, `assessments` satır sayıları (önce / sonra), D14'ün 10 taslakla gerçek ölçümü. **Doğrulanmadı (bulut, tarayıcı yok):** sayfa düzeyinde sızıntı taraması (belge ve `RSC: 1`, telefon UA'sı, değerlendirici olarak panel metni), axe-core taraması, klavye turu, kabul listesinin 1440 / 1280 / 1024 yürüyüşü; ekran görüntüsü klasörü yok. Yerel oturumda çalıştırılacakların tam listesi: "Hâlâ doğrulanmadı" madde 26. |
| Gelişmiş, AI önce (yerel, 2026-10-07) | `488f3fe` üstünde: `tsc --noEmit` ve `eslint src scripts` çıktısız (çıkış 0), `pnpm test` 263 dosya 3238/3238, `pnpm build` çıkış 0 (`/advanced` var, `/exam/advanced` yok; görevlerin sonunda 80 rota). Göç parmak izi: atılabilir iki `*_check` veritabanında `db:migrate` (0000-0016) ile `drizzle-kit push` + `drizzle/sql` `IDENTICAL`, 923 satır, `creation_drafts` 22 satır; ikisi silindi. Tarayıcı turu (Claude in Chrome, `kademe_create_ui_check`, `next start -p 3101` çünkü 3100'deki dev sunucusu ikinci bir `next dev`'e izin vermiyor; gerçek Gemini anahtarıyla): menü 5 madde, Kütüphane grubu yok, `/exam/advanced` 307 `/advanced`; sayfada kutu, 3 örnek, 4 kart, boş son taslaklar; SINAV "B1 yerleştirme sınavı, 40 dakika, okuma ağırlıklı" (düzeltmeden sonra) 5 bölüm 9/12/7/7/5 dk, toplam 40; değişiklik kutusu "dinleme ve dilbilgisi de olsun, toplam 30 dakika" sunucuda 3 bölüm 30 dk yaptı; Onayla yayınladı ve davet formunu yeni sınav seçili açtı ("Tahmini 30 dk, 3 bölüm"); SORU SETİ "B2 dinleme için 3 soru, konu iş hayatı" 3 soru, metin ve doğru cevaplarla; POZİSYON (şablon) "Almanca öğretmeni..." AI üreticisiz şablondan, ağırlıklar 40/35/25, Onayla sonrası "Pozisyonu aç" ve "Bu pozisyon için alım aç"; POZİSYON (AI) "Kuantum muhasebecisi arıyoruz" ilan sorusu sordu (1 tur), cevaptan sonra 4 yetkinlik (3'ü kütüphanede var, "Titizlik" yeni), 25x4, pozisyon sayfasında profil; İngilizce görünümde arayüz metni İngilizce (AI özetleri isteğin dilinde); konsolda hata yok. Sayımlar: `creation_drafts` APPLIED 4 (EXAM 1, QUESTION_SET 1, POSITION 2), DRAFTED 1; `ai_runs` CREATE_ROUTER 7, ITEM_GENERATION 1, HIRING_DRAFT 1 (hatasız), TTS 1 (hatalı, aşağıda). Veritabanı sonunda silindi |

## Canlıda gerçek cihazla doğrulandı (2026-09-30, kullanıcının Chrome'u, macOS)

Test öğrencisi "Test Öğrenci (Kadir)" ile uçtan uca, veritabanından kontrol edildi:
gerçek kamera ve mikrofon (önizlemede yüz), MediaPipe gerçek yüzde (yüz sayısı 1),
oda sessizliği kalibrasyonu, tüm ekran paylaşımı, tam ekran, başlangıç ve periyodik
kareler, sekme/pencere değişimi olayları ve ihlal ekran kareleri, Gemini ikinci bakışı
(ekranda sınav yerine terminal görünen anı CONFIRMED, temiz kareleri NOT_CONFIRMED
dedi), uyarlanabilir dilbilgisi (10 soruda SE hedefine ulaştı), gerçek konuşma kaydı
(video/mp4) → ElevenLabs Scribe (Almanca) → Gemini puanlama önerisi, yazma puanlaması.
Zamanlayıcılar 1-2 dakikada bir çalıştığı için transkripsiyon ve puanlama bu kadar gecikir.

## Hazır işe alım şablonları (2026-10-06, `platform/solutions`, canlıda değil)

Plan: `docs/superpowers/plans/2026-10-06-hiring-ready-templates.md`, spec aynı tarihli, ledger her kararla
`docs/superpowers/ledgers/2026-10-06-hiring-ready-templates/progress.md`.

- 20 şablon (`src/solutions/hiring/templates/`): 8 genel, 8 dil okulu (4 Almanca öğretmeni + ortak "Almanca
  yeterlik" aşaması, kurs danışmanı, öğrenci işleri, eğitim koordinatörü, sınav sorumlusu), 4 ek rol.
  8 yeni yetkinlik (accuracy, didactics, german_proficiency, resilience, integrity, design_craft,
  classroom_management, exam_expertise), 1/3/5 çapalı.
- "Alım aç": "Hazır şablondan başla" ilk kart, "Önerilen"; galeri adımı (`#template`), "Önizle" Sheet.
  `createOpening` `start: "TEMPLATE"`: yetkinlikleri seed_key ya da adla bulur ya da yazar, aşama ve
  soruları, ağırlıkları yazar, boş pozisyonun ilanını ve profilini doldurur.
- Doğrulandı (komut çıktısıyla): tsc 0, eslint 0, `pnpm test` 235 dosya 2971/2971, `pnpm build` 0,
  `verify:hiring-templates` taze `kademe_templates_check` üzerinde 125 ok / 0 FAIL (20 şablonun hepsi
  yayın kapısından geçiyor). Claude in Chrome (kendi sunucu :3101, `kademe_ui_check`): galeri 20 şablon,
  Almanca öğretmeni şablonuyla açılan alımda yayın hazırlığının 3 zorunlu adımı "tamamlandı".
- Doğrulanmadı: "Önizle" Sheet ve uzun promptların aday ekranında görünümü (gerçek tarayıcıda), aday
  akışının bir şablonla baştan sona yapılması, 1 denemelik Almanca video sorusunda kamera arızası
  olursa ne olduğu, gerçek aday süreleri. İçeriği bir İK uzmanı ve bir Almanca öğretmen eğitmeni
  okumadı; telc puanlama ölçütleri yalnız telc ZD B1 Übungstest PDF'ine dayanıyor.
- Ertelenen küçükler ledger'da ("minor (deferred)"); hiçbiri yayını engellemiyor.
- Sıradaki ayrı iş: Sınav tarafında 3 seviye şablonu (hızlı tarama, yerleştirme, 4 beceri) ve banka
  genişletme (spec bölüm 8).

## Hazır sınav şablonları ve banka (2026-10-06, `platform/solutions`, canlıda değil)

Plan `docs/superpowers/plans/2026-10-06-exam-ready-templates.md`, ledger
`docs/superpowers/ledgers/2026-10-06-exam-ready-templates/progress.md`.

- "Yeni sınav": 3 hazır şablon. Hızlı seviye taraması 15 dk (uyarlanabilir dilbilgisi); yerleştirme sınavı
  57 dk (açılışta B1 C-test, sonra dilbilgisi, okuma, dinleme uyarlanabilir, 1 yazma, 2 konuşma); dört
  becerili seviye kontrolü 97 dk (Goethe/telc düzeni, konuşma şart). Boş başlangıç aynı kaldı.
- Banka 229 -> 253: seviye başına 4 yazma, 4 konuşma, 1 C-test (her ikinci kelimenin yarısı silinmiş,
  tam kelime de kabul). C-test'ler otomatik seçime girmez, yalnız `cTest` açık bölümde ilk soru olur.
- `items.seed_key` (migration 0014) ve `pnpm bank:topup`: mevcut kurumlara eksik başlangıç sorularını ekler,
  ikinci çalıştırmada bir şey eklemez. Yalnız yerel 5434'te çalışır; canlı için ayrı karar gerekir.
- Yerleştirme sonucunda öğretmen görünümünde alt seviye (A2.1 / A2.2) ve "Sınırda: kısa bir öğretmen
  görüşmesi önerilir" uyarısı (kesime 0,25 logit yakın, belirsizlik yüksek ya da yazma/konuşma farklı).
  Öğrenci bunları görmez.
- Doğrulandı: `pnpm test` 3055/3055, tsc, eslint, build; `verify:exam` 24 ok / 0 FAIL; Chrome'da üç şablon
  oluşturuldu ve yayınlandı. Doğrulanmadı: öğrencinin C-test'li yerleştirmeyi tarayıcıda çözmesi, C-test
  metinlerini anadili Almanca biri okumadı, canlıya migration ve top-up.

## Gelişmiş: tek kutu, AI önce (2026-10-07, `platform/solutions`, canlıda değil)

Spec `docs/superpowers/specs/2026-10-06-advanced-ai-create-design.md`, plan
`docs/superpowers/plans/2026-10-06-advanced-ai-create.md`. Önceki adım `531bdc5`: davet formunda 3 hazır sınav
(göç 0015, `exam_blueprints.template_key`), ayrı "Yayınla" adımı yok.

- Menü: Bugün, Alımlar, Öğrenciler, Gelişmiş, Ayarlar. Kütüphane grubu ve sınavın kendi "Gelişmiş" maddesi kalktı;
  `/exam/advanced` 307 ile `/advanced`'a gider. Gelişmiş `/library`, `/exam/exams`, `/exam/bank` altında da yanar.
- `/advanced`: tek kutu ("Ne kurmak istiyorsun?"), en fazla 2 tur ve tur başına en fazla 3 soru, sonra taslak kartları
  (sınav, soru seti, pozisyon), "Elindekiler" kartları ve son 5 taslak. Değerlendirici yalnız kartları görür.
- Göç 0016: `creation_drafts`, `creation_kind`, `creation_status`, `ai_purpose` `CREATE_ROUTER`. Yalnız atılabilir
  `*_check` veritabanlarında uygulandı; `kademe_platform`'a, paylaşılan `kademe`'ye ve canlıya uygulanmadı.
- 30 günü geçen, uygulanmamış taslaklar saklama cron'unda silinir; cron'un iki anahtarı (`RETENTION_PURGE_ENABLED=true`
  ve `?apply=1`) açık değilse yalnız sayılır.
- Canlı Gemini turunda bulunup düzeltilen: "okuma ağırlıklı" yalnız okuma sınavı kuruyordu (`43eded2`); değişiklik
  kutusu taslağı sunucuda güncelliyor ama kartlar yenilenmeden eski kalıyordu (`4705582`); toplam 100 iken "100 olmalı"
  yazıyordu (`488f3fe`).

## Soru havuzu: ÖSD, telc ve TestDaF dersleri (2026-10-19, canlıda 2026-10-19)

Kaynak: gerçek model sınavlar ve hazırlık kitapları (repo dışında, `~/Desktop/Projects/kademe-kaynaklar/`, telifli,
commit edilmez); bulgular ve seviye raporları `docs/research/exam-sources-2026-10-19/`. Bankaya hiçbir metin
kopyalanmadı, her şey özgün yazıldı.

Ne değişti:
- **Kalite kuralları test olarak** (`src/db/seed-bank/bank-quality.test.ts`): okuma ve dinlemede doğru şık en uzun
  ya da en kısa şık en çok %30; doğru/yanlış setlerinde cevap kalıbı tahmin edilemez (NG sayısı ve yeri değişken,
  aynı dizi tekrar etmez); A1-B1 yalnız Richtig/Falsch; seviye başına en az 6 okuma metni, 5 dinleme kaydı, metin
  başına ortalama en çok 3 soru; metinlerin en az %40'ı iş dışı konu; her seviyede not alarak dinleme ve okumada
  eşleştirme; dinleme kaydında en çok 2 konuşmacı (TTS iki ses yapar).
- **Motor:** doğru/yanlış maddesi `twoWay` ile yalnız Richtig/Falsch sunar (`ca3bb72`; aday ekranı, doğrulama,
  editör). Yazılan cevapta 5+ haneli numara rakam rakam, saat her rakam yazımında eşleşir (`02e76d7`, `376dac9`,
  `d9dda7b`). Göç yok.
- **Banka:** altı seviye yeniden yazıldı, sonra her seviye bağımsız bir "kör çözüm" incelemesinden (anahtarı
  görmeden çözüp karşılaştırma, iki tur) geçti. Değişen dinleme metinleri yeni anahtar aldı (`-v3`), çünkü top-up
  bir dinleme metnini yerinde değiştirmez. `listening-scripts.lock.json` ve `listening-lock.test.ts` bundan sonra
  aynı anahtarla metin değişirse kırmızı verir (`pnpm bank:lock-listening` yeni kayıtları ekler).
- Yerelde doğrulandı (`kademe_srcfix`, Chrome): A1 okuma ve dinlemede yalnız iki düğme, not alma boşlukları
  dinleme sayfasında yazılabilir ve uzar; top-up ve `bank:tts` yeni kayıtlarla çalıştı.
- Doğrulanmadı: yeni Almanca metinlerin anadil öğretmeni incelemesi (kör çözüm bir modeldi), yeni dinleme
  seslerinin kulakla dinlenmesi, simülasyon (zorluk etiketten gelir, içerik değişikliği tahmin doğruluğunu
  modelde değiştirmez; gerçek kalibrasyon için öğrenci verisi gerekir).

Canlıya çıkış (ayrı "canlıya al" onayı ister). Sıra önemli: yeni dinleme kayıtlarının sesi yokken eski kayıtlar
emekliye ayrılırsa dinleme bölümü boş kalır ve şablon davetleri `TEMPLATE_COVERAGE` döner (yerel provada görüldü:
ses üretilmeden önce placement ve level-check dinlemede 0 madde buldu).
1. Deploy (göç yok). Eski kod `twoWay` alanını tanımaz ve NG düğmesini gösterirdi; bu yüzden top-up deploy'dan SONRA.
2. Geri dönüş için mevcut başlangıç maddelerini kaydet:
   `\copy (select id from items where origin='SEED' and status='APPROVED') to '/tmp/seed-approved-before.csv'`
3. Yeni maddeleri ekle, henüz hiçbir şeyi emekliye ayırma:
   `pnpm bank:topup --production --confirm-db=127.0.0.1:5434/kademe`
4. `pnpm bank:tts` (34 yeni dinleme kaydı, Gemini TTS; "failed 0" görülene kadar tekrar çalıştır).
5. Şimdi eskileri emekliye ayır ve düzeltmeleri taşı:
   `pnpm bank:topup --production --confirm-db=127.0.0.1:5434/kademe --retire-stale --sync-seed`
   Yerel provada (`kademe_srcfix2`, `kademe_platform` kopyası) kurum başına: +328 madde, +51 metin/kayıt,
   263 eski başlangıç maddesi emekliye, 34 madde ve 11 okuma metni eşitlendi.
6. Kontrol: `select count(*) from stimuli where section='LISTENING' and audio_key is null` (0); her şablondan bir
   davet (`TEMPLATE_COVERAGE` dönmemeli; provada üç şablon da tam karşılandı); bir A1 doğrulama sınavında
   doğru/yanlışta iki düğme.

Geri dönüş: yeni başlangıç maddelerini emekliye ayır, 2. adımdaki listeyi geri aç
(`update items set status='APPROVED' where id in (...)`), sonra eski commit'e dön. Bu arada başlamış sınavlar
madde kopyasını taşıdığı için etkilenmez.

## Dilbilgisi: boşluklu metin ve kelime havuzu (2026-10-18, `platform/solutions`, canlıda değil)

Spec `docs/superpowers/specs/2026-10-18-grammar-cloze-wordbank-design.md` (onSET spec'inin DILBILGISI
kısmının yerine geçer). Ölçme ayrıntısı ve bütün simülasyon satırları `docs/EXAM-ENGINE.md`.

- Neden: okul test görüşmesinde kelime parçalı C-test kafa karıştırdı. Yerine çoktan seçmeli boşluklu
  metin (`grammar.cloze`, boşluk başına 4 seçenek) ve kelime havuzu (`grammar.wordbank`, bütün kelimeler,
  4-5 fazla kelime). İkisi de `GAP_FILL`; göç yok.
- Motor: tahmin tabanı `p = c + (1 - c) * sigma(theta - b)`, boşluklu metinde `c = 1/4`, kelime havuzunda
  `1 / havuz`, diğer her şeyde 0 (eski denemeler aynı kalır). Metin ağırlığı `max(1, boşluk / 4)` her metin
  türüne.
- Şablonlar (`texts`): yerleştirme DILBILGISI 30 dk, A1-C2 altı boşluklu metin + A2, B1, B2 kelime havuzu
  (toplam yine 77 dk); hızlı seviye taraması 25 dk (önce 15), A1-B2 dört boşluklu metin + A1-B1 üç kelime
  havuzu. AI oluşturucuda beceri söylenmediğinde hızlı tarama / yerleştirme sınırı yine yaklaşık 34 dk (hızlı
  tarama bu karşılaştırmada 15 dk sayılır; 40 dakikalık istek yerleştirme biçimini alır). Kısalan bölüm önce kelime
  havuzlarını, sonra en düşük boşluklu metinleri düşürür; B2 ve B1 en son gider (20 dk tarama A1-B2 boşluklu metni korur).
- Kapı (`scripts/simulate-placement.ts`, tahminli cevaplar, seviye başına 4000, tohum 2026 ve 7): yerleştirme
  spec'in başlangıç bileşimiyle geçti. Hızlı taramanın 15 dakikalık başlangıcı geçmedi (A1 öğrencisinin
  %66'sı üste, C-test formunda %35); 20 dakikalık hiçbir bileşim iki tohumda geçmedi; 25 dakikalık bileşim
  seçildi. Dikkat: sıradan maddeler tahminsiz varsayılınca (`ITEM_GUESS=0`) yerleştirme kapıyı 1 puanın
  altında farkla geçemiyor, hızlı tarama tohum 7'de C1'de 1 puan kalıyor. Hızlı taramada C2 tam isabeti
  %0 (en zor metin B2), yerleştirmede C2 %59'dan %44'e düştü; kapı C2'yi ölçmez.
- Banka: seviye başına 3 boşluklu metin (11 boşluk) ve 3 kelime havuzu (8 boşluk). Kör çözüm yapıldı: 342/342
  boşluk anahtarla eşleşti (A1-B1 171, B2-C2 171); işaretlenen noktalar `fe39ca1`'de düzeltildi. Anadili Almanca
  öğretmen okuması bekliyor.
- Mevcut sınavlar ve davet edilmiş öğrenciler kayıtlı yapılandırmayı korur; C-testler bankada kalır.
  Şablonun yeni hali ilk davette eski yayımlı şablon sınavını arşivleyip yenisini yayımlar
  (`ensureTemplateBlueprint`), ama yalnız banka kapsıyorsa.
- Canlıya çıkış ve geri dönüş: "Canlıya çıkış planı: 2026-10-18 dalı" bölümü (sıra önemli: önce kod, hemen
  ardından top-up; geri dönüşte önce yeni metinler emekliye).
- Doğrulanmadı: tarayıcıda uçtan uca (Claude in Chrome), yerel veritabanında top-up ve şablon değişimi (prova
  bekliyor), gerçek öğrenci verisi (taban, ağırlık 4 ve metin etkisi sd 0.5 varsayım), yeniden ölçeklenmiş
  formların simülasyonu.

## Canlıya çıkış planı: 2026-10-18 dalı (dilbilgisi metinleri, beş aday dili, sorun bildirimi; canlıda değil)

Kapsam (`platform/solutions`, `bd349f9` sonrası): dilbilgisi boşluklu metin ve kelime havuzu (yukarıdaki bölüm);
aday arayüzü beş dilde (tr, en, de, es, ar; Arapça sağdan sola, panel tr/en kalır), göç 0025; aday ekranları
(tek satır alt bar, yüzen uyarılar, dinlemede "önce soruları okuyun" kapısı) ve öğrencinin sorun bildirimi
(`candidate_requests` türü `PROBLEM`, öğrenci sayfasında ve Bugün'de), göç 0024. Canlıya çıkış "canlıya al" onayı ister.

Göçler (`drizzle/migrations`):
- `0024_candidate_request_problem`: `candidate_requests.kind` CHECK kısıtını düşürüp `PROBLEM` ile yeniden kurar
  (küçük tabloda kısa bir ACCESS EXCLUSIVE kilit; mevcut satırlar yalnız ACCOMMODATION / NEW_LINK). Geri alınabilir,
  ama ancak `PROBLEM` satırları silindikten sonra; eski kodla çalışırken geri almak gerekmez.
- `0025_candidate_locales`: `locale` enum'una `de`, `es`, `ar` ekler. GERİ ALINAMAZ: PostgreSQL enum değerini
  silmez (kullanılmayan değer zararsızdır). Bu yüzden göçten ÖNCE `pg_dump -Fc` yedeği alınır; şemanın tam
  dönüşü yalnız bu yedekten geri yüklemeyle olur.
- İkisi de deploy betiğinin `db:migrate` adımında, servis dururken ve build'den önce uygulanır. Yerel
  `kademe_platform`'da uygulandı (son incelemede: göç günlüğündeki özetler SQL dosyalarınınkiyle aynı).

Sıra:
1. Sahibin onayı: yerleştirmede doğruluk takası (A1-B1 tam isabet ve C2, C-testlerin altında) ve 25 dakikalık
   hızlı tarama.
2. Canlıda salt okuma kontrolleri (beklenen sonuç parantezde):
   - `select skill_tag, count(*) from items where skill_tag in ('grammar.cloze','grammar.wordbank') group by 1;` (0 satır)
   - `select item_snapshot->>'skillTag', count(*) from item_responses where item_snapshot->>'skillTag' in ('grammar.cloze','grammar.wordbank') group by 1;` (0 satır)
   - `select kind, count(*) from candidate_requests group by 1;` (yalnız ACCOMMODATION / NEW_LINK)
   - `select count(*) from section_runs where completion='PENDING' and started_at is not null;` (0; betik de bakar)
3. Yedek: `pg_dump -Fc` (deploy betiği alır; dosya adını not et, 0025'ten sonra tek dönüş yolu bu).
4. Deploy: servis ve zamanlayıcılar durur, pull, install, `db:migrate` (0024 + 0025), build, başlat.
5. Hemen ardından top-up (C-testler emekliye ayrılmaz, `--retire-stale` YOK):
   `pnpm bank:topup --production --confirm-db=127.0.0.1:5434/kademe --sync-seed`
   `--confirm-db` değeri `DATABASE_URL`'deki `host:port/veritabanı` ile birebir aynı olmalı; yoksa ya da farklıysa
   betik "Refusing" yazıp 2 ile çıkar ve hiçbir şey yazmaz. Beklenen: kurum başına +36 dilbilgisi maddesi
   (18 boşluklu metin, 18 kelime havuzu, APPROVED). Deploy ile top-up arasında şablondan davet `TEMPLATE_COVERAGE`
   döner (hiçbir şey arşivlenmez); top-up'tan ÖNCE kod: eski kod yeni metinleri sıradan dilbilgisi sorusu gibi çekerdi.
6. Sonra: 2. adımdaki sayımlar (yeni maddeler var, henüz sunulmamış), her şablondan bir davet (eski şablon sınavı
   ARCHIVED, yenisi PUBLISHED), `/login` 200.

Geri dönüş (eski bir commit'e dönmeden ÖNCE):
1. Top-up yapıldıysa yeni metinleri emekliye ayır; eski kod yalnız C-testleri ayırır, boşluklu metin ve kelime
   havuzu maddelerini sıradan dilbilgisi formlarına ve uyarlamalı bölümlere çekerdi (kelime havuzu havuzsuz
   boşluk olarak görünürdü):
   `UPDATE items SET status = 'RETIRED' WHERE skill_tag IN ('grammar.cloze', 'grammar.wordbank');`
   Kontrol: `select status, count(*) from items where skill_tag in ('grammar.cloze','grammar.wordbank') group by 1;`
   (yalnız RETIRED).
2. Servis ve zamanlayıcıları durdur, `git checkout <önceki main>` (şu an `2cf125c`), install, build, başlat.
   Göç geri alınmaz: `de`/`es`/`ar` enum değerleri ve `PROBLEM`'li CHECK yerinde kalır, eski kodda zararsız. Dil
   için bir şey gerekmez: eski `messagesFor` de/es/ar için Türkçeye düşer.
3. Dikkat (kod okumasından çıkarım, denenmedi): yeni kodun top-up sonrası yayımladığı şablon sınavları ve AI ile
   kurulan metinli sınavlar `texts` taşır; eski kod bu alanı tanımaz (zod bilinmeyen alanı atar), bu sınavların
   dilbilgisi bölümü madde bulamayabilir. Geri dönüşten sonra bu sınavlara davet göndermeden önce birini dene.
4. Şemanın tamamen eski hale dönmesi gerekirse yalnız 3. adımdaki yedekten geri yükleme (bkz. "Geri dönüş B").

## Campus German redesign, Plan 1 (2026-10-16, `platform/solutions`, NOT deployed)

Plan: `docs/superpowers/plans/2026-10-16-campus-german-redesign-foundation.md`. Spec: `docs/design/ux-designs/ux-kademe-2026-10-16/` (`DESIGN.md`, `EXPERIENCE.md`, `mockups/`); `docs/design/RULES.md` now points at it as the current visual contract. Plan 1 changes the shared tokens and primitives only, so every screen picks up the new look without being rewritten. Nothing was deployed: production stays on the last release (main `ab951b1`, 2026-10-16 12:16 UTC, listed below), and a deploy needs the owner's "canlıya al".

What changed (commits on `platform/solutions`):
- Tokens (`d66b20f`, `a4cecb5`): brand cyan `#0BBFDF`, yellow, red, ink; warm neutral grounds; the dark accent (`accent`, `#0B6F84`; `accent-deep` is `#0A5868`) readable as text; corners 9/13/18/30/36; lips under pressables and cards; difficulty tints; the old pastel names resolve to a neutral set.
- Primary button (`4b2e985`): brand cyan with ink text, never white on cyan (`no-white-on-brand.test.ts`); the frozen StepFooter markup was re-captured. Hand-rolled filled buttons swept to the same primary (`4e4dbd9`).
- Mark and lockup (`a2adc85`): the Kademe mark in the three Campus German colours with the "bir Campus German ürünü" byline and its petal glyph.
- Mascot (`a65e1da`): redrawn as the yellow step of the mark.
- Sections and status (`06986c3`, `70ca7f1`): the five exam sections are icon + word on a neutral tile; the active status is a cyan dot.
- Notices (`767d0c1`, `787b80d`): errors and warnings are yellow-soft with ink text and a yellow "!" glyph (`src/components/ui/notice.tsx`); a scan test forbids red notice boxes in `src/components/candidate/**`.
- Difficulty chip (`a6f191a`, `4904f85`): `src/components/panel/difficulty-chip.tsx` (Kolay/Orta/Zor, tint + 1/2/3 step glyph + word). Not used on any screen yet.
- Not swept in Plan 1: about 40 `text-danger`, `bg-danger` and `border-danger` uses in 24 `.tsx` files still draw red (grep, 2026-10-16): candidate error text (`InfoForm.tsx`, `ExamRunner.tsx`, `MediaItems.tsx`, `SystemCheck.tsx`), the proctor banner (`ProctorProvider.tsx`, `bg-danger` with white text), and panel, auth, Gelişmiş and hiring-field error text, wrong answers (`objective-section.tsx`, `detail-sheet.tsx`), `recording-player.tsx`, `integrity-panel.tsx`, `settings/page.tsx`. The recording dot in `MediaItems.tsx` is an allowed use. Plans 2 and 3 below carry the sweeps.

Plan 2 (candidate screens to mockup fidelity, written after Plan 1 ships): welcome page fits the 650px visible height; exam top bar, progress strip and bottom bar in the new look at the shipped sizes; C-test chips in the new look at the shipped sizes; section intro; review; finish with the celebrate mascot; proctor warning card (yellow tile, counter pill); system check steps; red sweep on candidate screens (error text to ink + error frame/glyph, the proctor banner to the yellow notice look).

Plan 3 (panel, report and hiring): sign-in copy "Sınav linkinizi okulunuz iletir"; panel nav; invite Zorluk tiles and the difficulty chip in result rows (shift -1/0/+1 to EASY/MEDIUM/HARD); "Gözden geçir" yellow-soft row for "doğrulanamadı"; printed level report (ink mark, no hue, the new declared-level outcome row); integrity severities without red; hiring screens; red sweep on panel screens (wrong answers become an ink cross on cream per the owner's 2026-10-16 decision, recording player, detail sheet, settings, integrity severities, plus the panel, auth, Gelişmiş and hiring-field error text); also the `destructive` token, which is red `#c42424` too: about 28 shadcn `aria-invalid:` classes in seven form controls (`checkbox`, `input`, `input-group`, `radio-group`, `select`, `switch`, `textarea`; 15 of them without `dark:`), the `FieldError` and invalid-label text in `field.tsx`, the destructive item variant in `dropdown-menu.tsx`, and 8 `text-destructive` messages in the library forms (`scale-form`, `competency-form`, `new-competency-form`, `position-form`, `new-position-form`), `hiring/builder/fields.tsx` and `hiring/scorecard/anchor-sheet.tsx`; remap `--destructive` to the error frame colour or change those uses).

Owner decisions of 2026-10-16 (for Plans 2 and 3): (1) the exam bottom bar and the C-test keep the shipped sizes (one-row bar about 66px, passage 17px); only the new colors and shapes are applied, not the spec's 92px bar and 23px passage. (2) Teacher-side wrong answers in the result review (`objective-section.tsx`) become an ink cross on cream, no red; right answers keep the cyan tick.

Browser pass (Claude in Chrome, the owner's Chrome session, dev server on 3100 and DB `kademe_platform`, no `PROCTOR_DEV_FAKE`, 2026-10-16). The Chrome window reports a 2400x1161 CSS px viewport and `resize_window` did not change it, so each screen was rendered in a same-origin iframe at 1366x650 (sign-in, candidate) or 1366x768 (panel) to match the mockup frames. Screenshots were looked at but not saved into the repo. Seen and fine:
- Primary buttons: "Giriş yap" and "Kabul ediyorum, başlayalım" compute to cyan `rgb(11,191,223)` with ink `rgb(29,33,39)` text; "Öğrenci davet et", "Alım aç" and "İncele" look the same in the screenshots (colors not read from the DOM). A computed-style scan of `/dashboard`, `/exam/exams`, `/exam/bank`, `/hiring/openings`, `/advanced`, `/library/competencies`, `/library/positions` found no element with white text on the cyan fill, and no red apart from the mark on those seven routes (static state only: the error and state variants were not rendered).
- Red: a computed-style scan found it only inside the mark and mascot SVGs on the welcome page, the system check hold screen and the result summary (the exception is the integrity tab, below). Sign-in, the students list and the invite wizard were judged by eye only (no red seen).
- The mark shows cyan, red and yellow bars on a white tile with a cream lip and the byline has the petal glyph, in every lockup seen (sign-in, welcome, system check, panel sidebar).
- Welcome: five neutral section tiles (cream disc, icon, word), wave-pose mascot, disabled start button in cream with its reason underneath, enabled one cyan with ink text after the checkbox; the system check hold screen shows the `think`-pose mascot and the yellow-soft notice with ink text.
- Invite wizard steps 1 and 2: cyan-soft selected card with a deep-cyan frame, no red; the "Zorluk" and declared-level chips are plain.

Differences from the mockups, as input for Plans 2 and 3:
- Welcome at 1366x650: the content ends at y=636 but the document is 657px tall, 7px past the 650px line, so it still scrolls slightly; the second line of the first three section tiles is cut with an ellipsis ("10-18 soru, ceva...", "6-12 soru, cevap...").
- System check "İkinci ekranı çıkarın" notice: the text inherits `text-align: center`, so it sits in the middle while the glyph hugs the left edge; the mockup left-aligns the text next to the glyph. The glyph is a 20px rounded square with a "!" character, the mockup draws a 28px yellow disc with a bang icon.
- Sign-in: copy still reads "Sınav linkiniz e-postayla gönderildi" (Plan 3 copy); fields are 40px, the mockup draws 52px fields with a 2px edge and a lip; no faint leaf texture on the front door. The local server has no `PANEL_PASSWORD_HASH`, so the e-posta + parola form shows, not the password-only card of the mockup.
- Result, Bütünlük tab (Zeynep Arslan): the timeline ticks (`bg-danger`), the 5px left border and the "Yüksek" pill on severe flags are red. This is the Plan 3 integrity item. The evidence thumbnails show their alt text ("Kamera", "Ekran") instead of images in this local data; I did not look into why.
- Invite wizard step 2: "Zorluk" is still the three plain chips "Daha kolay (bir seviye aşağı) / Normal / Daha zor (bir seviye yukarı)", not the Kolay/Orta/Zor tiles. The students list has no difficulty chips and no "Gözden geçir" row. The sidebar lists Bugün, Alımlar, Öğrenciler, Gelişmiş, Ayarlar; the mockup lists Bugün, Öğrenciler, Sınavlar, Soru bankası, Gelişmiş, Ayarlar.
- Not a redesign item: `/exam/students` renders all 305 local rows with no paging (document about 29,000px tall).

Not checked: the system check beyond its first screen (this Chrome has a second display, so the app held at "İkinci ekranı çıkarın"; without `PROCTOR_DEV_FAKE` camera and screen permission are out of reach, and the flag was deliberately not set); the exam section intro, a C-test question, the exam top bar, progress strip and bottom bar, review, finish screen, proctor warning card and recording dot; the printed level report (the only student awaiting review answers "Rapor, sonuç kesinleşmeden hazırlanamaz", and no result was finalized for this); sign-in in password-only mode; the English UI; narrow and mobile widths; hover, focus and keyboard states. Side effects in the local `kademe_platform` DB: one `dev:link` invite ("Dev Öğrenci") got its consent accepted; the invite wizard was filled but not submitted.

## Canlı veri: sınav öğrencileri silindi (2026-10-16 19:32 UTC, kullanıcı onayıyla: "canlıdaki öğrencileri silebilirsin", "sen yap")

- Silinen: `LANGUAGE_EXAM` daveti olan 7 aday (6'sı kullanıcının test hesapları, biri 2026-10-12 tarihli başka bir test
  daveti), bağlı tüm satırlar cascade ile; 588 depolama dosyası (70 MB: 3 medya, 289 gözetim karesi, 296 kayıt parçası)
  satırlardan önce `/var/lib/kademe/storage`'dan silindi. Devam eden bölüm 0 iken yapıldı.
- Kalan: 1 işe alım adayı, banka sesleri (`bank/audio`, 54 dosya). Silme öncesi `media/<org>/...` altında 2026-09-10..13
  tarihli 19 dosya (52 MB) hiçbir satıra bağlı değildi (eski sıfırlamadan kalma); kullanıcı onayıyla ("eski dosyaları sil")
  aynı akşam silindi. Depoda yalnız `bank/audio` kaldı (95 MB, disk boş 4,3 GB).
- Yedek: `/root/kademe-backups/before-delete-students-20261016T193242Z.dump` (712 KB). Satırlar bundan geri gelir, dosyalar gelmez.
- Sonrası: `LANGUAGE_EXAM` daveti 0, `attempts` 0, medya/kare/kayıt satırı 0, `/login` 200.

## Tur 2: 2026-10-24 (sahibin canlı denemesinden sonra)

Sahip: "not defteri gibi klavyeyle yazabilsin", "sağ üstte tutorial", "speaking tarafına da not", "A0 seviyesi
olmalı, hiç bilgisi yoksa CEFR'e göre", "sorularda hep aynı formatlar var".

- **Not defteri:** "Yaz / Çiz" (varsayılan Yaz, 5000 karakter, umlaut tuşları, sınavın kopyala/yapıştır kuralı
  aynen). Konuşma ekranında da var, kapalı başlar (ilk ekran sığsın). Notlar yine yalnız tarayıcı oturumunda.
- **"How it works" düğmesi:** soru ekranında sağ üstte, o bölümün tanıtımını açar; süre işler (pencerede yazıyor),
  gözetim sesi/uyarısı açıkken susar, süre biterse pencere kapanır. xl altında yalnız simge.
- **Format karışımı:** ilk kez giren öğrenci de seviye başına karışık format görür (önceden yalnız tekrar girende).
  Hiçbir metin/kayıt/madde ilk kez girenlerin formlarının %60'ından fazlasına girmez (başlangıç bankasında en çok
  %48). Okuma 2.66 -> 2.84, dinleme 2.32 -> 2.58 biçim/seviye; okuma ve dinlemede her seviye 2+ biçim. Ayrıntı
  `docs/EXAM-ENGINE.md`, ölçüm `src/lib/exam/format-mix.test.ts`.
- **A0 (Pre-A1):** yalnız SONUÇ seviyesi (`result_level` enum, göç 0027: 4 sütun cast); maddeler A1-C2 kalır.
  - Nesnel bölüm: ya yeterli kanıtla A1 bandının altında, ya da cevaplanan birimlerde tahmin düzeyinde
    ("AT_CHANCE": cevaplanan A1-A2 birimleri VE bütün cevaplananlar şansın üstünde değil; en az 16 A1-A2 birimi
    sunulmuş olmalı, tamamen boş bölümde 8). Boş bırakılan kanıt sayılmaz; doğru cevap Almanca kanıtıdır.
  - Yazma/konuşma: YZ A0'ı yalnız boş ya da hiç Almanca cümle yoksa önerir; öğretmen seçebilir.
  - Genel sonuç yine alt medyan. AT_CHANCE genel sonucu A0'a çekerken havuz tahmini A1+ ise `CHANCE_BELOW_POOLED`:
    sonuç kendiliğinden kesinleşmez/yayınlanmaz, öğretmene gider. A0 yerleştirme önerisi A1.1.
  - Simülasyon (4000 öğrenci, iki tohum): Almancası yok -> A0 %94-100 (yerleştirmede yazma/konuşma A0 iken);
    A1 band merkezi yanlış A0 %0-0.8; seviye kontrolü A2 iddiası + tahminle işaretleyen Almancasız öğrenci A0'ı
    %45-47 alır ama %100 FAIL olur (kabul edildi). Kapılar değişmedi.
  - Kabul edilen davranış değişiklikleri: A1 iddiasında HOLD_PROBABILITY_LOW çıkabilir; -3 çevresinde NEAR_CUT
    ile biraz daha çok öğretmen incelemesi; CSV'de net A0 için A1.1.
- Testler: tam `pnpm test` geçti (hiring `transaction-executor.test.ts` yük altında bir kez zaman aşımı, tek
  başına geçer). Yerel `kademe_platform`'a 0027 uygulandı (öncesi yedek scratchpad'de).
- **Chrome'da denenmedi** (eklenti bağlantısı koptu). Canlıya almadan önce ya da hemen sonra bakılacak: not
  defteri iki mod + konuşma, sağ üst düğme 1024 ve 1366 genişlikte saatle çakışmıyor mu, sonuç sayfasında A0 ve
  AT_CHANCE satırı.

**Canlıya çıkış 2026-10-24 (kullanıcı onayıyla: "canlıya al yedeğe gerek yok"):** `1eafbb4` -> `7b9e05c`
hızlı ileri. Ön kontrol: çalışan bölüm 0, `PROCTOR_DEV_FAKE` yok, disk 3.5 GB boş. Kullanıcının isteğiyle bu
dağıtımda pg_dump ALINMADI; en yakın yedek `/root/kademe-backups/kademe-20261023-1957.dump` (tur 1 öncesi).
Göç 0027 uygulandı (göç kaydı 28; dört sonuç sütunu `result_level`, `items.level` `cefr_level` kaldı). Servis
ve 5 zamanlayıcı aktif, `/login` 200 (yerel ve https). Derlemede "How it works", "The clock keeps running while
you watch", "Type your notes here", "A0 (Pre-A1)", `CHANCE_BELOW_POOLED` var. Chrome turu yapılmadı.

**Canlıya alma tarifi (tek adım, banka değişmez):** "canlıya al" gelince güvenli dağıtım betiği (pg_dump -> deploy ->
`db:migrate` 0027 -> build). Sonra: `/login` 200, sunulan parçalarda "How it works" ve "Draw" metinleri,
`select udt_name from information_schema.columns where table_name='exam_results' and column_name='final_overall'`
-> `result_level`.

**Geri dönüş (A0 satırları varsa, yalnız gerekirse):** önce 0027 öncesi koda dön ya da servisi durdur, sonra
(bir `_check` DB'de denendi):

```sql
BEGIN;
UPDATE exam_results SET overall_override = 'A1' WHERE overall_override = 'A0';
UPDATE exam_results SET final_overall = 'A1' WHERE final_overall = 'A0';
UPDATE response_gradings SET ai_level = 'A1' WHERE ai_level = 'A0';
UPDATE response_gradings SET final_level = 'A1' WHERE final_level = 'A0';
UPDATE exam_results SET final_skills = (
  SELECT jsonb_object_agg(k, CASE WHEN v->>'level' = 'A0' THEN jsonb_set(v, '{level}', '"A1"') ELSE v END)
  FROM jsonb_each(final_skills) AS e(k, v))
WHERE final_skills IS NOT NULL AND jsonb_typeof(final_skills) = 'object' AND final_skills <> '{}'::jsonb;
UPDATE exam_results SET skill_overrides = (
  SELECT jsonb_object_agg(k, CASE WHEN v->>'level' = 'A0' THEN jsonb_set(v, '{level}', '"A1"') ELSE v END)
  FROM jsonb_each(skill_overrides) AS e(k, v))
WHERE skill_overrides <> '{}'::jsonb;
UPDATE exam_results SET computed = jsonb_set(computed, '{overall}', '"A1"') WHERE computed->>'overall' = 'A0';
UPDATE exam_results SET computed = jsonb_set(computed, '{skills}', (
  SELECT jsonb_object_agg(k, CASE WHEN v->>'level' = 'A0' THEN jsonb_set(v - 'reason', '{level}', '"A1"') ELSE v END)
  FROM jsonb_each(computed->'skills') AS e(k, v)))
WHERE jsonb_typeof(computed->'skills') = 'object' AND computed->'skills' <> '{}'::jsonb;
UPDATE exam_results SET computed = jsonb_set(computed, '{placement,recommended}', '"A1"') WHERE computed->'placement'->>'recommended' = 'A0';
ALTER TABLE "exam_results" ALTER COLUMN "overall_override" SET DATA TYPE "public"."cefr_level" USING "overall_override"::text::"public"."cefr_level";
ALTER TABLE "exam_results" ALTER COLUMN "final_overall" SET DATA TYPE "public"."cefr_level" USING "final_overall"::text::"public"."cefr_level";
ALTER TABLE "response_gradings" ALTER COLUMN "ai_level" SET DATA TYPE "public"."cefr_level" USING "ai_level"::text::"public"."cefr_level";
ALTER TABLE "response_gradings" ALTER COLUMN "final_level" SET DATA TYPE "public"."cefr_level" USING "final_level"::text::"public"."cefr_level";
DROP TYPE "public"."result_level";
DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1792787596655;
COMMIT;
```

Son satır 0027'yi göç kaydından siler; sonraki dağıtım yeniden uygular. Çevrilen satırlar A1 okunur; A0 geçmişi
revizyon tablolarında kalır.

## Canlıya çıkış: 2026-10-23 ürün turu (kullanıcı onayıyla: "canlıya alalım")

- `main` `8ea4bfe` -> `1eafbb4` (hızlı ileri). Ön kontrol: çalışan bölüm 0, ortamda `PROCTOR_DEV_FAKE` yok, depolama
  yerel disk (`/var/lib/kademe/storage`), disk 4.0 GB boş (sonra 3.7 GB).
- Yedek: `/root/kademe-backups/kademe-20261023-1957.dump`. Göç 0026 uygulandı. Servis ve 5 zamanlayıcı aktif,
  `/login` 200 (yerel ve https).
- Banka, tarifteki sırayla:
  1. Geri dönüş listesi: `/root/kademe-backups/seed-approved-before-20261023-2002.txt` (503 madde).
  2. Yalnız ekleme: +181 madde, +69 metin/kayıt, 82 katalog resmi yüklendi (onaylı başlangıç 503 -> 684).
  3. `bank:tts`: 35 kayıt üretildi; 3 kayıt (v2-l-b2-kino-wer-sagt-was, v2-l-c1-touristen-diskussion,
     v2-l-c1-lebensmittel-diskussion-v2) yedek modelde "Model tried to generate text" 400 hatası verdi. Aynı
     içerik adresli dosyalar yerelden kopyalandı, `bank:tts` "reused" ile bağladı: failed 0.
  4. `--retire-stale --sync-seed`: 24 emekliye, 38 madde eşitlendi; onaylı başlangıç 684 -> 660 (GRAMMAR 214,
     READING 166, LISTENING 157, WRITING 47, SPEAKING 76), yerel provayla birebir aynı. Sesi olmayan onaylı
     dinleme kaydı 0.
- Duman testleri (HTTPS): `/login` 200, `/tutorial/en/GRAMMAR/gap.mp3` 200 `audio/mpeg`, tanıtım resmi 200,
  sunulan CSS'te `::highlight(kademe-mark-yellow)` var.
- Canlıda denenmedi: tam ekran turu (sahip canlıda kendisi denedi ve geri bildirim verdi; bkz. sonraki iş).

## Canlıya çıkış: 2026-10-19 soru havuzu ve gözetim (kullanıcı onayıyla: "tüm gelişmelerle canlıya al")

- `main` `63c9202` -> `70912f7` (hızlı ileri). İki oturumun işi birlikte: soru havuzu ve puanlayıcı (recruitement-49),
  gözetim `dc27de1` (recruitement-ce). Deploy'u tek oturum yaptı, diğeri canlıda kendi kısmını HTTPS üzerinden
  doğruladı (leave detector ve `notranslate` canlı chunk'ta).
- Yedek: `/root/kademe-backups/kademe-banka-20261019-1149.dump`; çalışan bölüm 0 iken başladı. Göç yok
  (`db:migrate` "migrations applied"). Servis ve 5 zamanlayıcı aktif, `/login` 200 (yerel ve https).
- Banka, "Soru havuzu" bölümündeki sırayla:
  1. Geri dönüş listesi: `/root/kademe-backups/seed-approved-before-20261019-1155.txt` (438 madde).
  2. Yalnız ekleme: +328 madde, +51 metin/kayıt (onaylı başlangıç 438 -> 766).
  3. `bank:tts`: 34 kayıt, "failed 0"; sesi olmayan dinleme kaydı 0.
  4. `--retire-stale --sync-seed`: 263 emekliye, 34 madde ve 11 okuma metni eşitlendi (onaylı başlangıç 766 -> 503).
     Sayılar yerel provayla birebir aynı.
- Kontroller (salt okuma): üç şablon (quick-screen, placement, level-check) bankayla tam karşılanıyor; A1, A2 ve
  B1'de 11, 10, 11 Richtig/Falsch maddesi onaylı.
- Canlıda denenmedi: gerçek bir davetle sınav (üretimde deneme adayı açılmadı), yeni sesler kulakla dinlenmedi.

## Canlıya çıkış: 2026-10-18 test revizyonu (kullanıcı onayıyla: "canlıya al")

- Kapsam: `bd349f9..bcc9d44` (44 commit), plan `~/.claude/plans/golden-launching-rain.md`, okul test dokümanı
  `Kademe Test Revize.docx`. Sahibin kararları: dilbilgisi dokümandaki gibi (yerleştirme 30 dk, hızlı tarama 25 dk,
  simülasyondaki isabet kaybı kabul), yazma/konuşmada seviyesiz ipuçları, belirsiz sonuç öğretmene, ilk girişte maskot.
- Ön kontrol (salt okuma): `grammar.cloze`/`grammar.wordbank` madde ve cevap 0, çalışan bölüm 0, `candidate_requests` boş,
  disk 4.2 GB boş.
- Yedek: `/root/kademe-revize-20261018-1841.dump` (`/root/kademe-backups/` altında, 680 KB). 0025 geri alınamaz; tam
  dönüş yalnız bu yedekten.
- Deploy betiği: servis ve 5 zamanlayıcı durdu, pull `bcc9d44`, install, `db:migrate` (0024 + 0025), build, başlat.
  Sonra: `locale` enum `tr,en,de,es,ar`; `candidate_request_kind` CHECK `PROBLEM` içeriyor; servis active,
  zamanlayıcılar active, `/login` yerel ve https 200.
- Banka: `bank:topup --production --confirm-db=127.0.0.1:5434/kademe --sync-seed` (`--retire-stale` YOK): madde
  837 -> 873 (+36: 18 `grammar.cloze`, 18 `grammar.wordbank`, APPROVED), 72 yazma/konuşma maddesine `studentPoints`
  işlendi. C-testler APPROVED kaldı (özel sınavlar için).
- Doğrulama: yerelde Chrome turu 1280x626, sahte kamera (davet, beş bölüm, boşluk ekranı, alt bar 66 px sabit, dinleme
  kapısı, sorun bildirimi panelde, öğretmen boşluk görünümü, Arapça sağdan sola giriş); yerel veritabanı provası 178/178.
  Görülmeyen: son commit'in yazma/konuşma iki sütun düzeni (ikinci ekran yüzünden tarayıcıda açılamadı; testlerle),
  sürükle-bırak (otomasyon tetiklemedi; tıklama çalışıyor), gerçek cihazda kamera ve Arapça yazı tipi.
- Açık: ana dil kontrolü (yeni Almanca metinler, de/es/ar çeviriler), canlıda her şablondan bir davet denemesi.

## Canlıya çıkış: Campus German görünümü, Plan 1 (2026-10-16 akşam, kullanıcı onayıyla: "canlıya al")

- main `3316b78` -> `8e945da` (26 commit, fast-forward): Campus German temeli (renkler, buton, logo, maskot, sarı uyarılar,
  nötr bölümler, Zorluk etiketi bileşeni) ve sınav düzeltmeleri (`05716aa`: sürüklenen çip asılı kalmıyor, tek satır alt bar,
  C-test havuzu en fazla ekranın üçte biri, dinleme notu "önce soruları okuyun"). Göç ve paket değişikliği yok.
- Sıra: devam eden bölüm 0; yedek `/root/kademe-backups/kademe-redesign-20261016-1823.dump` (VM saati UTC, 712 KB); servis ve
  5 zamanlayıcı durduruldu; pull, install, `db:migrate` (yeni göç yok); build tamam; `.next/cache` silindi; servis ve 5 zamanlayıcı
  active; `/login` 200 (127.0.0.1 ve https). Canlı giriş sayfası Chrome'da görüldü: camgöbeği buton koyu yazıyla, üç renkli logo,
  yapraklı "bir Campus German ürünü".
- 18:45 UTC ek sürüm `8e945da` -> `2cf125c` (kullanıcı: "krem rengi kötü olmuş"): nötrler Campus German beyazı ve soğuk grileri; yedek
  `kademe-redesign-20261016-1845.dump`; build tamam, servis ve 5 zamanlayıcı active, `/login` 200 (127.0.0.1 ve https).
- Doğrulanmadı: canlıda sınav ekranları ve öğretmen paneli (panel şifresi yalnız hash olarak var).
- Geri dönüş: servis + zamanlayıcıları durdur, `git checkout 3316b78`, build, başlat (veri değişmedi; yedek yalnız ihtiyat).

## Canlıya çıkış: okul yöneticisi geri bildirimi (2026-10-16 öğlen, kullanıcı onayıyla: "canlıya al")

- main `1d8d4c6` -> `ab951b1` (fast-forward). Devam eden bölüm 0; yedek `/root/kademe-backups/kademe-feedback-20261016-1216.dump`
  (VM saati UTC, 640 KB); servis ve 5 zamanlayıcı durduruldu; pull, install, `db:migrate` (0023 uygulandı: `exam_results.student_feedback`
  var, `ai_purpose` içinde `STUDENT_FEEDBACK` var); build "Compiled successfully"; `bank:topup --production --retire-stale --sync-seed`:
  695 -> 837 soru (+142 dört şıklı, 142 eski emekliye, okulun düzenlediği 0), 18 C-test anahtarı yerinde güncellendi; servis ve
  5 zamanlayıcı active; `/login` 200 (127.0.0.1 ve https).
- Doğrulanmadı: canlıda tarayıcıyla sınav ve öğretmen ekranı turu (panel şifresi yalnız hash olarak var).
- Geri dönüş: servis + zamanlayıcıları durdur, bu yedeği `pg_restore --clean` ile yükle, `git checkout 1d8d4c6`, build, başlat.

## Okul yöneticisi geri bildirimi (2026-10-16, `platform/solutions` 1bf0bd9, canlıda 2026-10-16)

Yapıldı ve yerel Chrome'da denendi (kademe_platform, gözetimsiz "QA geri-isaret testi" ile):
- C-test: ortak parça havuzu, sürükle (pointer olayları) ya da tıkla-yerleştir; boşluklar eşit genişlikte; her seed C-testte elle yazılmış 14-15 yanıltıcı (`key.distractors`, `src/db/seed-bank/ctest.ts`); mekanik yedek `src/lib/exam/ctest-pool.ts`; yönerge `src/lib/exam/ctest-instruction.ts` (öğretmen ekranı ve rapor da aynısını gösterir).
- Doğru/yanlış düğmeleri "Richtig / Falsch / Nicht im Text".
- Tüm tek seçimli sorular 4 şık (142 soruya elle d şıkkı; üretici artık tam 4 şık ister).
- Dinleme: bir kaydın tüm soruları tek sayfada, sabit çalar, çalarken çıkışta satır içi onay; sunucuda `listeningGroup` + `canWrite` `sharesTestlet`.
- Eşleştirme: sabit sürükle tepsisi + tıkla-yerleştir, tek liste, Almanca not.
- Konuşma/yazma görevleri satır satır kart (`src/lib/exam/task-prompt.ts`); A seviyesi "Thema/Karte" kartı yalnız birim testle görüldü.
- Telefon algılama eşiği 0.55, 4 karede 3 (gerçek kamerayla kanıtlanmadı).
- Öğretmen: tek puan birimi (`answer-tally.ts`, "57 cevaptan 1 tanesi doğru" her yerde), soru soru kartlar, tıklanabilir "Kesinleştirmeden önce" listesi, AI beklenmeden seviye verilebilir, hata düğmenin yanında.
- PDF rapor soru soru (cevap + anahtar; okuma metni ve döküm yok) ve öğretmen onaylı AI geri bildirimi (`exam_results.student_feedback`, AI amaç `STUDENT_FEEDBACK`).

Canlıya çıkış adımları (sırayla, yedekten sonra):
1. Migration `0023_student_feedback` (sütun + enum; ayrıca eksik kalmış `SECOND_SCREEN_UNVERIFIABLE` değerini `IF NOT EXISTS` ile ekler).
2. `bank:topup --production ... --retire-stale --sync-seed`: 142 eski 3 şıklı başlangıç sorusu emekliye, 4 şıklıları yeni kayıt (kalibrasyon geçmişi yok); 18 C-test anahtarına yanıltıcılar yerinde yazılır. Yerelde aynı komut: insert 154 / retire 142, sonra sync 18.
3. Dağıtım, canlıda bir C-test + dinleme + öğretmen ekranı + rapor kontrolü.

Yerel artıklar: "QA geri-isaret testi" bölüm ayarları test için değiştirildi (yalnız kademe_platform).

## Canlıya çıkış: onSET yerleştirme ve davet iyileştirmeleri (2026-10-16 gece, kullanıcı onayıyla: "canlıya alabilir misin")

- main `5a4f97e` -> `1d8d4c6` (17 commit, fast-forward): onSET düzeninde yerleştirme (aşağıdaki bölüm), tek ekrana sığan
  hoş geldin ekranı, davet listesi (normal yazı tipi, küçük harfle yazılan adlara büyük harf, sade metinler), seviye
  doğrulama davetinde "Zorluk: Daha kolay / Normal / Daha zor" (seçim yalnız o davetteki öğrencilerin sınav kopyasına
  yazılır), Campus German markası (başka oturum, `a29e59b`). Göç ve paket değişikliği yok.
- Sıra: devam eden bölüm 0; yedek `/root/kademe-backups/kademe-onset-20261015-2103.dump` (VM saati UTC, 519 KB);
  servis ve 5 zamanlayıcı durduruldu; `git pull`, `pnpm install`, `pnpm run db:migrate` (yeni göç yok); build "Compiled
  successfully"; `.next/cache` silindi; servis active, 5 zamanlayıcı adlarıyla başlatıldı; `bank:topup --production`
  683 -> 695 soru (+12 C-test, onaylı başlangıç 390 -> 402, metin/kayıt değişmedi); `/login` 200 (127.0.0.1 ve https).
- Doğrulanmadı: canlıda tarayıcıyla giriş, yerleştirme sınavının ve zorluk seçeneğinin canlıda denenmesi.
- Geri dönüş: servis ve zamanlayıcıları durdur, bu yedeği yükle, `git checkout 5a4f97e`, build, başlat. Eklenen 12 C-test
  yalnız yeni satır; yedeğe dönmek onları da kaldırır.

## onSET düzeninde yerleştirme (2026-10-15, `feat/onset-placement`, canlıda 2026-10-16)

Spec `docs/superpowers/specs/2026-10-15-onset-placement-design.md`. Ayrıntı ve model notları `docs/EXAM-ENGINE.md`.

- Yerleştirme sınavının dilbilgisi bölümü artık A1'den C2'ye altı C-test (onSET düzeni), 30 dk, toplam 77 dk (eski: 64 dk, açılışta tek C-test + seviye başına 3 çoktan seçmeli). Hızlı seviye taraması üç C-test (A2, B1, B2), 15 dk.
- `cTestLevels` (DILBILGISI bölümü): listelenen her seviyeden bir C-test, kolaydan zora; eksik seviye atlanır; eski `cTest: true` çapada tek C-test olarak kalır.
- Tahminde C-test ağırlığı `max(1, boşluk / 4)`: 20 boşluklu metin 5 ağırlığında; yalnız `cTestLevels` olan bölümde uygulanır (`weighsCTests`), eski `cTest: true` sınavları ağırlık 1 kalır ki 2026-10-15 öncesi sınavların sonucu bir boşluk kabulünde kaymasın. Kalibre değil; gerçek veri gelince kısmi puan modeline geçilmeli.
- AI oluşturucu şablonu süre oranıyla seçer (`30 * |log2(şablon dk / hedef)|`); beceri söylenmediğinde hızlı tarama / yerleştirme sınırı yaklaşık 34 dk. Yeniden ölçekleme `floor(dk / 5)` metin tutar (en az bir, en çok altı): listeden azsa orta seviyeleri tutar (kırpma), fazlaysa aralığı önce yukarı sonra aşağı genişletir (hızlı tarama 20 dk A2-C1, 25 dk A1-C1, 30 dk ve üstü altısı).
- Banka: seviye başına 3 C-test (toplam 18), 12 yeni metin, iş dışı konular. Kör çözümde 229 boşlukta 2 eksik kabul bulundu (`andern`, `Einkauf`), düzeltildi; `hatte`, `keinerlei`, `Freizeitbetätigung` de kabul.
- Simülasyon (`scripts/simulate-placement.ts`, seviye başına 4000 koşu, metin başına rastgele etki sd 0.5, tam / ±1 seviye):

| Form | A1 | A2 | B1 | B2 | C1 | C2 |
|---|---|---|---|---|---|---|
| Yerleştirme, önce | 66/100 | 76/100 | 79/100 | 77/100 | 68/100 | 39/99 |
| Yerleştirme, sonra | 70/100 | 81/100 | 83/100 | 81/100 | 73/100 | 47/100 |
| Hızlı tarama, önce | 65/99 | 66/100 | 64/99 | 62/99 | 55/99 | 62/98 |
| Hızlı tarama, sonra | 65/100 | 75/100 | 70/100 | 76/100 | 60/100 | 28/98 |

  İki kapı da geçti (tolerans: tam -0.02, ±1 -0.01, A1-C1). Hızlı taramada C2 tam isabeti %62'den %28'e düştü (en zor metni B2); kabul edildi.
- Mevcut sınavlar kayıtlı yapılandırmasını korur; yeni şekil için okul şablondan yeni sınav oluşturur.
- Gerçek tarayıcıda çözüldü (yerel kopya, 2026-10-15, Claude in Chrome): sihirbaz yerleştirmeyi 77 dk gösterdi, DILBILGISI 30 dk ve banka içeriği yeterliydi; hızlı tarama kartı "üç C-test" diyor; öğrenci girişi "30 dk · 6 metin" ve metin başına yaklaşık 5 dakika diyor; altı metin kolaydan zora geldi (A1 market ... C2 hafıza); ileri geri gidince cevaplar korundu; bölüm gözden geçirme ve bitirme çalıştı; kayıtlı puanlar doğruydu (4/19 ve 2/19, iki yanlış tamamlama yanlış sayıldı); öğretmenin boşluk tablosu cevabı ve anahtarı gösterdi. Hâlâ doğrulanmadı: öğretmenin boşluk başına kabulü (deneme bitmeden gösterilmiyor) ve bu turda okuma ile konuşma arası bölümler.
- Doğrulanmadı: canlıya çıkış ve banka top-up, gerçek öğrenci verisi (ağırlık 4 ve simülasyondaki metin etkisi sd 0.5 varsayım), yeni metinleri anadili Almanca bir öğretmenin okuması (yalnız bağımsız bir kör çözüm yapıldı).

## Canlıya çıkış: kurs grubu sürümü (2026-10-14, kullanıcı onayıyla: "canlıya al direkt")

- main `ff5e882` -> `6faeb7d` (platform/solutions fast-forward). VM `kademe-app` (`cgerman-lms`, europe-west3-a).
- Disk: 12 GB pd-balanced, başlangıçta %92 dolu (872 MB boş). Kullanıcı büyütme yerine temizlik seçti: günlükler 50 MB'a,
  apt önbelleği, snap eski sürümleri (`refresh.retain=2`) ve önbelleği, `.next/cache`, `pnpm store prune`. Boş alan 2,4 GB;
  build sonrası 2,1 GB. Kayıt yüklemesi artık `RECORDING_MIN_FREE_MB` (varsayılan 2048) altında 507 `STORAGE_LOW` ile
  reddediliyor; tarayıcı parçayı bırakır, sınav sürer. Not: bu diskte sıkı gözetimli 30 kişilik bir grubun kaydı
  (yaklaşık 4,6 GB) sığmaz, koruma devreye girer ve kaydın sonu eksik kalır. Kalıcı çözüm disk büyütme ya da R2.
- Sıra: devam eden bölüm 0; servis ve 5 zamanlayıcı durduruldu; yedek `/root/kademe-backups/kademe-cohort-20261014-1021.dump`
  (559 KB, 63 tablo verisi); `git pull`, `pnpm install` (`@anthropic-ai/sdk` eklendi); `pnpm run db:migrate` 0019-0022
  (göç günlüğü 19 -> 23; onay metinlerinden kaydı anlatan 1 tanesi `covers_recording`); build (Compiled successfully);
  `RETENTION_PURGE_ENABLED=true` eklendi ve `kademe-purge-retention.service` artık `?apply=1` ile çağırıyor (yedek:
  `.service.bak-20261014`); servis ve zamanlayıcılar başlatıldı; `/login` 200 (127.0.0.1 ve https); dört zamanlayıcının
  ilk çalışması success; silme işi rapor modunda hatasız (şu an silinecek bir şey yok).
- Banka: `bank:topup --production --confirm-db=127.0.0.1:5434/kademe --retire-stale --sync-seed`: soru 643 -> 683
  (+40 yeni sürüm), 40 eski başlangıç sorusu RETIRED (okulun düzenlediği 0), 24 soru ve 3 okuma metni senkronlandı,
  onaylı başlangıç sorusu 390. Yeni dinleme klibi yok, `bank:tts` gerekmedi.
- AI ikinci bakış canlıda Gemini ile (ANTHROPIC_API_KEY yok; verilen Claude anahtarı workspace hatası verdi).
- Doğrulanmadı: canlıda gerçek bir öğrenci sınavı, gerçek kamera ile sürekli kayıt, onay metni v2'nin hukuki incelemesi.
- Geri dönüş: servis ve zamanlayıcıları durdur, bu yedeği yükle, `git checkout ff5e882`, build, purge birimini `.bak`'tan
  geri al, `RETENTION_PURGE_ENABLED` satırını sil, başlat. Not: 0019-0022 geri alınmaz; eski kod yeni sütunları yok sayar.

## Canlıya çıkış: sihirbaz ve banka v2 (2026-10-07)

- Yedek: `/root/kademe-backups/kademe-bankv2-20261007-1958.dump`. Kod `02760e3`, build, göçler 0017 (min_evaluations 1) ve 0018 (ai_purpose HIRING_ROLE_BRIEF, HIRING_REVISE) uygulandı; `kademe` active, `/login` 200.
- Banka: top-up 253 -> 643 (+390 soru, +42 metin/klip), `bank:tts` 18/18 klip (0 hata), sonra `--retire-stale` 253 eski başlangıç sorusu RETIRED (okulun düzenlediği 0). Onaylı başlangıç sorusu 390.
- Doğrulanmadı: canlıda gerçek bir öğrenci sınavı ve alım sihirbazı tarayıcıda denenmedi (yerelde denendi).

## Banka v2'ye geçiş: eski başlangıç sorularını emekliye ayırma (2026-10-07, `platform/solutions`, canlıda değil)

Banka sıfırdan yeniden yazıldı (`a1ecab2`, `src/db/seed-bank/levels/`, yeni metin anahtarları `v2-` ile başlar).
`pnpm bank:topup` yalnız ekler; eski başlangıç soruları (origin SEED, seed key'i artık bankada yok) APPROVED kalır
ve sınavda sunulmaya devam eder. Bunun için açıkça istenen bir adım var: `--retire-stale`.

- `--retire-stale`: ekleme ile aynı kurum işleminde, origin SEED ve şu an APPROVED olup seed key'i (yoksa satırdan
  hesaplanan anahtarı) güncel bankada olmayan soruları RETIRED yapar. Satır silinmez (`item_responses.item_id`
  `restrict`, görüntüler yerinde kalır). Okulun kendi soruları (TEACHER, AI) ve zaten APPROVED olmayanlar
  dokunulmaz. Metin ve kliplerin (stimuli) durum sütunu yok, olduğu gibi kalırlar. Kurum başına bir
  `audit_logs` satırı `bank.retire_stale`. Yazmadan önce kurum başına özet basılır: eklenecek, emekliye
  ayrılacak sayı ve bölüm/seviye kırılımı. Varsayılan korumalar aynı (yalnız `*_check`, `--allow-working-db`,
  canlı için `--production --confirm-db=`).
- Sınav yalnız APPROVED soruları sunar (`exam-flow.ts` `loadPool`, kapsama `panel.ts` `bankCounts`). Soru
  bankası ekranında yeni "Rotasyon dışı" sekmesi (EN "Retired"); soru sayfası durumu gösterir ve yeniden onaylanabilir.
- Dikkat: emekliye ayırma ile yeni dinleme kliplerinin sesi arasında dinleme havuzu boş kalır (sesi olmayan klip
  sunulmaz). `kademe_bankv2_check` provasında `--retire-stale` sonrası dinleme 72 onaylı, sunulabilir 0. Bu yüzden
  canlı sıra üç adım:
  1. Yedek (önceki pencerelerdeki `pg_dump` gibi), sonra ekle, emekliye ayırma yok:
     `pnpm run bank:topup --production --confirm-db=127.0.0.1:5434/kademe`
  2. Yeni kliplerin sesi: `pnpm run bank:tts` (Gemini anahtarı gerekir; içerik adresli, tekrar çalıştırmak ücretsiz).
     Çıktıda başarısız klip kalmamalı.
  3. Eski soruları emekliye ayır (eklenecek 0 görünmeli):
     `pnpm run bank:topup --production --confirm-db=127.0.0.1:5434/kademe --retire-stale`
  Devam eden sınav varsa bitmesini bekle: havuz her adımda yeniden okunur, yarım kalan bir sınav kalan
  sorulardan devam eder ama karışık eski/yeni banka görür.
- Prova (`kademe_bankv2_check`, eski banka `6974014`'ten içe aktarıldı, artı 1 seed key'siz eski soru, 1 zaten
  RETIRED, 1 TEACHER, 1 AI taslak): eklendi 390 soru ve 42 metin/klip, emekliye ayrıldı 253 (seviye başına
  dilbilgisi 14, okuma 11 (C2 12), dinleme 9, yazma 4, konuşma 4); TEACHER ve AI satırları aynı; ikinci çalıştırma
  0/0. Veritabanı silindi. Doğrulanmadı: canlıda hiçbir adım çalıştırılmadı; `bank:tts` provada çalıştırılmadı;
  "Rotasyon dışı" sekmesi tarayıcıda açılmadı.
- Açık karar: bir okul eski bir başlangıç sorusunu düzenleyip yeniden onayladıysa soru hâlâ origin SEED'dir ve
  `--retire-stale` onu da emekliye ayırır.

## Banka düzeltmelerini mevcut kurumlara taşıma: `--sync-seed` (2026-10-14, `platform/solutions`, canlıda değil)

Seed anahtarı soru metnini, içeriği ve metin anahtarını kapsar; cevap anahtarı, `within`, açıklama, rubrik ve
okuma metni gövdesi anahtarın dışındadır. Bu yüzden yalnız bunları değiştiren bir düzeltme (ör. C-testte yeni kabul
edilen cevaplar) top-up ile mevcut kuruma hiç ulaşmıyordu. `--sync-seed` bu açığı kapatır, isteğe bağlıdır.

- Eşleşen (seed key) başlangıç soruları (origin SEED) için güncellenir: cevap anahtarı, zorluk (`thetaForLevel(seviye, within)`),
  açıklama, rubrik. Durum olduğu gibi kalır (RETIRED/REJECTED yeniden onaylanmaz). Eşleşen başlangıç okuma metinleri için
  yalnız gövde güncellenir.
- Dokunulmaz: TEACHER/AI soruları, okulun düzenlediği başlangıç soruları (`audit_logs` `bank.edit`, `--retire-stale` ile
  aynı tespit), okulun düzenlediği bir soruyu okutan okuma metni (sayılır, özette "kept"), dinleme metinleri (ses
  onlardan üretildi): farklı olanlar yalnız raporlanır, değiştirilmez. Bir dinleme metni gerçekten değişecekse
  ayrı bir karar ve ses üretimi gerekir.
- Yazmadan önce kurum başına özet: kaç soru/metin değişir (bölüm ve seviye kırılımı), ilk örnekler, tutulanlar.
  Kurum başına tek işlem; bir şey değiştiyse kurum başına bir `audit_logs` satırı `bank.sync_seed`. İkinci çalıştırma 0.
- Canlı sıra (yedek `pg_dump` sonra; devam eden sınav varsa bitmesini bekle, cevap anahtarı sınav sırasında değişmesin):
  `pnpm run bank:topup --production --confirm-db=127.0.0.1:5434/kademe --retire-stale --sync-seed`
  Önce özeti oku (eklenecek, emekliye ayrılacak, güncellenecek), sonra yazar. Yeni dinleme klibi eklendiyse ardından
  `pnpm run bank:tts`. Bayraklar tek komutta birlikte çalışır; yalnız senkron için `--retire-stale` atlanabilir.
- Prova (`kademe_sync`, `kademe_platform` kopyası): ilk çalıştırma 28 ekleme, 16 soru + 2 okuma metni güncellemesi
  (dilbilgisi B1 2, B2 3, C1 2, C2 3; okuma C1 2; dinleme A1 1; yazma B1 1, C1 2; metin A1 1, B2 1); ikinci çalıştırma 0/0.
  Elle bozulmuş durumda (okul düzenlemesi, TEACHER, RETIRED, eski dinleme metni) 4 soru + 1 metin güncellendi,
  düzenlenen ve TEACHER satırı ile dinleme metni değişmedi, RETIRED durumu kaldı. Doğrulanmadı: canlıda çalıştırılmadı;
  okulun bir metni düzenleyebildiği bir arayüz yok, metin düzenleme tespiti yalnız soru düzenlemesine dayanır.

## Canlıya çıkış: Gelişmiş (2026-10-07 gece, kullanıcı onayıyla: "canlıya al")

- main `c4b697d` -> `0142ff0` (platform/solutions fast-forward). VM `kademe-app` (`cgerman-lms`).
- Sıra: devam eden bölüm 0; servis ve zamanlayıcılar durduruldu (aktif birim yok); yedek
  `/root/kademe-backups/kademe-advanced-20261006-2232.dump` (378 KB, `pg_restore -l` 62 tablo verisi); `git pull` ve
  `pnpm install`; `pnpm run db:migrate` 0015 ve 0016'yı uyguladı (göç günlüğü 15 -> 17, `template_key`, `creation_drafts`,
  `CREATE_ROUTER` var; not: VM'deki pnpm 11 `pnpm -s` kabul etmiyor, `pnpm run` kullan); build "Compiled successfully",
  `/advanced` rotası var; servis active; 5 zamanlayıcı adlarıyla başlatıldı (`systemctl start 'kademe-*.timer'` glob'u
  durdurulmuş birimleri başlatmadı); `/login` 200 (127.0.0.1 ve https://kademe.kadiray.com), `/advanced` 307 `/login`,
  `/exam/advanced` 307 `/advanced`; close-expired işi hatasız bitti.
- Doğrulanmadı: panel şifresiyle canlıda giriş ve `/advanced` kutusunun canlıda gerçek bir istekle denenmesi.
- Geri dönüş: servis ve zamanlayıcıları durdur, "Geri dönüş B" ile bu yedeği yükle, `git checkout c4b697d`, build, başlat.

## Canlıya çıkış yapıldı (2026-10-06 akşam, kullanıcı onayıyla, provasız)

- main 739f218 -> 53b4bfb (platform/solutions fast-forward). VM proje `cgerman-lms`, IP 34.40.39.112; canlı
  veritabanı VM'de Docker `kademe-db` (postgres:17, 127.0.0.1:5434/kademe), Neon değil.
- Sıra: devam eden sınav 0; servis ve zamanlayıcılar durduruldu; yedek
  `/root/kademe-backups/kademe-window-20261006-1930.dump` (39 tablo); libatomic1 kuruldu (pnpm 11.9.0 için);
  parmak izi temel şemayla SAME (536 satır); `db:migrate --adopt-baseline` exit 0; `verify:migration check`
  12/12 ok; `bank:topup --production` 229 -> 253 soru (6 C-test); `PANEL_PASSWORD_HASH` ortam dosyasına
  eklendi; build exit 0; servis active, 5 zamanlayıcı active; https://kademe.kadiray.com/login 200, yalnız
  şifre alanı.
- Doğrulanmadı: panel şifresiyle gerçek giriş (kullanıcı deneyecek), aday ve öğrenci akışlarının canlıda
  uçtan uca denenmesi. Geri dönüş: yedekten `pg_restore` + `git checkout 739f218` + build.

## Hâlâ doğrulanmadı

1. Telefonun kamerada gerçekten algılanması ve bakış işareti (canlı testte oluşmadı).
2. Ses algılama eşiği: canlı testte 4 "konuşma sesi" işareti oluştu; gerçek mi yanlış
   alarm mı bilinmiyor, öğretmen karelere bakıp karar verir.
3. Çift monitör, Firefox / Safari, telefonda engel ekranı.
4. Dinleme seslerinin telaffuz kalitesi (dinlenmedi).
5. Çekirdek ayrımı canlıda uygulanmadı. Canlı göç ayrı onay ister: önce canlı yedeğin yerel kopyasında (5434) prova, sonra pencerede sırayla devam eden sınav kontrolü, servis ve zamanlayıcıları durdur, `pg_dump`, yeni kodu çek ve kur, sayım yakala, parmak izi karşılaştır, `pnpm db:migrate --adopt-baseline`, `verify:migration check`, build, başlat. Ayrıntı ve geri dönüş: "Canlıya çıkış" bölümü.
6. Çekirdek ayrımından sonra gerçek cihazla (sahte medya kapalı) uçtan uca sınav.
7. İşe alımın aday akışı dalda açık (plan 2, `candidateFlowLive: true`, yalnız `platform/solutions` dalında ve yerelde): davet edilen aday giriş, onay, cihaz kontrolü, ısınma, aşamalar, bitiş ve anketi tamamlayabilir; işe alım terimi olmayan davet bilinmeyen token gibi cevaplanır. Kalanlar: inceleme, karar, karşılaştırma plan 3; gözetim plan 4. Adayın karar sonrası durum satırı ve durum ucu plan 3. Plan 2'de aday hiç izlenmez: her davette `proctor_level` OFF donar, tarayıcı gözetim motoru işe alımda başlamaz, giriş sayfası "Ekranın, sekmelerin ve pencerelerin izlenmez" der. Bu akışta gerçek cihazla ve Chrome turunda doğrulanmayanlar: madde 19.
8. Chrome turunda `/dashboard` üstünde 48 saat içinde dolacak link yoktu, bu yüzden link uzatma ve geri alma şeridi bu turda denenmedi.
9. Canlıya çıkış ve geri dönüş adımları VM'de ve Neon'da hiç çalıştırılmadı. Doğrulanmayanlar: canlı `DATABASE_URL`'in pooler olup olmadığı ve pooler'ın `lock_timeout` parametresini gerçekten reddedip reddetmediği, VM'deki `pg_dump`/`pg_restore`/`psql` sürümleri (ve kurulu olup olmadıkları), Neon'un sunucu sürümü ve parmak izinde yazım farkı çıkıp çıkmayacağı, Neon'da `public` şemasını düşürüp yeniden yaratma yetkisi, canlıdaki şema listesi, `systemctl stop 'kademe-*.service'` kalıbının VM'deki birimlerle eşleşmesi.
10. Saklamanın `attempt_id` birleşimi, kesinleşmiş sonuca bağlı medya üstünde hiç çalışmadı (yerel veride böyle medya yok); canlı kopyada `verify-retention.ts` ile denenecek.
11. Canlı veritabanına 0004-0009 göçleri (kütüphane, alımlar, değişmezlik tetikleyicileri, şema korumaları) uygulanmadı; canlıya çıkış ayrı onay. Yerel prova 0009'a kadar ve geri dönüşüyle yapıldı ("Doğrulananlar"). Başlangıç kütüphanesi canlıya göçle ya da `pnpm db:seed-library` ile gitmez (o komut yalnız yereldir): kurum, kütüphane boşken `/library/competencies`'teki "Başlangıç içeriğini ekle" düğmesiyle ekler. Canlı veritabanı rolü işe alım tablolarının sahibi ya da süper kullanıcı olmamalı (tetikleyiciler uygulama hatasına karşı korur, yetkili kişiye karşı değil); sahip olmayan bir rol `hiring_versions` ve `competencies` üstünde UPDATE yetkisine ihtiyaç duyar (`FOR SHARE` bunu ister). VM'de ve Neon'da doğrulanmadı.
    **Plan 2 ile (2026-10-05):** 0010-0013 göçleri (aday akışı tabloları, `candidate_requests`, kurum bağlı anahtarlar, `hiring_stage_runs.closed_by`, `hiring_assessments.feedback_by`) da canlıda ve paylaşılan yerel `kademe`'de uygulanmadı; yalnız `kademe_platform`'da ve atılabilir `*_check` veritabanlarında var. 0010-0013 için yerel geri dönüş provası yapılmadı (son prova 0009'a kadar). Sahip olmayan canlı rolü, koddaki satır kilitleri yüzünden şu tablolarda UPDATE yetkisine ihtiyaç duyar (PostgreSQL `FOR UPDATE`, `FOR NO KEY UPDATE` ve `FOR SHARE` için UPDATE ister; liste `src` içinde `.for(` aranarak çıkarıldı): `organizations` (`FOR NO KEY UPDATE`, `consent.ts`), `attempts` (`FOR NO KEY UPDATE`, `candidate.ts`), `hiring_openings` (`FOR UPDATE` ve `FOR SHARE`, `openings.ts`, `versions.ts`, `invitations.ts`), `hiring_versions` (`FOR UPDATE`, `publish.ts`; tetikleyicilerde `FOR SHARE`), `competencies` (`FOR SHARE` ve `FOR UPDATE`, `publish.ts`, `library-write.ts`), `positions` (`FOR UPDATE`, `library-write.ts`), `hiring_assessments`, `assessment_links`, `candidate_requests` (`FOR UPDATE`, `invitations.ts`), `hiring_responses` (`FOR UPDATE`, `candidate.ts`), sınavın `section_runs`'ı (`FOR UPDATE`, `exam-flow.ts`). Ayrıca iki işlem içi danışma kilidi (`pg_advisory_xact_lock`: davet tekrarı `invitations.ts`, aday talebi `candidate-requests.ts`); bunlar ek tablo yetkisi istemez. Rolün bu yetkileri canlıda doğrulanmadı.
12. Canlı AI: üç amaç da canlı çağrıyla görüldü (ANCHOR_DRAFT Görev 7'de Gemini, HIRING_DRAFT Görev 17'de Gemini, QUESTION_CHECK Görev 18'de ve son Chrome turunda Gemini). Son turdaki HIRING_DRAFT isteğinde Gemini 503 verdi, istek NVIDIA yedeğine (`nvidia/nemotron-3-ultra-550b-a55b`) düştü ve 3,0 dakika sürdü (ekran artık 40 sn sonra "Hâlâ çalışıyor; sağlayıcı yavaş yanıt veriyor" diyor, istemci tarafında süre sınırı yok); 2 `ai_runs` satırı (biri hata kaydı). Yedek modelin taslak kalitesi ayrıca değerlendirilmedi.
13. Chrome turunda görülmeyenler: AI'nın yeni yetkinlik kartını kabul etmek (bu turda görünür bir yetkinlik kartı gelmedi, 1 öneri ilanda dayanağı olmadığı için gizlendi), eksik çapa yüzünden kapalı "Yayınla" (başlangıç yetkinliklerinin çapaları tam; kapı `verify:hiring-setup` ile doğrulandı), Değerlendirici rolüyle erişim, alımı kapatma ve yeniden açma, yeni yetkinlik ve skala düzenleme, hata durumları. HIRING-UX 2.1'den bu turda görülenler: R2 kısmen (hazırlık satırı, Sheet'te 1/3/5), R12 kısmen (AI ekranı metni, yalnızca HIRING_DRAFT ve QUESTION_CHECK satırları), E1 (12 sayfada tek dolu buton, kapalı butonlar nedenini yanında söylüyor), E2 kısmen (boş pozisyon listesi, AI "Hazırlanıyor"), E3 (TR ve EN; anahtar eşitliği testte), E4 göz kontrolü, E5 (sayfa metinleri ve dosya taraması). 2.1'in geri kalanı doğrulanmadı.
14. Elle klavye kontrolleri: "Soru ekle" menüsünde ok ve harfle gezinme denenmedi; çapa Sheet'inde Escape otomasyonla denendi (kapandı, odak "Düzenle"ye döndü), Radix seçimde ok tuşu otomasyonla denendi (Ekip ve kurallar'da ilk denemede seçim değişmedi, nedeni bilinmiyor; ikinci denemede vurgu 2'den 1'e geçti ve Enter seçti), gerçek klavyeyle değil. Otomasyon Chrome penceresini yeniden boyutlandıramadığı için dar genişlikler önceki görevlerde iframe içinde kontrol edildi; gerçek dar pencere doğrulanmadı. 1280 genişlikte kurucunun panelleri alt alta diziliyor (editör 712 px, eşik ~740 px).
15. Son düzeltme dalgası yapıldı (aşağıdaki "Son düzeltme dalgası"). Bilerek sonraki planlara bırakılanlar: registry testinin menü etiketlerini TR/EN tekrar doğrulaması; yayın kapısının ulaşılamaz `NOT_WHOLE` kodu; puan kartında daha kısa ekran okuyucu sütun adları; yeni sürüm anahtarına eski AI oturumunun yazılması (kendini düzeltir); önizleme ilerleme çubuğu ile aşama metninin tanımı (plan 2); her otomatik kayıtta tüm kurucunun yeniden doğrulanması (plan 2 ölçeğinde ölçülecek); ağırlık setlerinin tetikleyiciyle dondurulmaması (plan 3). **Plan 2 kapanışında (hüküm C16):** plan 1'in iki devri plan 2'de yapılmadı ve açıkça plan 3'e bırakıldı: ağırlık formunun `currentWeightSet`'i içeriğe göre eşlemesi (A -> benim -> B -> A sırasında yanlış set) ve her otomatik kayıtta tüm kurucunun yeniden doğrulanması (`revalidate`); ikincisi plan 2 ölçeğinde de ölçülmedi.
16. next-intl `ENVIRONMENT_FALLBACK` uyarısı giderildi (yönetici ve aday sağlayıcıları `ORG_TIMEZONE`'u sunucudan alıyor; dev günlüğünde uyarı yok). İstemci bileşeninde biçimlenen tarih (`LinkProblem`) varsayılan bölgeyi kullanır; `ORG_TIMEZONE` varsayılandan farklı ayarlanırsa orada sunucu ile tarayıcı farklı gün yazabilir, doğrulanmadı.
17. Kullanıcıya sorulacak tasarım noktası: kurucudaki koyu "Sadece ekip görür" paneli HIRING-UX 5.5'e göre; daha açık isteniyorsa karar kullanıcıda.
18. İşe alım bitiş ekranı (plan 2 Görev 16) adaya tarihli bir geri dönüş sözü veriyor: tamamlanma günü (`ORG_TIMEZONE`) + alımın geri dönüş günü, tamamlanırken `hiring_assessments.feedback_by`'a dondurulur (göç 0013; yalnız yerel `kademe_platform`'a ve geçici `*_check` veritabanlarına uygulandı). Ekip tarafı bu tarihi henüz izlemiyor: aday başına "Geri dönüş: <tarih>" ve Bugün'de gecikme durumu plan 3.
19. Plan 2 Chrome turunda (2026-10-05) doğrulanmayanlar: A2, gerçek kamera ve mikrofon, iPhone Safari, Android Chrome: doğrulanmadı, gerçek cihazla kullanıcıyla (bu oturumda kullanıcı çalıştırmadı; bütün kayıt yolları sayfa içi sentetik akışla koştu). A12: pilot (yerelde ölçülemez). Aşamanın çevrimdışı şeridi: doğrulanmadı (otomasyon sekmesi kendi ağını kesemez; kullanıcı DevTools'ta çevrimdışı yaparsa görülür). Adaylar sekmesinin boş durumu bu turda görülmedi (bütün fikstür alımlarında aday vardı). "Linki kopyala" tıklandı ama "Kopyalandı" yazısı otomasyonda görünmedi; panoya gerçekten yazıldığı doğrulanmadı. Tam turda video sorusu yazılı alternatifle cevaplandı, bu turda video kaydı ve yüklemesi görülmedi (Görev 14'te sentetik akışla görüldü). Ayrı bilgi sayfası (`/info`) bu turda görülmedi (ad ve e-posta davetle geldi; Görev 12'de görüldü). Klavye turu yalnız aşama girişinde yapıldı (İngilizce, Yardım, Aşamayı başlat; hepsi 2 px çerçeveyle görünür), seçim tuşları 1 ve 1-2 çalıştı; ok tuşları denenmedi. Yalnız 1280 genişlik; dar genişlik bu turda denenmedi. R14 süresi (34,3 sn) ve A1 süreleri (21,9 sn, 49,5 sn) otomasyon süresidir, insan süresi değildir. Dokunma hedefleri: 44 px'ten küçük görünen öğeler yalnız Radix radyo ve onay kutusu göstergeleri (16-20 px; tıklanabilir etiketleri 582x44, 640x56, 520x44, anket karoları 122x48) ve gizli dosya girdisi.
20. Plan 2 açık kıyaslama (benchmark) maddeleri, gerçek cihazla kullanıcıyla: gerçek kamera, mikrofon ve deneme kaydını dinleme; sessiz okuyan mikrofon ve iOS Safari'de askıda kalan AudioContext; uygulama içi tarayıcılar (LinkedIn, Instagram); iPad; HEARD_AT (0,06) ve 2 Mbps eşiklerinin ayarı; sınavda gerçek kamerayla Chrome MP4 parça aralığı (Görev 14'te sentetik akışla Chrome MP4 verisi yalnız durdurunca geldi); Safari'de değerlendiricinin WebM oynatması (plan 3); VoiceOver (aşama bitti satırı); radyo gruplarında gerçek klavye okları; gerçek ağ kopması; ALLOW_LATE ve ALLOW_GRACE canlı; R2 hiç denenmedi (depolama hâlâ yerel disk, parça birleştirme yalnız birim testi ve yerel prova).
21. Plan 3'e bağlayıcı devirler (plan 2 defterinden): veri hakları taleplerini işleyecek yer, KVKK cevap süresi görünür (`deletion_requests`, iki çözüm); anket cevabı silinince ya da saklama süresiyle düşünce farktan puan ve yorum çıkarılamaması; anket yorumuna yazılan adın kör moddaki Değerlendiricilere görünmesi (karar plan 3); aday başına "Geri dönüş: <tarih>" ve Bugün'de gecikme; değerlendiriciler için WebM'in yeniden paketlenmesi ya da H.264/AAC MP4'e çevrilmesi (Safari oynatma ve Scribe WebM kontrolü plan 3 kabul maddesi); yayında iletişim e-postası zorunlu; tekrar sınavda `feedback_by`'ın yeniden dondurulması (teyit); huniye aşama içi süre; tahmine adaya özel ek süre; Adaylar sekmesinin yeniden tasarımı (V8). Son incelemeden (2026-10-05) eklenen bağlayıcı devirler: Görev 1'in saklama devri (temizlik, adayın yazdığı metni ve boşta kalan medya id'lerini de temizler); I7 (işe alım kararları medya saklama süresinin başlangıç noktasını besler; plan 2'de işe alım kararı yok).
22. `verify:guard` her çalıştığı veritabanında 1 `audit_logs` (`student.invite`) ve 1 `message_outbox` satırı bırakıyordu (Görev 20'de bulundu). Son düzeltme dalgasında giderildi: betik bu iki satırı da siler ve iki tablonun satır sayısının çalıştırmadan öncekiyle aynı olduğunu kontrol eder. Bu görevde `kademe_platform`'dan `verify:exam`'in 4 adayı ve iki betiğin 5 `audit_logs` ve 5 `message_outbox` satırı çalıştırma zamanına göre silindi; satır sayıları başlangıçla aynı.
23. Bu turda görülen küçük pürüzler (düzeltilmedi, plan 2b ya da son dalga): panelde EN düğmesine öğe referansıyla tıklama dili değiştirmedi (dev sunucusunun sol alttaki "N" rozeti düğmenin üstünde; JS ile tıklama çalıştı; canlı derlemede rozet yok); adayın "English" linkine tıklama 3 sn içinde dili değiştirmedi, `?lang=en` ile açınca değişti; panel EN iken `<html lang>` "tr" kalıyor (kök düzende sabit; aday çerçevesi kendi kabına `lang="en"` koyuyor); yenileme sonrası "Devam et"e ilk tıklama (öğe referansıyla) bir şey yapmadı, ikinci tıklama çalıştı; kayıttan hemen sonra "Sonraki soru" ve "Değerlendirmeyi bitir" 1-2 sn soluk göründü, yanında neden yazmadı; panelde çıkış (Çıkış) kontrolü bulunamadı, Değerlendirici olarak giriş `/login`'den mevcut oturumun üstüne yapıldı. **Plan 2b (2026-10-06):** soluk buton Görev 10'da kapandı ("Bilinen küçük pürüzler"); diğerleri açık.
24. C24: "Ne kaydediliyor" kartı ile saklanan medya türleri örtüşüyor (listede olmayan medya türü 0). Saklanan teknik kayıtlar: linkin ilk açılışında ve onayda IP adresi ve tarayıcı bilgisi (`assessment_links.first_seen_ip`, `first_seen_user_agent`; `consents`), aşama kaydında başlama ve teslim zamanı, `was_late` ve `closed_by` (aday mı saat mi kapattı), yüklemelerin tamamlanıp tamamlanmadığı, bağlantının son görüldüğü an. **Hüküm (2026-10-05, son inceleme):** bunlar teknik kayıttır ve adaya söylenmelidir. Son düzeltme dalgasında söyleniyor: yerleşik onay metni (TR ve EN aynı içerik) ve giriş sayfasının teknik kayıt satırı hepsini sayıyor ("yeniden hak" sözü kaldırıldı, tekrar hakkı yok). Kurumun en yeni metni eski yerleşik metinse sıradaki davette yeni sürüm yazılır; gönderilmiş davetler dondurdukları metni korur.
25. Planlayıcının açık sorularından hükme bağlanmamış olan: HIRING-UX 6.1'deki 60 saniyelik "Nasıl işliyor" videosu yapılmadı, yapılıp yapılmayacağı kullanıcı kararı. Diğer dokuz soru defterde hükme bağlandı (ayrıntı "Kararlar ve sapmalar").
26. **Plan 2b, yerel oturumda kullanıcının Chrome'unda çalıştırılacaklar (Görev 23 bulutta yapılamadı).** (a) Postgres ile, plan Görev 23 Adım 3: dev sunucusu 3100 `kademe_platform` üstünde (önce `pg_stat_activity`'ye bak), `audit_logs`, `message_outbox`, `assessments` sayımı, `DATABASE_URL=postgresql://kademe:kademe@localhost:5434/kademe_platform pnpm verify:exam` ve `pnpm verify:guard`, sayımlar yeniden ve eşit; temiz `kademe_flow_check` üstünde (her komut kendi `DATABASE_URL`'iyle, hüküm C13) `pnpm db:migrate`, `verify:hiring-flow`, `verify:hiring-setup`, `verify:hiring-immutability`, sonra veritabanı silinir; beklenen her satır `ok`, 0 FAIL. (b) Adım 5, sayfa düzeyinde sızıntı taraması (C10): `kademe_ui_check`'te `pnpm dev:hiring-link --sentinels`, giriş (iki adım), `/check`, bir aşama, `/done` ve telefon ekranı (`curl -A "<iPhone UA>"`) için belge ve `curl -H "RSC: 1"`: TEAMSECRET 0, LEAKVISIBLE sürüm metni gösteren ekranda en az 1 (telefon ve `/check`'te pozitif kontrol aynı linkin girişi ve masaüstü UA'sı); panelde `/login`'den değerlendirici olarak `/hiring/openings` ve Genel bakış metni (`get_page_text`): talep sayısı, ekip satırı, kurulum adımı yok, her satır "Aç". (c) Adım 6, axe-core (cdnjs) şu ekranlarda, beklenen serious/critical 0, moderate'ler yazılır: Karşılama, Onay, `/info`, `/check`'in üç alt adımı, ısınma, aşama girişi, yazılı, seçmeli, video (düşünme), dosya, anketli ve anketsiz bitiş, süresi dolmuş kart, kapalı kart, ikinci sekme ekranı; panelde `/dashboard` (sahip ve değerlendirici), `/hiring/openings` (sahip ve değerlendirici, kapalılar açık), `/hiring/openings/new` (her adım), bir Genel bakış (kurulum yolu olan taslak, `#publish`, kurallar kartlı yayındaki alım), Ekip ve kurallar (özet, her akışın bir adımı ve özet adımı), davet Sheet'i (kişi, özet, hazır) ve `/hiring/invite` (alım adımı). (d) HIRING-UX 11'deki plan 2b kabul listesinin 22 maddesi 1440, 1280 ve 1024'te, bir tam aday turu ve bir tam ekip akışı yalnız klavyeyle; her madde görüldü ya da nedeniyle "doğrulanmadı". (e) Defterin görev başına açık kıyaslama (benchmark) maddeleri: Görev 2 (telefon ve tablette istemci çizimi ve kopyalama, Mac UA'lı iPad'in hidrasyon penceresi), Görev 6 (Onay'dan `/info`'ya ve `/check`'ten `/practice`'e odak, iki ayrıntı alanının ekran okuyucu adı), Görev 8 (gerçek izin istemi, site ayarında gerçek engel, dil değişiminden sonra istemsiz yeniden açılma, her alt adımda yeni başlığa odak, kaydedicisiz ekran), Görev 9 (gerçek video ve ses kaydı, halka sayaçlar, ses seviyesi çubukları ve kayıt rozeti, 8 sn şeridi, süre dolunca kayıt, dil linki kayıt bitene kadar tutulurken zorla kapanış), Görev 10 (soluk butonun canlı yeniden üretimi, aşama girişi, footer, yazılı ve seçmeli ekranlar, 1-9 tuşları, odak geçişleri, şeridin yeri), Görev 11 ("Dosya seç"ten seçicinin açılması, sürükle bırak, odak halkası, dil linkinde yükleme metni, isteğe bağlı dosya sorusunu atlama), Görev 12 (`/done` 1440 / 1280 / 1024, ok tuşlarıyla puan, gönder, yenile, anketsiz sayfa), Görev 13 (sorun kartları), Görev 14 (18 px menü ikonları, sınav sayfalarının başlığı önce / sonra, hata sayfası), Görev 15 (`#adım` ile yenilemede odak alınmaması, konum duyurusu, kapalı alımın gri noktası, kalın "Link doldu"), Görev 17 (sınavın Bugün'ü önce / sonra, üç rol), Görev 18 (Adım 8'in 1-7. kontrolleri), Görev 19 (`#start`'ta yenile, ad yaz, "Devam et" "İlan metnin var mı?"ya gider, adımlarda geri / ileri), Görev 20 (Adım 8, reddedilen yayının özeti kapatması, `#publish` çevresinde geri / ileri), Görev 21 (dört akış, Genel bakıştan bağlantılar, akışlar arası sıra, kapat ve geri al ile odak), Görev 22 (Sheet ve sayfa turu, 30 sn / 3 tık, 480 x 700 Sheet, 1280 ve 1024 görüntüleri, her başlıkta odak).
27. **Plan 2b, gerçek cihazla kullanıcıyla (doğrulanmadı):** telefonlar, tabletler, klavyeli tablet, gerçek kamera ve mikrofon, Safari'nin kesilen ses bağlamı (askıda AudioContext; Görev 8: tam yeniden yüklemeden sonra kendiliğinden açılan cihazlar jest olmadan AudioContext kurar, askıda kalırsa 1 sn sonra "Evet, devam et" serbest kalır), TikTok ve Snapchat uygulama içi tarayıcıları, dokunmatik dizüstünün engellenmediği. Masaüstü sitesi modunda fareli Android tablet kapıdan geçer (Görev 1 devri, tasarım sınırı).
28. **Plan 2b'den açık kalanlar (karar ya da sonraki plan):** sınavın çekirdek `LinkProblem`'i yeni link talebi başarısız olunca da "Talebin iletildi" der (`src/components/candidate/LinkProblem.tsx:49-57`); işe alımın kendi dürüst kartı var (plan 2b kararı 8), canlı sınavı değiştirmek ayrı bir kullanıcı kararı. Menü sayaçları (P1, "Bugün 6") plan 3'ü bekler (plan kararı 6). Veri hakları talepleri Bugün'de, kontrol görünümünde ve Genel bakışta düz bir notla sayılır; işlendikleri yer ve Bugün'deki en üst sıraları plan 3 ile gelir (hüküm C6, kullanıcı 2026-10-05: "yok plan 3 te gelsin"; sıra `RANK`'te saklı). Plan 2'nin Görev 13 artığı "retry-replaced pending draft" plan 2b kararı 15'teki okumayla düzeltildi (taslak en yeni gönderilmiş metni ve ondan önceki ikisini tutar; Görev 10, hüküm C11). M6 (değerlendirme çalışma alanı), M9 (kütüphane), M10 (ayarlar, kullanıcı daveti, giriş) ve E1 sonraki plana kaldı (HIRING-VISUAL-FLOW 6.1).
29. **Kullanıcıya açık sorular (HIRING-VISUAL-FLOW 7 ve tasarım farkı belgesinin 3. bölümü; her biri önerilen cevapla uygulandı, cevap yereldir):** (1) kontrol görünümü Alımlar sayfasının yerini mi alsın, ayrı bir sayfa mı olsun (H1: Alımlar sayfası); (2) akışlar tam ekran mı, yan menü görünsün mü (W2, D12: yan menü görünür); (3) Ekip ve kurallar dört kısa akış mı, tek uzun akış mı (4.10, D10: dört kısa akış); (4) davetin adım sayısı (D11: kişi, sonra özet; dil ve son gün özetten açılır); (5) sınavın formları (öğrenci ekle, sınav oluştur) da akışa dönsün mü (D15: hayır, K12 canlı sınava uzanmaz); (6) değerlendiriciler ne görsün (H9: yalnız sayı).
30. **Plan 2b son düzeltme dalgası (2026-10-06, bulut; `3f14984`..`fbb3c5d`).** Tüm planın iki incelemesinden (aday ve yönetici tarafı) sonra: kullanıcı kararı U1 ("Düzelt"): bir aşamanın soruları süre başlamadan tarayıcıya gitmez (başlamamış aşama yalnız soru kimliği ve türüyle gider; sayfa ve her API cevabı); kullanıcı kararı U2 ("Kapatılabilsin"): alımı yöneten kişi kapalı alımdaki açık talebi "Tamam" ile kapatabilir (değerlendirici ve başka kurum yine reddedilir). Ayrıca: kayıt kilidi düşünme süresinde değil, kayıt başlarken, kayıtta ve kaydederken; `/check`, aşama girişi ve sorun kartlarında gelişte başlığa odak; yükleme sürerken yenileme en çok 30 sn bekler; girişe aşama adı gitmez, 16 ölü `hiringLanding` anahtarı silindi; ekip adımı yalnız aktif üyeleri sayar; "Yayınla"dan sonra odak; değerlendiricisi olmayan ya da son günü geçmiş alımda "Aday davet et" nedenini söyleyerek bekler; kapalı alımda davet düğmesi yok; Bugün ve kontrol görünümü taslak satırını aynı sayar; Genel bakış okumaları sırayla; tek `HashAwareLink`; aynı sayfadaki sekme hash adımından görünümü geri getirir. `scripts/verify-hiring-flow.ts` yeni duruma göre güncellendi (giriş: `"stageCount":`, aşama girişinde soru metni yok): **yerelde Postgres ile yeniden çalıştırılmalı (doğrulanmadı).** Testler 2783, 2782 geçti, 1 ortam hatası (ICU). Açık küçükler: "Sayfayı yenile"ye bekleme sırasında ikinci basış ikinci yenileme başlatır; kontrol görünümü "son gün geçti"yi bekleyen sayar, Bugün göstermez; hash adımında sekme basışı sorguyu (`?skip=`) korur; `inviteBlock` "yayında değil" kontrolünü atlar (ulaşılamaz).
31. **Gelişmiş (2026-10-07), turda denenmeyenler:** dinleme sorularının onayı: ilk denemede ses üretimi ortam yüzünden düştü (`next start` üretim kipi, `.env`'de yarım R2 ayarı: "refusing to start in production without object storage"), sorular doğru olarak bekleyen kaldı ve ekran bunu söyledi; yerel depoyla yeniden denenmedi. Kapsam açığı ve "Eksik soruları üret" (banka bu sınavları karşıladı), ikinci soru turu ve "Şunu bilmem gerekiyor" durumu, AI kapalıyken mesaj, hız sınırı, değerlendirici görünümü, mobil genişlik, klavye turu. Kartların yeniden kurulması (`4705582`) ve "Toplam %100" metni (`488f3fe`) birim testli ama tarayıcıda yeni build ile görülmedi. Otomasyonda sayfa açıldıktan hemen sonra yazılan metin kutuda kalmadı (sayfa yerleştikten sonra kaldı); gerçek kullanıcıda olup olmadığı bilinmiyor. Gelişmiş canlıya çıkmadı: 0015 ve 0016 göçleri ayrı onay ister (spec 9).

## Canlıya çıkış (yapılmadı, ayrı onay)

Eski kod ile yeni kod 0001-0003 göçleri boyunca birbiriyle uyumsuz: eski kod yeni şemada, yeni kod eski şemada çalışmaz. Bu yüzden göç sırasında uygulama durdurulur.

Canlıdaki kod `3f2b8a8` (inceleme notuna göre; VM'de `git rev-parse HEAD` ile adım 4'te teyit edilir). O commit'te ne `pnpm verify:migration` ne `pnpm db:migrate` vardır (`git show 3f2b8a8:package.json` ile bakıldı: yalnızca `db:push`, `db:setup`, `db:sql`). Bu yüzden sayım ve göç komutları ancak yeni kod çekilip kurulduktan SONRA çalışır. **2026-10-05 güncellemesi:** sınav sıcak düzeltmesinden sonra canlıdaki kod `739f218` (plan 2 defterine göre); adım 4'te beklenen commit artık budur, geri dönüş de ona yapılır. `739f218`'in `package.json`'unda da `db:migrate` ve `verify:migration` yok (`git show 739f218:package.json` ile bakıldı: `db:push`, `db:sql`, `db:setup`, `db:setup:local`, `db:seed`, `db:reset`).

**Bu bölümdeki VM ve Neon adımlarının hiçbiri VM'de ya da Neon'da çalıştırılmadı.** Yerelde (5434, PostgreSQL 17.11) prova edilenler "Doğrulananlar" tablosundadır; VM'deki araç sürümleri, Neon'un pooler davranışı ve Neon'da şema düşürme yetkisi doğrulanmadı.

### Pencereden önce (yerelde, ayrı onayla)

- [ ] Sürüm `main`'e birleşmiş ve itilmiş olmalı; VM `origin main`'den çeker.
- [ ] Canlı yedeğin yerel kopyasında (5434, geçici veritabanı) tam prova: aşağıdaki 8-11. adımlar ve "Geri dönüş B", yerelde 2026-10-04'te yapılanın aynısı ("Doğrulananlar" tablosu).
- [ ] Aynı geri yüklenmiş canlı kopyada, göçten sonra saklama kuru çalıştırması: `DATABASE_URL=<canlı kopya> pnpm exec tsx scripts/verify-retention.ts` (salt okur, sonunda hiçbir şeyin değişmediğini kendisi kontrol eder; `pnpm verify:retention` diye bir komut yok). Sebep: saklamanın `media_assets.attempt_id` birleşimi, sonucu kesinleşmiş (`FINAL`) bir denemeye ait medya üstünde hiç çalışmadı. Yerel provada (2026-10-04) 1 medya satırı vardı ve hiçbiri kesinleşmiş bir sonuca bağlı değildi; betik bunu "none on the media clock. Expected, not a join failure" diye raporladı, yani birleşim gerçek veride hâlâ denenmedi. Canlı kopyada bu satır sıfırdan büyük çıkmalı ve betik "dry run was dry" demeli.
- [ ] Temel şemanın parmak izini yerelde üret (adım 8 bunu kullanır). Boş bir geçici veritabanına YALNIZCA temel göç ve `drizzle/sql` dosyaları psql ile uygulanır (`db:migrate` kullanılmaz, o 0001-0003'ü de uygular):
  ```bash
  psql "postgresql://kademe:kademe@localhost:5434/postgres" -c "create database kademe_baseline owner kademe"
  B=postgresql://kademe:kademe@localhost:5434/kademe_baseline
  psql "$B" -q -v ON_ERROR_STOP=1 -f drizzle/migrations/0000_baseline.sql
  for f in drizzle/sql/*.sql; do psql "$B" -q -v ON_ERROR_STOP=1 -f "$f"; done
  DATABASE_URL="$B" pnpm -s db:fingerprint > /tmp/baseline.fp
  psql "postgresql://kademe:kademe@localhost:5434/postgres" -c "drop database kademe_baseline"
  gcloud compute scp /tmp/baseline.fp kademe-app:/tmp/baseline.fp --zone europe-west3-a
  ```
  Yerelde 2026-10-04'te bu yolla üretilen parmak izi, push ile kurulmuş `kademe` kopyasınınkiyle satır satır aynı çıktı (536 satır, `diff` boş).

### Pencere

Komutlar VM'de root kabuğunda (`sudo -i`), `/srv/kademe` içinde çalışır. `DATABASE_URL` ortam dosyasından gelir (`/etc/kademe/kademe.env`, yalnızca root okur). Depo komutları, deploy tarifindeki gibi `kademe` kullanıcısıyla çalışır; `asK` bunun kısaltmasıdır:

```bash
cd /srv/kademe
set -a; . /etc/kademe/kademe.env; set +a
asK() { sudo -u kademe -E env HOME=/home/kademe "$@"; }
```

1. **Doğrudan (pooler olmayan) Neon adresi.** 2-11. adımlar ve geri dönüş bu adresi kullanır. Neon'un `-pooler` adresi (PgBouncer) `lock_timeout` gibi bir başlangıç parametresini reddedebilir ve `pg_dump` için güvenilir değildir. Uygulamanın kendisi ortam dosyasındaki adresle çalışmaya devam eder; dosya değiştirilmez. Canlı adresin pooler olup olmadığı bilinmiyor (doğrulanmadı):
   ```bash
   DIRECT_URL=$(printf '%s' "$DATABASE_URL" | sed 's/-pooler\././')
   printf '%s\n' "$DIRECT_URL" | sed -E 's#^[^@]*@([^/?]*).*#\1#'   # yalnızca host'u yazar; içinde -pooler OLMAMALI
   psql "$DIRECT_URL" -Atc 'select 1'
   ```
2. **İstemci ve sunucu sürümü.** `pg_dump` ve `pg_restore`'un ana sürümü sunucununkinden küçük olamaz; küçükse `pg_dump` yedek almadan durur (yerelde görüldü: `pg_dump` 16.15, sunucu 17.11, "sunucu sürümü uyuşmazlığı nedeniyle iptal ediliyor"). İkisini karşılaştır, uymuyorsa sunucunun ana sürümündeki istemciyi kur ve bu adımı tekrarla. VM'de hangi sürümün kurulu olduğu, hatta `psql`'in kurulu olup olmadığı doğrulanmadı:
   ```bash
   pg_dump --version; pg_restore --version
   psql "$DIRECT_URL" -Atc 'show server_version'
   ```
3. **Devam eden sınav var mı?** Durdurmadan hemen önce, başlamış ama teslim edilmemiş ve son 10 dakikada kalp atışı gelmiş bölümleri say. Satır dönerse durdurma: bölümlerin `deadline_at`'i geçene kadar bekle ya da pencereyi sınavsız bir saate al ve bu adımı tekrarla:
   ```bash
   psql "$DIRECT_URL" -c "select id, attempt_id, started_at, deadline_at, last_heartbeat_at from section_runs where started_at is not null and submitted_at is null and last_heartbeat_at > now() - interval '10 minutes' order by deadline_at"
   ```
4. **Geri dönülecek commit'i not et** (beklenen `3f2b8a8`, farklıysa geri dönüşte o kullanılır):
   ```bash
   OLD=$(sudo -u kademe git -C /srv/kademe rev-parse HEAD); echo "$OLD"
   ```
5. **Servisi ve zamanlayıcıları durdur**, o an çalışan zamanlayıcı işi varsa onu da bitir:
   ```bash
   systemctl stop kademe.service
   systemctl stop 'kademe-*.timer'
   systemctl stop 'kademe-*.service'
   systemctl list-units 'kademe*' --state=active   # boş olmalı
   ```
6. **Yedek.** `pg_dump` bütün tabloları okuyabilen bir veritabanı kullanıcısıyla, doğrudan adresle çalışır. Yedek depo klasörünün dışına yazılır; okunabildiği `pg_restore -l` ile kontrol edilir:
   ```bash
   mkdir -p /root/kademe-backups
   DUMP=/root/kademe-backups/kademe-$(date +%Y%m%d-%H%M).dump
   pg_dump -Fc "$DIRECT_URL" -f "$DUMP" && ls -l "$DUMP"
   pg_restore -l "$DUMP" | grep -c 'TABLE DATA'   # 0'dan büyük olmalı
   ```
7. **Yeni kodu çek ve kur** (deploy tarifinin 1-2. adımı; build henüz yok):
   ```bash
   sudo -u kademe git -C /srv/kademe pull --ff-only origin main
   asK pnpm install --frozen-lockfile
   ```
8. **Göç öncesi sayımları yakala** (veritabanı hâlâ eski şemada, betik yeni koddan gelir):
   ```bash
   asK DATABASE_URL="$DIRECT_URL" pnpm verify:migration capture /tmp/kademe-prod-before.json
   ```
9. **Parmak izi.** Canlının şeması temel şemayla aynı olmalı; `/tmp/baseline.fp` pencereden önce yerelde üretilip VM'e kopyalandı. Fark varsa göç yapılmaz, "Geri dönüş A" uygulanır. Neon'un sunucu sürümü yerel PG17'den farklıysa yalnızca yazım farkı çıkabilir (ör. bir `default` ifadesinin ya da bir kısıtın yazılışı); böyle bir satırın gerçekten aynı şema olup olmadığına bir insan karar verir, betik karar vermez:
   ```bash
   asK DATABASE_URL="$DIRECT_URL" pnpm -s db:fingerprint > /tmp/prod.fp
   diff /tmp/baseline.fp /tmp/prod.fp && echo SAME
   ```
10. **Göç.** Kilit bekleme sınırı bağlantı adresine parametre olarak eklenir; `PGOPTIONS` kullanılmaz, çünkü `db:migrate` postgres.js ile bağlanır ve postgres.js `PGOPTIONS`'ı okumaz (yerelde `show lock_timeout` 0 verdi, adres parametresiyle 10s). Adreste zaten `?` varsa `&` ile eklenir. Bekleyen bütün göçler tek işlemde (transaction) çalışır; benimseme satırı ondan önce ayrı yazılır, bu yüzden göç yarıda kalırsa yeniden çalıştırma bayraksız (`pnpm db:migrate`) kaldığı yerden devam eder:
    ```bash
    case "$DIRECT_URL" in *\?*) SEP='&' ;; *) SEP='?' ;; esac
    asK DATABASE_URL="${DIRECT_URL}${SEP}lock_timeout=10s" pnpm db:migrate --adopt-baseline
    ```
11. **Taşınan veriyi doğrula** (bütün satırlar `ok`). 0001-0003 tek `db:migrate` içinde çalıştığı için `dualWriteDrift` satırı "skipped" çıkar; bu beklenir. Bir satır `ok` değilse "Geri dönüş B":
    ```bash
    asK DATABASE_URL="$DIRECT_URL" pnpm verify:migration check /tmp/kademe-prod-before.json
    ```
12. **Build** (deploy tarifinin 3. adımı; build ortam dosyasını ve yazılabilir bir HOME ister). Başarısızsa "Geri dönüş B":
    ```bash
    asK NODE_ENV=production NODE_OPTIONS=--max-old-space-size=2048 pnpm build
    ```
13. **Başlat ve dene:**
    ```bash
    systemctl start kademe.service
    systemctl start 'kademe-*.timer'
    curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:3000/login
    journalctl -u kademe -n 50 --no-pager
    ```

### Geri dönüş

**A. Göçten önce durulduysa** (1-9. adımlarda bir sorun, ör. sürüm uyuşmazlığı, devam eden sınav, parmak izi farkı): veritabanına dokunulmadı. Eski kodu geri al, kur, build et, başlat:

```bash
sudo -u kademe git -C /srv/kademe checkout --detach "$OLD"
asK pnpm install --frozen-lockfile
asK NODE_ENV=production NODE_OPTIONS=--max-old-space-size=2048 pnpm build
systemctl start kademe.service; systemctl start 'kademe-*.timer'
```

**B. Göç işlendikten sonra** (`verify:migration check` başarısız, build başarısız ya da yeni kod canlıda yanlış davranıyor): 6. adımın yedeği aynı veritabanına geri yüklenir. Yeni kod bu arada çalıştıysa yedekten sonra yazılan her şey (yeni cevaplar, kayıtlar) kaybolur; bu yüzden karar hızlı verilir.

Yalnız `pg_restore --clean --if-exists` YETMEZ. Yerelde denendi (2026-10-04): göçün eklediği tablolar (`exam_assessments` vb.) eski tablolara yabancı anahtarla bağlı olduğu için eski tablolar düşürülemedi, `pg_restore` 23 hatayla çıktı, şema yarı göçmüş kaldı (`assessments.blueprint_id` yok, `exam_assessments` duruyor) ve `drizzle.__drizzle_migrations` 4 satırıyla yerinde kaldı. Bu günlük kalırsa sonraki `db:migrate` göçleri uygulanmış sanar. Bu yüzden önce şemalar düşürülür, sonra yedek yüklenir:

```bash
systemctl stop kademe.service; systemctl stop 'kademe-*.timer'; systemctl stop 'kademe-*.service'
psql "$DIRECT_URL" -v ON_ERROR_STOP=1 \
  -c 'drop schema if exists drizzle cascade' \
  -c 'drop schema if exists pgboss cascade' \
  -c 'drop schema if exists public cascade' \
  -c 'create schema public'
pg_restore --clean --if-exists --no-owner --exit-on-error -d "$DIRECT_URL" "$DUMP"; echo "exit $?"   # 0 olmalı
# Yeni kod hâlâ yerindeyken: sayımlar göç öncesiyle aynı olmalı, göç günlüğü ve yeni tablo olmamalı
asK DATABASE_URL="$DIRECT_URL" pnpm verify:migration capture /tmp/kademe-prod-after-rollback.json
diff /tmp/kademe-prod-before.json /tmp/kademe-prod-after-rollback.json && echo SAME
psql "$DIRECT_URL" -Atc "select to_regclass('drizzle.__drizzle_migrations') is null, to_regclass('public.exam_assessments') is null"   # t|t
```

Sonra A'daki gibi `$OLD`'a dön, kur, build et, başlat. Notlar:

- `drop schema` listesi yerel yedeğin şemalarına göre yazıldı (`public`, `pgboss`; `drizzle` göçle gelir). Canlıda başka bir şema varsa (`pg_restore -l "$DUMP" | grep SCHEMA`) o da listeye eklenir. Canlıdaki şemalar ve Neon'da `public` şemasını düşürüp yeniden yaratma yetkisi doğrulanmadı.
- Canlı göçten önce zaten bir `drizzle` şeması varsa (beklenmez; push ile kuruldu) yedekte de vardır ve geri yükleme onu geri getirir; o zaman son kontroldeki ilk değer `f` olur ve bu normaldir.
- VM `$OLD`'da "detached" kalır. Bir sonraki deploy'dan önce `sudo -u kademe git -C /srv/kademe checkout main`.

## Değişmezler

- Anahtar, rubrik, zorluk, dinleme metni ve soru id'leri öğrenciye asla gitmez:
  sorular yalnızca `toCandidateItem` ile, her gövde `candidateJson` ile çıkar.
- Süre sunucudadır; bölüm süresi başlarken bir kez yazılır.
- Sıradaki soruyu sunucu seçer, satır kilidi altında; yenileme aynı soruyu verir.
- AI asla nihai seviye yazmaz; öğretmen onaylar ya da gerekçeyle değiştirir.
- Davet anında sınav ayarı kopyalanır; sonradan değişen sınav öğrencinin sınavını değiştirmez.
- Davet başına tek deneme; tekrar sınav = yeni davet.
- Gözetim işaretleri kimseyi otomatik başarısız saymaz; sonlandırma yalnızca okul açarsa.

## Son düzeltme dalgası (2026-10-04, son inceleme sonrası)

- Puan kartı anlık görüntüsü: etiketler kütüphanedeki sırayla (`order_index`, sonra id), `schemaVersion: 1`, her yetkinliğin açıklaması. Henüz yayında satır yoktu, değişiklik ekleyici.
- Kütüphanenin "Nerede kullanılıyor" bloğu bakanı alıyor: alımlar `openingAccess` ile süzülür; görme hakkı olmayan alım sayılır, adı ve linki gösterilmez.
- `candidateSafe` işe alımın ekip alanlarını (iç soru, beklenen davranışlar, kırmızı bayraklar, yönetici notu, örnek cevaplar, iç amaç, yetkinlik id'leri, puan kartı, ağırlıklar, çapalar) da siler.
- Taslağa her yazma `hiring_versions.updated_at`'i aynı işlemin son adımında ilerletir; "Önizleme" hazırlık satırı yalnız `previewed_at >= updated_at` iken tamam.
- AI taslağı: kabul edilmiş aşamanın "Geri al"ı kurucununkiyle aynı imzalı geri alma bileti döndürür ve şerit gösterir; `NOT_FOUND`'da kabul işareti kalkar; 40 sn sonra dürüst bekleme metni.
- Tek `PendingButton` (`components/ui`) beş kopyanın yerine; tek URL bildirimi yardımcısı (`lib/url-notice`, `components/ui/url-notice`).
- Tarihler ve ağırlık seti etiketi kurum saat diliminde; `openingAccess` ve `canDecide` `opening:write` yetkisinden türer; arşivli pozisyona ilan yazılmaz; "plan to have" yalnız aile ifadelerinde; bitiş ekranı iki kez okunmaz; EN "Your role cannot open a hiring opening."
- `verify:hiring-setup` v1 çapa kontrolü artık `saveCompetency` ile kütüphaneyi değiştirip v2'nin yeni, v1'in eski metni taşıdığını doğruluyor; `tenancy.test.ts` ortak `test-fake-db.ts`'i kullanıyor.

## Plan 2 son düzeltme dalgası (2026-10-05, son inceleme sonrası)

- Canlıdaki sınav düzeltmesi dala alındı: `origin/main` 739f218 (0e12393 sınav maddelerini bölümün kendi işlem bağlantısında sunar, 739f218 parça adresi sorgusunu parçayla birlikte yeniden dener) `platform/solutions`'a normal birleştirmeyle alındı. `exam-flow.ts` dalın sürümü (b49f643 aynı düzeltme), `recorder.ts` dalın `RetryPolicy`'si ve `EXAM_RETRY.retryTargets: true`, main'in testleri dalın testlerinin yanında.
- C24 hükmü (yukarıda madde 24) uygulandı; Görev 1 saklama devri ve I7 plan 3'e bağlayıcı devir (madde 21).
- Ayrıntı ve kapı sayıları: `.superpowers/sdd/2026-10-05-hiring-candidate-flow/final-fix-report.md`.

## Kararlar ve sapmalar

- **TTS: Gemini** (`gemini-3.8-flash-tts`, yedekler: flash-lite-tts, 3.1 preview, 2.5).
  ElevenLabs hesabı ücretsiz katmanda (10.000 karakter/ay), banka ~18.000 istiyor.
  Ücretsiz Gemini TTS kotası da küçük: ilk seed'de 9 kayıttan sonra 429; yedek modelle
  tamamlandı. Sesler içerik adresli önbellekte (`.storage/bank/audio`), yeniden seed ücretsiz.
- **Eski `src/lib/candidate-flow.ts` silindi** (git'te duruyor). Okunması otomatik izin
  sınıflandırıcısı tarafından engellendi; yerine `src/lib/exam-flow.ts` sıfırdan yazıldı.
- Ekran kaydı sürekli değil; kare tabanlı. İhlal klipleri, YAMNet ses teyidi yazılmadı.
- Kanıt karelerinin saklama işine (`purge-retention`) bağlanması yapılmadı.
- Reşit olmayanlar için veli onayı yok.
- E-posta gönderimi yok (davet linki panelde bir kez gösterilir, `message_outbox`'a yazılır).
- **Göç stratejisi:** expand (0001) / rol adı (0002) / contract (0003). Arada kod iki yere birden yazdı, sonra okuyucular taşındı; 0003'ten sonra `tsc` eski kolona okuyan kod kalmadığını kanıtladı.
- `proctorPolicy` sınavda kapalı (OFF) politikayı da döndürür; `null` yalnızca gözetimi olmayan çözüm içindir. Davranışı bire bir korumak için.
- `close-expired` kurtarma işi bölüm saatini `media_assets.section_run_id` üstünden okumaya devam eder (sınavın kendi bağı).
- Aday sayfaları (`/a/[token]`, `/info`, `/check`, `/done`) bu adımda sınava bağlı kaldı; işe alım için çözüme göre dağıtım alt proje 3'te.
- Canlı kurulum (2026-09-30): `scripts/setup-production.ts --confirm-host=<db host>` ile
  şema değişti (kullanıcılar korundu), dinleme sesleri VM'e kopyalandı (TTS çağrısı
  yapılmadı), `APP_ORIGIN` eklendi, yeni timer'lar `kademe-grade` (1 dk) ve
  `kademe-proctor-review` (2 dk). Depolama hâlâ VM diskinde (R2 kararı açık).

**İşe alım plan 1 (kütüphane ve alımlar, 2026-10-04).** Plan: `docs/superpowers/plans/2026-10-04-hiring-library-openings.md`; tüm hükümler `.superpowers/sdd/2026-10-04-hiring-library-openings/progress.md`'de.

- (1) İşe alım adaylara manifest bayrağıyla görünmez: `candidateFlowLive: false`; plan 2 tek bir değeri çevirir.
- (2) `inviteHref` artık `string | null`; Bugün'ün davet düğmesi davet edebilen ilk çözümü kullanır (`inviteTargets()`), işe alım `null`.
- (3) Kütüphanenin "nerede kullanılıyor" bilgisi sözleşme kancasıyla gelir (`library.usage`); "Bu pozisyon için alım aç" manifestteki `positionAction`'dan.
- (4) Yetkinliklere spec'te olmayan `seed_key` ve `reviewed_at` eklendi ("ekibiniz incelemedi" etiketi); pozisyonlara ekip, beceriler, diller.
- (5) Kurum başına tek skala; "Skala ekle" yapılmadı.
- (6) Taslak ağırlıklar taslak sürümde, yayındaki ağırlıklar `hiring_weight_sets`'te (sonrakiler gerekçeli); profil ağırlığı önem derecesi, en büyük kalan ile 100'e tam sayıya çevrilir. Ağırlık kapalıyken yayında kaydedilen set, uygulanan etkin yüzdeleri tutar.
- (7) Yayın kapısı = spec 2.2 kuralları + aşama adı ve sorusu, soru metni, arşivli yetkinlik; ayrıca seçenek, yetkinlik sayısı ve ağırlık kodları. Hazırlıkta yapı, çapalar, ağırlıklar ayrı satırlar; "Ekibi ata" (aktif karar veren ister) ve "Önizle" öneri niteliğinde, yayını engellemez. Hiç yetkinlik ölçmeyen sürüm yayınlanmaz (`NO_MEASURED_COMPETENCY`); ağırlık açıkken ağırlığı olmayan ölçülen yetkinlik `WEIGHTS_MISSING`.
- (8) Yayındaki sürümü düzenlemek açıktır: kurucu salt okunur, "Düzenlemeye başla" v(n+1) kopyasını açar. AI ekranı da yayında taslak açmaz (`NO_DRAFT`, C5).
- (9) Sıra "Yukarı taşı / Aşağı taşı" ile, sürükle bırak yok; soru başına en fazla 2 yetkinlik veritabanı kuralı; aşama başına en fazla 20 soru (`STAGE_FULL`).
- (10) AI önerileri veritabanında tutulmaz (sekme oturumunda saklanır, yeniden üretmek yeni `ai_runs` satırı); kart yalnızca ilanda bulunan alıntıyla gösterilir; kabul geri alınabilir. Ekip metinleri (1/3/5 örnekleri) arayüz dilinde değil sürümün dilinde üretilir.
- (11) Soru kontrolü = kural + AI. Kural katmanı 6701 s.K. md. 3 ve İş K. md. 5'teki korunan alanları TR/EN, ASCII yazımıyla birlikte arar; askerlik bilerek işaretlenmez (işin gereği olarak sorulabilir).
- (12) Gözetim seviyesi bu planda düzenlenmez (plan 4); `consent_text_id` boş kalır (plan 2).
- (13) Erişim: Sahip ve Yönetici her alımı görür ve düzenler; Değerlendirici yalnızca üye, karar veren ya da yedek olduğu alımı salt okur; diğerlerine 404. Kapalı alım herkes için salt okunur; Sahip ve Yönetici "Yeniden aç" ile açar.
- (14) Alım sekmeleri: Genel bakış, Değerlendirme (Özet, Kurucu, AI taslağı, Puan kartı, Önizleme), Ekip ve kurallar. Her sekme ve link rotasıyla aynı görevde eklendi (C7). Adaylar ve Karşılaştır plan 2-3.
- Kütüphanede silme yok, arşiv var: kabul edilmiş AI yetkinliğinin "Geri al"ı onu arşivler (C1).
- `hiring_versions.published_by` ve donmuş satırlardaki kullanıcı bağları `ON DELETE RESTRICT` (C10); kullanıcı silinmez, devre dışı bırakılır.
- Elle yazılan göçler: 0006 değişmezlik tetikleyicileri; 0007 şema korumaları (kısa FK adı, alım ile sürümün kurum bağı, aralık CHECK'leri, yayında `published_at`/`published_by` zorunlu, varsayılan dil dil kümesinde); 0008 tetikleyicilerde `FOR SHARE` kilitleri ve `hiring_version_frozen` kısıt adı; 0009 `locale_set` bir JSON dizisi. Yayın önce alımı, sonra sürümü `FOR UPDATE` ile kilitler (READ COMMITTED); uygulama bir alt satırın üst sürümünü asla değiştirmez (kopyalar, taşımaz).
- Yayındaki ağırlıklar taslak varken de değiştirilebilir: gerekçe ister, eski sürüme yazılan form `STALE` ile reddedilir, tam sayı olmayan ya da 0-100 dışı değer `NOT_WHOLE`, değişiklik yoksa `NO_CHANGE`.
- Alım adındaki ay uygulamanın varsayılan dilinde (TR) yazılır: kurum başına dil yok. Saat dilimi `ORG_TIMEZONE`'dan (sabit Europe/Istanbul yok); son tarih o günün sonu.
- URL bildirimi parametreyi `router.replace` yerine `window.history.replaceState` ile siler: Next bunu yönlendiriciye bağlar ama sunucuya tekrar sormaz, böylece bildirim bir sonraki gezinmeye kadar görünür kalır (router.replace sayfayı parametresiz yeniden çizip bildirimi hemen silerdi).
- AI çağrı sınırı amaç başına: kullanıcı başına 10 / 10 dk, kurum başına 200 / 24 saat (`RATE_LIMITED`); her model çağrısı bir `ai_runs` satırı, çağrı olmadan satır yok.
- HIRING-UX'ten bilerek yapılmayanlar: 5.5 Breadcrumb ve boş taslakta "Kopyala" başlangıcı, 5.6 hata metninde neden, 5.9 ilan metninin 500 karakterde kısalması, 5.10 "1 ile 3 arası" etiketi, örnek ipuçları ve "Skala ekle", 5.18 çoklu Combobox ve "bitiş anketi" anahtarı (kolonu yok), 5.7 `Progress`. Spec'teki `publishVersion` kodda `publishDraft`. Spec 2.1'de olmayan kolonlar: `hiring_versions.org_id`, `previewed_at`, `weights_enabled`, `draft_weights`, zaman damgaları, `hiring_weight_sets.created_by` ve `reason`.
- Spec çelişkileri sonraki planlara bırakıldı: gözetim seviyesinin yayındaki alımda değişmesi (HIRING-UX 5.18) ile sürümün kilitli olması (plan 4); değerlendirici atama modeli, aday başına sayı ve döngü mü, davette panel kopyası mı (plan 2). Plan yazarının yazdığı 24 çapa cümlesi ekip incelemesi bekliyor (`reviewed_at` boş, üründe görünür).

**İşe alım plan 2 (aday akışı, 2026-10-05).** Plan: `docs/superpowers/plans/2026-10-05-hiring-candidate-flow.md`; hükümler `.superpowers/sdd/2026-10-05-hiring-candidate-flow/progress.md`'de.

- Adaylar sekmesinde görünürlük (C12, plan 2 ara kuralı): alımı yürüten (Sahip, Yönetici) adayları adıyla izler; kör mod yalnızca yürütmeyenlerin (Değerlendirici) gördüğü adı ve e-postayı gizler, ek süre ve talepler onlara hiç okunmaz. Plan 3'ün `visibility.ts`'i bunu değiştirir.
- Alımın son günü geçtikten sonra da "Yeni link üret" ve "7 gün uzat" çalışır, alımın son gününe kısılmaz (Görev 7 hükmü); ekran yeni son günü gösterir ("Son gün ...", `ORG_TIMEZONE`).
- "Yeni link üret" geri alınamaz (C9, yayınla gibi): eski link hemen durur; uyarı düğmenin altında görünür metin. "7 gün uzat" işe alımda alımın kendi eylemi (C8: alıma bağlı, kapalı alımda yok, en yeni link, denetim kaydı); çekirdek `extendLink` yalnızca sınav linkini uzatır. Yeni link ya da uzatma adayın açık "Yeni link talebi"ni kapatır.
- Aday talepleri (uyarlama, yeni link) aynı türden açık bir talep varken ikinci kez yazılmaz; aday aynı "iletildi" cevabını alır. Veri hakları talepleri (`deletion_requests`) sekmede görünür ama orada kapatılmaz.
- Veri hakları talepleri (`deletion_requests`: görme, kopya, silme) uygulamanın hiçbir yerinde henüz işlenmiyor ve kapatılmıyor, iki çözümde de (sınav ve işe alım); plan 3 bunları işleyecek yeri ekler (KVKK cevap süresi görünür olarak).
- Kapalı alımda "Yeni link üret" yalnızca başlamış aday için açık (Görev 7 hükmü; satır nedenini söyler); başlamamış adaya yeni link ve "7 gün uzat" kapalı alımda yok. Yerine geçen eski link o an kapanır, adayın kartı ileri bir tarih göstermez.
- Bitiş anketi Genel bakış'ta 5'erli gruplarla açılır (Görev 19 düzeltme turu 1): yalnızca bir günden eski cevapların en eski tam gruplarının ortalaması, sayısı ve en fazla 3 isimsiz yorumu (tarih ve yorum başına puan yok; yorumlar metne göre dizilip alım ve açılan sayıdan tohumlu karıştırılır, her yenilemede aynı; düzeltme turu 2). Aday yorumuna kendi adını yazabilir; bu yorum kör modda Değerlendiricilere de görünür. Plan 3 karar verir (ör. anket yorumlarını Değerlendiriciden gizlemek).
- Bir anket cevabı silinirse (kişi silme, saklama süresi) açılan grubun sayısı ve ortalaması değişir; önceki görünümle karşılaştıran biri silinen cevabın puanını ya da yorumunu çıkarabilir. Plan 3 bunu veri hakları işiyle çözer (bağlayıcı devir, Görev 19 hüküm (c)). Şimdilik yalnızca bir günden eski cevaplar sayılır ve iki okuma arasında silinen bir cevapta kart bekleme durumuna döner.
- Huni süresi duvar saatidir (baştan sona, molalar dahil) ve adaya söylenen tahminle (aşama süreleri + ek süre payı, C25; adaya özel ek süre hariç) karşılaştırılır; plan 3 aşama içi süreyi ekleyebilir.
- **Plan 2'nin HIRING-UX'ten ayrılan kararları (Görev 21 kaydı):**
  - Değerlendirici ataması: davet anında alım ekibinin bütün aktif üyeleri atanır (spec 2.1); HIRING-UX'teki döngü (M kişiden N'i) yapılmadı, plan 3'ün kuyruğuyla gelir. Adaya söylenen sayı `min(alımın en az değerlendirme sayısı, atanan)`.
  - Çoklu seçim yalnız tam küme doğruysa 1, değilse 0 puan alır (kısmi puan yok; `auto_score` gerçek sayı, plan 3 yeniden puanlayabilir).
  - Aday talepleri (uyarlama, yeni link) planın yazdığı gibi `deletion_requests`'te değil, ayrı çekirdek tablo `candidate_requests`'te (hüküm C7); veri hakları talepleri `deletion_requests`'te kalır.
  - Onay metni davet başına dondurulur (`hiring_assessments.consent_text_id`); `hiring_versions.consent_text_id` boş kalır. Plan 4: gözetim seviyesi başına bir `consent_texts` sürümü, yine davete dondurulur.
  - Kapanan alım yalnız başlamamış adayları durdurur; başlamış aday bitirebilir (HIRING-UX söylemiyor; hükümle).
  - HIRING-UX 6.1'deki 60 saniyelik "Nasıl işliyor" videosu yapılmadı.
  - Aşama ek süresi (grace) ayrı bir saat olarak gösterilmez, sunucunun yazdığı son ana eklenir; giriş sayfası ve aşama girişindeki dakikalar onu içerir (C25).
  - `candidateFlowLive` Görev 10'da açıldı (aday ekranlarından önce); Görev 17'ye kadar hiçbir kullanıcı işe alım daveti açamadığı için ulaşılamazdı.
  - "7 gün uzat" işe alımda alımın kendi eylemidir (C8); çekirdek `extendLink` yalnız sınav linkini uzatır.
- **HIRING-UX metin farkları (C22, görev raporlarından):** 6.7 "Cevabı gönder ve devam et" düğmesi soru geçişlerinde "Sonraki soru" oldu (yazılı alternatif ekranında "Cevabı gönder ve devam et" kaldı); 7.2 kapanış cümlesi "İşaretlenen anlara bir insan bakar" yerine hükümdeki söz: "Hiçbir kayıt seni otomatik olarak elemez; kararı cevaplarına bakan insanlar verir." (plan 2'de hiçbir şey işaretlenmez); 5.11 "Linkini yeniden göster?" yerine "Yine de davet et" (token yeniden gösterilemez); 5.4 "Ortalama" yerine ortanca süre ("baştan sona, molalar dahil"); huni adımları süzülmüş link değil; 6.1 madde 4 "ekipten en az N kişi" (N = en az değerlendirme ile atanan ekibin küçüğü; 1 kişide "ekipten bir kişi"); AI cümlesi "video ve ses cevaplarını" yazıya döker der, kayıt yoksa yazıya dökme cümlesi yok; 6.1 madde 6 "Telefon ya da bilgisayar" her zaman yazıyor (plan 2'de gözetim seviyesi yok; plan 2b masaüstü kararıyla değişecek); 6.14 kapalı kart ve iletişim satırı adresi link olarak verir; "Ayrıntılar" ElevenLabs satırını tekrarlamaz (onay metni taşır).
- **Spec farkları (C29):** spec 2.4'teki `hiring_assessments.candidate_status_visible_at` ve `candidate_status_note` plan 3'e (sonraki göç) kaldı; spec 7'deki `stage/heartbeat` ayrı uç değil, çekirdek `/heartbeat` `candidate.heartbeat` ile sunar; spec 8'deki `verify:hiring` adı `verify:hiring-flow`.
- **Kullanıcı kararları (2026-10-05):** işe alımın aday akışı yalnız masaüstü (güvenlik için: gözetim, tam ekran, sekme odağı); telefon ve tablet dürüst bir "bilgisayarda aç" ekranı alır; HIRING-UX 6.15'in telefon maddeleri işe alım için geçersiz, dil sınavı değişmez. Görsel yeniden tasarım plan 3'ten önce "plan 2b" olarak yapılır (`docs/design/HIRING-VISUAL-FLOW.md`; çizimler sınırlı, karşılama ve onay ayrı, düşünme ve cevap için halka sayaç); Adaylar sekmesinin yeniden tasarımı (V8) plan 3'te. Paylaşılan yerel `kademe` veritabanının göçü ve canlıya çıkış ancak en sonda, ayrı onayla.
- **Canlı sıcak düzeltme (2026-10-05, kullanıcı onayıyla, plan 2 defterine göre; bu görevde VM'de yeniden kontrol edilmedi):** `main` `af6fec1..739f218` itildi ve kademe-app'e kuruldu (göç yok): `0e12393` sınavın `ensureCurrentItem`'ında havuz kilitlenmesi (satır kilidi tutan işlem içinde soru anlık görüntüsü ve havuz okuması genel `db` yerine işlemin bağlantısıyla), `739f218` `part-urls` adres sorgusu parçanın kendi üç denemesi içinde. Dal bu iki düzeltmenin kendi kopyalarını taşır: `b49f643` (`exam-flow.ts`, `@/db/executor` ile) ve `573a67f` içindeki `ChunkedUploader` `retryTargets` seçeneği. Dikkat: dalda bu seçenek yalnız işe alımın `PATIENT_RETRY` politikasında açık; sınavın `EXAM_RETRY` politikasında `retryTargets: false` (`src/lib/client/recorder.ts:105`), yani dalda sınavın adres sorgusu hâlâ denemelerin dışında ve `main`'deki `739f218` davranışı dalda sınav için yok. Dal `main`'e birleşirken ikisi elle uzlaştırılmalı ve sınavda `main`'in davranışı korunmalı. Sınavın Chrome MP4 parça aralığı (E2) değiştirilmedi; gerçek kamerayla en sonda denenecek.

**İşe alım plan 2b (görsel akış ve rehberli panel, 2026-10-05 / 2026-10-06).** Plan: `docs/superpowers/plans/2026-10-06-hiring-visual-flow.md`; tasarım `docs/design/HIRING-VISUAL-FLOW.md` sürüm 4 (K1-K8 orada); hükümler ve ertelenen küçükler `docs/superpowers/ledgers/2026-10-06-hiring-visual-flow/progress.md` ve `preflight.md`'de.

- **Kullanıcı kararları:** K9 (2026-10-05): ortak panel ekranları (Bugün, menü, panelin hata sayfası, Ayarlar, Kütüphane) "sen" der; yalnız sınava ait yönetici ekranları bir plan dokunana kadar "siz" kalır. K10 (2026-10-05): Bugün'ün "Sıradaki iş" sırası veri hakkı talebi > uyarlama talebi > karar bekleyen > en eski sınav incelemesi; hüküm C6 ve kullanıcının 2026-10-05 cevabıyla ("yok plan 3 te gelsin") plan 2b'de yalnız uyarlama talebi "Sıradaki iş" olur, veri hakkı talepleri düz bir notla sayılır, ara "Tamam" düğmesi yok. K11 (2026-10-05): "Linki e-postama gönder" gerçek e-posta gönderimine kadar yok (yalnız "Linki kopyala"); klavyeli tabletler tablet gibi engellenir. K12 (2026-10-06, kelimesi kelimesine): "yönetici paneli adım adım olsa daha iyi, çok fazla alan var, kullanması çok karışık, wizard guide şeklinde no brainer bir yönetici paneli, her şeye hakim olabileceğim"; okuma: sihirbaz öncelikli panel (adım başına bir karar) ve her şeyin tek bakışta görüldüğü kontrol görünümü (tasarım sürüm 4). Ayrıca 2026-10-06: ElevenLabs eskisi gibi kullanılır; onaydaki ElevenLabs satırı (olası yurt dışı aktarım, KVKK) ve saklama süreleri ikinci katmanda ("Ayrıntılar") kalır.
- **Tasarım sürüm 4 hükümleri (K12 için, kullanıcı adına alındı):**
  - H1: kontrol görünümü `/hiring/openings`'tir (menüde yine "Alımlar"); yeni rota yok, tek alımın kontrol görünümü Genel bakışı.
  - H2: sihirbaz çok alanlı işler içindir; tek değerli iş tek adım; kurucu ve puan kartı matrisi editör kalır, kurulum yolu rehberlik eder.
  - H3: kayıtlı bir şeyi değiştiren her akışta ve dört ya da daha fazla adımlı oluşturmada ayrı özet adımı; kısa oluşturmada son adım özet satırı taşır.
  - H4: `DirtyBar` yok; çok alanlı düzenleme özet adımında "Kaydet" ile biter.
  - H5: Ekip ve kurallar (M7) plan 2b'ye girdi; M6, M9, M10 sonraki plana kaldı.
  - H6: akıştan çıkış onay sormaz; kaydedilmemiş değer varken bağlantı "Kaydetmeden çık" der.
  - H7: taslak alımın tek dolu butonu "Kuruluma devam et"; "Yayınla" yalnız kurulum yolunun son adımında (yayın özeti) dolu.
  - H8: plan kararı 11 yerine geçti: Açık / Taslak / Kapalı rota sekmeleri yerine tek kontrol listesi (Kurulumda, Yayında, kapalılar açılır alanda), `?tab=` bağlantıları çalışır.
  - H9: değerlendirici kontrol görünümünde yalnız sayı görür (huni, dolan link sayısı); talep, isim, kurulum eylemi yok; satırın tek eylemi "Aç".
  - D10: Ekip ve kurallar dört kısa akış (ekip; aday iletişimi; adil değerlendirme ve anket; ad); her akış tek mevcut eylemle kaydeder, akış dışındaki alanlar yüklendiği gibi gider; başka akışın alanında reddedilen kayıt o akışın adımını açar.
  - D11: davet önce kişi, sonra varsayılanları dolu özet (dil ve son gün "Değiştir" ile kendi adımlarını açar); alım adımı yalnız birden fazla davet edilebilir alım varken sayfada.
  - D12: akış sırasında yan menü görünür kalır (tam ekran değil).
  - D13: adım sayfada hash'te, Sheet'te bellekte; yeni rota yok (rota sayısı 79 kaldı).
  - D14: kontrol görünümünde taslakların kurulum yolları sırayla, 300 ms bütçeyle okunur (`SETUP_BUDGET_MS`); kalanlar sayısız "Kuruluma devam et" der.
  - D15: K12 canlı sınavın formlarına uzanmaz (sınavın formları akışa dönmez; E1 en son, isteğe bağlı).
  - (H ve D'lerin yanlışsa maliyeti tasarımın 0. ve 7. bölümünde ve tasarım farkı belgesinde `.superpowers/sdd/2026-10-06-hiring-visual-flow/design-v4-delta.md`; bu dosya yerel makinededir, bulut kopyasında yok.)
- **Planın kararları:**
  1. Paylaşılan görsel parçalar `src/components/visual/`'de, `src/components/hiring/visual/`'de değil (ESLint çekirdek kuralı; hüküm C12 ile kabul).
  2. Masaüstü kapısı `renderHiringPage`'de, çekirdek `/a/[token]` düzeninde değil; `/done`, `/rights` ve sorun kartları kapılı değil (C12).
  3. Sunucunun cihaz okuması istek dışında masaüstü sayar (`headers()` atarsa; `verify-hiring-flow` yeşil kalır, gerçek masaüstü asla engellenmez).
  4. `StepFooter` dolu butonu tipli `FooterAction`'dan kendisi çizer: kapalı buton yalnız `waitReason`'la, meşgul buton dolu kalır (`aria-disabled` + dönen simge).
  5. Onaydaki "Kopma olursa ekip yeni hak verebilir" satırı çıkarıldı (tekrar hakkı yok); teknik satır saklananları sayar.
  6. Menü sayaçları (P1) plan 3'e ertelendi; ikonlar M1'de (C12).
  7. Bugün'ün iki şeridi: `attention` ("Dikkat isteyenler") ve `task` ("Sıradaki iş" adayları); değerlendiriciye işe alım satırı yok.
  8. İşe alım link sorunları kendi dürüst kartını alır (`HiringLinkProblem`); çekirdek `LinkProblem` değişmedi (madde 28).
  9. Kapalı alımda hiç başlamamış adayın süresi dolmuş ya da henüz açılmamış linki kapalı kartı gösterir (Görev 13'te NOT_YET için de).
  10. `/info` işe alımın kendi ekranı (`InfoStep`); sınavın `InfoForm`'u değişmedi.
  11. ~~Alımlar sayfası rota sekmelerini korur, sekme başına 20'ye kadar kart~~: **H8 ile yerine geçti** (tek sayfada gruplar, `?tab=` korunur); eski Görev 18'in kart ızgarası da **kontrol satırlarıyla yerine geçti (KG1)**.
  12. Alım durum tonları P9'a göre: DRAFT nötr, OPEN etkin, CLOSED `warn` (artık en koyu değil, açık gri).
  13. Yeni alım sihirbazı ilan adımını yalnız yeni pozisyon adında gösterir (C12).
  14. Genel bakışın `⋯` menüsü yalnız bağlantı taşır; menüde yeni kapatma eylemi yok (C12).
  15. Plan 2 Görev 13 artığı "retry-replaced pending draft": taslak en yeni gönderilmiş metni ve ondan önceki ikisini tutar (yorum; hüküm C11 ile kabul).
  16. Tasarım sürüm 4 planın 2. bölümünü (Görev 14-23) yönetir; H8 kararı 11'in yerine geçer.
- **Bölüm 2'nin yerleşim kuralları:** panel parçaları `src/components/manager/`'da, çünkü `src/solutions/boundary.test.ts` işe alımı `src/components/panel/`'den (sınavın paneli) uzak tutar (HIRING-VISUAL-FLOW 5 bu görevde düzeltildi); hedefi hash taşıyan bağlantı (`…/settings#team-members`, `…#publish`) düz `<a>`, `next/link` değil (akışlar adımı `hashchange` ve `popstate` ile okur).
- **Yerine geçen tasarım metinleri:** HIRING-UX 6.15, 8.6, 6 "Ortak kurallar" ve RULES 1, 9 yerine geçti (Görev 2, 3); HIRING-UX 5.3 (Alım aç), 5.11 (davet) ve 5.18'in (Ekip ve kurallar) form düzenleri etkileşim biçimi olarak HIRING-VISUAL-FLOW 4.6, 4.9 ve 4.10 ile yerine geçti (Görev 19, 22, 21); kuralları, alanları ve metinleri geçerli.
- **Bulut oturumu (2026-10-06):** iş Görev 6'nın ortasında Claude Code web'e devredildi. `pnpm build` `.env`'siz kopyada sahte `DATABASE_URL` ile çalışır (hiçbir yere bağlanılmaz; derleme anında bir veritabanı okuması olsaydı sessiz değil yüksek sesle düşerdi). Bulut kabında Postgres ve tarayıcı yok: veritabanı betikleri ve tarayıcı turları yerel oturuma kaldı (madde 26).

## Bağımsız kod incelemesi (2026-09-30 gece)

Bir alt ajan kodu düşmanca inceledi (dosya değiştirmeden): doğrudan anahtar/transkript
sızıntısı bulamadı, 14 kusur buldu. Düzeltilenler:

- Son bölüm kapanırken yarış: sonuç artık bütün bölümlerin kanıtı yazılmadan otomatik
  kesinleşmez; sonlandırılmış, eksik, yetersiz kanıtlı denemeler de kesinleşmez.
- Uyarlanabilir bölümü hemen bitirmek artık kazandırmaz: `minItems`e kadar eksik sorular
  yanlış sayılır (`verify:exam` kontrolü: hemen bırakan A1'e düşüyor).
- Sunucu artık onay, kişisel bilgi ve sistem kontrolü olmadan bölüm başlatmıyor (`NOT_READY`).
- Geç biten konuşma kaydı puanlamayı yeniden açıyor; sınav bittikten sonra yükleme tamamlanabiliyor.
- Deneme hakkı sayımı yüklenmekte olanı da sayıyor; tamamlama iki kez çalışmıyor.
- Sınav sürerken kesinleştirme ve kesinleşmiş sonuçta not değiştirme sunucuda reddediliyor.
- "Geçersiz" bütünlük kararı yayını engelliyor; otomatik yayın sadece temiz denemede.
- Gönderilmiş cevabın üstüne geç autosave yazılamıyor; çift tık iki kez puanlamıyor.
- Seçenek id'leri öğrenci başına rastgele takma adla gidiyor (konum ipucu yok).
- Kanıt yüklemede boyut okumadan önce kontrol ediliyor; gözetim kapalıyken reddediliyor.
- Bankadan silinen sorular yüzünden boş kalan bölüm öğrenciyi kilitlemiyor, atlanıyor.

Açık kalanlar: sınava başlamış öğrencinin bölümler arasında sınırsız bekleyebilmesi
(genel süre sınırı yok), dinleme ses URL'sinin 2 dakika tekrar kullanılabilmesi,
paralel `media/init` isteklerinde küçük bir yarış penceresi, öğrencinin konuşma yerine
yazmayı kendisinin seçebilmesi (öğretmene açıkça işaretli).

## Bilinen küçük pürüzler

- Otomasyon eklentisinin yazması giriş formuna ulaşmadı (JS ile girildi); gerçek
  klavyede sorun beklenmiyor ama denenmedi.
- Turbopack dev sunucusu çok sayıda dosya değişikliğinden sonra HMR paniği verdi;
  yeniden başlatmak yetti.

**İşe alım plan 2b (2026-10-06).**

- "Hâlâ doğrulanmadı" madde 23'ün soluk butonu ("Sonraki soru" ve "Değerlendirmeyi bitir" 1-2 sn nedensiz soluk) Görev 10'da kapandı: koşucunun butonu artık `StepFooter`'dan çizilir, kapalı buton yalnız nedeniyle, meşgul buton dolu kalır (`aria-disabled` ve dönen simge). Adım 1'in tarayıcıda yeniden üretimi yapılamadı (bulut, tarayıcı yok); yerine `runner-footer.test.ts` her koşucu durumunu `StepFooter` üstünden çizer ve nedensiz, doğal olarak kapalı bir buton bulmaz (statik kanıt). Canlı görünüm madde 26'da. Madde 23'ün diğer pürüzleri açık; aday dil bağlantısı Görev 5'te düz `<a>` oldu (tam yükleme), tarayıcıda denenmedi.
- Bulut ortamı: `src/solutions/hiring/rules/invitation.test.ts` "names the time and the zone" yalnız bulut kabında düşer (Node 22.22, ICU 77 "Türkiye Saati" yazar); önceki defterlere göre yerelde geçer. Kod değil, değiştirilmedi.

Tasarımdan plan gereği sapmalar (plan metni böyle istedi; düzeltmek ayrı iş):
- Görev 1: masaüstü sitesi modunda fareli Android tablet kapıdan geçer (tasarım sınırı; madde 27).
- Görev 13: "henüz açılmadı" kartında "takvime ekle" yok (tasarım 3.11; plan çıkarmıştı).
- Görev 13: "henüz açılmadı" kartındaki tarih saat dilimini söylemez (giriş sayfası `zoneLabel` ile söyler).
- Görev 19: Alım aç'ın 2. adımı ikincil bir buton yerine tek dolu butonun etiketini değiştirir ("İlan metni olmadan devam et" / "Devam et"; tasarım 4.6).
- Görev 21: sayfa genişliği 1080, RULES 9'un 1360'ı değil (Alım aç ile aynı).
- Görev 21: "Alımı kapat" çerçeveli buton, tasarım 4.10 metin eylemi der.
- Görev 21: "Son gün yok" seçilip geri dönülünce seçilmiş gün unutulur (W4).
- Görev 21: kayıttan sonra "Geri" akışın eski adımlarını açar, çıkış kullanıcının geldiği görünüme değil kurallar özetine döner (W7).

Defterin ertelenen küçükleri (Görev 6-22; hepsi açık):
- Görev 5 devri: `apiSend` istemci zaman aşımı yok (başlatma, parça hedefleri, tamamlama `AbortController`'sız); dil linkini tutma bağlantısının render testi yok.
- Görev 6: `useArrivalFocus` başlık oluşana kadar her çizimde yeniden dener; başlığı geç gelen gelecekteki bir ekran odağı geç alır (bugün böyle çağıran yok).
- Görev 7: `shouldAutoOpen`'ın satır içi nesne tipi adlı bir takma ad olabilir.
- Görev 8: tam yeniden yüklemeden sonra kendiliğinden açılan cihazlar AudioContext'i jestsiz kurar; askıda kalırsa 1 sn sonra "Evet, devam et" serbest kalır (madde 27).
- Görev 8: soldaki `role=status` ipucu metniyle birlikte bağlanır (duyurulmayabilir) ve footer'ın canlı nedeniyle yarışır; `sentNote` odağı `anySent`'e bağlı.
- Görev 8: otomatik alt adım değişiminde (ses → deneme) odak hâlâ etkin bir footer kontrolünden de ayrılır; kurala uygun, gerçek cihazda bakılacak.
- Görev 8: MediaRecorder yokken deneme "çalındı" diye hatırlanmışsa dinleme adımına kaydedici raporu olmadan varılır (önceden vardı).
- Görev 8: dinleme adımının sessiz ipucu `trialQuiet` yerine `words.mic` metnini kullanır.
- Görev 8: `7440206` commit'inin imza satırı "Claude Sonnet 5.5" der (tarih değiştirilmedi).
- Görev 9: incelemede koşucu kaydederken iki footer butonu da döner (C4'ün harfi); basılan butonda tek simge daha iyi okunur.
- Görev 9: `exhausted` son durumdur ve belgelenmemiş.
- Görev 9: katı düşünme süresinde "Kamera, sen başlatınca açılır" satırı süre bitince kaydın kendiliğinden başladığını söylemez.
- Görev 9: çok çekimli incelemede süre dolunca iki farklı süre doldu satırı görünür (her biri kendi eylemi için doğru).
- Görev 10: `runner-footer.test`'in durum döngüsü nedeni yalnız kapalı etiketlerde sınar (pozitif kontrol gerisini kapsar).
- Görev 10: `help.tsx:15` belge yorumu düzensiz.
- Görev 10: doğal olarak kapalı `#activity-next`'e kurtarma başlığa düşmez; kayıtlı soruda "Tekrar dene" koşucu footer'ını kaldırır, odak `body`'ye düşer (önceden vardı); `useRescueFocus` etkilerinin render testi yok.
- Görev 11: yükleme durumunun `describedBy` / kart değişimi için test yok (iç durum); gösterilen dosya kartına bırakılan dosya artık dosyayı değiştirmez (plan gereği).
- Görev 11: yükleme kurtarması fareyle bırakmada da çalışır (odak `body`'deyken), başlık duyurulur; başarılı yüklemeden sonra odak başlıkta kalır; kurtarma bağlantısının render testi yok.
- Görev 11: `a38a1a7`'de eklenen üç `capture-hold` test adı `8a35521`'de yeniden adlandırıldı, commit gövdesi "yok" der (yanlış; okuyan yok; defterde kayıtlı).
- Görev 12: "Bugün / Cevapların ekibe iletildi." satırı günler sonra açılınca da "Bugün" der (plan gereği, tasarım 3.10); "şu tarihe kadar" satırı geri dönüş günü olmadan da görünür (önceden de böyleydi).
- Görev 13: istemci gezinmesiyle varılan sorun kartı (link dolarken cihaz kontrolünün `/practice`'e geçişi) odağı `body`'de bırakır; `StatusScreen` başlığında `useArrivalFocus` çözer.
- Görev 13: EN sayfada ekibe giden talep notu İngilizce (çekirdek `requestMessage` ile aynı; görünüş).
- Görev 15: hash'li sayfada adımı değiştirmeyen ilk `hashchange` odak anahtarını çevirir ve başlığı bir kez odaklar (böyle çağıran yok); bellek kipindeki sayfa akışı odağı yalnız `enter` ile taşır.
- Görev 15: `useKeepFocus`'un DOM bağlantısı ve `heard` dinleyicisinin render testi yok (saf parçalar test edildi).
- Görev 17: çekirdek Bugün boş kuyruğun başlığı için "language-exam" anahtarına düşer (plan metni); bir manifest bayrağı daha temiz olurdu.
- Görev 17 (tasarım gereği kabul): çalışan satırlar açılır alanın içinde, yalnız açılınca DOM'da.
- Görev 18: `openingCardFacts` canlı her davet id'sini tek `inArray`'de gönderir (Postgres bağ parametresi tavanı ~65k; bugünkü boyutta ulaşılmaz).
- Görev 18: değerlendirici ya da kapalı satırda aynı sayfaya iki bağlantı (KG1 izin verir); `?tab=closed` grubu yalnız tam yüklemede açar (denetimsiz `Disclosure`); `firstAttempts` ilk birincil denemeyi veritabanı sırasıyla tutar (`openingFunnel` ile aynı); `loadCompetencyFacts` iki şeyi yan yana okur.
- Görev 19: `next/link` "İlan metnini pozisyona ekle" akıştan "Kaydetmeden çık" uyarısı olmadan çıkar (önceden de böyleydi); ilan adımının ve `replaceHash` etki sırasının render testi yok (node ortamı, DOM yok).
- Görev 20: özet görünümünde iki `h1` (PanelHeader ve StepScreen); değerlendiricinin "Linklere bak"ı uzatamayacağı yere götürür; içeriği olmayan taslak hiç görünmeyen bir özete "Kuruluma devam et" alır (yalnız tutarsız veride); seçilmiş ama devre dışı karar veren "kimse seçilmedi" diye okunur.
- Görev 21: "Değiştir"den sonra "Özete dön" ve "Geri" birbirine benzer okunur; iki akışlar arası atlamada yalnız ilk köken yeniden açılır; `1154936`'nın commit gövdesinde "Alimi" yazımı (tarih değiştirilmedi).
- Görev 22: dar Sheet footer'ı uzun (geri, iki buton, neden ve notla yaklaşık 220-250 px), neden butonların altında; sayfanın hazır görünümünde "Geri" görünür bir değişiklik olmadan hash'i değiştirir; davetten sonra yalnız seçilmiş dil kaybolacakken de "Kaydetmeden çık" der.
