const store = require('../../utils/store');

Page({
  data: { parts: [], recordCount: 0, photoCount: 0, allSent: false },
  onLoad() {
    wx.showLoading({ title: '整理中' });
    this.plan = store.planBackup();
    wx.hideLoading();
    this.setData({
      recordCount: this.plan.recordCount,
      photoCount: this.plan.photoCount,
      parts: this.plan.parts.map(p => ({ index: p.index, sizeMB: p.sizeMB, photoCount: p.photos.length, sent: false }))
    });
  },
  onUnload() { store.clearExports(); },
  // 生成这一包并发到微信聊天。打包是同步的，保证「发送」仍在点击动作里触发。
  send(e) {
    const i = Number(e.currentTarget.dataset.i);
    let built;
    wx.showLoading({ title: '打包中', mask: true });
    try { built = store.buildBackupPart(this.plan, i); } catch (err) {
      wx.hideLoading();
      store.clearExports();
      return wx.showModal({ title: '打包失败', content: '可能是手机里留给小程序的空间不够了。可以先删掉几张不需要的照片再试。', showCancel: false });
    }
    wx.hideLoading();
    wx.shareFileMessage({
      filePath: built.path,
      fileName: built.fileName,
      success: () => {
        this.setData({ [`parts[${i}].sent`]: true });
        const allSent = this.data.parts.every(p => p.sent);
        if (allSent) { store.markBackedUp(); this.setData({ allSent }); }
        wx.showToast({ title: '已发出' });
      },
      fail: () => wx.showToast({ title: '未发送', icon: 'none' }),
      complete: () => store.clearExports()
    });
  }
});
