// 一家医记 · 待办（待复诊 / 待检查 / 待买药）
// 可手动新建；就诊记录里填的「下次复查」会自动生成一条待复诊，改日期会跟着改，清掉日期会自动删掉（已完成的保留）。

const K_TODOS = 'todos';
const K_MIGRATED = 'todosFromRecords';
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

const TYPES = [
  { key: 'review', label: '待复诊', hint: '如 邵逸夫医院 生殖科' },
  { key: 'exam', label: '待检查', hint: '如 甲功复查、B超' },
  { key: 'drug', label: '待买药', hint: '如 二甲双胍 2 盒' }
];
const typeLabel = k => (TYPES.find(t => t.key === k) || TYPES[0]).label;

function get(key, fallback) {
  try { const v = wx.getStorageSync(key); return v === '' || v === undefined || v === null ? fallback : v; } catch (e) { return fallback; }
}
function set(key, v) { wx.setStorageSync(key, v); }
const now = () => new Date().toISOString();
function today() {
  const d = new Date(), p = n => (n < 10 ? '0' + n : '' + n);
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function all() { return get(K_TODOS, []); }
function getTodo(id) { return all().find(t => t.id === id) || null; }

// 未完成在前：有日期的按日期，没日期的排后；已完成按完成时间倒序
function sortTodos(list) {
  const open = list.filter(t => !t.done).sort((a, b) => {
    if (!a.due && !b.due) return (a.createdAt || '').localeCompare(b.createdAt || '');
    if (!a.due) return 1;
    if (!b.due) return -1;
    return (a.due + (a.time || '')).localeCompare(b.due + (b.time || ''));
  });
  const done = list.filter(t => t.done).sort((a, b) => (b.doneAt || '').localeCompare(a.doneAt || ''));
  return open.concat(done);
}
// memberId 传 'all' 表示全家
function list(memberId) { return sortTodos(all().filter(t => memberId === 'all' || t.memberId === memberId)); }

function save(t) {
  const items = all();
  const out = { type: 'review', title: '', due: '', time: '', note: '', done: false, doneAt: '', ...t, title: (t.title || '').trim(), updatedAt: now() };
  if (!out.id) { out.id = uid(); out.createdAt = out.updatedAt; items.push(out); }
  else { const i = items.findIndex(x => x.id === out.id); if (i >= 0) items[i] = out; else items.push(out); }
  set(K_TODOS, items);
  return out;
}
function setDone(id, done) {
  const t = getTodo(id);
  if (!t) return null;
  return save({ ...t, done: !!done, doneAt: done ? now() : '' });
}
function remove(id) { set(K_TODOS, all().filter(t => t.id !== id)); }
function removeMember(memberId) { set(K_TODOS, all().filter(t => t.memberId !== memberId)); }

// ---------- 和就诊记录联动 ----------
function syncFromRecord(r) {
  const items = all();
  const i = items.findIndex(t => t.recordId === r.id);
  if (!r.nextReview) {
    if (i >= 0 && !items[i].done) { items.splice(i, 1); set(K_TODOS, items); }
    return null;
  }
  const title = `${r.hospital}${r.dept ? ' ' + r.dept : ''}`;
  if (i < 0) return save({ type: 'review', title, due: r.nextReview, time: r.nextTime || '', memberId: r.memberId, recordId: r.id, auto: true });
  const t = items[i];
  const moved = t.due !== r.nextReview || (t.time || '') !== (r.nextTime || '');
  if (!moved && t.title === title) return t;
  // 日期改了：当作新的一次复诊，重新变成未完成
  return save({ ...t, title, due: r.nextReview, time: r.nextTime || '', done: moved ? false : t.done, doneAt: moved ? '' : t.doneAt });
}
function removeForRecord(recordId) {
  set(K_TODOS, all().filter(t => !(t.recordId === recordId && !t.done)));
}
// 0.4.0 第一次打开：把今天及以后的「下次复查」补成待办（过去的不补，免得一堆过期提醒）
function migrateFromRecords(records) {
  if (get(K_MIGRATED, false)) return 0;
  const t = today();
  let n = 0;
  records.forEach(r => { if (r.nextReview && r.nextReview >= t) { syncFromRecord(r); n++; } });
  set(K_MIGRATED, true);
  return n;
}

// 导入旧备份（没有待办数据）后：给今天及以后的复查日期补上待办
function ensureForRecords(records) {
  const t = today();
  const have = {};
  all().forEach(x => { if (x.recordId) have[x.recordId] = 1; });
  let n = 0;
  records.forEach(r => { if (r.nextReview && r.nextReview >= t && !have[r.id]) { syncFromRecord(r); n++; } });
  return n;
}

// 即将到期：未完成、有日期、在 days 天内（含已过期）
function upcoming(memberId, days, types) {
  const limit = new Date(Date.now() + days * 864e5);
  const p = n => (n < 10 ? '0' + n : '' + n);
  const lim = `${limit.getFullYear()}-${p(limit.getMonth() + 1)}-${p(limit.getDate())}`;
  return list(memberId).filter(x => !x.done && x.due && x.due <= lim && (!types || types.indexOf(x.type) >= 0));
}
function isOverdue(t) { return !t.done && !!t.due && t.due < today(); }

// ---------- 备份 ----------
function exportData() { return all(); }
function importData(items) {
  if (!Array.isArray(items)) return 0;
  const cur = all();
  let n = 0;
  items.forEach(t => {
    const i = cur.findIndex(x => x.id === t.id);
    if (i < 0) { cur.push(t); n++; } else if ((t.updatedAt || '') > (cur[i].updatedAt || '')) { cur[i] = t; n++; }
  });
  set(K_TODOS, cur);
  set(K_MIGRATED, true);
  return n;
}

module.exports = {
  TYPES, typeLabel, list, getTodo, save, setDone, remove, removeMember,
  syncFromRecord, removeForRecord, migrateFromRecords, ensureForRecords, upcoming, isOverdue, exportData, importData
};
