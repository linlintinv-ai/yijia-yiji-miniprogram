// 一家医记 · 健康指标
// 三种指标：
//   single  单值（血糖、体重……）        读数 { v }
//   bp      血压（高压/低压）           读数 { v, v2 }
//   group   组合指标（糖耐量、血脂、甲功……）读数 { vals: {子项key: 数值}, ranges: {子项key: {low, high}} }
// 组合指标的参考范围按每次报告填写，存在这次读数里（ranges），不同医院的范围不同也不会互相影响；
// 指标定义里的 items[].low/high 只用来预填下一次。
// 只判断「是否超出报告参考范围」，不做任何解读。
// 存储：指标定义一个键 'metrics'；每个指标的读数 'mr_<指标id>'，按时间排好。时间 'YYYY-MM-DD HH:mm'。

const K_METRICS = 'metrics';
const MR = id => 'mr_' + id;
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

// 预设只给名称、单位和测量场景，不预设参考范围（按自己的报告或医生给的目标填）
const PRESETS = [
  { key: 'glucose', name: '血糖', unit: 'mmol/L', kind: 'single', digits: 1,
    scenes: ['空腹', '早餐后2h', '午餐前', '午餐后2h', '晚餐前', '晚餐后2h', '睡前', '随机'] },
  { key: 'bp', name: '血压', unit: 'mmHg', kind: 'bp', digits: 0, scenes: ['早上', '晚上'] },
  { key: 'hr', name: '心率', unit: '次/分', kind: 'single', digits: 0, scenes: ['静息', '运动后'] },
  { key: 'weight', name: '体重', unit: 'kg', kind: 'single', digits: 1, scenes: ['早起空腹'] },
  { key: 'insulin', name: '胰岛素', unit: 'U', kind: 'single', digits: 0, scenes: ['早', '中', '晚', '睡前'] },
  // 组合指标：timeline=true 表示子项是时间点，「本次曲线」按时间点连线
  { key: 'ogtt', name: '糖耐量(OGTT)', kind: 'group', timeline: true, digits: 2,
    items: [['fast', '空腹', 'mmol/L'], ['h1', '1h', 'mmol/L'], ['h2', '2h', 'mmol/L'], ['h3', '3h', 'mmol/L']] },
  { key: 'ins_release', name: '胰岛素释放', kind: 'group', timeline: true, digits: 2,
    items: [['fast', '空腹', 'μIU/mL'], ['h1', '1h', 'μIU/mL'], ['h2', '2h', 'μIU/mL'], ['h3', '3h', 'μIU/mL']] },
  { key: 'lipid', name: '血脂四项', kind: 'group', digits: 2,
    items: [['tc', '总胆固醇 TC', 'mmol/L'], ['tg', '甘油三酯 TG', 'mmol/L'], ['hdl', '高密度脂蛋白 HDL-C', 'mmol/L'], ['ldl', '低密度脂蛋白 LDL-C', 'mmol/L']] },
  { key: 'thyroid', name: '甲功', kind: 'group', digits: 2,
    items: [['tsh', 'TSH', 'μIU/mL'], ['ft3', 'FT3', 'pmol/L'], ['ft4', 'FT4', 'pmol/L'], ['tt3', 'TT3', 'nmol/L'], ['tt4', 'TT4', 'nmol/L'], ['tpoab', 'TPOAb', 'IU/mL'], ['tgab', 'TGAb', 'IU/mL']] },
  { key: 'hormone6', name: '激素六项', kind: 'group', digits: 2,
    items: [['fsh', 'FSH 卵泡刺激素', 'mIU/mL'], ['lh', 'LH 黄体生成素', 'mIU/mL'], ['e2', 'E2 雌二醇', 'pg/mL'], ['p', 'P 孕酮', 'ng/mL'], ['t', 'T 睾酮', 'ng/mL'], ['prl', 'PRL 泌乳素', 'ng/mL']] }
];

function get(key, fallback) {
  try { const v = wx.getStorageSync(key); return v === '' || v === undefined || v === null ? fallback : v; } catch (e) { return fallback; }
}
function set(key, v) { wx.setStorageSync(key, v); }
const now = () => new Date().toISOString();
const num = s => (s === '' || s === undefined || s === null || isNaN(Number(s)) ? null : Number(s));
const isGroup = m => !!m && m.kind === 'group';

