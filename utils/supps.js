// 一家医记 · 长期在吃（补剂、自己长期吃的药）
// 和处方药分开：处方药挂在某次就诊下；这里是天天吃、和看病无关的。只记录，不给任何吃法建议。
// 存储键 'supps'：[{ id, memberId, name, brand, dose, unit, times:[], startDate, status:'on'|'off', stopDate, stopReason,
//   note, stock, stockDate, remindDays, history:[{date, text}], createdAt, updatedAt }]
// 快吃完提醒：填了「还剩多少」，按每天吃的量估算吃完的日期，提前 remindDays 天生成一条「待买药」待办。

const todos = require('./todos');
const K = 'supps';
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const TIMES = ['早', '中', '晚', '睡前'];
const UNITS = ['片', '粒', '袋', '滴', 'mg', 'μg', 'IU', 'ml', '勺'];
// 0.5.3：kind 区分「营养补剂」(supp) 和「非处方药」(otc)；旧数据没有 kind 按补剂处理
const KINDS = [{ key: 'supp', label: '营养补剂' }, { key: 'otc', label: '非处方药' }];
const kindOf = s => (s && s.kind === 'otc' ? 'otc' : 'supp');
// 成分（选填）：每份含多少，单位 mg / μg / IU / g
const ING_UNITS = ['mg', 'μg', 'IU', 'g'];

function get() { try { const v = wx.getStorageSync(K); return Array.isArray(v) ? v : []; } catch (e) { return []; } }
function set(v) { wx.setStorageSync(K, v); }
const p2 = n => (n < 10 ? '0' + n : '' + n);
const ymd = d => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
function today() { return ymd(new Date()); }
function dayNum(s) { const [y, m, d] = s.split('-').map(Number); return Math.round(new Date(y, m - 1, d).getTime() / 864e5); }
function addDays(s, n) { const [y, m, d] = s.split('-').map(Number); return ymd(new Date(y, m - 1, d + n)); }
const num = s => (s === '' || s === undefined || s === null || isNaN(Number(s)) ? null : Number(s));

function all() { return get(); }
function getSupp(id) { return get().find(x => x.id === id) || null; }
// 在吃的在前，按开始时间；已停的在后，按停用时间倒序
// kind 不传时返回全部
function list(memberId, kind) {
  const xs = get().filter(x => (memberId === 'all' || x.memberId === memberId) && (!kind || kindOf(x) === kind));
  const on = xs.filter(x => x.status !== 'off').sort((a, b) => (a.startDate || '').localeCompare(b.startDate || '') || a.name.localeCompare(b.name));
  const off = xs.filter(x => x.status === 'off').sort((a, b) => (b.stopDate || '').localeCompare(a.stopDate || ''));
  return on.concat(off);
}

function doseText(s) {
  const d = (s.dose !== '' && s.dose !== undefined && s.dose !== null) ? `每次 ${s.dose}${s.unit || ''}` : '';
  const t = (s.times || []).length ? (s.times.length === 1 ? '每天' + s.times[0] : '每天 ' + s.times.join('、')) : '';
  return [d, t].filter(Boolean).join(' · ');
}
// 每天吃多少（同一单位）：每次剂量 × 每天次数
function perDay(s) { const d = num(s.dose); const n = (s.times || []).length; return d && n ? d * n : null; }

// ---------- 成分（选填）----------
// 没填成分的补剂一律按「未填」处理：不参与每日量和合计，也不提示去填
function ingredients(s) {
  return ((s && s.ingredients) || []).filter(x => x && (x.name || '').trim() && num(x.amount) !== null)
    .map(x => ({ name: x.name.trim(), amount: num(x.amount), unit: x.unit || 'mg' }));
}
const r3 = n => Math.round(n * 1000) / 1000;
function ingText(list) { return list.map(x => `${x.name} ${r3(x.amount)}${x.unit}`).join('、'); }
// 每种成分的每日量 = 每份剂量 × 每次份数 × 每日次数
function dailyIngredients(s) {
  const ings = ingredients(s), pd = perDay(s);
  if (!ings.length || !pd) return [];
  return ings.map(x => ({ name: x.name, unit: x.unit, perServing: x.amount, daily: r3(x.amount * pd) }));
}
// 质量单位换算后再相加（mg/μg/g），IU 单独算
const MASS = { 'μg': 0.001, 'mg': 1, 'g': 1000 };
function fmtMass(mg) {
  if (mg >= 1000) return { amount: r3(mg / 1000), unit: 'g' };
  if (mg < 1) return { amount: r3(mg * 1000), unit: 'μg' };
  return { amount: r3(mg), unit: 'mg' };
}
// 按成分合计：只汇总在吃的、填了成分的补剂；同一成分（不分大小写）跨补剂相加。只给数字，不判断多少合适
function ingredientTotals(memberId) {
  const map = {};
  list(memberId, 'supp').filter(s => s.status !== 'off').forEach(s => {
    dailyIngredients(s).forEach(x => {
      const isMass = MASS[x.unit] !== undefined;
      const key = x.name.toLowerCase() + '|' + (isMass ? 'mass' : x.unit);
      const g = map[key] = map[key] || { name: x.name, unit: isMass ? 'mass' : x.unit, units: {}, total: 0, from: [] };
      g.units[x.unit] = 1;
      g.total += isMass ? x.daily * MASS[x.unit] : x.daily;
      g.from.push({ supp: s.name, daily: x.daily, unit: x.unit });
    });
  });
  return Object.keys(map).map(k => {
    const g = map[k];
    let amount = r3(g.total), unit = g.unit;
    if (unit === 'mass') {
      const only = Object.keys(g.units);
      if (only.length === 1) { amount = r3(g.total / MASS[only[0]]); unit = only[0]; }
      else { const f = fmtMass(g.total); amount = f.amount; unit = f.unit; }
    }
    return { name: g.name, amount, unit, from: g.from };
  }).sort((a, b) => a.name.localeCompare(b.name));
}
// 变更记录里用的「当时吃的量」：份数、次数、成分
function amountText(s) {
  const base = doseText(s) || '未填剂量';
  const ings = ingredients(s);
  return ings.length ? `${base}（每份 ${ingText(ings)}）` : base;
}
// 估算：还剩几天、哪天吃完
function stockInfo(s, onDay) {
  const st = num(s.stock), pd = perDay(s);
  if (st === null || !pd || !s.stockDate || s.status === 'off') return null;
  const t = onDay || today();
  const used = Math.max(0, dayNum(t) - dayNum(s.stockDate)) * pd;
  const left = Math.max(0, st - used);
  const daysLeft = Math.floor(left / pd);
  return { left: Math.round(left * 10) / 10, daysLeft, runOut: addDays(t, daysLeft) };
}

