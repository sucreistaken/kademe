# CRM entegrasyonu (makine API'si)

Okulun CRM'i (Seviye ve Belge ekranı) bir kişi için sınav linkini buradan ister, linki kendi e-postasıyla
gönderir, durumu ve sonucu webhook ya da yoklama ile alır. Kademe e-posta göndermez (outbox satırı yazılır ama
gönderilmez). Kod: `src/lib/exam/integration.ts` (saf), `src/server/exam-integration.ts`, `src/server/exam-integration-webhook.ts`,
`src/app/api/integration/*`, `src/app/api/integration/cron/webhooks`. Göç 0032 `integration_candidates`.

## Ortam değişkenleri

| Değişken | Zorunlu | Anlamı |
|---|---|---|
| `INTEGRATION_API_KEY` | evet | CRM'in anahtarı. Yoksa `/api/integration/*` 503. Sabit zamanlı karşılaştırılır (iki taraf sha256). |
| `INTEGRATION_ORG_ID` | hayır | Davetlerin okulu. Boşsa tek okul (birden çok okul varsa 503). |
| `INTEGRATION_USER_ID` | hayır | Davetin "davet eden"i ve denetim kaydı. Boşsa okulun ilk OWNER'ı. |
| `INTEGRATION_WEBHOOK_URL` | hayır | CRM'in webhook adresi (ör. `https://crm.../api/webhooks/kademe`). |
| `INTEGRATION_WEBHOOK_SECRET` | hayır | Webhook HMAC anahtarı; CRM'deki `KADEME_WEBHOOK_SECRET` ile aynı. |
| `TEIL_PLACEMENT` | hayır | Yalnız `on`: yerleştirme Teil setleriyle (25 bölümün stoğu tamsa); panel ve API aynı anahtarı okur. Başka her değerde bugünkü yerleştirme. |

Webhook için sunucuya dakikalık bir zamanlayıcı daha gerekir: `POST /api/integration/cron/webhooks`,
`Authorization: Bearer $CRON_SECRET` (diğer cron uçları gibi).

## Kimlik doğrulama

`Authorization: Bearer <INTEGRATION_API_KEY>` ya da `X-Api-Key: <INTEGRATION_API_KEY>`. Yanlış anahtar 401.

## POST /api/integration/candidates

```json
{
  "externalId": "lead:clx123",          // CRM'in kimliği, zorunlu
  "firstName": "Ayşe", "lastName": "Yılmaz",
  "email": "ayse@example.com",
  "language": "de",                     // tr | en | de | es | ar (öğrencinin arayüzü), yoksa en
  "claimedLevel": "B1",                 // A1..C1: o seviyenin doğrulaması ("level-check")
  "mode": "placement",                  // ya da "verification"; yoksa claimedLevel varsa verification, yoksa placement
  "expiresInDays": 14                   // 1..60, varsayılan 14
}
```

- `placement` hazır "Yerleştirme sınavı" (~77 dk, dört beceri), `verification` "Dört beceride seviye kontrolü"
  (beyan edilen seviye). Şablon okulda yayımlı değilse ilk çağrıda yayımlanır (panelin davet sihirbazı gibi).
- Teil sınavı (plan 2026-12-04): beyan edilen seviyede beş modülün (Lesen, Sprachbausteine, Hören, Schreiben,
  Sprechen) hepsinin bankada sunulabilir seti varsa `verification` o seviyenin Teil sınavına davet eder (200 puan
  kuralı, öğretmen onayı şart); bir modül bile eksikse bugünkü seviye kontrolüne. Karar davet anında verilir ve
  davetin kopyasına yazılır; aynı davet sonradan motor değiştirmez. İstekte değişen bir alan yok.
- Teil setleriyle yerleştirme (plan 2026-12-04-teil-placement): sunucuda `TEIL_PLACEMENT=on` ise ve yerleştirmenin
  25 kısa bölümünün hepsinin bankada sunulabilir seti varsa `placement` Teil setleriyle yerleştirmeye davet eder
  (seviyeye göre 76-108 dk, dilbilgisinden sonra her bölüm o ana kadarki tahminin çevresinden). Panelin "Önceki
  yerleştirme sınavı" seçimi API'de yoktur. Anahtar kapalıysa ya da bir bölüm eksikse bugünkü yerleştirme sınavı,
  hiçbir şey değişmeden. Sonuç aynı alanlarla gelir (`level`, `sublevel`, `skills`); Teil yerleştirmesi C1'in
  üstünü ölçmez, bu yüzden `level` ve beceri seviyeleri en fazla C1'dir (öğretmen elle C2 yazabilir). Karar davet
  anında verilir ve davetin kopyasına yazılır.
