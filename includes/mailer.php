<?php
declare(strict_types=1);

function loadDotEnv(): array
{
    static $env = null;
    if ($env !== null) {
        return $env;
    }
    $env = [];
    $path = dirname(__DIR__) . '/.env';
    if (!is_file($path)) {
        return $env;
    }
    $lines = file($path, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES) ?: [];
    foreach ($lines as $line) {
        $trimmed = trim($line);
        if ($trimmed === '' || str_starts_with($trimmed, '#') || !str_contains($trimmed, '=')) {
            continue;
        }
        [$k, $v] = explode('=', $trimmed, 2);
        $key = trim($k);
        $val = trim($v);
        if ((str_starts_with($val, '"') && str_ends_with($val, '"')) || (str_starts_with($val, "'") && str_ends_with($val, "'"))) {
            $val = substr($val, 1, -1);
        }
        $env[$key] = $val;
    }
    return $env;
}

function envVal(string $key, string $default = ''): string
{
    $fromServer = getenv($key);
    if ($fromServer !== false && $fromServer !== '') {
        return (string) $fromServer;
    }
    $dot = loadDotEnv();
    return $dot[$key] ?? $default;
}

function buildVerificationEmailPayload(string $fullName, string $code, int $expiresMinutes, string $purpose = 'kayit'): array
{
    $safeName = str_replace(['<', '>'], '', $fullName);
    $isReset = $purpose === 'sifre_sifirlama';
    $subject = $isReset
        ? "SuyumGüvende Şifre Sıfırlama Kodu: {$code}"
        : "SuyumGüvende E-posta Doğrulama Kodu: {$code}";
    $headline = $isReset ? 'Şifre Sıfırlama Talebi' : 'Hesap Doğrulama';
    $intro = $isReset
        ? 'Hesabınız için şifre sıfırlama talebinde bulundunuz. Yeni şifrenizi belirlemek için aşağıdaki 6 haneli kodu girin:'
        : 'SuyumGüvende hesabınızı etkinleştirmek için 6 haneli doğrulama kodunuz:';

    $text = implode("\r\n", [
        "Merhaba {$safeName},",
        '',
        $intro,
        '',
        "    {$code}",
        '',
        "Bu kod {$expiresMinutes} dakika boyunca geçerlidir.",
        'Bu işlemi siz başlatmadıysanız bu e-postayı dikkate almayın.',
    ]);

    $html = '
  <div style="font-family:Inter,Segoe UI,Arial,sans-serif;max-width:520px;margin:0 auto;padding:24px;background:#0b1220;color:#e2e8f0;border-radius:16px;border:1px solid #1e293b;">
    <h2 style="margin:0 0 8px;color:#38bdf8;font-size:20px;">SuyumGüvende</h2>
    <p style="margin:0 0 18px;color:#94a3b8;font-size:13px;">Manisa Akıllı Su Yönetimi — ' . htmlspecialchars($headline, ENT_QUOTES, 'UTF-8') . '</p>
    <p style="margin:0 0 14px;font-size:14px;line-height:1.5;">Merhaba <strong>' . htmlspecialchars($safeName, ENT_QUOTES, 'UTF-8') . '</strong>,</p>
    <p style="margin:0 0 18px;font-size:14px;line-height:1.5;">' . htmlspecialchars($intro, ENT_QUOTES, 'UTF-8') . '</p>
    <div style="text-align:center;margin:24px 0;padding:18px;background:#0f172a;border:1px solid #0284c7;border-radius:12px;">
      <span style="font-size:32px;font-weight:700;letter-spacing:8px;color:#67e8f9;">' . htmlspecialchars($code, ENT_QUOTES, 'UTF-8') . '</span>
    </div>
    <p style="margin:0 0 8px;font-size:12px;color:#94a3b8;">
      Bu kod <strong>' . $expiresMinutes . ' dakika</strong> boyunca geçerlidir ve tek kullanımlıktır.
    </p>
    <p style="margin:0;font-size:12px;color:#64748b;">
      Bu işlemi siz başlatmadıysanız lütfen bu e-postayı görmezden gelin.
    </p>
  </div>';

    return ['subject' => $subject, 'text' => $text, 'html' => $html];
}

function smtpReadResponse($fp): string
{
    $out = '';
    while (!feof($fp)) {
        $line = fgets($fp, 515);
        if ($line === false) {
            break;
        }
        $out .= $line;
        if (isset($line[3]) && $line[3] === ' ') {
            break;
        }
    }
    return $out;
}

function smtpExpect($fp, array $codes, string $step): string
{
    $resp = smtpReadResponse($fp);
    $code = (int) substr($resp, 0, 3);
    if (!in_array($code, $codes, true)) {
        throw new RuntimeException("SMTP hatası ({$step}): " . trim($resp));
    }
    return $resp;
}

function smtpSendCmd($fp, string $cmd, array $expectCodes, string $step): string
{
    fwrite($fp, $cmd . "\r\n");
    return smtpExpect($fp, $expectCodes, $step);
}

function parseFromHeader(string $rawFrom, string $fallbackEmail): array
{
    if (preg_match('/^(.*)<([^>]+)>$/', trim($rawFrom), $m)) {
        $name = trim($m[1], " \t\n\r\0\x0B\"'");
        $addr = trim($m[2]);
        return [$name ?: 'SuyumGüvende', $addr];
    }
    return ['SuyumGüvende', trim($rawFrom) ?: $fallbackEmail];
}

