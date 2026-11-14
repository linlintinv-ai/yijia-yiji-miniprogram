const store = require('../../utils/store');
const { VERSION } = require('../../utils/const');
const T = require('../../utils/todos');

const shortDate = d => { const [y, m, dd] = d.split('-'); return (y === String(new Date().getFullYear()) ? '' : y + '/') + Number(m) + '/' + Number(dd); };

Page({
  data: { unsaved: 0, members: [], currentId: '', lastBackup: '', total: 0, space: null, version: VERSION,
    todoTypes: [{ key: '', label: '全部' }].concat(T.TYPES), todoType: '', todos: [], doneTodos: [], showDone: false, openCount: 0 },
  onShow() { this.refresh(); },
  refresh() {
    const lb = store.lastBackup();
    this.setData({
      members: store.getMembers().map(m => ({ ...m, count: store.getRecords(m.id).length })),
      currentId: store.getCurrentId(),
      lastBackup: lb ? lb.slice(0, 10) : '',
      total: store.getMembers().reduce((n, m) => n + store.getRecords(m.id).length, 0),
      space: store.spaceUsage(),
      unsaved: store.changesSinceBackup()
    });
    this.refreshTodos();
  },
  // 待办：全家一起看，多位家人时标出是谁的
  refreshTodos() {
    const ms = store.getMembers();
    const name = id => (ms.find(m => m.id === id) || {}).name || '';
    const multi = ms.length > 1;
    const all = T.list('all');
    const pick = all.filter(t => !this.data.todoType || t.type === this.data.todoType);
    const view = t => ({
      id: t.id, title: t.title, typeLabel: T.typeLabel(t.type), done: t.done, auto: !!t.auto,
      due: t.due ? shortDate(t.due) + (t.time ? ' ' + t.time : '') : '', overdue: T.isOverdue(t),
      who: multi ? name(t.memberId) : '', note: t.note || ''
    });
    this.setData({
      todos: pick.filter(t => !t.done).map(view),
      doneTodos: pick.filter(t => t.done).slice(0, 30).map(view),
      openCount: all.filter(t => !t.done).length
    });
  },
  setTodoType(e) { this.setData({ todoType: e.currentTarget.dataset.k }); this.refreshTodos(); },
  toggleShowDone() { this.setData({ showDone: !this.data.showDone }); },
  checkTodo(e) {
    const { id, done } = e.currentTarget.dataset;
    T.setDone(id, !done);
    if (!done) wx.showToast({ title: '已完成', icon: 'success' });
    this.refreshTodos();
  },
  tapTodo(e) { wx.navigateTo({ url: '/pages/todo-edit/todo-edit?id=' + e.detail.key }); },
  delTodo(e) {
    const t = T.getTodo(e.detail.key);
    if (!t) return;
    wx.showModal({
      title: `删除待办「${t.title}」？`, content: (t.auto ? '这条是根据就诊记录的复查日期生成的，就诊记录本身不受影响。' : '') + '删除后不能恢复。',
      confirmText: '删除', confirmColor: '#B3412F',
      success: r => { if (r.confirm) { T.remove(t.id); this.refreshTodos(); } }
    });
  },
  openTodo(e) { wx.navigateTo({ url: '/pages/todo-edit/todo-edit?id=' + e.currentTarget.dataset.id }); },
  newTodo() { wx.navigateTo({ url: '/pages/todo-edit/todo-edit' + (this.data.todoType ? '?type=' + this.data.todoType : '') }); },
  switchMember(e) { store.setCurrent(e.currentTarget.dataset.id); this.refresh(); },
  addMember() {
    wx.showModal({
      title: '添加家人', editable: true, placeholderText: '如 先生、妈妈、爸爸',
      success: res => {
        const name = (res.content || '').trim();
        if (res.confirm && name) { store.addMember(name); this.refresh(); }
      }
    });
  },
  editMember(e) {
    const { id, name } = e.currentTarget.dataset;
    wx.showActionSheet({
      itemList: ['改名', '删除这位家人'],
      success: res => {
        if (res.tapIndex === 0) {
          wx.showModal({
            title: '改名', editable: true, content: name,
            success: r => { const n = (r.content || '').trim(); if (r.confirm && n) { store.renameMember(id, n); this.refresh(); } }
          });
        } else {
          if (this.data.members.length <= 1) return wx.showToast({ title: '至少保留一位', icon: 'none' });
          wx.showModal({
            title: '删除「' + name + '」？', content: 'TA 的全部就诊记录和照片会一起删除，不能恢复。建议先备份。', confirmColor: '#B3412F',
            success: r => { if (r.confirm) { store.removeMember(id); this.refresh(); } }
          });
        }
      }
    });
  },
  exportBackup() {
    if (!this.data.total && !require('../../utils/metrics').exportData().metrics.length) return wx.showToast({ title: '还没有记录', icon: 'none' });
    wx.navigateTo({ url: '/pages/backup/backup' });
  },
  // 可以一次选多个备份包；旧版导出的 .json 也能导入
  importBackup() {
    wx.chooseMessageFile({
      count: 20, type: 'file', extension: ['zip', 'json'],
      success: res => {
        const files = res.tempFiles;
        wx.showModal({
          title: '导入 ' + files.length + ' 个备份文件？', content: '备份里的记录会合并进来；同一条记录保留较新修改的那份。',
          success: r => {
            if (!r.confirm) return;
            wx.showLoading({ title: '导入中', mask: true });
            let recs = 0, photos = 0;
            const errors = [];
            files.forEach(f => {
              try { const out = store.importFile(f.path); recs = Math.max(recs, out.records); photos += out.photos; }
              catch (e) { errors.push((f.name || '文件') + '：' + (e.message || '无法读取')); }
            });
            wx.hideLoading();
            this.refresh();
            const missing = store.missingPhotoCount();
            let msg = `记录 ${recs} 条，照片 ${photos} 张。`;
            if (missing) msg += `\n还有 ${missing} 张照片在其他备份包里，把剩下的包也导入就齐了。`;
            if (errors.length) msg += '\n\n没导入成功：\n' + errors.join('\n');
            wx.showModal({ title: errors.length && !recs ? '导入失败' : '导入完成', content: msg, showCancel: false });
          }
        });
      }
    });
  }
});
