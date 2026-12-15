# SuyumGüvende — Manisa Akıllı Su Yönetim ve Tasarruf Platformu

**SuyumGüvende**, Manisa ili (17 ilçe ve mahalleleri) için geliştirilmiş; şebeke kayıp-kaçaklarını coğrafi harita üzerinde izleyen, hane içi gizli su sızıntılarını akıllı sayaç verileriyle tespit eden, yağmur suyu hasadı ve şehir ölçeğinde tasarruf senaryoları sunan web tabanlı bir **Akıllı Su Yönetim Platformu**dur.

Harici bir framework veya ağır bağımlılık gerektirmeden **HTML5 + Tailwind CSS + Vanilla JavaScript (SPA) + PHP 8 + SQLite** mimarisiyle çalışır; ilk çalıştırmada veritabanı şemasını ve başlangıç verilerini otomatik olarak kurar.

---

## İçindekiler

1. [Çözdüğü Temel Problemler](#1-çözdüğü-temel-problemler)
2. [Hızlı Kurulum ve Çalıştırma (`başlat.bat`)](#2-hızlı-kurulum-ve-çalıştırma-başlatbat)
3. [Demo Hesaplar ve Kullanıcı Rolleri](#3-demo-hesaplar-ve-kullanıcı-rolleri)
4. [Sistem Mimarisi ve Çalışma Mantığı](#4-sistem-mimarisi-ve-çalışma-mantığı)
5. [Uygulama Modülleri ve İşleyişi](#5-uygulama-modülleri-ve-işleyişi)
6. [Matematiksel Modeller ve Algoritmalar](#6-matematiksel-modeller-ve-algoritmalar)
7. [Veritabanı Yapısı ve ER Diyagramı](#7-veritabanı-yapısı-ve-er-diyagramı)
8. [Güvenlik ve Kimlik Doğrulama Mantığı](#8-güvenlik-ve-kimlik-doğrulama-mantığı)
9. [REST API Uç Noktaları](#9-rest-api-uç-noktaları)
10. [Proje Dizin Yapısı](#10-proje-dizin-yapısı)

---

## 1. Çözdüğü Temel Problemler

- **Şebeke Kayıp-Kaçak İzleme ve Saha Operasyonu:** İlçelere verilen su ile ölçülen (faturalanan) su arasındaki kayıp oranını hesaplar; vatandaşların konum ve fotoğrafla bildirdiği kaçak ihbarlarını 4 aşamalı MASKİ saha müdahale süreciyle takip eder.
- **Hane İçi Gizli Sızıntı Tespiti (MNF Analizi):** Akıllı sayaç (AMI) saatlik tüketim verilerinde gece `02:00–05:00` aralığındaki **Gece Minimum Akış (Minimum Night Flow)** değerlerini analiz ederek bozuk rezervuar veya iç tesisat kaçaklarını erken yakalar.
- **Yağmur Suyu Hasadı Planlaması:** Çatı alanı, çatı kaplama malzemesi, depo kapasitesi ve Manisa aylık yağış verilerine göre depolanabilir suyu, taşma miktarını ve finansal tasarrufu simüle eder.
- **Su–Enerji–Karbon (Nexus) Analizi:** Önlenen her $1\text{ m}^3$ su kaybının arıtma/pompaj elektriği (`kWh`), belediye bütçesi (`TL`) ve karbon ayak izi (`kg CO₂`) üzerindeki doğrudan kazanımını ortaya koyar.

---

## 2. Hızlı Kurulum ve Çalıştırma (`başlat.bat`)

### Yöntem 1 — Windows'ta Tek Tıkla Başlatma (Önerilen)

Depoyu klonladıktan veya ZIP olarak indirdikten sonra klasör içindeki **`başlat.bat`** dosyasına çift tıklamanız yeterlidir:

```bat
başlat.bat
```

**`başlat.bat` arka planda ne yapar?**
1. Sistem `PATH` değişkenini ve yaygın Windows kurulum dizinlerini (`XAMPP`, `WAMP64`, `Laragon`, `C:\php`, `Scoop`, `LocalAppData`) tarayarak `php.exe` dosyasını otomatik bulur.
2. PHP üzerinde `pdo_sqlite` eklentisinin aktif olup olmadığını denetler; kapalıysa geçici çalışma parametreleriyle (`-d extension=pdo_sqlite`) etkinleştirir.
3. `8000` portunu kontrol eder; başka bir uygulama tarafından kullanılıyorsa otomatik olarak `8080` veya `8088` portuna geçer.
4. Varsayılan tarayıcıda uygulamayı açar ve `router.php` üzerinden yerleşik PHP sunucusunu başlatır.
5. İlk istekte `data/suyum.sqlite` veritabanı otomatik oluşturulur ve Manisa örnek verileri yüklenir.

### Yöntem 2 — Terminal (CLI) ile Manuel Başlatma

PHP 8+ (`pdo_sqlite` eklentisi açık) kurulu bir sistemde:

```bash
git clone https://github.com/emir-celik/suyum-guvende.git
cd suyum-guvende
php -S localhost:8000 router.php
```

Ardından tarayıcıda `http://localhost:8000` adresini açın.

### Yöntem 3 — Apache / XAMPP / WAMP / Laragon

Proje klasörünü `htdocs` veya `www` dizinine kopyalayın. Kök dizindeki `.htaccess` dosyası yönlendirmeyi ve hassas dizin korumasını otomatik olarak üstlenir.

---

## 3. Demo Hesaplar ve Kullanıcı Rolleri

| Rol (`Kullanici.Rol`) | Giriş Türü | Kullanıcı Adı / E-posta | Şifre | Yetki Kapsamı |
| :--- | :--- | :--- | :--- | :--- |
| **`vatandas`** | Vatandaş Girişi | Kayıt ekranından oluşturulur | Kullanıcı belirler | Harita inceleme, kaçak ihbarı açma/silme, hane analizi, yağmur hasadı ve şehir senaryoları |
| **`belediye`** | Yönetici / Belediye | `belediye` | `belediye123` | Tüm vatandaş özelliklerine ek olarak MASKİ paneli, 4 aşamalı ihbar yönetimi, ekip atama, ilçe su dengesi güncelleme |
| **`yonetici`** | Yönetici / Belediye | `admin` | `admin123` | Belediye yetkileri + kullanıcı hesaplarını listeleme, rol ve aktiflik yönetimi |

> **Not:** Yerel ortamda `.env` içinde SMTP ayarları tanımlı değilse sistem otomatik olarak **Yerel Demo Modu**nda çalışır ve kayıt/şifre sıfırlama için üretilen 6 haneli doğrulama kodunu doğrudan ekranda gösterir.

---

## 4. Sistem Mimarisi ve Çalışma Mantığı

Uygulama **Single Page Application (SPA) + Merkezi REST API** mimarisine sahiptir:

```mermaid
flowchart LR
    UI["Tarayıcı SPA<br/>(index.php + Vanilla JS)"]
    RT["Yönlendirici<br/>(router.php / .htaccess)"]
    API["REST API<br/>(api/index.php)"]
    AUTH["Kimlik & Güvenlik<br/>(includes/auth.php)"]
    CALC["Hesaplama Motoru<br/>(includes/calculations.php)"]
    DB["Veri Katmanı<br/>(includes/db.php)"]
    SQLITE[("SQLite WAL<br/>data/suyum.sqlite")]
    JSON[("Başlangıç & Coğrafi Veri<br/>water_data.json + public/*.geojson")]

    UI <-->|"Fetch JSON / Bearer Token / SSE"| RT
    RT -->|"403 Engeli: .env, data/, includes/"| RT
    RT -->|"/api/*"| API
    RT -->|"Statik & Kabuk"| UI
    API --> AUTH
    API --> CALC
    API --> DB
    DB <--> SQLITE
    DB <--|"İlk Kurulum Seed"| JSON
    UI <--|"Harita Sınırları"| JSON
```

### İstek Yaşam Döngüsü (Request Lifecycle)

1. **Giriş Kapısı (`router.php` & `.htaccess`):**
   - `.env`, `.htaccess`, `data/` (SQLite veritabanı dosyası dahil) ve `includes/` dizinlerine doğrudan gelen tüm HTTP isteklerini `403 Forbidden` ile reddeder.
   - `/api` ile başlayan veya `api/index.php?route=...` biçimindeki istekleri merkezi API'ye iletir.
   - Mevcut statik dosyaları (`assets/`, `public/`) doğrudan sunar; diğer tüm yolları SPA kabuğu olan `index.php` dosyasına yönlendirir.
2. **İstemci Başlatma (`assets/js/app.js`):**
   - Sayfa açıldığında `localStorage` üzerindeki oturum kontrol edilir; token varsa `GET /auth/me` ile geçerliliği doğrulanır (`401` dönerse oturum temizlenir ve giriş ekranına düşülür).
   - Oturum doğrulandığında `Promise.all` ile **7 temel veri kaynağı** (`/water-balance`, `/districts`, `/neighborhoods`, `/map-points`, `/rainfall`, `/households/ÖRNEK-0001`, `/leak-reports`) paralel olarak çekilir ve aktif sekme render edilir.
3. **Otomatik Şema Kurulumu ve Seed (`includes/db.php`):**
   - `getDb()` ilk çağrıldığında `data/suyum.sqlite` bağlantısını açar, `PRAGMA foreign_keys = ON` ve `PRAGMA journal_mode = WAL` ayarlarını etkinleştirir.
   - Veritabanı boşsa `initSchemaAndSeed()` tek bir **transaction** içinde 8 tabloyu oluşturur ve `data/water_data.json` içindeki 17 ilçe, mahalleler, örnek hane saatlik ölçümleri ile başlangıç kaçak noktalarını tablolara yazar.
4. **Canlı Telemetri Akışı (`GET /stream/telemetry`):**
   - **Server-Sent Events (SSE)** (`text/event-stream`) protokolüyle Gördes İletim Hattı debisi, Demirköprü Barajı doluluk oranı, Yunusemre DMA basıncı ve MNF gece debisi verilerini gerçek zamanlı akış simülasyonu olarak arayüze taşır.

---

## 5. Uygulama Modülleri ve İşleyişi

### 1) Giriş, Kayıt ve Doğrulama (`assets/js/auth.js`)
- Vatandaş kaydı, 6 haneli e-posta doğrulama kodu (OTP), şifremi unuttum akışı ve Belediye/MASKİ personel girişini yönetir.
- Açık/koyu tema tercihi (`suyum.theme`) sayfa yüklenmeden önce `<head>` içinde uygulanarak ekran parlaması (FOUC) önlenir.

### 2) Su Haritası ve Kaçak İhbarı (`assets/js/watermap.js`)
- **Leaflet.js** üzerinde `public/manisa-mask.geojson` (Manisa dışı maskeleme), `manisa-districts.geojson` (17 ilçe sınırı) ve `manisa-neighborhoods.geojson` (mahalle sınırları) katmanlarını çizer.
- **7 Kategori Filtresi:** Tümü, Su Depoları, Çeşmeler, Kaçaklar, Arızalar, Yağmur Suyu Noktaları ve Su Kesintileri.
- **Konumlu İhbar Oluşturma:** Vatandaş haritadan nokta seçip mahalle, sokak, açıklama, önem derecesi (`low`, `medium`, `high`) ve en fazla 3 fotoğraf (`JPEG/PNG/WebP`) ekleyerek ihbar açabilir. Sunucu her ihbar için tekil bir `deleteToken` üretir; böylece vatandaş yalnızca kendi oluşturduğu ihbarı silebilir.

### 3) Hane Takibi — AquaGuard (`assets/js/aquaguard.js`)
- Akıllı su sayacı (AMI) verilerini simüle eden 4 farklı hane profili içerir (ör. *Rezervuar Sızıntısı* senaryosu).
- Saatlik tüketim eğrisini normal tüketim profiliyle Chart.js üzerinde karşılaştırır, MNF eşiği aşıldığında sızıntı uyarısı ve günlük/aylık kayıp litre hesabını üretir.

### 4) Yağmur Suyu Hasadı — RainSave (`assets/js/rainsave.js`)
- Konut önayarları (*Müstakil*, *Villa*, *Apartman*, *Sera / Tarım*), 4 farklı çatı malzemesi ve 4 kullanım senaryosu (*Bahçe Sulama*, *Tuvalet Rezervuarı*, *Temizlik & Çamaşır*, *Karma Kullanım*) sunar.
- Manisa'nın 12 aylık yağış ortalamalarına göre aylık depolanan ve taşan su miktarlarını hesaplar; istenirse sonucu `HasatSimulasyonu` tablosuna kaydeder.

### 5) Şehir Senaryoları — AquaCity (`assets/js/aquacity.js`)
- Şebeke basınç düşürme (`0–2 bar`), yağmur suyu hasadı yaygınlığı (`%0–100`) ve akıllı sayaç kapsamı (`%0–100`) parametreleriyle Manisa genelinde kazanılacak su hacmini, baraj aktif hacmine oranını, enerji/bütçe/karbon tasarrufunu ve tahmini geri dönüş süresini (ay) simüle eder.
- Hızlı karşılaştırma için 3 hazır politika paketi içerir: **Hızlı Başlangıç (`quick`)**, **Kuraklık Eylem Planı (`drought`)** ve **Akıllı Şehir 2030 (`smart2030`)**.

### 6) Belediye / MASKİ Operasyon Paneli (`assets/js/admin.js`)
- Yalnızca belediye ve yönetici oturumlarında açılır.
- Sahadan gelen kaçak ihbarlarını **4 aşamalı operasyonel süreç** ile yönetir:
  1. *İhbar Alındı & Doğrulama* (`received`)
  2. *Saha Ekibi Sevk & Tespit* (`reviewing`)
  3. *Hat İzolasyonu & Onarım* (`reviewing`)
  4. *Basınç Testi & Çözüldü* (`resolved`)
- Her aşama geçişinde atanan saha ekibi, operasyon notu, işlemi yapan yetkili ve zaman damgası `stage_history` alanında kayıt altına alınır. Ayrıca ilçe bazlı verilen/ölçülen su miktarları ve kullanıcı hesapları bu panelden güncellenir.

---

## 6. Matematiksel Modeller ve Algoritmalar

Tüm temel formüller sunucu tarafında `includes/calculations.php` içinde tanımlıdır. Kaydırıcı (slider) etkileşimlerinde sıfır gecikmeli deneyim için istemci tarafında anlık önizleme hesaplanır; kayıt ve doğrulama işlemlerinde ise sunucu tarafındaki PHP fonksiyonları tek gerçek kaynak (*source of truth*) olarak çalışır.

### A. Su Dengesi ve Kayıp Risk Sınıflandırması
- $\text{Kayıp Su} = \max(0,\ \text{Verilen Su} - \text{Ölçülen Su})$
- $\text{Kayıp Oranı (\%)} = \left(\frac{\text{Kayıp Su}}{\text{Verilen Su}}\right) \times 100$
- **Risk Eşikleri (`classifyLossRisk`):**
  - `>= %16.0` → **Yüksek Risk (`high`)**
  - `%14.0 – %15.99` → **Orta Risk (`medium`)**
  - `< %14.0` → **Düşük Risk (`low`)**

### B. Gece Minimum Akış (MNF) Kaçak Tespiti (`detectNightLeak`)
1. Hanenin saatlik ölçümleri arasından insan tüketiminin en düşük olduğu **`02:00 <= saat < 05:00`** penceresindeki kayıtlar süzülür.
2. Bu pencerede **en az 2 ölçüm** bulunuyorsa ve ölçümlerin **tamamı `5.0 L/saat` eşiğinin üzerindeyse** kesintisiz akış (`continuous_flow`) tespit edilir ve `suspected = true` üretilir. (Gece tek seferlik su kullanımı yanlış alarm üretmez.)

### C. Yağmur Suyu Hasadı (`calculateRainHarvest`)
- $1\text{ mm}$ yağış, $1\text{ m}^2$ yüzeye $1\text{ litre}$ su bırakır:
  $$\text{Hasat Edilebilir (L)} = \text{Çatı Alanı (m}^2\text{)} \times \text{Yağış (mm)} \times C_{\text{akış}}$$
- **Yüzey Akış Katsayıları ($C_{\text{akış}}$):** Metal/Sac `0.95` · Kiremit/Beton `0.90` · Çakıl/Teras `0.75` · Yeşil Çatı `0.50`
- $\text{Depolanan (L)} = \min(\text{Hasat Edilebilir},\ \text{Depo Kapasitesi})$
- $\text{Taşan (L)} = \text{Hasat Edilebilir} - \text{Depolanan}$
- $\text{Finansal Tasarruf (TL)} = \left(\frac{\text{Depolanan}}{1000}\right) \times 35\text{ TL/m}^3$

### D. Su–Enerji–Karbon (Nexus) Zinciri (`calculateNexus`)
- **Birim Arıtma & Pompaj Enerjisi:** `0.68 kWh / m³`
- **Elektrik Birim Maliyeti:** `4.25 TL / kWh`
- **Karbon Salım Faktörü:** `0.442 kg CO₂ / kWh`
- **Su Birim Değeri:** `35 TL / m³`

### E. Şehir Ölçeği Politika Senaryoları (`calculateScenario`)
Manisa geneli baz yıllık şebeke kaybı `18.500.000 m³`, toplam konut `420.000` ve baraj yıllık aktif hacmi `35.000.000 m³` baz alınarak:
- **Basınç Yönetimi Kazanımı:** Her `0.1 bar` basınç düşüşü için baz kayıpta `%3.2` azalma.
- **Yağmur Hasadı Kazanımı:** Katılan her konut çatısı için yılda ortalama `18.5 m³` ek kaynak.
- **Akıllı Sayaç Kazanımı:** `%100` kapsama ulaşıldığında baz kayıpta `%16` azalma.

---

## 7. Veritabanı Yapısı ve ER Diyagramı

Veritabanı **SQLite (`data/suyum.sqlite`)** üzerinde çalışır; eşzamanlı okuma/yazma performansı için `WAL` (Write-Ahead Logging) modu ve referans bütünlüğü için `PRAGMA foreign_keys = ON` aktiftir.

```mermaid
erDiagram
    Kullanici ||--o{ DogrulamaKodu : "ON DELETE CASCADE"
    Kullanici |o--o{ leak_reports : "GuncelleyenId (mantiksal FK)"
    Ilce ||--o{ Mahalle : "IlceId"
    Mahalle ||--o{ HaneTuketim : "MahalleId"
    Mahalle ||--o{ HasatSimulasyonu : "MahalleId"
    Mahalle |o--o{ leak_reports : "MahalleId (mantiksal FK)"
    leak_reports ||--o{ KacakFotograf : "ON DELETE CASCADE"

    Kullanici {
        INTEGER KullaniciId PK
        TEXT KullaniciAdi UK
        TEXT AdSoyad
        TEXT Eposta UK
        TEXT ParolaOzeti
        TEXT Rol "vatandas | belediye | yonetici"
        INTEGER EpostaDogrulandi "0 | 1"
        INTEGER Aktif "0 | 1"
        TEXT OlusturmaTarihi
    }

    DogrulamaKodu {
        INTEGER KodId PK
        INTEGER KullaniciId FK
        TEXT KodOzeti
        TEXT Amac "kayit | giris_2fa | sifre_sifirlama"
        TEXT SonGecerlilik
        INTEGER DenemeSayisi
        INTEGER Kullanildi "0 | 1"
        TEXT OlusturmaTarihi
    }

    Ilce {
        INTEGER IlceId PK
        TEXT Ad UK
        REAL VerilenM3
        REAL OlculenM3
    }

    Mahalle {
        INTEGER MahalleId PK
        INTEGER IlceId FK
        TEXT Ad
        INTEGER Nufus
        REAL Lat
        REAL Lng
    }

    HaneTuketim {
        INTEGER OlcumId PK
        INTEGER MahalleId FK
        TEXT HaneNo
        TEXT Zaman
        REAL Litre
        INTEGER GeceOlcumu "0 | 1"
    }

    HasatSimulasyonu {
        INTEGER SimulasyonId PK
        INTEGER MahalleId FK
        REAL CatiAlaniM2
        REAL DepoLitre
        REAL AylikYagisMm
        REAL HasatLitre
        REAL TasanLitre
        TEXT Tarih
    }

    leak_reports {
        TEXT id PK
        TEXT neighborhood
        TEXT district
        TEXT street
        TEXT description
        TEXT severity "low | medium | high"
        INTEGER has_photo
        REAL lat
        REAL lng
        TEXT delete_token_hash
        TEXT status "received | reviewing | resolved"
        TEXT created_at
        TEXT updated_at
        INTEGER MahalleId
        INTEGER GuncelleyenId
        INTEGER stage "1..4"
        TEXT assigned_team
        TEXT stage_note
        TEXT stage_history
    }

    KacakFotograf {
        INTEGER FotografId PK
        TEXT IhbarId FK
        TEXT DosyaAdi
        TEXT MimeTuru "image/jpeg | image/png | image/webp"
        TEXT VeriUrl
        TEXT OlusturmaTarihi
    }
```

### Öne Çıkan Veri Bütünlüğü Kısıtları
- **`Ilce`:** `CHECK (OlculenM3 <= VerilenM3)` ile ölçülen suyun şebekeye verilen suyu aşması veritabanı seviyesinde engellenir.
- **`Mahalle`:** `UNIQUE (IlceId, Ad)` ile aynı ilçede mükerrer mahalle kaydı önlenirken farklı ilçelerde aynı isimli mahallelere izin verilir; enlem/boylam değerleri `CHECK` kısıtıyla doğrulanır.
- **`HaneTuketim`:** `UNIQUE (HaneNo, Zaman)` kısıtı ve `ON CONFLICT(HaneNo, Zaman) DO UPDATE` (upsert) yapısıyla aynı saate ait mükerrer sayaç verisi temiz şekilde güncellenir.
- **`DogrulamaKodu` & `KacakFotograf`:** `ON DELETE CASCADE` sayesinde kullanıcı veya ihbar silindiğinde bağlı kodlar ve fotoğraflar yetim kayıt bırakmadan otomatik temizlenir.
- **`leak_reports`:** `MahalleId` ve `GuncelleyenId` alanları veritabanında fiziksel `REFERENCES` kısıtı olmadan nullable **mantıksal FK** olarak tutulur; uygulama katmanı (`api/index.php`) tarafından doldurulur. `stage`, `assigned_team`, `stage_note` ve `stage_history` sütunları mevcut veritabanları için `ensureLeakReportStageColumns()` ile sonradan eklenir.

---

## 8. Güvenlik ve Kimlik Doğrulama Mantığı

- **Güçlü Parola Politikası ve Hashleme:** Şifreler en az 8 karakter olmalı; büyük harf, küçük harf, rakam ve özel karakter içermelidir (`isValidPassword`). Parolalar `password_hash(..., PASSWORD_DEFAULT)` (bcrypt) ile tuzlanarak saklanır.
- **6 Haneli OTP Doğrulama:** `random_int(100000, 999999)` ile üretilen kodlar veritabanında düz metin olarak değil, `HMAC-SHA256` özeti (`KodOzeti`) olarak tutulur; 10 dakika geçerlilik süresi ve en fazla 5 hatalı deneme sınırı vardır.
- **Stateless Bearer Token:** Giriş sonrasında `iat` ve `exp` (24 saat) içeren JSON yükü Base64Url ile kodlanıp `HMAC-SHA256` ile imzalanır. İmza doğrulamasında zamanlama saldırılarına (timing attack) karşı `hash_equals()` kullanılır.
- **Yetkilendirme ve İhbar Silme Koruması:** Belediye işlemleri `requireAuthUser(true)` ile korunur. Vatandaş ihbarlarında ise yalnızca ihbarı açan tarayıcıya dönen `deleteToken` değerinin `HMAC-SHA256` karşılığı eşleşirse silme izni verilir.
- **SQL Injection & XSS Önlemleri:** Tüm SQL sorgularında PDO `prepare()` parametreli sorgular, arayüzde dinamik metinlerde `esc()` HTML kaçış fonksiyonu ve API yanıtlarında `X-Content-Type-Options: nosniff` başlığı kullanılır.

---

## 9. REST API Uç Noktaları

Tüm uç noktalar `api/index.php?route=/...` veya `/api/...` üzerinden JSON yanıt döner:

| Grup | Metot & Yol | Açıklama |
| :--- | :--- | :--- |
| **Sağlık** | `GET /health`, `GET /ready` | Servis durum kontrolü |
| **Kimlik** | `POST /auth/register`, `/auth/verify-email`, `/auth/resend-code` | Vatandaş kaydı ve 6 haneli e-posta doğrulaması |
| **Oturum** | `POST /auth/login`, `/auth/municipality`, `/auth/forgot-password`, `/auth/reset-password`, `GET /auth/me` | Giriş, şifre sıfırlama ve aktif oturum doğrulama |
| **Kullanıcı Yönetimi** | `GET /auth/admin/users`, `PATCH /auth/admin/users/{id}`, `DELETE /auth/admin/users/{id}` | Kullanıcı listeleme, rol/aktiflik güncelleme ve silme (Belediye/Yönetici) |
| **Su Dengesi** | `GET /water-balance`, `PATCH /water-balance/{district}`, `GET /water-balance/neighborhoods` | İl/ilçe bazlı su dengesi okuma ve güncelleme |
| **Harita & Coğrafya** | `GET /districts`, `/neighborhoods`, `/map-points`, `/geo/districts`, `/geo/neighborhoods` | İlçe/mahalle verileri, harita noktaları ve GeoJSON sınırları |
| **Yağış** | `GET /rainfall`, `GET /rainfall/forecast` | Manisa 12 aylık yağış ortalamaları ve 7 günlük tahmin |
| **Hane & Telemetri** | `GET /households/{id}`, `GET/POST /households/{id}/readings`, `GET /households/{id}/night-leak`, `GET /stream/telemetry` | Saatlik sayaç ölçümleri, MNF gece kaçağı analizi ve SSE canlı telemetri |
| **Hesaplama & Kayıt** | `POST /calc/water-balance`, `/calc/rain-harvest`, `/calc/nexus`, `/calc/scenario`, `GET/POST /harvest-simulations` | Sunucu taraflı hesaplama servisleri ve yağmur hasadı kayıtları |
| **Kaçak İhbarları** | `GET/POST /leak-reports`, `GET /leak-reports/{id}/photos`, `PATCH /leak-reports/{id}`, `DELETE /leak-reports/{id}` | İhbar oluşturma, fotoğraf görüntüleme, 4 aşamalı güncelleme ve silme |

---

## 10. Proje Dizin Yapısı

```text
suyum-guvende/
├── başlat.bat                  # Windows için tek tıkla otomatik PHP bulucu ve başlatıcı
├── index.php                   # Ana SPA uygulama kabuğu
├── router.php                  # PHP yerleşik sunucusu yönlendiricisi ve dizin koruması
├── .htaccess                   # Apache / XAMPP yönlendirme ve güvenlik kuralları
├── api/
│   └── index.php               # Merkezi REST API uç noktaları ve SSE telemetri akışı
├── includes/
│   ├── db.php                  # SQLite bağlantısı (WAL), 8 tablo şeması ve otomatik seed
│   ├── auth.php                # Parola doğrulama, HMAC-SHA256 token ve OTP fonksiyonları
│   ├── calculations.php        # Su dengesi, MNF, yağmur hasadı, Nexus ve senaryo modelleri
│   └── mailer.php              # .env okuyucu ve soket tabanlı SMTP e-posta gönderici
├── assets/
│   ├── css/style.css           # Açık/koyu tema değişkenleri ve özel harita/arayüz stilleri
│   └── js/
│       ├── api.js              # Fetch sarmalayıcı, oturum/tema yönetimi, XSS ve Chart yardımcıları
│       ├── auth.js             # Giriş, kayıt, 6 haneli kod doğrulama ve şifre sıfırlama ekranı
│       ├── watermap.js         # Leaflet harita, GeoJSON katmanları ve kaçak ihbar formu
│       ├── aquaguard.js        # Hane akıllı sayaç profilleri ve gece kaçağı (MNF) analizi
│       ├── aquacity.js         # Manisa şehir ölçeği su/enerji/karbon tasarruf simülatörü
│       ├── rainsave.js         # Çatı ve depo bazlı yağmur suyu hasadı hesaplayıcı
│       ├── admin.js            # MASKİ 4 aşamalı ihbar operasyon ve yönetim paneli
│       └── app.js              # Ana uygulama durumu, paralel veri yükleme ve sekme yönetimi
├── data/
│   ├── water_data.json         # Manisa 17 ilçe, mahalle, yağış ve başlangıç harita verileri
│   └── suyum.sqlite            # İlk çalıştırmada otomatik oluşan SQLite veritabanı (gitignore)
└── public/
    ├── favicon.svg             # Uygulama ikonu
    ├── images/                 # Arka plan görselleri
    ├── manisa-districts.geojson
    ├── manisa-mask.geojson
    └── manisa-neighborhoods.geojson
```
