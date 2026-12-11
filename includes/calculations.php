<?php
declare(strict_types=1);

const LITRES_PER_M3 = 1000;
const DEFAULT_RUNOFF_COEFFICIENT = 0.9;
const NIGHT_START_HOUR = 2;
const NIGHT_END_HOUR = 5;

const SCENARIO_ASSUMPTIONS = [
    'baseYearlyLossM3' => 18500000,
    'leakReductionPerTenthBar' => 0.032,
    'housingUnits' => 420000,
    'harvestPerRoofM3PerYear' => 18.5,
    'smartMeterMaxLossReduction' => 0.16,
    'energyPerM3Kwh' => 0.68,
    'electricityTLPerKwh' => 4.25,
    'waterUnitPriceTLPerM3' => 35,
    'carbonKgPerKwh' => 0.442,
    'reservoirYearlyActiveVolumeM3' => 35000000,
];

const SCENARIO_LIMITS = [
    'pressureReductionBar' => ['min' => 0, 'max' => 2],
    'rainHarvestAdoptionPercent' => ['min' => 0, 'max' => 100],
    'smartMeterCoveragePercent' => ['min' => 0, 'max' => 100],
];

const SCENARIO_PRESETS = [
    'quick' => ['pressureReductionBar' => 1.2, 'rainHarvestAdoptionPercent' => 10, 'smartMeterCoveragePercent' => 30],
    'drought' => ['pressureReductionBar' => 1.5, 'rainHarvestAdoptionPercent' => 35, 'smartMeterCoveragePercent' => 65],
    'smart2030' => ['pressureReductionBar' => 1.6, 'rainHarvestAdoptionPercent' => 50, 'smartMeterCoveragePercent' => 100],
];

function litresToM3(float $litres): float
{
    return $litres / LITRES_PER_M3;
}

function m3ToLitres(float $m3): float
{
    return $m3 * LITRES_PER_M3;
}

function isNightHour(int $hour): bool
{
    return $hour >= NIGHT_START_HOUR && $hour < NIGHT_END_HOUR;
}

function classifyLossRisk(float $lossPercentage): string
{
    if ($lossPercentage >= 16.0) {
        return 'high';
    }
    if ($lossPercentage >= 14.0) {
        return 'medium';
    }
    return 'low';
}

function calculateWaterBalance(float $suppliedLitres, float $measuredLitres): array
{
    if ($suppliedLitres < 0 || $measuredLitres < 0) {
        throw new InvalidArgumentException('Değerler negatif olamaz.');
    }
    $inconsistent = $measuredLitres > $suppliedLitres;
    $lost = $inconsistent ? 0.0 : ($suppliedLitres - $measuredLitres);
    return [
        'suppliedLitres' => $suppliedLitres,
        'measuredLitres' => $measuredLitres,
        'lostLitres' => $lost,
        'lossPercentage' => $suppliedLitres == 0.0 ? null : round(($lost / $suppliedLitres) * 100, 2),
        'inconsistent' => $inconsistent,
    ];
}

function calculateRainHarvest(
    float $roofAreaM2,
    float $rainfallMm,
    float $tankCapacityLitres,
    float $waterUnitPriceTLPerM3,
    float $runoffCoefficient = DEFAULT_RUNOFF_COEFFICIENT
): array {
    if ($roofAreaM2 < 0 || $rainfallMm < 0 || $tankCapacityLitres < 0 || $waterUnitPriceTLPerM3 < 0) {
        throw new InvalidArgumentException('Değerler negatif olamaz.');
    }
    if ($runoffCoefficient < 0 || $runoffCoefficient > 1) {
        throw new InvalidArgumentException('Yüzey akış katsayısı 0 ile 1 arasında olmalı.');
    }
    $harvestable = $roofAreaM2 * $rainfallMm * $runoffCoefficient;
    $stored = min($harvestable, $tankCapacityLitres);
    return [
        'harvestableLitres' => (int) round($harvestable),
        'storedLitres' => (int) round($stored),
        'overflowLitres' => (int) round($harvestable - $stored),
        'tankFillPercent' => $tankCapacityLitres == 0.0
            ? 0
            : min(100, (int) round(($stored / $tankCapacityLitres) * 100)),
        'savingsTL' => round(litresToM3($stored) * $waterUnitPriceTLPerM3, 2),
        'runoffCoefficient' => $runoffCoefficient,
    ];
}

function calculateNexus(
    float $preventedLossM3,
    float $energyPerM3Kwh,
    float $electricityRateTLPerKwh,
    float $carbonFactorKgPerKwh
): array {
    $energyKwh = $preventedLossM3 * $energyPerM3Kwh;
    return [
        'energyKwh' => (int) round($energyKwh),
        'budgetTL' => (int) round($energyKwh * $electricityRateTLPerKwh),
        'carbonKg' => (int) round($energyKwh * $carbonFactorKgPerKwh),
    ];
}

