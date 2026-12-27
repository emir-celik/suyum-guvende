(() => {
  const { apiFetch, esc, formatNum, normalizeKey, refreshIcons, getChartOptions, getTheme } = window.SuyumApi;
  const { iconUrl, chipUrl, clusterProperties, clusterIcon } = window.SuyumMapIcons;

  // [batı, güney], [doğu, kuzey]
  const MANISA_EXTENT = [[27.05, 38.05], [29.1, 39.4]];
  const MAX_BOUNDS = [[26.3, 37.5], [29.9, 39.95]];

  const MAP_CATEGORIES = [
    { id: 'all', label: 'Tümü', icon: 'layers' },
    { id: 'leak', label: 'İhbarlar' },
    { id: 'outage', label: 'Su Kesintileri' },
    { id: 'maintenance', label: 'Arızalar' },
    { id: 'fountain', label: 'Çeşmeler' },
    { id: 'reservoir', label: 'Su Depoları' },
    { id: 'rainwater', label: 'Yağmur Suyu' },
  ];
  const REPORT_CATEGORIES = ['leak', 'maintenance', 'outage'];

  let mapInstance = null;
  let renderSeq = 0;
  let geoCache = null;
  let districtTrendChart = null;

  async function loadGeoLayers() {
    if (geoCache) return geoCache;
    const [mask, districts] = await Promise.all([
      window.SuyumBasemap.loadMask(),
      fetch(window.SuyumApi.asset('public/manisa-districts.geojson')).then((r) => r.json()).catch(() => null),
    ]);
    geoCache = { mask, districts };
    return geoCache;
  }

  const { stageOf } = window.SuyumStages;
  const Stages = window.SuyumStages;
  const iconKey = (p) => (p.category === 'leak' ? `leak-${stageOf(p)}` : p.category);

  function districtTooltipHtml(d) {
    return `
      <div class="text-[11px] text-ink-3 leading-relaxed">
        <strong class="block text-[13px] text-accent">${esc(d.displayName)} İlçesi</strong>
        Nüfus: <strong class="text-ink">${formatNum(d.population || 0)}</strong><br/>
        Günlük tüketim: <strong class="text-ink">${((d.dailyConsumedLitres || 0) / 1000000).toFixed(1)} M Litre</strong><br/>
        Kayıp oranı: <strong class="text-bad">%${(d.lossPercentage || 0).toFixed(1)}</strong>
      </div>`;
  }

  const SAMPLE_NOTE = '<div class="rounded-lg border border-warn-line bg-warn-soft px-2.5 py-1.5 text-xs text-warn"><strong>Örnek kayıt.</strong> Tanıtım amaçlıdır, gerçek bir olayı göstermez.</div>';

  function buildPopupHtml(point, isMuni) {
    const stg = stageOf(point);
    const stgInfo = Stages.get(stg);
    const isLeak = point.category === 'leak';
    return `
      <div class="p-1.5 space-y-2.5 w-[270px] max-w-full text-ink" id="popup-box-${esc(point.id)}">
        <div class="flex items-start gap-2.5 pr-7">
          <img src="${chipUrl(point.category)}" alt="" class="h-9 w-9 shrink-0" />
          <div class="min-w-0">
            <span class="block font-bold text-[15px] text-ink leading-snug">${esc(point.title)}</span>
            <span class="block text-xs text-ink-3 mt-0.5">${esc([point.district, point.neighborhood].filter(Boolean).join(' · '))}</span>
          </div>
        </div>
        ${point.isSample ? SAMPLE_NOTE : ''}
        <p class="text-xs text-ink-2 leading-relaxed">${esc(point.details)}</p>
        ${(!isLeak && point.metric) ? `<div class="p-2 rounded-lg bg-muted text-xs font-medium text-ok border border-line">${esc(point.metric)}</div>` : ''}
        <div id="popup-photos-${esc(point.id)}" class="hidden grid grid-cols-3 gap-1.5"></div>
        ${isLeak ? `
          <div class="rounded-xl border border-line bg-surface-2 p-3 space-y-2">
            <div class="flex items-center justify-between gap-2 text-xs">
              <span class="font-bold text-ink">${esc(stgInfo.title)}</span>
              <span class="stg-badge stg-c${stg}">${stg}/4</span>
            </div>
            ${Stages.bar(stg)}
            <p class="text-[11px] text-ink-2 leading-relaxed">${esc(stgInfo.citizen)}</p>
            <div class="flex flex-wrap items-center justify-between gap-1.5 pt-1 border-t border-line text-[11px] text-ink-3">
              <span>Ekip: <strong class="text-ink-2">${esc(point.assignedTeam || stgInfo.unit)}</strong></span>
              <span>Hedef: <strong class="text-ink-2">${esc(stgInfo.target)}</strong></span>
            </div>
            ${point.stageNote ? `<div class="rounded-lg bg-surface border border-line px-2 py-1 text-[11px] text-ink-2"><strong>Not:</strong> ${esc(point.stageNote)}</div>` : ''}
            <div class="flex items-center gap-1.5 pt-1">
              <button type="button" id="popup-stages-btn-${esc(point.id)}"
                class="flex-1 py-1.5 px-2.5 rounded-lg bg-accent-solid text-white text-[11px] font-bold cursor-pointer">
                Aşamaları Gör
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
        ${point.reportDate ? `<div class="text-[11px] text-ink-3">Bildirim tarihi: ${esc(point.reportDate)}</div>` : ''}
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
    
    const params = new URLSearchParams(window.location.search);
    const urlDist = normalizeKey(params.get('district') || '');

    const state = {
      selectedCategory: 'all',
      searchFeedback: '',
      selectedDistrictKey: (urlDist && districtMap[urlDist]?.key) ? districtMap[urlDist].key : 'yunusemre',
      selectedNeighborhoodInfo: null,
      panelTab: 'reports', // reports | overview | neighborhoods | trend
      panelNeighSearch: '',
      showDistrictsLayer: true,
      showDistrictBadges: true,
      showDmaPressureLayer: false,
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

    const layerToggle = (id, label, on) => `
      <label class="flex items-center gap-2.5 py-1 cursor-pointer"><input type="checkbox" id="${id}" class="h-4 w-4 accent-[color:var(--accent-solid)]" ${on ? 'checked' : ''} />${label}</label>`;

    container.innerHTML = `
      <div class="space-y-4 animate-fade-in">
        <div class="card p-4 space-y-3.5">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div class="min-w-0">
              <h2 class="text-xl font-bold text-ink">Manisa Su Haritası</h2>
              <p class="text-sm text-ink-3 mt-0.5">İhbarları, kesintileri, çeşmeleri ve su depolarını haritada görün.</p>
            </div>
            <div class="flex flex-wrap items-center gap-2">
              <button type="button" id="wm-btn-pick-leak" aria-pressed="false" class="wm-btn">
                <i data-lucide="crosshair" class="w-4 h-4"></i><span>Haritadan işaretle</span>
              </button>
              <button type="button" id="wm-btn-report" class="wm-btn bg-bad-solid bg-bad-solid-hover text-white" style="border-color:transparent">
                <i data-lucide="plus-circle" class="w-4 h-4"></i><span>Kaçak bildir</span>
              </button>
            </div>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <form id="wm-search-form" class="flex flex-1 min-w-[15rem] gap-2">
              <div class="flex items-center gap-2 bg-surface-2 rounded-lg border border-line px-3 min-w-0 flex-1">
                <i data-lucide="search" class="w-4 h-4 text-ink-3 shrink-0"></i>
                <input id="wm-search-input" type="search" aria-label="İlçe, mahalle veya çeşme ara" placeholder="İlçe, mahalle veya çeşme ara"
                  class="bg-transparent h-10 text-sm text-ink outline-none w-full min-w-0" />
              </div>
              <button type="submit" class="wm-btn">Ara</button>
            </form>
            <select id="wm-toolbar-district" aria-label="İlçe seç" class="h-10 bg-surface-2 text-ink font-semibold text-sm rounded-lg px-3 border border-line cursor-pointer">
              ${districtsData.map((d) => `<option value="${esc(d.key)}" ${d.key === state.selectedDistrictKey ? 'selected' : ''}>${esc(d.displayName)}</option>`).join('')}
            </select>
            <button type="button" id="wm-btn-province" class="wm-btn"><i data-lucide="maximize" class="w-4 h-4"></i><span>Tüm Manisa</span></button>
          </div>
          <div id="wm-cat-bar" class="flex flex-wrap items-center gap-1.5" role="group" aria-label="Haritada gösterilecek noktalar"></div>
        </div>

        <div id="wm-feedback-box" role="status" class="hidden px-3 py-2 rounded-lg border border-warn-line bg-warn-soft text-sm text-warn flex items-center justify-between gap-2"></div>

        <div class="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div id="wm-map-frame" class="scroll-mt-32 lg:col-span-7 xl:col-span-8 h-[min(72vh,640px)] min-h-[420px] sm:min-h-[520px] rounded-xl overflow-hidden border border-line shadow-sm relative bg-surface">
            <div id="wm-map" class="w-full h-full"></div>

            <div class="absolute top-3 left-3 z-10 flex flex-col items-start gap-2 max-w-[calc(100%-5rem)]">
              <div id="wm-status-badge" class="bg-surface px-3 py-1.5 rounded-lg border border-line shadow-sm text-sm text-ink pointer-events-none"></div>
              <details class="wm-layers bg-surface rounded-lg border border-line shadow-sm text-sm text-ink-2">
                <summary class="flex items-center gap-2 px-3 py-2 cursor-pointer font-semibold text-ink"><i data-lucide="layers" class="w-4 h-4"></i>Katmanlar ve işaretler</summary>
                <div class="px-3 pb-3 space-y-2.5 max-h-[20rem] overflow-y-auto">
                  <div>
                    ${layerToggle('wm-tg-districts', 'İlçe sınırları', true)}
                    ${layerToggle('wm-tg-badges', 'İlçe adları', true)}
                    ${layerToggle('wm-tg-dma', 'Kayıp riski renkleri (örnek veri)', false)}
                  </div>
                  <div class="grid gap-2 border-t border-line pt-2.5">
                    <span class="flex items-center gap-2"><img src="${iconUrl('leak-1')}" alt="" class="wm-legend-icon" />İhbar alındı</span>
                    <span class="flex items-center gap-2"><img src="${iconUrl('leak-2')}" alt="" class="wm-legend-icon" />Ekip yolda</span>
                    <span class="flex items-center gap-2"><img src="${iconUrl('leak-3')}" alt="" class="wm-legend-icon" />Onarımda</span>
                    <span class="flex items-center gap-2"><img src="${iconUrl('leak-4')}" alt="" class="wm-legend-icon" />Çözüldü</span>
                    <span class="flex items-center gap-2"><img src="${iconUrl('outage')}" alt="" class="wm-legend-icon" />Su kesintisi</span>
                    <span class="flex items-center gap-2"><img src="${iconUrl('maintenance')}" alt="" class="wm-legend-icon" />Arıza çalışması</span>
                    <span class="flex items-center gap-2"><img src="${iconUrl('reservoir')}" alt="" class="wm-legend-icon" />Su deposu</span>
                    <span class="flex items-center gap-2"><img src="${iconUrl('fountain')}" alt="" class="wm-legend-icon" />Çeşme</span>
                    <span class="flex items-center gap-2"><img src="${iconUrl('rainwater')}" alt="" class="wm-legend-icon" />Yağmur suyu toplama</span>
                    <span class="text-xs text-ink-3 leading-snug">Kaçak iğnesindeki dolu dilimler aşamayı,<br/>sayılı halkadaki renkler ihbar türlerini gösterir.</span>
                  </div>
                </div>
              </details>
              <div id="wm-geo-msg" role="alert" class="hidden max-w-sm rounded-lg border border-warn-line bg-warn-soft shadow-sm px-3 py-2 text-sm text-warn"></div>
            </div>

            <div class="absolute bottom-10 right-3 z-[1] hidden sm:flex items-center gap-3 bg-surface px-3.5 py-2 rounded-xl border border-line shadow-sm text-xs font-bold pointer-events-none">
              ${['leak', 'outage', 'maintenance', 'reservoir', 'fountain'].map((c) => `<span class="flex items-center gap-1.5 text-ink" title="${esc(MAP_CATEGORIES.find((x) => x.id === c).label)}"><img src="${chipUrl(c)}" alt="${esc(MAP_CATEGORIES.find((x) => x.id === c).label)}" class="h-5 w-5" />${catCounts[c] || 0}</span>`).join('')}
            </div>

            <div id="wm-selected-card" class="hidden absolute bottom-8 left-3 z-10 bg-surface p-4 rounded-xl border border-line shadow-float max-w-sm w-[calc(100%-1.5rem)] animate-fade-in text-xs space-y-3"></div>
          </div>

          <div class="lg:col-span-5 xl:col-span-4" id="wm-district-panel"></div>
        </div>
        <p class="text-xs text-ink-3">Depo, çeşme ve yağmur suyu noktaları ile "Örnek kayıt" yazan ihbar, kesinti ve arızalar tanıtım amaçlıdır.</p>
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
            class="flex items-center gap-1.5 px-3 h-9 rounded-full text-sm font-semibold border transition-colors whitespace-nowrap cursor-pointer ${
              isSelected ? 'bg-accent-solid border-transparent text-white' : 'border-line bg-surface-2 text-ink-2 hover:text-ink hover:bg-muted'
            }">
            ${cat.id === 'all' ? `<i data-lucide="${cat.icon}" class="w-4 h-4 shrink-0"></i>` : `<img src="${chipUrl(cat.id)}" alt="" class="h-5 w-5 shrink-0 -ml-1" />`}
            <span>${esc(cat.label)}</span>
            <span class="text-xs font-bold ${isSelected ? 'text-white' : 'text-ink-3'}">${count}</span>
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
      el.innerHTML = `Seçili ilçe: <strong>${esc(d?.displayName || '')}</strong>`;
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
        renderDistrictPanel();
      });
      document.getElementById('wm-snc-report')?.addEventListener('click', () => onOpenReport?.(info.coordinates));
      document.getElementById('wm-snc-aquacity')?.addEventListener('click', () => {
        onNavigateAquaCity?.(info.id, normalizeKey(info.district || state.selectedDistrictKey));
      });
    }

    function reportListHtml(list) {
      if (!list.length) return '<p class="p-5 text-center text-sm text-ink-3">Bu ilçede kayıtlı ihbar veya kesinti yok.</p>';
      return `<div class="space-y-1.5">${list.map((p) => {
        const label = p.category === 'leak' ? Stages.get(stageOf(p)).short : p.category === 'outage' ? 'Su kesintisi' : 'Arıza çalışması';
        return `
          <button type="button" data-wm-report="${esc(p.id)}" class="w-full text-left p-2.5 rounded-xl border border-line bg-surface-2 hover:border-accent-line hover:bg-muted cursor-pointer flex items-start gap-3">
            <img src="${iconUrl(iconKey(p))}" alt="" class="h-11 w-9 object-contain shrink-0" />
            <span class="min-w-0">
              <strong class="block text-sm text-ink leading-snug">${esc(p.title)}</strong>
              <span class="block text-xs text-ink-3 mt-0.5">${esc([label, p.neighborhood, p.isSample ? 'Örnek kayıt' : p.reportDate].filter(Boolean).join(' · '))}</span>
            </span>
          </button>`;
      }).join('')}</div>`;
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

      const districtReports = points
        .filter((p) => REPORT_CATEGORIES.includes(p.category) && normalizeKey(p.district) === normalizeKey(district.displayName))
        .sort((a, b) => stageOf(a) - stageOf(b));
      const infraCount = (cat) => points.filter((p) => p.category === cat && normalizeKey(p.district) === normalizeKey(district.displayName)).length;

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
                    İlçe paneli
                  </span>
                  <span class="text-[11px] font-bold px-2 py-0.5 rounded-full border ${riskCls}">
                    ${riskLabel}
                  </span>
                </div>
                <h3 class="text-xl font-semibold text-ink mt-1 leading-tight">${esc(district.displayName)} İlçesi</h3>
              </div>
            </div>
            <button type="button" id="wm-panel-reset" title="Varsayılan ilçeye dön" class="p-1.5 rounded-lg text-ink-3 hover:text-ink hover:bg-muted transition-colors cursor-pointer">
              <i data-lucide="x" class="w-5 h-5"></i>
            </button>
          </div>

          <div class="flex border-b border-line shrink-0 text-xs font-semibold">
            <button type="button" data-wm-ptab="reports" class="flex-1 py-2 text-center border-b-2 transition-all flex items-center justify-center gap-1.5 cursor-pointer ${state.panelTab === 'reports' ? 'border-accent-line text-accent font-bold bg-accent-soft' : 'border-transparent text-ink-3 hover:text-ink'}">
              <span>İhbarlar (${districtReports.length})</span>
            </button>
            <button type="button" data-wm-ptab="overview" class="flex-1 py-2 text-center border-b-2 transition-all flex items-center justify-center gap-1.5 cursor-pointer ${state.panelTab === 'overview' ? 'border-accent-line text-accent font-bold bg-accent-soft' : 'border-transparent text-ink-3 hover:text-ink'}">
              <span>Su Dengesi</span>
            </button>
            <button type="button" data-wm-ptab="neighborhoods" class="flex-1 py-2 text-center border-b-2 transition-all flex items-center justify-center gap-1.5 cursor-pointer ${state.panelTab === 'neighborhoods' ? 'border-ok-line text-ok font-bold bg-ok-soft' : 'border-transparent text-ink-3 hover:text-ink'}">
              <span>Mahalleler (${districtNeighs.length})</span>
            </button>
            <button type="button" data-wm-ptab="trend" class="flex-1 py-2 text-center border-b-2 transition-all flex items-center justify-center gap-1.5 cursor-pointer ${state.panelTab === 'trend' ? 'border-info-line text-info font-bold bg-info-soft' : 'border-transparent text-ink-3 hover:text-ink'}">
              <span>Haftalık</span>
            </button>
          </div>

          <div class="flex-1 overflow-y-auto no-scrollbar space-y-4 pr-1">
            ${state.panelTab === 'reports' ? reportListHtml(districtReports) : state.panelTab === 'overview' ? `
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
                    <span class="text-[11px] text-ink-3 flex items-center gap-1"><i data-lucide="droplet" class="w-3 h-3 text-ok"></i>Çeşme &amp; Depo</span>
                    <div class="text-base font-semibold text-ink mt-0.5">${infraCount('fountain')} çeşme · ${infraCount('reservoir')} depo</div>
                    <span class="text-[11px] text-ink-3">Örnek harita verisi</span>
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
                  <input id="wm-panel-nsearch" type="text" aria-label="${esc(district.displayName)} içinde mahalle ara" value="${esc(state.panelNeighSearch)}" placeholder="${esc(district.displayName)} içinde mahalle ara..."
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
            document.getElementById('wm-goto-neigh-tab')?.addEventListener('click', () => { state.panelTab = 'neighborhoods'; renderDistrictPanel(); });

      el.querySelectorAll('[data-wm-report]').forEach((row) => {
        row.addEventListener('click', () => {
          const p = points.find((x) => String(x.id) === row.getAttribute('data-wm-report'));
          if (!p) return;
          focusPoint(p);
        });
      });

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
                { label: 'Faydalı Tüketim', data: district.weeklyTrend.map((x) => x.consumedM3), backgroundColor: '#3b7ea6', hoverBackgroundColor: '#2f6a8d', borderRadius: 4 },
                { label: 'Kaçak / Kayıp', data: district.weeklyTrend.map((x) => x.lossM3), backgroundColor: '#b5594f', hoverBackgroundColor: '#9c483f', borderRadius: 4 },
              ],
            },
            options: getChartOptions({ unit: 'm³' }),
          });
        }
      }
    }

    // ---- Harita (MapLibre GL) ----
    const seq = ++renderSeq;
    // Önce bırakılır, sonra kapatılır: açık kalan kartın "close" olayı kapanan haritaya erişmesin
    const oldMap = mapInstance;
    mapInstance = null;
    oldMap?.remove();
    const RISK_COLOR = { high: '#f43f5e', medium: '#f59e0b', low: '#10b981' };
    const BADGE_MAX_ZOOM = 11;
    const EMPTY = { type: 'FeatureCollection', features: [] };
    const districtBounds = {};
    const labelPoints = {};
    let popup = null;
    let tooltip = null;
    let mapReady = false;
    let pendingView = null;
    let focusSeq = 0;
    const PIN_HEIGHT = 64;          // büyütülmüş iğnenin yüksekliği (px)
    const POINT_FROM_BOTTOM = 100;  // odaklanan noktanın harita altına uzaklığı (px)

    const toLngLat = (c) => [Number(c[1]), Number(c[0])];
    // Harita yüklenmeden gelen istekler saklanır, yükleme bitince uygulanır
    function moveMap(fn) {
      if (mapReady) fn(mapInstance);
      else pendingView = fn;
    }
    const goTo = (coords, zoom) => moveMap((m) => m.flyTo({ center: toLngLat(coords), zoom, duration: 900 }));
    const fitProvince = () => moveMap((m) => m.fitBounds(MANISA_EXTENT, { padding: 20, duration: 900 }));
    function fitDistrict(key) {
      moveMap((m) => {
        if (districtBounds[key]) m.fitBounds(districtBounds[key], { padding: 30, maxZoom: 12.5, duration: 900 });
        else if (districtMap[normalizeKey(key)]?.center) m.flyTo({ center: toLngLat(districtMap[normalizeKey(key)].center), zoom: 11 });
      });
    }

    // Üzerine gelinen veya kartı açık olan işaret büyütülür
    function setActivePoint(p) {
      mapInstance?.getSource('active')?.setData(!p ? EMPTY : {
        type: 'Feature',
        geometry: { type: 'Point', coordinates: toLngLat(p.coordinates) },
        properties: { icon: `wm-${iconKey(p)}`, pin: isReport(p.category) },
      });
    }

    function pointCollection(cats) {
      return {
        type: 'FeatureCollection',
        features: points
          .filter((p) => cats(p.category) && (state.selectedCategory === 'all' || p.category === state.selectedCategory))
          .map((p) => ({
            type: 'Feature',
            geometry: { type: 'Point', coordinates: toLngLat(p.coordinates) },
            properties: { id: String(p.id), icon: `wm-${iconKey(p)}` },
          })),
      };
    }
    const isReport = (c) => REPORT_CATEGORIES.includes(c);

    function drawMarkers() {
      if (!mapReady) return;
      popup?.remove();
      mapInstance.getSource('reports').setData(pointCollection(isReport));
      mapInstance.getSource('infra').setData(pointCollection((c) => !isReport(c)));
    }

    // Etiketi ilçe sınırı içinde, işaretlerden ve diğer etiketlerden en uzak boş noktaya koyar
    function placeDistrictLabels(features) {
      const inside = ([x, y], ring) => {
        let hit = false;
        for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
          const [ax, ay] = ring[i];
          const [bx, by] = ring[j];
          if ((ay > y) !== (by > y) && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) hit = !hit;
        }
        return hit;
      };
      // Etiket yatay olduğu için yandaki komşuya dikeydekinden daha çok yer bırakılır
      const dist = (a, b) => Math.hypot((a[0] - b[0]) / 2.2, a[1] - b[1]);
      // İğnenin gövdesi, gösterdiği noktanın üstünde kalır
      const taken = points.map((p) => {
        const [x, y] = toLngLat(p.coordinates);
        return [x, y + (isReport(p.category) ? 0.05 : 0)];
      });
      const GRID = 24;
      features
        .map((f) => ({ key: f.properties.k, ring: f.geometry.coordinates[0], b: districtBounds[f.properties.k] }))
        .sort((a, b) => (a.b.getEast() - a.b.getWest()) - (b.b.getEast() - b.b.getWest()))
        .forEach(({ key, ring, b }) => {
          let best = null;
          let bestScore = -1;
          for (let i = 1; i < GRID; i++) {
            for (let j = 1; j < GRID; j++) {
              const pt = [
                b.getWest() + ((b.getEast() - b.getWest()) * i) / GRID,
                b.getSouth() + ((b.getNorth() - b.getSouth()) * j) / GRID,
              ];
              if (!inside(pt, ring)) continue;
              const edge = Math.min(...ring.map((c) => dist(pt, c)));
              // Yeterince boşluk varsa ilçenin ortasına yakın olan seçilir
              const score = Math.min(0.17, edge * 2.5, ...taken.map((t) => dist(pt, t))) + edge * 0.3;
              if (score > bestScore) { bestScore = score; best = pt; }
            }
          }
          if (best) { labelPoints[key] = best; taken.push(best); }
        });
    }

    // Seçili ilçenin etiketi önceliklidir
    function drawDistrictBadges() {
      mapInstance.setLayoutProperty('district-badge', 'visibility', state.showDistrictBadges ? 'visible' : 'none');
      mapInstance.getSource('district-badges').setData({
        type: 'FeatureCollection',
        features: districtsData.filter((d) => d.center).map((d) => {
          const pop = d.population >= 1000 ? `${(d.population / 1000).toFixed(0)}K` : String(d.population);
          return {
            type: 'Feature',
            geometry: { type: 'Point', coordinates: labelPoints[d.key] || toLngLat(d.center) },
            properties: { k: d.key, name: d.displayName, pop, sel: d.key === state.selectedDistrictKey },
          };
        }),
      });
    }

    function refreshDistrictStyle() {
      if (!mapReady || !mapInstance.getLayer('district-fill')) return;
      const isSel = ['==', ['get', 'k'], state.selectedDistrictKey];
      const hover = ['boolean', ['feature-state', 'hover'], false];
      const risk = state.showDmaPressureLayer;
      mapInstance.setPaintProperty('district-fill', 'fill-color', risk
        ? ['match', ['get', 'risk'], 'high', RISK_COLOR.high, 'medium', RISK_COLOR.medium, RISK_COLOR.low]
        : ['case', isSel, '#00e5ff', '#38bdf8']);
      mapInstance.setPaintProperty('district-fill', 'fill-opacity', risk
        ? ['case', hover, 0.42, 0.32]
        // Yakınlaştıkça dolgu kaybolur, sokaklar net kalır
        : ['interpolate', ['linear'], ['zoom'], 10, ['case', isSel, 0.14, hover, 0.1, 0.02], 13, 0]);
      mapInstance.setFilter('district-line', ['!=', ['get', 'k'], state.selectedDistrictKey]);
      mapInstance.setFilter('district-selected', isSel);
      ['district-fill', 'district-line', 'district-selected'].forEach((id) => mapInstance.setLayoutProperty(id, 'visibility', state.showDistrictsLayer ? 'visible' : 'none'));
      drawDistrictBadges();
    }

    function openPointPopup(p) {
      popup?.remove();
      tooltip?.remove();
      popup = new maplibregl.Popup({ maxWidth: '310px', anchor: 'bottom', offset: isReport(p.category) ? PIN_HEIGHT : 24, focusAfterOpen: false })
        .setLngLat(toLngLat(p.coordinates))
        .setHTML(buildPopupHtml(p, isMuni))
        .addTo(mapInstance);
      setActivePoint(p);
      popup.on('close', () => setActivePoint(null));
      // Kart, iğnenin üstünde kalan boşluğa sığar; uzun içerik kartın içinde kayar
      const room = mapInstance.getContainer().clientHeight - POINT_FROM_BOTTOM - PIN_HEIGHT - 24;
      popup.getElement().querySelector('.maplibregl-popup-content').style.maxHeight = `${Math.min(room, 480)}px`;
      document.getElementById(`popup-stages-btn-${p.id}`)?.addEventListener('click', () => openLeakStageModal(p));
      document.getElementById(`popup-admin-btn-${p.id}`)?.addEventListener('click', () => onOpenAdminReport?.(p.id));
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
    }

    function focusPoint(p) {
      if (state.selectedCategory !== 'all' && state.selectedCategory !== p.category) {
        state.selectedCategory = 'all';
        renderCategoryButtons();
        drawMarkers();
      }
      document.getElementById('wm-map-frame')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      moveMap((m) => {
        popup?.remove();
        tooltip?.remove();
        m.stop();
        const request = ++focusSeq;
        setActivePoint(p);
        // Kart yakınlaşma bitince açılır; bu sırada başka işarete basıldıysa eskisi açılmaz
        m.once('moveend', () => { if (request === focusSeq && m === mapInstance) openPointPopup(p); });
        m.flyTo({
          center: toLngLat(p.coordinates),
          zoom: Math.max(m.getZoom(), 15),
          offset: [0, m.getContainer().clientHeight / 2 - POINT_FROM_BOTTOM],
          duration: 1000,
        });
      });
    }

    function selectDistrict(districtKey) {
      state.searchFeedback = '';
      updateFeedback();
      const d = districtMap[normalizeKey(districtKey)];
      if (!d) return null;
      state.selectedDistrictKey = d.key;
      state.selectedNeighborhoodInfo = null;
      const selEl = document.getElementById('wm-toolbar-district');
      if (selEl) selEl.value = d.key;
      updateStatusBadge();
      renderSelectedNeighborhoodCard();
      renderDistrictPanel();
      refreshDistrictStyle();
      return d;
    }

    function handleSelectDistrict(districtKey) {
      const d = selectDistrict(districtKey);
      if (d) fitDistrict(d.key);
    }

    function handleSelectNeighborhood(nInfo) {
      selectDistrict(nInfo.district || state.selectedDistrictKey);
      state.selectedNeighborhoodInfo = nInfo;
      renderSelectedNeighborhoodCard();
      renderDistrictPanel();
      const coords = nInfo.coordinates || nInfo.center;
      if (coords) goTo(coords, 13.7);
    }

    function setPickMode(on) {
      state.pickReportPointMode = on;
      const btn = document.getElementById('wm-btn-pick-leak');
      btn?.setAttribute('aria-pressed', String(on));
      if (mapInstance) mapInstance.getCanvas().style.cursor = on ? 'crosshair' : '';
      state.searchFeedback = on ? 'Kaçak bildirmek istediğiniz yere haritada tıklayın.' : '';
      updateFeedback();
    }

    const PIN_SIZE = (k) => ['interpolate', ['linear'], ['zoom'], 7, 0.72 * k, 12, k];
    const PLATE_SIZE = (k) => ['interpolate', ['linear'], ['zoom'], 7, 0.6 * k, 11, 0.92 * k];
    // İğnenin ucu görselin altındaki gölgeden 5 px yukarıdadır
    const PIN_LAYOUT = { 'icon-image': ['get', 'icon'], 'icon-anchor': 'bottom', 'icon-offset': [0, 5], 'icon-allow-overlap': true, 'icon-padding': 0 };

    function addPointLayers(map) {
      map.addSource('infra', { type: 'geojson', data: EMPTY });
      map.addLayer({
        id: 'infra-point', type: 'symbol', source: 'infra',
        layout: { 'icon-image': ['get', 'icon'], 'icon-allow-overlap': true, 'icon-size': PLATE_SIZE(1) },
      });
      map.addSource('reports', { type: 'geojson', data: EMPTY, cluster: true, clusterRadius: 46, clusterMaxZoom: 12, clusterProperties });
      map.addLayer({
        id: 'reports-cluster', type: 'symbol', source: 'reports', filter: ['has', 'point_count'],
        layout: { 'icon-image': clusterIcon, 'icon-allow-overlap': true, 'icon-padding': 0, 'icon-size': ['interpolate', ['linear'], ['zoom'], 7, 0.8, 10, 1] },
      });
      map.addLayer({
        id: 'reports-point', type: 'symbol', source: 'reports', filter: ['!', ['has', 'point_count']],
        layout: { ...PIN_LAYOUT, 'icon-size': PIN_SIZE(1) },
      });
      map.addSource('active', { type: 'geojson', data: EMPTY });
      map.addLayer({
        id: 'active-pin', type: 'symbol', source: 'active', filter: ['==', ['get', 'pin'], true],
        layout: { ...PIN_LAYOUT, 'icon-size': PIN_SIZE(1.18), 'icon-ignore-placement': true },
      });
      map.addLayer({
        id: 'active-plate', type: 'symbol', source: 'active', filter: ['==', ['get', 'pin'], false],
        layout: { 'icon-image': ['get', 'icon'], 'icon-allow-overlap': true, 'icon-ignore-placement': true, 'icon-size': PLATE_SIZE(1.18) },
      });
    }

    function showGeoMessage(title = '', msg = '') {
      const box = document.getElementById('wm-geo-msg');
      if (!box) return;
      box.classList.toggle('hidden', !title);
      box.innerHTML = title ? `
        <strong class="block">${esc(title)}</strong>
        <span class="block text-xs mt-0.5">${esc(msg)}</span>
        <button type="button" class="tap text-xs font-semibold underline underline-offset-2 cursor-pointer">Kapat</button>` : '';
      box.querySelector('button')?.addEventListener('click', () => showGeoMessage());
    }

    /** "Konumumu göster" düğmesi. MapLibre'nin hazır denetimi il sınırını bilmediği için konum gösterilmeden önce burada denetlenir. */
    function locateControl() {
      const MAX_ACCURACY = 5000; // metre; daha kaba sonuç internet bağlantısından tahmindir
      const el = document.createElement('div');
      let map = null;
      let marker = null;
      const clear = () => {
        marker?.remove();
        marker = null;
        if (map?.getLayer('my-accuracy')) { map.removeLayer('my-accuracy'); map.removeSource('my-accuracy'); }
      };
      const show = ({ latitude: lat, longitude: lng, accuracy }) => {
        const dot = document.createElement('div');
        dot.className = 'maplibregl-user-location-dot';
        marker = new maplibregl.Marker({ element: dot }).setLngLat([lng, lat]).addTo(map);
        const dLat = accuracy / 111320;
        const dLng = dLat / Math.cos(lat * Math.PI / 180);
        const ring = Array.from({ length: 65 }, (_, i) => {
          const a = (i / 64) * 2 * Math.PI;
          return [lng + dLng * Math.cos(a), lat + dLat * Math.sin(a)];
        });
        map.addSource('my-accuracy', { type: 'geojson', data: { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [ring] } } });
        map.addLayer({ id: 'my-accuracy', type: 'fill', source: 'my-accuracy', paint: { 'fill-color': '#1da1f2', 'fill-opacity': 0.18 } });
        map.fitBounds([[lng - dLng, lat - dLat], [lng + dLng, lat + dLat]], { maxZoom: 15, padding: 20, duration: 900 });
      };
      const locate = (btn) => {
        showGeoMessage();
        if (!navigator.geolocation || !window.isSecureContext) {
          showGeoMessage('Konum alınamıyor', 'Konum yalnızca HTTPS veya localhost üzerinden alınabilir. İlçe veya mahalle arayarak devam edebilirsiniz.');
          return;
        }
        const done = () => { btn.disabled = false; btn.classList.remove('maplibregl-ctrl-geolocate-waiting'); };
        btn.disabled = true;
        btn.classList.add('maplibregl-ctrl-geolocate-waiting');
        navigator.geolocation.getCurrentPosition(async (pos) => {
          const { latitude, longitude, accuracy } = pos.coords;
          const km = await window.SuyumBasemap.kmOutsideManisa(latitude, longitude);
          if (!el.isConnected) return; // harita bu sırada kapatıldı
          done();
          clear();
          if (km === null) {
            showGeoMessage('Konumunuz gösterilemedi', 'İl sınırı yüklenemedi. Bağlantınızı kontrol edip tekrar deneyin.');
          } else if (km > 0) {
            showGeoMessage('Konumunuz Manisa dışında', 'Harita yalnızca Manisa ilini kapsıyor. Manisa\'daysanız cihazınız konumu yanlış tahmin etmiş olabilir; ilçe veya mahalle arayarak devam edebilirsiniz.');
          } else if (accuracy > MAX_ACCURACY) {
            showGeoMessage('Konumunuz net alınamadı', `Cihazınız konumu yaklaşık ${Math.round(accuracy / 1000)} km hata payıyla tahmin etti. Telefonda GPS açıkken deneyin veya ilçe, mahalle arayın.`);
          } else {
            show(pos.coords);
          }
        }, (e) => {
          done();
          showGeoMessage('Konum alınamadı', e.code === 1
            ? 'Konum izni verilmedi. Adres çubuğundaki kilit simgesinden izin verebilirsiniz.'
            : 'İlçe veya mahalle arayarak devam edebilirsiniz.');
        }, { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 });
      };
      return {
        onAdd(m) {
          map = m;
          el.className = 'maplibregl-ctrl maplibregl-ctrl-group';
          el.innerHTML = '<button type="button" class="maplibregl-ctrl-geolocate" title="Konumumu göster" aria-label="Konumumu göster"><span class="maplibregl-ctrl-icon" aria-hidden="true"></span></button>';
          const btn = el.firstElementChild;
          btn.addEventListener('click', () => moveMap(() => locate(btn)));
          return el;
        },
        onRemove() { el.remove(); map = null; },
      };
    }

    async function initMap() {
      const mapEl = document.getElementById('wm-map');
      const [geo, map] = await Promise.all([
        loadGeoLayers(),
        window.SuyumBasemap.createMap(mapEl, {
          center: toLngLat(focusedCoords || districtMap[normalizeKey(state.selectedDistrictKey)]?.center || [38.632, 27.382]),
          zoom: focusedCoords ? 13.7 : 10.5,
          minZoom: 7,
          maxZoom: 18,
          maxBounds: MAX_BOUNDS,
        }),
      ]);
      if (!map) return;
      // Bu sırada harita yeniden çizildiyse (tema/sekme değişimi) eskisini bırak
      if (seq !== renderSeq || !mapEl.isConnected) { map.remove(); return; }
      mapInstance = map;

      map.touchZoomRotate.disableRotation();
      map.keyboard.disableRotation();
      map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
      map.addControl(locateControl(), 'top-right');
      map.addControl(new maplibregl.FullscreenControl({ container: document.getElementById('wm-map-frame') }), 'top-right');

      await Promise.all([map.styleReady, window.SuyumMapIcons.addTo(map, getTheme())]);
      if (seq !== renderSeq) return;

      if (geo.districts) {
        const data = {
          type: 'FeatureCollection',
          features: geo.districts.features.map((f, i) => {
            const d = districtMap[normalizeKey(f.properties?.key || f.properties?.name || '')];
            const k = d?.key || f.properties?.key || '';
            const b = new maplibregl.LngLatBounds();
            (f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates)
              .forEach((poly) => poly[0].forEach((c) => b.extend(c)));
            districtBounds[k] = b;
            return { ...f, id: i, properties: { k, risk: d?.riskLevel || 'low' } };
          }),
        };
        placeDistrictLabels(data.features);
        map.addSource('districts', { type: 'geojson', data });
        map.addLayer({ id: 'district-fill', type: 'fill', source: 'districts', paint: {} });
        map.addLayer({ id: 'district-line', type: 'line', source: 'districts', paint: { 'line-color': '#0284c7', 'line-width': 1.5, 'line-opacity': 0.8, 'line-dasharray': [2, 2.5] } });
        map.addLayer({ id: 'district-selected', type: 'line', source: 'districts', layout: { 'line-join': 'round' }, paint: { 'line-color': '#0ea5e9', 'line-width': 3.5 } });
      }
      if (geo.mask) {
        map.addSource('mask', { type: 'geojson', data: geo.mask });
        map.addLayer({ id: 'mask', type: 'fill', source: 'mask', paint: { 'fill-color': '#050b14', 'fill-opacity': 0.88 } });
        map.addLayer({ id: 'mask-line', type: 'line', source: 'mask', paint: { 'line-color': '#0d5bab', 'line-width': 2.5 } });
      }
      // İl görünümünde ilçe etiketleri altlıktaki yer adlarıyla üst üste binmesin
      map.getStyle().layers
        .filter((l) => ['place', 'place_labels', 'boundary_labels'].includes(l['source-layer']) && (l.minzoom || 0) < BADGE_MAX_ZOOM)
        .forEach((l) => {
          if ((l.maxzoom || 24) <= BADGE_MAX_ZOOM) map.setLayoutProperty(l.id, 'visibility', 'none');
          else map.setLayerZoomRange(l.id, BADGE_MAX_ZOOM, l.maxzoom || 24);
        });
      // Katman sırası: etiketler altta, simgeler ortada, ihbarlar her zaman en üstte
      const dark = getTheme() === 'dark';
      map.addSource('district-badges', { type: 'geojson', data: EMPTY });
      map.addLayer({
        id: 'district-badge', type: 'symbol', source: 'district-badges', maxzoom: BADGE_MAX_ZOOM,
        layout: {
          'text-field': ['step', ['zoom'],
            ['format', ['get', 'name'], {}], 8.5,
            ['format', ['get', 'name'], {}, ['concat', '   ', ['get', 'pop']], { 'font-scale': 0.82, 'text-color': ['case', ['get', 'sel'], '#d5e8fb', dark ? '#8fa6bd' : '#607587'] }]],
          'text-font': [map.boldFont],
          'text-size': ['interpolate', ['linear'], ['zoom'], 7, 11, 9, 13],
          'text-max-width': 20,
          'icon-image': ['case', ['get', 'sel'], 'wm-label-selected', 'wm-label'],
          'icon-text-fit': 'both',
          'symbol-sort-key': ['case', ['get', 'sel'], 0, 1],
          'text-variable-anchor': ['center', 'top', 'bottom', 'left', 'right', 'top-left', 'top-right', 'bottom-left', 'bottom-right'],
          'text-radial-offset': 0.3,
          'icon-padding': 0,
          'text-padding': 0,
        },
        paint: { 'text-color': ['case', ['get', 'sel'], '#ffffff', dark ? '#e3ecf5' : '#22384c'] },
      });
      addPointLayers(map);

      mapReady = true;
      refreshDistrictStyle();
      drawMarkers();
      if (pendingView) pendingView(map);
      else if (!focusedCoords && districtBounds[state.selectedDistrictKey]) {
        map.fitBounds(districtBounds[state.selectedDistrictKey], { padding: 30, maxZoom: 12.5, duration: 0 });
      }

      const HIT_LAYERS = ['reports-point', 'reports-cluster', 'infra-point', 'district-badge'];
      const hit = (pt) => map.queryRenderedFeatures(pt, { layers: HIT_LAYERS })[0];

      map.on('click', async (ev) => {
        if (state.pickReportPointMode) {
          const km = await window.SuyumBasemap.kmOutsideManisa(ev.lngLat.lat, ev.lngLat.lng);
          if (km) {
            state.searchFeedback = 'Seçtiğiniz nokta Manisa sınırları dışında. Lütfen il sınırları içinde bir yere tıklayın.';
            updateFeedback();
            return;
          }
          setPickMode(false);
          onOpenReport?.([ev.lngLat.lat, ev.lngLat.lng]);
          return;
        }
        const f = hit(ev.point);
        if (f?.properties.cluster) {
          const zoom = await map.getSource(f.source).getClusterExpansionZoom(f.properties.cluster_id);
          map.easeTo({ center: f.geometry.coordinates, zoom: zoom + 0.3, duration: 600 });
          return;
        }
        if (f?.layer.id === 'district-badge') { handleSelectDistrict(f.properties.k); return; }
        if (f) {
          const p = points.find((x) => String(x.id) === f.properties.id);
          if (p) focusPoint(p);
          return;
        }
        // Yakınken ilçe seçimi yalnızca paneli günceller; harita kullanıcının elinden kaymaz
        const d = map.getLayer('district-fill') && map.queryRenderedFeatures(ev.point, { layers: ['district-fill'] })[0];
        if (!d || d.properties.k === state.selectedDistrictKey) return;
        if (map.getZoom() < 9.5) handleSelectDistrict(d.properties.k);
        else selectDistrict(d.properties.k);
      });

      let hovered = null;
      let hoveredPoint = null;
      const setHover = (id) => {
        if (id === hovered) return;
        if (hovered !== null) map.setFeatureState({ source: 'districts', id: hovered }, { hover: false });
        if (id !== null) map.setFeatureState({ source: 'districts', id }, { hover: true });
        hovered = id;
      };
      const canHover = window.matchMedia('(hover: hover)').matches;
      tooltip = new maplibregl.Popup({ closeButton: false, closeOnClick: false, focusAfterOpen: false, className: 'wm-tooltip', offset: 16 });
      map.on('mousemove', (ev) => {
        const onPoint = hit(ev.point);
        if (!state.pickReportPointMode) map.getCanvas().style.cursor = onPoint ? 'pointer' : '';
        const overId = onPoint?.properties.id || null;
        if (overId !== hoveredPoint && !popup?.isOpen()) {
          hoveredPoint = overId;
          setActivePoint(points.find((x) => String(x.id) === overId));
        }
        if (!geo.districts) return;
        const f = map.queryRenderedFeatures(ev.point, { layers: ['district-fill'] })[0];
        setHover(f?.id ?? null);
        const d = f && districtMap[normalizeKey(f.properties.k)];
        const busy = onPoint || popup?.isOpen() || state.pickReportPointMode;
        // Sokak seviyesinde ilçe özeti haritayı kapatmasın
        if (!d || busy || !canHover || map.getZoom() >= BADGE_MAX_ZOOM + 1) { tooltip.remove(); return; }
        tooltip.setLngLat(ev.lngLat).setHTML(districtTooltipHtml(d));
        if (!tooltip.isOpen()) tooltip.addTo(map);
      });
      map.on('mouseout', () => { tooltip.remove(); if (geo.districts) setHover(null); });
    }

    function openLeakStageModal(p) {
      const mRoot = window.SuyumApi.modalRoot('wm-leak-stage-modal-root');
      const current = stageOf(p);
      let viewed = current;
      const close = () => { mRoot.innerHTML = ''; };

      function drawModal(first) {
        const scroll = mRoot.querySelector('[data-scroll]')?.scrollTop || 0;
        mRoot.innerHTML = `
          <div class="fixed inset-0 z-[2000] flex items-center justify-center bg-black/65 backdrop-blur-md p-3 sm:p-4" id="wm-lsm-backdrop">
            <div class="stg-modal ${first ? 'animate-fade-in' : ''}">
              <header class="stg-head stg-c${current}">
                <div class="min-w-0 space-y-1.5">
                  <span class="stg-badge">Aşama ${current}/4 · ${esc(Stages.get(current).title)}</span>
                  <h3 class="text-xl font-extrabold text-ink leading-snug">${esc(p.title)}</h3>
                  <p class="text-xs text-ink-2">${esc([p.district, p.neighborhood].filter(Boolean).join(' · '))}</p>
                </div>
                <button type="button" id="wm-lsm-close" aria-label="Kapat" class="tap tap-icon rounded-full border border-line bg-surface text-ink-3 hover:text-ink cursor-pointer shrink-0"><i data-lucide="x" class="w-4 h-4"></i></button>
              </header>
              <div data-scroll class="stg-body">
                <aside class="stg-side">
                  ${Stages.track(p, { selected: viewed, attr: 'wm-stage-bubble', rail: true })}
                  ${Stages.facts(p)}
                </aside>
                <div class="stg-main stg-c${viewed}">
                  ${p.isSample ? SAMPLE_NOTE : ''}
                  <div class="space-y-4" aria-live="polite">
                    ${Stages.hero(p, viewed)}
                    ${viewed === current && p.stageNote ? `<div class="stg-quote"><small>Ekibin notu</small>${esc(p.stageNote)}</div>` : ''}
                    ${Stages.stepList(p, viewed)}
                    ${Stages.guidance(p, viewed)}
                  </div>
                  ${p.afterPhotoUrl && viewed === 4 ? `<figure><figcaption class="stg-label">Onarım sonrası</figcaption><img src="${esc(p.afterPhotoUrl)}" alt="Onarım sonrası saha fotoğrafı" class="w-full max-h-72 object-cover rounded-xl border border-line" /></figure>` : ''}
                  ${p.details ? `<section><h4 class="stg-label">Bildirimde yazan</h4><p class="text-sm text-ink-2 leading-relaxed">${esc(p.details)}</p></section>` : ''}
                  <section class="stg-facts-inline"><h4 class="stg-label">İhbar bilgileri</h4>${Stages.facts(p)}</section>
                  <section><h4 class="stg-label">İşlem geçmişi</h4>${Stages.history(p)}</section>
                </div>
              </div>
              ${isMuni && p.isDbReport ? `
                <footer class="stg-foot">
                  <button type="button" id="wm-lsm-admin" class="tap px-5 rounded-lg bg-accent-solid hover:bg-accent-solid-hover text-white text-sm font-bold cursor-pointer">Yönetim panelinde güncelle</button>
                </footer>` : ''}
            </div>
          </div>`;
        refreshIcons(mRoot);
        window.SuyumApi.attachDialog(mRoot, close);
        mRoot.querySelector('[data-scroll]').scrollTop = scroll;
        document.getElementById('wm-lsm-close').addEventListener('click', close);
        document.getElementById('wm-lsm-backdrop').addEventListener('click', (e) => { if (e.target.id === 'wm-lsm-backdrop') close(); });
        document.getElementById('wm-lsm-admin')?.addEventListener('click', () => { close(); onOpenAdminReport?.(p.id); });
        mRoot.querySelectorAll('[data-wm-stage-bubble]').forEach((btn) => {
          btn.addEventListener('click', () => { viewed = Number(btn.getAttribute('data-wm-stage-bubble')); drawModal(false); mRoot.querySelector(`[data-wm-stage-bubble="${viewed}"]`).focus({ preventScroll: true }); });
        });
      }

      drawModal(true);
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
      const nMatch = neighborhoods.find((n) => normalizeKey(n.name).includes(q));
      if (nMatch) {
        handleSelectNeighborhood(nMatch);
        return;
      }
      const pMatch = points.find((p) => normalizeKey(p.title).includes(q));
      if (pMatch) {
        selectDistrict(pMatch.district);
        focusPoint(pMatch);
        return;
      }
      state.searchFeedback = `"${String(rawValue).trim()}" için sonuç bulunamadı.`;
      updateFeedback();
    }

    refreshIcons(container);
    renderCategoryButtons();
    updateStatusBadge();
    renderSelectedNeighborhoodCard();
    renderDistrictPanel();
    initMap();

    document.getElementById('wm-search-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      searchMap(document.getElementById('wm-search-input')?.value || '');
    });
    document.getElementById('wm-search-input')?.addEventListener('input', () => {
      if (state.searchFeedback) { state.searchFeedback = ''; updateFeedback(); }
    });
    document.getElementById('wm-toolbar-district')?.addEventListener('change', (e) => handleSelectDistrict(e.target.value));
    [['wm-tg-districts', 'showDistrictsLayer'], ['wm-tg-badges', 'showDistrictBadges'], ['wm-tg-dma', 'showDmaPressureLayer']].forEach(([id, key]) => {
      document.getElementById(id)?.addEventListener('change', (e) => {
        state[key] = e.target.checked;
        refreshDistrictStyle();
      });
    });
    document.getElementById('wm-btn-province')?.addEventListener('click', () => {
      state.selectedNeighborhoodInfo = null;
      renderSelectedNeighborhoodCard();
      fitProvince();
    });
    document.getElementById('wm-btn-pick-leak')?.addEventListener('click', () => setPickMode(!state.pickReportPointMode));
    document.getElementById('wm-btn-report')?.addEventListener('click', () => onOpenReport?.());
  }

  window.SuyumWaterMap = { renderWaterMap };
})();
