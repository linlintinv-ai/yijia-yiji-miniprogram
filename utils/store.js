// 一家医记 · 本地数据层
// 所有数据只存在本机：文字存在本地缓存（每条记录一个键），照片存在小程序本地文件区。

const K_MEMBERS = 'members';
const K_CURRENT = 'currentMember';
const K_INDEX = 'recIndex';
const K_LAST_BACKUP = 'lastBackup';
const K_DICT = 'dict';
const REC = id => 'rec_' + id;
const PHOTO_DIR = `${wx.env.USER_DATA_PATH}/photos`;

const fs = () => wx.getFileSystemManager();
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

function get(key, fallback) {
  try {
    const v = wx.getStorageSync(key);
    return v === '' || v === undefined || v === null ? fallback : v;
  } catch (e) { return fallback; }
}
function set(key, value) { wx.setStorageSync(key, value); }

function ensureInit() {
  if (!get(K_MEMBERS, null)) {
    const me = { id: uid(), name: '我' };
    set(K_MEMBERS, [me]);
    set(K_CURRENT, me.id);
  }
  if (!get(K_INDEX, null)) set(K_INDEX, []);
  if (!get(K_DICT, null)) set(K_DICT, { hospitals: [], depts: [], exams: [], drugs: [], tags: [] });
  try { fs().accessSync(PHOTO_DIR); } catch (e) { try { fs().mkdirSync(PHOTO_DIR, true); } catch (e2) {} }
}

// ---------- 家人 ----------
function getMembers() { return get(K_MEMBERS, []); }
function getCurrentId() {
  const ms = getMembers();
  const cur = get(K_CURRENT, '');
  return ms.some(m => m.id === cur) ? cur : (ms[0] && ms[0].id);
}
function getCurrent() { const id = getCurrentId(); return getMembers().find(m => m.id === id); }
function setCurrent(id) { set(K_CURRENT, id); }
function addMember(name) {
  const ms = getMembers();
  const m = { id: uid(), name: name.trim() };
  ms.push(m); set(K_MEMBERS, ms); return m;
}
function renameMember(id, name) {
  set(K_MEMBERS, getMembers().map(m => (m.id === id ? { ...m, name: name.trim() } : m)));
}
function removeMember(id) {
  const ms = getMembers();
  if (ms.length <= 1) return false;
  getRecords(id).forEach(r => removeRecord(r.id));
  set(K_MEMBERS, ms.filter(m => m.id !== id));
  if (get(K_CURRENT, '') === id) set(K_CURRENT, ms.find(m => m.id !== id).id);
  return true;
}

// ---------- 常用词 ----------
function getDict() { return get(K_DICT, { hospitals: [], depts: [], exams: [], drugs: [], tags: [] }); }
function remember(field, values) {
  const d = getDict();
  const list = d[field] || [];
  (Array.isArray(values) ? values : [values]).forEach(v => {
    v = (v || '').trim();
    if (!v) return;
    const i = list.indexOf(v);
    if (i >= 0) list.splice(i, 1);
    list.unshift(v);
  });
  d[field] = list.slice(0, 30);
  set(K_DICT, d);
}

// ---------- 就诊记录 ----------
function getRecord(id) { return get(REC(id), null); }
function allIds() { return get(K_INDEX, []); }
function getRecords(memberId) {
  const mid = memberId || getCurrentId();
  return allIds().map(getRecord).filter(r => r && r.memberId === mid)
    .sort((a, b) => (b.date + b.createdAt).localeCompare(a.date + a.createdAt));
}
function saveRecord(rec) {
  const isNew = !rec.id;
  const now = new Date().toISOString();
  const r = { ...rec };
  if (isNew) { r.id = uid(); r.createdAt = now; r.memberId = r.memberId || getCurrentId(); }
  r.updatedAt = now;
  set(REC(r.id), r);
  if (isNew) set(K_INDEX, [r.id, ...allIds()]);
  remember('hospitals', r.hospital);
  remember('depts', r.dept);
  remember('exams', r.exams || []);
  remember('tags', r.tags || []);
  remember('drugs', (r.drugs || []).map(d => d.name));
  return r;
}
function removeRecord(id) {
  const r = getRecord(id);
  if (r) (r.photos || []).forEach(p => { try { fs().unlinkSync(p); } catch (e) {} });
  wx.removeStorageSync(REC(id));
  set(K_INDEX, allIds().filter(x => x !== id));
}

