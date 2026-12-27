(() => {
  const {
    apiFetch,
    apiUrl,
    asset,
    attachDialog,
    closeAllModals,
    esc,
    formatWhen,
    formatCurrencyShort,
    formatLitresShort,
    getTheme,
    loadModule,
    modalRoot: getModalRoot,
    refreshIcons,
    toggleTheme,
    track,
  } = window.SuyumApi;

  const TITLES = window.SUYUM?.titles || {};
  const BASE = window.SUYUM?.base || '';
  const TAB_IDS = ['watermap', 'aquaguard', 'aquacity', 'rainsave', 'myreports', 'cost', 'admin'];
  const INFO_LINKS = [
    ['sss', 'Sık Sorulan Sorular'],
    ['metodoloji', 'Veri ve Metodoloji'],
    ['hakkinda', 'Hakkında ve İletişim'],
    ['kvkk', 'KVKK Aydınlatma Metni'],
    ['gizlilik', 'Gizlilik'],
    ['kosullar', 'Kullanım Koşulları'],
  ];

  const root = document.getElementById('app-root');

  const urlTab = new URLSearchParams(window.location.search).get('tab');
  const initialTab = TAB_IDS.includes(urlTab) ? urlTab : 'watermap';

  const appState = {
    session: null, // sunucudan gelir; null ise giriş ekranı açıktır
    activeTab: initialTab,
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
  };

  /** Oturum yoksa site yerine giriş / kayıt ekranı gösterilir. */
  async function openAuth(infoMsg = '') {
    appState.session = null;
    stopTelemetry();
    closeAllModals();
    try {
      await loadModule('auth');
    } catch (e) {
      renderLoadError(e.message);
      return;
    }
    track('giris_acildi');
    document.title = 'Giriş Yap | SuyumGüvende';
    window.scrollTo(0, 0);
    window.SuyumAuth.renderAuthScreen(root, () => loadAndRenderApp(), { infoMsg });
  }

  function renderLoadError(message) {
    root.innerHTML = `
      <main class="min-h-screen flex items-center justify-center p-6">
        <div class="card p-8 max-w-md text-center space-y-3" role="alert">
          <h1 class="text-lg font-bold text-ink">Veriler yüklenemedi</h1>
          <p class="text-sm text-ink-2">${esc(message || 'Sunucuya ulaşılamıyor.')} Acil su arızaları için <a class="font-bold text-accent underline" href="tel:185">ALO 185</a>'i arayabilirsiniz.</p>
          <button type="button" id="load-retry" class="tap px-5 rounded-lg bg-accent-solid text-white text-sm font-bold cursor-pointer">Tekrar Dene</button>
        </div>
      </main>`;
    document.getElementById('load-retry').addEventListener('click', loadAndRenderApp);
  }

  async function loadAndRenderApp() {
    let boot;
    try {
      boot = await apiFetch('/bootstrap');
    } catch (e) {
      renderLoadError(e.status ? e.message : '');
      return;
    }
    if (!boot.session) {
      await openAuth();
      return;
    }
    appState.session = boot.session;
    appState.balance = boot.balance;
    appState.districtsData = boot.districts || [];
    appState.neighborhoods = boot.neighborhoods || [];
    appState.leakReports = boot.reports || [];
    appState.tariffs = boot.tariffs || [];
    appState.outages = boot.outages || [];
    appState.waterQuality = boot.waterQuality || [];
    appState.myDbReports = boot.myReports || [];

    const dbIds = new Set(appState.leakReports.map((r) => r.id));
    const basePoints = (boot.points || [])
      .filter((p) => !dbIds.has(p.id))
      .map((p) => ({ ...p, isSample: String(p.id).startsWith('p-') }));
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
      stageChecks: r.stageChecks || [],
      createdAt: r.createdAt,
      categoryType: r.categoryType || 'icme_suyu_hat',
      severity: r.severity,
      pipeDiameter: r.pipeDiameter || '',
      afterPhotoUrl: r.afterPhotoUrl || '',
      details: r.description,
      metric: `Aşama ${r.stage || (r.status === 'resolved' ? 4 : r.status === 'reviewing' ? 2 : 1)}/4 · ${r.status === 'resolved' ? 'Çözüldü' : r.status === 'reviewing' ? 'Müdahale / İnceleme' : 'Alındı'}`,
      hasPhoto: r.hasPhoto,
      reportDate: formatWhen(r.createdAt),
      isDbReport: true,
      // Kurulumla gelen tanıtım ihbarları "p-" ile başlar; vatandaş ihbarları "leak-"
      isSample: String(r.id).startsWith('p-'),
    }));
    // includes/db.php içindeki kurulum kayıtları; gerçek kesinti değildir
    const SEED_OUTAGES = ['DN200 Ana İsale Vana Yenileme', 'Depo Temizlik ve Dezenfeksiyon', 'Branşman Hat Patlağı Onarımı'];
    appState.outages.forEach((o) => { o.isSample = SEED_OUTAGES.includes(o.Baslik); });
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
        isSample: o.isSample,
        metric: `${o.Baslangic} → ${o.TahminiBitis}${Number(o.TankerDestegi) === 1 ? ' · Su Tankeri Destekli' : ''}`,
      }));
    appState.mapPoints = [...leakPoints, ...outagePoints, ...basePoints];
    appState.rainfallMonths = boot.rainfallMonths || [];
    appState.household = boot.household;

    renderShell();
  }

  // ---- Telefon ve tablette açılır menü ----
  function closeMenu(returnFocus = false) {
    const btn = document.getElementById('hdr-menu');
    if (btn?.getAttribute('aria-expanded') !== 'true') return;
    btn.setAttribute('aria-expanded', 'false');
    btn.setAttribute('aria-label', 'Menüyü aç');
    document.getElementById('mobile-menu').hidden = true;
    document.getElementById('menu-backdrop').hidden = true;
    document.documentElement.classList.remove('menu-open');
    if (returnFocus) btn.focus();
  }

  function openMenu() {
    const btn = document.getElementById('hdr-menu');
    const menu = document.getElementById('mobile-menu');
    btn.setAttribute('aria-expanded', 'true');
    btn.setAttribute('aria-label', 'Menüyü kapat');
    menu.hidden = false;
    document.getElementById('menu-backdrop').hidden = false;
    document.documentElement.classList.add('menu-open');
    // Üstteki bant sayfayla kaydığından menünün boyu açıldığı yere göre hesaplanır
    menu.style.maxHeight = `calc(100dvh - ${Math.round(menu.getBoundingClientRect().top)}px)`;
    (menu.querySelector('[aria-current="page"]') || menu.querySelector('button')).focus({ preventScroll: true });
  }

  document.addEventListener('keydown', (ev) => {
    const btn = document.getElementById('hdr-menu');
    if (btn?.getAttribute('aria-expanded') !== 'true') return;
    if (ev.key === 'Escape') {
      closeMenu(true);
      return;
    }
    if (ev.key !== 'Tab') return;
    // Odak menü ile onu açan düğme arasında döner
    const items = [btn, ...document.querySelectorAll('#mobile-menu button, #mobile-menu a')];
    const i = items.indexOf(document.activeElement);
    ev.preventDefault();
    items[(i + (ev.shiftKey ? -1 : 1) + items.length) % items.length].focus();
  });
  window.matchMedia('(min-width: 1024px)').addEventListener('change', () => closeMenu());

  async function logout() {
    closeMenu();
    stopTelemetry();
    try {
      await apiFetch('/auth/logout', { method: 'POST' });
    } catch (e) {
      window.alert('Çıkış yapılamadı. Bağlantınızı kontrol edip tekrar deneyin.');
      return;
    }
    appState.activeTab = 'watermap';
    loadAndRenderApp();
  }

  // Sekme başlıkları: büyük karşılama alanı yalnız Harita'da görünür
  const PAGE_INTRO = {
    aquaguard: ['Evim & Sayaç', 'Evinizin su tüketimini izleyin, olası tesisat kaçaklarını erkenden fark edin.'],
    aquacity: ['İlçeler', "Manisa'nın 17 ilçesinin su dengesini ve tüketimini karşılaştırın."],
    rainsave: ['Yağmur Hasadı', 'Çatınızdan biriktirebileceğiniz suyu ve sağlayacağı tasarrufu hesaplayın.'],
    myreports: ['İhbarlarım', 'Yaptığınız bildirimlerin hangi aşamada olduğunu görün.'],
    cost: ['Su Maliyeti', 'Suyun üretimden aboneye kadar olan maliyetini hesaplayın.'],
    admin: ['Yönetim', 'İhbarları, kesintileri ve şebeke kayıtlarını yönetin.'],
  };

  // toContent: haritada bir noktaya gidilirken karşılama alanını atlayıp doğrudan içeriğe iner
  function setTab(tab, toContent = false) {
    const changed = appState.activeTab !== tab;
    closeAllModals();
    appState.activeTab = tab;
    track('sekme', tab);
    const url = new URL(window.location.href);
    url.searchParams.set('tab', tab);
    window.history.replaceState({}, '', url);
    renderShell();
    if (toContent) document.getElementById('module-container')?.scrollIntoView({ block: 'start' });
    else if (changed) window.scrollTo(0, 0);
  }

  let telemetrySource = null;

  const TELEMETRY_LABELS = {
    'SONDAJ_KUYULARI': 'Sondaj Kuyuları',
    'AKPINAR_TERFI': 'Akpınar Terfi',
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

  function stopTelemetry() {
    if (telemetrySource) { telemetrySource.close(); telemetrySource = null; }
  }

  function startTicker() {
    stopTelemetry();

    const fallback = [
      { label: 'SONDAJ_KUYULARI', value: '2.140+ KUYU', status: 'good' },
      { label: 'AKPINAR_TERFI', value: '410 L/sn', status: 'good' },
      { label: 'YUNUSEMRE_DMA_04', value: '3,28 bar', status: 'good' },
      { label: 'MNF_GECE_DEBISI', value: '14,2 m³/sa', status: 'warn' },
    ];
    renderTelemetryItems(fallback, false, true);

    if (typeof EventSource !== 'undefined') {
      telemetrySource = new EventSource(apiUrl('/stream/telemetry'));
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

  function reportCardHtml(r, canCancel) {
    const S = window.SuyumStages;
    const stg = S.stageOf(r);
    return `
                <div class="card p-5 space-y-3">
                  <div class="flex items-start justify-between gap-2">
                    <div>
                      <div class="flex flex-wrap items-center gap-1.5">
                        <span class="stg-badge stg-c${stg}">Aşama ${stg}/4</span>
                        <span class="px-2 py-0.5 rounded-full text-[11px] bg-surface-2 border border-line text-ink-2">${esc(S.CATEGORIES[r.categoryType] || 'İçme suyu')}</span>
                      </div>
                      <h3 class="text-sm font-bold text-ink mt-1.5">${esc(r.district)} · ${esc(r.neighborhood)}${r.street ? ` (${esc(r.street)})` : ''}</h3>
                    </div>
                    <span class="text-[11px] font-mono text-ink-3">${esc(r.id)}</span>
                  </div>
                  <p class="text-xs text-ink-2 leading-relaxed">${esc(r.description)}</p>
                  ${S.track(r)}
                  <div class="stg-c${stg} space-y-3">
                    ${S.hero(r, stg)}
                    ${r.stageNote ? `<div class="stg-quote"><small>${esc(r.assignedTeam || 'Ekip notu')}</small>${esc(r.stageNote)}</div>` : r.assignedTeam ? `<p class="text-xs text-ink-2">Sorumlu ekip: <strong class="text-ink">${esc(r.assignedTeam)}</strong></p>` : ''}
                    ${S.guidance(r, stg)}
                    <details class="text-xs">
                      <summary class="py-3 cursor-pointer font-semibold text-accent">Bu aşamadaki işleri göster</summary>
                      ${S.stepList(r, stg) || '<p class="text-ink-3">Bu ihbarda tek tek işaretlenmiş iş kaydı yok.</p>'}
                    </details>
                  </div>
                  ${(r.stageHistory || []).length ? `
                    <details class="text-xs">
                      <summary class="py-3 cursor-pointer font-semibold text-accent">İşlem geçmişi (${r.stageHistory.length})</summary>
                      <div class="pt-2">${S.history(r)}</div>
                    </details>` : ''}
                  ${r.afterPhotoUrl ? `
                    <div class="space-y-1">
                      <span class="text-[11px] font-semibold text-ok">Onarım Sonrası Saha Fotoğrafı:</span>
                      <a href="${esc(r.afterPhotoUrl)}" target="_blank" rel="noreferrer"><img src="${esc(r.afterPhotoUrl)}" alt="Onarım sonrası saha fotoğrafı" class="w-full h-32 object-cover rounded-xl border border-ok-line" /></a>
                    </div>
                  ` : ''}
                  <div class="flex items-center justify-between pt-2 border-t border-line text-[11px] text-ink-3">
                    <span>${esc(formatWhen(r.createdAt))}</span>
                    <div class="flex items-center gap-2">
                      <button type="button" data-myrep-map-lat="${r.lat}" data-myrep-map-lng="${r.lng}" class="tap text-accent font-semibold hover:underline cursor-pointer">Haritada Gör</button>
                      ${canCancel && stg < 4 ? `<button type="button" data-myrep-del="${esc(r.id)}" class="tap text-bad hover:underline cursor-pointer">İptal Et</button>` : ''}
                    </div>
                  </div>
                </div>
              `;
  }

  function renderMyReportsTab(container) {
    const reports = appState.myDbReports || [];
    container.innerHTML = `
      <div class="space-y-4 animate-fade-in">
        <div class="card p-5 flex flex-wrap items-center justify-between gap-3">
          <div class="flex items-center gap-3">
            <div class="flex h-10 w-10 items-center justify-center rounded-xl bg-accent-soft text-accent border border-accent-line">
              <i data-lucide="clipboard-list" class="w-5 h-5"></i>
            </div>
            <div>
              <h2 class="text-lg font-semibold text-ink">İhbarlarım &amp; Süreç Takibi</h2>
              <p class="text-xs text-ink-3">Kaçak ve arıza bildirimlerinizin 4 aşamalı güncel durumunu izleyin.</p>
            </div>
          </div>
          <button type="button" id="myrep-new-btn" class="tap inline-flex items-center gap-1.5 px-4 rounded-full bg-bad-solid text-white text-xs font-bold cursor-pointer shadow-sm">
            <i data-lucide="plus-circle" class="w-4 h-4"></i>
            <span>Yeni İhbar Oluştur</span>
          </button>
        </div>

        ${reports.length === 0 ? `
          <div class="card p-10 text-center space-y-3">
            <p class="text-sm font-semibold text-ink">Hesabınızda henüz bir ihbar yok</p>
            <p class="text-xs text-ink-3 max-w-md mx-auto">Sokakta gördüğünüz bir su kaçağını veya arızayı "Kaçak Bildir" butonuyla gönderdiğinizde tüm 4 aşamayı buradan takip edebilirsiniz.</p>
          </div>
        ` : `
          <div class="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">${reports.map((r) => reportCardHtml(r, true)).join('')}</div>
        `}
      </div>
    `;
    refreshIcons(container);

    document.getElementById('myrep-new-btn')?.addEventListener('click', () => openReportModal());
    container.querySelectorAll('[data-myrep-map-lat]').forEach((b) => {
      b.addEventListener('click', () => {
        appState.focusedCoords = [Number(b.getAttribute('data-myrep-map-lat')), Number(b.getAttribute('data-myrep-map-lng'))];
        setTab('watermap', true);
      });
    });
    container.querySelectorAll('[data-myrep-del]').forEach((b) => {
      b.addEventListener('click', async () => {
        if (!window.confirm('Bu bildirim kalıcı olarak silinecek. Emin misiniz?')) return;
        try {
          await apiFetch(`/leak-reports/${encodeURIComponent(b.getAttribute('data-myrep-del'))}`, { method: 'DELETE' });
        } catch (e) {
          window.alert(e.message);
          return;
        }
        loadAndRenderApp();
      });
    });
  }

  function renderShell() {
    closeMenu();
    const isMuni = appState.session?.role === 'municipality';
    if (!isMuni && (appState.activeTab === 'admin' || appState.activeTab === 'cost')) {
      appState.activeTab = 'watermap';
      window.history.replaceState({}, '', `${window.location.pathname}?tab=watermap`);
    }
    document.title = TITLES[appState.activeTab] || TITLES[''] || document.title;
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

    const menuBtn = (t) => `
      <li><button type="button" data-nav-tab="${t.id}" ${appState.activeTab === t.id ? 'aria-current="page"' : ''} class="menu-link">
        <i data-lucide="${t.icon}" class="w-5 h-5"></i><span>${t.label}</span></button></li>`;

    const isHome = !PAGE_INTRO[appState.activeTab];
    const [pageTitle, pageText] = PAGE_INTRO[appState.activeTab] || [];
    const stat = (attrs, value, label) => (attrs
      ? `<button type="button" ${attrs} class="civic-stat cursor-pointer"><strong>${value}</strong><span>${label}</span></button>`
      : `<div class="civic-stat"><strong>${value}</strong><span>${label}</span></div>`);
    const pageIntro = isHome ? '' : `
        <section class="civic-page-intro" aria-labelledby="page-title">
          <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
            <h1 id="page-title" class="font-display text-xl font-extrabold leading-tight text-ink">${esc(pageTitle)}</h1>
            <p class="mt-1 text-sm text-ink-3">${esc(pageText)}</p>
            ${appState.activeTab === 'admin' ? `
              <div class="civic-stats">
                ${stat('', newReports.length, 'Yeni ihbar')}
                ${stat('', reviewingReports.length, 'Sahada müdahale')}
                ${stat('id="hero-outages"', activeOutages.length, 'Aktif / planlı kesinti')}
                ${stat('data-nav-tab="cost"', `%${lossPct}`, 'Şebeke kaybı')}
              </div>` : ''}
          </div>
        </section>`;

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
          <span class="text-[15px] font-bold leading-tight">Konumla Kaçak Bildir</span>
          <span class="text-xs civic-tile-sub">Yaklaşık 1 dakika sürer</span>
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

    // Bölüm yeniden çizilene kadar yeri korunur; yoksa sayfa kısalıp kaydırma konumu atlar
    const keepHeight = document.getElementById('module-container')?.offsetHeight || 0;
    root.innerHTML = `
      <div class="min-h-screen bg-canvas text-ink flex flex-col relative overflow-x-clip">
        <a href="#module-container" class="sr-only focus:not-sr-only focus:absolute focus:z-[200] focus:top-2 focus:left-2 focus:px-4 focus:py-2 focus:rounded-lg focus:bg-surface focus:text-ink focus:shadow-float">İçeriğe geç</a>

        <!-- Üst bilgi şeridi -->
        <div class="civic-topbar text-xs">
          <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-11 flex items-center justify-between gap-3">
            <div class="flex items-center gap-2 min-w-0">
              <i data-lucide="landmark" class="w-3.5 h-3.5 shrink-0 text-[color:var(--brand-gold)]"></i>
              <span class="truncate"><span class="font-semibold text-white">Manisa Ortak Su Hizmetleri Platformu</span><span class="hidden md:inline"> · Pilot proje, MASKİ'nin resmi sitesi değildir</span></span>
            </div>
            <div class="flex items-center gap-4 shrink-0">
              <a href="tel:185" class="tap hidden sm:inline-flex items-center gap-1.5"><i data-lucide="phone" class="w-3.5 h-3.5"></i>ALO <strong class="text-white">185</strong></a>
              <button type="button" id="hdr-theme" class="tap inline-flex items-center justify-center gap-1.5 cursor-pointer" aria-label="${theme === 'dark' ? 'Açık görünüme geç' : 'Koyu görünüme geç'}">
                <i data-lucide="${theme === 'dark' ? 'sun' : 'moon'}" class="w-3.5 h-3.5"></i>
                <span class="hidden sm:inline">${theme === 'dark' ? 'Açık görünüm' : 'Koyu görünüm'}</span>
              </button>
            </div>
          </div>
        </div>

        <div id="menu-backdrop" hidden></div>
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
                <button type="button" id="hdr-report" class="flex items-center gap-2 px-3.5 sm:px-4 h-11 rounded-lg text-sm font-bold bg-bad-solid bg-bad-solid-hover text-white shadow-soft transition-colors cursor-pointer">
                  <i data-lucide="megaphone" class="w-4 h-4"></i>
                  <span class="hidden sm:inline">Konumla Kaçak Bildir</span>
                  <span class="sm:hidden">Bildir</span>
                </button>
                <div class="hdr-user flex items-center gap-2 pl-2 sm:pl-3 border-l border-line">
                  <span class="hidden md:flex items-center gap-2.5">
                    <span class="flex h-9 w-9 items-center justify-center rounded-full ${isMuni ? 'bg-accent-solid text-white' : 'bg-accent-soft text-accent'} text-xs font-bold">${esc(initials)}</span>
                    <span class="leading-tight">
                      <span class="block text-sm font-semibold text-ink max-w-[11rem] truncate">${esc(fullName)}</span>
                      <span class="flex items-center gap-1 text-[11px] font-semibold ${isMuni ? 'text-accent' : 'text-ok'}">
                        <i data-lucide="${isMuni ? 'badge-check' : 'user'}" class="w-3 h-3"></i>${roleLabel}
                      </span>
                    </span>
                  </span>
                  <button type="button" id="hdr-logout" aria-label="Çıkış Yap" class="tap flex items-center justify-center gap-1.5 px-3 rounded-lg border border-line bg-surface text-ink-2 hover:bg-surface-2 text-sm font-semibold transition-colors cursor-pointer" title="Çıkış Yap">
                    <i data-lucide="log-out" class="w-4 h-4"></i>
                    <span class="hidden lg:inline">Çıkış</span>
                  </button>
                </div>
                <button type="button" id="hdr-menu" aria-label="Menüyü aç" aria-expanded="false" aria-controls="mobile-menu" class="tap items-center justify-center rounded-lg border border-line bg-surface text-ink cursor-pointer">
                  <i data-lucide="menu" class="menu-ic-open w-5 h-5"></i>
                  <i data-lucide="x" class="menu-ic-close w-5 h-5"></i>
                </button>
              </div>
            </div>
          </div>

          <nav id="mobile-menu" aria-label="Menü" hidden>
            <div class="menu-user">
              <span class="flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${isMuni ? 'bg-accent-solid text-white' : 'bg-accent-soft text-accent'} text-sm font-bold">${esc(initials)}</span>
              <span class="min-w-0">
                <span class="block text-[15px] font-bold text-ink truncate">${esc(fullName)}</span>
                <span class="block text-xs font-semibold ${isMuni ? 'text-accent' : 'text-ok'}">${roleLabel}</span>
              </span>
            </div>
            <ul class="menu-list">${citizenTabs.map(menuBtn).join('')}</ul>
            ${muniTabs.length ? `<p class="menu-title">Belediye</p><ul class="menu-list">${muniTabs.map(menuBtn).join('')}</ul>` : ''}
            <div class="menu-foot">
              <a href="tel:185" class="menu-link"><i data-lucide="phone" class="w-5 h-5"></i><span>ALO 185 · Su arıza hattı</span></a>
              <button type="button" id="menu-logout" class="menu-link text-bad"><i data-lucide="log-out" class="w-5 h-5"></i><span>Çıkış Yap</span></button>
            </div>
          </nav>

          <nav aria-label="Ana menü" class="hdr-tabs border-t border-line">
            <div id="main-nav" class="max-w-7xl mx-auto px-2 sm:px-4 lg:px-6 flex items-stretch overflow-x-auto no-scrollbar">
              ${citizenTabs.map(navBtn).join('')}
              ${muniTabs.length ? `
                <span class="flex items-center pl-3 pr-1 ml-1 border-l border-line text-[11px] font-bold uppercase tracking-wider text-ink-3 whitespace-nowrap">Belediye</span>
                ${muniTabs.map(navBtn).join('')}
              ` : ''}
            </div>
          </nav>
        </header>

        <!-- Karşılama bandı (yalnız Harita); diğer sekmelerde kısa başlık -->
        ${isHome ? `<section class="civic-hero">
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
                    <p class="mt-1.5 inline-flex flex-wrap items-center gap-x-1.5 rounded-full border border-warn-line bg-warn-soft px-2.5 py-0.5 text-[11px] font-semibold text-warn">Pilot Senaryo Verisi · <a class="tap-grow underline" href="${esc(BASE)}/metodoloji">Kaynaklar</a></p>
                  </div>
                  <span class="flex h-9 w-9 items-center justify-center rounded-lg bg-accent-soft text-accent"><i data-lucide="activity" class="w-4 h-4"></i></span>
                </div>
                <div class="flex h-3 overflow-hidden rounded-full bg-muted" role="img" aria-label="Suyun yüzde ${measPct}'i aboneye ulaşıyor, yüzde ${lossPct}'i kayboluyor">
                  <div class="h-full bg-accent-solid" style="width:${100 - b.lossPercentage}%"></div>
                  <div class="h-full bg-bad-solid" style="width:${b.lossPercentage}%"></div>
                </div>
                <dl class="civic-balance divide-y divide-[color:var(--line)] rounded-lg border border-line text-sm">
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
                  class="w-full inline-flex items-center justify-center gap-1.5 h-11 rounded-lg border border-line bg-surface hover:bg-surface-2 text-xs font-semibold text-ink-2 cursor-pointer transition-colors">
                  <i data-lucide="${appState.showSummaryDetails ? 'chevron-up' : 'chevron-down'}" class="w-3.5 h-3.5 text-accent"></i>
                  <span>${appState.showSummaryDetails ? 'Detayları gizle' : 'Enerji, karbon ve hat simülasyonu'}</span>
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
        </section>` : pageIntro}

        ${activeOutages.length ? `
          <section id="outage-banner" class="scroll-mt-32 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 pt-5">
            <div class="rounded-xl border border-warn-line border-l-4 border-l-warn-solid bg-warn-soft px-4 ${isHome ? 'py-3' : 'py-1'} text-sm space-y-2.5" role="region" aria-label="Su kesintisi duyuruları">
              <div class="flex ${isHome ? 'flex-wrap' : ''} items-center justify-between gap-2">
                <div class="flex items-center gap-2.5 text-warn font-bold min-w-0">
                  <i data-lucide="alert-triangle" class="w-4 h-4 shrink-0"></i>
                  <span${isHome ? '' : ' class="truncate"'}>${isHome ? 'Duyuru: ' : ''}${activeOutages.length} ${isHome ? 'aktif / planlı su kesintisi' : 'su kesintisi'}${activeOutages.every((o) => o.isSample) ? ' (örnek veri)' : ''}</span>
                  <span class="hidden ${isHome ? 'md:inline' : ''} text-ink-2 font-normal truncate">— ${esc(activeOutages[0].Ilce)} / ${esc(activeOutages[0].Mahalle)}: ${esc(activeOutages[0].Baslik)} (${esc(activeOutages[0].TahminiBitis)})</span>
                </div>
                <button type="button" id="hdr-toggle-outages" aria-expanded="${appState.showOutagesList}" class="tap px-3 rounded-lg bg-surface border border-line text-xs font-semibold text-ink hover:bg-surface-2 cursor-pointer">
                  ${appState.showOutagesList ? 'Gizle' : (isHome ? 'Tüm kesintileri gör' : 'Göster')}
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
                      <div class="font-medium text-ink-2">${esc(o.Baslik)}${o.isSample ? ' · Örnek kayıt' : ''}</div>
                      <div class="text-[11px] text-ink-3">${esc(o.Baslangic)} → ${esc(o.TahminiBitis)}${Number(o.TankerDestegi) === 1 ? ' · Su tankeri destekli' : ''}</div>
                    </div>
                  `).join('')}
                </div>
              ` : ''}
            </div>
          </section>
        ` : ''}

        <main class="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6">
          <div id="module-container" class="scroll-mt-32" tabindex="-1" style="min-height:${keepHeight}px"></div>

          <!-- Vatandaş ↔ Belediye ortak süreç -->
          <section class="civic-process ${isHome ? '' : 'only-wide'} mt-14 pt-10 border-t border-line space-y-8" aria-labelledby="process-title">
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
          <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8 text-sm">
            <div class="space-y-3">
              <div class="flex items-center gap-2.5">
                <span class="civic-brand-mark flex h-9 w-9 items-center justify-center rounded-lg"><i data-lucide="droplets" class="w-4 h-4"></i></span>
                <span class="font-display text-lg font-extrabold text-white">SuyumGüvende</span>
              </div>
              <p class="text-xs leading-relaxed max-w-xs">Manisa'da vatandaşlar ile belediye su ekiplerini aynı bildirim ve bilgilendirme kanalında buluşturan ortak su hizmetleri platformu. Pilot projedir, MASKİ'nin resmi sitesi değildir.</p>
            </div>
            <div>
              <h4 class="text-xs font-bold uppercase tracking-wider mb-3">Hizmetler</h4>
              <ul class="space-y-2 text-xs">
                ${citizenTabs.map((t) => `<li><button type="button" data-nav-tab="${t.id}" class="cursor-pointer">${t.label.replace(/ \(\d+\)$/, '')}</button></li>`).join('')}
              </ul>
            </div>
            <div>
              <h4 class="text-xs font-bold uppercase tracking-wider mb-3">Bilgi</h4>
              <ul class="space-y-2 text-xs">
                ${INFO_LINKS.map(([slug, label]) => `<li><a href="${esc(BASE)}/${slug}">${esc(label)}</a></li>`).join('')}
              </ul>
            </div>
            <div>
              <h4 class="text-xs font-bold uppercase tracking-wider mb-3">Acil ve Resmi İşlemler</h4>
              <ul class="space-y-2.5 text-xs">
                <li class="flex items-center gap-2"><i data-lucide="phone" class="w-4 h-4 text-[color:var(--brand-gold)]"></i><a href="tel:185"><strong class="text-white">ALO 185</strong> · Su arıza hattı</a></li>
                <li class="flex items-center gap-2"><i data-lucide="siren" class="w-4 h-4 text-[color:var(--brand-gold)]"></i><a href="tel:112"><strong class="text-white">112</strong> · Can ve mal güvenliğini tehdit eden durumlar</a></li>
                <li class="flex items-center gap-2"><i data-lucide="external-link" class="w-4 h-4 text-[color:var(--brand-gold)]"></i><a href="https://www.manisasu.gov.tr/" target="_blank" rel="noopener">MASKİ resmi sitesi</a></li>
                <li class="flex items-center gap-2"><i data-lucide="external-link" class="w-4 h-4 text-[color:var(--brand-gold)]"></i><a href="https://www.turkiye.gov.tr/manisa-su-ve-kanalizasyon-idaresi-genel-mudurlugu" target="_blank" rel="noopener">e-Devlet MASKİ hizmetleri</a></li>
              </ul>
            </div>
          </div>
          <div class="border-t border-white/10">
            <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 text-[11px] text-white/60 flex flex-wrap justify-between gap-2">
              <span>© ${new Date().getFullYear()} SuyumGüvende · Manisa'nın suyunu birlikte koruyoruz.</span>
              <span>17 ilçe · ${(appState.neighborhoods || []).length || 98} pilot mahalle</span>
            </div>
          </div>
        </footer>
      </div>
    `;

    refreshIcons(root);
    if (isHome && appState.showSummaryDetails) {
      startTicker();
    } else {
      stopTelemetry();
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
    document.getElementById('hdr-logout')?.addEventListener('click', logout);
    document.getElementById('menu-logout')?.addEventListener('click', logout);
    document.getElementById('hdr-menu')?.addEventListener('click', (ev) => {
      if (ev.currentTarget.getAttribute('aria-expanded') === 'true') closeMenu(true);
      else openMenu();
    });
    document.getElementById('menu-backdrop')?.addEventListener('click', () => closeMenu(true));

    const nav = document.getElementById('main-nav');
    const updateNavHint = () => nav.classList.toggle('scroll-hint', nav.scrollWidth - nav.clientWidth - nav.scrollLeft > 8);
    nav.addEventListener('scroll', updateNavHint, { passive: true });
    const currentTab = nav.querySelector('[aria-current="page"]');
    if (currentTab) nav.scrollLeft = currentTab.offsetLeft - nav.clientWidth / 2 + currentTab.offsetWidth / 2;
    updateNavHint();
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
    renderModule(mc, isMuni).finally(() => { mc.style.minHeight = ''; });
  }

  async function renderModule(mc, isMuni) {
    const tab = appState.activeTab;
    mc.innerHTML = '<div class="card p-10 text-center text-sm text-ink-3" role="status">Yükleniyor…</div>';
    try {
      await loadModule(tab);
    } catch (e) {
      if (!mc.isConnected) return;
      mc.innerHTML = `<div class="card p-10 text-center text-sm text-bad" role="alert">${esc(e.message)}</div>`;
      return;
    }
    if (!mc.isConnected) return; // bu sırada başka sekmeye geçildi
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
          setTab('watermap', true);
        },
      });
    } else if (appState.activeTab === 'rainsave') {
      window.SuyumRainSave.renderRainSave(mc, { rainfallMonths: appState.rainfallMonths, tariffs: appState.tariffs });
    } else if (appState.activeTab === 'myreports') {
      renderMyReportsTab(mc);
    } else if (appState.activeTab === 'cost' && isMuni) {
      window.SuyumCost.renderCostModule(mc, { dbRole: appState.session?.dbRole || appState.session?.user?.dbRole });
    } else if (appState.activeTab === 'admin' && isMuni) {
      window.SuyumAdmin.renderAdminPanel(mc, {
        initialReportId: appState.selectedAdminReportId || null,
        dbRole: appState.session?.dbRole || appState.session?.user?.dbRole,
        districtsMeta: appState.districtsData,
        onDataChanged: loadAndRenderApp,
        onFocusMap: (coords) => {
          appState.focusedCoords = coords;
          setTab('watermap', true);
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
    const modalRoot = getModalRoot('report-modal-root');
    if (!initialConfirmed) track('ihbar_acildi');
    const photos = [];
    const districtNames = Array.from(new Set(appState.neighborhoods.map((n) => n.district))).sort((a, b) => a.localeCompare(b, 'tr'));
    let selectedDist = districtNames[0] || 'Yunusemre';
    let pinCoords = Array.isArray(initialCoords) && initialCoords.length === 2 ? [Number(initialCoords[0]), Number(initialCoords[1])] : null;
    let submittedInfo = initialConfirmed && initialConfirmed.id ? initialConfirmed : null;
    let submitting = false;
    let modalErr = '';
    let gpsMsg = '';
    let gpsOutside = '';      // "Manisa dışı" uyarısının başlığı; doluysa belirgin gösterilir
    let gpsAccuracy = null;   // metre; yalnızca GPS ile alınan konumda dolu
    let gpsWatchId = null;
    let gpsTimer = null;
    let selectedNeigh = null;
    let miniMap = null;
    let miniPin = null;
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
    // İl sınırı verisi alınamazsa: hiçbir mahalleye 15 km'den yakın olmayan konum Manisa dışında sayılır
    const MAX_KM_FROM_NEIGH = 15;
    /** Noktanın Manisa dışına uzaklığı (km); il içindeyse 0. */
    const kmOutside = async (lat, lng) => {
      const km = await loadModule('basemap').then(() => window.SuyumBasemap.kmOutsideManisa(lat, lng)).catch(() => null);
      if (km !== null) return km;
      const near = nearestNeighborhood(lat, lng);
      return near && near.km > MAX_KM_FROM_NEIGH ? near.km : 0;
    };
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
      if (best) { selectedDist = best.district; selectedNeigh = best.name; }
    }

    function destroyMiniMap() {
      if (miniMap) { miniMap.remove(); miniMap = null; miniPin = null; }
    }

    function initMiniMap(startLat, startLng) {
      destroyMiniMap();
      const mapEl = document.getElementById('rm-mini-map');
      if (!mapEl) return;
      loadModule('basemap').then(() => window.SuyumBasemap.createMap(mapEl, { center: [startLng, startLat], zoom: gpsAccuracy ? 16 : 13, minZoom: 7, maxZoom: 19 })).then((map) => {
        if (!map) return;
        if (!mapEl.isConnected) { map.remove(); return; }
        miniMap = map;
        // Harita yüklenirken mahalle değişmiş olabilir
        const [lat, lng] = pinCoords || [startLat, startLng];
        map.jumpTo({ center: [lng, lat] });
        map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
        miniPin = new maplibregl.Marker({ draggable: true, color: '#b0483d' }).setLngLat([lng, lat]).addTo(map);
        const setPoint = async (ll) => {
          const km = await kmOutside(ll.lat, ll.lng);
          if (miniMap !== map) return;
          if (km) {
            // İğne son geçerli yerine döner
            const [okLat, okLng] = pinCoords || [startLat, startLng];
            miniPin.setLngLat([okLng, okLat]);
            showGpsMessage('Seçtiğiniz nokta Manisa il sınırlarının dışında kalıyor, iğne önceki yerine alındı. Yalnızca Manisa içindeki ihbarları alabiliyoruz.', 'Bu nokta Manisa dışında');
            return;
          }
          // Elle düzeltme yapıldı: GPS doğruluk dairesi artık geçerli değil
          clearAccuracy();
          showGpsMessage('');
          pinCoords = [Number(ll.lat.toFixed(6)), Number(ll.lng.toFixed(6))];
          const badge = document.getElementById('rm-pin-label');
          if (badge) badge.textContent = `Seçili konum: ${pinCoords[0].toFixed(5)}, ${pinCoords[1].toFixed(5)}`;
        };
        miniPin.on('dragend', () => setPoint(miniPin.getLngLat()));
        map.on('click', (ev) => {
          miniPin.setLngLat(ev.lngLat);
          setPoint(ev.lngLat);
        });
        if (gpsAccuracy) {
          const radius = gpsAccuracy;
          const dLat = radius / 111320;
          const dLng = dLat / Math.cos(lat * Math.PI / 180);
          map.styleReady.then(() => {
            if (!gpsAccuracy || miniMap !== map) return;
            map.fitBounds([[lng - dLng, lat - dLat], [lng + dLng, lat + dLat]], { maxZoom: 17, padding: 10, duration: 0 });
            const ring = Array.from({ length: 65 }, (_, i) => {
              const a = (i / 64) * 2 * Math.PI;
              return [lng + dLng * Math.cos(a), lat + dLat * Math.sin(a)];
            });
            map.addSource('accuracy', { type: 'geojson', data: { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [ring] } } });
            map.addLayer({ id: 'accuracy', type: 'fill', source: 'accuracy', paint: { 'fill-color': '#2a6496', 'fill-opacity': 0.16, 'fill-outline-color': '#2a6496' } });
          });
        }
      }).catch(() => {
        if (mapEl.isConnected) mapEl.innerHTML = '<p class="p-4 text-xs text-warn">Harita yüklenemedi. Konum, seçtiğiniz mahallenin merkezi olarak gönderilir; adresi aşağıya yazın.</p>';
      });
    }

    // Formu yeniden çizmeden uyarıyı günceller; yazılan metinler silinmez
    function showGpsMessage(msg, outside = '') {
      gpsMsg = msg;
      gpsOutside = outside;
      const btn = document.getElementById('rm-gps');
      if (btn) { btn.disabled = false; btn.textContent = gpsAccuracy ? `GPS Alındı ✓ (${fmtAcc(gpsAccuracy)})` : 'Konumumu Al'; }
      const box = document.getElementById('rm-gps-msg');
      if (!box) return;
      box.innerHTML = !gpsMsg ? '' : gpsOutside ? `
        <div class="flex items-start gap-3 rounded-xl border border-bad-line bg-bad-soft p-3 text-bad">
          <i data-lucide="map-pin-off" class="w-5 h-5 shrink-0 mt-0.5"></i>
          <div>
            <strong class="block text-sm">${esc(gpsOutside)}</strong>
            <span class="block text-xs leading-relaxed mt-0.5">${esc(gpsMsg)}</span>
          </div>
        </div>` : `<p class="text-xs text-warn">${esc(gpsMsg)}</p>`;
      refreshIcons(box);
      if (gpsOutside) box.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }

    function clearAccuracy() {
      gpsAccuracy = null;
      if (miniMap?.getLayer('accuracy')) { miniMap.removeLayer('accuracy'); miniMap.removeSource('accuracy'); }
    }

    const closeReport = () => { stopGpsWatch(); destroyMiniMap(); modalRoot.innerHTML = ''; };

    /** Form yeniden çizilirken yazılanlar korunur. */
    function redrawKeepingInput() {
      const KEEP = ['rm-street', 'rm-desc', 'rm-cattype', 'rm-severity'];
      const typed = KEEP.map((id) => document.getElementById(id)?.value);
      drawModal();
      KEEP.forEach((id, i) => { const el = document.getElementById(id); if (el && typed[i] !== undefined) el.value = typed[i]; });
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
              <p class="text-xs text-ink-3">Bu bir pilot bildirimdir. Acil durumda ayrıca <a href="tel:185" class="font-bold text-accent underline">ALO 185</a>'i arayın.</p>
              <div class="flex flex-wrap justify-center gap-2 pt-2">
                <button type="button" id="rm-goto-mine" class="px-4 py-2 rounded-xl border border-accent-line bg-accent-soft text-xs font-semibold text-accent cursor-pointer">Durumu İzle</button>
                <button type="button" id="rm-new-report" class="px-4 py-2 rounded-xl border border-line text-xs font-medium text-ink-2 hover:bg-muted cursor-pointer">Yeni İhbar</button>
                <button type="button" id="rm-done-close" class="px-4 py-2 rounded-xl bg-accent-solid text-white text-xs font-semibold cursor-pointer">Kapat</button>
              </div>
            </div>
          </div>
        `;
        refreshIcons(modalRoot);
        attachDialog(modalRoot, closeReport);
        document.getElementById('rm-done-close')?.addEventListener('click', () => { modalRoot.innerHTML = ''; });
        document.getElementById('rm-goto-mine')?.addEventListener('click', () => { modalRoot.innerHTML = ''; setTab('myreports'); });
        document.getElementById('rm-new-report')?.addEventListener('click', () => { submittedInfo = null; submitting = false; photos.length = 0; modalErr = ''; drawModal(); });
        return;
      }

      modalRoot.innerHTML = `
        <div class="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 backdrop-blur-sm p-3 sm:p-4">
          <div class="modal-box w-full max-w-xl rounded-2xl border border-line bg-surface shadow-2xl animate-fade-in">
            <div class="modal-top relative h-24 bg-cover bg-center flex items-end p-5" style="background-image: linear-gradient(to top, rgba(10,76,82,0.92), rgba(10,76,82,0.35)), url('${asset('public/images/leak-report-bg.webp')}');">
              <div class="flex items-center justify-between w-full text-white">
                <div>
                  <span class="inline-flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-0.5 text-[10px] font-semibold text-white/95">ALO 185 · Mahalle Bildirimi</span>
                  <h3 class="font-display text-lg font-semibold mt-0.5">Su Kaçağı veya Arıza Bildir</h3>
                </div>
                <button type="button" id="rm-close" aria-label="Kapat" class="tap tap-icon rounded-full bg-black/25 hover:bg-black/45 text-white cursor-pointer"><i data-lucide="x" class="w-4 h-4"></i></button>
              </div>
            </div>
            <div class="modal-scroll p-5 space-y-3.5">
            ${modalErr ? `<div role="alert" class="rounded-xl border border-bad-line bg-bad-soft px-3.5 py-2 text-xs text-bad">${esc(modalErr)}</div>` : ''}
            <form id="rm-form" class="space-y-3">
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label for="rm-dist" class="block text-xs font-medium text-ink-2 mb-1">1. İlçe</label>
                  <select id="rm-dist" class="w-full rounded-xl border border-line bg-surface-2 px-3 py-2 text-xs text-ink">
                    ${districtNames.map((d) => `<option value="${esc(d)}" ${d === selectedDist ? 'selected' : ''}>${esc(d)}</option>`).join('')}
                  </select>
                </div>
                <div>
                  <label for="rm-neigh" class="block text-xs font-medium text-ink-2 mb-1">2. Mahalle</label>
                  <select id="rm-neigh" class="w-full rounded-xl border border-line bg-surface-2 px-3 py-2 text-xs text-ink">
                    ${distNeighs.map((n) => `<option value="${esc(n.name)}" data-dist="${esc(n.district)}" data-lat="${n.coordinates[0]}" data-lng="${n.coordinates[1]}" ${n.name === selectedNeigh ? 'selected' : ''}>${esc(n.name)}</option>`).join('')}
                  </select>
                </div>
              </div>

              <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label for="rm-cattype" class="block text-xs font-medium text-ink-2 mb-1">Arıza Türü</label>
                  <select id="rm-cattype" class="w-full rounded-xl border border-line bg-surface-2 px-3 py-2 text-xs text-ink">
                    <option value="icme_suyu_hat">İçme Suyu Ana Hat Patlağı</option>
                    <option value="bransman">Branşman / Sokak Sızıntısı</option>
                    <option value="kanalizasyon">Kanalizasyon / Tıkanıklık</option>
                    <option value="sayac_vana">Sayaç / Vana Arızası</option>
                    <option value="su_kalitesi">Su Kalitesi / Bulanıklık</option>
                  </select>
                </div>
                <div>
                  <label for="rm-severity" class="block text-xs font-medium text-ink-2 mb-1">Önem Derecesi</label>
                  <select id="rm-severity" class="w-full rounded-xl border border-line bg-surface-2 px-3 py-2 text-xs text-ink">
                    <option value="high">Yüksek (acil)</option>
                    <option value="medium" selected>Orta</option>
                    <option value="low">Düşük</option>
                  </select>
                </div>
              </div>

              <div class="flex items-center justify-between gap-2">
                <input id="rm-street" type="text" aria-label="Sokak, kapı numarası veya tarif" placeholder="Sokak / Kapı No / Tarif" class="flex-1 min-w-0 rounded-xl border border-line bg-surface-2 px-3 py-2 text-xs text-ink" />
                <button type="button" id="rm-gps" class="px-3 py-2 rounded-xl border border-accent-line bg-accent-soft text-accent text-xs font-semibold shrink-0 cursor-pointer">
                  ${gpsAccuracy ? `GPS Alındı ✓ (${fmtAcc(gpsAccuracy)})` : 'Konumumu Al'}
                </button>
              </div>
              <div id="rm-gps-msg" role="alert"></div>

              <!-- Haritadan Tam Nokta Seçici -->
              <div class="space-y-1">
                <div class="flex items-center justify-between text-[11px] text-ink-3">
                  <span>Haritaya tıklayarak veya iğneyi sürükleyerek tam noktayı seçin:</span>
                  <span id="rm-pin-label" class="font-mono text-accent whitespace-nowrap shrink-0 ml-2">${initLat.toFixed(5)}, ${initLng.toFixed(5)}</span>
                </div>
                <div id="rm-mini-map" class="w-full h-56 rounded-xl border border-line overflow-hidden"></div>
              </div>

              <div>
                <label for="rm-desc" class="block text-xs font-medium text-ink-2 mb-1">Açıklama</label>
                <div class="flex flex-wrap gap-1.5 mb-1.5">
                  ${QUICK_TAGS.map((t) => `<button type="button" data-qtag="${esc(t)}" class="px-2 py-0.5 rounded-md border border-line bg-surface-2 text-[11px] text-ink-2 hover:bg-muted cursor-pointer">+ ${esc(t)}</button>`).join('')}
                </div>
                <textarea id="rm-desc" rows="2" required placeholder="Sızıntı veya arıza hakkında kısa bilgi..." class="w-full rounded-xl border border-line bg-surface-2 px-3 py-2 text-xs text-ink"></textarea>
              </div>
              <div>
                <div class="flex items-center justify-between mb-1">
                  <span class="text-xs font-medium text-ink-2">Fotoğraf Ekle (En fazla 3)</span>
                  <span id="rm-photo-count" class="text-[11px] font-semibold text-ink-3">${photos.length}/3 fotoğraf</span>
                </div>
                <label id="rm-dropzone" for="rm-photos"
                  class="flex items-center justify-center gap-3 rounded-xl border-2 border-dashed border-line bg-surface-2 px-4 py-3 cursor-pointer transition-all hover:border-accent-line hover:bg-accent-soft">
                  <input id="rm-photos" type="file" accept="image/*" multiple class="sr-only" />
                  <i data-lucide="image-plus" class="w-5 h-5 text-accent"></i>
                  <span class="text-xs font-medium text-ink-2">Fotoğraf seçmek için tıklayın veya sürükleyin (JPG/PNG/WebP)</span>
                </label>
                <div id="rm-photo-previews" class="${photos.length ? 'grid grid-cols-3 gap-2.5 mt-2' : 'hidden'}"></div>
              </div>
              <p class="text-xs text-ink-3 leading-relaxed">Bildiriminizin ayrıntısını siteye giriş yapan kullanıcılar ve belediye ekibi görebilir; fotoğrafı yalnızca siz ve belediye ekibi görürsünüz. Fotoğrafta yüz veya plaka olmamasına dikkat edin. <a href="${esc(BASE)}/kvkk" target="_blank" class="text-accent underline">KVKK Aydınlatma Metni</a></p>
              <div class="flex justify-end gap-2 pt-2">
                <button type="button" id="rm-cancel" class="tap px-4 rounded-full border border-line bg-surface-2 text-xs font-semibold text-ink-2 hover:text-ink cursor-pointer">Vazgeç</button>
                <button type="submit" id="rm-submit-btn" ${submitting ? 'disabled' : ''} class="tap flex items-center gap-1.5 px-5 rounded-full bg-bad-solid hover:bg-bad-solid-hover text-white text-xs font-bold cursor-pointer shadow-sm disabled:opacity-50">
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
      attachDialog(modalRoot, closeReport);
      bindModalEvents();
      showGpsMessage(gpsMsg, gpsOutside);
      initMiniMap(initLat, initLng);
    }

    function bindModalEvents() {
      document.getElementById('rm-close')?.addEventListener('click', closeReport);
      document.getElementById('rm-cancel')?.addEventListener('click', closeReport);

      document.getElementById('rm-dist')?.addEventListener('change', (e) => {
        selectedDist = e.target.value;
        selectedNeigh = null;
        pinCoords = null;
        gpsAccuracy = null;
        gpsMsg = '';
        gpsOutside = '';
        redrawKeepingInput();
      });
      document.getElementById('rm-neigh')?.addEventListener('change', (e) => {
        const opt = e.target.options[e.target.selectedIndex];
        const lat = Number(opt?.getAttribute('data-lat') || 38.6191);
        const lng = Number(opt?.getAttribute('data-lng') || 27.4289);
        selectedNeigh = e.target.value;
        pinCoords = [lat, lng];
        clearAccuracy();
        if (miniMap && miniPin) {
          miniPin.setLngLat([lng, lat]);
          miniMap.easeTo({ center: [lng, lat], zoom: 13 });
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
          showGpsMessage('Tarayıcınız GPS konum servisini desteklemiyor; haritadan elle seçebilirsiniz.');
          return;
        }
        if (gpsWatchId !== null) return; // zaten ölçüm sürüyor
        if (!window.isSecureContext) {
          showGpsMessage('Konum yalnızca HTTPS veya localhost üzerinden alınabilir; lütfen haritadan işaretleyin.');
          return;
        }
        showGpsMessage('');
        const btn = document.getElementById('rm-gps');
        if (btn) { btn.textContent = 'Konum aranıyor…'; btn.disabled = true; }

        // Tek seferlik getCurrentPosition çoğu zaman ilk (kaba, önbellekteki veya IP tabanlı)
        // sonucu döndürür. Bunun yerine birkaç saniye boyunca yüksek doğruluklu ölçümleri
        // izleyip en iyisini (en küçük hata yarıçapı) seçiyoruz.
        const TARGET_ACC = 25;     // metre — bu kadar iyiyse hemen bitir
        const MAX_WAIT = 15000;    // ms
        let best = null;

        const finish = async (err) => {
          stopGpsWatch();
          if (!best) {
            showGpsMessage(err && err.code === 1
              ? 'Konum izni reddedildi. Tarayıcı adres çubuğundaki kilit simgesinden izin verebilir veya haritadan nokta seçebilirsiniz.'
              : 'GPS konumu alınamadı. Lütfen haritadan elle işaretleyin.');
            return;
          }
          const { latitude: lat, longitude: lng, accuracy } = best.coords;
          const near = nearestNeighborhood(lat, lng);
          const km = await kmOutside(lat, lng);
          if (!document.getElementById('rm-gps')) return; // form bu sırada kapatıldı
          if (km) {
            const away = km >= 1 ? `yaklaşık ${Math.round(km)} km` : 'az farkla';
            showGpsMessage(`Konumunuz il sınırının ${away} dışında görünüyor. Yalnızca Manisa içindeki ihbarları alabiliyoruz. Manisa'daki bir yeri bildirecekseniz ilçe ve mahalleyi seçip aşağıdaki haritadan işaretleyin.${accuracy > MAX_USABLE_ACC ? ` Cihazınız konumu kabaca tahmin etti (${fmtAcc(accuracy)}); Manisa'daysanız telefondan GPS açıkken deneyin.` : ''}`, 'Konumunuz Manisa dışında');
            return;
          }
          if (accuracy > MAX_USABLE_ACC) {
            showGpsMessage(`Konum çok düşük hassasiyetle alındı (${fmtAcc(accuracy)}). Bilgisayarlarda konum genellikle internet üzerinden tahmin edilir. Lütfen ilçe/mahalleyi seçip haritadan doğru noktayı işaretleyin veya telefondan GPS açık şekilde deneyin.`);
            return;
          }
          pinCoords = [Number(lat.toFixed(6)), Number(lng.toFixed(6))];
          gpsAccuracy = accuracy;
          if (near) { selectedDist = near.district; selectedNeigh = near.name; }
          gpsOutside = '';
          gpsMsg = accuracy > 150
            ? `Konum düşük hassasiyetle alındı (${fmtAcc(accuracy)}). İğneyi sürükleyerek tam noktayı düzeltin; telefonda konum servisini (GPS) açmak doğruluğu artırır.`
            : '';
          redrawKeepingInput();
          const badge = document.getElementById('rm-pin-label');
          if (badge) badge.textContent = `GPS: ${pinCoords[0].toFixed(5)}, ${pinCoords[1].toFixed(5)} (${fmtAcc(accuracy)})`;
        };

        gpsWatchId = navigator.geolocation.watchPosition(
          (pos) => {
            if (!best || pos.coords.accuracy < best.coords.accuracy) best = pos;
            const b = document.getElementById('rm-gps');
            if (b) b.textContent = `Aranıyor… ${fmtAcc(best.coords.accuracy)}`;
            if (best.coords.accuracy <= TARGET_ACC) { finish(); return; }
            // Hata payı düşüldüğünde bile il dışındaysa beklemeden uyar
            const { latitude, longitude, accuracy } = pos.coords;
            kmOutside(latitude, longitude).then((km) => { if (km > accuracy / 1000 && gpsWatchId !== null) finish(); });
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
            <img src="${p.dataUrl}" alt="Eklenen fotoğraf ${idx + 1}" class="w-full h-20 object-cover" />
            <button type="button" data-rm-photo="${idx}" aria-label="Fotoğrafı kaldır"
              class="absolute top-0.5 right-0.5 w-11 h-11 rounded-full bg-black/75 hover:bg-bad-solid text-white flex items-center justify-center text-xs cursor-pointer transition-colors">×</button>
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
          usedGps: gpsAccuracy !== null,
        };
        try {
          const res = await apiFetch('/leak-reports', { method: 'POST', body: JSON.stringify(payload) });
          const confirmObj = { id: res.report.id, neighborhood: payload.neighborhood };
          stopGpsWatch();
          destroyMiniMap();
          await loadAndRenderApp();
          openReportModal(confirmObj);
        } catch (err) {
          if (!appState.session) return; // oturum bitti, giriş ekranı açıldı
          submitting = false;
          modalErr = 'İhbar gönderilemedi: ' + (err.message || 'Bilinmeyen hata');
          redrawKeepingInput();
          modalRoot.querySelector('[role="alert"]')?.scrollIntoView({ block: 'nearest' });
        }
      });
    }

    drawModal();
  }

  // Oturum kullanım sırasında biterse giriş ekranına dönülür
  window.addEventListener('suyum:oturum-bitti', () => {
    if (appState.session) openAuth('Oturumunuz sona erdi. Devam etmek için yeniden giriş yapın.');
  });

  loadAndRenderApp();
})();
