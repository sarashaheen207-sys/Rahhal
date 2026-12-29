// سكربت بناء بيانات رحّال: يحوّل بيانات ارتفاع مفتوحة وحدودًا مفتوحة إلى ملفات خفيفة للموقع ومجسمات GLB للواقع المعزز.
// التشغيل: node tools/build-data.mjs   (يحتاج اتصالًا بالإنترنت أول مرة لتنزيل البلاطات إلى tools/cache)
// المصادر:
//  - Terrain Tiles (AWS Open Data, صيغة Terrarium) — مشتقة من SRTM (NASA) و GMTED2010 (USGS) و ETOPO1 (NOAA) وغيرها.
//  - Natural Earth (ملكية عامة): الدول (مع رؤية ADM0_A3_PS)، البحيرات، الأنهار.
//  - PB2002 (Bird, 2003) عبر github.com/fraxen/tectonicplates — حدود الصفائح التكتونية.
import fs from 'fs';
import path from 'path';
import { PNG } from 'pngjs';
import { createCanvas } from '@napi-rs/canvas';
import pc from 'polygon-clipping';
import { oceanMask, paintTexture, simplify, POL_COLORS } from '../js/core/geo.js';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const CACHE = path.join(ROOT, 'tools/cache');
fs.mkdirSync(path.join(CACHE, 'tiles'), { recursive: true });

