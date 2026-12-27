<?php
declare(strict_types=1);

require_once __DIR__ . '/calculations.php';
require_once __DIR__ . '/mailer.php';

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
    // Ağ diski kullanan paylaşımlı sunucularda WAL güvenli değildir; orada SUYUM_DB_JOURNAL=DELETE yazılır
    $pdo->exec('PRAGMA journal_mode = ' . (strtoupper(envVal('SUYUM_DB_JOURNAL', '')) === 'DELETE' ? 'DELETE' : 'WAL') . ';');
    $pdo->exec('PRAGMA busy_timeout = 8000;');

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
    if (!in_array('user_id', $cols, true)) {
        $pdo->exec("ALTER TABLE leak_reports ADD COLUMN user_id INTEGER");
    }
    if (!in_array('category_type', $cols, true)) {
        $pdo->exec("ALTER TABLE leak_reports ADD COLUMN category_type TEXT NOT NULL DEFAULT 'icme_suyu_hat'");
    }
    if (!in_array('pipe_diameter', $cols, true)) {
        $pdo->exec("ALTER TABLE leak_reports ADD COLUMN pipe_diameter TEXT");
    }
    if (!in_array('after_photo_url', $cols, true)) {
        $pdo->exec("ALTER TABLE leak_reports ADD COLUMN after_photo_url TEXT");
    }
    if (!in_array('parent_report_id', $cols, true)) {
        $pdo->exec("ALTER TABLE leak_reports ADD COLUMN parent_report_id TEXT");
    }
    if (!in_array('stage_checks', $cols, true)) {
        $pdo->exec("ALTER TABLE leak_reports ADD COLUMN stage_checks TEXT");
    }
}

