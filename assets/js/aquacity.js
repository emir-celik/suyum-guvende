(() => {
  const { esc, formatNum, normalizeKey, refreshIcons, getChartOptions } = window.SuyumApi;

  let consumptionBarChart = null;
  let perCapitaBarChart = null;
  let riskDoughnutChart = null;

  const SCENARIO_ASSUMPTIONS = {
    baseYearlyLossM3: 23500000,
    basePressureBar: 4.0,
    favadExponentN1: 1.1,
    housingUnits: 420000,
    harvestPerRoofM3PerYear: 18.5,
    smartMeterMaxLossReduction: 0.16,
    energyPerM3Kwh: 1.05,
    electricityTLPerKwh: 4.81,
    waterUnitPriceTLPerM3: 35,
    carbonKgPerKwh: 0.442,
    reservoirYearlyActiveVolumeM3: 35000000,
    prvCapexPerBarTL: 38000000,
    amiMeterCapexTL: 2600,
    rainIncentivePerUnitTL: 1200,
  };

  const SCENARIO_PRESETS = {
    quick: { pressureReductionBar: 0.8, rainHarvestAdoptionPercent: 10, smartMeterCoveragePercent: 25 },
    drought: { pressureReductionBar: 1.2, rainHarvestAdoptionPercent: 35, smartMeterCoveragePercent: 60 },
    smart2030: { pressureReductionBar: 1.5, rainHarvestAdoptionPercent: 50, smartMeterCoveragePercent: 100 },
  };

  function calculateScenarioLocal(pressureReductionBar, rainHarvestAdoptionPercent, smartMeterCoveragePercent) {
    const A = SCENARIO_ASSUMPTIONS;
    const pRed = Math.max(0, Math.min(1.5, pressureReductionBar));
    const p1 = Math.max(2.5, A.basePressureBar - pRed);
    const favadReductionRatio = Math.max(0, 1 - Math.pow(p1 / A.basePressureBar, A.favadExponentN1));

    const savedFromPressureM3 = Math.round(A.baseYearlyLossM3 * favadReductionRatio);
    const remainingAfterPressure = Math.max(0, A.baseYearlyLossM3 - savedFromPressureM3);
    const savedFromSmartMetersM3 = Math.round(remainingAfterPressure * (smartMeterCoveragePercent / 100) * A.smartMeterMaxLossReduction);
    const savedFromRainM3 = Math.round(A.housingUnits * (rainHarvestAdoptionPercent / 100) * A.harvestPerRoofM3PerYear);

    const totalSavedWaterM3 = savedFromPressureM3 + savedFromRainM3 + savedFromSmartMetersM3;
    const lossReductionM3 = savedFromPressureM3 + savedFromSmartMetersM3;
    const savedEnergyKwh = Math.round(totalSavedWaterM3 * A.energyPerM3Kwh);
    const savedElectricityTL = savedEnergyKwh * A.electricityTLPerKwh;
    const savedWaterRevenueTL = totalSavedWaterM3 * A.waterUnitPriceTLPerM3;
    const totalFinancialSavingsTL = Math.round(savedElectricityTL + savedWaterRevenueTL);

    const totalCapexTL = Math.round(
      pRed * A.prvCapexPerBarTL +
      A.housingUnits * (smartMeterCoveragePercent / 100) * A.amiMeterCapexTL +
      A.housingUnits * (rainHarvestAdoptionPercent / 100) * A.rainIncentivePerUnitTL
    );
    const estimatedPaybackMonths = totalFinancialSavingsTL > 0 && totalCapexTL > 0
      ? Number(((totalCapexTL / totalFinancialSavingsTL) * 12).toFixed(1))
      : 0;

    return {
      savedFromPressureM3,
      savedFromRainM3,
      savedFromSmartMetersM3,
      totalSavedWaterM3,
      lossReductionM3,
      lossReductionPercent: (lossReductionM3 / A.baseYearlyLossM3) * 100,
      reservoirSharePercent: (totalSavedWaterM3 / A.reservoirYearlyActiveVolumeM3) * 100,
      savedEnergyKwh,
      totalFinancialSavingsTL,
      estimatedCapexTL: totalCapexTL,
      savedCarbonTons: Math.round((savedEnergyKwh * A.carbonKgPerKwh) / 1000),
      estimatedPaybackMonths,
      residualPressureBar: Number(p1.toFixed(2)),
    };
  }

  function getRiskBadge(level) {
    if (level === 'high') {
      return {
        label: 'Yüksek Tüketim & Kaçak Riski',
        shortLabel: 'Yüksek',
        bg: 'bg-bad-soft text-bad border-bad-line',
        dot: 'bg-bad-solid',
      };
    }
    if (level === 'medium') {
      return {
        label: 'Orta Tüketim Seviyesi',
        shortLabel: 'Orta',
        bg: 'bg-warn-soft text-warn border-warn-line',
        dot: 'bg-warn-solid',
      };
    }
    return {
      label: 'Dengeli / Düşük Kayıp',
      shortLabel: 'Düşük',
      bg: 'bg-ok-soft text-ok border-ok-line',
      dot: 'bg-ok-solid',
    };
  }

  function renderAquaCity(container, ctx) {
    const { districtsData, neighborhoods, initialDistrictKey, initialNeighborhoodId, onFocusMap } = ctx;

    let initialSelectedDistrict = 'all';
    if (initialDistrictKey && initialDistrictKey !== 'all') {
      const matchedDist = districtsData.find((d) =>
        normalizeKey(d.key) === normalizeKey(initialDistrictKey) ||
        normalizeKey(d.displayName) === normalizeKey(initialDistrictKey)
      );
      if (matchedDist) initialSelectedDistrict = matchedDist.displayName;
    }

    let initialNeigh = neighborhoods[0];
    if (initialNeighborhoodId) {
      const m = neighborhoods.find((n) => n.id === initialNeighborhoodId);
      if (m) initialNeigh = m;
    } else if (initialSelectedDistrict !== 'all') {
      const m = neighborhoods.find((n) => normalizeKey(n.district) === normalizeKey(initialSelectedDistrict));
      if (m) initialNeigh = m;
    }

    const state = {
      searchQuery: '',
      selectedDistrict: initialSelectedDistrict, // 'all' or displayName
      selectedRisk: 'all', // 'all' | 'high' | 'medium' | 'low'
      viewMode: 'cards', // 'cards' | 'charts' | 'table' | 'simulator'
      chartSort: 'consumption', // 'consumption' | 'perCapita' | 'leaks'
      selectedNeighborhood: initialNeigh,

      // SavingsSimulator defaults (SavingsSimulator.tsx ile birebir: 0.8, 20, 45)
      pressureReductionBar: 0.8,
      rainHarvestAdoptionPercent: 20,
      smartMeterCoveragePercent: 45,
    };

    function getFilteredNeighborhoods() {
      const q = state.searchQuery.toLowerCase();
      return neighborhoods.filter((n) => {
        const matchesSearch = !q || n.name.toLowerCase().includes(q) || n.district.toLowerCase().includes(q);
        const matchesDistrict = state.selectedDistrict === 'all' || normalizeKey(n.district) === normalizeKey(state.selectedDistrict);
        const matchesRisk = state.selectedRisk === 'all' || n.riskLevel === state.selectedRisk;
        return matchesSearch && matchesDistrict && matchesRisk;
      });
    }

    function getCurrentDistrictInfo() {
      if (state.selectedDistrict === 'all') return null;
      return districtsData.find((d) =>
        normalizeKey(d.displayName) === normalizeKey(state.selectedDistrict) ||
        normalizeKey(d.key) === normalizeKey(state.selectedDistrict)
      ) || null;
    }

    function draw(preserveSearchCursor = null) {
      if (consumptionBarChart) { consumptionBarChart.destroy(); consumptionBarChart = null; }
      if (perCapitaBarChart) { perCapitaBarChart.destroy(); perCapitaBarChart = null; }
      if (riskDoughnutChart) { riskDoughnutChart.destroy(); riskDoughnutChart = null; }

      const filtered = getFilteredNeighborhoods();
      const currentDistrictInfo = getCurrentDistrictInfo();
      const selN = state.selectedNeighborhood || neighborhoods[0];
      const selBadge = getRiskBadge(selN.riskLevel);

      const totalFilteredPopulation = filtered.reduce((acc, n) => acc + (n.population || 0), 0);
      const totalFilteredConsumptionLitres = filtered.reduce((acc, n) => acc + (n.dailyConsumptionLitres || 0), 0);
      const totalFilteredLeaks = filtered.reduce((acc, n) => acc + (n.activeLeaks || 0), 0);

      container.innerHTML = `
        <div class="space-y-6 animate-fade-in">
          <!-- 1. ModuleHeader (AquaCity.tsx ile birebir) -->
          <div class="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-surface p-4">
            <div class="flex items-center gap-3">
              <div class="flex h-10 w-10 items-center justify-center rounded-xl border border-accent-line bg-accent-soft text-accent shrink-0">
                <i data-lucide="building-2" class="w-5 h-5"></i>
              </div>
              <div>
                <div class="flex flex-wrap items-center gap-2">
                  <h2 class="text-lg font-semibold text-ink">AquaCity — İlçe ve Mahalle Su Tüketim Analizi</h2>
                  <span class="rounded-md border border-line bg-muted px-2 py-0.5 text-[11px] font-medium text-ink-2">${districtsData.length} ilçe</span>
                  <span class="rounded-md border border-line bg-muted px-2 py-0.5 text-[11px] font-medium text-ink-2">${neighborhoods.length} mahalle</span>
                  <span class="rounded-md border border-line bg-muted px-2 py-0.5 text-[11px] font-medium text-ink-2">Demo verisi</span>
                </div>
                <p class="text-xs text-ink-3 mt-0.5">İlçe bazlı su bilançosu, mahalle bazlı tüketim ve kaçak risk göstergeleri.</p>
              </div>
            </div>

            <div class="flex items-center gap-3 rounded-lg border border-line bg-surface-2 px-3 py-2 text-xs">
              <span class="text-ink-3">Risk seviyesi:</span>
              <span class="inline-flex items-center gap-1.5 font-medium text-ok"><span class="h-2 w-2 rounded-full bg-ok-solid"></span> Düşük</span>
              <span class="inline-flex items-center gap-1.5 font-medium text-warn"><span class="h-2 w-2 rounded-full bg-warn-solid"></span> Orta</span>
              <span class="inline-flex items-center gap-1.5 font-medium text-bad"><span class="h-2 w-2 rounded-full bg-bad-solid"></span> Yüksek</span>
            </div>
          </div>

          <!-- 2. Seçili İlçe Bilgilendirme Bandı -->
          ${currentDistrictInfo ? `
            <div class="bg-accent-soft p-5 rounded-xl border border-accent-line shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4 animate-fade-in">
              <div class="space-y-1">
                <div class="flex flex-wrap items-center gap-2">
                  <span class="text-xs font-bold text-accent">İlçe Özeti:</span>
                  <h3 class="text-lg font-semibold text-ink">${esc(currentDistrictInfo.displayName)}</h3>
                  <span class="text-[11px] font-bold px-2 py-0.5 rounded-full bg-muted text-ink border border-line">
                    %${currentDistrictInfo.lossPercentage} Fiziksel Kayıp
                  </span>
                </div>
                <p class="text-xs text-ink-2 flex flex-wrap items-center gap-1.5">
                  <i data-lucide="sparkles" class="w-3.5 h-3.5 text-accent"></i>
                  <span>Ana Su Kaynağı: <strong>${esc(currentDistrictInfo.waterSource)}</strong>${currentDistrictInfo.wellCount ? ` · Sondaj: <strong>${currentDistrictInfo.wellCount} kuyu (~${currentDistrictInfo.avgHeadM} m)</strong>` : ''}</span>
                </p>
              </div>

              <div class="grid grid-cols-3 gap-3 text-center text-xs">
                <div class="bg-surface p-2.5 rounded-lg border border-line">
                  <span class="text-[11px] text-ink-3 block">Nüfus</span>
                  <strong class="text-ink text-sm">${formatNum(currentDistrictInfo.population)}</strong>
                </div>
                <div class="bg-surface p-2.5 rounded-lg border border-line">
                  <span class="text-[11px] text-ink-3 block">Günlük Tüketim</span>
                  <strong class="text-accent text-sm">${(currentDistrictInfo.dailyConsumedLitres / 1000000).toFixed(1)} M L</strong>
                </div>
                <div class="bg-surface p-2.5 rounded-lg border border-line">
                  <span class="text-[11px] text-ink-3 block">Kişi Başı</span>
                  <strong class="text-ok text-sm">${currentDistrictInfo.perCapitaDailyLitres} L/gün</strong>
                </div>
              </div>
            </div>
          ` : ''}

          <!-- 3. Seçili Mahalle Vurgusu (Hero Vitrini) -->
          <div class="bg-surface border border-accent-line rounded-xl p-4 sm:p-6 shadow-sm">
            <div class="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6">
              <div class="space-y-3">
                <div class="flex flex-wrap items-center gap-2">
                  <span class="px-3 py-1 rounded-lg text-xs font-bold bg-accent-soft text-accent border border-accent-line flex items-center gap-1">
                    <i data-lucide="map-pin" class="w-3.5 h-3.5"></i>
                    ${esc(selN.district)} İlçesi
                  </span>
                  <h3 class="text-2xl sm:text-3xl font-semibold text-ink">${esc(selN.name)}</h3>
                  <span class="px-3 py-1 rounded-lg text-xs font-semibold border flex items-center gap-1.5 ${selBadge.bg}">
                    <span class="w-2 h-2 rounded-full ${selBadge.dot}"></span>
                    ${esc(selBadge.label)}
                  </span>
                </div>

                <p class="text-xs text-ink-3 flex items-center gap-2">
                  <i data-lucide="shield-check" class="w-4 h-4 text-accent"></i>
                  <span>Demo verisi: gösterilen değerler senaryo amaçlıdır, MASKİ ölçümlerini temsil etmez.</span>
                </p>
              </div>

              <div class="grid grid-cols-3 gap-2 sm:gap-3 w-full lg:w-auto">
                <div class="bg-surface border border-line rounded-xl p-2 sm:p-4 text-center min-w-0 sm:min-w-[130px] shadow-sm">
                  <div class="ac-num text-lg sm:text-2xl font-semibold text-ink">
                    ${(selN.dailyConsumptionLitres / 1000000).toFixed(2)} M <span class="text-sm font-normal text-ink-3">L</span>
                  </div>
                  <p class="text-[11px] text-ink-3 mt-1 font-medium">Günlük Tüketim</p>
                  <span class="text-[11px] text-ink-3">(${formatNum(Math.round(selN.dailyConsumptionLitres / 1000))} m³)</span>
                </div>

                <div class="bg-surface border border-line rounded-xl p-2 sm:p-4 text-center min-w-0 sm:min-w-[130px] shadow-sm">
                  <div class="ac-num text-lg sm:text-2xl font-semibold text-accent">
                    ${selN.perCapitaDailyLitres} <span class="text-sm font-normal text-ink-3">L</span>
                  </div>
                  <p class="text-[11px] text-ink-3 mt-1 font-medium">Kişi Başı Tüketim</p>
                  <span class="text-[11px] font-medium ${selN.perCapitaDailyLitres > 138 ? 'text-warn' : 'text-ok'}">
                    ${selN.perCapitaDailyLitres > 138
                      ? `Referans eşiğin ${selN.perCapitaDailyLitres - 138} L üzerinde`
                      : 'Referans eşik içinde (138 L)'}
                  </span>
                </div>

                <div class="border rounded-xl p-2 sm:p-4 text-center min-w-0 sm:min-w-[130px] shadow-sm ${selN.activeLeaks > 0 ? 'bg-bad-soft border-bad-line' : 'bg-ok-soft border-ok-line'}">
                  <div class="ac-num text-lg sm:text-2xl font-semibold ${selN.activeLeaks > 0 ? 'text-bad' : 'text-ok'}">
                    ${selN.activeLeaks > 0 ? `${selN.activeLeaks} Nokta` : '0'}
                  </div>
                  <p class="text-[11px] mt-1 font-bold ${selN.activeLeaks > 0 ? 'text-bad' : 'text-ok'}">
                    ${selN.activeLeaks > 0 ? 'Aktif Kaçak' : 'Kayıp-Kaçak Yok'}
                  </p>
                  <span class="text-[11px] text-ink-3">${formatNum(selN.population)} Kişi</span>
                </div>
              </div>
            </div>

            <div class="mt-4 pt-4 border-t border-line flex flex-wrap items-center justify-between gap-3">
              <span class="text-xs text-ink-3 flex items-center gap-1.5">
                <i data-lucide="info" class="w-3.5 h-3.5 text-accent"></i>
                Bu mahalle sınırlarını ve altyapı noktalarını haritada görüntüleyin.
              </span>
              <button type="button" id="ac-hero-open-map" class="flex items-center gap-2 px-4 py-2 rounded-lg bg-accent-solid text-white text-xs font-bold shadow-sm transition-all cursor-pointer">
                <span>${esc(selN.name)} için haritayı aç</span>
                <i data-lucide="arrow-right" class="w-4 h-4"></i>
              </button>
            </div>
          </div>

          <!-- 4. Filtreleme & Görünüm Modu Çubuğu -->
          <div class="card p-4 rounded-xl border border-line flex flex-wrap items-center justify-between gap-4 shadow-sm">
            <div class="flex flex-wrap items-center gap-3 flex-1">
              <div class="relative min-w-[220px] flex-1 sm:max-w-xs">
                <input id="ac-search-input" type="search" aria-label="Mahalle veya ilçe ara" placeholder="Mahalle veya ilçe ara..." value="${esc(state.searchQuery)}"
                  class="w-full bg-surface border border-line rounded-lg pl-9 pr-3 py-2 text-xs text-ink placeholder-ink-3 focus:outline-none focus:border-accent-line" />
                <i data-lucide="search" class="w-4 h-4 text-ink-3 absolute left-3 top-1/2 -translate-y-1/2"></i>
              </div>

              <div class="relative">
                <select id="ac-district-select" aria-label="İlçe filtresi"
                  class="bg-surface text-accent font-bold text-xs rounded-lg px-3 py-2 border border-line focus:outline-none focus:border-accent-line cursor-pointer shadow-sm">
                  <option value="all" ${state.selectedDistrict === 'all' ? 'selected' : ''}>Tüm Manisa (17 İlçe)</option>
                  ${districtsData.map((d) => `<option value="${esc(d.displayName)}" ${normalizeKey(state.selectedDistrict) === normalizeKey(d.displayName) ? 'selected' : ''}>${esc(d.displayName)} (${formatNum(d.population)} Kişi)</option>`).join('')}
                </select>
              </div>

              <div class="ac-risks flex items-center gap-1 bg-surface p-1 rounded-lg border border-line text-xs">
                <button type="button" data-ac-risk="all"
                  class="px-2.5 py-1 rounded-lg font-medium transition-all cursor-pointer ${state.selectedRisk === 'all' ? 'bg-accent-solid text-white font-bold' : 'text-ink-3 hover:text-ink'}">
                  Tümü (${neighborhoods.length})
                </button>
                <button type="button" data-ac-risk="high"
                  class="px-2.5 py-1 rounded-lg font-medium transition-all cursor-pointer ${state.selectedRisk === 'high' ? 'bg-bad-solid text-white font-bold' : 'text-ink-3 hover:text-ink'}">
                  Yüksek risk
                </button>
                <button type="button" data-ac-risk="medium"
                  class="px-2.5 py-1 rounded-lg font-medium transition-all cursor-pointer ${state.selectedRisk === 'medium' ? 'bg-warn-solid text-white font-bold' : 'text-ink-3 hover:text-ink'}">
                  Orta risk
                </button>
                <button type="button" data-ac-risk="low"
                  class="px-2.5 py-1 rounded-lg font-medium transition-all cursor-pointer ${state.selectedRisk === 'low' ? 'bg-ok-solid text-white font-bold' : 'text-ink-3 hover:text-ink'}">
                  Düşük risk
                </button>
              </div>
            </div>

            <div class="ac-views flex items-center gap-1 bg-surface p-1 rounded-lg border border-line text-xs shrink-0">
              <button type="button" data-ac-view="cards" aria-pressed="${state.viewMode === 'cards'}" title="Kart Görünümü"
                class="flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-bold transition-all cursor-pointer ${state.viewMode === 'cards' ? 'bg-accent-solid text-white shadow-sm' : 'text-ink-3 hover:text-ink'}">
                <i data-lucide="layout-grid" class="w-3.5 h-3.5"></i>
                <span>Kartlar</span>
              </button>
              <button type="button" data-ac-view="charts" aria-pressed="${state.viewMode === 'charts'}" title="Analiz Grafikleri"
                class="flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-bold transition-all cursor-pointer ${state.viewMode === 'charts' ? 'bg-accent-solid text-white shadow-sm' : 'text-ink-3 hover:text-ink'}">
                <i data-lucide="bar-chart-3" class="w-3.5 h-3.5"></i>
                <span>Grafikler</span>
              </button>
              <button type="button" data-ac-view="table" aria-pressed="${state.viewMode === 'table'}" title="Detaylı Tablo Görünümü"
                class="flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-bold transition-all cursor-pointer ${state.viewMode === 'table' ? 'bg-accent-solid text-white shadow-sm' : 'text-ink-3 hover:text-ink'}">
                <i data-lucide="table" class="w-3.5 h-3.5"></i>
                <span>Tablo</span>
              </button>
              <button type="button" data-ac-view="simulator" aria-pressed="${state.viewMode === 'simulator'}" title="Politika parametreleriyle senaryo simülatörü"
                class="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg font-bold transition-all cursor-pointer ${
                  state.viewMode === 'simulator'
                    ? 'bg-warn-solid text-white shadow-sm ring-2 ring-warn-line'
                    : 'text-warn bg-warn-soft border border-warn-line'
                }">
                <i data-lucide="sliders-horizontal" class="w-3.5 h-3.5"></i>
                <span><span class="hidden sm:inline">What-If </span>Simülatör<span class="hidden sm:inline">ü</span></span>
              </button>
            </div>
          </div>

          <!-- Filtre Bilgi Satırı -->
          <div class="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-3 px-1">
            <span>
              Toplam <strong class="text-ink">${filtered.length}</strong> mahalle listeleniyor
              ${state.selectedDistrict !== 'all' ? ` (${esc(state.selectedDistrict)} İlçesi)` : ''}
            </span>
            <div class="flex flex-wrap items-center gap-3">
              <span>Toplam Nüfus: <strong class="text-ink">${formatNum(totalFilteredPopulation)}</strong></span>
              <span>·</span>
              <span>Günlük Su: <strong class="text-accent">${(totalFilteredConsumptionLitres / 1000000).toFixed(2)} M L</strong></span>
              <span>·</span>
              <span>Aktif Kaçak: <strong class="${totalFilteredLeaks > 0 ? 'text-bad' : 'text-ok'}">${totalFilteredLeaks} Adet</strong></span>
            </div>
          </div>

          <!-- 5. İçerik Alanı -->
          ${state.viewMode === 'cards' ? renderCardsView(filtered, selN)
            : state.viewMode === 'charts' ? renderChartsView(filtered)
            : state.viewMode === 'table' ? renderTableView(filtered, selN)
            : renderSimulatorView()}
        </div>
      `;

      refreshIcons(container);
      bindEvents();

      if (state.viewMode === 'charts') {
        initCharts(filtered);
      }

      if (preserveSearchCursor !== null) {
        const sEl = document.getElementById('ac-search-input');
        if (sEl) {
          sEl.focus();
          sEl.setSelectionRange(preserveSearchCursor, preserveSearchCursor);
        }
      }
    }

    function renderCardsView(filtered, selN) {
      if (!filtered.length) {
        return '<div class="card p-8 text-center text-xs text-ink-3">Aradığınız kriterde mahalle bulunamadı.</div>';
      }
      return `
        <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          ${visible(filtered).map((n) => {
            const isSelected = selN.id === n.id;
            const badge = getRiskBadge(n.riskLevel);
            const isHigh = n.riskLevel === 'high' || n.activeLeaks > 0;
            return `
              <div data-ac-card="${esc(n.id)}" tabindex="0"
                class="p-5 rounded-xl border transition-all cursor-pointer flex flex-col justify-between space-y-4 ${
                  isSelected ? 'bg-surface border-accent-line shadow-sm ring-2 ring-accent-line' : 'bg-surface border-line hover:border-accent-line'
                }">
                <div>
                  <div class="flex items-start justify-between gap-2">
                    <div>
                      <span class="text-[11px] font-bold tracking-wider uppercase text-accent flex items-center gap-1">
                        <i data-lucide="map-pin" class="w-3 h-3"></i>
                        ${esc(n.district)}
                      </span>
                      <h4 class="text-base font-semibold text-ink mt-0.5">${esc(n.name)}</h4>
                    </div>
                    <span class="text-[11px] font-bold px-2 py-0.5 rounded-full border ${badge.bg}">
                      ${esc(badge.label)}
                    </span>
                  </div>
                  <p class="text-[11px] text-ink-3 mt-2">
                    Nüfus: <strong class="text-ink">${formatNum(n.population)} Kişi</strong>
                  </p>
                </div>

                <div class="grid grid-cols-2 gap-2 bg-surface-2 p-3 rounded-xl border border-line">
                  <div>
                    <span class="text-[11px] text-ink-3 block">Günlük Tüketim</span>
                    <strong class="text-sm font-semibold text-ink block">${(n.dailyConsumptionLitres / 1000000).toFixed(2)} M L</strong>
                    <span class="text-[11px] text-ink-3">${formatNum(Math.round(n.dailyConsumptionLitres / 1000))} m³</span>
                  </div>
                  <div>
                    <span class="text-[11px] text-ink-3 block">Kişi Başı</span>
                    <strong class="text-sm font-semibold text-accent block">${n.perCapitaDailyLitres} L/gün</strong>
                    <span class="text-[11px] text-ink-3">Hedef: 138 L</span>
                  </div>
                </div>

                <div class="pt-2 border-t border-line flex items-center justify-between text-xs">
                  <span class="font-bold flex items-center gap-1 ${isHigh ? 'text-bad' : 'text-ok'}">
                    ${n.activeLeaks > 0 ? `<i data-lucide="alert-triangle" class="w-3.5 h-3.5"></i><span>${n.activeLeaks} Kaçak</span>` : '<span>Kaçak yok</span>'}
                  </span>
                  <button type="button" data-focus-lat="${n.coordinates[0]}" data-focus-lng="${n.coordinates[1]}"
                    class="text-[11px] font-bold text-accent flex items-center gap-1 hover:underline cursor-pointer">
                    <span>Haritada Aç</span>
                    <i data-lucide="arrow-right" class="w-3 h-3"></i>
                  </button>
                </div>
              </div>
            `;
          }).join('')}
        </div>
        ${moreButton(filtered)}
      `;
    }

    // Telefonda 98 mahalle birden çizilmez; liste düğmeyle uzar
    const LIST_STEP = 12;
    const smallScreen = window.matchMedia('(max-width: 767px)');
    const visible = (list) => (smallScreen.matches ? list.slice(0, state.listLimit || LIST_STEP) : list);
    const moreButton = (list) => (visible(list).length < list.length
      ? `<button type="button" id="ac-more" class="w-full mt-4 h-12 rounded-xl border border-line bg-surface text-sm font-semibold text-accent cursor-pointer">Daha fazla göster (${list.length - visible(list).length} mahalle)</button>`
      : '');

    function getSortedForCharts(filtered) {
      return filtered.slice().sort((a, b) => {
        if (state.chartSort === 'perCapita') return b.perCapitaDailyLitres - a.perCapitaDailyLitres;
        if (state.chartSort === 'leaks') return (b.activeLeaks - a.activeLeaks) || (b.dailyConsumptionLitres - a.dailyConsumptionLitres);
        return b.dailyConsumptionLitres - a.dailyConsumptionLitres;
      });
    }

    function renderChartsView(filtered) {
      if (!filtered.length) {
        return '<div class="card p-8 text-center text-xs text-ink-3">Grafik çizilecek mahalle bulunamadı.</div>';
      }
      const sorted = getSortedForCharts(filtered);
      const topNeigh = sorted[0];
      const avgPerCapita = Math.round(filtered.reduce((s, n) => s + n.perCapitaDailyLitres, 0) / filtered.length);
      const overTargetCount = filtered.filter((n) => n.perCapitaDailyLitres > 138).length;
      const totalML = (filtered.reduce((s, n) => s + n.dailyConsumptionLitres, 0) / 1000000).toFixed(2);
      const highCnt = filtered.filter((n) => n.riskLevel === 'high').length;
      const medCnt = filtered.filter((n) => n.riskLevel === 'medium').length;
      const lowCnt = filtered.filter((n) => n.riskLevel === 'low').length;

      return `
        <div class="space-y-5 animate-fade-in">
          <!-- Analiz Özet Kartları -->
          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div class="card p-4 rounded-xl border border-line space-y-1">
              <span class="text-[11px] font-bold uppercase tracking-wider text-ink-3">En Yüksek Tüketim</span>
              <div class="text-lg font-bold text-accent truncate">${esc(topNeigh.name)}</div>
              <p class="text-xs text-ink-2">${(topNeigh.dailyConsumptionLitres / 1000000).toFixed(2)} M L/gün · ${esc(topNeigh.district)}</p>
            </div>
            <div class="card p-4 rounded-xl border border-line space-y-1">
              <span class="text-[11px] font-bold uppercase tracking-wider text-ink-3">Ortalama Kişi Başı</span>
              <div class="text-lg font-bold ${avgPerCapita > 138 ? 'text-bad' : 'text-ok'}">${avgPerCapita} L/gün</div>
              <p class="text-xs text-ink-2">${overTargetCount} mahalle 138 L hedefinin üstünde</p>
            </div>
            <div class="card p-4 rounded-xl border border-line space-y-1">
              <span class="text-[11px] font-bold uppercase tracking-wider text-ink-3">Seçili Günlük Hacim</span>
              <div class="text-lg font-bold text-ink">${totalML} M Litre</div>
              <p class="text-xs text-ink-2">${filtered.length} mahalle toplam debisi</p>
            </div>
            <div class="card p-4 rounded-xl border border-line space-y-1">
              <span class="text-[11px] font-bold uppercase tracking-wider text-ink-3">Risk Dağılımı</span>
              <div class="text-lg font-bold text-ink">${highCnt} Yüksek · ${medCnt} Orta</div>
              <p class="text-xs text-ok font-semibold">${lowCnt} mahalle düşük riskli</p>
            </div>
          </div>

          <!-- Sıralama Çubuğu -->
          <div class="flex flex-wrap items-center justify-between gap-2 card p-3 rounded-xl border border-line">
            <span class="text-xs font-semibold text-ink-2">Grafik Sıralaması (İlk 14 Mahalle · Çubuğa tıklayarak mahalleyi seçebilirsiniz):</span>
            <div class="flex flex-wrap items-center gap-1.5">
              <button type="button" data-ac-chart-sort="consumption"
                class="px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${state.chartSort === 'consumption' ? 'bg-accent-solid text-white' : 'bg-surface-2 text-ink-2 hover:text-ink border border-line'}">
                Toplam Tüketim
              </button>
              <button type="button" data-ac-chart-sort="perCapita"
                class="px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${state.chartSort === 'perCapita' ? 'bg-accent-solid text-white' : 'bg-surface-2 text-ink-2 hover:text-ink border border-line'}">
                Kişi Başı (L/gün)
              </button>
              <button type="button" data-ac-chart-sort="leaks"
                class="px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${state.chartSort === 'leaks' ? 'bg-accent-solid text-white' : 'bg-surface-2 text-ink-2 hover:text-ink border border-line'}">
                Aktif Kaçak Öncelikli
              </button>
            </div>
          </div>

          <!-- Üst Grafik Satırı: 8 Kolon Tüketim Bar + 4 Kolon Risk Doughnut -->
          <div class="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div class="lg:col-span-8 card p-6 rounded-xl border border-line space-y-3">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 class="font-semibold text-base text-ink flex items-center gap-2">
                    <i data-lucide="trending-up" class="w-4 h-4 text-accent"></i>
                    Mahalle Bazında Günlük Su Tüketimi (Milyon Litre)
                  </h3>
                  <p class="text-xs text-ink-3 mt-0.5">Çubuk renkleri mahallenin risk seviyesini (Kırmızı: Yüksek, Turuncu: Orta, Turkuaz: Düşük) gösterir.</p>
                </div>
              </div>
              <div class="relative h-80 w-full"><canvas id="ac-chart-consumption"></canvas></div>
            </div>

            <div class="lg:col-span-4 card p-6 rounded-xl border border-line space-y-3 flex flex-col justify-between">
              <div>
                <h3 class="font-semibold text-base text-ink flex items-center gap-2">
                  <i data-lucide="pie-chart" class="w-4 h-4 text-warn"></i>
                  Risk Seviyesi Dağılımı
                </h3>
                <p class="text-xs text-ink-3 mt-0.5">Filtrelenen ${filtered.length} mahallenin risk kırılımı</p>
              </div>
              <div class="relative h-64 w-full"><canvas id="ac-chart-risk"></canvas></div>
            </div>
          </div>

          <!-- Alt Grafik: Kişi Başı Tüketim vs 138 L Hedef -->
          <div class="card p-6 rounded-xl border border-line space-y-3">
            <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 class="font-semibold text-base text-ink flex items-center gap-2">
                  <i data-lucide="activity" class="w-4 h-4 text-ok"></i>
                  Kişi Başı Günlük Tüketim vs. Manisa Hedefi (138 L/gün)
                </h3>
                <p class="text-xs text-ink-3 mt-0.5">138 L/gün eşiğini aşan mahalleler kırmızı, hedef içindekiler yeşil renkle vurgulanır.</p>
              </div>
              <span class="text-xs text-bad font-bold bg-bad-soft px-3 py-1 rounded-lg border border-bad-line">Hedef Eşik: 138 L/gün</span>
            </div>
            <div class="relative h-72 w-full"><canvas id="ac-chart-percapita"></canvas></div>
          </div>
        </div>
      `;
    }

    function renderTableView(filtered, selN) {
      return `
        <div class="card rounded-xl border border-line overflow-hidden shadow-sm">
          <div class="overflow-x-auto">
            <table class="w-full text-left text-xs">
              <thead class="bg-surface text-ink-3 uppercase tracking-wider text-[11px] border-b border-line">
                <tr>
                  <th class="py-3.5 px-4 font-bold">Mahalle Adı</th>
                  <th class="py-3.5 px-4 font-bold">İlçe</th>
                  <th class="py-3.5 px-4 font-bold">Nüfus</th>
                  <th class="py-3.5 px-4 font-bold">Günlük Tüketim</th>
                  <th class="py-3.5 px-4 font-bold">Kişi Başı (L/gün)</th>
                  <th class="py-3.5 px-4 font-bold">Aktif Kaçak</th>
                  <th class="py-3.5 px-4 font-bold">Risk Durumu</th>
                  <th class="py-3.5 px-4 font-bold text-right">İşlem</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-200/30 text-ink">
                ${visible(filtered).map((n) => {
                  const badge = getRiskBadge(n.riskLevel);
                  const isSelected = selN.id === n.id;
                  return `
                    <tr data-ac-row="${esc(n.id)}" tabindex="0" class="transition-colors cursor-pointer ${isSelected ? 'bg-accent-soft font-semibold' : 'hover:bg-muted'}">
                      <td class="py-3 px-4 font-bold text-ink"><span class="flex items-center gap-1.5">
                        <i data-lucide="map-pin" class="w-3.5 h-3.5 text-accent"></i>
                        <span>${esc(n.name)}</span></span>
                      </td>
                      <td class="py-3 px-4 text-ink-2">${esc(n.district)}</td>
                      <td class="py-3 px-4">${formatNum(n.population)}</td>
                      <td class="py-3 px-4">
                        <strong class="text-ink block">${(n.dailyConsumptionLitres / 1000000).toFixed(2)} M L</strong>
                        <span class="text-[11px] text-ink-3">${formatNum(Math.round(n.dailyConsumptionLitres / 1000))} m³</span>
                      </td>
                      <td class="py-3 px-4 text-accent font-bold">${n.perCapitaDailyLitres} L</td>
                      <td class="py-3 px-4">
                        <span class="font-bold ${n.activeLeaks > 0 ? 'text-bad' : 'text-ok'}">
                          ${n.activeLeaks > 0 ? `${n.activeLeaks} kaçak` : 'Yok'}
                        </span>
                      </td>
                      <td class="py-3 px-4">
                        <span class="text-[11px] font-bold px-2 py-0.5 rounded-full border ${badge.bg}">
                          ${badge.shortLabel}
                        </span>
                      </td>
                      <td class="py-3 px-4 text-right">
                        <button type="button" data-focus-lat="${n.coordinates[0]}" data-focus-lng="${n.coordinates[1]}"
                          class="text-accent hover:text-ink font-bold text-[11px] hover:underline cursor-pointer">
                          Haritada Gör →
                        </button>
                      </td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>
        </div>
        ${moreButton(filtered)}
      `;
    }

    function renderSimulatorResultsHtml(sim) {
      return `
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div class="card p-5 rounded-xl border-l-4 border-l-accent-solid border-line bg-surface">
            <div class="flex items-center justify-between text-xs text-ink-3 mb-1">
              <span class="font-bold uppercase tracking-wider">Yıllık Kurtarılan Su</span>
              <i data-lucide="droplet" class="w-4 h-4 text-accent"></i>
            </div>
            <div class="text-2xl sm:text-3xl font-semibold text-accent">${(sim.totalSavedWaterM3 / 1000000).toFixed(2)} Milyon m³</div>
            <p class="text-[11px] text-ink-3 mt-1">Manisa yıllık referans su hacminin (35 M m³) %${sim.reservoirSharePercent.toFixed(1)}'i</p>
          </div>

          <div class="card p-5 rounded-xl border-l-4 border-l-ok-solid border-line bg-ok-soft">
            <div class="flex items-center justify-between text-xs text-ink-3 mb-1">
              <span class="font-bold uppercase tracking-wider">MASKİ Net Bütçe Tasarrufu</span>
              <i data-lucide="coins" class="w-4 h-4 text-ok"></i>
            </div>
            <div class="text-2xl sm:text-3xl font-semibold text-ok">${(sim.totalFinancialSavingsTL / 1000000).toFixed(1)} Milyon TL</div>
            <p class="text-[11px] text-ink-3 mt-1">Elektrik tasarrufu + faturalandırılabilir ek su geliri</p>
          </div>

          <div class="card p-5 rounded-xl border-l-4 border-l-warn-solid border-line bg-surface">
            <div class="flex items-center justify-between text-xs text-ink-3 mb-1">
              <span class="font-bold uppercase tracking-wider">Tasarruf Edilen Elektrik</span>
              <i data-lucide="zap" class="w-4 h-4 text-warn"></i>
            </div>
            <div class="text-2xl sm:text-3xl font-semibold text-warn">${(sim.savedEnergyKwh / 1000000).toFixed(2)} Milyon kWh</div>
            <p class="text-[11px] text-ink-3 mt-1">Derin sondaj pompalarının boşa çalışması önlenir</p>
          </div>

          <div class="card p-5 rounded-xl border-l-4 border-l-ok-solid border-line bg-surface">
            <div class="flex items-center justify-between text-xs text-ink-3 mb-1">
              <span class="font-bold uppercase tracking-wider">Karbon Azaltımı &amp; ROI</span>
              <i data-lucide="tree-pine" class="w-4 h-4 text-ok"></i>
            </div>
            <div class="text-2xl sm:text-3xl font-semibold text-ok">${formatNum(sim.savedCarbonTons)} Ton CO₂</div>
            <p class="text-[11px] text-ok font-bold mt-1">Tahmini CAPEX: ${(sim.estimatedCapexTL / 1000000).toFixed(0)} Milyon TL · Geri Dönüş: ~${sim.estimatedPaybackMonths.toFixed(1)} Ay</p>
          </div>
        </div>

        <div class="bg-accent-soft border border-accent-line rounded-xl p-5 shadow-sm space-y-2">
          <div class="flex items-center gap-2">
            <i data-lucide="check-circle-2" class="w-5 h-5 text-accent"></i>
            <h4 class="font-semibold text-ink text-sm">Senaryo özeti (FAVAD &amp; CAPEX Modeli):</h4>
          </div>
          <p class="text-xs text-ink-2 leading-relaxed">
            Seçilen politika bileşimiyle Manisa'nın yıllık su kayıp-kaçak hacmi
            <strong class="text-ink"> %${sim.lossReductionPercent.toFixed(1)} oranında azaltılmakta</strong>, gece şebeke basıncı güvenli işletme sınırı olan <strong class="text-ink">${sim.residualPressureBar.toFixed(1)} bar</strong> seviyesinde korunmaktadır.
            PRV, akıllı sayaç ve yağmur hasadı teşviklerinden oluşan tahmini <strong class="text-ink">${(sim.estimatedCapexTL / 1000000).toFixed(1)} Milyon TL</strong> yatırımın geri dönüşü <strong class="text-ok">~${sim.estimatedPaybackMonths.toFixed(1)} ay (~${(sim.estimatedPaybackMonths / 12).toFixed(1)} yıl)</strong> olarak hesaplanmıştır.
          </p>
        </div>

        <p role="note" class="text-[11px] leading-relaxed text-warn bg-warn-soft border border-warn-line rounded-xl p-3">
          Bu ekran varsayımsal bir senaryo projeksiyonudur; sonuçlar ölçülmüş veriye değil, kayıp hacmi, konut sayısı, tarife ve enerji katsayıları gibi varsayımlara dayanır. Basınç ve akıllı sayaç etkileri birbirinin üzerine bindirilmeden toplanır, gerçek etki daha düşük olabilir.
        </p>
      `;
    }

    function simSliderTrack(val, min, max, colorVar = 'var(--accent-solid)') {
      const pct = Math.max(0, Math.min(100, ((val - min) / (max - min)) * 100));
      return `background: linear-gradient(to right, ${colorVar} 0%, ${colorVar} ${pct}%, var(--muted) ${pct}%, var(--muted) 100%)`;
    }

    function syncSimPresetButtons() {
      container.querySelectorAll('[data-sim-preset]').forEach((btn) => {
        const p = SCENARIO_PRESETS[btn.getAttribute('data-sim-preset')];
        const isAct = Boolean(
          p &&
          Math.abs(state.pressureReductionBar - p.pressureReductionBar) < 0.01 &&
          state.rainHarvestAdoptionPercent === p.rainHarvestAdoptionPercent &&
          state.smartMeterCoveragePercent === p.smartMeterCoveragePercent
        );
        btn.className = `px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
          isAct ? 'bg-accent-solid text-white shadow-soft' : 'text-ink-2 hover:text-ink hover:bg-muted'
        }`;
      });
    }

    function updateSimulatorLive() {
      const lblP = document.getElementById('sim-lbl-pressure');
      const lblR = document.getElementById('sim-lbl-rain');
      const lblS = document.getElementById('sim-lbl-smart');
      if (lblP) lblP.textContent = `-${state.pressureReductionBar.toFixed(1)} Bar`;
      if (lblR) lblR.textContent = `%${state.rainHarvestAdoptionPercent} Hane`;
      if (lblS) lblS.textContent = `%${state.smartMeterCoveragePercent} Kapsama`;

      const slP = document.getElementById('sim-sl-pressure');
      const slR = document.getElementById('sim-sl-rain');
      const slS = document.getElementById('sim-sl-smart');
      if (slP) slP.style.cssText = simSliderTrack(state.pressureReductionBar, 0.2, 1.5, 'var(--accent-solid)');
      if (slR) slR.style.cssText = simSliderTrack(state.rainHarvestAdoptionPercent, 5, 50, 'var(--ok-solid)');
      if (slS) slS.style.cssText = simSliderTrack(state.smartMeterCoveragePercent, 10, 100, 'var(--info-solid)');
      syncSimPresetButtons();

      const panel = document.getElementById('sim-results-panel');
      if (panel) {
        const sim = calculateScenarioLocal(state.pressureReductionBar, state.rainHarvestAdoptionPercent, state.smartMeterCoveragePercent);
        panel.innerHTML = renderSimulatorResultsHtml(sim);
        refreshIcons(panel);
      }
    }

    function renderSimulatorView() {
      const sim = calculateScenarioLocal(state.pressureReductionBar, state.rainHarvestAdoptionPercent, state.smartMeterCoveragePercent);
      return `
        <div class="space-y-6 animate-fade-in">
          <div class="bg-warn-soft rounded-xl p-6 border border-warn-line shadow-sm">
            <div class="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
              <div class="flex items-start gap-3.5">
                <div class="p-3 bg-warn-soft text-warn rounded-xl border border-warn-line shrink-0">
                  <i data-lucide="sliders-horizontal" class="w-7 h-7"></i>
                </div>
                <div>
                  <div class="flex items-center gap-2">
                    <h3 class="text-lg font-semibold text-ink tracking-tight">Politika Senaryo Simülatörü</h3>
                    <span class="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-warn-soft border border-warn-line text-warn">Senaryo</span>
                  </div>
                  <p class="text-xs text-ink-2 mt-1 max-w-2xl leading-relaxed">
                    Basınç-sızıntı ilişkisi (FAVAD yaklaşımı) ve derin kuyu enerji katsayıları varsayım olarak kullanılmıştır. Parametreleri değiştirerek yıllık tahmini kazanımı hesaplayın.
                  </p>
                </div>
              </div>

              <div class="flex flex-col gap-1.5 w-full lg:w-auto">
                <span class="text-[11px] font-bold tracking-wider text-ink-3 uppercase">Hazır senaryolar:</span>
                <div class="flex flex-wrap items-center gap-1.5 bg-surface-2 p-1.5 rounded-xl border border-line">
                  ${[
                    { key: 'quick', label: 'Hızlı basınç yönetimi' },
                    { key: 'drought', label: 'Kuraklık senaryosu' },
                    { key: 'smart2030', label: '2030 hedef senaryosu' },
                  ].map((item) => {
                    const p = SCENARIO_PRESETS[item.key];
                    const isAct = Math.abs(state.pressureReductionBar - p.pressureReductionBar) < 0.01 &&
                      state.rainHarvestAdoptionPercent === p.rainHarvestAdoptionPercent &&
                      state.smartMeterCoveragePercent === p.smartMeterCoveragePercent;
                    return `<button type="button" data-sim-preset="${item.key}" class="px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${isAct ? 'bg-accent-solid text-white shadow-soft' : 'text-ink-2 hover:text-ink hover:bg-muted'}">${item.label}</button>`;
                  }).join('')}
                </div>
              </div>
            </div>
          </div>

          <div class="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <!-- Sol: 3 Etkileşimli Politika Sürgüsü -->
            <div class="lg:col-span-5 card p-6 rounded-xl border border-line space-y-6">
              <h4 class="text-sm font-bold text-ink flex items-center gap-2 border-b border-line pb-3">
                <i data-lucide="gauge" class="w-4 h-4 text-accent"></i>
                <span>Politika &amp; Mühendislik Parametreleri</span>
              </h4>

              <div class="space-y-2">
                <div class="flex justify-between items-center text-xs">
                  <span class="font-semibold text-ink">1. Gece Şebeke Basınç Düşürme (PRV):</span>
                  <span id="sim-lbl-pressure" class="font-semibold text-accent text-sm">-${state.pressureReductionBar.toFixed(1)} Bar</span>
                </div>
                <input id="sim-sl-pressure" type="range" aria-label="Gece şebeke basınç düşürme (bar)" min="0.2" max="1.5" step="0.1" value="${state.pressureReductionBar}"
                  style="${simSliderTrack(state.pressureReductionBar, 0.2, 1.5, 'var(--accent-solid)')}"
                  class="w-full" />
                <p class="text-[11px] text-ink-3 leading-tight">
                  Gece 00:00-05:00 arasında basıncı kısarak boru çatlak debisini ve patlama frekansını doğrudan düşürür.
                </p>
              </div>

              <div class="space-y-2 pt-2 border-t border-line">
                <div class="flex justify-between items-center text-xs">
                  <span class="font-semibold text-ink">2. Çatı Yağmur Hasadı Katılımı:</span>
                  <span id="sim-lbl-rain" class="font-semibold text-ok text-sm">%${state.rainHarvestAdoptionPercent} Hane</span>
                </div>
                <input id="sim-sl-rain" type="range" aria-label="Çatı yağmur hasadı katılımı (yüzde)" min="5" max="50" step="5" value="${state.rainHarvestAdoptionPercent}"
                  style="${simSliderTrack(state.rainHarvestAdoptionPercent, 5, 50, 'var(--ok-solid)')}"
                  class="w-full" />
                <p class="text-[11px] text-ink-3 leading-tight">
                  Manisa'daki binalarda yağmur hasadı zorunluluğu ile şehir şebekesinden çekilen suyu ikame eder.
                </p>
              </div>

              <div class="space-y-2 pt-2 border-t border-line">
                <div class="flex justify-between items-center text-xs">
                  <span class="font-semibold text-ink">3. Akıllı Sayaç (AMI) &amp; Sensör Ağı:</span>
                  <span id="sim-lbl-smart" class="font-semibold text-info text-sm">%${state.smartMeterCoveragePercent} Kapsama</span>
                </div>
                <input id="sim-sl-smart" type="range" aria-label="Akıllı sayaç kapsaması (yüzde)" min="10" max="100" step="5" value="${state.smartMeterCoveragePercent}"
                  style="${simSliderTrack(state.smartMeterCoveragePercent, 10, 100, 'var(--info-solid)')}"
                  class="w-full" />
                <p class="text-[11px] text-ink-3 leading-tight">
                  Gizli yeraltı sızıntılarını 18 gün yerine 4 saatte tespit edip suyun boşa akmasını engeller.
                </p>
              </div>

              <div class="pt-3 border-t border-line text-center">
                <button type="button" id="sim-btn-reset" class="text-xs text-ink-3 hover:text-ink flex items-center justify-center gap-1.5 mx-auto cursor-pointer">
                  <i data-lucide="refresh-cw" class="w-3.5 h-3.5"></i>
                  <span>Varsayılan Gediz Parametrelerine Sıfırla</span>
                </button>
              </div>
            </div>

            <!-- Sağ: 4 Kritik Çıktı Kartı & Yönetici Brifingi -->
            <div id="sim-results-panel" class="lg:col-span-7 space-y-4">
              ${renderSimulatorResultsHtml(sim)}
            </div>
          </div>
        </div>
      `;
    }

    function initCharts(filtered) {
      if (!window.Chart || !filtered.length) return;
      const topList = getSortedForCharts(filtered).slice(0, 14);
      const shortNames = topList.map((n) => n.name.replace(' Mahallesi', '').replace(' & Spil Etekleri', ''));
      const nameCounts = {};
      shortNames.forEach((s) => { nameCounts[s] = (nameCounts[s] || 0) + 1; });

      const chartData = topList.map((n, idx) => {
        const s = shortNames[idx];
        return {
          raw: n,
          name: nameCounts[s] > 1 ? `${s} (${n.district})` : s,
          consumptionML: parseFloat((n.dailyConsumptionLitres / 1000000).toFixed(2)),
          perCapita: n.perCapitaDailyLitres,
          riskLevel: n.riskLevel,
        };
      });

      const selectFromChart = (_evt, elements) => {
        if (elements && elements.length > 0) {
          const picked = chartData[elements[0].index]?.raw;
          if (picked) {
            state.selectedNeighborhood = picked;
            draw();
          }
        }
      };

      const ctx1 = document.getElementById('ac-chart-consumption');
      if (ctx1) {
        consumptionBarChart = new Chart(ctx1, {
          type: 'bar',
          data: {
            labels: chartData.map((d) => d.name),
            datasets: [{
              label: 'Günlük Tüketim',
              data: chartData.map((d) => d.consumptionML),
              backgroundColor: chartData.map((d) => (d.riskLevel === 'high' ? '#f43f5e' : d.riskLevel === 'medium' ? '#f59e0b' : '#06b6d4')),
              hoverBackgroundColor: chartData.map((d) => (d.riskLevel === 'high' ? '#fb7185' : d.riskLevel === 'medium' ? '#fbbf24' : '#22d3ee')),
              borderRadius: 6,
            }],
          },
          options: getChartOptions({ unit: 'M L', legendDisplay: false, onClick: selectFromChart }),
        });
      }

      const ctxR = document.getElementById('ac-chart-risk');
      if (ctxR) {
        const highCnt = filtered.filter((n) => n.riskLevel === 'high').length;
        const medCnt = filtered.filter((n) => n.riskLevel === 'medium').length;
        const lowCnt = filtered.filter((n) => n.riskLevel === 'low').length;
        const dOpts = getChartOptions({ unit: 'mahalle', scales: false });
        dOpts.interaction = { mode: 'nearest', intersect: true };
        riskDoughnutChart = new Chart(ctxR, {
          type: 'doughnut',
          data: {
            labels: ['Yüksek Risk', 'Orta Risk', 'Düşük Risk'],
            datasets: [{
              data: [highCnt, medCnt, lowCnt],
              backgroundColor: ['#f43f5e', '#f59e0b', '#10b981'],
              hoverOffset: 6,
              borderWidth: 0,
            }],
          },
          options: {
            ...dOpts,
            cutout: '64%',
          },
        });
      }

      const ctx2 = document.getElementById('ac-chart-percapita');
      if (ctx2) {
        perCapitaBarChart = new Chart(ctx2, {
          type: 'bar',
          data: {
            labels: chartData.map((d) => d.name),
            datasets: [
              {
                type: 'line',
                label: '138 L Hedef',
                data: chartData.map(() => 138),
                borderColor: '#f43f5e',
                borderDash: [4, 4],
                borderWidth: 2,
                pointRadius: 0,
                pointHoverRadius: 4,
                pointHitRadius: 18,
                fill: false,
              },
              {
                type: 'bar',
                label: 'Kişi Başı Tüketim',
                data: chartData.map((d) => d.perCapita),
                backgroundColor: chartData.map((d) => (d.perCapita > 138 ? '#f43f5e' : '#10b981')),
                hoverBackgroundColor: chartData.map((d) => (d.perCapita > 138 ? '#fb7185' : '#34d399')),
                borderRadius: 6,
              },
            ],
          },
          options: getChartOptions({ unit: 'L/gün', legendDisplay: false, onClick: selectFromChart }),
        });
      }
    }

    function bindEvents() {
      document.getElementById('ac-more')?.addEventListener('click', () => {
        const next = visible(getFilteredNeighborhoods()).length;
        state.listLimit = next + LIST_STEP;
        draw();
        container.querySelectorAll('[data-ac-card], [data-ac-row]')[next]?.focus({ preventScroll: true });
      });
      container.querySelectorAll('[data-ac-card], [data-ac-row]').forEach((el) => {
        el.addEventListener('keydown', (ev) => {
          if (ev.key === 'Enter' && ev.target === el) el.click();
        });
      });
      document.getElementById('ac-hero-open-map')?.addEventListener('click', () => {
        if (state.selectedNeighborhood) {
          onFocusMap(state.selectedNeighborhood.coordinates);
        }
      });

      document.getElementById('ac-search-input')?.addEventListener('input', (e) => {
        state.searchQuery = e.target.value;
        state.listLimit = 0;
        draw(e.target.selectionStart);
      });

      document.getElementById('ac-district-select')?.addEventListener('change', (e) => {
        state.selectedDistrict = e.target.value;
        state.listLimit = 0;
        if (state.selectedDistrict !== 'all') {
          const firstMatch = neighborhoods.find((n) => normalizeKey(n.district) === normalizeKey(state.selectedDistrict));
          if (firstMatch) state.selectedNeighborhood = firstMatch;
        }
        draw();
      });

      container.querySelectorAll('[data-ac-risk]').forEach((btn) => {
        btn.addEventListener('click', () => {
          state.selectedRisk = btn.getAttribute('data-ac-risk');
          state.listLimit = 0;
          draw();
        });
      });

      container.querySelectorAll('[data-ac-view]').forEach((btn) => {
        btn.addEventListener('click', () => {
          state.viewMode = btn.getAttribute('data-ac-view');
          draw();
        });
      });

      container.querySelectorAll('[data-ac-chart-sort]').forEach((btn) => {
        btn.addEventListener('click', () => {
          state.chartSort = btn.getAttribute('data-ac-chart-sort');
          draw();
        });
      });

      container.querySelectorAll('[data-ac-card]').forEach((card) => {
        card.addEventListener('click', () => {
          const target = neighborhoods.find((n) => n.id === card.getAttribute('data-ac-card'));
          if (target) {
            state.selectedNeighborhood = target;
            draw();
          }
        });
      });

      container.querySelectorAll('[data-ac-row]').forEach((row) => {
        row.addEventListener('click', () => {
          const target = neighborhoods.find((n) => n.id === row.getAttribute('data-ac-row'));
          if (target) {
            state.selectedNeighborhood = target;
            draw();
          }
        });
      });

      container.querySelectorAll('[data-focus-lat]').forEach((btn) => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          onFocusMap([Number(btn.getAttribute('data-focus-lat')), Number(btn.getAttribute('data-focus-lng'))]);
        });
      });

      container.querySelectorAll('[data-sim-preset]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const p = SCENARIO_PRESETS[btn.getAttribute('data-sim-preset')];
          if (!p) return;
          state.pressureReductionBar = p.pressureReductionBar;
          state.rainHarvestAdoptionPercent = p.rainHarvestAdoptionPercent;
          state.smartMeterCoveragePercent = p.smartMeterCoveragePercent;
          draw();
        });
      });

      document.getElementById('sim-btn-reset')?.addEventListener('click', () => {
        const p = SCENARIO_PRESETS.drought;
        state.pressureReductionBar = p.pressureReductionBar;
        state.rainHarvestAdoptionPercent = p.rainHarvestAdoptionPercent;
        state.smartMeterCoveragePercent = p.smartMeterCoveragePercent;
        draw();
      });

      document.getElementById('sim-sl-pressure')?.addEventListener('input', (e) => {
        state.pressureReductionBar = parseFloat(e.target.value);
        updateSimulatorLive();
      });
      document.getElementById('sim-sl-rain')?.addEventListener('input', (e) => {
        state.rainHarvestAdoptionPercent = parseInt(e.target.value, 10);
        updateSimulatorLive();
      });
      document.getElementById('sim-sl-smart')?.addEventListener('input', (e) => {
        state.smartMeterCoveragePercent = parseInt(e.target.value, 10);
        updateSimulatorLive();
      });
    }

    draw();
  }

  window.SuyumAquaCity = { renderAquaCity };
})();
