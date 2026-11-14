const store = require('../../utils/store');
const { thumbs } = require('../../utils/const');

// 并排对比：同一项检查的两次，左边早、右边晚；照片上下排，点开可放大、旋转
Page({
  data: { name: '', cols: [] },
  onLoad(q) { this.key = decodeURIComponent(q.key || ''); this.ids = [q.a, q.b]; },
  onShow() {
    const g = store.reportGroups().find(x => x.key === this.key);
    if (!g) { wx.navigateBack(); return; }
    this.items = this.ids.map(id => g.items.find(x => x.recordId === id)).filter(Boolean);
    wx.setNavigationBarTitle({ title: g.name + ' · 对比' });
    this.setData({ name: g.name, cols: this.items.map(x => ({ ...x, thumbs: thumbs(x.photos, x.photoRot) })) });
  },
  preview(e) {
    const { c, j } = e.currentTarget.dataset;
    const it = this.items[c];
    wx.navigateTo({
      url: '/pages/photo/photo',
      events: { rotate: ({ name, deg }) => { store.setPhotoRotation(it.recordId, name, deg); this.onShow(); } },
      success: res => res.eventChannel.emit('init', { photos: it.photos, rot: it.photoRot, current: Number(j) })
    });
  }
});
