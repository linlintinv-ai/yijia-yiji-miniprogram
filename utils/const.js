const VERSION = '0.5.5';

const DRUG_STATUS = [
  { key: 'taking', label: '正在吃' },
  { key: 'done', label: '按时用完' },
  { key: 'stopped', label: '中途停药' }
];
const statusLabel = k => (DRUG_STATUS.find(s => s.key === k) || { label: '' }).label;

// 花费分类（全部选填）
const COST_CATS = [
  { key: 'reg', label: '挂号费' },
  { key: 'treat', label: '诊疗费' },
  { key: 'exam', label: '检查费' },
  { key: 'drug', label: '药费' },
  { key: 'other', label: '其他' }
];

// 就诊体验快捷标签
const EXP_TAGS = ['医生耐心', '解释清楚', '态度不好', '说得太快', '排队久', '流程顺', '环境好', '收费不透明'];

const fmtMoney = n => {
  const v = Math.round((Number(n) || 0) * 100) / 100;
  return v % 1 === 0 ? String(v) : v.toFixed(2);
};

// 给页面用：把记录整理成卡片需要的样子
function toCard(r) {
  return {
    id: r.id,
    date: r.date,
    md: (r.date || '').slice(5).replace('-', '月') + '日',
    year: (r.date || '').slice(0, 4),
    hospital: r.hospital,
    dept: r.dept || '',
    reason: r.reason || '',
    exams: (r.exams || []).slice(0, 4),
    drugCount: (r.drugs || []).length,
    photoCount: (r.photos || []).length,
    nextReview: r.nextReview || '',
    stars: (r.exp && r.exp.stars) || 0
  };
}
function groupByYear(records) {
  const groups = [];
  records.forEach(r => {
    const c = toCard(r);
    let g = groups[groups.length - 1];
    if (!g || g.year !== c.year) { g = { year: c.year, items: [] }; groups.push(g); }
    g.items.push(c);
  });
  return groups;
}

// 照片缩略图：路径 + 旋转角度
function thumbs(photos, rot) {
  return (photos || []).map(p => ({ src: p, deg: (rot || {})[p.split('/').pop()] || 0 }));
}

module.exports = { VERSION, DRUG_STATUS, statusLabel, COST_CATS, EXP_TAGS, fmtMoney, toCard, groupByYear, thumbs };
