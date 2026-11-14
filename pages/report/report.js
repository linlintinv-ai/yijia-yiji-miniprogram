const store = require('../../utils/store');
const exams = require('../../utils/exams');
const { thumbs } = require('../../utils/const');

// 某一项检查的时间线：日期、医院、结果或医嘱、照片。可选两次「并排对比」照片；合并进来的别名可撤销。
Page({
  data: { name: '', items: [], aliases: [], picking: false, picked: [], pickedMap: {} },
  onLoad(q) { this.key = decodeURIComponent(q.key || ''); },
  onShow() { this.refresh(); },
  refresh() {
    const g = store.reportGroups().find(x => x.key === this.key);
    if (!g) { wx.navigateBack(); return; }
    wx.setNavigationBarTitle({ title: g.name });
    this.groupItems = g.items;
    this.setData({
      name: g.name,
      aliases: g.name === '其他照片' ? [] : exams.aliasesOf(g.name),
      items: g.items.map(x => ({ ...x, thumbs: thumbs(x.photos, x.photoRot), other: x.asName.toLowerCase() !== g.name.toLowerCase() ? x.asName : '' }))
    });
  },
  // ---------- 并排对比 ----------
  togglePick() { this.setData({ picking: !this.data.picking, picked: [], pickedMap: {} }); },
  cardTap(e) { if (this.data.picking) this.pick(e); },
  photoTap(e) { if (this.data.picking) this.pick(e); else this.preview(e); },
  pick(e) {
    const id = e.currentTarget.dataset.id;
    let picked = this.data.picked.slice();
    const i = picked.indexOf(id);
    if (i >= 0) picked.splice(i, 1);
    else { picked.push(id); if (picked.length > 2) picked.shift(); }
    const pickedMap = {}; picked.forEach(x => { pickedMap[x] = true; });
    this.setData({ picked, pickedMap });
    if (picked.length === 2) {
      // 早的放左边
      const order = this.groupItems.map(x => x.recordId);
      const [a, b] = picked.slice().sort((x, y) => order.indexOf(y) - order.indexOf(x));
      wx.navigateTo({ url: `/pages/compare/compare?key=${encodeURIComponent(this.key)}&a=${a}&b=${b}` });
      this.setData({ picking: false, picked: [], pickedMap: {} });
    }
  },
  // ---------- 撤销合并 ----------
  unmerge(e) {
    const n = e.currentTarget.dataset.n;
    wx.showModal({
      title: `把「${n}」拆出来？`, content: `「${n}」的历次记录会恢复成单独一项。`,
      success: r => { if (r.confirm) { exams.unmerge(n); wx.showToast({ title: '已撤销' }); this.refresh(); } }
    });
  },
  preview(e) {
    const { i, j } = e.currentTarget.dataset;
    const it = this.groupItems[i];
    wx.navigateTo({
      url: '/pages/photo/photo',
      events: { rotate: ({ name, deg }) => { store.setPhotoRotation(it.recordId, name, deg); this.refresh(); } },
      success: res => res.eventChannel.emit('init', { photos: it.photos, rot: it.photoRot, current: Number(j) })
    });
  },
  goDetail(e) { wx.navigateTo({ url: '/pages/detail/detail?id=' + e.currentTarget.dataset.id }); }
});
