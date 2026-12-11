# SuyumGüvende — Manisa Akıllı Su Yönetim Platformu (HTML / CSS / PHP / JS)

Bu klasör, `su manisa` projesinin **HTML + CSS + PHP + Vanilla JavaScript + SQLite** mimarisiyle hazırlanmış birebir kopyasıdır.

## Klasör Yapısı

- `index.php` — Ana uygulama kabuğu (Tailwind CSS, Leaflet, Chart.js, Lucide ikonları)
- `router.php` & `.htaccess` — PHP yerleşik sunucusu ve Apache/XAMPP yönlendirmesi
- `api/index.php` — REST API uç noktaları (`/auth/*`, `/water-balance`, `/districts`, `/neighborhoods`, `/map-points`, `/rainfall*`, `/households/*`, `/calc/*`, `/harvest-simulations`, `/leak-reports*`)
- `includes/`
  - `db.php` — SQLite (`data/suyum.sqlite`) şema kurulumu ve otomatik örnek veri yükleme
  - `auth.php` — Parola hashleme, HMAC-SHA256 token imzalama, 6 haneli 2FA/kayıt kodları
  - `calculations.php` — Su dengesi, yağmur suyu hasadı, enerji-karbon zinciri ve senaryo hesapları
- `assets/css/style.css` — Açık/koyu tema renk belirteçleri ve Leaflet harita stilleri
- `assets/js/` — `api.js`, `auth.js`, `watermap.js`, `aquaguard.js`, `aquacity.js`, `rainsave.js`, `admin.js`, `app.js`
- `data/water_data.json` — Manisa 17 ilçe, mahalle, harita noktaları, yağış ve hane verileri
- `public/` — GeoJSON sınır dosyaları (`manisa-districts.geojson`, `manisa-mask.geojson`, `manisa-neighborhoods.geojson`) ve görseller

## Çalıştırma

### 1. PHP Yerleşik Sunucusu ile
```bash
cd "C:\Users\emir3\Desktop\su manisa php"
php -S localhost:8000 router.php
```
Tarayıcıda `http://localhost:8000` adresini açın. (PHP `pdo_sqlite` eklentisinin aktif olması gerekir.)

### 2. XAMPP / Laragon ile
Klasörü `htdocs` (veya `www`) içine kopyalayıp `http://localhost/su%20manisa%20php/` adresinden açın.

## Demo Hesaplar
- **Belediye / MASKİ:** `admin` / `admin123` veya `belediye` / `belediye123`
- **Vatandaş:** Kayıt ol ekranından kayıt olup ekranda gösterilen yerel 6 haneli demo doğrulama koduyla giriş yapabilirsiniz.
