const assert = require('assert');
const nfs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execSync } = require('child_process');
const { makeWx } = require('./mockwx');

const APP = process.argv[2] || path.resolve(__dirname, '..');   // 新版源码目录
const OLD = process.argv[3];      // 0.1.0 源码目录（可选，用来测旧备份兼容）
const ROOT = '/tmp/yjtest';
execSync(`rm -rf ${ROOT}`);

function load(dir, root) {
  global.wx = makeWx(root);
  Object.keys(require.cache).forEach(k => { if (k.startsWith(dir)) delete require.cache[k]; });
  const store = require(path.join(dir, 'utils/store'));
  store.ensureInit();
  return store;
}
function fakePhoto(root, mb, seed) {
  const p = path.join(root, `src_${seed}.jpg`);
  nfs.writeFileSync(p, crypto.randomBytes(Math.floor(mb * 1048576)));
  return p;
}
const sha = p => crypto.createHash('sha1').update(nfs.readFileSync(p)).digest('hex');
let pass = 0;
const ok = (c, m) => { assert(c, m); pass++; console.log('  ✓ ' + m); };

(async () => {
  console.log('1. 照片压缩');
  let s = load(APP, ROOT + '/phoneA');
  const small = await s.persistPhoto(fakePhoto(ROOT, 0.6, 's'), 0.6 * 1048576);
  ok(nfs.statSync(small).size === Math.floor(0.6 * 1048576), '1MB 以内的照片原样保存');
  const big = await s.persistPhoto(fakePhoto(ROOT, 6, 'b'));
  ok(nfs.statSync(big).size <= 1048576, '6MB 照片压到 1MB 以内（' + (nfs.statSync(big).size / 1048576).toFixed(2) + 'MB）');

  console.log('2. 记录、费用、统计、常用词');
  // 存入较大的照片文件，用来测分包（直接放进照片目录，模拟 0.1.0 时期存的大图）
  const photoDir = wx.env.USER_DATA_PATH + '/photos';
  const photos = [];
  for (let i = 0; i < 5; i++) { const p = `${photoDir}/p${i}.jpg`; nfs.copyFileSync(fakePhoto(ROOT, 9, 'p' + i), p); photos.push(p); }
  const me = s.getCurrentId();
  const mom = s.addMember('妈妈');
  const r1 = s.saveRecord({ date: '2026-07-23', hospital: '邵逸夫医院', dept: '生殖科', exams: ['b超'], tags: [], drugs: [{ name: '二甲双胍', status: 'taking' }],
    costs: { reg: '50', exam: '320.5', drug: '88' }, photos: [photos[0], photos[1], photos[2], small], photoRot: { 'p1.jpg': 90 },
    exp: { stars: 2, tags: ['排队久'], text: '张医生我不喜欢' }, nextReview: '2026-11-20', nextTime: '09:30' });
  s.saveRecord({ date: '2026-03-02', hospital: '浙一', exams: ['B超', 'MR'], photos: [photos[3], photos[4], big], costs: { other: '1000' } });
  s.setCurrent(mom.id);
  s.saveRecord({ date: '2026-10-01', hospital: '浙二', exams: ['mr'], costs: { reg: '20' }, cost: '' });
  s.setCurrent(me);
  // 0.1.0 留下的旧记录：只有一个 cost
  wx.setStorageSync('rec_legacy', { id: 'legacy', memberId: me, date: '2025-12-01', hospital: '老记录医院', cost: '66', photos: [], createdAt: 'x', updatedAt: '2025-12-01T00:00:00Z' });
  wx.setStorageSync('recIndex', ['legacy', ...wx.getStorageSync('recIndex')]);
  ok(s.getRecord('legacy').costs.other === '66', '旧版「花费」自动归到「其他」');
  ok(s.getRecord(r1.id).cost === '458.5', '保存时自动算合计 458.5');
  const st = s.costStats(me, '2026-01-01', '2026-12-31');
  ok(st.total === 1458.5 && st.count === 2, '本人今年花费 1458.5，2 次');
  ok(st.byCat.find(c => c.key === 'exam').amount === 320.5, '按类别：检查费 320.5');
  const all = s.costStats('all', '', '');
  ok(all.total === 1544.5 && all.byMember.length === 2, '全家全部 1544.5，按家人 2 位');
  ok(s.getDict().exams.filter(x => x.toLowerCase() === 'mr').length === 1 && s.getDict().exams.filter(x => x.toLowerCase() === 'b超').length === 1, '常用词不分大小写去重');
  ok(s.search('不喜欢').length === 1, '能搜到就诊体验里的文字');

  console.log('2b. 健康指标');
  const M = require(path.join(APP, 'utils/metrics'));
  const glu = M.addPreset(me, 'glucose');
  const bp = M.addPreset(me, 'bp');
  // 0.5.0 起预设不带参考范围，这里按「报告」手动填上
  M.saveMetric({ ...M.getMetric(glu.id), low: '3.9', high: '7.8' });
  M.saveMetric({ ...M.getMetric(bp.id), low: '90', high: '140', low2: '60', high2: '90' });
  ok(M.availablePresets(me).length === M.PRESETS.length - 2 && M.availablePresets(mom.id).length === M.PRESETS.length, '预设按家人分开，已加的不再出现');
  const dd = n => { const d = new Date(Date.now() - n * 864e5); const p = x => (x < 10 ? '0' + x : '' + x); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };
  [[1, 6.1, '空腹'], [2, 8.4, '午餐后2h'], [40, 5.2, '空腹'], [3, 3.5, '空腹']].forEach(([n, v, sc]) => M.saveReading(glu.id, { t: dd(n) + ' 07:30', v: String(v), scene: sc }));
  M.saveReading(bp.id, { t: dd(1) + ' 08:00', v: '135', v2: '92', scene: '早上' });
  ok(M.readings(glu.id).map(r => r.v).join() === '5.2,3.5,8.4,6.1', '读数按时间排序');
  ok(M.filterReadings(glu.id, 30, '').length === 3 && M.filterReadings(glu.id, 30, '空腹').length === 2 && M.filterReadings(glu.id, 0, '').length === 4, '按 30 天 / 场景 / 全部筛选');
  const sm = M.summary(M.getMetric(glu.id), M.filterReadings(glu.id, 30, ''));
  ok(sm.count === 3 && sm.avg === '6' && sm.max === '8.4' && sm.min === '3.5' && sm.out === 2, '小结：平均 6、最高 8.4、最低 3.5、超范围 2 次');
  const bpr = M.latest(bp.id);
  const bpm = M.getMetric(bp.id);
  ok(M.valueText(bpm, bpr) === '135/92' && M.outParts(bpm, bpr).o1 === false && M.outParts(bpm, bpr).o2 === true, '血压 135/92：高压正常、低压超范围，分开标');
  const chart = require(path.join(APP, 'utils/chart'));
  const L = chart.layout({ w: 343, h: 240, points: M.readings(glu.id).map(r => ({ x: M.tms(r.t), y: r.v })), low: 3.9, high: 7.8 });
  ok(L.pts.every(p => p.cx >= L.area.l && p.cx <= L.area.r && p.cy >= L.area.t && p.cy <= L.area.b), '曲线的点都画在图内');
  ok(L.ticks[0].v <= 3.5 && L.ticks[L.ticks.length - 1].v >= 8.4 && L.band.y1 < L.band.y2, '刻度覆盖全部数值和正常范围');
  ok(chart.nearest(L, L.pts[0].cx + 5) === 0 && chart.nearest(L, L.pts[2].cx) === 2 && chart.nearest(L, L.area.r + 200) === -1, '点图能找到最近的那次记录');
  const one = chart.layout({ w: 343, h: 240, points: [{ x: Date.now(), y: 60 }], low: null, high: null });
  ok(one.pts.length === 1 && isFinite(one.pts[0].cy) && one.xLabels.length === 1, '只有一次记录时也能画');

  console.log('2c. 待办与检查报告');
  const T = require(path.join(APP, 'utils/todos'));
  const fut = n => { const d = new Date(Date.now() + n * 864e5); const p = x => (x < 10 ? '0' + x : '' + x); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };
  const rv = s.saveRecord({ date: fut(-3), hospital: '浙一', dept: '内分泌科', exams: ['甲功'], photos: [], nextReview: fut(10), nextTime: '08:30' });
  let auto = T.list(me).filter(t => t.recordId === rv.id);
  ok(auto.length === 1 && auto[0].type === 'review' && auto[0].due === fut(10) && auto[0].title === '浙一 内分泌科', '填了下次复查 → 自动生成待复诊');
  T.setDone(auto[0].id, true);
  s.saveRecord({ ...s.getRecord(rv.id), note: '改个备注' });
  ok(T.getTodo(auto[0].id).done === true, '只改别的内容，已完成状态不变');
  s.saveRecord({ ...s.getRecord(rv.id), nextReview: fut(20) });
  ok(T.getTodo(auto[0].id).done === false && T.getTodo(auto[0].id).due === fut(20) && T.list(me).filter(t => t.recordId === rv.id).length === 1, '复查日期改了 → 同一条待办更新日期、变回未完成');
  const man = T.save({ type: 'drug', title: '二甲双胍 2 盒', memberId: me });
  T.save({ type: 'exam', title: 'B超', due: fut(-2), memberId: me });
  const up = T.upcoming(me, 30, ['review', 'exam']);
  ok(up.length === 3 && up[0].title === 'B超' && T.isOverdue(up[0]) && up.every(t => t.type !== 'drug'), '即将复诊：30 天内的复诊和检查，过期的排最前，不含买药');
  ok(T.list(me)[T.list(me).length - 1].id === man.id, '没日期的待办排在有日期的后面');
  s.saveRecord({ ...s.getRecord(rv.id), nextReview: '', nextTime: '' });
  ok(T.list(me).filter(t => t.recordId === rv.id).length === 0, '清掉复查日期 → 自动待办删掉');
  s.saveRecord({ ...s.getRecord(rv.id), nextReview: fut(5) });
  const rvTodo = T.list(me).find(t => t.recordId === rv.id);
  const groups = s.reportGroups(me);
  const bc = groups.find(g => g.key === 'b超');
  ok(bc && bc.count === 2 && groups.filter(g => g.key === 'mr').length === 1, '检查报告按项目归档：b超 / B超 合成一组 2 次');
  ok(groups[groups.length - 1].name === '其他照片' || !groups.some(g => g.name === '其他照片'), '「其他照片」排最后');

  console.log('2d. 组合指标、检查合并、记成指标（0.5.0）');
  const og = M.addPreset(me, 'ogtt');
  ok(M.isGroup(og) && og.items.map(i => i.name).join() === '空腹,1h,2h,3h' && og.items.every(i => i.low === '' && i.high === ''), '糖耐量预设：4 个子项，只有名称和单位，不预设参考范围');
  ok(M.PRESETS.filter(p => p.kind !== 'group').every(p => !p.low && !p.high), '单项预设也不再带参考范围数值');
  const rec2 = s.saveRecord({ date: '2026-09-01', hospital: '妇保', exams: ['糖耐量'], photos: [] });
  const g1 = M.saveReading(og.id, { t: '2026-06-01 08:00', vals: { fast: '5.1', h1: '9.8', h2: '8.9', h3: '' }, ranges: { fast: { low: '3.9', high: '6.1' }, h1: { low: '', high: '10' }, h2: { low: '', high: '8.5' } } });
  const g2 = M.saveReading(og.id, { t: '2026-09-01 08:00', vals: { fast: '4.9', h1: '8.1', h2: '7.2', h3: '5.5' }, ranges: { fast: { low: '3.9', high: '6.1' }, h2: { low: '', high: '7.8' } }, recordId: rec2.id });
  ok(Object.keys(g1.vals).length === 3 && g1.vals.h3 === undefined, '一次录入一组，留空的子项不存');
  ok(M.itemOut(og, g1, 'h2') === true && M.itemOut(og, g1, 'h1') === false && M.itemOut(og, g2, 'h2') === false, '每次按当次报告的参考范围标「超出」：同样 2h，6 月按 8.5、9 月按 7.8 判断');
  ok(M.getMetric(og.id).items.find(i => i.key === 'h2').high === '7.8', '这次填的参考范围留作下次预填');
  ok(M.valueText(og, g1) === '3 项（1 项超出）', '列表里组合读数显示「3 项（1 项超出）」');
  const gv = M.groupValues(og, g2);
  ok(gv.length === 4 && gv[1].value === '8.1' && gv[0].range === '3.9–6.1' && gv[1].range === '' && gv[2].range === '≤7.8', '本次明细：数值和当次报告的参考范围（这次没填的不套用别次的）');
  const chart2 = require(path.join(APP, 'utils/chart'));
  const Lm = chart2.layoutMulti({ w: 343, h: 240, cats: ['空腹', '1h', '2h', '3h'], series: [{ color: '#000', points: [5.1, 9.8, 8.9].map((y, i) => ({ x: i, y })) }] });
  ok(Lm.xLabels.length === 4 && Lm.series[0].pts.every(p => p.cx > Lm.area.l && p.cx < Lm.area.r) && Lm.series[0].pts[1].cy < Lm.series[0].pts[0].cy, '本次曲线：x 为时间点，点都在图内');
  const Lh = chart2.layoutMulti({ w: 343, h: 240, band: { low: 3.9, high: 6.1 }, series: ['fast', 'h2'].map(k => ({ color: '#000', points: M.readings(og.id).filter(r => r.vals[k] !== undefined).map(r => ({ x: M.tms(r.t), y: r.vals[k] })) })) });
  ok(Lh.series.length === 2 && Lh.series[0].pts.length === 2 && Lh.band && chart2.nearestMulti(Lh, Lh.series[1].pts[0].cx, Lh.series[1].pts[0].cy).s === 1, '历次对比：每个子项一条线，点选能找到对应子项');
  ok(M.readingsForRecord(me, rec2.id).length === 1 && M.readingsForRecord(me, rec2.id)[0].r.id === g2.id, '记成指标：读数关联这次就诊，就诊详情能找到');
  const EX = require(path.join(APP, 'utils/exams'));
  s.saveRecord({ date: '2026-08-01', hospital: '妇保', exams: ['彩超'], photos: [] });
  const before = s.reportGroups(me).length;
  ok(EX.merge('b超', '彩超') && s.reportGroups(me).length === before - 1, '「b超」合并到「彩超」：两组变一组');
  const cs = s.reportGroups(me).find(g => g.key === '彩超');
  ok(cs && cs.count === 3 && cs.names.indexOf('B超') >= 0 && EX.aliasesOf('彩超').length === 1, '合并后历次记录一起归档（含不同大小写写法）');
  ok(s.getRecord(r1.id).exams.indexOf('b超') >= 0, '就诊记录里写的检查名没被改动');
  ok(EX.canonical('B超') === '彩超' && EX.merge('彩超', 'b超') === false, '不会把一项合并到它自己');
  EX.unmerge('b超');
  ok(s.reportGroups(me).length === before && !s.reportGroups(me).find(g => g.key === '彩超').names.some(n => n.toLowerCase() === 'b超'), '撤销合并：恢复成两组');
  EX.merge('b超', '彩超');

  console.log('2e. 转为化验单、长期在吃（0.5.1）');
  const sg = M.addPreset(me, 'weight');
  M.saveMetric({ ...M.getMetric(sg.id), name: '糖耐量旧记录', low: '3.9', high: '6.1' });
  M.saveReading(sg.id, { t: '2025-06-01 08:00', v: '5.3', scene: '空腹', note: '旧报告' });
  M.saveReading(sg.id, { t: '2026-06-01 08:00', v: '6.4', recordId: rec2.id });
  const tpl = M.presetItems('ogtt');
  const cv = M.convertToGroup(sg.id, { ...tpl, preset: 'ogtt', targetKey: 'fast' });
  const cr = M.readings(sg.id);
  ok(M.isGroup(cv) && cv.timeline && cr.length === 2 && cr[0].vals.fast === 5.3 && cr[0].scene === '空腹' && cr[0].note === '旧报告' && cr[1].recordId === rec2.id, '单值转为化验单：旧读数放进「空腹」，场景、备注、关联就诊保留');
  ok(cr[1].ranges.fast.high === '6.1' && M.itemOut(cv, cr[1], 'fast') === true, '原来的参考范围记进每条读数，超出标注不变');
  M.saveReading(sg.id, { t: '2026-10-01 08:00', vals: { fast: '5', h1: '9', h2: '7' }, ranges: {} });
  ok(M.lostIfUndo(sg.id) === 1, '撤销前能算出转换后新记了 1 组');
  ok(M.undoConvert(sg.id) === 1 && M.getMetric(sg.id).kind === 'single' && M.readings(sg.id).length === 2 && M.readings(sg.id)[0].v === 5.3 && !M.convertBackup(sg.id), '撤销：恢复成单值和原来的 2 条记录');
  M.convertToGroup(sg.id, { ...tpl, preset: 'ogtt', targetKey: 'fast' });
  const SP = require(path.join(APP, 'utils/supps'));
  const T5 = require(path.join(APP, 'utils/todos'));
  const ca = SP.save({ memberId: me, name: '钙片', brand: '某品牌', dose: '1', unit: '片', times: ['早', '晚'], startDate: '2026-01-01', stock: '30', remindDays: 7 });
  ok(SP.doseText(ca) === '每次 1片 · 每天 早、晚' && SP.perDay(ca) === 2, '剂量显示「每次 1片 · 每天 早、晚」，每天 2 片');
  const st0 = SP.stockInfo(ca);
  ok(st0.daysLeft === 15 && !T5.list(me).some(t => t.suppId === ca.id), '还剩 30 片 → 约 15 天，还没到提醒');
  const later = (() => { const d = new Date(Date.now() + 9 * 864e5); const p = x => (x < 10 ? '0' + x : '' + x); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; })();
  ok(SP.stockInfo(ca, later).daysLeft === 6, '9 天后估算还剩 6 天');
  SP.syncAll(later);
  const bt = T5.list(me).find(t => t.suppId === ca.id);
  ok(bt && bt.type === 'drug' && !bt.done && /钙片/.test(bt.title), '快吃完（≤7 天）→ 自动生成「待买药」');
  const ca2 = SP.save({ ...SP.getSupp(ca.id), dose: '2' });
  ok(ca2.history.length === 1 && /每次 1片/.test(ca2.history[0].text) && /每次 2片/.test(ca2.history[0].text), '改剂量留一条变更记录');
  SP.save({ ...SP.getSupp(ca.id), dose: '1', stock: '120' });
  SP.syncAll(later);
  ok(!T5.list(me).some(t => t.suppId === ca.id && !t.done), '补货后（还剩改成 120）待买药自动消失');
  const q10 = SP.save({ memberId: me, name: 'Q10', dose: '100', unit: 'mg', times: ['早'] });
  SP.save({ ...SP.getSupp(q10.id), status: 'off', stopReason: '吃完不买了' });
  const lst = SP.list(me);
  ok(lst[0].name === '钙片' && lst[1].status === 'off' && lst[1].stopDate && /在用 → 已停（吃完不买了）/.test(lst[1].history[lst[1].history.length - 1].text), '已停的排后面，记下停用日期和原因');

  console.log('2g. 补剂成分、按成分合计、药物（0.5.3）');
  ok(SP.ingredients(SP.getSupp(ca.id)).length === 0 && SP.dailyIngredients(SP.getSupp(ca.id)).length === 0 && SP.kindOf(SP.getSupp(ca.id)) === 'supp', '没填成分的补剂按「未填」处理：不算每日量，类型默认营养补剂');
  wx.setStorageSync('supps', wx.getStorageSync('supps').concat([{ id: 'legacy1', memberId: me, name: '旧版鱼油', dose: '1', unit: '粒', times: ['早'], status: 'on', history: [] }]));
  ok(SP.list(me, 'supp').some(x => x.id === 'legacy1') && SP.amountText(SP.getSupp('legacy1')) === '每次 1粒 · 每天早', '0.5.2 存下的补剂（没有 kind、成分字段）照常显示');
  const vd = SP.save({ memberId: me, name: '复合维生素', dose: '1', unit: '片', times: ['早'], ingredients: [{ name: '钙', amount: '200', unit: 'mg' }, { name: '维生素D', amount: '10', unit: 'μg' }, { name: '', amount: '' }] });
  const ca3 = SP.save({ ...SP.getSupp(ca.id), ingredients: [{ name: '钙', amount: '600', unit: 'mg' }, { name: '维生素D', amount: '400', unit: 'IU' }] });
  ok(vd.ingredients.length === 2 && SP.dailyIngredients(ca3).map(x => x.name + x.daily + x.unit).join() === '钙1200mg,维生素D800IU', '每日量 = 每份 × 每次份数 × 每天次数（钙片 600mg × 1 片 × 早晚 = 1200mg）');
  const tot = SP.ingredientTotals(me);
  const calc = tot.find(x => x.name === '钙'), vds = tot.filter(x => x.name === '维生素D');
  ok(calc.amount === 1400 && calc.unit === 'mg' && calc.from.length === 2, '按成分合计：同一成分跨补剂相加（钙 1200 + 200 = 1400mg）');
  ok(vds.length === 2 && vds.some(x => x.unit === 'IU' && x.amount === 800) && vds.some(x => x.unit === 'μg' && x.amount === 10), 'IU 和 μg 不能直接相加，分开列');
  SP.save({ ...SP.getSupp(vd.id), ingredients: [{ name: '钙', amount: '0.5', unit: 'g' }] });
  ok(SP.ingredientTotals(me).find(x => x.name === '钙').amount === 1.7 && SP.ingredientTotals(me).find(x => x.name === '钙').unit === 'g', 'g 和 mg 换算后相加（1200mg + 0.5g = 1.7g）');
  const h = SP.getSupp(ca.id).history;
  const last = h[h.length - 1];
  ok(last.field === 'amount' && /每次 1片/.test(last.from) && /每份 钙 600mg/.test(last.to) && last.date, '加了成分也写一条变更：日期、旧值 → 新值');
  const otc = SP.save({ memberId: me, kind: 'otc', name: '布洛芬', dose: '1', unit: '粒', times: ['晚'], startDate: '2026-10-01' });
  const MD = require(path.join(APP, 'utils/meds'));
  const dl = MD.drugList(me);
  ok(dl.some(d => d.type === 'otc' && d.tag === '非处方' && d.name === '布洛芬' && d.on && d.start === '2026-10-01') && dl.some(d => d.type === 'rx' && d.tag === '处方' && d.name === '二甲双胍' && d.on && d.start === '2026-07-23'), '药物：就诊药方带入（处方），手动加的布洛芬（非处方），都有开始日期和在用状态');
  ok(!SP.list(me, 'supp').some(x => x.id === otc.id) && SP.ingredientTotals(me).every(t => t.from.every(f => f.supp !== '布洛芬')), '非处方药不混进营养补剂和成分合计');
  SP.save({ ...SP.getSupp(otc.id), status: 'off', stopDate: '2026-10-20' });
  const dl2 = MD.drugList(me).find(d => d.type === 'otc');
  ok(!dl2.on && dl2.stop === '2026-10-20', '停用后显示停用日期');

  console.log('2h. 备份提醒（0.5.4）');
  ok(s.changesSinceBackup() > 20 && s.needBackup() > 0, '从没备份过：所有改动都算未备份，要提醒');
  s.markBackedUp();
  ok(s.changesSinceBackup() === 0 && s.needBackup() === 0, '刚备份完：没有未备份的改动，不提醒');
  await new Promise(r => setTimeout(r, 5));
  s.saveRecord({ ...s.getRecord(r1.id), note: '备份后改了一下' });
  SP.save({ ...SP.getSupp(ca.id), note: '饭后' });
  ok(s.changesSinceBackup() === 2 && s.needBackup() === 0, '备份后改了 2 处、不到 7 天：记数但先不弹提醒');
  wx.setStorageSync('lastBackup', new Date(Date.now() - 8 * 864e5).toISOString());
  ok(s.needBackup() > 0, '超过 7 天且有改动：提醒');
  ok(s.spaceUsage().textLimitMB === 10 && s.spaceUsage().textWarn === false, '显示文字记录 10MB 上限，没到 80% 不警告');

  console.log('2f. 分享给家人（0.5.2）');
  const SCd = require(path.join(APP, 'utils/sharecard'));
  const defOpt = {}; SCd.OPTIONS.forEach(o => { defOpt[o.key] = o.on; });
  ok(!defOpt.cost && !defOpt.exp && !defOpt.photos && defOpt.drugs && defOpt.result && defOpt.review, '默认不勾花费、就诊体验、照片');
  const shr = s.getRecord(r1.id);
  const txt = SCd.toText(shr, '我', defOpt);
  ok(/^【就诊记录】我/.test(txt) && /日期：2026-07-23/.test(txt) && /药方：\n1\. 二甲双胍/.test(txt) && /下次复查：2026-11-20 09:30/.test(txt) && /来自骆熠医记 · 仅作记录$/.test(txt), '文字版：家人、日期、药方逐条、下次复查、结尾小字');
  ok(!/花费|就诊体验|不喜欢/.test(txt), '默认文字里没有花费和就诊体验');
  const txt2 = SCd.toText(shr, '我', { ...defOpt, cost: true, exp: true, member: false });
  ok(/花费：合计 458.50 元/.test(txt2) && /张医生我不喜欢/.test(txt2) && /^【就诊记录】\n/.test(txt2), '勾上后才带花费和就诊体验；不勾家人就不写名字');
  const fakeCtx = { font: '', measureText: t => ({ width: t.length * 15 }) };
  const Lc = SCd.layout(fakeCtx, shr, '我', defOpt, []);
  ok(Lc.h > 200 && Lc.ops.some(o => o.t === 'foot') && Lc.ops.filter(o => o.t === 'text').every(o => o.font !== '15px sans-serif' || o.s.length * 15 <= SCd.W - 48), '卡片排版：长句按宽度折行，底部有「来自骆熠医记 · 仅作记录」');

  console.log('3. 孤儿照片清理');
  const orphan = await s.persistPhoto(fakePhoto(ROOT, 0.2, 'o'), 0.2 * 1048576);
  s.saveDraft('new_x', { photos: [] });
  const draftPhoto = await s.persistPhoto(fakePhoto(ROOT, 0.2, 'd'), 0.2 * 1048576);
  s.saveDraft('new_y', { photos: [draftPhoto] });
  const removed = s.cleanOrphanPhotos();
  ok(!nfs.existsSync(orphan) && nfs.existsSync(draftPhoto) && nfs.existsSync(photos[0]), `删掉没人用的照片（${removed} 张），保留记录和草稿里的`);

  console.log('4. 分包导出');
  const plan = s.planBackup();
  ok(plan.parts.length === 3, `7 张照片约 47MB，分成 ${plan.parts.length} 包`);
  ok(plan.parts.every(p => p.size <= 20 * 1048576), '每包不超过 20MB');
  const outDir = ROOT + '/chat'; nfs.mkdirSync(outDir);
  const files = plan.parts.map((_, i) => {
    const b = s.buildBackupPart(plan, i);
    const dest = path.join(outDir, b.fileName); nfs.copyFileSync(b.path, dest); return dest;
  });
  files.forEach(f => execSync(`unzip -tq "${f}"`));
  ok(true, '3 个包都能被标准解压工具校验通过（unzip -t）');
  console.log('    ' + files.map(f => path.basename(f)).join('\n    '));
  const origHashes = {};
  s.getRecords(me).concat(s.getRecords(mom.id)).forEach(r => r.photos.forEach(p => { origHashes[path.basename(p)] = sha(p); }));

  console.log('5. 新手机导入（倒序、分两次）');
  const s2 = load(APP, ROOT + '/phoneB');
  const o1 = s2.importFile(files[2]);
  ok(o1.part === 3 && o1.parts === 3, '先导第 3 包');
  ok(s2.getMembers().length === 2 && s2.getMembers().filter(m => m.name === '我').length === 1, '家人没有出现两个「我」');
  ok(s2.missingPhotoCount() > 0, `只导一包时提示还缺 ${s2.missingPhotoCount()} 张照片`);
  s2.importFile(files[0]); s2.importFile(files[1]);
  ok(s2.missingPhotoCount() === 0, '三包导完，照片一张不缺');
  const recs2 = s2.getRecords(me).concat(s2.getRecords(mom.id));
  ok(recs2.length === 7, '记录 7 条全部回来');
  let same = 0; recs2.forEach(r => r.photos.forEach(p => { if (origHashes[path.basename(p)] === sha(p)) same++; }));
  ok(same === Object.keys(origHashes).length, `照片逐字节一致（${same} 张）`);
  const M2 = require(path.join(APP, 'utils/metrics'));
  ok(M2.listMetrics(me).length === 4 && M2.readings(glu.id).length === 4 && M2.latest(bp.id).v2 === 92, '健康指标和读数跟着备份回来了');
  const T2 = require(path.join(APP, 'utils/todos'));
  ok(T2.getTodo(rvTodo.id) && T2.list(me).some(t => t.type === 'drug') && T2.list(me).filter(t => t.recordId === rv.id).length === 1, '待办跟着备份回来，没有重复');
  const M3 = require(path.join(APP, 'utils/metrics')), EX2 = require(path.join(APP, 'utils/exams'));
  ok(M3.readings(og.id).length === 2 && M3.readings(og.id)[1].recordId === rec2.id && M3.readings(og.id)[0].ranges.h2.high === '8.5', '组合指标读数、当次参考范围、就诊关联都跟着备份回来');
  ok(EX2.canonical('b超') === '彩超', '检查合并对照表跟着备份回来');
  const SP2 = require(path.join(APP, 'utils/supps'));
  ok(SP2.list(me).length === 5 && SP2.list(me, 'otc').length === 1 && SP2.getSupp(ca.id).ingredients.length === 2 && SP2.list(me)[0].history.length >= 1 && M3.getMetric(sg.id).kind === 'group' && M3.getMetric(sg.id).convertTarget === 'fast', '长期在吃、变更记录、转换后的化验单跟着备份回来');
  const back = s2.getRecord(r1.id);
  ok(back.photoRot['p1.jpg'] === 90 && back.exp.text === '张医生我不喜欢' && back.costs.exam === '320.5' && back.nextTime === '09:30', '旋转角度、体验、费用、预约时间都在');
  s2.importFile(files[1]);
  ok(M2.readings(glu.id).length === 4, '重复导入不会让读数翻倍');
  ok(s2.getRecords(me).concat(s2.getRecords(mom.id)).length === 7 && s2.getMembers().length === 2, '重复导入同一包不会重复');

  console.log('6. 本机较新的修改不被旧备份覆盖');
  const edited = s2.saveRecord({ ...s2.getRecord(r1.id), note: '新手机上改过' });
  s2.importFile(files[0]);
  ok(s2.getRecord(r1.id).note === '新手机上改过', '保留较新的那份');

  if (OLD) {
  console.log('7. 兼容 0.1.0 导出的 .json 备份');
  const old = load(OLD, ROOT + '/phoneOld');
  const op = await old.persistPhoto(fakePhoto(ROOT, 0.3, 'old'));
  old.saveRecord({ date: '2026-05-05', hospital: '旧版医院', exams: [], tags: [], drugs: [], photos: [op], cost: '120', nextReview: fut(7) });
  const jsonPath = old.exportAll();
  const jsonCopy = ROOT + '/old_backup.json'; nfs.copyFileSync(jsonPath, jsonCopy);
  const s3 = load(APP, ROOT + '/phoneC');
  const o3 = s3.importFile(jsonCopy);
  const rr = s3.getRecords()[0];
    ok(require(path.join(APP, 'utils/todos')).list(s3.getCurrentId()).filter(t => t.due === fut(7)).length === 1, '旧版备份里的复查日期导入后自动变成待复诊');
  ok(o3.records === 1 && rr.hospital === '旧版医院' && rr.costs.other === '120' && nfs.existsSync(rr.photos[0]), '旧版备份导入成功，花费和照片都在');

  } else console.log('7. 跳过旧版兼容测试（没给 0.1.0 源码目录）');

  if (process.argv[4]) {
    console.log('7b. 兼容 0.4.1 导出的备份');
    const o41 = load(process.argv[4], ROOT + '/phone41');
    const M41 = require(path.join(process.argv[4], 'utils/metrics'));
    const op41 = await o41.persistPhoto(fakePhoto(ROOT, 0.3, 'p41'), 0.3 * 1048576);
    o41.saveRecord({ date: '2026-10-10', hospital: '浙一', exams: ['B超'], tags: [], drugs: [], photos: [op41], costs: { reg: '20' } });
    const gm = M41.addPreset(o41.getCurrentId(), 'glucose');
    M41.saveReading(gm.id, { t: '2026-10-10 07:00', v: '5.6', scene: '空腹' });
    const plan41 = o41.planBackup();
    const b41 = o41.buildBackupPart(plan41, 0);
    const z41 = ROOT + '/backup041.zip'; nfs.copyFileSync(b41.path, z41);
    const s5 = load(APP, ROOT + '/phone50');
    s5.importFile(z41);
    const M5 = require(path.join(APP, 'utils/metrics'));
    const gm5 = M5.listMetrics(s5.getCurrentId())[0];
    ok(s5.getRecords().length === 1 && gm5 && M5.latest(gm5.id).v === 5.6 && gm5.low === '3.9', '0.4.1 的备份导入 0.5.0：记录、照片、指标都在，旧指标原来的参考范围保留');
    ok(s5.reportGroups().length === 1, '旧备份的检查报告正常归档');
  }

  if (process.argv[5]) {
    console.log('7c. 兼容 0.5.2 导出的备份（补剂没有成分字段）');
    const o52 = load(process.argv[5], ROOT + '/phone52');
    const SP52 = require(path.join(process.argv[5], 'utils/supps'));
    SP52.save({ memberId: o52.getCurrentId(), name: '钙片', dose: '1', unit: '片', times: ['早'] });
    o52.saveRecord({ date: '2026-11-01', hospital: '浙一', exams: [], tags: [], drugs: [{ name: '维生素B', status: 'taking' }], photos: [] });
    const b52 = o52.buildBackupPart(o52.planBackup(), 0);
    const z52 = ROOT + '/backup052.zip'; nfs.copyFileSync(b52.path, z52);
    ok(/一家医记备份_/.test(b52.fileName), '（0.5.2 导出的备份包）');
    const s53 = load(APP, ROOT + '/phone53');
    s53.importFile(z52);
    const SP53 = require(path.join(APP, 'utils/supps')), MD53 = require(path.join(APP, 'utils/meds'));
    const c52 = SP53.list(s53.getCurrentId(), 'supp')[0];
    ok(c52 && c52.name === '钙片' && SP53.dailyIngredients(c52).length === 0 && SP53.ingredientTotals(s53.getCurrentId()).length === 0, '0.5.2 的补剂导入后按「未填成分」处理，合计入口不出现');
    ok(MD53.drugList(s53.getCurrentId()).some(d => d.name === '维生素B' && d.tag === '处方'), '旧备份里的就诊药方带入「药物」');
    ok(/^骆熠医记备份_/.test(s53.buildBackupPart(s53.planBackup(), 0).fileName), '备份文件名为「骆熠医记备份_…」');
  }

  console.log('8. 损坏的包');
  const bad = ROOT + '/bad.zip'; const buf = nfs.readFileSync(files[0]); buf[200] ^= 0xFF; nfs.writeFileSync(bad, buf);
  let err = ''; try { load(APP, ROOT + '/phoneD').importFile(bad); } catch (e) { err = e.message; }
  ok(/损坏/.test(err), '包被改坏时报错「' + err + '」，不会写入坏数据');

  console.log(`\n全部通过：${pass} 项`);
})().catch(e => { console.error('✗ 失败：', e.message); process.exit(1); });
