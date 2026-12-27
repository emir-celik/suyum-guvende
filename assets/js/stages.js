(() => {
  // İhbar sürecinin dört aşaması: yönetim, harita ve İhbarlarım ekranları aynı tanımı ve çizimleri kullanır.
  // "steps" kimlikleri veritabanına yazılır (leak_reports.stage_checks); yayınlandıktan sonra değiştirilmemelidir.
  const { esc, formatWhen } = window.SuyumApi;

  // plan: aşama henüz başlamadıysa kullanılan ad; steps: [kimlik, yapılan iş, açıklaması]
  const STAGES = [
    {
      stage: 1, short: 'Alındı', title: 'İhbar alındı', plan: 'İhbar kontrolü', icon: 'clipboard-check', target: '15 dk', targetMin: 15,
      unit: 'İhbar Değerlendirme Masası',
      staff: 'Bildirimin yerini, türünü ve aciliyetini netleştirin. Ekip doğru yere, doğru malzemeyle gitsin.',
      citizen: 'Belediye ekibi bildirimin konumunu, fotoğrafını ve açıklamasını inceler; arızanın ne kadar acil olduğuna karar verir.',
      after: 'Bölgeye en uygun arıza ekibi görevlendirilir.',
      tip: 'Su birikintisi büyürse veya can güvenliği tehlikeye girerse beklemeden ALO 185\'i arayın.',
      steps: [
        ['konum', 'Konum ve adres doğrulandı', 'Haritadaki nokta, sokak adı ve fotoğraf karşılaştırılır.'],
        ['mukerrer', 'Aynı arıza için başka kayıt arandı', 'Yakındaki ihbarlara bakılır, aynı arızaysa birleştirilir.'],
        ['tur', 'Arıza türü belirlendi', 'İçme suyu, kanalizasyon veya sayaç arızası ayrılır.'],
        ['planli', 'Planlı çalışmalarla karşılaştırıldı', 'Bölgede süren bir kesinti veya bakım olup olmadığına bakılır.'],
        ['oncelik', 'Aciliyet değerlendirildi', 'Akan su miktarı, trafik ve bina riski dikkate alınır.'],
      ],
      notes: ['Konum doğrulandı.', 'Vatandaş arandı, adres netleşti.', 'Acil: su yola taşıyor.', 'Bölgede planlı çalışma yok.'],
    },
    {
      stage: 2, short: 'Ekip yolda', title: 'Ekip yönlendirildi', plan: 'Ekip yönlendirme', icon: 'truck', target: '45 dk', targetMin: 45,
      unit: 'Arıza Tespit Ekibi',
      staff: 'Bölgeye en uygun ekibi seçin. Ekip çalışma alanını güvene alır, sızıntının tam yerini bulur ve gereken malzemeyi bildirir.',
      citizen: 'Görevlendirilen ekip arıza yerine gider, çevreyi güvene alır ve sızıntının tam noktasını belirler.',
      after: 'Hattın arızalı bölümünde su kesilir ve onarım başlar.',
      tip: 'Ekibin rahat çalışabilmesi için arıza noktasının çevresine araç park etmeyin.',
      steps: [
        ['ekip', 'Ekip ve araç yola çıktı', 'Bölgeye en yakın uygun ekip görevlendirilir.'],
        ['varis', 'Ekip arıza yerine ulaştı', 'İlk gözlem ve sahadaki durum merkeze bildirilir.'],
        ['emniyet', 'Çevre ve trafik güvenliği sağlandı', 'Çalışma alanı şerit ve levhalarla ayrılır.'],
        ['tespit', 'Sızıntının tam noktası bulundu', 'Gözlem veya dinleme cihazıyla yer bulunup işaretlenir.'],
        ['malzeme', 'Gereken malzeme belirlendi', 'Boru çapına göre parça ve iş makinesi hazırlanır.'],
      ],
      notes: ['Ekip yola çıktı.', 'Ekip olay yerinde, tespit sürüyor.', 'Sızıntı noktası belirlendi.', 'İş makinesi bekleniyor.'],
      action: 'Ekibi yönlendir',
    },
    {
      stage: 3, short: 'Onarımda', title: 'Onarım sürüyor', plan: 'Onarım', icon: 'wrench', target: '3 saat', targetMin: 180,
      unit: 'Şebeke Onarım Ekibi',
      staff: 'Vanayı kapatın, hasarlı bölümü onarın ve hattı yıkayıp yeniden doldurun. Boru bilgisini kaydetmeyi unutmayın.',
      citizen: 'Ekip suyu yalnızca arızalı bölümde keser, hasarlı parçayı onarır veya değiştirir, ardından hatta yeniden su verir.',
      after: 'Basınç kontrol edilir, kazı kapatılır ve ihbar sonuçlandırılır.',
      tip: 'Onarım sırasında çevrede kısa süreli kesinti veya basınç düşüklüğü olabilir. Bir miktar su biriktirmeniz iyi olur.',
      steps: [
        ['vana', 'Vana kapatıldı, su kaybı durduruldu', 'Yalnızca arızalı bölümü besleyen vanalar kapatılır.'],
        ['kazi', 'Hasarlı boruya ulaşıldı', 'Elektrik, gaz ve haberleşme hatlarına dikkat edilerek kazılır.'],
        ['parca', 'Hasarlı parça onarıldı veya değiştirildi', 'Hasara göre kelepçe takılır ya da boru bölümü yenilenir.'],
        ['yikama', 'Hat yıkandı', 'Boruya giren toprak ve bulanıklık giderilir.'],
        ['dolum', 'Hat yeniden dolduruldu, havası alındı', 'Vana yavaşça açılır, içerideki hava boşaltılır.'],
      ],
      notes: ['Vana kapatıldı, kazı başladı.', 'Hasarlı boru değiştiriliyor.', 'Hat yıkanıyor.', 'Onarım bitti, hatta su veriliyor.'],
      action: 'Onarımı başlat',
    },
    {
      stage: 4, short: 'Çözüldü', title: 'Arıza giderildi', plan: 'Son kontrol ve kapatma', icon: 'check-circle-2', target: '30 dk', targetMin: 30,
      unit: 'Kontrol Ekibi',
      staff: 'Son kontrolleri tamamlayın, onarılan yerin fotoğrafını ekleyin ve ihbarı kapatın.',
      citizen: 'Onarılan nokta basınç altında kontrol edilir, suyun evlere ulaştığı doğrulanır, çevre düzeltilir ve ihbar kapatılır.',
      after: '',
      tip: 'Musluktan ilk anda havalı veya bulanık su gelebilir; birkaç dakika akıtmanız yeterlidir. Aynı yerde yine sızıntı görürseniz yeni ihbar açın.',
      steps: [
        ['basinc', 'Basınç ve sızdırmazlık kontrol edildi', 'Hat basınç altındayken ek yerlerine bakılır.'],
        ['ulasim', 'Suyun evlere ulaştığı doğrulandı', 'Yakındaki bir musluktan akış ve berraklık kontrol edilir.'],
        ['zemin', 'Kazı kapatıldı, çevre temizlendi', 'Çukur doldurulup sıkıştırılır, malzeme kaldırılır.'],
        ['foto', 'Onarım sonrası fotoğraf çekildi', 'Fotoğraf ihbar sahibine de gösterilir.'],
        ['kayit', 'Onarım bilgileri kaydedildi', 'Boru tipi ve yapılan işlem kayda geçirilir.'],
      ],
      notes: ['Basınç kontrolü tamam, sızıntı yok.', 'Kazı kapatıldı, saha temizlendi.', 'Su verildi, akış normal.'],
      action: 'İhbarı çözüldü olarak kapat',
    },
  ];

  const CATEGORIES = {
    icme_suyu_hat: 'İçme suyu ana hattı',
    bransman: 'Branşman / sokak sızıntısı',
    kanalizasyon: 'Kanalizasyon / tıkanıklık',
    sayac_vana: 'Sayaç / vana arızası',
    su_kalitesi: 'Su kalitesi / bulanıklık',
  };
  const SEVERITIES = { high: 'Yüksek', medium: 'Orta', low: 'Düşük' };

  // ---- Çizimler: 120×96 ızgara. a-main aşama rengi, a-ink lacivert, a-paper açık zemin, a-water su ----
  const drop = (x, y, s, cls) => `<path class="${cls}" transform="translate(${x} ${y}) scale(${s})" d="M0-8C3-3.6 6-.6 6 3A6 6 0 0 1-6 3C-6-.6-3-3.6 0-8z"/>`;
  const tick = (x, y, r) => `<circle class="a-main a-edge" cx="${x}" cy="${y}" r="${r}"/><path class="a-tick" d="m${x - r * 0.42} ${y + r * 0.04} ${r * 0.3} ${r * 0.32} ${r * 0.54}-${r * 0.62}"/>`;
  const ART = {
    // Telefondaki haritada işaretlenen kaçak
    1: `
      <rect class="a-ink" x="37" y="6" width="46" height="82" rx="8"/>
      <rect class="a-paper" x="41" y="13" width="38" height="66" rx="3"/>
      <path class="a-road" d="M41 34h38M41 58l38-9M56 13v66M71 13l-4 66"/>
      <rect class="a-soft" x="43.5" y="37" width="10" height="13" rx="1.5"/><rect class="a-soft" x="59" y="60" width="7" height="14" rx="1.5"/>
      <rect class="a-paper" x="55" y="8.7" width="10" height="1.8" rx=".9"/>
      <ellipse class="a-shade" cx="61" cy="61" rx="8" ry="2.2"/>
      <path class="a-main a-edge" d="M61 61C54 51 47.5 45 47.5 36.5a13.5 13.5 0 0 1 27 0C74.5 45 68 51 61 61z"/>
      <circle class="a-white" cx="61" cy="36.5" r="8.6"/>${drop(61, 37, 0.78, 'a-water')}
      <path class="a-paper a-edge2" d="M84 16h22a6 6 0 0 1 6 6v11a6 6 0 0 1-6 6H94l-7 6v-6h-3a6 6 0 0 1-6-6V22a6 6 0 0 1 6-6z"/>
      <path class="a-line" d="M85 24h20M85 31h13"/>`,
    // Yola çıkan arıza aracı
    2: `
      <path class="a-line" d="M4 44h12M0 54h14M7 64h8"/>
      <path class="a-ink" d="M26 21h40v3H26zM30 24h3v5h-3zM58 24h3v5h-3z"/><path class="a-ink" d="M35 21h2.5v3H35zM43 21h2.5v3H43zM51 21h2.5v3H51z"/>
      <path class="a-main" d="M20 34a5 5 0 0 1 5-5h47v45H20z"/>
      <path class="a-ink" d="M72 38h16.5a6 6 0 0 1 5 2.7l9 13.8a9 9 0 0 1 1.5 5V74H72z"/>
      <path class="a-glass" d="M77 43h10.5a2.5 2.5 0 0 1 2.1 1.150L96 55H77z"/>
      <path class="a-shade" d="M20 66h52v8H20z"/>
      <circle class="a-white" cx="46" cy="47" r="11"/>${drop(46, 48, 1, 'a-water')}
      <rect class="a-lamp" x="76" y="32.5" width="9" height="5.5" rx="2"/><path class="a-ray" d="M80.5 28.5v-5M87 30l3.5-3.5M74 30l-1-1.5"/>
      <rect class="a-lamp" x="100.5" y="61" width="3.5" height="5" rx="1"/>
      <path class="a-road" d="M6 84h108"/>
      <circle class="a-tyre" cx="37" cy="75" r="9"/><circle class="a-white" cx="37" cy="75" r="3.8"/>
      <circle class="a-tyre" cx="87" cy="75" r="9"/><circle class="a-white" cx="87" cy="75" r="3.8"/>`,
    // Kazıda kelepçe takılan boru
    3: `
      <path class="a-soil" d="M4 40h20l9 44h54l9-44h20v44a6 6 0 0 1-6 6H10a6 6 0 0 1-6-6z"/>
      <path class="a-road" d="M4 40h20M96 40h20"/>
      <circle class="a-soft" cx="14" cy="77" r="2.5"/><circle class="a-soft" cx="104" cy="79" r="3"/><circle class="a-soft" cx="21" cy="84" r="1.8"/>
      <rect class="a-ink" x="4" y="52" width="112" height="18"/><rect class="a-gloss" x="4" y="55" width="112" height="3.5"/>
      <rect class="a-ink" x="31" y="49" width="6" height="24" rx="1.5"/><rect class="a-ink" x="83" y="49" width="6" height="24" rx="1.5"/>
      <rect class="a-main a-edge" x="46" y="47" width="28" height="28" rx="3.5"/>
      <path class="a-shade" d="M46 65h28v7a3 3 0 0 1-3 3H49a3 3 0 0 1-3-3z"/>
      <circle class="a-white" cx="52" cy="53" r="2"/><circle class="a-white" cx="68" cy="53" r="2"/><circle class="a-white" cx="52" cy="69" r="2"/><circle class="a-white" cx="68" cy="69" r="2"/>
      <g transform="rotate(38 66 26)"><path class="a-ink a-edge" d="M62 20.5V46a4 4 0 0 0 8 0V20.5a10 10 0 0 0 3.5-15.8V13l-4 3h-7l-4-3V4.7A10 10 0 0 0 62 20.5z"/><circle class="a-paper" cx="66" cy="44.5" r="1.7"/></g>
      ${drop(40, 80, 0.5, 'a-water')}${drop(79, 81, 0.62, 'a-water')}`,
    // Akan musluk, dolu bardak ve onay
    4: `
      <rect class="a-ink" x="14" y="17" width="8" height="26" rx="2.5"/>
      <path class="a-ink" d="M20 23h33c10 0 17 7 17 17v4H57v-3a4 4 0 0 0-4-4H20z"/>
      <rect class="a-ink" x="37" y="13" width="7" height="12"/><rect class="a-main" x="28" y="7" width="25" height="7" rx="3.5"/>
      <path class="a-gloss" d="M24 26h29c5 0 9 2 11 5.5-3-1.5-6-2-10-2H24z"/>
      <path class="a-water" d="M60.5 44h6v28h-6z"/>
      <path class="a-glass" d="M47 54h33l-3.5 32a3.5 3.5 0 0 1-3.5 3H54a3.5 3.5 0 0 1-3.5-3z"/>
      <path class="a-water" d="M48.3 65c5-2.5 10 2.5 15.5 0s10-2 15-.3L76.5 84a3 3 0 0 1-3 2.6h-20a3 3 0 0 1-3-2.6z"/>
      <circle class="a-white" cx="58" cy="75" r="1.5"/><circle class="a-white" cx="68" cy="79" r="1.1"/><circle class="a-white" cx="66" cy="71" r="1"/>
      ${tick(94, 40, 15)}`,
  };
  const art = (n) => `<svg class="stg-art stg-c${n}" viewBox="0 0 120 96" aria-hidden="true"><circle class="a-halo" cx="60" cy="48" r="46"/>${ART[n]}</svg>`;

  const get = (n) => STAGES[Math.min(4, Math.max(1, Number(n) || 1)) - 1];

  /** Kaydın aşaması; eski kayıtlarda yalnızca durum alanı bulunabilir. */
  const stageOf = (r) => Math.min(4, Math.max(1, Number(r.stage) || (['resolved', 'fixed'].includes(r.status) ? 4 : r.status === 'reviewing' ? 2 : 1)));
  const statusOf = (n, current) => (n < current || current === 4 ? 'done' : n === current ? 'now' : 'next');

  /** Her aşamaya ne zaman geçildiği (ms). Geri alınan aşamaların zamanı silinir. */
  function startTimes(report) {
    const t = {};
    const created = Date.parse(report.createdAt || '');
    if (created) t[1] = created;
    (Array.isArray(report.stageHistory) ? report.stageHistory : []).forEach((h) => {
      const n = get(h.stage).stage;
      for (let k = n + 1; k <= 4; k++) delete t[k];
      const at = Date.parse(h.at || '');
      if (at && !t[n]) t[n] = at;
    });
    return t;
  }

  /** 95 → "1 sa 35 dk" */
  function span(ms) {
    const min = Math.max(0, Math.round(ms / 60000));
    if (min < 1) return '1 dakikadan az';
    const d = Math.floor(min / 1440);
    const h = Math.floor((min % 1440) / 60);
    const m = min % 60;
    return [d && `${d} gün`, h && `${h} sa`, !d && m && `${m} dk`].filter(Boolean).join(' ');
  }

  /** Aşamada geçen süre; bilinmiyorsa null. 4. aşamada bildirimden çözüme kadar geçen toplam süre. */
  function timing(report, n) {
    const current = stageOf(report);
    const t = startTimes(report);
    if (n === 4) return current === 4 && t[1] && t[4] ? { ms: t[4] - t[1], total: true } : null;
    if (!t[n] || n > current) return null;
    if (n === current) return { ms: Date.now() - t[n], running: true };
    const end = [n + 1, n + 2, n + 3].map((k) => t[k]).find(Boolean);
    return end ? { ms: end - t[n] } : null;
  }

  /**
   * Dört aşamalı yol. attr verilirse aşamalar düğme olur (data-<attr>="1..4").
   * rail: geniş ekranda dikey liste.
   */
  function track(report, { selected = 0, attr = '', rail = false } = {}) {
    const current = stageOf(report);
    const t = startTimes(report);
    return `
      <ol class="stg-track${rail ? ' stg-rail' : ''}" aria-label="İhbar aşamaları">
        ${STAGES.map((s) => {
          const status = statusOf(s.stage, current);
          const word = { done: 'tamamlandı', now: 'şu anki aşama', next: 'sırada' }[status];
          const meta = status === 'next' ? `Hedef ${s.target}` : t[s.stage] ? formatWhen(new Date(t[s.stage]).toISOString()) : 'Tamamlandı';
          const inner = `
            <span class="stg-dot"><i data-lucide="${status === 'done' && s.stage !== 4 ? 'check' : s.icon}" class="w-5 h-5"></i></span>
            <span class="stg-text"><span class="stg-name">${s.short}</span><span class="stg-meta">${esc(meta)}</span></span>`;
          return `<li class="stg-item stg-${status} stg-c${s.stage}${s.stage === selected ? ' stg-selected' : ''}" ${s.stage === current ? 'aria-current="step"' : ''}>
            ${attr ? `<button type="button" data-${attr}="${s.stage}" aria-pressed="${s.stage === selected}" aria-label="${s.stage}. aşama: ${esc(s.title)}, ${word}">${inner}</button>` : `<span class="stg-static">${inner}<span class="sr-only">, ${word}</span></span>`}
          </li>`;
        }).join('')}
      </ol>`;
  }

  /** Aşamanın çizimli başlığı ve süre göstergesi. */
  function hero(report, n, { staff = false, level = 'h4' } = {}) {
    const info = get(n);
    const status = statusOf(n, stageOf(report));
    const time = timing(report, n);
    const pct = time ? Math.min(100, Math.max(4, (time.ms / 60000 / info.targetMin) * 100)) : 0;
    const over = time && !time.total && time.ms / 60000 > info.targetMin;
    const word = { done: 'Tamamlandı', now: 'Şu an bu aşamada', next: 'Henüz başlamadı' }[status];
    return `
      <div class="stg-hero">
        ${art(n)}
        <div class="stg-hero-text">
          <p class="stg-kicker">${n}. aşama · ${word}</p>
          <${level} class="stg-title">${esc(status === 'next' ? info.plan : info.title)}</${level}>
          <p class="text-sm text-ink-2 leading-relaxed">${esc(staff ? info.staff : info.citizen)}</p>
          ${time && time.total ? `<p class="stg-time"><span>Bildirimden çözüme <strong>${span(time.ms)}</strong></span></p>` : `
          <div class="stg-time${over ? ' stg-over' : ''}">
            <span>${time ? `${time.running ? 'Geçen süre' : 'Sürdü'}: <strong>${span(time.ms)}</strong>` : 'Süre kaydı yok'}</span>
            <span>Hedef: <strong>${esc(info.target)}</strong></span>
            ${time ? `<span class="stg-meter"><span style="width:${pct.toFixed(0)}%"></span></span>` : ''}
          </div>`.replace('Süre kaydı yok', status === 'next' ? 'Sırasını bekliyor' : 'Süre kaydı yok')}
        </div>
      </div>`;
  }

  /** Salt okunur iş listesi. Hiç işaretlenmeden biten aşamada boş liste gösterilmez. */
  function stepList(report, n) {
    const checks = report.stageChecks || [];
    const steps = get(n).steps;
    const done = steps.filter(([id]) => checks.includes(id)).length;
    const status = statusOf(n, stageOf(report));
    if (status === 'done' && !done) return '';
    return `
      <div>
        <p class="stg-label">${status === 'next' ? 'Bu aşamada yapılacaklar' : 'Bu aşamada yapılanlar'} ${status === 'next' ? '' : `<span class="stg-count">${done}/${steps.length}</span>`}</p>
        <ul class="stg-steps">
          ${steps.map(([id, label, detail]) => {
            const ok = checks.includes(id);
            return `<li class="${ok ? 'is-done' : ''}"><span class="stg-mark"><i data-lucide="${ok ? 'check' : 'minus'}" class="w-3.5 h-3.5"></i></span><span><strong>${esc(label)}</strong><small>${esc(detail)}</small></span><span class="sr-only">${ok ? '(yapıldı)' : '(henüz yapılmadı)'}</span></li>`;
          }).join('')}
        </ul>
      </div>`;
  }

  /** Vatandaşa sırada ne olduğunu ve neye dikkat edeceğini anlatır. */
  function guidance(report, n) {
    const info = get(n);
    if (statusOf(n, stageOf(report)) === 'done' && n < 4) return '';
    return `
      <div class="stg-guide">
        ${info.after ? `<p><i data-lucide="arrow-right" class="w-4 h-4"></i><span><strong>Sırada:</strong> ${esc(info.after)}</span></p>` : ''}
        <p><i data-lucide="info" class="w-4 h-4"></i><span><strong>Bilmeniz gereken:</strong> ${esc(info.tip)}</span></p>
      </div>`;
  }

  /** İhbar künyesi. */
  function facts(report) {
    const rows = [
      ['Arıza türü', CATEGORIES[report.categoryType]],
      ['Önem', SEVERITIES[report.severity]],
      ['Sorumlu ekip', report.assignedTeam || 'Henüz atanmadı'],
      ['Boru / hat', report.pipeDiameter],
      ['Bildirim', formatWhen(report.createdAt)],
      ['Kayıt no', report.id],
    ].filter(([, v]) => v);
    return `<dl class="stg-facts">${rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>`;
  }

  /** İnce ilerleme çubuğu (liste ve kartlar). */
  const bar = (current) => `<div class="stg-bar" role="img" aria-label="Aşama ${current}/4: ${esc(get(current).title)}">${STAGES.map((s) => `<span class="${s.stage <= current ? `stg-c${current}` : ''}"></span>`).join('')}</div>`;

  /** Yapılan işlemler, en yeni üstte. */
  function history(report) {
    const rows = (Array.isArray(report.stageHistory) ? report.stageHistory : []).slice().reverse();
    return `
      <ol class="stg-log">
        ${rows.map((h) => `
          <li class="stg-c${get(h.stage).stage}">
            <span class="stg-log-when">${esc(formatWhen(h.at))}</span>
            <strong>${esc(get(h.stage).title)}</strong>
            ${h.team ? `<span class="block text-ink-2">${esc(h.team)}</span>` : ''}
            ${h.note ? `<span class="stg-log-note">${esc(h.note)}</span>` : ''}
          </li>`).join('')}
        <li class="stg-c1">
          <span class="stg-log-when">${esc(formatWhen(report.createdAt))}</span>
          <strong>Bildirim gönderildi</strong>
        </li>
      </ol>`;
  }

  window.SuyumStages = { STAGES, CATEGORIES, get, stageOf, track, hero, stepList, guidance, facts, bar, history };
})();
