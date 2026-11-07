const store = require('../../utils/store');
const { DRUG_STATUS } = require('../../utils/const');

const blankDrug = () => ({ _k: store.uid(), name: '', spec: '', qty: '', usage: '', days: '', status: 'taking', statusIndex: 0, endDate: '', note: '' });

Page({
  data: {
    id: '', memberName: '',
    form: { date: '', hospital: '', dept: '', doctor: '', reason: '', exams: [], result: '', drugs: [], cost: '', photos: [], nextReview: '', tags: [], note: '' },
    examInput: '', tagInput: '',
    dict: { hospitals: [], depts: [], exams: [], drugs: [], tags: [] },
    statusLabels: DRUG_STATUS.map(s => s.label),
    focus: ''
  },
  onLoad(q) {
    const dict = store.getDict();
    if (q.id) {
      const r = store.getRecord(q.id);
      if (r) {
        const drugs = (r.drugs || []).map(d => ({ ...blankDrug(), ...d, _k: d._k || store.uid(), statusIndex: Math.max(0, DRUG_STATUS.findIndex(s => s.key === d.status)) }));
        this.setData({ id: r.id, form: { ...this.data.form, ...r, drugs } });
        wx.setNavigationBarTitle({ title: '编辑记录' });
      }
    } else {
      this.setData({ 'form.date': store.today() });
      wx.setNavigationBarTitle({ title: '记一笔' });
    }
    const cur = store.getCurrent();
    this.setData({ dict, memberName: cur ? cur.name : '' });
  },

  // 通用文字输入
  onInput(e) { this.setData({ ['form.' + e.currentTarget.dataset.f]: e.detail.value }); },
  onFocus(e) { this.setData({ focus: e.currentTarget.dataset.f }); },
  onBlur() { setTimeout(() => this.setData({ focus: '' }), 200); },
  pick(e) { const { f, v } = e.currentTarget.dataset; this.setData({ ['form.' + f]: v, focus: '' }); },
  onDate(e) { this.setData({ ['form.' + e.currentTarget.dataset.f]: e.detail.value }); },
  clearReview() { this.setData({ 'form.nextReview': '' }); },

  // 检查项目 / 标签
  onListInput(e) { this.setData({ [e.currentTarget.dataset.k]: e.detail.value }); },
  addItem(e) {
    const { k, list } = e.currentTarget.dataset; // k: examInput | tagInput, list: exams | tags
    const v = (e.currentTarget.dataset.v || this.data[k] || '').trim();
    if (!v) return;
    const arr = this.data.form[list].slice();
    if (arr.indexOf(v) < 0) arr.push(v);
    this.setData({ ['form.' + list]: arr, [k]: '' });
  },
  removeItem(e) {
    const { list, i } = e.currentTarget.dataset;
    const arr = this.data.form[list].slice(); arr.splice(i, 1);
    this.setData({ ['form.' + list]: arr });
  },

  // 药方
  addDrug() { this.setData({ 'form.drugs': [...this.data.form.drugs, blankDrug()] }); },
  removeDrug(e) {
    const arr = this.data.form.drugs.slice(); arr.splice(e.currentTarget.dataset.i, 1);
    this.setData({ 'form.drugs': arr });
  },
  onDrugInput(e) {
    const { i, f } = e.currentTarget.dataset;
    this.setData({ [`form.drugs[${i}].${f}`]: e.detail.value });
  },
  onDrugStatus(e) {
    const i = e.currentTarget.dataset.i, idx = Number(e.detail.value);
    this.setData({ [`form.drugs[${i}].statusIndex`]: idx, [`form.drugs[${i}].status`]: DRUG_STATUS[idx].key });
  },
  onDrugDate(e) { this.setData({ [`form.drugs[${e.currentTarget.dataset.i}].endDate`]: e.detail.value }); },
  pickDrugName(e) {
    const { i, v } = e.currentTarget.dataset;
    this.setData({ [`form.drugs[${i}].name`]: v, focus: '' });
  },
  onDrugFocus(e) { this.setData({ focus: 'drug' + e.currentTarget.dataset.i }); },

  // 照片
  addPhotos() {
    const left = 9 - this.data.form.photos.length;
    if (left <= 0) return wx.showToast({ title: '最多 9 张', icon: 'none' });
    wx.chooseMedia({
      count: left, mediaType: ['image'], sourceType: ['camera', 'album'],
      success: async res => {
        wx.showLoading({ title: '保存中' });
        const saved = [];
        for (const f of res.tempFiles) saved.push(await store.persistPhoto(f.tempFilePath));
        wx.hideLoading();
        this.setData({ 'form.photos': [...this.data.form.photos, ...saved] });
      }
    });
  },
  previewPhoto(e) { wx.previewImage({ urls: this.data.form.photos, current: e.currentTarget.dataset.src }); },
  removePhoto(e) {
    const arr = this.data.form.photos.slice();
    this._removed = (this._removed || []).concat(arr.splice(e.currentTarget.dataset.i, 1));
    this.setData({ 'form.photos': arr });
  },

  save() {
    const f = this.data.form;
    if (!f.date) return wx.showToast({ title: '请选就诊日期', icon: 'none' });
    if (!f.hospital.trim()) return wx.showToast({ title: '请填医院', icon: 'none' });
    // 先把输入框里还没点「添加」的检查和标签收进来
    const exams = f.exams.slice(), tags = f.tags.slice();
    if (this.data.examInput.trim() && exams.indexOf(this.data.examInput.trim()) < 0) exams.push(this.data.examInput.trim());
    if (this.data.tagInput.trim() && tags.indexOf(this.data.tagInput.trim()) < 0) tags.push(this.data.tagInput.trim());
    const drugs = f.drugs.filter(d => d.name.trim()).map(({ statusIndex, ...d }) => ({ ...d, name: d.name.trim() }));
    const rec = { ...f, exams, tags, drugs, hospital: f.hospital.trim(), id: this.data.id || undefined };
    if (!rec.id) delete rec.id;
    store.saveRecord(rec);
    (this._removed || []).forEach(store.deletePhoto);
    wx.showToast({ title: '已保存', icon: 'success' });
    setTimeout(() => wx.navigateBack(), 500);
  }
});
