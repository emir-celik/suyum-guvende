<?php
/**
 * Manisa'daki çeşme ve su depolarını OpenStreetMap'ten alıp data/osm_water_points.json dosyasına yazar.
 *
 *   php tools/update-osm-water.php              (Overpass API'den indirir; openssl eklentisi gerekir)
 *   php tools/update-osm-water.php yanit.json   (daha önce indirilmiş Overpass yanıtını işler)
 *
 * Yalnızca OSM'de etiketlenmiş bilgi yazılır; doluluk, basınç veya kapasite tahmini üretilmez.
 */
if (PHP_SAPI !== 'cli') {
    http_response_code(403);
    exit;
}

$root = dirname(__DIR__);
$bbox = '(38.05,27.05,39.40,29.10)';
$query = '[out:json][timeout:90];('
    . "nwr[\"amenity\"~\"^(drinking_water|fountain|water_point)$\"]$bbox;"
    . "nwr[\"man_made\"~\"^(water_tower|reservoir_covered|water_works|storage_tank)$\"]$bbox;"
    . "nwr[\"drinking_water\"=\"yes\"]$bbox;"
    . ');out center meta;';

if (isset($argv[1])) {
    $raw = file_get_contents($argv[1]);
} else {
    $raw = file_get_contents('https://overpass-api.de/api/interpreter', false, stream_context_create(['http' => [
        'method' => 'POST',
        'header' => "Content-Type: application/x-www-form-urlencoded\r\nUser-Agent: osm-water-import/1.0\r\n",
        'content' => http_build_query(['data' => $query]),
        'timeout' => 120,
    ]]));
}
$osm = json_decode((string) $raw, true);
if (!isset($osm['elements'])) {
    fwrite(STDERR, "Geçerli Overpass yanıtı alınamadı; mevcut dosya değiştirilmedi.\n");
    exit(1);
}

function inRing(float $x, float $y, array $ring): bool
{
    $in = false;
    for ($i = 0, $j = count($ring) - 1; $i < count($ring); $j = $i++) {
        [$xi, $yi] = $ring[$i];
        [$xj, $yj] = $ring[$j];
        if (($yi > $y) !== ($yj > $y) && $x < ($xj - $xi) * ($y - $yi) / ($yj - $yi) + $xi) {
            $in = !$in;
        }
    }
    return $in;
}

/** Noktayı içeren ilk poligonun özelliklerini döndürür. */
function locate(float $lng, float $lat, array $features): ?array
{
    foreach ($features as $f) {
        $g = $f['geometry'];
        foreach ($g['type'] === 'Polygon' ? [$g['coordinates']] : $g['coordinates'] as $poly) {
            if (!inRing($lng, $lat, $poly[0])) {
                continue;
            }
            foreach (array_slice($poly, 1) as $hole) {
                if (inRing($lng, $lat, $hole)) {
                    continue 2;
                }
            }
            return $f['properties'];
        }
    }
    return null;
}

$load = static fn (string $f): array => json_decode(file_get_contents("$root/public/$f"), true)['features'];
$districts = $load('manisa-districts.geojson');
$neighborhoods = $load('manisa-neighborhoods.geojson');

$points = [];
foreach ($osm['elements'] as $e) {
    $t = $e['tags'] ?? [];
    $lat = $e['lat'] ?? $e['center']['lat'] ?? null;
    $lng = $e['lon'] ?? $e['center']['lon'] ?? null;
    if ($lat === null || isset($t['place'])) {
        continue;
    }
    $name = trim($t['name'] ?? '');
    $amenity = $t['amenity'] ?? '';
    $made = $t['man_made'] ?? '';
    $potable = $t['drinking_water'] ?? ($amenity === 'drinking_water' ? 'yes' : 'unknown');

    if (in_array($made, ['water_tower', 'reservoir_covered', 'water_works', 'storage_tank'], true)) {
        // Türü su olarak belirtilmemiş tanklar yakıt, gaz veya sanayi tankı olabilir
        if ($made === 'storage_tank' && !in_array($t['content'] ?? '', ['water', 'drinking_water'], true)) {
            continue;
        }
        $category = 'reservoir';
        $kind = ['water_tower' => 'Su kulesi', 'water_works' => 'Su tesisi'][$made] ?? 'Su deposu';
        $potable = null;
    } else {
        // Süs havuzları ve haritacının "su yok" diye not düştüğü noktalar çeşme değildir
        if ($potable === 'no' || ($t['fountain'] ?? '') === 'decorative' || preg_match('/havuz|görünmüyor/iu', $name)) {
            continue;
        }
        if (!in_array($amenity, ['drinking_water', 'fountain', 'water_point', 'watering_place'], true) && $made !== 'water_tap') {
            continue;
        }
        $category = 'fountain';
        $kind = $made === 'water_tap' ? 'Musluk' : ($amenity === 'watering_place' ? 'Kırsal çeşme' : 'Çeşme');
        $potable = $potable === 'yes' ? 'yes' : 'unknown';
    }

    $district = locate($lng, $lat, $districts);
    if (!$district) {
        continue;
    }
    $points[] = [
        'id' => "osm-{$e['type']}-{$e['id']}",
        'title' => $name !== '' ? $name : "$kind (isimsiz)",
        'category' => $category,
        'kind' => $kind,
        'coordinates' => [round($lat, 6), round($lng, 6)],
        'neighborhood' => locate($lng, $lat, $neighborhoods)['name'] ?? '',
        'district' => $district['displayName'],
        'status' => 'active',
        'potable' => $potable,
        'intermittent' => ($t['intermittent'] ?? $t['seasonal'] ?? 'no') === 'yes',
        'source' => 'OpenStreetMap',
        'sourceUrl' => "https://www.openstreetmap.org/{$e['type']}/{$e['id']}",
        'sourceDate' => substr($e['timestamp'] ?? '', 0, 10),
    ];
}
usort($points, static fn ($a, $b) => [$a['category'], $a['id']] <=> [$b['category'], $b['id']]);

file_put_contents("$root/data/osm_water_points.json", json_encode([
    'source' => '© OpenStreetMap katkıcıları',
    'license' => 'ODbL 1.0',
    'osmTimestamp' => $osm['osm3s']['timestamp_osm_base'] ?? null,
    'points' => $points,
], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRETTY_PRINT) . "\n");

echo json_encode(array_count_values(array_column($points, 'category'))), ' ', json_encode(array_count_values(array_column($points, 'district')), JSON_UNESCAPED_UNICODE), "\n";
