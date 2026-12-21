(() => {
  const AUTH_STORAGE_KEY = 'suyum.auth';
  const THEME_STORAGE_KEY = 'suyum.theme';
  const MY_REPORTS_KEY = 'suyum.myReports';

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
    if (val >= 1_000_000) return `₺${(val / 1_000_000).toFixed(2)} M`;
    return `₺${formatNum(Math.round(val / 1000))} Bin`;
  }

  function normalizeKey(str) {
    return String(str || '').trim().toLowerCase();
  }

  function loadSession() {
    try {
      // Eski sürümlerden kalan kalıcı localStorage oturumunu temizle;
      // yeni sekme / tarayıcı açılışında her zaman giriş ekranı gelsin.
      if (localStorage.getItem(AUTH_STORAGE_KEY)) {
        localStorage.removeItem(AUTH_STORAGE_KEY);
      }
      const raw = sessionStorage.getItem(AUTH_STORAGE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  function saveSession(session) {
    try {
      localStorage.removeItem(AUTH_STORAGE_KEY);
      sessionStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(session));
    } catch {}
  }

  function clearSession() {
    try {
      sessionStorage.removeItem(AUTH_STORAGE_KEY);
      localStorage.removeItem(AUTH_STORAGE_KEY);
    } catch {}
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
    const url = `api/index.php?route=${encodeURIComponent(route)}`;
    const headers = Object.assign({ 'Content-Type': 'application/json' }, options.headers || {});
    const session = loadSession();
    if (session?.token && !headers.Authorization) {
      headers.Authorization = `Bearer ${session.token}`;
    }
    const res = await fetch(url, Object.assign({}, options, { headers }));
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.message || `HTTP ${res.status}`);
      err.status = res.status;
      err.data = data;
      throw err;
    }
    return data;
  }

  function loadMyReports() {
    try {
      const raw = localStorage.getItem(MY_REPORTS_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  }

  function saveMyReports(list) {
    try {
      localStorage.setItem(MY_REPORTS_KEY, JSON.stringify(list));
    } catch {}
  }

  function refreshIcons(root = document) {
    if (window.lucide && typeof window.lucide.createIcons === 'function') {
      window.lucide.createIcons({ root });
    }
  }

  function getChartOptions(cfg = {}) {
    const isDark = getTheme() === 'dark';
    const gridColor = isDark ? 'rgba(242, 239, 233, 0.10)' : 'rgba(24, 37, 39, 0.08)';
    const tickColor = isDark ? '#98a9aa' : '#5c6d70';
    const legendColor = isDark ? '#d5dddc' : '#2d3f42';
    const fontFam = '"Plus Jakarta Sans", system-ui, sans-serif';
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
    loadSession,
    saveSession,
    clearSession,
    getTheme,
    toggleTheme,
    apiFetch,
    loadMyReports,
    saveMyReports,
    refreshIcons,
    getChartOptions,
  };
})();
