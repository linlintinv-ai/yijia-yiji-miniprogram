const store = require('../../utils/store');
const { statusLabel } = require('../../utils/const');

Page({
  data: { list: [], memberName: '' },
  onShow() {
    const cur = store.getCurrent();
    this.setData({
      memberName: cur ? cur.name : '',
      list: store.drugHistory().map(g => ({ ...g, items: g.items.map(d => ({ ...d, statusText: statusLabel(d.status) })) }))
    });
  },
  goDetail(e) { wx.navigateTo({ url: '/pages/detail/detail?id=' + e.currentTarget.dataset.id }); }
});
