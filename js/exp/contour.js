import * as THREE from 'three';
import { loadGrid } from '../core/mapview.js';
import { lonLatToGrid, sampleH, gridLonLat } from '../core/geo.js';

// خطوط كنتور حقيقية (من بيانات الارتفاع) لجبلي عيبال وجرزيم حول نابلس، تتحول إلى مجسم يمكن تقطيعه ومقارنة ارتفاعاته.
export default {
  async mount(ctx) {
    const { stage, panel: P, hint } = ctx, S = stage.scene;
    S.background = new THREE.Color('#efe6d2'); stage.renderer.localClippingEnabled = true;
    const g = await loadGrid('nablus');
    const W = 60, cosm = Math.cos(32.21 * Math.PI / 180), D = W * (g.lat1 - g.lat0) / ((g.lon1 - g.lon0) * cosm);
    const vs = W / ((g.lon1 - g.lon0) * cosm * 111000);
    let exag = 1.5, morph = 0, interval = 50, stepped = false, cut = null;
    const st = { mn: Infinity, mx: -Infinity }; for (const v of g.data) { st.mn = Math.min(st.mn, v); st.mx = Math.max(st.mx, v); }
    S.add(new THREE.HemisphereLight('#ffffff', '#6a5a4a', 1.2)); const sun = new THREE.DirectionalLight('#fff4e0', 2); sun.position.set(-20, 40, -10); S.add(sun);
    const clipPlane = new THREE.Plane(new THREE.Vector3(0, 0, -1), 0);
    const clip = [];
    const geo = new THREE.PlaneGeometry(W, D, g.w - 1, g.h - 1); geo.rotateX(-Math.PI / 2);
    const col = new Float32Array(g.w * g.h * 3); geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide, clippingPlanes: clip });
    const mesh = new THREE.Mesh(geo, mat); S.add(mesh);
    const lines = new THREE.Group(); S.add(lines);
    const yOf = h => morph * (h - st.mn) * vs * exag;
    const tints = [[0.55, 0.72, 0.45], [0.72, 0.78, 0.5], [0.86, 0.8, 0.56], [0.85, 0.68, 0.45], [0.75, 0.55, 0.38], [0.62, 0.45, 0.32]];
    function band(h) { return Math.floor((h - st.mn) / interval); }
    function applyMesh() {
      const p = geo.attributes.position, nb = Math.max(1, band(st.mx));
      for (let i = 0; i < g.w * g.h; i++) {
        const h = g.data[i], hh = stepped ? st.mn + band(h) * interval : h;
        p.setY(i, yOf(hh));
        const t = tints[Math.min(tints.length - 1, Math.floor(band(h) / (nb + 1) * tints.length))]; col.set(t, i * 3);
      }
      p.needsUpdate = true; geo.attributes.color.needsUpdate = true; geo.computeVertexNormals();
    }
    // مربعات زاحفة (marching squares)
    let lineObjs = [], valLabels = [];
    function buildContours() {
      lines.clear(); valLabels.forEach(l => stage.labels.remove(l)); valLabels = [];
      const thin = [], thick = [], X = i => (i / (g.w - 1) - 0.5) * W, Z = j => (j / (g.h - 1) - 0.5) * D;
      const first = Math.ceil(st.mn / interval) * interval;
      for (let L = first; L <= st.mx; L += interval) {
        const out = (L / interval) % 5 === 0 || interval >= 100 ? thick : thin; let labeled = 0;
        for (let j = 0; j < g.h - 1; j++) for (let i = 0; i < g.w - 1; i++) {
          const a = g.data[j * g.w + i], b = g.data[j * g.w + i + 1], c = g.data[(j + 1) * g.w + i + 1], d = g.data[(j + 1) * g.w + i];
          const k = (a >= L) | ((b >= L) << 1) | ((c >= L) << 2) | ((d >= L) << 3); if (k === 0 || k === 15) continue;
          const e = [[i + (L - a) / (b - a), j], [i + 1, j + (L - b) / (c - b)], [i + (L - d) / (c - d), j + 1], [i, j + (L - a) / (d - a)]];
          const segs = { 1: [[3, 0]], 2: [[0, 1]], 3: [[3, 1]], 4: [[1, 2]], 5: [[3, 0], [1, 2]], 6: [[0, 2]], 7: [[3, 2]], 8: [[2, 3]], 9: [[0, 2]], 10: [[0, 1], [2, 3]], 11: [[1, 2]], 12: [[1, 3]], 13: [[0, 1]], 14: [[0, 3]] }[k];
          for (const [u, v] of segs) { out.push(X(e[u][0]), 0, Z(e[u][1]), X(e[v][0]), 0, Z(e[v][1])); }
          if (out === thick && !labeled && (i * 7 + j * 3 + L) % 97 === 0 && i > 10 && i < g.w - 10) { labeled = 1; const x = X(e[segs[0][0]][0]), z = Z(e[segs[0][0]][1]), lv = L; valLabels.push(stage.labels.add(String(L), () => new THREE.Vector3(x, yOf(lv) + 0.3, z), 'tag', 3)); }
        }
      }
      lineObjs = [];
      for (const [arr, color, lw] of [[thin, '#8a5a2a', 1], [thick, '#5a2a0a', 2]]) {
        const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
        // ارتفاع كل رأس = مستوى خطه (نخزنه لنحدّثه مع التحول)
        const lev = new Float32Array(arr.length / 3);
        for (let q = 0; q < lev.length; q++) { const x = arr[q * 3], z = arr[q * 3 + 2]; lev[q] = sampleH(g, (x / W + 0.5) * (g.w - 1), (z / D + 0.5) * (g.h - 1)); }
        // قرّب إلى أقرب مستوى كنتور
        for (let q = 0; q < lev.length; q++) lev[q] = Math.round(lev[q] / interval) * interval;
        const ls = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color, clippingPlanes: clip })); ls.userData.lev = lev; lines.add(ls); lineObjs.push(ls);
      }
      updateLines();
    }
    function updateLines() { for (const ls of lineObjs) { const p = ls.geometry.attributes.position, lev = ls.userData.lev; for (let q = 0; q < lev.length; q++) p.setY(q, yOf(lev[q]) + 0.06); p.needsUpdate = true; } }
    // التسميات
    const place = (t, lon, lat, cls) => { const [x, y] = lonLatToGrid(g, lon, lat); return stage.labels.add(t, () => new THREE.Vector3((x / (g.w - 1) - 0.5) * W, yOf(sampleH(g, x, y)) + 1.2, (y / (g.h - 1) - 0.5) * D), cls, 1); };
    place('جبل عيبال (940 م)', 35.272, 32.233, 'mount'); place('جبل جرزيم (881 م)', 35.273, 32.200, 'mount'); place('نابلس', 35.258, 32.2205, 'city');
    stage.labels.add('شمال', new THREE.Vector3(0, 0.5, -D / 2 - 2), 'dir', 0); stage.labels.add('شرق', new THREE.Vector3(W / 2 + 3, 0.5, 0), 'dir', 0);
    stage.camera.position.set(0, 62, 18); stage.controls.target.set(0, 0, 0);
    // المقطع
    const capGroup = new THREE.Group(); S.add(capGroup);
    const svgBox = { el: null };
    function makeCut(frac) {
      capGroup.clear();
      if (frac == null) { clip.length = 0; mat.needsUpdate = true; lineObjs.forEach(l => l.material.needsUpdate = true); cut = null; if (svgBox.el) svgBox.el.innerHTML = ''; return; }
      cut = frac; const z0 = (frac - 0.5) * D; clipPlane.constant = z0; if (!clip.length) clip.push(clipPlane); mat.needsUpdate = true; lineObjs.forEach(l => l.material.needsUpdate = true);
      const j = frac * (g.h - 1), shape = new THREE.Shape(), prof = [];
      shape.moveTo(-W / 2, -0.4);
      for (let i = 0; i < g.w; i++) { const h = sampleH(g, i, j), hh = stepped ? st.mn + band(h) * interval : h; prof.push(h); shape.lineTo((i / (g.w - 1) - 0.5) * W, yOf(hh)); }
      shape.lineTo(W / 2, -0.4); shape.lineTo(-W / 2, -0.4);
      const cap = new THREE.Mesh(new THREE.ShapeGeometry(shape), new THREE.MeshStandardMaterial({ color: '#9a6a44', side: THREE.DoubleSide, roughness: 1 })); cap.position.z = z0; capGroup.add(cap);
      // مقطع SVG
      const Wd = Math.max(260, svgBox.el.clientWidth || 320), Hd = 150, mx = st.mx + 20, mn = st.mn - 20, ys = h => 10 + (mx - h) / (mx - mn) * (Hd - 30);
      const path = prof.map((h, i) => `${i ? 'L' : 'M'}${(i / (prof.length - 1) * Wd).toFixed(1)},${ys(h).toFixed(1)}`).join('') + `L${Wd},${Hd}L0,${Hd}Z`;
      const lv = []; for (let L = Math.ceil(st.mn / interval) * interval; L <= st.mx; L += interval) lv.push(`<line x1="0" x2="${Wd}" y1="${ys(L)}" y2="${ys(L)}" stroke="#8a5a2a" stroke-opacity=".25"/><text x="${Wd - 2}" y="${ys(L) - 2}" font-size="9" text-anchor="end" fill="#6a4a2a">${L}</text>`);
      const [, latC] = gridLonLat(g, 0, j);
      svgBox.el.innerHTML = `<svg viewBox="0 0 ${Wd} ${Hd}" style="direction:ltr">${lv.join('')}<path d="${path}" fill="#c49a62" stroke="#5a2a0a"/><text x="4" y="${Hd - 6}" font-size="10">غرب</text><text x="${Wd - 4}" y="${Hd - 6}" font-size="10" text-anchor="end">شرق</text><text x="${Wd / 2}" y="${Hd - 6}" font-size="10" text-anchor="middle">مقطع عند دائرة العرض ${latC.toFixed(3)}° · ${(((g.lon1 - g.lon0) * cosm * 111)).toFixed(1)} كم</text></svg>`;
    }
    // المقارنة بين نقطتين
    const marks = []; const markM = [new THREE.MeshStandardMaterial({ color: '#ff6b5a' }), new THREE.MeshStandardMaterial({ color: '#2f78a8' })];
    const cmp = { el: null };
    const el = stage.renderer.domElement; let down;
    const pd = e => down = [e.clientX, e.clientY];
    const pu = e => {
      if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) return;
      const r = el.getBoundingClientRect(), m = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      const rc = new THREE.Raycaster(); rc.setFromCamera(m, stage.camera); const hit = rc.intersectObject(mesh)[0]; if (!hit) return;
      const gx = (hit.point.x / W + 0.5) * (g.w - 1), gy = (hit.point.z / D + 0.5) * (g.h - 1), h = sampleH(g, gx, gy);
      if (marks.length === 2) { marks.forEach(mk => { S.remove(mk.m); stage.labels.remove(mk.l); }); marks.length = 0; }
      const k = marks.length, mm = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 3, 10), markM[k]);
      const mk = { gx, gy, h, m: mm }; mk.l = stage.labels.add((k ? 'ب: ' : 'أ: ') + Math.round(h) + ' م', () => new THREE.Vector3(hit.point.x, yOf(h) + 3.6, hit.point.z), 'tag', 0);
      mm.position.set(hit.point.x, 0, hit.point.z); S.add(mm); marks.push(mk);
      if (marks.length === 2) { const [a, b] = marks, dist = Math.hypot((a.gx - b.gx) * (g.lon1 - g.lon0) / (g.w - 1) * cosm * 111000, (a.gy - b.gy) * (g.lat1 - g.lat0) / (g.h - 1) * 111000); cmp.el.innerHTML = `<b>أ ${Math.round(a.h)} م · ب ${Math.round(b.h)} م</b><br>الفرق ${Math.abs(Math.round(a.h - b.h))} م على مسافة أفقية ${Math.round(dist)} م — متوسط الانحدار ${(Math.abs(a.h - b.h) / dist * 100).toFixed(0)}%`; hint('تقارب خطوط الكنتور يعني انحدارًا شديدًا، وتباعدها يعني انحدارًا لطيفًا.'); }
      else cmp.el.textContent = 'المس نقطة ثانية للمقارنة.';
    };
    el.addEventListener('pointerdown', pd); el.addEventListener('pointerup', pu);

    P.h('من الكنتور إلى المجسم');
    const mS = P.slider('ارتفاع المجسم', 0, 1, 0.01, 0, v => v === 0 ? 'خريطة كنتورية' : v === 1 ? 'مجسم كامل' : Math.round(v * 100) + '%', v => { morph = v; applyMesh(); updateLines(); if (cut != null) makeCut(cut); }, 'كل خط كنتور يصل بين نقاط لها الارتفاع نفسه؛ ارفعه إلى ارتفاعه فينهض الجبل.');
    const rr = P.row(); let anim = 0; rr.button('انهض بالجبل', () => { anim = 1; }, 'btn small coral'); rr.button('عُد إلى الخريطة', () => { anim = -1; });
    P.h('الفاصل الكنتوري');
    P.seg([[25, '25 م'], [50, '50 م'], [100, '100 م']], interval, v => { interval = v; buildContours(); applyMesh(); if (cut != null) makeCut(cut); }, 'الفاصل الكنتوري هو فرق الارتفاع بين كل خطين متتاليين.');
    P.check('مجسم مدرّج (كطبقات الكرتون)', false, v => { stepped = v; applyMesh(); if (cut != null) makeCut(cut); }, 'هكذا يُبنى مجسم من خريطة كنتورية: طبقة لكل خط.');
    P.slider('تضخيم الارتفاع', 1, 4, 0.1, exag, v => '×' + v.toFixed(1), (v, u) => { if (u) { exag = v; applyMesh(); updateLines(); if (cut != null) makeCut(cut); } });
    P.h('قطّع الجبل');
    let cutOn = false; const cS = P.slider('موقع المقطع (من الشمال إلى الجنوب)', 0.05, 0.95, 0.01, 0.45, v => Math.round(v * 100) + '%', (v, u) => { if (cutOn) makeCut(v); });
    P.check('أظهر المقطع', false, v => { cutOn = v; makeCut(v ? cS.get() : null); if (v && morph < 0.5) { mS.set(1); } }, 'المقطع التضاريسي يُظهر شكل الأرض كما لو قطعتها بسكين.');
    svgBox.el = P.div('svgbox');
    P.h('قارن الارتفاعات');
    cmp.el = P.p('المس نقطتين على المجسم.', 'note');
    P.p(`الارتفاعات من بيانات حقيقية بدقة شبكة نحو 90 م (أعلى قيمة هنا ${st.mx} م)، لذا تظهر القمم أقل قليلًا من ارتفاعها الرسمي. صالح للتعلم، لا للقياس المساحي.`, 'note');
    buildContours(); applyMesh();
    ctx.hint('هذه خريطة كنتورية حقيقية لجبلي عيبال وجرزيم. حرّك «ارتفاع المجسم» لتنهض.');
    return {
      update(dt) { if (anim) { morph = Math.max(0, Math.min(1, morph + anim * dt * 0.5)); mS.set(morph); if (morph === 0 || morph === 1) anim = 0; } },
      dispose() { el.removeEventListener('pointerdown', pd); el.removeEventListener('pointerup', pu); stage.renderer.localClippingEnabled = false; }
    };
  }
};