function calculateScenario(
    float $pressureReductionBar,
    float $rainHarvestAdoptionPercent,
    float $smartMeterCoveragePercent
): array {
    $a = SCENARIO_ASSUMPTIONS;
    $pressureReductionBar = max(0.0, min(2.0, $pressureReductionBar));
    $rainHarvestAdoptionPercent = max(0.0, min(100.0, $rainHarvestAdoptionPercent));
    $smartMeterCoveragePercent = max(0.0, min(100.0, $smartMeterCoveragePercent));

    $pressureRate = ($pressureReductionBar / 0.1) * $a['leakReductionPerTenthBar'];
    $savedFromPressureM3 = (int) round($a['baseYearlyLossM3'] * $pressureRate);
    $savedFromRainM3 = (int) round(
        $a['housingUnits'] * ($rainHarvestAdoptionPercent / 100.0) * $a['harvestPerRoofM3PerYear']
    );
    $savedFromSmartMetersM3 = (int) round(
        $a['baseYearlyLossM3'] * ($smartMeterCoveragePercent / 100.0) * $a['smartMeterMaxLossReduction']
    );

    $totalSavedWaterM3 = $savedFromPressureM3 + $savedFromRainM3 + $savedFromSmartMetersM3;
    $lossReductionM3 = $savedFromPressureM3 + $savedFromSmartMetersM3;
    $savedEnergyKwh = (int) round($totalSavedWaterM3 * $a['energyPerM3Kwh']);
    $savedElectricityTL = $savedEnergyKwh * $a['electricityTLPerKwh'];
    $savedWaterRevenueTL = $totalSavedWaterM3 * $a['waterUnitPriceTLPerM3'];

    return [
        'savedFromPressureM3' => $savedFromPressureM3,
        'savedFromRainM3' => $savedFromRainM3,
        'savedFromSmartMetersM3' => $savedFromSmartMetersM3,
        'totalSavedWaterM3' => $totalSavedWaterM3,
        'lossReductionM3' => $lossReductionM3,
        'lossReductionPercent' => ($lossReductionM3 / $a['baseYearlyLossM3']) * 100.0,
        'reservoirSharePercent' => ($totalSavedWaterM3 / $a['reservoirYearlyActiveVolumeM3']) * 100.0,
        'savedEnergyKwh' => $savedEnergyKwh,
        'totalFinancialSavingsTL' => (int) round($savedElectricityTL + $savedWaterRevenueTL),
        'savedCarbonTons' => (int) round(($savedEnergyKwh * $a['carbonKgPerKwh']) / 1000.0),
        'estimatedPaybackMonths' => max(
            4.2,
            28.0 - $pressureReductionBar * 6.0 - $smartMeterCoveragePercent * 0.12
        ),
    ];
}

function hourOfIso(string $iso): int
{
    if (!preg_match('/^\d{4}-\d{2}-\d{2}T(\d{2}):/', $iso, $m)) {
        throw new InvalidArgumentException('Zaman ISO 8601 biçiminde olmalı (YYYY-AA-GGTSS:DD)');
    }
    $h = (int) $m[1];
    if ($h > 23) {
        throw new InvalidArgumentException('Saat 00–23 arasında olmalı');
    }
    return $h;
}

/**
 * Gece kaçağı şüphesi: 02:00–05:00 arasında en az iki ölçüm varsa ve hepsi
 * $minLitresPerHour eşiğinin üstündeyse (kesintisiz akış) şüphe üretilir.
 */
function detectNightLeak(array $readings, float $minLitresPerHour = 5.0): array
{
    $night = [];
    foreach ($readings as $r) {
        $zaman = (string) ($r['zaman'] ?? $r['time'] ?? $r['Zaman'] ?? '');
        if ($zaman === '') {
            continue;
        }
        $hour = hourOfIso($zaman);
        if (isNightHour($hour)) {
            $night[] = (float) ($r['litre'] ?? $r['litres'] ?? $r['Litre'] ?? 0);
        }
    }

    if (count($night) < 2) {
        return [
            'nightReadings' => count($night),
            'avgLitresPerHour' => 0,
            'minLitresPerHour' => $minLitresPerHour,
            'suspected' => false,
            'reason' => 'insufficient_data',
        ];
    }

    $avg = array_sum($night) / count($night);
    $continuous = true;
    foreach ($night as $litre) {
        if ($litre <= $minLitresPerHour) {
            $continuous = false;
            break;
        }
    }

    return [
        'nightReadings' => count($night),
        'avgLitresPerHour' => round($avg, 2),
        'minLitresPerHour' => $minLitresPerHour,
        'suspected' => $continuous,
        'reason' => $continuous ? 'continuous_flow' : 'normal',
    ];
}
