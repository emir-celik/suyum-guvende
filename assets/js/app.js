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
    showOutagesList: false,
    focusedCoords: null,
    selectedDistrictKey: null,
    districtsData: [],
    neighborhoods: [],
    mapPoints: [],
    leakReports: [],
    myDbReports: [],
    tariffs: [],
    outages: [],
    waterQuality: [],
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
      const me = await apiFetch('/auth/me');
      if (me?.dbRole) {
        appState.session.dbRole = me.dbRole;
        if (appState.session.user) appState.session.user.dbRole = me.dbRole;
      }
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
    const [balRes, distRes, neighRes, ptsRes, rainRes, hhRes, repRes, tarRes, outRes, qualRes, mineRes] = await Promise.all([
      apiFetch('/water-balance').catch(() => ({})),
      apiFetch('/districts').catch(() => ({ districts: [] })),
      apiFetch('/neighborhoods').catch(() => ({ neighborhoods: [] })),
      apiFetch('/map-points').catch(() => ({ points: [] })),
      apiFetch('/rainfall').catch(() => ({ months: [] })),
      apiFetch('/households/%C3%96RNEK-0001').catch(() => ({ household: null })),
      apiFetch('/leak-reports').catch(() => ({ reports: [] })),
      apiFetch('/tariffs/public').catch(() => ({ tariffs: [] })),
      apiFetch('/outages').catch(() => ({ outages: [] })),
      apiFetch('/water-quality').catch(() => ({ samples: [] })),
      apiFetch('/leak-reports/mine').catch(() => ({ reports: [] })),
    ]);

    appState.balance = balRes.balance || {
      waterSuppliedLitres: 283902000,
      waterMeasuredLitres: 201184000,
      waterLostLitres: 82718000,
      lossPercentage: 29.14,
      monitoredPressureStations: 48,
      smartFlowMeters: 142,
      activeCriticalAlerts: 4,
      energyPerM3Kwh: 1.05,
      electricityRateTLPerKwh: 4.81,
      carbonEmissionFactorKg: 0.442,
      preventedMonthlyLossM3: 372231,
      preventedMonthlyEnergyKwh: 390843,
      preventedMonthlyBudgetTL: 1879955,
      preventedMonthlyCarbonKg: 172753,
    };
    appState.districtsData = distRes.districts || [];
    appState.neighborhoods = neighRes.neighborhoods || [];
    appState.leakReports = repRes.reports || [];
    appState.tariffs = tarRes.tariffs || [];
    appState.outages = outRes.outages || [];
    appState.waterQuality = qualRes.samples || [];
    appState.myDbReports = mineRes.reports || [];

    const dbIds = new Set(appState.leakReports.map((r) => r.id));
    const basePoints = (ptsRes.points || []).filter((p) => !dbIds.has(p.id));
    const leakPoints = appState.leakReports.filter((r) => !r.parentReportId).map((r) => ({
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
      categoryType: r.categoryType || 'icme_suyu_hat',
      pipeDiameter: r.pipeDiameter || '',
      afterPhotoUrl: r.afterPhotoUrl || '',
      details: r.description,
      metric: `Aşama ${r.stage || (r.status === 'resolved' ? 4 : r.status === 'reviewing' ? 2 : 1)}/4 · ${r.status === 'resolved' ? 'Çözüldü' : r.status === 'reviewing' ? 'Müdahale / İnceleme' : 'Alındı'}`,
      hasPhoto: r.hasPhoto,
      reportDate: r.createdAt ? r.createdAt.slice(0, 16).replace('T', ' ') : '',
      isDbReport: true,
    }));
    const outagePoints = appState.outages
      .filter((o) => o.Durum !== 'tamamlandi' && o.Lat && o.Lng)
      .map((o) => ({
        id: `outage-${o.KesintiId}`,
        title: `${o.Durum === 'aktif' ? 'Aktif Kesinti' : 'Planlı Kesinti'}: ${o.Baslik}`,
        category: 'outage',
        coordinates: [Number(o.Lat), Number(o.Lng)],
        neighborhood: o.Mahalle,
        district: o.Ilce,
        status: o.Durum === 'aktif' ? 'warning' : 'active',
        details: o.Neden,
        metric: `${o.Baslangic} → ${o.TahminiBitis}${Number(o.TankerDestegi) === 1 ? ' · Su Tankeri Destekli' : ''}`,
      }));
    appState.mapPoints = [...leakPoints, ...outagePoints, ...basePoints];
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
    'SONDAJ_KUYULARI': 'Sondaj Kuyuları',
    'AKPINAR_TERFI': 'Akpınar Terfi',
    'ANA_DEPO_DOLULUK': 'Ana Depo Doluluk',
    'YUNUSEMRE_DMA_04': 'Yunusemre Basınç',
    'MNF_GECE_DEBISI': 'Gece Taban Akışı',
  };

  function renderTelemetryItems(items, connected, simulated = true) {
    const labelEl = document.getElementById('telemetry-ticker-status');
    const pillsEl = document.getElementById('telemetry-ticker-pills');
    if (labelEl) {
      labelEl.textContent = connected
        ? (simulated ? 'Pilot SCADA simülasyonu akıyor' : 'Canlı hat verisi akıyor')
        : 'Güncel şebeke özeti (simülasyon)';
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
      { label: 'SONDAJ_KUYULARI', value: '2.140+ KUYU', status: 'good' },
      { label: 'AKPINAR_TERFI', value: '410 L/sn', status: 'good' },
      { label: 'ANA_DEPO_DOLULUK', value: '%71,4', status: 'good' },
      { label: 'YUNUSEMRE_DMA_04', value: '3,28 bar', status: 'good' },
      { label: 'MNF_GECE_DEBISI', value: '14,2 m³/sa', status: 'warn' },
    ];
    renderTelemetryItems(fallback, false, true);

    if (typeof EventSource !== 'undefined') {
      telemetrySource = new EventSource('api/index.php?route=/stream/telemetry');
      telemetrySource.addEventListener('telemetry', (ev) => {
        try {
          const data = JSON.parse(ev.data);
          if (Array.isArray(data.items) && data.items.length > 0) {
            renderTelemetryItems(data.items, true, Boolean(data.simulated));
          }
        } catch {}
      });
      telemetrySource.onerror = () => {
        renderTelemetryItems(fallback, false, true);
      };
    }
  }

  function renderMyReportsTab(container) {
    const reports = appState.myDbReports || [];
    const STAGE_NAMES = {
      1: '1. İhbar Alındı & Doğrulama',
      2: '2. Saha Ekibi Sevk & Tespit',
      3: '3. Hat İzolasyonu & Onarım',
      4: '4. Basınç Testi & Çözüldü',
    };
    const CAT_NAMES = {
      icme_suyu_hat: 'İçme Suyu Ana Hat',
      bransman: 'Branşman / Sokak Sızıntısı',
      kanalizasyon: 'Kanalizasyon / Tıkanıklık',
      sayac_vana: 'Sayaç / Vana Arızası',
      su_kalitesi: 'Su Kalitesi / Bulanıklık',
    };
    container.innerHTML = `
      <div class="space-y-4 animate-fade-in">
        <div class="card p-5 flex flex-wrap items-center justify-between gap-3">
          <div class="flex items-center gap-3">
            <div class="flex h-10 w-10 items-center justify-center rounded-xl bg-accent-soft text-accent border border-accent-line">
              <i data-lucide="clipboard-list" class="w-5 h-5"></i>
            </div>
            <div>
              <h2 class="text-lg font-semibold text-ink">İhbarlarım &amp; Süreç Takibi</h2>
              <p class="text-xs text-ink-3">Hesabınızla oluşturduğunuz kaçak ve arıza bildirimlerinin 4 aşamalı güncel durumunu izleyin.</p>
            </div>
          </div>
          <button type="button" id="myrep-new-btn" class="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-bad-solid text-white text-xs font-bold cursor-pointer shadow-sm">
            <i data-lucide="plus-circle" class="w-4 h-4"></i>
            <span>Yeni İhbar Oluştur</span>
          </button>
        </div>

        ${reports.length === 0 ? `
          <div class="card p-10 text-center space-y-3">
            <p class="text-sm font-semibold text-ink">Henüz kayıtlı bir ihbarınız yok</p>
            <p class="text-xs text-ink-3 max-w-md mx-auto">Sokakta gördüğünüz bir su kaçağını veya arızayı "Kaçak Bildir" butonuyla gönderdiğinizde tüm 4 aşamayı buradan canlı takip edebilirsiniz.</p>
          </div>
        ` : `
          <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
            ${reports.map((r) => {
              const stg = r.stage || 1;
              return `
                <div class="card p-5 space-y-3">
                  <div class="flex items-start justify-between gap-2">
                    <div>
                      <div class="flex flex-wrap items-center gap-1.5">
                        <span class="px-2.5 py-0.5 rounded-full text-[11px] font-bold ${stg === 4 ? 'bg-ok-soft text-ok border border-ok-line' : 'bg-accent-soft text-accent border border-accent-line'}">Aşama ${stg}/4</span>
                        <span class="px-2 py-0.5 rounded-full text-[11px] bg-surface-2 border border-line text-ink-2">${esc(CAT_NAMES[r.categoryType] || 'İçme Suyu')}</span>
                      </div>
                      <h3 class="text-sm font-bold text-ink mt-1.5">${esc(r.district)} · ${esc(r.neighborhood)}${r.street ? ` (${esc(r.street)})` : ''}</h3>
                    </div>
                    <span class="text-[11px] font-mono text-ink-3">${esc(r.id)}</span>
                  </div>
                  <p class="text-xs text-ink-2 leading-relaxed">${esc(r.description)}</p>
                  <div class="grid grid-cols-4 gap-1">
                    ${[1, 2, 3, 4].map((s) => `<div class="h-1.5 rounded-full ${s <= stg ? (stg === 4 ? 'bg-ok-solid' : 'bg-accent-solid') : 'bg-muted'}"></div>`).join('')}
                  </div>
                  <div class="rounded-xl bg-surface-2 border border-line p-3 text-xs space-y-1">
                    <div class="font-semibold text-ink">${esc(STAGE_NAMES[stg] || '')}</div>
                    ${r.assignedTeam ? `<div class="text-ink-2">Sorumlu Ekip: <strong>${esc(r.assignedTeam)}</strong></div>` : ''}
                    ${r.stageNote ? `<div class="text-ink-2">Saha Notu: ${esc(r.stageNote)}</div>` : ''}
                  </div>
                  ${r.afterPhotoUrl ? `
                    <div class="space-y-1">
                      <span class="text-[11px] font-semibold text-ok">Onarım Sonrası Saha Fotoğrafı:</span>
                      <a href="${esc(r.afterPhotoUrl)}" target="_blank" rel="noreferrer"><img src="${esc(r.afterPhotoUrl)}" class="w-full h-32 object-cover rounded-xl border border-ok-line" /></a>
                    </div>
                  ` : ''}
                  <div class="flex items-center justify-between pt-2 border-t border-line text-[11px] text-ink-3">
                    <span>${esc((r.createdAt || '').slice(0, 16).replace('T', ' '))}</span>
                    <div class="flex items-center gap-2">
                      <button type="button" data-myrep-map-lat="${r.lat}" data-myrep-map-lng="${r.lng}" class="text-accent font-semibold hover:underline cursor-pointer">Haritada Gör</button>
                      ${stg < 4 ? `<button type="button" data-myrep-del="${esc(r.id)}" class="text-bad hover:underline cursor-pointer">İptal Et</button>` : ''}
                    </div>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        `}
      </div>
    `;
    refreshIcons(container);
    document.getElementById('myrep-new-btn')?.addEventListener('click', () => openReportModal());
    container.querySelectorAll('[data-myrep-map-lat]').forEach((b) => {
      b.addEventListener('click', () => {
        appState.focusedCoords = [Number(b.getAttribute('data-myrep-map-lat')), Number(b.getAttribute('data-myrep-map-lng'))];
        setTab('watermap');
      });
    });
    container.querySelectorAll('[data-myrep-del]').forEach((b) => {
      b.addEventListener('click', async () => {
        const id = b.getAttribute('data-myrep-del');
        await apiFetch(`/leak-reports/${encodeURIComponent(id)}`, { method: 'DELETE' }).catch(() => {});
        await loadAndRenderApp();
      });
    });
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
      { id: 'myreports', label: `İhbarlarım${appState.myDbReports.length ? ` (${appState.myDbReports.length})` : ''}`, icon: 'clipboard-list' },
    ];
    if (isMuni) {
      tabs.push({ id: 'cost', label: 'Su Maliyeti', icon: 'calculator' });
      tabs.push({ id: 'admin', label: 'Yönetim', icon: 'shield-check' });
    }
    const activeOutages = (appState.outages || []).filter((o) => o.Durum !== 'tamamlandi');

    const b = appState.balance;
    const lossPct = b.lossPercentage.toFixed(1);
    const measPct = (100 - b.lossPercentage).toFixed(1);
    const theme = getTheme();
    const fullName = appState.session?.user?.fullName || 'Hoş Geldiniz';
    const firstName = fullName.split(/\s+/)[0] || 'Merhaba';
    const initials = fullName.split(/\s+/).map((w) => w[0] || '').join('').slice(0, 2).toUpperCase() || 'SG';

    const roleLabel = isMuni ? 'Belediye Personeli' : 'Vatandaş';
    const topReports = (appState.leakReports || []).filter((r) => !r.parentReportId);
    const openReports = topReports.filter((r) => r.status !== 'resolved');
    const reviewingReports = topReports.filter((r) => r.status === 'reviewing');
    const newReports = openReports.filter((r) => r.status !== 'reviewing');
    const myOpenReports = (appState.myDbReports || []).filter((r) => (r.stage || 1) < 4).length;
    const citizenTabs = tabs.filter((t) => t.id !== 'cost' && t.id !== 'admin');
    const muniTabs = tabs.filter((t) => t.id === 'cost' || t.id === 'admin');
    const navBtn = (t) => `
      <button type="button" data-nav-tab="${t.id}" ${appState.activeTab === t.id ? 'aria-current="page"' : ''}
        class="civic-nav-link flex items-center gap-2 px-3.5 h-12 text-sm font-semibold whitespace-nowrap cursor-pointer">
        <i data-lucide="${t.icon}" class="w-4 h-4"></i>
        <span>${t.label}</span>
      </button>`;

    const heroTiles = isMuni ? `
      <div class="grid grid-cols-2 md:grid-cols-4 gap-3">
        <button type="button" data-nav-tab="admin" class="civic-tile civic-tile-primary cursor-pointer">
          <span class="civic-tile-icon"><i data-lucide="inbox" class="w-5 h-5"></i></span>
          <span class="text-2xl font-extrabold leading-none">${newReports.length}</span>
          <span class="text-[13px] font-semibold">Yeni ihbar · doğrulama bekliyor</span>
        </button>
        <button type="button" data-nav-tab="admin" class="civic-tile cursor-pointer">
          <span class="civic-tile-icon"><i data-lucide="hard-hat" class="w-5 h-5"></i></span>
          <span class="text-2xl font-extrabold leading-none">${reviewingReports.length}</span>
          <span class="text-[13px] font-semibold text-white/90">Sahada müdahale sürüyor</span>
        </button>
        <button type="button" id="hero-outages" class="civic-tile cursor-pointer">
          <span class="civic-tile-icon"><i data-lucide="alert-triangle" class="w-5 h-5"></i></span>
          <span class="text-2xl font-extrabold leading-none">${activeOutages.length}</span>
          <span class="text-[13px] font-semibold text-white/90">Aktif / planlı kesinti</span>
        </button>
        <button type="button" data-nav-tab="cost" class="civic-tile cursor-pointer">
          <span class="civic-tile-icon"><i data-lucide="gauge" class="w-5 h-5"></i></span>
          <span class="text-2xl font-extrabold leading-none">%${lossPct}</span>
          <span class="text-[13px] font-semibold text-white/90">Şebeke kayıp oranı</span>
        </button>
      </div>
    ` : `
      <div class="grid grid-cols-2 md:grid-cols-4 gap-3">
        <button type="button" id="hero-report" class="civic-tile civic-tile-primary cursor-pointer">
          <span class="civic-tile-icon"><i data-lucide="megaphone" class="w-5 h-5"></i></span>
          <span class="text-[15px] font-bold leading-tight">Arıza / Kaçak Bildir</span>
          <span class="text-xs" style="color:#4a5a70">Konum ve fotoğrafla 1 dakikada</span>
        </button>
        <button type="button" id="hero-outages" class="civic-tile cursor-pointer">
          <span class="civic-tile-icon"><i data-lucide="alert-triangle" class="w-5 h-5"></i></span>
          <span class="text-[15px] font-bold leading-tight">Su Kesintileri</span>
          <span class="text-xs text-white/80">${activeOutages.length ? `${activeOutages.length} aktif / planlı duyuru` : 'Şu an duyuru yok'}</span>
        </button>
        <button type="button" data-nav-tab="myreports" class="civic-tile cursor-pointer">
          <span class="civic-tile-icon"><i data-lucide="clipboard-check" class="w-5 h-5"></i></span>
          <span class="text-[15px] font-bold leading-tight">Başvurumu Takip Et</span>
          <span class="text-xs text-white/80">${myOpenReports ? `${myOpenReports} başvurunuz işlemde` : 'Bildirimlerinizin durumu'}</span>
        </button>
        <button type="button" data-nav-tab="aquaguard" class="civic-tile cursor-pointer">
          <span class="civic-tile-icon"><i data-lucide="home" class="w-5 h-5"></i></span>
          <span class="text-[15px] font-bold leading-tight">Evimin Tüketimi</span>
          <span class="text-xs text-white/80">Gizli sızıntıyı fatura gelmeden gör</span>
        </button>
      </div>
    `;

    root.innerHTML = `
      <div class="min-h-screen bg-canvas text-ink flex flex-col relative overflow-x-clip">
        <a href="#module-container" class="sr-only focus:not-sr-only focus:absolute focus:z-[200] focus:top-2 focus:left-2 focus:px-4 focus:py-2 focus:rounded-lg focus:bg-surface focus:text-ink focus:shadow-float">İçeriğe geç</a>

        <!-- Üst bilgi şeridi -->
        <div class="civic-topbar text-xs">
          <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-9 flex items-center justify-between gap-3">
            <div class="flex items-center gap-2 min-w-0">
              <i data-lucide="landmark" class="w-3.5 h-3.5 shrink-0 text-[color:var(--brand-gold)]"></i>
              <span class="truncate"><span class="font-semibold text-white">Manisa Ortak Su Hizmetleri Platformu</span><span class="hidden md:inline"> · Vatandaş ve belediye ekipleri için tek kanal</span></span>
            </div>
            <div class="flex items-center gap-4 shrink-0">
              <span class="hidden sm:inline-flex items-center gap-1.5"><i data-lucide="phone" class="w-3.5 h-3.5"></i>Su Arıza Hattı <strong class="text-white">185</strong></span>
              <button type="button" id="hdr-theme" class="inline-flex items-center gap-1.5 cursor-pointer" title="Görünüm temasını değiştir">
                <i data-lucide="${theme === 'dark' ? 'sun' : 'moon'}" class="w-3.5 h-3.5"></i>
                <span class="hidden sm:inline">${theme === 'dark' ? 'Açık görünüm' : 'Koyu görünüm'}</span>
              </button>
            </div>
          </div>
        </div>

        <header class="sticky top-0 z-50 bg-surface border-b border-line shadow-soft">
          <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div class="flex items-center justify-between h-16 gap-3">
              <button type="button" id="hdr-home" class="flex items-center gap-3 text-left shrink-0 cursor-pointer">
                <span class="civic-brand-mark flex h-10 w-10 items-center justify-center rounded-xl">
                  <i data-lucide="droplets" class="w-5 h-5"></i>
                </span>
                <span>
                  <span class="block font-display text-lg sm:text-xl font-extrabold leading-tight text-ink">SuyumGüvende</span>
                  <span class="hidden sm:block text-xs text-ink-3">Manisa Akıllı Su Hizmetleri</span>
                </span>
              </button>

              <div class="flex items-center gap-2 sm:gap-3">
                <button type="button" id="hdr-report" class="flex items-center gap-2 px-3.5 sm:px-4 h-10 rounded-lg text-sm font-bold bg-bad-solid bg-bad-solid-hover text-white shadow-soft transition-colors cursor-pointer">
                  <i data-lucide="megaphone" class="w-4 h-4"></i>
                  <span class="hidden sm:inline">Arıza / Kaçak Bildir</span>
                  <span class="sm:hidden">Bildir</span>
                </button>
                <div class="flex items-center gap-2 pl-2 sm:pl-3 border-l border-line">
                  <span class="hidden md:flex items-center gap-2.5">
                    <span class="flex h-9 w-9 items-center justify-center rounded-full ${isMuni ? 'bg-accent-solid text-white' : 'bg-accent-soft text-accent'} text-xs font-bold">${esc(initials)}</span>
                    <span class="leading-tight">
                      <span class="block text-sm font-semibold text-ink max-w-[11rem] truncate">${esc(fullName)}</span>
                      <span class="flex items-center gap-1 text-[11px] font-semibold ${isMuni ? 'text-accent' : 'text-ok'}">
                        <i data-lucide="${isMuni ? 'badge-check' : 'user'}" class="w-3 h-3"></i>${roleLabel}
                      </span>
                    </span>
                  </span>
                  <button type="button" id="hdr-logout" class="flex items-center gap-1.5 h-10 px-3 rounded-lg border border-line bg-surface text-ink-2 hover:bg-surface-2 text-sm font-semibold transition-colors cursor-pointer" title="Çıkış Yap">
                    <i data-lucide="log-out" class="w-4 h-4"></i>
                    <span class="hidden lg:inline">Çıkış</span>
                  </button>
                </div>
              </div>
            </div>
          </div>

          <nav aria-label="Ana menü" class="border-t border-line">
            <div class="max-w-7xl mx-auto px-2 sm:px-4 lg:px-6 flex items-stretch overflow-x-auto no-scrollbar">
              ${citizenTabs.map(navBtn).join('')}
              ${muniTabs.length ? `
                <span class="flex items-center pl-3 pr-1 ml-1 border-l border-line text-[11px] font-bold uppercase tracking-wider text-ink-3 whitespace-nowrap">Belediye</span>
                ${muniTabs.map(navBtn).join('')}
              ` : ''}
            </div>
          </nav>
        </header>

        <!-- Karşılama bandı -->
        <section class="civic-hero">
          <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-7 sm:py-8">
            <div class="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
              <div class="lg:col-span-8 space-y-5">
                <div class="space-y-1.5">
                  <p class="civic-hero-eyebrow text-[11px] font-bold uppercase">${isMuni ? 'Belediye Operasyon Özeti' : 'Vatandaş Hizmetleri'}</p>
                  <h1 class="font-display text-2xl sm:text-[28px] font-extrabold leading-tight text-white">
                    ${isMuni ? `Hoş geldiniz, ${esc(fullName)}` : `Merhaba ${esc(firstName)}, size nasıl yardımcı olabiliriz?`}
                  </h1>
                  <p class="text-sm text-white/80 max-w-2xl">
                    ${isMuni
                      ? 'Vatandaş bildirimleri, saha müdahaleleri ve şebeke durumu tek ekranda. Kartlara tıklayarak ilgili işleme geçebilirsiniz.'
                      : "Manisa'daki su hizmetlerine tek noktadan ulaşın: arıza bildirin, kesintileri takip edin, başvurunuzun hangi aşamada olduğunu görün."}
                  </p>
                </div>
                ${heroTiles}
              </div>

              <aside class="lg:col-span-4 rounded-xl bg-surface text-ink border border-line shadow-float p-5 space-y-3.5">
                <div class="flex items-center justify-between gap-2">
                  <div>
                    <p class="text-[11px] font-bold uppercase tracking-wider text-ink-3">Manisa Su Dengesi</p>
                    <p class="text-sm font-semibold text-ink">Verilen suyun nereye gittiği</p>
                  </div>
                  <span class="flex h-9 w-9 items-center justify-center rounded-lg bg-accent-soft text-accent"><i data-lucide="activity" class="w-4 h-4"></i></span>
                </div>
                <div class="flex h-3 overflow-hidden rounded-full bg-muted" role="img" aria-label="Suyun yüzde ${measPct}'i aboneye ulaşıyor, yüzde ${lossPct}'i kayboluyor">
                  <div class="h-full bg-accent-solid" style="width:${100 - b.lossPercentage}%"></div>
                  <div class="h-full bg-bad-solid" style="width:${b.lossPercentage}%"></div>
                </div>
                <dl class="divide-y divide-[color:var(--line)] rounded-lg border border-line text-sm">
                  <div class="flex items-center justify-between gap-3 px-3 py-2">
                    <dt class="flex items-center gap-2 whitespace-nowrap text-ink-2"><span class="h-2.5 w-2.5 rounded-sm bg-muted border border-line-strong"></span>Verilen</dt>
                    <dd class="font-bold text-ink whitespace-nowrap">${formatLitresShort(b.waterSuppliedLitres)}</dd>
                  </div>
                  <div class="flex items-center justify-between gap-3 px-3 py-2">
                    <dt class="flex items-center gap-2 whitespace-nowrap text-ink-2"><span class="h-2.5 w-2.5 rounded-sm bg-accent-solid"></span>Ulaşan <span class="text-xs text-ink-3">%${measPct}</span></dt>
                    <dd class="font-bold text-accent whitespace-nowrap">${formatLitresShort(b.waterMeasuredLitres)}</dd>
                  </div>
                  <div class="flex items-center justify-between gap-3 px-3 py-2 bg-bad-soft rounded-b-lg">
                    <dt class="flex items-center gap-2 whitespace-nowrap text-bad font-semibold"><span class="h-2.5 w-2.5 rounded-sm bg-bad-solid"></span>Kayıp <span class="text-xs">%${lossPct}</span></dt>
                    <dd class="font-bold text-bad whitespace-nowrap">${formatLitresShort(b.waterLostLitres)}</dd>
                  </div>
                </dl>
                <button type="button" id="hdr-toggle-details" aria-expanded="${appState.showSummaryDetails}"
                  class="w-full inline-flex items-center justify-center gap-1.5 h-9 rounded-lg border border-line bg-surface hover:bg-surface-2 text-xs font-semibold text-ink-2 cursor-pointer transition-colors">
                  <i data-lucide="${appState.showSummaryDetails ? 'chevron-up' : 'chevron-down'}" class="w-3.5 h-3.5 text-accent"></i>
                  <span>${appState.showSummaryDetails ? 'Detayları gizle' : 'Enerji, karbon ve canlı hat durumu'}</span>
                </button>
              </aside>
            </div>

            ${appState.showSummaryDetails ? `
              <div class="mt-5 rounded-xl bg-surface text-ink border border-line shadow-float p-4 space-y-3 animate-fade-in">
                <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div class="flex items-center gap-3 rounded-lg border border-line bg-surface-2 p-3.5">
                    <div class="shrink-0 flex h-9 w-9 items-center justify-center rounded-lg bg-accent-soft text-accent"><i data-lucide="zap" class="w-4 h-4"></i></div>
                    <div>
                      <p class="text-[11px] text-ink-3">Kurtarılan aylık enerji</p>
                      <p class="text-sm font-bold text-ink">${b.preventedMonthlyEnergyKwh.toLocaleString('tr-TR')} <span class="text-[11px] font-normal text-ink-3">kWh</span></p>
                    </div>
                  </div>
                  <div class="flex items-center gap-3 rounded-lg border border-line bg-surface-2 p-3.5">
                    <div class="shrink-0 flex h-9 w-9 items-center justify-center rounded-lg bg-warn-soft text-warn"><i data-lucide="wallet" class="w-4 h-4"></i></div>
                    <div>
                      <p class="text-[11px] text-ink-3">Aylık bütçe kazancı</p>
                      <p class="text-sm font-bold text-ink">${formatCurrencyShort(b.preventedMonthlyBudgetTL)} <span class="text-[11px] font-normal text-ink-3">/ ay</span></p>
                    </div>
                  </div>
                  <div class="flex items-center gap-3 rounded-lg border border-line bg-surface-2 p-3.5">
                    <div class="shrink-0 flex h-9 w-9 items-center justify-center rounded-lg bg-ok-soft text-ok"><i data-lucide="leaf" class="w-4 h-4"></i></div>
                    <div>
                      <p class="text-[11px] text-ink-3">Önlenen karbon salımı</p>
                      <p class="text-sm font-bold text-ok">${b.preventedMonthlyCarbonKg.toLocaleString('tr-TR')} <span class="text-[11px] font-normal text-ink-3">kg CO₂e</span></p>
                    </div>
                  </div>
                </div>
                <div id="telemetry-bar" class="flex flex-wrap items-center justify-between gap-2 pt-1">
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

        ${activeOutages.length ? `
          <section id="outage-banner" class="scroll-mt-32 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 pt-5">
            <div class="rounded-xl border border-warn-line border-l-4 border-l-warn-solid bg-warn-soft px-4 py-3 text-sm space-y-2.5" role="region" aria-label="Su kesintisi duyuruları">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <div class="flex items-center gap-2.5 text-warn font-bold min-w-0">
                  <i data-lucide="alert-triangle" class="w-4 h-4 shrink-0"></i>
                  <span>Duyuru: ${activeOutages.length} aktif / planlı su kesintisi</span>
                  <span class="hidden md:inline text-ink-2 font-normal truncate">— ${esc(activeOutages[0].Ilce)} / ${esc(activeOutages[0].Mahalle)}: ${esc(activeOutages[0].Baslik)} (${esc(activeOutages[0].TahminiBitis)})</span>
                </div>
                <button type="button" id="hdr-toggle-outages" aria-expanded="${appState.showOutagesList}" class="px-3 h-8 rounded-lg bg-surface border border-line text-xs font-semibold text-ink hover:bg-surface-2 cursor-pointer">
                  ${appState.showOutagesList ? 'Gizle' : 'Tüm kesintileri gör'}
                </button>
              </div>
              ${appState.showOutagesList ? `
                <div class="grid grid-cols-1 md:grid-cols-3 gap-2 pt-1 text-xs">
                  ${activeOutages.map((o) => `
                    <div class="rounded-lg bg-surface border border-line p-3 space-y-1">
                      <div class="flex items-center justify-between gap-2">
                        <strong class="text-ink">${esc(o.Ilce)} · ${esc(o.Mahalle)}</strong>
                        <span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${o.Durum === 'aktif' ? 'bg-bad-soft text-bad' : 'bg-info-soft text-info'}">${o.Durum === 'aktif' ? 'Aktif' : 'Planlı'}</span>
                      </div>
                      <div class="font-medium text-ink-2">${esc(o.Baslik)}</div>
                      <div class="text-[11px] text-ink-3">${esc(o.Baslangic)} → ${esc(o.TahminiBitis)}${Number(o.TankerDestegi) === 1 ? ' · Su tankeri destekli' : ''}</div>
                    </div>
                  `).join('')}
                </div>
              ` : ''}
            </div>
          </section>
        ` : ''}

        <main class="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6">
          <div id="module-container" tabindex="-1"></div>

          <!-- Vatandaş ↔ Belediye ortak süreç -->
          <section class="mt-14 pt-10 border-t border-line space-y-8" aria-labelledby="process-title">
            <div class="max-w-2xl">
              <p class="text-[11px] font-bold uppercase tracking-wider text-accent">Birlikte çalışan şehir</p>
              <h2 id="process-title" class="font-display mt-1 text-2xl font-extrabold text-ink">Bildiriminiz nasıl çözülüyor?</h2>
              <p class="mt-1 text-sm text-ink-3">Vatandaşın bildirimi ile belediye ekibinin müdahalesi aynı ekranda buluşur; her adımı şeffaf şekilde takip edebilirsiniz.</p>
            </div>
            <ol class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <li class="card p-5 space-y-2">
                <div class="flex items-center justify-between"><span class="civic-step-num">1</span><span class="text-[11px] font-semibold text-ok">Vatandaş</span></div>
                <h3 class="text-[15px] font-bold text-ink">Bildirim yapılır</h3>
                <p class="text-xs text-ink-3 leading-relaxed">Sokaktaki kaçak veya arıza konum ve fotoğrafla haritadan iletilir.</p>
              </li>
              <li class="card p-5 space-y-2">
                <div class="flex items-center justify-between"><span class="civic-step-num">2</span><span class="text-[11px] font-semibold text-accent">Belediye</span></div>
                <h3 class="text-[15px] font-bold text-ink">Doğrulanır ve ekip atanır</h3>
                <p class="text-xs text-ink-3 leading-relaxed">Bildirim incelenir, öncelik belirlenir ve en yakın saha ekibi yönlendirilir.</p>
              </li>
              <li class="card p-5 space-y-2">
                <div class="flex items-center justify-between"><span class="civic-step-num">3</span><span class="text-[11px] font-semibold text-accent">Saha ekibi</span></div>
                <h3 class="text-[15px] font-bold text-ink">Onarım yapılır</h3>
                <p class="text-xs text-ink-3 leading-relaxed">Hat izole edilir, onarılır; gerekirse kesinti duyurusu yayınlanır.</p>
              </li>
              <li class="card p-5 space-y-2">
                <div class="flex items-center justify-between"><span class="civic-step-num">4</span><span class="text-[11px] font-semibold text-ok">Herkes</span></div>
                <h3 class="text-[15px] font-bold text-ink">Sonuç paylaşılır</h3>
                <p class="text-xs text-ink-3 leading-relaxed">Çözüm fotoğrafı ve notu eklenir; başvuru sahibi durumu "İhbarlarım"da görür.</p>
              </li>
            </ol>

            <div>
              <h2 class="text-lg font-bold text-ink mb-3">Hizmetler</h2>
              <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <button type="button" data-nav-tab="watermap" class="card card-interactive text-left p-5 cursor-pointer group flex gap-3.5">
                  <span class="shrink-0 flex h-10 w-10 items-center justify-center rounded-lg bg-bad-soft text-bad"><i data-lucide="map-pin" class="w-5 h-5"></i></span>
                  <span>
                    <span class="block text-[15px] font-bold text-ink group-hover:text-accent transition-colors">Su Altyapısı Haritası</span>
                    <span class="mt-1 block text-xs text-ink-3 leading-relaxed">Kaçak, arıza, depo ve çeşme noktalarını mahalle bazında görün.</span>
                  </span>
                </button>
                <button type="button" data-nav-tab="aquaguard" class="card card-interactive text-left p-5 cursor-pointer group flex gap-3.5">
                  <span class="shrink-0 flex h-10 w-10 items-center justify-center rounded-lg bg-accent-soft text-accent"><i data-lucide="home" class="w-5 h-5"></i></span>
                  <span>
                    <span class="block text-[15px] font-bold text-ink group-hover:text-accent transition-colors">Ev ve Sayaç Takibi</span>
                    <span class="mt-1 block text-xs text-ink-3 leading-relaxed">Gece tüketiminden gizli tesisat kaçağını erkenden yakalayın.</span>
                  </span>
                </button>
                <button type="button" data-nav-tab="rainsave" class="card card-interactive text-left p-5 cursor-pointer group flex gap-3.5">
                  <span class="shrink-0 flex h-10 w-10 items-center justify-center rounded-lg bg-ok-soft text-ok"><i data-lucide="cloud-rain" class="w-5 h-5"></i></span>
                  <span>
                    <span class="block text-[15px] font-bold text-ink group-hover:text-accent transition-colors">Yağmur Suyu Hasadı</span>
                    <span class="mt-1 block text-xs text-ink-3 leading-relaxed">Çatınıza göre biriktirebileceğiniz suyu ve tasarrufu hesaplayın.</span>
                  </span>
                </button>
                <button type="button" data-nav-tab="aquacity" class="card card-interactive text-left p-5 cursor-pointer group flex gap-3.5">
                  <span class="shrink-0 flex h-10 w-10 items-center justify-center rounded-lg bg-warn-soft text-warn"><i data-lucide="compass" class="w-5 h-5"></i></span>
                  <span>
                    <span class="block text-[15px] font-bold text-ink group-hover:text-accent transition-colors">17 İlçe Karşılaştırması</span>
                    <span class="mt-1 block text-xs text-ink-3 leading-relaxed">İlçelerin su dengesini ve tasarruf senaryolarını inceleyin.</span>
                  </span>
                </button>
              </div>
            </div>
          </section>
        </main>

        <footer class="civic-footer mt-6">
          <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 grid grid-cols-1 md:grid-cols-3 gap-8 text-sm">
            <div class="space-y-3">
              <div class="flex items-center gap-2.5">
                <span class="civic-brand-mark flex h-9 w-9 items-center justify-center rounded-lg"><i data-lucide="droplets" class="w-4 h-4"></i></span>
                <span class="font-display text-lg font-extrabold text-white">SuyumGüvende</span>
              </div>
              <p class="text-xs leading-relaxed max-w-xs">Manisa'da vatandaşlar ile belediye su ekiplerini aynı bildirim ve bilgilendirme kanalında buluşturan ortak su hizmetleri platformu.</p>
            </div>
            <div>
              <h4 class="text-xs font-bold uppercase tracking-wider mb-3">Hizmetler</h4>
              <ul class="space-y-2 text-xs">
                ${citizenTabs.map((t) => `<li><button type="button" data-nav-tab="${t.id}" class="cursor-pointer">${t.label.replace(/ \(\d+\)$/, '')}</button></li>`).join('')}
              </ul>
            </div>
            <div>
              <h4 class="text-xs font-bold uppercase tracking-wider mb-3">Acil ve İletişim</h4>
              <ul class="space-y-2.5 text-xs">
                <li class="flex items-center gap-2"><i data-lucide="phone" class="w-4 h-4 text-[color:var(--brand-gold)]"></i><span><strong class="text-white">185</strong> · Su arıza hattı (7/24)</span></li>
                <li class="flex items-center gap-2"><i data-lucide="siren" class="w-4 h-4 text-[color:var(--brand-gold)]"></i><span><strong class="text-white">112</strong> · Can ve mal güvenliğini tehdit eden durumlar</span></li>
                <li class="flex items-center gap-2"><i data-lucide="shield-check" class="w-4 h-4 text-[color:var(--brand-gold)]"></i><span>Kişisel verileriniz yalnızca bildirimin çözümü için kullanılır.</span></li>
              </ul>
            </div>
          </div>
          <div class="border-t border-white/10">
            <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 text-[11px] text-white/60 flex flex-wrap justify-between gap-2">
              <span>© ${new Date().getFullYear()} SuyumGüvende · Manisa'nın suyunu birlikte koruyoruz.</span>
              <span>17 ilçe · ${(appState.neighborhoods || []).length || 98} mahalle</span>
            </div>
          </div>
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
    document.getElementById('hdr-toggle-outages')?.addEventListener('click', () => {
      appState.showOutagesList = !appState.showOutagesList;
      renderShell();
    });
    document.getElementById('hdr-logout')?.addEventListener('click', () => {
      if (telemetrySource) { telemetrySource.close(); telemetrySource = null; }
      if (appState.tickerTimer) { clearInterval(appState.tickerTimer); appState.tickerTimer = null; }
      clearSession();
      appState.session = null;
      bootstrap();
    });
    document.getElementById('hdr-report')?.addEventListener('click', () => openReportModal());
    document.getElementById('hero-report')?.addEventListener('click', () => openReportModal());
    document.getElementById('hero-outages')?.addEventListener('click', () => {
      if (!activeOutages.length) {
        setTab('watermap');
        return;
      }
      appState.showOutagesList = true;
      renderShell();
      document.getElementById('outage-banner')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });

    root.querySelectorAll('[data-nav-tab]').forEach((btn) => {
      btn.addEventListener('click', () => setTab(btn.getAttribute('data-nav-tab')));
    });

    const mc = document.getElementById('module-container');
    if (appState.activeTab === 'watermap') {
      window.SuyumWaterMap.renderWaterMap(mc, {
        points: appState.mapPoints,
        districtsData: appState.districtsData,
        neighborhoods: appState.neighborhoods,
        waterQuality: appState.waterQuality,
        outages: appState.outages,
        focusedCoords: appState.focusedCoords,
        isMuni,
        onOpenReport: (coords) => openReportModal(null, coords || null),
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
      window.SuyumAquaGuard.renderAquaGuard(mc, { household: appState.household, tariffs: appState.tariffs });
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
      window.SuyumRainSave.renderRainSave(mc, { rainfallMonths: appState.rainfallMonths, tariffs: appState.tariffs });
    } else if (appState.activeTab === 'myreports') {
      renderMyReportsTab(mc);
    } else if (appState.activeTab === 'cost' && isMuni && window.SuyumCost) {
      window.SuyumCost.renderCostModule(mc, { dbRole: appState.session?.dbRole || appState.session?.user?.dbRole });
    } else if (appState.activeTab === 'admin' && isMuni) {
      window.SuyumAdmin.renderAdminPanel(mc, {
        initialReportId: appState.selectedAdminReportId || null,
        dbRole: appState.session?.dbRole || appState.session?.user?.dbRole,
        districtsMeta: appState.districtsData,
        onDataChanged: loadAndRenderApp,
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

  function openReportModal(initialConfirmed = null, initialCoords = null) {
    const modalRoot = document.getElementById('report-modal-root');
    if (!modalRoot) return;
    const photos = [];
    const districtNames = Array.from(new Set(appState.neighborhoods.map((n) => n.district))).sort((a, b) => a.localeCompare(b, 'tr'));
    let selectedDist = districtNames[0] || 'Yunusemre';
    let pinCoords = Array.isArray(initialCoords) && initialCoords.length === 2 ? [Number(initialCoords[0]), Number(initialCoords[1])] : null;
    let submittedInfo = initialConfirmed && initialConfirmed.id ? initialConfirmed : null;
    let submitting = false;
    let modalErr = '';
    let gpsMsg = '';
    let gpsAccuracy = null;   // metre; yalnızca GPS ile alınan konumda dolu
    let gpsWatchId = null;
    let gpsTimer = null;
    let selectedNeigh = null;
    let miniMap = null;
    let miniPin = null;
    let miniAccCircle = null;
    // İki nokta arası yaklaşık mesafe (km)
    const distKm = (aLat, aLng, bLat, bLng) => {
      const dLat = (bLat - aLat) * 111.32;
      const dLng = (bLng - aLng) * 111.32 * Math.cos(((aLat + bLat) / 2) * Math.PI / 180);
      return Math.hypot(dLat, dLng);
    };
    const nearestNeighborhood = (lat, lng) => {
      let best = null;
      let bestDist = Infinity;
      appState.neighborhoods.forEach((n) => {
        const d = distKm(lat, lng, n.coordinates[0], n.coordinates[1]);
        if (d < bestDist) { bestDist = d; best = n; }
      });
      return best ? { ...best, km: bestDist } : null;
    };
    // Kayıtlı Manisa mahallelerinden hiçbirine 15 km'den yakın değilse konum Manisa dışında sayılır
    const MAX_KM_FROM_NEIGH = 15;
    // Bu değerden kötü doğruluk GPS değil, IP/baz istasyonu tahminidir; iğneyi oraya taşımayız
    const MAX_USABLE_ACC = 1500;
    const stopGpsWatch = () => {
      if (gpsWatchId !== null && navigator.geolocation) navigator.geolocation.clearWatch(gpsWatchId);
      if (gpsTimer) clearTimeout(gpsTimer);
      gpsWatchId = null;
      gpsTimer = null;
    };
    const fmtAcc = (m) => (m >= 1000 ? `±${(m / 1000).toFixed(1)} km` : `±${Math.round(m)} m`);
    const QUICK_TAGS = ['Asfalt altı sızıntı', 'Patlak ana boru', 'Sayaç / vana arızası', 'Kanalizasyon taşması'];

    if (pinCoords && appState.neighborhoods.length) {
      // Haritadan seçilen noktaya en yakın mahalleyi otomatik bul
      let best = appState.neighborhoods[0];
      let bestDist = Infinity;
      appState.neighborhoods.forEach((n) => {
        const d = Math.hypot((n.coordinates[0] - pinCoords[0]), (n.coordinates[1] - pinCoords[1]));
        if (d < bestDist) { bestDist = d; best = n; }
      });
      if (best) selectedDist = best.district;
    }

    function destroyMiniMap() {
      if (miniMap) { miniMap.remove(); miniMap = null; miniPin = null; miniAccCircle = null; }
    }

    function initMiniMap(startLat, startLng) {
      destroyMiniMap();
      const mapEl = document.getElementById('rm-mini-map');
      if (!mapEl || !window.L) return;
      miniMap = L.map(mapEl, { center: [startLat, startLng], zoom: gpsAccuracy ? 17 : 14, attributionControl: false });
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png').addTo(miniMap);
      miniPin = L.marker([startLat, startLng], { draggable: true }).addTo(miniMap);
      if (gpsAccuracy) {
        miniAccCircle = L.circle([startLat, startLng], {
          radius: gpsAccuracy, color: '#2dd4bf', weight: 1, fillOpacity: 0.12,
        }).addTo(miniMap);
        miniMap.fitBounds(miniAccCircle.getBounds(), { maxZoom: 18, padding: [10, 10] });
      }
      const updateCoordBadge = (lat, lng) => {
        // Elle düzeltme yapıldı: GPS doğruluk dairesi artık geçerli değil
        if (miniAccCircle) { miniAccCircle.remove(); miniAccCircle = null; }
        gpsAccuracy = null;
        pinCoords = [Number(lat.toFixed(6)), Number(lng.toFixed(6))];
        const badge = document.getElementById('rm-pin-label');
        if (badge) badge.textContent = `Seçili konum: ${pinCoords[0].toFixed(5)}, ${pinCoords[1].toFixed(5)}`;
      };
      miniPin.on('dragend', () => {
        const ll = miniPin.getLatLng();
        updateCoordBadge(ll.lat, ll.lng);
      });
      miniMap.on('click', (ev) => {
        miniPin.setLatLng(ev.latlng);
        updateCoordBadge(ev.latlng.lat, ev.latlng.lng);
      });
      setTimeout(() => miniMap?.invalidateSize(), 120);
    }

    function drawModal() {
      destroyMiniMap();
      const distNeighs = appState.neighborhoods.filter((n) => n.district === selectedDist);
      const firstN = distNeighs[0] || appState.neighborhoods[0] || { name: 'Merkez', district: 'Yunusemre', coordinates: [38.6191, 27.4289] };
      const initLat = pinCoords ? pinCoords[0] : firstN.coordinates[0];
      const initLng = pinCoords ? pinCoords[1] : firstN.coordinates[1];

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
                <button type="button" id="rm-goto-mine" class="px-4 py-2 rounded-xl border border-accent-line bg-accent-soft text-xs font-semibold text-accent cursor-pointer">İhbarlarım</button>
                <button type="button" id="rm-new-report" class="px-4 py-2 rounded-xl border border-line text-xs font-medium text-ink-2 hover:bg-muted cursor-pointer">Yeni İhbar</button>
                <button type="button" id="rm-done-close" class="px-4 py-2 rounded-xl bg-accent-solid text-white text-xs font-semibold cursor-pointer">Kapat</button>
              </div>
            </div>
          </div>
        `;
        refreshIcons(modalRoot);
        document.getElementById('rm-done-close')?.addEventListener('click', () => { modalRoot.innerHTML = ''; });
        document.getElementById('rm-goto-mine')?.addEventListener('click', () => { modalRoot.innerHTML = ''; setTab('myreports'); });
        document.getElementById('rm-new-report')?.addEventListener('click', () => { submittedInfo = null; photos.length = 0; modalErr = ''; drawModal(); });
        return;
      }

      modalRoot.innerHTML = `
        <div class="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4 overflow-y-auto">
          <div class="w-full max-w-xl rounded-2xl border border-line bg-surface overflow-hidden shadow-2xl animate-fade-in my-6">
            <div class="relative h-24 bg-cover bg-center flex items-end p-5" style="background-image: linear-gradient(to top, rgba(10,76,82,0.92), rgba(10,76,82,0.35)), url('public/images/leak-report-bg.jpg');">
              <div class="flex items-center justify-between w-full text-white">
                <div>
                  <span class="inline-flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-0.5 text-[10px] font-semibold text-white/95">ALO 185 · Mahalle Bildirimi</span>
                  <h3 class="font-display text-lg font-semibold mt-0.5">Su Kaçağı veya Arıza Bildir</h3>
                </div>
                <button type="button" id="rm-close" class="p-2 rounded-full bg-black/25 hover:bg-black/45 text-white cursor-pointer"><i data-lucide="x" class="w-4 h-4"></i></button>
              </div>
            </div>
            <div class="p-5 space-y-3.5 max-h-[80vh] overflow-y-auto">
            ${modalErr ? `<div class="rounded-xl border border-bad-line bg-bad-soft px-3.5 py-2 text-xs text-bad">${esc(modalErr)}</div>` : ''}
            <form id="rm-form" class="space-y-3">
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label class="block text-xs font-medium text-ink-2 mb-1">1. İlçe</label>
                  <select id="rm-dist" class="w-full rounded-xl border border-line bg-surface-2 px-3 py-2 text-xs text-ink">
                    ${districtNames.map((d) => `<option value="${esc(d)}" ${d === selectedDist ? 'selected' : ''}>${esc(d)}</option>`).join('')}
                  </select>
                </div>
                <div>
                  <label class="block text-xs font-medium text-ink-2 mb-1">2. Mahalle</label>
                  <select id="rm-neigh" class="w-full rounded-xl border border-line bg-surface-2 px-3 py-2 text-xs text-ink">
                    ${distNeighs.map((n) => `<option value="${esc(n.name)}" data-dist="${esc(n.district)}" data-lat="${n.coordinates[0]}" data-lng="${n.coordinates[1]}" ${n.name === selectedNeigh ? 'selected' : ''}>${esc(n.name)}</option>`).join('')}
                  </select>
                </div>
              </div>

              <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label class="block text-xs font-medium text-ink-2 mb-1">Arıza Türü</label>
                  <select id="rm-cattype" class="w-full rounded-xl border border-line bg-surface-2 px-3 py-2 text-xs text-ink">
                    <option value="icme_suyu_hat">İçme Suyu Ana Hat Patlağı</option>
                    <option value="bransman">Branşman / Sokak Sızıntısı</option>
                    <option value="kanalizasyon">Kanalizasyon / Tıkanıklık</option>
                    <option value="sayac_vana">Sayaç / Vana Arızası</option>
                    <option value="su_kalitesi">Su Kalitesi / Bulanıklık</option>
                  </select>
                </div>
                <div>
                  <label class="block text-xs font-medium text-ink-2 mb-1">Önem Derecesi</label>
                  <select id="rm-severity" class="w-full rounded-xl border border-line bg-surface-2 px-3 py-2 text-xs text-ink">
                    <option value="high">Yüksek (Acil — 45 dk SLA)</option>
                    <option value="medium" selected>Orta</option>
                    <option value="low">Düşük</option>
                  </select>
                </div>
              </div>

              <div class="flex items-center justify-between gap-2">
                <input id="rm-street" type="text" placeholder="Sokak / Kapı No / Tarif" class="flex-1 rounded-xl border border-line bg-surface-2 px-3 py-2 text-xs text-ink" />
                <button type="button" id="rm-gps" class="px-3 py-2 rounded-xl border border-accent-line bg-accent-soft text-accent text-xs font-semibold shrink-0 cursor-pointer">
                  ${gpsAccuracy ? `GPS Alındı ✓ (${fmtAcc(gpsAccuracy)})` : 'Konumumu Al'}
                </button>
              </div>
              ${gpsMsg ? `<p class="text-[11px] text-warn">${esc(gpsMsg)}</p>` : ''}

              <!-- Haritadan Tam Nokta Seçici -->
              <div class="space-y-1">
                <div class="flex items-center justify-between text-[11px] text-ink-3">
                  <span>Haritaya tıklayarak veya iğneyi sürükleyerek tam noktayı seçin:</span>
                  <span id="rm-pin-label" class="font-mono text-accent">${initLat.toFixed(5)}, ${initLng.toFixed(5)}</span>
                </div>
                <div id="rm-mini-map" class="w-full h-36 rounded-xl border border-line overflow-hidden"></div>
              </div>

              <div>
                <div class="flex flex-wrap gap-1.5 mb-1.5">
                  ${QUICK_TAGS.map((t) => `<button type="button" data-qtag="${esc(t)}" class="px-2 py-0.5 rounded-md border border-line bg-surface-2 text-[11px] text-ink-2 hover:bg-muted cursor-pointer">+ ${esc(t)}</button>`).join('')}
                </div>
                <textarea id="rm-desc" rows="2" required placeholder="Sızıntı veya arıza hakkında kısa bilgi..." class="w-full rounded-xl border border-line bg-surface-2 px-3 py-2 text-xs text-ink"></textarea>
              </div>
              <div>
                <div class="flex items-center justify-between mb-1">
                  <label class="text-xs font-medium text-ink-2">Fotoğraf Ekle (En fazla 3)</label>
                  <span id="rm-photo-count" class="text-[11px] font-semibold text-ink-3">${photos.length}/3 fotoğraf</span>
                </div>
                <label id="rm-dropzone" for="rm-photos"
                  class="flex items-center justify-center gap-3 rounded-xl border-2 border-dashed border-line bg-surface-2 px-4 py-3 cursor-pointer transition-all hover:border-accent-line hover:bg-accent-soft">
                  <input id="rm-photos" type="file" accept="image/*" multiple class="hidden" />
                  <i data-lucide="image-plus" class="w-5 h-5 text-accent"></i>
                  <span class="text-xs font-medium text-ink-2">Fotoğraf seçmek için tıklayın veya sürükleyin (JPG/PNG/WebP)</span>
                </label>
                <div id="rm-photo-previews" class="${photos.length ? 'grid grid-cols-3 gap-2.5 mt-2' : 'hidden'}"></div>
              </div>
              <div class="flex justify-end gap-2 pt-2">
                <button type="button" id="rm-cancel" class="px-4 py-2 rounded-full border border-line bg-surface-2 text-xs font-semibold text-ink-2 hover:text-ink cursor-pointer">Vazgeç</button>
                <button type="submit" id="rm-submit-btn" ${submitting ? 'disabled' : ''} class="flex items-center gap-1.5 px-5 py-2 rounded-full bg-bad-solid hover:bg-bad-solid-hover text-white text-xs font-bold cursor-pointer shadow-sm disabled:opacity-50">
                  <i data-lucide="send" class="w-3.5 h-3.5"></i>
                  <span>${submitting ? 'Gönderiliyor…' : 'İhbarı Gönder'}</span>
                </button>
              </div>
            </form>
            </div>
          </div>
        </div>
      `;
      refreshIcons(modalRoot);
      bindModalEvents();
      initMiniMap(initLat, initLng);
    }

    function bindModalEvents() {
      const close = () => { stopGpsWatch(); destroyMiniMap(); modalRoot.innerHTML = ''; };
      document.getElementById('rm-close')?.addEventListener('click', close);
      document.getElementById('rm-cancel')?.addEventListener('click', close);

      document.getElementById('rm-dist')?.addEventListener('change', (e) => {
        selectedDist = e.target.value;
        selectedNeigh = null;
        pinCoords = null;
        gpsAccuracy = null;
        drawModal();
      });
      document.getElementById('rm-neigh')?.addEventListener('change', (e) => {
        const opt = e.target.options[e.target.selectedIndex];
        const lat = Number(opt?.getAttribute('data-lat') || 38.6191);
        const lng = Number(opt?.getAttribute('data-lng') || 27.4289);
        selectedNeigh = e.target.value;
        pinCoords = [lat, lng];
        gpsAccuracy = null;
        if (miniAccCircle) { miniAccCircle.remove(); miniAccCircle = null; }
        if (miniMap && miniPin) {
          miniPin.setLatLng([lat, lng]);
          miniMap.setView([lat, lng], 14);
          const badge = document.getElementById('rm-pin-label');
          if (badge) badge.textContent = `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
        }
      });

      modalRoot.querySelectorAll('[data-qtag]').forEach((b) => {
        b.addEventListener('click', () => {
          const ta = document.getElementById('rm-desc');
          const tag = b.getAttribute('data-qtag');
          ta.value = ta.value ? `${ta.value}, ${tag}` : tag;
        });
      });

      document.getElementById('rm-gps')?.addEventListener('click', () => {
        if (!navigator.geolocation) {
          gpsMsg = 'Tarayıcınız GPS konum servisini desteklemiyor; haritadan elle seçebilirsiniz.';
          drawModal();
          return;
        }
        if (gpsWatchId !== null) return; // zaten ölçüm sürüyor
        if (!window.isSecureContext) {
          gpsMsg = 'Konum yalnızca HTTPS veya localhost üzerinden alınabilir; lütfen haritadan işaretleyin.';
          drawModal();
          return;
        }
        const btn = document.getElementById('rm-gps');
        if (btn) { btn.textContent = 'Konum aranıyor…'; btn.disabled = true; }

        // Tek seferlik getCurrentPosition çoğu zaman ilk (kaba, önbellekteki veya IP tabanlı)
        // sonucu döndürür. Bunun yerine birkaç saniye boyunca yüksek doğruluklu ölçümleri
        // izleyip en iyisini (en küçük hata yarıçapı) seçiyoruz.
        const TARGET_ACC = 25;     // metre — bu kadar iyiyse hemen bitir
        const MAX_WAIT = 15000;    // ms
        let best = null;

        const finish = (err) => {
          stopGpsWatch();
          if (!best) {
            gpsMsg = err && err.code === 1
              ? 'Konum izni reddedildi. Tarayıcı adres çubuğundaki kilit simgesinden izin verebilir veya haritadan nokta seçebilirsiniz.'
              : 'GPS konumu alınamadı. Lütfen haritadan elle işaretleyin.';
            gpsAccuracy = null;
            drawModal();
            return;
          }
          const { latitude: lat, longitude: lng, accuracy } = best.coords;
          const near = nearestNeighborhood(lat, lng);
          const outside = !near || near.km > MAX_KM_FROM_NEIGH;
          if (outside || accuracy > MAX_USABLE_ACC) {
            gpsAccuracy = null;
            gpsMsg = (outside
              ? `Cihazınızın bildirdiği konum Manisa dışında görünüyor (${lat.toFixed(4)}, ${lng.toFixed(4)}, ${fmtAcc(accuracy)}). `
              : `Konum çok düşük hassasiyetle alındı (${fmtAcc(accuracy)}). `)
              + 'Bilgisayarlarda konum genellikle GPS ile değil internet (IP/Wi-Fi) üzerinden tahmin edilir. Lütfen ilçe/mahalleyi seçip haritadan doğru noktayı işaretleyin veya telefondan GPS açık şekilde deneyin.';
            drawModal();
            return;
          }
          pinCoords = [Number(lat.toFixed(6)), Number(lng.toFixed(6))];
          gpsAccuracy = accuracy;
          if (near) { selectedDist = near.district; selectedNeigh = near.name; }
          gpsMsg = accuracy > 150
            ? `Konum düşük hassasiyetle alındı (${fmtAcc(accuracy)}). İğneyi sürükleyerek tam noktayı düzeltin; telefonda konum servisini (GPS) açmak doğruluğu artırır.`
            : '';
          drawModal();
          const badge = document.getElementById('rm-pin-label');
          if (badge) badge.textContent = `GPS: ${pinCoords[0].toFixed(5)}, ${pinCoords[1].toFixed(5)} (${fmtAcc(accuracy)})`;
        };

        gpsWatchId = navigator.geolocation.watchPosition(
          (pos) => {
            if (!best || pos.coords.accuracy < best.coords.accuracy) best = pos;
            const b = document.getElementById('rm-gps');
            if (b) b.textContent = `Aranıyor… ${fmtAcc(best.coords.accuracy)}`;
            if (best.coords.accuracy <= TARGET_ACC) finish();
          },
          (err) => {
            // İzin reddi kesin hatadır; zaman aşımı vb. durumlarda eldeki en iyi sonucu kullan
            if (err.code === 1 || !best) finish(err);
          },
          { enableHighAccuracy: true, maximumAge: 0, timeout: MAX_WAIT }
        );
        gpsTimer = setTimeout(() => finish(), MAX_WAIT);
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
        box.className = 'grid grid-cols-3 gap-2.5 mt-2';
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
      dz?.addEventListener('dragover', (e) => { e.preventDefault(); dz.classList.add('border-accent-solid', 'bg-accent-soft'); });
      dz?.addEventListener('dragleave', () => { dz.classList.remove('border-accent-solid', 'bg-accent-soft'); });
      dz?.addEventListener('drop', (e) => {
        e.preventDefault();
        dz.classList.remove('border-accent-solid', 'bg-accent-soft');
        if (e.dataTransfer?.files?.length) addFiles(e.dataTransfer.files);
      });

      refreshPhotoPreviews();

      document.getElementById('rm-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (submitting) return;
        const sel = document.getElementById('rm-neigh');
        const opt = sel.options[sel.selectedIndex];
        const submitBtn = document.getElementById('rm-submit-btn');
        submitting = true;
        if (submitBtn) submitBtn.disabled = true;
        const payload = {
          neighborhood: opt.value,
          district: opt.getAttribute('data-dist') || selectedDist,
          lat: pinCoords ? pinCoords[0] : Number(opt.getAttribute('data-lat') || 38.6191),
          lng: pinCoords ? pinCoords[1] : Number(opt.getAttribute('data-lng') || 27.4289),
          street: document.getElementById('rm-street').value.trim(),
          categoryType: document.getElementById('rm-cattype').value,
          severity: document.getElementById('rm-severity').value,
          description: document.getElementById('rm-desc').value.trim(),
          photos,
        };
        try {
          const res = await apiFetch('/leak-reports', { method: 'POST', body: JSON.stringify(payload) });
          const nextMy = [{ id: res.report.id, deleteToken: res.deleteToken, neighborhood: payload.neighborhood, description: payload.description }, ...loadMyReports()];
          saveMyReports(nextMy);
          const confirmObj = { id: res.report.id, neighborhood: payload.neighborhood };
          destroyMiniMap();
          await loadAndRenderApp();
          openReportModal(confirmObj);
        } catch (err) {
          submitting = false;
          modalErr = 'İhbar gönderilemedi: ' + (err.message || 'Bilinmeyen hata');
          drawModal();
        }
      });
    }

    drawModal();
  }

  bootstrap();
})();
