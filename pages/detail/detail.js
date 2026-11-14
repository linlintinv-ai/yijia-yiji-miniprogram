const store = require('../../utils/store');
const { statusLabel, COST_CATS, fmtMoney, thumbs } = require('../../utils/const');
const { addVisitToCalendar } = require('../../utils/calendar');
const M = require('../../utils/metrics');

Page({
  data: { r: null, drugs: [], memberName: '', costs: [], costTotal: '', thumbs: [], stars: [1, 2, 3, 4, 5], futureReview: false, linked: [], picking: false, metrics: [] },
  onLoad(q) { this.id = q.id; },
  onShow() { this.refresh(); },
  refresh() {
    const r = store.getRecord(this.id);
    if (!r) { wx.navigateBack(); return; }
    const m = store.getMembers().find(x => x.id === r.memberId);
    const total = store.costTotal(r);
    this.setData({
      r,
      memberName: m ? m.name : '',
      drugs: (r.drugs || []).map(d => ({ ...d, statusText: statusLabel(d.status) })),
      costs: COST_CATS.filter(c => parseFloat(r.costs[c.key]) > 0).map(c => ({ label: c.label, amount: fmtMoney(r.costs[c.key]) })),
      costTotal: total ? fmtMoney(total) : '',
      thumbs: thumbs(r.photos, r.photoRot),
      futureReview: !!r.nextReview && r.nextReview >= store.today(),
      // 这次就诊记成的指标
      linked: M.readingsForRecord(r.memberId, r.id).map(({ m, r: x }) => ({ mid: m.id, rid: x.id, name: m.name, value: M.valueText(m, x) + (M.isGroup(m) ? '' : ' ' + m.unit), out: M.outOfRange(m, x) }))
    });
  },
  preview(e) {
    const r = this.data.r;
    wx.navigateTo({
      url: '/pages/photo/photo',
      events: { rotate: ({ name, deg }) => { store.setPhotoRotation(this.id, name, deg); this.refresh(); } },
      success: res => res.eventChannel.emit('init', { photos: r.photos, rot: r.photoRot, current: Number(e.currentTarget.dataset.i) })
    });
  },
  addCalendar() {
    const r = this.data.r;
    addVisitToCalendar({ date: r.nextReview, time: r.nextTime, hospital: r.hospital, dept: r.dept, memberName: this.data.memberName })
      .then(() => wx.showToast({ title: '已加到日历' }))
      .catch(err => {
        if (/cancel/.test((err && err.errMsg) || '')) return;
        wx.showModal({ title: '没加上', content: '请在手机「设置 › 微信」里允许访问日历后再试。', showCancel: false });
      });
  },
  // 「记成指标」：选一个指标，日期默认就诊日期，读数关联这次就诊
  toMetric() {
    const ms = M.listMetrics(this.data.r.memberId);
    this.setData({ picking: true, metrics: ms.map(m => ({ id: m.id, name: m.name, sub: M.isGroup(m) ? (m.items || []).length + ' 个子项' : m.unit })) });
  },
  closePick() { this.setData({ picking: false }); },
  noop() {},
  pickMetric(e) {
    this.setData({ picking: false });
    wx.navigateTo({ url: `/pages/reading/reading?mid=${e.currentTarget.dataset.id}&recordId=${this.id}&date=${this.data.r.date}` });
  },
  newMetric() { this.setData({ picking: false }); store.setCurrent(this.data.r.memberId); wx.navigateTo({ url: '/pages/metrics/metrics' }); },
  openLinked(e) { wx.navigateTo({ url: '/pages/reading/reading?mid=' + e.currentTarget.dataset.mid + '&rid=' + e.currentTarget.dataset.rid }); },
  share() { wx.navigateTo({ url: '/pages/share/share?id=' + this.id }); },
  edit() { wx.navigateTo({ url: '/pages/edit/edit?id=' + this.id }); },
  remove() {
    wx.showModal({
      title: '删除这条记录？', content: '记录和照片会一起删除，不能恢复。', confirmColor: '#B3412F',
      success: res => {
        if (!res.confirm) return;
        store.removeRecord(this.id);
        wx.showToast({ title: '已删除' });
        setTimeout(() => wx.navigateBack(), 400);
      }
    });
  }
});