function encodeMimeHeaderUtf8(string $str): string
{
    return '=?UTF-8?B?' . base64_encode($str) . '?=';
}

function sendVerificationEmail(string $toEmail, string $fullName, string $code, string $purpose = 'kayit', int $expiresMinutes = 10): array
{
    $host = envVal('SMTP_HOST', 'smtp.gmail.com');
    $port = (int) envVal('SMTP_PORT', '465');
    $secure = strtolower(envVal('SMTP_SECURE', 'true')) !== 'false';
    $user = envVal('SMTP_USER', '');
    $pass = envVal('SMTP_PASS', '');
    $rawFrom = envVal('SMTP_FROM', $user ? "SuyumGüvende <{$user}>" : '');

    if ($user === '' || $pass === '') {
        return ['delivered' => false, 'mode' => 'dev_console', 'devCode' => $code];
    }

    $msg = buildVerificationEmailPayload($fullName, $code, $expiresMinutes, $purpose);
    [$fromName, $fromAddr] = parseFromHeader($rawFrom, $user);

    $remote = ($secure ? 'ssl://' : 'tcp://') . $host . ':' . $port;
    $ctx = stream_context_create([
        'ssl' => [
            'verify_peer' => true,
            'verify_peer_name' => true,
            'SNI_enabled' => true,
        ],
    ]);

    $errno = 0;
    $errstr = '';
    $fp = @stream_socket_client($remote, $errno, $errstr, 15, STREAM_CLIENT_CONNECT, $ctx);
    if (!$fp) {
        // Windows WAMP ortamında CA sertifika yolu eksikse sertifika doğrulamasız SSL ile tekrar dene
        $ctxFallback = stream_context_create([
            'ssl' => [
                'verify_peer' => false,
                'verify_peer_name' => false,
                'SNI_enabled' => true,
            ],
        ]);
        $fp = @stream_socket_client($remote, $errno, $errstr, 15, STREAM_CLIENT_CONNECT, $ctxFallback);
    }
    if (!$fp) {
        throw new RuntimeException("SMTP sunucusuna bağlanılamadı: {$errstr} ({$errno})");
    }

    stream_set_timeout($fp, 15);
    try {
        smtpExpect($fp, [220], 'CONNECT');
        smtpSendCmd($fp, 'EHLO localhost', [250], 'EHLO');

        if (!$secure) {
            smtpSendCmd($fp, 'STARTTLS', [220], 'STARTTLS');
            if (!stream_socket_enable_crypto($fp, true, STREAM_CRYPTO_METHOD_TLS_CLIENT)) {
                throw new RuntimeException('STARTTLS şifrelemesi başlatılamadı.');
            }
            smtpSendCmd($fp, 'EHLO localhost', [250], 'EHLO_TLS');
        }

        smtpSendCmd($fp, 'AUTH LOGIN', [334], 'AUTH_LOGIN');
        smtpSendCmd($fp, base64_encode($user), [334], 'AUTH_USER');
        smtpSendCmd($fp, base64_encode($pass), [235], 'AUTH_PASS');

        smtpSendCmd($fp, "MAIL FROM:<{$fromAddr}>", [250], 'MAIL_FROM');
        smtpSendCmd($fp, "RCPT TO:<{$toEmail}>", [250, 251], 'RCPT_TO');
        smtpSendCmd($fp, 'DATA', [354], 'DATA');

        $boundary = 'bnd_' . bin2hex(random_bytes(12));
        $fromDomain = str_contains($fromAddr, '@') ? substr(strrchr($fromAddr, '@'), 1) : 'gmail.com';
        $headers = [
            'Date: ' . date(DATE_RFC2822),
            'From: ' . encodeMimeHeaderUtf8($fromName) . " <{$fromAddr}>",
            "To: <{$toEmail}>",
            'Subject: ' . encodeMimeHeaderUtf8($msg['subject']),
            'Message-ID: <' . bin2hex(random_bytes(16)) . '@' . $fromDomain . '>',
            'MIME-Version: 1.0',
            "Content-Type: multipart/alternative; boundary=\"{$boundary}\"",
        ];

        $body = implode("\r\n", [
            "--{$boundary}",
            'Content-Type: text/plain; charset=UTF-8',
            'Content-Transfer-Encoding: base64',
            '',
            rtrim(chunk_split(base64_encode($msg['text']), 76, "\r\n")),
            "--{$boundary}",
            'Content-Type: text/html; charset=UTF-8',
            'Content-Transfer-Encoding: base64',
            '',
            rtrim(chunk_split(base64_encode($msg['html']), 76, "\r\n")),
            "--{$boundary}--",
            '',
        ]);

        $rawMail = implode("\r\n", $headers) . "\r\n\r\n" . $body . "\r\n.";
        smtpSendCmd($fp, $rawMail, [250], 'SEND_BODY');
        @fwrite($fp, "QUIT\r\n");
    } finally {
        fclose($fp);
    }

    return [
        'delivered' => true,
        'mode' => 'smtp',
        'senderEmail' => $user,
    ];
}