// ---------- 指标定义 ----------
function allMetrics() { return get(K_METRICS, []); }
function listMetrics(memberId) { return allMetrics().filter(m => m.memberId === memberId); }
function getMetric(id) { return allMetrics().find(m => m.id === id) || null; }
function availablePresets(memberId) {
  const have = listMetrics(memberId).map(m => m.preset).filter(Boolean);
  return PRESETS.filter(p => have.indexOf(p.key) < 0);
}
function normItems(items) {
  const seen = {};
  return (items || []).map(it => {
    let key = it.key || ('i' + uid());
    while (seen[key]) key = 'i' + uid();
    seen[key] = 1;
    return { key, name: (it.name || '').trim(), unit: (it.unit || '').trim(), low: it.low === undefined ? '' : String(it.low).trim(), high: it.high === undefined ? '' : String(it.high).trim() };
  }).filter(it => it.name);
}
function saveMetric(m) {
  const list = allMetrics();
  const out = {
    kind: 'single', unit: '', low: '', high: '', low2: '', high2: '', digits: 1, scenes: [],
    ...m, name: (m.name || '').trim(), unit: (m.unit || '').trim(), updatedAt: now()
  };
  if (out.kind === 'group') out.items = normItems(out.items);
  if (!out.id) { out.id = uid(); out.createdAt = out.updatedAt; list.push(out); }
  else { const i = list.findIndex(x => x.id === out.id); if (i >= 0) list[i] = out; else list.push(out); }
  set(K_METRICS, list);
  return out;
}
function addPreset(memberId, key) {
  const p = PRESETS.find(x => x.key === key);
  if (!p) return null;
  const { key: preset, items, ...rest } = p;
  const m = { ...rest, scenes: (p.scenes || []).slice(), preset, memberId };
  if (items) m.items = items.map(([k, name, unit]) => ({ key: k, name, unit, low: '', high: '' }));
  return saveMetric(m);
}
function removeMetric(id) {
  set(K_METRICS, allMetrics().filter(m => m.id !== id));
  try { wx.removeStorageSync(MR(id)); } catch (e) {}
  try { wx.removeStorageSync(CONV(id)); } catch (e) {}
}

// ---------- 单值指标「转为化验单」（可撤销） ----------
// 旧读数原样搬进选定的一个子项（如 空腹），场景、备注、关联就诊都保留；原来设的参考范围记进每条读数。
// 转换前的指标和读数存一份在本机（'mconv_<id>'），撤销时整份恢复；这份不进导出备份。
const CONV = id => 'mconv_' + id;
function presetItems(key) {
  const p = PRESETS.find(x => x.key === key && x.kind === 'group');
  return p ? { name: p.name, timeline: !!p.timeline, digits: p.digits, items: p.items.map(([k, name, unit]) => ({ key: k, name, unit, low: '', high: '' })) } : null;
}
// opt: { name, items:[{key,name,unit}], timeline, preset, targetKey }
function convertToGroup(id, opt) {
  const m = getMetric(id);
  if (!m || m.kind !== 'single') return null;
  const items = normItems(opt.items);
  const target = items.find(it => it.key === opt.targetKey);
  if (!target) return null;
  const old = readings(id);
  set(CONV(id), { metric: m, readings: old, at: now() });
  const hasRange = (m.low || '') !== '' || (m.high || '') !== '';
  const nr = old.map(r => {
    const x = { id: r.id, t: r.t, scene: r.scene || '', note: r.note || '', vals: { [target.key]: r.v }, ranges: hasRange ? { [target.key]: { low: m.low || '', high: m.high || '' } } : {}, updatedAt: now() };
    if (r.recordId) x.recordId = r.recordId;
    return x;
  });
  set(MR(id), nr);
  const { low, high, low2, high2, unit, ...rest } = m;
  return saveMetric({ ...rest, kind: 'group', name: opt.name || m.name, items, timeline: !!opt.timeline, digits: opt.digits === undefined ? m.digits : opt.digits, preset: opt.preset || '', convertedFrom: m.name, convertTarget: target.key });
}
function convertBackup(id) { return get(CONV(id), null); }
// 撤销：恢复成转换前；转换后新记的读数会丢失，返回丢了几条
function undoConvert(id) {
  const b = convertBackup(id);
  if (!b) return -1;
  const keep = {};
  b.readings.forEach(r => { keep[r.id] = 1; });
  const lost = readings(id).filter(r => !keep[r.id]).length;
  const list = allMetrics();
  const i = list.findIndex(x => x.id === id);
  const restored = { ...b.metric, updatedAt: now() };
  if (i >= 0) list[i] = restored; else list.push(restored);
  set(K_METRICS, list);
  set(MR(id), b.readings);
  try { wx.removeStorageSync(CONV(id)); } catch (e) {}
  return lost;
}
function lostIfUndo(id) {
  const b = convertBackup(id);
  if (!b) return 0;
  const keep = {};
  b.readings.forEach(r => { keep[r.id] = 1; });
  return readings(id).filter(r => !keep[r.id]).length;
}
function removeMemberMetrics(memberId) { listMetrics(memberId).forEach(m => removeMetric(m.id)); }