// ---------- 1) الارتفاعات ----------
const GRIDS = {
  pal: { z: 9, lon0: 34.15, lon1: 35.95, lat0: 29.40, lat1: 33.45, w: 241, h: 541, name: 'فلسطين' },
  arab: { z: 5, lon0: -18, lon1: 62, lat0: -3, lat1: 40, w: 641, h: 345, name: 'الوطن العربي' },
  world: { z: 3, lon0: -180, lon1: 180, lat0: -85, lat1: 85, w: 721, h: 341, name: 'العالم' },
  nablus: { z: 12, lon0: 35.19, lon1: 35.35, lat0: 32.15, lat1: 32.27, w: 171, h: 151, name: 'جبلا عيبال وجرزيم' }
};
const tileCache = new Map();
async function tile(z, x, y) {
  const key = `${z}_${x}_${y}`;
  if (tileCache.has(key)) return tileCache.get(key);
  const f = path.join(CACHE, 'tiles', key + '.png');
  if (!fs.existsSync(f)) {
    const r = await fetch(`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`);
    if (!r.ok) throw new Error('tile ' + key + ' ' + r.status);
    fs.writeFileSync(f, Buffer.from(await r.arrayBuffer()));
  }
  const png = PNG.sync.read(fs.readFileSync(f));
  const h = new Float32Array(256 * 256);
  for (let i = 0; i < h.length; i++) h[i] = png.data[i * 4] * 256 + png.data[i * 4 + 1] + png.data[i * 4 + 2] / 256 - 32768;
  tileCache.set(key, h);
  return h;
}
async function buildGrid(id) {
  const G = GRIDS[id], n = 2 ** G.z, S = 256 * n;
  const merc = lat => { const r = Math.max(-85.05, Math.min(85.05, lat)) * Math.PI / 180; return (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * S; };
  const need = new Set();
  for (let y = 0; y < G.h; y++) for (let x = 0; x < G.w; x += 8) {
    const lon = G.lon0 + x / (G.w - 1) * (G.lon1 - G.lon0), lat = G.lat1 - y / (G.h - 1) * (G.lat1 - G.lat0);
    const px = ((lon + 180) / 360) * S, py = merc(lat);
    need.add(`${Math.min(n - 1, Math.floor(px / 256))},${Math.min(n - 1, Math.floor(py / 256))}`);
  }
  // اجلب كل البلاطات المطلوبة (مع جيرانها لأخذ العينات الثنائية)
  const keys = new Set();
  for (const k of need) { const [x, y] = k.split(',').map(Number); for (const dx of [-1, 0, 1]) for (const dy of [-1, 0, 1]) { const X = (x + dx + n) % n, Y = y + dy; if (Y >= 0 && Y < n) keys.add(`${X},${Y}`); } }
  let k = 0; for (const key of keys) { const [x, y] = key.split(',').map(Number); await tile(G.z, x, y); k++; }
  const at = (px, py) => {
    px = ((px % S) + S) % S; py = Math.max(0, Math.min(S - 1, py));
    const tx = Math.floor(px / 256), ty = Math.floor(py / 256);
    const t = tileCache.get(`${G.z}_${tx}_${ty}`); if (!t) return 0;
    return t[(Math.floor(py) % 256) * 256 + (Math.floor(px) % 256)];
  };
  const out = new Int16Array(G.w * G.h);
  for (let y = 0; y < G.h; y++) for (let x = 0; x < G.w; x++) {
    const lon = G.lon0 + x / (G.w - 1) * (G.lon1 - G.lon0), lat = G.lat1 - y / (G.h - 1) * (G.lat1 - G.lat0);
    const px = ((lon + 180) / 360) * S - 0.5, py = merc(lat) - 0.5;
    const x0 = Math.floor(px), y0 = Math.floor(py), fx = px - x0, fy = py - y0;
    const v = (at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx) * (1 - fy) + (at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx) * fy;
    out[y * G.w + x] = Math.round(Math.max(-11000, Math.min(9000, v)));
  }
  fs.writeFileSync(path.join(ROOT, 'data', id + '.bin'), Buffer.from(out.buffer));
  let mn = 1e9, mx = -1e9; for (const v of out) { mn = Math.min(mn, v); mx = Math.max(mx, v); }
  console.log(id, G.w + 'x' + G.h, 'tiles', k, 'min', mn, 'max', mx);
  return { ...G, data: out, min: mn, max: mx };
}

// ---------- 2) المتجهات ----------
const rd = f => JSON.parse(fs.readFileSync(path.join(CACHE, f), 'utf8'));
const AR_NAME_FIX = { PSE: 'فلسطين', SAU: 'السعودية', ARE: 'الإمارات', SYR: 'سوريا', USA: 'الولايات المتحدة', GBR: 'المملكة المتحدة', RUS: 'روسيا', COD: 'الكونغو الديمقراطية', COG: 'الكونغو', CAF: 'إفريقيا الوسطى', SSD: 'جنوب السودان', MRT: 'موريتانيا', COM: 'جزر القمر', DJI: 'جيبوتي' };
const CONT_AR = { Asia: 'آسيا', Africa: 'إفريقيا', Europe: 'أوروبا', 'North America': 'أمريكا الشمالية', 'South America': 'أمريكا الجنوبية', Oceania: 'أوقيانوسيا', Antarctica: 'القارة القطبية الجنوبية', 'Seven seas (open ocean)': '' };
export const ARAB = ['MAR', 'DZA', 'TUN', 'LBY', 'EGY', 'SDN', 'MRT', 'SOM', 'DJI', 'COM', 'SAU', 'YEM', 'OMN', 'ARE', 'QAT', 'BHR', 'KWT', 'IRQ', 'SYR', 'JOR', 'LBN', 'PSE'];

// رؤية فلسطين في Natural Earth (ADM0_A3_PS)، ثم دمج مضلعي ISR و PSX في «فلسطين» التاريخية كما في خرائط المنهاج الفلسطيني
function countries(file, tol, bbox) {
  const f = rd(file), groups = new Map();
  for (const ft of f.features) {
    const p = ft.properties; let id = p.ADM0_A3_PS && p.ADM0_A3_PS !== '-99' ? p.ADM0_A3_PS : p.ADM0_A3;
    if (id === 'ISR' || id === 'PSX') id = 'PSE';
    const polys = ft.geometry.type === 'Polygon' ? [ft.geometry.coordinates] : ft.geometry.coordinates;
    if (!groups.has(id)) groups.set(id, { id, name: AR_NAME_FIX[id] || (id === p.ADM0_A3 ? p.NAME_AR : null), cont: CONT_AR[p.CONTINENT] ?? '', polys: [] });
    const gr = groups.get(id); if (!gr.name && id === p.ADM0_A3) gr.name = p.NAME_AR;
    gr.polys.push(...polys);
  }
  const out = [];
  for (const g of groups.values()) {
    let polys = g.polys;
    if (g.id === 'PSE' || g.id === 'MAR' || g.id === 'SOM' || g.id === 'CYP' || g.id === 'SRB') polys = pc.union(...polys.map(p => [p]));
    const rings = [];
    for (const poly of polys) for (const r of poly) {
      if (bbox) { const inb = r.some(([x, y]) => x >= bbox[0] - 3 && x <= bbox[1] + 3 && y >= bbox[2] - 3 && y <= bbox[3] + 3); if (!inb) continue; }
      const s = simplify(r, tol); if (s.length >= 4) rings.push(s.map(([x, y]) => [+x.toFixed(3), +y.toFixed(3)]));
    }
    if (rings.length) out.push({ id: g.id, name: g.name || g.id, cont: g.cont, rings });
  }
  return out;
}
function lakes(file, tol, bbox, minRank = 99) {
  const out = [];
  for (const ft of rd(file).features) {
    if ((ft.properties.scalerank ?? 0) > minRank) continue;
    const polys = ft.geometry.type === 'Polygon' ? [ft.geometry.coordinates] : ft.geometry.coordinates;
    for (const p of polys) { const r = p[0]; if (!r.some(([x, y]) => x >= bbox[0] && x <= bbox[1] && y >= bbox[2] && y <= bbox[3])) continue; out.push(simplify(r, tol).map(([x, y]) => [+x.toFixed(3), +y.toFixed(3)])); }
  }
  return out;
}
const RIVER_AR = { Nile: 'نهر النيل', 'Albert Nile': 'النيل', Tigris: 'نهر دجلة', Euphrates: 'نهر الفرات', Jordan: 'نهر الأردن', Litani: 'نهر الليطاني', 'Shatt al Arab': 'شط العرب', Moulouya: 'نهر ملوية', 'Oued Sebou': 'نهر سبو', 'Sénégal': 'نهر السنغال', Niger: 'نهر النيجر', Atbara: 'نهر عطبرة', Amazonas: 'نهر الأمازون', Mississippi: 'نهر المسيسبي', Yangtze: 'نهر اليانغتسي', Congo: 'نهر الكونغو', Danube: 'نهر الدانوب', Volga: 'نهر الفولغا', Ganges: 'نهر الغانج', Indus: 'نهر السند' };
function rivers(bbox, names, tol, maxRank = 99) {
  const by = new Map();
  for (const ft of rd('ne_10m_rivers_lake_centerlines.geojson').features) {
    const n = ft.properties.name; if (names && !names.includes(n)) continue; if (!names && ft.properties.scalerank > maxRank) continue;
    const lines = ft.geometry.type === 'LineString' ? [ft.geometry.coordinates] : ft.geometry.coordinates;
    for (const l of lines) {
      if (!l.some(([x, y]) => x >= bbox[0] && x <= bbox[1] && y >= bbox[2] && y <= bbox[3])) continue;
      const key = RIVER_AR[n] || n || '';
      if (!by.has(key)) by.set(key, { name: key, w: ft.properties.scalerank <= 3 ? 1.8 : 1.3, lines: [] });
      by.get(key).lines.push(simplify(l, tol).map(([x, y]) => [+x.toFixed(3), +y.toFixed(3)]));
    }
  }
  return [...by.values()];
}
function colorize(list) {
  // تلوين بسيط: ألوان متعاقبة حسب الترتيب الجغرافي، فلسطين بلون مميز
  list.sort((a, b) => a.rings[0][0][0] - b.rings[0][0][0]);
  list.forEach((c, i) => { c.color = c.id === 'PSE' ? [236, 176, 150] : POL_COLORS[(i * 3) % POL_COLORS.length]; });
  return list;
}

// ---------- 3) مجسمات GLB ----------
function writeGLB(file, { pos, nor, uv, idx, png, colorSides }) {
  const pad4 = b => { const p = (4 - (b.length % 4)) % 4; return p ? Buffer.concat([b, Buffer.alloc(p)]) : b; };
  const bufs = [Buffer.from(pos.buffer), Buffer.from(nor.buffer), Buffer.from(uv.buffer), Buffer.from(idx.buffer), png].map(pad4);
  let off = 0; const views = bufs.map((b, i) => { const v = { buffer: 0, byteOffset: off, byteLength: b.length }; if (i < 3) v.target = 34962; if (i === 3) v.target = 34963; off += b.length; return v; });
  let mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
  for (let i = 0; i < pos.length; i += 3) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], pos[i + k]); mx[k] = Math.max(mx[k], pos[i + k]); }
  const json = {
    asset: { version: '2.0', generator: 'rahhal build-data' },
    scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0, name: 'relief' }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1, TEXCOORD_0: 2 }, indices: 3, material: 0 }] }],
    materials: [{ pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicFactor: 0, roughnessFactor: 0.92 }, doubleSided: false }],
    textures: [{ source: 0, sampler: 0 }], samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 33071, wrapT: 33071 }],
    images: [{ bufferView: 4, mimeType: 'image/jpeg' }],
    accessors: [
      { bufferView: 0, componentType: 5126, count: pos.length / 3, type: 'VEC3', min: mn, max: mx },
      { bufferView: 1, componentType: 5126, count: nor.length / 3, type: 'VEC3' },
      { bufferView: 2, componentType: 5126, count: uv.length / 2, type: 'VEC2' },
      { bufferView: 3, componentType: 5125, count: idx.length, type: 'SCALAR' }
    ],
    bufferViews: views, buffers: [{ byteLength: off }]
  };
  const jb = Buffer.from(JSON.stringify(json)); const jp = Buffer.concat([jb, Buffer.alloc((4 - (jb.length % 4)) % 4, 0x20)]);
  const bin = Buffer.concat(bufs);
  const head = Buffer.alloc(12); head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(12 + 8 + jp.length + 8 + bin.length, 8);
  const ch = (len, type) => { const b = Buffer.alloc(8); b.writeUInt32LE(len, 0); b.writeUInt32LE(type, 4); return b; };
  fs.writeFileSync(file, Buffer.concat([head, ch(jp.length, 0x4e4f534a), jp, ch(bin.length, 0x004e4942), bin]));
}
// لوح تضاريسي في المستوى XY (الشمال +Y، الشرق +X)، البروز على +Z نحو الناظر، وخلفه لوح سميك — مناسب للتثبيت على الحائط
function reliefSlab(G, ocean, { widthM, exag, step = 1, thick = 0.012 }) {
  const cosm = G.id === 'world' ? 1 : Math.cos(((G.lat0 + G.lat1) / 2) * Math.PI / 180);
  const spanX = (G.lon1 - G.lon0) * cosm, spanY = G.lat1 - G.lat0, mPerDeg = widthM / spanX;
  const heightM = spanY * mPerDeg, zScale = (mPerDeg / 111000) * exag;
  const W = Math.floor((G.w - 1) / step) + 1, H = Math.floor((G.h - 1) / step) + 1;
  const P = [], N = [], U = [], I = [];
  const zAt = (x, y) => { const i = y * G.w + x; const v = G.data[i]; return thick + (ocean[i] ? Math.max(-300, v) * 0.15 : v) * zScale; };
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const x = Math.min(G.w - 1, i * step), y = Math.min(G.h - 1, j * step);
    P.push((i / (W - 1) - 0.5) * widthM, (0.5 - j / (H - 1)) * heightM, zAt(x, y));
    U.push(i / (W - 1), j / (H - 1));
  }
  for (let j = 0; j < H - 1; j++) for (let i = 0; i < W - 1; i++) { const a = j * W + i, b = a + 1, c = a + W, d = c + 1; I.push(a, c, b, b, c, d); }
  // نواظم
  const nor = new Float32Array(P.length);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const z = k => P[k * 3 + 2], k = j * W + i;
    const dzx = (z(j * W + Math.min(W - 1, i + 1)) - z(j * W + Math.max(0, i - 1))) / (2 * widthM / (W - 1));
    const dzy = (z(Math.max(0, j - 1) * W + i) - z(Math.min(H - 1, j + 1) * W + i)) / (2 * heightM / (H - 1));
    const l = Math.hypot(dzx, dzy, 1); nor[k * 3] = -dzx / l; nor[k * 3 + 1] = -dzy / l; nor[k * 3 + 2] = 1 / l;
  }
  const NN = [...nor];
  // جوانب اللوح والظهر (تستخدم نقطة نسيج داكنة في الزاوية)
  const side = (ax, ay, az, bx, by, bz, nx, ny) => {
    const base = P.length / 3;
    P.push(ax, ay, az, bx, by, bz, bx, by, 0, ax, ay, 0);
    for (let q = 0; q < 4; q++) { NN.push(nx, ny, 0); U.push(0.999, 0.999); }
    I.push(base, base + 3, base + 1, base + 1, base + 3, base + 2);
  };
  const vtx = k => [P[k * 3], P[k * 3 + 1], P[k * 3 + 2]];
  for (let i = 0; i < W - 1; i++) { const a = vtx(i), b = vtx(i + 1); side(b[0], b[1], b[2], a[0], a[1], a[2], 0, 1); }
  for (let i = 0; i < W - 1; i++) { const a = vtx((H - 1) * W + i), b = vtx((H - 1) * W + i + 1); side(a[0], a[1], a[2], b[0], b[1], b[2], 0, -1); }
  for (let j = 0; j < H - 1; j++) { const a = vtx(j * W), b = vtx((j + 1) * W); side(a[0], a[1], a[2], b[0], b[1], b[2], -1, 0); }
  for (let j = 0; j < H - 1; j++) { const a = vtx(j * W + W - 1), b = vtx((j + 1) * W + W - 1); side(b[0], b[1], b[2], a[0], a[1], a[2], 1, 0); }
  const bb = P.length / 3; const hw = widthM / 2, hh = heightM / 2;
  P.push(-hw, -hh, 0, hw, -hh, 0, hw, hh, 0, -hw, hh, 0); for (let q = 0; q < 4; q++) { NN.push(0, 0, -1); U.push(0.999, 0.999); }
  I.push(bb, bb + 2, bb + 1, bb, bb + 3, bb + 2);
  return { pos: new Float32Array(P), nor: new Float32Array(NN), uv: new Float32Array(U), idx: new Uint32Array(I), widthM, heightM };
}

