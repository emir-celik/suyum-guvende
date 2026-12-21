<?php
declare(strict_types=1);

const LITRES_PER_M3 = 1000;
const DEFAULT_RUNOFF_COEFFICIENT = 0.9;
const NIGHT_START_HOUR = 2;
const NIGHT_END_HOUR = 5;

const SCENARIO_ASSUMPTIONS = [
    'baseYearlyLossM3' => 23500000,           // Manisa 17 ilçe yıllık tahmini toplam su kaybı (~%27)
    'basePressureBar' => 4.0,                 // Ortalama şebeke işletme basıncı (bar)
    'favadExponentN1' => 1.1,                 // IWA FAVAD karma boru (PVC/PE/Duktil) sızıntı üssü
    'housingUnits' => 420000,
    'harvestPerRoofM3PerYear' => 18.5,
    'smartMeterMaxLossReduction' => 0.16,
    'energyPerM3Kwh' => 1.05,                 // Manisa 250 m sondaj + %65 pompa verimi (~1.05 kWh/m³)
    'electricityTLPerKwh' => 4.81,            // EPDK 2026 Sanayi AG referans (TL/kWh)
    'waterUnitPriceTLPerM3' => 35,
    'carbonKgPerKwh' => 0.442,
    'reservoirYearlyActiveVolumeM3' => 35000000,
    'prvCapexPerBarTL' => 38000000,           // DMA PRV vana & SCADA basınç yönetimi yatırım maliyeti (TL / 1 bar)
    'amiMeterCapexTL' => 2600,                // 1 adet AMI ultrasonik sayaç + ağ yatırım maliyeti (TL)
    'rainIncentivePerUnitTL' => 1200,         // Hane başı yağmur hasadı belediye teşvik/altyapı maliyeti (TL)
];

const SCENARIO_LIMITS = [
    'pressureReductionBar' => ['min' => 0, 'max' => 1.5],
    'rainHarvestAdoptionPercent' => ['min' => 0, 'max' => 100],
    'smartMeterCoveragePercent' => ['min' => 0, 'max' => 100],
];

