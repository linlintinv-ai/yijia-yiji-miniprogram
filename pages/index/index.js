const store = require('../../utils/store');
const { groupByYear } = require('../../utils/const');

Page({
  data: { members: [], currentId: '', groups: [], upcoming: [], needBackup: false, total: 0 },
  onShow() { this.refresh(); },
  refresh() {
    const records = store.getRecords();
    this.setData({
      members: store.getMembers(),
      currentId: store.getCurrentId(),
      groups: groupByYear(records),
      total: records.length,
      upcoming: store.upcomingReviews().map(r => ({ id: r.id, nextReview: r.nextReview, hospital: r.hospital, dept: r.dept || '' })),
      needBackup: store.needBackup()
    });
  },
  switchMember(e) { store.setCurrent(e.currentTarget.dataset.id); this.refresh(); },
  goSearch() { wx.navigateTo({ url: '/pages/search/search' }); },
  goAdd() { wx.navigateTo({ url: '/pages/edit/edit' }); },
  goDetail(e) { wx.navigateTo({ url: '/pages/detail/detail?id=' + e.currentTarget.dataset.id }); },
  goMine() { wx.switchTab({ url: '/pages/mine/mine' }); }
});
