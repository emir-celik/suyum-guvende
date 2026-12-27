<?php
declare(strict_types=1);

function authSecret(): string
{
    static $cached = null;
    if ($cached !== null) {
        return $cached;
    }

    $env = function_exists('envVal') ? envVal('SUYUM_AUTH_SECRET', '') : (string) (getenv('SUYUM_AUTH_SECRET') ?: '');
    if (strlen($env) >= 16) {
        $cached = $env;
        return $cached;
    }

    // Sabit kaynak kodu gizli anahtarı yerine kurulum başına yerel rastgele anahtar üret
    $dataDir = dirname(__DIR__) . '/data';
    if (!is_dir($dataDir)) {
        @mkdir($dataDir, 0775, true);
    }
    $secretFile = $dataDir . '/.auth_secret';
    if (is_file($secretFile)) {
        $stored = trim((string) @file_get_contents($secretFile));
        if (strlen($stored) >= 32) {
            $cached = $stored;
            return $cached;
        }
    }

    $generated = bin2hex(random_bytes(32));
    @file_put_contents($secretFile, $generated, LOCK_EX);
    @chmod($secretFile, 0600);
    $cached = $generated;
    return $cached;
}

function normalizeEmail(string $email): string
{
    return mb_strtolower(trim($email), 'UTF-8');
}

function isValidEmail(string $email): bool
{
    $clean = normalizeEmail($email);
    return strlen($clean) >= 5 && strlen($clean) <= 120 && filter_var($clean, FILTER_VALIDATE_EMAIL) !== false;
}

function isValidFullName(string $name): bool
{
    $clean = preg_replace('/\s+/', ' ', trim($name)) ?? '';
    $len = mb_strlen($clean, 'UTF-8');
    return $len >= 3 && $len <= 80 && str_contains($clean, ' ');
}

/**
 * Vatandaş: 8+ karakter, en az bir harf ve bir rakam.
 * Belediye / yönetici ($strict): ayrıca büyük + küçük harf ve özel karakter.
 */
function isValidPassword(string $password, bool $strict = false): bool
{
    $len = mb_strlen($password, 'UTF-8');
    if ($len < 8 || $len > 128) {
        return false;
    }
    if (!$strict) {
        return preg_match('/\p{L}/u', $password) === 1 && preg_match('/[0-9]/', $password) === 1;
    }
    $hasUpper = preg_match('/[A-ZÇĞİÖŞÜ]/u', $password) === 1;
    $hasLower = preg_match('/[a-zçğıöşü]/u', $password) === 1;
    $hasDigit = preg_match('/[0-9]/', $password) === 1;
    $hasSpecial = preg_match('/[^A-Za-z0-9ÇĞİÖŞÜçğıöşü\s]/u', $password) === 1;
    return $hasUpper && $hasLower && $hasDigit && $hasSpecial;
}

function base64UrlEncode(string $data): string
{
    return rtrim(strtr(base64_encode($data), '+/', '-_'), '=');
}

function base64UrlDecode(string $data): string
{
    $pad = strlen($data) % 4;
    if ($pad > 0) {
        $data .= str_repeat('=', 4 - $pad);
    }
    return base64_decode(strtr($data, '-_', '+/')) ?: '';
}

function signAuthToken(array $payload, int $ttlSeconds = 86400): string
{
    $now = time();
    $body = array_merge($payload, ['iat' => $now, 'exp' => $now + $ttlSeconds]);
    $encoded = base64UrlEncode(json_encode($body, JSON_UNESCAPED_UNICODE));
    $sig = base64UrlEncode(hash_hmac('sha256', $encoded, authSecret(), true));
    return $encoded . '.' . $sig;
}

function verifyAuthToken(?string $token): ?array
{
    if (!$token || !str_contains($token, '.')) {
        return null;
    }
    [$encoded, $sig] = explode('.', $token, 2);
    $expected = base64UrlEncode(hash_hmac('sha256', $encoded, authSecret(), true));
    if (!hash_equals($expected, $sig)) {
        return null;
    }
    $data = json_decode(base64UrlDecode($encoded), true);
    if (!is_array($data) || !isset($data['exp']) || time() > (int) $data['exp']) {
        return null;
    }
    return $data;
}

function bearerTokenFromRequest(): ?string
{
    $header = $_SERVER['HTTP_AUTHORIZATION'] ?? $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? '';
    if (!$header && function_exists('getallheaders')) {
        $headers = getallheaders();
        $header = $headers['Authorization'] ?? $headers['authorization'] ?? '';
    }
    if (preg_match('/^Bearer\s+(.+)$/i', trim((string) $header), $m)) {
        return trim($m[1]);
    }
    return null;
}

const SESSION_COOKIE = 'suyum_oturum';
const SESSION_TTL_SECONDS = 86400;
const DEFAULT_DEMO_PASSWORDS = ['belediye123', 'admin123'];