// ---------- 读数 ----------
function readings(metricId) { return get(MR(metricId), []); }
function sortReadings(list) { return list.sort((a, b) => (a.t < b.t ? -1 : a.t > b.t ? 1 : 0)); }
function saveReading(metricId, r) {
  const m = getMetric(metricId);
  const list = readings(metricId);
  const out = { scene: '', note: '', ...r, updatedAt: now() };
  if (isGroup(m)) {
    const vals = {}, ranges = {};
    (m.items || []).forEach(it => {
      const v = num((r.vals || {})[it.key]);
      if (v !== null) vals[it.key] = v;
      const rg = (r.ranges || {})[it.key] || {};
      const lo = rg.low === undefined ? '' : String(rg.low).trim(), hi = rg.high === undefined ? '' : String(rg.high).trim();
      if (lo !== '' || hi !== '') ranges[it.key] = { low: lo, high: hi };
    });
    out.vals = vals; out.ranges = ranges;
    delete out.v; delete out.v2;
  } else {
    out.v = Number(r.v);
    if (r.v2 !== undefined && r.v2 !== '') out.v2 = Number(r.v2); else delete out.v2;
  }
  if (!out.recordId) delete out.recordId;
  if (!out.id) { out.id = uid(); list.push(out); }
  else { const i = list.findIndex(x => x.id === out.id); if (i >= 0) list[i] = out; else list.push(out); }
  set(MR(metricId), sortReadings(list));
  // 组合指标：这次填的参考范围留作下次预填
  if (isGroup(m) && Object.keys(out.ranges).length) {
    saveMetric({ ...m, items: m.items.map(it => (out.ranges[it.key] ? { ...it, low: out.ranges[it.key].low, high: out.ranges[it.key].high } : it)) });
  }
  return out;
}
function removeReading(metricId, id) { set(MR(metricId), readings(metricId).filter(x => x.id !== id)); }
function latest(metricId) { const l = readings(metricId); return l[l.length - 1] || null; }
// 某次就诊关联的读数（就诊详情里显示）
function readingsForRecord(memberId, recordId) {
  const out = [];
  listMetrics(memberId).forEach(m => readings(m.id).forEach(r => { if (r.recordId === recordId) out.push({ m, r }); }));
  return out;
}

// ---------- 是否超出参考范围（不做任何解读） ----------
function beyond(v, lo, hi) {
  if (v === null || v === undefined) return false;
  lo = num(lo); hi = num(hi);
  return (lo !== null && v < lo) || (hi !== null && v > hi);
}
// 只用这次读数自己记下的参考范围（按当次报告）；没填就是没有，不拿别的报告的范围来套
function itemRange(m, r, key) {
  return (r && r.ranges && r.ranges[key]) || { low: '', high: '' };
}
function itemOut(m, r, key) { const rg = itemRange(m, r, key); return beyond(r.vals ? r.vals[key] : null, rg.low, rg.high); }
// 血压分开判断高压、低压
function outParts(m, r) {
  if (isGroup(m)) return { o1: (m.items || []).some(it => itemOut(m, r, it.key)), o2: false };
  const o1 = beyond(r.v, m.low, m.high);
  const o2 = m.kind === 'bp' && r.v2 !== undefined ? beyond(r.v2, m.low2, m.high2) : false;
  return { o1, o2 };
}
function outOfRange(m, r) { const o = outParts(m, r); return o.o1 || o.o2; }

// ---------- 显示 ----------
function fmt(m, v) {
  if (v === undefined || v === null || isNaN(v)) return '';
  const d = m.digits === undefined ? 1 : m.digits;
  const s = Number(v).toFixed(d);
  return d > 0 ? s.replace(/\.?0+$/, '') : s;
}
function rangePair(lo, hi) {
  lo = lo === undefined || lo === null ? '' : String(lo); hi = hi === undefined || hi === null ? '' : String(hi);
  return lo !== '' && hi !== '' ? `${lo}–${hi}` : lo !== '' ? `≥${lo}` : hi !== '' ? `≤${hi}` : '';
}
// 一次组合读数的明细：[{key, name, unit, value, range, out}]
function groupValues(m, r) {
  return (m.items || []).map(it => {
    const v = r.vals ? r.vals[it.key] : undefined;
    const rg = itemRange(m, r, it.key);
    return { key: it.key, name: it.name, unit: it.unit, value: v === undefined ? '' : fmt(m, v), range: rangePair(rg.low, rg.high), out: itemOut(m, r, it.key) };
  });
}
function valueText(m, r) {
  if (isGroup(m)) {
    const n = Object.keys(r.vals || {}).length;
    const out = (m.items || []).filter(it => itemOut(m, r, it.key)).length;
    return `${n} 项` + (out ? `（${out} 项超出）` : '');
  }
  return m.kind === 'bp' ? `${fmt(m, r.v)}/${fmt(m, r.v2)}` : fmt(m, r.v);
}
function rangeText(m) {
  if (isGroup(m)) return '';
  if (m.kind === 'bp') { const s1 = rangePair(m.low, m.high), s2 = rangePair(m.low2, m.high2); return s1 || s2 ? `${s1 || '-'} / ${s2 || '-'}` : ''; }
  return rangePair(m.low, m.high);
}