function save(input) {
  const xs = get();
  const old = input.id ? xs.find(x => x.id === input.id) : null;
  const out = {
    kind: 'supp', brand: '', dose: '', unit: '片', times: [], startDate: '', status: 'on', stopDate: '', stopReason: '', note: '',
    stock: '', stockDate: '', remindDays: 7, history: [], ingredients: [],
    ...input, name: (input.name || '').trim(), updatedAt: new Date().toISOString()
  };
  out.kind = kindOf(out);
  out.ingredients = (out.ingredients || []).filter(x => x && ((x.name || '').trim() || String(x.amount || '').trim()))
    .map(x => ({ name: (x.name || '').trim(), amount: String(x.amount === undefined ? '' : x.amount).trim(), unit: x.unit || 'mg' }));
  // 剂量（份数、次数、成分）或状态变了：留一条变更记录 { date, field, from, to, text }
  if (old) {
    const before = amountText(old), after = amountText(out);
    out.history = (old.history || []).slice();
    if (before !== after) out.history.push({ date: today(), field: 'amount', from: before, to: after, text: `${before} → ${after}` });
    const stLabel = x => (x.status === 'off' ? '已停' + (x.stopReason ? '（' + x.stopReason + '）' : '') : '在用');
    if ((old.status === 'off') !== (out.status === 'off')) {
      const from = stLabel(old), to = stLabel(out);
      out.history.push({ date: out.status === 'off' ? (out.stopDate || today()) : today(), field: 'status', from, to, text: `${from} → ${to}` });
    }
    // 剩余数量改了：按今天重新起算
    if (String(old.stock) !== String(out.stock)) out.stockDate = out.stock === '' ? '' : today();
  } else if (out.stock !== '') out.stockDate = today();
  if (out.status === 'off' && !out.stopDate) out.stopDate = today();
  if (out.status !== 'off') { out.stopDate = ''; out.stopReason = ''; }
  if (!out.id) { out.id = uid(); out.createdAt = out.updatedAt; xs.push(out); }
  else { const i = xs.findIndex(x => x.id === out.id); if (i >= 0) xs[i] = out; else xs.push(out); }
  set(xs);
  syncTodo(out);
  return out;
}
function remove(id) {
  set(get().filter(x => x.id !== id));
  todos.list('all').filter(t => t.suppId === id && !t.done).forEach(t => todos.remove(t.id));
}
function removeMember(memberId) { get().filter(x => x.memberId === memberId).forEach(x => remove(x.id)); }

// ---------- 快吃完提醒 → 待买药 ----------
function syncTodo(s, onDay) {
  const t = onDay || today();
  const auto = todos.list('all').find(x => x.suppId === s.id && !x.done);
  const info = stockInfo(s, t);
  const need = info && dayNum(info.runOut) - dayNum(t) <= (num(s.remindDays) === null ? 7 : num(s.remindDays));
  if (!need) { if (auto) todos.remove(auto.id); return null; }
  const title = `${s.name}${s.brand ? '（' + s.brand + '）' : ''} 快吃完了`;
  const note = `按每天 ${perDay(s)}${s.unit || ''} 估算，约剩 ${info.left}${s.unit || ''}。`;
  if (auto) return todos.save({ ...auto, title, due: info.runOut, note });
  return todos.save({ type: 'drug', title, due: info.runOut, note, memberId: s.memberId, suppId: s.id, auto: true });
}
// 每次打开时把所有在吃的过一遍（剩余量随天数减少）
function syncAll(onDay) { get().forEach(s => syncTodo(s, onDay)); }

// ---------- 备份 ----------
function exportData() { return get(); }
function importData(items) {
  if (!Array.isArray(items)) return 0;
  const cur = get();
  let n = 0;
  items.forEach(x => {
    const i = cur.findIndex(y => y.id === x.id);
    if (i < 0) { cur.push(x); n++; } else if ((x.updatedAt || '') > (cur[i].updatedAt || '')) { cur[i] = x; n++; }
  });
  set(cur);
  return n;
}

module.exports = { TIMES, UNITS, KINDS, ING_UNITS, kindOf, ingredients, ingText, dailyIngredients, ingredientTotals, amountText, all, list, getSupp, save, remove, removeMember, doseText, perDay, stockInfo, syncTodo, syncAll, exportData, importData, today };
