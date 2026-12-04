// 一家医记 · 本地数据层
// 所有数据只存在本机：文字存在本地缓存（每条记录一个键），照片存在小程序本地文件区。
// 微信给每个小程序的本地文件总共 200MB，所以照片保存时压缩到 1MB 以内（文字仍清楚）。

const zip = require('./zip');
const metrics = require('./metrics');
const todos = require('./todos');
const exams = require('./exams');
const supps = require('./supps');
const { COST_CATS } = require('./const');

const K_MEMBERS = 'members';
const K_CURRENT = 'currentMember';
const K_INDEX = 'recIndex';
const K_LAST_BACKUP = 'lastBackup';
const K_DICT = 'dict';
const K_DRAFTS = 'drafts';
const REC = id => 'rec_' + id;
const PHOTO_DIR = `${wx.env.USER_DATA_PATH}/photos`;
const EXPORT_DIR = `${wx.env.USER_DATA_PATH}/export`;

const PHOTO_MAX = 1024 * 1024;           // 单张照片目标上限 1MB
const PART_LIMIT = 20 * 1024 * 1024;     // 每个备份包约 20MB
const SPACE_TOTAL = 200 * 1024 * 1024;   // 微信本地文件总空间
const SPACE_WARN = 150 * 1024 * 1024;    // 超过就提醒先备份
const BACKUP_VERSION = 3; // 3：0.5.0 起，含组合指标、检查合并对照表

const fs = () => wx.getFileSystemManager();
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const base = p => (p || '').split('/').pop();

function get(key, fallback) {
  try {
    const v = wx.getStorageSync(key);
    return v === '' || v === undefined || v === null ? fallback : v;
  } catch (e) { return fallback; }
}
function set(key, value) { wx.setStorageSync(key, value); }
function ensureDir(dir) { try { fs().accessSync(dir); } catch (e) { try { fs().mkdirSync(dir, true); } catch (e2) {} } }

function ensureInit() {
  if (!get(K_MEMBERS, null)) {
    const me = { id: uid(), name: '我' };
    set(K_MEMBERS, [me]);
    set(K_CURRENT, me.id);
  }
  if (!get(K_INDEX, null)) set(K_INDEX, []);
  if (!get(K_DICT, null)) set(K_DICT, { hospitals: [], depts: [], exams: [], drugs: [], tags: [] });
  ensureDir(PHOTO_DIR);
  clearExports();
  cleanOrphanPhotos();
  todos.migrateFromRecords(allRecords());
  supps.syncAll();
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
  metrics.removeMemberMetrics(id);
  todos.removeMember(id);
  supps.removeMember(id);
  set(K_MEMBERS, ms.filter(m => m.id !== id));
  if (get(K_CURRENT, '') === id) set(K_CURRENT, ms.find(m => m.id !== id).id);
  return true;
}

// ---------- 常用词（不分大小写去重，保留最近一次的写法） ----------
function getDict() { return get(K_DICT, { hospitals: [], depts: [], exams: [], drugs: [], tags: [] }); }
function remember(field, values) {
  const d = getDict();
  let list = d[field] || [];
  (Array.isArray(values) ? values : [values]).forEach(v => {
    v = (v || '').trim();
    if (!v) return;
    list = list.filter(x => x.toLowerCase() !== v.toLowerCase());
    list.unshift(v);
  });
  d[field] = list.slice(0, 30);
  set(K_DICT, d);
}
function forget(field, value) {
  const d = getDict();
  d[field] = (d[field] || []).filter(x => x !== value);
  set(K_DICT, d);
  return d;
}