// 把临时图片压缩后存进本地文件区，返回永久路径
function persistPhoto(tempPath) {
  return new Promise(resolve => {
    const save = src => {
      const ext = (src.split('.').pop() || 'jpg').slice(0, 4);
      const dest = `${PHOTO_DIR}/${uid()}.${ext}`;
      fs().saveFile({
        tempFilePath: src, filePath: dest,
        success: () => resolve(dest),
        fail: () => fs().copyFile({ srcPath: src, destPath: dest, success: () => resolve(dest), fail: () => resolve(src) })
      });
    };
    wx.compressImage({ src: tempPath, quality: 70, success: r => save(r.tempFilePath), fail: () => save(tempPath) });
  });
}
function deletePhoto(path) { try { fs().unlinkSync(path); } catch (e) {} }

// ---------- 搜索 ----------
function search(keyword, memberId) {
  const k = (keyword || '').trim().toLowerCase();
  if (!k) return [];
  return getRecords(memberId).filter(r => {
    const hay = [r.hospital, r.dept, r.doctor, r.reason, r.result, r.note, (r.exams || []).join(' '), (r.tags || []).join(' '),
      (r.drugs || []).map(d => [d.name, d.usage, d.note].join(' ')).join(' ')].join(' ').toLowerCase();
    return hay.indexOf(k) >= 0;
  });
}

// ---------- 用药历史 ----------
function drugHistory(memberId) {
  const map = {};
  getRecords(memberId).forEach(r => (r.drugs || []).forEach(d => {
    if (!d.name) return;
    (map[d.name] = map[d.name] || []).push({ ...d, recordId: r.id, date: r.date, hospital: r.hospital, doctor: r.doctor });
  }));
  return Object.keys(map).map(name => ({ name, items: map[name], last: map[name][0].date }))
    .sort((a, b) => b.last.localeCompare(a.last));
}

// ---------- 复查与备份提醒 ----------
function today() {
  const d = new Date();
  const p = n => (n < 10 ? '0' + n : '' + n);
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
function upcomingReviews(memberId) {
  const t = today();
  const limit = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10);
  return getRecords(memberId).filter(r => r.nextReview && r.nextReview >= t && r.nextReview <= limit)
    .sort((a, b) => a.nextReview.localeCompare(b.nextReview));
}
function needBackup() {
  if (!allIds().length) return false;
  const last = get(K_LAST_BACKUP, '');
  return !last || (Date.now() - new Date(last).getTime()) > 30 * 864e5;
}

// ---------- 导出 / 导入 ----------
function exportAll() {
  const recs = allIds().map(getRecord).filter(Boolean).map(r => ({
    ...r,
    photoData: (r.photos || []).map(p => {
      try { return { ext: p.split('.').pop(), data: fs().readFileSync(p, 'base64') }; } catch (e) { return null; }
    }).filter(Boolean),
    photos: []
  }));
  const payload = { app: 'yijia-yiji', version: 1, exportedAt: new Date().toISOString(), members: getMembers(), dict: getDict(), records: recs };
  const path = `${wx.env.USER_DATA_PATH}/一家医记备份_${today()}.json`;
  fs().writeFileSync(path, JSON.stringify(payload), 'utf8');
  return path;
}
function markBackedUp() { set(K_LAST_BACKUP, new Date().toISOString()); }
function lastBackup() { return get(K_LAST_BACKUP, ''); }

// 合并导入：同 id 的记录覆盖，其余保留
function importFrom(path) {
  const data = JSON.parse(fs().readFileSync(path, 'utf8'));
  if (data.app !== 'yijia-yiji') throw new Error('不是一家医记的备份文件');
  const ms = getMembers();
  (data.members || []).forEach(m => { if (!ms.some(x => x.id === m.id)) ms.push(m); });
  set(K_MEMBERS, ms);
  const ids = allIds();
  let n = 0;
  (data.records || []).forEach(r => {
    const photos = (r.photoData || []).map(p => {
      const dest = `${PHOTO_DIR}/${uid()}.${p.ext || 'jpg'}`;
      try { fs().writeFileSync(dest, p.data, 'base64'); return dest; } catch (e) { return null; }
    }).filter(Boolean);
    const rec = { ...r, photos };
    delete rec.photoData;
    set(REC(rec.id), rec);
    if (ids.indexOf(rec.id) < 0) ids.unshift(rec.id);
    n++;
  });
  set(K_INDEX, ids);
  const d = getDict();
  Object.keys(data.dict || {}).forEach(k => { d[k] = Array.from(new Set([...(d[k] || []), ...data.dict[k]])).slice(0, 30); });
  set(K_DICT, d);
  return n;
}

module.exports = {
  ensureInit, uid, today,
  getMembers, getCurrent, getCurrentId, setCurrent, addMember, renameMember, removeMember,
  getDict, getRecord, getRecords, saveRecord, removeRecord, persistPhoto, deletePhoto,
  search, drugHistory, upcomingReviews, needBackup,
  exportAll, markBackedUp, lastBackup, importFrom
};
