const store = require('../../utils/store');
const { toCard } = require('../../utils/const');

Page({
  data: { kw: '', results: [], searched: false, tags: [], memberName: '' },
  onLoad() {
    const cur = store.getCurrent();
    this.setData({ tags: store.getDict().tags.slice(0, 12), memberName: cur ? cur.name : '' });
  },
  onShow() { if (this.data.kw) this.run(this.data.kw); },
  onInput(e) { this.run(e.detail.value); },
  tapTag(e) { this.run(e.currentTarget.dataset.v); },
  run(kw) { this.setData({ kw, searched: !!kw.trim(), results: store.search(kw).map(toCard) }); },
  goDetail(e) { wx.navigateTo({ url: '/pages/detail/detail?id=' + e.currentTarget.dataset.id }); }
});