// 'YYYY-MM-DD HH:mm' → 毫秒（不用 Date 解析字符串，iOS 上不可靠）
function tms(t) {
  const [d, hm] = t.split(' ');
  const [y, mo, da] = d.split('-').map(Number);
  const [h, mi] = (hm || '00:00').split(':').map(Number);
  return new Date(y, mo - 1, da, h, mi).getTime();
}
function nowT() {
  const d = new Date(), p = n => (n < 10 ? '0' + n : '' + n);
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
// 按天数和场景筛选；days 为 0 表示全部
function filterReadings(metricId, days, scene) {
  const since = days ? Date.now() - days * 864e5 : 0;
  return readings(metricId).filter(r => (!scene || r.scene === scene) && (!since || tms(r.t) >= since));
}
// 一段时间的小结：次数、平均、最高、最低、超出参考范围次数（组合指标只给次数和超出次数）
function summary(m, list) {
  if (!list.length) return null;
  const out = list.filter(r => outOfRange(m, r)).length;
  if (isGroup(m)) return { count: list.length, out };
  const vs = list.map(r => r.v);
  const avg = vs.reduce((s, v) => s + v, 0) / vs.length;
  const res = { count: list.length, avg: fmt(m, avg), max: fmt(m, Math.max(...vs)), min: fmt(m, Math.min(...vs)), out };
  if (m.kind === 'bp') {
    const v2 = list.map(r => r.v2).filter(v => v !== undefined);
    if (v2.length) res.avg = `${res.avg}/${fmt(m, v2.reduce((s, v) => s + v, 0) / v2.length)}`;
  }
  return res;
}

// ---------- 备份 ----------
function exportData() {
  const ms = allMetrics();
  const rs = {};
  ms.forEach(m => { rs[m.id] = readings(m.id); });
  return { metrics: ms, readings: rs };
}
// 合并：同一指标/读数保留较新修改
function importData(data) {
  if (!data || !Array.isArray(data.metrics)) return { metrics: 0, readings: 0 };
  const list = allMetrics();
  let nm = 0, nr = 0;
  data.metrics.forEach(m => {
    const i = list.findIndex(x => x.id === m.id);
    if (i < 0) { list.push(m); nm++; } else if ((m.updatedAt || '') > (list[i].updatedAt || '')) { list[i] = m; nm++; }
  });
  set(K_METRICS, list);
  Object.keys(data.readings || {}).forEach(mid => {
    const cur = readings(mid);
    const local = list.find(x => x.id === mid);
    (data.readings[mid] || []).forEach(r0 => {
      // 本机已转为化验单、备份里还是单值读数：放进转换时选的那个子项
      let r = r0;
      if (local && local.kind === 'group' && r.vals === undefined && r.v !== undefined && local.convertTarget) {
        const { v, v2, ...rest } = r;
        r = { ...rest, vals: { [local.convertTarget]: v }, ranges: {} };
      }
      const i = cur.findIndex(x => x.id === r.id);
      if (i < 0) { cur.push(r); nr++; } else if ((r.updatedAt || '') > (cur[i].updatedAt || '')) { cur[i] = r; nr++; }
    });
    set(MR(mid), sortReadings(cur));
  });
  return { metrics: nm, readings: nr };
}

module.exports = {
  PRESETS, isGroup, presetItems, convertToGroup, convertBackup, undoConvert, lostIfUndo, listMetrics, getMetric, availablePresets, saveMetric, addPreset, removeMetric, removeMemberMetrics,
  readings, saveReading, removeReading, latest, readingsForRecord, filterReadings, summary,
  outOfRange, outParts, itemOut, groupValues, fmt, valueText, rangeText, rangePair, tms, nowT, exportData, importData
};