// ---------- 就诊记录 ----------
// 旧版只有一个「花费」：读出来时放进「其他」，不丢数据
function normalize(r) {
  if (!r) return r;
  const out = { ...r };
  if (!out.costs) out.costs = out.cost ? { other: String(out.cost) } : {};
  out.exp = { stars: 0, tags: [], text: '', ...(out.exp || {}) };
  out.photoRot = out.photoRot || {};
  out.photos = out.photos || [];
  out.nextTime = out.nextTime || '';
  return out;
}
function costTotal(r) {
  const c = (r && r.costs) || {};
  const t = COST_CATS.reduce((s, k) => s + (parseFloat(c[k.key]) || 0), 0);
  return Math.round(t * 100) / 100;
}
function getRecord(id) { return normalize(get(REC(id), null)); }
function allIds() { return get(K_INDEX, []); }
function allRecords() { return allIds().map(getRecord).filter(Boolean); }
function getRecords(memberId) {
  const mid = memberId || getCurrentId();
  return allRecords().filter(r => r.memberId === mid)
    .sort((a, b) => (b.date + b.createdAt).localeCompare(a.date + a.createdAt));
}
function saveRecord(rec) {
  const isNew = !rec.id;
  const now = new Date().toISOString();
  const r = normalize({ ...rec });
  if (isNew) { r.id = uid(); r.createdAt = now; r.memberId = r.memberId || getCurrentId(); }
  r.updatedAt = now;
  const total = costTotal(r);
  r.cost = total ? String(total) : '';
  set(REC(r.id), r);
  if (isNew) set(K_INDEX, [r.id, ...allIds()]);
  remember('hospitals', r.hospital);
  remember('depts', r.dept);
  remember('exams', r.exams || []);
  remember('tags', r.tags || []);
  remember('drugs', (r.drugs || []).map(d => d.name));
  todos.syncFromRecord(r);
  return r;
}
// 只改照片角度（看图页在详情里旋转时用），不改修改时间以外的内容
function setPhotoRotation(id, name, deg) {
  const r = getRecord(id);
  if (!r) return;
  r.photoRot = { ...r.photoRot, [name]: deg };
  r.updatedAt = new Date().toISOString();
  set(REC(id), r);
}
function removeRecord(id) {
  const r = getRecord(id);
  if (r) (r.photos || []).forEach(deletePhoto);
  wx.removeStorageSync(REC(id));
  set(K_INDEX, allIds().filter(x => x !== id));
  todos.removeForRecord(id);
}

// ---------- 草稿（没点保存就退出时，下次可以恢复） ----------
function getDrafts() { return get(K_DRAFTS, {}); }
function getDraft(key) { return getDrafts()[key] || null; }
function saveDraft(key, form) {
  const d = getDrafts();
  d[key] = { form, savedAt: new Date().toISOString() };
  set(K_DRAFTS, d);
}
function clearDraft(key) {
  const d = getDrafts();
  if (!d[key]) return;
  delete d[key];
  set(K_DRAFTS, d);
}

// ---------- 照片 ----------
function fileSize(path) {
  return new Promise(resolve => fs().getFileInfo({ filePath: path, success: r => resolve(r.size), fail: () => resolve(Infinity) }));
}
function imageInfo(path) {
  return new Promise(resolve => wx.getImageInfo({ src: path, success: resolve, fail: () => resolve(null) }));
}
function compress(src, quality, width) {
  return new Promise(resolve => {
    const opt = { src, quality, success: r => resolve(r.tempFilePath), fail: () => resolve(null) };
    if (width) opt.compressedWidth = width;
    wx.compressImage(opt);
  });
}
// 1MB 以内原样保存；更大的逐级压缩：长边 2560 → 2048 → 1600，直到 1MB 以内
async function shrink(tempPath, size) {
  if (size === undefined) size = await fileSize(tempPath);
  if (size <= PHOTO_MAX) return tempPath;
  const info = await imageInfo(tempPath);
  const w = info ? info.width : 0, h = info ? info.height : 0;
  const long = Math.max(w, h);
  let best = tempPath, bestSize = size;
  for (const step of [{ edge: 2560, q: 80 }, { edge: 2048, q: 72 }, { edge: 1600, q: 65 }]) {
    const width = long > step.edge ? Math.round(w * step.edge / long) : 0;
    const out = await compress(tempPath, step.q, width);
    if (!out) continue;
    const s = await fileSize(out);
    if (s < bestSize) { best = out; bestSize = s; }
    if (s <= PHOTO_MAX) break;
  }
  return best;
}
function persistPhoto(tempPath, size) {
  return shrink(tempPath, size).then(src => new Promise(resolve => {
    ensureDir(PHOTO_DIR);
    const dest = `${PHOTO_DIR}/${uid()}.jpg`;
    fs().saveFile({
      tempFilePath: src, filePath: dest,
      success: () => resolve(dest),
      fail: () => fs().copyFile({ srcPath: src, destPath: dest, success: () => resolve(dest), fail: () => resolve(null) })
    });
  }));
}
function deletePhoto(path) { try { fs().unlinkSync(path); } catch (e) {} }

// 删掉没有任何记录或草稿在用的照片（比如加了照片却没保存就退出）
function cleanOrphanPhotos() {
  // 读不到记录索引时宁可不清理，绝不误删
  let ids;
  try { ids = wx.getStorageSync(K_INDEX); } catch (e) { return 0; }
  if (!Array.isArray(ids)) return 0;
  const used = {};
  allRecords().forEach(r => r.photos.forEach(p => { used[base(p)] = 1; }));
  if (!Object.keys(used).length && ids.length) return 0;
  const drafts = getDrafts();
  Object.keys(drafts).forEach(k => ((drafts[k].form || {}).photos || []).forEach(p => { used[base(p)] = 1; }));
  let names = [];
  try { names = fs().readdirSync(PHOTO_DIR); } catch (e) { return 0; }
  let n = 0;
  names.forEach(name => { if (!used[name]) { deletePhoto(`${PHOTO_DIR}/${name}`); n++; } });
  return n;
}

