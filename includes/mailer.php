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

/**
 * APP_ENV yazılmışsa ona uyulur. Yazılmamışsa yalnızca bu bilgisayardan açılan site geliştirme sayılır;
 * ayarı unutulmuş bir sunucuda demo şifreleri ve ekrandaki doğrulama kodu açık kalmaz.
 */
function isProduction(): bool
{
    $env = strtolower(envVal('APP_ENV', ''));
    if ($env !== '') {
        return $env === 'production';
    }
    $remote = (string) ($_SERVER['REMOTE_ADDR'] ?? '127.0.0.1');
    $host = strtolower((string) preg_replace('/:\d+$/', '', (string) ($_SERVER['HTTP_HOST'] ?? 'localhost')));
    return !in_array($remote, ['127.0.0.1', '::1'], true) || !in_array($host, ['localhost', '127.0.0.1', '[::1]'], true);
}

/** Hazır yetkili hesapların örnek adresleri gerçek bir kuruma aittir; bu adreslere hiçbir zaman e-posta gitmez. */
function isPlaceholderEmail(string $email): bool
{
    return in_array(strtolower(trim($email)), ['belediye@manisa.bel.tr', 'admin@manisa.bel.tr'], true);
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
        return ['delivered' => false, 'mode' => 'dev_console'];
    }
    if (isPlaceholderEmail($toEmail)) {
        return ['delivered' => false, 'mode' => 'smtp'];
    }

    $msg = buildVerificationEmailPayload($fullName, $code, $expiresMinutes, $purpose);
    [$fromName, $fromAddr] = parseFromHeader($rawFrom, $user);

    $remote = ($secure ? 'ssl://' : 'tcp://') . $host . ':' . $port;
    $ctx = stream_context_create([
        'ssl' => [
            'verify_peer' => true,
            'verify_peer_name' => true, 'peer_name' => $host,
            'SNI_enabled' => true,
        ],
    ]);

    $errno = 0;
    $errstr = '';
    $fp = @stream_socket_client($remote, $errno, $errstr, 15, STREAM_CLIENT_CONNECT, $ctx);
    if (!$fp && strtolower(envVal('SMTP_ALLOW_SELF_SIGNED', 'false')) === 'true') {
        // Yalnızca .env içinde SMTP_ALLOW_SELF_SIGNED=true açıkça belirtildiyse yerel CA eksikliği için izin ver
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
    ];
}

function sendSmtpHtmlEmail(string $toEmail, string $subject, string $textBody, string $htmlBody): array
{
    $host = envVal('SMTP_HOST', 'smtp.gmail.com');
    $port = (int) envVal('SMTP_PORT', '465');
    $secure = strtolower(envVal('SMTP_SECURE', 'true')) !== 'false';
    $user = envVal('SMTP_USER', '');
    $pass = envVal('SMTP_PASS', '');
    $rawFrom = envVal('SMTP_FROM', $user ? "SuyumGüvende <{$user}>" : '');

    if ($user === '' || $pass === '') {
        return ['delivered' => false, 'mode' => 'dev_console'];
    }
    if (isPlaceholderEmail($toEmail)) {
        return ['delivered' => false, 'mode' => 'smtp'];
    }

    [$fromName, $fromAddr] = parseFromHeader($rawFrom, $user);
    $remote = ($secure ? 'ssl://' : 'tcp://') . $host . ':' . $port;
    $ctx = stream_context_create([
        'ssl' => [
            'verify_peer' => true,
            'verify_peer_name' => true, 'peer_name' => $host,
            'SNI_enabled' => true,
        ],
    ]);

    $errno = 0;
    $errstr = '';
    $fp = @stream_socket_client($remote, $errno, $errstr, 15, STREAM_CLIENT_CONNECT, $ctx);
    if (!$fp && strtolower(envVal('SMTP_ALLOW_SELF_SIGNED', 'false')) === 'true') {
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
            'Subject: ' . encodeMimeHeaderUtf8($subject),
            'Message-ID: <' . bin2hex(random_bytes(16)) . '@' . $fromDomain . '>',
            'MIME-Version: 1.0',
            "Content-Type: multipart/alternative; boundary=\"{$boundary}\"",
        ];
        $body = implode("\r\n", [
            "--{$boundary}",
            'Content-Type: text/plain; charset=UTF-8',
            'Content-Transfer-Encoding: base64',
            '',
            rtrim(chunk_split(base64_encode($textBody), 76, "\r\n")),
            "--{$boundary}",
            'Content-Type: text/html; charset=UTF-8',
            'Content-Transfer-Encoding: base64',
            '',
            rtrim(chunk_split(base64_encode($htmlBody), 76, "\r\n")),
            "--{$boundary}--",
            '',
        ]);
        smtpSendCmd($fp, implode("\r\n", $headers) . "\r\n\r\n" . $body . "\r\n.", [250], 'SEND_BODY');
        @fwrite($fp, "QUIT\r\n");
    } finally {
        fclose($fp);
    }

    return ['delivered' => true, 'mode' => 'smtp'];
}

