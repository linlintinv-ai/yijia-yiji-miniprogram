// 一家医记 · 折线图（Canvas 2D，自己画，不用第三方组件）
// layout() 只算坐标，便于测试；draw() 负责画。

const C = { line: '#D97A86', line2: '#6E7FA3', band: 'rgba(243,197,201,0.35)', band2: 'rgba(110,127,163,0.10)', grid: '#F3ECED', text: '#8C8587', out: '#E07B24', sel: '#2B2A27' };
const PAD = { l: 40, r: 14, t: 14, b: 26 };

function niceStep(span, n) {
  const raw = span / n;
  const p = Math.pow(10, Math.floor(Math.log10(raw)));
  const f = raw / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
}
const p2 = n => (n < 10 ? '0' + n : '' + n);
const md = ms => { const d = new Date(ms); return `${d.getMonth() + 1}/${d.getDate()}`; };
const hm = ms => { const d = new Date(ms); return `${p2(d.getHours())}:${p2(d.getMinutes())}`; };

// opt: { w, h, points:[{x, y, y2?, out, out2?}], low, high, low2, high2 }（out/out2 分别标第一、二条线的点）（范围为 null 表示不画）
function layout(opt) {
  const { w, h, points } = opt;
  const ys = [];
  points.forEach(p => { ys.push(p.y); if (p.y2 !== undefined) ys.push(p.y2); });
  [opt.low, opt.high, opt.low2, opt.high2].forEach(v => { if (v !== null && v !== undefined) ys.push(v); });
  let lo = Math.min(...ys), hi = Math.max(...ys);
  if (!isFinite(lo)) { lo = 0; hi = 1; }
  if (hi - lo < 1e-9) { lo -= 1; hi += 1; }
  const step = niceStep((hi - lo) * 1.1, 4);
  const yMin = Math.floor(lo / step) * step, yMax = Math.ceil(hi / step) * step;
  const ticks = [];
  for (let v = yMin; v <= yMax + step / 2; v += step) ticks.push(Math.round(v * 1000) / 1000);

  const xs = points.map(p => p.x);
  let x0 = Math.min(...xs), x1 = Math.max(...xs);
  if (!points.length) { x0 = 0; x1 = 1; }
  const single = x1 - x0 < 60000;
  const iw = w - PAD.l - PAD.r, ih = h - PAD.t - PAD.b;
  const X = x => (single ? PAD.l + iw / 2 : PAD.l + (x - x0) / (x1 - x0) * iw);
  const Y = y => PAD.t + (1 - (y - yMin) / (yMax - yMin)) * ih;

  const sameDay = new Date(x0).toDateString() === new Date(x1).toDateString();
  const fmtX = sameDay ? hm : md;
  const xLabels = single || !points.length ? (points.length ? [{ x: X(x0), text: md(x0) + ' ' + hm(x0) }] : [])
    : [0, 0.5, 1].map(f => ({ x: PAD.l + f * iw, text: fmtX(x0 + f * (x1 - x0)) }));

  return {
    w, h, ticks: ticks.map(v => ({ v, y: Y(v) })), xLabels,
    band: opt.low !== null && opt.low !== undefined || opt.high !== null && opt.high !== undefined
      ? { y1: Y(opt.high !== null && opt.high !== undefined ? opt.high : yMax), y2: Y(opt.low !== null && opt.low !== undefined ? opt.low : yMin) } : null,
    band2: opt.low2 !== null && opt.low2 !== undefined || opt.high2 !== null && opt.high2 !== undefined
      ? { y1: Y(opt.high2 !== null && opt.high2 !== undefined ? opt.high2 : yMax), y2: Y(opt.low2 !== null && opt.low2 !== undefined ? opt.low2 : yMin) } : null,
    pts: points.map(p => ({ ...p, cx: X(p.x), cy: Y(p.y), cy2: p.y2 !== undefined ? Y(p.y2) : undefined })),
    area: { l: PAD.l, r: w - PAD.r, t: PAD.t, b: h - PAD.b }
  };
}

// 找离点击位置最近的点（按横向距离）
function nearest(L, tx) {
  let best = -1, d = Infinity;
  L.pts.forEach((p, i) => { const dd = Math.abs(p.cx - tx); if (dd < d) { d = dd; best = i; } });
  return d <= 30 ? best : -1;
}

