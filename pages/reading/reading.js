const store = require('../../utils/store');
const M = require('../../utils/metrics');

// 记一次 / 记一组。从就诊详情「记成指标」进来时带 recordId 和就诊日期，读数会关联这次就诊。
Page({
  data: {
    m: null, isBp: false, isGroup: false, id: '', v: '', v2: '', rows: [], date: '', time: '', scene: '', note: '', scenes: [], recordId: '', recordText: '',
    // 化验单：检查日期必须确认；自带数字键盘，一项接一项往下填
    dateOk: true, sel: null,
    keys: [['1', '2', '3', 'del'], ['4', '5', '6', 'prev'], ['7', '8', '9', 'next'], ['.', '0', 'clear', 'hide']]
  },
  onLoad(q) {
    const m = M.getMetric(q.mid);
    if (!m) { wx.navigateBack(); return; }
    this.mid = m.id;
    const isGroup = M.isGroup(m);
    let r = null;
    if (q.rid) r = M.readings(m.id).find(x => x.id === q.rid) || null;
    const last = M.latest(m.id);
    let date, time;
    if (r) [date, time] = r.t.split(' ');
    else if (q.date) { date = q.date; time = '08:00'; }
    else if (isGroup) { date = ''; time = '08:00'; } // 化验单常是事后补录：不默认今天，必须选
    else [date, time] = M.nowT().split(' ');
    const recordId = r ? (r.recordId || '') : (q.recordId || '');
    const rec = recordId ? store.getRecord(recordId) : null;
    // 组合指标：每个子项一行，参考范围预填上次（或这次已填的）
    const rows = isGroup ? (m.items || []).map(it => {
      const rg = (r && r.ranges && r.ranges[it.key]) || { low: it.low || '', high: it.high || '' };
      const v = r && r.vals && r.vals[it.key] !== undefined ? String(r.vals[it.key]) : '';
      return { key: it.key, name: it.name, unit: it.unit, v, low: rg.low || '', high: rg.high || '' };
    }) : [];
    this.setData({
      m, isGroup, isBp: m.kind === 'bp', scenes: m.scenes || [], rows, date, time,
      id: r ? r.id : '', v: r && r.v !== undefined ? String(r.v) : '', v2: r && r.v2 !== undefined ? String(r.v2) : '',
      scene: r ? (r.scene || '') : (!isGroup && last ? last.scene || '' : ''), note: r ? r.note || '' : '',
      recordId: rec ? recordId : '', recordText: rec ? `${rec.date} ${rec.hospital}${rec.dept ? ' ' + rec.dept : ''}` : '',
      dateOk: !!date, fromRecord: !!(q.date && !r)
    });
    // 新记一组：先选日期，再从第一项开始输入
    if (isGroup && !r && date) this.setData({ sel: { i: 0, f: 'v' } });
    wx.setNavigationBarTitle({ title: (r ? '修改' : (isGroup ? '记一组' : '记')) + (r || isGroup ? '' : m.name) });
  },
  onInput(e) { this.setData({ [e.currentTarget.dataset.f]: e.detail.value }); },
  onRow(e) { const { i, f } = e.currentTarget.dataset; this.setData({ [`rows[${i}].${f}`]: e.detail.value }); },
  onPick(e) {
    const f = e.currentTarget.dataset.f;
    this.setData({ [f]: e.detail.value });
    if (f === 'date') {
      const first = !this.data.dateOk;
      this.setData({ dateOk: true, fromRecord: false });
      if (first && this.data.isGroup && !this.data.id) this.setData({ sel: { i: 0, f: 'v' } });
    }
  },

  // ---------- 自带数字键盘（化验单） ----------
  tapCell(e) {
    const { i, f } = e.currentTarget.dataset;
    this.setData({ sel: { i: Number(i), f } });
    this.scrollTo(Number(i));
  },
  scrollTo(i) { wx.pageScrollTo && wx.pageScrollTo({ selector: '#row' + i, offsetTop: -120, duration: 200 }); },
  // 下一项：结果一项接一项；参考范围 下限 → 上限 → 下一行下限
  step(dir) {
    const s = this.data.sel, n = this.data.rows.length;
    if (!s) return;
    let { i, f } = s;
    if (f === 'v') i += dir;
    else if (dir > 0) { if (f === 'low') f = 'high'; else { f = 'low'; i += 1; } }
    else { if (f === 'high') f = 'low'; else { f = 'high'; i -= 1; } }
    if (i < 0) i = 0;
    if (i >= n) return this.setData({ sel: null }); // 填完最后一项，收起键盘，露出保存
    this.setData({ sel: { i, f } });
    this.scrollTo(i);
  },
  key(e) {
    const k = e.currentTarget.dataset.k;
    const s = this.data.sel;
    if (k === 'hide') return this.setData({ sel: null });
    if (k === 'next') return this.step(1);
    if (k === 'prev') return this.step(-1);
    if (!s) return;
    const path = `rows[${s.i}].${s.f}`;
    let v = String(this.data.rows[s.i][s.f] || '');
    if (k === 'del') v = v.slice(0, -1);
    else if (k === 'clear') v = '';
    else if (k === '.') { if (v.indexOf('.') >= 0) return; v = (v || '0') + '.'; }
    else { if (v.length >= 8) return; v = v === '0' ? k : v + k; }
    this.setData({ [path]: v });
  },
  pickScene(e) { const s = e.currentTarget.dataset.s; this.setData({ scene: this.data.scene === s ? '' : s }); },
  save() {
    const d = this.data;
    const ok = s => s !== '' && !isNaN(Number(s));
    const base = { id: d.id || undefined, t: `${d.date} ${d.time}`, scene: d.scene, note: d.note.trim(), recordId: d.recordId || undefined };
    if (d.isGroup) {
      if (!d.dateOk || !d.date) { wx.pageScrollTo && wx.pageScrollTo({ scrollTop: 0 }); return wx.showToast({ title: '请先选检查日期', icon: 'none' }); }
      const filled = d.rows.filter(x => String(x.v).trim() !== '');
      if (!filled.length) return wx.showToast({ title: '至少填一项', icon: 'none' });
      const bad = d.rows.find(x => (String(x.v).trim() !== '' && !ok(String(x.v).trim())) || [x.low, x.high].some(y => String(y).trim() !== '' && !ok(String(y).trim())));
      if (bad) return wx.showToast({ title: `「${bad.name}」请填数字`, icon: 'none' });
      const vals = {}, ranges = {};
      d.rows.forEach(x => { if (String(x.v).trim() !== '') vals[x.key] = String(x.v).trim(); ranges[x.key] = { low: String(x.low).trim(), high: String(x.high).trim() }; });
      M.saveReading(this.mid, { ...base, vals, ranges });
    } else {
      if (!ok(d.v)) return wx.showToast({ title: d.isBp ? '请填高压' : '请填数值', icon: 'none' });
      if (d.isBp && !ok(d.v2)) return wx.showToast({ title: '请填低压', icon: 'none' });
      M.saveReading(this.mid, { ...base, v: d.v, v2: d.isBp ? d.v2 : undefined });
    }
    wx.showToast({ title: '已保存', icon: 'success' });
    setTimeout(() => wx.navigateBack(), 400);
  },
  unlink() { this.setData({ recordId: '', recordText: '' }); },
  remove() {
    wx.showModal({
      title: '删除这条记录？', confirmColor: '#B3412F',
      success: r => { if (r.confirm) { M.removeReading(this.mid, this.data.id); wx.navigateBack(); } }
    });
  }
});
