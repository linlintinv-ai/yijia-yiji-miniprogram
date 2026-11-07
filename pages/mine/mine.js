const store = require('../../utils/store');

Page({
  data: { members: [], currentId: '', lastBackup: '', total: 0 },
  onShow() { this.refresh(); },
  refresh() {
    const lb = store.lastBackup();
    this.setData({
      members: store.getMembers().map(m => ({ ...m, count: store.getRecords(m.id).length })),
      currentId: store.getCurrentId(),
      lastBackup: lb ? lb.slice(0, 10) : '',
      total: store.getMembers().reduce((n, m) => n + store.getRecords(m.id).length, 0)
    });
  },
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
  goDrugs() { wx.navigateTo({ url: '/pages/drugs/drugs' }); },
  exportBackup() {
    if (!this.data.total) return wx.showToast({ title: '还没有记录', icon: 'none' });
    wx.showLoading({ title: '打包中' });
    let path;
    try { path = store.exportAll(); } catch (e) { wx.hideLoading(); return wx.showToast({ title: '打包失败', icon: 'none' }); }
    wx.hideLoading();
    wx.shareFileMessage({
      filePath: path,
      fileName: path.split('/').pop(),
      success: () => { store.markBackedUp(); this.refresh(); wx.showToast({ title: '已发出' }); },
      fail: () => wx.showToast({ title: '未发送', icon: 'none' })
    });
  },
  importBackup() {
    wx.chooseMessageFile({
      count: 1, type: 'file', extension: ['json'],
      success: res => {
        const path = res.tempFiles[0].path;
        wx.showModal({
          title: '导入备份？', content: '备份里的记录会合并进来，同一条记录以备份为准。',
          success: r => {
            if (!r.confirm) return;
            wx.showLoading({ title: '导入中' });
            try {
              const n = store.importFrom(path);
              wx.hideLoading();
              wx.showToast({ title: '导入 ' + n + ' 条' });
              this.refresh();
            } catch (e) {
              wx.hideLoading();
              wx.showModal({ title: '导入失败', content: e.message || '文件无法读取', showCancel: false });
            }
          }
        });
      }
    });
  }
});