function draw(ctx, L, sel) {
  const { w, h, area } = L;
  ctx.clearRect(0, 0, w, h);
  ctx.font = '10px sans-serif';
  // 参考范围色带
  if (L.band) { ctx.fillStyle = C.band; ctx.fillRect(area.l, L.band.y1, area.r - area.l, L.band.y2 - L.band.y1); }
  if (L.band2) { ctx.fillStyle = C.band2; ctx.fillRect(area.l, L.band2.y1, area.r - area.l, L.band2.y2 - L.band2.y1); }
  // 横向网格和刻度
  ctx.strokeStyle = C.grid; ctx.lineWidth = 1; ctx.fillStyle = C.text; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
  L.ticks.forEach(t => {
    ctx.beginPath(); ctx.moveTo(area.l, t.y); ctx.lineTo(area.r, t.y); ctx.stroke();
    ctx.fillText(String(t.v), area.l - 6, t.y);
  });
  ctx.textAlign = 'center'; ctx.textBaseline = 'top';
  L.xLabels.forEach((l, i) => {
    ctx.textAlign = L.xLabels.length === 1 ? 'center' : i === 0 ? 'left' : i === L.xLabels.length - 1 ? 'right' : 'center';
    ctx.fillText(l.text, l.x, area.b + 8);
  });
  // 折线（第二条是血压低压）
  const line = (key, color, outKey) => {
    const pts = L.pts.filter(p => p[key] !== undefined);
    if (pts.length > 1) {
      ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.lineJoin = 'round';
      ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p.cx, p[key]) : ctx.moveTo(p.cx, p[key]))); ctx.stroke();
    }
    pts.forEach(p => {
      ctx.beginPath(); ctx.arc(p.cx, p[key], p[outKey] ? 4 : 3, 0, Math.PI * 2);
      ctx.fillStyle = p[outKey] ? C.out : color; ctx.fill();
    });
  };
  line('cy', C.line, 'out');
  line('cy2', C.line2, 'out2');
  // 选中的点
  if (sel >= 0 && L.pts[sel]) {
    const p = L.pts[sel];
    ctx.strokeStyle = C.sel; ctx.lineWidth = 1; ctx.setLineDash && ctx.setLineDash([3, 3]);
    ctx.beginPath(); ctx.moveTo(p.cx, area.t); ctx.lineTo(p.cx, area.b); ctx.stroke();
    ctx.setLineDash && ctx.setLineDash([]);
    [p.cy, p.cy2].forEach(y => { if (y === undefined) return; ctx.beginPath(); ctx.arc(p.cx, y, 6, 0, Math.PI * 2); ctx.lineWidth = 2; ctx.stroke(); });
  }
}

// ---------- 多条线（组合指标）----------
// 子项线条配色：避开橙色（橙色只用于「超出参考范围」）
const PALETTE = ['#D97A86', '#6E7FA3', '#5FA39A', '#B9A04A', '#9C7BB5', '#A07A5E', '#7FA6C9'];

