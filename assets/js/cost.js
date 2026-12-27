(() => {
  const { apiFetch, esc, getChartOptions, refreshIcons } = window.SuyumApi;

  let donutChart = null;
  let barChart = null;

  function fmtTL(val, decimals = 2) {
    const n = Number(val);
    if (!Number.isFinite(n)) return '0,00 TL';
    return `${n.toLocaleString('tr-TR', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })} TL`;
  }

  function fmtNum(val, decimals = 2) {
    const n = Number(val);
    if (!Number.isFinite(n)) return '0';
    return n.toLocaleString('tr-TR', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  }

  function numInputVal(val) {
    const n = Number(val);
    return !Number.isFinite(n) || n === 0 ? '' : String(val);
  }

  function renderCostModule(container, ctx = {}) {
    const isAdminUser = ctx.dbRole === 'yonetici';
    const state = {
      viewTab: 'calc', // calc | tariff | scenarios | refs
      resultTab: 'charts', // charts | table
      showOptional: false,
      loading: true,
      calculating: false,
      savingScenario: false,
      savingTariff: false,
      usingDemoData: false,
      msg: '',
      err: '',

      references: [],
      districts: [],
      districtSummary: null,
      tariffs: [],
      scenarios: [],

      form: {
        name: '',
        periodType: 'aylik',
        scope: 'Manisa Geneli',
        sourceNote: '',
        producedM3: 0,
        billedM3: 0,
        physicalLossSharePercent: 70,
        energyMode: 'fizik', // fizik | fatura
        headMeters: 250,
        efficiencyPercent: 65,
        extraKwhPerM3: 0,
        electricityTLPerKwh: 0,
        energyExpenseTL: 0,
        personnelTL: 0,
        chemicalTL: 0,
        wastewaterTL: 0,
        maintenanceTL: 0,
        depreciationTL: 0,
        otherTL: 0,
        profitMarginPercent: 0,
        avgSalePriceTLPerM3: 0,
      },

      bill: {
        group: 'mesken',
        consumptionM3: 15,
        readingDays: 30,
        prorateOver30Days: true,
      },
      tariffDraft: null,

      costResult: null,
      billResult: null,
    };

    function getTariffByGroup(group) {
      return state.tariffs.find((t) => t.AboneGrubu === group) || null;
    }

    function syncTariffDraft(group) {
      const row = getTariffByGroup(group);
      if (!row) {
        state.tariffDraft = {
          aboneGrubu: group,
          kademe1Sinir: 12,
          kademe2Sinir: 22,
          kademe1Fiyat: 0,
          kademe2Fiyat: 0,
          kademe3Fiyat: 0,
          atiksuOrani: 0.50,
          ctvBirim: group === 'isyeri' ? 0 : 4.00,
          suKdvOrani: 0.01,
          atiksuKdvOrani: 0.10,
          kademeModu: 'dilimli',
          kaynakNotu: '',
        };
        return;
      }
      state.tariffDraft = {
        aboneGrubu: row.AboneGrubu,
        kademe1Sinir: Number(row.Kademe1Sinir),
        kademe2Sinir: Number(row.Kademe2Sinir),
        kademe1Fiyat: Number(row.Kademe1Fiyat),
        kademe2Fiyat: Number(row.Kademe2Fiyat),
        kademe3Fiyat: Number(row.Kademe3Fiyat),
        atiksuOrani: Number(row.AtiksuOrani),
        ctvBirim: Number(row.CtvBirim),
        suKdvOrani: Number(row.SuKdvOrani),
        atiksuKdvOrani: Number(row.AtiksuKdvOrani),
        kademeModu: row.KademeModu || 'dilimli',
        kaynakNotu: row.KaynakNotu || '',
      };
    }

    async function loadInitial() {
      state.loading = true;
      draw();
      try {
        const [refRes, scenRes] = await Promise.all([
          apiFetch('/municipality/cost/reference'),
          apiFetch('/municipality/cost/scenarios'),
        ]);
        state.references = refRes.verifiedReferences || [];
        state.tariffs = refRes.tariffs || [];
        state.districtSummary = refRes.districtSummary || null;
        state.districts = (refRes.districtSummary && refRes.districtSummary.districts) || [];
        state.scenarios = scenRes.scenarios || [];
        syncTariffDraft(state.bill.group);

        if (state.districtSummary && state.form.producedM3 === 0) {
          state.form.producedM3 = Math.round(state.districtSummary.monthlySuppliedM3 || 0);
          state.form.billedM3 = Math.round(state.districtSummary.monthlyMeasuredM3 || 0);
        }
      } catch (e) {
        state.err = e.message || 'Maliyet modülü verileri alınamadı.';
      } finally {
        state.loading = false;
        draw();
      }
    }

    function buildCalcPayload() {
      const f = state.form;
      const payload = {
        producedM3: Number(f.producedM3) || 0,
        billedM3: Number(f.billedM3) || 0,
        physicalLossSharePercent: Number(f.physicalLossSharePercent) || 70,
        energyMode: f.energyMode,
        pumping: {
          headMeters: Number(f.headMeters) || 0,
          efficiencyPercent: Number(f.efficiencyPercent) || 65,
          electricityTLPerKwh: Number(f.electricityTLPerKwh) || 0,
          extraKwhPerM3: Number(f.extraKwhPerM3) || 0,
        },
        expenses: {
          energy: Number(f.energyExpenseTL) || 0,
          personnel: Number(f.personnelTL) || 0,
          chemical: Number(f.chemicalTL) || 0,
          wastewater: Number(f.wastewaterTL) || 0,
          maintenance: Number(f.maintenanceTL) || 0,
          depreciation: Number(f.depreciationTL) || 0,
          other: Number(f.otherTL) || 0,
        },
        profitMarginPercent: Number(f.profitMarginPercent) || 0,
        avgSalePriceTLPerM3: Number(f.avgSalePriceTLPerM3) || 0,
      };
      if (state.tariffDraft) {
        payload.billPreview = {
          aboneGrubu: state.bill.group,
          consumptionM3: Number(state.bill.consumptionM3) || 0,
          readingDays: parseInt(state.bill.readingDays, 10) || 30,
          prorateOver30Days: Boolean(state.bill.prorateOver30Days),
          tariffOverride: {
            Kademe1Sinir: Number(state.tariffDraft.kademe1Sinir),
            Kademe2Sinir: Number(state.tariffDraft.kademe2Sinir),
            Kademe1Fiyat: Number(state.tariffDraft.kademe1Fiyat),
            Kademe2Fiyat: Number(state.tariffDraft.kademe2Fiyat),
            Kademe3Fiyat: Number(state.tariffDraft.kademe3Fiyat),
            AtiksuOrani: Number(state.tariffDraft.atiksuOrani),
            CtvBirim: state.bill.group === 'isyeri' ? 0 : Number(state.tariffDraft.ctvBirim),
            SuKdvOrani: Number(state.tariffDraft.suKdvOrani),
            AtiksuKdvOrani: Number(state.tariffDraft.atiksuKdvOrani),
            KademeModu: state.tariffDraft.kademeModu,
          },
        };
      }
      return payload;
    }

    async function runCalculation() {
      state.calculating = true;
      state.err = '';
      draw();
      try {
        const res = await apiFetch('/municipality/cost/calculate', {
          method: 'POST',
          body: JSON.stringify(buildCalcPayload()),
        });
        state.costResult = res.cost || null;
        state.billResult = res.bill || null;
      } catch (e) {
        state.err = e.message || 'Hesaplama sırasında hata oluştu.';
      } finally {
        state.calculating = false;
        draw();
      }
    }

    async function saveScenario() {
      const f = state.form;
      const name = (f.name || '').trim() || `${f.scope} (${f.periodType === 'yillik' ? 'Yıllık' : 'Aylık'} · ${new Date().toISOString().slice(0, 10)})`;
      state.savingScenario = true;
      state.err = '';
      state.msg = '';
      draw();
      try {
        const payload = {
          ...buildCalcPayload(),
          name,
          periodType: f.periodType,
          scope: f.scope,
          sourceNote: f.sourceNote || (state.usingDemoData ? 'Varsayımsal test verisi (resmi değildir).' : ''),
        };
        const res = await apiFetch('/municipality/cost/scenarios', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        state.costResult = res.result || state.costResult;
        state.msg = `"${name}" senaryosu kaydedildi.`;
        const scenRes = await apiFetch('/municipality/cost/scenarios');
        state.scenarios = scenRes.scenarios || [];
      } catch (e) {
        state.err = e.message || 'Senaryo kaydedilemedi.';
      } finally {
        state.savingScenario = false;
        draw();
      }
    }

    async function deleteScenario(id) {
      try {
        await apiFetch(`/municipality/cost/scenarios/${id}`, { method: 'DELETE' });
        state.scenarios = state.scenarios.filter((s) => s.id !== id);
        state.msg = 'Senaryo silindi.';
        draw();
      } catch (e) {
        state.err = e.message;
        draw();
      }
    }

    function loadScenarioToForm(s) {
      const p = s.params || {};
      state.form.name = s.name || '';
      state.form.periodType = s.periodType || 'aylik';
      state.form.scope = s.scope || 'Manisa Geneli';
      state.form.sourceNote = s.sourceNote || '';
      state.form.producedM3 = Number(p.producedM3 ?? s.producedM3 ?? 0);
      state.form.billedM3 = Number(p.billedM3 ?? s.billedM3 ?? 0);
      state.form.physicalLossSharePercent = Number(p.physicalLossSharePercent ?? 70);
      state.form.energyMode = p.energyMode || s.energyMode || 'fizik';
      if (p.pumping) {
        state.form.headMeters = Number(p.pumping.headMeters ?? 250);
        state.form.efficiencyPercent = Number(p.pumping.efficiencyPercent ?? 65);
        state.form.electricityTLPerKwh = Number(p.pumping.electricityTLPerKwh ?? 0);
        state.form.extraKwhPerM3 = Number(p.pumping.extraKwhPerM3 ?? 0);
      }
      const ex = p.expenses || {};
      state.form.energyExpenseTL = Number(ex.energy ?? 0);
      state.form.personnelTL = Number(ex.personnel ?? 0);
      state.form.chemicalTL = Number(ex.chemical ?? 0);
      state.form.wastewaterTL = Number(ex.wastewater ?? 0);
      state.form.maintenanceTL = Number(ex.maintenance ?? 0);
      state.form.depreciationTL = Number(ex.depreciation ?? 0);
      state.form.otherTL = Number(ex.other ?? 0);
      state.form.profitMarginPercent = Number(p.profitMarginPercent ?? 0);
      state.form.avgSalePriceTLPerM3 = Number(p.avgSalePriceTLPerM3 ?? 0);
      state.showOptional = state.form.profitMarginPercent > 0 || state.form.avgSalePriceTLPerM3 > 0;
      state.costResult = s.result || null;
      state.usingDemoData = false;
      state.viewTab = 'calc';
      state.msg = `"${s.name}" hesaplama ekranına yüklendi.`;
      draw();
    }

    async function saveTariffSettings() {
      if (!state.tariffDraft) return;
      state.savingTariff = true;
      state.err = '';
      state.msg = '';
      draw();
      try {
        const d = state.tariffDraft;
        const res = await apiFetch(`/municipality/cost/tariffs/${encodeURIComponent(state.bill.group)}`, {
          method: 'PUT',
          body: JSON.stringify({
            kademe1Sinir: Number(d.kademe1Sinir),
            kademe2Sinir: Number(d.kademe2Sinir),
            kademe1Fiyat: Number(d.kademe1Fiyat),
            kademe2Fiyat: Number(d.kademe2Fiyat),
            kademe3Fiyat: Number(d.kademe3Fiyat),
            atiksuOrani: Number(d.atiksuOrani),
            ctvBirim: state.bill.group === 'isyeri' ? 0 : Number(d.ctvBirim),
            suKdvOrani: Number(d.suKdvOrani),
            atiksuKdvOrani: Number(d.atiksuKdvOrani),
            kademeModu: d.kademeModu,
            kaynakNotu: d.kaynakNotu,
          }),
        });
        const idx = state.tariffs.findIndex((t) => t.AboneGrubu === state.bill.group);
        if (idx >= 0 && res.tariff) state.tariffs[idx] = res.tariff;
        state.msg = `${state.bill.group.toUpperCase()} tarife bilgileri güncellendi.`;
        if (state.form.producedM3 > 0 && state.form.billedM3 > 0) {
          await runCalculation();
          return;
        }
      } catch (e) {
        state.err = e.message || 'Tarife kaydedilemedi.';
      } finally {
        state.savingTariff = false;
        draw();
      }
    }

    function applyDistrictVolume() {
      const mult = state.form.periodType === 'yillik' ? 365 : 30;
      if (state.form.scope === 'Manisa Geneli' && state.districtSummary) {
        state.form.producedM3 = Math.round(state.districtSummary.dailySuppliedM3 * mult);
        state.form.billedM3 = Math.round(state.districtSummary.dailyMeasuredM3 * mult);
      } else {
        const d = state.districts.find((x) => x.Ad === state.form.scope);
        if (d) {
          state.form.producedM3 = Math.round(Number(d.VerilenM3) * mult);
          state.form.billedM3 = Math.round(Number(d.OlculenM3) * mult);
        }
      }
      state.msg = `${state.form.scope} için ${state.form.periodType === 'yillik' ? 'yıllık' : 'aylık'} su hacimleri aktarıldı.`;
      draw();
    }

    function resetForm() {
      state.usingDemoData = false;
      state.form.name = '';
      state.form.sourceNote = '';
      state.form.electricityTLPerKwh = 0;
      state.form.extraKwhPerM3 = 0;
      state.form.energyExpenseTL = 0;
      state.form.personnelTL = 0;
      state.form.chemicalTL = 0;
      state.form.wastewaterTL = 0;
      state.form.maintenanceTL = 0;
      state.form.depreciationTL = 0;
      state.form.otherTL = 0;
      state.form.physicalLossSharePercent = 70;
      state.form.profitMarginPercent = 0;
      state.form.avgSalePriceTLPerM3 = 0;
      state.costResult = null;
      state.msg = 'Gider alanları sıfırlandı.';
      state.err = '';
      draw();
    }

    function loadHypotheticalDemo() {
      state.usingDemoData = true;
      state.viewTab = 'calc';
      state.showOptional = true;
      state.form.name = 'Varsayımsal Test (Aylık · 250m Sondaj)';
      state.form.periodType = 'aylik';
      state.form.scope = 'Manisa Geneli';
      state.form.sourceNote = 'VARSAYIMSAL TEST VERİSİ: 250 m sondaj ve EPDK ~4,81 TL/kWh referans; gider kalemleri test amaçlıdır.';
      state.form.producedM3 = 1000000;
      state.form.billedM3 = 680000;
      state.form.energyMode = 'fizik';
      state.form.headMeters = 250;
      state.form.efficiencyPercent = 65;
      state.form.extraKwhPerM3 = 0.15;
      state.form.electricityTLPerKwh = 4.81;
      state.form.personnelTL = 4200000;
      state.form.chemicalTL = 650000;
      state.form.wastewaterTL = 1100000;
      state.form.maintenanceTL = 1800000;
      state.form.depreciationTL = 1250000;
      state.form.otherTL = 550000;
      state.form.physicalLossSharePercent = 70;
      state.form.profitMarginPercent = 0;
      state.form.avgSalePriceTLPerM3 = 18.0;
      runCalculation();
    }

    function exportCostCsv() {
      const c = state.costResult;
      if (!c) return;
      const rows = [
        ['Alan', 'Değer', 'Birim / Not'],
        ['Senaryo', state.form.name || state.form.scope, state.form.periodType],
        ['Kapsam', state.form.scope, state.form.sourceNote || ''],
        ['Üretilen Su', c.volumes.producedM3, 'm3'],
        ['Faturalanan Su', c.volumes.billedM3, 'm3'],
        ['Su Kaybı', c.volumes.lossM3, `%${c.volumes.lossPercent} (2028 Hedef <= %25)`],
        ['Toplam Gider', c.totalExpenseTL, 'TL'],
        ['Üretilen 1 m3 Maliyet', c.unitCostProducedTL, 'TL/m3'],
        ['Faturalanan 1 m3 Gerçek Maliyet', c.unitCostBilledTL, 'TL/m3'],
        ['Başabaş Net Tarife (%1 ÇKP dahil)', c.breakEvenTariffTL, 'TL/m3'],
        ...Object.values(c.breakdown).map((item) => [
          `Gider: ${item.label}`,
          item.amountTL,
          `%${item.sharePercent} | Faturalanan ${item.perBilledM3TL} TL/m3`,
        ]),
      ];
      const csv = '\uFEFF' + rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(';')).join('\n');
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `maski-su-maliyeti-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    }

    function initCharts() {
      if (donutChart) { donutChart.destroy(); donutChart = null; }
      if (barChart) { barChart.destroy(); barChart = null; }
      const c = state.costResult;
      if (!c || state.viewTab !== 'calc' || state.resultTab !== 'charts' || typeof Chart === 'undefined') return;

      const opts = getChartOptions();
      const donutEl = document.getElementById('cost-donut-chart');
      if (donutEl && c.totalExpenseTL > 0) {
        const items = Object.values(c.breakdown);
        donutChart = new Chart(donutEl, {
          type: 'doughnut',
          data: {
            labels: items.map((i) => i.label),
            datasets: [{
              data: items.map((i) => i.amountTL),
              backgroundColor: ['#2a6496', '#117a8d', '#1d7a4c', '#c26a0e', '#7c5cbf', '#7a8a8d'],
              borderWidth: 0,
            }],
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            cutout: '64%',
            plugins: {
              legend: {
                position: 'bottom',
                labels: { color: opts.legendColor, usePointStyle: true, boxWidth: 8, padding: 12, font: { family: '"Public Sans", sans-serif', size: 11 } },
              },
            },
          },
        });
      }

      const barEl = document.getElementById('cost-bar-chart');
      if (barEl) {
        const labels = ['Üretilen m³', 'Faturalanan m³', 'Başabaş Taban'];
        const values = [c.unitCostProducedTL, c.unitCostBilledTL, c.breakEvenTariffTL];
        const colors = ['#2a6496', '#c8322a', '#1d7a4c'];
        if (c.revenueComparison) {
          labels.push('Net Satış');
          values.push(c.revenueComparison.netUnitRevenueTL);
          colors.push(c.revenueComparison.isSubsidized ? '#c26a19' : '#1b6e4c');
        }
        barChart = new Chart(barEl, {
          type: 'bar',
          data: {
            labels,
            datasets: [{ label: 'TL / m³', data: values, backgroundColor: colors, borderRadius: 8, barThickness: 22 }],
          },
          options: {
            indexAxis: 'y',
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { display: false } },
            scales: {
              x: { border: { display: false }, ticks: { color: opts.tickColor, font: { size: 11 } }, grid: { color: opts.gridColor } },
              y: { border: { display: false }, ticks: { color: opts.tickColor, font: { size: 11, weight: '600' } }, grid: { display: false } },
            },
          },
        });
      }
    }

    function computeLivePhysicsPreview() {
      const h = Math.max(0, Number(state.form.headMeters) || 0);
      const eff = Math.min(100, Math.max(10, Number(state.form.efficiencyPercent) || 65));
      const extra = Math.max(0, Number(state.form.extraKwhPerM3) || 0);
      const rate = Math.max(0, Number(state.form.electricityTLPerKwh) || 0);
      const pumpKwh = (9.81 * h) / (3600 * (eff / 100));
      const totalKwh = pumpKwh + extra;
      const costPerM3 = totalKwh * rate;
      const totalTL = (Number(state.form.producedM3) || 0) * costPerM3;
      return { totalKwh, costPerM3, totalTL };
    }

    function renderCalcTab() {
      const f = state.form;
      const phys = computeLivePhysicsPreview();
      const prod = Number(f.producedM3) || 0;
      const bill = Number(f.billedM3) || 0;
      const liveLossPct = prod > 0 && bill <= prod ? ((prod - bill) / prod) * 100 : null;
      const c = state.costResult;
      const fieldCls = 'w-full rounded-xl border border-line bg-surface-2 px-3 py-2 text-xs text-ink focus:bg-surface focus:border-accent-line';

      return `
        <!-- Hızlı Kontrol Şeridi -->
        <div class="card p-3.5 flex flex-wrap items-center justify-between gap-2.5">
          <div class="flex flex-wrap items-center gap-2">
            <select id="cost-scope" aria-label="Kapsam" class="rounded-full border border-line bg-surface-2 px-3.5 py-1.5 text-xs font-medium text-ink">
              <option value="Manisa Geneli" ${f.scope === 'Manisa Geneli' ? 'selected' : ''}>Manisa Geneli (17 İlçe)</option>
              ${state.districts.map((d) => `<option value="${esc(d.Ad)}" ${f.scope === d.Ad ? 'selected' : ''}>${esc(d.Ad)}</option>`).join('')}
            </select>
            <select id="cost-period" aria-label="Dönem" class="rounded-full border border-line bg-surface-2 px-3.5 py-1.5 text-xs font-medium text-ink">
              <option value="aylik" ${f.periodType === 'aylik' ? 'selected' : ''}>Aylık (30 gün)</option>
              <option value="yillik" ${f.periodType === 'yillik' ? 'selected' : ''}>Yıllık (365 gün)</option>
            </select>
            <button type="button" id="cost-import-district"
              class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-accent-line bg-accent-soft text-accent text-xs font-semibold cursor-pointer hover:opacity-90">
              <i data-lucide="download" class="w-3.5 h-3.5"></i>
              <span>Hacmi Aktar</span>
            </button>
          </div>
          <div class="flex items-center gap-2">
            <button type="button" id="cost-load-demo"
              class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-warn-line bg-warn-soft text-warn text-xs font-semibold cursor-pointer hover:opacity-90">
              <i data-lucide="flask-conical" class="w-3.5 h-3.5"></i>
              <span>Varsayımsal Test Verisi</span>
            </button>
            <button type="button" id="cost-reset-btn"
              class="px-3 py-1.5 rounded-full border border-line bg-surface-2 hover:bg-muted text-xs font-medium text-ink-2 cursor-pointer">
              Sıfırla
            </button>
          </div>
        </div>

        <div class="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          <!-- SOL SÜTUN: Sade 3 Adımlı Form -->
          <form id="cost-main-form" class="xl:col-span-5 space-y-4">
            <!-- Adım 1: Su Miktarı -->
            <div class="card p-5 space-y-3.5">
              <div class="flex items-center justify-between">
                <span class="text-xs font-bold uppercase tracking-wide text-accent">Adım 1 · Su Hacmi</span>
                ${liveLossPct === null
                  ? '<span class="rounded-full bg-bad-soft text-bad px-2.5 py-0.5 text-[11px] font-semibold">Faturalanan ≤ Üretilen olmalı</span>'
                  : `<span class="rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${liveLossPct <= 25 ? 'bg-ok-soft text-ok' : 'bg-warn-soft text-warn'}">Kayıp: %${fmtNum(liveLossPct, 1)}</span>`
                }
              </div>
              <div class="grid grid-cols-2 gap-3">
                <div>
                  <label for="cost-produced" class="block text-xs font-medium text-ink-2 mb-1">Üretilen Su (m³)</label>
                  <input id="cost-produced" type="number" min="1" step="any" value="${numInputVal(f.producedM3)}" placeholder="0" class="${fieldCls}" />
                </div>
                <div>
                  <label for="cost-billed" class="block text-xs font-medium text-ink-2 mb-1">Faturalanan Su (m³)</label>
                  <input id="cost-billed" type="number" min="1" step="any" value="${numInputVal(f.billedM3)}" placeholder="0" class="${fieldCls}" />
                </div>
                <div class="col-span-2">
                  <div class="flex items-center justify-between text-[11px] text-ink-2 mb-1">
                    <span>IWA Kayıp Kırılımı — Fiziki Kayıp Payı:</span>
                    <strong class="text-accent">%${f.physicalLossSharePercent} Fiziki / %${100 - f.physicalLossSharePercent} İdari</strong>
                  </div>
                  <input id="cost-phys-share" aria-label="Fiziksel kayıp payı (%)" type="range" min="20" max="100" step="5" value="${f.physicalLossSharePercent}" class="w-full" />
                </div>
              </div>
            </div>

            <!-- Adım 2: Elektrik ve Sondaj -->
            <div class="card p-5 space-y-3.5">
              <div class="flex items-center justify-between gap-2">
                <span class="text-xs font-bold uppercase tracking-wide text-accent">Adım 2 · Çıkarma & Elektrik</span>
                <div class="inline-flex p-0.5 rounded-full border border-line bg-surface-2">
                  <button type="button" data-energy-mode="fizik"
                    class="px-2.5 py-1 rounded-full text-[11px] font-semibold cursor-pointer ${f.energyMode === 'fizik' ? 'bg-accent-solid text-white' : 'text-ink-3'}">Sondaj Fiziği</button>
                  <button type="button" data-energy-mode="fatura"
                    class="px-2.5 py-1 rounded-full text-[11px] font-semibold cursor-pointer ${f.energyMode === 'fatura' ? 'bg-accent-solid text-white' : 'text-ink-3'}">Direkt Fatura</button>
                </div>
              </div>

              ${f.energyMode === 'fizik' ? `
                <div class="grid grid-cols-2 gap-3">
                  <div>
                    <label for="cost-head" class="block text-xs font-medium text-ink-2 mb-1">Basma Yüksekliği (m)</label>
                    <input id="cost-head" type="number" min="0" step="1" value="${numInputVal(f.headMeters)}" placeholder="250" class="${fieldCls}" />
                    <p class="text-[10px] text-ink-3 mt-1">Manisa ort: 250–300 m</p>
                  </div>
                  <div>
                    <label for="cost-eff" class="block text-xs font-medium text-ink-2 mb-1">Pompa Verimi (%)</label>
                    <input id="cost-eff" type="number" min="10" max="100" step="1" value="${numInputVal(f.efficiencyPercent)}" placeholder="65" class="${fieldCls}" />
                    <p class="text-[10px] text-ink-3 mt-1">Tipik aralık: %55–70</p>
                  </div>
                  <div>
                    <label for="cost-elec-rate" class="block text-xs font-medium text-ink-2 mb-1">Elektrik (TL/kWh)</label>
                    <input id="cost-elec-rate" type="number" min="0" step="0.01" value="${numInputVal(f.electricityTLPerKwh)}" placeholder="0" class="${fieldCls}" />
                    <p class="text-[10px] text-ink-3 mt-1">EPDK 2026: ~4,81 Sanayi</p>
                  </div>
                  <div>
                    <label for="cost-extra-kwh" class="block text-xs font-medium text-ink-2 mb-1">Arıtma Ek (kWh/m³)</label>
                    <input id="cost-extra-kwh" type="number" min="0" step="0.01" value="${numInputVal(f.extraKwhPerM3)}" placeholder="0" class="${fieldCls}" />
                    <p class="text-[10px] text-ink-3 mt-1">Yoksa boş bırakın</p>
                  </div>
                </div>
                <div class="rounded-xl bg-accent-soft border border-accent-line px-3.5 py-2.5 flex items-center justify-between text-xs">
                  <span class="text-ink-2">Hesaplanan enerji: <strong class="text-accent">${fmtNum(phys.totalKwh, 3)} kWh/m³</strong></span>
                  <strong class="text-ink">${fmtTL(phys.costPerM3)} / m³</strong>
                </div>
              ` : `
                <div>
                  <label for="cost-energy-tl" class="block text-xs font-medium text-ink-2 mb-1">Dönem Elektrik Faturası Toplamı (TL)</label>
                  <input id="cost-energy-tl" type="number" min="0" step="any" value="${numInputVal(f.energyExpenseTL)}" placeholder="0" class="${fieldCls}" />
                  <p class="text-[10px] text-ink-3 mt-1">Sondaj kuyuları + arıtma + terfi toplam elektrik gideri</p>
                </div>
              `}
            </div>

            <!-- Adım 3: 2560 Md. 23 Gider Kalemleri -->
            <div class="card p-5 space-y-3.5">
              <span class="block text-xs font-bold uppercase tracking-wide text-accent">Adım 3 · 2560 Md. 23 İşletme Giderleri (TL)</span>
              <div class="grid grid-cols-2 gap-3">
                <div>
                  <label for="cost-personnel" class="block text-xs font-medium text-ink-2 mb-1">Personel</label>
                  <input id="cost-personnel" type="number" min="0" step="any" value="${numInputVal(f.personnelTL)}" placeholder="0" class="${fieldCls}" />
                </div>
                <div>
                  <label for="cost-chemical" class="block text-xs font-medium text-ink-2 mb-1">İçme Suyu Arıtma</label>
                  <input id="cost-chemical" type="number" min="0" step="any" value="${numInputVal(f.chemicalTL)}" placeholder="0" class="${fieldCls}" />
                </div>
                <div>
                  <label for="cost-wastewater" class="block text-xs font-medium text-ink-2 mb-1">Atıksu &amp; Kanalizasyon</label>
                  <input id="cost-wastewater" type="number" min="0" step="any" value="${numInputVal(f.wastewaterTL)}" placeholder="0" class="${fieldCls}" />
                </div>
                <div>
                  <label for="cost-maintenance" class="block text-xs font-medium text-ink-2 mb-1">Bakım &amp; Sondaj</label>
                  <input id="cost-maintenance" type="number" min="0" step="any" value="${numInputVal(f.maintenanceTL)}" placeholder="0" class="${fieldCls}" />
                </div>
                <div>
                  <label for="cost-depreciation" class="block text-xs font-medium text-ink-2 mb-1">Amortisman &amp; Faiz</label>
                  <input id="cost-depreciation" type="number" min="0" step="any" value="${numInputVal(f.depreciationTL)}" placeholder="0" class="${fieldCls}" />
                </div>
                <div>
                  <label for="cost-other" class="block text-xs font-medium text-ink-2 mb-1">Diğer Yönetim</label>
                  <input id="cost-other" type="number" min="0" step="any" value="${numInputVal(f.otherTL)}" placeholder="0" class="${fieldCls}" />
                </div>
              </div>

              <!-- İsteğe Bağlı: Kâr & Satış Kıyas -->
              <div class="pt-2 border-t border-line">
                <button type="button" id="cost-toggle-opt" class="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-2 hover:text-accent cursor-pointer">
                  <i data-lucide="${state.showOptional ? 'chevron-up' : 'chevron-down'}" class="w-3.5 h-3.5"></i>
                  <span>Kâr Payı ve Mevcut Satış Fiyatı Kıyas (İsteğe Bağlı)</span>
                </button>
                ${state.showOptional ? `
                  <div class="grid grid-cols-2 gap-3 mt-3 animate-fade-in">
                    <div>
                      <label for="cost-profit" class="block text-xs font-medium text-ink-2 mb-1">Kâr / Yatırım Payı (%)</label>
                      <input id="cost-profit" type="number" min="0" max="100" step="0.5" value="${numInputVal(f.profitMarginPercent)}" placeholder="0" class="${fieldCls}" />
                    </div>
                    <div>
                      <label for="cost-sale-price" class="block text-xs font-medium text-ink-2 mb-1">Ort. Satış Fiyatı (TL/m³)</label>
                      <input id="cost-sale-price" type="number" min="0" step="0.01" value="${numInputVal(f.avgSalePriceTLPerM3)}" placeholder="0" class="${fieldCls}" />
                    </div>
                  </div>
                ` : ''}
              </div>

              <button type="submit" ${state.calculating ? 'disabled' : ''}
                class="w-full inline-flex items-center justify-center gap-2 py-3 rounded-xl bg-accent-solid bg-accent-solid-hover text-white text-sm font-semibold shadow-soft cursor-pointer transition-all">
                <i data-lucide="calculator" class="w-4 h-4"></i>
                <span>${state.calculating ? 'Hesaplanıyor…' : 'Birim Maliyeti Hesapla'}</span>
              </button>
            </div>
          </form>

          <!-- SAĞ SÜTUN: Ferah Karar Özeti -->
          <div class="xl:col-span-7 space-y-4">
            ${!c ? `
              <div class="card p-10 sm:p-14 text-center space-y-4">
                <div class="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-accent-soft text-accent">
                  <i data-lucide="bar-chart-3" class="w-7 h-7"></i>
                </div>
                <div class="space-y-1.5 max-w-md mx-auto">
                  <h3 class="font-display text-xl font-semibold text-ink">Maliyet Analizine Hazır</h3>
                  <p class="text-xs sm:text-sm text-ink-3 leading-relaxed">
                    Sol taraftaki 3 adımı doldurup <strong>Birim Maliyeti Hesapla</strong> butonuna basın.
                    İsterseniz üstteki <em>Varsayımsal Test Verisi</em> ile anında örnek bir senaryoyu inceleyebilirsiniz.
                  </p>
                </div>
              </div>
            ` : `
              <!-- 3 Temiz Büyük KPI -->
              <div class="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div class="card p-5 border-bad-line bg-bad-soft">
                  <p class="text-xs font-semibold text-bad">Faturalanan 1 m³ Maliyet</p>
                  <p class="font-display text-2xl sm:text-3xl font-bold text-bad mt-1.5">${fmtTL(c.unitCostBilledTL)}</p>
                  <p class="text-[11px] text-ink-2 mt-1.5">Üretilen: <strong>${fmtTL(c.unitCostProducedTL)}</strong> · Kayıp: +${fmtTL(c.lossBurdenPerBilledM3TL)}</p>
                </div>
                <div class="card p-5 border-accent-line bg-accent-soft">
                  <p class="text-xs font-semibold text-accent">Başabaş Tarife Tabanı</p>
                  <p class="font-display text-2xl sm:text-3xl font-bold text-accent mt-1.5">${fmtTL(c.breakEvenTariffTL)}</p>
                  <p class="text-[11px] text-ink-2 mt-1.5">%1 Çevre Katkı Payı + %${fmtNum(c.profitMarginPercent, 0)} kâr dahil</p>
                </div>
                <div class="card p-5 ${c.volumes.meets2028Target ? 'border-ok-line bg-ok-soft' : 'border-warn-line bg-warn-soft'}">
                  <p class="text-xs font-semibold ${c.volumes.meets2028Target ? 'text-ok' : 'text-warn'}">2028 (%25) Hedef Etkisi</p>
                  <p class="font-display text-2xl sm:text-3xl font-bold ${c.volumes.meets2028Target ? 'text-ok' : 'text-warn'} mt-1.5">
                    ${c.volumes.meets2028Target ? 'Uygun' : fmtTL(c.target2028Simulation.potentialEnergySavingsTL, 0)}
                  </p>
                  <p class="text-[11px] text-ink-2 mt-1.5">
                    ${c.volumes.meets2028Target ? 'Kayıp yönetmelik sınırında' : fmtNum(c.target2028Simulation.avoidableProductionM3, 0) + ' m³ enerji tasarrufu'}
                  </p>
                </div>
              </div>

              ${c.revenueComparison ? `
                <div class="card p-4 ${c.revenueComparison.isSubsidized ? 'border-warn-line bg-warn-soft' : 'border-ok-line bg-ok-soft'} flex flex-wrap items-center justify-between gap-3">
                  <div class="text-xs space-y-0.5">
                    <div class="font-semibold ${c.revenueComparison.isSubsidized ? 'text-warn' : 'text-ok'}">
                      ${c.revenueComparison.isSubsidized ? 'Maliyet Altında Satış (Belediye Sübvansiyonu)' : 'Maliyet Karşılanıyor (Bütçe Fazlası)'}
                    </div>
                    <div class="text-ink-2">
                      Net Satış (%1 ÇKP sonrası): <strong>${fmtTL(c.revenueComparison.netUnitRevenueTL)}/m³</strong> · Karşılama Oranı: <strong>%${fmtNum(c.revenueComparison.costRecoveryPercent, 1)}</strong>
                    </div>
                  </div>
                  <div class="text-right">
                    <div class="text-base font-bold ${c.revenueComparison.isSubsidized ? 'text-warn' : 'text-ok'}">${c.revenueComparison.unitMarginTL >= 0 ? '+' : ''}${fmtTL(c.revenueComparison.unitMarginTL)} / m³</div>
                    <div class="text-[11px] text-ink-2">Dönem Farkı: ${c.revenueComparison.totalMarginTL >= 0 ? '+' : ''}${fmtTL(c.revenueComparison.totalMarginTL, 0)}</div>
                  </div>
                </div>
              ` : ''}

              <!-- Grafikler / Detaylı Tablo Geçiş Kartı -->
              <div class="card p-5 space-y-4">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <div class="inline-flex p-1 rounded-full border border-line bg-surface-2">
                    <button type="button" data-res-tab="charts"
                      class="px-3.5 py-1 rounded-full text-xs font-semibold cursor-pointer ${state.resultTab === 'charts' ? 'bg-surface text-ink shadow-soft' : 'text-ink-3'}">Grafikler</button>
                    <button type="button" data-res-tab="table"
                      class="px-3.5 py-1 rounded-full text-xs font-semibold cursor-pointer ${state.resultTab === 'table' ? 'bg-surface text-ink shadow-soft' : 'text-ink-3'}">Gider Dökümü</button>
                  </div>
                  <div class="flex items-center gap-1.5">
                    <button type="button" id="cost-export-csv" class="px-3 py-1.5 rounded-full border border-line bg-surface-2 hover:bg-muted text-xs font-semibold text-ink cursor-pointer">CSV</button>
                    <button type="button" id="cost-print-btn" class="px-3 py-1.5 rounded-full border border-line bg-surface-2 hover:bg-muted text-xs font-semibold text-ink cursor-pointer">Yazdır</button>
                  </div>
                </div>

                ${state.resultTab === 'charts' ? `
                  <div class="grid grid-cols-1 md:grid-cols-2 gap-5 pt-1">
                    <div>
                      <p class="text-xs font-semibold text-ink-2 mb-2">Gider Kalemleri Dağılımı</p>
                      <div class="h-56 relative"><canvas id="cost-donut-chart"></canvas></div>
                    </div>
                    <div>
                      <p class="text-xs font-semibold text-ink-2 mb-2">Birim Maliyet Kıyaslaması (TL/m³)</p>
                      <div class="h-56 relative"><canvas id="cost-bar-chart"></canvas></div>
                    </div>
                  </div>
                ` : `
                  <div class="overflow-x-auto">
                    <table class="w-full text-xs">
                      <thead>
                        <tr class="border-b border-line text-ink-3 text-left">
                          <th class="py-2 pr-2">Gider Kalemi</th>
                          <th class="py-2 px-2 text-right">Toplam (TL)</th>
                          <th class="py-2 px-2 text-right">Pay</th>
                          <th class="py-2 px-2 text-right">Üretilen / m³</th>
                          <th class="py-2 pl-2 text-right">Faturalanan / m³</th>
                        </tr>
                      </thead>
                      <tbody class="divide-y divide-line">
                        ${Object.values(c.breakdown).map((row) => `
                          <tr>
                            <td class="py-2 pr-2 font-medium text-ink">${esc(row.label)}</td>
                            <td class="py-2 px-2 text-right text-ink-2">${fmtTL(row.amountTL, 0)}</td>
                            <td class="py-2 px-2 text-right text-ink-3">%${fmtNum(row.sharePercent, 1)}</td>
                            <td class="py-2 px-2 text-right text-ink-2">${fmtTL(row.perProducedM3TL)}</td>
                            <td class="py-2 pl-2 text-right font-semibold text-ink">${fmtTL(row.perBilledM3TL)}</td>
                          </tr>
                        `).join('')}
                        <tr class="bg-surface-2 font-semibold">
                          <td class="py-2.5 pr-2 text-ink">TOPLAM</td>
                          <td class="py-2.5 px-2 text-right text-ink">${fmtTL(c.totalExpenseTL, 0)}</td>
                          <td class="py-2.5 px-2 text-right text-ink">%100</td>
                          <td class="py-2.5 px-2 text-right text-ink">${fmtTL(c.unitCostProducedTL)}</td>
                          <td class="py-2.5 pl-2 text-right text-bad">${fmtTL(c.unitCostBilledTL)}</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                `}
              </div>

              <!-- Sade Senaryo Kaydetme Barı -->
              <div class="card p-4 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                <input id="cost-name" aria-label="Senaryo adı" type="text" value="${esc(f.name)}" placeholder="Senaryo adı (örn. Aralık 2026 MASKİ Kesin Hesap)"
                  class="flex-1 rounded-xl border border-line bg-surface-2 px-3.5 py-2 text-xs text-ink focus:bg-surface" />
                <input id="cost-source-note" aria-label="Kaynak notu" type="text" value="${esc(f.sourceNote)}" placeholder="Kaynak notu (opsiyonel)"
                  class="sm:w-56 rounded-xl border border-line bg-surface-2 px-3.5 py-2 text-xs text-ink focus:bg-surface" />
                <button type="button" id="cost-save-btn" ${state.savingScenario ? 'disabled' : ''}
                  class="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-ok-solid hover:opacity-95 text-white text-xs font-semibold cursor-pointer shrink-0">
                  <i data-lucide="save" class="w-3.5 h-3.5"></i>
                  <span>${state.savingScenario ? 'Kaydediliyor…' : 'Geçmişe Kaydet'}</span>
                </button>
              </div>
            `}
          </div>
        </div>
      `;
    }

    function renderTariffTab() {
      const td = state.tariffDraft;
      const br = state.billResult;
      const c = state.costResult;
      if (!td) return '';
      const fieldCls = 'w-full rounded-xl border border-line bg-surface-2 px-3 py-2 text-xs text-ink focus:bg-surface';

      return `
        <div class="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div class="lg:col-span-7 card p-5 space-y-4">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 class="text-sm font-semibold text-ink">Merkezi Tarife Tablosu</h3>
                <p class="text-xs text-ink-3">Genel Kurul kararındaki kademe birim fiyatlarını tek yerden güncelleyin.</p>
              </div>
              <div class="inline-flex p-1 rounded-full border border-line bg-surface-2">
                ${['mesken', 'isyeri', 'kirsal'].map((g) => `
                  <button type="button" data-tariff-group="${g}"
                    class="px-3 py-1 rounded-full text-xs font-semibold cursor-pointer ${state.bill.group === g ? 'bg-accent-solid text-white' : 'text-ink-3 hover:text-ink'}">
                    ${g === 'mesken' ? 'Mesken' : g === 'isyeri' ? 'İşyeri' : 'Kırsal'}
                  </button>
                `).join('')}
              </div>
            </div>

            <div class="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div>
                <label for="tar-k1s" class="block text-xs text-ink-2 mb-1">1. Kademe Sınırı (m³)</label>
                <input id="tar-k1s" type="number" min="1" step="0.5" value="${td.kademe1Sinir}" class="${fieldCls}" />
              </div>
              <div>
                <label for="tar-k2s" class="block text-xs text-ink-2 mb-1">2. Kademe Sınırı (m³)</label>
                <input id="tar-k2s" type="number" min="2" step="0.5" value="${td.kademe2Sinir}" class="${fieldCls}" />
              </div>
              <div>
                <label for="tar-mode" class="block text-xs text-ink-2 mb-1">Kademe Mantığı</label>
                <select id="tar-mode" class="${fieldCls}">
                  <option value="dilimli" ${td.kademeModu === 'dilimli' ? 'selected' : ''}>Dilimli (Kademeli)</option>
                  <option value="tek_kademe" ${td.kademeModu === 'tek_kademe' ? 'selected' : ''}>Tek Kademe</option>
                </select>
              </div>
              <div>
                <label for="tar-k1p" class="block text-xs text-ink-2 mb-1">1. Kademe Fiyat (TL/m³)</label>
                <input id="tar-k1p" type="number" min="0" step="0.01" value="${numInputVal(td.kademe1Fiyat)}" placeholder="0" class="${fieldCls}" />
              </div>
              <div>
                <label for="tar-k2p" class="block text-xs text-ink-2 mb-1">2. Kademe Fiyat (TL/m³)</label>
                <input id="tar-k2p" type="number" min="0" step="0.01" value="${numInputVal(td.kademe2Fiyat)}" placeholder="0" class="${fieldCls}" />
              </div>
              <div>
                <label for="tar-k3p" class="block text-xs text-ink-2 mb-1">3. Kademe Fiyat (TL/m³)</label>
                <input id="tar-k3p" type="number" min="0" step="0.01" value="${numInputVal(td.kademe3Fiyat)}" placeholder="0" class="${fieldCls}" />
              </div>
              <div>
                <label for="tar-atiksu" class="block text-xs text-ink-2 mb-1">Atıksu Oranı (%)</label>
                <input id="tar-atiksu" type="number" min="0" max="200" step="1" value="${numInputVal(Math.round(td.atiksuOrani * 10000) / 100)}" placeholder="50" class="${fieldCls}" />
              </div>
              <div>
                <label for="tar-ctv" class="block text-xs text-ink-2 mb-1">ÇTV (TL/m³ · Konut 4 TL)</label>
                <input id="tar-ctv" type="number" min="0" step="0.1" value="${state.bill.group === 'isyeri' ? '' : numInputVal(td.ctvBirim)}" placeholder="${state.bill.group === 'isyeri' ? '0' : '4'}" ${state.bill.group === 'isyeri' ? 'disabled' : ''} class="${fieldCls}" />
              </div>
              <div class="grid grid-cols-2 gap-2">
                <div>
                  <label for="tar-sukdv" class="block text-xs text-ink-2 mb-1">Su KDV (%)</label>
                  <input id="tar-sukdv" type="number" min="0" max="50" step="1" value="${numInputVal(Math.round(td.suKdvOrani * 10000) / 100)}" placeholder="1" class="${fieldCls}" />
                </div>
                <div>
                  <label for="tar-atkdv" class="block text-xs text-ink-2 mb-1">Atıksu KDV (%)</label>
                  <input id="tar-atkdv" type="number" min="0" max="50" step="1" value="${numInputVal(Math.round(td.atiksuKdvOrani * 10000) / 100)}" placeholder="10" class="${fieldCls}" />
                </div>
              </div>
            </div>

            <div class="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-line">
              <p class="text-[11px] text-ink-3">${esc(td.kaynakNotu || 'Faturadan teyit ederek güncelleyin.')}</p>
              ${isAdminUser ? `
                <button type="button" id="tar-save-btn" ${state.savingTariff ? 'disabled' : ''}
                  class="px-4 py-2 rounded-xl bg-accent-solid bg-accent-solid-hover text-white text-xs font-semibold cursor-pointer">
                  ${state.savingTariff ? 'Kaydediliyor…' : 'Tarifeyi Kaydet'}
                </button>
              ` : `
                <span class="px-3 py-1.5 rounded-full bg-warn-soft border border-warn-line text-[11px] font-semibold text-warn">
                  Tarife kaydetme yalnızca Sistem Yöneticisi (admin) yetkisindedir
                </span>
              `}
            </div>
          </div>

          <div class="lg:col-span-5 card p-5 space-y-4">
            <div>
              <h3 class="text-sm font-semibold text-ink">Abone Fatura & Maliyet Kıyaslama</h3>
              <p class="text-xs text-ink-3">Örnek bir aboneden gelen net geliri, üretim maliyetinizle karşılaştırın.</p>
            </div>
            <div class="grid grid-cols-2 gap-3">
              <div>
                <label for="bill-cons" class="block text-xs text-ink-2 mb-1">Tüketim (m³)</label>
                <input id="bill-cons" type="number" min="0" step="0.5" value="${state.bill.consumptionM3}" class="${fieldCls}" />
              </div>
              <div>
                <label for="bill-days" class="block text-xs text-ink-2 mb-1">Okuma Süresi (gün)</label>
                <input id="bill-days" type="number" min="1" max="365" step="1" value="${state.bill.readingDays}" class="${fieldCls}" />
              </div>
            </div>
            <label class="flex items-center gap-2 text-xs text-ink-2 cursor-pointer">
              <input id="bill-prorate" type="checkbox" ${state.bill.prorateOver30Days ? 'checked' : ''} />
              <span>30 gün üstünde kademeyi günlük genişlet (Sayıştay 2019)</span>
            </label>
            <button type="button" id="bill-calc-btn" class="w-full py-2.5 rounded-xl bg-accent-solid text-white text-xs font-semibold cursor-pointer">Faturayı Hesapla ve Kıyasla</button>

            ${br ? `
              ${(Number(td.kademe1Fiyat) === 0 && Number(td.kademe2Fiyat) === 0 && Number(td.kademe3Fiyat) === 0) ? `
                <div class="rounded-xl border border-warn-line bg-warn-soft px-3 py-2 text-[11px] text-warn">
                  Sol taraftaki 1., 2. ve 3. kademe fiyatları <strong>0 TL</strong> olduğu için su bedeli ve idare geliri 0 görünüyor.
                </div>
              ` : ''}
              ${(c && c.unitCostBilledTL > 1000) ? `
                <div class="rounded-xl border border-bad-line bg-bad-soft px-3 py-2 text-[11px] text-bad">
                  <strong>Dikkat:</strong> "Maliyet Hesapla" sekmesinde 1 m³ maliyet <strong>${fmtTL(c.unitCostBilledTL)}</strong> görünüyor. Üretilen/Faturalanan m³ hacmini kontrol edin.
                </div>
              ` : ''}
              <div class="rounded-2xl border border-line bg-surface-2 p-4 text-xs space-y-2">
                <div class="flex justify-between"><span class="text-ink-3">Su Bedeli</span><strong>${fmtTL(br.waterTL)}</strong></div>
                <div class="flex justify-between"><span class="text-ink-3">Atıksu Bedeli</span><strong>${fmtTL(br.wastewaterTL)}</strong></div>
                <div class="flex justify-between"><span class="text-ink-3">ÇTV (Konut)</span><strong>${fmtTL(br.ctvTL)}</strong></div>
                <div class="flex justify-between"><span class="text-ink-3">KDV (Su + Atıksu)</span><strong>${fmtTL(br.waterVatTL + br.wastewaterVatTL)}</strong></div>
                <div class="flex justify-between border-t border-line pt-2 text-sm">
                  <span class="font-semibold text-ink">Abone Toplam Fatura</span>
                  <strong class="text-accent">${fmtTL(br.totalBillTL)}</strong>
                </div>
                <div class="border-t border-line pt-2 space-y-1 text-ink-2">
                  <div class="flex justify-between"><span>İdare Net Geliri (%1 ÇKP sonrası)</span><strong>${fmtTL(br.utilityView.netUtilityRevenueTL)}</strong></div>
                  ${c ? `
                    <div class="flex justify-between"><span>Üretim Maliyeti (${fmtNum(br.consumptionM3, 1)} m³ × ${fmtTL(c.unitCostBilledTL)})</span><strong>${fmtTL(br.utilityView.estimatedProductionCostTL)}</strong></div>
                    <div class="flex justify-between">
                      <span>İdare Net Farkı</span>
                      <strong class="${br.utilityView.isSubsidized ? 'text-warn' : 'text-ok'}">${br.utilityView.utilityMarginTL >= 0 ? '+' : ''}${fmtTL(br.utilityView.utilityMarginTL)}</strong>
                    </div>
                  ` : ''}
                </div>
              </div>
            ` : ''}
          </div>
        </div>
      `;
    }

    function renderScenariosTab() {
      return `
        <div class="card p-5 space-y-4">
          <div class="flex items-center justify-between">
            <div>
              <h3 class="text-sm font-semibold text-ink">Kayıtlı Maliyet Senaryoları</h3>
              <p class="text-xs text-ink-3">Geçmiş dönem hesaplarınızı tek tıkla yükleyip karşılaştırabilirsiniz.</p>
            </div>
            <span class="rounded-full bg-surface-2 border border-line px-3 py-1 text-xs font-semibold text-ink-2">${state.scenarios.length} kayıt</span>
          </div>
          ${!state.scenarios.length ? `
            <div class="py-10 text-center text-xs text-ink-3">Henüz kaydedilmiş maliyet senaryosu yok. Hesaplama sekmesinden yeni bir senaryo kaydedebilirsiniz.</div>
          ` : `
            <div class="overflow-x-auto">
              <table class="w-full text-xs">
                <thead>
                  <tr class="border-b border-line text-ink-3 text-left">
                    <th class="py-2 pr-2">Senaryo</th>
                    <th class="py-2 px-2">Kapsam</th>
                    <th class="py-2 px-2 text-right">Kayıp</th>
                    <th class="py-2 px-2 text-right">Üretilen</th>
                    <th class="py-2 px-2 text-right">Faturalanan</th>
                    <th class="py-2 px-2 text-right">Başabaş</th>
                    <th class="py-2 pl-2 text-right">İşlem</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-line">
                  ${state.scenarios.map((s) => {
                    const r = s.result || {};
                    const loss = r.volumes ? r.volumes.lossPercent : 0;
                    return `
                      <tr>
                        <td class="py-2.5 pr-2">
                          <div class="font-semibold text-ink">${esc(s.name)}</div>
                          <div class="text-[11px] text-ink-3">${esc(s.createdBy)} · ${(s.createdAt || '').slice(0, 16).replace('T', ' ')}</div>
                        </td>
                        <td class="py-2.5 px-2 text-ink-2">${esc(s.scope)} · ${s.periodType === 'yillik' ? 'Yıllık' : 'Aylık'}</td>
                        <td class="py-2.5 px-2 text-right font-semibold ${loss <= 25 ? 'text-ok' : 'text-warn'}">%${fmtNum(loss, 1)}</td>
                        <td class="py-2.5 px-2 text-right text-ink-2">${fmtTL(r.unitCostProducedTL || 0)}</td>
                        <td class="py-2.5 px-2 text-right font-semibold text-bad">${fmtTL(r.unitCostBilledTL || 0)}</td>
                        <td class="py-2.5 px-2 text-right font-semibold text-accent">${fmtTL(r.breakEvenTariffTL || 0)}</td>
                        <td class="py-2.5 pl-2 text-right whitespace-nowrap space-x-1">
                          <button type="button" data-load-scen="${s.id}" class="px-2.5 py-1 rounded-full border border-line bg-surface-2 hover:bg-muted text-xs font-medium text-ink cursor-pointer">Yükle</button>
                          <button type="button" data-del-scen="${s.id}" class="px-2.5 py-1 rounded-full border border-bad-line bg-bad-soft text-xs font-medium text-bad cursor-pointer">Sil</button>
                        </td>
                      </tr>
                    `;
                  }).join('')}
                </tbody>
              </table>
            </div>
          `}
        </div>
      `;
    }

    function renderRefsTab() {
      return `
        <div class="card p-5 space-y-4">
          <div>
            <h3 class="text-sm font-semibold text-ink">Kullanılan Yasal Dayanaklar ve Fiziksel Formüller</h3>
            <p class="text-xs text-ink-3">Bu ekrandaki tüm sabit oranlar ve formüller yalnızca resmi mevzuat ve mühendislik fiziğine dayanır.</p>
          </div>
          <div class="rounded-2xl border border-accent-line bg-accent-soft p-4 text-xs space-y-1.5 text-ink-2">
            <div><strong>Sondaj Pompaj Enerjisi:</strong> <code class="font-mono text-ink">E = (9.81 × H) / (3600 × η)</code> (kWh/m³)</div>
            <div><strong>Faturalanan Gerçek Maliyet:</strong> <code class="font-mono text-ink">M_faturalanan = Toplam Gider / Faturalanan m³ = M_üretilen / (1 − Kayıp Oranı)</code></div>
            <div><strong>Başabaş Net Tarife Tabanı:</strong> <code class="font-mono text-ink">P_başabaş = M_faturalanan × (1 + Kâr) / 0,99</code> (%1 Çevre Katkı Payı dahil)</div>
          </div>
          <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
            ${state.references.map((ref) => `
              <div class="rounded-2xl border border-line bg-surface-2 p-4 text-xs">
                <div class="font-semibold text-ink">${esc(ref.title)}</div>
                <p class="text-ink-2 mt-1.5 leading-relaxed">${esc(ref.summary)}</p>
              </div>
            `).join('')}
          </div>
        </div>
      `;
    }

    function draw() {
      if (donutChart) { donutChart.destroy(); donutChart = null; }
      if (barChart) { barChart.destroy(); barChart = null; }

      const subTabs = [
        { id: 'calc', label: 'Maliyet Hesapla', icon: 'calculator' },
        { id: 'tariff', label: 'Tarife & Fatura', icon: 'receipt' },
        { id: 'scenarios', label: `Kayıtlı (${state.scenarios.length})`, icon: 'folder-clock' },
        { id: 'refs', label: 'Resmi Dayanaklar', icon: 'book-open' },
      ];

      container.innerHTML = `
        <div class="space-y-4 animate-fade-in">
          <!-- Sade Üst Başlık ve 4 Düzenli Alt Sekme -->
          <div class="card p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div class="flex items-center gap-3">
              <div class="flex h-11 w-11 items-center justify-center rounded-2xl bg-accent-soft border border-accent-line text-accent shrink-0">
                <i data-lucide="calculator" class="w-5 h-5"></i>
              </div>
              <div>
                <div class="flex flex-wrap items-center gap-2">
                  <h2 class="font-display text-lg sm:text-xl font-semibold text-ink">Su Maliyeti Hesaplama</h2>
                  <span class="rounded-full bg-accent-soft border border-accent-line px-2.5 py-0.5 text-[11px] font-semibold text-accent">Belediye Özel</span>
                </div>
                <p class="text-xs text-ink-3 mt-0.5">2560 Md. 23, hidrolik pompa fiziği ve resmi kayıp-kaçak hedeflerine göre birim maliyet analizi.</p>
              </div>
            </div>

            <div data-tab-strip class="cost-tabs flex items-center gap-1 p-1 rounded-full border border-line bg-surface-2 overflow-x-auto no-scrollbar">
              ${subTabs.map((t) => `
                <button type="button" data-cost-tab="${t.id}"
                  class="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
                    state.viewTab === t.id ? 'bg-accent-solid text-white shadow-soft' : 'text-ink-2 hover:text-ink hover:bg-surface'
                  }">
                  <i data-lucide="${t.icon}" class="w-3.5 h-3.5"></i>
                  <span>${t.label}</span>
                </button>
              `).join('')}
            </div>
          </div>

          ${state.usingDemoData && state.viewTab === 'calc' ? `
            <div class="rounded-2xl border border-warn-line bg-warn-soft px-4 py-2.5 text-xs text-warn flex items-center gap-2">
              <i data-lucide="alert-triangle" class="w-4 h-4 shrink-0"></i>
              <span><strong>Varsayımsal Test Verisi:</strong> Gider tutarları deneme amaçlıdır, resmi MASKİ muhasebe verisi değildir.</span>
            </div>
          ` : ''}

          ${state.msg ? `<div class="rounded-2xl border border-ok-line bg-ok-soft px-4 py-2.5 text-xs text-ok flex items-center justify-between"><span>${esc(state.msg)}</span><button type="button" id="cost-close-msg" class="underline cursor-pointer">Kapat</button></div>` : ''}
          ${state.err ? `<div class="rounded-2xl border border-bad-line bg-bad-soft px-4 py-2.5 text-xs text-bad flex items-center justify-between"><span>${esc(state.err)}</span><button type="button" id="cost-close-err" class="underline cursor-pointer">Kapat</button></div>` : ''}

          ${state.loading ? '<div class="card p-10 text-center text-xs text-ink-3">Yükleniyor…</div>' : (
            state.viewTab === 'calc' ? renderCalcTab()
              : state.viewTab === 'tariff' ? renderTariffTab()
              : state.viewTab === 'scenarios' ? renderScenariosTab()
              : renderRefsTab()
          )}
        </div>
      `;

      refreshIcons(container);
      bindEvents();
      if (!state.loading && state.costResult) {
        initCharts();
      }
    }

    function bindNumInput(id, setter) {
      const el = document.getElementById(id);
      if (!el) return;
      el.addEventListener('focus', () => {
        if (el.value === '0') el.value = '';
      });
      el.addEventListener('input', (e) => {
        const raw = e.target.value;
        if (/^0+\d/.test(raw)) {
          e.target.value = raw.replace(/^0+(?=\d)/, '');
        }
        setter(e.target.value === '' ? 0 : (Number(e.target.value) || 0));
      });
    }

    function bindEvents() {
      container.querySelectorAll('[data-cost-tab]').forEach((btn) => {
        btn.addEventListener('click', () => {
          state.viewTab = btn.getAttribute('data-cost-tab');
          state.err = '';
          draw();
        });
      });

      container.querySelectorAll('[data-res-tab]').forEach((btn) => {
        btn.addEventListener('click', () => {
          state.resultTab = btn.getAttribute('data-res-tab');
          draw();
        });
      });

      document.getElementById('cost-close-msg')?.addEventListener('click', () => { state.msg = ''; draw(); });
      document.getElementById('cost-close-err')?.addEventListener('click', () => { state.err = ''; draw(); });
      document.getElementById('cost-load-demo')?.addEventListener('click', loadHypotheticalDemo);
      document.getElementById('cost-reset-btn')?.addEventListener('click', resetForm);
      document.getElementById('cost-import-district')?.addEventListener('click', applyDistrictVolume);
      document.getElementById('cost-toggle-opt')?.addEventListener('click', () => { state.showOptional = !state.showOptional; draw(); });

      document.getElementById('cost-period')?.addEventListener('change', (e) => { state.form.periodType = e.target.value; });
      document.getElementById('cost-scope')?.addEventListener('change', (e) => { state.form.scope = e.target.value; });

      bindNumInput('cost-produced', (v) => { state.form.producedM3 = v; state.usingDemoData = false; });
      bindNumInput('cost-billed', (v) => { state.form.billedM3 = v; state.usingDemoData = false; });
      bindNumInput('cost-head', (v) => { state.form.headMeters = v; });
      bindNumInput('cost-eff', (v) => { state.form.efficiencyPercent = v; });
      bindNumInput('cost-elec-rate', (v) => { state.form.electricityTLPerKwh = v; });
      bindNumInput('cost-extra-kwh', (v) => { state.form.extraKwhPerM3 = v; });
      bindNumInput('cost-energy-tl', (v) => { state.form.energyExpenseTL = v; });
      bindNumInput('cost-personnel', (v) => { state.form.personnelTL = v; });
      bindNumInput('cost-chemical', (v) => { state.form.chemicalTL = v; });
      bindNumInput('cost-wastewater', (v) => { state.form.wastewaterTL = v; });
      bindNumInput('cost-maintenance', (v) => { state.form.maintenanceTL = v; });
      bindNumInput('cost-depreciation', (v) => { state.form.depreciationTL = v; });
      bindNumInput('cost-other', (v) => { state.form.otherTL = v; });
      document.getElementById('cost-phys-share')?.addEventListener('input', (e) => {
        state.form.physicalLossSharePercent = Number(e.target.value) || 70;
        draw();
      });
      bindNumInput('cost-profit', (v) => { state.form.profitMarginPercent = v; });
      bindNumInput('cost-sale-price', (v) => { state.form.avgSalePriceTLPerM3 = v; });

      document.getElementById('cost-name')?.addEventListener('input', (e) => { state.form.name = e.target.value; });
      document.getElementById('cost-source-note')?.addEventListener('input', (e) => { state.form.sourceNote = e.target.value; });

      container.querySelectorAll('[data-energy-mode]').forEach((btn) => {
        btn.addEventListener('click', () => {
          state.form.energyMode = btn.getAttribute('data-energy-mode');
          draw();
        });
      });

      document.getElementById('cost-main-form')?.addEventListener('submit', (e) => {
        e.preventDefault();
        runCalculation();
      });
      document.getElementById('cost-save-btn')?.addEventListener('click', saveScenario);
      document.getElementById('cost-export-csv')?.addEventListener('click', exportCostCsv);
      document.getElementById('cost-print-btn')?.addEventListener('click', () => window.print());

      container.querySelectorAll('[data-tariff-group]').forEach((btn) => {
        btn.addEventListener('click', () => {
          state.bill.group = btn.getAttribute('data-tariff-group');
          syncTariffDraft(state.bill.group);
          draw();
        });
      });

      if (state.tariffDraft) {
        bindNumInput('tar-k1s', (v) => { state.tariffDraft.kademe1Sinir = v; });
        bindNumInput('tar-k2s', (v) => { state.tariffDraft.kademe2Sinir = v; });
        bindNumInput('tar-k1p', (v) => { state.tariffDraft.kademe1Fiyat = v; });
        bindNumInput('tar-k2p', (v) => { state.tariffDraft.kademe2Fiyat = v; });
        bindNumInput('tar-k3p', (v) => { state.tariffDraft.kademe3Fiyat = v; });
        bindNumInput('tar-atiksu', (v) => { state.tariffDraft.atiksuOrani = v / 100; });
        bindNumInput('tar-ctv', (v) => { state.tariffDraft.ctvBirim = v; });
        bindNumInput('tar-sukdv', (v) => { state.tariffDraft.suKdvOrani = v / 100; });
        bindNumInput('tar-atkdv', (v) => { state.tariffDraft.atiksuKdvOrani = v / 100; });
        document.getElementById('tar-mode')?.addEventListener('change', (e) => { state.tariffDraft.kademeModu = e.target.value; });
      }
      document.getElementById('tar-save-btn')?.addEventListener('click', saveTariffSettings);

      bindNumInput('bill-cons', (v) => { state.bill.consumptionM3 = v; });
      bindNumInput('bill-days', (v) => { state.bill.readingDays = Math.max(1, Math.round(v)); });
      document.getElementById('bill-prorate')?.addEventListener('change', (e) => { state.bill.prorateOver30Days = e.target.checked; });
      document.getElementById('bill-calc-btn')?.addEventListener('click', runCalculation);

      container.querySelectorAll('[data-load-scen]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = Number(btn.getAttribute('data-load-scen'));
          const found = state.scenarios.find((s) => s.id === id);
          if (found) loadScenarioToForm(found);
        });
      });
      container.querySelectorAll('[data-del-scen]').forEach((btn) => {
        btn.addEventListener('click', () => deleteScenario(Number(btn.getAttribute('data-del-scen'))));
      });
    }

    loadInitial();
  }

  window.SuyumCost = { renderCostModule };
})();
