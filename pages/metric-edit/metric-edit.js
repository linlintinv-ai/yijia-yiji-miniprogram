const store = require('../../utils/store');
const M = require('../../utils/metrics');

const DIGITS = ['整数', '1 位小数', '2 位小数'];

// 指标设置。组合指标在这里改子项名称和单位；参考范围按每次报告在「记一组」里填。
Page({
  data: { id: '', isBp: false, isSingle: false, canUndo: false, lostIfUndo: 0, convFrom: '', convStep: '', templates: [], targets: [], isGroup: false, name: '', unit: '', low: '', high: '', low2: '', high2: '', digits: 1, digitLabels: DIGITS, scenesText: '', count: 0, items: [], timeline: false },
  onLoad(q) {
    if (q.id) {
      const m = M.getMetric(q.id);
      if (!m) { wx.navigateBack(); return; }
      this.m = m;
      this.setData({
        id: m.id, isBp: m.kind === 'bp', isGroup: M.isGroup(m), name: m.name, unit: m.unit || '', low: m.low || '', high: m.high || '', low2: m.low2 || '', high2: m.high2 || '',
        digits: m.digits === undefined ? 1 : m.digits, scenesText: (m.scenes || []).join('、'), count: M.readings(m.id).length,
        items: (m.items || []).map(it => ({ ...it })), timeline: !!m.timeline,
        isSingle: m.kind === 'single', canUndo: !!M.convertBackup(m.id), lostIfUndo: M.lostIfUndo(m.id), convFrom: m.convertedFrom || ''
      });
      wx.setNavigationBarTitle({ title: m.name + ' · 设置' });
    } else if (q.kind === 'group') {
      this.setData({ isGroup: true, digits: 2, items: [{ key: '', name: '', unit: '' }, { key: '', name: '', unit: '' }] });
      wx.setNavigationBarTitle({ title: '自定义组合指标' });
    } else {
      wx.setNavigationBarTitle({ title: '自定义指标' });
    }
  },
  onInput(e) { this.setData({ [e.currentTarget.dataset.f]: e.detail.value }); },
  onDigits(e) { this.setData({ digits: Number(e.detail.value) }); },
  onItem(e) { const { i, f } = e.currentTarget.dataset; this.setData({ [`items[${i}].${f}`]: e.detail.value }); },
  addItem() { this.setData({ items: [...this.data.items, { key: '', name: '', unit: this.data.items.length ? this.data.items[this.data.items.length - 1].unit : '' }] }); },
  removeItem(e) {
    const i = Number(e.currentTarget.dataset.i);
    const it = this.data.items[i];
    const go = () => { const arr = this.data.items.slice(); arr.splice(i, 1); this.setData({ items: arr }); };
    if (!it.key || !this.data.count) return go();
    wx.showModal({ title: `去掉「${it.name}」？`, content: '以前记过的这一项数值会留在记录里，但不再显示。', confirmColor: '#B3412F', success: r => r.confirm && go() });
  },
  moveUp(e) {
    const i = Number(e.currentTarget.dataset.i);
    if (i <= 0) return;
    const arr = this.data.items.slice();
    [arr[i - 1], arr[i]] = [arr[i], arr[i - 1]];
    this.setData({ items: arr });
  },
  goNewGroup() { wx.navigateTo({ url: '/pages/metrics/metrics?add=1' }); },

  // ---------- 转为化验单 ----------
  startConvert() {
    const ts = M.PRESETS.filter(p => p.kind === 'group').map(p => ({ key: p.key, name: p.name, sub: p.items.map(x => x[1].split(' ')[0]).join(' · ') }));
    ts.push({ key: '', name: '自定义化验单', sub: '先建一个子项放旧数据，之后再加' });
    this.setData({ convStep: 'tpl', templates: ts });
  },
  closeConv() { this.setData({ convStep: '' }); },
  noop() {},
  pickTemplate(e) {
    const key = e.currentTarget.dataset.k;
    if (!key) {
      this.setData({ convStep: '' });
      wx.showModal({
        title: '旧数据放进哪个子项？', editable: true, placeholderText: '如 空腹', content: '空腹',
        success: r => {
          const n = (r.content || '').trim();
          if (!r.confirm || !n) return;
          this.conv = { name: this.data.name, items: [{ key: 'i1', name: n, unit: this.data.unit }], timeline: true, preset: '', targetKey: 'i1' };
          this.confirmConvert(n);
        }
      });
      return;
    }
    const t = M.presetItems(key);
    this.conv = { name: t.name, items: t.items, timeline: t.timeline, digits: t.digits, preset: key };
    this.setData({ convStep: 'target', targets: t.items.map(it => ({ key: it.key, name: it.name, unit: it.unit })) });
  },
  pickTarget(e) {
    const it = this.data.targets.find(x => x.key === e.currentTarget.dataset.k);
    this.conv.targetKey = it.key;
    this.setData({ convStep: '' });
    this.confirmConvert(it.name);
  },
  confirmConvert(targetName) {
    const c = this.conv;
    wx.showModal({
      title: `把「${this.data.name}」转为化验单？`,
      content: `转成「${c.name}」，原来的 ${this.data.count} 条记录都放进「${targetName}」，场景和备注保留。转换后可以在设置里撤销。`,
      confirmText: '转换',
      success: r => {
        if (!r.confirm) return;
        const m = M.convertToGroup(this.data.id, c);
        if (!m) return wx.showToast({ title: '转换失败', icon: 'none' });
        wx.showToast({ title: '已转换' });
        setTimeout(() => {
          // 自定义的只有一个子项：留在设置页继续加子项
          if (!c.preset) wx.redirectTo({ url: '/pages/metric-edit/metric-edit?id=' + m.id });
          else wx.navigateBack();
        }, 500);
      }
    });
  },
  undoConvert() {
    const lost = this.data.lostIfUndo;
    wx.showModal({
      title: `恢复成单值指标「${this.data.convFrom || this.data.name}」？`,
      content: '转换前的记录原样恢复。' + (lost ? `转换后新记的 ${lost} 组会删除，不能恢复。` : ''),
      confirmText: '恢复', confirmColor: lost ? '#B3412F' : '#D97A86',
      success: r => {
        if (!r.confirm) return;
        M.undoConvert(this.data.id);
        wx.showToast({ title: '已恢复' });
        setTimeout(() => wx.navigateBack(), 500);
      }
    });
  },
  toggleTimeline() { this.setData({ timeline: !this.data.timeline }); },
  save() {
    const d = this.data;
    if (!d.name.trim()) return wx.showToast({ title: '请填指标名称', icon: 'none' });
    let extra = {};
    if (d.isGroup) {
      const items = d.items.filter(it => (it.name || '').trim());
      if (items.length < 1) return wx.showToast({ title: '至少一个子项', icon: 'none' });
      const names = items.map(it => it.name.trim());
      if (new Set(names).size !== names.length) return wx.showToast({ title: '子项名称重复了', icon: 'none' });
      extra = { kind: 'group', items, timeline: d.timeline };
    } else {
      const bad = [d.low, d.high, d.low2, d.high2].some(v => String(v).trim() !== '' && isNaN(Number(v)));
      if (bad) return wx.showToast({ title: '参考范围请填数字', icon: 'none' });
      extra = { unit: d.unit, low: String(d.low).trim(), high: String(d.high).trim(), low2: String(d.low2).trim(), high2: String(d.high2).trim(),
        scenes: Array.from(new Set(d.scenesText.split(/[、,，\s]+/).map(s => s.trim()).filter(Boolean))) };
    }
    const m = M.saveMetric({ ...(this.m || { memberId: store.getCurrentId(), kind: 'single' }), name: d.name, digits: d.digits, ...extra });
    wx.showToast({ title: '已保存', icon: 'success' });
    setTimeout(() => {
      if (this.m) wx.navigateBack();
      else wx.redirectTo({ url: '/pages/metric/metric?id=' + m.id });
    }, 400);
  },
  remove() {
    wx.showModal({
      title: `删除「${this.data.name}」？`, content: `这个指标和它的 ${this.data.count} 条记录会一起删除，不能恢复。`, confirmColor: '#B3412F',
      success: r => { if (r.confirm) { M.removeMetric(this.data.id); wx.navigateBack({ delta: 2 }); } }
    });
  }
});