function isHttpsRequest(): bool
{
    return (!empty($_SERVER['HTTPS']) && strtolower((string) $_SERVER['HTTPS']) !== 'off')
        || strtolower((string) ($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '')) === 'https';
}

/** Oturumu JavaScript'in okuyamayacağı bir çereze yazar; boş değer çerezi siler. */
function setSessionCookie(string $token): void
{
    setcookie(SESSION_COOKIE, $token, [
        'expires' => $token === '' ? time() - 3600 : 0,
        'path' => '/',
        'secure' => isHttpsRequest(),
        'httponly' => true,
        'samesite' => 'Lax',
    ]);
}

/** Oturumu o anki şifreye bağlar; şifre değişince eski oturumların hepsi düşer. */
function passwordFingerprint(string $passwordHash): string
{
    return substr(hash_hmac('sha256', $passwordHash, authSecret()), 0, 24);
}

/** İmzası geçerli oturumu güncel hesapla karşılaştırır: silinen, pasifleştirilen hesap düşer, rol veritabanından okunur. */
function claimsFromToken(?string $token): ?array
{
    $claims = verifyAuthToken($token);
    if (!$claims) {
        return null;
    }
    $stmt = getDb()->prepare('SELECT Rol, ParolaOzeti FROM Kullanici WHERE KullaniciId = ? AND Aktif = 1');
    $stmt->execute([(int) ($claims['sub'] ?? 0)]);
    $user = $stmt->fetch();
    if (!$user || !hash_equals(passwordFingerprint((string) $user['ParolaOzeti']), (string) ($claims['pv'] ?? ''))) {
        return null;
    }
    $claims['dbRole'] = (string) $user['Rol'];
    $claims['role'] = $claims['dbRole'] === 'vatandas' ? 'citizen' : 'municipality';
    return $claims;
}

/** İstekteki oturum; yoksa veya geçersizse null. */
function currentClaims(): ?array
{
    $bearer = bearerTokenFromRequest();
    if ($bearer !== null) {
        return claimsFromToken($bearer);
    }
    // Çerez tarayıcı tarafından kendiliğinden gönderilir; yazma isteklerinde başka
    // sitelerin ekleyemeyeceği bu başlık aranarak CSRF engellenir.
    $isWrite = !in_array($_SERVER['REQUEST_METHOD'] ?? 'GET', ['GET', 'HEAD'], true);
    if ($isWrite && ($_SERVER['HTTP_X_REQUESTED_WITH'] ?? '') !== 'SuyumGuvende') {
        return null;
    }
    $cookie = $_COOKIE[SESSION_COOKIE] ?? null;
    return claimsFromToken(is_string($cookie) ? $cookie : null);
}

function isMunicipality(?array $claims): bool
{
    return ($claims['role'] ?? '') === 'municipality';
}

function requireAuthUser(bool $municipalityOnly = false, bool $adminOnly = false): array
{
    $claims = currentClaims();
    if (!$claims) {
        http_response_code(401);
        echo json_encode(['error' => 'unauthorized', 'message' => 'Oturum geçersiz veya süresi dolmuş.'], JSON_UNESCAPED_UNICODE);
        exit;
    }
    $role = (string) ($claims['role'] ?? '');
    $dbRole = (string) ($claims['dbRole'] ?? ($role === 'municipality' ? 'belediye' : 'vatandas'));

    if ($adminOnly && $dbRole !== 'yonetici') {
        http_response_code(403);
        echo json_encode(['error' => 'forbidden', 'message' => 'Bu işlem için Sistem Yöneticisi (yonetici) yetkisi gerekir.'], JSON_UNESCAPED_UNICODE);
        exit;
    }
    if ($municipalityOnly && $role !== 'municipality') {
        http_response_code(403);
        echo json_encode(['error' => 'forbidden', 'message' => 'Bu işlem için belediye yetkisi gerekir.'], JSON_UNESCAPED_UNICODE);
        exit;
    }
    return $claims;
}

function clientIpAddress(): string
{
    $ip = $_SERVER['REMOTE_ADDR'] ?? '127.0.0.1';
    return preg_replace('/[^0-9a-fA-F:.\-]/', '', (string) $ip) ?: '127.0.0.1';
}

