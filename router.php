<?php
declare(strict_types=1);

// Yalnızca PHP'nin yerleşik sunucusu (başlat.bat) içindir; Apache'de aynı kurallar .htaccess dosyasındadır.
// yayinla.bat: istekler Cloudflare tünelinden gelir; gerçek ziyaretçi adresi ve HTTPS bilgisi başlıktadır
if (getenv('SUYUM_TUNEL') === '1'
    && in_array($_SERVER['REMOTE_ADDR'] ?? '', ['127.0.0.1', '::1'], true)
    && filter_var($_SERVER['HTTP_CF_CONNECTING_IP'] ?? '', FILTER_VALIDATE_IP)) {
    $_SERVER['REMOTE_ADDR'] = $_SERVER['HTTP_CF_CONNECTING_IP'];
    $_SERVER['HTTPS'] = 'on';
}

$path = rawurldecode(parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/');
$path = str_replace('\\', '/', $path);

$private = '#^/+(\.env|\.htaccess|\.git|\.claude(/|$)|(data|includes|tools|reports|research_notes)(/|$)|README\.md)|\.(bat|pdf)$#iu';
// Windows, "ad.", "ad ", "ad::$DATA" ve "AD~1" yazımlarını da aynı dosyaya çözer
$oddName = '#[:\x00]|~\d|[. ](/|$)|//#';
if (preg_match($private, $path) || preg_match($oddName, $path)) {
    http_response_code(403);
    header('Content-Type: text/plain; charset=utf-8');
    echo 'Forbidden';
    return true;
}
if (preg_match('#^/api(/|$)#', $path)) {
    require __DIR__ . '/api/index.php';
    return true;
}
if ($path === '/' || $path === '/index.php') {
    require __DIR__ . '/index.php';
    return true;
}

$file = __DIR__ . $path;
if (is_file($file)) {
    // Yalnızca assets ve public dışarı açıktır; klasöre sonradan eklenen notlar ve betikler yayımlanmaz
    if (!preg_match('#^/(assets|public)/#', $path)) {
        http_response_code(403);
        header('Content-Type: text/plain; charset=utf-8');
        echo 'Forbidden';
        return true;
    }
    $types = [
        'js' => 'text/javascript; charset=utf-8', 'css' => 'text/css; charset=utf-8', 'geojson' => 'application/geo+json; charset=utf-8',
        'svg' => 'image/svg+xml', 'webp' => 'image/webp', 'jpg' => 'image/jpeg', 'png' => 'image/png', 'woff2' => 'font/woff2',
    ];
    $ext = strtolower(pathinfo($file, PATHINFO_EXTENSION));
    $etag = '"' . base_convert((string) filemtime($file), 10, 36) . '-' . filesize($file) . '"';
    header('Content-Type: ' . ($types[$ext] ?? 'text/plain; charset=utf-8'));
    header('X-Content-Type-Options: nosniff');
    header('Cache-Control: public, max-age=604800');
    header('ETag: ' . $etag);
    if (($_SERVER['HTTP_IF_NONE_MATCH'] ?? '') === $etag) {
        http_response_code(304);
        return true;
    }
    if (in_array($ext, ['js', 'css', 'geojson', 'svg'], true)) {
        ini_set('zlib.output_compression', '1');
    }
    readfile($file);
    return true;
}

$slug = trim($path, '/');
$special = ['robots.txt' => 'robots', 'sitemap.xml' => 'sitemap'];
// Bilinmeyen yol: index.php gerçek 404 sayfasını döndürür
$_GET['sayfa'] = $special[$slug] ?? ($slug !== '' ? $slug : 'bulunamadi');
require __DIR__ . '/index.php';