const SCENARIO_PRESETS = [
    'quick' => ['pressureReductionBar' => 0.8, 'rainHarvestAdoptionPercent' => 10, 'smartMeterCoveragePercent' => 25],
    'drought' => ['pressureReductionBar' => 1.2, 'rainHarvestAdoptionPercent' => 35, 'smartMeterCoveragePercent' => 60],
    'smart2030' => ['pressureReductionBar' => 1.5, 'rainHarvestAdoptionPercent' => 50, 'smartMeterCoveragePercent' => 100],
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
    // Tarım ve Orman Bakanlığı Su Kayıpları Yönetmeliği eşikleri:
    // > %30: 2023 yasal sınır üstü (high), %25–30: 2028 hedef riski (medium), <= %25: hedefe uygun (low)
    if ($lossPercentage > 30.0) {
        return 'high';
    }
    if ($lossPercentage > 25.0) {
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
    $pressureReductionBar = max(0.0, min(1.5, $pressureReductionBar));
    $rainHarvestAdoptionPercent = max(0.0, min(100.0, $rainHarvestAdoptionPercent));
    $smartMeterCoveragePercent = max(0.0, min(100.0, $smartMeterCoveragePercent));

    // FAVAD (Fixed and Variable Area Discharges) üssel basınç–kaçak yasası: Q1/Q0 = (P1/P0)^N1
    $p0 = (float) $a['basePressureBar'];
    $p1 = max(2.5, $p0 - $pressureReductionBar);
    $favadReductionRatio = max(0.0, 1.0 - pow($p1 / $p0, (float) $a['favadExponentN1']));

    $savedFromPressureM3 = (int) round($a['baseYearlyLossM3'] * $favadReductionRatio);
    $remainingLossAfterPressure = max(0.0, $a['baseYearlyLossM3'] - $savedFromPressureM3);
    $savedFromSmartMetersM3 = (int) round(
        $remainingLossAfterPressure * ($smartMeterCoveragePercent / 100.0) * $a['smartMeterMaxLossReduction']
    );
    $savedFromRainM3 = (int) round(
        $a['housingUnits'] * ($rainHarvestAdoptionPercent / 100.0) * $a['harvestPerRoofM3PerYear']
    );

    $totalSavedWaterM3 = $savedFromPressureM3 + $savedFromRainM3 + $savedFromSmartMetersM3;
    $lossReductionM3 = $savedFromPressureM3 + $savedFromSmartMetersM3;
    $savedEnergyKwh = (int) round($totalSavedWaterM3 * $a['energyPerM3Kwh']);
    $savedElectricityTL = $savedEnergyKwh * $a['electricityTLPerKwh'];
    $savedWaterRevenueTL = $totalSavedWaterM3 * $a['waterUnitPriceTLPerM3'];
    $totalFinancialSavingsTL = $savedElectricityTL + $savedWaterRevenueTL;

    // Gerçekçi CAPEX tabanlı geri ödeme süresi (ay)
    $capexPrv = $pressureReductionBar * $a['prvCapexPerBarTL'];
    $capexAmi = $a['housingUnits'] * ($smartMeterCoveragePercent / 100.0) * $a['amiMeterCapexTL'];
    $capexRain = $a['housingUnits'] * ($rainHarvestAdoptionPercent / 100.0) * $a['rainIncentivePerUnitTL'];
    $totalCapexTL = $capexPrv + $capexAmi + $capexRain;
    $paybackMonths = $totalFinancialSavingsTL > 0 && $totalCapexTL > 0
        ? round(($totalCapexTL / $totalFinancialSavingsTL) * 12.0, 1)
        : 0.0;

    return [
        'savedFromPressureM3' => $savedFromPressureM3,
        'savedFromRainM3' => $savedFromRainM3,
        'savedFromSmartMetersM3' => $savedFromSmartMetersM3,
        'totalSavedWaterM3' => $totalSavedWaterM3,
        'lossReductionM3' => $lossReductionM3,
        'lossReductionPercent' => ($lossReductionM3 / $a['baseYearlyLossM3']) * 100.0,
        'reservoirSharePercent' => ($totalSavedWaterM3 / $a['reservoirYearlyActiveVolumeM3']) * 100.0,
        'savedEnergyKwh' => $savedEnergyKwh,
        'totalFinancialSavingsTL' => (int) round($totalFinancialSavingsTL),
        'estimatedCapexTL' => (int) round($totalCapexTL),
        'savedCarbonTons' => (int) round(($savedEnergyKwh * $a['carbonKgPerKwh']) / 1000.0),
        'estimatedPaybackMonths' => $paybackMonths,
        'residualPressureBar' => round($p1, 2),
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

// ============================================================================
// BELEDİYE / MASKİ SU MALİYETİ HESAPLAMA MOTORU (2560 Md. 23 & Hidrolik Fizik)
// ============================================================================

const WATER_GRAVITY_CONSTANT = 9.81;        // m/s² (yerçekimi ivmesi)
const KWH_JOULE_FACTOR = 3600.0;            // 1000 kg/m³ / 3.6e6 J/kWh = 1 / 3600
const ENV_CONTRIBUTION_RATE = 0.01;         // 2872 sayılı Çevre Kanunu Md. 18/1-b (%1)
const LEGAL_LOSS_TARGET_2023 = 0.30;        // Su Kayıpları Yönetmeliği büyükşehir 2023 hedefi (%30)
const LEGAL_LOSS_TARGET_2028 = 0.25;        // Su Kayıpları Yönetmeliği büyükşehir 2028 hedefi (%25)

/**
 * Hidrolik pompa güç denkleminden 1 m³ su çıkarmanın fiziksel enerji tüketimini hesaplar.
 * E_cikarma (kWh/m³) = (rho * g * H) / (3.6e6 * eta) = (9.81 * H) / (3600 * eta)
 */
function calculatePumpingEnergy(
    float $headMeters,
    float $efficiencyPercent,
    float $electricityTLPerKwh,
    float $extraKwhPerM3 = 0.0
): array {
    if ($headMeters < 0 || $electricityTLPerKwh < 0 || $extraKwhPerM3 < 0) {
        throw new InvalidArgumentException('Basma yüksekliği, elektrik birim fiyatı ve ek enerji negatif olamaz.');
    }
    if ($efficiencyPercent < 10.0 || $efficiencyPercent > 100.0) {
        throw new InvalidArgumentException('Pompa–motor bileşik verimi %10 ile %100 arasında olmalıdır.');
    }

    $eta = $efficiencyPercent / 100.0;
    $pumpingKwhPerM3 = (WATER_GRAVITY_CONSTANT * $headMeters) / (KWH_JOULE_FACTOR * $eta);
    $totalKwhPerM3 = $pumpingKwhPerM3 + $extraKwhPerM3;
    $energyCostPerProducedM3TL = $totalKwhPerM3 * $electricityTLPerKwh;

    return [
        'headMeters' => round($headMeters, 2),
        'efficiencyPercent' => round($efficiencyPercent, 2),
        'electricityTLPerKwh' => round($electricityTLPerKwh, 4),
        'pumpingKwhPerM3' => round($pumpingKwhPerM3, 4),
        'extraKwhPerM3' => round($extraKwhPerM3, 4),
        'totalKwhPerM3' => round($totalKwhPerM3, 4),
        'energyCostPerProducedM3TL' => round($energyCostPerProducedM3TL, 4),
    ];
}

/**
 * 2560 sayılı Kanun Md. 23, AYM E:2011/6 K:2012/16, 2872 sayılı Kanun Md. 18/1-b ve
 * Tarım ve Orman Bakanlığı Su Kayıpları Yönetmeliği çerçevesinde idare birim su maliyetini hesaplar.
 */
function calculateMunicipalWaterCost(array $input): array
{
    $producedM3 = (float) ($input['producedM3'] ?? 0);
    $billedM3 = (float) ($input['billedM3'] ?? 0);
    $energyMode = (string) ($input['energyMode'] ?? 'fizik');
    $profitMarginPercent = (float) ($input['profitMarginPercent'] ?? 0);
    $avgSalePriceTLPerM3 = (float) ($input['avgSalePriceTLPerM3'] ?? 0);
    $physicalLossSharePercent = (float) ($input['physicalLossSharePercent'] ?? 70.0);

    if ($producedM3 <= 0) {
        throw new InvalidArgumentException('Şebekeye verilen (üretilen) su miktarı 0\'dan büyük olmalıdır.');
    }
    if ($billedM3 <= 0) {
        throw new InvalidArgumentException('Faturalanan (satılabilir) su miktarı 0\'dan büyük olmalıdır.');
    }
    if ($billedM3 > $producedM3) {
        throw new InvalidArgumentException('Faturalanan su miktarı, üretilen su miktarından büyük olamaz.');
    }
    if (!in_array($energyMode, ['fizik', 'fatura'], true)) {
        throw new InvalidArgumentException('Enerji modu yalnızca "fizik" veya "fatura" olabilir.');
    }
    if ($profitMarginPercent < 0 || $profitMarginPercent > 100) {
        throw new InvalidArgumentException('Planlanan kâr/yatırım oranı %0 ile %100 arasında olmalıdır.');
    }
    if ($avgSalePriceTLPerM3 < 0) {
        throw new InvalidArgumentException('Ortalama satış fiyatı negatif olamaz.');
    }
    if ($physicalLossSharePercent < 0 || $physicalLossSharePercent > 100) {
        throw new InvalidArgumentException('Fiziki kayıp payı %0 ile %100 arasında olmalıdır.');
    }

    $pumpingResult = null;
    $expensesIn = is_array($input['expenses'] ?? null) ? $input['expenses'] : [];

    if ($energyMode === 'fizik') {
        $pIn = is_array($input['pumping'] ?? null) ? $input['pumping'] : [];
        $pumpingResult = calculatePumpingEnergy(
            (float) ($pIn['headMeters'] ?? 250),
            (float) ($pIn['efficiencyPercent'] ?? 65),
            (float) ($pIn['electricityTLPerKwh'] ?? 0),
            (float) ($pIn['extraKwhPerM3'] ?? 0)
        );
        $energyExpenseTL = $producedM3 * $pumpingResult['totalKwhPerM3'] * $pumpingResult['electricityTLPerKwh'];
    } else {
        $energyExpenseTL = (float) ($expensesIn['energy'] ?? 0);
    }

    $expenseItems = [
        'energy' => $energyExpenseTL,
        'personnel' => (float) ($expensesIn['personnel'] ?? 0),
        'chemical' => (float) ($expensesIn['chemical'] ?? 0),
        'wastewater' => (float) ($expensesIn['wastewater'] ?? 0),
        'maintenance' => (float) ($expensesIn['maintenance'] ?? 0),
        'depreciation' => (float) ($expensesIn['depreciation'] ?? 0),
        'other' => (float) ($expensesIn['other'] ?? 0),
    ];

    foreach ($expenseItems as $k => $v) {
        if ($v < 0) {
            throw new InvalidArgumentException("Gider kalemi negatif olamaz: {$k}");
        }
    }

    $totalExpenseTL = array_sum($expenseItems);
    $lossM3 = $producedM3 - $billedM3;
    $lossRate = $lossM3 / $producedM3;
    $lossPercent = $lossRate * 100.0;
    $lossMultiplier = $producedM3 / $billedM3;
    $physicalLossM3 = $lossM3 * ($physicalLossSharePercent / 100.0);
    $apparentLossM3 = max(0.0, $lossM3 - $physicalLossM3);

    $unitCostProducedTL = $totalExpenseTL / $producedM3;
    $unitCostBilledTL = $totalExpenseTL / $billedM3;
    $lossBurdenPerBilledM3TL = $unitCostBilledTL - $unitCostProducedTL;
    $wastedProductionCostTL = $lossM3 * $unitCostProducedTL;

    $labels = [
        'energy' => 'Elektrik / Enerji',
        'personnel' => 'Personel Giderleri',
        'chemical' => 'İçme Suyu Arıtma & Kimyasal',
        'wastewater' => 'Atıksu Arıtma & Kanalizasyon',
        'maintenance' => 'Bakım, Onarım & Sondaj Yenileme',
        'depreciation' => 'Amortisman & Finansman',
        'other' => 'Diğer Yönetim Giderleri',
    ];

    $breakdown = [];
    foreach ($expenseItems as $key => $amount) {
        $breakdown[$key] = [
            'label' => $labels[$key],
            'amountTL' => round($amount, 2),
            'sharePercent' => $totalExpenseTL > 0 ? round(($amount / $totalExpenseTL) * 100.0, 2) : 0.0,
            'perProducedM3TL' => round($amount / $producedM3, 4),
            'perBilledM3TL' => round($amount / $billedM3, 4),
        ];
    }

    // 2560 Md. 23 + 2872 Md. 18/1-b (%1 Çevre Katkı Payı) dahil başabaş net tarife tabanı
    $withProfitTL = $unitCostBilledTL * (1.0 + ($profitMarginPercent / 100.0));
    $breakEvenTariffTL = $withProfitTL / (1.0 - ENV_CONTRIBUTION_RATE);

    // Tarım ve Orman Bakanlığı 2028 Hedefi (%25 kayıp) — IWA Fiziki vs. İdari kayıp ayrımı ile
    $meets2023Target = $lossRate <= LEGAL_LOSS_TARGET_2023;
    $meets2028Target = $lossRate <= LEGAL_LOSS_TARGET_2028;
    $targetProducedM3 = $billedM3 / (1.0 - LEGAL_LOSS_TARGET_2028);
    $avoidableLossM3 = max(0.0, $producedM3 - $targetProducedM3);
    $avoidablePhysicalM3 = $avoidableLossM3 * ($physicalLossSharePercent / 100.0);
    $avoidableApparentM3 = max(0.0, $avoidableLossM3 - $avoidablePhysicalM3);
    $energyPerProducedM3TL = $expenseItems['energy'] / $producedM3;
    $potentialEnergySavingsTL = $avoidablePhysicalM3 * $energyPerProducedM3TL;
    $potentialApparentRevenueTL = $avgSalePriceTLPerM3 > 0 ? ($avoidableApparentM3 * $avgSalePriceTLPerM3 * (1.0 - ENV_CONTRIBUTION_RATE)) : 0.0;
    $newTotalExpenseAt2028TL = max(0.0, $totalExpenseTL - $potentialEnergySavingsTL);
    $projectedBilledM3At2028 = $billedM3 + $avoidableApparentM3;
    $projectedUnitCostAt2028TL = $projectedBilledM3At2028 > 0 ? ($newTotalExpenseAt2028TL / $projectedBilledM3At2028) : 0.0;

    $revenueComparison = null;
    if ($avgSalePriceTLPerM3 > 0) {
        $grossRevenueTL = $billedM3 * $avgSalePriceTLPerM3;
        $envContributionTL = $grossRevenueTL * ENV_CONTRIBUTION_RATE;
        $netRevenueTL = $grossRevenueTL - $envContributionTL;
        $netUnitRevenueTL = $avgSalePriceTLPerM3 * (1.0 - ENV_CONTRIBUTION_RATE);
        $unitMarginTL = $netUnitRevenueTL - $unitCostBilledTL;
        $totalMarginTL = $netRevenueTL - $totalExpenseTL;
        $costRecoveryPercent = $totalExpenseTL > 0 ? ($netRevenueTL / $totalExpenseTL) * 100.0 : 0.0;

        $revenueComparison = [
            'avgSalePriceTLPerM3' => round($avgSalePriceTLPerM3, 2),
            'grossRevenueTL' => round($grossRevenueTL, 2),
            'envContributionTL' => round($envContributionTL, 2),
            'netRevenueTL' => round($netRevenueTL, 2),
            'netUnitRevenueTL' => round($netUnitRevenueTL, 2),
            'unitMarginTL' => round($unitMarginTL, 2),
            'totalMarginTL' => round($totalMarginTL, 2),
            'costRecoveryPercent' => round($costRecoveryPercent, 2),
            'isSubsidized' => $unitMarginTL < 0,
        ];
    }

    return [
        'energyMode' => $energyMode,
        'pumping' => $pumpingResult,
        'volumes' => [
            'producedM3' => round($producedM3, 2),
            'billedM3' => round($billedM3, 2),
            'lossM3' => round($lossM3, 2),
            'physicalLossM3' => round($physicalLossM3, 2),
            'apparentLossM3' => round($apparentLossM3, 2),
            'physicalLossSharePercent' => round($physicalLossSharePercent, 1),
            'lossPercent' => round($lossPercent, 2),
            'lossMultiplier' => round($lossMultiplier, 4),
            'meets2023Target' => $meets2023Target,
            'meets2028Target' => $meets2028Target,
        ],
        'totalExpenseTL' => round($totalExpenseTL, 2),
        'breakdown' => $breakdown,
        'unitCostProducedTL' => round($unitCostProducedTL, 2),
        'unitCostBilledTL' => round($unitCostBilledTL, 2),
        'lossBurdenPerBilledM3TL' => round($lossBurdenPerBilledM3TL, 2),
        'wastedProductionCostTL' => round($wastedProductionCostTL, 2),
        'profitMarginPercent' => round($profitMarginPercent, 2),
        'envContributionRatePercent' => round(ENV_CONTRIBUTION_RATE * 100.0, 2),
        'breakEvenTariffTL' => round($breakEvenTariffTL, 2),
        'target2028Simulation' => [
            'targetLossPercent' => 25.0,
            'targetProducedM3' => round($targetProducedM3, 2),
            'avoidableProductionM3' => round($avoidablePhysicalM3, 2),
            'avoidableApparentM3' => round($avoidableApparentM3, 2),
            'potentialEnergySavingsTL' => round($potentialEnergySavingsTL, 2),
            'potentialApparentRevenueTL' => round($potentialApparentRevenueTL, 2),
            'projectedUnitCostBilledTL' => round($projectedUnitCostAt2028TL, 2),
        ],
        'revenueComparison' => $revenueComparison,
    ];
}

/**
 * MASKİ abone fatura hesabı ve idare üretim maliyeti karşılaştırması.
 * Kademe sınırları (mesken 12/22 m³), 30 gün üstü günlük orantı (Sayıştay 2019),
 * atıksu oranı, konut ÇTV (4 TL/m³, GİB 2026 Seri No 59) ve %1 Çevre Katkı Payı.
 */
function calculateSubscriberBill(
    array $tariff,
    float $consumptionM3,
    int $readingDays = 30,
    bool $prorateOver30Days = true,
    float $unitCostBilledTL = 0.0
): array {
    if ($consumptionM3 < 0) {
        throw new InvalidArgumentException('Tüketim miktarı negatif olamaz.');
    }
    if ($readingDays < 1 || $readingDays > 365) {
        throw new InvalidArgumentException('Okuma dönemi 1 ile 365 gün arasında olmalıdır.');
    }

    $group = (string) ($tariff['aboneGrubu'] ?? $tariff['AboneGrubu'] ?? 'mesken');
    $baseLimit1 = (float) ($tariff['kademe1Sinir'] ?? $tariff['Kademe1Sinir'] ?? 12);
    $baseLimit2 = (float) ($tariff['kademe2Sinir'] ?? $tariff['Kademe2Sinir'] ?? 22);
    $p1 = (float) ($tariff['kademe1Fiyat'] ?? $tariff['Kademe1Fiyat'] ?? 0);
    $p2 = (float) ($tariff['kademe2Fiyat'] ?? $tariff['Kademe2Fiyat'] ?? 0);
    $p3 = (float) ($tariff['kademe3Fiyat'] ?? $tariff['Kademe3Fiyat'] ?? 0);
    $wastewaterRate = (float) ($tariff['atiksuOrani'] ?? $tariff['AtiksuOrani'] ?? 0.50);
    $ctvUnit = $group === 'isyeri' ? 0.0 : (float) ($tariff['ctvBirim'] ?? $tariff['CtvBirim'] ?? 4.00);
    $waterVatRate = (float) ($tariff['suKdvOrani'] ?? $tariff['SuKdvOrani'] ?? 0.01);
    $wastewaterVatRate = (float) ($tariff['atiksuKdvOrani'] ?? $tariff['AtiksuKdvOrani'] ?? 0.10);
    $mode = (string) ($tariff['kademeModu'] ?? $tariff['KademeModu'] ?? 'dilimli');

    if ($baseLimit1 <= 0 || $baseLimit2 <= $baseLimit1) {
        throw new InvalidArgumentException('Kademe 2 sınırı, Kademe 1 sınırından büyük olmalıdır.');
    }
    if ($p1 < 0 || $p2 < 0 || $p3 < 0 || $wastewaterRate < 0 || $ctvUnit < 0 || $waterVatRate < 0 || $wastewaterVatRate < 0) {
        throw new InvalidArgumentException('Tarife ve vergi oranları negatif olamaz.');
    }

    $prorateFactor = ($prorateOver30Days && $readingDays > 30) ? ($readingDays / 30.0) : 1.0;
    $lim1 = $baseLimit1 * $prorateFactor;
    $lim2 = $baseLimit2 * $prorateFactor;

    $tiers = [];
    if ($mode === 'tek_kademe') {
        $activePrice = $consumptionM3 <= $lim1 ? $p1 : ($consumptionM3 <= $lim2 ? $p2 : $p3);
        $tierLabel = $consumptionM3 <= $lim1 ? '1. Kademe' : ($consumptionM3 <= $lim2 ? '2. Kademe' : '3. Kademe');
        $tiers[] = [
            'tier' => $tierLabel . ' (Tek Kademe)',
            'm3' => round($consumptionM3, 2),
            'unitPriceTL' => round($activePrice, 2),
            'amountTL' => round($consumptionM3 * $activePrice, 2),
        ];
        $waterTL = $consumptionM3 * $activePrice;
    } else {
        $q1 = min($consumptionM3, $lim1);
        $q2 = max(0.0, min($consumptionM3, $lim2) - $lim1);
        $q3 = max(0.0, $consumptionM3 - $lim2);
        $tiers = [
            ['tier' => '1. Kademe (0–' . round($lim1, 1) . ' m³)', 'm3' => round($q1, 2), 'unitPriceTL' => round($p1, 2), 'amountTL' => round($q1 * $p1, 2)],
            ['tier' => '2. Kademe (' . round($lim1, 1) . '–' . round($lim2, 1) . ' m³)', 'm3' => round($q2, 2), 'unitPriceTL' => round($p2, 2), 'amountTL' => round($q2 * $p2, 2)],
            ['tier' => '3. Kademe (' . round($lim2, 1) . ' m³+)', 'm3' => round($q3, 2), 'unitPriceTL' => round($p3, 2), 'amountTL' => round($q3 * $p3, 2)],
        ];
        $waterTL = ($q1 * $p1) + ($q2 * $p2) + ($q3 * $p3);
    }

    $wastewaterTL = $waterTL * $wastewaterRate;
    $ctvTL = $consumptionM3 * $ctvUnit;
    $waterVatTL = $waterTL * $waterVatRate;
    $wastewaterVatTL = $wastewaterTL * $wastewaterVatRate;
    $totalBillTL = $waterTL + $wastewaterTL + $ctvTL + $waterVatTL + $wastewaterVatTL;

    $grossUtilityRevenueTL = $waterTL + $wastewaterTL;
    $envContributionTL = $grossUtilityRevenueTL * ENV_CONTRIBUTION_RATE;
    $netUtilityRevenueTL = $grossUtilityRevenueTL - $envContributionTL;
    $estimatedProductionCostTL = $consumptionM3 * max(0.0, $unitCostBilledTL);
    $utilityMarginTL = $netUtilityRevenueTL - $estimatedProductionCostTL;

    return [
        'group' => $group,
        'consumptionM3' => round($consumptionM3, 2),
        'readingDays' => $readingDays,
        'prorateFactor' => round($prorateFactor, 4),
        'effectiveLimit1' => round($lim1, 2),
        'effectiveLimit2' => round($lim2, 2),
        'mode' => $mode,
        'tiers' => $tiers,
        'waterTL' => round($waterTL, 2),
        'wastewaterTL' => round($wastewaterTL, 2),
        'ctvTL' => round($ctvTL, 2),
        'waterVatTL' => round($waterVatTL, 2),
        'wastewaterVatTL' => round($wastewaterVatTL, 2),
        'totalBillTL' => round($totalBillTL, 2),
        'effectiveBillPerM3TL' => $consumptionM3 > 0 ? round($totalBillTL / $consumptionM3, 2) : 0.0,
        'utilityView' => [
            'grossUtilityRevenueTL' => round($grossUtilityRevenueTL, 2),
            'envContributionTL' => round($envContributionTL, 2),
            'netUtilityRevenueTL' => round($netUtilityRevenueTL, 2),
            'estimatedProductionCostTL' => round($estimatedProductionCostTL, 2),
            'utilityMarginTL' => round($utilityMarginTL, 2),
            'isSubsidized' => $unitCostBilledTL > 0 && $utilityMarginTL < 0,
        ],
    ];
}
