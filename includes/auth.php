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

function isValidPassword(string $password): bool
{
    $len = mb_strlen($password, 'UTF-8');
    if ($len < 8 || $len > 128) {
        return false;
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

function requireAuthUser(bool $municipalityOnly = false, bool $adminOnly = false): array
{
    $claims = verifyAuthToken(bearerTokenFromRequest());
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

function checkRateLimit(PDO $pdo, string $action, int $maxAttempts, int $windowSeconds, ?string $extraKey = null): void
{
    $key = $action . '|' . clientIpAddress() . ($extraKey ? '|' . mb_strtolower($extraKey, 'UTF-8') : '');
    $now = time();

    $stmt = $pdo->prepare('SELECT Sayac, PencereBaslangic FROM RateLimit WHERE Anahtar = ?');
    $stmt->execute([$key]);
    $row = $stmt->fetch();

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

function generateOtpCode(): string
{
    return (string) random_int(100000, 999999);
}

function hashOtpCode(string $code): string
{
    return hash_hmac('sha256', $code, authSecret());
}
