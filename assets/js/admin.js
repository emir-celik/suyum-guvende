(() => {
  const { apiFetch, esc, formatNum, getChartOptions, refreshIcons } = window.SuyumApi;

  let balanceChart = null;

  const STATUS_META = {
    received: { label: 'Alındı', cls: 'bg-bad-soft text-bad border-bad-line' },
    reviewing: { label: 'Müdahalede', cls: 'bg-warn-soft text-warn border-warn-line' },
    resolved: { label: 'Çözüldü', cls: 'bg-ok-soft text-ok border-ok-line' },
  };

  const SEVERITY_META = {
    high: { label: 'Yüksek', cls: 'text-bad' },
    medium: { label: 'Orta', cls: 'text-warn' },
    low: { label: 'Düşük', cls: 'text-ink-3' },
  };

  const RESOLUTION_STAGES = [
    {
      stage: 1,
      title: '1. İhbar Alındı & Doğrulama',
      shortTitle: 'Alındı',
      icon: 'clipboard-check',
      unit: 'SCADA & Çağrı Komuta Merkezi',
      eta: '0–15 dk',
      desc: 'Vatandaş bildirimi sisteme kaydedildi; GPS konumu, mahalle hattı ve çevredeki basınç sensörleri doğrulanarak aciliyet puanı atanıyor.',
      checklist: [
        'GPS koordinatı ve şebeke boru hattı eşleştirmesi',
        'Mükerrer ihbar ve basınç düşüşü kontrolü',
        'İlgili ilçe ekibine iş emri açılması',
      ],
      quickNotes: [
        'Konum doğrulandı, iş emri açıldı.',
        'SCADA basınç düşüşü tespit edildi, yüksek öncelik verildi.',
      ],
    },
    {
      stage: 2,
      title: '2. Saha Ekibi Sevk & Tespit',
      shortTitle: 'Ekip Sevk',
      icon: 'truck',
      unit: 'İlçe Arıza & Akustik Tespit Ekibi',
      eta: '15–45 dk',
      desc: 'MASKİ mobil arıza ekibi bölgeye yönlendirildi; akustik yer dinleme cihazı ve hat basınç ölçümü ile sızıntının tam noktası belirleniyor.',
      checklist: [
        'Mobil arıza aracı ve ekipmanın sahaya sevki',
        'Akustik dinleme ile yeraltı boru çatlağının noktasal tespiti',
        'Kazı öncesi trafik ve çevre emniyet şeridi hazırlığı',
      ],
      quickNotes: [
        'Ekip bölgeye sevk edildi, akustik tespit sürüyor.',
        'Ana hat branşman bağlantısında sızıntı tespit edildi.',
      ],
    },
    {
      stage: 3,
      title: '3. Hat İzolasyonu & Onarım',
      shortTitle: 'Onarım',
      icon: 'wrench',
      unit: 'Ana İsale & Şebeke Bakım Timi',
      eta: '1–3 saat',
      desc: 'Bölgesel hat vanaları izole edildi. Kazı, hasarlı boru/kelepçe veya conta değişimi ile kaynak işlemleri yürütülüyor.',
      checklist: [
        'Bölgesel hat vanalarının izole edilip su kaybının kesilmesi',
        'Hasarlı boru/conta değişimi ve kelepçe montajı',
        'Kademeli dolum ve hat içi hava tahliyesi',
      ],
      quickNotes: [
        'Vana kapatıldı, hasarlı boru değişimi devam ediyor.',
        'Kelepçe ve conta yenilendi, kademeli doluma geçiliyor.',
      ],
    },
    {
      stage: 4,
      title: '4. Basınç Testi & Çözüldü',
      shortTitle: 'Çözüldü',
      icon: 'check-circle-2',
      unit: 'Kalite Kontrol & Basınç Test Birimi',
      eta: '15–30 dk',
      desc: 'Onarım sonrası hat basınç ve sızdırmazlık testi başarıyla tamamlandı. Şebeke debisi normale döndü ve ihbar kapatıldı.',
      checklist: [
        'Hat basınç ve sızdırmazlık testinin onaylanması',
        'Şebeke debisi ve gece akışının normale dönmesi',
        'Yüzey dolgu/temizlik kaydı ile ihbarın kapatılması',
      ],
      quickNotes: [
        'Basınç testi başarılı, şebeke normale döndü.',
        'Onarım ve saha temizliği tamamlandı, ihbar kapatıldı.',
      ],
    },
  ];

  const MASKI_TEAMS = [
    'Yunusemre 1. Bölge Arıza Ekibi',
    'Şehzadeler Acil Müdahale Timi',
    'Akustik Kaçak Tespit Ekibi',
    'Ana İsale & Vana Bakım Ekibi',
    'Turgutlu / Salihli Saha Ekibi',
    'Gece Nöbetçi Vardiya Ekibi',
  ];

  function renderAdminPanel(container, ctx) {
    const state = {
      subTab: 'queue', // queue | balance | users
      reports: [],
      districts: [],
      users: [],
      statusFilter: 'all',
      severityFilter: 'all',
      reportQuery: '',
      modalReportId: ctx.initialReportId || null,
      draftStage: 1,
      draftTeam: MASKI_TEAMS[0],
      draftNote: '',
      savingStage: false,
      confirmDeleteReportId: null,
      showModalPhotos: false,
      photosMap: {},

      balanceSearch: '',
      userSearch: '',
      userRoleFilter: 'all',
      confirmDeleteUserId: null,
      loading: true,
      msg: '',
      err: '',
    };

    function openReportModal(id) {
      const rep = state.reports.find((r) => r.id === id);
      if (!rep) return;
      state.modalReportId = rep.id;
      state.draftStage = rep.stage || (rep.status === 'resolved' ? 4 : rep.status === 'reviewing' ? 2 : 1);
      state.draftTeam = rep.assignedTeam || MASKI_TEAMS[0];
      state.draftNote = rep.stageNote || '';
      state.confirmDeleteReportId = null;
      state.showModalPhotos = false;
      draw();
    }

    async function loadAll() {
      if (!state.reports.length) state.loading = true;
      draw();
      try {
        const [repRes, balRes, usrRes] = await Promise.all([
          apiFetch('/leak-reports'),
          apiFetch('/water-balance'),
          apiFetch('/auth/admin/users'),
        ]);
        state.reports = repRes.reports || [];
        state.districts = balRes.districts || [];
        state.users = usrRes.users || [];
        if (state.modalReportId) {
          const rep = state.reports.find((r) => r.id === state.modalReportId);
          if (rep) {
            state.draftStage = rep.stage || (rep.status === 'resolved' ? 4 : rep.status === 'reviewing' ? 2 : 1);
            state.draftTeam = rep.assignedTeam || MASKI_TEAMS[0];
            state.draftNote = rep.stageNote || '';
          } else {
            state.modalReportId = null;
          }
        }
      } catch (e) {
        state.err = e.message;
      } finally {
        state.loading = false;
        draw();
      }
    }

    function exportReportsCsv(rows) {
      const headers = ['ID', 'Mahalle', 'İlçe', 'Sokak', 'Önem', 'Durum', 'Aşama', 'Ekip', 'Not', 'Tarih'];
      const csvRows = [
        headers.join(';'),
        ...rows.map((r) => [
          r.id, r.neighborhood, r.district, r.street || '', r.severity,
          r.status, `${r.stage || 1}/4`, r.assignedTeam || '',
          (r.stageNote || r.description || '').replace(/[\r\n;]+/g, ' '), r.createdAt || '',
        ].map((v) => `"${String(v).replace(/"/g, '""')}"`).join(';')),
      ];
      const blob = new Blob(['\uFEFF' + csvRows.join('\n')], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `maski-ihbar-raporu-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    }

    function draw(focusInfo = null) {
      if (balanceChart) { balanceChart.destroy(); balanceChart = null; }

      const openCnt = state.reports.filter((r) => r.status === 'received').length;
      const revCnt = state.reports.filter((r) => r.status === 'reviewing').length;
      const resCnt = state.reports.filter((r) => r.status === 'resolved').length;

      container.innerHTML = `
        <div class="space-y-5 animate-fade-in">
          <!-- Sade Üst Başlık & Sekmeler -->
          <div class="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-surface p-4">
            <div class="flex items-center gap-3">
              <div class="flex h-10 w-10 items-center justify-center rounded-xl border border-accent-line bg-accent-soft text-accent shrink-0">
                <i data-lucide="shield-check" class="w-5 h-5"></i>
              </div>
              <div>
                <h2 class="text-base sm:text-lg font-semibold text-ink">Belediye / MASKİ Yönetim Paneli</h2>
                <p class="text-xs text-ink-3">
                  Alındı: <strong class="text-bad">${openCnt}</strong> · Müdahalede: <strong class="text-warn">${revCnt}</strong> · Çözüldü: <strong class="text-ok">${resCnt}</strong>
                </p>
              </div>
            </div>

            <div class="flex items-center gap-1.5">
              <div class="flex items-center gap-1 p-1 rounded-xl border border-line bg-surface-2">
                <button type="button" data-adm-tab="queue"
                  class="px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                    state.subTab === 'queue' ? 'bg-accent-solid text-white' : 'text-ink-3 hover:text-ink'
                  }">İhbarlar (${state.reports.length})</button>
                <button type="button" data-adm-tab="balance"
                  class="px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                    state.subTab === 'balance' ? 'bg-accent-solid text-white' : 'text-ink-3 hover:text-ink'
                  }">İlçe Dengesi</button>
                <button type="button" data-adm-tab="users"
                  class="px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                    state.subTab === 'users' ? 'bg-accent-solid text-white' : 'text-ink-3 hover:text-ink'
                  }">Kullanıcılar (${state.users.length})</button>
                <button type="button" data-adm-tab="cost"
                  class="px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                    state.subTab === 'cost' ? 'bg-accent-solid text-white' : 'text-ink-3 hover:text-ink'
                  }">Su Maliyeti</button>
              </div>
              <button type="button" id="adm-btn-refresh" title="Yenile"
                class="p-2 rounded-xl border border-line bg-surface-2 text-ink-2 hover:text-ink cursor-pointer">
                <i data-lucide="refresh-cw" class="w-4 h-4"></i>
              </button>
            </div>
          </div>

          ${state.msg ? `<div class="rounded-xl border border-ok-line bg-ok-soft px-4 py-2.5 text-xs text-ok flex items-center justify-between"><span>${esc(state.msg)}</span><button type="button" id="adm-close-msg" class="underline cursor-pointer">Kapat</button></div>` : ''}
          ${state.err ? `<div class="rounded-xl border border-bad-line bg-bad-soft px-4 py-2.5 text-xs text-bad flex items-center justify-between"><span>${esc(state.err)}</span><button type="button" id="adm-close-err" class="underline cursor-pointer">Kapat</button></div>` : ''}

          ${state.loading ? '<div class="card p-10 text-center text-xs text-ink-3">Veriler yükleniyor…</div>' : renderTabBody()}
        </div>

        ${renderStageModal()}
      `;

      refreshIcons(container);
      bindEvents();

      if (state.subTab === 'balance' && !state.loading) {
        initBalanceChart();
      }
      if (state.subTab === 'cost' && !state.loading && window.SuyumCost) {
        const mount = document.getElementById('adm-cost-mount');
        if (mount) window.SuyumCost.renderCostModule(mount);
      }

      if (focusInfo && focusInfo.id) {
        const el = document.getElementById(focusInfo.id);
        if (el) {
          el.focus();
          if (typeof focusInfo.pos === 'number' && typeof el.setSelectionRange === 'function') {
            el.setSelectionRange(focusInfo.pos, focusInfo.pos);
          }
        }
      }
    }

    function renderTabBody() {
      if (state.subTab === 'queue') return renderQueueTab();
      if (state.subTab === 'balance') return renderBalanceTab();
      if (state.subTab === 'cost') return '<div id="adm-cost-mount"></div>';
      return renderUsersTab();
    }

    function renderQueueTab() {
      const q = state.reportQuery.trim().toLowerCase();
      const filtered = state.reports.filter((r) => {
        if (state.statusFilter !== 'all' && r.status !== state.statusFilter) return false;
        if (state.severityFilter !== 'all' && r.severity !== state.severityFilter) return false;
        if (q) {
          const hay = `${r.neighborhood} ${r.district} ${r.street || ''} ${r.description} ${r.assignedTeam || ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });

      return `
        <div class="space-y-3">
          <div class="card p-3 rounded-xl border border-line flex flex-wrap items-center gap-2">
            <input id="adm-rep-search" type="search" value="${esc(state.reportQuery)}" placeholder="Mahalle, ilçe veya açıklama ara..."
              class="flex-1 min-w-[200px] rounded-lg border border-line bg-surface-2 px-3 py-1.5 text-xs text-ink" />
            <select id="adm-rep-status" class="rounded-lg border border-line bg-surface-2 px-2.5 py-1.5 text-xs text-ink">
              <option value="all" ${state.statusFilter === 'all' ? 'selected' : ''}>Tüm Durumlar</option>
              <option value="received" ${state.statusFilter === 'received' ? 'selected' : ''}>Alındı</option>
              <option value="reviewing" ${state.statusFilter === 'reviewing' ? 'selected' : ''}>Müdahalede</option>
              <option value="resolved" ${state.statusFilter === 'resolved' ? 'selected' : ''}>Çözüldü</option>
            </select>
            <select id="adm-rep-sev" class="rounded-lg border border-line bg-surface-2 px-2.5 py-1.5 text-xs text-ink">
              <option value="all" ${state.severityFilter === 'all' ? 'selected' : ''}>Tüm Önemler</option>
              <option value="high" ${state.severityFilter === 'high' ? 'selected' : ''}>Yüksek</option>
              <option value="medium" ${state.severityFilter === 'medium' ? 'selected' : ''}>Orta</option>
              <option value="low" ${state.severityFilter === 'low' ? 'selected' : ''}>Düşük</option>
            </select>
            <button type="button" id="adm-export-csv" class="px-3 py-1.5 rounded-lg border border-line bg-surface-2 hover:bg-muted text-xs font-semibold text-ink cursor-pointer">
              CSV İndir
            </button>
          </div>

          <div class="space-y-2">
            ${!filtered.length ? '<div class="card p-8 text-center text-xs text-ink-3">İhbar bulunamadı.</div>' : filtered.map((r) => {
              const st = STATUS_META[r.status] || STATUS_META.received;
              const sev = SEVERITY_META[r.severity] || SEVERITY_META.medium;
              const rStage = r.stage || (r.status === 'resolved' ? 4 : r.status === 'reviewing' ? 2 : 1);
              return `
                <div role="button" tabindex="0" data-open-report="${esc(r.id)}"
                  class="card p-4 rounded-xl border border-line hover:border-accent-line transition-colors cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div class="space-y-1 min-w-0 flex-1">
                    <div class="flex flex-wrap items-center gap-2">
                      <span class="px-2 py-0.5 rounded-md border text-[11px] font-semibold ${st.cls}">${esc(st.label)}</span>
                      <strong class="text-sm text-ink">${esc(r.neighborhood)} · ${esc(r.district)}</strong>
                      <span class="text-[11px] font-semibold ${sev.cls}">${esc(sev.label)}</span>
                    </div>
                    <p class="text-xs text-ink-2 truncate">${esc(r.description)}</p>
                    <p class="text-[11px] text-ink-3">
                      ${r.assignedTeam ? `${esc(r.assignedTeam)} · ` : ''}${esc(r.createdAt?.slice(0, 16).replace('T', ' '))}
                    </p>
                  </div>

                  <div class="flex items-center gap-3 shrink-0">
                    <div class="w-28 space-y-1">
                      <div class="flex justify-between text-[10px] font-bold text-ink-3">
                        <span>Aşama</span>
                        <span class="text-accent">${rStage}/4</span>
                      </div>
                      <div class="grid grid-cols-4 gap-1">
                        ${[1, 2, 3, 4].map((s) => `<div class="h-1.5 rounded-full ${s <= rStage ? (rStage === 4 ? 'bg-ok-solid' : 'bg-accent-solid') : 'bg-muted'}"></div>`).join('')}
                      </div>
                    </div>
                    <span class="px-3 py-1.5 rounded-lg border border-accent-line bg-accent-soft text-accent text-xs font-semibold">
                      Aşamalar →
                    </span>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        </div>
      `;
    }

    function renderStageModal() {
      if (!state.modalReportId) return '';
      const rep = state.reports.find((r) => r.id === state.modalReportId);
      if (!rep) return '';

      const curStage = rep.stage || (rep.status === 'resolved' ? 4 : rep.status === 'reviewing' ? 2 : 1);
      const activeStageInfo = RESOLUTION_STAGES.find((s) => s.stage === state.draftStage) || RESOLUTION_STAGES[0];
      const photos = state.photosMap[rep.id] || [];
      const history = Array.isArray(rep.stageHistory) ? rep.stageHistory : [];

      const progressPct = ((state.draftStage - 1) / 3) * 100;

      return `
        <div id="adm-modal-backdrop" class="fixed inset-0 z-[2000] flex items-center justify-center bg-black/65 backdrop-blur-md p-4 overflow-y-auto">
          <div class="w-full max-w-2xl rounded-3xl border border-line bg-surface p-6 shadow-2xl space-y-5 my-auto animate-fade-in">
            <!-- Modal Başlık -->
            <div class="flex items-start justify-between gap-3">
              <div class="space-y-1.5">
                <div class="flex flex-wrap items-center gap-1.5">
                  <span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold bg-accent-soft text-accent border border-accent-line">
                    <span class="w-1.5 h-1.5 rounded-full bg-accent-solid animate-pulse"></span>
                    Mevcut: Aşama ${curStage}/4
                  </span>
                  <span class="px-3 py-1 rounded-full text-[11px] font-medium bg-surface-2 text-ink-2 border border-line">
                    ${esc(rep.district)} · ${esc(rep.neighborhood)}
                  </span>
                </div>
                <h3 class="text-base font-bold text-ink">${esc(rep.neighborhood)}${rep.street ? ` — ${esc(rep.street)}` : ''}</h3>
                <p class="text-[11px] text-ink-3">${esc(rep.createdAt?.slice(0, 16).replace('T', ' '))}</p>
              </div>
              <button type="button" id="adm-modal-close" class="w-9 h-9 rounded-full border border-line bg-surface-2 text-ink-3 hover:text-ink flex items-center justify-center cursor-pointer shrink-0">
                <i data-lucide="x" class="w-4 h-4"></i>
              </button>
            </div>

            <!-- Şikayet Baloncuğu & Hızlı Aksiyonlar -->
            <div class="rounded-2xl border border-line bg-surface-2 px-4 py-3 text-xs text-ink-2 flex flex-wrap items-center justify-between gap-2.5">
              <span class="flex-1 min-w-[200px] leading-relaxed">${esc(rep.description)}</span>
              <div class="flex items-center gap-1.5 shrink-0">
                <button type="button" data-map-lat="${rep.lat}" data-map-lng="${rep.lng}"
                  class="px-3 py-1.5 rounded-full border border-accent-line bg-accent-soft text-accent text-[11px] font-semibold cursor-pointer">Haritada Gör</button>
                ${rep.hasPhoto ? `
                  <button type="button" id="adm-modal-photos-btn"
                    class="px-3 py-1.5 rounded-full border border-line bg-surface text-[11px] font-medium text-ink cursor-pointer">Fotoğraflar</button>
                ` : ''}
                ${state.confirmDeleteReportId === rep.id ? `
                  <button type="button" id="adm-confirm-del-rep" class="px-3 py-1.5 rounded-full bg-bad-solid text-white text-[11px] font-bold cursor-pointer">Onayla</button>
                  <button type="button" id="adm-cancel-del-rep" class="px-2.5 py-1.5 rounded-full border border-line text-[11px] cursor-pointer">İptal</button>
                ` : `
                  <button type="button" id="adm-ask-del-rep" class="px-3 py-1.5 rounded-full border border-bad-line bg-bad-soft text-bad text-[11px] cursor-pointer">Sil</button>
                `}
              </div>
            </div>

            ${state.showModalPhotos ? `
              <div class="grid grid-cols-3 sm:grid-cols-4 gap-2">
                ${photos.map((p) => `<a href="${esc(p.dataUrl)}" target="_blank" class="block rounded-2xl border border-line overflow-hidden"><img src="${esc(p.dataUrl)}" class="w-full h-20 object-cover" /></a>`).join('') || '<span class="text-xs text-ink-3 col-span-full">Yükleniyor…</span>'}
              </div>
            ` : ''}

            <!-- Baloncuk Baloncuk 4 Aşamalı Stepper -->
            <div class="space-y-3 pt-1">
              <div class="relative flex items-start justify-between">
                <div aria-hidden="true" class="absolute top-5 left-8 right-8 h-1 rounded-full bg-muted overflow-hidden">
                  <div class="h-full rounded-full transition-all duration-500 ${state.draftStage === 4 ? 'bg-ok-solid' : 'bg-accent-solid'}" style="width: ${progressPct}%"></div>
                </div>

                ${RESOLUTION_STAGES.map((st) => {
                  const isSelected = st.stage === state.draftStage;
                  const isDone = st.stage < state.draftStage || (curStage === 4 && st.stage === 4);
                  const bubbleCls = isSelected
                    ? 'bg-accent-solid text-white border-accent-solid ring-4 ring-cyan-500/20 scale-110 shadow-md'
                    : isDone
                      ? 'bg-ok-solid text-white border-ok-solid shadow-sm'
                      : 'bg-surface-2 text-ink-3 border-line hover:border-line-strong';
                  return `
                    <button type="button" data-pick-stage="${st.stage}" class="relative z-10 flex flex-col items-center gap-2 w-1/4 cursor-pointer group">
                      <div class="w-10 h-10 rounded-full border-2 flex items-center justify-center text-xs font-bold transition-all ${bubbleCls}">
                        ${isDone && !isSelected ? '<i data-lucide="check" class="w-4 h-4"></i>' : `<i data-lucide="${st.icon}" class="w-4 h-4"></i>`}
                      </div>
                      <span class="px-2.5 py-0.5 rounded-full text-[11px] font-semibold transition-colors ${
                        isSelected ? 'bg-accent-soft text-accent border border-accent-line' : isDone ? 'text-ok' : 'text-ink-3'
                      }">${esc(st.shortTitle)}</span>
                    </button>
                  `;
                }).join('')}
              </div>

              <div class="rounded-2xl border border-accent-line bg-accent-soft p-4 space-y-2.5 text-xs text-ink-2">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <strong class="text-sm text-ink">${esc(activeStageInfo.title)}</strong>
                  <span class="px-2.5 py-0.5 rounded-full bg-surface border border-line text-[11px] font-semibold text-ink-2">
                    ${esc(activeStageInfo.unit)} · ${esc(activeStageInfo.eta)}
                  </span>
                </div>
                <p class="leading-relaxed">${esc(activeStageInfo.desc)}</p>
                <div class="rounded-xl bg-surface border border-line p-2.5 space-y-1">
                  <div class="text-[10px] font-bold uppercase tracking-wide text-ink-3">Aşama Kontrol Adımları</div>
                  <ul class="space-y-1 text-[11px] text-ink-2">
                    ${activeStageInfo.checklist.map((step, i) => `
                      <li class="flex items-start gap-2">
                        <span class="mt-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-accent-soft text-accent border border-accent-line text-[10px] font-bold shrink-0">${i + 1}</span>
                        <span>${esc(step)}</span>
                      </li>
                    `).join('')}
                  </ul>
                </div>
              </div>
            </div>

            <!-- Ekip & Saha Notu -->
            <form id="adm-stage-form" class="space-y-3">
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label for="adm-stage-team" class="block text-xs font-semibold text-ink-2 mb-1">Sorumlu Ekip</label>
                  <select id="adm-stage-team" class="w-full rounded-xl border border-line bg-surface-2 px-3 py-2 text-xs text-ink">
                    ${MASKI_TEAMS.map((t) => `<option value="${esc(t)}" ${state.draftTeam === t ? 'selected' : ''}>${esc(t)}</option>`).join('')}
                  </select>
                </div>
                <div>
                  <label for="adm-stage-note" class="block text-xs font-semibold text-ink-2 mb-1">Saha Notu / Açıklama</label>
                  <input id="adm-stage-note" type="text" value="${esc(state.draftNote)}" placeholder="Örn: Ekip sevk edildi, conta değişimi yapılıyor..."
                    class="w-full rounded-xl border border-line bg-surface-2 px-3 py-2 text-xs text-ink" />
                </div>
              </div>
              <div class="flex flex-wrap items-center gap-1.5">
                <span class="text-[10px] font-semibold text-ink-3">Hızlı Not:</span>
                ${activeStageInfo.quickNotes.map((qn) => `
                  <button type="button" data-quick-note="${esc(qn)}"
                    class="px-2.5 py-1 rounded-full border border-line bg-surface-2 hover:bg-muted text-[11px] text-ink-2 cursor-pointer">
                    + ${esc(qn)}
                  </button>
                `).join('')}
              </div>

              <div class="flex flex-wrap items-center justify-between gap-2 pt-1">
                ${curStage < 4 ? `
                  <button type="button" id="adm-next-stage" class="text-xs font-bold text-accent hover:underline cursor-pointer">
                    Hızlı İlerlet: Aşama ${curStage + 1}/4 →
                  </button>
                ` : '<span class="px-3 py-1 rounded-full bg-ok-soft border border-ok-line text-xs font-semibold text-ok">Bu ihbar 4. aşamada çözüldü</span>'}
                <button type="submit" ${state.savingStage ? 'disabled' : ''}
                  class="px-5 py-2 rounded-full bg-accent-solid hover:bg-accent-solid-hover text-white text-xs font-bold cursor-pointer shadow-sm disabled:opacity-50">
                  ${state.savingStage ? 'Kaydediliyor…' : `Aşama ${state.draftStage} Olarak Kaydet`}
                </button>
              </div>
            </form>

            ${history.length ? `
              <div class="pt-3 border-t border-line space-y-1.5 max-h-32 overflow-y-auto">
                <div class="text-[11px] font-bold text-ink-3">İşlem Geçmişi</div>
                ${history.slice().reverse().map((h) => `
                  <div class="text-[11px] text-ink-2 flex flex-wrap justify-between gap-2 bg-surface-2 px-3 py-1.5 rounded-full border border-line">
                    <span><strong>Aşama ${h.stage}/4</strong> · ${esc(h.team || '')}${h.note ? ` — ${esc(h.note)}` : ''}</span>
                    <span class="text-ink-3 font-mono">${esc(String(h.at || '').slice(0, 16).replace('T', ' '))}</span>
                  </div>
                `).join('')}
              </div>
            ` : ''}
          </div>
        </div>
      `;
    }

    function renderBalanceTab() {
      const bq = state.balanceSearch.trim().toLowerCase();
      const filteredDistricts = state.districts.filter((d) => !bq || d.name.toLowerCase().includes(bq));
      return `
        <div class="space-y-4">
          <div class="card p-5 rounded-xl border border-line space-y-2">
            <h3 class="text-sm font-bold text-ink">İlçe Bazlı Kayıp-Kaçak Oranı (%)</h3>
            <div class="relative h-60 w-full"><canvas id="adm-balance-chart"></canvas></div>
          </div>
          <input id="adm-bal-search" type="search" value="${esc(state.balanceSearch)}" placeholder="İlçe ara..."
            class="w-full rounded-xl border border-line bg-surface px-3.5 py-2 text-xs text-ink" />
          <div class="card rounded-xl border border-line overflow-x-auto">
            <table class="w-full text-left text-xs">
              <thead class="bg-surface-2 text-ink-3">
                <tr>
                  <th class="px-4 py-3">İlçe</th>
                  <th class="px-4 py-3">Verilen (m³)</th>
                  <th class="px-4 py-3">Ölçülen (m³)</th>
                  <th class="px-4 py-3">Kayıp %</th>
                  <th class="px-4 py-3 text-right">İşlem</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-200/20">
                ${filteredDistricts.map((d) => `
                  <tr>
                    <td class="px-4 py-2.5 font-semibold text-ink">${esc(d.name)}</td>
                    <td class="px-4 py-2.5"><input type="number" id="bal-sup-${d.id}" value="${d.suppliedM3}" class="w-28 rounded-lg border border-line bg-surface-2 px-2 py-1 text-xs" /></td>
                    <td class="px-4 py-2.5"><input type="number" id="bal-mea-${d.id}" value="${d.measuredM3}" class="w-28 rounded-lg border border-line bg-surface-2 px-2 py-1 text-xs" /></td>
                    <td class="px-4 py-2.5 font-bold ${d.lossPercentage >= 35 ? 'text-bad' : 'text-warn'}">%${d.lossPercentage.toFixed(1)}</td>
                    <td class="px-4 py-2.5 text-right">
                      <button type="button" data-save-bal="${esc(d.name)}" data-bal-id="${d.id}" class="px-3 py-1 rounded-lg bg-accent-solid text-white text-xs font-semibold cursor-pointer">Kaydet</button>
                    </td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>
      `;
    }

    function renderUsersTab() {
      const uq = state.userSearch.trim().toLowerCase();
      const filteredUsers = state.users.filter((u) => {
        if (state.userRoleFilter !== 'all' && u.role !== state.userRoleFilter) return false;
        if (uq) {
          const hay = `${u.fullName} ${u.username} ${u.email || ''}`.toLowerCase();
          if (!hay.includes(uq)) return false;
        }
        return true;
      });
      return `
        <div class="space-y-3">
          <div class="card p-3 rounded-xl border border-line flex flex-wrap items-center gap-2">
            <input id="adm-usr-search" type="search" value="${esc(state.userSearch)}" placeholder="Kullanıcı adı, ad soyad veya e-posta ara..."
              class="flex-1 min-w-[200px] rounded-lg border border-line bg-surface-2 px-3 py-1.5 text-xs text-ink" />
            <select id="adm-usr-role" class="rounded-lg border border-line bg-surface-2 px-2.5 py-1.5 text-xs text-ink">
              <option value="all" ${state.userRoleFilter === 'all' ? 'selected' : ''}>Tüm Roller</option>
              <option value="vatandas" ${state.userRoleFilter === 'vatandas' ? 'selected' : ''}>Vatandaş</option>
              <option value="belediye" ${state.userRoleFilter === 'belediye' ? 'selected' : ''}>Belediye</option>
              <option value="yonetici" ${state.userRoleFilter === 'yonetici' ? 'selected' : ''}>Yönetici</option>
            </select>
          </div>
          <div class="card rounded-xl border border-line overflow-x-auto">
            <table class="w-full text-left text-xs">
              <thead class="bg-surface-2 text-ink-3">
                <tr>
                  <th class="px-4 py-3">Ad Soyad / Kullanıcı</th>
                  <th class="px-4 py-3">E-posta</th>
                  <th class="px-4 py-3">Rol</th>
                  <th class="px-4 py-3">Durum</th>
                  <th class="px-4 py-3 text-right">İşlem</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-200/20">
                ${filteredUsers.map((u) => `
                  <tr>
                    <td class="px-4 py-2.5 font-medium text-ink">${esc(u.fullName)} <span class="text-ink-3">(${esc(u.username)})</span></td>
                    <td class="px-4 py-2.5 text-ink-2">${esc(u.email || '-')}</td>
                    <td class="px-4 py-2.5">
                      <select data-role-user="${u.id}" class="rounded-lg border border-line bg-surface-2 px-2 py-1 text-xs text-ink">
                        <option value="vatandas" ${u.role === 'vatandas' ? 'selected' : ''}>Vatandaş</option>
                        <option value="belediye" ${u.role === 'belediye' ? 'selected' : ''}>Belediye</option>
                        <option value="yonetici" ${u.role === 'yonetici' ? 'selected' : ''}>Yönetici</option>
                      </select>
                    </td>
                    <td class="px-4 py-2.5">${u.active ? '<span class="text-ok font-semibold">Aktif</span>' : '<span class="text-bad">Pasif</span>'}</td>
                    <td class="px-4 py-2.5 text-right space-x-1 whitespace-nowrap">
                      <button type="button" data-toggle-user="${u.id}" data-active="${u.active ? '0' : '1'}" class="px-2.5 py-1 rounded-lg border border-line text-xs cursor-pointer">${u.active ? 'Pasifleştir' : 'Aktifleştir'}</button>
                      ${state.confirmDeleteUserId === u.id ? `
                        <button type="button" data-confirm-del-user="${u.id}" class="px-2.5 py-1 rounded-lg bg-bad-solid text-white text-xs font-semibold cursor-pointer">Onayla</button>
                        <button type="button" data-cancel-del-user="${u.id}" class="px-2 py-1 rounded-lg border border-line text-xs cursor-pointer">İptal</button>
                      ` : `
                        <button type="button" data-ask-del-user="${u.id}" class="px-2.5 py-1 rounded-lg border border-bad-line bg-bad-soft text-bad text-xs cursor-pointer">Sil</button>
                      `}
                    </td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>
      `;
    }

    function initBalanceChart() {
      const el = document.getElementById('adm-balance-chart');
      if (!el || !window.Chart || !state.districts.length) return;
      const sorted = state.districts.slice().sort((a, b) => b.lossPercentage - a.lossPercentage);
      balanceChart = new Chart(el, {
        type: 'bar',
        data: {
          labels: sorted.map((d) => d.name),
          datasets: [{
            label: 'Kayıp-Kaçak Oranı',
            data: sorted.map((d) => Number((d.lossPercentage || 0).toFixed(1))),
            backgroundColor: sorted.map((d) => (d.lossPercentage >= 35 ? '#f43f5e' : d.lossPercentage >= 25 ? '#f59e0b' : '#10b981')),
            borderRadius: 6,
          }],
        },
        options: getChartOptions({ unit: '%', legendDisplay: false }),
      });
    }

    async function saveStageUpdate(targetStage) {
      if (!state.modalReportId || state.savingStage) return;
      state.savingStage = true;
      state.msg = '';
      state.err = '';
      draw();
      try {
        await apiFetch(`/leak-reports/${encodeURIComponent(state.modalReportId)}`, {
          method: 'PATCH',
          body: JSON.stringify({
            stage: targetStage,
            assignedTeam: state.draftTeam,
            stageNote: state.draftNote,
          }),
        });
        state.msg = `İhbar #${state.modalReportId} — Aşama ${targetStage}/4 olarak kaydedildi.`;
        await loadAll();
      } catch (e) {
        state.err = e.message;
      } finally {
        state.savingStage = false;
        draw();
      }
    }

    function bindEvents() {
      container.querySelectorAll('[data-adm-tab]').forEach((b) => {
        b.addEventListener('click', () => { state.subTab = b.getAttribute('data-adm-tab'); state.msg = ''; state.err = ''; draw(); });
      });
      document.getElementById('adm-btn-refresh')?.addEventListener('click', loadAll);
      document.getElementById('adm-close-msg')?.addEventListener('click', () => { state.msg = ''; draw(); });
      document.getElementById('adm-close-err')?.addEventListener('click', () => { state.err = ''; draw(); });

      document.getElementById('adm-rep-search')?.addEventListener('input', (e) => { state.reportQuery = e.target.value; draw({ id: 'adm-rep-search', pos: e.target.selectionStart }); });
      document.getElementById('adm-rep-status')?.addEventListener('change', (e) => { state.statusFilter = e.target.value; draw(); });
      document.getElementById('adm-rep-sev')?.addEventListener('change', (e) => { state.severityFilter = e.target.value; draw(); });
      document.getElementById('adm-export-csv')?.addEventListener('click', () => exportReportsCsv(state.reports));

      container.querySelectorAll('[data-open-report]').forEach((row) => {
        row.addEventListener('click', () => openReportModal(row.getAttribute('data-open-report')));
      });

      // Modal events
      const closeModal = () => { state.modalReportId = null; draw(); };
      document.getElementById('adm-modal-close')?.addEventListener('click', closeModal);
      document.getElementById('adm-modal-backdrop')?.addEventListener('click', (e) => { if (e.target.id === 'adm-modal-backdrop') closeModal(); });

      container.querySelectorAll('[data-pick-stage]').forEach((btn) => {
        btn.addEventListener('click', () => { state.draftStage = parseInt(btn.getAttribute('data-pick-stage'), 10); draw(); });
      });
      document.getElementById('adm-stage-team')?.addEventListener('change', (e) => { state.draftTeam = e.target.value; });
      document.getElementById('adm-stage-note')?.addEventListener('input', (e) => { state.draftNote = e.target.value; });
      container.querySelectorAll('[data-quick-note]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const val = btn.getAttribute('data-quick-note') || '';
          state.draftNote = val;
          const inp = document.getElementById('adm-stage-note');
          if (inp) inp.value = val;
        });
      });
      document.getElementById('adm-next-stage')?.addEventListener('click', () => {
        const rep = state.reports.find((r) => r.id === state.modalReportId);
        const cur = rep?.stage || 1;
        if (cur < 4) { state.draftStage = cur + 1; saveStageUpdate(cur + 1); }
      });
      document.getElementById('adm-stage-form')?.addEventListener('submit', (e) => { e.preventDefault(); saveStageUpdate(state.draftStage); });

      document.getElementById('adm-modal-photos-btn')?.addEventListener('click', async () => {
        state.showModalPhotos = !state.showModalPhotos;
        if (state.showModalPhotos && state.modalReportId && !state.photosMap[state.modalReportId]) {
          const res = await apiFetch(`/leak-reports/${encodeURIComponent(state.modalReportId)}/photos`).catch(() => ({ photos: [] }));
          state.photosMap[state.modalReportId] = res.photos || [];
        }
        draw();
      });

      container.querySelectorAll('[data-map-lat]').forEach((btn) => {
        btn.addEventListener('click', () => {
          state.modalReportId = null;
          ctx.onFocusMap([Number(btn.getAttribute('data-map-lat')), Number(btn.getAttribute('data-map-lng'))]);
        });
      });

      document.getElementById('adm-ask-del-rep')?.addEventListener('click', () => { state.confirmDeleteReportId = state.modalReportId; draw(); });
      document.getElementById('adm-cancel-del-rep')?.addEventListener('click', () => { state.confirmDeleteReportId = null; draw(); });
      document.getElementById('adm-confirm-del-rep')?.addEventListener('click', async () => {
        const id = state.modalReportId;
        state.confirmDeleteReportId = null;
        try {
          await apiFetch(`/leak-reports/${encodeURIComponent(id)}`, { method: 'DELETE' });
          state.modalReportId = null;
          state.msg = 'İhbar silindi.';
          await loadAll();
        } catch (e) { state.err = e.message; draw(); }
      });

      // Balance & Users
      document.getElementById('adm-bal-search')?.addEventListener('input', (e) => { state.balanceSearch = e.target.value; draw({ id: 'adm-bal-search', pos: e.target.selectionStart }); });
      container.querySelectorAll('input[id^="bal-sup-"], input[id^="bal-mea-"]').forEach((inp) => {
        inp.addEventListener('focus', () => { if (inp.value === '0') inp.value = ''; });
        inp.addEventListener('input', (e) => {
          if (/^0+\d/.test(e.target.value)) e.target.value = e.target.value.replace(/^0+(?=\d)/, '');
        });
      });
      container.querySelectorAll('[data-save-bal]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const name = btn.getAttribute('data-save-bal');
          const id = btn.getAttribute('data-bal-id');
          const suppliedM3 = Number(document.getElementById(`bal-sup-${id}`).value);
          const measuredM3 = Number(document.getElementById(`bal-mea-${id}`).value);
          try {
            await apiFetch(`/water-balance/${encodeURIComponent(name)}`, { method: 'PATCH', body: JSON.stringify({ suppliedM3, measuredM3 }) });
            state.msg = `${name} su dengesi güncellendi.`;
            await loadAll();
          } catch (e) { state.err = e.message; draw(); }
        });
      });

      document.getElementById('adm-usr-search')?.addEventListener('input', (e) => { state.userSearch = e.target.value; draw({ id: 'adm-usr-search', pos: e.target.selectionStart }); });
      document.getElementById('adm-usr-role')?.addEventListener('change', (e) => { state.userRoleFilter = e.target.value; draw(); });
      container.querySelectorAll('[data-toggle-user]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          try {
            await apiFetch(`/auth/admin/users/${btn.getAttribute('data-toggle-user')}`, { method: 'PATCH', body: JSON.stringify({ active: btn.getAttribute('data-active') === '1' }) });
            await loadAll();
          } catch (e) { state.err = e.message; draw(); }
        });
      });
      container.querySelectorAll('[data-role-user]').forEach((sel) => {
        sel.addEventListener('change', async () => {
          try {
            await apiFetch(`/auth/admin/users/${sel.getAttribute('data-role-user')}`, { method: 'PATCH', body: JSON.stringify({ role: sel.value }) });
            state.msg = 'Kullanıcı rolü güncellendi.';
            await loadAll();
          } catch (e) { state.err = e.message; draw(); }
        });
      });
      container.querySelectorAll('[data-ask-del-user]').forEach((btn) => { btn.addEventListener('click', () => { state.confirmDeleteUserId = Number(btn.getAttribute('data-ask-del-user')); draw(); }); });
      container.querySelectorAll('[data-cancel-del-user]').forEach((btn) => { btn.addEventListener('click', () => { state.confirmDeleteUserId = null; draw(); }); });
      container.querySelectorAll('[data-confirm-del-user]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          state.confirmDeleteUserId = null;
          try {
            await apiFetch(`/auth/admin/users/${btn.getAttribute('data-confirm-del-user')}`, { method: 'DELETE' });
            state.msg = 'Kullanıcı silindi.';
            await loadAll();
          } catch (e) { state.err = e.message; draw(); }
        });
      });
    }

    loadAll();
  }

  window.SuyumAdmin = { renderAdminPanel };
})();
