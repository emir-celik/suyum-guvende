(() => {
  const { apiFetch, esc, formatNum, normalizeKey, refreshIcons, getChartOptions } = window.SuyumApi;

  const MANISA_BOUNDS = [
    [38.05, 26.85],
    [39.42, 29.20],
  ];

  const MAP_CATEGORIES = [
    { id: 'all', label: 'Tümü', icon: 'layers' },
    { id: 'reservoir', label: 'Su Depoları', icon: 'building' },
    { id: 'fountain', label: 'Çeşmeler', icon: 'waves' },
    { id: 'leak', label: 'Kaçaklar', icon: 'alert-triangle' },
    { id: 'maintenance', label: 'Arızalar', icon: 'wrench' },
    { id: 'rainwater', label: 'Yağmur Suyu', icon: 'cloud-rain' },
    { id: 'outage', label: 'Su Kesintileri', icon: 'ban' },
  ];

  let mapInstance = null;
  let geoCache = null;
  let districtTrendChart = null;

  async function loadGeoLayers() {
    if (geoCache) return geoCache;
    const [mask, districts] = await Promise.all([
      fetch('public/manisa-mask.geojson').then((r) => r.json()).catch(() => null),
      fetch('public/manisa-districts.geojson').then((r) => r.json()).catch(() => null),
    ]);
    geoCache = { mask, districts, neighborhoods: null };
    return geoCache;
  }

  function createCustomIcon(category, status) {
    let glyph = '';
    let ringClass = 'border-accent-line bg-accent-soft';
    let dotBg = 'bg-accent-soft';
    const isAcousticLeak = category === 'leak';

    switch (category) {
      case 'reservoir':
        glyph = `<svg class="w-3.5 h-3.5 text-info" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>`;
        ringClass = 'border-info-line bg-info-soft';
        dotBg = 'bg-info-soft';
        break;
      case 'fountain':
        glyph = `<svg class="w-3.5 h-3.5 text-ok" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z"/></svg>`;
        ringClass = 'border-ok-line bg-ok-soft';
        dotBg = 'bg-ok-soft';
        break;
      case 'leak':
        glyph = `<svg class="w-3.5 h-3.5 text-bad" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>`;
        ringClass = 'border-bad-line bg-bad-soft';
        dotBg = 'bg-bad-solid';
        break;
      case 'maintenance':
        glyph = `<svg class="w-3.5 h-3.5 text-warn" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/></svg>`;
        ringClass = 'border-warn-line bg-warn-soft';
        dotBg = 'bg-warn-solid';
        break;
      case 'rainwater':
        glyph = `<svg class="w-3.5 h-3.5 text-accent" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 16.2A4.5 4.5 0 0 0 17.5 8h-1.8A7 7 0 1 0 4 14.9"/><path d="M16 14v6"/><path d="M8 14v6"/><path d="M12 16v6"/></svg>`;
        ringClass = 'border-accent-line bg-accent-soft';
        dotBg = 'bg-accent-solid';
        break;
      case 'outage':
        glyph = `<svg class="w-3.5 h-3.5 text-bad" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="4.93" y1="4.93" x2="19.07" y2="19.07"/></svg>`;
        ringClass = 'border-bad-line bg-bad-soft';
        dotBg = 'bg-bad-solid';
        break;
    }

    const html = `
      <div class="relative flex items-center justify-center">
        ${isAcousticLeak ? '<span class="absolute -inset-3 rounded-full border-2 border-bad-line opacity-75 pointer-events-none"></span><span class="absolute -inset-6 rounded-full border border-bad-line pointer-events-none"></span>' : ''}
        <div class="w-7 h-7 rounded-lg ${ringClass} border-2 flex items-center justify-center text-ink shadow-sm transition-all duration-300 hover:scale-125 z-10">
          ${glyph}
        </div>
        ${status === 'warning' ? `<span class="absolute -top-1 -right-1 flex h-2.5 w-2.5 z-20"><span class="absolute inline-flex h-full w-full rounded-full ${dotBg} opacity-80"></span><span class="relative inline-flex rounded-full h-2.5 w-2.5 ${dotBg}"></span></span>` : ''}
      </div>
    `;

    return L.divIcon({
      html,
      className: 'custom-leaflet-marker',
      iconSize: [28, 28],
      iconAnchor: [14, 14],
      popupAnchor: [0, -16],
    });
  }

  function createDistrictBadgeIcon(name, pop, isSelected) {
    const popStr = pop >= 1000 ? `${(pop / 1000).toFixed(0)}K` : `${pop}`;
    const html = `
      <div class="cursor-pointer transition-all duration-300 transform hover:scale-110">
        <div class="flex items-center gap-1.5 px-2.5 py-1 rounded-full shadow-sm border transition-all ${
          isSelected
            ? 'bg-accent-solid border-line text-white font-semibold scale-105 ring-2 ring-accent-line'
            : 'bg-surface border-line text-accent hover:bg-muted hover:border-accent-line font-bold'
        }">
          <span class="w-2 h-2 rounded-full ${isSelected ? 'bg-surface' : 'bg-accent-soft'}"></span>
          <span class="text-[11px] tracking-tight whitespace-nowrap">${esc(name)}</span>
          <span class="text-[11px] px-1 rounded-md ${isSelected ? 'bg-accent-solid text-white' : 'bg-muted text-ink-2'}">${popStr}</span>
        </div>
      </div>
    `;
    return L.divIcon({
      html,
      className: 'district-label-pin',
      iconSize: [110, 26],
      iconAnchor: [55, 13],
    });
  }

  function districtTooltipHtml(districtInfo, displayName) {
    return `
      <div style="font-family: inherit; font-size: 11px;">
        <strong style="color: #38bdf8; font-size: 13px;">${esc(displayName)} İlçesi</strong><br/>
        <span style="color: #94a3b8;">Nüfus:</span> <strong style="color: #0ea5e9;">${formatNum(districtInfo?.population || 0)}</strong><br/>
        <span style="color: #94a3b8;">Günlük Tüketim:</span> <strong style="color: #06b6d4;">${districtInfo?.dailyConsumedLitres ? (districtInfo.dailyConsumedLitres / 1000000).toFixed(1) : 0} M Litre</strong><br/>
        <span style="color: #94a3b8;">Kayıp Oranı:</span> <strong style="color: #f43f5e;">%${(districtInfo?.lossPercentage || 15).toFixed(1)}</strong><br/>
        <div style="margin-top: 4px; padding-top: 4px; border-top: 1px solid rgba(148,163,184,0.25); color: #38bdf8; font-weight: 600;">
          İlçeye odaklanmak için tıklayın
        </div>
      </div>
    `;
  }

  function neighborhoodTooltipHtml(p) {
    const hasDemo = typeof p.population === 'number' && typeof p.dailyConsumptionLitres === 'number';
    const isHigh = p.riskLevel === 'high' || (p.activeLeaks || 0) > 0;
    const statusText = (p.activeLeaks ?? 0) > 0 ? `${p.activeLeaks} aktif kaçak` : 'Şebeke normal';
    const statusColor = isHigh ? '#f43f5e' : '#10b981';
    return `
      <div style="font-family: inherit; font-size: 11px;">
        <div style="display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 3px;">
          <strong style="color: #10b981; font-size: 13px;">${esc(p.name)}</strong>
          <span style="font-size: 9px; padding: 1px 6px; border-radius: 6px; background: rgba(56, 189, 248, 0.15); color: #0284c7;">${esc(p.district || '')}</span>
        </div>
        ${hasDemo
          ? `<span style="color: #d97706;">Demo nüfus:</span> <strong>${formatNum(p.population)}</strong><br/><span style="color: #d97706;">Demo tüketim:</span> <strong style="color: #06b6d4;">${((p.dailyConsumptionLitres ?? 0) / 1000000).toFixed(2)} M Litre</strong><br/><div style="margin-top: 4px; padding-top: 4px; border-top: 1px solid rgba(148,163,184,0.25); color: ${statusColor}; font-weight: 700;">${esc(statusText)} · Demo</div>`
          : `<span style="color: #64748b;">Sınır kaynağı: OpenStreetMap</span><br/><span style="color: #d97706;">Bu mahalle için doğrulanmış tüketim verisi yok.</span>`
        }
      </div>
    `;
  }

  const LEAK_STAGES = [
    {
      stage: 1,
      short: 'Alındı',
      title: '1. İhbar Alındı & Doğrulama',
      unit: 'SCADA & Çağrı Komuta Merkezi',
      eta: '0–15 dk',
      icon: 'clipboard-check',
      desc: 'Bildiriminiz kayıt altına alındı. Konum, mahalle hattı ve çevredeki basınç sensörleri kontrol edilerek aciliyet derecesi belirleniyor.',
      checklist: [
        'GPS koordinatı ve şebeke boru hattı eşleştirmesi yapıldı',
        'Aynı bölgeden gelen mükerrer ihbarlar kontrol edildi',
        'Öncelik puanı atanarak ilgili ilçe ekibine iş emri açıldı',
      ],
      citizenNote: 'Bölgede su birikintisi artarsa fotoğraf ekleyerek bildirimi güncelleyebilirsiniz.',
    },
    {
      stage: 2,
      short: 'Ekip Sevk',
      title: '2. Saha Ekibi Sevk & Tespit',
      unit: 'İlçe Arıza & Akustik Tespit Ekibi',
      eta: '15–45 dk',
      icon: 'truck',
      desc: 'MASKİ mobil arıza ekibi olay yerine yönlendirildi. Akustik yer dinleme cihazı ve hat basınç ölçümü ile sızıntının tam kaynağı tespit ediliyor.',
      checklist: [
        'Mobil arıza aracı ve ekipman bölgeye sevk edildi',
        'Akustik dinleme ile yeraltı boru çatlağının tam noktası belirleniyor',
        'Kazı güvenliği için trafik ve çevre emniyet şeridi hazırlanıyor',
      ],
      citizenNote: 'Ekip sahaya ulaştığında güvenlik şeridi çevresinde araç park edilmemesi çalışmayı hızlandırır.',
    },
    {
      stage: 3,
      short: 'Onarım',
      title: '3. Hat İzolasyonu & Onarım',
      unit: 'Ana İsale & Şebeke Bakım Timi',
      eta: '1–3 saat',
      icon: 'wrench',
      desc: 'Arızalı hat bölümündeki vanalar kontrollü olarak kapatıldı. Kazı, hasarlı boru/kelepçe değişimi ve kaynak işlemleri yürütülüyor.',
      checklist: [
        'Bölgesel hat vanaları izole edilerek su kaybı durduruldu',
        'Hasarlı boru hattı / conta sökülüp yeni parça monte ediliyor',
        'Kademeli dolum ile hat içindeki hava tahliye ediliyor',
      ],
      citizenNote: 'Onarım süresince çevredeki sokaklarda geçici basınç düşüşü veya kısa süreli su kesintisi yaşanabilir.',
    },
    {
      stage: 4,
      short: 'Çözüldü',
      title: '4. Basınç Testi & Çözüldü',
      unit: 'Kalite Kontrol & Basınç Test Birimi',
      eta: '15–30 dk',
      icon: 'check-circle-2',
      desc: 'Onarım tamamlandı, şebeke basıncı normal seviyeye çıkarıldı ve sızdırmazlık testi başarıyla geçti. Su akışı normale döndü.',
      checklist: [
        'Hat basınç ve sızdırmazlık testi başarıyla tamamlandı',
        'Şebeke debisi ve gece akış sensörleri normale döndü',
        'Yüzey dolgu/temizlik kaydı açılarak ihbar çözüldü olarak kapatıldı',
      ],
      citizenNote: 'İlk birkaç dakika musluklarda hafif hava veya bulanıklık olabilir; kısa süre akıtmanız yeterlidir.',
    },
  ];

  function buildPopupHtml(point, isMuni) {
    const stg = point.stage || (point.status === 'fixed' ? 4 : 1);
    const stgInfo = LEAK_STAGES[Math.min(3, Math.max(0, stg - 1))];
    const isLeak = point.category === 'leak';
    return `
      <div class="p-1.5 space-y-2.5 min-w-[270px] max-w-[330px] text-ink" id="popup-box-${esc(point.id)}">
        <div class="flex items-start justify-between gap-2 border-b border-line pb-2">
          <span class="font-bold text-sm text-accent leading-snug">${esc(point.title)}</span>
          <span class="text-[10px] px-2 py-0.5 rounded-full bg-surface-2 border border-line text-ink-2 font-semibold whitespace-nowrap shrink-0">
            ${esc(point.district)} · ${esc(point.neighborhood)}
          </span>
        </div>
        <p class="text-xs text-ink-2 leading-relaxed">${esc(point.details)}</p>
        ${(!isLeak && point.metric) ? `<div class="p-2 rounded-lg bg-muted text-xs font-medium text-ok border border-line">${esc(point.metric)}</div>` : ''}
        <div id="popup-photos-${esc(point.id)}" class="hidden grid grid-cols-3 gap-1.5"></div>
        ${isLeak ? `
          <div class="rounded-xl border border-line bg-surface-2 p-3 space-y-2">
            <div class="flex items-center justify-between gap-2 text-xs">
              <span class="font-bold text-ink">${esc(stgInfo.title)}</span>
              <span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${stg === 4 ? 'bg-ok-soft text-ok' : 'bg-accent-soft text-accent'}">${stg}/4</span>
            </div>
            <div class="grid grid-cols-4 gap-1">
              ${LEAK_STAGES.map((item) => `
                <div class="space-y-0.5">
                  <div class="h-1.5 rounded-full ${item.stage <= stg ? (stg === 4 ? 'bg-ok-solid' : 'bg-accent-solid') : 'bg-muted'}"></div>
                  <div class="text-[9px] text-center truncate ${item.stage === stg ? 'text-accent font-bold' : item.stage < stg ? 'text-ok' : 'text-ink-3'}">${item.short}</div>
                </div>
              `).join('')}
            </div>
            <p class="text-[11px] text-ink-2 leading-relaxed">${esc(stgInfo.desc)}</p>
            <div class="flex flex-wrap items-center justify-between gap-1.5 pt-1 border-t border-line text-[10px] text-ink-3">
              <span>Birim: <strong class="text-ink-2">${esc(point.assignedTeam || stgInfo.unit)}</strong></span>
              <span>Süre: <strong class="text-ink-2">${esc(stgInfo.eta)}</strong></span>
            </div>
            ${point.stageNote ? `<div class="rounded-lg bg-surface border border-line px-2 py-1 text-[11px] text-ink-2"><strong>Not:</strong> ${esc(point.stageNote)}</div>` : ''}
            <div class="flex items-center gap-1.5 pt-1">
              <button type="button" id="popup-stages-btn-${esc(point.id)}"
                class="flex-1 py-1.5 px-2.5 rounded-lg bg-accent-solid text-white text-[11px] font-bold cursor-pointer">
                Süreç Detayları (4 Aşama)
              </button>
              ${isMuni && point.isDbReport ? `
                <button type="button" id="popup-admin-btn-${esc(point.id)}"
                  class="py-1.5 px-2.5 rounded-lg border border-line bg-surface text-ink text-[11px] font-semibold cursor-pointer">
                  Yönetimde Aç
                </button>
              ` : ''}
            </div>
          </div>
        ` : ''}
        ${point.reportDate ? `<div class="text-[10px] text-ink-3">Bildirim tarihi: ${esc(point.reportDate)}</div>` : ''}
      </div>
    `;
  }

  function formatLitresPanel(val) {
    if (val >= 1000000) return `${(val / 1000000).toFixed(2)} M L`;
    return `${formatNum(Math.round(val / 1000))} K L`;
  }

  function formatM3Panel(val) {
    return `${formatNum(Math.round(val / 1000))} m³`;
  }

  function renderWaterMap(container, ctx) {
    const { points, districtsData, neighborhoods, waterQuality = [], focusedCoords, isMuni, onOpenReport, onOpenAdminReport, onNavigateAquaCity } = ctx;
    const districtMap = Object.fromEntries(districtsData.map((d) => [normalizeKey(d.key), d]));
    districtsData.forEach((d) => { districtMap[normalizeKey(d.displayName)] = d; });
    const neighMap = Object.fromEntries(neighborhoods.map((n) => [normalizeKey(n.name), n]));

    const params = new URLSearchParams(window.location.search);
    const urlDist = normalizeKey(params.get('district') || '');

    const state = {
      selectedCategory: 'all',
      mapSearch: '',
      searchFeedback: '',
      selectedDistrictKey: (urlDist && districtMap[urlDist]?.key) ? districtMap[urlDist].key : 'yunusemre',
      hoveredDistrictKey: null,
      hoveredNeighborhoodName: null,
      selectedNeighborhoodInfo: null,
      panelTab: 'overview', // overview | neighborhoods | trend
      panelNeighSearch: '',
      showDistrictsLayer: true,
      showNeighborhoodsLayer: true,
      showDistrictBadges: true,
      showDmaPressureLayer: false,
      showLegend: false,
      pickReportPointMode: false,
    };

    if (focusedCoords) {
      const match = neighborhoods.find((n) =>
        Math.abs(n.coordinates[0] - focusedCoords[0]) < 0.002 &&
        Math.abs(n.coordinates[1] - focusedCoords[1]) < 0.002
      );
      if (match) {
        state.selectedNeighborhoodInfo = match;
        const dk = districtMap[normalizeKey(match.district)]?.key;
        if (dk) state.selectedDistrictKey = dk;
      }
    }

    const catCounts = { all: points.length };
    points.forEach((p) => { catCounts[p.category] = (catCounts[p.category] || 0) + 1; });
    const leakCount = points.filter((p) => p.category === 'leak').length;
    const reservoirCount = points.filter((p) => p.category === 'reservoir').length;
    const outageCount = points.filter((p) => p.category === 'outage').length;

    let districtsGeoRef = null;
    let neighGeoRef = null;

    container.innerHTML = `
      <div class="space-y-4 animate-fade-in">
        <!-- ModuleHeader (App.tsx ile birebir) -->
        <div class="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-surface p-4">
          <div class="flex items-center gap-3">
            <div class="flex h-10 w-10 items-center justify-center rounded-xl border border-accent-line bg-accent-soft text-accent shrink-0">
              <i data-lucide="map" class="w-5 h-5"></i>
            </div>
            <div>
              <div class="flex flex-wrap items-center gap-2">
                <h2 class="text-lg font-semibold text-ink">WaterMap — Su Altyapısı Haritası</h2>
                <span class="rounded-full border border-line bg-surface-2 px-2.5 py-0.5 text-[11px] font-medium text-ink-2">Örnek harita verisi</span>
                <span class="rounded-md border border-line bg-muted px-2 py-0.5 text-[11px] font-medium text-ink-2">OpenStreetMap sınırları</span>
              </div>
              <p class="text-xs text-ink-3 mt-0.5">Manisa'daki su depoları, çeşmeler, kaçak bildirimleri, arızalar ve planlı kesintiler tek haritada.</p>
            </div>
          </div>
          ${focusedCoords ? `<button type="button" id="wm-reset-focus" class="text-xs px-3 py-2 rounded-lg bg-muted text-ink hover:bg-muted border border-line cursor-pointer">Merkez görünüme dön</button>` : ''}
        </div>

        <!-- MapToolbar (MapToolbar.tsx ile birebir) -->
        <div class="flex flex-wrap items-center justify-between gap-3 card p-4 rounded-xl border border-line shadow-sm">
          <form id="wm-search-form" class="flex w-full sm:w-auto gap-2">
            <div class="flex items-center gap-2 bg-surface-2 rounded-lg border border-line px-3 min-w-0 flex-1 sm:w-64">
              <i data-lucide="search" class="w-4 h-4 text-accent shrink-0"></i>
              <input id="wm-search-input" aria-label="İlçe veya mahalle ara" placeholder="İlçe veya mahalle ara"
                class="bg-transparent py-2 text-xs text-ink outline-none w-full min-w-0" />
            </div>
            <button type="submit" class="px-3 rounded-lg bg-accent-solid text-white text-xs font-bold cursor-pointer">Ara</button>
            <button type="button" id="wm-locate-btn" aria-label="Konumuma git" title="Konumuma git" class="px-3 rounded-lg border border-line text-ink hover:bg-muted cursor-pointer">
              <i data-lucide="locate-fixed" class="w-4 h-4"></i>
            </button>
          </form>

          <div class="flex flex-wrap items-center gap-2">
            <span class="text-xs font-bold text-ink-2 flex items-center gap-1.5 whitespace-nowrap">
              <i data-lucide="building" class="w-4 h-4 text-accent"></i>
              İlçe Seç:
            </span>
            <div class="relative">
              <select id="wm-toolbar-district" aria-label="İlçe seç"
                class="bg-muted text-accent font-bold text-xs rounded-lg px-3 py-2 pr-8 border border-line focus:outline-none focus:border-accent-line cursor-pointer appearance-none shadow-sm">
                ${districtsData.map((d) => `<option value="${esc(d.key)}" ${d.key === state.selectedDistrictKey ? 'selected' : ''}>${esc(d.displayName)} (${formatNum(d.population)} Kişi)</option>`).join('')}
              </select>
              <i data-lucide="chevron-down" class="w-3.5 h-3.5 text-ink-3 absolute right-2.5 top-2.5 pointer-events-none"></i>
            </div>
          </div>

          <div id="wm-cat-bar" class="flex items-center gap-1 overflow-x-auto no-scrollbar max-w-full"></div>

          <div class="flex flex-wrap items-center gap-2">
            <button type="button" id="wm-btn-legend" class="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs border border-line text-ink-2 cursor-pointer">
              <i data-lucide="book-open" class="w-3.5 h-3.5"></i><span>Lejant</span>
            </button>
            <button type="button" id="wm-btn-districts" title="17 İlçe Sınır Katmanı" class="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all border shadow-sm cursor-pointer bg-accent-soft border-accent-line text-accent">
              <i data-lucide="building" class="w-3.5 h-3.5 text-accent"></i><span class="hidden md:inline">İlçe Sınırları</span>
            </button>
            <button type="button" id="wm-btn-badges" title="Harita Üstü Etiketleri Aç/Kapat" class="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all border shadow-sm cursor-pointer bg-info-soft border-info-line text-info">
              <i data-lucide="tag" class="w-3.5 h-3.5 text-info"></i><span class="hidden lg:inline">Etiketler</span>
            </button>
            <button type="button" id="wm-btn-dma" title="DMA (İzole Bölge) Şebeke Basınç Stresi Haritasını Aç/Kapat" class="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all border shadow-sm cursor-pointer bg-muted border-line text-ink-2 hover:text-ink">
              <i data-lucide="gauge" class="w-3.5 h-3.5 text-warn"></i><span class="hidden sm:inline">DMA Basınç Analizi</span><span class="sm:hidden">Basınç</span>
            </button>
            <button type="button" id="wm-btn-province" title="Tüm Manisa İl Geneline Odaklan" class="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-muted text-ink-2 border border-line hover:text-ink transition-all cursor-pointer shadow-sm">
              <i data-lucide="compass" class="w-3.5 h-3.5 text-accent"></i><span class="hidden md:inline">Tüm Manisa</span>
            </button>
            <button type="button" id="wm-btn-pick-leak" title="Haritada tıkladığınız noktadan kaçak bildirimi açar" class="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-surface-2 text-ink-2 border border-line hover:text-ink transition-all cursor-pointer">
              <i data-lucide="crosshair" class="w-3.5 h-3.5 text-bad"></i><span class="hidden lg:inline">Haritadan İşaretle</span>
            </button>
            <button type="button" id="wm-btn-report" class="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-bad-solid text-white font-bold text-xs shadow-sm transition-all cursor-pointer">
              <i data-lucide="plus-circle" class="w-3.5 h-3.5"></i><span>Kaçak Bildir</span>
            </button>
          </div>
        </div>

        <div id="wm-feedback-box" class="hidden px-3 py-2 rounded-lg border border-warn-line bg-warn-soft text-xs text-warn flex items-center justify-between gap-2"></div>

        <div id="wm-legend-strip" class="hidden flex flex-wrap gap-3 p-3 rounded-xl bg-surface border border-line text-xs text-ink-2">
          <span class="inline-flex items-center gap-1.5"><i aria-hidden="true" class="h-2.5 w-2.5 rounded-full bg-info-soft border border-info-line"></i>Depo / çeşme</span>
          <span class="inline-flex items-center gap-1.5"><i aria-hidden="true" class="h-2.5 w-2.5 rounded-full bg-bad-solid"></i>Kaçak / kesinti</span>
          <span class="inline-flex items-center gap-1.5"><i aria-hidden="true" class="h-2.5 w-2.5 rounded-full bg-warn-solid"></i>Arıza</span>
          <span class="inline-flex items-center gap-1.5"><i aria-hidden="true" class="h-2.5 w-2.5 rounded-sm bg-accent-solid"></i>İlçe sınırı</span>
        </div>

        <!-- 2. Ana Gövde: 12 Sütun (Sol Harita 7/8 Sütun | Sağ AquaSmart İlçe Paneli 5/4 Sütun) -->
        <div class="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div class="lg:col-span-7 xl:col-span-8 h-[min(72vh,640px)] min-h-[420px] sm:min-h-[520px] rounded-xl overflow-hidden border border-line shadow-sm relative bg-surface">
            <div id="wm-leaflet-map" class="w-full h-full"></div>

            <!-- MapStatusBadge -->
            <div id="wm-status-badge" class="absolute top-3 left-14 z-[1000] max-w-[calc(100%-4.5rem)] bg-surface px-3.5 py-1.5 rounded-xl border border-accent-line shadow-sm text-xs text-accent flex flex-wrap items-center gap-2 pointer-events-none"></div>

            <!-- SelectedNeighborhoodCard -->
            <div id="wm-selected-card" class="hidden absolute bottom-5 left-5 z-[1000] bg-surface p-4 rounded-xl border border-ok-line shadow-sm max-w-sm w-[calc(100%-2.5rem)] animate-fade-in text-xs space-y-3"></div>

            <!-- MapSummaryBadge -->
            <div class="absolute bottom-4 right-4 z-[1000] hidden sm:flex items-center gap-3 bg-surface px-3.5 py-2 rounded-xl border border-line shadow-sm text-xs font-medium text-ink-2 pointer-events-none">
              <span class="text-accent font-bold flex items-center gap-1">
                <i data-lucide="waves" class="w-3.5 h-3.5"></i>
                ${districtsData.length} ilçe
              </span>
              <span class="text-ink-3">|</span>
              <span class="text-bad font-bold">${leakCount} kaçak</span>
              <span class="text-ink-3">|</span>
              <span class="text-info font-bold">${reservoirCount} depo</span>
              <span class="text-ink-3">|</span>
              <span class="text-warn font-bold">${outageCount} kesinti</span>
            </div>
          </div>

          <!-- Sağ Bölüm: AquaSmartDistrictPanel -->
          <div class="lg:col-span-5 xl:col-span-4" id="wm-district-panel"></div>
        </div>
        <div id="wm-leak-stage-modal-root"></div>
      </div>
    `;

    function renderCategoryButtons() {
      const bar = document.getElementById('wm-cat-bar');
      if (!bar) return;
      bar.innerHTML = MAP_CATEGORIES.map((cat) => {
        const count = catCounts[cat.id] ?? 0;
        const isSelected = state.selectedCategory === cat.id;
        return `
          <button type="button" data-wm-cat="${cat.id}" aria-pressed="${isSelected}"
            class="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
              isSelected ? 'bg-accent-solid text-white shadow-sm' : 'text-ink-3 hover:text-ink hover:bg-muted'
            }">
            <i data-lucide="${cat.icon}" class="w-3.5 h-3.5 shrink-0"></i>
            <span class="hidden sm:inline">${esc(cat.label)}</span>
            <span class="hidden sm:inline-flex items-center justify-center min-w-[1.25rem] px-1.5 py-0.5 rounded-full text-[10px] leading-none font-bold ${
              isSelected ? 'bg-white/20 text-white' : 'bg-surface border border-line text-ink-3'
            }">${count}</span>
          </button>
        `;
      }).join('');
      refreshIcons(bar);
      bar.querySelectorAll('[data-wm-cat]').forEach((btn) => {
        btn.addEventListener('click', () => {
          state.selectedCategory = btn.getAttribute('data-wm-cat');
          renderCategoryButtons();
          drawMarkers();
        });
      });
    }

    function updateStatusBadge() {
      const el = document.getElementById('wm-status-badge');
      if (!el) return;
      const d = districtMap[normalizeKey(state.selectedDistrictKey)] || districtsData[0];
      el.innerHTML = `
        <span class="w-2.5 h-2.5 rounded-full bg-ok-solid"></span>
        <span><strong>${esc(d?.displayName || 'Yunusemre')}</strong> · ilçe özeti</span>
        ${state.showDmaPressureLayer ? `<span class="ml-1 px-2 py-0.5 rounded-md bg-warn-soft text-warn border border-warn-line font-semibold text-[11px]">Basınç &amp; risk katmanı</span>` : ''}
      `;
    }

    function updateFeedback() {
      const box = document.getElementById('wm-feedback-box');
      if (!box) return;
      if (!state.searchFeedback) {
        box.classList.add('hidden');
        return;
      }
      box.classList.remove('hidden');
      box.innerHTML = `
        <span>${esc(state.searchFeedback)}</span>
        <button type="button" id="wm-feedback-close" class="text-warn underline underline-offset-2 font-medium cursor-pointer shrink-0">Kapat</button>
      `;
      document.getElementById('wm-feedback-close')?.addEventListener('click', () => {
        state.searchFeedback = '';
        updateFeedback();
      });
    }

    function renderSelectedNeighborhoodCard() {
      const card = document.getElementById('wm-selected-card');
      if (!card) return;
      const info = state.selectedNeighborhoodInfo;
      if (!info) {
        card.classList.add('hidden');
        return;
      }
      card.classList.remove('hidden');
      const isOsmOnly = info.source === 'OpenStreetMap' && typeof info.population !== 'number';
      card.innerHTML = `
        <div class="flex items-center justify-between border-b border-line pb-2">
          <div class="flex items-center gap-2">
            <div class="p-1.5 rounded-lg bg-ok-soft text-ok">
              <i data-lucide="map-pin" class="w-4 h-4"></i>
            </div>
            <div>
              <strong class="text-ink text-sm block leading-tight">${esc(info.name)}</strong>
              <span class="text-[11px] text-ink-3 font-medium">${esc(info.district || '')} İlçesi</span>
            </div>
          </div>
          <button type="button" id="wm-snc-close" aria-label="Mahalle bilgisini kapat" class="text-ink-3 hover:text-ink p-1.5 rounded-lg bg-muted cursor-pointer">
            <i data-lucide="x" class="h-3.5 w-3.5"></i>
          </button>
        </div>

        ${isOsmOnly ? `
          <div class="rounded-lg border border-warn-line bg-warn-soft p-3 text-xs text-warn">
            Sınır geometrisi OpenStreetMap kaynağından gelir. Bu mahalle için doğrulanmış nüfus ve su tüketimi verisi bulunmuyor.
          </div>
        ` : `
          <div class="grid grid-cols-2 gap-2 text-[11px]">
            <div class="bg-muted p-2.5 rounded-lg border border-line">
              <span class="text-ink-3 block text-[11px]">Nüfus</span>
              <strong class="text-ink text-xs">${formatNum(info.population || 0)} Kişi</strong>
            </div>
            <div class="bg-muted p-2.5 rounded-lg border border-line">
              <span class="text-ink-3 block text-[11px]">Günlük Tüketim</span>
              <strong class="text-accent text-xs">${((info.dailyConsumptionLitres ?? 0) / 1000000).toFixed(2)} M Litre</strong>
            </div>
            <div class="bg-muted p-2.5 rounded-lg border border-line">
              <span class="text-ink-3 block text-[11px]">Kişi Başı Tüketim</span>
              <strong class="text-ok text-xs">${info.perCapitaDailyLitres || 135} L/gün</strong>
            </div>
            <div class="bg-muted p-2.5 rounded-lg border border-line">
              <span class="text-ink-3 block text-[11px]">Kaçak / Arıza</span>
              <strong class="text-xs ${(info.activeLeaks ?? 0) > 0 ? 'text-bad' : 'text-ok'}">${(info.activeLeaks ?? 0) > 0 ? `${info.activeLeaks} nokta` : 'Kaçak yok'}</strong>
            </div>
          </div>
        `}

        <div class="flex items-center gap-2 pt-1">
          <button type="button" id="wm-snc-report" class="flex-1 py-1.5 px-2 rounded-lg bg-bad-solid text-white font-bold text-[11px] flex items-center justify-center gap-1 shadow-sm cursor-pointer">
            <i data-lucide="alert-triangle" class="w-3.5 h-3.5"></i><span>Kaçak Bildir</span>
          </button>
          <button type="button" id="wm-snc-aquacity" class="flex-1 py-1.5 px-2 rounded-lg bg-muted border border-line text-accent font-bold text-[11px] flex items-center justify-center gap-1 cursor-pointer">
            <span>AquaCity Raporu</span><i data-lucide="external-link" class="w-3 h-3"></i>
          </button>
        </div>
      `;
      refreshIcons(card);
      document.getElementById('wm-snc-close')?.addEventListener('click', () => {
        state.selectedNeighborhoodInfo = null;
        renderSelectedNeighborhoodCard();
        neighGeoRef?.setStyle(getNeighborhoodStyle);
        renderDistrictPanel();
      });
      document.getElementById('wm-snc-report')?.addEventListener('click', onOpenReport);
      document.getElementById('wm-snc-aquacity')?.addEventListener('click', () => {
        onNavigateAquaCity?.(info.id, normalizeKey(info.district || state.selectedDistrictKey));
      });
    }

    function renderDistrictPanel() {
      const el = document.getElementById('wm-district-panel');
      if (!el) return;
      if (districtTrendChart) { districtTrendChart.destroy(); districtTrendChart = null; }

      const district = districtMap[normalizeKey(state.selectedDistrictKey)] || districtsData[0];
      if (!district) return;

      const districtNeighs = neighborhoods.filter((n) => {
        const dName = normalizeKey(district.displayName);
        const dKey = normalizeKey(district.key);
        const nDist = normalizeKey(n.district);
        return nDist === dName || nDist === dKey;
      });
      const filteredNeighs = districtNeighs.filter((n) =>
        n.name.toLowerCase().includes(state.panelNeighSearch.toLowerCase())
      );

      const riskCls = district.riskLevel === 'high'
        ? 'bg-bad-soft text-bad border-bad-line'
        : district.riskLevel === 'medium'
          ? 'bg-warn-soft text-warn border-warn-line'
          : 'bg-ok-soft text-ok border-ok-line';
      const riskLabel = district.riskLevel === 'high' ? 'Yüksek kayıp / tüketim' : district.riskLevel === 'medium' ? 'Dengeli' : 'Düşük kayıp';

      el.innerHTML = `
        <div class="card border border-line rounded-xl p-5 shadow-sm space-y-4 animate-fade-in text-ink flex flex-col max-h-[640px] h-full overflow-hidden">
          <div class="flex items-start justify-between gap-3 border-b border-line pb-3 shrink-0">
            <div class="flex items-center gap-3">
              <div class="p-2.5 bg-accent-solid rounded-xl text-white shadow-sm">
                <i data-lucide="waves" class="w-5 h-5"></i>
              </div>
              <div>
                <div class="flex flex-wrap items-center gap-2">
                  <span class="text-[11px] font-bold tracking-wider uppercase px-2 py-0.5 rounded-full bg-accent-soft text-accent border border-accent-line">
                    AquaSmart İlçe &amp; Mahalle Paneli
                  </span>
                  <span class="text-[11px] font-bold px-2 py-0.5 rounded-full border ${riskCls}">
                    ${riskLabel}
                  </span>
                </div>
                <h3 class="text-xl font-semibold text-ink mt-0.5 flex items-center gap-2">
                  <span>${esc(district.displayName)} İlçesi</span>
                  <span class="text-xs font-normal text-ink-3">(${districtNeighs.length} Mahalle Kayıtlı)</span>
                </h3>
              </div>
            </div>
            <button type="button" id="wm-panel-reset" title="Varsayılan ilçeye dön" class="p-1.5 rounded-lg text-ink-3 hover:text-ink hover:bg-muted transition-colors cursor-pointer">
              <i data-lucide="x" class="w-5 h-5"></i>
            </button>
          </div>

          <div class="flex items-center gap-2 shrink-0">
            <span class="text-[11px] text-ink-3 font-medium shrink-0 flex items-center gap-1">
              <i data-lucide="building" class="w-3.5 h-3.5 text-accent"></i>
              İlçe:
            </span>
            <select id="wm-panel-dist-select" aria-label="Panelde gösterilecek ilçe"
              class="flex-1 bg-muted text-accent font-bold text-xs rounded-lg px-3 py-1.5 border border-line focus:outline-none focus:border-accent-line cursor-pointer">
              ${districtsData.map((d) => `<option value="${esc(d.key)}" ${d.key === district.key ? 'selected' : ''}>${esc(d.displayName)} (${formatNum(d.population)} Kişi - %${d.lossPercentage} Kayıp)</option>`).join('')}
            </select>
          </div>

          <div class="flex border-b border-line shrink-0 text-xs font-semibold">
            <button type="button" data-wm-ptab="overview" class="flex-1 py-2 text-center border-b-2 transition-all flex items-center justify-center gap-1.5 cursor-pointer ${state.panelTab === 'overview' ? 'border-accent-line text-accent font-bold bg-accent-soft' : 'border-transparent text-ink-3 hover:text-ink'}">
              <i data-lucide="activity" class="w-3.5 h-3.5"></i><span>İlçe Dengesi</span>
            </button>
            <button type="button" data-wm-ptab="neighborhoods" class="flex-1 py-2 text-center border-b-2 transition-all flex items-center justify-center gap-1.5 cursor-pointer ${state.panelTab === 'neighborhoods' ? 'border-ok-line text-ok font-bold bg-ok-soft' : 'border-transparent text-ink-3 hover:text-ink'}">
              <i data-lucide="layers" class="w-3.5 h-3.5"></i><span>Mahalleler (${districtNeighs.length})</span>
            </button>
            <button type="button" data-wm-ptab="trend" class="flex-1 py-2 text-center border-b-2 transition-all flex items-center justify-center gap-1.5 cursor-pointer ${state.panelTab === 'trend' ? 'border-info-line text-info font-bold bg-info-soft' : 'border-transparent text-ink-3 hover:text-ink'}">
              <i data-lucide="calendar" class="w-3.5 h-3.5"></i><span>Haftalık Trend</span>
            </button>
          </div>

          <div class="flex-1 overflow-y-auto no-scrollbar space-y-4 pr-1">
            ${state.panelTab === 'overview' ? `
              <div class="space-y-3">
                <div class="grid grid-cols-2 gap-2.5">
                  <div class="bg-muted p-3 rounded-xl border border-line">
                    <span class="text-[11px] text-ink-3 flex items-center gap-1"><i data-lucide="users" class="w-3 h-3 text-accent"></i>Nüfus &amp; Hane</span>
                    <div class="text-base font-semibold text-ink mt-0.5">${formatNum(district.population)}</div>
                    <span class="text-[11px] text-ink-3">${formatNum(district.households)} aktif abone</span>
                  </div>
                  <div class="bg-muted p-3 rounded-xl border border-line">
                    <span class="text-[11px] text-ink-3 flex items-center gap-1"><i data-lucide="droplet" class="w-3 h-3 text-accent"></i>Kişi Başı Tüketim</span>
                    <div class="text-base font-semibold text-accent mt-0.5">${district.perCapitaDailyLitres} <span class="text-xs font-normal text-ink-3">L/gün</span></div>
                    <span class="text-[11px] text-ink-3">İl Ortalaması: 138 L</span>
                  </div>
                  <div class="bg-muted p-3 rounded-xl border border-line">
                    <span class="text-[11px] text-ink-3 flex items-center gap-1"><i data-lucide="alert-triangle" class="w-3 h-3 text-bad"></i>Aktif Saha Kaçağı</span>
                    <div class="text-base font-semibold mt-0.5 ${district.activeLeaks > 0 ? 'text-bad' : 'text-ok'}">${district.activeLeaks} Nokta</div>
                    <span class="text-[11px] text-ink-3">Demo verisi + ihbarlar</span>
                  </div>
                  <div class="bg-muted p-3 rounded-xl border border-line">
                    <span class="text-[11px] text-ink-3 flex items-center gap-1"><i data-lucide="sparkles" class="w-3 h-3 text-ok"></i>Ana Depo &amp; Sondaj</span>
                    <div class="text-base font-semibold text-ok mt-0.5">%${district.reservoirLevelPercent}${district.wellCount ? ` <span class="text-[11px] font-normal text-ink-3">· ${district.wellCount} kuyu</span>` : ''}</div>
                    <span class="text-[11px] text-ink-3 truncate block" title="${esc(district.waterSource)}">${esc(district.waterSource)}</span>
                  </div>
                </div>

                ${(() => {
                  const q = (waterQuality || []).find((s) => normalizeKey(s.Ilce) === normalizeKey(district.displayName));
                  if (!q) return '';
                  return `
                    <div class="rounded-xl border ${Number(q.Uygun) === 1 ? 'border-ok-line bg-ok-soft' : 'border-bad-line bg-bad-soft'} p-3 text-[11px] space-y-1">
                      <div class="flex items-center justify-between">
                        <span class="font-bold ${Number(q.Uygun) === 1 ? 'text-ok' : 'text-bad'}">İçme Suyu Kalitesi · ${esc(q.Nokta)}</span>
                        <span class="font-bold ${Number(q.Uygun) === 1 ? 'text-ok' : 'text-bad'}">${Number(q.Uygun) === 1 ? 'Standartlara Uygun ✓' : 'İnceleme Gerekli'}</span>
                      </div>
                      <div class="flex flex-wrap gap-3 text-ink-2">
                        <span>Bakiye Klor: <strong>${q.SerbestKlorMgL} mg/L</strong></span>
                        <span>pH: <strong>${q.Ph}</strong></span>
                        <span>Bulanıklık: <strong>${q.BulaniklikNtu} NTU</strong></span>
                      </div>
                    </div>
                  `;
                })()}

                <div class="bg-surface-2 p-3.5 rounded-xl border border-line space-y-2.5">
                  <div class="flex items-center justify-between text-xs">
                    <span class="font-bold text-ink-2 flex items-center gap-1.5"><i data-lucide="activity" class="w-3.5 h-3.5 text-accent"></i>Günlük Şebeke Dengesi</span>
                    <span class="text-bad text-xs font-bold">%${district.lossPercentage.toFixed(1)} Fiziksel Kayıp</span>
                  </div>
                  <div class="grid grid-cols-3 gap-2 text-center text-xs">
                    <div class="bg-surface p-2 rounded-lg border border-line">
                      <span class="text-[11px] text-ink-3 block">Şebeke Giriş</span>
                      <strong class="text-ink font-semibold text-xs block">${formatLitresPanel(district.dailySupplyLitres)}</strong>
                      <span class="text-[11px] text-ink-3">${formatM3Panel(district.dailySupplyLitres)}</span>
                    </div>
                    <div class="bg-surface p-2 rounded-lg border border-ok-line">
                      <span class="text-[11px] text-ok block">Tüketilen</span>
                      <strong class="text-ok font-semibold text-xs block">${formatLitresPanel(district.dailyConsumedLitres)}</strong>
                      <span class="text-[11px] text-ink-3">${formatM3Panel(district.dailyConsumedLitres)}</span>
                    </div>
                    <div class="bg-surface p-2 rounded-lg border border-bad-line bg-bad-soft">
                      <span class="text-[11px] text-bad block">Kaçak &amp; Kayıp</span>
                      <strong class="text-bad font-semibold text-xs block">${formatLitresPanel(district.dailyLossLitres)}</strong>
                      <span class="text-[11px] text-ink-3">${formatM3Panel(district.dailyLossLitres)}</span>
                    </div>
                  </div>
                  <div class="w-full h-2 bg-muted rounded-full overflow-hidden flex">
                    <div class="h-full bg-accent-solid" style="width:${100 - district.lossPercentage}%"></div>
                    <div class="h-full bg-bad-solid" style="width:${district.lossPercentage}%"></div>
                  </div>
                </div>

                ${districtNeighs.length > 0 ? `
                  <button type="button" id="wm-goto-neigh-tab" class="w-full py-2.5 px-3 rounded-xl bg-ok-soft border border-ok-line text-ok font-bold text-xs flex items-center justify-between cursor-pointer shadow-sm">
                    <span class="flex items-center gap-2"><i data-lucide="map-pin" class="w-4 h-4 text-ok"></i><span>${esc(district.displayName)} Mahallelerini İncele (${districtNeighs.length} Mahalle)</span></span>
                    <i data-lucide="chevron-right" class="w-4 h-4 text-ok"></i>
                  </button>
                ` : ''}
              </div>
            ` : state.panelTab === 'neighborhoods' ? `
              <div class="space-y-2.5">
                <div class="relative">
                  <input id="wm-panel-nsearch" type="text" value="${esc(state.panelNeighSearch)}" placeholder="${esc(district.displayName)} içinde mahalle ara..."
                    class="w-full bg-muted border border-line rounded-lg pl-8 pr-3 py-1.5 text-xs text-ink placeholder-ink-3 focus:outline-none focus:border-accent-line" />
                  <i data-lucide="search" class="w-3.5 h-3.5 text-ink-3 absolute left-2.5 top-2"></i>
                </div>
                ${filteredNeighs.length === 0 ? `
                  <div class="p-4 text-center text-xs text-ink-3 bg-surface-2 rounded-xl border border-line">Aradığınız kriterde mahalle bulunamadı.</div>
                ` : `
                  <div class="space-y-1.5">
                    ${filteredNeighs.map((n) => {
                      const isSel = state.selectedNeighborhoodInfo?.id === n.id;
                      const isHigh = n.riskLevel === 'high' || n.activeLeaks > 0;
                      return `
                        <div data-wm-pneigh="${esc(n.id)}" class="p-2.5 rounded-xl border transition-all cursor-pointer flex items-center justify-between ${isSel ? 'bg-ok-soft border-ok-line shadow-sm' : 'bg-muted border-line hover:border-accent-line'}">
                          <div class="space-y-0.5">
                            <div class="flex items-center gap-1.5">
                              <i data-lucide="map-pin" class="w-3.5 h-3.5 ${isSel ? 'text-ok' : 'text-accent'}"></i>
                              <strong class="text-xs text-ink">${esc(n.name)}</strong>
                              ${isHigh ? `<span class="text-[11px] px-1.5 rounded-full bg-bad-soft text-bad border border-bad-line font-bold">${n.activeLeaks > 0 ? `${n.activeLeaks} Kaçak` : 'Yüksek'}</span>` : ''}
                            </div>
                            <p class="text-[11px] text-ink-3">Nüfus: ${formatNum(n.population)} · Kişi Başı: <strong class="text-accent">${n.perCapitaDailyLitres} L/gün</strong></p>
                          </div>
                          <div class="text-right">
                            <span class="text-xs font-bold text-ink block">${(n.dailyConsumptionLitres / 1000000).toFixed(2)} M L</span>
                            <span class="text-[11px] text-accent font-medium hover:underline flex items-center justify-end gap-0.5"><span>Haritada Gör</span><i data-lucide="chevron-right" class="w-3 h-3"></i></span>
                          </div>
                        </div>
                      `;
                    }).join('')}
                  </div>
                `}
              </div>
            ` : `
              <div class="space-y-3">
                <div class="flex items-center justify-between">
                  <span class="text-xs font-bold text-ink-2 flex items-center gap-1.5"><i data-lucide="trending-up" class="w-3.5 h-3.5 text-accent"></i>Haftalık Tüketim &amp; Kayıp Dağılımı (m³)</span>
                  <span class="text-[11px] text-ink-3">Örnek senaryo verisi</span>
                </div>
                <div class="h-48 w-full bg-surface-2 p-2 rounded-xl border border-line">
                  <canvas id="wm-panel-trend-chart"></canvas>
                </div>
              </div>
            `}
          </div>

          <div class="pt-2 border-t border-line flex items-center justify-between text-[11px] text-ink-3 shrink-0">
            <span class="flex items-center gap-1">
              <i data-lucide="shield-check" class="w-3.5 h-3.5 text-accent"></i>
              Kaynak: <strong class="text-ink truncate max-w-[170px]" title="${esc(district.waterSource)}">${esc(district.waterSource)}</strong>
            </span>
            <span class="text-accent font-medium">Demo verisi</span>
          </div>
        </div>
      `;

      refreshIcons(el);

      document.getElementById('wm-panel-reset')?.addEventListener('click', () => handleSelectDistrict('yunusemre'));
      document.getElementById('wm-panel-dist-select')?.addEventListener('change', (e) => handleSelectDistrict(e.target.value));
      document.getElementById('wm-goto-neigh-tab')?.addEventListener('click', () => { state.panelTab = 'neighborhoods'; renderDistrictPanel(); });

      el.querySelectorAll('[data-wm-ptab]').forEach((btn) => {
        btn.addEventListener('click', () => {
          state.panelTab = btn.getAttribute('data-wm-ptab');
          renderDistrictPanel();
        });
      });

      const ns = document.getElementById('wm-panel-nsearch');
      if (ns) {
        ns.addEventListener('input', (e) => {
          state.panelNeighSearch = e.target.value;
          const pos = e.target.selectionStart;
          renderDistrictPanel();
          const nextInput = document.getElementById('wm-panel-nsearch');
          if (nextInput) { nextInput.focus(); nextInput.setSelectionRange(pos, pos); }
        });
      }

      el.querySelectorAll('[data-wm-pneigh]').forEach((row) => {
        row.addEventListener('click', () => {
          const targetN = districtNeighs.find((x) => x.id === row.getAttribute('data-wm-pneigh'));
          if (targetN) handleSelectNeighborhood(targetN);
        });
      });

      if (state.panelTab === 'trend' && window.Chart && Array.isArray(district.weeklyTrend)) {
        const cEl = document.getElementById('wm-panel-trend-chart');
        if (cEl) {
          districtTrendChart = new Chart(cEl, {
            type: 'bar',
            data: {
              labels: district.weeklyTrend.map((x) => x.day),
              datasets: [
                { label: 'Faydalı Tüketim', data: district.weeklyTrend.map((x) => x.consumedM3), backgroundColor: '#06b6d4', hoverBackgroundColor: '#22d3ee', borderRadius: 4 },
                { label: 'Kaçak / Kayıp', data: district.weeklyTrend.map((x) => x.lossM3), backgroundColor: '#f43f5e', hoverBackgroundColor: '#fb7185', borderRadius: 4 },
              ],
            },
            options: getChartOptions({ unit: 'm³' }),
          });
        }
      }
    }

    // Leaflet harita kurulumu
    if (mapInstance) {
      mapInstance.remove();
      mapInstance = null;
    }

    const startCenter = focusedCoords || districtMap[normalizeKey(state.selectedDistrictKey)]?.center || [38.632, 27.382];
    const startZoom = focusedCoords ? 14.5 : 12;

    mapInstance = L.map('wm-leaflet-map', {
      center: startCenter,
      zoom: startZoom,
      minZoom: 9,
      maxZoom: 17,
      maxBounds: MANISA_BOUNDS,
      maxBoundsViscosity: 1.0,
      scrollWheelZoom: true,
    });

    requestAnimationFrame(() => { mapInstance?.invalidateSize(); });
    setTimeout(() => { mapInstance?.invalidateSize(); }, 250);

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>',
    }).addTo(mapInstance);

    const districtLayerGroup = L.layerGroup().addTo(mapInstance);
    const neighLayerGroup = L.layerGroup().addTo(mapInstance);
    const maskLayerGroup = L.layerGroup().addTo(mapInstance);
    const badgeLayerGroup = L.layerGroup().addTo(mapInstance);
    const markersLayerGroup = L.layerGroup().addTo(mapInstance);

    function getDistrictStyle(feature) {
      const rawKey = normalizeKey(feature?.properties?.key || feature?.properties?.name || '');
      const dInfo = districtMap[rawKey];
      const isSelected = normalizeKey(state.selectedDistrictKey) === rawKey || (dInfo && dInfo.key === state.selectedDistrictKey);
      const isHovered = state.hoveredDistrictKey === rawKey;

      if (state.showDmaPressureLayer && dInfo) {
        const c = dInfo.riskLevel === 'high' ? '#f43f5e' : dInfo.riskLevel === 'medium' ? '#f59e0b' : '#10b981';
        return { fillColor: c, weight: isSelected ? 3.5 : 2, opacity: 1, color: isSelected ? '#ffffff' : c, dashArray: '', fillOpacity: 0.32 };
      }
      if (isSelected) {
        return { fillColor: '#00e5ff', weight: 3.5, opacity: 1, color: '#67e8f9', dashArray: '', fillOpacity: 0.14 };
      }
      if (isHovered) {
        return { fillColor: '#38bdf8', weight: 2.4, opacity: 1, color: '#7dd3fc', dashArray: '', fillOpacity: 0.08 };
      }
      return { fillColor: '#0369a1', weight: 1.5, opacity: 0.8, color: '#0284c7', dashArray: '3, 4', fillOpacity: 0.03 };
    }

    function getNeighborhoodStyle(feature) {
      const p = feature?.properties || {};
      const demo = neighMap[normalizeKey(p.name)];
      const merged = demo ? { ...p, ...demo } : p;
      const neighDistKey = normalizeKey(merged.districtKey || merged.district || '');
      const curDist = districtMap[normalizeKey(state.selectedDistrictKey)];
      const isCurrentDistrict = curDist && (neighDistKey === normalizeKey(curDist.key) || neighDistKey === normalizeKey(curDist.displayName));
      const isSelectedNeigh = state.selectedNeighborhoodInfo && (state.selectedNeighborhoodInfo.id === merged.id || normalizeKey(state.selectedNeighborhoodInfo.name) === normalizeKey(merged.name));
      const isHovered = state.hoveredNeighborhoodName && normalizeKey(state.hoveredNeighborhoodName) === normalizeKey(merged.name);
      const isHighRisk = merged.riskLevel === 'high' || (merged.activeLeaks ?? 0) > 0;

      if (isSelectedNeigh) {
        return { fillColor: isHighRisk ? '#f43f5e' : '#06b6d4', weight: 3.5, opacity: 1, color: '#ffffff', dashArray: '', fillOpacity: 0.40 };
      }
      if (isHovered) {
        return { fillColor: isHighRisk ? '#f43f5e' : '#38bdf8', weight: 2.5, opacity: 1, color: '#38bdf8', dashArray: '', fillOpacity: 0.30 };
      }
      if (state.showDmaPressureLayer && isCurrentDistrict) {
        if (!merged.riskLevel) return { fillColor: '#64748b', weight: 1, opacity: 0.65, color: '#94a3b8', fillOpacity: 0.08 };
        if (merged.riskLevel === 'high') return { fillColor: '#f43f5e', weight: 2.5, opacity: 1, color: '#fda4af', dashArray: '', fillOpacity: 0.50 };
        if (merged.riskLevel === 'medium') return { fillColor: '#f59e0b', weight: 2.0, opacity: 0.9, color: '#fcd34d', dashArray: '', fillOpacity: 0.38 };
        return { fillColor: '#10b981', weight: 1.8, opacity: 0.9, color: '#6ee7b7', dashArray: '', fillOpacity: 0.35 };
      }
      if (isCurrentDistrict) {
        return { fillColor: isHighRisk ? '#f43f5e' : '#0284c7', weight: 1.8, opacity: 0.9, color: isHighRisk ? '#fb7185' : '#38bdf8', dashArray: '', fillOpacity: isHighRisk ? 0.20 : 0.12 };
      }
      return { fillColor: '#0284c7', weight: 0.8, opacity: 0.3, color: '#0284c7', dashArray: '2, 3', fillOpacity: 0.02 };
    }

    function renderDistrictBadges() {
      badgeLayerGroup.clearLayers();
      if (!mapInstance || !state.showDistrictBadges || mapInstance.getZoom() >= 12.0) return;
      districtsData.forEach((d) => {
        const m = L.marker(d.center, {
          icon: createDistrictBadgeIcon(d.displayName, d.population, d.key === state.selectedDistrictKey),
        });
        m.on('click', () => handleSelectDistrict(d.key));
        m.addTo(badgeLayerGroup);
      });
    }

    function syncNeighborhoodZoomVisibility() {
      if (!mapInstance) return;
      if (mapInstance.hasLayer(neighLayerGroup)) mapInstance.removeLayer(neighLayerGroup);
      renderDistrictBadges();
    }

    mapInstance.on('zoomend', syncNeighborhoodZoomVisibility);

    function handleSelectDistrict(districtKey) {
      state.searchFeedback = '';
      updateFeedback();
      const d = districtMap[normalizeKey(districtKey)];
      if (!d) return;
      state.selectedDistrictKey = d.key;
      state.selectedNeighborhoodInfo = null;
      const selEl = document.getElementById('wm-toolbar-district');
      if (selEl) selEl.value = d.key;
      updateStatusBadge();
      renderSelectedNeighborhoodCard();
      renderDistrictPanel();
      districtsGeoRef?.setStyle(getDistrictStyle);
      neighGeoRef?.setStyle(getNeighborhoodStyle);
      renderDistrictBadges();
      if (d.center && mapInstance) {
        mapInstance.setView(d.center, 12.5);
      }
    }

    function handleSelectNeighborhood(nInfo) {
      state.searchFeedback = '';
      updateFeedback();
      state.selectedNeighborhoodInfo = nInfo;
      const d = districtMap[normalizeKey(nInfo.district || '')];
      if (d) {
        state.selectedDistrictKey = d.key;
        const selEl = document.getElementById('wm-toolbar-district');
        if (selEl) selEl.value = d.key;
      }
      updateStatusBadge();
      renderSelectedNeighborhoodCard();
      renderDistrictPanel();
      districtsGeoRef?.setStyle(getDistrictStyle);
      neighGeoRef?.setStyle(getNeighborhoodStyle);
      const coords = nInfo.coordinates || nInfo.center;
      if (coords && mapInstance) {
        mapInstance.setView(coords, 14.5);
      }
    }

    loadGeoLayers().then(({ mask, districts, neighborhoods: neighGeo }) => {
      if (!mapInstance) return;

      if (districts) {
        districtsGeoRef = L.geoJSON(districts, {
          style: getDistrictStyle,
          onEachFeature: (feature, layer) => {
            const rawKey = normalizeKey(feature.properties?.key || feature.properties?.name || '');
            const dInfo = districtMap[rawKey];
            const dispName = dInfo?.displayName || feature.properties?.displayName || feature.properties?.name || 'Manisa İlçesi';
            layer.bindTooltip(districtTooltipHtml(dInfo, dispName), {
              sticky: true,
              direction: 'auto',
              className: 'leaflet-district-tooltip',
            });
            layer.on({
              mouseover: () => { state.hoveredDistrictKey = rawKey; districtsGeoRef?.setStyle(getDistrictStyle); },
              mouseout: () => { state.hoveredDistrictKey = null; districtsGeoRef?.setStyle(getDistrictStyle); },
              click: (e) => {
                if (dInfo) handleSelectDistrict(dInfo.key);
                mapInstance.fitBounds(e.target.getBounds(), { padding: [35, 35], maxZoom: 12.8 });
              },
            });
          },
        }).addTo(districtLayerGroup);
      }

      if (mask) {
        L.geoJSON(mask, {
          interactive: false,
          style: {
            fillColor: '#050b14',
            fillOpacity: 0.88,
            weight: 2.5,
            color: '#0d5bab',
            opacity: 1,
          },
        }).addTo(maskLayerGroup);
      }

      syncNeighborhoodZoomVisibility();
    });

    function openLeakStageModal(p) {
      const mRoot = document.getElementById('wm-leak-stage-modal-root');
      if (!mRoot) return;
      const curStage = p.stage || (p.status === 'fixed' ? 4 : 1);
      let viewedStage = curStage;

      function drawModal() {
        const info = LEAK_STAGES[Math.min(3, Math.max(0, viewedStage - 1))];
        const progressPct = ((curStage - 1) / 3) * 100;
        const isDone = viewedStage < curStage || (curStage === 4 && viewedStage === 4);
        const isActive = viewedStage === curStage && curStage < 4;
        const history = Array.isArray(p.stageHistory) ? p.stageHistory : [];

        mRoot.innerHTML = `
          <div class="fixed inset-0 z-[2000] flex items-center justify-center bg-black/65 backdrop-blur-md p-4 overflow-y-auto" id="wm-lsm-backdrop">
            <div class="w-full max-w-xl rounded-3xl border border-line bg-surface p-6 shadow-2xl space-y-5 animate-fade-in my-6">
              <!-- Üst Başlık -->
              <div class="flex items-start justify-between gap-3">
                <div class="space-y-1.5">
                  <div class="flex flex-wrap items-center gap-1.5">
                    <span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold ${curStage === 4 ? 'bg-ok-soft text-ok border border-ok-line' : 'bg-accent-soft text-accent border border-accent-line'}">
                      <span class="w-1.5 h-1.5 rounded-full ${curStage === 4 ? 'bg-ok-solid' : 'bg-accent-solid animate-pulse'}"></span>
                      ${curStage === 4 ? 'Çözüldü (4/4)' : `Aktif Aşama: ${curStage}/4`}
                    </span>
                    <span class="px-3 py-1 rounded-full text-[11px] font-medium bg-surface-2 text-ink-2 border border-line">
                      ${esc(p.district)} · ${esc(p.neighborhood)}
                    </span>
                    ${p.reportDate ? `<span class="text-[11px] text-ink-3">${esc(p.reportDate)}</span>` : ''}
                  </div>
                  <h3 class="font-display text-lg font-semibold text-ink">${esc(p.title)}</h3>
                </div>
                <button type="button" id="wm-lsm-close" class="w-9 h-9 rounded-full border border-line bg-surface-2 text-ink-3 hover:text-ink flex items-center justify-center cursor-pointer shrink-0">
                  <i data-lucide="x" class="w-4 h-4"></i>
                </button>
              </div>

              <!-- Bildirim Özeti -->
              <div class="rounded-2xl border border-line bg-surface-2 px-4 py-3 text-xs text-ink-2 leading-relaxed flex items-start gap-2.5">
                <i data-lucide="message-square" class="w-4 h-4 text-accent shrink-0 mt-0.5"></i>
                <div>
                  <span class="font-semibold text-ink">Bildirim Detayı: </span>${esc(p.details)}
                </div>
              </div>

              <!-- 4 Aşamalı Etkileşimli İlerleme Çubuğu -->
              <div class="pt-1">
                <div class="relative flex items-start justify-between">
                  <div aria-hidden="true" class="absolute top-5 left-8 right-8 h-1 rounded-full bg-muted overflow-hidden">
                    <div class="h-full rounded-full transition-all duration-500 ${curStage === 4 ? 'bg-ok-solid' : 'bg-accent-solid'}" style="width: ${progressPct}%"></div>
                  </div>

                  ${LEAK_STAGES.map((st) => {
                    const done = st.stage < curStage || (curStage === 4 && st.stage === 4);
                    const active = st.stage === curStage && curStage < 4;
                    const selected = st.stage === viewedStage;
                    const bubbleCls = done
                      ? 'bg-ok-solid text-white border-ok-solid shadow-sm'
                      : active
                        ? 'bg-accent-solid text-white border-accent-solid shadow-md'
                        : 'bg-surface-2 text-ink-3 border-line hover:border-line-strong';
                    return `
                      <button type="button" data-wm-stage-bubble="${st.stage}" class="relative z-10 flex flex-col items-center gap-1.5 w-1/4 cursor-pointer group">
                        <div class="w-10 h-10 rounded-full border-2 flex items-center justify-center text-xs font-bold transition-all ${bubbleCls} ${selected ? 'scale-110' : 'group-hover:scale-105'}">
                          ${done ? '<i data-lucide="check" class="w-4 h-4"></i>' : `<i data-lucide="${st.icon}" class="w-4 h-4"></i>`}
                        </div>
                        <span class="px-2 py-0.5 rounded-full text-[11px] font-semibold transition-colors ${
                          selected
                            ? 'bg-accent-soft text-accent border border-accent-line'
                            : done ? 'text-ok' : 'text-ink-3'
                        }">${st.short}</span>
                      </button>
                    `;
                  }).join('')}
                </div>
                <p class="text-[11px] text-ink-3 text-center mt-2">Detaylarını görmek için yukarıdaki aşamalara tıklayabilirsiniz.</p>
              </div>

              <!-- Seçili Aşama Zengin Saha Kartı -->
              <div class="rounded-2xl border p-4 space-y-3 transition-all ${
                isDone ? 'border-ok-line bg-ok-soft' : isActive ? 'border-accent-line bg-accent-soft' : 'border-line bg-surface-2'
              }">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <strong class="text-sm font-bold ${isDone ? 'text-ok' : isActive ? 'text-accent' : 'text-ink'}">${esc(info.title)}</strong>
                  <span class="px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                    isDone ? 'bg-ok-solid text-white' : isActive ? 'bg-accent-solid text-white' : 'bg-muted text-ink-3'
                  }">${isDone ? 'Tamamlandı' : isActive ? 'Şu An İşlemde' : 'Sırada Bekliyor'}</span>
                </div>

                <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                  <div class="rounded-xl bg-surface border border-line px-3 py-2 flex items-center gap-2">
                    <i data-lucide="users" class="w-3.5 h-3.5 text-accent shrink-0"></i>
                    <span class="text-ink-3">Sorumlu: <strong class="text-ink">${esc(viewedStage >= 2 && p.assignedTeam ? p.assignedTeam : info.unit)}</strong></span>
                  </div>
                  <div class="rounded-xl bg-surface border border-line px-3 py-2 flex items-center gap-2">
                    <i data-lucide="clock" class="w-3.5 h-3.5 text-accent shrink-0"></i>
                    <span class="text-ink-3">Tahmini Süre: <strong class="text-ink">${esc(info.eta)}</strong></span>
                  </div>
                </div>

                <p class="text-xs text-ink-2 leading-relaxed">${esc(info.desc)}</p>

                <!-- Saha İşlem Adımları Kontrol Listesi -->
                <div class="rounded-xl bg-surface border border-line p-3 space-y-1.5">
                  <div class="text-[11px] font-semibold text-ink-3 uppercase tracking-wide">Bu Aşamada Yapılan İşlemler</div>
                  <ul class="space-y-1.5 text-xs">
                    ${info.checklist.map((step, i) => {
                      const stepDone = isDone || (isActive && i === 0);
                      return `
                        <li class="flex items-start gap-2 ${stepDone ? 'text-ink' : 'text-ink-3'}">
                          <span class="mt-0.5 flex h-4 w-4 items-center justify-center rounded-full shrink-0 text-[10px] font-bold ${
                            stepDone ? 'bg-ok-solid text-white' : isActive ? 'bg-accent-soft text-accent border border-accent-line' : 'bg-muted text-ink-3'
                          }">${stepDone ? '✓' : (i + 1)}</span>
                          <span>${esc(step)}</span>
                        </li>
                      `;
                    }).join('')}
                  </ul>
                </div>

                <!-- Vatandaş Bilgilendirme Notu -->
                <div class="flex items-start gap-2 text-[11px] text-ink-2 pt-0.5">
                  <i data-lucide="info" class="w-3.5 h-3.5 text-accent shrink-0 mt-0.5"></i>
                  <span>${esc(info.citizenNote)}</span>
                </div>
              </div>

              ${(p.stageNote || history.length > 0) ? `
                <div class="rounded-2xl border border-line bg-surface-2 p-3.5 space-y-2">
                  <div class="text-[11px] font-semibold text-ink-3 uppercase tracking-wide">Saha Kayıtları ve Ekip Notları</div>
                  ${p.stageNote ? `<p class="text-xs text-ink"><strong>Son Ekip Notu:</strong> ${esc(p.stageNote)}</p>` : ''}
                  ${history.length > 0 ? `
                    <div class="space-y-1.5 max-h-28 overflow-y-auto pr-1">
                      ${history.slice().reverse().map((h) => `
                        <div class="flex items-center justify-between gap-2 rounded-lg bg-surface border border-line px-2.5 py-1.5 text-[11px]">
                          <span class="text-ink-2"><strong>Aşama ${h.stage}/4</strong> · ${esc(h.team || h.by || 'MASKİ Ekibi')}${h.note ? ` — ${esc(h.note)}` : ''}</span>
                          <span class="text-ink-3 shrink-0">${esc((h.at || '').slice(0, 16).replace('T', ' '))}</span>
                        </div>
                      `).join('')}
                    </div>
                  ` : ''}
                </div>
              ` : ''}

              <div class="flex justify-end gap-2 pt-1">
                ${isMuni && p.isDbReport ? `
                  <button type="button" id="wm-lsm-admin" class="px-4 py-2 rounded-full bg-accent-solid text-white text-xs font-bold cursor-pointer shadow-sm">
                    Yönetim Panelinde Güncelle →
                  </button>
                ` : ''}
                <button type="button" id="wm-lsm-ok" class="px-4 py-2 rounded-full border border-line bg-surface-2 text-xs font-semibold text-ink cursor-pointer">Kapat</button>
              </div>
            </div>
          </div>
        `;
        refreshIcons(mRoot);
        const close = () => { mRoot.innerHTML = ''; };
        document.getElementById('wm-lsm-close')?.addEventListener('click', close);
        document.getElementById('wm-lsm-ok')?.addEventListener('click', close);
        document.getElementById('wm-lsm-backdrop')?.addEventListener('click', (e) => { if (e.target.id === 'wm-lsm-backdrop') close(); });
        document.getElementById('wm-lsm-admin')?.addEventListener('click', () => { close(); onOpenAdminReport?.(p.id); });
        mRoot.querySelectorAll('[data-wm-stage-bubble]').forEach((btn) => {
          btn.addEventListener('click', () => {
            viewedStage = parseInt(btn.getAttribute('data-wm-stage-bubble'), 10);
            drawModal();
          });
        });
      }

      drawModal();
    }

    function drawMarkers() {
      markersLayerGroup.clearLayers();
      const filtered = state.selectedCategory === 'all'
        ? points
        : points.filter((p) => p.category === state.selectedCategory);

      filtered.forEach((p) => {
        const marker = L.marker(p.coordinates, {
          icon: createCustomIcon(p.category, p.status),
        });
        marker.bindPopup(buildPopupHtml(p, isMuni), { maxWidth: 350 });
        marker.on('popupopen', () => {
          document.getElementById(`popup-stages-btn-${p.id}`)?.addEventListener('click', () => {
            openLeakStageModal(p);
          });
          document.getElementById(`popup-admin-btn-${p.id}`)?.addEventListener('click', () => {
            onOpenAdminReport?.(p.id);
          });
          if (p.hasPhoto && String(p.id).startsWith('leak-')) {
            apiFetch(`/leak-reports/${encodeURIComponent(p.id)}/photos`)
              .then((res) => {
                const photos = res.photos || res.data || [];
                const phBox = document.getElementById(`popup-photos-${p.id}`);
                if (phBox && photos.length) {
                  phBox.classList.remove('hidden');
                  phBox.innerHTML = photos.map((ph) =>
                    `<a href="${esc(ph.dataUrl)}" target="_blank" rel="noreferrer"><img src="${esc(ph.dataUrl)}" alt="${esc(ph.name)}" class="w-full h-14 object-cover rounded-md border border-line" /></a>`
                  ).join('');
                }
              })
              .catch(() => {});
          }
        });
        marker.addTo(markersLayerGroup);
      });
    }

    function searchMap(rawValue) {
      const q = normalizeKey(rawValue);
      if (!q) {
        state.searchFeedback = '';
        updateFeedback();
        return;
      }
      const dMatch = districtsData.find((item) => normalizeKey(item.displayName).includes(q));
      if (dMatch) {
        handleSelectDistrict(dMatch.key);
        return;
      }
      const demoNeigh = neighborhoods.find((n) => normalizeKey(n.name).includes(q));
      if (demoNeigh) {
        handleSelectNeighborhood(demoNeigh);
        return;
      }
      const geoFeature = geoCache?.neighborhoods?.features?.find((f) => normalizeKey(f.properties?.name || '').includes(q));
      if (geoFeature) {
        const props = geoFeature.properties || {};
        let coords = props.center;
        if (!coords && geoFeature.geometry) {
          try {
            const b = L.geoJSON(geoFeature).getBounds().getCenter();
            coords = [b.lat, b.lng];
          } catch {}
        }
        handleSelectNeighborhood({ ...props, source: 'OpenStreetMap', coordinates: coords });
        return;
      }
      state.searchFeedback = `"${String(rawValue).trim()}" ile eşleşen ilçe veya mahalle bulunamadı.`;
      updateFeedback();
    }

    refreshIcons(container);
    renderCategoryButtons();
    updateStatusBadge();
    renderSelectedNeighborhoodCard();
    renderDistrictPanel();
    drawMarkers();

    // Toolbar olayları
    document.getElementById('wm-search-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      searchMap(document.getElementById('wm-search-input')?.value || '');
    });
    document.getElementById('wm-search-input')?.addEventListener('input', (e) => {
      state.mapSearch = e.target.value;
      if (state.searchFeedback) { state.searchFeedback = ''; updateFeedback(); }
    });
    document.getElementById('wm-locate-btn')?.addEventListener('click', () => {
      if (!navigator.geolocation) return;
      navigator.geolocation.getCurrentPosition(({ coords }) => {
        mapInstance?.setView([coords.latitude, coords.longitude], 14);
      }, () => {}, { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 });
    });
    document.getElementById('wm-toolbar-district')?.addEventListener('change', (e) => {
      handleSelectDistrict(e.target.value);
    });
    document.getElementById('wm-btn-legend')?.addEventListener('click', () => {
      state.showLegend = !state.showLegend;
      document.getElementById('wm-legend-strip')?.classList.toggle('hidden', !state.showLegend);
    });
    document.getElementById('wm-btn-districts')?.addEventListener('click', (e) => {
      state.showDistrictsLayer = !state.showDistrictsLayer;
      e.currentTarget.className = `flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all border shadow-sm cursor-pointer ${
        state.showDistrictsLayer ? 'bg-accent-soft border-accent-line text-accent' : 'bg-muted border-line text-ink-3 hover:text-ink'
      }`;
      if (state.showDistrictsLayer) mapInstance?.addLayer(districtLayerGroup);
      else mapInstance?.removeLayer(districtLayerGroup);
    });
    document.getElementById('wm-btn-badges')?.addEventListener('click', (e) => {
      state.showDistrictBadges = !state.showDistrictBadges;
      e.currentTarget.className = `flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all border shadow-sm cursor-pointer ${
        state.showDistrictBadges ? 'bg-info-soft border-info-line text-info' : 'bg-muted border-line text-ink-3 hover:text-ink'
      }`;
      renderDistrictBadges();
    });
    document.getElementById('wm-btn-dma')?.addEventListener('click', (e) => {
      state.showDmaPressureLayer = !state.showDmaPressureLayer;
      e.currentTarget.className = `flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all border shadow-sm cursor-pointer ${
        state.showDmaPressureLayer ? 'bg-warn-soft border-warn-line text-warn ring-2 ring-warn-line' : 'bg-muted border-line text-ink-2 hover:text-ink'
      }`;
      districtsGeoRef?.setStyle(getDistrictStyle);
      neighGeoRef?.setStyle(getNeighborhoodStyle);
      updateStatusBadge();
    });
    document.getElementById('wm-btn-province')?.addEventListener('click', () => {
      state.searchFeedback = '';
      updateFeedback();
      state.selectedNeighborhoodInfo = null;
      renderSelectedNeighborhoodCard();
      mapInstance?.setView([38.68, 28.05], 9.3);
    });
    document.getElementById('wm-btn-pick-leak')?.addEventListener('click', () => {
      state.pickReportPointMode = !state.pickReportPointMode;
      const btn = document.getElementById('wm-btn-pick-leak');
      const mapEl = document.getElementById('wm-leaflet-map');
      if (btn) {
        btn.className = `flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all cursor-pointer ${
          state.pickReportPointMode ? 'bg-bad-soft border-bad-line text-bad shadow-sm' : 'bg-surface-2 text-ink-2 border-line hover:text-ink'
        }`;
      }
      if (mapEl) mapEl.style.cursor = state.pickReportPointMode ? 'crosshair' : '';
      state.searchFeedback = state.pickReportPointMode ? 'Kaçak bildirmek istediğiniz yere haritada tıklayın.' : '';
      updateFeedback();
    });
    mapInstance.on('click', (ev) => {
      if (!state.pickReportPointMode) return;
      state.pickReportPointMode = false;
      const mapEl = document.getElementById('wm-leaflet-map');
      if (mapEl) mapEl.style.cursor = '';
      state.searchFeedback = '';
      updateFeedback();
      onOpenReport?.([ev.latlng.lat, ev.latlng.lng]);
    });
    document.getElementById('wm-btn-report')?.addEventListener('click', () => onOpenReport?.());
    document.getElementById('wm-reset-focus')?.addEventListener('click', () => {
      mapInstance?.setView([38.68, 28.05], 9.3);
    });
  }

  window.SuyumWaterMap = { renderWaterMap };
})();