function sendLeakStatusEmail(string $toEmail, string $fullName, string $reportId, string $neighborhood, int $stage, string $stageTitle, string $team, string $note): array
{
    if (!filter_var($toEmail, FILTER_VALIDATE_EMAIL)) {
        return ['delivered' => false, 'mode' => 'invalid_email'];
    }
    try {
        $safeName = str_replace(['<', '>'], '', $fullName);
        $subject = "SuyumGüvende İhbar Güncellemesi (#{$reportId}) — Aşama {$stage}/4";
        $text = implode("\r\n", [
            "Merhaba {$safeName},",
            '',
            "{$neighborhood} için oluşturduğunuz #{$reportId} numaralı su kaçağı ihbarınızın durumu güncellendi:",
            "Aşama: {$stage}/4 — {$stageTitle}",
            $team !== '' ? "Sorumlu Ekip: {$team}" : '',
            $note !== '' ? "Saha Notu: {$note}" : '',
            '',
            'Süreci SuyumGüvende platformundaki İhbarlarım ekranından takip edebilirsiniz.',
        ]);
        $html = '<div style="font-family:Segoe UI,Arial,sans-serif;max-width:520px;margin:0 auto;padding:24px;background:#f5f2eb;color:#182527;border-radius:16px;border:1px solid #d7cfc2;">'
            . '<h2 style="margin:0 0 6px;color:#0a686e;font-size:20px;">SuyumGüvende</h2>'
            . '<p style="margin:0 0 16px;color:#5c6d70;font-size:13px;">İhbar Süreç Bildirimi · #' . htmlspecialchars($reportId, ENT_QUOTES, 'UTF-8') . '</p>'
            . '<p style="font-size:14px;">Merhaba <strong>' . htmlspecialchars($safeName, ENT_QUOTES, 'UTF-8') . '</strong>,</p>'
            . '<p style="font-size:14px;"><strong>' . htmlspecialchars($neighborhood, ENT_QUOTES, 'UTF-8') . '</strong> için bildirdiğiniz ihbar güncellendi:</p>'
            . '<div style="margin:16px 0;padding:14px;background:#ffffff;border-radius:12px;border:1px solid #d7cfc2;">'
            . '<p style="margin:0 0 6px;font-weight:700;color:#0a686e;">Aşama ' . $stage . '/4 — ' . htmlspecialchars($stageTitle, ENT_QUOTES, 'UTF-8') . '</p>'
            . ($team !== '' ? '<p style="margin:0 0 4px;font-size:13px;"><strong>Sorumlu Ekip:</strong> ' . htmlspecialchars($team, ENT_QUOTES, 'UTF-8') . '</p>' : '')
            . ($note !== '' ? '<p style="margin:0;font-size:13px;"><strong>Saha Notu:</strong> ' . htmlspecialchars($note, ENT_QUOTES, 'UTF-8') . '</p>' : '')
            . '</div></div>';
        return sendSmtpHtmlEmail($toEmail, $subject, $text, $html);
    } catch (Throwable $e) {
        error_log('[SuyumGuvende leak mail] ' . $e->getMessage());
        return ['delivered' => false, 'mode' => 'error'];
    }
}