// 已用空间：照片 + 文字缓存
function spaceUsage() {
  let photoBytes = 0, photoCount = 0;
  try {
    fs().readdirSync(PHOTO_DIR).forEach(name => {
      try { photoBytes += fs().statSync(`${PHOTO_DIR}/${name}`).size; photoCount++; } catch (e) {}
    });
  } catch (e) {}
  let textBytes = 0, textLimit = 10240;
  try { const si = wx.getStorageInfoSync(); textBytes = si.currentSize * 1024; textLimit = si.limitSize || 10240; } catch (e) {}
  const used = photoBytes + textBytes;
  return {
    used, photoCount,
    usedMB: (used / 1048576).toFixed(1),
    percent: Math.min(100, Math.round(used / SPACE_TOTAL * 100)),
    warn: used >= SPACE_WARN,
    full: used >= SPACE_TOTAL - 10 * 1048576,
    // 文字记录另有 10MB 上限（微信本地缓存），满了会存不进去
    textMB: (textBytes / 1048576).toFixed(1), textLimitMB: Math.round(textLimit / 1024), textWarn: textBytes >= textLimit * 1024 * 0.8
  };
}

// ---------- 搜索 ----------
function search(keyword, memberId) {
  const k = (keyword || '').trim().toLowerCase();
  if (!k) return [];
  return getRecords(memberId).filter(r => {
    const hay = [r.hospital, r.dept, r.doctor, r.reason, r.result, r.note, r.exp.text, r.exp.tags.join(' '),
      (r.exams || []).join(' '), (r.tags || []).join(' '),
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

// ---------- 检查报告：按检查项目归档（不分大小写），不需要另外录入 ----------
// 一次就诊做了几项检查，这次的照片会出现在每一项下面；没写检查但有照片的归到「其他照片」
const OTHER_PHOTOS = '其他照片';
// 合并过的检查名按对照表归到同一组；members 是这一组里实际出现过的写法
function reportGroups(memberId) {
  const map = {};
  const alias = exams.all();
  getRecords(memberId).forEach(r => {
    const names = (r.exams || []).filter(Boolean);
    const keys = names.length ? names : (r.photos.length ? [OTHER_PHOTOS] : []);
    const seen = {};
    keys.forEach(raw => {
      const name = raw === OTHER_PHOTOS ? raw : exams.canonical(raw, alias);
      const k = name.toLowerCase();
      const g = map[k] = map[k] || { name, items: [], members: {} };
      g.members[raw] = 1;
      if (seen[k]) return; // 同一次就诊里两个写法归到同一组，只算一次
      seen[k] = 1;
      g.items.push({ recordId: r.id, date: r.date, hospital: r.hospital, dept: r.dept || '', result: r.result || '', photos: r.photos, photoRot: r.photoRot, asName: raw });
    });
  });
  return Object.keys(map).map(k => {
    const g = map[k];
    return { key: k, name: g.name, items: g.items, names: Object.keys(g.members), count: g.items.length, photoCount: g.items.reduce((n, x) => n + x.photos.length, 0), last: g.items[0].date };
  }).sort((a, b) => (a.name === OTHER_PHOTOS) - (b.name === OTHER_PHOTOS) || b.last.localeCompare(a.last));
}

// ---------- 花费统计 ----------
// memberId 传 'all' 表示全家；from / to 为 YYYY-MM-DD，可为空
function costStats(memberId, from, to) {
  const members = getMembers();
  const recs = (memberId === 'all' ? allRecords() : getRecords(memberId))
    .filter(r => (!from || r.date >= from) && (!to || r.date <= to))
    .map(r => ({ r, total: costTotal(r) }))
    .filter(x => x.total > 0)
    .sort((a, b) => b.r.date.localeCompare(a.r.date));
  const round = n => Math.round(n * 100) / 100;
  const byCat = COST_CATS.map(c => ({
    ...c, amount: round(recs.reduce((s, x) => s + (parseFloat(x.r.costs[c.key]) || 0), 0))
  }));
  const total = round(recs.reduce((s, x) => s + x.total, 0));
  const byMember = members.map(m => ({
    id: m.id, name: m.name, amount: round(recs.filter(x => x.r.memberId === m.id).reduce((s, x) => s + x.total, 0))
  })).filter(m => m.amount > 0);
  const list = recs.map(x => {
    const m = members.find(mm => mm.id === x.r.memberId);
    return { id: x.r.id, date: x.r.date, hospital: x.r.hospital, dept: x.r.dept || '', member: m ? m.name : '', total: x.total };
  });
  return { total, count: recs.length, byCat, byMember, list };
}

// ---------- 就诊提醒与备份提醒 ----------
function today() {
  const d = new Date();
  const p = n => (n < 10 ? '0' + n : '' + n);
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
function upcomingReviews(memberId) {
  const t = today();
  const limit = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10);
  return getRecords(memberId).filter(r => r.nextReview && r.nextReview >= t && r.nextReview <= limit)
    .sort((a, b) => (a.nextReview + a.nextTime).localeCompare(b.nextReview + b.nextTime));
}
// 上次备份后改过多少处（就诊、指标读数、补剂和药物、手动待办）。体验版数据只在本机，删小程序或换手机就没了
function changesSinceBackup() {
  const last = get(K_LAST_BACKUP, '');
  const after = x => x && (!last || (x.updatedAt || x.createdAt || '') > last);
  let n = allRecords().filter(after).length;
  const h = metrics.exportData();
  n += h.metrics.filter(after).length;
  Object.keys(h.readings).forEach(k => { n += h.readings[k].filter(after).length; });
  n += supps.all().filter(after).length;
  n += todos.list('all').filter(t => !t.auto && after(t)).length;
  return n;
}
// 有改动且超过 7 天没备份，或者攒了 20 处改动，就提醒
function needBackup() {
  const n = changesSinceBackup();
  if (!n) return 0;
  const last = get(K_LAST_BACKUP, '');
  const old = !last || (Date.now() - new Date(last).getTime()) > 7 * 864e5;
  return old || n >= 20 ? n : 0;
}
function markBackedUp() { set(K_LAST_BACKUP, new Date().toISOString()); }
function lastBackup() { return get(K_LAST_BACKUP, ''); }

// ---------- 导出：拆成多个 zip 包，每包都带全部文字，照片分摊 ----------
// 包结构：data.json（版本号、全部家人/记录/常用词）+ photos/xxx.jpg（照片原样，不再压缩）
function planBackup() {
  const records = allRecords();
  const photos = [];
  records.forEach(r => r.photos.forEach(p => {
    try { photos.push({ path: p, name: 'photos/' + base(p), size: fs().statSync(p).size }); } catch (e) {}
  }));
  const parts = [];
  let cur = null;
  photos.forEach(ph => {
    if (!cur || (cur.size + ph.size > PART_LIMIT && cur.photos.length)) { cur = { photos: [], size: 0 }; parts.push(cur); }
    cur.photos.push(ph); cur.size += ph.size;
  });
  if (!parts.length) parts.push({ photos: [], size: 0 });
  const payload = {
    app: 'yijia-yiji', version: BACKUP_VERSION, backupId: uid(), exportedAt: new Date().toISOString(),
    members: getMembers(), dict: getDict(), health: metrics.exportData(), todos: todos.exportData(), examAlias: exams.exportData(), supps: supps.exportData(),
    records: records.map(r => ({ ...r, photos: r.photos.map(p => 'photos/' + base(p)) }))
  };
  return {
    payload, photoCount: photos.length, recordCount: records.length,
    parts: parts.map((p, i) => ({ index: i, photos: p.photos, size: p.size, sizeMB: Math.max(0.1, p.size / 1048576).toFixed(1) }))
  };
}
function clearExports() {
  try { fs().readdirSync(EXPORT_DIR).forEach(n => deletePhoto(`${EXPORT_DIR}/${n}`)); } catch (e) {}
}
function buildBackupPart(plan, i) {
  clearExports();
  ensureDir(EXPORT_DIR);
  const n = plan.parts.length;
  const date = today().replace(/-/g, '');
  const fileName = n === 1 ? `骆熠医记备份_${date}.zip` : `骆熠医记备份_${date}_第${i + 1}包共${n}包.zip`;
  const path = `${EXPORT_DIR}/${fileName}`;
  const json = JSON.stringify({ ...plan.payload, part: i + 1, parts: n });
  zip.writeZip(fs(), path, [{ name: 'data.json', data: zip.utf8Encode(json) }, ...plan.parts[i].photos.map(p => ({ name: p.name, path: p.path }))]);
  return { path, fileName };
}

// ---------- 导入：合并，同一条记录以较新修改为准 ----------
function mergeData(data, writePhoto) {
  if (!data || data.app !== 'yijia-yiji') throw new Error('不是骆熠医记（原一家医记）的备份文件');
  if ((data.version || 1) > BACKUP_VERSION) throw new Error('这个备份来自更新版本的骆熠医记，请先更新小程序');
  ensureDir(PHOTO_DIR);
  let ms = getMembers();
  // 新手机上只有默认的「我」且没有记录：直接用备份里的家人，避免出现两个「我」
  const fresh = ms.length === 1 && !allRecords().some(r => r.memberId === ms[0].id) && !metrics.listMetrics(ms[0].id).length && !todos.list(ms[0].id).length && !supps.list(ms[0].id).length;
  if (fresh && (data.members || []).length) {
    ms = data.members.slice();
    set(K_CURRENT, ms[0].id);
  } else {
    (data.members || []).forEach(m => { if (!ms.some(x => x.id === m.id)) ms.push(m); });
  }
  set(K_MEMBERS, ms);
  const ids = allIds();
  let n = 0;
  (data.records || []).forEach(r => {
    const old = get(REC(r.id), null);
    const photos = writePhoto(r);
    if (old && (old.updatedAt || '') > (r.updatedAt || '')) return; // 本机的更新，保留本机
    const rec = { ...r, photos };
    delete rec.photoData;
    set(REC(rec.id), rec);
    if (ids.indexOf(rec.id) < 0) ids.unshift(rec.id);
    n++;
  });
  set(K_INDEX, ids);
  const d = getDict();
  Object.keys(data.dict || {}).forEach(k => {
    const seen = {}, out = [];
    [...(d[k] || []), ...data.dict[k]].forEach(v => { const key = (v || '').toLowerCase(); if (v && !seen[key]) { seen[key] = 1; out.push(v); } });
    d[k] = out.slice(0, 30);
  });
  set(K_DICT, d);
  metrics.importData(data.health);
  if (Array.isArray(data.todos)) todos.importData(data.todos);
  if (Array.isArray(data.examAlias)) exams.importData(data.examAlias);
  if (Array.isArray(data.supps)) { supps.importData(data.supps); supps.syncAll(); }
  todos.ensureForRecords(allRecords());
  return n;
}
function exists(p) { try { fs().accessSync(p); return true; } catch (e) { return false; } }

// 旧版 0.1.0 导出的 .json（照片以 base64 存在里面）
function importJson(path) {
  const data = JSON.parse(fs().readFileSync(path, 'utf8'));
  let photosWritten = 0;
  const records = mergeData(data, r => (r.photoData || []).map(p => {
    const dest = `${PHOTO_DIR}/${uid()}.${p.ext || 'jpg'}`;
    try { fs().writeFileSync(dest, p.data, 'base64'); photosWritten++; return dest; } catch (e) { return null; }
  }).filter(Boolean));
  return { records, photos: photosWritten, part: 1, parts: 1 };
}
// 0.2.0 起的 .zip 备份包：可以分几次、不分先后导入
function importZip(path) {
  const files = zip.readZip(fs().readFileSync(path));
  if (!files['data.json']) throw new Error('备份包里缺少 data.json');
  const data = JSON.parse(zip.utf8Decode(files['data.json']));
  let photosWritten = 0;
  Object.keys(files).forEach(name => {
    if (name.indexOf('photos/') !== 0) return;
    const dest = `${PHOTO_DIR}/${base(name)}`;
    if (exists(dest)) return;
    const u8 = files[name];
    fs().writeFileSync(dest, u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength));
    photosWritten++;
  });
  const records = mergeData(data, r => (r.photos || []).map(n => `${PHOTO_DIR}/${base(n)}`));
  return { records, photos: photosWritten, part: data.part || 1, parts: data.parts || 1 };
}
function importFile(path) {
  return /\.json$/i.test(path) ? importJson(path) : importZip(path);
}
// 导入后还有多少张照片没到（分包没导全时提示）
function missingPhotoCount() {
  let n = 0;
  allRecords().forEach(r => r.photos.forEach(p => { if (!exists(p)) n++; }));
  return n;
}

module.exports = {
  ensureInit, uid, today, base,
  getMembers, getCurrent, getCurrentId, setCurrent, addMember, renameMember, removeMember,
  getDict, forget, getRecord, getRecords, saveRecord, removeRecord, setPhotoRotation, costTotal,
  getDraft, saveDraft, clearDraft,
  persistPhoto, deletePhoto, cleanOrphanPhotos, spaceUsage,
  search, drugHistory, reportGroups, costStats, upcomingReviews, needBackup, changesSinceBackup,
  planBackup, buildBackupPart, clearExports, markBackedUp, lastBackup,
  importFile, missingPhotoCount
};