// ---------- التنفيذ ----------
const meta = {};
const built = {};
for (const id of Object.keys(GRIDS)) { built[id] = { id, ...(await buildGrid(id)) }; const { data, ...m } = built[id]; meta[id] = m; }
fs.writeFileSync(path.join(ROOT, 'data/grids.json'), JSON.stringify(meta, null, 1));

const geo = {
  pal: { countries: colorize(countries('ne_10m_admin_0_countries.geojson', 0.004, [34, 36.2, 29.2, 33.6])), lakes: lakes('ne_10m_lakes.geojson', 0.003, [34, 36.2, 29.2, 33.6]), rivers: rivers([34, 36.2, 29.2, 33.6], ['Jordan', 'Litani'], 0.003) },
  arab: { countries: colorize(countries('ne_50m_admin_0_countries.geojson', 0.03, [-20, 64, -5, 42])), lakes: lakes('ne_50m_lakes.geojson', 0.03, [-20, 64, -5, 42]), rivers: rivers([-20, 64, -5, 42], ['Nile', 'Albert Nile', 'Tigris', 'Euphrates', 'Jordan', 'Shatt al Arab', 'Moulouya', 'Oued Sebou', 'Sénégal', 'Niger', 'Atbara', 'Litani'], 0.03) },
  world: { countries: colorize(countries('ne_110m_admin_0_countries.geojson', 0.15)), lakes: lakes('ne_110m_lakes.geojson', 0.1, [-180, 180, -90, 90]), rivers: rivers([-180, 180, -90, 90], null, 0.12, 2) }
};
for (const c of geo.arab.countries) c.arab = ARAB.includes(c.id);
for (const c of geo.world.countries) c.arab = ARAB.includes(c.id);
for (const [k, v] of Object.entries(geo)) { fs.writeFileSync(path.join(ROOT, `data/geo-${k}.json`), JSON.stringify(v)); console.log('geo', k, (JSON.stringify(v).length / 1024).toFixed(0) + 'KB'); }
const plates = rd('PB2002_boundaries.json').features.map(f => ({ n: f.properties.Name, c: f.geometry.coordinates.map(([x, y]) => [+x.toFixed(2), +y.toFixed(2)]) }));
fs.writeFileSync(path.join(ROOT, 'data/plates.json'), JSON.stringify(plates));

