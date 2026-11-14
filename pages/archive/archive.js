const store = require('../../utils/store');
const M = require('../../utils/metrics');
const { fmtMoney } = require('../../utils/const');
const S = require('../../utils/supps');
const { drugList } = require('../../utils/meds');

// 「档案」：所有回头查的东西——检查报告、健康指标、用药历史、花费
Page({
  data: { supps: [], hasTotals: false, drugsOn: [], members: [], currentId: '', reports: [], reportTotal: 0, metrics: [], drugs: { total: 0, taking: [] }, cost: { total: '0', count: 0 }, year: '' },
  onShow() { this.refresh(); },
  refresh() {
    const mid = store.getCurrentId();
    const groups = store.reportGroups(mid);
    const drugGroups = store.drugHistory(mid);
    const year = String(new Date().getFullYear());
    const cs = store.costStats(mid, year + '-01-01', year + '-12-31');
    this.setData({
      members: store.getMembers(), currentId: mid, year,
      reports: groups.slice(0, 5).map(g => ({ key: g.key, name: g.name, count: g.count, photoCount: g.photoCount, last: g.last })),
      reportTotal: groups.length,
      metrics: M.listMetrics(mid).map(m => {
        const r = M.latest(m.id);
        const g = M.isGroup(m);
        return { id: m.id, name: m.name, group: g, unit: g ? '' : m.unit, value: r ? M.valueText(m, r) : '', when: r ? r.t.slice(5, 10).replace('-', '/') : '', out: r ? M.outOfRange(m, r) : false };
      }),
      drugs: {
        total: drugGroups.length,
        taking: drugGroups.filter(g => g.items[0].status === 'taking').map(g => g.name).slice(0, 6)
      },
      cost: { total: fmtMoney(cs.total), count: cs.count },
      supps: S.list(mid, 'supp').filter(s => s.status !== 'off').map(s => s.name).slice(0, 8),
      hasTotals: S.ingredientTotals(mid).length > 0,
      drugsOn: drugList(mid).filter(d => d.on).slice(0, 6)
    });
  },
  switchMember(e) { store.setCurrent(e.currentTarget.dataset.id); this.refresh(); },
  goReports() { wx.navigateTo({ url: '/pages/reports/reports' }); },
  goReport(e) { wx.navigateTo({ url: '/pages/report/report?key=' + encodeURIComponent(e.currentTarget.dataset.key) }); },
  goMetrics() { wx.navigateTo({ url: '/pages/metrics/metrics' }); },
  goMetric(e) { wx.navigateTo({ url: '/pages/metric/metric?id=' + e.currentTarget.dataset.id }); },
  goDrugs() { wx.navigateTo({ url: '/pages/meds/meds?tab=rx' }); },
  goTotals() { wx.navigateTo({ url: '/pages/nutrients/nutrients' }); },
  suppMore() { if (this.data.hasTotals) this.goTotals(); else wx.navigateTo({ url: '/pages/meds/meds' }); },
  goMeds(e) { const t = e.currentTarget.dataset.tab; wx.navigateTo({ url: '/pages/meds/meds' + (t ? '?tab=' + t : '') }); },
  addSupp() { wx.navigateTo({ url: '/pages/supp-edit/supp-edit?kind=supp' }); },
  addOtc() { wx.navigateTo({ url: '/pages/supp-edit/supp-edit?kind=otc' }); },
  goDoctor() { wx.navigateTo({ url: '/pages/doctor/doctor' }); },
  goStats() { wx.navigateTo({ url: '/pages/stats/stats' }); }
});
