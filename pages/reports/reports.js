const store = require('../../utils/store');
const exams = require('../../utils/exams');

// 检查报告列表。长按一项可「合并到…」另一项（比如 B超 合并到 彩超），历次记录一起归档，可在详情里撤销。
Page({
  data: { memberName: '', groups: [], merging: null, targets: [] },
  onShow() { this.refresh(); },
  refresh() {
    const cur = store.getCurrent();
    this.groups = store.reportGroups();
    this.setData({
      memberName: cur ? cur.name : '',
      groups: this.groups.map(g => ({ key: g.key, name: g.name, count: g.count, photoCount: g.photoCount, last: g.last, alias: g.names.filter(n => n !== g.name).length }))
    });
  },
  open(e) { wx.navigateTo({ url: '/pages/report/report?key=' + encodeURIComponent(e.currentTarget.dataset.key) }); },
  longpress(e) {
    const g = this.groups.find(x => x.key === e.currentTarget.dataset.key);
    if (!g || g.name === '其他照片') return;
    wx.showActionSheet({
      itemList: ['合并到…'],
      success: () => this.setData({
        merging: { key: g.key, name: g.name },
        targets: this.groups.filter(x => x.key !== g.key && x.name !== '其他照片').map(x => ({ key: x.key, name: x.name, count: x.count }))
      })
    });
  },
  closeMerge() { this.setData({ merging: null }); },
  noop() {},
  pickTarget(e) {
    const from = this.data.merging;
    const to = this.groups.find(x => x.key === e.currentTarget.dataset.key);
    wx.showModal({
      title: `把「${from.name}」合并到「${to.name}」？`,
      content: `「${from.name}」的历次记录会一起归到「${to.name}」下面，以后再录「${from.name}」也会自动归过去。就诊记录本身不改，随时可以在「${to.name}」里撤销。`,
      success: r => {
        if (!r.confirm) return;
        // 被合并的这一组可能本身也包含别的写法，一起归过去
        const g = this.groups.find(x => x.key === from.key);
        (g ? g.names : [from.name]).forEach(n => exams.merge(n, to.name));
        this.setData({ merging: null });
        wx.showToast({ title: '已合并' });
        this.refresh();
      }
    });
  }
});
