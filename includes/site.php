<?php
declare(strict_types=1);

/** Sayfa iskeleti, SEO etiketleri ve güvenlik başlıkları. Veritabanına dokunmaz. */

require_once __DIR__ . '/mailer.php';

const SITE_NAME = 'SuyumGüvende';

const TAB_META = [
    '' => [
        'title' => 'SuyumGüvende — Manisa Su Haritası, Arıza ve Tasarruf',
        'description' => "Manisa'da sokaktaki su kaçağını konumla bildirin, kesintileri canlı izleyin, ev içi gizli sızıntıyı fatura gelmeden fark edin.",
    ],
    'watermap' => [
        'title' => 'Manisa Su Haritası ve Aktif Kesintiler | SuyumGüvende',
        'description' => 'Manisa 17 ilçedeki su kesintilerini, kaçak ihbarlarını, su depolarını ve mahalle bazlı arıza çözüm aşamalarını haritada inceleyin.',
    ],
    'aquaguard' => [
        'title' => 'Ev İçi Gizli Su Sızıntısı ve Yaşlı Takip | SuyumGüvende',
        'description' => 'Gece minimum akış (MNF) ile evdeki gizli tesisat kaçağını yakalayın; yalnız yaşayan yaşlı yakınlarınızın rutinini kamerasız takip edin.',
    ],
    'aquacity' => [
        'title' => 'Manisa 17 İlçe Su Dengesi ve Kayıp Analizi | SuyumGüvende',
        'description' => "Manisa'nın 17 ilçesi ve 98 pilot mahallesinde su tüketimi, kayıp-kaçak oranları ve basınç yönetimi tasarruf senaryolarını karşılaştırın.",
    ],
    'rainsave' => [
        'title' => 'Manisa Yağmur Suyu Hasadı Hesaplayıcı | SuyumGüvende',
        'description' => 'Çatı alanınız, depo hacminiz ve Manisa 7 günlük yağış tahminine göre toplayabileceğiniz yağmur suyunu ve yıllık fatura tasarrufunu hesaplayın.',
    ],
    'myreports' => [
        'title' => 'Su Arıza İhbar Takibi (4 Aşamalı Süreç) | SuyumGüvende',
        'description' => 'Oluşturduğunuz su kaçağı ve arıza ihbarlarının ekip atama, onarım ve basınç testi aşamalarını fotoğraflı kanıtlarla canlı takip edin.',
    ],
    'cost' => ['title' => 'Su Maliyeti | SuyumGüvende', 'description' => 'Belediye personeli için su maliyeti hesaplama modülü.'],
    'admin' => ['title' => 'Yönetim Paneli | SuyumGüvende', 'description' => 'Belediye personeli için yönetim paneli.'],
];

function e(string $s): string
{
    return htmlspecialchars($s, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
}

/** Uygulama alt klasörde çalışıyorsa (ör. WAMP) o klasör, kökteyse boş metin. */
function basePath(): string
{
    if (PHP_SAPI === 'cli-server') {
        return '';
    }
    $dir = rtrim(str_replace('\\', '/', dirname($_SERVER['SCRIPT_NAME'] ?? '/')), '/');
    return implode('/', array_map('rawurlencode', explode('/', rawurldecode($dir))));
}

/** Adres dosyanın değişme zamanını taşır; dosya değişince tarayıcı önbelleği kendiliğinden yenilenir. */
function asset(string $path): string
{
    $file = dirname(__DIR__) . '/' . $path;
    return basePath() . '/' . $path . (is_file($file) ? '?v=' . base_convert((string) filemtime($file), 10, 36) : '');
}

function siteOrigin(): string
{
    $configured = rtrim(envVal('SUYUM_SITE_URL', ''), '/');
    if ($configured !== '') {
        return $configured;
    }
    $host = (string) ($_SERVER['HTTP_HOST'] ?? 'localhost');
    if (!preg_match('/^[a-z0-9.\-]+(:\d+)?$|^\[[0-9a-f:]+\](:\d+)?$/i', $host)) {
        $host = 'localhost';
    }
    $https = !empty($_SERVER['HTTPS']) && strtolower((string) $_SERVER['HTTPS']) !== 'off';
    return ($https ? 'https' : 'http') . '://' . $host . basePath();
}

function cspNonce(): string
{
    static $nonce = null;
    return $nonce ??= base64_encode(random_bytes(16));
}

function sendSecurityHeaders(): void
{
    $tiles = 'https://tiles.openfreemap.org https://tiles.versatiles.org https://tile.openstreetmap.org';
    header('Content-Security-Policy: ' . implode('; ', [
        "default-src 'self'",
        "script-src 'self' 'nonce-" . cspNonce() . "'",
        "style-src 'self' 'unsafe-inline'",
        "img-src 'self' data: blob: {$tiles}",
        "connect-src 'self' {$tiles}",
        "font-src 'self'",
        'worker-src blob:',
        'child-src blob:',
        "object-src 'none'",
        "base-uri 'self'",
        "form-action 'self'",
        "frame-ancestors 'none'",
    ]));
    header('X-Frame-Options: DENY');
    header('X-Content-Type-Options: nosniff');
    header('Referrer-Policy: strict-origin-when-cross-origin');
    header('Permissions-Policy: camera=(), microphone=(), geolocation=(self)');
    if (!empty($_SERVER['HTTPS']) && strtolower((string) $_SERVER['HTTPS']) !== 'off' && strtolower(envVal('APP_ENV', '')) === 'production') {
        header('Strict-Transport-Security: max-age=31536000');
    }
}

/** @param array{title:string,description:string,canonical:string,noindex?:bool,jsonLd?:array} $m */
function renderHead(array $m): void
{
    $image = siteOrigin() . '/public/images/og-manisa.jpg';
    ?>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title><?= e($m['title']) ?></title>
  <meta name="description" content="<?= e($m['description']) ?>" />
<?php if (!empty($m['noindex'])): ?>
  <meta name="robots" content="noindex" />
<?php else: ?>
  <link rel="canonical" href="<?= e($m['canonical']) ?>" />
<?php endif; ?>
  <meta property="og:type" content="website" />
  <meta property="og:site_name" content="<?= SITE_NAME ?>" />
  <meta property="og:locale" content="tr_TR" />
  <meta property="og:title" content="<?= e($m['title']) ?>" />
  <meta property="og:description" content="<?= e($m['description']) ?>" />
  <meta property="og:url" content="<?= e($m['canonical']) ?>" />
  <meta property="og:image" content="<?= e($image) ?>" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="theme-color" content="#1b3347" />
  <link rel="icon" type="image/svg+xml" href="<?= e(asset('public/favicon.svg')) ?>" />
  <link rel="preload" as="font" type="font/woff2" crossorigin href="<?= e(basePath()) ?>/assets/vendor/fonts/public-sans-latin-wght-normal.woff2" />
  <script nonce="<?= cspNonce() ?>">
    (function () {
      var t = "light";
      try { if (localStorage.getItem("suyum.theme") === "dark") t = "dark"; } catch (e) {}
      document.documentElement.setAttribute("data-theme", t);
    })();
  </script>
  <link rel="stylesheet" href="<?= e(asset('assets/css/style.css')) ?>" />
  <link rel="stylesheet" href="<?= e(asset('assets/css/tailwind.min.css')) ?>" />
<?php if (!empty($m['jsonLd'])): ?>
  <script type="application/ld+json"><?= json_encode($m['jsonLd'], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_HEX_TAG) ?></script>
<?php endif;
}
