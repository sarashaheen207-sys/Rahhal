import * as THREE from 'three';
import { oceanMask, paintTexture, sampleH, lonLatToGrid, HYPSO_KEY, hypso, bathy, rgbCss } from './geo.js';
import { PLACES, LINES } from '../data/places.js';

// ---------- تحميل البيانات (مع ذاكرة مؤقتة) ----------
const cache = {};
export async function loadJSON(url) { return cache[url] ??= fetch(url).then(r => { if (!r.ok) throw new Error(url + ' ' + r.status); return r.json(); }); }
export async function loadGrid(id) {
  return cache['g:' + id] ??= (async () => {
    const meta = (await loadJSON('data/grids.json'))[id];
    const buf = await (await fetch(`data/${id}.bin`)).arrayBuffer();
    const g = { id, ...meta, data: new Int16Array(buf) };
    g.ocean = oceanMask(g);
    return g;
  })();
}
export const loadGeo = id => loadJSON(`data/geo-${id}.json`);

const DEF = {
  pal: { exag: 6, step: 1, tex: 2048, dist: 1.05, polar: 0.62 },
  arab: { exag: 22, step: 2, tex: 2048, dist: 0.95, polar: 0.55 },
  world: { exag: 35, step: 2, tex: 2048, dist: 0.85, polar: 0.35 },
  nablus: { exag: 1.5, step: 1, tex: 1024, dist: 1.2, polar: 0.8 }
};

