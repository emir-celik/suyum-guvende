<?php
declare(strict_types=1);

function authSecret(): string
{
    $env = getenv('SUYUM_AUTH_SECRET');
    if ($env && strlen($env) >= 16) {
        return $env;
    }
    return 'suyum-guvende-php-local-secret-key-2026';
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

function requireAuthUser(bool $municipalityOnly = false): array
{
    $claims = verifyAuthToken(bearerTokenFromRequest());
    if (!$claims) {
        http_response_code(401);
        echo json_encode(['error' => 'unauthorized', 'message' => 'Oturum geçersiz veya süresi dolmuş.'], JSON_UNESCAPED_UNICODE);
        exit;
    }
    if ($municipalityOnly && (($claims['role'] ?? '') !== 'municipality')) {
        http_response_code(403);
        echo json_encode(['error' => 'forbidden', 'message' => 'Bu işlem için belediye yetkisi gerekir.'], JSON_UNESCAPED_UNICODE);
        exit;
    }
    return $claims;
}

function generateOtpCode(): string
{
    return (string) random_int(100000, 999999);
}

function hashOtpCode(string $code): string
{
    return hash_hmac('sha256', $code, authSecret());
}
