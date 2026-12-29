import * as THREE from 'three';
import { loadGrid, loadGeo } from './mapview.js';
import { paintTexture } from './geo.js';

export const CONT_COLORS = { 'آسيا': [245, 205, 92], 'إفريقيا': [236, 150, 84], 'أوروبا': [176, 150, 220], 'أمريكا الشمالية': [134, 196, 120], 'أمريكا الجنوبية': [226, 118, 128], 'أوقيانوسيا': [90, 190, 190], 'القارة القطبية الجنوبية': [226, 236, 246] };

// خط الطول 0 على +X، والشرق نحو −Z، والشمال +Y
export function llVec(lat, lon, r = 1) { const a = lat * Math.PI / 180, b = lon * Math.PI / 180; return new THREE.Vector3(r * Math.cos(a) * Math.cos(b), r * Math.sin(a), -r * Math.cos(a) * Math.sin(b)); }

export class Globe {
  constructor(stage, opt = {}) { this.stage = stage; this.R = opt.radius || 10; this.exag = opt.exag ?? 25; this.group = new THREE.Group(); this.spin = new THREE.Group(); this.group.add(this.spin); stage.scene.add(this.group); }
  async build(mode = 'physical', texW = 2048) {
    const g = this.g = await loadGrid('world'); this.geo = await loadGeo('world');
    const st = 2, W = Math.floor((g.w - 1) / st) + 1, rows = [90];
    for (let y = 0; y < g.h; y += st) rows.push(g.lat1 - y / (g.h - 1) * (g.lat1 - g.lat0));
    rows.push(-90);
    const pos = [], uv = [], idx = [], R = this.R;
    rows.forEach((lat, j) => {
      const gy = Math.max(0, Math.min(g.h - 1, Math.round((g.lat1 - lat) / (g.lat1 - g.lat0) * (g.h - 1))));
      for (let i = 0; i < W; i++) {
        const gx = Math.min(g.w - 1, i * st), lon = g.lon0 + gx / (g.w - 1) * 360, k = gy * g.w + gx;
        const h = g.ocean[k] ? Math.max(-6000, g.data[k]) * 0.1 : g.data[k];
        const v = llVec(lat, lon, R * (1 + (h * this.exag) / 6371000));
        pos.push(v.x, v.y, v.z); uv.push(i / (W - 1), Math.max(0, Math.min(1, (lat - g.lat0) / (g.lat1 - g.lat0))));
      }
    });
    for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < W - 1; i++) { const a = j * W + i, b = a + 1, c = a + W, d = c + 1; idx.push(a, c, b, b, c, d); }
    const geom = new THREE.BufferGeometry(); geom.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geom.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geom.setIndex(idx); geom.computeVertexNormals();
    this.canvas = document.createElement('canvas'); this.canvas.width = texW; this.canvas.height = Math.round(texW * (g.lat1 - g.lat0) / 360);
    this.tex = new THREE.CanvasTexture(this.canvas); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 8;
    this.paint(mode);
    this.mat = new THREE.MeshStandardMaterial({ map: this.tex, roughness: 0.9, metalness: 0 });
    this.mesh = new THREE.Mesh(geom, this.mat); this.spin.add(this.mesh);
    // هالة الغلاف الجوي
    const atm = new THREE.Mesh(new THREE.SphereGeometry(R * 1.035, 64, 32), new THREE.ShaderMaterial({
      transparent: true, side: THREE.BackSide, depthWrite: false,
      vertexShader: 'varying vec3 n; void main(){ n=normalize(normalMatrix*normal); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: 'varying vec3 n; void main(){ float i=pow(0.72-dot(n,vec3(0,0,1.)),3.); gl_FragColor=vec4(0.45,0.75,1.,1.)*i; }'
    }));
    this.group.add(atm); this.atm = atm;
    return this;
  }
  paint(mode, opt = {}) {
    this.mode = mode;
    const ctx = this.canvas.getContext('2d'), W = this.canvas.width, H = this.canvas.height;
    let geo = this.geo;
    if (mode === 'continents') {
      geo = { ...this.geo, rivers: [], countries: this.geo.countries.map(c => { const col = CONT_COLORS[c.cont] || [200, 200, 200]; const dim = opt.focus && opt.focus !== c.cont; return { ...c, color: dim ? col.map(v => v * 0.45 + 120) : col }; }) };
    }
    paintTexture(ctx, W, H, this.g, this.g.ocean, geo, { mode: mode === 'physical' ? 'physical' : 'political', highlight: 'PSE', borders: mode !== 'continents' || !!opt.borders, rivers: mode === 'physical', lineScale: W / 1400 });
    if (opt.zones) { // أحزمة البيئات حسب دوائر العرض (حارة/معتدلة/باردة) كما في خريطة البيئات الطبيعية
      const y = lat => (this.g.lat1 - lat) / (this.g.lat1 - this.g.lat0) * H;
      ctx.globalCompositeOperation = 'multiply';
      for (const [a, b, c] of [[85, 66.56, '#a8d8ff'], [66.56, 23.44, '#b7f0a0'], [23.44, -23.44, '#ffc89a'], [-23.44, -66.56, '#b7f0a0'], [-66.56, -85, '#a8d8ff']]) { ctx.fillStyle = c; ctx.fillRect(0, y(a), W, y(b) - y(a)); }
      ctx.globalCompositeOperation = 'source-over';
    }
    if (this.tex) this.tex.needsUpdate = true;
  }
  addLatLine(lat, color, lift = 0.06) {
    const pts = []; for (let lon = -180; lon <= 180; lon += 3) pts.push(llVec(lat, lon, this.R * (1 + lift / 10)));
    const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.95 }));
    this.spin.add(l); return l;
  }
  addLonLine(lon, color) {
    const pts = []; for (let lat = -90; lat <= 90; lat += 3) pts.push(llVec(lat, lon, this.R * 1.006));
    const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color })); this.spin.add(l); return l;
  }
  // موقع عالمي لنقطة على السطح (بعد الدوران)
  world(lat, lon, lift = 0.02) { return llVec(lat, lon, this.R * (1 + lift)).applyMatrix4(this.spin.matrixWorld); }
  normal(lat, lon) { return llVec(lat, lon, 1).transformDirection(this.spin.matrixWorld); }
  label(text, lat, lon, cls = 'tag', pr = 2, group = 'names') {
    return this.stage.labels.add(text, () => this.world(lat, lon, 0.03), cls, pr, { group, facing: () => this.normal(lat, lon) });
  }
  pick(ev) {
    const r = this.stage.renderer.domElement.getBoundingClientRect();
    const m = new THREE.Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
    const rc = new THREE.Raycaster(); rc.setFromCamera(m, this.stage.camera);
    const hit = rc.intersectObject(this.mesh)[0]; if (!hit) return null;
    const p = this.spin.worldToLocal(hit.point.clone()).normalize();
    return { lat: Math.asin(p.y) * 180 / Math.PI, lon: Math.atan2(-p.z, p.x) * 180 / Math.PI, point: hit.point };
  }
  countryAt(lon, lat) {
    for (const c of this.geo.countries) for (const r of c.rings) {
      let inside = false;
      for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, yi] = r[i], [xj, yj] = r[j]; if ((yi > lat) !== (yj > lat) && lon < (xj - xi) * (lat - yi) / (yj - yi) + xi) inside = !inside; }
      if (inside) return c;
    }
    return null;
  }
}
