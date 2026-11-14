const store = require('../../utils/store');
const S = require('../../utils/supps');
const { drugList } = require('../../utils/meds');

// 「给医生看」：这位家人目前在用的药物（处方 / 非处方）和营养补剂，一屏列清楚，就诊时把手机递给医生
Page({
  data: { name: '', today: '', rx: [], supp: [] },
  onShow() {
    const cur = store.getCurrent();
    const mid = store.getCurrentId();
    this.setData({
      name: cur ? cur.name : '', today: S.today(),
      rx: drugList(mid).filter(d => d.on).map(d => ({ name: d.name, tag: d.tag, type: d.type, usage: d.sub, from: d.type === 'rx' ? '开药：' + d.from : (d.start ? d.start + ' 开始' : '') })),
      supp: S.list(mid, 'supp').filter(s => s.status !== 'off').map(s => {
        const daily = S.dailyIngredients(s);
        return { name: s.name, brand: s.brand || '', dose: S.doseText(s), since: s.startDate || '', note: s.note || '', daily: daily.length ? '每日：' + daily.map(x => `${x.name} ${x.daily}${x.unit}`).join('、') : '' };
      })
    });
    wx.setNavigationBarTitle({ title: '给医生看' });
  }
});
