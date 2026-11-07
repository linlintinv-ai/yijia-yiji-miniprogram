const store = require('../../utils/store');
const { statusLabel } = require('../../utils/const');

Page({
  data: { r: null, drugs: [], memberName: '' },
  onLoad(q) { this.id = q.id; },
  onShow() {
    const r = store.getRecord(this.id);
    if (!r) { wx.navigateBack(); return; }
    const m = store.getMembers().find(x => x.id === r.memberId);
    this.setData({
      r,
      memberName: m ? m.name : '',
      drugs: (r.drugs || []).map(d => ({ ...d, statusText: statusLabel(d.status) }))
    });
  },
  preview(e) { wx.previewImage({ urls: this.data.r.photos, current: e.currentTarget.dataset.src }); },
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
