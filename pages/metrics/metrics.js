const store = require('../../utils/store');
const M = require('../../utils/metrics');

Page({
  data: { memberName: '', items: [], showAdd: false, singles: [], groups: [] },
  onLoad(q) { this.wantAdd = !!q.add; },
  onShow() { this.refresh(); if (this.wantAdd) { this.wantAdd = false; this.add(); } },
  refresh() {
    const cur = store.getCurrent();
    this.memberId = store.getCurrentId();
    this.setData({
      memberName: cur ? cur.name : '',
      items: M.listMetrics(this.memberId).map(m => {
        const r = M.latest(m.id);
        const g = M.isGroup(m);
        return {
          id: m.id, name: m.name, group: g, sub: g ? (m.items || []).length + ' 个子项' : m.unit, range: M.rangeText(m),
          value: r ? M.valueText(m, r) : '', when: r ? r.t.slice(5).replace('-', '/') : '',
          scene: r ? r.scene : '', out: r ? M.outOfRange(m, r) : false, count: M.readings(m.id).length
        };
      })
    });
  },
  tapItem(e) { wx.navigateTo({ url: '/pages/metric/metric?id=' + e.detail.key }); },
  delItem(e) {
    const m = M.getMetric(e.detail.key);
    if (!m) return;
    const n = M.readings(m.id).length;
    wx.showModal({
      title: `删除指标「${m.name}」？`, content: (n ? `会一起删除它的全部 ${n} 条记录，` : '') + '删除后不能恢复。',
      confirmText: '删除', confirmColor: '#B3412F',
      success: r => { if (r.confirm) { M.removeMetric(m.id); this.refresh(); } }
    });
  },
  open(e) { wx.navigateTo({ url: '/pages/metric/metric?id=' + e.currentTarget.dataset.id }); },
  quickAdd(e) { wx.navigateTo({ url: '/pages/reading/reading?mid=' + e.currentTarget.dataset.id }); },
  // 预设较多，用页面内的面板选（系统菜单最多 6 项）
  add() {
    const ps = M.availablePresets(this.memberId);
    this.setData({
      showAdd: true,
      singles: ps.filter(p => p.kind !== 'group').map(p => ({ key: p.key, name: p.name, sub: p.unit })),
      groups: ps.filter(p => p.kind === 'group').map(p => ({ key: p.key, name: p.name, sub: p.items.map(x => x[1].split(' ')[0]).join(' · ') }))
    });
  },
  closeAdd() { this.setData({ showAdd: false }); },
  noop() {},
  pickPreset(e) {
    const m = M.addPreset(this.memberId, e.currentTarget.dataset.k);
    this.setData({ showAdd: false });
    wx.navigateTo({ url: '/pages/metric/metric?id=' + m.id });
  },
  custom(e) {
    this.setData({ showAdd: false });
    wx.navigateTo({ url: '/pages/metric-edit/metric-edit' + (e.currentTarget.dataset.g ? '?kind=group' : '') });
  }
});
