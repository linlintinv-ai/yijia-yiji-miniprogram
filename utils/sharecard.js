// 一家医记 · 分享给家人：就诊卡片图（本地 canvas 绘制）和纯文字
// 全部在手机上生成，不上传任何服务器，也不用小程序卡片转发病历内容。

const { statusLabel, COST_CATS, fmtMoney } = require('./const');

// 可勾选的内容；花费、就诊体验、照片默认不勾
const OPTIONS = [
  { key: 'member', label: '家人', on: true },
  { key: 'place', label: '医院科室', on: true },
  { key: 'reason', label: '就诊原因', on: true },
  { key: 'exams', label: '检查项目', on: true },
  { key: 'result', label: '结果或医嘱', on: true },
  { key: 'drugs', label: '药方及用药情况', on: true },
  { key: 'review', label: '下次复查', on: true },
  { key: 'cost', label: '花费', on: false },
  { key: 'exp', label: '就诊体验', on: false },
  { key: 'photos', label: '照片', on: false }
];
const FOOTER = '来自一家医记 · 仅作记录';

function drugLine(d, i) {
  const parts = [d.name];
  if (d.spec) parts.push(d.spec);
  const tail = [d.usage, d.days, d.qty ? '共' + d.qty : ''].filter(Boolean).join('，');
  let s = `${i + 1}. ${parts.join(' ')}${tail ? '：' + tail : ''}`;
  const st = statusLabel(d.status);
  if (st) s += `（${st}${d.endDate ? ' ' + d.endDate : ''}）`;
  if (d.note) s += `，${d.note}`;
  return s;
}

// 按勾选整理成若干段：[{ label, lines: [] }]
function sections(r, memberName, opt) {
  const out = [];
  const add = (label, lines) => { lines = (lines || []).filter(x => x && String(x).trim()); if (lines.length) out.push({ label, lines }); };
  if (opt.place) add('医院', [`${r.hospital}${r.dept ? ' ' + r.dept : ''}${r.doctor ? ' · ' + r.doctor + ' 医生' : ''}`]);
  if (opt.reason) add('就诊原因', [r.reason]);
  if (opt.exams) add('检查', [(r.exams || []).join('、')]);
  if (opt.result) add('结果或医嘱', [r.result]);
  if (opt.drugs) add('药方', (r.drugs || []).filter(d => d.name).map(drugLine));
  if (opt.review && r.nextReview) add('下次复查', [r.nextReview + (r.nextTime ? ' ' + r.nextTime : '')]);
  if (opt.cost) {
    const c = r.costs || {};
    const items = COST_CATS.filter(x => parseFloat(c[x.key]) > 0).map(x => `${x.label} ${fmtMoney(c[x.key])}`);
    const total = COST_CATS.reduce((s, x) => s + (parseFloat(c[x.key]) || 0), 0);
    if (total > 0) add('花费', [`合计 ${fmtMoney(total)} 元${items.length > 1 ? '（' + items.join('，') + '）' : ''}`]);
  }
  if (opt.exp && r.exp) {
    const e = r.exp;
    add('就诊体验', [e.stars ? '★'.repeat(e.stars) + '☆'.repeat(5 - e.stars) : '', (e.tags || []).join('、'), e.text]);
  }
  return out;
}

// 复制为文字：短行、少符号，适合长辈在微信里看
function toText(r, memberName, opt) {
  const head = `【就诊记录】${opt.member && memberName ? memberName : ''}`.trim();
  const lines = [head, `日期：${r.date}`];
  sections(r, memberName, opt).forEach(s => {
    if (s.lines.length === 1 && s.label !== '药方') lines.push(`${s.label}：${s.lines[0]}`);
    else { lines.push(`${s.label}：`); s.lines.forEach(l => lines.push(l)); }
  });
  lines.push('—— ' + FOOTER);
  return lines.join('\n');
}

// ---------- 卡片图 ----------
const W = 375;            // 逻辑宽度（导出时 ×3）
const PAD = 24;
const C = { band: '#F3C5C9', accent: '#D97A86', text: '#2B2A27', muted: '#8C8587', line: '#F1E7E8', bg: '#FFFFFF', soft: '#FBF6F6' };
const F = { title: 'bold 20px sans-serif', date: 'bold 26px sans-serif', label: 'bold 13px sans-serif', body: '15px sans-serif', foot: '11px sans-serif' };

