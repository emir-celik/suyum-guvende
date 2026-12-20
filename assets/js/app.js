(() => {
  const {
    apiFetch,
    clearSession,
    esc,
    formatCurrencyShort,
    formatLitresShort,
    getTheme,
    loadMyReports,
    loadSession,
    refreshIcons,
    saveMyReports,
    toggleTheme,
  } = window.SuyumApi;

  const root = document.getElementById('app-root');

  const appState = {
    session: loadSession(),
    activeTab: new URLSearchParams(window.location.search).get('tab') || 'watermap',
    showSummaryDetails: false,
    focusedCoords: null,
    selectedDistrictKey: null,
    districtsData: [],
    neighborhoods: [],
    mapPoints: [],
    leakReports: [],
    rainfallMonths: [],
    household: null,
    balance: null,
    tickerTimer: null,
  };

  async function bootstrap() {
    if (!appState.session?.token) {
      window.SuyumAuth.renderAuthScreen(root, (nextSession) => {
        appState.session = nextSession;
        loadAndRenderApp();
      });
      return;
    }

    try {
      await apiFetch('/auth/me');
    } catch (e) {
      if (e.status === 401) {
        clearSession();
        appState.session = null;
        bootstrap();
        return;
      }
    }
    loadAndRenderApp();
  }

  async function loadAndRenderApp() {
    root.innerHTML = `<div class="min-h-screen flex items-center justify-center text-sm text-ink-3">SuyumGüvende yükleniyor…</div>`;
    const [balRes, distRes, neighRes, ptsRes, rainRes, hhRes, repRes] = await Promise.all([
      apiFetch('/water-balance').catch(() => ({})),
      apiFetch('/districts').catch(() => ({ districts: [] })),
      apiFetch('/neighborhoods').catch(() => ({ neighborhoods: [] })),
      apiFetch('/map-points').catch(() => ({ points: [] })),
      apiFetch('/rainfall').catch(() => ({ months: [] })),
      apiFetch('/households/%C3%96RNEK-0001').catch(() => ({ household: null })),
      apiFetch('/leak-reports').catch(() => ({ reports: [] })),
    ]);

    appState.balance = balRes.balance || {
      waterSuppliedLitres: 3200000,
      waterMeasuredLitres: 2680000,
      waterLostLitres: 520000,
      lossPercentage: 16.25,
      monitoredPressureStations: 48,
      smartFlowMeters: 142,
      activeCriticalAlerts: 4,
      energyPerM3Kwh: 0.68,
      electricityRateTLPerKwh: 4.25,
      carbonEmissionFactorKg: 0.442,
      preventedMonthlyLossM3: 142500,
      preventedMonthlyEnergyKwh: 96900,
      preventedMonthlyBudgetTL: 5399325,
      preventedMonthlyCarbonKg: 42830,
    };
    appState.districtsData = distRes.districts || [];
    appState.neighborhoods = neighRes.neighborhoods || [];
    appState.leakReports = repRes.reports || [];

    const dbIds = new Set(appState.leakReports.map((r) => r.id));
    const basePoints = (ptsRes.points || []).filter((p) => !dbIds.has(p.id));
    const leakPoints = appState.leakReports.map((r) => ({
      id: r.id,
      title: r.street ? `${r.neighborhood} — ${r.street}` : `Kaçak İhbarı: ${r.neighborhood}`,
      category: 'leak',
      coordinates: [r.lat, r.lng],
      neighborhood: r.neighborhood,
      district: r.district,
      status: r.status === 'resolved' ? 'fixed' : 'warning',
      reportStatus: r.status,
      stage: r.stage || (r.status === 'resolved' ? 4 : r.status === 'reviewing' ? 2 : 1),
      assignedTeam: r.assignedTeam || '',
      stageNote: r.stageNote || '',
      stageHistory: r.stageHistory || [],
      details: r.description,
      metric: `Aşama ${r.stage || (r.status === 'resolved' ? 4 : r.status === 'reviewing' ? 2 : 1)}/4 · ${r.status === 'resolved' ? 'Çözüldü' : r.status === 'reviewing' ? 'Müdahale / İnceleme' : 'Alındı'}`,
      hasPhoto: r.hasPhoto,
      reportDate: r.createdAt ? r.createdAt.slice(0, 16).replace('T', ' ') : '',
      isDbReport: true,
    }));
    appState.mapPoints = [...leakPoints, ...basePoints];
    appState.rainfallMonths = rainRes.months || [];
    appState.household = hhRes.household;

    renderShell();
  }

  function setTab(tab) {
    appState.activeTab = tab;
    const url = new URL(window.location.href);
    url.searchParams.set('tab', tab);
    window.history.replaceState({}, '', url);
    renderShell();
  }

  let telemetrySource = null;

  const TELEMETRY_LABELS = {
    'ŞEBEKE_İSTASYON': 'İzlenen İstasyon',
    'GÖRDES_İLETİM': 'Gördes İletim',
    'DEMİRKÖPRÜ_BARAJI': 'Demirköprü Barajı',
    'YUNUSEMRE_DMA_04': 'Yunusemre Basınç',
    'MNF_GECE_DEBİSİ': 'Gece Taban Akışı',
  };

  function renderTelemetryItems(items, connected) {
    const labelEl = document.getElementById('telemetry-ticker-status');
    const pillsEl = document.getElementById('telemetry-ticker-pills');
    if (labelEl) {
      labelEl.textContent = connected ? 'Canlı hat verisi akıyor' : 'Güncel şebeke özeti';
    }
    if (pillsEl) {
      pillsEl.innerHTML = items.map((item) => {
        const niceLabel = TELEMETRY_LABELS[item.label] || String(item.label || '').replace(/_/g, ' ');
        return `
          <div class="flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1 text-[11px]">
            <span class="h-1.5 w-1.5 rounded-full ${item.status === 'warn' ? 'bg-warn-solid' : 'bg-ok-solid'}"></span>
            <span class="text-ink-3">${esc(niceLabel)}:</span>
            <strong class="${item.status === 'warn' ? 'text-warn' : 'text-ink'}">${esc(item.value)}</strong>
          </div>
        `;
      }).join('');
    }
  }

  function startTicker() {
    if (appState.tickerTimer) { clearInterval(appState.tickerTimer); appState.tickerTimer = null; }
    if (telemetrySource) { telemetrySource.close(); telemetrySource = null; }

    const fallback = [
      { label: 'İzlenen İstasyon', value: '48 nokta', status: 'good' },
      { label: 'Gördes İletim', value: '420 L/sn', status: 'good' },
      { label: 'Demirköprü Barajı', value: '%28,4', status: 'warn' },
      { label: 'Yunusemre Basınç', value: '3,28 bar', status: 'good' },
      { label: 'Gece Taban Akışı', value: '14,2 m³/sa', status: 'good' },
    ];
    renderTelemetryItems(fallback, false);

    if (typeof EventSource !== 'undefined') {
      telemetrySource = new EventSource('api/index.php?route=/stream/telemetry');
      telemetrySource.addEventListener('telemetry', (ev) => {
        try {
          const data = JSON.parse(ev.data);
          if (Array.isArray(data.items) && data.items.length > 0) {
            renderTelemetryItems(data.items, true);
          }
        } catch {}
      });
      telemetrySource.onerror = () => {
        renderTelemetryItems(fallback, false);
      };
    }
  }

  function renderShell() {
    const isMuni = appState.session?.role === 'municipality';
    if (!isMuni && (appState.activeTab === 'admin' || appState.activeTab === 'cost')) {
      appState.activeTab = 'watermap';
    }
    const tabs = [
      { id: 'watermap', label: 'Harita', icon: 'map-pin' },
      { id: 'aquaguard', label: 'Evim & Sayaç', icon: 'home' },
      { id: 'aquacity', label: 'İlçeler', icon: 'compass' },
      { id: 'rainsave', label: 'Yağmur Hasadı', icon: 'cloud-rain' },
    ];
    if (isMuni) {
      tabs.push({ id: 'cost', label: 'Su Maliyeti', icon: 'calculator' });
      tabs.push({ id: 'admin', label: 'Yönetim', icon: 'shield-check' });
    }

    const b = appState.balance;
    const lossPct = b.lossPercentage.toFixed(1);
    const measPct = (100 - b.lossPercentage).toFixed(1);
    const theme = getTheme();
    const fullName = appState.session?.user?.fullName || 'Hoş Geldiniz';
    const firstName = fullName.split(/\s+/)[0] || 'Merhaba';
    const initials = fullName.split(/\s+/).map((w) => w[0] || '').join('').slice(0, 2).toUpperCase() || 'SG';

    root.innerHTML = `
      <div class="min-h-screen bg-canvas text-ink flex flex-col relative overflow-x-clip">
        <header class="sticky top-0 z-50 bg-surface-95 backdrop-blur-xl border-b border-line">
          <div class="max-w-7xl mx-auto px-4 sm:px-6">
            <div class="flex items-center justify-between h-16 sm:h-[70px] gap-3">
              <button type="button" id="hdr-home" class="flex items-center gap-3 text-left shrink-0 cursor-pointer group">
                <span class="flex h-10 w-10 items-center justify-center rounded-2xl bg-accent-solid text-white shadow-soft transition-transform group-hover:scale-105">
                  <i data-lucide="droplets" class="w-5 h-5"></i>
                </span>
                <span>
                  <span class="block font-display text-lg sm:text-xl font-semibold leading-tight text-ink">SuyumGüvende</span>
                  <span class="hidden sm:block text-[11px] text-ink-3">Manisa'nın ortak su rehberi</span>
                </span>
              </button>

              <nav class="hidden lg:flex items-center gap-1 p-1.5 rounded-full border border-line bg-surface-2">
                ${tabs.map((t) => `
                  <button type="button" data-nav-tab="${t.id}"
                    class="flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-[13px] font-semibold transition-all cursor-pointer ${
                      appState.activeTab === t.id
                        ? 'bg-accent-solid text-white shadow-soft'
                        : 'text-ink-2 hover:text-ink hover:bg-surface'
                    }">
                    <i data-lucide="${t.icon}" class="w-3.5 h-3.5"></i>
                    <span>${t.label}</span>
                  </button>
                `).join('')}
              </nav>

              <div class="flex items-center gap-2">
                <button type="button" id="hdr-theme" class="p-2.5 rounded-full border border-line bg-surface text-ink-2 hover:bg-surface-2 transition-colors cursor-pointer" title="Görünüm temasını değiştir">
                  <i data-lucide="${theme === 'dark' ? 'sun' : 'moon'}" class="w-4 h-4"></i>
                </button>
                <button type="button" id="hdr-report" class="flex items-center gap-1.5 px-4 py-2 rounded-full text-xs sm:text-sm font-semibold bg-bad-solid bg-bad-solid-hover text-white shadow-soft transition-all cursor-pointer">
                  <i data-lucide="megaphone" class="w-4 h-4"></i>
                  <span class="hidden sm:inline">Kaçak Bildir</span>
                </button>
                <div class="flex items-center gap-1.5 pl-2 border-l border-line">
                  <span class="hidden xl:inline-flex items-center gap-2 pl-1.5 pr-3 py-1 rounded-full bg-surface-2 border border-line text-xs font-medium text-ink-2">
                    <span class="flex h-6 w-6 items-center justify-center rounded-full bg-accent-soft text-accent text-[11px] font-bold">${esc(initials)}</span>
                    <span>${esc(fullName)}</span>
                  </span>
                  <button type="button" id="hdr-logout" class="p-2.5 rounded-full border border-line bg-surface text-ink-2 hover:bg-surface-2 transition-colors cursor-pointer" title="Çıkış Yap">
                    <i data-lucide="log-out" class="w-4 h-4"></i>
                  </button>
                </div>
              </div>
            </div>

            <div class="flex lg:hidden items-center gap-1.5 pb-2.5 overflow-x-auto no-scrollbar">
              ${tabs.map((t) => `
                <button type="button" data-nav-tab="${t.id}"
                  class="flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap cursor-pointer ${
                    appState.activeTab === t.id
                      ? 'bg-accent-solid text-white shadow-soft'
                      : 'text-ink-2 bg-surface-2 border border-line'
                  }">
                  <i data-lucide="${t.icon}" class="w-3.5 h-3.5"></i>
                  <span>${t.label}</span>
                </button>
              `).join('')}
            </div>
          </div>
        </header>

        <!-- Kompakt & Sıcak Manisa Su Özeti -->
        <section class="max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 pt-5">
          <div class="hero-organic-bg rounded-3xl border border-line shadow-soft p-5 sm:p-6 space-y-4">
            <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div class="space-y-1 max-w-xl">
                <div class="inline-flex items-center gap-2 text-xs font-semibold text-accent">
                  <span class="h-2 w-2 rounded-full bg-ok-solid"></span>
                  <span>Manisa Günlük Su Özeti</span>
                </div>
                <h1 class="font-display text-xl sm:text-2xl font-semibold text-ink leading-snug">
                  Merhaba ${esc(firstName)}, bugün şehrimizin suyuna birlikte göz kulak olalım.
                </h1>
              </div>

              <div class="grid grid-cols-3 gap-2.5 sm:gap-3 shrink-0">
                <div class="rounded-2xl border border-line bg-surface px-3.5 py-2.5 shadow-soft">
                  <p class="text-[11px] font-medium text-ink-3">Verilen Su</p>
                  <p class="text-sm sm:text-base font-bold text-ink mt-0.5">${formatLitresShort(b.waterSuppliedLitres)}</p>
                </div>
                <div class="rounded-2xl border border-ok-line bg-ok-soft px-3.5 py-2.5">
                  <p class="text-[11px] font-medium text-ok">Ulaşan (%${measPct})</p>
                  <p class="text-sm sm:text-base font-bold text-ok mt-0.5">${formatLitresShort(b.waterMeasuredLitres)}</p>
                </div>
                <div class="rounded-2xl border border-bad-line bg-bad-soft px-3.5 py-2.5">
                  <p class="text-[11px] font-medium text-bad">Kayıp (%${lossPct})</p>
                  <p class="text-sm sm:text-base font-bold text-bad mt-0.5">${formatLitresShort(b.waterLostLitres)}</p>
                </div>
              </div>
            </div>

            <div class="flex flex-col sm:flex-row sm:items-center gap-3">
              <div class="flex-1 flex h-2.5 overflow-hidden rounded-full bg-surface-2 border border-line">
                <div class="h-full bg-accent-solid transition-all" style="width:${100 - b.lossPercentage}%"></div>
                <div class="h-full bg-bad-solid transition-all" style="width:${b.lossPercentage}%"></div>
              </div>
              <button type="button" id="hdr-toggle-details"
                class="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-full border border-line bg-surface hover:bg-surface-2 text-xs font-semibold text-ink-2 shrink-0 cursor-pointer transition-colors">
                <i data-lucide="${appState.showSummaryDetails ? 'chevron-up' : 'chevron-down'}" class="w-3.5 h-3.5 text-accent"></i>
                <span>${appState.showSummaryDetails ? 'Detayları Gizle' : 'Enerji & Canlı Hat Durumu'}</span>
              </button>
            </div>

            ${appState.showSummaryDetails ? `
              <div class="pt-3 border-t border-line space-y-3 animate-fade-in">
                <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div class="flex items-center gap-3 rounded-2xl border border-line bg-surface p-3.5">
                    <div class="shrink-0 flex h-9 w-9 items-center justify-center rounded-xl bg-accent-soft text-accent"><i data-lucide="zap" class="w-4 h-4"></i></div>
                    <div>
                      <p class="text-[11px] text-ink-3">Kurtarılan Aylık Enerji</p>
                      <p class="text-sm font-bold text-ink">${b.preventedMonthlyEnergyKwh.toLocaleString('tr-TR')} <span class="text-[11px] font-normal text-ink-3">kWh</span></p>
                    </div>
                  </div>
                  <div class="flex items-center gap-3 rounded-2xl border border-line bg-surface p-3.5">
                    <div class="shrink-0 flex h-9 w-9 items-center justify-center rounded-xl bg-warn-soft text-warn"><i data-lucide="wallet" class="w-4 h-4"></i></div>
                    <div>
                      <p class="text-[11px] text-ink-3">Aylık Bütçe Kazancı</p>
                      <p class="text-sm font-bold text-ink">${formatCurrencyShort(b.preventedMonthlyBudgetTL)} <span class="text-[11px] font-normal text-ink-3">/ ay</span></p>
                    </div>
                  </div>
                  <div class="flex items-center gap-3 rounded-2xl border border-line bg-surface p-3.5">
                    <div class="shrink-0 flex h-9 w-9 items-center justify-center rounded-xl bg-ok-soft text-ok"><i data-lucide="leaf" class="w-4 h-4"></i></div>
                    <div>
                      <p class="text-[11px] text-ink-3">Önlenen Karbon Salımı</p>
                      <p class="text-sm font-bold text-ok">${b.preventedMonthlyCarbonKg.toLocaleString('tr-TR')} <span class="text-[11px] font-normal text-ink-3">kg CO₂e</span></p>
                    </div>
                  </div>
                </div>

                <div id="telemetry-bar" class="flex flex-wrap items-center justify-between gap-2 pt-2">
                  <div class="flex items-center gap-2 text-xs text-ink-3">
                    <span class="h-2 w-2 rounded-full bg-ok-solid animate-pulse shrink-0"></span>
                    <span id="telemetry-ticker-status">Güncel şebeke özeti</span>
                  </div>
                  <div id="telemetry-ticker-pills" class="flex flex-wrap items-center gap-1.5"></div>
                </div>
              </div>
            ` : ''}
          </div>
        </section>

        <main class="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6">
          <div id="module-container"></div>

          <!-- Sıcak Vatandaş Rehberi -->
          <section class="mt-14 pt-10 border-t border-line">
            <div class="mb-6 max-w-2xl">
              <p class="text-xs font-semibold text-accent">SuyumGüvende Rehberi</p>
              <h2 class="font-display mt-1 text-2xl font-semibold text-ink">Günlük hayatta nasıl işine yarar?</h2>
              <p class="mt-1 text-sm text-ink-3">Mahallenden evine kadar suyu korumak için kullanabileceğin sade araçlar.</p>
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <button type="button" data-nav-tab="watermap" class="card card-interactive text-left p-5 cursor-pointer group">
                <div class="mb-3.5 flex h-10 w-10 items-center justify-center rounded-2xl bg-bad-soft text-bad"><i data-lucide="map-pin" class="w-5 h-5"></i></div>
                <h3 class="text-base font-semibold text-ink group-hover:text-accent transition-colors">Mahalleni Haritada Gör</h3>
                <p class="mt-1.5 text-xs text-ink-3 leading-relaxed">Sokakta gördüğün su kaçağını fotoğrafla işaretle, çeşme ve depo noktalarını takip et.</p>
              </button>
              <button type="button" data-nav-tab="aquaguard" class="card card-interactive text-left p-5 cursor-pointer group">
                <div class="mb-3.5 flex h-10 w-10 items-center justify-center rounded-2xl bg-accent-soft text-accent"><i data-lucide="home" class="w-5 h-5"></i></div>
                <h3 class="text-base font-semibold text-ink group-hover:text-accent transition-colors">Evindeki Sızıntıyı Fark Et</h3>
                <p class="mt-1.5 text-xs text-ink-3 leading-relaxed">Gece damlayan rezervuar veya tesisat kaçağını ay sonu yüksek fatura gelmeden yakala.</p>
              </button>
              <button type="button" data-nav-tab="rainsave" class="card card-interactive text-left p-5 cursor-pointer group">
                <div class="mb-3.5 flex h-10 w-10 items-center justify-center rounded-2xl bg-ok-soft text-ok"><i data-lucide="cloud-rain" class="w-5 h-5"></i></div>
                <h3 class="text-base font-semibold text-ink group-hover:text-accent transition-colors">Yağmur Suyunu Biriktir</h3>
                <p class="mt-1.5 text-xs text-ink-3 leading-relaxed">Çatı alanına göre bahçe sulama ve temizlikte ne kadar su ve bütçe kazanacağını hesapla.</p>
              </button>
              <button type="button" data-nav-tab="aquacity" class="card card-interactive text-left p-5 cursor-pointer group">
                <div class="mb-3.5 flex h-10 w-10 items-center justify-center rounded-2xl bg-warn-soft text-warn"><i data-lucide="compass" class="w-5 h-5"></i></div>
                <h3 class="text-base font-semibold text-ink group-hover:text-accent transition-colors">17 İlçeyi Karşılaştır</h3>
                <p class="mt-1.5 text-xs text-ink-3 leading-relaxed">Manisa ilçelerindeki su dengesini incele, tasarruf adımlarının şehre etkisini gör.</p>
              </button>
            </div>
          </section>
        </main>

        <footer class="border-t border-line bg-surface px-4 sm:px-6 py-6 text-xs text-ink-3 text-center">
          <span class="font-display font-semibold text-ink">SuyumGüvende</span> · Manisa'nın suyunu birlikte korumak için tasarlandı.
        </footer>
      </div>

      <div id="report-modal-root"></div>
    `;

    refreshIcons(root);
    if (appState.showSummaryDetails) {
      startTicker();
    }

    document.getElementById('hdr-home')?.addEventListener('click', () => setTab('watermap'));
    document.getElementById('hdr-toggle-details')?.addEventListener('click', () => {
      appState.showSummaryDetails = !appState.showSummaryDetails;
      renderShell();
    });
    document.getElementById('hdr-theme')?.addEventListener('click', () => {
      toggleTheme();
      renderShell();
    });
    document.getElementById('hdr-logout')?.addEventListener('click', () => {
      clearSession();
      appState.session = null;
      bootstrap();
    });
    document.getElementById('hdr-report')?.addEventListener('click', openReportModal);

    root.querySelectorAll('[data-nav-tab]').forEach((btn) => {
      btn.addEventListener('click', () => setTab(btn.getAttribute('data-nav-tab')));
    });

    const mc = document.getElementById('module-container');
    if (appState.activeTab === 'watermap') {
      window.SuyumWaterMap.renderWaterMap(mc, {
        points: appState.mapPoints,
        districtsData: appState.districtsData,
        neighborhoods: appState.neighborhoods,
        focusedCoords: appState.focusedCoords,
        isMuni,
        onOpenReport: openReportModal,
        onOpenAdminReport: (reportId) => {
          appState.selectedAdminReportId = reportId || null;
          setTab('admin');
        },
        onNavigateAquaCity: (neighId, districtKey) => {
          appState.selectedAquaCityNeighId = neighId || null;
          appState.selectedDistrictKey = neighId ? null : (districtKey || null);
          setTab('aquacity');
        },
      });
    } else if (appState.activeTab === 'aquaguard') {
      window.SuyumAquaGuard.renderAquaGuard(mc, { household: appState.household });
    } else if (appState.activeTab === 'aquacity') {
      window.SuyumAquaCity.renderAquaCity(mc, {
        districtsData: appState.districtsData,
        neighborhoods: appState.neighborhoods,
        initialDistrictKey: appState.selectedDistrictKey,
        initialNeighborhoodId: appState.selectedAquaCityNeighId,
        onFocusMap: (coords) => {
          appState.focusedCoords = coords;
          setTab('watermap');
        },
      });
    } else if (appState.activeTab === 'rainsave') {
      window.SuyumRainSave.renderRainSave(mc, { rainfallMonths: appState.rainfallMonths });
    } else if (appState.activeTab === 'cost' && isMuni && window.SuyumCost) {
      window.SuyumCost.renderCostModule(mc);
    } else if (appState.activeTab === 'admin' && isMuni) {
      window.SuyumAdmin.renderAdminPanel(mc, {
        initialReportId: appState.selectedAdminReportId || null,
        onFocusMap: (coords) => {
          appState.focusedCoords = coords;
          setTab('watermap');
        },
      });
      appState.selectedAdminReportId = null;
    }
  }

  function compressImage(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Okunamadı'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('Görsel geçersiz'));
        img.onload = () => {
          const maxSide = 800;
          const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(img.width * scale));
          canvas.height = Math.max(1, Math.round(img.height * scale));
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve({
            name: file.name,
            mimeType: 'image/jpeg',
            dataUrl: canvas.toDataURL('image/jpeg', 0.72),
          });
        };
        img.src = String(reader.result || '');
      };
      reader.readAsDataURL(file);
    });
  }

  function openReportModal(initialConfirmed = null) {
    const modalRoot = document.getElementById('report-modal-root');
    if (!modalRoot) return;
    const photos = [];
    let gpsCoords = null;
    let submittedInfo = initialConfirmed && initialConfirmed.id ? initialConfirmed : null;
    const QUICK_TAGS = ['Asfalt altı sızıntı', 'Patlak ana boru', 'Sayaç / vana arızası', 'Yol su altında'];

    function drawModal() {
      const myReports = loadMyReports();
      if (submittedInfo) {
        modalRoot.innerHTML = `
          <div class="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
            <div class="w-full max-w-md rounded-2xl border border-line bg-surface p-6 shadow-2xl space-y-4 text-center animate-fade-in">
              <div class="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-ok-soft border border-ok-line text-ok">
                <i data-lucide="check-circle-2" class="w-6 h-6"></i>
              </div>
              <h3 class="text-base font-bold text-ink">Bildirim Kaydedildi</h3>
              <p class="text-xs text-ink-2"><strong>${esc(submittedInfo.neighborhood)}</strong> için ihbarınız alındı ve haritaya eklendi. İhbar numarası: <code class="font-mono">${esc(submittedInfo.id)}</code></p>
              <div class="flex justify-center gap-2 pt-2">
                <button type="button" id="rm-new-report" class="px-4 py-2 rounded-xl border border-line text-xs font-medium text-ink-2 hover:bg-muted">Yeni İhbar</button>
                <button type="button" id="rm-done-close" class="px-4 py-2 rounded-xl bg-accent-solid text-white text-xs font-semibold">Kapat</button>
              </div>
            </div>
          </div>
        `;
        refreshIcons(modalRoot);
        document.getElementById('rm-done-close')?.addEventListener('click', () => { modalRoot.innerHTML = ''; });
        document.getElementById('rm-new-report')?.addEventListener('click', () => { submittedInfo = null; photos.length = 0; drawModal(); });
        return;
      }

      modalRoot.innerHTML = `
        <div class="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4 overflow-y-auto">
          <div class="w-full max-w-lg rounded-2xl border border-line bg-surface overflow-hidden shadow-2xl animate-fade-in my-8">
            <div class="relative h-28 bg-cover bg-center flex items-end p-5" style="background-image: linear-gradient(to top, rgba(10,76,82,0.92), rgba(10,76,82,0.35)), url('public/images/leak-report-bg.jpg');">
              <div class="flex items-center justify-between w-full text-white">
                <div>
                  <span class="inline-flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-0.5 text-[10px] font-semibold text-white/95">Mahalle Bildirimi</span>
                  <h3 class="font-display text-lg font-semibold mt-1">Su Kaçağı veya Arıza Bildir</h3>
                </div>
                <button type="button" id="rm-close" class="p-2 rounded-full bg-black/25 hover:bg-black/45 text-white cursor-pointer"><i data-lucide="x" class="w-4 h-4"></i></button>
              </div>
            </div>
            <div class="p-6 space-y-4">
            <form id="rm-form" class="space-y-3.5">
              <div>
                <label class="block text-xs font-medium text-ink-2 mb-1">Mahalle</label>
                <select id="rm-neigh" class="w-full rounded-xl border border-line bg-surface-2 px-3 py-2 text-xs text-ink">
                  ${appState.neighborhoods.map((n) => `<option value="${esc(n.name)}" data-dist="${esc(n.district)}" data-lat="${n.coordinates[0]}" data-lng="${n.coordinates[1]}">${esc(n.name)} (${esc(n.district)})</option>`).join('')}
                </select>
              </div>
              <div class="flex items-center justify-between gap-2">
                <input id="rm-street" type="text" placeholder="Sokak / Adres Detayı" class="flex-1 rounded-xl border border-line bg-surface-2 px-3 py-2 text-xs text-ink" />
                <button type="button" id="rm-gps" class="px-3 py-2 rounded-xl border border-accent-line bg-accent-soft text-accent text-xs font-medium shrink-0">
                  ${gpsCoords ? 'GPS Alındı ✓' : 'Konumumu Al'}
                </button>
              </div>
              <div>
                <label class="block text-xs font-medium text-ink-2 mb-1">Önem Derecesi</label>
                <select id="rm-severity" class="w-full rounded-xl border border-line bg-surface-2 px-3 py-2 text-xs text-ink">
                  <option value="high">Yüksek (Acil)</option>
                  <option value="medium" selected>Orta</option>
                  <option value="low">Düşük</option>
                </select>
              </div>
              <div>
                <div class="flex flex-wrap gap-1.5 mb-1.5">
                  ${QUICK_TAGS.map((t) => `<button type="button" data-qtag="${esc(t)}" class="px-2 py-0.5 rounded-md border border-line bg-surface-2 text-[11px] text-ink-2 hover:bg-muted">+ ${esc(t)}</button>`).join('')}
                </div>
                <textarea id="rm-desc" rows="3" required placeholder="Sızıntı veya arıza hakkında kısa bilgi..." class="w-full rounded-xl border border-line bg-surface-2 px-3 py-2 text-xs text-ink"></textarea>
              </div>
              <div>
                <div class="flex items-center justify-between mb-1.5">
                  <label class="text-xs font-medium text-ink-2">Fotoğraf Ekle</label>
                  <span id="rm-photo-count" class="text-[11px] font-semibold text-ink-3">${photos.length}/3 fotoğraf</span>
                </div>
                <label id="rm-dropzone" for="rm-photos"
                  class="flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-line bg-surface-2 px-4 py-5 text-center cursor-pointer transition-all hover:border-accent-line hover:bg-accent-soft">
                  <input id="rm-photos" type="file" accept="image/*" multiple class="hidden" />
                  <div class="flex h-10 w-10 items-center justify-center rounded-full bg-accent-soft border border-accent-line text-accent">
                    <i data-lucide="image-plus" class="w-5 h-5"></i>
                  </div>
                  <div class="space-y-0.5">
                    <p class="text-xs font-semibold text-ink">Fotoğraf seçmek için tıklayın veya sürükleyip bırakın</p>
                    <p class="text-[11px] text-ink-3">JPG, PNG, WebP · En fazla 3 fotoğraf</p>
                  </div>
                </label>
                <div id="rm-photo-previews" class="${photos.length ? 'grid grid-cols-3 gap-2.5 mt-2.5' : 'hidden'}">
                  ${photos.map((p, idx) => `
                    <div class="relative group rounded-xl border border-line overflow-hidden bg-surface-2">
                      <img src="${p.dataUrl}" class="w-full h-20 object-cover" />
                      <button type="button" data-rm-photo="${idx}" aria-label="Fotoğrafı kaldır"
                        class="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-black/75 hover:bg-bad-solid text-white flex items-center justify-center text-xs cursor-pointer transition-colors">×</button>
                    </div>
                  `).join('')}
                </div>
              </div>
              <div class="flex justify-end gap-2 pt-2">
                <button type="button" id="rm-cancel" class="px-4 py-2 rounded-full border border-line bg-surface-2 text-xs font-semibold text-ink-2 hover:text-ink cursor-pointer">Vazgeç</button>
                <button type="submit" class="flex items-center gap-1.5 px-5 py-2 rounded-full bg-bad-solid hover:bg-bad-solid-hover text-white text-xs font-bold cursor-pointer shadow-sm">
                  <i data-lucide="send" class="w-3.5 h-3.5"></i>
                  <span>İhbarı Gönder</span>
                </button>
              </div>
            </form>

            ${myReports.length ? `
              <div class="pt-3 border-t border-line space-y-2">
                <p class="text-xs font-semibold text-ink">Gönderdiğim İhbarlar (${myReports.length})</p>
                <div class="space-y-1.5 max-h-32 overflow-y-auto">
                  ${myReports.map((mr) => `
                    <div class="flex items-center justify-between gap-2 rounded-lg border border-line bg-surface-2 px-2.5 py-1.5 text-xs">
                      <span class="truncate">${esc(mr.neighborhood)} — ${esc(mr.description)}</span>
                      <button type="button" data-del-my="${esc(mr.id)}" data-del-tok="${esc(mr.deleteToken)}" class="text-bad hover:underline shrink-0">Sil</button>
                    </div>
                  `).join('')}
                </div>
              </div>
            ` : ''}
            </div>
          </div>
        </div>
      `;
      refreshIcons(modalRoot);
      bindModalEvents();
    }

    function bindModalEvents() {
      const close = () => { modalRoot.innerHTML = ''; };
      document.getElementById('rm-close')?.addEventListener('click', close);
      document.getElementById('rm-cancel')?.addEventListener('click', close);

      modalRoot.querySelectorAll('[data-qtag]').forEach((b) => {
        b.addEventListener('click', () => {
          const ta = document.getElementById('rm-desc');
          const tag = b.getAttribute('data-qtag');
          ta.value = ta.value ? `${ta.value}, ${tag}` : tag;
        });
      });

      document.getElementById('rm-gps')?.addEventListener('click', () => {
        if (!navigator.geolocation) return;
        navigator.geolocation.getCurrentPosition((pos) => {
          gpsCoords = [pos.coords.latitude, pos.coords.longitude];
          document.getElementById('rm-gps').textContent = 'GPS Alındı ✓';
        });
      });

      const refreshPhotoPreviews = () => {
        const box = document.getElementById('rm-photo-previews');
        const cnt = document.getElementById('rm-photo-count');
        if (cnt) cnt.textContent = `${photos.length}/3 fotoğraf`;
        if (!box) return;
        if (!photos.length) {
          box.className = 'hidden';
          box.innerHTML = '';
          return;
        }
        box.className = 'grid grid-cols-3 gap-2.5 mt-2.5';
        box.innerHTML = photos.map((p, idx) => `
          <div class="relative group rounded-xl border border-line overflow-hidden bg-surface-2">
            <img src="${p.dataUrl}" class="w-full h-20 object-cover" />
            <button type="button" data-rm-photo="${idx}" aria-label="Fotoğrafı kaldır"
              class="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-black/75 hover:bg-bad-solid text-white flex items-center justify-center text-xs cursor-pointer transition-colors">×</button>
          </div>
        `).join('');
        box.querySelectorAll('[data-rm-photo]').forEach((b) => {
          b.addEventListener('click', () => {
            photos.splice(Number(b.getAttribute('data-rm-photo')), 1);
            refreshPhotoPreviews();
          });
        });
      };

      const addFiles = async (fileList) => {
        for (const f of Array.from(fileList || [])) {
          if (photos.length >= 3) break;
          const compressed = await compressImage(f).catch(() => null);
          if (compressed) photos.push(compressed);
        }
        refreshPhotoPreviews();
      };

      document.getElementById('rm-photos')?.addEventListener('change', (e) => {
        addFiles(e.target.files);
        e.target.value = '';
      });
      const dz = document.getElementById('rm-dropzone');
      dz?.addEventListener('dragover', (e) => {
        e.preventDefault();
        dz.classList.add('border-accent-solid', 'bg-accent-soft');
      });
      dz?.addEventListener('dragleave', () => {
        dz.classList.remove('border-accent-solid', 'bg-accent-soft');
      });
      dz?.addEventListener('drop', (e) => {
        e.preventDefault();
        dz.classList.remove('border-accent-solid', 'bg-accent-soft');
        if (e.dataTransfer?.files?.length) addFiles(e.dataTransfer.files);
      });

      refreshPhotoPreviews();

      modalRoot.querySelectorAll('[data-del-my]').forEach((b) => {
        b.addEventListener('click', async () => {
          const id = b.getAttribute('data-del-my');
          const tok = b.getAttribute('data-del-tok');
          await apiFetch(`/leak-reports/${encodeURIComponent(id)}`, {
            method: 'DELETE',
            headers: { 'X-Delete-Token': tok },
          }).catch(() => {});
          saveMyReports(loadMyReports().filter((x) => x.id !== id));
          await loadAndRenderApp();
          drawModal();
        });
      });

      document.getElementById('rm-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const sel = document.getElementById('rm-neigh');
        const opt = sel.options[sel.selectedIndex];
        const payload = {
          neighborhood: opt.value,
          district: opt.getAttribute('data-dist') || 'Yunusemre',
          lat: gpsCoords ? gpsCoords[0] : Number(opt.getAttribute('data-lat') || 38.6191),
          lng: gpsCoords ? gpsCoords[1] : Number(opt.getAttribute('data-lng') || 27.4289),
          street: document.getElementById('rm-street').value.trim(),
          severity: document.getElementById('rm-severity').value,
          description: document.getElementById('rm-desc').value.trim(),
          photos,
        };
        try {
          const res = await apiFetch('/leak-reports', { method: 'POST', body: JSON.stringify(payload) });
          const nextMy = [{ id: res.report.id, deleteToken: res.deleteToken, neighborhood: payload.neighborhood, description: payload.description }, ...loadMyReports()];
          saveMyReports(nextMy);
          const confirmObj = { id: res.report.id, neighborhood: payload.neighborhood };
          await loadAndRenderApp();
          openReportModal(confirmObj);
        } catch (err) {
          alert('İhbar gönderilemedi: ' + err.message);
        }
      });
    }

    drawModal();
  }

  bootstrap();
})();
