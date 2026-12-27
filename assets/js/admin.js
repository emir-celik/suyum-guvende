(() => {
  const { apiFetch, esc, formatNum, formatWhen, getChartOptions, refreshIcons, attachDialog, modalRoot } = window.SuyumApi;

  const Stages = window.SuyumStages;

  let balanceChart = null;
  let flashMsg = ''; // kayıt sonrası panel baştan çizilir; başarı iletisi orada gösterilir

  const SEVERITY_META = {
    high: { label: 'Yüksek', cls: 'text-bad' },
    medium: { label: 'Orta', cls: 'text-warn' },
    low: { label: 'Düşük', cls: 'text-ink-3' },
  };

  const MASKI_TEAMS = [
    'Yunusemre 1. Bölge Arıza Ekibi',
    'Şehzadeler Acil Müdahale Timi',
    'Akustik Kaçak Tespit Ekibi',
    'Ana İsale & Vana Bakım Ekibi',
    'Turgutlu / Salihli Saha Ekibi',
    'Gece Nöbetçi Vardiya Ekibi',
  ];
  // Yalnızca bölge adı taşıyan ekipler önerilir; diğer ilçelerde seçim görevliye bırakılır
  const DISTRICT_TEAMS = {
    Yunusemre: MASKI_TEAMS[0],
    Şehzadeler: MASKI_TEAMS[1],
    Turgutlu: MASKI_TEAMS[4],
    Salihli: MASKI_TEAMS[4],
  };
  const PIPES = ['DN32 Branşman', 'DN63 PE', 'DN100 PVC', 'DN150 Duktil', 'DN200 Çelik', 'DN300+ Ana İsale', 'Kanalizasyon Q200'];

  function compressPhotoFile(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Okunamadı'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('Geçersiz görsel'));
        img.onload = () => {
          const scale = Math.min(1, 800 / Math.max(img.width, img.height));
          const c = document.createElement('canvas');
          c.width = Math.max(1, Math.round(img.width * scale));
          c.height = Math.max(1, Math.round(img.height * scale));
          c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
          resolve(c.toDataURL('image/jpeg', 0.72));
        };
        img.src = String(reader.result || '');
      };
      reader.readAsDataURL(file);
    });
  }

  function isSlaBreached(rep) {
    if (!rep || rep.status === 'resolved') return false;
    const createdMs = Date.parse(rep.createdAt || '');
    if (!Number.isFinite(createdMs)) return false;
    const mins = (Date.now() - createdMs) / 60000;
    if (rep.severity === 'high' && (rep.stage || 1) === 1 && mins > 45) return true;
    if (mins > 1440) return true;
    return false;
  }

  function renderAdminPanel(container, ctx) {
    const isAdminUser = ctx.dbRole === 'yonetici';
    const stageRoot = modalRoot('adm-stage-modal-root');
    const state = {
      subTab: 'queue', // queue | outages | infra | balance | users | audit | cost
      reports: [],
      districts: [],
      users: [],
      outages: [],
      wells: [],
      qualitySamples: [],
      auditLogs: [],
      funnel: null,
      statusFilter: 'all',
      severityFilter: 'all',
      reportQuery: '',
      modalReportId: ctx.initialReportId || null,
      draftStage: 1,
      draftTeam: '',
      draftNote: '',
      draftPipe: '',
      draftAfterPhoto: '',
      draftChecks: [],
      modalErr: '',
      savingStage: false,
      confirmDeleteReportId: null,
      showModalPhotos: false,
      photosMap: {},

      balanceSearch: '',
      userSearch: '',
      userRoleFilter: 'all',
      confirmDeleteUserId: null,
      loading: true,
      msg: flashMsg,
      err: '',
    };
    flashMsg = '';

    function loadDraft(rep) {
      state.draftStage = Stages.stageOf(rep);
      state.draftTeam = rep.assignedTeam || DISTRICT_TEAMS[rep.district] || '';
      state.draftNote = '';
      state.draftPipe = rep.pipeDiameter || '';
      state.draftAfterPhoto = rep.afterPhotoUrl || '';
      state.draftChecks = [...(rep.stageChecks || [])];
      state.modalErr = '';
    }

    function openReportModal(id) {
      const rep = state.reports.find((r) => r.id === id);
      if (!rep) return;
      state.modalReportId = rep.id;
      loadDraft(rep);
      state.confirmDeleteReportId = null;
      state.showModalPhotos = false;
      draw();
    }

    async function loadAll() {
      if (!state.reports.length) state.loading = true;
      draw();
      try {
        const reqs = [
          apiFetch('/leak-reports'),
          apiFetch('/water-balance'),
          apiFetch('/outages').catch(() => ({ outages: [] })),
          apiFetch('/wells').catch(() => ({ wells: [] })),
          apiFetch('/water-quality').catch(() => ({ samples: [] })),
        ];
        if (isAdminUser) {
          reqs.push(apiFetch('/auth/admin/users').catch(() => ({ users: [] })));
          reqs.push(apiFetch('/admin/audit-logs').catch(() => ({ logs: [] })));
          reqs.push(apiFetch('/admin/funnel').catch(() => null));
        }
        const results = await Promise.all(reqs);
        state.reports = results[0].reports || [];
        state.districts = results[1].districts || [];
        state.outages = results[2].outages || [];
        state.wells = results[3].wells || [];
        state.qualitySamples = results[4].samples || [];
        if (isAdminUser) {
          state.users = results[5]?.users || [];
          state.auditLogs = results[6]?.logs || [];
          state.funnel = results[7] || null;
        }
        if (state.modalReportId) {
          const rep = state.reports.find((r) => r.id === state.modalReportId);
          if (rep) {
            loadDraft(rep);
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
        ].map((v) => {
          // Excel "=", "+", "-", "@" ile başlayan metni formül sayar; ihbar metniyle formül çalıştırılamasın
          const text = String(v).replace(/^([=+\-@\t\r])/, "'$1");
          return `"${text.replace(/"/g, '""')}"`;
        }).join(';')),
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
      if (!container.isConnected) return; // başka sekmeye geçilmiş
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
              <div class="flex flex-wrap items-center gap-1 p-1 rounded-xl border border-line bg-surface-2">
                <button type="button" data-adm-tab="queue"
                  class="px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                    state.subTab === 'queue' ? 'bg-accent-solid text-white' : 'text-ink-3 hover:text-ink'
                  }">İhbarlar (${state.reports.length})</button>
                <button type="button" data-adm-tab="outages"
                  class="px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                    state.subTab === 'outages' ? 'bg-accent-solid text-white' : 'text-ink-3 hover:text-ink'
                  }">Kesintiler (${state.outages.filter((o) => o.Durum !== 'tamamlandi').length})</button>
                <button type="button" data-adm-tab="infra"
                  class="px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                    state.subTab === 'infra' ? 'bg-accent-solid text-white' : 'text-ink-3 hover:text-ink'
                  }">Kuyular &amp; Kalite</button>
                <button type="button" data-adm-tab="balance"
                  class="px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                    state.subTab === 'balance' ? 'bg-accent-solid text-white' : 'text-ink-3 hover:text-ink'
                  }">İlçe Dengesi</button>
                ${isAdminUser ? `
                  <button type="button" data-adm-tab="users"
                    class="px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                      state.subTab === 'users' ? 'bg-accent-solid text-white' : 'text-ink-3 hover:text-ink'
                    }">Kullanıcılar (${state.users.length})</button>
                  <button type="button" data-adm-tab="audit"
                    class="px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                      state.subTab === 'audit' ? 'bg-accent-solid text-white' : 'text-ink-3 hover:text-ink'
                    }">Denetim &amp; Kullanım</button>
                ` : ''}
                <button type="button" data-adm-tab="cost"
                  class="px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                    state.subTab === 'cost' ? 'bg-accent-solid text-white' : 'text-ink-3 hover:text-ink'
                  }">Su Maliyeti</button>
              </div>
              <button type="button" id="adm-btn-refresh" title="Yenile" aria-label="Yenile"
                class="p-2 rounded-xl border border-line bg-surface-2 text-ink-2 hover:text-ink cursor-pointer">
                <i data-lucide="refresh-cw" class="w-4 h-4"></i>
              </button>
            </div>
          </div>

          ${state.msg ? `<div class="rounded-xl border border-ok-line bg-ok-soft px-4 py-2.5 text-xs text-ok flex items-center justify-between"><span>${esc(state.msg)}</span><button type="button" id="adm-close-msg" class="underline cursor-pointer">Kapat</button></div>` : ''}
          ${state.err ? `<div class="rounded-xl border border-bad-line bg-bad-soft px-4 py-2.5 text-xs text-bad flex items-center justify-between"><span>${esc(state.err)}</span><button type="button" id="adm-close-err" class="underline cursor-pointer">Kapat</button></div>` : ''}

          ${state.loading ? '<div class="card p-10 text-center text-xs text-ink-3">Veriler yükleniyor…</div>' : renderTabBody()}
        </div>
      `;
      refreshIcons(container);
      bindEvents();
      drawModal();

      if (state.subTab === 'balance' && !state.loading) {
        initBalanceChart();
      }
      if (state.subTab === 'cost' && !state.loading && window.SuyumCost) {
        const mount = document.getElementById('adm-cost-mount');
        if (mount) window.SuyumCost.renderCostModule(mount, { dbRole: ctx.dbRole });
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

    /** Yalnızca aşama penceresini çizer; kaydırma konumu korunur. */
    function drawModal() {
      const opened = !stageRoot.childElementCount;
      const scroll = stageRoot.querySelector('[data-scroll]')?.scrollTop || 0;
      stageRoot.innerHTML = renderStageModal(opened);
      if (!stageRoot.childElementCount) return;
      refreshIcons(stageRoot);
      attachDialog(stageRoot, closeModal);
      stageRoot.querySelector('[data-scroll]').scrollTop = scroll;
      bindModalEvents();
    }

    function closeModal() {
      state.modalReportId = null;
      drawModal();
    }

    function renderTabBody() {
      if (state.subTab === 'queue') return renderQueueTab();
      if (state.subTab === 'outages') return renderOutagesTab();
      if (state.subTab === 'infra') return renderInfraTab();
      if (state.subTab === 'balance') return renderBalanceTab();
      if (state.subTab === 'audit' && isAdminUser) return renderAuditTab();
      if (state.subTab === 'cost') return '<div id="adm-cost-mount"></div>';
      if (isAdminUser) return renderUsersTab();
      return renderQueueTab();
    }

    function renderOutagesTab() {
      const distNames = (state.districts || []).map((d) => d.name);
      const today = new Date().toISOString().slice(0, 10);
      return `
        <div class="space-y-4">
          <form id="adm-outage-form" class="card p-5 rounded-xl border border-line space-y-3">
            <h3 class="text-sm font-bold text-ink">Planlı / Plansız Su Kesintisi Duyurusu Ekle</h3>
            <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <select id="out-ilce" aria-label="İlçe" class="rounded-lg border border-line bg-surface-2 px-3 py-2 text-ink">
                ${(distNames.length ? distNames : ['Yunusemre', 'Şehzadeler', 'Akhisar', 'Turgutlu', 'Salihli']).map((n) => `<option value="${esc(n)}">${esc(n)}</option>`).join('')}
              </select>
              <input id="out-mahalle" aria-label="Mahalle adı" type="text" required placeholder="Mahalle adı (örn. Laleli)" class="rounded-lg border border-line bg-surface-2 px-3 py-2 text-ink" />
              <select id="out-durum" aria-label="Kesinti türü" class="rounded-lg border border-line bg-surface-2 px-3 py-2 text-ink">
                <option value="aktif">Aktif Kesinti</option>
                <option value="planli">Planlı Kesinti</option>
              </select>
              <input id="out-baslik" aria-label="Kesinti başlığı" type="text" required placeholder="Başlık (örn. Ana Hat Vana Değişimi)" class="sm:col-span-2 rounded-lg border border-line bg-surface-2 px-3 py-2 text-ink" />
              <label class="flex items-center gap-2 text-ink-2 px-2"><input id="out-tanker" type="checkbox" /> <span>Su Tankeri Desteği Var</span></label>
              <input id="out-baslangic" aria-label="Başlangıç zamanı" type="text" required value="${today} 09:00" placeholder="Başlangıç (YYYY-AA-GG SS:DD)" class="rounded-lg border border-line bg-surface-2 px-3 py-2 text-ink" />
              <input id="out-bitis" aria-label="Tahmini bitiş zamanı" type="text" required value="${today} 15:00" placeholder="Tahmini Bitiş (YYYY-AA-GG SS:DD)" class="rounded-lg border border-line bg-surface-2 px-3 py-2 text-ink" />
              <input id="out-neden" aria-label="Açıklama veya neden" type="text" placeholder="Açıklama / Neden" class="rounded-lg border border-line bg-surface-2 px-3 py-2 text-ink" />
            </div>
            <button type="submit" class="px-4 py-2 rounded-full bg-accent-solid text-white text-xs font-bold cursor-pointer">Kesinti Duyurusunu Yayınla</button>
          </form>

          <div class="card rounded-xl border border-line overflow-x-auto">
            <table class="w-full text-left text-xs">
              <thead class="bg-surface-2 text-ink-3">
                <tr>
                  <th class="px-4 py-3">İlçe / Mahalle</th>
                  <th class="px-4 py-3">Başlık &amp; Neden</th>
                  <th class="px-4 py-3">Zaman Aralığı</th>
                  <th class="px-4 py-3">Durum</th>
                  <th class="px-4 py-3 text-right">İşlem</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-200/20">
                ${state.outages.map((o) => `
                  <tr>
                    <td class="px-4 py-2.5 font-semibold text-ink">${esc(o.Ilce)} · ${esc(o.Mahalle)}</td>
                    <td class="px-4 py-2.5 text-ink-2"><strong>${esc(o.Baslik)}</strong><div class="text-[11px] text-ink-3">${esc(o.Neden)}${Number(o.TankerDestegi) === 1 ? ' · Tanker destekli' : ''}</div></td>
                    <td class="px-4 py-2.5 font-mono text-[11px] text-ink-2">${esc(o.Baslangic)} → ${esc(o.TahminiBitis)}</td>
                    <td class="px-4 py-2.5">
                      <select data-outage-status="${o.KesintiId}" aria-label="${esc(o.Baslik)} durumu" class="rounded-lg border border-line bg-surface-2 px-2 py-1 text-xs text-ink">
                        <option value="planli" ${o.Durum === 'planli' ? 'selected' : ''}>Planlı</option>
                        <option value="aktif" ${o.Durum === 'aktif' ? 'selected' : ''}>Aktif</option>
                        <option value="tamamlandi" ${o.Durum === 'tamamlandi' ? 'selected' : ''}>Tamamlandı</option>
                      </select>
                    </td>
                    <td class="px-4 py-2.5 text-right">
                      <button type="button" data-del-outage="${o.KesintiId}" class="px-2.5 py-1 rounded-lg border border-bad-line bg-bad-soft text-bad text-xs cursor-pointer">Sil</button>
                    </td>
                  </tr>
                `).join('') || '<tr><td colspan="5" class="px-4 py-6 text-center text-ink-3">Kayıtlı kesinti yok.</td></tr>'}
              </tbody>
            </table>
          </div>
        </div>
      `;
    }

    function renderInfraTab() {
      const distNames = (state.districts || []).map((d) => d.name);
      const lowEffCount = state.wells.filter((w) => w.verimAlarmi).length;
      return `
        <div class="space-y-5">
          <!-- Sondaj Kuyuları & Pompa Verimliliği -->
          <div class="card p-5 rounded-xl border border-line space-y-3">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 class="text-sm font-bold text-ink">Sondaj Kuyuları &amp; Pompa Verimlilik Envanteri</h3>
                <p class="text-xs text-ink-3">Verimi %55 altına düşen dalgıç pompalar yüksek elektrik tüketimi nedeniyle otomatik bakım alarmı üretir.</p>
              </div>
              <span class="px-3 py-1 rounded-full text-xs font-bold ${lowEffCount > 0 ? 'bg-bad-soft text-bad border border-bad-line' : 'bg-ok-soft text-ok border border-ok-line'}">
                ${lowEffCount > 0 ? `${lowEffCount} Pompada Verim Alarmı (< %55)` : 'Tüm Pompalar Normal'}
              </span>
            </div>
            <div class="overflow-x-auto">
              <table class="w-full text-left text-xs">
                <thead class="bg-surface-2 text-ink-3">
                  <tr>
                    <th class="px-3 py-2.5">İlçe · Kuyu Adı</th>
                    <th class="px-3 py-2.5">Dinamik Seviye</th>
                    <th class="px-3 py-2.5">Debi / Güç</th>
                    <th class="px-3 py-2.5">Özgül Enerji</th>
                    <th class="px-3 py-2.5">Pompa Verimi (%)</th>
                    <th class="px-3 py-2.5">Durum</th>
                    <th class="px-3 py-2.5 text-right">Kaydet</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-200/20">
                  ${state.wells.map((w) => `
                    <tr class="${w.verimAlarmi ? 'bg-bad-soft' : ''}">
                      <td class="px-3 py-2 font-semibold text-ink">${esc(w.Ilce)} · ${esc(w.Ad)}${w.verimAlarmi ? ' <span class="text-[10px] px-1.5 py-0.5 rounded bg-bad-solid text-white ml-1">Revizyon Önerisi</span>' : ''}</td>
                      <td class="px-3 py-2 text-ink-2">${w.DinamikSeviyeM} m <span class="text-ink-3">(Kuyu: ${w.DerinlikM} m)</span></td>
                      <td class="px-3 py-2 text-ink-2">${w.DebiLs} L/sn · ${w.GucKw} kW</td>
                      <td class="px-3 py-2 font-mono font-semibold text-accent">${w.ozgulEnerjiKwhM3} kWh/m³</td>
                      <td class="px-3 py-2"><input id="well-eff-${w.KuyuId}" aria-label="${esc(w.Ad)} pompa verimi (%)" type="number" min="10" max="100" step="0.5" value="${w.VerimYuzde}" class="w-20 rounded-lg border border-line bg-surface px-2 py-1 text-xs" /></td>
                      <td class="px-3 py-2">
                        <select id="well-st-${w.KuyuId}" aria-label="${esc(w.Ad)} durumu" class="rounded-lg border border-line bg-surface px-2 py-1 text-xs">
                          <option value="aktif" ${w.Durum === 'aktif' ? 'selected' : ''}>Aktif</option>
                          <option value="bakim" ${w.Durum === 'bakim' ? 'selected' : ''}>Bakımda</option>
                          <option value="arizali" ${w.Durum === 'arizali' ? 'selected' : ''}>Arızalı</option>
                        </select>
                      </td>
                      <td class="px-3 py-2 text-right">
                        <button type="button" data-save-well="${w.KuyuId}" class="px-2.5 py-1 rounded-lg bg-accent-solid text-white text-xs font-semibold cursor-pointer">Güncelle</button>
                      </td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          </div>

          <!-- İçme Suyu Kalitesi & Bakiye Klor -->
          <div class="card p-5 rounded-xl border border-line space-y-3">
            <h3 class="text-sm font-bold text-ink">İçme Suyu Kalitesi &amp; Bakiye Klor Numune Kaydı</h3>
            <form id="adm-quality-form" class="grid grid-cols-2 sm:grid-cols-6 gap-2.5 text-xs">
              <select id="qual-ilce" aria-label="İlçe" class="rounded-lg border border-line bg-surface-2 px-2.5 py-2 text-ink">
                ${(distNames.length ? distNames : ['Yunusemre', 'Şehzadeler', 'Akhisar']).map((n) => `<option value="${esc(n)}">${esc(n)}</option>`).join('')}
              </select>
              <input id="qual-nokta" aria-label="Numune noktası" type="text" required placeholder="Numune noktası" class="rounded-lg border border-line bg-surface-2 px-2.5 py-2 text-ink" />
              <input id="qual-klor" aria-label="Bakiye klor (mg/L)" type="number" step="0.01" required value="0.35" placeholder="Klor (mg/L)" class="rounded-lg border border-line bg-surface-2 px-2.5 py-2 text-ink" />
              <input id="qual-ph" aria-label="pH" type="number" step="0.05" required value="7.40" placeholder="pH" class="rounded-lg border border-line bg-surface-2 px-2.5 py-2 text-ink" />
              <input id="qual-bul" aria-label="Bulanıklık (NTU)" type="number" step="0.05" required value="0.45" placeholder="Bulanıklık (NTU)" class="rounded-lg border border-line bg-surface-2 px-2.5 py-2 text-ink" />
              <button type="submit" class="rounded-lg bg-accent-solid text-white font-bold px-3 py-2 cursor-pointer">Numune Ekle</button>
            </form>
            <div class="overflow-x-auto">
              <table class="w-full text-left text-xs">
                <thead class="bg-surface-2 text-ink-3">
                  <tr>
                    <th class="px-3 py-2">İlçe · Nokta</th>
                    <th class="px-3 py-2">Bakiye Klor (0,2–0,5)</th>
                    <th class="px-3 py-2">pH (6,5–9,5)</th>
                    <th class="px-3 py-2">Bulanıklık (≤1 NTU)</th>
                    <th class="px-3 py-2">Yönetmelik</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-200/20">
                  ${state.qualitySamples.slice(0, 12).map((s) => `
                    <tr>
                      <td class="px-3 py-2 font-semibold text-ink">${esc(s.Ilce)} · ${esc(s.Nokta)}</td>
                      <td class="px-3 py-2 font-mono">${s.SerbestKlorMgL} mg/L</td>
                      <td class="px-3 py-2 font-mono">${s.Ph}</td>
                      <td class="px-3 py-2 font-mono">${s.BulaniklikNtu} NTU</td>
                      <td class="px-3 py-2">${Number(s.Uygun) === 1 ? '<span class="text-ok font-bold">Uygun ✓</span>' : '<span class="text-bad font-bold">Sınır Dışı !</span>'}</td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      `;
    }

    function renderFunnelCard() {
      const f = state.funnel;
      if (!f) return '';
      const n = (key) => f.events?.[key] || 0;
      const pct = (a, b) => (b > 0 ? ` (%${Math.round((a / b) * 100)})` : '');
      const TAB_NAMES = { watermap: 'Harita', aquaguard: 'Evim & Sayaç', aquacity: 'İlçeler', rainsave: 'Yağmur Hasadı', myreports: 'İhbarlarım', cost: 'Su Maliyeti', admin: 'Yönetim' };
      const rows = [
        ['Giriş / kayıt ekranı açıldı', formatNum(n('giris_acildi'))],
        ['Kayıt tamamlandı', formatNum(n('kayit_tamamlandi')) + pct(n('kayit_tamamlandi'), n('giris_acildi'))],
        ['İhbar formu açıldı', formatNum(n('ihbar_acildi'))],
        ['İhbar gönderildi', formatNum(n('ihbar_gonderildi')) + pct(n('ihbar_gonderildi'), n('ihbar_acildi'))],
        ['· fotoğraflı', formatNum(n('ihbar_fotografli')) + pct(n('ihbar_fotografli'), n('ihbar_gonderildi'))],
        ['· GPS ile konumlu', formatNum(n('ihbar_gps')) + pct(n('ihbar_gps'), n('ihbar_gonderildi'))],
        ['Gece okuması kaydedildi', formatNum(n('gece_olcumu'))],
        ['Yağmur hasadı kaydedildi', formatNum(n('hasat_kaydi'))],
        ['Yakına bildirim gönderildi', formatNum(n('yakin_bildirim'))],
        ['Yakın yanıt verdi', formatNum(n('yakin_yanit')) + pct(n('yakin_yanit'), n('yakin_bildirim'))],
        ['Ortalama yanıt süresi', f.avgReplyMinutes === null ? 'Veri yok' : `${formatNum(f.avgReplyMinutes, 1)} dk`],
      ];
      const tabs = Object.entries(f.tabViews || {}).sort((a, b) => b[1] - a[1]);
      return `
        <section class="card rounded-xl border border-line p-5 space-y-3" aria-labelledby="adm-funnel-title">
          <div>
            <h3 id="adm-funnel-title" class="text-sm font-bold text-ink">Kullanım Hunisi Özeti (son 30 gün)</h3>
            <p class="text-xs text-ink-3">Yalnızca günlük toplamlar tutulur; kişi, IP veya cihaz bilgisi kaydedilmez.</p>
          </div>
          <dl class="grid grid-cols-2 lg:grid-cols-4 gap-2 text-xs">
            ${rows.map(([k, v]) => `<div class="rounded-lg border border-line bg-surface-2 px-3 py-2"><dt class="text-ink-3">${esc(k)}</dt><dd class="text-base font-bold text-ink">${esc(v)}</dd></div>`).join('')}
          </dl>
          ${tabs.length ? `<p class="text-xs text-ink-2">Sekme açılışları: ${tabs.map(([k, v]) => `${esc(TAB_NAMES[k] || k)} <strong class="text-ink">${formatNum(v)}</strong>`).join(' · ')}</p>` : ''}
        </section>
      `;
    }

    function renderAuditTab() {
      return `
        <div class="space-y-4">
        ${renderFunnelCard()}
        <div class="card rounded-xl border border-line overflow-x-auto">
          <div class="p-4 border-b border-line flex items-center justify-between">
            <div>
              <h3 class="text-sm font-bold text-ink">Kurumsal Denetim İzi (Audit Log)</h3>
              <p class="text-xs text-ink-3">Tarife, kullanıcı, su bilançosu, kesinti ve ihbar değişikliklerinin değiştirilemez kaydı.</p>
            </div>
            <span class="text-xs text-ink-3">${state.auditLogs.length} kayıt</span>
          </div>
          <table class="w-full text-left text-xs">
            <thead class="bg-surface-2 text-ink-3">
              <tr>
                <th class="px-4 py-2.5">Tarih</th>
                <th class="px-4 py-2.5">Yetkili / Rol</th>
                <th class="px-4 py-2.5">İşlem</th>
                <th class="px-4 py-2.5">Hedef</th>
                <th class="px-4 py-2.5">Detay</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-200/20">
              ${state.auditLogs.map((l) => `
                <tr>
                  <td class="px-4 py-2 font-mono text-[11px] text-ink-3">${esc((l.Tarih || '').slice(0, 19).replace('T', ' '))}</td>
                  <td class="px-4 py-2 font-medium text-ink">${esc(l.KullaniciAd)} <span class="text-ink-3">(${esc(l.Rol)})</span></td>
                  <td class="px-4 py-2 font-semibold text-accent">${esc(l.Islem)}</td>
                  <td class="px-4 py-2 text-ink-2">${esc(l.Hedef)}</td>
                  <td class="px-4 py-2 font-mono text-[11px] text-ink-3 truncate max-w-xs">${esc(l.DetayJson || '')}</td>
                </tr>
              `).join('') || '<tr><td colspan="5" class="px-4 py-6 text-center text-ink-3">Henüz denetim kaydı yok.</td></tr>'}
            </tbody>
          </table>
        </div>
        </div>
      `;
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
            <input id="adm-rep-search" aria-label="İhbarlarda ara" type="search" value="${esc(state.reportQuery)}" placeholder="Mahalle, ilçe veya açıklama ara..."
              class="flex-1 min-w-[200px] rounded-lg border border-line bg-surface-2 px-3 py-1.5 text-xs text-ink" />
            <select id="adm-rep-status" aria-label="Duruma göre süz" class="rounded-lg border border-line bg-surface-2 px-2.5 py-1.5 text-xs text-ink">
              <option value="all" ${state.statusFilter === 'all' ? 'selected' : ''}>Tüm Durumlar</option>
              <option value="received" ${state.statusFilter === 'received' ? 'selected' : ''}>Alındı</option>
              <option value="reviewing" ${state.statusFilter === 'reviewing' ? 'selected' : ''}>Müdahalede</option>
              <option value="resolved" ${state.statusFilter === 'resolved' ? 'selected' : ''}>Çözüldü</option>
            </select>
            <select id="adm-rep-sev" aria-label="Öneme göre süz" class="rounded-lg border border-line bg-surface-2 px-2.5 py-1.5 text-xs text-ink">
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
              const sev = SEVERITY_META[r.severity] || SEVERITY_META.medium;
              const rStage = Stages.stageOf(r);
              const slaWarn = isSlaBreached(r);
              return `
                <div role="button" tabindex="0" data-open-report="${esc(r.id)}"
                  class="card p-4 rounded-xl border ${slaWarn ? 'border-bad-line' : 'border-line'} hover:border-accent-line transition-colors cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div class="space-y-1 min-w-0 flex-1">
                    <div class="flex flex-wrap items-center gap-2">
                      <span class="stg-badge stg-c${rStage}">${esc(Stages.get(rStage).short)}</span>
                      <strong class="text-sm text-ink">${esc(r.neighborhood)} · ${esc(r.district)}</strong>
                      <span class="text-[11px] font-semibold ${sev.cls}">${esc(sev.label)}</span>
                      ${slaWarn ? '<span class="px-2 py-0.5 rounded-full bg-bad-solid text-white text-[10px] font-bold">SLA Gecikmesi !</span>' : ''}
                      ${r.parentReportId ? `<span class="px-2 py-0.5 rounded-full bg-muted text-ink-3 text-[10px]">Mükerrer → #${esc(r.parentReportId)}</span>` : ''}
                    </div>
                    <p class="text-xs text-ink-2 truncate">${esc(r.description)}</p>
                    <p class="text-[11px] text-ink-3">
                      ${r.assignedTeam ? `${esc(r.assignedTeam)} · ` : ''}${esc(formatWhen(r.createdAt))}
                    </p>
                  </div>

                  <div class="flex items-center gap-3 shrink-0">
                    <div class="w-28 space-y-1">
                      <div class="flex justify-between text-[10px] font-bold text-ink-3">
                        <span>Aşama</span>
                        <span class="text-accent">${rStage}/4</span>
                      </div>
                      ${Stages.bar(rStage)}
                    </div>
                    <span class="px-3 py-1.5 rounded-lg border border-accent-line bg-accent-soft text-accent text-xs font-semibold">
                      Aşamayı yönet
                    </span>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        </div>
      `;
    }

    function stageFieldsHtml(rep) {
      const teams = state.draftTeam && !MASKI_TEAMS.includes(state.draftTeam) ? [state.draftTeam, ...MASKI_TEAMS] : MASKI_TEAMS;
      const pipeField = `
        <div>
          <label for="adm-stage-pipe" class="stg-label">Boru / hat</label>
          <select id="adm-stage-pipe" class="stg-field">
            <option value="">Henüz bilinmiyor</option>
            ${PIPES.map((p) => `<option value="${p}" ${state.draftPipe === p ? 'selected' : ''}>${p}</option>`).join('')}
          </select>
        </div>`;
      const teamField = `
        <div>
          <label for="adm-stage-team" class="stg-label">Sorumlu ekip</label>
          <select id="adm-stage-team" required class="stg-field">
            <option value="">Ekip seçin</option>
            ${teams.map((t) => `<option value="${esc(t)}" ${state.draftTeam === t ? 'selected' : ''}>${esc(t)}</option>`).join('')}
          </select>
          ${!rep.assignedTeam && DISTRICT_TEAMS[rep.district] === state.draftTeam && state.draftTeam ? `<p class="mt-1 text-xs text-ink-3">${esc(rep.district)} ilçesine göre önerildi.</p>` : ''}
        </div>`;

      if (state.draftStage === 1) {
        const others = state.reports.filter((x) => x.id !== rep.id && !x.parentReportId && x.district === rep.district).slice(0, 15);
        return others.length ? `
          <div>
            <label for="adm-merge-parent" class="stg-label">Bu arıza daha önce bildirildi mi?</label>
            <select id="adm-merge-parent" class="stg-field">
              <option value="">Hayır, yeni arıza</option>
              ${others.map((x) => `<option value="${esc(x.id)}">${esc(x.neighborhood)}${x.street ? `, ${esc(x.street)}` : ''} · ${esc(Stages.get(Stages.stageOf(x)).short)} · ${esc(formatWhen(x.createdAt))}</option>`).join('')}
            </select>
            <button type="button" id="adm-merge-btn" class="hidden tap mt-2 w-full px-4 rounded-lg border border-warn-line bg-warn-soft text-warn text-sm font-semibold cursor-pointer">Seçilen kayıtla birleştir</button>
          </div>` : `<p class="text-sm text-ink-3">${esc(rep.district)} ilçesinde birleştirilebilecek başka kayıt yok.</p>`;
      }
      if (state.draftStage < 4) return teamField + pipeField;
      return `
        ${teamField}
        <div>
          <span class="stg-label">Onarım sonrası fotoğraf</span>
          ${state.draftAfterPhoto ? `
            <div class="relative">
              <img src="${esc(state.draftAfterPhoto)}" alt="Onarım sonrası fotoğraf" class="w-full h-36 object-cover rounded-xl border border-line" />
              <button type="button" id="adm-clear-after-photo" class="tap absolute top-2 right-2 px-3 rounded-lg bg-surface border border-line text-xs font-semibold text-bad cursor-pointer">Kaldır</button>
            </div>` : `
            <label for="adm-after-photo" class="flex items-center justify-center gap-2 min-h-[5.5rem] rounded-xl border-2 border-dashed border-line-strong bg-surface text-sm font-semibold text-ink-2 hover:text-ink cursor-pointer">
              <input id="adm-after-photo" type="file" accept="image/*" class="sr-only" />
              <i data-lucide="image-plus" class="w-5 h-5 text-accent"></i>Fotoğraf seç
            </label>`}
        </div>`;
    }

    function renderStageModal(opened) {
      const rep = state.reports.find((r) => r.id === state.modalReportId);
      if (!rep) return '';

      const current = Stages.stageOf(rep);
      const info = Stages.get(state.draftStage);
      const next = current < 4 ? Stages.get(current + 1) : null;
      const same = state.draftStage === current;
      const sev = SEVERITY_META[rep.severity] || SEVERITY_META.medium;
      const photos = state.photosMap[rep.id];
      const doneCount = info.steps.filter(([id]) => state.draftChecks.includes(id)).length;
      const small = 'tap px-3 rounded-lg border border-line bg-surface-2 hover:bg-muted text-xs font-semibold text-ink cursor-pointer inline-flex items-center gap-1.5';

      return `
        <div id="adm-modal-backdrop" class="fixed inset-0 z-[2000] flex items-center justify-center bg-black/65 backdrop-blur-md p-3 sm:p-4">
          <form id="adm-stage-form" class="stg-modal ${opened ? 'animate-fade-in' : ''}">
            <header class="stg-head stg-c${current}">
              <div class="min-w-0 space-y-1.5">
                <div class="flex flex-wrap gap-1.5">
                  <span class="stg-badge">Aşama ${current}/4 · ${esc(Stages.get(current).title)}</span>
                  ${isSlaBreached(rep) ? '<span class="stg-badge stg-c1"><i data-lucide="alarm-clock" class="w-3.5 h-3.5"></i>Gecikti</span>' : ''}
                </div>
                <h3 class="text-xl font-extrabold text-ink leading-snug">${esc(rep.neighborhood)}${rep.street ? `, ${esc(rep.street)}` : ''}</h3>
                <p class="text-xs text-ink-2">${esc(rep.district)} · Önem: <strong class="${sev.cls}">${esc(sev.label)}</strong></p>
              </div>
              <button type="button" id="adm-modal-close" aria-label="Kapat" class="tap tap-icon rounded-full border border-line bg-surface text-ink-3 hover:text-ink cursor-pointer shrink-0"><i data-lucide="x" class="w-4 h-4"></i></button>
            </header>

            <div data-scroll class="stg-body">
              <aside class="stg-side">
                ${Stages.track(rep, { selected: state.draftStage, attr: 'pick-stage', rail: true })}
                ${Stages.facts(rep)}
              </aside>

              <div class="stg-main stg-c${state.draftStage}">
                <section>
                  <h4 class="stg-label">Bildirimde yazan</h4>
                  <p class="text-sm text-ink leading-relaxed">${esc(rep.description)}</p>
                  <div class="flex flex-wrap gap-2 mt-3">
                    <button type="button" data-map-lat="${rep.lat}" data-map-lng="${rep.lng}" class="${small}"><i data-lucide="map-pin" class="w-4 h-4 text-accent"></i>Haritada gör</button>
                    ${rep.hasPhoto ? `<button type="button" id="adm-modal-photos-btn" aria-expanded="${state.showModalPhotos}" class="${small}"><i data-lucide="image" class="w-4 h-4 text-accent"></i>Fotoğraflar</button>` : ''}
                  </div>
                  ${state.showModalPhotos ? `
                    <div class="grid grid-cols-3 gap-2 mt-3">
                      ${!photos ? '<span class="text-xs text-ink-3 col-span-full">Yükleniyor…</span>' : photos.map((p, i) => `<a href="${esc(p.dataUrl)}" target="_blank" class="block rounded-xl border border-line overflow-hidden"><img src="${esc(p.dataUrl)}" alt="Bildirim fotoğrafı ${i + 1}" class="w-full h-24 object-cover" /></a>`).join('') || '<span class="text-xs text-ink-3 col-span-full">Fotoğraf bulunamadı.</span>'}
                    </div>` : ''}
                </section>

                <section class="stg-stage space-y-5" aria-live="polite">
                  ${Stages.hero(rep, state.draftStage, { staff: true })}
                  <div class="grid grid-cols-1 sm:grid-cols-2 gap-5">
                    <fieldset class="min-w-0">
                      <legend class="stg-label">Yapılacaklar <span id="adm-check-count" class="stg-count">${doneCount}/${info.steps.length}</span></legend>
                      <div class="stg-checks">
                        ${info.steps.map(([id, label, detail]) => `
                          <label><input type="checkbox" data-stage-check="${id}" ${state.draftChecks.includes(id) ? 'checked' : ''} /><span><strong>${esc(label)}</strong><small>${esc(detail)}</small></span></label>`).join('')}
                      </div>
                    </fieldset>
                    <div class="space-y-5 min-w-0">
                      ${stageFieldsHtml(rep)}
                      <div>
                        <label for="adm-stage-note" class="stg-label">Vatandaşa not <span class="font-normal text-ink-3">(isteğe bağlı)</span></label>
                        <textarea id="adm-stage-note" rows="3" maxlength="500" class="stg-field">${esc(state.draftNote)}</textarea>
                        <div class="flex flex-wrap gap-1.5 mt-2" role="group" aria-label="Hazır notlar">
                          ${info.notes.map((qn) => `<button type="button" data-quick-note="${esc(qn)}" class="px-3 py-1.5 rounded-full border border-line bg-surface-2 hover:border-line-strong text-xs text-ink-2 cursor-pointer">${esc(qn)}</button>`).join('')}
                        </div>
                      </div>
                    </div>
                  </div>
                  <div class="stg-guide"><p><i data-lucide="eye" class="w-4 h-4"></i><span><strong>Vatandaş şunu görür:</strong> ${esc(info.citizen)}</span></p></div>
                </section>

                <section class="stg-facts-inline"><h4 class="stg-label">İhbar bilgileri</h4>${Stages.facts(rep)}</section>
                <section><h4 class="stg-label">İşlem geçmişi</h4>${Stages.history(rep)}</section>

                <div class="flex flex-wrap items-center gap-2 border-t border-line pt-4">
                  ${state.confirmDeleteReportId === rep.id ? `
                    <span class="text-sm text-ink">Bu ihbar kalıcı olarak silinsin mi?</span>
                    <button type="button" id="adm-confirm-del-rep" class="tap px-4 rounded-lg bg-bad-solid text-white text-xs font-bold cursor-pointer">Evet, sil</button>
                    <button type="button" id="adm-cancel-del-rep" class="${small}">Vazgeç</button>
                  ` : '<button type="button" id="adm-ask-del-rep" class="tap px-1 text-xs font-semibold text-bad hover:underline cursor-pointer">İhbarı sil</button>'}
                </div>
              </div>
            </div>

            <footer class="p-4 sm:px-6 border-t border-line space-y-3">
              ${state.modalErr ? `<p role="alert" class="rounded-lg border border-bad-line bg-bad-soft px-3 py-2 text-sm text-bad">${esc(state.modalErr)}</p>` : ''}
              <div class="flex flex-wrap items-center justify-end gap-2">
                ${same ? '' : `<span class="mr-auto text-xs text-ink-3">${state.draftStage < current ? 'İhbar önceki aşamaya döner.' : state.draftStage > current + 1 ? `${state.draftStage - current - 1} aşama atlanacak.` : ''}</span>`}
                <button type="submit" ${state.savingStage ? 'disabled' : ''} class="tap px-5 rounded-lg text-sm font-bold cursor-pointer disabled:opacity-50 ${same && next ? 'border border-line-strong bg-surface text-ink hover:bg-muted' : 'bg-accent-solid hover:bg-accent-solid-hover text-white'}">
                  ${state.savingStage ? 'Kaydediliyor…' : same ? 'Değişiklikleri kaydet' : state.draftStage < current ? `${state.draftStage}. aşamaya geri al` : esc(info.action)}
                </button>
                ${same && next ? `<button type="button" id="adm-next-stage" class="tap px-5 rounded-lg bg-accent-solid hover:bg-accent-solid-hover text-white text-sm font-bold cursor-pointer inline-flex items-center gap-2">Sonraki aşama: ${esc(next.short)}<i data-lucide="arrow-right" class="w-4 h-4"></i></button>` : ''}
              </div>
            </footer>
          </form>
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
          <input id="adm-bal-search" aria-label="İlçe ara" type="search" value="${esc(state.balanceSearch)}" placeholder="İlçe ara..."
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
                    <td class="px-4 py-2.5"><input type="number" id="bal-sup-${d.id}" aria-label="${esc(d.name)} verilen su (m³)" value="${d.suppliedM3}" class="w-28 rounded-lg border border-line bg-surface-2 px-2 py-1 text-xs" /></td>
                    <td class="px-4 py-2.5"><input type="number" id="bal-mea-${d.id}" aria-label="${esc(d.name)} ölçülen su (m³)" value="${d.measuredM3}" class="w-28 rounded-lg border border-line bg-surface-2 px-2 py-1 text-xs" /></td>
                    <td class="px-4 py-2.5 font-bold ${d.lossPercentage > 30 ? 'text-bad' : d.lossPercentage > 25 ? 'text-warn' : 'text-ok'}">%${d.lossPercentage.toFixed(1)}</td>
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
            <input id="adm-usr-search" aria-label="Kullanıcı ara" type="search" value="${esc(state.userSearch)}" placeholder="Kullanıcı adı, ad soyad veya e-posta ara..."
              class="flex-1 min-w-[200px] rounded-lg border border-line bg-surface-2 px-3 py-1.5 text-xs text-ink" />
            <select id="adm-usr-role" aria-label="Role göre süz" class="rounded-lg border border-line bg-surface-2 px-2.5 py-1.5 text-xs text-ink">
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
                      <select data-role-user="${u.id}" aria-label="${esc(u.fullName)} rolü" class="rounded-lg border border-line bg-surface-2 px-2 py-1 text-xs text-ink">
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
            backgroundColor: sorted.map((d) => (d.lossPercentage > 30 ? '#cc4430' : d.lossPercentage > 25 ? '#c26a19' : '#1b6e4c')),
            borderRadius: 6,
          }],
        },
        options: getChartOptions({ unit: '%', legendDisplay: false }),
      });
    }

    async function saveStageUpdate() {
      const rep = state.reports.find((r) => r.id === state.modalReportId);
      if (!rep || state.savingStage) return;
      const stage = state.draftStage;
      const note = state.draftNote.trim();
      state.savingStage = true;
      state.modalErr = '';
      drawModal();
      try {
        await apiFetch(`/leak-reports/${encodeURIComponent(rep.id)}`, {
          method: 'PATCH',
          body: JSON.stringify({
            stage,
            // 1. aşamada ekip alanı yoktur; öneri, seçilmiş gibi kaydedilmez
            assignedTeam: stage === 1 ? rep.assignedTeam || '' : state.draftTeam,
            stageNote: note || (stage === Stages.stageOf(rep) ? rep.stageNote || '' : ''),
            pipeDiameter: state.draftPipe,
            afterPhotoUrl: state.draftAfterPhoto,
            stageChecks: state.draftChecks,
          }),
        });
      } catch (e) {
        state.savingStage = false;
        state.modalErr = `Kaydedilemedi: ${e.message}`;
        drawModal();
        return;
      }
      state.savingStage = false;
      flashMsg = `${rep.neighborhood} ihbarı kaydedildi: ${stage}. aşama, ${Stages.get(stage).title.toLocaleLowerCase('tr')}.`;
      closeModal();
      ctx.onDataChanged();
    }

    function bindModalEvents() {
      document.getElementById('adm-modal-close')?.addEventListener('click', closeModal);
      document.getElementById('adm-modal-backdrop')?.addEventListener('click', (e) => { if (e.target.id === 'adm-modal-backdrop') closeModal(); });

      stageRoot.querySelectorAll('[data-pick-stage]').forEach((btn) => {
        btn.addEventListener('click', () => { state.draftStage = parseInt(btn.getAttribute('data-pick-stage'), 10); drawModal(); stageRoot.querySelector(`[data-pick-stage="${state.draftStage}"]`).focus({ preventScroll: true }); });
      });
      stageRoot.querySelectorAll('[data-stage-check]').forEach((box) => {
        box.addEventListener('change', () => {
          const id = box.getAttribute('data-stage-check');
          state.draftChecks = box.checked ? [...state.draftChecks, id] : state.draftChecks.filter((c) => c !== id);
          const steps = Stages.get(state.draftStage).steps;
          document.getElementById('adm-check-count').textContent = `${steps.filter(([s]) => state.draftChecks.includes(s)).length}/${steps.length}`;
        });
      });
      document.getElementById('adm-stage-team')?.addEventListener('change', (e) => { state.draftTeam = e.target.value; });
      document.getElementById('adm-stage-pipe')?.addEventListener('change', (e) => { state.draftPipe = e.target.value; });
      document.getElementById('adm-stage-note')?.addEventListener('input', (e) => { state.draftNote = e.target.value; });
      document.getElementById('adm-after-photo')?.addEventListener('change', async (e) => {
        const f = e.target.files?.[0];
        if (!f) return;
        const url = await compressPhotoFile(f).catch(() => '');
        if (url) state.draftAfterPhoto = url;
        state.modalErr = url ? '' : 'Fotoğraf okunamadı. JPG, PNG veya WebP deneyin.';
        drawModal();
      });
      document.getElementById('adm-clear-after-photo')?.addEventListener('click', () => { state.draftAfterPhoto = ''; drawModal(); });
      document.getElementById('adm-merge-parent')?.addEventListener('change', (e) => {
        document.getElementById('adm-merge-btn').classList.toggle('hidden', !e.target.value);
      });
      document.getElementById('adm-merge-btn')?.addEventListener('click', async () => {
        const parentId = document.getElementById('adm-merge-parent')?.value || '';
        if (!parentId || !state.modalReportId) return;
        try {
          await apiFetch(`/leak-reports/${encodeURIComponent(state.modalReportId)}/merge`, { method: 'POST', body: JSON.stringify({ parentReportId: parentId }) });
          flashMsg = 'İhbar, seçilen kayıtla birleştirildi.';
          closeModal();
          ctx.onDataChanged();
        } catch (e) { state.modalErr = e.message; drawModal(); }
      });
      stageRoot.querySelectorAll('[data-quick-note]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const val = btn.getAttribute('data-quick-note') || '';
          state.draftNote = val;
          const inp = document.getElementById('adm-stage-note');
          if (inp) inp.value = val;
        });
      });
      document.getElementById('adm-next-stage')?.addEventListener('click', () => {
        state.draftStage += 1;
        drawModal();
        stageRoot.querySelector('.stg-stage').scrollIntoView({ block: 'nearest' });
      });
      document.getElementById('adm-stage-form')?.addEventListener('submit', (e) => { e.preventDefault(); saveStageUpdate(); });

      document.getElementById('adm-modal-photos-btn')?.addEventListener('click', async () => {
        state.showModalPhotos = !state.showModalPhotos;
        drawModal();
        const id = state.modalReportId;
        if (state.showModalPhotos && !state.photosMap[id]) {
          const res = await apiFetch(`/leak-reports/${encodeURIComponent(id)}/photos`).catch(() => ({ photos: [] }));
          state.photosMap[id] = res.photos || [];
          drawModal();
        }
      });

      stageRoot.querySelectorAll('[data-map-lat]').forEach((btn) => {
        btn.addEventListener('click', () => {
          state.modalReportId = null;
          stageRoot.innerHTML = '';
          ctx.onFocusMap([Number(btn.getAttribute('data-map-lat')), Number(btn.getAttribute('data-map-lng'))]);
        });
      });

      document.getElementById('adm-ask-del-rep')?.addEventListener('click', () => { state.confirmDeleteReportId = state.modalReportId; drawModal(); });
      document.getElementById('adm-cancel-del-rep')?.addEventListener('click', () => { state.confirmDeleteReportId = null; drawModal(); });
      document.getElementById('adm-confirm-del-rep')?.addEventListener('click', async () => {
        const id = state.modalReportId;
        state.confirmDeleteReportId = null;
        try {
          await apiFetch(`/leak-reports/${encodeURIComponent(id)}`, { method: 'DELETE' });
          flashMsg = 'İhbar silindi.';
          closeModal();
          ctx.onDataChanged();
        } catch (e) { state.modalErr = e.message; drawModal(); }
      });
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
        const open = () => openReportModal(row.getAttribute('data-open-report'));
        row.addEventListener('click', open);
        row.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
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
            state.msg = `${name} su dengesi güncellendi (Harita ve Üst Özet yenilendi).`;
            await loadAll();
            ctx.onDataChanged?.();
          } catch (e) { state.err = e.message; draw(); }
        });
      });

      // Kesinti CRUD
      document.getElementById('adm-outage-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        try {
          await apiFetch('/outages', {
            method: 'POST',
            body: JSON.stringify({
              ilce: document.getElementById('out-ilce').value,
              mahalle: document.getElementById('out-mahalle').value.trim(),
              durum: document.getElementById('out-durum').value,
              baslik: document.getElementById('out-baslik').value.trim(),
              neden: document.getElementById('out-neden').value.trim(),
              baslangic: document.getElementById('out-baslangic').value.trim(),
              tahminiBitis: document.getElementById('out-bitis').value.trim(),
              tankerDestegi: document.getElementById('out-tanker').checked,
            }),
          });
          state.msg = 'Su kesintisi duyurusu yayınlandı.';
          await loadAll();
          ctx.onDataChanged?.();
        } catch (err) { state.err = err.message; draw(); }
      });
      container.querySelectorAll('[data-outage-status]').forEach((sel) => {
        sel.addEventListener('change', async () => {
          try {
            await apiFetch(`/outages/${sel.getAttribute('data-outage-status')}`, { method: 'PATCH', body: JSON.stringify({ durum: sel.value }) });
            state.msg = 'Kesinti durumu güncellendi.';
            await loadAll();
            ctx.onDataChanged?.();
          } catch (err) { state.err = err.message; draw(); }
        });
      });
      container.querySelectorAll('[data-del-outage]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          try {
            await apiFetch(`/outages/${btn.getAttribute('data-del-outage')}`, { method: 'DELETE' });
            state.msg = 'Kesinti kaydı silindi.';
            await loadAll();
            ctx.onDataChanged?.();
          } catch (err) { state.err = err.message; draw(); }
        });
      });

      // Sondaj Kuyusu & Su Kalitesi
      container.querySelectorAll('[data-save-well]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const wid = btn.getAttribute('data-save-well');
          const verimYuzde = Number(document.getElementById(`well-eff-${wid}`)?.value || 60);
          const durum = document.getElementById(`well-st-${wid}`)?.value || 'aktif';
          try {
            await apiFetch(`/wells/${wid}`, { method: 'PATCH', body: JSON.stringify({ verimYuzde, durum }) });
            state.msg = `Kuyu #${wid} güncellendi.`;
            await loadAll();
          } catch (err) { state.err = err.message; draw(); }
        });
      });
      document.getElementById('adm-quality-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        try {
          const res = await apiFetch('/water-quality', {
            method: 'POST',
            body: JSON.stringify({
              ilce: document.getElementById('qual-ilce').value,
              nokta: document.getElementById('qual-nokta').value.trim(),
              serbestKlorMgL: Number(document.getElementById('qual-klor').value),
              ph: Number(document.getElementById('qual-ph').value),
              bulaniklikNtu: Number(document.getElementById('qual-bul').value),
            }),
          });
          state.msg = `Su kalitesi numunesi eklendi (${res.uygun ? 'Yönetmeliğe Uygun ✓' : 'Sınır Dışı Uyarı !'}).`;
          await loadAll();
          ctx.onDataChanged?.();
        } catch (err) { state.err = err.message; draw(); }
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
