const store = require('../../utils/store');
const T = require('../../utils/todos');
const { addVisitToCalendar } = require('../../utils/calendar');

Page({
  data: { id: '', types: T.TYPES, type: 'review', title: '', due: '', time: '', note: '', done: false, auto: false, recordId: '', suppId: '', members: [], memberIndex: 0, memberNames: [] },
  onLoad(q) {
    const members = store.getMembers();
    let memberId = store.getCurrentId();
    if (q.id) {
      const t = T.getTodo(q.id);
      if (!t) { wx.navigateBack(); return; }
      memberId = t.memberId;
      this.setData({ id: t.id, type: t.type, title: t.title, due: t.due, time: t.time || '', note: t.note || '', done: t.done, auto: !!t.auto, recordId: t.recordId || '', suppId: t.suppId || '' });
      wx.setNavigationBarTitle({ title: '修改待办' });
    } else {
      if (q.type) this.setData({ type: q.type });
      wx.setNavigationBarTitle({ title: '新建待办' });
    }
    this.members = members;
    this.setData({ memberNames: members.map(m => m.name), memberIndex: Math.max(0, members.findIndex(m => m.id === memberId)) });
  },
  setType(e) { this.setData({ type: e.currentTarget.dataset.k }); },
  onInput(e) { this.setData({ [e.currentTarget.dataset.f]: e.detail.value }); },
  onPick(e) { this.setData({ [e.currentTarget.dataset.f]: e.detail.value }); },
  onMember(e) { this.setData({ memberIndex: Number(e.detail.value) }); },
  clearDue() { this.setData({ due: '', time: '' }); },
  save() {
    const d = this.data;
    if (!d.title.trim()) return wx.showToast({ title: '写一下要做什么', icon: 'none' });
    const old = d.id ? T.getTodo(d.id) : {};
    T.save({ ...old, id: d.id || undefined, type: d.type, title: d.title, due: d.due, time: d.due ? d.time : '', note: d.note.trim(), memberId: this.members[d.memberIndex].id });
    wx.showToast({ title: '已保存', icon: 'success' });
    setTimeout(() => wx.navigateBack(), 400);
  },
  toggleDone() {
    T.setDone(this.data.id, !this.data.done);
    wx.navigateBack();
  },
  addCalendar() {
    const d = this.data;
    addVisitToCalendar({ date: d.due, time: d.time, hospital: d.title.trim(), dept: '', memberName: this.data.memberNames[d.memberIndex] })
      .then(() => wx.showToast({ title: '已加到日历' }))
      .catch(err => {
        if (/cancel/.test((err && err.errMsg) || '')) return;
        wx.showModal({ title: '没加上', content: '请在手机「设置 › 微信」里允许访问日历后再试。', showCancel: false });
      });
  },
  goSupp() { wx.navigateTo({ url: '/pages/supp-edit/supp-edit?id=' + this.data.suppId }); },
  goRecord() { wx.navigateTo({ url: '/pages/detail/detail?id=' + this.data.recordId }); },
  remove() {
    wx.showModal({
      title: '删除这条待办？', confirmColor: '#B3412F',
      success: r => { if (r.confirm) { T.remove(this.data.id); wx.navigateBack(); } }
    });
  }
});
