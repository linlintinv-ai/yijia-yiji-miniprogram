const DRUG_STATUS = [
  { key: 'taking', label: '正在吃' },
  { key: 'done', label: '按时用完' },
  { key: 'stopped', label: '中途停药' }
];
const statusLabel = k => (DRUG_STATUS.find(s => s.key === k) || { label: '' }).label;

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
    nextReview: r.nextReview || ''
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

module.exports = { DRUG_STATUS, statusLabel, toCard, groupByYear };
