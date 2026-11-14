const store = require('../../utils/store');
const SC = require('../../utils/sharecard');

const SCALE = 3;   // 导出清晰度
const MAX_PHOTOS = 4;

// 分享给家人：勾选内容 → 本地画一张就诊卡片 → 发到微信聊天 / 存相册；或复制为文字。
// 不上传任何服务器；本页不提供小程序卡片转发。
Page({
  data: { opts: SC.OPTIONS.map(o => ({ ...o })), cssW: 343, cssH: 0, text: '', ready: false, photoCount: 0 },
  onLoad(q) {
    this.id = q.id;
    wx.hideShareMenu && wx.hideShareMenu();
    const win = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
    this.setData({ cssW: Math.min(win.windowWidth - 32, 420) });
  },
  onShow() {
    const r = store.getRecord(this.id);
    if (!r) { wx.navigateBack(); return; }
    this.r = r;
    const m = store.getMembers().find(x => x.id === r.memberId);
    this.memberName = m ? m.name : '';
    const opts = this.data.opts.map(o => ({ ...o, disabled: o.key === 'photos' && !r.photos.length }));
    this.setData({ opts, photoCount: r.photos.length });
    this.refresh();
  },
  optMap() { const o = {}; this.data.opts.forEach(x => { o[x.key] = x.on; }); return o; },
  toggle(e) {
    const i = Number(e.currentTarget.dataset.i);
    const o = this.data.opts[i];
    if (o.disabled) return;
    // 勾选照片前提醒隐私
    if (o.key === 'photos' && !o.on) {
      return wx.showModal({
        title: '要把照片放进去吗？', content: '照片上可能有姓名、病历号、身份证号等信息，发出去前请确认对方可以看。最多放 4 张。',
        confirmText: '放进去',
        success: r => { if (r.confirm) { this.setData({ [`opts[${i}].on`]: true }); this.refresh(); } }
      });
    }
    this.setData({ [`opts[${i}].on`]: !o.on });
    this.refresh();
  },
  refresh() {
    const opt = this.optMap();
    this.tempPath = '';
    this.setData({ text: SC.toText(this.r, this.memberName, opt), ready: false });
    this.renderCard(opt);
  },
  loadPhotos(canvas) {
    const r = this.r;
    const list = r.photos.slice(0, MAX_PHOTOS);
    return Promise.all(list.map(src => new Promise(resolve => {
      const img = canvas.createImage();
      img.onload = () => resolve({ img, w: img.width, h: img.height, deg: (r.photoRot || {})[store.base(src)] || 0 });
      img.onerror = () => resolve(null);
      img.src = src;
    }))).then(xs => xs.filter(Boolean));
  },
  renderCard(opt) {
    const token = (this.token || 0) + 1;
    this.token = token;
    wx.createSelectorQuery().select('#card').fields({ node: true }).exec(async res => {
      const node = res && res[0] && res[0].node;
      if (!node || token !== this.token) return;
      const ctx = node.getContext('2d');
      const photos = opt.photos ? await this.loadPhotos(node) : [];
      if (token !== this.token) return;
      ctx.setTransform && ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.font = '15px sans-serif';
      const L = SC.layout(ctx, this.r, this.memberName, opt, photos);
      node.width = SC.W * SCALE; node.height = L.h * SCALE;
      const c2 = node.getContext('2d');
      c2.setTransform ? c2.setTransform(SCALE, 0, 0, SCALE, 0, 0) : c2.scale(SCALE, SCALE);
      SC.draw(c2, L);
      this.canvas = node;
      this.setData({ cssH: Math.round(L.h * this.data.cssW / SC.W) }, () => {
        // 先导出成图片备用，点「发给家人」时直接弹出微信分享
        wx.canvasToTempFilePath({
          canvas: node, fileType: 'jpg', quality: 0.92,
          success: r => { if (token === this.token) { this.tempPath = r.tempFilePath; this.setData({ ready: true }); } },
          fail: () => this.setData({ ready: false })
        });
      });
    });
  },
  shareImage() {
    if (!this.tempPath) return wx.showToast({ title: '卡片还在生成', icon: 'none' });
    if (!wx.showShareImageMenu) return wx.showModal({ title: '微信版本较低', content: '请先「存到相册」，再从相册发给家人。', showCancel: false });
    wx.showShareImageMenu({ path: this.tempPath });
  },
  saveImage() {
    if (!this.tempPath) return wx.showToast({ title: '卡片还在生成', icon: 'none' });
    wx.saveImageToPhotosAlbum({
      filePath: this.tempPath,
      success: () => wx.showToast({ title: '已存到相册' }),
      fail: err => {
        if (/cancel/.test((err && err.errMsg) || '')) return;
        wx.showModal({
          title: '没存上', content: '需要允许「添加到相册」。去设置里打开？', confirmText: '去设置',
          success: r => { if (r.confirm) wx.openSetting(); }
        });
      }
    });
  },
  copyText() {
    wx.setClipboardData({ data: this.data.text, success: () => wx.showToast({ title: '已复制，去微信粘贴' }) });
  }
});
