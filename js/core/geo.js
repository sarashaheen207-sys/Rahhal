// رحّال — وحدة جغرافية مشتركة بين المتصفح وسكربت البناء (بلا DOM)
// الشبكة: مصفوفة ارتفاعات Int16 بالأمتار، الصف 0 هو الشمال، نقاط رؤوس (vertex) من lon0 إلى lon1.

export function gridLonLat(g, x, y) {
  return [g.lon0 + (x / (g.w - 1)) * (g.lon1 - g.lon0), g.lat1 - (y / (g.h - 1)) * (g.lat1 - g.lat0)];
}
export function lonLatToGrid(g, lon, lat) {
  return [((lon - g.lon0) / (g.lon1 - g.lon0)) * (g.w - 1), ((g.lat1 - lat) / (g.lat1 - g.lat0)) * (g.h - 1)];
}
export function sampleH(g, fx, fy) {
  fx = Math.max(0, Math.min(g.w - 1.001, fx)); fy = Math.max(0, Math.min(g.h - 1.001, fy));
  const x = Math.floor(fx), y = Math.floor(fy), tx = fx - x, ty = fy - y, w = g.w, d = g.data;
  const a = d[y * w + x], b = d[y * w + x + 1], c = d[(y + 1) * w + x], e = d[(y + 1) * w + x + 1];
  return (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + e * tx) * ty;
}
export function heightAt(g, lon, lat) { const [x, y] = lonLatToGrid(g, lon, lat); return sampleH(g, x, y); }

// قناع البحر المفتوح: خلايا ≤ 0 متصلة بحافة الشبكة (حتى لا يُلوَّن البحر الميت والأغوار كبحر مفتوح)
export function oceanMask(g, seaLevel = 0) {
  const { w, h, data } = g, m = new Uint8Array(w * h), st = [];
  const push = i => { if (!m[i] && data[i] <= seaLevel) { m[i] = 1; st.push(i); } };
  for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
  // بذور إضافية: الأعماق الكبيرة (أعمق من قاع البحر الميت) — لبحار مغلقة على دقة الشبكة كالمتوسط والأسود وقزوين
  for (let i = 0; i < w * h; i++) if (data[i] < -800) push(i);
  while (st.length) {
    const i = st.pop(), x = i % w, y = (i / w) | 0;
    if (x > 0) push(i - 1); if (x < w - 1) push(i + 1); if (y > 0) push(i - w); if (y < h - 1) push(i + w);
  }
  return m;
}

// تدرّج الألوان الطبيعي (ألوان الأطلس المدرسي: أخضر للمنخفض، أصفر فبني للمرتفع، أزرق للماء)
export const HYPSO = [
  [-430, [46, 110, 62]], [-200, [60, 128, 70]], [0, [88, 150, 82]], [200, [138, 178, 98]], [500, [205, 205, 128]],
  [1000, [222, 182, 106]], [1500, [196, 140, 80]], [2500, [160, 104, 62]], [3500, [128, 84, 60]], [4500, [168, 150, 140]], [6000, [245, 245, 248]]
];
export const BATHY = [[0, [178, 222, 240]], [-200, [138, 196, 228]], [-1000, [96, 160, 208]], [-3000, [60, 118, 178]], [-6000, [34, 76, 136]]];
export const HYPSO_KEY = [[-430, 'تحت مستوى سطح البحر'], [0, '0–200 م'], [200, '200–500 م'], [500, '500–1000 م'], [1000, '1000–1500 م'], [1500, '1500–2500 م'], [2500, '2500–3500 م'], [3500, 'أكثر من 3500 م']];

