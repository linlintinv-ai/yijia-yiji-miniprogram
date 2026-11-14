const store = require('../../utils/store');
const S = require('../../utils/supps');

// 按成分合计：只汇总在吃的、填了成分的营养补剂；同一成分跨补剂相加。只列数字，不显示推荐量，也不提示过量。
Page({
  data: { memberName: '', rows: [], skipped: 0 },
  onShow() {
    const cur = store.getCurrent();
    const mid = store.getCurrentId();
    const on = S.list(mid, 'supp').filter(s => s.status !== 'off');
    this.setData({
      memberName: cur ? cur.name : '',
      rows: S.ingredientTotals(mid).map(r => ({ ...r, fromText: r.from.map(f => `${f.supp} ${f.daily}${f.unit}`).join(' + ') })),
      skipped: on.filter(s => !S.dailyIngredients(s).length).length
    });
  }
});