- Aynı `externalId` + sınav (`placement` ya da `level-check:<seviye>`) tek davettir: tekrar çağrı aynı
  `candidateId`'yi ve link hâlâ açıksa aynı linki döner (200). Başlamadan süresi dolmuş link yerine aynı
  `candidateId` üstünde yeni davet açılır (201). Başlamış ya da bitmiş sınavda link `null`.
- Yanıt: 201 yeni, 200 mevcut; gövde aşağıdaki durum gövdesi + `"created": true|false`.
- Hatalar: 400 `invalid_request` (`details[]`), 401, 409 `coverage` (soru bankası bu sınavı karşılamıyor),
  503 (anahtar ya da okul ayarlı değil).

## GET /api/integration/candidates/{candidateId}

```json
{
  "candidateId": "uuid", "externalId": "lead:clx123",
  "status": "invited | started | submitted | graded | reviewed | expired",
  "link": "https://kademe.campusgerman.com/a/<token>",   // yalnız invited/started
  "expiresAt": "ISO", "startedAt": "ISO|null", "completedAt": "ISO|null",
  "result": null | {
    "mode": "placement | verification | course",
    "claimedLevel": "B1|null",
    "final": false,                       // true: öğretmen kesinleştirdi (Review)
    "level": "B1|null",                   // yalnız yerleştirme; doğrulama harf göstermez
    "sublevel": "B1.1|null",              // yerleştirme alt seviyesi
    "outcome": "PASS | FAIL | INCONCLUSIVE | null",  // doğrulama
    "reached": true | false | null,       // doğrulama: seviye ulaşıldı / ulaşılmadı / öğretmen karar verecek
    "skills": { "READING": { "level": null, "reached": true, "verdict": "PASS" } },
    "scores": { ... }                     // yalnız Teil sınavında, aşağıya bakın; eski sonuçlarda bu anahtar hiç yok
  },
  "reportUrl": "https://kademe.../exam/students/<assessmentId>"   // panel girişi gerekir
}
```

Teil sınavının sonucu aynı alanlarla gelir, harf yine yoktur:

- `outcome`: `PASS` / `FAIL` (200 puan kuralı: her modül barajında ve toplam en az %70; kesinleşince öğretmenin
  kararı), `INCONCLUSIVE` davet edilen bir modül hiç yapılmadıysa ve öğretmen sonucu henüz kapatmadıysa, `null`
  yazma ya da konuşma puanı beklerken. `reached` = geçti.
- `skills[bölüm]`: `reached` modül barajında mı (yapılmadıysa `null`), `verdict` `PASS` / `FAIL` / `null`.
- `scores` (toplam bilinmiyorsa `null`); sayılar bir ondalığa aşağı yuvarlanır (139,96 asla 140,0 okunmaz):

```json
"scores": {
  "total": 145.6, "max": 200,               // max: yapılan modüllerin ağırlıkları (beşi birden 200)
  "band": "SEHR_GUT | GUT | BESTANDEN | null",   // yalnız geçince
  "skills": { "READING": { "points": 26.6, "max": 40, "minimum": 24, "reached": true } }   // puanı olan modüller
}
```

Bölüm anahtarları: `READING` Lesen, `GRAMMAR` Sprachbausteine, `LISTENING` Hören, `WRITING` Schreiben,
`SPEAKING` Sprechen. Eski motorun sonuçları bayt bayt aynı kalır (`src/lib/exam/integration.test.ts` sabitler).

Durumlar: `invited` link açık, `started` sınavda, `submitted` bitti ve yazma/konuşma puanlanıyor, `graded` her
bölümün seviyesi var ama öğretmen kesinleştirmedi (değerler geçici), `reviewed` öğretmen kesinleştirdi,
`expired` başlamadan süresi doldu.

## Webhook

Durum `started`, `submitted`, `graded`, `reviewed` ya da `expired` olarak değiştiğinde bir kez:

```
POST <INTEGRATION_WEBHOOK_URL>
content-type: application/json
x-kademe-event: candidate.status
x-kademe-signature: t=<unix saniye>,v1=<hex HMAC-SHA256(secret, "<t>.<ham gövde>")>

{ "event": "candidate.status", "sentAt": "ISO", "candidate": { ...GET gövdesi } }
```

Alıcı imzayı ham gövde üzerinden sabit zamanlı doğrular ve 5 dakikadan eski `t`'yi reddeder
(`verifyWebhookSignature`). 2xx dışı yanıt ya da ağ hatası: 1, 2, 4, ... dakika sonra (en çok 6 saat) yeniden,
10 denemeden sonra bırakılır; CRM GET ile yoklamaya devam eder. Aynı durum ikinci kez gönderilmez; `reviewed`
ve `expired` son durumlardır (kesinleştirme geri alınırsa webhook gelmez, GET doğru durumu verir).