function ramp(stops, v) {
  const asc = stops[0][0] < stops[stops.length - 1][0];
  for (let i = 0; i < stops.length - 1; i++) {
    const [a, ca] = stops[i], [b, cb] = stops[i + 1];
    if (asc ? v <= b : v >= b) { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return [ca[0] + (cb[0] - ca[0]) * t, ca[1] + (cb[1] - ca[1]) * t, ca[2] + (cb[2] - ca[2]) * t]; }
  }
  return stops[stops.length - 1][1];
}
export function hypso(v) { return ramp(HYPSO, v); }
export function bathy(v) { return ramp(BATHY, v); }
export function rgbCss(c) { return `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`; }

// تلوين نسيج الخريطة: طبيعي أو سياسي. ctx = سياق Canvas 2D (متصفح أو @napi-rs/canvas)
// geo = {countries:[{id,name,rings,color?}], lakes:[[...]], rivers:[{name,lines}]}
export function paintTexture(ctx, W, H, g, ocean, geo, opt = {}) {
  const mode = opt.mode || 'physical', exShade = opt.shade ?? 1;
  const img = ctx.createImageData(W, H), px = img.data;
  const cellKm = ((g.lat1 - g.lat0) * 111) / (g.h - 1);
  const zf = opt.shadeZ ?? (1 / (cellKm * 1000)) * 6; // تضخيم الظل
  for (let j = 0; j < H; j++) {
    const fy = (j / (H - 1)) * (g.h - 1);
    for (let i = 0; i < W; i++) {
      const fx = (i / (W - 1)) * (g.w - 1);
      const hv = sampleH(g, fx, fy);
      const gi = Math.round(fy) * g.w + Math.round(fx);
      const sea = ocean[gi];
      // تظليل تلّي من الشمال الغربي
      const dx = (sampleH(g, fx + 0.6, fy) - sampleH(g, fx - 0.6, fy)) * zf, dy = (sampleH(g, fx, fy + 0.6) - sampleH(g, fx, fy - 0.6)) * zf;
      let sh = (-dx * 0.7 - dy * 0.7 + 1) / Math.sqrt(dx * dx + dy * dy + 1);
      sh = 0.55 + 0.45 * Math.max(0, Math.min(1.4, sh));
      let c;
      if (mode === 'physical') {
        c = sea ? bathy(hv) : hypso(hv);
        if (sea) sh = 1; else sh = 1 + (sh - 1) * exShade;
      } else {
        c = sea ? [170, 210, 232] : [255, 255, 255];
        sh = sea ? 1 : 1 + (sh - 1) * 0.35;
      }
      const k = (j * W + i) * 4;
      px[k] = Math.min(255, c[0] * sh); px[k + 1] = Math.min(255, c[1] * sh); px[k + 2] = Math.min(255, c[2] * sh); px[k + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const P = (lon, lat) => [((lon - g.lon0) / (g.lon1 - g.lon0)) * W, ((g.lat1 - lat) / (g.lat1 - g.lat0)) * H];
  const path = rings => { ctx.beginPath(); for (const r of rings) { r.forEach((p, n) => { const [x, y] = P(p[0], p[1]); n ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }); ctx.closePath(); } };
  const lw = opt.lineScale ?? Math.max(1, W / 900);
  // ألوان الدول في الخريطة السياسية (ضرب فوق التظليل)
  if (mode !== 'physical' && geo.countries) {
    ctx.globalCompositeOperation = 'multiply';
    for (const c of geo.countries) { ctx.fillStyle = rgbCss(c.color || POL_COLORS[0]); path(c.rings); ctx.fill('evenodd'); }
    ctx.globalCompositeOperation = 'source-over';
  }
  // بحيرات
  if (geo.lakes) { ctx.fillStyle = mode === 'physical' ? '#7fb8de' : '#aad2e8'; for (const r of geo.lakes) { path([r]); ctx.fill(); } }
  // أنهار
  if (geo.rivers && opt.rivers !== false) {
    ctx.strokeStyle = '#2f7fc0'; ctx.lineJoin = ctx.lineCap = 'round';
    for (const rv of geo.rivers) { ctx.lineWidth = lw * (rv.w || 1.4); for (const l of rv.lines) { ctx.beginPath(); l.forEach((p, n) => { const [x, y] = P(p[0], p[1]); n ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }); ctx.stroke(); } }
  }
  // حدود
  if (geo.countries && opt.borders !== false) {
    ctx.strokeStyle = mode === 'physical' ? 'rgba(60,40,40,.55)' : 'rgba(70,50,60,.85)';
    ctx.lineWidth = lw * (mode === 'physical' ? 0.9 : 1.2);
    ctx.setLineDash(mode === 'physical' ? [lw * 4, lw * 3] : []);
    for (const c of geo.countries) { path(c.rings); ctx.stroke(); }
    ctx.setLineDash([]);
    const hi = geo.countries.find(c => c.id === opt.highlight);
    if (hi) { ctx.strokeStyle = mode === 'physical' ? 'rgba(120,20,40,.9)' : '#7a1430'; ctx.lineWidth = lw * 2.4; path(hi.rings); ctx.stroke(); }
  }
}

// رسم الدول سياسيًا إلى قناع ألوان (يُستخدم داخل paintTexture عبر pol)
export const POL_COLORS = [[240, 214, 160], [200, 222, 170], [236, 190, 182], [214, 200, 230], [248, 232, 170], [190, 214, 226], [226, 206, 186]];

// مقطع تضاريسي بين نقطتين
export function profile(g, a, b, n = 200) {
  const out = [];
  const R = 6371, toR = Math.PI / 180;
  const dist = (p, q) => { const dl = (q[1] - p[1]) * toR, dn = (q[0] - p[0]) * toR * Math.cos(((p[1] + q[1]) / 2) * toR); return R * Math.hypot(dl, dn); };
  const total = dist(a, b);
  for (let i = 0; i <= n; i++) { const t = i / n, lon = a[0] + (b[0] - a[0]) * t, lat = a[1] + (b[1] - a[1]) * t; out.push({ t, lon, lat, km: total * t, h: heightAt(g, lon, lat) }); }
  return { pts: out, km: total };
}

// تدفق المياه D8: اتجاه كل خلية نحو أشد جار انحدارًا + تراكم التدفق
export function flowD8(g, ocean) {
  const { w, h, data } = g, N = w * h, dir = new Int32Array(N).fill(-1), acc = new Float32Array(N).fill(1);
  const nb = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x; if (ocean[i]) continue;
    let best = 0, bi = -1;
    for (const [dx, dy] of nb) { const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= w || Y >= h) continue; const j = Y * w + X; const s = (data[i] - data[j]) / Math.hypot(dx, dy); if (s > best) { best = s; bi = j; } }
    dir[i] = bi;
  }
  const order = Array.from({ length: N }, (_, i) => i).sort((p, q) => data[q] - data[p]);
  for (const i of order) if (dir[i] >= 0) acc[dir[i]] += acc[i];
  return { dir, acc };
}

// تبسيط خط (دوغلاس–بيوكر)
export function simplify(pts, tol) {
  if (pts.length < 4) return pts;
  const f = pts[0], l = pts[pts.length - 1];
  if (f[0] === l[0] && f[1] === l[1]) { // حلقة مغلقة: بسّط نصفيها
    const m = pts.length >> 1;
    return simplify(pts.slice(0, m + 1), tol).concat(simplify(pts.slice(m), tol).slice(1));
  }
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const st = [[0, pts.length - 1]];
  while (st.length) {
    const [a, b] = st.pop(); let md = 0, mi = -1;
    const [x1, y1] = pts[a], [x2, y2] = pts[b], L = Math.hypot(x2 - x1, y2 - y1) || 1e-9;
    for (let i = a + 1; i < b; i++) { const d = Math.abs((x2 - x1) * (y1 - pts[i][1]) - (x1 - pts[i][0]) * (y2 - y1)) / L; if (d > md) { md = d; mi = i; } }
    if (md > tol) { keep[mi] = 1; st.push([a, mi], [mi, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}
