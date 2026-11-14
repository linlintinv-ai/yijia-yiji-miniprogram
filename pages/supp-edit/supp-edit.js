const store = require('../../utils/store');
const S = require('../../utils/supps');

// 添加 / 修改一种长期在吃的补剂或药
Page({
  data: {
    id: '', name: '', brand: '', dose: '', unit: '片', units: S.UNITS, unitIndex: 0,
    times: S.TIMES.map(t => ({ t, on: false })), startDate: '', status: 'on', stopDate: '', stopReason: '', note: '',
    stock: '', remindDays: '7', history: [], stockText: '', memberNames: [], memberIndex: 0,
    // 0.5.3：类型（营养补剂 / 非处方药）、成分（选填，默认收起）
    kind: 'supp', kinds: S.KINDS, ings: [], ingOpen: false, ingUnits: S.ING_UNITS, daily: []
  },
  onLoad(q) {
    const members = store.getMembers();
    this.members = members;
    let memberId = store.getCurrentId();
    if (q.id) {
      const s = S.getSupp(q.id);
      if (!s) { wx.navigateBack(); return; }
      memberId = s.memberId;
      const st = S.stockInfo(s);
      const ings = (s.ingredients || []).map(x => ({ name: x.name || '', amount: String(x.amount === undefined ? '' : x.amount), unit: x.unit || 'mg', ui: Math.max(0, S.ING_UNITS.indexOf(x.unit || 'mg')) }));
      this.setData({ kind: S.kindOf(s), ings, ingOpen: ings.length > 0 });
      this.setData({
        id: s.id, name: s.name, brand: s.brand || '', dose: String(s.dose || ''), unit: s.unit || '片',
        times: S.TIMES.map(t => ({ t, on: (s.times || []).indexOf(t) >= 0 })), startDate: s.startDate || '', status: s.status || 'on',
        stopDate: s.stopDate || '', stopReason: s.stopReason || '', note: s.note || '',
        // 剩余量显示估算后的当前值，用户改了才重新起算
        stock: st ? String(st.left) : String(s.stock || ''), remindDays: String(s.remindDays === undefined ? 7 : s.remindDays),
        history: (s.history || []).slice().reverse().map(h => ({ date: h.date, from: h.from || '', to: h.to || '', text: h.text || '', status: h.field === 'status' })), stockText: st ? `按每天 ${S.perDay(s)}${s.unit} 估算，约 ${st.runOut} 吃完` : ''
      });
      this.origStock = st ? String(st.left) : String(s.stock || '');
      wx.setNavigationBarTitle({ title: s.name });
    } else {
      const kind = q.kind === 'otc' ? 'otc' : 'supp';
      this.setData({ startDate: S.today(), kind });
      wx.setNavigationBarTitle({ title: kind === 'otc' ? '添加非处方药' : '添加营养补剂' });
    }
    this.calcDaily();
    const ui = S.UNITS.indexOf(this.data.unit);
    this.setData({ memberNames: members.map(m => m.name), memberIndex: Math.max(0, members.findIndex(m => m.id === memberId)), unitIndex: ui < 0 ? 0 : ui });
  },
  onInput(e) { this.setData({ [e.currentTarget.dataset.f]: e.detail.value }); if (e.currentTarget.dataset.f === 'dose') this.calcDaily(); },
  setKind(e) { this.setData({ kind: e.currentTarget.dataset.k }); },
  // ---------- 成分 ----------
  openIng() { this.setData({ ingOpen: true, ings: this.data.ings.length ? this.data.ings : [{ name: '', amount: '', unit: 'mg', ui: 0 }] }); },
  addIng() { this.setData({ ings: [...this.data.ings, { name: '', amount: '', unit: 'mg', ui: 0 }] }); },
  delIng(e) { const arr = this.data.ings.slice(); arr.splice(Number(e.currentTarget.dataset.i), 1); this.setData({ ings: arr, ingOpen: arr.length > 0 }); this.calcDaily(); },
  onIng(e) { const { i, f } = e.currentTarget.dataset; this.setData({ [`ings[${i}].${f}`]: e.detail.value }); this.calcDaily(); },
  onIngUnit(e) { const i = e.currentTarget.dataset.i, u = Number(e.detail.value); this.setData({ [`ings[${i}].ui`]: u, [`ings[${i}].unit`]: S.ING_UNITS[u] }); this.calcDaily(); },
  // 每日量：只在填了成分、每次份数和每日次数时显示
  calcDaily() {
    const d = this.data;
    const s = { dose: d.dose, times: d.times.filter(x => x.on).map(x => x.t), ingredients: d.ings };
    this.setData({ daily: S.dailyIngredients(s).map(x => ({ name: x.name, text: `${x.daily}${x.unit}` })) });
  },
  onPick(e) { this.setData({ [e.currentTarget.dataset.f]: e.detail.value }); },
  onUnit(e) { const i = Number(e.detail.value); this.setData({ unitIndex: i, unit: S.UNITS[i] }); },
  onMember(e) { this.setData({ memberIndex: Number(e.detail.value) }); },
  toggleTime(e) { const i = e.currentTarget.dataset.i; this.setData({ [`times[${i}].on`]: !this.data.times[i].on }); this.calcDaily(); },
  setStatus(e) { const s = e.currentTarget.dataset.s; this.setData({ status: s, stopDate: s === 'off' ? (this.data.stopDate || S.today()) : '' }); },
  save() {
    const d = this.data;
    if (!d.name.trim()) return wx.showToast({ title: '请填名称', icon: 'none' });
    const bad = [d.dose, d.stock, d.remindDays].some(v => String(v).trim() !== '' && isNaN(Number(v)));
    if (bad) return wx.showToast({ title: '剂量、剩余量请填数字', icon: 'none' });
    const badIng = d.ings.find(x => String(x.amount).trim() !== '' && isNaN(Number(x.amount)));
    if (badIng) return wx.showToast({ title: `「${badIng.name || '成分'}」的剂量请填数字`, icon: 'none' });
    const old = d.id ? S.getSupp(d.id) : {};
    const stockChanged = !d.id || String(d.stock).trim() !== this.origStock;
    S.save({
      ...old, id: d.id || undefined, memberId: this.members[d.memberIndex].id, name: d.name, brand: d.brand.trim(), kind: d.kind,
      ingredients: d.kind === 'supp' ? d.ings.map(x => ({ name: x.name, amount: x.amount, unit: x.unit })) : (old.ingredients || []),
      dose: String(d.dose).trim(), unit: d.unit, times: d.times.filter(x => x.on).map(x => x.t), startDate: d.startDate,
      status: d.status, stopDate: d.status === 'off' ? d.stopDate : '', stopReason: d.status === 'off' ? d.stopReason.trim() : '', note: d.note.trim(),
      // 剩余量没改：保持原来的起算日，不重置
      stock: stockChanged ? String(d.stock).trim() : old.stock, remindDays: String(d.remindDays).trim() === '' ? 7 : Number(d.remindDays)
    });
    wx.showToast({ title: '已保存', icon: 'success' });
    setTimeout(() => wx.navigateBack(), 400);
  },
  remove() {
    wx.showModal({
      title: `删除「${this.data.name}」？`, content: '删除后不能恢复。只是不吃了的话，可以选「已停」保留记录。', confirmText: '删除', confirmColor: '#B3412F',
      success: r => { if (r.confirm) { S.remove(this.data.id); wx.navigateBack(); } }
    });
  }
});
