# SuyumGüvende — Smart Water Management and Saving Platform for Manisa

**English** | [Türkçe](#turkce)

**SuyumGüvende** ("My Water Is Safe") is a web-based **smart water management platform** built for the province of Manisa, Türkiye, covering its 17 districts and their neighbourhoods. It tracks water losses in the network on a map, detects hidden household leaks from smart meter data, and offers rainwater harvesting and city-scale saving scenarios. The interface is in Turkish.

It runs on **HTML5 + Tailwind CSS + vanilla JavaScript (SPA) + PHP 8 + SQLite**, with no external framework or heavy dependencies. On first run it creates the database schema and loads the initial data automatically.

---

## Contents

1. [Problems it addresses](#1-problems-it-addresses)
2. [Quick setup](#2-quick-setup)
3. [Demo accounts and user roles](#3-demo-accounts-and-user-roles)
4. [System architecture](#4-system-architecture)
5. [Application modules](#5-application-modules)
6. [Mathematical models and algorithms](#6-mathematical-models-and-algorithms)
7. [Database structure and ER diagram](#7-database-structure-and-er-diagram)
8. [Security and authentication](#8-security-and-authentication)
9. [REST API endpoints](#9-rest-api-endpoints)
10. [Project structure](#10-project-structure)

---

## 1. Problems it addresses

- **Network loss tracking and field operations:** Calculates the loss rate between the water supplied to each district and the water measured (billed). Leaks that citizens report with a location and photos are followed through a 4-stage field process of MASKİ, the Manisa water utility.
- **Hidden household leak detection (MNF analysis):** Analyses the **Minimum Night Flow** between `02:00–05:00` in hourly smart meter (AMI) data to catch faulty cisterns and indoor plumbing leaks early.
- **Rainwater harvesting planning:** Simulates the water that can be stored, the overflow and the financial saving from the roof area, roof material, tank capacity and monthly rainfall in Manisa.
- **Water–energy–carbon (nexus) analysis:** Shows the direct gain from each $1\text{ m}^3$ of water loss prevented in treatment and pumping electricity (`kWh`), municipal budget (`TL`) and carbon footprint (`kg CO₂`).

---

## 2. Quick setup

### Option 1: One click on Windows (recommended)

After cloning the repository or downloading it as a ZIP, double-click **`başlat.bat`** in the folder:

```bat
başlat.bat
```

**What `başlat.bat` does in the background**
1. Finds `php.exe` by scanning the system `PATH` and common Windows install folders (`XAMPP`, `WAMP64`, `Laragon`, `C:\php`, `Scoop`, `LocalAppData`).
2. Checks whether the `pdo_sqlite` extension is enabled in PHP; if not, enables it for this run (`-d extension=pdo_sqlite`).
3. Checks port `8000`; if another application is using it, switches to `8080` or `8088`.
4. Opens the application in the default browser and starts the built-in PHP server through `router.php`.
5. On the first request, the `data/suyum.sqlite` database is created and the Manisa sample data is loaded.

### Option 2: Terminal

On a system with PHP 8+ and the `pdo_sqlite` extension enabled:

```bash
git clone https://github.com/emir-celik/suyum-guvende.git
cd suyum-guvende
php -S localhost:8000 router.php
```

Then open `http://localhost:8000` in a browser.

### Option 3: Apache / XAMPP / WAMP / Laragon

Copy the project folder into `htdocs` or `www`. The `.htaccess` file in the root handles routing and protects sensitive folders. It also works in a subfolder (`http://localhost/su/`).

### Production settings (`.env`)

| Variable | Purpose |
| :--- | :--- |
| `APP_ENV=production` | Turns off on-screen verification codes and the default demo passwords |
| `SUYUM_SITE_URL` | Site address used in canonical, Open Graph and sitemap URLs |
| `SUYUM_AUTH_SECRET` | Key for session and code signatures |
| `SUYUM_MUNICIPALITY_PASSWORD`, `SUYUM_ADMIN_PASSWORD` | Passwords of the municipality and administrator accounts created at first setup |
| `SUYUM_ADMIN_USERNAME` | User name of the administrator account created at first setup; `admin` if not set |
| `SUYUM_ADMIN_EMAIL` | Real email of the administrator account; without it, no password reset code is sent |
| `SUYUM_DB_JOURNAL=DELETE` | SQLite journal mode for shared hosts that use a network disk |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | Verification emails |

Sample file: `env.ornek.txt`. If `APP_ENV` is not set, the site runs in development mode only when opened through `localhost`; production rules apply at any other address.

**Free shared hosting (e.g. InfinityFree):** `PUT`, `PATCH` and `DELETE` may be blocked; the interface sends them inside `POST` with the `X-HTTP-Method-Override` header. For email, use `SMTP_PORT=587` and `SMTP_SECURE=false` (STARTTLS).

**Temporary hosting from your own computer:** `yayinla.bat` starts the site in production mode and opens a temporary HTTPS address with Cloudflare Tunnel (`cloudflared` is required).

If staff passwords are not set in production, setup generates random ones; signing in with the default demo passwords is refused. Before going live, the draft texts on the `/kvkk` (data protection), `/gizlilik` (privacy) and `/kosullar` (terms) pages must be approved by a lawyer, and the data controller and contact details must be filled in.

### Rebuilding the stylesheet

No build step is needed to run the project. If the code uses a new Tailwind class, rebuild `assets/css/tailwind.min.css`:

```bash
npx tailwindcss@3.4.17 -c tools/tailwind.config.js -i tools/tailwind.css -o assets/css/tailwind.min.css --minify
```

---

## 3. Demo accounts and user roles

| Role (`Kullanici.Rol`) | Sign-in type | User name / email | Password | Permissions |
| :--- | :--- | :--- | :--- | :--- |
| **`vatandas`** (citizen) | Citizen sign-in | Created on the registration screen | Chosen by the user | View the map, create and delete leak reports, household analysis, rainwater harvesting and city scenarios |
| **`belediye`** (municipality) | Administrator / Municipality | `belediye` | `belediye123` | All citizen features plus the MASKİ panel, 4-stage report management, team assignment and district water balance updates |
| **`yonetici`** (administrator) | Administrator / Municipality | `admin` | `admin123` | Municipality permissions plus listing user accounts and managing roles and active status |

> **Note:** If SMTP settings are not defined in `.env` in a local environment, the system runs in **local demo mode** and shows the 6-digit verification code for registration and password reset on the screen.

---

## 4. System architecture

The application is a **single-page application (SPA) with a central REST API**:

```mermaid
flowchart LR
    UI["Browser SPA<br/>(index.php + Vanilla JS)"]
    RT["Router<br/>(router.php / .htaccess)"]
    API["REST API<br/>(api/index.php)"]
    AUTH["Identity & Security<br/>(includes/auth.php)"]
    CALC["Calculation Engine<br/>(includes/calculations.php)"]
    DB["Data Layer<br/>(includes/db.php)"]
    SQLITE[("SQLite WAL<br/>data/suyum.sqlite")]
    JSON[("Initial & Geographic Data<br/>water_data.json + public/*.geojson")]

    UI <-->|"Fetch JSON / HttpOnly cookie / SSE"| RT
    RT -->|"403 block: .env, .git/, data/, includes/, tools/, reports/"| RT
    RT -->|"/api/*"| API
    RT -->|"Static files & shell"| UI
    API --> AUTH
    API --> CALC
    API --> DB
    DB <--> SQLITE
    JSON -->|"First-run seed"| DB
    JSON -->|"Map boundaries"| UI
```

### Request lifecycle

1. **Entry point (`router.php` and `.htaccess`):**
   - Refuses requests for `.env`, `.htaccess`, `.git/`, `.claude/`, `data/`, `includes/`, `tools/`, `reports/`, `research_notes/`, `README.md`, `.bat` and `.pdf` with `403 Forbidden`. No file outside `assets/` and `public/` is served directly.
   - Passes requests that start with `/api` or have the form `api/index.php?route=...` to the central API.
   - Serves static files with cache headers; `includes/pages.php` produces `/sss`, `/metodoloji`, `/hakkinda`, `/kvkk`, `/gizlilik`, `/kosullar`, `robots.txt` and `sitemap.xml`. Unknown addresses return a real `404`.
2. **Client start (`assets/js/app.js`):**
   - The site is for members: without a session, the sign-in and registration screen is shown. A single `GET /bootstrap` request returns the session state and, if there is a session, the screen's data.
   - Module files, MapLibre and Chart.js load when their tab is opened. Libraries and the typeface are in `assets/vendor/`.
3. **Automatic schema setup and seed (`includes/db.php`):**
   - On its first call, `getDb()` opens `data/suyum.sqlite` and applies `PRAGMA foreign_keys = ON` and `PRAGMA journal_mode = WAL`.
   - If the database is empty, `initSchemaAndSeed()` creates the tables in a single **transaction** and writes the 17 districts, neighbourhoods, sample hourly household readings and initial leak points from `data/water_data.json`.
4. **Live telemetry stream (`GET /stream/telemetry`):**
   - Uses **Server-Sent Events (SSE)** (`text/event-stream`) to send a real-time simulation of the Gördes transmission line flow, Demirköprü Dam fill level, Yunusemre DMA pressure and MNF night flow to the interface.

---

## 5. Application modules

### 1) Sign-in, registration and verification (`assets/js/auth.js`)
- Handles citizen registration, the 6-digit email verification code (OTP), the forgotten password flow and municipality/MASKİ staff sign-in.
- Applies the light/dark theme preference (`suyum.theme`) in `<head>` before the page loads, which prevents a flash of unstyled content (FOUC).

### 2) Water map and leak reports (`assets/js/watermap.js`)
- Shows a colour street map on **MapLibre GL JS**: **OpenFreeMap Liberty** in the light theme and **VersaTiles Colorful Dark** in the dark theme (OpenStreetMap data, no key required; `assets/js/basemap.js`). The `public/manisa-mask.geojson` (mask outside Manisa) and `manisa-districts.geojson` (17 district boundaries) layers are drawn on top.
- `tools/update-osm-water.php` downloads OpenStreetMap fountain and water tank records to `data/osm_water_points.json`; this file is not currently shown on the map.
- Demonstration reports and outages installed at setup are labelled **Örnek kayıt** (sample record) on the map.
- **7 category filters:** all, reports, water outages, faults, fountains, water tanks and rainwater.
- **Reports with a location:** Citizens pick a point on the map and add the neighbourhood, street, description, severity (`low`, `medium`, `high`) and up to 3 photos (`JPEG/PNG/WebP`). They follow the stage of a report in the **İhbarlarım** (My reports) tab. Only the owner or the municipality can delete a report or see its photos.

### 3) Household tracking: AquaGuard (`assets/js/aquaguard.js`)
- Contains 4 household profiles that simulate smart water meter (AMI) data (e.g. the *cistern leak* scenario).
- Sending an **elderly care** notification requires the user's explicit consent, which can be withdrawn; consent is stored with a timestamp in the `RizaKaydi` table.
- Compares the hourly consumption curve with a normal profile in Chart.js. When the MNF threshold is exceeded, it raises a leak warning and calculates daily and monthly loss in litres.

### 4) Rainwater harvesting: RainSave (`assets/js/rainsave.js`)
- Offers building presets (*detached house*, *villa*, *apartment block*, *greenhouse / farming*), 4 roof materials and 4 usage scenarios (*garden watering*, *toilet cistern*, *cleaning and laundry*, *mixed use*).
- Calculates monthly stored and overflowing water from Manisa's 12-month rainfall averages; the result can be saved to the `HasatSimulasyonu` table.

### 5) City scenarios: AquaCity (`assets/js/aquacity.js`)
- Uses network pressure reduction (`0–2 bar`), rainwater harvesting adoption (`0–100%`) and smart meter coverage (`0–100%`) to simulate the water saved across Manisa, its ratio to active dam volume, energy/budget/carbon savings and the estimated payback time in months.
- Includes 3 ready-made policy packages for quick comparison: **Quick Start (`quick`)**, **Drought Action Plan (`drought`)** and **Smart City 2030 (`smart2030`)**.

### 6) Municipality / MASKİ operations panel (`assets/js/admin.js`)
- Opens only in municipality and administrator sessions.
- Manages leak reports from the field through a **4-stage process**:
  1. *Report received* (`received`)
  2. *Team dispatched* (`reviewing`)
  3. *Repair in progress* (`reviewing`)
  4. *Fault fixed* (`resolved`)
- Stage names, task lists and ready-made notes are kept in one file (`assets/js/stages.js`); the management, map and My reports screens use the same definition. Completed steps are written to the `stage_checks` field.
- Each stage change records the assigned field team, the operation note, the staff member and a timestamp in the `stage_history` field. Supplied/measured water by district and user accounts are also updated from this panel. The **Denetim & Kullanım** (Audit & usage) tab shows the usage funnel from daily counters (`UrunOlayi`) that hold no personal data.

---

## 6. Mathematical models and algorithms

All core formulas are defined on the server in `includes/calculations.php`. While a slider moves, the client calculates an instant preview; for saving and verification, the PHP functions on the server are the single *source of truth*.

### A. Water balance and loss risk classes
- $\text{Water Loss} = \max(0,\ \text{Supplied} - \text{Measured})$
- $\text{Loss Rate (\%)} = \left(\frac{\text{Water Loss}}{\text{Supplied}}\right) \times 100$
- **Risk thresholds (`classifyLossRisk`):**
  - `>= 16.0%` → **High risk (`high`)**
  - `14.0% – 15.99%` → **Medium risk (`medium`)**
  - `< 14.0%` → **Low risk (`low`)**

### B. Minimum night flow (MNF) leak detection (`detectNightLeak`)
1. Selects the household's hourly readings in the **`02:00 <= hour < 05:00`** window, when human consumption is lowest.
2. If the window has **at least 2 readings** and **all of them are above the `5.0 L/hour` threshold**, a continuous flow (`continuous_flow`) is detected and `suspected = true` is returned. (A single use of water at night does not cause a false alarm.)

### C. Rainwater harvesting (`calculateRainHarvest`)
- $1\text{ mm}$ of rain leaves $1\text{ litre}$ of water on a $1\text{ m}^2$ surface:
  $$\text{Harvestable (L)} = \text{Roof Area (m}^2\text{)} \times \text{Rainfall (mm)} \times C_{\text{runoff}}$$
- **Runoff coefficients ($C_{\text{runoff}}$):** Metal/sheet `0.95` · Tile/concrete `0.90` · Gravel/terrace `0.75` · Green roof `0.50`
- $\text{Stored (L)} = \min(\text{Harvestable},\ \text{Tank Capacity})$
- $\text{Overflow (L)} = \text{Harvestable} - \text{Stored}$
- $\text{Financial Saving (TL)} = \left(\frac{\text{Stored}}{1000}\right) \times 35\text{ TL/m}^3$

### D. Water–energy–carbon (nexus) chain (`calculateNexus`)
- **Treatment and pumping energy per unit:** `0.68 kWh / m³`
- **Electricity unit cost:** `4.25 TL / kWh`
- **Carbon emission factor:** `0.442 kg CO₂ / kWh`
- **Water unit value:** `35 TL / m³`

### E. City-scale policy scenarios (`calculateScenario`)
Based on an annual network loss of `18,500,000 m³` across Manisa, `420,000` homes in total and an annual active dam volume of `35,000,000 m³`:
- **Pressure management gain:** The base loss falls by `3.2%` for each `0.1 bar` of pressure reduction.
- **Rainwater harvesting gain:** An average of `18.5 m³` of extra supply per year for each participating roof.
- **Smart meter gain:** The base loss falls by `16%` at `100%` coverage.

---

## 7. Database structure and ER diagram

The database runs on **SQLite (`data/suyum.sqlite`)**. `WAL` (write-ahead logging) mode is on for concurrent read/write performance, and `PRAGMA foreign_keys = ON` is set for referential integrity. Table and column names are in Turkish.

```mermaid
erDiagram
    Kullanici ||--o{ DogrulamaKodu : "ON DELETE CASCADE"
    Kullanici |o--o{ leak_reports : "GuncelleyenId (logical FK)"
    Ilce ||--o{ Mahalle : "IlceId"
    Mahalle ||--o{ HaneTuketim : "MahalleId"
    Mahalle ||--o{ HasatSimulasyonu : "MahalleId"
    Mahalle |o--o{ leak_reports : "MahalleId (logical FK)"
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

### Main data integrity constraints
- **`Ilce` (district):** `CHECK (OlculenM3 <= VerilenM3)` stops measured water from exceeding supplied water at database level.
- **`Mahalle` (neighbourhood):** `UNIQUE (IlceId, Ad)` prevents duplicate neighbourhoods in one district while allowing the same name in different districts; `CHECK` constraints validate latitude and longitude.
- **`HaneTuketim` (household consumption):** The `UNIQUE (HaneNo, Zaman)` constraint and `ON CONFLICT(HaneNo, Zaman) DO UPDATE` (upsert) cleanly update duplicate meter data for the same hour.
- **`DogrulamaKodu` (verification code) and `KacakFotograf` (leak photo):** With `ON DELETE CASCADE`, deleting a user or report also deletes its codes and photos, leaving no orphan records.
- **`leak_reports`:** `MahalleId` and `GuncelleyenId` are nullable **logical foreign keys** without a physical `REFERENCES` constraint; the application layer (`api/index.php`) fills them in. `ensureLeakReportStageColumns()` adds the `stage`, `assigned_team`, `stage_note` and `stage_history` columns to existing databases.

---

## 8. Security and authentication

- **Password policy and hashing:** Citizen passwords need at least 8 characters, one letter and one digit. Municipality and administrator passwords also require upper and lower case letters, a digit and a special character (`isValidPassword`). Passwords are stored salted with `password_hash(..., PASSWORD_DEFAULT)` (bcrypt).
- **6-digit OTP verification:** Codes generated with `random_int(100000, 999999)` are stored as an `HMAC-SHA256` digest (`KodOzeti`), not as plain text. They are valid for 10 minutes and allow at most 5 wrong attempts.
- **Session cookie:** After sign-in, a session signed with `HMAC-SHA256` and valid for 24 hours is kept in an `HttpOnly; SameSite=Lax` cookie (`Secure` over HTTPS); JavaScript cannot read it. Write requests made with the cookie must carry the `X-Requested-With: SuyumGuvende` header.
- **Rate limits and uniform responses:** Registration, sign-in, sending and verifying codes, and submitting reports are limited (`429`). Responses do not reveal whether an email is registered.
- **Session revocation:** Every request checks the account in the database; old sessions end when the account is deactivated or deleted or its password changes, and role changes apply immediately.
- **Email abuse:** There is an hourly limit per recipient and a daily limit across the site; notification emails to relatives cannot contain web addresses.
- **Uploaded photos:** The file's content is checked to confirm that it really is JPEG, PNG or WebP.
- **Membership requirement:** All API endpoints except `/auth/*`, `/bootstrap`, `/health` and `/analytics/event` require a session (`401`). Information and data protection pages are open to everyone.
- **Ownership checks:** Notifications to relatives and household readings are available only to their owner or the municipality.
- **Security headers:** `Content-Security-Policy` with a nonce, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy` and, over HTTPS, `Strict-Transport-Security` (`includes/site.php`).
- **Authorisation and report deletion:** Municipality actions are protected by `requireAuthUser(true)`. Citizens can delete only reports opened from their own account.
- **SQL injection and XSS prevention:** All SQL queries use PDO `prepare()` with parameters, dynamic text in the interface goes through the `esc()` HTML escaping function, and API responses carry the `X-Content-Type-Options: nosniff` header.

---

## 9. REST API endpoints

All endpoints return JSON through `api/index.php?route=/...` or `/api/...`:

| Group | Method and path | Description |
| :--- | :--- | :--- |
| **Health** | `GET /health`, `GET /ready` | Service status check |
| **Identity** | `POST /auth/register`, `/auth/verify-email`, `/auth/resend-code` | Citizen registration and 6-digit email verification |
| **Session** | `POST /auth/login`, `/auth/municipality`, `/auth/forgot-password`, `/auth/reset-password`, `/auth/logout`, `GET /auth/me` | Sign-in, password reset and active session check |
| **Startup** | `GET /bootstrap` | Session state and startup data in one response |
| **User management** | `GET /auth/admin/users`, `PATCH /auth/admin/users/{id}`, `DELETE /auth/admin/users/{id}` | List users, update role/active status and delete (Municipality/Administrator) |
| **Water balance** | `GET /water-balance`, `PATCH /water-balance/{district}`, `GET /water-balance/neighborhoods` | Read and update the water balance by province/district |
| **Map and geography** | `GET /districts`, `/neighborhoods`, `/map-points`, `/geo/districts`, `/geo/neighborhoods` | District/neighbourhood data, map points and GeoJSON boundaries |
| **Rainfall** | `GET /rainfall`, `GET /rainfall/forecast` | 12-month rainfall averages for Manisa and a 7-day forecast |
| **Household and telemetry** | `GET /households/{id}`, `GET/POST /households/{id}/readings`, `GET /households/{id}/night-leak`, `GET /stream/telemetry` | Hourly meter readings, MNF night leak analysis and SSE live telemetry |
| **Calculation and records** | `POST /calc/water-balance`, `/calc/rain-harvest`, `/calc/nexus`, `/calc/scenario`, `GET/POST /harvest-simulations` | Server-side calculation services and rainwater harvesting records |
| **Consent and notifications** | `GET/POST /consents/elder`, `GET/POST /elder-notifications`, `PATCH /elder-notifications/{id}/feedback` | Explicit consent record and notifications to relatives |
| **Usage measurement** | `POST /analytics/event`, `GET /admin/funnel` | Counters without personal data and the municipality summary |
| **Leak reports** | `GET/POST /leak-reports`, `GET /leak-reports/{id}/photos`, `PATCH /leak-reports/{id}`, `DELETE /leak-reports/{id}` | Create reports, view photos, 4-stage updates and deletion |

---

## 10. Project structure

```text
suyum-guvende/
├── başlat.bat                  # One-click launcher for Windows that finds PHP automatically
├── index.php                   # Main SPA shell
├── router.php                  # Router and folder protection for the built-in PHP server
├── .htaccess                   # Routing and security rules for Apache / XAMPP
├── api/
│   └── index.php               # Central REST API endpoints and SSE telemetry stream
├── includes/
│   ├── db.php                  # SQLite connection (WAL), table schema and automatic seed
│   ├── auth.php                # Password, session cookie, OTP, rate limit and consent functions
│   ├── calculations.php        # Water balance, MNF, rainwater, nexus and scenario models
│   ├── site.php                # Page headers, SEO tags and security headers
│   ├── pages.php               # FAQ, methodology, legal pages, 404, robots and sitemap
│   └── mailer.php              # .env reader and socket-based SMTP mail sender
├── assets/
│   ├── css/style.css           # Light/dark theme variables and custom map/interface styles
│   ├── css/tailwind.min.css    # Compiled Tailwind classes
│   ├── vendor/                 # MapLibre, Chart.js, Lucide and the typeface (local)
│   └── js/
│       ├── api.js              # Fetch wrapper, session/theme management, XSS and chart helpers
│       ├── auth.js             # Sign-in, registration, 6-digit code and password reset screen
│       ├── basemap.js          # Shared MapLibre base map
│       ├── mapicons.js         # Map icon set, cluster rings and district labels
│       ├── watermap.js         # Water map, report list and GeoJSON layers
│       ├── aquaguard.js        # Household smart meter profiles and night leak (MNF) analysis
│       ├── aquacity.js         # City-scale water/energy/carbon saving simulator for Manisa
│       ├── rainsave.js         # Rainwater harvesting calculator by roof and tank
│       ├── admin.js            # MASKİ 4-stage report operations and management panel
│       └── app.js              # Main application state, parallel data loading and tab management
├── data/
│   ├── water_data.json         # Manisa's 17 districts, neighbourhoods, rainfall and initial map data
│   ├── osm_water_points.json   # OpenStreetMap fountains and water structures (ODbL)
│   └── suyum.sqlite            # SQLite database created on first run (gitignored)
├── tools/
│   ├── tailwind.config.js      # Style build settings (with tailwind.css)
│   └── update-osm-water.php    # Refreshes fountain/tank data from OpenStreetMap
└── public/
    ├── favicon.svg             # Application icon
    ├── images/                 # Background images
    ├── manisa-districts.geojson
    ├── manisa-mask.geojson
    └── manisa-neighborhoods.geojson
```

---

<a id="turkce"></a>

# SuyumGüvende — Manisa Akıllı Su Yönetim ve Tasarruf Platformu

[English](#suyumgüvende--smart-water-management-and-saving-platform-for-manisa) | **Türkçe**

**SuyumGüvende**, Manisa ili (17 ilçe ve mahalleleri) için geliştirilmiş; şebeke kayıp-kaçaklarını coğrafi harita üzerinde izleyen, hane içi gizli su sızıntılarını akıllı sayaç verileriyle tespit eden, yağmur suyu hasadı ve şehir ölçeğinde tasarruf senaryoları sunan web tabanlı bir **Akıllı Su Yönetim Platformu**dur.

Harici bir framework veya ağır bağımlılık gerektirmeden **HTML5 + Tailwind CSS + Vanilla JavaScript (SPA) + PHP 8 + SQLite** mimarisiyle çalışır; ilk çalıştırmada veritabanı şemasını ve başlangıç verilerini otomatik olarak kurar.

---

## İçindekiler

1. [Çözdüğü Temel Problemler](#1-çözdüğü-temel-problemler)
2. [Hızlı Kurulum ve Çalıştırma (`başlat.bat`)](#2-hızlı-kurulum-ve-çalıştırma-başlatbat)
3. [Demo Hesaplar ve Kullanıcı Rolleri](#3-demo-hesaplar-ve-kullanıcı-rolleri)
4. [Sistem Mimarisi ve Çalışma Mantığı](#4-sistem-mimarisi-ve-çalışma-mantığı)
5. [Uygulama Modülleri ve İşleyişi](#5-uygulama-modülleri-ve-i̇şleyişi)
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

Proje klasörünü `htdocs` veya `www` dizinine kopyalayın. Kök dizindeki `.htaccess` dosyası yönlendirmeyi ve hassas dizin korumasını otomatik olarak üstlenir. Alt klasörde (`http://localhost/su/`) de çalışır.

### Yayın Ortamı Ayarları (`.env`)

| Değişken | Ne işe yarar |
| :--- | :--- |
| `APP_ENV=production` | Ekranda doğrulama kodu gösterimini ve varsayılan demo şifrelerini kapatır |
| `SUYUM_SITE_URL` | Canonical, Open Graph ve sitemap adreslerinde kullanılan site adresi |
| `SUYUM_AUTH_SECRET` | Oturum ve kod imzalarının anahtarı |
| `SUYUM_MUNICIPALITY_PASSWORD`, `SUYUM_ADMIN_PASSWORD` | İlk kurulumda oluşan belediye ve yönetici hesaplarının şifresi |
| `SUYUM_ADMIN_USERNAME` | İlk kurulumda oluşan yönetici hesabının kullanıcı adı; yazılmazsa `admin` |
| `SUYUM_ADMIN_EMAIL` | Yönetici hesabının gerçek e-postası; yazılmazsa şifre sıfırlama kodu gönderilmez |
| `SUYUM_DB_JOURNAL=DELETE` | Ağ diski kullanan paylaşımlı sunucular için SQLite günlük modu |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | Doğrulama e-postaları |

Örnek dosya: `env.ornek.txt`. `APP_ENV` yazılmazsa site yalnızca `localhost` üzerinden açıldığında geliştirme modunda çalışır, başka her adreste yayın kuralları geçerlidir.

**Ücretsiz paylaşımlı sunucu (ör. InfinityFree):** `PUT`, `PATCH` ve `DELETE` engelli olabilir; arayüz bunları `X-HTTP-Method-Override` başlığıyla `POST` içinde gönderir. E-posta için `SMTP_PORT=587` ve `SMTP_SECURE=false` (STARTTLS) kullanılır.

**Kendi bilgisayarından geçici yayın:** `yayinla.bat`, siteyi yayın modunda başlatıp Cloudflare Tunnel ile geçici bir HTTPS adresi açar (`cloudflared` gerekir).

Üretimde personel şifreleri tanımlanmazsa kurulum rastgele şifre üretir; varsayılan demo şifreleriyle giriş reddedilir. Yayından önce `/kvkk`, `/gizlilik` ve `/kosullar` sayfalarındaki taslak metinler hukukçu onayından geçmeli, veri sorumlusu ve iletişim bilgileri doldurulmalıdır.

### Stil Dosyasını Yeniden Üretme

Çalıştırmak için derleme gerekmez. Kodda yeni bir Tailwind sınıfı kullanılırsa `assets/css/tailwind.min.css` yeniden üretilir:

```bash
npx tailwindcss@3.4.17 -c tools/tailwind.config.js -i tools/tailwind.css -o assets/css/tailwind.min.css --minify
```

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

    UI <-->|"Fetch JSON / HttpOnly çerez / SSE"| RT
    RT -->|"403 Engeli: .env, .git/, data/, includes/, tools/, reports/"| RT
    RT -->|"/api/*"| API
    RT -->|"Statik & Kabuk"| UI
    API --> AUTH
    API --> CALC
    API --> DB
    DB <--> SQLITE
    JSON -->|"İlk Kurulum Seed"| DB
    JSON -->|"Harita Sınırları"| UI
```

### İstek Yaşam Döngüsü (Request Lifecycle)

1. **Giriş Kapısı (`router.php` & `.htaccess`):**
   - `.env`, `.htaccess`, `.git/`, `.claude/`, `data/`, `includes/`, `tools/`, `reports/`, `research_notes/`, `README.md`, `.bat` ve `.pdf` isteklerini `403 Forbidden` ile reddeder. `assets/` ve `public/` dışındaki hiçbir dosya doğrudan sunulmaz.
   - `/api` ile başlayan veya `api/index.php?route=...` biçimindeki istekleri merkezi API'ye iletir.
   - Statik dosyaları önbellek başlıklarıyla sunar; `/sss`, `/metodoloji`, `/hakkinda`, `/kvkk`, `/gizlilik`, `/kosullar`, `robots.txt` ve `sitemap.xml` yanıtlarını `includes/pages.php` üretir. Bilinmeyen adresler gerçek `404` döner.
2. **İstemci Başlatma (`assets/js/app.js`):**
   - Site üyelere açıktır: oturum yoksa giriş / kayıt ekranı gösterilir. Tek bir `GET /bootstrap` isteği oturum durumunu, oturum varsa ekranın verilerini de getirir.
   - Modül dosyaları, MapLibre ve Chart.js ilgili sekme açıldığında yüklenir. Kütüphaneler ve yazı tipi `assets/vendor/` içindedir.
3. **Otomatik Şema Kurulumu ve Seed (`includes/db.php`):**
   - `getDb()` ilk çağrıldığında `data/suyum.sqlite` bağlantısını açar, `PRAGMA foreign_keys = ON` ve `PRAGMA journal_mode = WAL` ayarlarını etkinleştirir.
   - Veritabanı boşsa `initSchemaAndSeed()` tek bir **transaction** içinde tabloları oluşturur ve `data/water_data.json` içindeki 17 ilçe, mahalleler, örnek hane saatlik ölçümleri ile başlangıç kaçak noktalarını tablolara yazar.
4. **Canlı Telemetri Akışı (`GET /stream/telemetry`):**
   - **Server-Sent Events (SSE)** (`text/event-stream`) protokolüyle Gördes İletim Hattı debisi, Demirköprü Barajı doluluk oranı, Yunusemre DMA basıncı ve MNF gece debisi verilerini gerçek zamanlı akış simülasyonu olarak arayüze taşır.

---

## 5. Uygulama Modülleri ve İşleyişi

### 1) Giriş, Kayıt ve Doğrulama (`assets/js/auth.js`)
- Vatandaş kaydı, 6 haneli e-posta doğrulama kodu (OTP), şifremi unuttum akışı ve Belediye/MASKİ personel girişini yönetir.
- Açık/koyu tema tercihi (`suyum.theme`) sayfa yüklenmeden önce `<head>` içinde uygulanarak ekran parlaması (FOUC) önlenir.

### 2) Su Haritası ve Kaçak İhbarı (`assets/js/watermap.js`)
- **MapLibre GL JS** üzerinde renkli sokak haritası kullanılır: açık temada **OpenFreeMap Liberty**, koyu temada **VersaTiles Colorful Dark** (OpenStreetMap verisi, anahtar gerektirmez; `assets/js/basemap.js`). Üzerine `public/manisa-mask.geojson` (Manisa dışı maskeleme) ve `manisa-districts.geojson` (17 ilçe sınırı) katmanları çizilir.
- `tools/update-osm-water.php` OpenStreetMap çeşme/depo kayıtlarını `data/osm_water_points.json` dosyasına indirir; bu dosya şu an haritada gösterilmez.
- Kurulumla gelen tanıtım ihbarları ve kesintileri haritada **Örnek kayıt** olarak etiketlenir.
- **7 Kategori Filtresi:** Tümü, İhbarlar, Su Kesintileri, Arızalar, Çeşmeler, Su Depoları ve Yağmur Suyu.
- **Konumlu İhbar Oluşturma:** Vatandaş haritadan nokta seçip mahalle, sokak, açıklama, önem derecesi (`low`, `medium`, `high`) ve en fazla 3 fotoğraf (`JPEG/PNG/WebP`) ekleyerek ihbar açabilir. İhbarın aşaması **İhbarlarım** sekmesinden izlenir. İhbarı yalnızca sahibi veya belediye silebilir; fotoğrafları da yalnızca onlar görür.

### 3) Hane Takibi — AquaGuard (`assets/js/aquaguard.js`)
- Akıllı su sayacı (AMI) verilerini simüle eden 4 farklı hane profili içerir (ör. *Rezervuar Sızıntısı* senaryosu).
- **Yaşlı Bakım** bildirimi göndermek için kullanıcının geri alınabilir açık rızası gerekir; rıza `RizaKaydi` tablosunda zaman damgasıyla tutulur.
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
  1. *İhbar alındı* (`received`)
  2. *Ekip yönlendirildi* (`reviewing`)
  3. *Onarım sürüyor* (`reviewing`)
  4. *Arıza giderildi* (`resolved`)
- Aşama adları, yapılacaklar listesi ve hazır notlar tek dosyada (`assets/js/stages.js`) durur; yönetim, harita ve İhbarlarım ekranları aynı tanımı kullanır. İşaretlenen adımlar `stage_checks` alanına yazılır.
- Her aşama geçişinde atanan saha ekibi, operasyon notu, işlemi yapan yetkili ve zaman damgası `stage_history` alanında kayıt altına alınır. Ayrıca ilçe bazlı verilen/ölçülen su miktarları ve kullanıcı hesapları bu panelden güncellenir. **Denetim & Kullanım** sekmesi, kişisel veri içermeyen günlük sayaçlardan (`UrunOlayi`) kullanım hunisini gösterir.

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

- **Parola Politikası ve Hashleme:** Vatandaş şifresi en az 8 karakter, bir harf ve bir rakam içerir. Belediye ve yönetici şifrelerinde büyük/küçük harf, rakam ve özel karakter zorunludur (`isValidPassword`). Parolalar `password_hash(..., PASSWORD_DEFAULT)` (bcrypt) ile tuzlanarak saklanır.
- **6 Haneli OTP Doğrulama:** `random_int(100000, 999999)` ile üretilen kodlar veritabanında düz metin olarak değil, `HMAC-SHA256` özeti (`KodOzeti`) olarak tutulur; 10 dakika geçerlilik süresi ve en fazla 5 hatalı deneme sınırı vardır.
- **Oturum Çerezi:** Giriş sonrasında 24 saat geçerli, `HMAC-SHA256` imzalı oturum `HttpOnly; SameSite=Lax` (HTTPS'te `Secure`) çerezinde tutulur; JavaScript okuyamaz. Çerezle yapılan yazma isteklerinde `X-Requested-With: SuyumGuvende` başlığı aranır.
- **Hız Sınırı ve Tek Tip Yanıt:** Kayıt, giriş, kod gönderme/doğrulama ve ihbar gönderme sınırlıdır (`429`). Yanıtlar bir e-postanın kayıtlı olup olmadığını açıklamaz.
- **Oturum İptali:** Her istekte hesap veritabanından doğrulanır; hesap pasifleşince, silinince veya şifre değişince eski oturumlar düşer, rol değişikliği hemen geçerli olur.
- **E-posta Kötüye Kullanımı:** Alıcı başına saatlik, site genelinde günlük e-posta tavanı vardır; yakın bildirimi e-postasında internet adresi kullanılamaz.
- **Yüklenen Fotoğraflar:** Dosyanın gerçekten JPEG, PNG veya WebP olduğu içeriğinden doğrulanır.
- **Üyelik Zorunluluğu:** `/auth/*`, `/bootstrap`, `/health` ve `/analytics/event` dışındaki tüm API uçları oturum ister (`401`). Bilgi ve KVKK sayfaları herkese açıktır.
- **Sahiplik Kontrolü:** Yakın bildirimleri ve hane ölçümleri yalnızca sahibine veya belediyeye açıktır.
- **Güvenlik Başlıkları:** Nonce kullanan `Content-Security-Policy`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy` ve HTTPS'te `Strict-Transport-Security` (`includes/site.php`).
- **Yetkilendirme ve İhbar Silme Koruması:** Belediye işlemleri `requireAuthUser(true)` ile korunur. Vatandaş yalnızca kendi hesabından açtığı ihbarı silebilir.
- **SQL Injection & XSS Önlemleri:** Tüm SQL sorgularında PDO `prepare()` parametreli sorgular, arayüzde dinamik metinlerde `esc()` HTML kaçış fonksiyonu ve API yanıtlarında `X-Content-Type-Options: nosniff` başlığı kullanılır.

---

## 9. REST API Uç Noktaları

Tüm uç noktalar `api/index.php?route=/...` veya `/api/...` üzerinden JSON yanıt döner:

| Grup | Metot & Yol | Açıklama |
| :--- | :--- | :--- |
| **Sağlık** | `GET /health`, `GET /ready` | Servis durum kontrolü |
| **Kimlik** | `POST /auth/register`, `/auth/verify-email`, `/auth/resend-code` | Vatandaş kaydı ve 6 haneli e-posta doğrulaması |
| **Oturum** | `POST /auth/login`, `/auth/municipality`, `/auth/forgot-password`, `/auth/reset-password`, `/auth/logout`, `GET /auth/me` | Giriş, şifre sıfırlama ve aktif oturum doğrulama |
| **Açılış** | `GET /bootstrap` | Oturum durumu ve açılış verileri tek yanıtta |
| **Kullanıcı Yönetimi** | `GET /auth/admin/users`, `PATCH /auth/admin/users/{id}`, `DELETE /auth/admin/users/{id}` | Kullanıcı listeleme, rol/aktiflik güncelleme ve silme (Belediye/Yönetici) |
| **Su Dengesi** | `GET /water-balance`, `PATCH /water-balance/{district}`, `GET /water-balance/neighborhoods` | İl/ilçe bazlı su dengesi okuma ve güncelleme |
| **Harita & Coğrafya** | `GET /districts`, `/neighborhoods`, `/map-points`, `/geo/districts`, `/geo/neighborhoods` | İlçe/mahalle verileri, harita noktaları ve GeoJSON sınırları |
| **Yağış** | `GET /rainfall`, `GET /rainfall/forecast` | Manisa 12 aylık yağış ortalamaları ve 7 günlük tahmin |
| **Hane & Telemetri** | `GET /households/{id}`, `GET/POST /households/{id}/readings`, `GET /households/{id}/night-leak`, `GET /stream/telemetry` | Saatlik sayaç ölçümleri, MNF gece kaçağı analizi ve SSE canlı telemetri |
| **Hesaplama & Kayıt** | `POST /calc/water-balance`, `/calc/rain-harvest`, `/calc/nexus`, `/calc/scenario`, `GET/POST /harvest-simulations` | Sunucu taraflı hesaplama servisleri ve yağmur hasadı kayıtları |
| **Rıza & Yakın Bildirimi** | `GET/POST /consents/elder`, `GET/POST /elder-notifications`, `PATCH /elder-notifications/{id}/feedback` | Açık rıza kaydı ve yakına bildirim |
| **Kullanım Ölçümü** | `POST /analytics/event`, `GET /admin/funnel` | Kişisel veri içermeyen sayaçlar ve belediye özeti |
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
│   ├── db.php                  # SQLite bağlantısı (WAL), tablo şeması ve otomatik seed
│   ├── auth.php                # Parola, oturum çerezi, OTP, hız sınırı ve rıza fonksiyonları
│   ├── calculations.php        # Su dengesi, MNF, yağmur hasadı, Nexus ve senaryo modelleri
│   ├── site.php                # Sayfa başlıkları, SEO etiketleri ve güvenlik başlıkları
│   ├── pages.php               # SSS, metodoloji, yasal sayfalar, 404, robots ve sitemap
│   └── mailer.php              # .env okuyucu ve soket tabanlı SMTP e-posta gönderici
├── assets/
│   ├── css/style.css           # Açık/koyu tema değişkenleri ve özel harita/arayüz stilleri
│   ├── css/tailwind.min.css    # Derlenmiş Tailwind sınıfları
│   ├── vendor/                 # MapLibre, Chart.js, Lucide ve yazı tipi (yerel)
│   └── js/
│       ├── api.js              # Fetch sarmalayıcı, oturum/tema yönetimi, XSS ve Chart yardımcıları
│       ├── auth.js             # Giriş, kayıt, 6 haneli kod doğrulama ve şifre sıfırlama ekranı
│       ├── basemap.js          # MapLibre ortak harita altlığı
│       ├── mapicons.js         # Haritanın ikon seti, küme halkaları ve ilçe etiketleri
│       ├── watermap.js         # Su haritası, ihbar listesi ve GeoJSON katmanları
│       ├── aquaguard.js        # Hane akıllı sayaç profilleri ve gece kaçağı (MNF) analizi
│       ├── aquacity.js         # Manisa şehir ölçeği su/enerji/karbon tasarruf simülatörü
│       ├── rainsave.js         # Çatı ve depo bazlı yağmur suyu hasadı hesaplayıcı
│       ├── admin.js            # MASKİ 4 aşamalı ihbar operasyon ve yönetim paneli
│       └── app.js              # Ana uygulama durumu, paralel veri yükleme ve sekme yönetimi
├── data/
│   ├── water_data.json         # Manisa 17 ilçe, mahalle, yağış ve başlangıç harita verileri
│   ├── osm_water_points.json   # OpenStreetMap çeşme ve su yapıları (ODbL)
│   └── suyum.sqlite            # İlk çalıştırmada otomatik oluşan SQLite veritabanı (gitignore)
├── tools/
│   ├── tailwind.config.js      # Stil derleme ayarı (tailwind.css ile)
│   └── update-osm-water.php    # Çeşme/depo verisini OpenStreetMap'ten yeniler
└── public/
    ├── favicon.svg             # Uygulama ikonu
    ├── images/                 # Arka plan görselleri
    ├── manisa-districts.geojson
    ├── manisa-mask.geojson
    └── manisa-neighborhoods.geojson
```