// مجسمات الحائط
const AR = { pal: { widthM: 0.26, exag: 12, tex: [700, 1800], step: 2 }, arab: { widthM: 1.0, exag: 40, tex: [2048, 1100], step: 2 }, world: { widthM: 1.2, exag: 60, tex: [2048, 968], step: 2 } };
fs.mkdirSync(path.join(ROOT, 'models'), { recursive: true });
const arMeta = {};
for (const [id, o] of Object.entries(AR)) {
  const G = built[id], oc = oceanMask(G);
  const cv = createCanvas(o.tex[0], o.tex[1]), ctx = cv.getContext('2d');
  paintTexture(ctx, o.tex[0], o.tex[1], G, oc, geo[id], { mode: 'physical', highlight: 'PSE', shade: 1.2 });
  ctx.fillStyle = '#3a3330'; ctx.fillRect(o.tex[0] - 3, o.tex[1] - 3, 3, 3); // لون الجوانب
  const png = cv.toBuffer('image/jpeg', 86);
  const mesh = reliefSlab(G, oc, o);
  writeGLB(path.join(ROOT, `models/${id}.glb`), { ...mesh, png });
  arMeta[id] = { widthM: mesh.widthM, heightM: +mesh.heightM.toFixed(3), exag: o.exag };
  console.log('glb', id, (fs.statSync(path.join(ROOT, `models/${id}.glb`)).size / 1024).toFixed(0) + 'KB', mesh.widthM + 'x' + mesh.heightM.toFixed(2) + 'm');
}
fs.writeFileSync(path.join(ROOT, 'models/models.json'), JSON.stringify(arMeta, null, 1));
