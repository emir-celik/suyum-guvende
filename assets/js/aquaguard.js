(() => {
  const { apiFetch, esc, formatNum, refreshIcons, getChartOptions } = window.SuyumApi;

  let hourlyChart = null;
  let elderChart = null;

  // Gerçekçi 4 Hane Senaryosu (AMI Akıllı Sayaç Profilleri)
  const HOUSEHOLD_SCENARIOS = {
    toilet_leak: {
      id: 'toilet_leak',
      label: 'Rezervuar Sızıntısı',
      badge: 'Kaçak Şüphesi',
      badgeClass: 'bg-bad-soft text-bad border-bad-line',
      flowLpm: 0.68,
      pressureBar: 3.1,
      mnfLph: 41,
      todayLitres: 518,
      normalDailyAverageLitres: 290,
      monthlyTotalLitres: 13840,
      lastMonthTotalLitres: 11200,
      anomalyDetected: true,
      leakTitle: 'Gece Minimum Akış (MNF) Eşiği Aşıldı — Sürekli İç Sızıntı',
      leakMessage: '01:00–05:00 saatleri arasında kesintisiz ortalama 41 L/saat akış kaydedildi. Bu profil genellikle bozuk rezervuar şamandırası veya damlatan iç tesisattan kaynaklanır.',
      leakLossLitresPerDay: 228,
      hourlyUsage: [
        { hour: '00:00', usage: 44, normal: 10 },
        { hour: '02:00', usage: 42, normal: 2 },
        { hour: '04:00', usage: 40, normal: 1 },
        { hour: '06:00', usage: 48, normal: 18 },
        { hour: '08:00', usage: 68, normal: 46 },
        { hour: '10:00', usage: 54, normal: 34 },
        { hour: '12:00', usage: 46, normal: 28 },
        { hour: '14:00', usage: 42, normal: 22 },
        { hour: '16:00', usage: 40, normal: 24 },
        { hour: '18:00', usage: 52, normal: 44 },
        { hour: '20:00', usage: 58, normal: 42 },
        { hour: '22:00', usage: 46, normal: 19 },
      ],
      breakdown: [
        { name: 'Gece Sızıntısı (Anomali)', pct: 44, litres: 228, color: 'bg-bad-solid' },
        { name: 'Duş & Banyo', pct: 23, litres: 118, color: 'bg-accent-solid' },
        { name: 'Tuvalet Rezervuarı', pct: 15, litres: 78, color: 'bg-info-solid' },
        { name: 'Çamaşır & Bulaşık', pct: 11, litres: 58, color: 'bg-ok-solid' },
        { name: 'Mutfak & İçme', pct: 7, litres: 36, color: 'bg-warn-solid' },
      ],
    },
    normal: {
      id: 'normal',
      label: 'Normal Hane Akışı',
      badge: 'Sağlıklı Akış',
      badgeClass: 'bg-ok-soft text-ok border-ok-line',
      flowLpm: 0.0,
      pressureBar: 3.4,
      mnfLph: 1.2,
      todayLitres: 286,
      normalDailyAverageLitres: 290,
      monthlyTotalLitres: 8920,
      lastMonthTotalLitres: 9340,
      anomalyDetected: false,
      leakTitle: '',
      leakMessage: '',
      leakLossLitresPerDay: 0,
      hourlyUsage: [
        { hour: '00:00', usage: 8, normal: 10 },
        { hour: '02:00', usage: 1, normal: 2 },
        { hour: '04:00', usage: 1, normal: 1 },
        { hour: '06:00', usage: 16, normal: 18 },
        { hour: '08:00', usage: 48, normal: 46 },
        { hour: '10:00', usage: 30, normal: 34 },
        { hour: '12:00', usage: 26, normal: 28 },
        { hour: '14:00', usage: 20, normal: 22 },
        { hour: '16:00', usage: 24, normal: 24 },
        { hour: '18:00', usage: 46, normal: 44 },
        { hour: '20:00', usage: 45, normal: 42 },
        { hour: '22:00', usage: 21, normal: 19 },
      ],
      breakdown: [
        { name: 'Duş & Banyo', pct: 38, litres: 109, color: 'bg-accent-solid' },
        { name: 'Tuvalet Rezervuarı', pct: 25, litres: 72, color: 'bg-info-solid' },
        { name: 'Çamaşır & Bulaşık', pct: 22, litres: 63, color: 'bg-ok-solid' },
        { name: 'Mutfak & İçme', pct: 15, litres: 42, color: 'bg-warn-solid' },
      ],
    },
    pipe_burst: {
      id: 'pipe_burst',
      label: 'Ani Hat Patlağı',
      badge: 'Acil Durum',
      badgeClass: 'bg-bad-soft text-bad border-bad-line',
      flowLpm: 2.45,
      pressureBar: 1.9,
      mnfLph: 147,
      todayLitres: 890,
      normalDailyAverageLitres: 290,
      monthlyTotalLitres: 17650,
      lastMonthTotalLitres: 11200,
      anomalyDetected: true,
      leakTitle: 'Ani Basınç Düşüşü ve Yüksek Debili Patlak Tespit Edildi!',
      leakMessage: 'Şebeke basıncı 3.4 bar’dan 1.9 bar’a düştü; sürekli 2.45 L/dk (147 L/saat) akış sürüyor. Su baskını riskine karşı akıllı vanayı kapatmanız önerilir.',
      leakLossLitresPerDay: 600,
      hourlyUsage: [
        { hour: '00:00', usage: 9, normal: 10 },
        { hour: '02:00', usage: 2, normal: 2 },
        { hour: '04:00', usage: 1, normal: 1 },
        { hour: '06:00', usage: 19, normal: 18 },
        { hour: '08:00', usage: 48, normal: 46 },
        { hour: '10:00', usage: 34, normal: 34 },
        { hour: '12:00', usage: 142, normal: 28 },
        { hour: '14:00', usage: 148, normal: 22 },
        { hour: '16:00', usage: 150, normal: 24 },
        { hour: '18:00', usage: 146, normal: 44 },
        { hour: '20:00', usage: 118, normal: 42 },
        { hour: '22:00', usage: 73, normal: 19 },
      ],
      breakdown: [
        { name: 'Hat Patlağı / Kaçak', pct: 67, litres: 600, color: 'bg-bad-solid' },
        { name: 'Duş & Banyo', pct: 14, litres: 122, color: 'bg-accent-solid' },
        { name: 'Tuvalet Rezervuarı', pct: 9, litres: 78, color: 'bg-info-solid' },
        { name: 'Çamaşır & Bulaşık', pct: 6, litres: 54, color: 'bg-ok-solid' },
        { name: 'Mutfak & İçme', pct: 4, litres: 36, color: 'bg-warn-solid' },
      ],
    },
    vacation: {
      id: 'vacation',
      label: 'Tatil / Ev Boş',
      badge: 'Güvenli Mod',
      badgeClass: 'bg-info-soft text-info border-info-line',
      flowLpm: 0.0,
      pressureBar: 3.5,
      mnfLph: 0.0,
      todayLitres: 0,
      normalDailyAverageLitres: 290,
      monthlyTotalLitres: 4120,
      lastMonthTotalLitres: 9340,
      anomalyDetected: false,
      leakTitle: '',
      leakMessage: '',
      leakLossLitresPerDay: 0,
      hourlyUsage: [
        { hour: '00:00', usage: 0, normal: 10 },
        { hour: '02:00', usage: 0, normal: 2 },
        { hour: '04:00', usage: 0, normal: 1 },
        { hour: '06:00', usage: 0, normal: 18 },
        { hour: '08:00', usage: 0, normal: 46 },
        { hour: '10:00', usage: 0, normal: 34 },
        { hour: '12:00', usage: 0, normal: 28 },
        { hour: '14:00', usage: 0, normal: 22 },
        { hour: '16:00', usage: 0, normal: 24 },
        { hour: '18:00', usage: 0, normal: 44 },
        { hour: '20:00', usage: 0, normal: 42 },
        { hour: '22:00', usage: 0, normal: 19 },
      ],
      breakdown: [
        { name: 'Tesisat Bekleme (Sıfır Akış)', pct: 100, litres: 0, color: 'bg-ok-solid' },
      ],
    },
  };

  // Manisa MASKİ resmi 3 kademeli mesken tarife sınırları (0–12 m³, 13–22 m³, 23+ m³)
  function calculateMaskiBill(monthlyLitres) {
    const m3 = monthlyLitres / 1000;
    const tier1M3 = Math.min(12, m3);
    const tier2M3 = Math.max(0, Math.min(22, m3) - 12);
    const tier3M3 = Math.max(0, m3 - 22);
    const waterCost = tier1M3 * 28.5 + tier2M3 * 42.8 + tier3M3 * 64.0;
    const wasteWaterCost = waterCost * 0.30; // %30 atıksu bedeli
    const ctvAndVat = (waterCost + wasteWaterCost) * 0.10 + m3 * 1.8;
    const total = waterCost + wasteWaterCost + ctvAndVat;
    return {
      m3,
      tierLabel: m3 > 22 ? '3. Kademe (23+ m³)' : m3 > 12 ? '2. Kademe (13–22 m³)' : '1. Kademe (0–12 m³)',
      waterCost: Math.round(waterCost),
      wasteWaterCost: Math.round(wasteWaterCost),
      totalTL: Math.round(total * 100) / 100,
    };
  }

  // Yaşlı Bakım Senaryoları
  const MORNING_RANGES = [
    [5, 15], [10, 25], [15, 30], [10, 20], [5, 15], [10, 25], [15, 35],
  ];

  function morning(usages) {
    return usages.map((usage, i) => ({
      hour: `${String(6 + i).padStart(2, '0')}:00`,
      usage,
      expectedRange: MORNING_RANGES[i],
    }));
  }

  function getElderScenario(status) {
    const base = {
      elderName: 'Emine Demir',
      age: 82,
      relation: 'Yalnız Yaşıyor · 1. Derece Yakın: Ayşe Demir',
      address: 'Uncubozköy Mah., Yunusemre / Manisa',
      subscriberNo: '45-YUN-002109',
    };
    if (status === 'healthy') {
      return {
        ...base,
        status: 'healthy',
        lastActivityTime: '12 dakika önce (Mutfak musluğu)',
        inactivityHours: 0,
        todayLitres: 110,
        hourlyUsage: morning([8, 18, 24, 14, 12, 16, 18]),
        roomBreakdown: [
          { room: 'Mutfak', litres: 38, lastTime: '12 dk önce', note: 'Kahvaltı ve içme suyu' },
          { room: 'Banyo', litres: 42, lastTime: '08:20', note: 'Sabah duş ve el yıkama' },
          { room: 'Tuvalet', litres: 24, lastTime: '10:45', note: 'Normal rezervuar kullanımı' },
          { room: 'Balkon / Bahçe', litres: 6, lastTime: '09:15', note: 'Çiçek sulama' },
        ],
        timeline: [
          { time: '07:10', room: 'Tuvalet', detail: 'Sabah ilk su hareketi algılandı', litres: 8, status: 'normal' },
          { time: '08:20', room: 'Banyo', detail: 'Sabah hijyen rutini normal aralıkta', litres: 42, status: 'normal' },
          { time: '09:15', room: 'Mutfak & Balkon', detail: 'Kahvaltı ve çiçek sulama', litres: 28, status: 'normal' },
          { time: '11:48', room: 'Mutfak', detail: 'Öğle öncesi el yıkama', litres: 16, status: 'normal' },
        ],
      };
    }
    if (status === 'continuous_leak') {
      return {
        ...base,
        status: 'continuous_leak',
        lastActivityTime: 'Gece 03:10’dan beri kesintisiz akış',
        inactivityHours: 0,
        todayLitres: 410,
        hourlyUsage: [
          { hour: '03:00', usage: 38, expectedRange: [0, 2] },
          { hour: '04:00', usage: 42, expectedRange: [0, 2] },
          { hour: '05:00', usage: 40, expectedRange: [0, 2] },
          { hour: '06:00', usage: 45, expectedRange: [5, 15] },
          { hour: '07:00', usage: 44, expectedRange: [10, 25] },
          { hour: '08:00', usage: 48, expectedRange: [15, 30] },
          { hour: '09:00', usage: 42, expectedRange: [10, 20] },
        ],
        roomBreakdown: [
          { room: 'Banyo', litres: 320, lastTime: 'Şu an aktif', note: 'Açık kalmış musluk şüphesi', alert: true },
          { room: 'Mutfak', litres: 65, lastTime: '08:10', note: 'Sabah kullanımı' },
          { room: 'Tuvalet', litres: 25, lastTime: '07:30', note: 'Normal akış' },
          { room: 'Balkon / Bahçe', litres: 0, lastTime: 'Yok', note: 'Kullanım yok' },
        ],
        timeline: [
          { time: '03:10', room: 'Banyo', detail: 'Gece kesintisiz akış başladı (~40 L/saat)', litres: 120, status: 'critical' },
          { time: '06:30', room: 'Banyo', detail: 'Akış hâlâ devam ediyor — musluk açık kalmış olabilir', litres: 135, status: 'warning' },
          { time: '08:10', room: 'Mutfak', detail: 'Kısa mutfak kullanımı algılandı', litres: 22, status: 'normal' },
        ],
      };
    }
    return {
      ...base,
      status: 'inactivity_alarm',
      lastActivityTime: 'Dün 20:15 (16 saat önce)',
      inactivityHours: 16,
      todayLitres: 4,
      hourlyUsage: morning([0, 0, 0, 0, 0, 0, 0]),
      roomBreakdown: [
        { room: 'Mutfak', litres: 2, lastTime: 'Dün 20:15', note: 'Son kullanım (akşam)' },
        { room: 'Banyo', litres: 2, lastTime: 'Dün 19:40', note: 'Akşam el yıkama' },
        { room: 'Tuvalet', litres: 0, lastTime: 'Yok', note: 'Bugün hareket yok', alert: true },
        { room: 'Balkon / Bahçe', litres: 0, lastTime: 'Yok', note: 'Kullanım yok' },
      ],
      timeline: [
        { time: 'Dün 20:15', room: 'Mutfak', detail: 'Kısa süreli su kullanımı', litres: 4, status: 'normal' },
        { time: '07:30', room: 'Mutfak / Banyo', detail: 'Beklenen sabah rutini gerçekleşmedi', litres: 0, status: 'critical' },
        { time: '12:00', room: 'Tüm Hane', detail: '16 saattir sıfır akış — kontrol önerilir', litres: 0, status: 'critical' },
      ],
    };
  }

  function sliderTrackCss(value, min, max) {
    const pct = Math.max(0, Math.min(100, ((value - min) / (max - min)) * 100));
    return `background: linear-gradient(to right, var(--accent-solid) 0%, var(--accent-solid) ${pct}%, var(--muted) ${pct}%, var(--muted) 100%);`;
  }

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function todayLocal() {
    const d = new Date();
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  }

  function renderAquaGuard(container, ctx) {
    const baseHousehold = ctx.household || {};
    const haneNo = baseHousehold.subscriberNo || 'ÖRNEK-0001';

    const state = {
      activeSubTab: 'home', // home | elder
      scenarioId: 'toilet_leak',
      valveClosed: false,

      // Interactive Lab
      householdMembers: 4,
      showerMinutes: 8,
      lowFlowShower: false,
      ecoAppliances: false,
      fixDripLeak: false,
      dailyLimitLitres: 350,

      // SQLite Night Reading Panel
      readingHour: 3,
      readingLitres: '',
      readingSubmitting: false,
      readingSuccess: null,
      readingError: null,
      nightLeakStatus: null,
      recentReadings: [],

      // ElderCareView
      elderData: getElderScenario('inactivity_alarm'),
      elderValveClosed: false,
      elderActionLog: [],
    };

    function fetchNightData() {
      Promise.all([
        apiFetch(`/households/${encodeURIComponent(haneNo)}/night-leak`).catch(() => null),
        apiFetch(`/households/${encodeURIComponent(haneNo)}/readings`).catch(() => null),
      ]).then(([nl, rd]) => {
        if (nl && nl.data) state.nightLeakStatus = nl.data;
        if (rd && Array.isArray(rd.data)) state.recentReadings = rd.data;
        renderNightEvalOnly();
        renderRecentReadingsOnly();
      });
    }

    fetchNightData();

    function renderNightEvalOnly() {
      const el = document.getElementById('ag-night-eval');
      if (!el) return;
      const st = state.nightLeakStatus;
      if (!st) { el.innerHTML = ''; return; }
      let badgeCls = 'border-line bg-surface text-ink-2';
      let msg = '';
      if (st.reason === 'continuous_flow') {
        badgeCls = 'border-bad-line bg-bad-soft text-bad';
        msg = `02:00–05:00 arasında ${st.nightReadings} ölçümün hepsinde kesintisiz akış tespit edildi (ortalama ${st.avgLitresPerHour} L/saat) — kaçak şüphesi!`;
      } else if (st.reason === 'normal') {
        badgeCls = 'border-ok-line bg-ok-soft text-ok';
        msg = `Gece ölçümlerinde kesintisiz akış yok (ortalama ${st.avgLitresPerHour} L/saat).`;
      } else {
        msg = 'Gece değerlendirmesi için 02:00–05:00 arasında en az iki ölçüm gerekir.';
      }
      el.innerHTML = `
        <div class="rounded-lg border px-3 py-2 text-xs ${badgeCls}">
          <strong>Gece Akış Analizi: </strong>${esc(msg)}
        </div>
      `;
    }

    function renderRecentReadingsOnly() {
      const el = document.getElementById('ag-recent-readings');
      if (!el) return;
      if (!state.recentReadings.length) {
        el.innerHTML = '<p class="text-[11px] text-ink-3">Kayıtlı gece ölçümü bulunmuyor.</p>';
        return;
      }
      el.innerHTML = `
        <div class="space-y-1.5">
          <div class="text-[11px] font-semibold text-ink-3">Son Veritabanı Ölçümleri (${state.recentReadings.length})</div>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-36 overflow-y-auto pr-1">
            ${state.recentReadings.slice(-6).reverse().map((r) => `
              <div class="flex items-center justify-between rounded-lg border border-line bg-surface px-2.5 py-1.5 text-[11px]">
                <span class="text-ink-3 font-mono">${esc(String(r.time || '').slice(0, 16).replace('T', ' '))}</span>
                <strong class="${Number(r.litres) > 5 ? 'text-warn' : 'text-ok'}">${r.litres} L</strong>
              </div>
            `).join('')}
          </div>
        </div>
      `;
    }

    function computeLab(scen) {
      const baseLitres = state.valveClosed ? 0 : scen.todayLitres;
      const memberFactor = state.householdMembers / 4;
      const showerDelta = (state.showerMinutes - 8) * (state.lowFlowShower ? 5.5 : 8.5) * memberFactor;
      const lowFlowSavings = state.lowFlowShower ? Math.round(36 * memberFactor) : 0;
      const ecoSavings = state.ecoAppliances ? Math.round(28 * memberFactor) : 0;
      const leakFixSavings = state.fixDripLeak && scen.leakLossLitresPerDay > 0 ? scen.leakLossLitresPerDay : 0;

      const projectedLitres = state.valveClosed
        ? 0
        : Math.max(40, Math.round(baseLitres * (0.35 + 0.65 * memberFactor) + showerDelta - lowFlowSavings - ecoSavings - leakFixSavings));

      const savedVsCurrent = Math.max(0, baseLitres - projectedLitres);
      const currentBill = calculateMaskiBill(baseLitres * 30).totalTL;
      const projectedBill = calculateMaskiBill(projectedLitres * 30).totalTL;
      const monthlySavingsTL = Math.max(0, currentBill - projectedBill);
      const yearlySavedM3 = (savedVsCurrent * 365) / 1000;
      const perPersonLitres = Math.round(projectedLitres / Math.max(1, state.householdMembers));
      const limitPct = Math.min(100, Math.round((projectedLitres / state.dailyLimitLitres) * 100));
      const overLimit = projectedLitres > state.dailyLimitLitres;

      let grade = 'B';
      let gradeColor = 'text-accent bg-accent-soft border-accent-line';
      if (perPersonLitres <= 65) { grade = 'A+'; gradeColor = 'text-ok bg-ok-soft border-ok-line'; }
      else if (perPersonLitres <= 90) { grade = 'A'; gradeColor = 'text-ok bg-ok-soft border-ok-line'; }
      else if (perPersonLitres <= 125) { grade = 'B'; gradeColor = 'text-accent bg-accent-soft border-accent-line'; }
      else if (perPersonLitres <= 165) { grade = 'C'; gradeColor = 'text-warn bg-warn-soft border-warn-line'; }
      else { grade = 'D'; gradeColor = 'text-bad bg-bad-soft border-bad-line'; }

      return { projectedLitres, monthlySavingsTL, yearlySavedM3, perPersonLitres, limitPct, overLimit, grade, gradeColor };
    }

    function updateLabLive() {
      const scen = HOUSEHOLD_SCENARIOS[state.scenarioId] || HOUSEHOLD_SCENARIOS.toilet_leak;
      const lab = computeLab(scen);

      const lblM = document.getElementById('ag-lab-lbl-members');
      const slM = document.getElementById('ag-lab-sl-members');
      if (lblM) lblM.textContent = `${state.householdMembers} kişi`;
      if (slM) slM.style.cssText = sliderTrackCss(state.householdMembers, 1, 6);

      const lblS = document.getElementById('ag-lab-lbl-shower');
      const slS = document.getElementById('ag-lab-sl-shower');
      if (lblS) lblS.textContent = `${state.showerMinutes} dakika`;
      if (slS) slS.style.cssText = sliderTrackCss(state.showerMinutes, 4, 16);

      const lblL = document.getElementById('ag-lab-lbl-limit');
      const slL = document.getElementById('ag-lab-sl-limit');
      if (lblL) lblL.textContent = `${state.dailyLimitLitres} L/gün`;
      if (slL) slL.style.cssText = sliderTrackCss(state.dailyLimitLitres, 150, 650);

      const gradeEl = document.getElementById('ag-lab-grade');
      if (gradeEl) {
        gradeEl.textContent = `Verimlilik: ${lab.grade}`;
        gradeEl.className = `px-2.5 py-1 rounded-lg border text-xs font-bold ${lab.gradeColor}`;
      }

      const projEl = document.getElementById('ag-lab-proj');
      const perEl = document.getElementById('ag-lab-per');
      const savEl = document.getElementById('ag-lab-sav');
      const yrEl = document.getElementById('ag-lab-yr');
      const limStatus = document.getElementById('ag-lab-lim-status');
      const limBar = document.getElementById('ag-lab-lim-bar');

      if (projEl) projEl.textContent = `${formatNum(lab.projectedLitres)} L/gün`;
      if (perEl) perEl.textContent = `${lab.perPersonLitres} L/kişi`;
      if (savEl) savEl.textContent = `₺${Math.round(lab.monthlySavingsTL)}/ay`;
      if (yrEl) yrEl.textContent = `${lab.yearlySavedM3.toFixed(1)} m³/yıl`;
      if (limStatus) {
        limStatus.textContent = lab.overLimit ? `Hedef aşıldı (%${lab.limitPct})` : `Hedef içinde (%${lab.limitPct})`;
        limStatus.className = `font-bold ${lab.overLimit ? 'text-bad' : 'text-ok'}`;
      }
      if (limBar) {
        limBar.style.width = `${lab.limitPct}%`;
        limBar.className = `h-full rounded-full transition-all duration-300 ${lab.overLimit ? 'bg-bad-solid' : 'bg-ok-solid'}`;
      }
    }

    function draw() {
      if (hourlyChart) { hourlyChart.destroy(); hourlyChart = null; }
      if (elderChart) { elderChart.destroy(); elderChart = null; }

      container.innerHTML = `
        <div class="space-y-6 animate-fade-in">
          <!-- Üst Başlık -->
          <div class="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-surface p-5">
            <div class="flex items-start gap-3.5">
              <div class="flex h-11 w-11 items-center justify-center rounded-xl border border-accent-line bg-accent-soft text-accent shrink-0">
                <i data-lucide="shield-check" class="w-5 h-5"></i>
              </div>
              <div>
                <div class="flex flex-wrap items-center gap-2">
                  <h2 class="text-lg font-semibold text-ink tracking-tight">AquaGuard — Akıllı Sayaç &amp; İç Tesisat Koruması</h2>
                  <span class="inline-flex items-center gap-1 rounded-full border border-ok-line bg-ok-soft px-2.5 py-0.5 text-[11px] font-semibold text-ok">
                    <span class="h-1.5 w-1.5 rounded-full bg-ok-solid animate-pulse"></span>
                    AMI LoRaWAN Çevrimiçi
                  </span>
                </div>
                <p class="text-xs text-ink-3 mt-1">
                  Ultrasonik sayaç telemetrisi, Gece Minimum Akış (MNF) kaçak analizi, MASKİ kademeli fatura projeksiyonu ve yalnız yaşayan birey takibi.
                </p>
              </div>
            </div>

            <div role="tablist" aria-label="AquaGuard görünümleri" class="flex items-center gap-1 p-1 rounded-xl border border-line bg-surface-2">
              <button type="button" role="tab" aria-selected="${state.activeSubTab === 'home'}" data-ag-tab="home"
                class="flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                  state.activeSubTab === 'home' ? 'bg-accent-solid text-white shadow-sm' : 'text-ink-3 hover:text-ink hover:bg-muted'
                }">
                <i data-lucide="gauge" class="w-4 h-4"></i>
                <span>Hane Sayacı &amp; Kaçak</span>
              </button>
              <button type="button" role="tab" aria-selected="${state.activeSubTab === 'elder'}" data-ag-tab="elder"
                class="flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                  state.activeSubTab === 'elder' ? 'bg-accent-solid text-white shadow-sm' : 'text-ink-3 hover:text-ink hover:bg-muted'
                }">
                <i data-lucide="heart-pulse" class="w-4 h-4"></i>
                <span>Yaşlı Bakım &amp; Rutin</span>
              </button>
            </div>
          </div>

          ${state.activeSubTab === 'home' ? renderHomeView() : renderElderCareView()}
        </div>
      `;

      refreshIcons(container);
      bindEvents();

      if (state.activeSubTab === 'home') {
        renderNightEvalOnly();
        renderRecentReadingsOnly();
        initHomeChart();
      } else {
        initElderChart();
      }
    }

    function renderHomeView() {
      const scen = HOUSEHOLD_SCENARIOS[state.scenarioId] || HOUSEHOLD_SCENARIOS.toilet_leak;
      const displayedToday = state.valveClosed ? 0 : scen.todayLitres;
      const flowLpm = state.valveClosed ? 0.0 : scen.flowLpm;
      const pressureBar = state.valveClosed ? 0.0 : scen.pressureBar;
      const mnfLph = state.valveClosed ? 0.0 : scen.mnfLph;

      const bill = calculateMaskiBill(state.valveClosed ? Math.max(0, scen.monthlyTotalLitres - scen.todayLitres) : scen.monthlyTotalLitres);
      const lastBill = calculateMaskiBill(scen.lastMonthTotalLitres);
      const monthDeltaPct = scen.lastMonthTotalLitres > 0
        ? Math.round(((scen.monthlyTotalLitres - scen.lastMonthTotalLitres) / scen.lastMonthTotalLitres) * 100)
        : 0;
      const extraLeakCostTL = !state.valveClosed && scen.leakLossLitresPerDay > 0
        ? Math.round(((scen.leakLossLitresPerDay * 30) / 1000) * 44.2 * 1.35)
        : 0;

      const lab = computeLab(scen);
      const valNum = Number(state.readingLitres);
      const readingValid = String(state.readingLitres).trim() !== '' && Number.isFinite(valNum) && valNum >= 0;

      return `
        <div class="space-y-6 animate-fade-in">
          <!-- Abone Kimliği + Canlı Sayaç Telemetrisi & Vana Kontrolü -->
          <div class="card p-5 rounded-xl border border-line space-y-4">
            <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-line pb-4">
              <div class="space-y-1">
                <div class="flex flex-wrap items-center gap-2">
                  <span class="font-bold text-ink text-sm">Abone: ${esc(haneNo)}</span>
                  <span class="text-xs text-ink-3">· Uncubozköy Mah., Yunusemre / Manisa</span>
                  <span class="px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                    state.valveClosed ? 'bg-bad-soft text-bad border-bad-line' : scen.badgeClass
                  }">
                    ${state.valveClosed ? 'Akıllı Vana Kapalı' : esc(scen.badge)}
                  </span>
                </div>
                <div class="flex flex-wrap items-center gap-3 text-[11px] text-ink-3">
                  <span>Sayaç: <strong class="text-ink-2">DN20 Ultrasonik AMI</strong></span>
                  <span>·</span>
                  <span>Sinyal: <strong class="text-ok">-76 dBm (İyi)</strong></span>
                  <span>·</span>
                  <span>Pil: <strong class="text-ok">%94</strong></span>
                  <span>·</span>
                  <span>Boru Sıcaklığı: <strong class="text-ink-2">16.4 °C</strong></span>
                </div>
              </div>

              <div class="flex flex-wrap items-center gap-2.5">
                <div class="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-surface-2 border border-line text-xs">
                  <span class="text-ink-3">Anlık Debi:</span>
                  <strong class="${flowLpm > 0.3 ? 'text-bad' : 'text-accent'} font-mono">${flowLpm.toFixed(2)} L/dk</strong>
                  <span class="text-ink-3 mx-1">|</span>
                  <span class="text-ink-3">Basınç:</span>
                  <strong class="text-ink font-mono">${pressureBar.toFixed(1)} bar</strong>
                </div>

                <button type="button" id="ag-btn-main-valve"
                  class="flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold transition-all shadow-sm cursor-pointer ${
                    state.valveClosed ? 'bg-ok-solid text-white' : 'bg-bad-solid text-white hover:opacity-90'
                  }">
                  <i data-lucide="power" class="w-4 h-4"></i>
                  <span>${state.valveClosed ? 'Akıllı Vanayı Aç' : 'Vanayı Uzaktan Kapat'}</span>
                </button>
              </div>
            </div>

            <!-- Gerçekçi Senaryo Seçici -->
            <div class="flex flex-wrap items-center justify-between gap-2">
              <span class="text-[11px] font-bold uppercase tracking-wider text-ink-3">Tesisat Durum Senaryosu:</span>
              <div class="flex flex-wrap items-center gap-1.5">
                ${Object.values(HOUSEHOLD_SCENARIOS).map((sc) => `
                  <button type="button" data-ag-scen="${sc.id}"
                    class="px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all cursor-pointer ${
                      state.scenarioId === sc.id
                        ? 'bg-accent-solid text-white border-accent-solid shadow-sm'
                        : 'bg-surface-2 border-line text-ink-2 hover:text-ink'
                    }">
                    ${esc(sc.label)}
                  </button>
                `).join('')}
              </div>
            </div>
          </div>

          <!-- Durum Uyarı Bandı -->
          ${!state.valveClosed && scen.anomalyDetected ? `
            <div class="bg-bad-soft border border-bad-line rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div class="flex items-start gap-3">
                <i data-lucide="alert-triangle" class="w-5 h-5 text-bad shrink-0 mt-0.5"></i>
                <div>
                  <h4 class="font-bold text-bad text-sm">${esc(scen.leakTitle)}</h4>
                  <p class="text-xs text-ink-2 mt-0.5 leading-relaxed">${esc(scen.leakMessage)}</p>
                </div>
              </div>
              <div class="flex items-center gap-2 shrink-0">
                <span class="px-2.5 py-1 rounded-lg bg-surface border border-bad-line text-xs font-bold text-bad">
                  +${formatNum(extraLeakCostTL)} TL/ay israf
                </span>
              </div>
            </div>
          ` : `
            <div class="bg-ok-soft border border-ok-line rounded-xl p-4 flex items-center gap-3">
              <i data-lucide="check-circle-2" class="w-5 h-5 text-ok shrink-0"></i>
              <p class="text-xs text-ink-2">
                ${state.valveClosed
                  ? 'Akıllı motorlu vana kapalı konumda. Hat üzerinde sıfır debi doğrulanmıştır.'
                  : 'Gece Minimum Akış (MNF) değeri normal sınırlar içinde. İç tesisatta aktif kaçak tespit edilmedi.'}
              </p>
            </div>
          `}

          <!-- 4 Gerçekçi KPI Kartı -->
          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div class="card p-5 rounded-xl border border-line space-y-2">
              <div class="flex items-center justify-between text-xs text-ink-3">
                <span class="font-semibold">Bugünkü Tüketim</span>
                <i data-lucide="droplet" class="w-4 h-4 text-accent"></i>
              </div>
              <div class="text-2xl font-bold text-ink">${formatNum(displayedToday)} <span class="text-sm font-normal text-ink-3">L</span></div>
              <div class="w-full h-1.5 rounded-full bg-muted overflow-hidden">
                <div class="h-full rounded-full ${displayedToday > scen.normalDailyAverageLitres ? 'bg-bad-solid' : 'bg-accent-solid'}"
                  style="width: ${Math.min(100, Math.round((displayedToday / Math.max(1, scen.normalDailyAverageLitres)) * 100))}%"></div>
              </div>
              <p class="text-[11px] text-ink-3">Normal günlük ortalama: ${scen.normalDailyAverageLitres} L</p>
            </div>

            <div class="card p-5 rounded-xl border border-line space-y-2">
              <div class="flex items-center justify-between text-xs text-ink-3">
                <span class="font-semibold">Aylık Kümülatif</span>
                <i data-lucide="bar-chart-2" class="w-4 h-4 text-info"></i>
              </div>
              <div class="text-2xl font-bold text-ink">${bill.m3.toFixed(2)} <span class="text-sm font-normal text-ink-3">m³</span></div>
              <p class="text-[11px] font-semibold ${monthDeltaPct > 0 ? 'text-bad' : 'text-ok'}">
                Geçen aya göre ${monthDeltaPct > 0 ? `+${monthDeltaPct}% artış` : `${monthDeltaPct}% düşüş`}
              </p>
              <p class="text-[11px] text-ink-3">${esc(bill.tierLabel)}</p>
            </div>

            <div class="card p-5 rounded-xl border border-line space-y-2">
              <div class="flex items-center justify-between text-xs text-ink-3">
                <span class="font-semibold">Tahmini MASKİ Faturası</span>
                <i data-lucide="receipt" class="w-4 h-4 text-warn"></i>
              </div>
              <div class="text-2xl font-bold text-ink">₺${bill.totalTL.toFixed(0)} <span class="text-sm font-normal text-ink-3">TL</span></div>
              <p class="text-[11px] text-ink-3">Su: ₺${bill.waterCost} · Atıksu: ₺${bill.wasteWaterCost}</p>
              <p class="text-[11px] text-ink-3">Geçen ay faturası: ₺${lastBill.totalTL.toFixed(0)}</p>
            </div>

            <div class="card p-5 rounded-xl border border-line space-y-2">
              <div class="flex items-center justify-between text-xs text-ink-3">
                <span class="font-semibold">Gece Minimum Akış (MNF)</span>
                <i data-lucide="moon" class="w-4 h-4 ${mnfLph > 3 ? 'text-bad' : 'text-ok'}"></i>
              </div>
              <div class="text-2xl font-bold ${mnfLph > 3 ? 'text-bad' : 'text-ok'}">${mnfLph.toFixed(1)} <span class="text-sm font-normal text-ink-3">L/saat</span></div>
              <p class="text-[11px] text-ink-3">02:00–05:00 arası taban akış</p>
              <p class="text-[11px] font-semibold ${mnfLph > 3 ? 'text-bad' : 'text-ok'}">
                ${mnfLph > 3 ? 'Eşik (>3 L/saat) aşıldı' : 'Normal sınır içinde'}
              </p>
            </div>
          </div>

          <!-- Saatlik Grafik & Tesisat Dağılımı -->
          <div class="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div class="lg:col-span-8 card p-6 rounded-xl border border-line space-y-4">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 class="text-base font-semibold text-ink">24 Saatlik Debi Profili &amp; Normal Bant</h3>
                  <p class="text-xs text-ink-3">Gece 01:00–05:00 arası yüksek akış tesisat içi sızıntının temel göstergesidir.</p>
                </div>
                <span class="px-2.5 py-1 rounded-lg bg-surface-2 border border-line text-[11px] font-medium text-ink-2">
                  2 saatlik periyotlar (Litre)
                </span>
              </div>
              <div class="h-64 w-full"><canvas id="ag-home-chart"></canvas></div>
            </div>

            <div class="lg:col-span-4 card p-6 rounded-xl border border-line space-y-4">
              <div>
                <h3 class="text-base font-semibold text-ink">Akış İmzası Dağılımı</h3>
                <p class="text-xs text-ink-3">Debi örüntüsüne göre tahmini kullanım kırılımı</p>
              </div>
              <div class="space-y-3">
                ${(state.valveClosed ? [{ name: 'Vana Kapalı (Akış Yok)', pct: 100, litres: 0, color: 'bg-muted' }] : scen.breakdown).map((item) => `
                  <div class="space-y-1">
                    <div class="flex justify-between text-xs">
                      <span class="font-medium text-ink-2">${esc(item.name)}</span>
                      <span class="font-semibold text-ink">${item.litres} L (%${item.pct})</span>
                    </div>
                    <div class="w-full h-2 rounded-full bg-muted overflow-hidden">
                      <div class="h-full rounded-full ${item.color}" style="width: ${item.pct}%"></div>
                    </div>
                  </div>
                `).join('')}
              </div>
            </div>
          </div>

          <!-- Alt Satır: Tasarruf Laboratuvarı + Gerçek SQLite Gece Ölçümü -->
          <div class="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <!-- Tasarruf & Tarife Simülatörü -->
            <div class="lg:col-span-7 card p-6 rounded-xl border border-line space-y-5">
              <div class="flex items-center justify-between border-b border-line pb-3">
                <div class="flex items-center gap-2">
                  <i data-lucide="sliders" class="w-4 h-4 text-accent"></i>
                  <h3 class="text-sm font-bold text-ink">Hane Tasarruf &amp; Verimlilik Simülatörü</h3>
                </div>
                <span id="ag-lab-grade" class="px-2.5 py-1 rounded-lg border text-xs font-bold ${lab.gradeColor}">
                  Verimlilik: ${lab.grade}
                </span>
              </div>

              <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div class="space-y-1.5">
                  <div class="flex justify-between text-xs">
                    <span class="text-ink-2 font-semibold">Hane Kişi Sayısı</span>
                    <span id="ag-lab-lbl-members" class="font-bold text-accent">${state.householdMembers} kişi</span>
                  </div>
                  <input id="ag-lab-sl-members" type="range" min="1" max="6" step="1" value="${state.householdMembers}"
                    style="${sliderTrackCss(state.householdMembers, 1, 6)}"
                    class="w-full h-2 rounded-lg appearance-none cursor-pointer accent-cyan-400" />
                </div>

                <div class="space-y-1.5">
                  <div class="flex justify-between text-xs">
                    <span class="text-ink-2 font-semibold">Ortalama Duş Süresi</span>
                    <span id="ag-lab-lbl-shower" class="font-bold text-accent">${state.showerMinutes} dakika</span>
                  </div>
                  <input id="ag-lab-sl-shower" type="range" min="4" max="16" step="1" value="${state.showerMinutes}"
                    style="${sliderTrackCss(state.showerMinutes, 4, 16)}"
                    class="w-full h-2 rounded-lg appearance-none cursor-pointer accent-cyan-400" />
                </div>
              </div>

              <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <button type="button" id="ag-lab-lowflow" aria-pressed="${state.lowFlowShower}"
                  class="p-2.5 rounded-lg border text-left text-xs transition-colors cursor-pointer ${
                    state.lowFlowShower ? 'bg-ok-soft border-ok-line text-ink' : 'bg-surface-2 border-line text-ink-2'
                  }">
                  <strong class="block">Perlatör &amp; Eko Duş</strong>
                  <span class="text-[11px] text-ink-3">-%35 duş debisi</span>
                </button>
                <button type="button" id="ag-lab-eco" aria-pressed="${state.ecoAppliances}"
                  class="p-2.5 rounded-lg border text-left text-xs transition-colors cursor-pointer ${
                    state.ecoAppliances ? 'bg-ok-soft border-ok-line text-ink' : 'bg-surface-2 border-line text-ink-2'
                  }">
                  <strong class="block">Eko Beyaz Eşya</strong>
                  <span class="text-[11px] text-ink-3">-28 L/gün tasarruf</span>
                </button>
                <button type="button" id="ag-lab-fix" aria-pressed="${state.fixDripLeak}"
                  class="p-2.5 rounded-lg border text-left text-xs transition-colors cursor-pointer ${
                    state.fixDripLeak ? 'bg-ok-soft border-ok-line text-ink' : 'bg-surface-2 border-line text-ink-2'
                  }">
                  <strong class="block">Conta / Sızıntı Onarımı</strong>
                  <span class="text-[11px] text-ink-3">${scen.leakLossLitresPerDay > 0 ? `-${scen.leakLossLitresPerDay} L/gün kurtar` : 'Kaçak yok'}</span>
                </button>
              </div>

              <div class="space-y-1.5 pt-2 border-t border-line">
                <div class="flex justify-between text-xs">
                  <span class="text-ink-2">Günlük Hedef Limit: <strong id="ag-lab-lbl-limit" class="text-ink">${state.dailyLimitLitres} L/gün</strong></span>
                  <span id="ag-lab-lim-status" class="font-bold ${lab.overLimit ? 'text-bad' : 'text-ok'}">
                    ${lab.overLimit ? `Hedef aşıldı (%${lab.limitPct})` : `Hedef içinde (%${lab.limitPct})`}
                  </span>
                </div>
                <input id="ag-lab-sl-limit" type="range" min="150" max="650" step="10" value="${state.dailyLimitLitres}"
                  style="${sliderTrackCss(state.dailyLimitLitres, 150, 650)}"
                  class="w-full h-2 rounded-lg appearance-none cursor-pointer accent-cyan-400" />
                <div class="w-full h-2 rounded-full bg-muted overflow-hidden mt-1">
                  <div id="ag-lab-lim-bar" class="h-full rounded-full transition-all duration-300 ${lab.overLimit ? 'bg-bad-solid' : 'bg-ok-solid'}"
                    style="width: ${lab.limitPct}%"></div>
                </div>
              </div>

              <div class="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
                <div class="rounded-lg bg-surface-2 border border-line p-3">
                  <span class="text-[10px] text-ink-3 uppercase font-bold block">Öngörülen</span>
                  <strong id="ag-lab-proj" class="text-sm text-ink">${formatNum(lab.projectedLitres)} L/gün</strong>
                </div>
                <div class="rounded-lg bg-surface-2 border border-line p-3">
                  <span class="text-[10px] text-ink-3 uppercase font-bold block">Kişi Başı</span>
                  <strong id="ag-lab-per" class="text-sm text-accent">${lab.perPersonLitres} L/kişi</strong>
                </div>
                <div class="rounded-lg bg-surface-2 border border-line p-3">
                  <span class="text-[10px] text-ink-3 uppercase font-bold block">Fatura Kazancı</span>
                  <strong id="ag-lab-sav" class="text-sm text-ok">₺${Math.round(lab.monthlySavingsTL)}/ay</strong>
                </div>
                <div class="rounded-lg bg-surface-2 border border-line p-3">
                  <span class="text-[10px] text-ink-3 uppercase font-bold block">Yıllık Tasarruf</span>
                  <strong id="ag-lab-yr" class="text-sm text-info">${lab.yearlySavedM3.toFixed(1)} m³/yıl</strong>
                </div>
              </div>
            </div>

            <!-- Gerçek SQLite Gece Ölçüm Kaydı (NightReadingPanel) -->
            <div class="lg:col-span-5 card p-6 rounded-xl border border-line space-y-4">
                <div class="flex items-center gap-2 border-b border-line pb-3">
                  <i data-lucide="moon" class="w-4 h-4 text-accent"></i>
                  <div>
                    <h3 class="text-sm font-bold text-ink">Gece Sayaç Okuması Ekle</h3>
                    <p class="text-[11px] text-ink-3">02:00–05:00 arası sayaç okuması ekleyin; sistem olası sızıntıyı otomatik kontrol eder.</p>
                  </div>
                </div>

              <form id="ag-night-form" class="grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-end">
                <div>
                  <label for="ag-night-hour" class="block text-xs font-semibold text-ink-2 mb-1">Saat</label>
                  <select id="ag-night-hour" class="w-full rounded-lg border border-line bg-surface-2 px-2.5 py-2 text-xs text-ink">
                    ${[2, 3, 4, 5].map((h) => `<option value="${h}" ${state.readingHour === h ? 'selected' : ''}>${pad2(h)}:00</option>`).join('')}
                  </select>
                </div>
                <div>
                  <label for="ag-night-litres" class="block text-xs font-semibold text-ink-2 mb-1">Ölçüm (Litre)</label>
                  <input id="ag-night-litres" type="number" min="0" step="any" placeholder="ör. 42" value="${esc(state.readingLitres)}"
                    class="w-full rounded-lg border border-line bg-surface-2 px-2.5 py-2 text-xs text-ink" />
                </div>
                <button type="submit" ${readingValid && !state.readingSubmitting ? '' : 'disabled'}
                  class="rounded-lg bg-accent-solid px-3 py-2 text-xs font-bold text-white cursor-pointer disabled:opacity-50">
                  ${state.readingSubmitting ? 'Kaydediliyor…' : 'Ölçüm Ekle'}
                </button>
              </form>

              <div aria-live="polite" class="space-y-2">
                ${state.readingSuccess ? `<p class="text-xs text-ok">${esc(state.readingSuccess)}</p>` : ''}
                ${state.readingError ? `<p class="text-xs text-bad">${esc(state.readingError)}</p>` : ''}
                <div id="ag-night-eval"></div>
              </div>

              <div id="ag-recent-readings" class="pt-2 border-t border-line"></div>
            </div>
          </div>
        </div>
      `;
    }

    function renderElderCareView() {
      const ed = state.elderData;
      const statusCfg = ed.status === 'healthy'
        ? { bannerCls: 'bg-ok-soft border-ok-line', textCls: 'text-ok', title: 'Günlük Rutin Normal — Endişe Yok', desc: 'Sabah su kullanım örüntüsü beklenen aralıkta gerçekleşti.' }
        : ed.status === 'continuous_leak'
          ? { bannerCls: 'bg-warn-soft border-warn-line', textCls: 'text-warn', title: 'Gece Kesintisiz Akış — Açık Musluk Şüphesi', desc: '03:10’dan beri banyo hattında sürekli akış tespit edildi; kontrol veya vana kapatma önerilir.' }
          : { bannerCls: 'bg-bad-soft border-bad-line', textCls: 'text-bad', title: `${ed.inactivityHours} Saattir Su Hareketi Yok — Kontrol Gerekli`, desc: 'Sabah mutfak/banyo rutini görülmedi. Kamera veya mikrofon olmadan sayaç akışından tespit edildi.' };

      return `
        <div class="space-y-6 animate-fade-in">
          <!-- Gizlilik & Profil Kartı -->
          <div class="card p-5 rounded-xl border border-line flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div class="flex items-start gap-3.5">
              <div class="flex h-11 w-11 items-center justify-center rounded-xl bg-accent-soft text-accent border border-accent-line shrink-0">
                <i data-lucide="heart-handshake" class="w-5 h-5"></i>
              </div>
              <div>
                <div class="flex flex-wrap items-center gap-2">
                  <strong class="text-ink text-sm">${esc(ed.elderName)} (${ed.age})</strong>
                  <span class="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-surface-2 border border-line text-ink-2">${esc(ed.relation)}</span>
                  <span class="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-ok-soft border border-ok-line text-ok">Kamera / Mikrofon Yok</span>
                </div>
                <p class="text-xs text-ink-3 mt-1">${esc(ed.address)} · Abone: ${esc(ed.subscriberNo)} · Son Hareket: <strong class="text-ink">${esc(ed.lastActivityTime)}</strong></p>
              </div>
            </div>

            <div class="flex flex-wrap items-center gap-1.5">
              <button type="button" data-ag-elder-scen="inactivity_alarm"
                class="px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${ed.status === 'inactivity_alarm' ? 'bg-bad-solid text-white border-bad-solid' : 'bg-surface-2 border-line text-ink-2'}">
                Hareketsizlik Alarmı
              </button>
              <button type="button" data-ag-elder-scen="healthy"
                class="px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${ed.status === 'healthy' ? 'bg-ok-solid text-white border-ok-solid' : 'bg-surface-2 border-line text-ink-2'}">
                Normal Rutin
              </button>
              <button type="button" data-ag-elder-scen="continuous_leak"
                class="px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${ed.status === 'continuous_leak' ? 'bg-warn-solid text-white border-warn-solid' : 'bg-surface-2 border-line text-ink-2'}">
                Açık Musluk
              </button>
            </div>
          </div>

          <!-- Durum Banner + Müdahale Butonları -->
          <div class="rounded-xl border p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 ${statusCfg.bannerCls}">
            <div>
              <h3 class="text-sm font-bold ${statusCfg.textCls}">${esc(statusCfg.title)}</h3>
              <p class="text-xs text-ink-2 mt-1">${esc(statusCfg.desc)}</p>
            </div>
            <div class="flex flex-wrap items-center gap-2 shrink-0">
              <button type="button" id="ag-elder-notify" class="px-3 py-2 rounded-lg bg-surface border border-line text-xs font-semibold text-ink hover:bg-muted cursor-pointer">
                ${ed.status === 'healthy' ? 'Yakınına Rutin Özeti Gönder' : 'Yakınına Bildirim Gönder'}
              </button>
              ${ed.status !== 'healthy' || state.elderValveClosed ? `
                <button type="button" id="ag-elder-valve" class="px-3 py-2 rounded-lg text-xs font-bold text-white cursor-pointer ${state.elderValveClosed ? 'bg-ok-solid' : 'bg-warn-solid'}">
                  ${state.elderValveClosed ? 'Vanayı Aç' : 'Vanayı Kapat'}
                </button>
              ` : ''}
              ${ed.status === 'inactivity_alarm' ? `
                <button type="button" id="ag-elder-112" class="px-3 py-2 rounded-lg bg-bad-solid text-white text-xs font-bold cursor-pointer">
                  Sosyal Destek / 112 Kaydı
                </button>
              ` : ''}
            </div>
          </div>

          ${state.elderActionLog.length ? `
            <div class="rounded-xl border border-accent-line bg-accent-soft p-3 text-xs text-ink-2 space-y-1">
              ${state.elderActionLog.slice(-3).reverse().map((l) => `<div>• <strong>${esc(l.time)}</strong> — ${esc(l.text)}</div>`).join('')}
            </div>
          ` : ''}

          <!-- Grafik & Oda Kırılımı -->
          <div class="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div class="lg:col-span-7 card p-5 rounded-xl border border-line space-y-3">
              <h4 class="text-sm font-bold text-ink">Sabah Rutini: Beklenen Aralık vs. Gerçekleşen Akış</h4>
              <div class="h-64 w-full"><canvas id="ag-elder-chart"></canvas></div>
            </div>

            <div class="lg:col-span-5 card p-5 rounded-xl border border-line space-y-3">
              <h4 class="text-sm font-bold text-ink">Hat / Oda Bazlı Su Hareketi (Bugün: ${ed.todayLitres} L)</h4>
              <div class="space-y-2.5">
                ${ed.roomBreakdown.map((r) => `
                  <div class="rounded-lg border p-3 ${r.alert ? 'border-bad-line bg-bad-soft' : 'border-line bg-surface-2'}">
                    <div class="flex items-center justify-between text-xs">
                      <strong class="text-ink">${esc(r.room)}</strong>
                      <span class="font-bold ${r.alert ? 'text-bad' : 'text-accent'}">${r.litres} L</span>
                    </div>
                    <div class="flex items-center justify-between text-[11px] text-ink-3 mt-1">
                      <span>${esc(r.note)}</span>
                      <span>Son: ${esc(r.lastTime)}</span>
                    </div>
                  </div>
                `).join('')}
              </div>
            </div>
          </div>

          <!-- Olay Zaman Çizelgesi -->
          <div class="card p-5 rounded-xl border border-line space-y-3">
            <h4 class="text-sm font-bold text-ink">Kronolojik Akış Olayları</h4>
            <div class="space-y-2">
              ${ed.timeline.map((t) => `
                <div class="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-surface-2 px-3.5 py-2.5 text-xs">
                  <div class="flex items-center gap-3">
                    <span class="font-mono font-bold text-ink">${esc(t.time)}</span>
                    <span class="px-2 py-0.5 rounded bg-surface border border-line text-[11px] font-medium text-ink-2">${esc(t.room)}</span>
                    <span class="text-ink-2">${esc(t.detail)}</span>
                  </div>
                  <strong class="${t.status === 'critical' ? 'text-bad' : t.status === 'warning' ? 'text-warn' : 'text-ok'}">${t.litres} L</strong>
                </div>
              `).join('')}
            </div>
          </div>
        </div>
      `;
    }

    function initHomeChart() {
      const ctxC = document.getElementById('ag-home-chart');
      if (!ctxC || !window.Chart) return;
      const scen = HOUSEHOLD_SCENARIOS[state.scenarioId] || HOUSEHOLD_SCENARIOS.toilet_leak;
      const labels = scen.hourlyUsage.map((h) => h.hour);
      const actualData = scen.hourlyUsage.map((h) => (state.valveClosed ? 0 : h.usage));
      const normalData = scen.hourlyUsage.map((h) => h.normal);

      hourlyChart = new Chart(ctxC, {
        type: 'line',
        data: {
          labels,
          datasets: [
            {
              label: 'Gerçekleşen Akış',
              data: actualData,
              borderColor: !state.valveClosed && scen.anomalyDetected ? '#f43f5e' : '#06b6d4',
              backgroundColor: !state.valveClosed && scen.anomalyDetected ? 'rgba(244,63,94,0.16)' : 'rgba(6,182,212,0.16)',
              fill: true,
              tension: 0.35,
              pointRadius: 3,
              pointHoverRadius: 6,
              pointHoverBorderWidth: 2,
              pointHoverBackgroundColor: '#ffffff',
              pointHitRadius: 20,
            },
            {
              label: '30 Günlük Normal Ortalama',
              data: normalData,
              borderColor: '#94a3b8',
              borderDash: [5, 5],
              fill: false,
              tension: 0.35,
              pointRadius: 0,
              pointHoverRadius: 4,
              pointHitRadius: 20,
            },
          ],
        },
        options: getChartOptions({ unit: 'L' }),
      });
    }

    function initElderChart() {
      const ctxE = document.getElementById('ag-elder-chart');
      if (!ctxE || !window.Chart) return;
      const ed = state.elderData;
      const lineColor = ed.status === 'healthy' ? '#10b981' : ed.status === 'continuous_leak' ? '#f59e0b' : '#f43f5e';
      const fillColor = ed.status === 'healthy' ? 'rgba(16,185,129,0.16)' : ed.status === 'continuous_leak' ? 'rgba(245,158,11,0.16)' : 'rgba(244,63,94,0.16)';

      elderChart = new Chart(ctxE, {
        type: 'line',
        data: {
          labels: ed.hourlyUsage.map((h) => h.hour),
          datasets: [
            {
              label: 'Gerçekleşen Akış',
              data: ed.hourlyUsage.map((h) => (state.elderValveClosed ? 0 : h.usage)),
              borderColor: lineColor,
              backgroundColor: fillColor,
              fill: true,
              tension: 0.35,
              pointRadius: 3,
              pointHoverRadius: 6,
              pointHoverBorderWidth: 2,
              pointHoverBackgroundColor: '#ffffff',
              pointHitRadius: 20,
            },
            {
              label: 'Beklenen Üst Sınır',
              data: ed.hourlyUsage.map((h) => h.expectedRange[1]),
              borderColor: '#94a3b8',
              borderDash: [5, 5],
              fill: false,
              tension: 0.35,
              pointRadius: 0,
              pointHoverRadius: 4,
              pointHitRadius: 20,
            },
          ],
        },
        options: getChartOptions({ unit: 'L' }),
      });
    }

    function bindEvents() {
      container.querySelectorAll('[data-ag-tab]').forEach((btn) => {
        btn.addEventListener('click', () => {
          state.activeSubTab = btn.getAttribute('data-ag-tab');
          draw();
        });
      });

      document.getElementById('ag-btn-main-valve')?.addEventListener('click', () => {
        state.valveClosed = !state.valveClosed;
        draw();
      });

      container.querySelectorAll('[data-ag-scen]').forEach((btn) => {
        btn.addEventListener('click', () => {
          state.scenarioId = btn.getAttribute('data-ag-scen');
          state.valveClosed = false;
          draw();
        });
      });

      document.getElementById('ag-lab-sl-members')?.addEventListener('input', (e) => {
        state.householdMembers = parseInt(e.target.value, 10);
        updateLabLive();
      });
      document.getElementById('ag-lab-sl-shower')?.addEventListener('input', (e) => {
        state.showerMinutes = parseInt(e.target.value, 10);
        updateLabLive();
      });
      document.getElementById('ag-lab-sl-limit')?.addEventListener('input', (e) => {
        state.dailyLimitLitres = parseInt(e.target.value, 10);
        updateLabLive();
      });
      document.getElementById('ag-lab-lowflow')?.addEventListener('click', () => {
        state.lowFlowShower = !state.lowFlowShower;
        draw();
      });
      document.getElementById('ag-lab-eco')?.addEventListener('click', () => {
        state.ecoAppliances = !state.ecoAppliances;
        draw();
      });
      document.getElementById('ag-lab-fix')?.addEventListener('click', () => {
        state.fixDripLeak = !state.fixDripLeak;
        draw();
      });

      // Night Reading SQLite Form
      document.getElementById('ag-night-hour')?.addEventListener('change', (e) => {
        state.readingHour = parseInt(e.target.value, 10);
      });
      document.getElementById('ag-night-litres')?.addEventListener('input', (e) => {
        if (/^0+\d/.test(e.target.value)) e.target.value = e.target.value.replace(/^0+(?=\d)/, '');
        state.readingLitres = e.target.value;
        const submitBtn = document.querySelector('#ag-night-form button[type="submit"]');
        const v = Number(state.readingLitres);
        if (submitBtn) submitBtn.disabled = String(state.readingLitres).trim() === '' || !Number.isFinite(v) || v < 0;
      });
      document.getElementById('ag-night-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const litres = Number(state.readingLitres);
        if (String(state.readingLitres).trim() === '' || !Number.isFinite(litres) || litres < 0) return;

        state.readingSubmitting = true;
        state.readingSuccess = null;
        state.readingError = null;
        draw();

        try {
          const res = await apiFetch(`/households/${encodeURIComponent(haneNo)}/readings`, {
            method: 'POST',
            body: JSON.stringify({
              time: `${todayLocal()}T${pad2(state.readingHour)}:00:00`,
              litres,
            }),
          });
          state.readingSuccess = `Gece sayaç ölçümü kaydedildi (${pad2(state.readingHour)}:00 · ${litres} L).`;
          state.readingLitres = '';
          if (res.nightLeak) state.nightLeakStatus = res.nightLeak;
          fetchNightData();
        } catch (err) {
          state.readingError = err.message || 'Ölçüm kaydedilemedi.';
        } finally {
          state.readingSubmitting = false;
          draw();
        }
      });

      // Elder care events
      container.querySelectorAll('[data-ag-elder-scen]').forEach((btn) => {
        btn.addEventListener('click', () => {
          state.elderData = getElderScenario(btn.getAttribute('data-ag-elder-scen'));
          state.elderValveClosed = false;
          draw();
        });
      });

      const logTime = () => {
        const d = new Date();
        return `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
      };

      document.getElementById('ag-elder-notify')?.addEventListener('click', () => {
        state.elderActionLog.push({ time: logTime(), text: '1. Derece yakın (Ayşe Demir) telefonuna SMS/Push durum bildirimi gönderildi.' });
        draw();
      });
      document.getElementById('ag-elder-valve')?.addEventListener('click', () => {
        state.elderValveClosed = !state.elderValveClosed;
        state.elderActionLog.push({ time: logTime(), text: state.elderValveClosed ? 'Akıllı vana uzaktan güvenlik modunda kapatıldı.' : 'Akıllı vana tekrar açıldı.' });
        draw();
      });
      document.getElementById('ag-elder-112')?.addEventListener('click', () => {
        state.elderActionLog.push({ time: logTime(), text: 'Belediye Sosyal Destek & 112 bilgilendirme kaydı oluşturuldu.' });
        draw();
      });
    }

    draw();
  }

  window.SuyumAquaGuard = { renderAquaGuard };
})();
