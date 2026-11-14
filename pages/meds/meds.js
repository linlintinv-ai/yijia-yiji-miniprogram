const store = require('../../utils/store');
const S = require('../../utils/supps');
const { drugList } = require('../../utils/meds');

// 「用药」：上面「营养补剂」，下面「药物」（处方药自动带入 + 手动添加的非处方药），中间分隔线
Page({
  data: { memberName: '', supps: [], suppsOff: [], showSuppOff: false, drugs: [], drugsOff: [], showDrugOff: false, hasTotals: false },
  onLoad(q) { this.focus = q.tab; },
  onShow() { this.refresh(); },
  onReady() { if (this.focus === 'rx' || this.focus === 'drug') wx.pageScrollTo({ selector: '#drugs', duration: 0 }); },
  refresh() {
    const cur = store.getCurrent();
    const mid = store.getCurrentId();
    S.syncAll();
    const view = s => {
      const st = S.stockInfo(s);
      const daily = S.dailyIngredients(s);
      return {
        id: s.id, name: s.name, brand: s.brand, dose: S.doseText(s), start: s.startDate, note: s.note,
        daily: daily.length ? '每日：' + daily.map(x => `${x.name} ${x.daily}${x.unit}`).join('、') : '',
        stock: st ? (st.daysLeft <= 0 ? '已吃完' : `约剩 ${st.daysLeft} 天（${st.left}${s.unit}）`) : '',
        low: st ? st.daysLeft <= (Number(s.remindDays) || 7) : false,
        stop: s.status === 'off' ? `${s.stopDate} 停用${s.stopReason ? '：' + s.stopReason : ''}` : ''
      };
    };
    const xs = S.list(mid, 'supp');
    const ds = drugList(mid);
    this.setData({
      memberName: cur ? cur.name : '',
      supps: xs.filter(s => s.status !== 'off').map(view),
      suppsOff: xs.filter(s => s.status === 'off').map(view),
      drugs: ds.filter(d => d.on), drugsOff: ds.filter(d => !d.on),
      hasTotals: S.ingredientTotals(mid).length > 0
    });
  },
  toggleSuppOff() { this.setData({ showSuppOff: !this.data.showSuppOff }); },
  toggleDrugOff() { this.setData({ showDrugOff: !this.data.showDrugOff }); },
  addSupp() { wx.navigateTo({ url: '/pages/supp-edit/supp-edit?kind=supp' }); },
  addOtc() { wx.navigateTo({ url: '/pages/supp-edit/supp-edit?kind=otc' }); },
  tapSupp(e) { wx.navigateTo({ url: '/pages/supp-edit/supp-edit?id=' + e.detail.key }); },
  delSupp(e) {
    const s = S.getSupp(e.detail.key);
    if (!s) return;
    wx.showModal({
      title: `删除「${s.name}」？`, content: '它的变更记录会一起删除，删除后不能恢复。只是不吃了的话，可以点进去标成「已停」。',
      confirmText: '删除', confirmColor: '#B3412F',
      success: r => { if (r.confirm) { S.remove(s.id); this.refresh(); } }
    });
  },
  // 药物：处方药点进最近一次就诊；非处方药点进编辑
  tapDrug(e) {
    const k = e.detail.key || e.currentTarget.dataset.key;
    const d = this.data.drugs.concat(this.data.drugsOff).find(x => x.key === k);
    if (!d) return;
    if (d.type === 'rx') wx.navigateTo({ url: '/pages/detail/detail?id=' + d.recordId });
    else wx.navigateTo({ url: '/pages/supp-edit/supp-edit?id=' + d.id });
  },
  delDrug(e) {
    const d = this.data.drugs.concat(this.data.drugsOff).find(x => x.key === e.detail.key);
    if (!d) return;
    // 处方药来自就诊记录：在那次就诊里改或删
    if (d.type === 'rx') {
      return wx.showModal({
        title: '处方药来自就诊记录', content: `「${d.name}」是从 ${d.from} 的药方带过来的，要在那次就诊记录里修改用药情况或删除。现在打开？`,
        confirmText: '打开', success: r => { if (r.confirm) wx.navigateTo({ url: '/pages/detail/detail?id=' + d.recordId }); }
      });
    }
    this.delSupp({ detail: { key: d.id } });
  },
  goTotals() { wx.navigateTo({ url: '/pages/nutrients/nutrients' }); },
  goDoctor() { wx.navigateTo({ url: '/pages/doctor/doctor' }); }
});
