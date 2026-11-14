const store = require('../../utils/store');
const { fmtMoney } = require('../../utils/const');

const RANGES = [
  { key: 'month', label: '本月' },
  { key: 'year', label: '今年' },
  { key: '12m', label: '近 12 个月' },
  { key: 'all', label: '全部' },
  { key: 'custom', label: '自定义' }
];
const p2 = n => (n < 10 ? '0' + n : '' + n);
const ymd = d => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;

Page({
  data: {
    ranges: RANGES, range: 'year', from: '', to: '',
    scope: 'me', memberName: '', multi: false,
    total: '0', count: 0, cats: [], members: [], list: []
  },
  onShow() {
    const cur = store.getCurrent();
    this.setData({ memberName: cur ? cur.name : '', multi: store.getMembers().length > 1 });
    if (!this.data.from) this.setRange('year'); else this.run();
  },
  setRange(key) {
    const now = new Date();
    let from = '', to = ymd(now);
    if (key === 'month') from = `${now.getFullYear()}-${p2(now.getMonth() + 1)}-01`;
    else if (key === 'year') from = `${now.getFullYear()}-01-01`;
    else if (key === '12m') from = ymd(new Date(now.getFullYear() - 1, now.getMonth(), now.getDate() + 1));
    else if (key === 'all') { from = ''; to = ''; }
    else if (key === 'custom') { from = this.data.from || `${now.getFullYear()}-01-01`; to = this.data.to || ymd(now); }
    this.setData({ range: key, from, to });
    this.run();
  },
  tapRange(e) { this.setRange(e.currentTarget.dataset.k); },
  onFrom(e) { this.setData({ range: 'custom', from: e.detail.value }); this.run(); },
  onTo(e) { this.setData({ range: 'custom', to: e.detail.value }); this.run(); },
  tapScope(e) { this.setData({ scope: e.currentTarget.dataset.s }); this.run(); },
  run() {
    const { from, to, scope } = this.data;
    const s = store.costStats(scope === 'all' ? 'all' : store.getCurrentId(), from, to);
    const max = Math.max(1, ...s.byCat.map(c => c.amount));
    const mmax = Math.max(1, ...s.byMember.map(m => m.amount));
    this.setData({
      total: fmtMoney(s.total), count: s.count,
      cats: s.byCat.map(c => ({ ...c, text: fmtMoney(c.amount), pct: Math.round(c.amount / max * 100) })),
      members: s.byMember.map(m => ({ ...m, text: fmtMoney(m.amount), pct: Math.round(m.amount / mmax * 100) })),
      list: s.list.map(x => ({ ...x, text: fmtMoney(x.total) }))
    });
  },
  goDetail(e) { wx.navigateTo({ url: '/pages/detail/detail?id=' + e.currentTarget.dataset.id }); }
});