/** $perIp=false: sınır, isteğin geldiği adresten bağımsız olarak $extraKey için tutulur (çok sayıda adresten yapılan denemelere karşı). */
function checkRateLimit(PDO $pdo, string $action, int $maxAttempts, int $windowSeconds, ?string $extraKey = null, bool $perIp = true): void
{
    // IP ve e-posta veritabanına açık yazılmaz; yalnızca anahtarlı özeti tutulur
    $key = $action . '|' . hash_hmac('sha256', ($perIp ? clientIpAddress() : '*') . '|' . mb_strtolower((string) $extraKey, 'UTF-8'), authSecret());
    $now = time();
    if (random_int(1, 50) === 1) {
        $pdo->prepare('DELETE FROM RateLimit WHERE PencereBaslangic < ?')->execute([$now - 86400]);
    }

    $stmt = $pdo->prepare('SELECT Sayac, PencereBaslangic FROM RateLimit WHERE Anahtar = ?');
    $stmt->execute([$key]);
    $row = $stmt->fetch();
    $stmt->closeCursor(); // açık okuma kalırsa eşzamanlı istekte yazma "database is locked" verir

    if (!$row || ($now - (int) $row['PencereBaslangic']) >= $windowSeconds) {
        $pdo->prepare('INSERT INTO RateLimit (Anahtar, Sayac, PencereBaslangic) VALUES (?, 1, ?) ON CONFLICT(Anahtar) DO UPDATE SET Sayac = 1, PencereBaslangic = excluded.PencereBaslangic')
            ->execute([$key, $now]);
        return;
    }

    $count = (int) $row['Sayac'];
    if ($count >= $maxAttempts) {
        $retryAfter = max(1, $windowSeconds - ($now - (int) $row['PencereBaslangic']));
        header('Retry-After: ' . $retryAfter);
        http_response_code(429);
        echo json_encode([
            'error' => 'rate_limited',
            'retryAfterSeconds' => $retryAfter,
            'message' => "Çok fazla deneme yapıldı. Lütfen {$retryAfter} saniye sonra tekrar deneyin.",
        ], JSON_UNESCAPED_UNICODE);
        exit;
    }

    $pdo->prepare('UPDATE RateLimit SET Sayac = Sayac + 1 WHERE Anahtar = ?')->execute([$key]);
}

function logAudit(PDO $pdo, ?array $claims, string $action, string $target, array $details = []): void
{
    try {
        $userId = isset($claims['sub']) ? (int) $claims['sub'] : null;
        $userName = (string) ($claims['fullName'] ?? $claims['email'] ?? 'Sistem');
        $dbRole = (string) ($claims['dbRole'] ?? $claims['role'] ?? 'bilinmiyor');
        $pdo->prepare(
            'INSERT INTO DenetimKaydi (KullaniciId, KullaniciAd, Rol, Islem, Hedef, DetayJson, Tarih) VALUES (?, ?, ?, ?, ?, ?, ?)'
        )->execute([
            $userId,
            $userName,
            $dbRole,
            $action,
            $target,
            json_encode($details, JSON_UNESCAPED_UNICODE),
            gmdate('c'),
        ]);
    } catch (Throwable $e) {
        error_log('[SuyumGuvende audit] ' . $e->getMessage());
    }
}

/** Kişisel veri içermeyen günlük sayaç: gün + olay + sekme. */
function countProductEvent(PDO $pdo, string $event, string $tab = ''): void
{
    try {
        $pdo->prepare('INSERT INTO UrunOlayi (Gun, Olay, Sekme, Sayac) VALUES (?, ?, ?, 1) ON CONFLICT(Gun, Olay, Sekme) DO UPDATE SET Sayac = Sayac + 1')
            ->execute([date('Y-m-d'), $event, $tab]);
    } catch (Throwable $e) {
        error_log('[SuyumGuvende olay] ' . $e->getMessage());
    }
}

const CONSENT_VERSION = '2026-12';

function recordConsent(PDO $pdo, int $userId, string $type, bool $granted): void
{
    $pdo->prepare('INSERT INTO RizaKaydi (KullaniciId, Tur, MetinSurumu, Durum, Tarih) VALUES (?, ?, ?, ?, ?)')
        ->execute([$userId, $type, CONSENT_VERSION, $granted ? 'verildi' : 'geri_cekildi', gmdate('c')]);
}

/** Son rıza kaydı; metin sürümü değiştiyse eski onay geçerli sayılmaz. */
function consentStatus(PDO $pdo, int $userId, string $type): array
{
    $stmt = $pdo->prepare('SELECT Durum, MetinSurumu, Tarih FROM RizaKaydi WHERE KullaniciId = ? AND Tur = ? ORDER BY RizaId DESC LIMIT 1');
    $stmt->execute([$userId, $type]);
    $row = $stmt->fetch();
    return [
        'granted' => $row && $row['Durum'] === 'verildi' && $row['MetinSurumu'] === CONSENT_VERSION,
        'at' => $row['Tarih'] ?? null,
        'version' => CONSENT_VERSION,
    ];
}

function generateOtpCode(): string
{
    return (string) random_int(100000, 999999);
}

function hashOtpCode(string $code): string
{
    return hash_hmac('sha256', $code, authSecret());
}
