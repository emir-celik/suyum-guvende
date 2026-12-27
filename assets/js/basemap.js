(() => {
  // Anahtar gerektirmeyen, OpenStreetMap verili renkli sokak haritaları.
  // boldFont: stilin yazı tipi sunucusunda bulunan kalın font (küme sayıları için)
  const STYLES = {
    light: { url: 'https://tiles.openfreemap.org/styles/liberty', boldFont: 'Noto Sans Bold' },
    dark: { url: 'https://tiles.versatiles.org/assets/styles/colorful-dark/style.json', boldFont: 'noto_sans_bold' },
  };

  const LOCALE = {
    'AttributionControl.ToggleAttribution': 'Kaynak bilgisini göster',
    'FullscreenControl.Enter': 'Tam ekran',
    'FullscreenControl.Exit': 'Tam ekrandan çık',
    'Map.Title': 'Harita',
    'Marker.Title': 'Harita işareti',
    'NavigationControl.ResetBearing': 'Kuzeye çevir',
    'NavigationControl.ZoomIn': 'Yakınlaştır',
    'NavigationControl.ZoomOut': 'Uzaklaştır',
    'Popup.Close': 'Kapat',
    'CooperativeGesturesHandler.WindowsHelpText': 'Yakınlaştırmak için Ctrl tuşuna basılı tutup kaydırın',
    'CooperativeGesturesHandler.MacHelpText': 'Yakınlaştırmak için ⌘ tuşuna basılı tutup kaydırın',
    'CooperativeGesturesHandler.MobileHelpText': 'Haritayı iki parmağınızla gezdirin',
  };

  // Vektör stil alınamazsa harita boş kalmasın
  const RASTER_FALLBACK = {
    version: 8,
    glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    sources: {
      osm: {
        type: 'raster', tileSize: 256, maxzoom: 19,
        tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
        attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      },
    },
    layers: [{ id: 'osm', type: 'raster', source: 'osm' }],
  };

  // OpenMapTiles şemasında yerel adı öne al (yol numarası levhaları hariç)
  function useTurkishNames(style) {
    style.layers.forEach((l) => {
      if (l.source === 'openmaptiles' && l.layout?.['text-field'] && !l.id.includes('shield')) {
        l.layout['text-field'] = ['coalesce', ['get', 'name:tr'], ['get', 'name']];
      }
    });
    return style;
  }

  const styleCache = {};
  async function getStyle(theme) {
    const { url, boldFont } = STYLES[theme] || STYLES.light;
    try {
      styleCache[url] ||= fetch(url).then((r) => {
        if (!r.ok) throw new Error(`Harita stili: ${r.status}`);
        return r.json();
      });
      return { style: useTurkishNames(structuredClone(await styleCache[url])), boldFont };
    } catch (e) {
      delete styleCache[url];
      console.warn('Vektör harita alınamadı, yedek altlık kullanılıyor.', e);
      return { style: structuredClone(RASTER_FALLBACK), boldFont: STYLES.light.boldFont };
    }
  }

  /** Haritayı kurar; kapsayıcı bu sırada kaldırıldıysa veya WebGL yoksa null döner. */
  async function createMap(container, options = {}) {
    const { style, boldFont } = await getStyle(window.SuyumApi.getTheme());
    if (!container.isConnected) return null;
    try {
      const map = new maplibregl.Map({
        container,
        style,
        locale: LOCALE,
        attributionControl: { compact: true },
        trackResize: false,
        dragRotate: false,
        pitchWithRotate: false,
        touchPitch: false,
        // Telefonda tek parmak sayfayı, iki parmak haritayı kaydırır
        cooperativeGestures: window.matchMedia('(pointer: coarse)').matches,
        ...options,
      });
      map.boldFont = boldFont;
      // 'load' tüm karoları bekler; işaretler stil hazır olunca hemen eklenebilir
      map.styleReady = new Promise((resolve) => map.once('style.load', resolve));
      // Tailwind sınıfları harita kurulduktan sonra uygulanabildiği için ilk ölçüm de izlenir
      const observer = new ResizeObserver(() => { if (container.clientHeight) map.resize(); });
      observer.observe(container);
      map.once('remove', () => observer.disconnect());
      return map;
    } catch (e) {
      console.error(e);
      container.innerHTML = '<p class="p-6 text-sm text-ink-2">Harita açılamadı. Tarayıcınızda donanım hızlandırma (WebGL) kapalı olabilir.</p>';
      return null;
    }
  }

  // Sınır verisi sadeleştirilmiştir; bazı sınır mahallelerinin merkezi 1,2 km'ye kadar dışında kalıyor
  const BORDER_TOLERANCE_KM = 1.5;
  let maskPromise = null;
  /** İl dışı maskesi: ilk halka dünya, sonraki halkalar Manisa il sınırıdır. */
  function loadMask() {
    maskPromise ||= fetch(window.SuyumApi.asset('public/manisa-mask.geojson')).then((r) => {
      if (!r.ok) throw new Error(`İl sınırı: ${r.status}`);
      return r.json();
    }).catch((e) => { maskPromise = null; console.warn(e); return null; });
    return maskPromise;
  }

  /** Noktanın il sınırına uzaklığı (km); il içinde veya tolerans payındaysa 0, sınır verisi alınamazsa null. */
  async function kmOutsideManisa(lat, lng) {
    const mask = await loadMask();
    if (!mask) return null;
    const geometry = (mask.features ? mask.features[0] : mask).geometry || mask;
    const kx = 111.32 * Math.cos(lat * Math.PI / 180);
    let nearest = Infinity;
    for (const ring of geometry.coordinates.slice(1)) {
      let inside = false;
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        // Nokta merkezli km düzlemi
        const ax = (ring[j][0] - lng) * kx;
        const ay = (ring[j][1] - lat) * 111.32;
        const bx = (ring[i][0] - lng) * kx;
        const by = (ring[i][1] - lat) * 111.32;
        if ((ay > 0) !== (by > 0) && ax + ((bx - ax) * -ay) / (by - ay) > 0) inside = !inside;
        const len2 = (bx - ax) ** 2 + (by - ay) ** 2;
        const t = len2 ? Math.max(0, Math.min(1, -(ax * (bx - ax) + ay * (by - ay)) / len2)) : 0;
        nearest = Math.min(nearest, Math.hypot(ax + t * (bx - ax), ay + t * (by - ay)));
      }
      if (inside) return 0;
    }
    return nearest > BORDER_TOLERANCE_KM ? nearest : 0;
  }

  window.SuyumBasemap = { createMap, loadMask, kmOutsideManisa };
})();