// 按宽度折行（逐字测量，中文、英文混排都适用）
function wrap(ctx, text, maxW) {
  const out = [];
  String(text).split('\n').forEach(para => {
    let line = '';
    for (const ch of para) {
      if (ctx.measureText(line + ch).width > maxW && line) { out.push(line); line = ch; }
      else line += ch;
    }
    out.push(line);
  });
  return out;
}

// 先排版算高度，再画。photos: [{ img, w, h, deg }]（已加载好的图片）
function layout(ctx, r, memberName, opt, photos) {
  const ops = [];
  let y = 0;
  ops.push({ t: 'band', y: 0, h: 64 });
  ops.push({ t: 'text', font: F.title, color: C.text, x: PAD, y: 22, s: '就诊记录' + (opt.member && memberName ? ' · ' + memberName : '') });
  y = 64 + 22;
  ops.push({ t: 'text', font: F.date, color: C.text, x: PAD, y, s: r.date });
  y += 40;
  const inner = W - PAD * 2;
  sections(r, memberName, opt).forEach(sec => {
    ops.push({ t: 'text', font: F.label, color: C.accent, x: PAD, y, s: sec.label });
    y += 22;
    ctx.font = F.body;
    sec.lines.forEach(l => {
      wrap(ctx, l, inner).forEach(seg => { ops.push({ t: 'text', font: F.body, color: C.text, x: PAD, y, s: seg }); y += 23; });
    });
    y += 10;
    ops.push({ t: 'hr', y });
    y += 14;
  });
  if (opt.photos && photos && photos.length) {
    ops.push({ t: 'text', font: F.label, color: C.accent, x: PAD, y, s: '照片' });
    y += 22;
    const gap = 8, cw = (inner - gap) / 2, ch = cw * 4 / 3;
    photos.forEach((p, i) => {
      const cx = PAD + (i % 2) * (cw + gap), cy = y + Math.floor(i / 2) * (ch + gap);
      ops.push({ t: 'img', p, x: cx, y: cy, w: cw, h: ch });
    });
    y += Math.ceil(photos.length / 2) * (ch + gap) + 6;
  }
  y += 8;
  ops.push({ t: 'foot', y });
  y += 34;
  return { ops, h: Math.ceil(y) };
}

// 整张照片完整放进格子（不裁切，避免切掉单据上的字），按记录里的角度转正
function drawImageCover(ctx, p, x, y, w, h) {
  const side = (p.deg || 0) % 180 !== 0;
  const iw = side ? p.h : p.w, ih = side ? p.w : p.h;
  const s = Math.min(w / iw, h / ih);
  ctx.save();
  ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
  ctx.translate(x + w / 2, y + h / 2);
  ctx.rotate((p.deg || 0) * Math.PI / 180);
  const dw = p.w * s, dh = p.h * s;
  ctx.drawImage(p.img, -dw / 2, -dh / 2, dw, dh);
  ctx.restore();
}

function draw(ctx, L) {
  ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, L.h);
  ctx.textBaseline = 'top';
  L.ops.forEach(o => {
    if (o.t === 'band') { ctx.fillStyle = C.band; ctx.fillRect(0, o.y, W, o.h); }
    else if (o.t === 'text') { ctx.font = o.font; ctx.fillStyle = o.color; ctx.textAlign = 'left'; ctx.fillText(o.s, o.x, o.y); }
    else if (o.t === 'hr') { ctx.fillStyle = C.line; ctx.fillRect(PAD, o.y, W - PAD * 2, 1); }
    else if (o.t === 'img') { ctx.fillStyle = C.soft; ctx.fillRect(o.x, o.y, o.w, o.h); drawImageCover(ctx, o.p, o.x, o.y, o.w, o.h); }
    else if (o.t === 'foot') { ctx.font = F.foot; ctx.fillStyle = C.muted; ctx.textAlign = 'center'; ctx.fillText(FOOTER, W / 2, o.y); ctx.textAlign = 'left'; }
  });
}

module.exports = { OPTIONS, FOOTER, W, sections, toText, layout, draw, wrap };
