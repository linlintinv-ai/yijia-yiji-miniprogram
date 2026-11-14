const store = require('../../utils/store');
const M = require('../../utils/metrics');
const chart = require('../../utils/chart');

const RANGES = [{ d: 7, label: '7 天' }, { d: 30, label: '30 天' }, { d: 90, label: '3 个月' }, { d: 0, label: '全部' }];
const num = s => (s === '' || s === undefined || s === null || isNaN(Number(s)) ? null : Number(s));
const OUT_TEXT = '超出报告参考范围';
const mdT = t => t.slice(5, 10).replace('-', '/');

// 指标详情：单值 / 血压画一条（两条）曲线；组合指标有「本次曲线」和「历次对比」。
// 左右滑动页面（或点标题两边的箭头）切换同一家人的其他指标。
Page({
  data: {
    m: null, isGroup: false, isBp: false, range: '', pos: '', hasPrev: false, hasNext: false,
    // 单值
    ranges: RANGES, days: 30, scenes: [], scene: '', sum: null,
    // 组合
    mode: 'one', dates: [], cur: 0, rows: [], chartOne: true, items: [], selKeys: {}, legend: [],
    // 时间点类：按次对比（最多 4 次叠在一张图上）
    timeline: false, cmpSel: {}, cmpCols: [], cmpRows: [],
    list: [], tip: '', empty: true
  },
  onLoad(q) { this.id = q.id; },
  onShow() { this.load(); },

  load() {
    const m = M.getMetric(this.id);
    if (!m) { wx.navigateBack(); return; }
    this.m = m;
    this.ids = M.listMetrics(m.memberId).map(x => x.id);
    const idx = this.ids.indexOf(m.id);
    wx.setNavigationBarTitle({ title: m.name });
    const base = {
      m, isGroup: M.isGroup(m), isBp: m.kind === 'bp', range: M.rangeText(m),
      pos: this.ids.length > 1 ? `${idx + 1} / ${this.ids.length}` : '', hasPrev: idx > 0, hasNext: idx < this.ids.length - 1
    };
    if (M.isGroup(m)) {
      const rs = M.readings(m.id);
      const sameUnit = new Set((m.items || []).map(it => it.unit)).size <= 1;
      // 历次对比默认：单位都一样就全选，否则只选第一项（不同单位放一起看不清）
      let selKeys = this.data.selKeys;
      if (!this.selFor || this.selFor !== m.id) {
        selKeys = {};
        (m.items || []).forEach((it, i) => { if (sameUnit || i === 0) selKeys[it.key] = true; });
        this.selFor = m.id;
      }
      const cur = this.curFor === m.id ? Math.min(this.data.cur, Math.max(0, rs.length - 1)) : Math.max(0, rs.length - 1);
      this.curFor = m.id;
      // 按次对比默认选最近两次
      let cmpSel = this.data.cmpSel;
      // 换了指标、或者新记 / 删了一组，都重新默认最近两次
      if (this.cmpFor !== m.id || this.cmpCount !== rs.length) { cmpSel = {}; rs.slice(-2).forEach(r => { cmpSel[r.id] = true; }); this.cmpFor = m.id; this.cmpCount = rs.length; }
      const first = m.timeline ? 'cmp' : 'one';
      this.setData({ ...base, selKeys, cur, sameUnit, timeline: !!m.timeline, cmpSel, mode: this.modeFor === m.id ? this.data.mode : first });
      this.modeFor = m.id;
    } else {
      const used = {};
      M.readings(m.id).forEach(r => { if (r.scene) used[r.scene] = 1; });
      const scenes = (m.scenes || []).filter(s => used[s]).concat(Object.keys(used).filter(s => (m.scenes || []).indexOf(s) < 0));
      this.setData({ ...base, scenes, scene: used[this.data.scene] ? this.data.scene : '' });
    }
    this.refresh();
  },

  // ---------- 切换指标 ----------
  go(step) {
    const i = this.ids.indexOf(this.id) + step;
    if (i < 0 || i >= this.ids.length) return;
    this.id = this.ids[i];
    this.load();
  },
  prev() { this.go(-1); },
  next() { this.go(1); },
  // 在曲线、横滑条、读数列表（可左滑删除）上的滑动，不算「切换指标」
  noSwipe() { this.onCanvas = true; },
  onPageTouchStart(e) {
    const t = e.touches[0];
    this.sw = this.onCanvas ? null : { x: t.clientX, y: t.clientY, at: Date.now() };
    this.onCanvas = false;
  },
  onPageTouchEnd(e) {
    const s = this.sw; this.sw = null;
    if (!s) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - s.x, dy = t.clientY - s.y;
    if (Math.abs(dx) > 70 && Math.abs(dy) < 50 && Date.now() - s.at < 600) this.go(dx < 0 ? 1 : -1);
  },

  // ---------- 单值 / 血压 ----------
  setDays(e) { this.setData({ days: Number(e.currentTarget.dataset.d) }); this.refresh(); },
  setScene(e) { this.setData({ scene: e.currentTarget.dataset.s }); this.refresh(); },

  // ---------- 组合 ----------
  setMode(e) { this.setData({ mode: e.currentTarget.dataset.m }); this.refresh(); },
  pickDate(e) { this.setData({ cur: Number(e.currentTarget.dataset.i) }); this.refresh(); },
  toggleCmp(e) {
    const id = e.currentTarget.dataset.id;
    const sel = { ...this.data.cmpSel };
    if (sel[id]) { if (Object.keys(sel).filter(k => sel[k]).length <= 1) return; delete sel[id]; }
    else {
      if (Object.keys(sel).filter(k => sel[k]).length >= 4) return wx.showToast({ title: '最多叠 4 次', icon: 'none' });
      sel[id] = true;
    }
    this.setData({ cmpSel: sel }); this.refresh();
  },
  toggleKey(e) {
    const k = e.currentTarget.dataset.k;
    const sel = { ...this.data.selKeys, [k]: !this.data.selKeys[k] };
    if (!Object.keys(sel).some(x => sel[x])) return;
    this.setData({ selKeys: sel }); this.refresh();
  },

  refresh() {
    const m = this.m;
    this.sel = null;
    if (M.isGroup(m)) return this.refreshGroup();
    const rs = M.filterReadings(m.id, this.data.days, this.data.scene);
    this.rs = rs;
    this.setData({
      empty: !rs.length, tip: '', sum: M.summary(m, rs),
      list: this.listView(rs.slice().reverse())
    }, () => this.render());
  },
  refreshGroup() {
    const m = this.m;
    const rs = M.readings(m.id);
    this.rs = rs;
    const items = (m.items || []).map((it, i) => ({ key: it.key, name: it.name, unit: it.unit, color: chart.PALETTE[i % chart.PALETTE.length] }));
    const data = {
      empty: !rs.length, tip: '', items,
      dates: rs.map((r, i) => ({ i, text: r.t.slice(0, 10) })),
      list: this.listView(rs.slice().reverse()),
      legend: items.filter(it => this.data.selKeys[it.key])
    };
    // 按次对比：选中的几次，按时间先后配色；图例写年月，同月有两次就写到日
    const sel = rs.filter(r => this.data.cmpSel[r.id]);
    const ym = sel.map(r => r.t.slice(0, 7));
    const label = r => (ym.filter(x => x === r.t.slice(0, 7)).length > 1 ? r.t.slice(0, 10) : r.t.slice(0, 7));
    this.cmpReadings = sel;
    data.dates = rs.map((r, i) => ({ i, id: r.id, text: r.t.slice(0, 10) }));
    data.cmpCols = sel.map((r, i) => ({ id: r.id, label: label(r), color: chart.PALETTE[i % chart.PALETTE.length] }));
    data.cmpRows = (m.items || []).map(it => ({
      key: it.key, name: it.name, unit: it.unit,
      cells: sel.map(r => { const g = M.groupValues(m, r).find(x => x.key === it.key); return { value: g.value, out: g.out, range: g.range }; })
    })).filter(row => row.cells.some(c => c.value !== ''));
    if (rs.length) {
      const r = rs[this.data.cur] || rs[rs.length - 1];
      data.rows = M.groupValues(m, r).filter(x => x.value !== '');
      // 本次曲线：时间点类（糖耐量、胰岛素释放）或单位一致时画线，否则只列数值
      data.chartOne = !!m.timeline || this.data.sameUnit;
    }
    this.setData(data, () => this.render());
  },
  listView(rs) {
    const m = this.m;
    return rs.map(r => ({
      id: r.id, when: r.t.slice(0, 10) === M.nowT().slice(0, 10) ? '今天 ' + r.t.slice(11) : r.t.slice(5).replace('-', '/'),
      value: M.valueText(m, r), scene: r.scene, note: r.note, out: M.outOfRange(m, r),
      recordId: r.recordId && store.getRecord(r.recordId) ? r.recordId : ''
    }));
  },

  // ---------- 画图 ----------
  render() {
    if (!this.rs || !this.rs.length) return;
    const m = this.m, d = this.data;
    if (M.isGroup(m) && d.mode === 'one' && !d.chartOne) return;
    wx.createSelectorQuery().select('#chart').fields({ node: true, size: true }).exec(res => {
      const r = res && res[0];
      if (!r || !r.node) return;
      const dpr = (wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync()).pixelRatio || 2;
      if (r.node.width !== r.width * dpr) { r.node.width = r.width * dpr; r.node.height = r.height * dpr; }
      const ctx = r.node.getContext('2d');
      ctx.setTransform ? ctx.setTransform(dpr, 0, 0, dpr, 0, 0) : ctx.scale(dpr, dpr);
      this.ctx = ctx;
      if (!M.isGroup(m)) {
        this.L = chart.layout({
          w: r.width, h: r.height,
          points: this.rs.map(x => { const o = M.outParts(m, x); return { x: M.tms(x.t), y: x.v, y2: m.kind === 'bp' ? x.v2 : undefined, out: o.o1, out2: o.o2 }; }),
          low: num(m.low), high: num(m.high),
          low2: m.kind === 'bp' ? num(m.low2) : null, high2: m.kind === 'bp' ? num(m.high2) : null
        });
        this.multi = false;
        chart.draw(ctx, this.L, -1);
        return;
      }
      this.multi = true;
      if (d.mode === 'cmp') {
        const its = m.items || [];
        const sel = this.cmpReadings || [];
        this.series = sel.map(rd => its.filter(it => rd.vals && rd.vals[it.key] !== undefined).map(it => ({ name: it.name, unit: it.unit, t: rd.t, key: it.key })));
        this.L = chart.layoutMulti({
          w: r.width, h: r.height, cats: its.map(it => it.name.split(' ')[0]),
          series: sel.map((rd, k) => ({
            color: chart.PALETTE[k % chart.PALETTE.length],
            points: its.map((it, i) => ({ it, i })).filter(x => rd.vals && rd.vals[x.it.key] !== undefined).map(x => ({ x: x.i, y: rd.vals[x.it.key], out: M.itemOut(m, rd, x.it.key) }))
          }))
        });
      } else if (d.mode === 'one') {
        const rd = this.rs[d.cur] || this.rs[this.rs.length - 1];
        const its = (m.items || []).filter(it => rd.vals && rd.vals[it.key] !== undefined);
        this.series = [its.map(it => ({ name: it.name, unit: it.unit, t: rd.t, key: it.key }))];
        this.L = chart.layoutMulti({
          w: r.width, h: r.height, cats: its.map(it => it.name.split(' ')[0]),
          series: [{ color: chart.PALETTE[0], points: its.map((it, i) => ({ x: i, y: rd.vals[it.key], out: M.itemOut(m, rd, it.key) })) }]
        });
      } else {
        const keys = (m.items || []).map((it, i) => ({ it, color: chart.PALETTE[i % chart.PALETTE.length] })).filter(x => d.selKeys[x.it.key]);
        this.series = keys.map(({ it }) => this.rs.filter(x => x.vals && x.vals[it.key] !== undefined).map(x => ({ name: it.name, unit: it.unit, t: x.t, key: it.key })));
        let band = null;
        if (keys.length === 1) {
          const last = this.rs.filter(x => x.vals && x.vals[keys[0].it.key] !== undefined).pop();
          const rg = last && ((last.ranges || {})[keys[0].it.key] || keys[0].it);
          if (rg && (num(rg.low) !== null || num(rg.high) !== null)) band = { low: num(rg.low), high: num(rg.high) };
        }
        this.L = chart.layoutMulti({
          w: r.width, h: r.height, band,
          series: keys.map(({ it, color }) => ({ color, points: this.rs.filter(x => x.vals && x.vals[it.key] !== undefined).map(x => ({ x: M.tms(x.t), y: x.vals[it.key], out: M.itemOut(m, x, it.key) })) }))
        });
      }
      chart.drawMulti(ctx, this.L, null);
    });
  },
  // 点图看数值（不做任何判断，只标出是否超出报告参考范围）
  onTouch(e) {
    this.onCanvas = true;
    if (!this.L || !this.ctx) return;
    const t = (e.touches && e.touches[0]) || (e.changedTouches && e.changedTouches[0]);
    if (!t) return;
    const m = this.m;
    if (!this.multi) {
      const i = chart.nearest(this.L, t.x);
      chart.draw(this.ctx, this.L, i);
      if (i < 0) return this.setData({ tip: '' });
      const r = this.rs[i];
      return this.setData({ tip: `${mdT(r.t)} ${r.t.slice(11)}${r.scene ? ' · ' + r.scene : ''}　${M.valueText(m, r)} ${m.unit}${M.outOfRange(m, r) ? '　' + OUT_TEXT : ''}` });
    }
    const hit = chart.nearestMulti(this.L, t.x, t.y);
    chart.drawMulti(this.ctx, this.L, hit);
    if (!hit) return this.setData({ tip: '' });
    const info = this.series[hit.s][hit.i];
    const p = this.L.series[hit.s].pts[hit.i];
    this.setData({ tip: `${info.t.slice(0, 10)} · ${info.name}　${M.fmt(m, p.y)} ${info.unit}${p.out ? '　' + OUT_TEXT : ''}` });
  },

  add() { wx.navigateTo({ url: '/pages/reading/reading?mid=' + this.id }); },
  tapReading(e) { wx.navigateTo({ url: '/pages/reading/reading?mid=' + this.id + '&rid=' + e.detail.key }); },
  // 写清楚删的是哪一条，例如「删除血糖 4.7（06/02）？」
  delReading(e) {
    const m = this.m;
    const r = M.readings(m.id).find(x => x.id === e.detail.key);
    if (!r) return;
    const when = r.t.slice(5, 10).replace('-', '/');
    const what = M.isGroup(m) ? `${m.name} ${r.t.slice(0, 10)} 这一组（${Object.keys(r.vals || {}).length} 项）` : `${m.name} ${M.valueText(m, r)}（${when}）`;
    wx.showModal({
      title: `删除${what}？`, content: '删除后不能恢复。', confirmText: '删除', confirmColor: '#B3412F',
      success: res => { if (res.confirm) { M.removeReading(m.id, r.id); this.load(); } }
    });
  },
  edit(e) { wx.navigateTo({ url: '/pages/reading/reading?mid=' + this.id + '&rid=' + e.currentTarget.dataset.id }); },
  goRecord(e) { wx.navigateTo({ url: '/pages/detail/detail?id=' + e.currentTarget.dataset.id }); },
  settings() { wx.navigateTo({ url: '/pages/metric-edit/metric-edit?id=' + this.id }); }
});
