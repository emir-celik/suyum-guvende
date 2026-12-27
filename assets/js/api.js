(() => {
  const SITE = window.SUYUM || { base: '', assets: {}, titles: {} };
  const THEME_STORAGE_KEY = 'suyum.theme';

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatNum(n, digits = 0) {
    return Number(n || 0).toLocaleString('tr-TR', {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    });
  }

  function formatLitresShort(val) {
    if (val >= 1_000_000) return `${(val / 1_000_000).toFixed(2)} M L`;
    return `${formatNum(Math.round(val / 1000))} K L`;
  }

  function formatCurrencyShort(val) {
    if (val >= 1_000_000) return `${(val / 1_000_000).toFixed(2)} Milyon TL`;
    return `${formatNum(Math.round(val / 1000))} Bin TL`;
  }

  function normalizeKey(str) {
    return String(str || '').trim().toLowerCase();
  }

  // Eski sürümlerin tarayıcıda bıraktığı oturum anahtarı; oturum artık HttpOnly çerezdedir
  try {
    localStorage.removeItem('suyum.auth');
    sessionStorage.removeItem('suyum.auth');
  } catch {}

  /** Sunucunun verdiği sürümlü adres; alt klasör kurulumunda da doğru çalışır. */
  function asset(path) {
    return SITE.assets[path] || `${SITE.base}/${path}`;
  }

  function apiUrl(route) {
    const [path, query] = String(route).split('?');
    return `${SITE.base}/api/index.php?route=${encodeURIComponent(path)}${query ? `&${query}` : ''}`;
  }

  // ---- Modüller yalnızca açıldıkları sekmede yüklenir ----
  const CHART = 'assets/vendor/chart/chart.umd.js';
  const BASEMAP = ['assets/vendor/maplibre/maplibre-gl.css', 'assets/vendor/maplibre/maplibre-gl.js', 'assets/js/basemap.js'];
  const MODULES = {
    auth: ['assets/js/auth.js'],
    basemap: BASEMAP,
    watermap: [...BASEMAP, CHART, 'assets/js/mapicons.js', 'assets/js/stages.js', 'assets/js/watermap.js'],
    aquaguard: [CHART, 'assets/js/aquaguard.js'],
    aquacity: [CHART, 'assets/js/aquacity.js'],
    rainsave: [CHART, 'assets/js/rainsave.js'],
    cost: [CHART, 'assets/js/cost.js'],
    admin: [CHART, 'assets/js/cost.js', 'assets/js/stages.js', 'assets/js/admin.js'],
    myreports: ['assets/js/stages.js'],
  };
  const filePromises = {};

  function loadFile(path) {
    filePromises[path] ||= new Promise((resolve, reject) => {
      const isCss = path.endsWith('.css');
      const el = document.createElement(isCss ? 'link' : 'script');
      el.onload = resolve;
      el.onerror = () => {
        delete filePromises[path];
        el.remove();
        reject(new Error('Sayfanın bir bölümü yüklenemedi. Bağlantınızı kontrol edip tekrar deneyin.'));
      };
      if (isCss) {
        el.rel = 'stylesheet';
        el.href = asset(path);
        // Sitenin kendi stilleri kütüphaneninkinin üstüne yazabilsin
        document.head.insertBefore(el, document.head.querySelector('link[rel="stylesheet"]'));
      } else {
        el.src = asset(path);
        el.async = false; // paralel iner, sırayla çalışır
        document.head.appendChild(el);
      }
    });
    return filePromises[path];
  }

  function loadModule(name) {
    return Promise.all((MODULES[name] || []).map(loadFile));
  }

  // ---- Pencereler: sayfanın dışında tek bir katmanda açılır ----
  function modalRoot(id) {
    let el = document.getElementById(id);
    if (!el) {
      el = document.createElement('div');
      el.id = id;
      document.getElementById('modal-portal').appendChild(el);
    }
    return el;
  }

  function closeAllModals() {
    document.querySelectorAll('#modal-portal > div').forEach((el) => { el.innerHTML = ''; });
  }

  const openDialogs = [];
  const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex="0"]';

  document.addEventListener('keydown', (ev) => {
    const dlg = openDialogs[openDialogs.length - 1];
    if (!dlg) return;
    if (ev.key === 'Escape') {
      ev.preventDefault();
      dlg.close();
      return;
    }
    if (ev.key !== 'Tab') return;
    const items = Array.from(dlg.root.querySelectorAll(FOCUSABLE)).filter((el) => el.getClientRects().length > 0);
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    const inside = dlg.root.contains(document.activeElement);
    if (ev.shiftKey && (!inside || document.activeElement === first || document.activeElement === dlg.root.firstElementChild)) {
      ev.preventDefault();
      last.focus();
    } else if (!ev.shiftKey && (!inside || document.activeElement === last)) {
      ev.preventDefault();
      first.focus();
    }
  });

  /**
   * Çizilmiş pencereye dialog rolü, odak kapanı ve Escape ekler. Pencere her yeniden
   * çizildiğinde çağrılabilir; kökün içi boşaltılınca odak açan düğmeye kendiliğinden döner.
   */
  function attachDialog(root, close) {
    const box = root.firstElementChild;
    if (!box) return;
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'true');
    box.setAttribute('tabindex', '-1');
    box.style.outline = 'none';
    const heading = box.querySelector('h2, h3');
    if (heading) box.setAttribute('aria-label', heading.textContent.trim());

    let dlg = openDialogs.find((d) => d.root === root);
    if (dlg) {
      dlg.close = close;
      if (!root.contains(document.activeElement)) {
        const again = dlg.lastFocus ? root.querySelector(dlg.lastFocus) : null;
        (again || box).focus({ preventScroll: true });
      }
      return;
    }
    dlg = { root, close, lastFocus: '', opener: document.activeElement };
    openDialogs.push(dlg);
    document.documentElement.style.overflow = 'hidden';
    const onFocus = (ev) => {
      const el = ev.target;
      const data = Array.from(el.attributes || []).find((at) => at.name.startsWith('data-') && at.name !== 'data-lucide');
      dlg.lastFocus = el.id ? `#${CSS.escape(el.id)}` : data ? `[${data.name}="${CSS.escape(data.value)}"]` : '';
    };
    root.addEventListener('focusin', onFocus);
    const observer = new MutationObserver(() => {
      if (root.childElementCount) return;
      observer.disconnect();
      root.removeEventListener('focusin', onFocus);
      openDialogs.splice(openDialogs.indexOf(dlg), 1);
      if (!openDialogs.length) document.documentElement.style.overflow = '';
      const opener = dlg.opener?.isConnected ? dlg.opener : document.getElementById(dlg.opener?.id || '');
      if (document.activeElement === document.body || !document.activeElement) opener?.focus?.({ preventScroll: true });
    });
    observer.observe(root, { childList: true });
    box.focus({ preventScroll: true });
  }

  /** Kişisel veri içermeyen kullanım sayacı; başarısız olursa sessizce geçilir. */
  function track(event, tab = '') {
    apiFetch('/analytics/event', { method: 'POST', body: JSON.stringify({ event, tab }), keepalive: true }).catch(() => {});
  }

  function getTheme() {
    const attr = document.documentElement.getAttribute('data-theme');
    return attr === 'dark' ? 'dark' : 'light';
  }

  function toggleTheme() {
    const next = getTheme() === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {}
    window.dispatchEvent(new CustomEvent('suyum:theme', { detail: next }));
    return next;
  }

  async function apiFetch(route, options = {}) {
    // Sunucu, çerezle gelen yazma isteklerinde bu başlığı arar (CSRF koruması)
    const headers = Object.assign({ 'Content-Type': 'application/json', 'X-Requested-With': 'SuyumGuvende' }, options.headers || {});
    // Bazı sunucular PUT/PATCH/DELETE isteklerini engeller; POST içinde bu başlıkla gider
    let method = options.method || 'GET';
    if (['PUT', 'PATCH', 'DELETE'].includes(method)) {
      headers['X-HTTP-Method-Override'] = method;
      method = 'POST';
    }
    const res = await fetch(apiUrl(route), Object.assign({ credentials: 'same-origin' }, options, { method, headers }));
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.message || `HTTP ${res.status}`);
      err.status = res.status;
      err.data = data;
      if (data.error === 'unauthorized') window.dispatchEvent(new Event('suyum:oturum-bitti'));
      throw err;
    }
    return data;
  }

  function refreshIcons(root = document) {
    if (window.lucide && typeof window.lucide.createIcons === 'function') {
      window.lucide.createIcons({ root });
    }
    labelTables(root);
    revealActiveTab(root);
  }

  /** Telefonda tablo satırları karta döner; her hücre sütun başlığını data-label ile taşır (style.css: .tbl-stack). */
  function labelTables(root) {
    root.querySelectorAll('table:not(.tbl-stack)').forEach((table) => {
      const heads = Array.from(table.querySelectorAll('thead th'), (th) => th.textContent.trim());
      if (!heads.length) return;
      table.classList.add('tbl-stack');
      // display:block tablo anlamını sildiği için roller açıkça yazılır
      table.setAttribute('role', 'table');
      table.querySelectorAll('tr').forEach((tr) => tr.setAttribute('role', 'row'));
      table.querySelectorAll('th').forEach((th) => th.setAttribute('role', 'columnheader'));
      table.querySelectorAll('tbody tr').forEach((tr) => {
        Array.from(tr.cells).forEach((td, i) => {
          td.setAttribute('role', 'cell');
          if (td.colSpan === 1) td.dataset.label = heads[i] || '';
        });
      });
    });
  }

  /** Yana kayan sekme şeridinde açık sekmeyi görünür yapar ve devamı varsa solma gösterir. */
  function revealActiveTab(root) {
    const strips = root.matches?.('[data-tab-strip]') ? [root] : root.querySelectorAll('[data-tab-strip]');
    strips.forEach((strip) => {
      const hint = () => strip.classList.toggle('scroll-hint', strip.scrollWidth - strip.clientWidth - strip.scrollLeft > 8);
      if (!strip.dataset.hinted) {
        strip.dataset.hinted = '1';
        strip.addEventListener('scroll', hint, { passive: true });
        new ResizeObserver(hint).observe(strip);
      }
      const active = strip.querySelector('[aria-pressed="true"], .bg-accent-solid');
      if (active && strip.scrollWidth > strip.clientWidth) strip.scrollLeft = active.offsetLeft - strip.offsetLeft - (strip.clientWidth - active.offsetWidth) / 2;
      hint();
    });
  }

  /** Sunucudaki UTC zaman damgasını yerel saatle yazar: "9 Ara 2026 09:49" */
  function formatWhen(iso) {
    const d = new Date(iso || '');
    return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('tr-TR', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  }

  function getChartOptions(cfg = {}) {
    const isDark = getTheme() === 'dark';
    const gridColor = isDark ? 'rgba(242, 239, 233, 0.10)' : 'rgba(24, 37, 39, 0.08)';
    const tickColor = isDark ? '#98a9aa' : '#5c6d70';
    const legendColor = isDark ? '#d5dddc' : '#2d3f42';
    const fontFam = '"Public Sans", system-ui, sans-serif';
    const unit = cfg.unit || '';
    const stacked = Boolean(cfg.stacked);

    return {
      legendColor,
      tickColor,
      gridColor,
      responsive: true,
      maintainAspectRatio: false,
      resizeDelay: 40,
      animation: { duration: 240 },
      interaction: {
        mode: 'index',
        intersect: false,
      },
      hover: {
        mode: 'index',
        intersect: false,
      },
      onClick: cfg.onClick || undefined,
      plugins: {
        legend: {
          display: cfg.legendDisplay !== false,
          labels: {
            color: legendColor,
            usePointStyle: true,
            pointStyleWidth: 8,
            boxHeight: 6,
            padding: 14,
            font: { family: fontFam, size: 11, weight: '500' },
          },
        },
        tooltip: {
          enabled: true,
          backgroundColor: isDark ? '#1c2a2e' : '#182527',
          titleColor: '#f5f2eb',
          bodyColor: '#e2dcd0',
          borderColor: isDark ? 'rgba(99, 210, 214, 0.45)' : 'rgba(226, 220, 208, 0.25)',
          borderWidth: 1,
          cornerRadius: 12,
          padding: 11,
          boxPadding: 5,
          caretSize: 6,
          caretPadding: 8,
          usePointStyle: true,
          titleFont: { family: fontFam, size: 12, weight: '600' },
          bodyFont: { family: fontFam, size: 12, weight: '500' },
          callbacks: {
            label: (ctx) => {
              const label = ctx.dataset?.label || '';
              const raw = ctx.parsed?.y ?? ctx.parsed ?? 0;
              const formatted = Number(raw).toLocaleString('tr-TR', { maximumFractionDigits: 2 });
              return unit ? ` ${label}: ${formatted} ${unit}` : ` ${label}: ${formatted}`;
            },
          },
        },
      },
      scales: cfg.scales === false ? undefined : {
        x: {
          stacked,
          border: { display: false },
          grid: { display: false },
          ticks: {
            color: tickColor,
            maxRotation: 35,
            autoSkip: true,
            font: { family: fontFam, size: 11 },
          },
        },
        y: {
          stacked,
          beginAtZero: true,
          border: { display: false },
          grid: { color: gridColor },
          ticks: {
            color: tickColor,
            font: { family: fontFam, size: 11 },
            callback: (v) => Number(v).toLocaleString('tr-TR'),
          },
        },
      },
    };
  }

  window.SuyumApi = {
    esc,
    formatNum,
    formatLitresShort,
    formatCurrencyShort,
    normalizeKey,
    asset,
    apiUrl,
    loadModule,
    modalRoot,
    closeAllModals,
    attachDialog,
    track,
    getTheme,
    toggleTheme,
    apiFetch,
    refreshIcons,
    formatWhen,
    getChartOptions,
  };
})();
