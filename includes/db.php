<?php
declare(strict_types=1);

require_once __DIR__ . '/calculations.php';

function loadWaterData(): array
{
    static $cache = null;
    if ($cache !== null) {
        return $cache;
    }
    $path = dirname(__DIR__) . '/data/water_data.json';
    $raw = file_get_contents($path);
    $cache = json_decode($raw ?: '{}', true) ?: [];
    return $cache;
}

function getDb(): PDO
{
    static $pdo = null;
    if ($pdo !== null) {
        return $pdo;
    }

    $dataDir = dirname(__DIR__) . '/data';
    if (!is_dir($dataDir)) {
        mkdir($dataDir, 0775, true);
    }

    $dbPath = $dataDir . '/suyum.sqlite';
    $pdo = new PDO('sqlite:' . $dbPath, null, null, [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
    ]);
    $pdo->exec('PRAGMA foreign_keys = ON;');
    $pdo->exec('PRAGMA journal_mode = WAL;');

    initSchemaAndSeed($pdo);
    return $pdo;
}

function ensureLeakReportStageColumns(PDO $pdo): void
{
    $tbl = $pdo->query("SELECT name FROM sqlite_master WHERE type='table' AND name='leak_reports'")->fetchColumn();
    if (!$tbl) {
        return;
    }
    $cols = array_column($pdo->query('PRAGMA table_info(leak_reports)')->fetchAll(), 'name');
    if (!in_array('stage', $cols, true)) {
        $pdo->exec("ALTER TABLE leak_reports ADD COLUMN stage INTEGER NOT NULL DEFAULT 1");
    }
    if (!in_array('assigned_team', $cols, true)) {
        $pdo->exec("ALTER TABLE leak_reports ADD COLUMN assigned_team TEXT");
    }
    if (!in_array('stage_note', $cols, true)) {
        $pdo->exec("ALTER TABLE leak_reports ADD COLUMN stage_note TEXT");
    }
    if (!in_array('stage_history', $cols, true)) {
        $pdo->exec("ALTER TABLE leak_reports ADD COLUMN stage_history TEXT");
    }
}