// opt: { w, h, series: [{ color, points: [{x, y, out}] }], cats?: ['空腹','1h',...]（有则 x 为序号）, band?: {low, high} }
function layoutMulti(opt) {
  const { w, h, series, cats } = opt;
  const ys = [];
  series.forEach(se => se.points.forEach(p => ys.push(p.y)));
  const band = opt.band || null;
  if (band) [band.low, band.high].forEach(v => { if (v !== null && v !== undefined) ys.push(v); });
  let lo = Math.min(...ys), hi = Math.max(...ys);
  if (!isFinite(lo)) { lo = 0; hi = 1; }
  if (hi - lo < 1e-9) { lo -= 1; hi += 1; }
  const step = niceStep((hi - lo) * 1.1, 4);
  const yMin = Math.floor(lo / step) * step, yMax = Math.ceil(hi / step) * step;
  const ticks = [];
  for (let v = yMin; v <= yMax + step / 2; v += step) ticks.push(Math.round(v * 1000) / 1000);
  const iw = w - PAD.l - PAD.r, ih = h - PAD.t - PAD.b;
  const Y = y => PAD.t + (1 - (y - yMin) / (yMax - yMin)) * ih;
  let X, xLabels;
  if (cats) {
    const n = cats.length;
    const inset = n > 1 ? 18 : 0;
    X = i => (n > 1 ? PAD.l + inset + i / (n - 1) * (iw - inset * 2) : PAD.l + iw / 2);
    xLabels = cats.map((c, i) => ({ x: X(i), text: c }));
  } else {
    const xs = [];
    series.forEach(se => se.points.forEach(p => xs.push(p.x)));
    const x0 = Math.min(...xs), x1 = Math.max(...xs);
    const single = !xs.length || x1 - x0 < 60000;
    X = x => (single ? PAD.l + iw / 2 : PAD.l + (x - x0) / (x1 - x0) * iw);
    // 化验单次数少：每次的日期都标出来；多了只标首、中、尾
    const uniq = Array.from(new Set(xs)).sort((a, b) => a - b);
    xLabels = !xs.length ? [] : single ? [{ x: X(x0), text: md(x0) }]
      : uniq.length <= 5 ? uniq.map(x => ({ x: X(x), text: md(x) }))
      : [0, 0.5, 1].map(f => ({ x: PAD.l + f * iw, text: md(x0 + f * (x1 - x0)) }));
  }
  const hasLo = band && band.low !== null && band.low !== undefined, hasHi = band && band.high !== null && band.high !== undefined;
  return {
    w, h, cats: !!cats, ticks: ticks.map(v => ({ v, y: Y(v) })), xLabels,
    band: hasLo || hasHi ? { y1: Y(hasHi ? band.high : yMax), y2: Y(hasLo ? band.low : yMin) } : null,
    series: series.map(se => ({ color: se.color, pts: se.points.map(p => ({ ...p, cx: X(p.x), cy: Y(p.y) })) })),
    area: { l: PAD.l, r: w - PAD.r, t: PAD.t, b: h - PAD.b }
  };
}
// 点击位置最近的点：返回 {s, i} 或 null
function nearestMulti(L, tx, ty) {
  let best = null, d = Infinity;
  L.series.forEach((se, s) => se.pts.forEach((p, i) => {
    const dd = Math.hypot(p.cx - tx, (p.cy - ty) * 0.6);
    if (dd < d) { d = dd; best = { s, i }; }
  }));
  return d <= 36 ? best : null;
}
function drawMulti(ctx, L, sel) {
  const { w, h, area } = L;
  ctx.clearRect(0, 0, w, h);
  ctx.font = '10px sans-serif';
  if (L.band) { ctx.fillStyle = C.band; ctx.fillRect(area.l, L.band.y1, area.r - area.l, L.band.y2 - L.band.y1); }
  ctx.strokeStyle = C.grid; ctx.lineWidth = 1; ctx.fillStyle = C.text; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
  L.ticks.forEach(t => { ctx.beginPath(); ctx.moveTo(area.l, t.y); ctx.lineTo(area.r, t.y); ctx.stroke(); ctx.fillText(String(t.v), area.l - 6, t.y); });
  ctx.textBaseline = 'top';
  L.xLabels.forEach((l, i) => {
    ctx.textAlign = L.cats || L.xLabels.length === 1 ? 'center' : i === 0 ? 'left' : i === L.xLabels.length - 1 ? 'right' : 'center';
    ctx.fillText(l.text, l.x, area.b + 8);
  });
  L.series.forEach(se => {
    if (se.pts.length > 1) {
      ctx.strokeStyle = se.color; ctx.lineWidth = 2; ctx.lineJoin = 'round';
      ctx.beginPath(); se.pts.forEach((p, i) => (i ? ctx.lineTo(p.cx, p.cy) : ctx.moveTo(p.cx, p.cy))); ctx.stroke();
    }
    se.pts.forEach(p => { ctx.beginPath(); ctx.arc(p.cx, p.cy, p.out ? 4 : 3, 0, Math.PI * 2); ctx.fillStyle = p.out ? C.out : se.color; ctx.fill(); });
  });
  if (sel && L.series[sel.s] && L.series[sel.s].pts[sel.i]) {
    const p = L.series[sel.s].pts[sel.i];
    ctx.strokeStyle = C.sel; ctx.lineWidth = 1; ctx.setLineDash && ctx.setLineDash([3, 3]);
    ctx.beginPath(); ctx.moveTo(p.cx, area.t); ctx.lineTo(p.cx, area.b); ctx.stroke();
    ctx.setLineDash && ctx.setLineDash([]);
    ctx.beginPath(); ctx.arc(p.cx, p.cy, 6, 0, Math.PI * 2); ctx.lineWidth = 2; ctx.stroke();
  }
}

module.exports = { layout, nearest, draw, layoutMulti, nearestMulti, drawMulti, PALETTE, COLORS: C };
