const store = require('../../utils/store');
const { DRUG_STATUS, COST_CATS, EXP_TAGS, fmtMoney, thumbs } = require('../../utils/const');
const { addVisitToCalendar } = require('../../utils/calendar');
const exams = require('../../utils/exams');

const blankDrug = () => ({ _k: store.uid(), name: '', spec: '', qty: '', usage: '', days: '', status: 'taking', statusIndex: 0, endDate: '', note: '' });
const blankForm = () => ({
  date: '', hospital: '', dept: '', doctor: '', reason: '', exams: [], result: '', drugs: [],
  costs: {}, photos: [], photoRot: {}, nextReview: '', nextTime: '', tags: [], note: '',
  exp: { stars: 0, tags: [], text: '' }
});
const LEAVE_MSG = '还有修改没保存。离开后内容会存成草稿，下次打开可以恢复。确定离开吗？';

Page({
  data: {
    id: '', memberName: '',
    form: blankForm(),
    examInput: '', tagInput: '', examSug: [],
    dict: { hospitals: [], depts: [], exams: [], drugs: [], tags: [] },
    statusLabels: DRUG_STATUS.map(s => s.label),
    costCats: COST_CATS, costOpen: false, costTotal: '',
    expTags: EXP_TAGS.map(t => ({ t, on: false })),
    stars: [1, 2, 3, 4, 5],
    thumbs: [],
    focus: ''
  },

  onLoad(q) {
    const cur = store.getCurrent();
    let form = blankForm();
    if (q.id) {
      const r = store.getRecord(q.id);
      if (r) {
        form = { ...form, ...r, drugs: (r.drugs || []).map(d => ({ ...blankDrug(), ...d, _k: d._k || store.uid(), statusIndex: Math.max(0, DRUG_STATUS.findIndex(s => s.key === d.status)) })) };
        this.memberName = (store.getMembers().find(m => m.id === r.memberId) || {}).name;
        wx.setNavigationBarTitle({ title: '编辑记录' });
      }
    } else {
      form.date = store.today();
      wx.setNavigationBarTitle({ title: '记一笔' });
    }
    this.draftKey = q.id ? 'rec_' + q.id : 'new_' + store.getCurrentId();
    this.setData({ id: q.id || '', dict: store.getDict(), memberName: this.memberName || (cur ? cur.name : '') });
    this.applyForm(form);

    const draft = store.getDraft(this.draftKey);
    if (draft) {
      const t = draft.savedAt ? new Date(draft.savedAt) : null;
      const when = t ? `${t.getMonth() + 1}月${t.getDate()}日 ${t.getHours()}:${('0' + t.getMinutes()).slice(-2)}` : '上次';
      wx.showModal({
        title: '有没保存的内容', content: `${when} 填写的内容还没保存，要恢复吗？`,
        confirmText: '恢复', cancelText: '不要了',
        success: res => {
          if (res.confirm) { this.applyForm({ ...blankForm(), ...draft.form }); this.markDirty(); }
          else store.clearDraft(this.draftKey);
        }
      });
    }
  },
  onHide() { this.flushDraft(); },
  onUnload() { this.flushDraft(); },

  // 整张表单写入页面，同时算好派生显示
  applyForm(form) {
    const total = store.costTotal(form);
    const hasCost = COST_CATS.some(c => form.costs[c.key]);
    this.setData({
      form,
      costTotal: total ? fmtMoney(total) : '',
      costOpen: this.data.costOpen || hasCost,
      expTags: EXP_TAGS.map(t => ({ t, on: form.exp.tags.indexOf(t) >= 0 })),
      thumbs: thumbs(form.photos, form.photoRot)
    });
  },
  // 所有修改都走这里：记下「有改动」，并自动存草稿
  change(obj) {
    this.setData(obj);
    this.markDirty();
  },
  markDirty() {
    if (!this._dirty) {
      this._dirty = true;
      if (wx.enableAlertBeforeUnload) wx.enableAlertBeforeUnload({ message: LEAVE_MSG });
    }
    clearTimeout(this._draftTimer);
    this._draftTimer = setTimeout(() => this.flushDraft(), 800);
  },
  flushDraft() {
    clearTimeout(this._draftTimer);
    if (this._dirty && !this._saved) store.saveDraft(this.draftKey, this.data.form);
  },

  // 通用文字输入
  onInput(e) { this.change({ ['form.' + e.currentTarget.dataset.f]: e.detail.value }); },
  onFocus(e) { this.setData({ focus: e.currentTarget.dataset.f }); },
  onBlur() { setTimeout(() => this.setData({ focus: '' }), 200); },
  pick(e) { const { f, v } = e.currentTarget.dataset; this.change({ ['form.' + f]: v, focus: '' }); },
  onDate(e) { this.change({ ['form.' + e.currentTarget.dataset.f]: e.detail.value }); },
  clearReview() { this.change({ 'form.nextReview': '', 'form.nextTime': '' }); },

  // 常用词：长按从常用里去掉
  forgetChip(e) {
    const { field, v } = e.currentTarget.dataset;
    wx.showModal({
      title: '从常用里去掉？', content: `「${v}」不再出现在常用里，已有记录不受影响。`,
      success: res => { if (res.confirm) this.setData({ dict: store.forget(field, v) }); }
    });
  },

  // 检查项目 / 标签（不分大小写去重）
  onListInput(e) {
    const k = e.currentTarget.dataset.k, v = e.detail.value;
    this.setData({ [k]: v });
    if (k === 'examInput') this.setData({ examSug: this.suggestExams(v) });
  },
  // 录入检查名时联想：常用词 + 合并过的名字；合并过的会提示归到哪一项
  suggestExams(v) {
    const q = (v || '').trim().toLowerCase();
    if (!q) return [];
    const alias = exams.all();
    const pool = [];
    const seen = {};
    const add = n => { const key = (n || '').toLowerCase(); if (n && !seen[key]) { seen[key] = 1; pool.push(n); } };
    (this.data.dict.exams || []).forEach(add);
    alias.forEach(a => { add(a.to); add(a.from); });
    return pool.filter(n => n.toLowerCase().indexOf(q) >= 0 && n.toLowerCase() !== q).slice(0, 8)
      .map(n => { const to = exams.canonical(n, alias); return { name: n, to: to.toLowerCase() !== n.toLowerCase() ? to : '' }; });
  },
  addItem(e) {
    const { k, list } = e.currentTarget.dataset; // k: examInput | tagInput, list: exams | tags
    const v = (e.currentTarget.dataset.v || this.data[k] || '').trim();
    if (!v) return;
    const arr = this.data.form[list].slice();
    if (!arr.some(x => x.toLowerCase() === v.toLowerCase())) arr.push(v);
    this.change({ ['form.' + list]: arr, [k]: '', examSug: k === 'examInput' ? [] : this.data.examSug });
  },
  removeItem(e) {
    const { list, i } = e.currentTarget.dataset;
    const arr = this.data.form[list].slice(); arr.splice(i, 1);
    this.change({ ['form.' + list]: arr });
  },

  // 药方
  addDrug() { this.change({ 'form.drugs': [...this.data.form.drugs, blankDrug()] }); },
  removeDrug(e) {
    const i = e.currentTarget.dataset.i;
    const d = this.data.form.drugs[i];
    const go = () => { const arr = this.data.form.drugs.slice(); arr.splice(i, 1); this.change({ 'form.drugs': arr }); };
    if (!d.name.trim()) return go();
    wx.showModal({ title: `删除「${d.name}」？`, confirmColor: '#B3412F', success: r => r.confirm && go() });
  },
  onDrugInput(e) {
    const { i, f } = e.currentTarget.dataset;
    this.change({ [`form.drugs[${i}].${f}`]: e.detail.value });
  },
  onDrugStatus(e) {
    const i = e.currentTarget.dataset.i, idx = Number(e.detail.value);
    this.change({ [`form.drugs[${i}].statusIndex`]: idx, [`form.drugs[${i}].status`]: DRUG_STATUS[idx].key });
  },
  onDrugDate(e) { this.change({ [`form.drugs[${e.currentTarget.dataset.i}].endDate`]: e.detail.value }); },
  pickDrugName(e) {
    const { i, v } = e.currentTarget.dataset;
    this.change({ [`form.drugs[${i}].name`]: v, focus: '' });
  },
  onDrugFocus(e) { this.setData({ focus: 'drug' + e.currentTarget.dataset.i }); },

  // 花费
  toggleCost() { this.setData({ costOpen: !this.data.costOpen }); },
  onCost(e) {
    const k = e.currentTarget.dataset.k;
    const v = e.detail.value.replace(/[^\d.]/g, '');
    const costs = { ...this.data.form.costs, [k]: v };
    const total = store.costTotal({ costs });
    this.change({ ['form.costs.' + k]: v, costTotal: total ? fmtMoney(total) : '' });
  },

  // 就诊体验
  setStars(e) {
    const n = Number(e.currentTarget.dataset.n);
    this.change({ 'form.exp.stars': this.data.form.exp.stars === n ? 0 : n });
  },
  toggleExpTag(e) {
    const t = e.currentTarget.dataset.t;
    const tags = this.data.form.exp.tags.slice();
    const i = tags.indexOf(t);
    if (i >= 0) tags.splice(i, 1); else tags.push(t);
    this.change({ 'form.exp.tags': tags, expTags: EXP_TAGS.map(x => ({ t: x, on: tags.indexOf(x) >= 0 })) });
  },

  // 加到手机日历
  addCalendar() {
    const f = this.data.form;
    if (!f.hospital.trim()) return wx.showToast({ title: '先填医院', icon: 'none' });
    addVisitToCalendar({ date: f.nextReview, time: f.nextTime, hospital: f.hospital.trim(), dept: f.dept, memberName: this.data.memberName })
      .then(() => wx.showToast({ title: '已加到日历' }))
      .catch(err => {
        const msg = (err && err.errMsg) || '';
        if (/cancel/.test(msg)) return;
        wx.showModal({ title: '没加上', content: '请在手机「设置 › 微信」里允许访问日历后再试。', showCancel: false });
      });
  },

  // 照片
  addPhotos() {
    const left = 9 - this.data.form.photos.length;
    if (left <= 0) return wx.showToast({ title: '最多 9 张', icon: 'none' });
    const space = store.spaceUsage();
    if (space.full) {
      return wx.showModal({ title: '手机里的空间快满了', content: '微信给每个小程序的空间是 200MB，已经用了 ' + space.usedMB + 'MB。请先到「我的」导出备份，再删掉一些旧照片。', showCancel: false });
    }
    wx.chooseMedia({
      count: left, mediaType: ['image'], sourceType: ['camera', 'album'], sizeType: ['original'],
      success: async res => {
        wx.showLoading({ title: '保存中', mask: true });
        const saved = [];
        for (const f of res.tempFiles) {
          const p = await store.persistPhoto(f.tempFilePath, f.size);
          if (p) saved.push(p);
        }
        wx.hideLoading();
        if (saved.length < res.tempFiles.length) wx.showToast({ title: '有照片没存上，可能空间不足', icon: 'none' });
        const photos = [...this.data.form.photos, ...saved];
        this.change({ 'form.photos': photos, thumbs: thumbs(photos, this.data.form.photoRot) });
      }
    });
  },
  previewPhoto(e) {
    const f = this.data.form;
    wx.navigateTo({
      url: '/pages/photo/photo',
      events: {
        rotate: ({ name, deg }) => {
          const rot = { ...this.data.form.photoRot, [name]: deg };
          this.change({ 'form.photoRot': rot, thumbs: thumbs(this.data.form.photos, rot) });
        }
      },
      success: res => res.eventChannel.emit('init', { photos: f.photos, rot: f.photoRot, current: Number(e.currentTarget.dataset.i) })
    });
  },
  removePhoto(e) {
    const arr = this.data.form.photos.slice();
    this._removed = (this._removed || []).concat(arr.splice(e.currentTarget.dataset.i, 1));
    this.change({ 'form.photos': arr, thumbs: thumbs(arr, this.data.form.photoRot) });
  },

  save() {
    const f = this.data.form;
    if (!f.date) return wx.showToast({ title: '请选就诊日期', icon: 'none' });
    if (!f.hospital.trim()) return wx.showToast({ title: '请填医院', icon: 'none' });
    // 先把输入框里还没点「添加」的检查和标签收进来
    const exams = f.exams.slice(), tags = f.tags.slice();
    const ex = this.data.examInput.trim(), tg = this.data.tagInput.trim();
    if (ex && !exams.some(x => x.toLowerCase() === ex.toLowerCase())) exams.push(ex);
    if (tg && !tags.some(x => x.toLowerCase() === tg.toLowerCase())) tags.push(tg);
    const drugs = f.drugs.filter(d => d.name.trim()).map(({ statusIndex, ...d }) => ({ ...d, name: d.name.trim() }));
    const costs = {};
    COST_CATS.forEach(c => { const v = parseFloat(f.costs[c.key]); if (v > 0) costs[c.key] = String(v); });
    const keep = {};
    f.photos.forEach(p => { const n = store.base(p); if (f.photoRot[n]) keep[n] = f.photoRot[n]; });
    const rec = { ...f, exams, tags, drugs, costs, photoRot: keep, hospital: f.hospital.trim(), id: this.data.id || undefined };
    if (!rec.id) delete rec.id;
    store.saveRecord(rec);
    (this._removed || []).forEach(store.deletePhoto);
    this._saved = true;
    clearTimeout(this._draftTimer);
    store.clearDraft(this.draftKey);
    if (wx.disableAlertBeforeUnload) wx.disableAlertBeforeUnload();
    wx.showToast({ title: '已保存', icon: 'success' });
    setTimeout(() => wx.navigateBack(), 500);
  }
});
