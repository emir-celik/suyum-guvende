(() => {
  // Su haritasının ikon seti. Tüm semboller 24×24 ızgarada çizilir.
  // İhbarlar (kaçak, kesinti, arıza) iğne; altyapı noktaları (depo, çeşme, yağmur suyu) plaka biçimindedir.

  // [açık ton, koyu ton]
  const COLORS = {
    'leak-1': ['#f0604f', '#b92d2b'],
    'leak-2': ['#f5a32f', '#b96508'],
    'leak-3': ['#4a9cf0', '#1d5fb4'],
    'leak-4': ['#3dbb82', '#1a7a50'],
    outage: ['#a573dc', '#6a37a5'],
    maintenance: ['#f58344', '#b9460f'],
    reservoir: ['#5b7cf0', '#2f46b0'],
    fountain: ['#22b3b8', '#0c7078'],
    rainwater: ['#58a9d6', '#256c99'],
  };
  const WATER = '#2b9be6';

  // Kesinti ve çeşme simgelerinin ortak musluğu
  const faucet = (m) => `
      <rect x="5.4" y="1.6" width="9.6" height="2.8" rx="1.4" fill="${m}"/>
      <rect x="8.8" y="3.5" width="2.8" height="4" fill="${m}"/>
      <rect x="1.2" y="5.4" width="3" height="8.6" rx="1.2" fill="${m}"/>
      <path d="M3.5 6.7h11.6a6.1 6.1 0 0 1 6.1 6.1v1.4h-5.2v-.9a1 1 0 0 0-1-1H3.5z" fill="${m}"/>`;

  // m: ana renk, k: zemin rengi (kesikler ve parlamalar), w: su damlası rengi
  const GLYPHS = {
    // Alttan delinmiş boru ve damlayan su
    leak: (m, k, w) => `
      <rect x="1" y="3.6" width="22" height="7" fill="${m}"/>
      <rect x="1.4" y="1.6" width="4" height="11" rx="1.3" fill="${m}"/>
      <rect x="18.6" y="1.6" width="4" height="11" rx="1.3" fill="${m}"/>
      <path d="m13.2 6-2.2 1.7 1.5.9-.7 2.6" stroke="${k}" stroke-width="1.5" stroke-linejoin="round" fill="none"/>
      <path d="M12 11c2.4 3.2 4.6 5.5 4.6 8a4.6 4.6 0 0 1-9.2 0c0-2.5 2.2-4.8 4.6-8z" fill="${w}"/>
      <path d="M9.7 19a2.4 2.4 0 0 0 2 2.3" stroke="${w === '#fff' ? k : '#fff'}" stroke-width="1.3" stroke-linecap="round" fill="none"/>`,
    // Musluk ve akmayan su
    outage: (m) => `${faucet(m)}
      <path d="m15.6 17.4 5.6 5.2M21.2 17.4l-5.6 5.2" stroke="${m === '#fff' ? m : '#e0392f'}" stroke-width="2.5" stroke-linecap="round"/>`,
    // Çalışma konisi
    maintenance: (m, k) => `
      <path d="M10.5 2.6h3a1 1 0 0 1 .95.7L19 18.5H5L9.55 3.3a1 1 0 0 1 .95-.7z" fill="${m}"/>
      <path d="M8.7 8.2h6.6l.8 2.8H7.9zM7.1 13.6h9.8l.8 2.7H6.3z" fill="${k}"/>
      <rect x="2" y="18" width="20" height="3.4" rx="1.4" fill="${m}"/>`,
    // Ayaklı su deposu
    reservoir: (m, k) => `
      <path d="M12 1.7c4.5 0 8.2 1.6 8.8 4.1H3.2C3.8 3.3 7.5 1.7 12 1.7z" fill="${m}"/>
      <path d="M3.8 6.9h16.4v4.6c0 1.7-1.3 2.9-3 2.9H6.8c-1.7 0-3-1.2-3-2.9z" fill="${m}"/>
      <path d="M6.2 10.7c1.45-1.2 2.45-1.2 3.87 0s2.44 1.2 3.86 0 2.44-1.2 3.87 0" stroke="${k}" stroke-width="1.5" stroke-linecap="round" fill="none"/>
      <path d="M7.3 14.4 5.9 22M16.7 14.4l1.4 7.6M12 14.4V22M6.7 18.3h10.6" stroke="${m}" stroke-width="1.8" stroke-linecap="round" fill="none"/>`,
    // Akan musluk ve yalak
    fountain: (m, k, w) => `${faucet(m)}
      <path d="M18.6 15.2c.9 1.2 1.6 2 1.6 2.9a1.6 1.6 0 0 1-3.2 0c0-.9.7-1.7 1.6-2.9z" fill="${w}"/>
      <path d="M2.8 17.2h11.8v2.2h7.7l-.6 1.9a1.8 1.8 0 0 1-1.7 1.3H5.4a1.8 1.8 0 0 1-1.7-1.3z" fill="${m}"/>`,
    // Bulut ve su toplama fıçısı
    rainwater: (m) => `
      <path d="M6.9 11.7a4.1 4.1 0 0 1-.3-8.2 5.7 5.7 0 0 1 10.7 1.1 3.6 3.6 0 0 1 .1 7.1z" fill="${m}"/>
      <path d="M7.7 13.7v1.5M12 13.7v1.5M16.3 13.7v1.5" stroke="${m}" stroke-width="1.7" stroke-linecap="round"/>
      <path d="M4.8 17h14.4l-1 4.2a1.5 1.5 0 0 1-1.5 1.2H7.3a1.5 1.5 0 0 1-1.5-1.2z" fill="${m}"/>`,
  };

  const categoryOf = (key) => key.split('-')[0];
  const gradient = (id, [a, b]) => `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`;
  const svg = (w, h, box, body) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${box}">${body}</svg>`;
  const polar = (cx, cy, r, deg) => {
    const a = (deg - 90) * Math.PI / 180;
    return `${(cx + r * Math.cos(a)).toFixed(2)} ${(cy + r * Math.sin(a)).toFixed(2)}`;
  };

  /** İhbar iğnesi. Kaçaklarda başlığın çevresindeki dört dilim aşamayı gösterir. */
  function pin(key) {
    const colors = COLORS[key];
    const cat = categoryOf(key);
    const stage = cat === 'leak' ? Number(key.split('-')[1]) : 0;
    const ring = stage ? [0, 1, 2, 3].map((i) =>
      `<path d="M${polar(24, 23, 16.4, i * 90 + 9)}A16.4 16.4 0 0 1 ${polar(24, 23, 16.4, i * 90 + 81)}" fill="none" stroke="#fff" stroke-opacity="${i < stage ? 1 : 0.32}" stroke-width="2.4" stroke-linecap="round"/>`).join('') : '';
    const disc = stage ? 13.2 : 14.6;
    const scale = 0.86;
    return svg(144, 186, '0 0 48 62', `
      <defs>${gradient('g', colors)}<radialGradient id="s"><stop offset="0" stop-opacity=".45"/><stop offset="1" stop-opacity="0"/></radialGradient></defs>
      <ellipse cx="24" cy="57" rx="11" ry="4" fill="url(#s)"/>
      <path d="M24 57S44 39.5 44 23A20 20 0 1 0 4 23C4 39.5 24 57 24 57z" fill="url(#g)" stroke="#fff" stroke-width="2"/>
      ${ring}
      <circle cx="24" cy="23" r="${disc}" fill="#fff"/>
      <g transform="translate(${24 - 12 * scale} ${23 - 12 * scale}) scale(${scale})">${GLYPHS[cat](colors[1], '#fff', WATER)}</g>`);
  }

  const PLATES = {
    reservoir: '<rect x="4" y="3" width="36" height="36" rx="11" ATTR/>',
    fountain: '<circle cx="22" cy="21" r="18.5" ATTR/>',
    rainwater: '<path d="M19.3 3.3a5.4 5.4 0 0 1 5.4 0l11 6.3a5.4 5.4 0 0 1 2.7 4.7v13.4a5.4 5.4 0 0 1-2.7 4.7l-11 6.3a5.4 5.4 0 0 1-5.4 0l-11-6.3a5.4 5.4 0 0 1-2.7-4.7V14.3a5.4 5.4 0 0 1 2.7-4.7z" ATTR/>',
  };
  /** Altyapı plakası: depo kare, çeşme daire, yağmur suyu altıgen. */
  function plate(key) {
    const colors = COLORS[key];
    return svg(132, 138, '0 0 44 46', `
      <defs>${gradient('g', colors)}<radialGradient id="s"><stop offset=".45" stop-opacity=".38"/><stop offset="1" stop-opacity="0"/></radialGradient></defs>
      <ellipse cx="22" cy="26" rx="21.5" ry="19.5" fill="url(#s)"/>
      ${PLATES[key].replace('ATTR', 'fill="url(#g)" stroke="#fff" stroke-width="2"')}
      <g transform="translate(10.48 9.48) scale(.96)">${GLYPHS[key]('#fff', colors[1], '#fff')}</g>`);
  }

  const ICONS = Object.fromEntries(Object.keys(COLORS).map((key) => [key, PLATES[key] ? plate(key) : pin(key)]));
  const dataUrl = (s) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(s)}`;

  /** Filtre düğmeleri ve özet için küçük, çerçevesiz sürüm. */
  function chipUrl(category) {
    const colors = COLORS[category === 'leak' ? 'leak-1' : category];
    return dataUrl(svg(48, 48, '0 0 32 32', `<defs>${gradient('g', colors)}</defs><rect width="32" height="32" rx="9" fill="url(#g)"/><g transform="translate(5.2 5.2) scale(.9)">${GLYPHS[category]('#fff', colors[1], '#fff')}</g>`));
  }

  // Küme görselinin adı içindeki sayıları taşır: wm-cluster|1:3|2:0|...
  const CLUSTER_KEYS = ['leak-1', 'leak-2', 'leak-3', 'leak-4', 'outage', 'maintenance'];
  const CLUSTER_PREFIX = 'wm-cluster|';

  /** Kümedeki ihbar türlerini halka dilimleriyle gösteren görsel. */
  function clusterImage(id, theme) {
    const counts = id.slice(CLUSTER_PREFIX.length).split('|').map(Number);
    const total = counts.reduce((a, b) => a + b, 0);
    const r = total < 5 ? 19 : total < 15 ? 22 : 26;
    const half = r + 6;
    const ratio = 3;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = half * 2 * ratio;
    const c = canvas.getContext('2d');
    c.scale(ratio, ratio);
    c.translate(half, half);
    const disc = (radius, fill) => { c.beginPath(); c.arc(0, 0, radius, 0, 7); c.fillStyle = fill; c.fill(); };

    c.save();
    c.shadowColor = 'rgba(0,0,0,.45)';
    c.shadowBlur = 5 * ratio;
    c.shadowOffsetY = 1.5 * ratio;
    disc(r, '#fff');
    c.restore();

    const parts = counts.map((n, i) => [n, COLORS[CLUSTER_KEYS[i]]]).filter(([n]) => n);
    const gap = parts.length > 1 ? 0.09 : 0;
    let start = -Math.PI / 2;
    parts.forEach(([n, [light, deep]]) => {
      const end = start + (n / total) * 2 * Math.PI;
      const g = c.createLinearGradient(0, -r, 0, r);
      g.addColorStop(0, light);
      g.addColorStop(1, deep);
      c.beginPath();
      c.arc(0, 0, r - 4.2, start + gap, end - gap);
      c.strokeStyle = g;
      c.lineWidth = 4.8;
      c.stroke();
      start = end;
    });
    disc(r - 7.8, theme === 'dark' ? '#14202f' : '#fff');
    c.fillStyle = theme === 'dark' ? '#fff' : '#1c2f40';
    c.font = `800 ${total > 99 ? 12 : r < 22 ? 14 : 16}px "Public Sans", system-ui, sans-serif`;
    c.textAlign = 'center';
    c.textBaseline = 'alphabetic';
    const m = c.measureText(String(total));
    c.fillText(String(total), 0, (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
    return { data: c.getImageData(0, 0, canvas.width, canvas.height), options: { pixelRatio: ratio } };
  }

  /** İlçe etiketi zemini; yazının genişliğine göre uzar. */
  function labelImage(selected, theme) {
    const dark = theme === 'dark';
    const fill = selected ? ['#3d8fe0', '#1c5ca8'] : dark ? ['#1d2b3d', '#131e2c'] : ['#ffffff', '#eef2f5'];
    const line = selected ? '#ffffff' : dark ? '#4a6079' : '#b4c3cf';
    return {
      svg: svg(144, 102, '0 0 48 34', `
        <defs>${gradient('g', fill)}</defs>
        <rect x="3" y="5" width="42" height="26" rx="8" fill="#000" fill-opacity=".10"/>
        <rect x="4" y="5" width="40" height="24.5" rx="7.5" fill="#000" fill-opacity=".22"/>
        <rect x="4" y="4" width="40" height="24" rx="7" fill="url(#g)" stroke="${line}" stroke-width="${selected ? 1.6 : 1}"/>`),
      options: { pixelRatio: 3, stretchX: [[66, 78]], stretchY: [[44, 52]], content: [30, 23, 114, 73] },
    };
  }

  async function loadImage(source) {
    const img = new Image();
    img.src = dataUrl(source);
    await img.decode();
    return img;
  }

  /** Tüm ikonları haritaya "wm-" önekiyle ekler; küme görselleri gerektikçe üretilir. */
  async function addTo(map, theme) {
    map.on('styleimagemissing', ({ id }) => {
      if (!id.startsWith(CLUSTER_PREFIX) || map.hasImage(id)) return;
      const { data, options } = clusterImage(id, theme);
      map.addImage(id, data, options);
    });
    const jobs = Object.entries(ICONS).map(([key, s]) => [`wm-${key}`, s, { pixelRatio: 3 }]);
    [['wm-label', false], ['wm-label-selected', true]].forEach(([id, sel]) => {
      const { svg: s, options } = labelImage(sel, theme);
      jobs.push([id, s, options]);
    });
    await Promise.all(jobs.map(async ([id, s, options]) => {
      const img = await loadImage(s);
      if (!map.hasImage(id)) map.addImage(id, img, options);
    }));
  }

  window.SuyumMapIcons = {
    addTo,
    chipUrl,
    iconUrl: (key) => dataUrl(ICONS[key]),
    clusterProperties: Object.fromEntries(CLUSTER_KEYS.map((key, i) => [`c${i}`, ['+', ['case', ['==', ['get', 'icon'], `wm-${key}`], 1, 0]]])),
    clusterIcon: ['concat', CLUSTER_PREFIX, ...CLUSTER_KEYS.flatMap((_, i) => [...(i ? ['|'] : []), ['to-string', ['get', `c${i}`]]])],
    clusterImage,
    CLUSTER_PREFIX,
  };
})();
