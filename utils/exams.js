// 一家医记 · 检查项目别名（合并）
// 不改任何就诊记录里写的检查名，只记一张「A 归到 B」的对照表；撤销就是删掉这一条，记录原样回来。
// 比较时不分大小写。存储键 'examAlias'：[{ from, to, at }]

const K = 'examAlias';
const low = s => (s || '').trim().toLowerCase();

function get() { try { const v = wx.getStorageSync(K); return Array.isArray(v) ? v : []; } catch (e) { return []; } }
function set(v) { wx.setStorageSync(K, v); }

// 顺着对照表找到最终名字（最多走 10 步，防止绕圈）
function canonical(name, list) {
  list = list || get();
  let cur = (name || '').trim();
  for (let i = 0; i < 10; i++) {
    const a = list.find(x => low(x.from) === low(cur));
    if (!a) break;
    cur = a.to;
  }
  return cur;
}
// 把 from 合并到 to：以后 from 的历次记录都归到 to 下面
function merge(from, to) {
  const list = get();
  const target = canonical(to, list);
  if (!from || !target || low(canonical(from, list)) === low(target)) return false;
  const next = list.filter(x => low(x.from) !== low(from));
  next.push({ from: from.trim(), to: target, at: new Date().toISOString() });
  set(next);
  return true;
}
// 撤销：把 name 从合并里拿出来，恢复成单独一项
function unmerge(name) { set(get().filter(x => low(x.from) !== low(name))); }
// 归到 name 下的其他写法（直接或间接）
function aliasesOf(name) {
  const list = get();
  return list.filter(x => low(canonical(x.from, list)) === low(name) && low(x.from) !== low(name)).map(x => x.from);
}

function exportData() { return get(); }
function importData(items) {
  if (!Array.isArray(items)) return 0;
  const list = get();
  let n = 0;
  items.forEach(x => { if (x && x.from && x.to && !list.some(y => low(y.from) === low(x.from))) { list.push(x); n++; } });
  set(list);
  return n;
}

module.exports = { canonical, merge, unmerge, aliasesOf, all: get, exportData, importData };
