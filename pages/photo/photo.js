// 看图：左右滑切换，双指放大，「旋转」每次转 90°。
// 只记住角度，不改动照片文件本身。
const BAR = 64; // 底部按钮栏高度（px）

Page({
  data: { items: [], current: 0, W: 375, H: 600, zoomed: false, scale: 1 },
  onLoad() {
    const win = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
    const safe = win.safeArea ? win.screenHeight - win.safeArea.bottom : 0;
    this.setData({ W: win.windowWidth, H: win.windowHeight - BAR - safe });
    const ch = this.getOpenerEventChannel && this.getOpenerEventChannel();
    if (ch && ch.on) ch.on('init', ({ photos, rot, current }) => {
      const items = (photos || []).map(src => {
        const name = src.split('/').pop();
        return this.layout({ src, name, deg: (rot || {})[name] || 0 });
      });
      this.setData({ items, current: current || 0 });
    });
  },
  // 转 90°/270° 时，把图片框的宽高对调再居中，这样转完正好铺满屏幕
  layout(it) {
    const { W, H } = this.data;
    const side = it.deg % 180 !== 0;
    const w = side ? H : W, h = side ? W : H;
    return { ...it, style: `width:${w}px;height:${h}px;left:${(W - w) / 2}px;top:${(H - h) / 2}px;transform:rotate(${it.deg}deg);` };
  },
  onSwipe(e) { this.setData({ current: e.detail.current, zoomed: false }); },
  onScale(e) { this.setData({ zoomed: e.detail.scale > 1.05 }); },
  rotate() {
    const i = this.data.current;
    const it = this.data.items[i];
    if (!it) return;
    const next = this.layout({ ...it, deg: (it.deg + 90) % 360 });
    // scale 值变一下才能触发 movable-view 复位
    this.setData({ [`items[${i}]`]: next, zoomed: false, scale: this.data.scale === 1 ? 1.001 : 1 });
    const ch = this.getOpenerEventChannel && this.getOpenerEventChannel();
    if (ch && ch.emit) ch.emit('rotate', { name: next.name, deg: next.deg });
  },
  // 用微信自带的看图打开原文件，可以长按保存或转发
  original() {
    const it = this.data.items[this.data.current];
    if (it) wx.previewImage({ urls: [it.src], current: it.src });
  }
});