// ---------- عارض الخرائط التضاريسية ----------
export class MapView {
  constructor(stage, id, opt = {}) {
    this.stage = stage; this.id = id; this.opt = { ...DEF[id], ...opt };
    this.mode = opt.mode || 'physical'; this.exag = this.opt.exag; this.layers = { names: true, borders: true, rivers: true, legend: true, dirs: true, lines: id === 'world' };
    this.group = new THREE.Group(); stage.scene.add(this.group);
    this.labelItems = [];
  }
  async build(progress) {
    const g = this.g = await loadGrid(this.id); progress?.(0.4);
    this.geo = this.id === 'nablus' ? {} : await loadGeo(this.id); progress?.(0.6);
    const cosm = this.id === 'world' ? 1 : Math.cos(((g.lat0 + g.lat1) / 2) * Math.PI / 180);
    this.W = 100; this.D = this.W * (g.lat1 - g.lat0) / ((g.lon1 - g.lon0) * cosm);
    this.vs = this.W / ((g.lon1 - g.lon0) * cosm * 111000); // متر → وحدة مشهد (مقياس حقيقي)
    const st = this.opt.step, sx = Math.floor((g.w - 1) / st), sy = Math.floor((g.h - 1) / st);
    const geom = new THREE.PlaneGeometry(this.W, this.D, sx, sy); geom.rotateX(-Math.PI / 2);
    this.geom = geom; this.sx = sx; this.sy = sy;
    this.applyHeights();
    // نسيج
    const asp = this.W / this.D, T = this.opt.tex;
    const cw = asp >= 1 ? T : Math.round(T * asp), ch = asp >= 1 ? Math.round(T / asp) : T;
    this.canvas = document.createElement('canvas'); this.canvas.width = cw; this.canvas.height = ch;
    this.tex = new THREE.CanvasTexture(this.canvas); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 8;
    this.paint(); progress?.(0.85);
    const mat = new THREE.MeshStandardMaterial({ map: this.tex, roughness: 0.95, metalness: 0 });
    this.mesh = new THREE.Mesh(geom, mat); this.group.add(this.mesh);
    // قاعدة اللوح
    const base = new THREE.Mesh(new THREE.BoxGeometry(this.W, 1, this.D), new THREE.MeshStandardMaterial({ color: '#2a2622', roughness: 1 }));
    base.position.y = this.minY - 0.55; this.group.add(base); this.base = base;
    // إضاءة
    const sun = new THREE.DirectionalLight('#fff4e0', 2.4); sun.position.set(-60, 80, -40); this.group.add(sun);
    this.group.add(new THREE.HemisphereLight('#dfefff', '#3a3226', 1.1));
    this.sun = sun;
    this.buildLabels(); this.buildLines();
    this.home(0.01);
    return this;
  }
  applyHeights() {
    const { g, geom, sx, sy } = this, pos = geom.attributes.position, st = this.opt.step;
    for (let j = 0; j <= sy; j++) for (let i = 0; i <= sx; i++) {
      const x = Math.min(g.w - 1, i * st), y = Math.min(g.h - 1, j * st), k = y * g.w + x;
      const h = g.data[k], sea = g.ocean[k];
      pos.setY(j * (sx + 1) + i, (sea ? Math.max(-4000, h) * 0.12 : h) * this.vs * this.exag);
    }
    pos.needsUpdate = true; geom.computeVertexNormals(); geom.computeBoundingSphere(); geom.computeBoundingBox();
    this.minY = geom.boundingBox.min.y;
    if (this.base) this.base.position.y = this.minY - 0.55;
  }
  paint() {
    const ctx = this.canvas.getContext('2d', { willReadFrequently: false });
    paintTexture(ctx, this.canvas.width, this.canvas.height, this.g, this.g.ocean, this.geo, { mode: this.mode, highlight: 'PSE', borders: this.layers.borders, rivers: this.layers.rivers });
    this.tex.needsUpdate = true;
  }
  setMode(m) { if (m === this.mode) return; this.mode = m; this.paint(); this.refreshLabels(); }
  setExag(v) { this.exag = v; this.applyHeights(); this.labelItems.forEach(l => l.y = null); }
  setLayer(k, on) {
    this.layers[k] = on;
    if (k === 'borders' || k === 'rivers') this.paint();
    if (k === 'names') this.stage.labels.setGroup('names', on);
    if (k === 'dirs') this.stage.labels.setGroup('dirs', on);
    if (k === 'lines') { this.lines && (this.lines.visible = on); this.stage.labels.setGroup('lines', on); }
  }
  // تحويلات الإحداثيات
  heightM(lon, lat) { const [x, y] = lonLatToGrid(this.g, lon, lat); const h = sampleH(this.g, x, y); const k = Math.round(y) * this.g.w + Math.round(x); return { h, sea: !!this.g.ocean[k] }; }
  toWorld(lon, lat, lift = 0) {
    const g = this.g, { h, sea } = this.heightM(lon, lat);
    return new THREE.Vector3(((lon - g.lon0) / (g.lon1 - g.lon0) - 0.5) * this.W, (sea ? Math.max(-4000, h) * 0.12 : h) * this.vs * this.exag + lift, (0.5 - (lat - g.lat0) / (g.lat1 - g.lat0)) * this.D);
  }
  toLonLat(v) { const g = this.g; return [g.lon0 + (v.x / this.W + 0.5) * (g.lon1 - g.lon0), g.lat0 + (0.5 - v.z / this.D) * (g.lat1 - g.lat0)]; }
  buildLabels() {
    const L = this.stage.labels, list = (PLACES[this.id] || []).concat(this.id === 'world' ? worldCountryLabels(this) : []);
    for (const [t, lon, lat, k, pr, layer] of list) {
      const it = L.add(t, null, k, pr, { group: 'names' });
      it.lon = lon; it.lat = lat; it.layer = layer; it.y = null;
      it.pos = () => { if (it.y == null) { it.p = this.toWorld(lon, lat, this.W * 0.006); it.y = 1; } return it.p; };
      this.labelItems.push(it);
    }
    const e = this.W / 2, n = this.D / 2;
    [['شمال', 0, -n - 2], ['جنوب', 0, n + 2], ['شرق', e + 3, 0], ['غرب', -e - 3, 0]].forEach(([t, x, z]) => L.add(t, new THREE.Vector3(x, 0.5, z), 'dir', 0, { group: 'dirs' }));
    this.refreshLabels();
  }
  refreshLabels() {
    for (const it of this.labelItems) {
      it.show = it.layer === 'b' || (this.mode === 'physical' ? it.layer === 'p' : it.layer === 's');
      it.y = null; it.wpx = 0;
    }
  }
  buildLines() {
    if (this.id !== 'world') return;
    const grp = new THREE.Group();
    for (const ln of LINES.concat([{ name: 'خط غرينتش', lon: 0, color: '#ff6b5a' }])) {
      const pts = [];
      if (ln.lon === undefined) for (let lon = -180; lon <= 180; lon += 2) pts.push(new THREE.Vector3(((lon + 180) / 360 - 0.5) * this.W, 0.15, (0.5 - (ln.lat - this.g.lat0) / (this.g.lat1 - this.g.lat0)) * this.D));
      else for (let lat = -84; lat <= 84; lat += 2) pts.push(new THREE.Vector3(((ln.lon + 180) / 360 - 0.5) * this.W, 0.15, (0.5 - (lat - this.g.lat0) / (this.g.lat1 - this.g.lat0)) * this.D));
      pts.forEach(p => { const [lo, la] = this.toLonLat(p); p.y = Math.max(0.15, this.toWorld(lo, la, 0.12).y); });
      grp.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineDashedMaterial({ color: ln.color, dashSize: 0.6, gapSize: 0.4 })).computeLineDistances());
      const lp = ln.lon === undefined ? new THREE.Vector3(-this.W / 2 + 6, 0.6, pts[0].z) : new THREE.Vector3(pts[0].x, 0.6, this.D / 2 - 4);
      this.stage.labels.add(ln.name, lp, 'tag', 1, { group: 'lines' });
    }
    this.lines = grp; this.group.add(grp); grp.visible = this.layers.lines; this.stage.labels.setGroup('lines', this.layers.lines);
  }
  home(dur = 1.4) {
    const d = Math.max(this.W, this.D) * this.opt.dist, pol = this.opt.polar;
    this.stage.controls.maxPolarAngle = Math.PI * 0.49;
    this.stage.fly(new THREE.Vector3(0, d * Math.cos(pol), d * Math.sin(pol)), new THREE.Vector3(0, 0, 0), dur);
    this.exitGround();
  }
  flyTo(lon, lat, dist = 25, pol = 0.85, az = 0, dur = 1.8) {
    const t = this.toWorld(lon, lat);
    const off = new THREE.Vector3(Math.sin(az) * Math.sin(pol), Math.cos(pol), Math.cos(az) * Math.sin(pol)).multiplyScalar(dist);
    this.stage.fly(t.clone().add(off), t, dur);
  }
  pick(ev) {
    const r = this.stage.renderer.domElement.getBoundingClientRect();
    const m = new THREE.Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
    const rc = new THREE.Raycaster(); rc.setFromCamera(m, this.stage.camera);
    return rc.intersectObject(this.mesh)[0];
  }
  // النزول إلى داخل البيئة: منظر قريب من سطح الأرض مع سماء وضباب
  enterGround(point) {
    const s = this.stage, eye = Math.max(0.25, this.W * 0.006);
    this.ground = true;
    s.scene.background = new THREE.Color('#a9d4ec'); s.scene.fog = new THREE.Fog('#cfe6f2', this.W * 0.04, this.W * 0.55);
    s.controls.maxPolarAngle = Math.PI * 0.62;
    const dir = new THREE.Vector3(0, 0, -1); // نحو الشمال
    const cam = point.clone().add(new THREE.Vector3(0, eye, 0)).addScaledVector(dir, -eye * 6);
    cam.y = Math.max(cam.y, this.toWorld(...this.toLonLat(cam)).y + eye);
    s.fly(cam, point.clone().add(new THREE.Vector3(0, eye * 0.6, 0)), 2.2);
  }
  exitGround() {
    if (!this.ground) return; this.ground = false;
    const s = this.stage; s.scene.background = new THREE.Color('#071d24'); s.scene.fog = null; s.controls.maxPolarAngle = Math.PI * 0.49;
  }
  legendHTML() {
    const src = '<div class="src">الارتفاعات: Terrain Tiles (SRTM/GMTED/ETOPO1) · الحدود: Natural Earth</div>';
    if (this.mode === 'physical') {
      const rows = HYPSO_KEY.slice().reverse().map(([v, t]) => `<div class="k"><i style="background:${rgbCss(hypso(v + 60))}"></i>${t}</div>`).join('');
      return `<h5>مفتاح الخريطة الطبيعية</h5>${rows}<div class="k"><i style="background:${rgbCss(bathy(-100))}"></i>مياه ضحلة</div><div class="k"><i style="background:${rgbCss(bathy(-3500))}"></i>مياه عميقة</div><div class="k"><i style="background:#2f7fc0;height:3px"></i>نهر</div><div class="k"><i style="border:0;border-top:2px dashed #503;height:0"></i>حدود</div><div class="note" style="opacity:.8">ارتفاع البروز مضخّم ×${this.exag.toFixed(0)}</div>${src}`;
    }
    return `<h5>مفتاح الخريطة السياسية</h5><div class="k"><i style="background:#ecb096"></i>فلسطين</div><div class="k"><i style="background:linear-gradient(90deg,#f0d6a0,#c8deaa,#d6c8e6)"></i>دول أخرى</div><div class="k"><i style="background:#c0262d;width:10px;height:10px"></i>عاصمة</div><div class="k"><i style="background:#1d1a16;width:8px;height:8px;border-radius:50%"></i>مدينة</div><div class="k"><i style="background:#aad2e8"></i>بحار ومسطحات مائية</div>${src}`;
  }
  dispose() { this.group.parent?.remove(this.group); }
}

// تسميات الدول في خريطة العالم السياسية: مركز أكبر حلقة لكل دولة كبيرة
export function worldCountryLabels(view) {
  const out = [];
  for (const c of view.geo.countries) {
    let best = null, area = 0;
    for (const r of c.rings) { let a = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += (r[j][0] + r[i][0]) * (r[j][1] - r[i][1]); a = Math.abs(a / 2); if (a > area) { area = a; best = r; } }
    if (!best || area < 18) continue;
    let cx = 0, cy = 0; best.forEach(p => { cx += p[0]; cy += p[1]; }); cx /= best.length; cy /= best.length;
    out.push([c.name, cx, cy, 'country', area > 300 ? 2 : area > 60 ? 3 : 4, 's']);
  }
  return out;
}
