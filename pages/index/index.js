const store = require('../../utils/store');
const { groupByYear } = require('../../utils/const');
const T = require('../../utils/todos');

// 「记录」：就诊时间线；顶部提醒 30 天内的待复诊、待检查（含已过期）
Page({
  data: { members: [], currentId: '', groups: [], upcoming: [], needBackup: false, total: 0 },
  onShow() { this.refresh(); },
  refresh() {
    const records = store.getRecords();
    const mid = store.getCurrentId();
    this.setData({
      members: store.getMembers(),
      currentId: mid,
      groups: groupByYear(records),
      total: records.length,
      upcoming: T.upcoming(mid, 30, ['review', 'exam']).map(t => ({
        id: t.id, title: t.title, type: T.typeLabel(t.type).replace('待', ''), overdue: T.isOverdue(t),
        when: t.due.slice(5).replace('-', '/') + (t.time ? ' ' + t.time : '')
      })),
      needBackup: store.needBackup()
    });
  },
  switchMember(e) { store.setCurrent(e.currentTarget.dataset.id); this.refresh(); },
  goSearch() { wx.navigateTo({ url: '/pages/search/search' }); },
  goAdd() { wx.navigateTo({ url: '/pages/edit/edit' }); },
  tapRec(e) { wx.navigateTo({ url: '/pages/detail/detail?id=' + e.detail.key }); },
  // 左滑删除：写清楚删的是哪一次
  delRec(e) {
    const r = store.getRecord(e.detail.key);
    if (!r) return;
    const n = (r.photos || []).length;
    wx.showModal({
      title: `删除 ${r.date.slice(5).replace('-', '/')} ${r.hospital} 的就诊记录？`,
      content: `这次的检查、药方${n ? '和 ' + n + ' 张照片' : ''}会一起删除，删除后不能恢复。`, confirmText: '删除', confirmColor: '#B3412F',
      success: res => { if (res.confirm) { store.removeRecord(r.id); wx.showToast({ title: '已删除' }); this.refresh(); } }
    });
  },
  goDetail(e) { wx.navigateTo({ url: '/pages/detail/detail?id=' + e.currentTarget.dataset.id }); },
  goTodo(e) { wx.navigateTo({ url: '/pages/todo-edit/todo-edit?id=' + e.currentTarget.dataset.id }); },
  goMine() { wx.switchTab({ url: '/pages/mine/mine' }); }
});
