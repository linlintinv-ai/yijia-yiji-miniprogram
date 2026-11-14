// 左滑出现「删除」。点内容本身照常进入详情（由页面处理），点「删除」触发 delete 事件，页面负责二次确认。
// 同一时间只展开一行：展开新的一行时收起上一行。
const W = 72; // 删除按钮宽度（px）
let opened = null;

Component({
  options: { multipleSlots: false },
  properties: {
    key: { type: String, value: '' },
    label: { type: String, value: '删除' },
    bg: { type: String, value: '#FBF6F6' },      // 内容底色，要能盖住后面的删除按钮
    radius: { type: String, value: '0' },        // 圆角（整行是卡片时用）
    gap: { type: String, value: '0' }            // 行与行的间距
  },
  data: { x: 0, anim: true },
  methods: {
    close() { if (this.data.x !== 0) this.setData({ x: 0, anim: true }); if (opened === this) opened = null; },
    onStart(e) {
      const t = e.touches[0];
      this.sx = t.clientX; this.sy = t.clientY; this.base = this.data.x; this.dir = 0;
      if (opened && opened !== this) opened.close();
    },
    onMove(e) {
      const t = e.touches[0];
      const dx = t.clientX - this.sx, dy = t.clientY - this.sy;
      if (!this.dir) { if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return; this.dir = Math.abs(dx) > Math.abs(dy) ? 'h' : 'v'; }
      if (this.dir !== 'h') return;
      const x = Math.max(-W, Math.min(0, this.base + dx));
      this.setData({ x, anim: false });
    },
    onEnd() {
      if (this.dir !== 'h') return;
      const open = this.data.x < -W / 2;
      this.setData({ x: open ? -W : 0, anim: true });
      if (open) opened = this; else if (opened === this) opened = null;
    },
    // 展开时点内容：先收起，不当成点击
    onTapContent(e) {
      if (this.data.x !== 0) { this.close(); return; }
      this.triggerEvent('tapitem', { key: this.properties.key });
    },
    onDelete() {
      this.close();
      this.triggerEvent('delete', { key: this.properties.key });
    }
  }
});
