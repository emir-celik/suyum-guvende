<?php
declare(strict_types=1);

ini_set('display_errors', '0');
header_remove('X-Powered-By');

require_once __DIR__ . '/includes/site.php';
require_once __DIR__ . '/includes/pages.php';

$page = isset($_GET['sayfa']) && is_string($_GET['sayfa']) ? $_GET['sayfa'] : '';
if ($page === 'robots') {
    renderRobots();
    exit;
}
if ($page === 'sitemap') {
    renderSitemap();
    exit;
}

sendSecurityHeaders();
header('Content-Type: text/html; charset=utf-8');
header('Cache-Control: no-cache');

if ($page !== '') {
    renderInfoPage($page);
    exit;
}

$tab = isset($_GET['tab']) && is_string($_GET['tab']) && isset(TAB_META[$_GET['tab']]) ? $_GET['tab'] : '';
$meta = TAB_META[$tab];
$canonical = siteOrigin() . '/' . ($tab !== '' ? '?tab=' . $tab : '');

$scripts = [];
foreach ([
    'assets/vendor/maplibre/maplibre-gl.js', 'assets/vendor/maplibre/maplibre-gl.css', 'assets/vendor/chart/chart.umd.js',
    'assets/js/auth.js', 'assets/js/basemap.js', 'assets/js/mapicons.js', 'assets/js/watermap.js', 'assets/js/aquaguard.js',
    'assets/js/aquacity.js', 'assets/js/rainsave.js', 'assets/js/cost.js', 'assets/js/stages.js', 'assets/js/admin.js',
    'public/manisa-mask.geojson', 'public/manisa-districts.geojson',
    'public/images/manisa-bg.webp', 'public/images/leak-report-bg.webp',
] as $path) {
    $scripts[$path] = asset($path);
}
$config = ['base' => basePath(), 'assets' => $scripts, 'titles' => array_map(static fn ($m) => $m['title'], TAB_META)];
?>
<!doctype html>
<html lang="tr">
<head>
<?php renderHead([
    'title' => $meta['title'],
    'description' => $meta['description'],
    'canonical' => $canonical,
    'noindex' => $tab !== '', // sekmeler giriş ister; arama sonuçlarında yalnızca ana sayfa ve bilgi sayfaları çıkar
    'jsonLd' => [
        '@context' => 'https://schema.org',
        '@type' => 'WebApplication',
        'name' => SITE_NAME,
        'url' => siteOrigin() . '/',
        'description' => TAB_META['']['description'],
        'applicationCategory' => 'UtilitiesApplication',
        'operatingSystem' => 'Web',
        'inLanguage' => 'tr',
        'isAccessibleForFree' => true,
        'areaServed' => ['@type' => 'AdministrativeArea', 'name' => 'Manisa, Türkiye'],
    ],
]); ?>
  <script nonce="<?= cspNonce() ?>">document.documentElement.classList.add('js'); window.SUYUM = <?= json_encode($config, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_HEX_TAG) ?>;</script>
  <script defer src="<?= e(asset('assets/vendor/lucide/lucide.min.js')) ?>"></script>
  <script defer src="<?= e(asset('assets/js/api.js')) ?>"></script>
  <script defer src="<?= e(asset('assets/js/app.js')) ?>"></script>
<?php if (empty($_COOKIE['suyum_oturum'])): // oturum yoksa giriş ekranı gelecek; betiği beklemeden indir ?>
  <link rel="preload" as="script" nonce="<?= cspNonce() ?>" href="<?= e($scripts['assets/js/auth.js']) ?>">
<?php endif; ?>
</head>
<body class="bg-canvas text-ink">
  <div id="app-root">
    <!-- Yazılar arama motorları ve JavaScript'siz tarayıcılar için; betik varken yerine açılış görünümü durur -->
    <main class="civic-hero min-h-screen">
      <div class="boot" role="status" aria-label="SuyumGüvende yükleniyor">
        <span class="civic-brand-mark"><?= infoIcon('droplet') ?></span>
        <strong class="font-display">SuyumGüvende</strong>
        <span class="boot-bar"></span>
      </div>
      <div class="boot-text max-w-3xl mx-auto px-6 py-16 space-y-5">
        <p class="civic-hero-eyebrow text-xs font-bold uppercase">SuyumGüvende · Pilot proje</p>
        <h1 class="font-display text-3xl font-extrabold text-white">Manisa'nın suyunu birlikte koruyoruz</h1>
        <p class="text-white/85"><?= e($meta['description']) ?></p>
        <noscript><p class="font-bold text-white">Harita ve hesaplayıcılar için tarayıcınızda JavaScript'i açın. Acil su arızaları için ALO 185'i arayın.</p></noscript>
        <ul class="flex flex-wrap gap-x-5 gap-y-2 text-sm">
<?php foreach (INFO_PAGES as $slug => $title): ?>
          <li><a class="underline text-white" href="<?= e(basePath() . '/' . $slug) ?>"><?= e($title) ?></a></li>
<?php endforeach; ?>
        </ul>
      </div>
    </main>
  </div>
  <div id="modal-portal"></div>
</body>
</html>
