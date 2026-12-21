<?php
declare(strict_types=1);

require_once __DIR__ . '/../includes/mailer.php';
require_once __DIR__ . '/../includes/db.php';
require_once __DIR__ . '/../includes/auth.php';
require_once __DIR__ . '/../includes/calculations.php';

header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(204);
    exit;
}

function jsonInput(): array
{
    $raw = file_get_contents('php://input');
    if (!$raw) {
        return [];
    }
    $decoded = json_decode($raw, true);
    return is_array($decoded) ? $decoded : [];
}

function jsonOut(mixed $data, int $status = 200): void
{
    http_response_code($status);
    echo json_encode($data, JSON_UNESCAPED_UNICODE);
    exit;
}

function resolveRoute(): string
{
    if (!empty($_GET['route'])) {
        return '/' . ltrim((string) $_GET['route'], '/');
    }
    $uri = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';
    $pos = strpos($uri, '/api');
    if ($pos !== false) {
        $sub = substr($uri, $pos + 4);
        return $sub === '' ? '/' : $sub;
    }
    return $uri;
}

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$route = resolveRoute();
$pdo = getDb();
$waterData = loadWaterData();

try {
    // Health
    if ($method === 'GET' && ($route === '/health' || $route === '/ready')) {
        jsonOut(['status' => 'ok']);
    }

    // ---------------- AUTH ----------------
    if ($method === 'POST' && $route === '/auth/register') {
        $b = jsonInput();
        $fullName = preg_replace('/\s+/', ' ', trim((string) ($b['fullName'] ?? ''))) ?? '';
        $email = normalizeEmail((string) ($b['email'] ?? ''));
        $password = (string) ($b['password'] ?? '');

        if (!isValidFullName($fullName)) {
            jsonOut(['error' => 'invalid_name', 'message' => 'Lütfen ad ve soyadınızı girin (en az 3 karakter).'], 400);
        }
        if (!isValidEmail($email)) {
            jsonOut(['error' => 'invalid_email', 'message' => 'Geçerli bir e-posta adresi girin.'], 400);
        }
        if (!isValidPassword($password)) {
            jsonOut(['error' => 'weak_password', 'message' => 'Şifre en az 8 karakter, büyük/küçük harf, rakam ve özel karakter içermelidir.'], 400);
        }

        $stmt = $pdo->prepare('SELECT KullaniciId, EpostaDogrulandi FROM Kullanici WHERE Eposta = ?');
        $stmt->execute([$email]);
        $existing = $stmt->fetch();
        $now = gmdate('c');
        $hash = password_hash($password, PASSWORD_DEFAULT);

        if ($existing && (int) $existing['EpostaDogrulandi'] === 1) {
            jsonOut(['error' => 'email_taken', 'message' => 'Bu e-posta adresi zaten kayıtlı.'], 409);
        }

        if ($existing) {
            $userId = (int) $existing['KullaniciId'];
            $pdo->prepare('UPDATE Kullanici SET AdSoyad = ?, ParolaOzeti = ? WHERE KullaniciId = ?')
                ->execute([$fullName, $hash, $userId]);
        } else {
            $pdo->prepare(
                'INSERT INTO Kullanici (KullaniciAdi, AdSoyad, Eposta, ParolaOzeti, Rol, EpostaDogrulandi, Aktif, OlusturmaTarihi) VALUES (?, ?, ?, ?, ?, 0, 1, ?)'
            )->execute([$email, $fullName, $email, $hash, 'vatandas', $now]);
            $userId = (int) $pdo->lastInsertId();
        }

        $code = generateOtpCode();
        $exp = gmdate('c', time() + 600);
        $pdo->prepare('INSERT INTO DogrulamaKodu (KullaniciId, KodOzeti, Amac, SonGecerlilik, OlusturmaTarihi) VALUES (?, ?, ?, ?, ?)')
            ->execute([$userId, hashOtpCode($code), 'kayit', $exp, $now]);

        $mailRes = sendVerificationEmail($email, $fullName, $code, 'kayit', 10);

        jsonOut([
            'status' => 'verification_required',
            'purpose' => 'kayit',
            'email' => $email,
            'deliveryMode' => $mailRes['mode'],
            'senderEmail' => $mailRes['senderEmail'] ?? null,
            'devCode' => $mailRes['mode'] === 'smtp' ? null : $code,
            'message' => $mailRes['mode'] === 'smtp'
                ? '6 haneli doğrulama kodu e-posta adresinize gönderildi.'
                : 'Doğrulama kodu oluşturuldu (yerel demo modu).',
        ], 201);
    }

    if ($method === 'POST' && $route === '/auth/verify-email') {
        $b = jsonInput();
        $email = normalizeEmail((string) ($b['email'] ?? ''));
        $code = trim((string) ($b['code'] ?? ''));

        $stmt = $pdo->prepare('SELECT * FROM Kullanici WHERE Eposta = ?');
        $stmt->execute([$email]);
        $user = $stmt->fetch();
        if (!$user) {
            jsonOut(['error' => 'not_found', 'message' => 'Kullanıcı bulunamadı.'], 404);
        }

        $cStmt = $pdo->prepare(
            'SELECT * FROM DogrulamaKodu WHERE KullaniciId = ? AND Kullanildi = 0 ORDER BY KodId DESC LIMIT 3'
        );
        $cStmt->execute([(int) $user['KullaniciId']]);
        $candidates = $cStmt->fetchAll();

        $validCandidates = array_values(array_filter(
            $candidates,
            static fn ($row) => strtotime($row['SonGecerlilik']) >= time() && (int) $row['DenemeSayisi'] < 5
        ));
        if (!$validCandidates) {
            jsonOut(['error' => 'code_expired', 'message' => 'Doğrulama kodunun süresi dolmuş. Yeni kod isteyin.'], 400);
        }

        $inputHash = hashOtpCode($code);
        $matchedOtp = null;
        foreach ($validCandidates as $cand) {
            if (hash_equals($cand['KodOzeti'], $inputHash)) {
                $matchedOtp = $cand;
                break;
            }
        }

        if (!$matchedOtp) {
            $pdo->prepare('UPDATE DogrulamaKodu SET DenemeSayisi = DenemeSayisi + 1 WHERE KodId = ?')
                ->execute([(int) $validCandidates[0]['KodId']]);
            jsonOut(['error' => 'invalid_code', 'message' => 'Doğrulama kodu hatalı.'], 400);
        }

        $pdo->prepare('UPDATE DogrulamaKodu SET Kullanildi = 1 WHERE KullaniciId = ? AND Kullanildi = 0')
            ->execute([(int) $user['KullaniciId']]);
        $pdo->prepare('UPDATE Kullanici SET EpostaDogrulandi = 1 WHERE KullaniciId = ?')->execute([(int) $user['KullaniciId']]);

        $role = $user['Rol'] === 'vatandas' ? 'citizen' : 'municipality';
        $dbRole = (string) $user['Rol'];
        $userObj = [
            'id' => (int) $user['KullaniciId'],
            'fullName' => $user['AdSoyad'] ?: $user['KullaniciAdi'],
            'email' => $user['Eposta'] ?: $user['KullaniciAdi'],
            'role' => $role,
            'dbRole' => $dbRole,
        ];
        $token = signAuthToken(['sub' => $userObj['id'], 'email' => $userObj['email'], 'role' => $role, 'dbRole' => $dbRole, 'fullName' => $userObj['fullName']]);
        jsonOut(['token' => $token, 'role' => $role, 'dbRole' => $dbRole, 'user' => $userObj]);
    }

    if ($method === 'POST' && $route === '/auth/resend-code') {
        $b = jsonInput();
        $email = normalizeEmail((string) ($b['email'] ?? ''));
        $stmt = $pdo->prepare('SELECT * FROM Kullanici WHERE Eposta = ?');
        $stmt->execute([$email]);
        $user = $stmt->fetch();
        if (!$user) {
            jsonOut(['error' => 'not_found', 'message' => 'Kayıtlı kullanıcı bulunamadı.'], 404);
        }
        $code = generateOtpCode();
        $now = gmdate('c');
        $exp = gmdate('c', time() + 600);
        $amac = (int) $user['EpostaDogrulandi'] === 1 ? 'giris_2fa' : 'kayit';
        $pdo->prepare('INSERT INTO DogrulamaKodu (KullaniciId, KodOzeti, Amac, SonGecerlilik, OlusturmaTarihi) VALUES (?, ?, ?, ?, ?)')
            ->execute([(int) $user['KullaniciId'], hashOtpCode($code), $amac, $exp, $now]);
        $mailRes = sendVerificationEmail($email, (string) ($user['AdSoyad'] ?: $user['KullaniciAdi']), $code, 'kayit', 10);
        jsonOut([
            'status' => 'resent',
            'email' => $email,
            'deliveryMode' => $mailRes['mode'],
            'senderEmail' => $mailRes['senderEmail'] ?? null,
            'devCode' => $mailRes['mode'] === 'smtp' ? null : $code,
        ]);
    }

    if ($method === 'POST' && $route === '/auth/login') {
        $b = jsonInput();
        $rawId = trim((string) ($b['email'] ?? $b['username'] ?? ''));
        $email = normalizeEmail($rawId);
        $password = (string) ($b['password'] ?? '');
        checkRateLimit($pdo, 'login', 15, 300, $email ?: null);

        $stmt = $pdo->prepare('SELECT * FROM Kullanici WHERE (LOWER(Eposta) = ? OR LOWER(KullaniciAdi) = ?) AND Aktif = 1 LIMIT 1');
        $stmt->execute([$email, mb_strtolower($rawId, 'UTF-8')]);
        $user = $stmt->fetch();
        if (!$user || !password_verify($password, $user['ParolaOzeti'])) {
            jsonOut(['error' => 'invalid_credentials', 'message' => 'E-posta/kullanıcı adı veya şifre hatalı.'], 401);
        }

        if ((int) $user['EpostaDogrulandi'] !== 1) {
            $code = generateOtpCode();
            $now = gmdate('c');
            $exp = gmdate('c', time() + 600);
            $pdo->prepare('INSERT INTO DogrulamaKodu (KullaniciId, KodOzeti, Amac, SonGecerlilik, OlusturmaTarihi) VALUES (?, ?, ?, ?, ?)')
                ->execute([(int) $user['KullaniciId'], hashOtpCode($code), 'kayit', $exp, $now]);

            $targetEmail = (string) ($user['Eposta'] ?: $email);
            $mailRes = sendVerificationEmail($targetEmail, (string) ($user['AdSoyad'] ?: $user['KullaniciAdi']), $code, 'kayit', 10);

            jsonOut([
                'error' => 'email_not_verified',
                'email' => $targetEmail,
                'deliveryMode' => $mailRes['mode'],
                'senderEmail' => $mailRes['senderEmail'] ?? null,
                'devCode' => $mailRes['mode'] === 'smtp' ? null : $code,
                'message' => 'Hesabınız henüz doğrulanmamış. E-postanıza gelen 6 haneli kodu girin veya yeni kod isteyin.',
            ], 403);
        }

        $role = $user['Rol'] === 'vatandas' ? 'citizen' : 'municipality';
        $dbRole = (string) $user['Rol'];
        $userObj = [
            'id' => (int) $user['KullaniciId'],
            'fullName' => $user['AdSoyad'] ?: $user['KullaniciAdi'],
            'email' => $user['Eposta'] ?: ($user['KullaniciAdi'] . '@manisa.bel.tr'),
            'role' => $role,
            'dbRole' => $dbRole,
        ];
        $token = signAuthToken(['sub' => $userObj['id'], 'email' => $userObj['email'], 'role' => $role, 'dbRole' => $dbRole, 'fullName' => $userObj['fullName']]);
        jsonOut(['token' => $token, 'role' => $role, 'dbRole' => $dbRole, 'user' => $userObj]);
    }

    if ($method === 'POST' && $route === '/auth/municipality') {
        $b = jsonInput();
        $username = trim((string) ($b['username'] ?? 'admin'));
        $password = (string) ($b['password'] ?? '');
        checkRateLimit($pdo, 'muni_login', 15, 300, $username);

        $stmt = $pdo->prepare("SELECT * FROM Kullanici WHERE KullaniciAdi = ? AND Rol IN ('belediye','yonetici') AND Aktif = 1");
        $stmt->execute([$username]);
        $user = $stmt->fetch();
        if (!$user || !password_verify($password, $user['ParolaOzeti'])) {
            jsonOut(['error' => 'invalid_credentials', 'message' => 'Belediye kullanıcı adı veya şifre hatalı.'], 401);
        }

        $dbRole = (string) $user['Rol'];
        $userObj = [
            'id' => (int) $user['KullaniciId'],
            'fullName' => $user['AdSoyad'] ?: $user['KullaniciAdi'],
            'email' => $user['Eposta'] ?: ($user['KullaniciAdi'] . '@manisa.bel.tr'),
            'role' => 'municipality',
            'dbRole' => $dbRole,
        ];
        $token = signAuthToken(['sub' => $userObj['id'], 'email' => $userObj['email'], 'role' => 'municipality', 'dbRole' => $dbRole, 'fullName' => $userObj['fullName']]);
        jsonOut(['token' => $token, 'role' => 'municipality', 'dbRole' => $dbRole, 'user' => $userObj]);
    }

    if ($method === 'POST' && $route === '/auth/forgot-password') {
        $b = jsonInput();
        $email = normalizeEmail((string) ($b['email'] ?? ''));
        checkRateLimit($pdo, 'forgot_pw', 6, 600, $email ?: null);
        $stmt = $pdo->prepare('SELECT * FROM Kullanici WHERE Eposta = ? AND Aktif = 1');
        $stmt->execute([$email]);
        $user = $stmt->fetch();
        $devCode = null;
        $mode = envVal('SMTP_USER') !== '' && envVal('SMTP_PASS') !== '' ? 'smtp' : 'dev_console';
        $senderEmail = envVal('SMTP_USER') ?: null;
        if ($user) {
            $code = generateOtpCode();
            $now = gmdate('c');
            $exp = gmdate('c', time() + 600);
            $pdo->prepare('INSERT INTO DogrulamaKodu (KullaniciId, KodOzeti, Amac, SonGecerlilik, OlusturmaTarihi) VALUES (?, ?, ?, ?, ?)')
                ->execute([(int) $user['KullaniciId'], hashOtpCode($code), 'sifre_sifirlama', $exp, $now]);
            $mailRes = sendVerificationEmail($email, (string) ($user['AdSoyad'] ?: $user['KullaniciAdi']), $code, 'sifre_sifirlama', 10);
            $mode = $mailRes['mode'];
            $senderEmail = $mailRes['senderEmail'] ?? null;
            if ($mode !== 'smtp') {
                $devCode = $code;
            }
        }
        jsonOut([
            'status' => 'ok',
            'deliveryMode' => $mode,
            'senderEmail' => $senderEmail,
            'devCode' => $devCode,
            'message' => 'Eğer bu e-posta sistemde kayıtlıysa 6 haneli şifre sıfırlama kodu gönderildi.',
        ]);
    }

    if ($method === 'POST' && $route === '/auth/reset-password') {
        $b = jsonInput();
        $email = normalizeEmail((string) ($b['email'] ?? ''));
        $code = trim((string) ($b['code'] ?? ''));
        $newPw = (string) ($b['newPassword'] ?? '');
        checkRateLimit($pdo, 'reset_pw', 10, 600, $email ?: null);

        if (!isValidPassword($newPw)) {
            jsonOut(['error' => 'weak_password', 'message' => 'Yeni şifre güvenlik kurallarını karşılamıyor.'], 400);
        }

        $stmt = $pdo->prepare('SELECT * FROM Kullanici WHERE Eposta = ?');
        $stmt->execute([$email]);
        $user = $stmt->fetch();
        if (!$user) {
            jsonOut(['error' => 'not_found', 'message' => 'Kullanıcı bulunamadı.'], 404);
        }

        $cStmt = $pdo->prepare(
            "SELECT * FROM DogrulamaKodu WHERE KullaniciId = ? AND Amac = 'sifre_sifirlama' AND Kullanildi = 0 ORDER BY KodId DESC LIMIT 1"
        );
        $cStmt->execute([(int) $user['KullaniciId']]);
        $otp = $cStmt->fetch();
        if (!$otp || strtotime($otp['SonGecerlilik']) < time() || (int) $otp['DenemeSayisi'] >= 5) {
            jsonOut(['error' => 'code_expired', 'message' => 'Sıfırlama kodunun süresi dolmuş veya deneme hakkı bitti. Yeni kod isteyin.'], 400);
        }
        if (!hash_equals($otp['KodOzeti'], hashOtpCode($code))) {
            $pdo->prepare('UPDATE DogrulamaKodu SET DenemeSayisi = DenemeSayisi + 1 WHERE KodId = ?')
                ->execute([(int) $otp['KodId']]);
            jsonOut(['error' => 'invalid_code', 'message' => 'Sıfırlama kodu geçersiz.'], 400);
        }

        $pdo->prepare('UPDATE DogrulamaKodu SET Kullanildi = 1 WHERE KodId = ?')->execute([(int) $otp['KodId']]);
        $pdo->prepare('UPDATE Kullanici SET ParolaOzeti = ?, EpostaDogrulandi = 1 WHERE KullaniciId = ?')
            ->execute([password_hash($newPw, PASSWORD_DEFAULT), (int) $user['KullaniciId']]);
        jsonOut(['status' => 'ok', 'message' => 'Şifreniz güncellendi.']);
    }

    if ($method === 'GET' && $route === '/auth/me') {
        $claims = requireAuthUser();
        $dbRole = (string) ($claims['dbRole'] ?? ($claims['role'] === 'municipality' ? 'belediye' : 'vatandas'));
        jsonOut([
            'user' => [
                'id' => $claims['sub'],
                'fullName' => $claims['fullName'],
                'email' => $claims['email'],
                'role' => $claims['role'],
                'dbRole' => $dbRole,
            ],
            'role' => $claims['role'],
            'dbRole' => $dbRole,
        ]);
    }

    if ($method === 'GET' && $route === '/auth/admin/users') {
        requireAuthUser(true, true);
        $rows = $pdo->query('SELECT KullaniciId, KullaniciAdi, AdSoyad, Eposta, Rol, EpostaDogrulandi, Aktif, OlusturmaTarihi FROM Kullanici ORDER BY KullaniciId DESC')->fetchAll();
        $mapped = array_map(static fn ($r) => [
            'id' => (int) $r['KullaniciId'],
            'username' => $r['KullaniciAdi'],
            'fullName' => $r['AdSoyad'] ?: $r['KullaniciAdi'],
            'email' => $r['Eposta'],
            'role' => $r['Rol'],
            'emailVerified' => (bool) $r['EpostaDogrulandi'],
            'active' => (bool) $r['Aktif'],
            'createdAt' => $r['OlusturmaTarihi'],
        ], $rows);
        jsonOut(['users' => $mapped]);
    }

    if (preg_match('#^/auth/admin/users/(\d+)$#', $route, $m)) {
        $claims = requireAuthUser(true, true);
        $targetId = (int) $m[1];
        if ($method === 'PATCH') {
            $b = jsonInput();
            if ((int) $claims['sub'] === $targetId && isset($b['active']) && !$b['active']) {
                jsonOut(['error' => 'cannot_deactivate_self', 'message' => 'Kendi hesabınızı pasifleştiremezsiniz.'], 400);
            }
            if (isset($b['active'])) {
                $pdo->prepare('UPDATE Kullanici SET Aktif = ? WHERE KullaniciId = ?')->execute([(int) (bool) $b['active'], $targetId]);
            }
            if (isset($b['role']) && in_array($b['role'], ['vatandas', 'belediye', 'yonetici'], true)) {
                $pdo->prepare('UPDATE Kullanici SET Rol = ? WHERE KullaniciId = ?')->execute([$b['role'], $targetId]);
            }
            logAudit($pdo, $claims, 'kullanici_guncelle', "Kullanici #{$targetId}", $b);
            jsonOut(['status' => 'ok']);
        }
        if ($method === 'DELETE') {
            if ((int) $claims['sub'] === $targetId) {
                jsonOut(['error' => 'cannot_delete_self', 'message' => 'Kendi hesabınızı silemezsiniz.'], 400);
            }
            $pdo->prepare('DELETE FROM Kullanici WHERE KullaniciId = ?')->execute([$targetId]);
            logAudit($pdo, $claims, 'kullanici_sil', "Kullanici #{$targetId}");
            jsonOut(['status' => 'ok']);
        }
    }

    // ---------------- DATA & WATER BALANCE ----------------
    if ($method === 'GET' && $route === '/tariffs/public') {
        requireAuthUser();
        $tariffs = $pdo->query('SELECT AboneGrubu, Kademe1Sinir, Kademe2Sinir, Kademe1Fiyat, Kademe2Fiyat, Kademe3Fiyat, AtiksuOrani, CtvBirim, SuKdvOrani, AtiksuKdvOrani, KademeModu, KaynakNotu, GuncellemeTarihi FROM TarifeAyar ORDER BY AyarId ASC')->fetchAll();
        jsonOut(['tariffs' => $tariffs]);
    }

    if ($method === 'GET' && $route === '/water-balance') {
        $rows = $pdo->query('SELECT IlceId, Ad, VerilenM3, OlculenM3 FROM Ilce ORDER BY Ad')->fetchAll();
        $totalVerilen = 0.0;
        $totalOlculen = 0.0;
        $districts = [];
        foreach ($rows as $r) {
            $v = (float) $r['VerilenM3'];
            $o = (float) $r['OlculenM3'];
            $totalVerilen += $v;
            $totalOlculen += $o;
            $lossPct = $v > 0 ? round((($v - $o) / $v) * 100, 2) : 0.0;
            $districts[] = [
                'id' => (int) $r['IlceId'],
                'name' => $r['Ad'],
                'suppliedM3' => $v,
                'measuredM3' => $o,
                'lostM3' => max(0.0, $v - $o),
                'lossPercentage' => $lossPct,
                'riskLevel' => classifyLossRisk($lossPct),
            ];
        }
        // Üst özet artık statik 3.2M L JSON yerine 17 ilçenin canlı SQLite toplamından hesaplanır
        $suppliedLitres = round($totalVerilen * 1000.0);
        $measuredLitres = round($totalOlculen * 1000.0);
        $lostLitres = max(0.0, $suppliedLitres - $measuredLitres);
        $aggLossPct = $totalVerilen > 0 ? round((($totalVerilen - $totalOlculen) / $totalVerilen) * 100, 2) : 0.0;
        $energyPerM3 = 1.05; // Manisa 250 m sondaj & %65 pompa verimi (~1.05 kWh/m³)
        $elecRate = 4.81;    // EPDK 2026 Sanayi AG referans (TL/kWh)
        $carbonKgPerKwh = 0.442;
        // %15 hedefli saha müdahale geri kazanım projeksiyonu (aylık 30 gün)
        $preventedMonthlyLossM3 = round(max(0.0, $totalVerilen - $totalOlculen) * 30.0 * 0.15);
        $nexus = calculateNexus($preventedMonthlyLossM3, $energyPerM3, $elecRate, $carbonKgPerKwh);
        $activeAlerts = (int) $pdo->query("SELECT COUNT(*) FROM leak_reports WHERE status != 'resolved' AND severity = 'high'")->fetchColumn();

        $balance = [
            'waterSuppliedLitres' => $suppliedLitres,
            'waterMeasuredLitres' => $measuredLitres,
            'waterLostLitres' => $lostLitres,
            'lossPercentage' => $aggLossPct,
            'monitoredPressureStations' => 48,
            'smartFlowMeters' => 142,
            'activeCriticalAlerts' => $activeAlerts,
            'energyPerM3Kwh' => $energyPerM3,
            'electricityRateTLPerKwh' => $elecRate,
            'carbonEmissionFactorKg' => $carbonKgPerKwh,
            'preventedMonthlyLossM3' => $preventedMonthlyLossM3,
            'preventedMonthlyEnergyKwh' => $nexus['energyKwh'],
            'preventedMonthlyBudgetTL' => $nexus['budgetTL'],
            'preventedMonthlyCarbonKg' => $nexus['carbonKg'],
        ];
        jsonOut([
            'balance' => $balance,
            'districts' => $districts,
            'totals' => [
                'suppliedM3' => $totalVerilen,
                'measuredM3' => $totalOlculen,
            ],
        ]);
    }

    if ($method === 'PATCH' && preg_match('#^/water-balance/(.+)$#', $route, $m)) {
        $claims = requireAuthUser(true);
        $districtName = urldecode($m[1]);
        $b = jsonInput();
        $supplied = (float) ($b['suppliedM3'] ?? -1);
        $measured = (float) ($b['measuredM3'] ?? -1);
        if ($supplied < 0 || $measured < 0 || $measured > $supplied) {
            jsonOut(['error' => 'validation_error', 'message' => 'Ölçülen su verilen sudan büyük veya negatif olamaz.'], 400);
        }
        $stmt = $pdo->prepare('UPDATE Ilce SET VerilenM3 = ?, OlculenM3 = ? WHERE Ad = ?');
        $stmt->execute([$supplied, $measured, $districtName]);
        if ($stmt->rowCount() === 0) {
            jsonOut(['error' => 'not_found', 'message' => 'İlçe bulunamadı.'], 404);
        }
        logAudit($pdo, $claims, 'su_bilancosu_guncelle', $districtName, ['suppliedM3' => $supplied, 'measuredM3' => $measured]);
        jsonOut(['status' => 'ok', 'district' => $districtName, 'suppliedM3' => $supplied, 'measuredM3' => $measured]);
    }

    if ($method === 'GET' && $route === '/districts') {
        $dbRows = $pdo->query('SELECT Ad, VerilenM3, OlculenM3 FROM Ilce')->fetchAll();
        $dbByName = [];
        foreach ($dbRows as $r) {
            $dbByName[$r['Ad']] = $r;
        }
        $merged = [];
        foreach (array_values($waterData['manisaAquaSmartDistricts'] ?? []) as $d) {
            $name = $d['displayName'] ?? '';
            if (isset($dbByName[$name])) {
                $supL = round((float) $dbByName[$name]['VerilenM3'] * 1000.0);
                $conL = round((float) $dbByName[$name]['OlculenM3'] * 1000.0);
                $lossL = max(0.0, $supL - $conL);
                $lossPct = $supL > 0 ? round(($lossL / $supL) * 100, 1) : 0.0;
                $pop = max(1, (int) ($d['population'] ?? 1));
                $d['dailySupplyLitres'] = $supL;
                $d['dailyConsumedLitres'] = $conL;
                $d['dailyLossLitres'] = $lossL;
                $d['lossPercentage'] = $lossPct;
                $d['perCapitaDailyLitres'] = (int) round($conL / $pop);
                $d['riskLevel'] = classifyLossRisk($lossPct);
            }
            $merged[] = $d;
        }
        jsonOut(['districts' => $merged]);
    }

    if ($method === 'GET' && $route === '/neighborhoods') {
        jsonOut(['neighborhoods' => $waterData['manisaNeighborhoods'] ?? []]);
    }

    if ($method === 'GET' && $route === '/map-points') {
        jsonOut(['points' => $waterData['initialMapPoints'] ?? []]);
    }

    if ($method === 'GET' && $route === '/rainfall') {
        jsonOut([
            'source' => 'mgm_manisa_norm',
            'months' => $waterData['manisaRainfallAverages'] ?? [],
        ]);
    }

    if ($method === 'GET' && $route === '/rainfall/forecast') {
        $cacheFile = dirname(__DIR__) . '/data/open_meteo_cache.json';
        if (is_file($cacheFile) && (time() - filemtime($cacheFile)) < 3600) {
            $cached = json_decode((string) @file_get_contents($cacheFile), true);
            if (is_array($cached) && !empty($cached['days'])) {
                jsonOut($cached);
            }
        }

        // Gerçek Open-Meteo Manisa (38.6191, 27.4289) 7 günlük hava tahmini
        $apiUrl = 'https://api.open-meteo.com/v1/forecast?latitude=38.6191&longitude=27.4289&daily=precipitation_sum,precipitation_probability_max,temperature_2m_max&timezone=Europe%2FIstanbul&forecast_days=7';
        $ctx = stream_context_create(['http' => ['timeout' => 4, 'user_agent' => 'SuyumGuvende-Manisa/1.0']]);
        $raw = @file_get_contents($apiUrl, false, $ctx);
        if ($raw) {
            $json = json_decode($raw, true);
            $daily = $json['daily'] ?? null;
            if (is_array($daily) && !empty($daily['time'])) {
                $days = [];
                foreach ($daily['time'] as $i => $dt) {
                    $days[] = [
                        'date' => (string) $dt,
                        'precipitationMm' => round((float) ($daily['precipitation_sum'][$i] ?? 0), 1),
                        'probabilityPercent' => isset($daily['precipitation_probability_max'][$i]) ? (int) $daily['precipitation_probability_max'][$i] : null,
                        'tempMaxC' => round((float) ($daily['temperature_2m_max'][$i] ?? 0), 1),
                    ];
                }
                $out = ['source' => 'open-meteo', 'fetchedAt' => gmdate('c'), 'days' => $days];
                @file_put_contents($cacheFile, json_encode($out, JSON_UNESCAPED_UNICODE), LOCK_EX);
                jsonOut($out);
            }
        }

        // Çevrimdışı yedek (dürüstçe demo_fallback olarak işaretlenir)
        $days = [];
        $baseTemps = [16, 15, 14, 17, 18, 15, 13];
        $rains = [2.4, 8.1, 14.5, 0.0, 0.0, 4.2, 11.0];
        $probs = [45, 75, 85, 10, 15, 55, 80];
        for ($i = 0; $i < 7; $i++) {
            $days[] = [
                'date' => date('Y-m-d', strtotime("+$i day")),
                'precipitationMm' => $rains[$i],
                'probabilityPercent' => $probs[$i],
                'tempMaxC' => $baseTemps[$i],
            ];
        }
        jsonOut(['source' => 'demo_fallback', 'days' => $days]);
    }

    if ($method === 'GET' && preg_match('#^/households/([^/]+)/readings$#', $route, $m)) {
        requireAuthUser();
        $haneNo = urldecode($m[1]);
        $from = $_GET['from'] ?? null;
        $to = $_GET['to'] ?? null;
        $limit = isset($_GET['limit']) ? max(1, min(1000, (int) $_GET['limit'])) : 500;

        $sql = 'SELECT OlcumId, MahalleId, HaneNo, Zaman, Litre, GeceOlcumu FROM HaneTuketim WHERE HaneNo = ?';
        $params = [$haneNo];
        if (is_string($from) && $from !== '') {
            $sql .= ' AND Zaman >= ?';
            $params[] = $from;
        }
        if (is_string($to) && $to !== '') {
            $sql .= ' AND Zaman <= ?';
            $params[] = $to;
        }
        $sql .= ' ORDER BY Zaman ASC LIMIT ' . $limit;
        $stmt = $pdo->prepare($sql);
        $stmt->execute($params);
        $rows = $stmt->fetchAll();
        $data = array_map(static fn ($r) => [
            'id' => (int) $r['OlcumId'],
            'neighborhoodId' => (int) $r['MahalleId'],
            'householdNo' => $r['HaneNo'],
            'time' => $r['Zaman'],
            'litres' => (float) $r['Litre'],
            'night' => (bool) $r['GeceOlcumu'],
        ], $rows);
        jsonOut(['data' => $data, 'meta' => ['status' => 'demo', 'count' => count($data)]]);
    }

    if ($method === 'POST' && preg_match('#^/households/([^/]+)/readings$#', $route, $m)) {
        requireAuthUser();
        $haneNo = urldecode($m[1]);
        $b = jsonInput();
        $time = trim((string) ($b['time'] ?? ''));
        $litres = $b['litres'] ?? null;
        if (!preg_match('/^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/', $time)) {
            jsonOut(['error' => 'validation_error', 'message' => 'ISO 8601 biçiminde olmalı (YYYY-AA-GGTSS:DD).'], 422);
        }
        if (!is_numeric($litres) || (float) $litres < 0 || (float) $litres > 100000) {
            jsonOut(['error' => 'validation_error', 'message' => 'Litre değeri 0 ile 100.000 arasında olmalı.'], 422);
        }
        $litresVal = (float) $litres;

        $neighborhoodId = isset($b['neighborhoodId']) ? (int) $b['neighborhoodId'] : null;
        if (!$neighborhoodId) {
            $mStmt = $pdo->prepare('SELECT MahalleId FROM HaneTuketim WHERE HaneNo = ? LIMIT 1');
            $mStmt->execute([$haneNo]);
            $foundId = $mStmt->fetchColumn();
            $neighborhoodId = $foundId ? (int) $foundId : 1;
        }

        $hour = hourOfIso($time);
        $isNight = isNightHour($hour) ? 1 : 0;

        $upStmt = $pdo->prepare(
            'INSERT INTO HaneTuketim (MahalleId, HaneNo, Zaman, Litre, GeceOlcumu) VALUES (?, ?, ?, ?, ?)
             ON CONFLICT(HaneNo, Zaman) DO UPDATE SET Litre = excluded.Litre, GeceOlcumu = excluded.GeceOlcumu'
        );
        $upStmt->execute([$neighborhoodId, $haneNo, $time, $litresVal, $isNight]);

        $idStmt = $pdo->prepare('SELECT OlcumId FROM HaneTuketim WHERE HaneNo = ? AND Zaman = ? LIMIT 1');
        $idStmt->execute([$haneNo, $time]);
        $olcumId = (int) $idStmt->fetchColumn();

        jsonOut([
            'data' => [
                'id' => $olcumId,
                'neighborhoodId' => $neighborhoodId,
                'householdNo' => $haneNo,
                'time' => $time,
                'litres' => $litresVal,
                'night' => (bool) $isNight,
            ],
            'meta' => ['status' => 'demo'],
        ], 201);
    }

    if ($method === 'GET' && preg_match('#^/households/([^/]+)/night-leak$#', $route, $m)) {
        requireAuthUser();
        $haneNo = urldecode($m[1]);
        $stmt = $pdo->prepare('SELECT Zaman, Litre FROM HaneTuketim WHERE HaneNo = ? ORDER BY Zaman ASC LIMIT 1000');
        $stmt->execute([$haneNo]);
        $rows = $stmt->fetchAll();
        if (!$rows) {
            jsonOut(['error' => 'not_found', 'message' => 'Bu hane için ölçüm yok.'], 404);
        }
        $result = detectNightLeak($rows);
        jsonOut(['data' => $result, 'meta' => ['status' => 'demo', 'readings' => count($rows)]]);
    }

    if ($method === 'GET' && preg_match('#^/households/([^/]+)$#', $route, $m)) {
        requireAuthUser();
        $haneNo = urldecode($m[1]);
        $household = $waterData['initialHouseholdData'] ?? [];
        $rows = $pdo->prepare('SELECT Zaman, Litre, GeceOlcumu FROM HaneTuketim WHERE HaneNo = ? ORDER BY Zaman ASC');
        $rows->execute([$haneNo]);
        $readings = $rows->fetchAll();
        jsonOut(['household' => $household, 'readings' => $readings]);
    }

    // ---------------- ELDER CARE NOTIFICATIONS (YAKIN BİLDİRİM & GERİ BİLDİRİM) ----------------
    if ($method === 'GET' && $route === '/elder-notifications') {
        requireAuthUser();
        $subscriberNo = trim((string) ($_GET['subscriberNo'] ?? ''));
        if ($subscriberNo !== '') {
            $stmt = $pdo->prepare('SELECT * FROM YakinBildirim WHERE AboneNo = ? ORDER BY BildirimId DESC LIMIT 25');
            $stmt->execute([$subscriberNo]);
        } else {
            $stmt = $pdo->query('SELECT * FROM YakinBildirim ORDER BY BildirimId DESC LIMIT 25');
        }
        $rows = $stmt->fetchAll();
        $mapped = array_map(static function ($r) {
            return [
                'id' => (int) $r['BildirimId'],
                'code' => 'BLD-' . str_pad((string) $r['BildirimId'], 4, '0', STR_PAD_LEFT),
                'subscriberNo' => $r['AboneNo'],
                'scenario' => $r['Senaryo'],
                'recipientName' => $r['AliciAd'],
                'recipientRelation' => $r['AliciYakinlik'],
                'recipientPhone' => $r['AliciTelefon'] ?? '',
                'recipientEmail' => $r['AliciEposta'] ?? '',
                'channels' => json_decode((string) $r['KanallarJson'], true) ?: [],
                'priority' => $r['Oncelik'],
                'message' => $r['Mesaj'],
                'valveStatus' => $r['VanaDurumu'],
                'deliveryStatus' => $r['IletimDurumu'],
                'emailStatus' => $r['EpostaDurumu'],
                'replyCode' => $r['YakinYaniti'],
                'replyText' => $r['YakinYanitMetni'],
                'replyAt' => $r['YakinYanitTarihi'],
                'createdAt' => $r['OlusturmaTarihi'],
            ];
        }, $rows);
        jsonOut(['notifications' => $mapped]);
    }

    if ($method === 'POST' && $route === '/elder-notifications') {
        $claims = requireAuthUser();
        $b = jsonInput();

        $subscriberNo = trim((string) ($b['subscriberNo'] ?? '45-YUN-002109'));
        $scenario = trim((string) ($b['scenario'] ?? 'inactivity_alarm'));
        $elderName = trim((string) ($b['elderName'] ?? 'Emine Demir'));
        $scenarioTitle = trim((string) ($b['scenarioTitle'] ?? 'Yaşlı Bakım Durum Bildirimi'));
        $recipientName = trim((string) ($b['recipientName'] ?? ''));
        $recipientRelation = trim((string) ($b['recipientRelation'] ?? '1. Derece Yakın'));
        $recipientPhone = trim((string) ($b['recipientPhone'] ?? ''));
        $recipientEmail = trim((string) ($b['recipientEmail'] ?? ''));
        $priority = in_array(($b['priority'] ?? 'uyari'), ['acil', 'uyari', 'bilgi'], true) ? (string) $b['priority'] : 'uyari';
        $message = trim((string) ($b['message'] ?? ''));
        $valveStatus = ($b['valveStatus'] ?? 'acik') === 'kapali' ? 'kapali' : 'acik';

        $allowedChannels = ['sms', 'push', 'email', 'ivr'];
        $rawChannels = is_array($b['channels'] ?? null) ? $b['channels'] : [];
        $channels = array_values(array_unique(array_filter(
            $rawChannels,
            static fn ($c) => is_string($c) && in_array($c, $allowedChannels, true)
        )));

        if ($recipientName === '' || mb_strlen($recipientName, 'UTF-8') < 2) {
            jsonOut(['error' => 'validation_error', 'message' => 'Lütfen geçerli bir yakın adı girin.'], 400);
        }
        if (!$channels) {
            jsonOut(['error' => 'validation_error', 'message' => 'En az bir bildirim kanalı (SMS, Push, E-posta veya Sesli Arama) seçmelisiniz.'], 400);
        }
        if ($message === '' || mb_strlen($message, 'UTF-8') < 8) {
            jsonOut(['error' => 'validation_error', 'message' => 'Bildirim mesajı en az 8 karakter olmalıdır.'], 400);
        }
        if (in_array('email', $channels, true) && $recipientEmail !== '' && !filter_var($recipientEmail, FILTER_VALIDATE_EMAIL)) {
            jsonOut(['error' => 'validation_error', 'message' => 'E-posta kanalı seçiliyse geçerli bir e-posta adresi girmelisiniz.'], 400);
        }

        // Aynı alıcı + senaryo için 15 saniye içinde mükerrer spam engeli
        $dupStmt = $pdo->prepare(
            'SELECT OlusturmaTarihi FROM YakinBildirim WHERE AboneNo = ? AND Senaryo = ? AND AliciAd = ? ORDER BY BildirimId DESC LIMIT 1'
        );
        $dupStmt->execute([$subscriberNo, $scenario, $recipientName]);
        $lastSent = $dupStmt->fetchColumn();
        if ($lastSent) {
            $elapsed = time() - strtotime((string) $lastSent);
            if ($elapsed >= 0 && $elapsed < 15) {
                $wait = 15 - $elapsed;
                jsonOut([
                    'error' => 'cooldown_active',
                    'retryAfter' => $wait,
                    'message' => "Aynı alıcıya az önce bildirim gönderildi. Tekrar göndermek için {$wait} saniye bekleyin.",
                ], 429);
            }
        }

        $emailStatus = 'yok';
        if (in_array('email', $channels, true)) {
            if ($recipientEmail !== '') {
                $priorityLabel = $priority === 'acil' ? 'ACİL' : ($priority === 'uyari' ? 'UYARI' : 'BİLGİ');
                $mailRes = sendElderNotificationEmail(
                    $recipientEmail,
                    $recipientName,
                    $elderName,
                    $subscriberNo,
                    $priorityLabel,
                    $scenarioTitle,
                    $message,
                    $valveStatus
                );
                if (!empty($mailRes['delivered'])) {
                    $emailStatus = 'smtp_gonderildi';
                } elseif (($mailRes['mode'] ?? '') === 'dev_console') {
                    $emailStatus = 'simulasyon';
                } else {
                    $emailStatus = 'hata';
                }
            } else {
                $emailStatus = 'simulasyon';
            }
        }

        $now = gmdate('c');
        $pdo->prepare(
            'INSERT INTO YakinBildirim (AboneNo, Senaryo, AliciAd, AliciYakinlik, AliciTelefon, AliciEposta, KanallarJson, Oncelik, Mesaj, VanaDurumu, IletimDurumu, EpostaDurumu, GonderenId, OlusturmaTarihi) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
        )->execute([
            $subscriberNo,
            $scenario,
            $recipientName,
            $recipientRelation,
            $recipientPhone !== '' ? $recipientPhone : null,
            $recipientEmail !== '' ? $recipientEmail : null,
            json_encode($channels, JSON_UNESCAPED_UNICODE),
            $priority,
            $message,
            $valveStatus,
            'gonderildi',
            $emailStatus,
            (int) $claims['sub'],
            $now,
        ]);

        $newId = (int) $pdo->lastInsertId();
        $code = 'BLD-' . str_pad((string) $newId, 4, '0', STR_PAD_LEFT);

        jsonOut([
            'notification' => [
                'id' => $newId,
                'code' => $code,
                'subscriberNo' => $subscriberNo,
                'scenario' => $scenario,
                'recipientName' => $recipientName,
                'recipientRelation' => $recipientRelation,
                'recipientPhone' => $recipientPhone,
                'recipientEmail' => $recipientEmail,
                'channels' => $channels,
                'priority' => $priority,
                'message' => $message,
                'valveStatus' => $valveStatus,
                'deliveryStatus' => 'gonderildi',
                'emailStatus' => $emailStatus,
                'replyCode' => null,
                'replyText' => null,
                'replyAt' => null,
                'createdAt' => $now,
            ],
        ], 201);
    }

    if ($method === 'PATCH' && preg_match('#^/elder-notifications/(\d+)/feedback$#', $route, $m)) {
        requireAuthUser();
        $nid = (int) $m[1];
        $b = jsonInput();

        $curStmt = $pdo->prepare('SELECT * FROM YakinBildirim WHERE BildirimId = ?');
        $curStmt->execute([$nid]);
        $cur = $curStmt->fetch();
        if (!$cur) {
            jsonOut(['error' => 'not_found', 'message' => 'Bildirim kaydı bulunamadı.'], 404);
        }

        $deliveryStatus = (string) ($b['deliveryStatus'] ?? $cur['IletimDurumu']);
        if (!in_array($deliveryStatus, ['gonderildi', 'iletildi', 'goruldu', 'yanitlandi'], true)) {
            $deliveryStatus = (string) $cur['IletimDurumu'];
        }

        $replyCode = array_key_exists('replyCode', $b) ? trim((string) $b['replyCode']) : ($cur['YakinYaniti'] ?? null);
        $replyText = array_key_exists('replyText', $b) ? trim((string) $b['replyText']) : ($cur['YakinYanitMetni'] ?? null);
        $replyAt = $cur['YakinYanitTarihi'] ?? null;

        if (!empty($replyCode) || !empty($replyText)) {
            $deliveryStatus = 'yanitlandi';
            $replyAt = gmdate('c');
        }

        $pdo->prepare(
            'UPDATE YakinBildirim SET IletimDurumu = ?, YakinYaniti = ?, YakinYanitMetni = ?, YakinYanitTarihi = ? WHERE BildirimId = ?'
        )->execute([$deliveryStatus, $replyCode ?: null, $replyText ?: null, $replyAt, $nid]);

        jsonOut([
            'status' => 'ok',
            'id' => $nid,
            'deliveryStatus' => $deliveryStatus,
            'replyCode' => $replyCode ?: null,
            'replyText' => $replyText ?: null,
            'replyAt' => $replyAt,
        ]);
    }

    // ---------------- STREAM TELEMETRY (SSE — Simülasyon SCADA) ----------------
    if ($method === 'GET' && $route === '/stream/telemetry') {
        header('Content-Type: text/event-stream; charset=utf-8');
        header('Cache-Control: no-cache, no-transform');
        if (function_exists('ob_end_flush')) {
            @ob_end_flush();
        }
        $tick = (int) floor(time() / 3);
        $wave = static fn (float $base, float $amp, float $phase, int $t): float =>
            $base + sin(($t + $phase) / 3.0) * $amp;
        $payload = [
            'simulated' => true,
            'at' => gmdate('c'),
            'items' => [
                ['label' => 'SONDAJ_KUYULARI', 'value' => '2.140+ KUYU', 'status' => 'good'],
                ['label' => 'AKPINAR_TERFI', 'value' => number_format($wave(410, 14, 0, $tick), 0) . ' L/sn', 'status' => 'good'],
                ['label' => 'ANA_DEPO_DOLULUK', 'value' => '%' . number_format($wave(71.4, 0.4, 2, $tick), 1), 'status' => 'good'],
                ['label' => 'YUNUSEMRE_DMA_04', 'value' => number_format($wave(3.28, 0.08, 4, $tick), 2) . ' bar', 'status' => 'good'],
                ['label' => 'MNF_GECE_DEBISI', 'value' => number_format($wave(14.2, 0.6, 6, $tick), 1) . ' m³/sa', 'status' => 'warn'],
            ],
        ];
        echo "retry: 3000\n";
        echo "event: telemetry\n";
        echo 'data: ' . json_encode($payload, JSON_UNESCAPED_UNICODE) . "\n\n";
        @flush();
        exit;
    }

    // ---------------- GEO & WATER BALANCE ----------------
    if ($method === 'GET' && $route === '/geo/districts') {
        $file = __DIR__ . '/../public/manisa-districts.geojson';
        if (!is_file($file)) {
            jsonOut(['error' => 'not_found'], 404);
        }
        header('Content-Type: application/json; charset=utf-8');
        readfile($file);
        exit;
    }

    if ($method === 'GET' && $route === '/geo/neighborhoods') {
        $file = __DIR__ . '/../public/manisa-neighborhoods.geojson';
        if (!is_file($file)) {
            jsonOut(['error' => 'not_found'], 404);
        }
        header('Content-Type: application/json; charset=utf-8');
        readfile($file);
        exit;
    }

    if ($method === 'GET' && $route === '/water-balance/neighborhoods') {
        $districtId = isset($_GET['districtId']) ? (int) $_GET['districtId'] : null;
        if ($districtId) {
            $stmt = $pdo->prepare('SELECT m.*, i.Ad AS IlceAd FROM Mahalle m JOIN Ilce i ON i.IlceId = m.IlceId WHERE m.IlceId = ? ORDER BY m.Ad ASC');
            $stmt->execute([$districtId]);
        } else {
            $stmt = $pdo->query('SELECT m.*, i.Ad AS IlceAd FROM Mahalle m JOIN Ilce i ON i.IlceId = m.IlceId ORDER BY i.Ad ASC, m.Ad ASC');
        }
        jsonOut(['data' => $stmt->fetchAll()]);
    }

    if ($method === 'POST' && $route === '/water-balance/neighborhoods') {
        $claims = requireAuthUser(true);
        $b = jsonInput();
        $districtId = (int) ($b['districtId'] ?? 0);
        $name = trim((string) ($b['name'] ?? ''));
        $pop = isset($b['population']) ? (int) $b['population'] : null;
        $lat = (float) ($b['lat'] ?? 0);
        $lng = (float) ($b['lng'] ?? 0);
        if ($districtId <= 0 || $name === '' || $lat < 38 || $lat > 39.5 || $lng < 26.5 || $lng > 29) {
            jsonOut(['error' => 'validation_error', 'message' => 'Geçerli ilçe, mahalle adı ve Manisa koordinatları gereklidir.'], 422);
        }
        $pdo->prepare('INSERT INTO Mahalle (IlceId, Ad, Nufus, Lat, Lng) VALUES (?, ?, ?, ?, ?)')
            ->execute([$districtId, $name, $pop, $lat, $lng]);
        $id = (int) $pdo->lastInsertId();
        jsonOut(['data' => ['MahalleId' => $id, 'IlceId' => $districtId, 'Ad' => $name, 'Nufus' => $pop, 'Lat' => $lat, 'Lng' => $lng]], 201);
    }

    // ---------------- CALCULATIONS ----------------
    if ($method === 'POST' && $route === '/calc/water-balance') {
        $b = jsonInput();
        jsonOut(calculateWaterBalance((float) ($b['suppliedLitres'] ?? 0), (float) ($b['measuredLitres'] ?? 0)));
    }

    if ($method === 'POST' && $route === '/calc/rain-harvest') {
        $b = jsonInput();
        jsonOut(calculateRainHarvest(
            (float) ($b['roofAreaM2'] ?? 0),
            (float) ($b['rainfallMm'] ?? 0),
            (float) ($b['tankCapacityLitres'] ?? 0),
            (float) ($b['waterUnitPriceTLPerM3'] ?? 35),
            (float) ($b['runoffCoefficient'] ?? DEFAULT_RUNOFF_COEFFICIENT)
        ));
    }

    if ($method === 'POST' && $route === '/calc/nexus') {
        $b = jsonInput();
        jsonOut(calculateNexus(
            (float) ($b['preventedLossM3'] ?? 0),
            (float) ($b['energyPerM3Kwh'] ?? 0.68),
            (float) ($b['electricityRateTLPerKwh'] ?? 4.25),
            (float) ($b['carbonFactorKgPerKwh'] ?? 0.442)
        ));
    }

    if ($method === 'POST' && $route === '/calc/scenario') {
        $b = jsonInput();
        jsonOut(calculateScenario(
            (float) ($b['pressureReductionBar'] ?? 0),
            (float) ($b['rainHarvestAdoptionPercent'] ?? 0),
            (float) ($b['smartMeterCoveragePercent'] ?? 0)
        ));
    }

    // ---------------- HARVEST SIMULATIONS ----------------
    if ($method === 'POST' && $route === '/harvest-simulations') {
        requireAuthUser();
        $b = jsonInput();
        $roof = (float) ($b['roofAreaM2'] ?? 0);
        $tank = (float) ($b['tankCapacityLitres'] ?? 0);
        $rain = (float) ($b['rainfallMm'] ?? 0);
        $runoff = (float) ($b['runoffCoefficient'] ?? DEFAULT_RUNOFF_COEFFICIENT);
        $unitPrice = max(0.0, (float) ($b['waterUnitPriceTLPerM3'] ?? 35));
        $district = trim((string) ($b['district'] ?? 'Yunusemre'));
        $neighborhood = trim((string) ($b['neighborhood'] ?? ''));

        if ($roof <= 0 || $tank <= 0 || $rain < 0) {
            jsonOut(['error' => 'validation_error', 'message' => 'Çatı alanı ve depo kapasitesi pozitif olmalıdır.'], 400);
        }

        $calc = calculateRainHarvest($roof, $rain, $tank, $unitPrice, $runoff);
        $mStmt = $pdo->prepare('SELECT m.MahalleId FROM Mahalle m JOIN Ilce i ON i.IlceId = m.IlceId WHERE m.Ad = ? OR i.Ad = ? LIMIT 1');
        $mStmt->execute([$neighborhood, $district]);
        $mahalleId = $mStmt->fetchColumn() ?: 1;

        $now = gmdate('c');
        $pdo->prepare(
            'INSERT INTO HasatSimulasyonu (MahalleId, CatiAlaniM2, DepoLitre, AylikYagisMm, HasatLitre, TasanLitre, Tarih) VALUES (?, ?, ?, ?, ?, ?, ?)'
        )->execute([(int) $mahalleId, $roof, $tank, $rain, $calc['storedLitres'], $calc['overflowLitres'], $now]);

        jsonOut(['id' => (int) $pdo->lastInsertId(), 'result' => $calc, 'createdAt' => $now], 201);
    }

    if ($method === 'GET' && $route === '/harvest-simulations') {
        requireAuthUser();
        $rows = $pdo->query(
            'SELECT h.*, m.Ad AS MahalleAd, i.Ad AS IlceAd FROM HasatSimulasyonu h JOIN Mahalle m ON m.MahalleId = h.MahalleId JOIN Ilce i ON i.IlceId = m.IlceId ORDER BY h.SimulasyonId DESC LIMIT 20'
        )->fetchAll();
        jsonOut(['simulations' => $rows]);
    }

    // ---------------- LEAK REPORTS ----------------
    $mapLeakRow = static function (array $r): array {
        $st = $r['status'];
        $stage = isset($r['stage']) && (int) $r['stage'] >= 1 ? (int) $r['stage'] : ($st === 'resolved' ? 4 : ($st === 'reviewing' ? 2 : 1));
        $hist = json_decode((string) ($r['stage_history'] ?? '[]'), true);
        if (!is_array($hist)) {
            $hist = [];
        }
        return [
            'id' => $r['id'],
            'neighborhood' => $r['neighborhood'],
            'district' => $r['district'],
            'street' => $r['street'],
            'description' => $r['description'],
            'severity' => $r['severity'],
            'categoryType' => $r['category_type'] ?? 'icme_suyu_hat',
            'pipeDiameter' => $r['pipe_diameter'] ?? '',
            'afterPhotoUrl' => $r['after_photo_url'] ?? '',
            'parentReportId' => $r['parent_report_id'] ?? null,
            'userId' => isset($r['user_id']) && $r['user_id'] !== null ? (int) $r['user_id'] : null,
            'hasPhoto' => (bool) $r['has_photo'],
            'lat' => (float) $r['lat'],
            'lng' => (float) $r['lng'],
            'status' => $st,
            'stage' => $stage,
            'assignedTeam' => $r['assigned_team'] ?? '',
            'stageNote' => $r['stage_note'] ?? '',
            'stageHistory' => $hist,
            'createdAt' => $r['created_at'],
            'updatedAt' => $r['updated_at'],
        ];
    };

    if ($method === 'GET' && $route === '/leak-reports/mine') {
        $claims = requireAuthUser();
        $stmt = $pdo->prepare('SELECT id, neighborhood, district, street, description, severity, category_type, pipe_diameter, after_photo_url, parent_report_id, user_id, has_photo, lat, lng, status, stage, assigned_team, stage_note, stage_history, created_at, updated_at FROM leak_reports WHERE user_id = ? ORDER BY created_at DESC LIMIT 100');
        $stmt->execute([(int) $claims['sub']]);
        jsonOut(['reports' => array_map($mapLeakRow, $stmt->fetchAll())]);
    }

    if ($method === 'GET' && $route === '/leak-reports') {
        requireAuthUser();
        $rows = $pdo->query('SELECT id, neighborhood, district, street, description, severity, category_type, pipe_diameter, after_photo_url, parent_report_id, user_id, has_photo, lat, lng, status, stage, assigned_team, stage_note, stage_history, created_at, updated_at FROM leak_reports ORDER BY created_at DESC LIMIT 200')->fetchAll();
        jsonOut(['reports' => array_map($mapLeakRow, $rows)]);
    }

    if ($method === 'POST' && $route === '/leak-reports') {
        $claims = requireAuthUser();
        checkRateLimit($pdo, 'leak_create', 15, 600, (string) $claims['sub']);
        $b = jsonInput();
        $neighborhood = trim((string) ($b['neighborhood'] ?? ''));
        $district = trim((string) ($b['district'] ?? 'Yunusemre'));
        $street = trim((string) ($b['street'] ?? ''));
        $description = trim((string) ($b['description'] ?? ''));
        $severity = (string) ($b['severity'] ?? 'medium');
        $categoryType = (string) ($b['categoryType'] ?? 'icme_suyu_hat');
        $allowedCatTypes = ['icme_suyu_hat', 'bransman', 'kanalizasyon', 'sayac_vana', 'su_kalitesi'];
        if (!in_array($categoryType, $allowedCatTypes, true)) {
            $categoryType = 'icme_suyu_hat';
        }
        $lat = (float) ($b['lat'] ?? 38.6191);
        $lng = (float) ($b['lng'] ?? 27.4289);
        $photos = is_array($b['photos'] ?? null) ? $b['photos'] : [];

        if (!$neighborhood || !$description || !in_array($severity, ['low', 'medium', 'high'], true)) {
            jsonOut(['error' => 'validation_error', 'message' => 'Mahalle, açıklama ve önem derecesi zorunludur.'], 400);
        }
        if ($lat < 37.8 || $lat > 39.6 || $lng < 26.5 || $lng > 29.3) {
            jsonOut(['error' => 'validation_error', 'message' => 'Koordinatlar Manisa il sınırları içinde olmalıdır.'], 400);
        }

        // Fotoğraf boyut ve MIME güvenliği (en fazla 3 adet, her biri <= 1.5 MB base64)
        $validPhotos = [];
        foreach (array_slice($photos, 0, 3) as $p) {
            $mime = (string) ($p['mimeType'] ?? 'image/jpeg');
            $dataUrl = (string) ($p['dataUrl'] ?? '');
            if (!in_array($mime, ['image/jpeg', 'image/png', 'image/webp'], true)) {
                continue;
            }
            if (!preg_match('#^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$#', $dataUrl) || strlen($dataUrl) > 1500000) {
                continue;
            }
            $validPhotos[] = ['name' => mb_substr((string) ($p['name'] ?? 'foto.jpg'), 0, 120, 'UTF-8'), 'mime' => $mime, 'dataUrl' => $dataUrl];
        }

        $id = 'leak-' . bin2hex(random_bytes(6));
        $deleteToken = bin2hex(random_bytes(16));
        $now = gmdate('c');

        $mStmt = $pdo->prepare('SELECT m.MahalleId FROM Mahalle m JOIN Ilce i ON i.IlceId = m.IlceId WHERE m.Ad = ? AND i.Ad = ? LIMIT 1');
        $mStmt->execute([$neighborhood, $district]);
        $mahalleId = $mStmt->fetchColumn() ?: null;

        $pdo->prepare(
            'INSERT INTO leak_reports (id, neighborhood, district, street, description, severity, category_type, user_id, has_photo, lat, lng, delete_token_hash, status, created_at, updated_at, MahalleId) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
        )->execute([
            $id, $neighborhood, $district, $street ?: null, $description, $severity, $categoryType, (int) $claims['sub'],
            count($validPhotos) > 0 ? 1 : 0, $lat, $lng, hash_hmac('sha256', $deleteToken, authSecret()),
            'received', $now, $now, $mahalleId ? (int) $mahalleId : null,
        ]);

        if (count($validPhotos) > 0) {
            $insPhoto = $pdo->prepare(
                'INSERT INTO KacakFotograf (IhbarId, DosyaAdi, MimeTuru, VeriUrl, OlusturmaTarihi) VALUES (?, ?, ?, ?, ?)'
            );
            foreach ($validPhotos as $vp) {
                $insPhoto->execute([$id, $vp['name'], $vp['mime'], $vp['dataUrl'], $now]);
            }
        }

        jsonOut([
            'report' => [
                'id' => $id,
                'neighborhood' => $neighborhood,
                'district' => $district,
                'street' => $street ?: null,
                'description' => $description,
                'severity' => $severity,
                'categoryType' => $categoryType,
                'userId' => (int) $claims['sub'],
                'hasPhoto' => count($validPhotos) > 0,
                'lat' => $lat,
                'lng' => $lng,
                'status' => 'received',
                'stage' => 1,
                'createdAt' => $now,
                'updatedAt' => $now,
            ],
            'deleteToken' => $deleteToken,
        ], 201);
    }

    if (preg_match('#^/leak-reports/([^/]+)/photos$#', $route, $m) && $method === 'GET') {
        requireAuthUser();
        $id = $m[1];
        $stmt = $pdo->prepare('SELECT FotografId, DosyaAdi, MimeTuru, VeriUrl, OlusturmaTarihi FROM KacakFotograf WHERE IhbarId = ?');
        $stmt->execute([$id]);
        $photos = array_map(static fn ($r) => [
            'id' => (int) $r['FotografId'],
            'name' => $r['DosyaAdi'],
            'mimeType' => $r['MimeTuru'],
            'dataUrl' => $r['VeriUrl'],
            'createdAt' => $r['OlusturmaTarihi'],
        ], $stmt->fetchAll());
        jsonOut(['photos' => $photos]);
    }

    if (preg_match('#^/leak-reports/([^/]+)/merge$#', $route, $m) && $method === 'POST') {
        $claims = requireAuthUser(true);
        $childId = $m[1];
        $b = jsonInput();
        $parentId = trim((string) ($b['parentReportId'] ?? ''));
        if ($parentId === '' || $parentId === $childId) {
            jsonOut(['error' => 'validation_error', 'message' => 'Geçerli bir ana iş emri ID\'si seçin.'], 400);
        }
        $pCheck = $pdo->prepare('SELECT id, stage, status, assigned_team FROM leak_reports WHERE id = ?');
        $pCheck->execute([$parentId]);
        $parent = $pCheck->fetch();
        if (!$parent) {
            jsonOut(['error' => 'not_found', 'message' => 'Ana iş emri bulunamadı.'], 404);
        }
        $now = gmdate('c');
        $pdo->prepare('UPDATE leak_reports SET parent_report_id = ?, status = ?, stage = ?, assigned_team = ?, stage_note = ?, updated_at = ?, GuncelleyenId = ? WHERE id = ?')
            ->execute([$parentId, $parent['status'], (int) ($parent['stage'] ?: 1), (string) ($parent['assigned_team'] ?? ''), "Mükerrer bildirim: #{$parentId} ana iş emri ile birleştirildi.", $now, (int) $claims['sub'], $childId]);
        logAudit($pdo, $claims, 'ihbar_birlestir', $childId, ['parentReportId' => $parentId]);
        jsonOut(['status' => 'ok', 'id' => $childId, 'parentReportId' => $parentId]);
    }

    if (preg_match('#^/leak-reports/([^/]+)$#', $route, $m)) {
        $id = $m[1];
        if ($method === 'PATCH') {
            $claims = requireAuthUser(true);
            $b = jsonInput();

            $curStmt = $pdo->prepare('SELECT status, stage, assigned_team, stage_note, stage_history, pipe_diameter, after_photo_url, user_id, neighborhood FROM leak_reports WHERE id = ?');
            $curStmt->execute([$id]);
            $cur = $curStmt->fetch();
            if (!$cur) {
                jsonOut(['error' => 'not_found', 'message' => 'İhbar bulunamadı.'], 404);
            }

            $stage = isset($b['stage']) ? (int) $b['stage'] : null;
            $status = isset($b['status']) ? (string) $b['status'] : '';

            if ($stage !== null) {
                if ($stage < 1 || $stage > 4) {
                    jsonOut(['error' => 'validation_error', 'message' => 'Aşama 1 ile 4 arasında olmalıdır.'], 400);
                }
                if ($status === '') {
                    $status = $stage >= 4 ? 'resolved' : ($stage >= 2 ? 'reviewing' : 'received');
                }
            } else {
                if (!in_array($status, ['received', 'reviewing', 'resolved'], true)) {
                    jsonOut(['error' => 'validation_error', 'message' => 'Geçersiz durum değeri.'], 400);
                }
                $stage = $status === 'resolved' ? 4 : ($status === 'reviewing' ? 2 : 1);
            }

            $assignedTeam = array_key_exists('assignedTeam', $b) ? trim((string) $b['assignedTeam']) : (string) ($cur['assigned_team'] ?? '');
            $stageNote = array_key_exists('stageNote', $b) ? trim((string) $b['stageNote']) : (string) ($cur['stage_note'] ?? '');
            $pipeDiameter = array_key_exists('pipeDiameter', $b) ? trim((string) $b['pipeDiameter']) : (string) ($cur['pipe_diameter'] ?? '');
            $afterPhotoUrl = (string) ($cur['after_photo_url'] ?? '');
            if (!empty($b['afterPhotoUrl']) && is_string($b['afterPhotoUrl'])) {
                $candPhoto = $b['afterPhotoUrl'];
                if (preg_match('#^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$#', $candPhoto) && strlen($candPhoto) <= 1500000) {
                    $afterPhotoUrl = $candPhoto;
                }
            }

            $hist = json_decode((string) ($cur['stage_history'] ?? '[]'), true);
            if (!is_array($hist)) {
                $hist = [];
            }
            $now = gmdate('c');
            $hist[] = [
                'stage' => $stage,
                'status' => $status,
                'team' => $assignedTeam,
                'note' => $stageNote,
                'by' => (string) ($claims['fullName'] ?? $claims['username'] ?? 'MASKİ Yetkilisi'),
                'at' => $now,
            ];

            $pdo->prepare('UPDATE leak_reports SET status = ?, stage = ?, assigned_team = ?, stage_note = ?, pipe_diameter = ?, after_photo_url = ?, stage_history = ?, updated_at = ?, GuncelleyenId = ? WHERE id = ?')
                ->execute([$status, $stage, $assignedTeam, $stageNote, $pipeDiameter ?: null, $afterPhotoUrl ?: null, json_encode($hist, JSON_UNESCAPED_UNICODE), $now, (int) $claims['sub'], $id]);

            // Bağlı mükerrer çocuk bildirimleri de eş zamanlı güncelle
            $pdo->prepare('UPDATE leak_reports SET status = ?, stage = ?, assigned_team = ?, updated_at = ? WHERE parent_report_id = ?')
                ->execute([$status, $stage, $assignedTeam, $now, $id]);

            logAudit($pdo, $claims, 'ihbar_asama_guncelle', $id, ['stage' => $stage, 'team' => $assignedTeam, 'pipeDiameter' => $pipeDiameter]);

            // İhbar sahibi kayıtlı vatandaşsa ve SMTP açıksa bilgilendir
            if (!empty($cur['user_id'])) {
                $uStmt = $pdo->prepare('SELECT AdSoyad, Eposta FROM Kullanici WHERE KullaniciId = ?');
                $uStmt->execute([(int) $cur['user_id']]);
                $owner = $uStmt->fetch();
                if ($owner && !empty($owner['Eposta'])) {
                    $stageTitles = [1 => 'İhbar Alındı & Doğrulama', 2 => 'Saha Ekibi Sevk & Tespit', 3 => 'Hat İzolasyonu & Onarım', 4 => 'Basınç Testi & Çözüldü'];
                    sendLeakStatusEmail((string) $owner['Eposta'], (string) ($owner['AdSoyad'] ?: 'Vatandaş'), $id, (string) $cur['neighborhood'], $stage, $stageTitles[$stage] ?? 'Güncellendi', $assignedTeam, $stageNote);
                }
            }

            jsonOut([
                'status' => 'ok',
                'id' => $id,
                'newStatus' => $status,
                'stage' => $stage,
                'assignedTeam' => $assignedTeam,
                'stageNote' => $stageNote,
                'pipeDiameter' => $pipeDiameter,
                'afterPhotoUrl' => $afterPhotoUrl,
                'stageHistory' => $hist,
                'updatedAt' => $now,
            ]);
        }
        if ($method === 'DELETE') {
            $token = $_SERVER['HTTP_X_DELETE_TOKEN'] ?? '';
            $claims = verifyAuthToken(bearerTokenFromRequest());
            $stmt = $pdo->prepare('SELECT delete_token_hash, user_id FROM leak_reports WHERE id = ?');
            $stmt->execute([$id]);
            $row = $stmt->fetch();
            if (!$row) {
                jsonOut(['error' => 'not_found', 'message' => 'İhbar bulunamadı.'], 404);
            }
            $isMuni = $claims && ($claims['role'] ?? '') === 'municipality';
            $isOwner = $claims && !empty($row['user_id']) && ((int) $row['user_id'] === (int) $claims['sub']);
            $validToken = $token && $row['delete_token_hash'] && hash_equals($row['delete_token_hash'], hash_hmac('sha256', $token, authSecret()));
            if (!$isMuni && !$isOwner && !$validToken) {
                jsonOut(['error' => 'forbidden', 'message' => 'Silme yetkiniz yok.'], 403);
            }
            $pdo->prepare('DELETE FROM leak_reports WHERE id = ?')->execute([$id]);
            if ($isMuni) {
                logAudit($pdo, $claims, 'ihbar_sil', $id);
            }
            jsonOut(['status' => 'ok']);
        }
    }

    // ---------------- MASKİ OPERASYON: KESİNTİLER, KUYULAR, SU KALİTESİ, DENETİM İZİ ----------------
    if ($method === 'GET' && $route === '/outages') {
        requireAuthUser();
        $rows = $pdo->query("SELECT * FROM SuKesintisi ORDER BY CASE Durum WHEN 'aktif' THEN 0 WHEN 'planli' THEN 1 ELSE 2 END, KesintiId DESC LIMIT 50")->fetchAll();
        jsonOut(['outages' => $rows]);
    }

    if ($method === 'POST' && $route === '/outages') {
        $claims = requireAuthUser(true);
        $b = jsonInput();
        $ilce = trim((string) ($b['ilce'] ?? ''));
        $mahalle = trim((string) ($b['mahalle'] ?? ''));
        $baslik = trim((string) ($b['baslik'] ?? ''));
        $neden = trim((string) ($b['neden'] ?? ''));
        $baslangic = trim((string) ($b['baslangic'] ?? ''));
        $bitis = trim((string) ($b['tahminiBitis'] ?? ''));
        $durum = in_array(($b['durum'] ?? 'aktif'), ['planli', 'aktif', 'tamamlandi'], true) ? (string) $b['durum'] : 'aktif';
        $tanker = !empty($b['tankerDestegi']) ? 1 : 0;
        $lat = isset($b['lat']) && is_numeric($b['lat']) ? (float) $b['lat'] : null;
        $lng = isset($b['lng']) && is_numeric($b['lng']) ? (float) $b['lng'] : null;
        if ($ilce === '' || $mahalle === '' || $baslik === '' || $baslangic === '' || $bitis === '') {
            jsonOut(['error' => 'validation_error', 'message' => 'İlçe, mahalle, başlık ve başlangıç/bitiş zamanı zorunludur.'], 400);
        }
        $now = gmdate('c');
        $pdo->prepare('INSERT INTO SuKesintisi (Ilce, Mahalle, Baslik, Neden, Baslangic, TahminiBitis, Durum, TankerDestegi, Lat, Lng, OlusturanId, OlusturmaTarihi) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
            ->execute([$ilce, $mahalle, $baslik, $neden ?: 'Şebeke bakım/onarım çalışması', $baslangic, $bitis, $durum, $tanker, $lat, $lng, (int) $claims['sub'], $now]);
        $newId = (int) $pdo->lastInsertId();
        logAudit($pdo, $claims, 'kesinti_ekle', "{$ilce} - {$mahalle}", ['id' => $newId, 'durum' => $durum]);
        jsonOut(['id' => $newId, 'status' => 'ok'], 201);
    }

    if (preg_match('#^/outages/(\d+)$#', $route, $m)) {
        $claims = requireAuthUser(true);
        $oid = (int) $m[1];
        if ($method === 'PATCH') {
            $b = jsonInput();
            $durum = (string) ($b['durum'] ?? '');
            if (!in_array($durum, ['planli', 'aktif', 'tamamlandi'], true)) {
                jsonOut(['error' => 'validation_error', 'message' => 'Geçersiz kesinti durumu.'], 400);
            }
            $pdo->prepare('UPDATE SuKesintisi SET Durum = ? WHERE KesintiId = ?')->execute([$durum, $oid]);
            logAudit($pdo, $claims, 'kesinti_guncelle', "Kesinti #{$oid}", ['durum' => $durum]);
            jsonOut(['status' => 'ok']);
        }
        if ($method === 'DELETE') {
            $pdo->prepare('DELETE FROM SuKesintisi WHERE KesintiId = ?')->execute([$oid]);
            logAudit($pdo, $claims, 'kesinti_sil', "Kesinti #{$oid}");
            jsonOut(['status' => 'ok']);
        }
    }

    if ($method === 'GET' && $route === '/wells') {
        requireAuthUser(true);
        $rows = $pdo->query('SELECT * FROM SondajKuyusu ORDER BY VerimYuzde ASC, Ilce ASC')->fetchAll();
        $mapped = array_map(static function ($w) {
            $eta = max(0.10, ((float) $w['VerimYuzde']) / 100.0);
            $kwhPerM3 = round((WATER_GRAVITY_CONSTANT * (float) $w['DinamikSeviyeM']) / (KWH_JOULE_FACTOR * $eta), 3);
            $w['ozgulEnerjiKwhM3'] = $kwhPerM3;
            $w['verimAlarmi'] = ((float) $w['VerimYuzde']) < 55.0;
            return $w;
        }, $rows);
        jsonOut(['wells' => $mapped]);
    }

    if (preg_match('#^/wells/(\d+)$#', $route, $m) && $method === 'PATCH') {
        $claims = requireAuthUser(true);
        $wid = (int) $m[1];
        $b = jsonInput();
        $durum = in_array(($b['durum'] ?? ''), ['aktif', 'bakim', 'arizali'], true) ? (string) $b['durum'] : null;
        $verim = isset($b['verimYuzde']) && is_numeric($b['verimYuzde']) ? max(10.0, min(100.0, (float) $b['verimYuzde'])) : null;
        if ($durum !== null) {
            $pdo->prepare('UPDATE SondajKuyusu SET Durum = ?, GuncellemeTarihi = ? WHERE KuyuId = ?')->execute([$durum, gmdate('c'), $wid]);
        }
        if ($verim !== null) {
            $pdo->prepare('UPDATE SondajKuyusu SET VerimYuzde = ?, GuncellemeTarihi = ? WHERE KuyuId = ?')->execute([$verim, gmdate('c'), $wid]);
        }
        logAudit($pdo, $claims, 'kuyu_guncelle', "Kuyu #{$wid}", $b);
        jsonOut(['status' => 'ok']);
    }

    if ($method === 'GET' && $route === '/water-quality') {
        requireAuthUser();
        $rows = $pdo->query('SELECT * FROM SuKaliteOlcum ORDER BY OlcumId DESC LIMIT 40')->fetchAll();
        jsonOut(['samples' => $rows]);
    }

    if ($method === 'POST' && $route === '/water-quality') {
        $claims = requireAuthUser(true);
        $b = jsonInput();
        $ilce = trim((string) ($b['ilce'] ?? ''));
        $nokta = trim((string) ($b['nokta'] ?? ''));
        $klor = (float) ($b['serbestKlorMgL'] ?? 0);
        $ph = (float) ($b['ph'] ?? 7.4);
        $bulanik = (float) ($b['bulaniklikNtu'] ?? 0.5);
        $iletken = (float) ($b['iletkenlikUs'] ?? 600);
        if ($ilce === '' || $nokta === '') {
            jsonOut(['error' => 'validation_error', 'message' => 'İlçe ve numune noktası zorunludur.'], 400);
        }
        // İnsani Tüketim Amaçlı Sular Hakkında Yönetmelik uygunluk kontrolü
        $uygun = ($klor >= 0.2 && $klor <= 0.5 && $ph >= 6.5 && $ph <= 9.5 && $bulanik <= 1.0 && $iletken <= 2500) ? 1 : 0;
        $pdo->prepare('INSERT INTO SuKaliteOlcum (Ilce, Nokta, SerbestKlorMgL, Ph, BulaniklikNtu, IletkenlikUs, Uygun, Tarih) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
            ->execute([$ilce, $nokta, $klor, $ph, $bulanik, $iletken, $uygun, gmdate('c')]);
        logAudit($pdo, $claims, 'su_kalite_ekle', "{$ilce} - {$nokta}", ['klor' => $klor, 'ph' => $ph, 'uygun' => (bool) $uygun]);
        jsonOut(['status' => 'ok', 'uygun' => (bool) $uygun], 201);
    }

    if ($method === 'GET' && $route === '/admin/audit-logs') {
        requireAuthUser(true, true);
        $rows = $pdo->query('SELECT * FROM DenetimKaydi ORDER BY KayitId DESC LIMIT 80')->fetchAll();
        jsonOut(['logs' => $rows]);
    }

    // ---------------- MUNICIPALITY WATER COST (BELEDİYE ÖZEL) ----------------
    if ($method === 'GET' && $route === '/municipality/cost/reference') {
        requireAuthUser(true);

        $tariffs = $pdo->query('SELECT * FROM TarifeAyar ORDER BY AyarId ASC')->fetchAll();
        $districts = $pdo->query('SELECT IlceId, Ad, VerilenM3, OlculenM3 FROM Ilce ORDER BY Ad ASC')->fetchAll();

        $totalDailySuppliedM3 = 0.0;
        $totalDailyMeasuredM3 = 0.0;
        foreach ($districts as $d) {
            $totalDailySuppliedM3 += (float) $d['VerilenM3'];
            $totalDailyMeasuredM3 += (float) $d['OlculenM3'];
        }

        jsonOut([
            'verifiedReferences' => [
                [
                    'code' => '2560_MD23',
                    'title' => '2560 Sayılı Kanun Md. 23 & Ek Md. 5',
                    'summary' => 'Tarifeler yönetim-işletme giderleri, amortismanlar, yenileme/ıslah masrafları ve bir kâr oranı esas alınarak belirlenir.',
                ],
                [
                    'code' => 'AYM_2012_16',
                    'title' => 'Anayasa Mahkemesi E:2011/6, K:2012/16',
                    'summary' => 'Kâr oranındaki "en az %10" alt sınırı iptal edilmiştir; idare %0 dahil takdir yetkisine sahiptir.',
                ],
                [
                    'code' => '2872_MD18',
                    'title' => '2872 Sayılı Çevre Kanunu Md. 18/1-b',
                    'summary' => 'Net (vergisiz) su ve atıksu tahsilatının %1\'i Çevre Katkı Payı olarak Bakanlığa aktarılır.',
                ],
                [
                    'code' => 'SU_KAYIP_2028',
                    'title' => 'Su Kayıplarının Kontrolü Yönetmeliği (Tarım ve Orman Bak.)',
                    'summary' => 'Büyükşehirler için yasal kayıp hedefi: 2023\'e kadar ≤ %30, 2028 sonuna kadar ≤ %25.',
                ],
                [
                    'code' => 'MASKI_SONDAJ',
                    'title' => 'Manisa MASKİ Yeraltı Su Kaynağı Profili',
                    'summary' => 'İçme suyunun ~%98\'i 2.140+ sondaj kuyusundan, ortalama 250–300 m derinlikten elektrikle çıkarılır (manisa.bel.tr).',
                ],
                [
                    'code' => 'MASKI_2026_GK',
                    'title' => 'MASKİ 2026 1. Olağan Genel Kurulu & Sayıştay 2019',
                    'summary' => 'Mesken kademeleri 0–12, 13–22, 23+ m³. 30 günü aşan okumalarda kademeler günlük orantıyla genişletilir. Hat bakım bedeli 2020\'de kaldırıldı.',
                ],
                [
                    'code' => 'GIB_CTV_2026',
                    'title' => '2464 Sayılı Kanun Mük. Md. 44 & GİB Tebliği Seri No: 59',
                    'summary' => '2026 büyükşehir konut ÇTV tutarı 4,00 TL/m³ (işyerinde su tüketiminden alınmaz).',
                ],
                [
                    'code' => 'EPDK_2026_NOT',
                    'title' => 'EPDK Elektrik Abone Grubu Bilgi Notu',
                    'summary' => 'Su/arıtma tesisleri Sanayi Sicil ile Sanayi tarifesine (2026 AG ~4,81 TL/kWh), aksi halde Kamu/Özel Hizmetler (~5,93+ TL/kWh) grubuna girer; fatura birim fiyatı operatörce girilmelidir.',
                ],
            ],
            'constants' => [
                'gravity' => WATER_GRAVITY_CONSTANT,
                'envContributionRatePercent' => 1.0,
                'legalLossTarget2023Percent' => 30.0,
                'legalLossTarget2028Percent' => 25.0,
                'manisaTypicalHeadRangeM' => [250, 300],
            ],
            'tariffs' => $tariffs,
            'districtSummary' => [
                'dailySuppliedM3' => round($totalDailySuppliedM3, 2),
                'dailyMeasuredM3' => round($totalDailyMeasuredM3, 2),
                'monthlySuppliedM3' => round($totalDailySuppliedM3 * 30, 2),
                'monthlyMeasuredM3' => round($totalDailyMeasuredM3 * 30, 2),
                'yearlySuppliedM3' => round($totalDailySuppliedM3 * 365, 2),
                'yearlyMeasuredM3' => round($totalDailyMeasuredM3 * 365, 2),
                'districts' => $districts,
            ],
        ]);
    }

    if ($method === 'POST' && $route === '/municipality/cost/calculate') {
        requireAuthUser(true);
        $b = jsonInput();
        $costResult = calculateMunicipalWaterCost($b);

        $billResult = null;
        if (!empty($b['billPreview']) && is_array($b['billPreview'])) {
            $bp = $b['billPreview'];
            $group = (string) ($bp['aboneGrubu'] ?? 'mesken');
            $stmt = $pdo->prepare('SELECT * FROM TarifeAyar WHERE AboneGrubu = ? LIMIT 1');
            $stmt->execute([$group]);
            $tariffRow = $stmt->fetch() ?: [];
            if (!empty($bp['tariffOverride']) && is_array($bp['tariffOverride'])) {
                $tariffRow = array_merge($tariffRow, $bp['tariffOverride'], ['AboneGrubu' => $group]);
            }
            $billResult = calculateSubscriberBill(
                $tariffRow,
                (float) ($bp['consumptionM3'] ?? 15),
                (int) ($bp['readingDays'] ?? 30),
                (bool) ($bp['prorateOver30Days'] ?? true),
                (float) $costResult['unitCostBilledTL']
            );
        }

        jsonOut([
            'cost' => $costResult,
            'bill' => $billResult,
        ]);
    }

    if ($method === 'GET' && $route === '/municipality/cost/scenarios') {
        requireAuthUser(true);
        $rows = $pdo->query(
            'SELECT s.*, k.AdSoyad AS OlusturanAd FROM MaliyetSenaryosu s LEFT JOIN Kullanici k ON k.KullaniciId = s.OlusturanId ORDER BY s.SenaryoId DESC LIMIT 50'
        )->fetchAll();
        $mapped = array_map(static function ($r) {
            return [
                'id' => (int) $r['SenaryoId'],
                'name' => $r['Ad'],
                'periodType' => $r['DonemTuru'],
                'scope' => $r['Kapsam'],
                'producedM3' => (float) $r['UretilenM3'],
                'billedM3' => (float) $r['FaturalananM3'],
                'energyMode' => $r['EnerjiModu'],
                'params' => json_decode((string) $r['ParametreJson'], true) ?: [],
                'result' => json_decode((string) $r['SonucJson'], true) ?: [],
                'sourceNote' => $r['KaynakNotu'] ?? '',
                'createdBy' => $r['OlusturanAd'] ?? 'MASKİ Yetkilisi',
                'createdAt' => $r['OlusturmaTarihi'],
            ];
        }, $rows);
        jsonOut(['scenarios' => $mapped]);
    }

    if ($method === 'POST' && $route === '/municipality/cost/scenarios') {
        $claims = requireAuthUser(true);
        $b = jsonInput();

        $name = trim((string) ($b['name'] ?? ''));
        $periodType = (string) ($b['periodType'] ?? 'aylik');
        $scope = trim((string) ($b['scope'] ?? 'Manisa Geneli'));
        $sourceNote = trim((string) ($b['sourceNote'] ?? ''));

        if ($name === '' || mb_strlen($name, 'UTF-8') > 120) {
            jsonOut(['error' => 'validation_error', 'message' => 'Senaryo adı zorunludur (en fazla 120 karakter).'], 400);
        }
        if (!in_array($periodType, ['aylik', 'yillik'], true)) {
            jsonOut(['error' => 'validation_error', 'message' => 'Dönem türü "aylik" veya "yillik" olmalıdır.'], 400);
        }

        $calc = calculateMunicipalWaterCost($b);
        $now = gmdate('c');

        $paramsToStore = [
            'producedM3' => (float) ($b['producedM3'] ?? 0),
            'billedM3' => (float) ($b['billedM3'] ?? 0),
            'physicalLossSharePercent' => (float) ($b['physicalLossSharePercent'] ?? 70),
            'energyMode' => (string) ($b['energyMode'] ?? 'fizik'),
            'pumping' => $b['pumping'] ?? null,
            'expenses' => $b['expenses'] ?? [],
            'profitMarginPercent' => (float) ($b['profitMarginPercent'] ?? 0),
            'avgSalePriceTLPerM3' => (float) ($b['avgSalePriceTLPerM3'] ?? 0),
        ];

        $pdo->prepare(
            'INSERT INTO MaliyetSenaryosu (Ad, DonemTuru, Kapsam, UretilenM3, FaturalananM3, EnerjiModu, ParametreJson, SonucJson, KaynakNotu, OlusturanId, OlusturmaTarihi) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
        )->execute([
            $name,
            $periodType,
            $scope !== '' ? $scope : 'Manisa Geneli',
            $calc['volumes']['producedM3'],
            $calc['volumes']['billedM3'],
            $calc['energyMode'],
            json_encode($paramsToStore, JSON_UNESCAPED_UNICODE),
            json_encode($calc, JSON_UNESCAPED_UNICODE),
            $sourceNote,
            (int) $claims['sub'],
            $now,
        ]);

        jsonOut([
            'id' => (int) $pdo->lastInsertId(),
            'name' => $name,
            'result' => $calc,
            'createdAt' => $now,
        ], 201);
    }

    if (preg_match('#^/municipality/cost/scenarios/(\d+)$#', $route, $m) && $method === 'DELETE') {
        requireAuthUser(true);
        $stmt = $pdo->prepare('DELETE FROM MaliyetSenaryosu WHERE SenaryoId = ?');
        $stmt->execute([(int) $m[1]]);
        if ($stmt->rowCount() === 0) {
            jsonOut(['error' => 'not_found', 'message' => 'Maliyet senaryosu bulunamadı.'], 404);
        }
        jsonOut(['status' => 'ok', 'deletedId' => (int) $m[1]]);
    }

    if (preg_match('#^/municipality/cost/tariffs/(mesken|isyeri|kirsal)$#', $route, $m) && $method === 'PUT') {
        $claims = requireAuthUser(true, true);
        $group = $m[1];
        $b = jsonInput();

        $k1Sinir = (float) ($b['kademe1Sinir'] ?? 12);
        $k2Sinir = (float) ($b['kademe2Sinir'] ?? 22);
        $k1Fiyat = (float) ($b['kademe1Fiyat'] ?? 0);
        $k2Fiyat = (float) ($b['kademe2Fiyat'] ?? 0);
        $k3Fiyat = (float) ($b['kademe3Fiyat'] ?? 0);
        $atiksuOrani = (float) ($b['atiksuOrani'] ?? 0.50);
        $ctvBirim = $group === 'isyeri' ? 0.0 : (float) ($b['ctvBirim'] ?? 4.00);
        $suKdv = (float) ($b['suKdvOrani'] ?? 0.01);
        $atiksuKdv = (float) ($b['atiksuKdvOrani'] ?? 0.10);
        $kademeModu = (string) ($b['kademeModu'] ?? 'dilimli');
        $kaynakNotu = trim((string) ($b['kaynakNotu'] ?? ''));

        if ($k1Sinir <= 0 || $k2Sinir <= $k1Sinir) {
            jsonOut(['error' => 'validation_error', 'message' => 'Kademe 2 sınırı, Kademe 1 sınırından büyük olmalıdır.'], 400);
        }
        if ($k1Fiyat < 0 || $k2Fiyat < 0 || $k3Fiyat < 0 || $atiksuOrani < 0 || $ctvBirim < 0 || $suKdv < 0 || $atiksuKdv < 0) {
            jsonOut(['error' => 'validation_error', 'message' => 'Tarife ve vergi değerleri negatif olamaz.'], 400);
        }
        if (!in_array($kademeModu, ['dilimli', 'tek_kademe'], true)) {
            jsonOut(['error' => 'validation_error', 'message' => 'Kademe modu "dilimli" veya "tek_kademe" olmalıdır.'], 400);
        }

        $now = gmdate('c');
        $pdo->prepare(
            'UPDATE TarifeAyar SET Kademe1Sinir = ?, Kademe2Sinir = ?, Kademe1Fiyat = ?, Kademe2Fiyat = ?, Kademe3Fiyat = ?, AtiksuOrani = ?, CtvBirim = ?, SuKdvOrani = ?, AtiksuKdvOrani = ?, KademeModu = ?, KaynakNotu = ?, GuncelleyenId = ?, GuncellemeTarihi = ? WHERE AboneGrubu = ?'
        )->execute([
            $k1Sinir, $k2Sinir, $k1Fiyat, $k2Fiyat, $k3Fiyat,
            $atiksuOrani, $ctvBirim, $suKdv, $atiksuKdv, $kademeModu,
            $kaynakNotu, (int) $claims['sub'], $now, $group,
        ]);

        $stmt = $pdo->prepare('SELECT * FROM TarifeAyar WHERE AboneGrubu = ?');
        $stmt->execute([$group]);
        logAudit($pdo, $claims, 'tarife_guncelle', strtoupper($group), ['k1' => $k1Fiyat, 'k2' => $k2Fiyat, 'k3' => $k3Fiyat, 'mod' => $kademeModu]);
        jsonOut(['status' => 'ok', 'tariff' => $stmt->fetch()]);
    }

    jsonOut(['error' => 'not_found', 'message' => 'İstenen API uç noktası bulunamadı: ' . $route], 404);
} catch (InvalidArgumentException $e) {
    jsonOut(['error' => 'validation_error', 'message' => $e->getMessage()], 400);
} catch (Throwable $e) {
    error_log('[SuyumGuvende API 500] ' . $e->getMessage() . ' in ' . $e->getFile() . ':' . $e->getLine());
    jsonOut(['error' => 'internal_error', 'message' => 'Sunucu işlem sırasında beklenmeyen bir hata ile karşılaştı. Lütfen tekrar deneyin.'], 500);
}
