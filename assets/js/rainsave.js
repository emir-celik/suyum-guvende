(() => {
  const { apiFetch, esc, formatNum, refreshIcons, getChartOptions } = window.SuyumApi;

  let rainChart = null;

  const ROOF_TYPES = [
    { id: 'metal', label: 'Metal / Sac', coefficient: 0.95, note: 'En yüksek yüzey akışı (%95)' },
    { id: 'tile', label: 'Kiremit / Beton', coefficient: 0.90, note: 'Standart konut çatısı (%90)' },
    { id: 'gravel', label: 'Çakıl / Teras', coefficient: 0.75, note: 'Orta düzey tutulum (%75)' },
    { id: 'green', label: 'Yeşil Çatı', coefficient: 0.50, note: 'Bitki örtüsü suyu tutar (%50)' },
  ];

  const PROPERTY_PRESETS = [
    { id: 'detached', label: 'Müstakil', roofArea: 100, tankCapacity: 2000, roofType: 'tile' },
    { id: 'villa', label: 'Villa', roofArea: 180, tankCapacity: 5000, roofType: 'tile' },
    { id: 'apartment', label: 'Apartman', roofArea: 360, tankCapacity: 10000, roofType: 'gravel' },
    { id: 'farm', label: 'Sera / Tarım', roofArea: 480, tankCapacity: 15000, roofType: 'metal' },
  ];

  const USAGE_SCENARIOS = [
    { id: 'garden', label: 'Bahçe Sulama', dailyLitresPerPerson: 25, description: 'Peyzaj ve bahçe sulama' },
    { id: 'toilet', label: 'Tuvalet Rezervuarı', dailyLitresPerPerson: 36, description: 'İçme dışı rezervuar besleme' },
    { id: 'cleaning', label: 'Temizlik & Çamaşır', dailyLitresPerPerson: 30, description: 'Ortak alan ve yıkama' },
    { id: 'mixed', label: 'Karma Kullanım', dailyLitresPerPerson: 55, description: 'Rezervuar + bahçe + temizlik' },
  ];

  function sliderTrackStyle(value, min, max) {
    const pct = Math.max(0, Math.min(100, ((value - min) / (max - min)) * 100));
    return `background: linear-gradient(to right, var(--accent-solid) 0%, var(--accent-solid) ${pct}%, var(--muted) ${pct}%, var(--muted) 100%)`;
  }

  function calculateRainHarvest({ roofAreaM2, rainfallMm, tankCapacityLitres, runoffCoefficient = 0.9, waterUnitPriceTLPerM3 = 35 }) {
    const harvestable = roofAreaM2 * rainfallMm * runoffCoefficient;
    const stored = Math.min(harvestable, tankCapacityLitres);
    const overflow = Math.max(0, harvestable - stored);
    const tankFillPercent = tankCapacityLitres === 0 ? 0 : Math.min(100, Math.round((stored / tankCapacityLitres) * 100));
    const savingsTL = Math.round(((stored / 1000) * waterUnitPriceTLPerM3) * 100) / 100;
    return {
      harvestableLitres: Math.round(harvestable),
      storedLitres: Math.round(stored),
      overflowLitres: Math.round(overflow),
      tankFillPercent,
      savingsTL,
      runoffCoefficient,
    };
  }

  function dayLabel(dateStr) {
    try {
      return new Date(`${dateStr}T12:00:00`).toLocaleDateString('tr-TR', { weekday: 'short', day: 'numeric' });
    } catch {
      return dateStr.slice(5);
    }
  }

  function renderRainSave(container, ctx) {
    const months = ctx.rainfallMonths || [];
    const currentMonthIdx = new Date().getMonth();
    const defaultMonthName = months[currentMonthIdx]?.month || months[0]?.month || 'Ocak';
    const meskenTariff = (ctx.tariffs || []).find((t) => t.AboneGrubu === 'mesken');
    const tariffPrice = meskenTariff && Number(meskenTariff.Kademe1Fiyat) > 0 ? Math.round(Number(meskenTariff.Kademe1Fiyat)) : 35;
    const state = {
      showCalculationNotes: false,
      roofArea: 120,
      roofTypeId: 'tile',
      selectedMonth: defaultMonthName,
      tankCapacity: 3000,
      unitPricePerM3: Math.min(80, Math.max(15, tariffPrice)),
      firstFlushFilter: false,
      householdSize: 4,
      usageScenario: 'toilet',

      // Async data
      forecast: [],
      forecastSource: '',
      forecastLoading: true,
      dbNeighborhoods: [],
      dbLoading: true,
      selectedDbNeighId: null,
      savedSimulations: [],
      savePending: false,
      saveSuccessMsg: '',
      saveErrorMsg: '',
    };

    function getMetrics() {
      const activeRoof = ROOF_TYPES.find((r) => r.id === state.roofTypeId) || ROOF_TYPES[1];
      const effectiveCoefficient = Number((activeRoof.coefficient * (state.firstFlushFilter ? 0.95 : 1)).toFixed(3));
      const customRainfall = months.find((m) => m.month === state.selectedMonth)?.rainfallMm ?? 0;
      const wettestMonth = months.reduce(
        (best, cur) => (cur.rainfallMm > best.rainfallMm ? cur : best),
        months[0] || { month: 'Aralık', rainfallMm: 0 },
      );

      const monthly = calculateRainHarvest({
        roofAreaM2: state.roofArea,
        rainfallMm: customRainfall,
        tankCapacityLitres: state.tankCapacity,
        runoffCoefficient: effectiveCoefficient,
        waterUnitPriceTLPerM3: state.unitPricePerM3,
      });

      const recommendedTank = Math.min(
        15000,
        Math.max(500, Math.ceil((state.roofArea * wettestMonth.rainfallMm * effectiveCoefficient * 0.6) / 500) * 500),
      );

      const scenario = USAGE_SCENARIOS.find((s) => s.id === state.usageScenario) || USAGE_SCENARIOS[1];
      const dailyNonPotableNeed = state.householdSize * scenario.dailyLitresPerPerson;
      const monthlyNonPotableNeed = dailyNonPotableNeed * 30;

      // Gerçekçi 12 aylık depo kısıtlı su dengesi (sonsuz depo hatası giderildi)
      let yearlyHarvestable = 0;
      let yearlyUsable = 0;
      let yearlyOverflow = 0;
      let carryOverTank = 0;
      months.forEach((mo) => {
        const inflow = state.roofArea * (mo.rainfallMm || 0) * effectiveCoefficient;
        yearlyHarvestable += inflow;
        // Ay içinde kullanılabilen + depoda saklanabilen net kapasite (aylık 2 dolum-boşalım döngüsü sınırı + depo hacmi)
        const available = carryOverTank + inflow;
        const maxCapture = Math.min(available, state.tankCapacity + Math.min(monthlyNonPotableNeed, state.tankCapacity * 1.5));
        const usedThisMonth = Math.min(maxCapture, monthlyNonPotableNeed);
        const endTank = Math.min(state.tankCapacity, Math.max(0, maxCapture - usedThisMonth));
        const overflowThisMonth = Math.max(0, available - usedThisMonth - endTank);
        yearlyUsable += usedThisMonth;
        yearlyOverflow += overflowThisMonth;
        carryOverTank = endTank;
      });
      // Depo sonunda kalan kullanılabilir hacim
      yearlyUsable = Math.min(yearlyHarvestable, yearlyUsable + carryOverTank);
      const yearly = {
        harvestableLitres: Math.round(yearlyUsable),
        rawRoofLitres: Math.round(yearlyHarvestable),
        storedLitres: Math.round(yearlyUsable),
        overflowLitres: Math.round(yearlyOverflow),
        savingsTL: Math.round(((yearlyUsable / 1000) * state.unitPricePerM3) * 100) / 100,
        runoffCoefficient: effectiveCoefficient,
      };

      const autonomyDays = dailyNonPotableNeed > 0 ? monthly.storedLitres / dailyNonPotableNeed : 0;
      const coveragePct = monthlyNonPotableNeed > 0 ? Math.min(100, Math.round((monthly.storedLitres / monthlyNonPotableNeed) * 100)) : 0;
      const estimatedSetupCostTL = Math.round(4500 + state.tankCapacity * 2.4);
      const paybackYears = yearly.savingsTL > 0 ? estimatedSetupCostTL / yearly.savingsTL : null;
      const co2SavedKg = (yearly.storedLitres / 1000) * 0.46; // Manisa 1.05 kWh/m³ × 0.442 kg/kWh ≈ 0.46 kg CO₂/m³

      return {
        activeRoof,
        effectiveCoefficient,
        customRainfall,
        wettestMonth,
        monthly,
        recommendedTank,
        yearly,
        scenario,
        dailyNonPotableNeed,
        autonomyDays,
        coveragePct,
        estimatedSetupCostTL,
        paybackYears,
        co2SavedKg,
      };
    }

    function renderForecastHtml(m) {
      if (state.forecastLoading) {
        return `<p role="status" class="text-xs text-ink-3">7 günlük tahmin yükleniyor…</p>`;
      }
      if (!state.forecast || state.forecast.length === 0) return '';

      const totalMm = Math.round(state.forecast.reduce((s, d) => s + (d.precipitationMm || 0), 0) * 10) / 10;
      const fRes = calculateRainHarvest({
        roofAreaM2: state.roofArea,
        rainfallMm: totalMm,
        tankCapacityLitres: state.tankCapacity,
        runoffCoefficient: m.effectiveCoefficient,
        waterUnitPriceTLPerM3: state.unitPricePerM3,
      });

      return `
        <section aria-labelledby="rs-forecast-title" class="rounded-xl border border-line bg-surface p-5 space-y-3">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex items-center gap-2">
              <i data-lucide="cloud-rain" class="h-4 w-4 text-accent"></i>
              <h3 id="rs-forecast-title" class="text-sm font-semibold text-ink">
                Önümüzdeki 7 gün: tahmini yağış
              </h3>
            </div>
            <span class="text-[11px] font-medium text-ink-3">
              Çatı verimi: %${Math.round(fRes.runoffCoefficient * 100)}
            </span>
          </div>

          <ol class="grid grid-cols-4 gap-2 sm:grid-cols-7" aria-label="Günlük yağış tahmini">
            ${state.forecast.map((d) => `
              <li class="rounded-lg border border-line bg-surface-2 p-2 text-center">
                <p class="text-[11px] text-ink-3">${esc(dayLabel(d.date))}</p>
                <p class="mt-0.5 text-sm font-semibold text-ink">${d.precipitationMm} mm</p>
                <p class="text-[11px] text-ink-3">
                  ${d.probabilityPercent === null || d.probabilityPercent === undefined ? '—' : `%${d.probabilityPercent} olasılık`}
                </p>
              </li>
            `).join('')}
          </ol>

          <p class="text-xs leading-relaxed text-ink-2">
            ${totalMm === 0
              ? 'Önümüzdeki 7 günde yağış beklenmiyor; bu çatıdan su toplanmaz.'
              : `Toplam <strong class="text-ink">${totalMm} mm</strong> beklenirse ${state.roofArea} m² çatıdan (%${Math.round(fRes.runoffCoefficient * 100)} verimle) yaklaşık <strong class="text-ink">${formatNum(fRes.harvestableLitres)} L</strong> akar; ${formatNum(state.tankCapacity)} L depoda yaklaşık <strong class="text-ink">${formatNum(fRes.storedLitres)} L</strong> saklanabilir (≈ ${fRes.savingsTL} TL).${fRes.overflowLitres > 0 ? ` Yaklaşık ${formatNum(fRes.overflowLitres)} L taşar.` : ''}`
            }
          </p>

          <p class="text-[11px] leading-relaxed text-ink-3">
            Hava tahmini belirsizdir; mm değeri ana model toplamını, % değeri gün içi yağış ihtimalini gösterir.
            ${state.forecastSource === 'open-meteo'
              ? '<span class="text-ok font-semibold">Canlı Open-Meteo.com verisi</span>'
              : '<span class="text-warn font-semibold">Çevrimdışı örnek tahmin verisi (Open-Meteo erişilemedi)</span>'
            }
          </p>
        </section>
      `;
    }

    function renderSaveSimulationHtml(m) {
      const offline = !state.dbLoading && state.dbNeighborhoods.length === 0;
      const neighId = state.selectedDbNeighId ?? state.dbNeighborhoods[0]?.MahalleId ?? null;
      const canSave = neighId !== null && state.roofArea > 0 && state.tankCapacity > 0 && !state.savePending;
      const nameOf = (id, fallbackName) => {
        const found = state.dbNeighborhoods.find((n) => Number(n.MahalleId) === Number(id));
        return found ? found.Ad : (fallbackName || `Mahalle #${id}`);
      };

      return `
        <section aria-labelledby="rs-save-title" class="card p-5 rounded-xl border border-line space-y-4">
          <h3 id="rs-save-title" class="text-sm font-bold text-ink flex items-center gap-2">
            <i data-lucide="database" class="w-4 h-4 text-accent"></i>
            <span>Simülasyonu kaydet</span>
          </h3>

          ${offline ? `
            <p class="text-xs text-ink-3">Sunucuya ulaşılamıyor; kayıt yapılamaz. Hesap yine de ekranda çalışır.</p>
          ` : `
            <form id="rs-save-form" class="flex flex-col sm:flex-row sm:items-end gap-3">
              <div class="flex-1">
                <label for="rs-save-neigh" class="block text-xs font-semibold text-ink-2 mb-1">
                  Mahalle
                </label>
                <select id="rs-save-neigh" ${state.dbLoading ? 'disabled' : ''}
                  class="w-full rounded-lg border border-line bg-surface px-3 py-2 text-xs text-ink">
                  ${state.dbNeighborhoods.map((n) => `
                    <option value="${n.MahalleId}" ${Number(n.MahalleId) === Number(neighId) ? 'selected' : ''}>
                      ${esc(n.IlceAd)} — ${esc(n.Ad)}
                    </option>
                  `).join('')}
                </select>
              </div>
              <button type="submit" ${canSave ? '' : 'disabled'}
                class="rounded-lg bg-accent-solid hover:bg-accent-solid-hover px-4 py-2 text-xs font-bold text-white transition-colors cursor-pointer disabled:opacity-50">
                ${state.savePending ? 'Kaydediliyor…' : 'Hasat Sonucunu Mahalleme Kaydet'}
              </button>
            </form>
          `}

          <div aria-live="polite" class="text-xs">
            ${state.saveSuccessMsg ? `<p class="text-ok">${esc(state.saveSuccessMsg)}</p>` : ''}
            ${state.saveErrorMsg ? `<p role="alert" class="text-bad">${esc(state.saveErrorMsg)}</p>` : ''}
          </div>

          ${state.savedSimulations.length > 0 ? `
            <div>
              <h4 class="text-xs font-semibold text-ink-2 mb-2">Son kayıtlar</h4>
              <ul class="space-y-1.5 text-[11px] text-ink-2">
                ${state.savedSimulations.slice(0, 5).map((r) => `
                  <li class="flex flex-wrap justify-between gap-2 rounded-lg border border-line bg-surface-2 px-3 py-2">
                    <span>${esc(nameOf(r.MahalleId, r.MahalleAd))} · ${r.CatiAlaniM2} m² · ${formatNum(r.DepoLitre)} L depo · ${r.AylikYagisMm} mm</span>
                    <span class="font-semibold text-ink">
                      ${formatNum(r.HasatLitre)} L hasat · ${formatNum(r.TasanLitre)} L taşan
                    </span>
                  </li>
                `).join('')}
              </ul>
            </div>
          ` : ''}
        </section>
      `;
    }

    function renderRightColumnInnerHtml(m) {
      const { monthly, yearly, scenario, dailyNonPotableNeed, autonomyDays, coveragePct, estimatedSetupCostTL, paybackYears, co2SavedKg } = m;

      return `
        <!-- Su Deposu Doluluk Paneli (3D Görünümlü Sıvı Deposu) -->
        <div class="card p-6 rounded-xl border border-line relative overflow-hidden flex flex-col sm:flex-row items-center gap-6">
          <div class="relative w-36 h-48 bg-surface-2 rounded-xl border-2 border-accent-line p-1.5 shadow-inner flex flex-col justify-end overflow-hidden shrink-0">
            <div aria-hidden="true" class="pointer-events-none absolute inset-x-2 top-1/4 border-t border-dashed border-line"></div>
            <div aria-hidden="true" class="pointer-events-none absolute inset-x-2 top-1/2 border-t border-dashed border-line"></div>
            <div aria-hidden="true" class="pointer-events-none absolute inset-x-2 top-3/4 border-t border-dashed border-line"></div>
            <div class="w-full rounded-lg transition-all duration-700 relative bg-accent-solid border-t-2 border-accent-line"
              style="height: ${Math.max(8, monthly.tankFillPercent)}%"></div>
            <div class="absolute inset-0 flex items-center justify-center pointer-events-none">
              <span class="text-xl font-bold px-3 py-1 rounded-full bg-surface text-ink border border-line shadow-sm">
                %${monthly.tankFillPercent}
              </span>
            </div>
          </div>

          <div class="space-y-3 flex-1 text-center sm:text-left">
            <div class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-accent-soft text-accent text-xs font-bold border border-accent-line">
              <i data-lucide="database" class="w-3.5 h-3.5"></i>
              <span>Depolama Verimliliği</span>
            </div>

            <div class="text-3xl font-semibold text-ink">
              ${formatNum(monthly.storedLitres)} <span class="text-lg font-normal text-ink-3">Litre</span>
            </div>

            <p class="text-xs text-ink-2 leading-relaxed">
              ${state.roofArea} m² çatı alanı ile ${esc(state.selectedMonth)} ayında çatıdan <strong>${formatNum(monthly.harvestableLitres)} L</strong> su akar.
              ${state.tankCapacity < monthly.harvestableLitres ? `
                <span class="text-warn block mt-1">
                  Depo kapasitesi aşılıyor: yaklaşık ${formatNum(monthly.harvestableLitres - state.tankCapacity)} L taşar. Daha büyük bir depo bu kaybı azaltır.
                </span>
              ` : ''}
            </p>
          </div>
        </div>

        <!-- 3 Tasarruf & Ekoloji Kartı -->
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div class="card p-5 rounded-xl border-l-4 border-l-ok-solid">
            <span class="text-[11px] font-bold text-ink-3 uppercase tracking-wider block">Aylık Fatura İndirimi</span>
            <div class="text-2xl font-semibold text-ok mt-1">${monthly.savingsTL.toFixed(0)} TL</div>
            <p class="text-[11px] text-ink-3 mt-1">${esc(state.selectedMonth)} ayı için</p>
          </div>

          <div class="card p-5 rounded-xl border-l-4 border-l-accent-solid">
            <span class="text-[11px] font-bold text-ink-3 uppercase tracking-wider block">Yıllık Su Tasarrufu</span>
            <div class="text-2xl font-semibold text-accent mt-1">${(yearly.harvestableLitres / 1000).toFixed(1)} m³</div>
            <p class="text-[11px] text-ink-3 mt-1">${formatNum(yearly.harvestableLitres)} Litre / Yıl</p>
          </div>

          <div class="card p-5 rounded-xl border-l-4 border-l-warn-solid">
            <span class="text-[11px] font-bold text-ink-3 uppercase tracking-wider block">Yıllık Bütçe Tasarrufu</span>
            <div class="text-2xl font-semibold text-warn mt-1">${yearly.savingsTL.toFixed(0)} TL</div>
            <p class="text-[11px] text-ink-3 mt-1">MASKİ tarifesiyle</p>
          </div>
        </div>

        <!-- Önümüzdeki 7 gün: tahmini yağış -->
        <div id="rs-forecast-wrap">
          ${renderForecastHtml(m)}
        </div>

        <!-- Kullanım Senaryosu & Depo Yeterliliği -->
        <div class="space-y-4">
          <div class="card p-5 rounded-xl border border-line space-y-4">
            <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-line pb-3">
              <h4 class="text-sm font-bold text-ink flex items-center gap-2">
                <i data-lucide="users" class="w-4 h-4 text-accent"></i>
                <span>Kullanım Senaryosu &amp; Depo Yeterliliği</span>
              </h4>
              <span class="text-xs text-ink-3">
                Günlük hedef ihtiyaç: <strong id="rs-daily-need" class="text-ink">${dailyNonPotableNeed} L/gün</strong>
              </span>
            </div>

            <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div class="space-y-2">
                <div class="flex justify-between text-xs">
                  <span class="text-ink-2 font-semibold">Hane Kişi Sayısı:</span>
                  <span id="rs-lbl-persons" class="font-semibold text-accent">${state.householdSize} kişi</span>
                </div>
                <input id="rs-sl-persons" type="range" aria-label="Hane kişi sayısı" min="1" max="8" step="1" value="${state.householdSize}"
                  style="${sliderTrackStyle(state.householdSize, 1, 8)}"
                  class="w-full h-2.5 rounded-lg appearance-none cursor-pointer accent-cyan-400" />
              </div>

              <div class="space-y-1.5">
                <span class="text-xs text-ink-2 font-semibold block">Kullanım Alanı:</span>
                <div class="grid grid-cols-2 gap-1.5">
                  ${USAGE_SCENARIOS.map((item) => `
                    <button type="button" data-rs-usage="${item.id}" aria-pressed="${state.usageScenario === item.id}"
                      class="px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer text-left ${
                        state.usageScenario === item.id
                          ? 'bg-accent-solid text-white border-accent-solid'
                          : 'bg-surface text-ink-2 border-line hover:text-ink'
                      }">
                      ${esc(item.label)}
                    </button>
                  `).join('')}
                </div>
              </div>
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
              <div class="rounded-lg bg-surface border border-line p-3.5">
                <div class="flex items-center gap-1.5 text-[11px] font-semibold text-ink-3 uppercase">
                  <i data-lucide="droplets" class="w-3.5 h-3.5 text-accent"></i>
                  <span>Depo Otonomisi</span>
                </div>
                <div class="text-xl font-semibold text-ink mt-1">${autonomyDays.toFixed(1)} gün</div>
                <p class="text-[11px] text-ink-3 mt-0.5">${esc(state.selectedMonth)} ayı birikimiyle (${esc(scenario.label.toLowerCase())})</p>
              </div>

              <div class="rounded-lg bg-surface border border-line p-3.5">
                <div class="flex items-center gap-1.5 text-[11px] font-semibold text-ink-3 uppercase">
                  <i data-lucide="trending-up" class="w-3.5 h-3.5 text-ok"></i>
                  <span>İhtiyaç Karşılama &amp; Amortisman</span>
                </div>
                <div class="text-xl font-semibold text-ok mt-1">%${coveragePct}</div>
                <p class="text-[11px] text-ink-3 mt-0.5">
                  Tahmini sistem: ${formatNum(estimatedSetupCostTL)} TL ${paybackYears ? `(~${paybackYears.toFixed(1)} yıl)` : ''}
                </p>
              </div>

              <div class="rounded-lg bg-surface border border-line p-3.5">
                <div class="flex items-center gap-1.5 text-[11px] font-semibold text-ink-3 uppercase">
                  <i data-lucide="leaf" class="w-3.5 h-3.5 text-ok"></i>
                  <span>Yıllık Karbon Azalımı</span>
                </div>
                <div class="text-xl font-semibold text-ink mt-1">${co2SavedKg.toFixed(1)} kg CO₂</div>
                <p class="text-[11px] text-ink-3 mt-0.5">Şebeke arıtma/pompa enerjisi tasarrufu</p>
              </div>
            </div>
          </div>

          <!-- 12 Aylık Depolanan vs. Taşan Su Dağılımı -->
          <div class="card p-5 rounded-xl border border-line space-y-3">
            <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <h4 class="text-sm font-bold text-ink flex items-center gap-2">
                <i data-lucide="bar-chart-3" class="w-4 h-4 text-accent"></i>
                <span>12 Aylık Depolanan vs. Taşan Su Dağılımı</span>
              </h4>
              <span class="text-[11px] text-ink-3">Çubuklara tıklayarak ayı değiştirebilirsiniz</span>
            </div>
            <div class="h-56 w-full"><canvas id="rs-rain-chart"></canvas></div>
          </div>
        </div>
      `;
    }

    function updateOutputsLive() {
      const m = getMetrics();
      const effEl = document.getElementById('rs-eff-label');
      if (effEl) effEl.textContent = `Verim: %${Math.round(m.effectiveCoefficient * 100)}`;

      const roofBadge = document.getElementById('rs-lbl-roof');
      if (roofBadge) roofBadge.textContent = `${state.roofArea} m²`;
      const slRoof = document.getElementById('rs-sl-roof');
      if (slRoof) slRoof.style.cssText = sliderTrackStyle(state.roofArea, 40, 500);

      // Çatı hızlı seçim butonlarını anlık senkronize et
      container.querySelectorAll('[data-rs-roof-btn]').forEach((btn) => {
        const val = parseInt(btn.getAttribute('data-rs-roof-btn'), 10);
        const isAct = state.roofArea === val;
        btn.className = `flex-1 py-1.5 rounded-lg text-[11px] border transition-colors cursor-pointer ${
          isAct ? 'bg-accent-soft border-accent-line text-accent font-semibold' : 'bg-surface border-line text-ink-3 font-medium hover:text-ink'
        }`;
      });

      const tankBadge = document.getElementById('rs-lbl-tank');
      if (tankBadge) tankBadge.textContent = `${formatNum(state.tankCapacity)} Litre`;
      const slTank = document.getElementById('rs-sl-tank');
      if (slTank) slTank.style.cssText = sliderTrackStyle(state.tankCapacity, 500, 15000);

      // Depo hızlı seçim butonlarını anlık senkronize et
      container.querySelectorAll('[data-rs-tank-btn]').forEach((btn) => {
        const val = parseInt(btn.getAttribute('data-rs-tank-btn'), 10);
        const isAct = state.tankCapacity === val;
        btn.className = `flex-1 py-1.5 rounded-lg text-[11px] border transition-colors cursor-pointer ${
          isAct ? 'bg-accent-soft border-accent-line text-accent font-semibold' : 'bg-surface border-line text-ink-3 font-medium hover:text-ink'
        }`;
      });

      // Hızlı yapı şablonlarını anlık senkronize et
      container.querySelectorAll('[data-rs-preset]').forEach((btn) => {
        const p = PROPERTY_PRESETS.find((x) => x.id === btn.getAttribute('data-rs-preset'));
        const isAct = Boolean(p && state.roofArea === p.roofArea && state.tankCapacity === p.tankCapacity && state.roofTypeId === p.roofType);
        btn.className = `py-1.5 px-2 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
          isAct ? 'bg-accent-solid text-white border-accent-solid' : 'bg-surface border-line text-ink-2 hover:text-ink'
        }`;
      });

      const priceBadge = document.getElementById('rs-lbl-price');
      if (priceBadge) priceBadge.textContent = `${state.unitPricePerM3} TL/m³`;
      const slPrice = document.getElementById('rs-sl-price');
      if (slPrice) slPrice.style.cssText = sliderTrackStyle(state.unitPricePerM3, 20, 75);

      const recBanner = document.getElementById('rs-rec-banner');
      if (recBanner) {
        if (state.tankCapacity !== m.recommendedTank) {
          recBanner.classList.remove('hidden');
          const recVal = document.getElementById('rs-rec-val');
          if (recVal) recVal.textContent = `${formatNum(m.recommendedTank)} L`;
        } else {
          recBanner.classList.add('hidden');
        }
      }

      // Sağ sütundaki dinamik bölümleri güncelle (ancak Chart'ı her slider adımında yeniden yaratma, sadece data update)
      const rightTop = document.getElementById('rs-right-dynamic');
      if (rightTop) {
        const { monthly, yearly, scenario, dailyNonPotableNeed, autonomyDays, coveragePct, estimatedSetupCostTL, paybackYears, co2SavedKg } = m;
        // Sadece sayısal/metin alanlarını ve tankı güncelle
        const tankFillEl = document.getElementById('rs-tank-fill');
        const tankPctEl = document.getElementById('rs-tank-pct');
        const storedEl = document.getElementById('rs-stored-litres');
        const tankDescEl = document.getElementById('rs-tank-desc');
        if (tankFillEl) tankFillEl.style.height = `${Math.max(8, monthly.tankFillPercent)}%`;
        if (tankPctEl) tankPctEl.textContent = `%${monthly.tankFillPercent}`;
        if (storedEl) storedEl.innerHTML = `${formatNum(monthly.storedLitres)} <span class="text-lg font-normal text-ink-3">Litre</span>`;
        if (tankDescEl) {
          tankDescEl.innerHTML = `
            ${state.roofArea} m² çatı alanı ile ${esc(state.selectedMonth)} ayında çatıdan <strong>${formatNum(monthly.harvestableLitres)} L</strong> su akar.
            ${state.tankCapacity < monthly.harvestableLitres ? `
              <span class="text-warn block mt-1">
                Depo kapasitesi aşılıyor: yaklaşık ${formatNum(monthly.harvestableLitres - state.tankCapacity)} L taşar. Daha büyük bir depo bu kaybı azaltır.
              </span>
            ` : ''}
          `;
        }

        const kpiMonth = document.getElementById('rs-kpi-month');
        const kpiYearM3 = document.getElementById('rs-kpi-year-m3');
        const kpiYearL = document.getElementById('rs-kpi-year-l');
        const kpiYearTL = document.getElementById('rs-kpi-year-tl');
        if (kpiMonth) kpiMonth.textContent = `${monthly.savingsTL.toFixed(0)} TL`;
        if (kpiYearM3) kpiYearM3.textContent = `${(yearly.harvestableLitres / 1000).toFixed(1)} m³`;
        if (kpiYearL) kpiYearL.textContent = `${formatNum(yearly.harvestableLitres)} Litre / Yıl`;
        if (kpiYearTL) kpiYearTL.textContent = `${yearly.savingsTL.toFixed(0)} TL`;

        const fcWrap = document.getElementById('rs-forecast-wrap');
        if (fcWrap) {
          fcWrap.innerHTML = renderForecastHtml(m);
          refreshIcons(fcWrap);
        }

        const dailyNeedEl = document.getElementById('rs-daily-need');
        const lblPersons = document.getElementById('rs-lbl-persons');
        const slPersons = document.getElementById('rs-sl-persons');
        if (dailyNeedEl) dailyNeedEl.textContent = `${dailyNonPotableNeed} L/gün`;
        if (lblPersons) lblPersons.textContent = `${state.householdSize} kişi`;
        if (slPersons) slPersons.style.cssText = sliderTrackStyle(state.householdSize, 1, 8);

        const autoEl = document.getElementById('rs-auto-days');
        const autoSubEl = document.getElementById('rs-auto-sub');
        const covEl = document.getElementById('rs-cov-pct');
        const covSubEl = document.getElementById('rs-cov-sub');
        const co2El = document.getElementById('rs-co2-kg');
        if (autoEl) autoEl.textContent = `${autonomyDays.toFixed(1)} gün`;
        if (autoSubEl) autoSubEl.textContent = `${state.selectedMonth} ayı birikimiyle (${scenario.label.toLowerCase()})`;
        if (covEl) covEl.textContent = `%${coveragePct}`;
        if (covSubEl) covSubEl.textContent = `Tahmini sistem: ${formatNum(estimatedSetupCostTL)} TL ${paybackYears ? `(~${paybackYears.toFixed(1)} yıl)` : ''}`;
        if (co2El) co2El.textContent = `${co2SavedKg.toFixed(1)} kg CO₂`;
      }

      if (rainChart) {
        const chartData = months.map((pt) => calculateRainHarvest({
          roofAreaM2: state.roofArea,
          rainfallMm: pt.rainfallMm,
          tankCapacityLitres: state.tankCapacity,
          runoffCoefficient: m.effectiveCoefficient,
          waterUnitPriceTLPerM3: state.unitPricePerM3,
        }));
        rainChart.data.datasets[0].data = chartData.map((r) => r.storedLitres);
        rainChart.data.datasets[1].data = chartData.map((r) => r.overflowLitres);
        rainChart.update('none');
      }
    }

    function initRainChart(m) {
      const ctxR = document.getElementById('rs-rain-chart');
      if (!ctxR || !window.Chart || !months.length) return;
      if (rainChart) { rainChart.destroy(); rainChart = null; }

      const chartData = months.map((pt) => {
        const res = calculateRainHarvest({
          roofAreaM2: state.roofArea,
          rainfallMm: pt.rainfallMm,
          tankCapacityLitres: state.tankCapacity,
          runoffCoefficient: m.effectiveCoefficient,
          waterUnitPriceTLPerM3: state.unitPricePerM3,
        });
        return { month: pt.month.slice(0, 3), fullMonth: pt.month, depolanan: res.storedLitres, tasan: res.overflowLitres };
      });

      rainChart = new Chart(ctxR, {
        type: 'bar',
        data: {
          labels: chartData.map((d) => d.month),
          datasets: [
            { label: 'Depolanan', data: chartData.map((d) => d.depolanan), backgroundColor: '#2a6496', hoverBackgroundColor: '#225480', borderRadius: 4, stack: 'a' },
            { label: 'Taşan', data: chartData.map((d) => d.tasan), backgroundColor: '#c26a19', hoverBackgroundColor: '#9a5111', borderRadius: 4, stack: 'a' },
          ],
        },
        options: getChartOptions({
          unit: 'L',
          stacked: true,
          onClick: (_evt, elements) => {
            if (elements && elements.length > 0) {
              const idx = elements[0].index;
              const target = months[idx];
              if (target) {
                state.selectedMonth = target.month;
                draw();
              }
            }
          },
        }),
      });
    }

    function draw() {
      const m = getMetrics();
      const { activeRoof, effectiveCoefficient, customRainfall, wettestMonth, monthly, recommendedTank, yearly, scenario, dailyNonPotableNeed, autonomyDays, coveragePct, estimatedSetupCostTL, paybackYears, co2SavedKg } = m;

      container.innerHTML = `
        <div class="space-y-6 animate-fade-in">
          <!-- ModuleHeader -->
          <div class="flex flex-wrap items-start justify-between gap-4 rounded-2xl border border-line bg-surface p-5">
            <div class="flex items-start gap-3.5">
              <div class="flex h-11 w-11 items-center justify-center rounded-xl border border-accent-line bg-accent-soft text-accent shrink-0">
                <i data-lucide="cloud-rain" class="w-5 h-5"></i>
              </div>
              <div>
                <div class="flex flex-wrap items-center gap-2">
                  <h2 class="text-lg font-semibold text-ink tracking-tight">RainSave — Yağmur Suyu Hasadı Hesaplayıcı</h2>
                  <span class="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-surface-2 border border-line text-ink-3">Senaryo hesabı</span>
                  <span class="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-surface-2 border border-line text-ink-3">Basitleştirilmiş tarife</span>
                </div>
                <p class="text-xs text-ink-3 mt-1">Çatı alanı, aylık yağış ve depo hacmine göre toplanabilecek yağmur suyunu ve tahmini tasarrufu hesaplayın.</p>
              </div>
            </div>
            <div>
              <button type="button" id="rs-toggle-notes" aria-expanded="${state.showCalculationNotes}"
                class="px-3 py-1.5 rounded-lg border border-line bg-surface text-xs font-medium text-accent hover:border-accent-line transition-colors cursor-pointer">
                Hesaplama varsayımları
              </button>
            </div>
          </div>

          ${state.showCalculationNotes ? `
            <aside class="rounded-xl border border-accent-line bg-surface p-4 text-xs leading-relaxed text-ink-2">
              <strong class="text-ink">Model yöntemi:</strong> Hasat edilebilir yağış = çatı alanı (m²) × yağış (mm) × akış katsayısı (1 mm yağış ≈ 1 L/m²). Aylık depolanan miktar depo kapasitesiyle sınırlanır. Aylık, yıllık ve 7 günlük tahmin hesabında seçili ${effectiveCoefficient.toLocaleString('tr-TR')} akış katsayısı (%${Math.round(effectiveCoefficient * 100)} verim) kullanılır. Tasarruf hesabı seçili ${state.unitPricePerM3} TL/m³ birim fiyatına dayanır; gerçek tarife ve mevsimsel kullanım farklılıkları sonucu değiştirir. Değerler tahmindir.
            </aside>
          ` : ''}

          <!-- 2. Ana Gövde: Dengeli İki Sütun (Sol 5 Kolon | Sağ 7 Kolon) -->
          <div class="grid grid-cols-1 lg:grid-cols-12 lg:items-start gap-6">
            <!-- Sol Kolon -->
            <div class="lg:col-span-5 space-y-5">
              <div class="card p-6 rounded-xl border border-line space-y-5">
                <div class="flex items-center justify-between border-b border-line pb-3">
                  <h3 class="text-sm font-bold text-ink flex items-center gap-2">
                    <i data-lucide="home" class="w-4 h-4 text-accent"></i>
                    <span>Mülk &amp; Yağış Parametreleri</span>
                  </h3>
                  <span id="rs-eff-label" class="text-[11px] font-medium text-ink-3">Verim: %${Math.round(effectiveCoefficient * 100)}</span>
                </div>

                <!-- Hızlı Yapı Şablonları -->
                <div class="space-y-1.5">
                  <span class="text-[11px] font-semibold uppercase tracking-wider text-ink-3 block">Hızlı Yapı Şablonları</span>
                  <div class="grid grid-cols-4 gap-1.5">
                    ${PROPERTY_PRESETS.map((preset) => {
                      const active = state.roofArea === preset.roofArea && state.tankCapacity === preset.tankCapacity && state.roofTypeId === preset.roofType;
                      return `
                        <button type="button" data-rs-preset="${preset.id}"
                          class="py-1.5 px-2 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
                            active ? 'bg-accent-solid text-white border-accent-solid' : 'bg-surface border-line text-ink-2 hover:text-ink'
                          }">
                          ${esc(preset.label)}
                        </button>
                      `;
                    }).join('')}
                  </div>
                </div>

                <!-- Çatı / Toplama Alanı -->
                <div class="space-y-2 pt-2 border-t border-line">
                  <div class="flex justify-between items-center text-xs">
                    <span class="text-ink-2 font-semibold">Çatı / Toplama Alanı:</span>
                    <span id="rs-lbl-roof" class="font-bold text-accent text-sm px-2 py-0.5 rounded-md bg-accent-soft border border-accent-line">${state.roofArea} m²</span>
                  </div>
                  <input id="rs-sl-roof" type="range" aria-label="Çatı alanı (m²)" min="40" max="500" step="10" value="${state.roofArea}"
                    style="${sliderTrackStyle(state.roofArea, 40, 500)}"
                    class="w-full h-2.5 rounded-lg appearance-none cursor-pointer accent-cyan-400" />
                  <div class="flex items-center justify-between gap-1.5">
                    ${[80, 120, 200, 350].map((val) => `
                      <button type="button" data-rs-roof-btn="${val}"
                        class="flex-1 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer ${
                          state.roofArea === val ? 'bg-accent-soft border-accent-line text-accent font-semibold' : 'bg-surface border-line text-ink-3 hover:text-ink'
                        }">
                        ${val} m²
                      </button>
                    `).join('')}
                  </div>
                </div>

                <!-- Çatı Yüzeyi Türü -->
                <div class="space-y-2 pt-2 border-t border-line">
                  <div class="flex justify-between text-xs">
                    <span class="text-ink-2 font-semibold">Çatı Yüzeyi Türü:</span>
                    <span class="font-semibold text-accent">Katsayı ${activeRoof.coefficient.toFixed(2)}</span>
                  </div>
                  <div class="grid grid-cols-2 gap-1.5">
                    ${ROOF_TYPES.map((rt) => `
                      <button type="button" data-rs-rooftype="${rt.id}" aria-pressed="${state.roofTypeId === rt.id}"
                        class="p-2 rounded-lg text-left border transition-colors cursor-pointer ${
                          state.roofTypeId === rt.id ? 'bg-accent-soft border-accent-line text-ink' : 'bg-surface border-line text-ink-2 hover:text-ink'
                        }">
                        <span class="block text-xs font-semibold">${esc(rt.label)}</span>
                        <span class="block text-[10px] text-ink-3">${esc(rt.note)}</span>
                      </button>
                    `).join('')}
                  </div>
                </div>

                <!-- Sarnıç / Depo Hacmi -->
                <div class="space-y-2 pt-2 border-t border-line">
                  <div class="flex justify-between items-center text-xs">
                    <span class="text-ink-2 font-semibold">Sarnıç / Depo Hacmi:</span>
                    <span id="rs-lbl-tank" class="font-bold text-accent text-sm px-2 py-0.5 rounded-md bg-accent-soft border border-accent-line">${formatNum(state.tankCapacity)} Litre</span>
                  </div>
                  <input id="rs-sl-tank" type="range" aria-label="Depo hacmi (litre)" min="500" max="15000" step="500" value="${state.tankCapacity}"
                    style="${sliderTrackStyle(state.tankCapacity, 500, 15000)}"
                    class="w-full h-2.5 rounded-lg appearance-none cursor-pointer accent-cyan-400" />
                  <div class="flex items-center justify-between gap-1.5">
                    ${[1000, 3000, 5000, 10000].map((val) => `
                      <button type="button" data-rs-tank-btn="${val}"
                        class="flex-1 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer ${
                          state.tankCapacity === val ? 'bg-accent-soft border-accent-line text-accent font-semibold' : 'bg-surface border-line text-ink-3 hover:text-ink'
                        }">
                        ${(val / 1000).toFixed(0)} ton
                      </button>
                    `).join('')}
                  </div>
                  <div id="rs-rec-banner" class="${state.tankCapacity !== recommendedTank ? '' : 'hidden'} flex items-center justify-between rounded-lg bg-surface border border-line px-2.5 py-1.5 text-[11px]">
                    <span class="text-ink-3 flex items-center gap-1">
                      <i data-lucide="sparkles" class="w-3 h-3 text-accent"></i>
                      Önerilen boyut: <strong id="rs-rec-val" class="text-ink">${formatNum(recommendedTank)} L</strong>
                    </span>
                    <button type="button" id="rs-apply-rec" class="text-accent font-semibold hover:underline cursor-pointer">Uygula</button>
                  </div>
                </div>

                <!-- Tarife & İlk Yağış Filtresi -->
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-line">
                  <div class="space-y-1.5">
                    <div class="flex justify-between text-xs">
                      <span class="text-ink-2 font-semibold">Birim Tarife:</span>
                      <span id="rs-lbl-price" class="font-semibold text-accent">${state.unitPricePerM3} TL/m³</span>
                    </div>
                    <input id="rs-sl-price" type="range" aria-label="Su birim fiyatı (TL/m³)" min="20" max="75" step="5" value="${state.unitPricePerM3}"
                      style="${sliderTrackStyle(state.unitPricePerM3, 20, 75)}"
                      class="w-full h-2 rounded-lg appearance-none cursor-pointer accent-cyan-400" />
                  </div>

                  <button type="button" id="rs-btn-firstflush" aria-pressed="${state.firstFlushFilter}"
                    class="p-2.5 rounded-lg border text-left transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                      state.firstFlushFilter ? 'bg-ok-soft border-ok-line text-ink' : 'bg-surface border-line text-ink-2 hover:text-ink'
                    }">
                    <div>
                      <span class="block text-xs font-semibold">İlk Yağış Ayırıcı</span>
                      <span class="block text-[10px] text-ink-3">Tozu ayırır (-%5 hacim)</span>
                    </div>
                    <i data-lucide="filter" class="w-4 h-4 shrink-0 ${state.firstFlushFilter ? 'text-ok' : 'text-ink-3'}"></i>
                  </button>
                </div>

                <!-- Manisa Aylık Yağış Seçimi -->
                <div class="space-y-2 pt-2 border-t border-line">
                  <div class="flex items-center justify-between">
                    <span class="text-xs text-ink-2 font-semibold">Manisa Meteorolojik Yağış Ayı:</span>
                    <button type="button" id="rs-btn-wettest" class="text-[11px] text-accent hover:underline font-medium cursor-pointer">
                      En yağışlı: ${esc(wettestMonth.month)}
                    </button>
                  </div>
                  <div class="grid grid-cols-4 sm:grid-cols-6 gap-1.5">
                    ${months.map((pt) => {
                      const active = state.selectedMonth === pt.month;
                      return `
                        <button type="button" data-rs-month="${esc(pt.month)}" aria-label="${esc(pt.month.slice(0, 3))}" aria-pressed="${active}"
                          class="py-1.5 px-1.5 rounded-lg text-[11px] transition-all cursor-pointer flex flex-col items-center ${
                            active ? 'bg-accent-solid text-white shadow-sm font-semibold' : 'bg-surface text-ink-3 hover:text-ink border border-line'
                          }">
                          <span class="font-bold">${esc(pt.month.slice(0, 3))}</span>
                          <span class="text-[10px] ${active ? 'text-white/90' : 'text-ink-3'}">${pt.rainfallMm}mm</span>
                        </button>
                      `;
                    }).join('')}
                  </div>
                  <p class="text-[11px] text-ink-3 mt-2">
                    Seçilen Ay: <strong class="text-ink">${esc(state.selectedMonth)}</strong> (${customRainfall} mm yağış)
                  </p>
                  <p class="mt-1 text-[11px] leading-relaxed text-ink-3">
                    Manisa uzun dönem aylık yağış ortalamaları kullanılır. 7 günlük tahmin canlı hava servisinden alınır.
                  </p>
                </div>
              </div>

              <!-- SaveSimulation -->
              <div id="rs-save-wrap">
                ${renderSaveSimulationHtml(m)}
              </div>

              <!-- Mevzuat Notu -->
              <div role="note" class="p-4 rounded-xl bg-surface border border-line flex items-start gap-3 text-xs text-ink-2 leading-relaxed">
                <i data-lucide="check-circle-2" class="w-4 h-4 mt-0.5 text-ink-3 shrink-0"></i>
                <span>
                  Yağmur suyu toplama zorunlulukları parsel büyüklüğüne ve imar planına göre değişebilir. Güncel gereklilikler için ilgili belediyenin imar müdürlüğüne ve yürürlükteki yönetmeliklere başvurun. Bu araç yalnızca tahmini bir hesaptır.
                </span>
              </div>
            </div>

            <!-- Sağ Kolon -->
            <div id="rs-right-dynamic" class="lg:col-span-7 space-y-4">
              <!-- Su Deposu Doluluk Paneli -->
              <div class="card p-6 rounded-xl border border-line relative overflow-hidden flex flex-col sm:flex-row items-center gap-6">
                <div class="relative w-36 h-48 bg-surface-2 rounded-xl border-2 border-accent-line p-1.5 shadow-inner flex flex-col justify-end overflow-hidden shrink-0">
                  <div aria-hidden="true" class="pointer-events-none absolute inset-x-2 top-1/4 border-t border-dashed border-line"></div>
                  <div aria-hidden="true" class="pointer-events-none absolute inset-x-2 top-1/2 border-t border-dashed border-line"></div>
                  <div aria-hidden="true" class="pointer-events-none absolute inset-x-2 top-3/4 border-t border-dashed border-line"></div>
                  <div id="rs-tank-fill" class="w-full rounded-lg transition-all duration-700 relative bg-gradient-to-t from-cyan-700 via-cyan-500 to-teal-400 border-t-2 border-cyan-200/90 shadow-[0_-4px_16px_rgba(34,211,238,0.25)]"
                    style="height: ${Math.max(8, monthly.tankFillPercent)}%"></div>
                  <div class="absolute inset-0 flex items-center justify-center pointer-events-none">
                    <span id="rs-tank-pct" class="text-xl font-bold px-3 py-1 rounded-full bg-surface text-ink border border-line shadow-sm">
                      %${monthly.tankFillPercent}
                    </span>
                  </div>
                </div>

                <div class="space-y-3 flex-1 text-center sm:text-left">
                  <div class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-accent-soft text-accent text-xs font-bold border border-accent-line">
                    <i data-lucide="database" class="w-3.5 h-3.5"></i>
                    <span>Depolama Verimliliği</span>
                  </div>

                  <div id="rs-stored-litres" class="text-3xl font-semibold text-ink">
                    ${formatNum(monthly.storedLitres)} <span class="text-lg font-normal text-ink-3">Litre</span>
                  </div>

                  <p id="rs-tank-desc" class="text-xs text-ink-2 leading-relaxed">
                    ${state.roofArea} m² çatı alanı ile ${esc(state.selectedMonth)} ayında çatıdan <strong>${formatNum(monthly.harvestableLitres)} L</strong> su akar.
                    ${state.tankCapacity < monthly.harvestableLitres ? `
                      <span class="text-warn block mt-1">
                        Depo kapasitesi aşılıyor: yaklaşık ${formatNum(monthly.harvestableLitres - state.tankCapacity)} L taşar. Daha büyük bir depo bu kaybı azaltır.
                      </span>
                    ` : ''}
                  </p>
                </div>
              </div>

              <!-- 3 Tasarruf & Ekoloji Kartı -->
              <div class="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div class="card p-5 rounded-xl border-l-4 border-l-ok-solid">
                  <span class="text-[11px] font-bold text-ink-3 uppercase tracking-wider block">Aylık Fatura İndirimi</span>
                  <div id="rs-kpi-month" class="text-2xl font-semibold text-ok mt-1">${monthly.savingsTL.toFixed(0)} TL</div>
                  <p class="text-[11px] text-ink-3 mt-1">${esc(state.selectedMonth)} ayı için</p>
                </div>

                <div class="card p-5 rounded-xl border-l-4 border-l-accent-solid">
                  <span class="text-[11px] font-bold text-ink-3 uppercase tracking-wider block">Yıllık Su Tasarrufu</span>
                  <div id="rs-kpi-year-m3" class="text-2xl font-semibold text-accent mt-1">${(yearly.harvestableLitres / 1000).toFixed(1)} m³</div>
                  <p id="rs-kpi-year-l" class="text-[11px] text-ink-3 mt-1">${formatNum(yearly.harvestableLitres)} Litre / Yıl</p>
                </div>

                <div class="card p-5 rounded-xl border-l-4 border-l-warn-solid">
                  <span class="text-[11px] font-bold text-ink-3 uppercase tracking-wider block">Yıllık Bütçe Tasarrufu</span>
                  <div id="rs-kpi-year-tl" class="text-2xl font-semibold text-warn mt-1">${yearly.savingsTL.toFixed(0)} TL</div>
                  <p class="text-[11px] text-ink-3 mt-1">MASKİ tarifesiyle</p>
                </div>
              </div>

              <!-- RainForecast -->
              <div id="rs-forecast-wrap">
                ${renderForecastHtml(m)}
              </div>

              <!-- RainSaveDetails -->
              <div class="space-y-4">
                <div class="card p-5 rounded-xl border border-line space-y-4">
                  <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-line pb-3">
                    <h4 class="text-sm font-bold text-ink flex items-center gap-2">
                      <i data-lucide="users" class="w-4 h-4 text-accent"></i>
                      <span>Kullanım Senaryosu &amp; Depo Yeterliliği</span>
                    </h4>
                    <span class="text-xs text-ink-3">
                      Günlük hedef ihtiyaç: <strong id="rs-daily-need" class="text-ink">${dailyNonPotableNeed} L/gün</strong>
                    </span>
                  </div>

                  <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div class="space-y-2">
                      <div class="flex justify-between text-xs">
                        <span class="text-ink-2 font-semibold">Hane Kişi Sayısı:</span>
                        <span id="rs-lbl-persons" class="font-semibold text-accent">${state.householdSize} kişi</span>
                      </div>
                      <input id="rs-sl-persons" type="range" aria-label="Hane kişi sayısı" min="1" max="8" step="1" value="${state.householdSize}"
                        style="${sliderTrackStyle(state.householdSize, 1, 8)}"
                        class="w-full h-2.5 rounded-lg appearance-none cursor-pointer accent-cyan-400" />
                    </div>

                    <div class="space-y-1.5">
                      <span class="text-xs text-ink-2 font-semibold block">Kullanım Alanı:</span>
                      <div class="grid grid-cols-2 gap-1.5">
                        ${USAGE_SCENARIOS.map((item) => `
                          <button type="button" data-rs-usage="${item.id}" aria-pressed="${state.usageScenario === item.id}"
                            class="px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer text-left ${
                              state.usageScenario === item.id ? 'bg-accent-solid text-white border-accent-solid' : 'bg-surface text-ink-2 border-line hover:text-ink'
                            }">
                            ${esc(item.label)}
                          </button>
                        `).join('')}
                      </div>
                    </div>
                  </div>

                  <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                    <div class="rounded-lg bg-surface border border-line p-3.5">
                      <div class="flex items-center gap-1.5 text-[11px] font-semibold text-ink-3 uppercase">
                        <i data-lucide="droplets" class="w-3.5 h-3.5 text-accent"></i>
                        <span>Depo Otonomisi</span>
                      </div>
                      <div id="rs-auto-days" class="text-xl font-semibold text-ink mt-1">${autonomyDays.toFixed(1)} gün</div>
                      <p id="rs-auto-sub" class="text-[11px] text-ink-3 mt-0.5">${esc(state.selectedMonth)} ayı birikimiyle (${esc(scenario.label.toLowerCase())})</p>
                    </div>

                    <div class="rounded-lg bg-surface border border-line p-3.5">
                      <div class="flex items-center gap-1.5 text-[11px] font-semibold text-ink-3 uppercase">
                        <i data-lucide="trending-up" class="w-3.5 h-3.5 text-ok"></i>
                        <span>İhtiyaç Karşılama &amp; Amortisman</span>
                      </div>
                      <div id="rs-cov-pct" class="text-xl font-semibold text-ok mt-1">%${coveragePct}</div>
                      <p id="rs-cov-sub" class="text-[11px] text-ink-3 mt-0.5">
                        Tahmini sistem: ${formatNum(estimatedSetupCostTL)} TL ${paybackYears ? `(~${paybackYears.toFixed(1)} yıl)` : ''}
                      </p>
                    </div>

                    <div class="rounded-lg bg-surface border border-line p-3.5">
                      <div class="flex items-center gap-1.5 text-[11px] font-semibold text-ink-3 uppercase">
                        <i data-lucide="leaf" class="w-3.5 h-3.5 text-ok"></i>
                        <span>Yıllık Karbon Azalımı</span>
                      </div>
                      <div id="rs-co2-kg" class="text-xl font-semibold text-ink mt-1">${co2SavedKg.toFixed(1)} kg CO₂</div>
                      <p class="text-[11px] text-ink-3 mt-0.5">Şebeke arıtma/pompa enerjisi tasarrufu</p>
                    </div>
                  </div>
                </div>

                <div class="card p-5 rounded-xl border border-line space-y-3">
                  <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <h4 class="text-sm font-bold text-ink flex items-center gap-2">
                      <i data-lucide="bar-chart-3" class="w-4 h-4 text-accent"></i>
                      <span>12 Aylık Depolanan vs. Taşan Su Dağılımı</span>
                    </h4>
                    <span class="text-[11px] text-ink-3">Çubuklara tıklayarak ayı değiştirebilirsiniz</span>
                  </div>
                  <div class="h-56 w-full"><canvas id="rs-rain-chart"></canvas></div>
                </div>
              </div>
            </div>
          </div>
        </div>
      `;

      refreshIcons(container);
      initRainChart(m);
      bindEvents();
    }

    function bindSaveEvents() {
      document.getElementById('rs-save-neigh')?.addEventListener('change', (e) => {
        state.selectedDbNeighId = Number(e.target.value);
      });

      document.getElementById('rs-save-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const neighId = state.selectedDbNeighId ?? state.dbNeighborhoods[0]?.MahalleId;
        if (!neighId) return;
        const neighObj = state.dbNeighborhoods.find((n) => Number(n.MahalleId) === Number(neighId));
        const m = getMetrics();
        state.savePending = true;
        state.saveSuccessMsg = '';
        state.saveErrorMsg = '';
        const wrap = document.getElementById('rs-save-wrap');
        if (wrap) { wrap.innerHTML = renderSaveSimulationHtml(m); refreshIcons(wrap); bindSaveEvents(); }

        try {
          const res = await apiFetch('/harvest-simulations', {
            method: 'POST',
            body: JSON.stringify({
              roofAreaM2: state.roofArea,
              tankCapacityLitres: state.tankCapacity,
              rainfallMm: m.customRainfall,
              runoffCoefficient: m.effectiveCoefficient,
              waterUnitPriceTLPerM3: state.unitPricePerM3,
              district: neighObj?.IlceAd || 'Yunusemre',
              neighborhood: neighObj?.Ad || '',
            }),
          });
          state.saveSuccessMsg = `Kaydedildi: ${formatNum(res.result.storedLitres)} L hasat, ${formatNum(res.result.overflowLitres)} L taşan (sunucuda hesaplandı).`;
          const listRes = await apiFetch('/harvest-simulations').catch(() => ({ simulations: [] }));
          state.savedSimulations = listRes.simulations || [];
        } catch (err) {
          state.saveErrorMsg = err.message || 'Kayıt yapılamadı';
        } finally {
          state.savePending = false;
          const w = document.getElementById('rs-save-wrap');
          if (w) { w.innerHTML = renderSaveSimulationHtml(getMetrics()); refreshIcons(w); bindSaveEvents(); }
        }
      });
    }

    function bindEvents() {
      document.getElementById('rs-toggle-notes')?.addEventListener('click', () => {
        state.showCalculationNotes = !state.showCalculationNotes;
        draw();
      });

      container.querySelectorAll('[data-rs-preset]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const p = PROPERTY_PRESETS.find((x) => x.id === btn.getAttribute('data-rs-preset'));
          if (!p) return;
          state.roofArea = p.roofArea;
          state.tankCapacity = p.tankCapacity;
          state.roofTypeId = p.roofType;
          draw();
        });
      });

      document.getElementById('rs-sl-roof')?.addEventListener('input', (e) => {
        state.roofArea = parseInt(e.target.value, 10);
        updateOutputsLive();
      });

      container.querySelectorAll('[data-rs-roof-btn]').forEach((btn) => {
        btn.addEventListener('click', () => {
          state.roofArea = parseInt(btn.getAttribute('data-rs-roof-btn'), 10);
          draw();
        });
      });

      container.querySelectorAll('[data-rs-rooftype]').forEach((btn) => {
        btn.addEventListener('click', () => {
          state.roofTypeId = btn.getAttribute('data-rs-rooftype');
          draw();
        });
      });

      document.getElementById('rs-sl-tank')?.addEventListener('input', (e) => {
        state.tankCapacity = parseInt(e.target.value, 10);
        updateOutputsLive();
      });

      container.querySelectorAll('[data-rs-tank-btn]').forEach((btn) => {
        btn.addEventListener('click', () => {
          state.tankCapacity = parseInt(btn.getAttribute('data-rs-tank-btn'), 10);
          draw();
        });
      });

      document.getElementById('rs-apply-rec')?.addEventListener('click', () => {
        state.tankCapacity = getMetrics().recommendedTank;
        draw();
      });

      document.getElementById('rs-sl-price')?.addEventListener('input', (e) => {
        state.unitPricePerM3 = parseInt(e.target.value, 10);
        updateOutputsLive();
      });

      document.getElementById('rs-btn-firstflush')?.addEventListener('click', () => {
        state.firstFlushFilter = !state.firstFlushFilter;
        draw();
      });

      document.getElementById('rs-btn-wettest')?.addEventListener('click', () => {
        state.selectedMonth = getMetrics().wettestMonth.month;
        draw();
      });

      container.querySelectorAll('[data-rs-month]').forEach((btn) => {
        btn.addEventListener('click', () => {
          state.selectedMonth = btn.getAttribute('data-rs-month');
          draw();
        });
      });

      document.getElementById('rs-sl-persons')?.addEventListener('input', (e) => {
        state.householdSize = parseInt(e.target.value, 10);
        updateOutputsLive();
      });

      container.querySelectorAll('[data-rs-usage]').forEach((btn) => {
        btn.addEventListener('click', () => {
          state.usageScenario = btn.getAttribute('data-rs-usage');
          draw();
        });
      });

      bindSaveEvents();
    }

    draw();

    // Asenkron verileri çek
    apiFetch('/rainfall/forecast').then((res) => {
      state.forecast = res.days || [];
      state.forecastSource = res.source || 'demo_fallback';
      state.forecastLoading = false;
      const fcWrap = document.getElementById('rs-forecast-wrap');
      if (fcWrap) {
        fcWrap.innerHTML = renderForecastHtml(getMetrics());
        refreshIcons(fcWrap);
      }
    }).catch(() => {
      state.forecastLoading = false;
      const fcWrap = document.getElementById('rs-forecast-wrap');
      if (fcWrap) fcWrap.innerHTML = '';
    });

    Promise.all([
      apiFetch('/water-balance/neighborhoods').catch(() => ({ data: [] })),
      apiFetch('/harvest-simulations').catch(() => ({ simulations: [] })),
    ]).then(([nRes, sRes]) => {
      state.dbNeighborhoods = nRes.data || [];
      state.dbLoading = false;
      if (state.dbNeighborhoods.length && state.selectedDbNeighId === null) {
        state.selectedDbNeighId = state.dbNeighborhoods[0].MahalleId;
      }
      state.savedSimulations = sRes.simulations || [];
      const wrap = document.getElementById('rs-save-wrap');
      if (wrap) {
        wrap.innerHTML = renderSaveSimulationHtml(getMetrics());
        refreshIcons(wrap);
        bindSaveEvents();
      }
    });
  }

  window.SuyumRainSave = { renderRainSave };
})();
