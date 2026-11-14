// 一家医记 · 「药物」列表：就诊药方自动带入的处方药 + 手动添加的非处方药，统一成一种显示格式
// 每条：处方 / 非处方、开始日期、停用日期、在用 / 停用
const store = require('./store');
const S = require('./supps');

function drugList(memberId) {
  // 处方药：同名药按就诊汇总；开始 = 第一次开这个药的就诊日期；状态和停用日期看最近一次
  const rx = store.drugHistory(memberId).map(g => {
    const latest = g.items[0], first = g.items[g.items.length - 1];
    const on = latest.status === 'taking';
    return {
      key: 'rx:' + g.name, type: 'rx', tag: '处方', name: g.name,
      sub: [latest.spec, latest.usage].filter(Boolean).join(' · '),
      start: first.date, stop: on ? '' : (latest.endDate || ''), on, recordId: latest.recordId,
      from: `${latest.date} ${latest.hospital}`, count: g.items.length
    };
  });
  // 非处方药：自己添加
  const otc = S.list(memberId, 'otc').map(s => ({
    key: 'otc:' + s.id, type: 'otc', tag: '非处方', name: s.name + (s.brand ? '（' + s.brand + '）' : ''), id: s.id,
    sub: S.doseText(s), start: s.startDate || '', stop: s.status === 'off' ? (s.stopDate || '') : '', on: s.status !== 'off'
  }));
  return rx.concat(otc).sort((a, b) => (b.on - a.on) || (b.start || '').localeCompare(a.start || ''));
}

module.exports = { drugList };