function ensureMaskiOpsTables(PDO $pdo): void
{
    $pdo->exec("
        CREATE TABLE IF NOT EXISTS RateLimit (
            Anahtar TEXT PRIMARY KEY,
            Sayac INTEGER NOT NULL DEFAULT 1,
            PencereBaslangic INTEGER NOT NULL
        );

        CREATE TABLE IF NOT EXISTS SuKesintisi (
            KesintiId INTEGER PRIMARY KEY AUTOINCREMENT,
            Ilce TEXT NOT NULL,
            Mahalle TEXT NOT NULL,
            Baslik TEXT NOT NULL,
            Neden TEXT NOT NULL,
            Baslangic TEXT NOT NULL,
            TahminiBitis TEXT NOT NULL,
            Durum TEXT NOT NULL DEFAULT 'aktif' CHECK (Durum IN ('planli','aktif','tamamlandi')),
            TankerDestegi INTEGER NOT NULL DEFAULT 0 CHECK (TankerDestegi IN (0,1)),
            Lat REAL,
            Lng REAL,
            OlusturanId INTEGER REFERENCES Kullanici (KullaniciId) ON DELETE SET NULL,
            OlusturmaTarihi TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_su_kesintisi_durum ON SuKesintisi (Durum, OlusturmaTarihi DESC);

        CREATE TABLE IF NOT EXISTS SondajKuyusu (
            KuyuId INTEGER PRIMARY KEY AUTOINCREMENT,
            Ilce TEXT NOT NULL,
            Ad TEXT NOT NULL,
            DerinlikM REAL NOT NULL CHECK (DerinlikM > 0),
            DinamikSeviyeM REAL NOT NULL CHECK (DinamikSeviyeM >= 0),
            DebiLs REAL NOT NULL CHECK (DebiLs >= 0),
            GucKw REAL NOT NULL CHECK (GucKw >= 0),
            VerimYuzde REAL NOT NULL CHECK (VerimYuzde BETWEEN 10 AND 100),
            Durum TEXT NOT NULL DEFAULT 'aktif' CHECK (Durum IN ('aktif','bakim','arizali')),
            Lat REAL,
            Lng REAL,
            GuncellemeTarihi TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS SuKaliteOlcum (
            OlcumId INTEGER PRIMARY KEY AUTOINCREMENT,
            Ilce TEXT NOT NULL,
            Nokta TEXT NOT NULL,
            SerbestKlorMgL REAL NOT NULL CHECK (SerbestKlorMgL >= 0),
            Ph REAL NOT NULL CHECK (Ph BETWEEN 0 AND 14),
            BulaniklikNtu REAL NOT NULL CHECK (BulaniklikNtu >= 0),
            IletkenlikUs REAL NOT NULL CHECK (IletkenlikUs >= 0),
            Uygun INTEGER NOT NULL DEFAULT 1 CHECK (Uygun IN (0,1)),
            Tarih TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_su_kalite_tarih ON SuKaliteOlcum (Tarih DESC);

        CREATE TABLE IF NOT EXISTS DenetimKaydi (
            KayitId INTEGER PRIMARY KEY AUTOINCREMENT,
            KullaniciId INTEGER REFERENCES Kullanici (KullaniciId) ON DELETE SET NULL,
            KullaniciAd TEXT NOT NULL,
            Rol TEXT NOT NULL,
            Islem TEXT NOT NULL,
            Hedef TEXT NOT NULL,
            DetayJson TEXT,
            Tarih TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_denetim_tarih ON DenetimKaydi (Tarih DESC);

        CREATE TABLE IF NOT EXISTS YakinBildirim (
            BildirimId INTEGER PRIMARY KEY AUTOINCREMENT,
            AboneNo TEXT NOT NULL,
            Senaryo TEXT NOT NULL,
            AliciAd TEXT NOT NULL,
            AliciYakinlik TEXT NOT NULL,
            AliciTelefon TEXT,
            AliciEposta TEXT,
            KanallarJson TEXT NOT NULL,
            Oncelik TEXT NOT NULL DEFAULT 'uyari',
            Mesaj TEXT NOT NULL,
            VanaDurumu TEXT NOT NULL DEFAULT 'acik',
            IletimDurumu TEXT NOT NULL DEFAULT 'gonderildi',
            EpostaDurumu TEXT NOT NULL DEFAULT 'yok',
            YakinYaniti TEXT,
            YakinYanitMetni TEXT,
            YakinYanitTarihi TEXT,
            GonderenId INTEGER REFERENCES Kullanici (KullaniciId) ON DELETE SET NULL,
            OlusturmaTarihi TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_yakin_bildirim_abone ON YakinBildirim (AboneNo, BildirimId DESC);

        CREATE TABLE IF NOT EXISTS RizaKaydi (
            RizaId INTEGER PRIMARY KEY AUTOINCREMENT,
            KullaniciId INTEGER NOT NULL REFERENCES Kullanici (KullaniciId) ON DELETE CASCADE,
            Tur TEXT NOT NULL CHECK (Tur IN ('aydinlatma','yasli_bakim')),
            MetinSurumu TEXT NOT NULL,
            Durum TEXT NOT NULL CHECK (Durum IN ('verildi','geri_cekildi')),
            Tarih TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_riza_kullanici ON RizaKaydi (KullaniciId, Tur, RizaId DESC);

        CREATE TABLE IF NOT EXISTS UrunOlayi (
            Gun TEXT NOT NULL,
            Olay TEXT NOT NULL,
            Sekme TEXT NOT NULL DEFAULT '',
            Sayac INTEGER NOT NULL DEFAULT 1,
            PRIMARY KEY (Gun, Olay, Sekme)
        );
    ");

    $now = gmdate('c');
    $today = date('Y-m-d');
    $tomorrow = date('Y-m-d', strtotime('+1 day'));

    if ((int) $pdo->query('SELECT COUNT(*) FROM SuKesintisi')->fetchColumn() === 0) {
        $ins = $pdo->prepare('INSERT INTO SuKesintisi (Ilce, Mahalle, Baslik, Neden, Baslangic, TahminiBitis, Durum, TankerDestegi, Lat, Lng, OlusturmaTarihi) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
        $ins->execute(['Yunusemre', 'Laleli', 'DN200 Ana İsale Vana Yenileme', 'Şebeke bağlantı ve basınç düşürücü vana (PRV) montajı nedeniyle geçici kesinti.', "{$today} 09:30", "{$today} 15:00", 'aktif', 1, 38.6165, 27.3910, $now]);
        $ins->execute(['Şehzadeler', 'Kuşlubahçe', 'Depo Temizlik ve Dezenfeksiyon', 'Bölge içme suyu deposu periyodik temizlik ve klorlama kalibrasyonu.', "{$tomorrow} 08:30", "{$tomorrow} 13:00", 'planli', 0, 38.6220, 27.4385, $now]);
        $ins->execute(['Akhisar', 'Hürriyet', 'Branşman Hat Patlağı Onarımı', 'Eski asbest/PVC geçiş hattında ani patlak; saha ekibi müdahale ediyor.', "{$today} 11:00", "{$today} 16:30", 'aktif', 1, 38.9185, 27.8400, $now]);
    }

    if ((int) $pdo->query('SELECT COUNT(*) FROM SondajKuyusu')->fetchColumn() === 0) {
        $ins = $pdo->prepare('INSERT INTO SondajKuyusu (Ilce, Ad, DerinlikM, DinamikSeviyeM, DebiLs, GucKw, VerimYuzde, Durum, Lat, Lng, GuncellemeTarihi) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
        $wells = [
            ['Yunusemre', 'Muradiye Kuyu Sahası #04', 285, 242, 28.5, 110, 67.4, 'aktif', 38.659, 27.347],
            ['Yunusemre', 'Güzelyurt Terfi Kuyusu #11', 260, 228, 22.0, 92, 51.8, 'aktif', 38.628, 27.362],
            ['Şehzadeler', 'Akpınar Pompa İstasyonu #02', 240, 195, 34.0, 90, 71.2, 'aktif', 38.610, 27.458],
            ['Akhisar', 'Zeytinliova Derin Kuyu #07', 310, 274, 24.0, 110, 48.5, 'bakim', 38.942, 27.812],
            ['Turgutlu', 'Çıkrıkçı Akifer Kuyusu #03', 270, 235, 31.0, 110, 65.0, 'aktif', 38.504, 27.710],
            ['Salihli', 'Bozdağ Eteği Sondaj #09', 250, 212, 26.5, 90, 63.8, 'aktif', 38.478, 28.141],
            ['Soma', 'Bakırçay Terfi Kuyusu #05', 295, 262, 19.5, 90, 53.2, 'aktif', 39.188, 27.609],
            ['Alaşehir', 'Gediz Ovası Sondaj #14', 320, 288, 21.0, 110, 61.5, 'aktif', 38.356, 28.517],
        ];
        foreach ($wells as $w) {
            $ins->execute([$w[0], $w[1], $w[2], $w[3], $w[4], $w[5], $w[6], $w[7], $w[8], $w[9], $now]);
        }
    }

    if ((int) $pdo->query('SELECT COUNT(*) FROM SuKaliteOlcum')->fetchColumn() === 0) {
        $ins = $pdo->prepare('INSERT INTO SuKaliteOlcum (Ilce, Nokta, SerbestKlorMgL, Ph, BulaniklikNtu, IletkenlikUs, Uygun, Tarih) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
        $samples = [
            ['Yunusemre', 'Uncubozköy Uç Nokta', 0.34, 7.42, 0.45, 612, 1],
            ['Şehzadeler', 'Spil Ana Dağıtım Deposu', 0.41, 7.38, 0.32, 540, 1],
            ['Akhisar', 'Atatürk Mah. Şebeke', 0.29, 7.51, 0.58, 695, 1],
            ['Turgutlu', 'Cumhuriyet Mah. Çıkış', 0.36, 7.45, 0.41, 648, 1],
            ['Salihli', 'Kurtuluş Mah. Terfi', 0.32, 7.40, 0.49, 620, 1],
            ['Soma', 'İstasyon Mah. Şebeke', 0.26, 7.55, 0.62, 710, 1],
            ['Alaşehir', 'Beşeylül Uç Nokta', 0.22, 7.48, 0.71, 680, 1],
            ['Gölmarmara', 'Merkez Depo Çıkış', 0.30, 7.46, 0.54, 655, 1],
        ];
        foreach ($samples as $s) {
            $ins->execute([$s[0], $s[1], $s[2], $s[3], $s[4], $s[5], $s[6], $now]);
        }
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
        ensureMaskiOpsTables($pdo);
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
        // Üretimde şifre tanımlanmadıysa bilinen demo şifresi yerine rastgele biri atanır
        $production = isProduction();
        $muniPw = envVal('SUYUM_MUNICIPALITY_PASSWORD') ?: ($production ? bin2hex(random_bytes(16)) : 'belediye123');
        $adminPw = envVal('SUYUM_ADMIN_PASSWORD') ?: ($production ? bin2hex(random_bytes(16)) : 'admin123');
        $insUser->execute(['belediye', 'MASKİ Operasyon', 'belediye@manisa.bel.tr', password_hash($muniPw, PASSWORD_DEFAULT), 'belediye', $now]);
        $insUser->execute([envVal('SUYUM_ADMIN_USERNAME') ?: 'admin', 'Sistem Yöneticisi', envVal('SUYUM_ADMIN_EMAIL', 'admin@manisa.bel.tr'), password_hash($adminPw, PASSWORD_DEFAULT), 'yonetici', $now]);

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
        ensureLeakReportStageColumns($pdo);
        ensureCostModuleTables($pdo);
        ensureMaskiOpsTables($pdo);
    } catch (Throwable $e) {
        $pdo->rollBack();
        throw $e;
    }
}