function sendElderNotificationEmail(
    string $toEmail,
    string $recipientName,
    string $elderName,
    string $subscriberNo,
    string $priorityLabel,
    string $scenarioTitle,
    string $messageText,
    string $valveStatus
): array {
    if (!filter_var($toEmail, FILTER_VALIDATE_EMAIL)) {
        return ['delivered' => false, 'mode' => 'invalid_email'];
    }
    try {
        $safeRecipient = str_replace(['<', '>'], '', $recipientName);
        $safeElder = str_replace(['<', '>'], '', $elderName);
        $subject = "SuyumGüvende Yakın Bildirimi [{$priorityLabel}] — {$safeElder}";
        $valveLabel = $valveStatus === 'kapali' ? 'Kapalı (Güvenlik Modu)' : 'Açık';

        $text = implode("\r\n", [
            "Merhaba {$safeRecipient},",
            '',
            "SuyumGüvende Yaşlı Bakım & Rutin Takip sistemi üzerinden {$safeElder} ({$subscriberNo}) için durum bildirimi gönderildi:",
            "Durum: {$scenarioTitle}",
            "Öncelik: {$priorityLabel}",
            "Akıllı Vana: {$valveLabel}",
            '',
            "Mesaj:",
            $messageText,
            '',
            'Bu bildirim 6698 sayılı KVKK kapsamında yalnızca açık rızalı 1. derece yakınlara iletilir.',
        ]);

        $accentColor = $priorityLabel === 'ACİL' ? '#cc4430' : ($priorityLabel === 'UYARI' ? '#c26a19' : '#0a686e');
        $html = '<div style="font-family:Segoe UI,Arial,sans-serif;max-width:540px;margin:0 auto;padding:24px;background:#f5f2eb;color:#182527;border-radius:16px;border:1px solid #d7cfc2;">'
            . '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">'
            . '<h2 style="margin:0;color:#0a686e;font-size:20px;">SuyumGüvende · AquaGuard</h2>'
            . '<span style="display:inline-block;padding:4px 10px;border-radius:999px;background:' . $accentColor . ';color:#ffffff;font-size:11px;font-weight:700;">' . htmlspecialchars($priorityLabel, ENT_QUOTES, 'UTF-8') . '</span>'
            . '</div>'
            . '<p style="margin:0 0 14px;color:#5c6d70;font-size:12px;">Yaşlı Bakım &amp; Rutin Bildirimi · Abone: ' . htmlspecialchars($subscriberNo, ENT_QUOTES, 'UTF-8') . '</p>'
            . '<p style="font-size:14px;margin:0 0 10px;">Merhaba <strong>' . htmlspecialchars($safeRecipient, ENT_QUOTES, 'UTF-8') . '</strong>,</p>'
            . '<div style="margin:14px 0;padding:14px;background:#ffffff;border-radius:12px;border:1px solid #d7cfc2;border-left:4px solid ' . $accentColor . ';">'
            . '<p style="margin:0 0 6px;font-weight:700;color:' . $accentColor . ';font-size:14px;">' . htmlspecialchars($scenarioTitle, ENT_QUOTES, 'UTF-8') . '</p>'
            . '<p style="margin:0 0 10px;font-size:13px;line-height:1.55;color:#182527;">' . nl2br(htmlspecialchars($messageText, ENT_QUOTES, 'UTF-8')) . '</p>'
            . '<p style="margin:0;font-size:12px;color:#5c6d70;"><strong>Takip Edilen:</strong> ' . htmlspecialchars($safeElder, ENT_QUOTES, 'UTF-8') . ' · <strong>Akıllı Vana:</strong> ' . htmlspecialchars($valveLabel, ENT_QUOTES, 'UTF-8') . '</p>'
            . '</div>'
            . '<p style="margin:0;font-size:11px;color:#647578;">6698 Sayılı KVKK kapsamında kamera veya mikrofon olmadan yalnızca sayaç akış verisi ile oluşturulmuştur.</p>'
            . '</div>';

        return sendSmtpHtmlEmail($toEmail, $subject, $text, $html);
    } catch (Throwable $e) {
        error_log('[SuyumGuvende elder mail] ' . $e->getMessage());
        return ['delivered' => false, 'mode' => 'error'];
    }
}
