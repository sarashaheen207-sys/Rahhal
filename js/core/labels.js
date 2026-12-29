import * as THREE from 'three';

// تسميات HTML فوق المشهد ثلاثي الأبعاد (تُشكَّل العربية بشكل صحيح، وتُخفى المتداخلة حسب الأولوية)
export class Labels {
  constructor(layer, camera) { this.layer = layer; this.camera = camera; this.items = []; this.hidden = new Set(); this.v = new THREE.Vector3(); this.w = 1; this.h = 1; }
  size(w, h) { this.w = w; this.h = h; }
  add(text, pos, cls = 'tag', pr = 3, opt = {}) {
    const el = document.createElement('div'); el.className = 'lb ' + cls; el.textContent = text;
    this.layer.appendChild(el);
    const it = { el, pos, pr, group: opt.group || 'names', facing: opt.facing, show: true, wpx: 0 };
    this.items.push(it); return it;
  }
  remove(it) { it.el.remove(); this.items = this.items.filter(x => x !== it); }
  clear() { this.items.forEach(i => i.el.remove()); this.items = []; }
  setGroup(g, on) { on ? this.hidden.delete(g) : this.hidden.add(g); }
  update() {
    const cam = this.camera, placed = [], list = this.items;
    if (!list.length) return;
    const camPos = cam.position;
    const sorted = list.slice().sort((a, b) => a.pr - b.pr);
    for (const it of sorted) {
      let vis = it.show && !this.hidden.has(it.group);
      if (vis) {
        const p = typeof it.pos === 'function' ? it.pos() : it.pos;
        if (!p) vis = false;
        else {
          if (it.facing) { // للكرة: أخفِ ما خلفها
            const n = it.facing(); if (n.dot(this.v.copy(camPos).sub(p).normalize()) < 0.12) vis = false;
          }
          this.v.copy(p).project(cam);
          if (vis && (this.v.z > 1 || Math.abs(this.v.x) > 1.05 || Math.abs(this.v.y) > 1.05)) vis = false;
          if (vis) {
            const x = (this.v.x * 0.5 + 0.5) * this.w, y = (-this.v.y * 0.5 + 0.5) * this.h;
            if (!it.wpx) it.wpx = it.el.offsetWidth || it.el.textContent.length * 7 + 14;
            const r = [x - it.wpx / 2 - 2, y - 10, x + it.wpx / 2 + 2, y + 10];
            if (it.pr > 0 && placed.some(q => r[0] < q[2] && r[2] > q[0] && r[1] < q[3] && r[3] > q[1])) vis = false;
            else { placed.push(r); it.el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-50%)`; }
          }
        }
      }
      if (vis !== it._v) { it.el.classList.toggle('hidden', !vis); it._v = vis; }
    }
  }
}