function ensureCostModuleTables(PDO $pdo): void
{
    $pdo->exec("
        CREATE TABLE IF NOT EXISTS MaliyetSenaryosu (
            SenaryoId INTEGER PRIMARY KEY AUTOINCREMENT,
            Ad TEXT NOT NULL,
            DonemTuru TEXT NOT NULL CHECK (DonemTuru IN ('aylik','yillik')),
            Kapsam TEXT NOT NULL DEFAULT 'Manisa Geneli',
            UretilenM3 REAL NOT NULL CHECK (UretilenM3 > 0),
            FaturalananM3 REAL NOT NULL CHECK (FaturalananM3 > 0 AND FaturalananM3 <= UretilenM3),
            EnerjiModu TEXT NOT NULL CHECK (EnerjiModu IN ('fizik','fatura')),
            ParametreJson TEXT NOT NULL,
            SonucJson TEXT NOT NULL,
            KaynakNotu TEXT,
            OlusturanId INTEGER REFERENCES Kullanici (KullaniciId) ON DELETE SET NULL,
            OlusturmaTarihi TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_maliyet_senaryo_tarih ON MaliyetSenaryosu (OlusturmaTarihi DESC);

        CREATE TABLE IF NOT EXISTS TarifeAyar (
            AyarId INTEGER PRIMARY KEY AUTOINCREMENT,
            AboneGrubu TEXT NOT NULL UNIQUE CHECK (AboneGrubu IN ('mesken','isyeri','kirsal')),
            Kademe1Sinir REAL NOT NULL DEFAULT 12,
            Kademe2Sinir REAL NOT NULL DEFAULT 22,
            Kademe1Fiyat REAL NOT NULL DEFAULT 0,
            Kademe2Fiyat REAL NOT NULL DEFAULT 0,
            Kademe3Fiyat REAL NOT NULL DEFAULT 0,
            AtiksuOrani REAL NOT NULL DEFAULT 0.50,
            CtvBirim REAL NOT NULL DEFAULT 4.00,
            SuKdvOrani REAL NOT NULL DEFAULT 0.01,
            AtiksuKdvOrani REAL NOT NULL DEFAULT 0.10,
            KademeModu TEXT NOT NULL DEFAULT 'dilimli' CHECK (KademeModu IN ('dilimli','tek_kademe')),
            KaynakNotu TEXT NOT NULL DEFAULT 'Güncel birim fiyatlar MASKİ Genel Kurul karar tutanağından girilmelidir.',
            GuncelleyenId INTEGER REFERENCES Kullanici (KullaniciId) ON DELETE SET NULL,
            GuncellemeTarihi TEXT NOT NULL
        );
    ");

    $now = gmdate('c');
    $seed = $pdo->prepare(
        'INSERT OR IGNORE INTO TarifeAyar (AboneGrubu, Kademe1Sinir, Kademe2Sinir, Kademe1Fiyat, Kademe2Fiyat, Kademe3Fiyat, AtiksuOrani, CtvBirim, SuKdvOrani, AtiksuKdvOrani, KademeModu, KaynakNotu, GuncellemeTarihi) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    );
    // Yalnızca resmi kaynaklarla doğrulanmış yapısal alanlar (2026 MASKİ 1. Olağan Genel Kurulu kademe sınırları 12/22 m³, GİB Seri No 59 ÇTV 4.00 TL/m³). Birim fiyatlar 0 olarak başlar.
    $seed->execute(['mesken', 12, 22, 0, 0, 0, 0.50, 4.00, 0.01, 0.10, 'dilimli', 'MASKİ 2026 1. Olağan Genel Kurulu (kademeler 0-12 / 13-22 / 23+ m³) ve GİB Seri No 59 (ÇTV 4 TL/m³). Birim TL fiyatları Genel Kurul tutanağından girilmelidir.', $now]);
    $seed->execute(['isyeri', 12, 22, 0, 0, 0, 0.50, 0.00, 0.01, 0.10, 'dilimli', 'İşyerinde ÇTV su tüketiminden alınmaz (bina tarifesine tabidir). Birim TL fiyatları Genel Kurul tutanağından girilmelidir.', $now]);
    $seed->execute(['kirsal', 12, 22, 0, 0, 0, 0.50, 4.00, 0.01, 0.10, 'dilimli', 'Kırsal / 6360 sayılı Kanun kapsamı; güncel birim fiyatlar ve indirim oranları MASKİ Genel Kurul kararından girilmelidir.', $now]);
}

function initSchemaAndSeed(PDO $pdo): void
{
    $exists = $pdo->query("SELECT name FROM sqlite_master WHERE type='table' AND name='Kullanici'")->fetchColumn();
    if ($exists) {
        ensureLeakReportStageColumns($pdo);
        ensureCostModuleTables($pdo);
        return;
    }

    $pdo->exec("
        CREATE TABLE IF NOT EXISTS leak_reports (
            id TEXT PRIMARY KEY,
            neighborhood TEXT NOT NULL,
            district TEXT NOT NULL,
            street TEXT,
            description TEXT NOT NULL,
            severity TEXT NOT NULL CHECK (severity IN ('low','medium','high')),
            has_photo INTEGER NOT NULL DEFAULT 0,
            lat REAL NOT NULL,
            lng REAL NOT NULL,
            delete_token_hash TEXT,
            status TEXT NOT NULL DEFAULT 'received' CHECK (status IN ('received','reviewing','resolved')),
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            MahalleId INTEGER,
            GuncelleyenId INTEGER
        );
        CREATE INDEX IF NOT EXISTS idx_leak_reports_created ON leak_reports (created_at DESC);

        CREATE TABLE IF NOT EXISTS Kullanici (
            KullaniciId INTEGER PRIMARY KEY AUTOINCREMENT,
            KullaniciAdi TEXT NOT NULL UNIQUE,
            AdSoyad TEXT,
            Eposta TEXT UNIQUE,
            ParolaOzeti TEXT NOT NULL,
            Rol TEXT NOT NULL CHECK (Rol IN ('vatandas','belediye','yonetici')),
            EpostaDogrulandi INTEGER NOT NULL DEFAULT 0 CHECK (EpostaDogrulandi IN (0,1)),
            Aktif INTEGER NOT NULL DEFAULT 1 CHECK (Aktif IN (0,1)),
            OlusturmaTarihi TEXT NOT NULL DEFAULT ''
        );

        CREATE TABLE IF NOT EXISTS DogrulamaKodu (
            KodId INTEGER PRIMARY KEY AUTOINCREMENT,
            KullaniciId INTEGER NOT NULL REFERENCES Kullanici (KullaniciId) ON DELETE CASCADE,
            KodOzeti TEXT NOT NULL,
            Amac TEXT NOT NULL CHECK (Amac IN ('kayit','giris_2fa','sifre_sifirlama')),
            SonGecerlilik TEXT NOT NULL,
            DenemeSayisi INTEGER NOT NULL DEFAULT 0,
            Kullanildi INTEGER NOT NULL DEFAULT 0 CHECK (Kullanildi IN (0,1)),
            OlusturmaTarihi TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_dogrulama_kullanici ON DogrulamaKodu (KullaniciId, Amac, Kullanildi, OlusturmaTarihi DESC);

        CREATE TABLE IF NOT EXISTS Ilce (
            IlceId INTEGER PRIMARY KEY AUTOINCREMENT,
            Ad TEXT NOT NULL UNIQUE,
            VerilenM3 REAL NOT NULL CHECK (VerilenM3 >= 0),
            OlculenM3 REAL NOT NULL CHECK (OlculenM3 >= 0),
            CHECK (OlculenM3 <= VerilenM3)
        );

        CREATE TABLE IF NOT EXISTS Mahalle (
            MahalleId INTEGER PRIMARY KEY AUTOINCREMENT,
            IlceId INTEGER NOT NULL REFERENCES Ilce (IlceId),
            Ad TEXT NOT NULL,
            Nufus INTEGER CHECK (Nufus IS NULL OR Nufus >= 0),
            Lat REAL NOT NULL CHECK (Lat BETWEEN -90 AND 90),
            Lng REAL NOT NULL CHECK (Lng BETWEEN -180 AND 180),
            UNIQUE (IlceId, Ad)
        );
        CREATE INDEX IF NOT EXISTS idx_mahalle_ilce ON Mahalle (IlceId);

        CREATE TABLE IF NOT EXISTS HaneTuketim (
            OlcumId INTEGER PRIMARY KEY AUTOINCREMENT,
            MahalleId INTEGER NOT NULL REFERENCES Mahalle (MahalleId),
            HaneNo TEXT NOT NULL,
            Zaman TEXT NOT NULL,
            Litre REAL NOT NULL CHECK (Litre >= 0),
            GeceOlcumu INTEGER NOT NULL CHECK (GeceOlcumu IN (0,1)),
            UNIQUE (HaneNo, Zaman)
        );
        CREATE INDEX IF NOT EXISTS idx_hane_tuketim_hane ON HaneTuketim (HaneNo, Zaman);

        CREATE TABLE IF NOT EXISTS HasatSimulasyonu (
            SimulasyonId INTEGER PRIMARY KEY AUTOINCREMENT,
            MahalleId INTEGER NOT NULL REFERENCES Mahalle (MahalleId),
            CatiAlaniM2 REAL NOT NULL CHECK (CatiAlaniM2 > 0),
            DepoLitre REAL NOT NULL CHECK (DepoLitre > 0),
            AylikYagisMm REAL NOT NULL CHECK (AylikYagisMm >= 0),
            HasatLitre REAL NOT NULL CHECK (HasatLitre >= 0),
            TasanLitre REAL NOT NULL CHECK (TasanLitre >= 0),
            Tarih TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_hasat_mahalle ON HasatSimulasyonu (MahalleId, Tarih DESC);

        CREATE TABLE IF NOT EXISTS KacakFotograf (
            FotografId INTEGER PRIMARY KEY AUTOINCREMENT,
            IhbarId TEXT NOT NULL REFERENCES leak_reports (id) ON DELETE CASCADE,
            DosyaAdi TEXT NOT NULL,
            MimeTuru TEXT NOT NULL CHECK (MimeTuru IN ('image/jpeg','image/png','image/webp')),
            VeriUrl TEXT NOT NULL,
            OlusturmaTarihi TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_kacak_fotograf_ihbar ON KacakFotograf (IhbarId);
    ");

    $data = loadWaterData();
    $now = gmdate('c');

    $pdo->beginTransaction();
    try {
        $insUser = $pdo->prepare(
            'INSERT OR IGNORE INTO Kullanici (KullaniciAdi, AdSoyad, Eposta, ParolaOzeti, Rol, EpostaDogrulandi, Aktif, OlusturmaTarihi) VALUES (?, ?, ?, ?, ?, 1, 1, ?)'
        );
        $muniPw = getenv('SUYUM_MUNICIPALITY_PASSWORD') ?: 'belediye123';
        $adminPw = getenv('SUYUM_ADMIN_PASSWORD') ?: 'admin123';
        $insUser->execute(['belediye', 'MASKİ Operasyon', 'belediye@manisa.bel.tr', password_hash($muniPw, PASSWORD_DEFAULT), 'belediye', $now]);
        $insUser->execute(['admin', 'Sistem Yöneticisi', 'admin@manisa.bel.tr', password_hash($adminPw, PASSWORD_DEFAULT), 'yonetici', $now]);

        $insIlce = $pdo->prepare('INSERT INTO Ilce (Ad, VerilenM3, OlculenM3) VALUES (?, ?, ?)');
        $ilceIds = [];
        foreach (($data['manisaAquaSmartDistricts'] ?? []) as $d) {
            $insIlce->execute([$d['displayName'], $d['dailySupplyLitres'] / 1000, $d['dailyConsumedLitres'] / 1000]);
            $ilceIds[$d['displayName']] = (int) $pdo->lastInsertId();
        }

        $insMahalle = $pdo->prepare('INSERT INTO Mahalle (IlceId, Ad, Nufus, Lat, Lng) VALUES (?, ?, ?, ?, ?)');
        $demoMahalleId = null;
        foreach (($data['manisaNeighborhoods'] ?? []) as $n) {
            $ilceId = $ilceIds[$n['district']] ?? null;
            if ($ilceId === null) {
                continue;
            }
            $insMahalle->execute([$ilceId, $n['name'], $n['population'], $n['coordinates'][0], $n['coordinates'][1]]);
            if ($demoMahalleId === null && $n['district'] === 'Yunusemre') {
                $demoMahalleId = (int) $pdo->lastInsertId();
            }
        }

        $household = $data['initialHouseholdData'] ?? null;
        if ($demoMahalleId !== null && $household) {
            $insOlcum = $pdo->prepare(
                'INSERT INTO HaneTuketim (MahalleId, HaneNo, Zaman, Litre, GeceOlcumu) VALUES (?, ?, ?, ?, ?)'
            );
            $day = date('Y-m-d');
            foreach ($household['hourlyUsage'] as $h) {
                $hour = (int) substr($h['hour'], 0, 2);
                $insOlcum->execute([
                    $demoMahalleId,
                    $household['subscriberNo'],
                    $day . 'T' . $h['hour'] . ':00',
                    $h['usage'],
                    isNightHour($hour) ? 1 : 0,
                ]);
            }
        }

        // İlk kurulumda örnek kaçak ihbarlarını leak_reports tablosuna ekle
        $insLeak = $pdo->prepare(
            'INSERT OR IGNORE INTO leak_reports (id, neighborhood, district, street, description, severity, has_photo, lat, lng, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?)'
        );
        foreach (($data['initialMapPoints'] ?? []) as $pt) {
            if (($pt['category'] ?? '') !== 'leak') {
                continue;
            }
            $st = ($pt['status'] ?? '') === 'fixed' ? 'resolved' : 'received';
            $insLeak->execute([
                $pt['id'],
                $pt['neighborhood'] ?? 'Merkez',
                $pt['district'] ?? 'Yunusemre',
                $pt['title'] ?? null,
                $pt['details'] ?? 'Şebeke kaçak bildirimi',
                'high',
                $pt['coordinates'][0] ?? 38.6191,
                $pt['coordinates'][1] ?? 27.4289,
                $st,
                $now,
                $now,
            ]);
        }

        $pdo->commit();
        ensureCostModuleTables($pdo);
    } catch (Throwable $e) {
        $pdo->rollBack();
        throw $e;
    }
}
