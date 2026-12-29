import * as THREE from 'three';
import { MapView } from '../core/mapview.js';
import { mapControls } from './mapexplore.js';
import { profile, flowD8, gridLonLat } from '../core/geo.js';

// مقاطع من الغرب إلى الشرق [الاسم، الطرف الغربي، الطرف الشرقي]
const SECTIONS = [
  ['يافا – القدس – البحر الميت', [34.55, 31.95], [35.53, 31.70]],
  ['غزة – الخليل – البحر الميت', [34.33, 31.50], [35.47, 31.44]],
  ['حيفا – مرج ابن عامر – بيسان', [34.93, 32.83], [35.57, 32.49]]
];
// مناخ تقريبي: حرارة تنخفض نحو 6.5°س لكل 1000 م، وأمطار تزداد صعودًا على السفوح الغربية وتقل بسرعة شرق خط تقسيم المياه
function climate(pt, i, pts, wsIdx, westToEast) {
  const lat = pt.lat, h = pt.h;
  const T = 20.5 - 0.0065 * h;
  const P0 = 500 + Math.max(-0.6, Math.min(0.5, lat - 31.8)) * 250;
  let rain;
  if (i <= wsIdx) rain = P0 + 0.12 * Math.max(0, h);
  else { const ws = pts[wsIdx], d = pt.km - ws.km; rain = Math.max(70, (P0 + 0.12 * Math.max(0, ws.h)) * Math.exp(-d / 16)); }
  return { T, rain };
}
function zoneOf(pt, i, wsIdx, sea) {
  if (sea) return ['البحر المتوسط', '#4a90c0', 'مسطح مائي'];
  if (pt.h < -380 && pt.flat) return ['البحر الميت', '#3f8fbf', 'أخفض بقعة على سطح اليابسة في العالم'];
  if (i > wsIdx && pt.h < 0) return ['الأغوار', '#6aa05a', 'منخفض انهدامي تحت مستوى سطح البحر، شديد الحرارة صيفًا'];
  if (i > wsIdx) return ['السفوح الشرقية', '#c9a46a', 'انحدار شديد نحو الشرق، أمطار قليلة (ظل المطر)'];
  if (pt.h < 120) return ['السهل الساحلي', '#9ac46a', 'أرض منبسطة قليلة الارتفاع، مناخ متوسطي معتدل'];
  return ['المرتفعات الجبلية', '#b98c56', 'جبال وتلال متموجة، أبرد وأكثر مطرًا شتاءً'];
}

export default {
  async mount(ctx) {
    const { stage, panel: P, hint } = ctx;
    const view = new MapView(stage, 'pal', { exag: 7 });
    await view.build(f => ctx.progress('يبني تضاريس فلسطين…', f));
    ctx.compass(true); ctx.legend(view.legendHTML());
    const g = view.g;
    // شبكة الأودية من بيانات الارتفاع (D8)
    const { dir, acc } = flowD8(g, g.ocean);
    const streams = new THREE.Group(); view.group.add(streams);
    const segs = [];
    for (let i = 0; i < dir.length; i++) if (dir[i] >= 0 && acc[i] > 45) { const a = gridLonLat(g, i % g.w, (i / g.w) | 0), b = gridLonLat(g, dir[i] % g.w, (dir[i] / g.w) | 0); const pa = view.toWorld(a[0], a[1], 0.05), pb = view.toWorld(b[0], b[1], 0.05); segs.push(pa.x, pa.y, pa.z, pb.x, pb.y, pb.z); }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(segs, 3));
    const streamLines = new THREE.LineSegments(sg, new THREE.LineBasicMaterial({ color: '#2a7fd0', transparent: true, opacity: 0.85 })); streams.add(streamLines);
    // جسيمات ماء تنحدر عبر اتجاهات التدفق
    const N = 900, wp = new Float32Array(N * 3), wcell = new Int32Array(N).fill(-1), wt = new Float32Array(N);
    const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.BufferAttribute(wp, 3));
    const water = new THREE.Points(wg, new THREE.PointsMaterial({ color: '#7fd4ff', size: 0.35, transparent: true, opacity: 0.95, depthWrite: false })); water.frustumCulled = false; streams.add(water);
    const highCells = []; for (let i = 0; i < dir.length; i++) if (dir[i] >= 0 && g.data[i] > 350) highCells.push(i);
    const cellPos = i => { const [lo, la] = gridLonLat(g, i % g.w, (i / g.w) | 0); return view.toWorld(lo, la, 0.12); };
    const tmpA = new THREE.Vector3(), tmpB = new THREE.Vector3();
    // المقطع
    let secIdx = 0, sec, wsIdx = 0, eastward = false, pos = 0, playing = false, follow = false;
    const wall = new THREE.Group(); view.group.add(wall);
    const marker = new THREE.Mesh(new THREE.SphereGeometry(0.7, 20, 14), new THREE.MeshStandardMaterial({ color: '#ff6b5a', emissive: '#6a1a10' })); view.group.add(marker);
    const mLabel = stage.labels.add('', () => marker.position.clone().add(new THREE.Vector3(0, 2.2, 0)), 'tag', 0);
    function buildSection() {
      const [, a, b] = SECTIONS[secIdx];
      sec = profile(g, a, b, 260);
      sec.pts.forEach((p, i) => { const r = view.heightM(p.lon, p.lat); p.sea = r.sea; const q = sec.pts[i - 1]; p.flat = q && Math.abs(q.h - p.h) < 3; });
      wsIdx = sec.pts.reduce((m, p, i) => p.h > sec.pts[m].h ? i : m, 0); // خط تقسيم المياه ≈ أعلى نقطة في المقطع
      sec.pts.forEach((p, i) => { p.z = zoneOf(p, i, wsIdx, p.sea); p.c = climate(p, i, sec.pts, wsIdx); });
      wall.clear();
      // جدار مقطع رأسي داخل المجسم (كشكل المقطع التضاريسي في الكتاب)
      const v = [], c = [], base = -5;
      for (let i = 0; i < sec.pts.length - 1; i++) {
        const p = sec.pts[i], q = sec.pts[i + 1], A = view.toWorld(p.lon, p.lat, 0.02), B = view.toWorld(q.lon, q.lat, 0.02);
        const col = new THREE.Color(p.z[1]);
        v.push(A.x, base, A.z, B.x, base, B.z, B.x, B.y, B.z, A.x, base, A.z, B.x, B.y, B.z, A.x, A.y, A.z);
        for (let k = 0; k < 6; k++) c.push(col.r, col.g, col.b);
      }
      const wgm = new THREE.BufferGeometry(); wgm.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); wgm.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); wgm.computeVertexNormals();
      wall.add(new THREE.Mesh(wgm, new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, transparent: true, opacity: 0.78, roughness: 1 })));
      const line = sec.pts.map(p => view.toWorld(p.lon, p.lat, 0.25));
      wall.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(line), new THREE.LineBasicMaterial({ color: '#ff6b5a' })));
      drawSVG(); setPos(pos);
      const mid = sec.pts[Math.round(sec.pts.length / 2)];
      view.flyTo(mid.lon, mid.lat, 55, 1.05, Math.PI * 0.08, 1.6);
    }
    P.h('المقطع التضاريسي');
    P.seg(SECTIONS.map((s, i) => [i, s[0]]), 0, i => { secIdx = i; buildSection(); });
    const svgBox = P.div('svgbox');
    P.seg([[false, 'من المتوسط إلى البحر الميت'], [true, 'من البحر الميت إلى المتوسط']], false, v => { eastward = v; hint(v ? 'تبدأ الرحلة من أخفض بقعة في العالم وتصعد غربًا عبر الأغوار والسفوح الشرقية إلى المرتفعات ثم تنزل إلى السهل الساحلي.' : 'تبدأ الرحلة من البحر المتوسط عبر السهل الساحلي ثم تصعد المرتفعات وتنزل شرقًا إلى الأغوار والبحر الميت.'); setPos(pos); drawSVG(); });
    const sl = P.slider('سر على المقطع', 0, 1, 0.002, 0, v => Math.round(v * 100) + '%', (v, u) => { if (!u) return; playing = false; playB.textContent = 'شغّل الرحلة'; setPos(v); });
    const pr = P.row();
    const playB = pr.button('شغّل الرحلة', () => { playing = !playing; playB.textContent = playing ? 'أوقف' : 'شغّل الرحلة'; if (playing && pos >= 0.999) pos = 0; }, 'btn small coral');
    pr.check('الكاميرا تتبع المؤشر', false, v => { follow = v; if (!v) { const mid = sec.pts[Math.round(sec.pts.length / 2)]; view.flyTo(mid.lon, mid.lat, 55, 1.05, Math.PI * 0.08, 1.2); } });
    const rd = P.read([['zone', 'المنطقة'], ['h', 'الارتفاع'], ['T', 'متوسط الحرارة السنوي'], ['rain', 'الأمطار السنوية']]);
    const desc = P.p('', 'note');
    P.p('الارتفاعات من بيانات حقيقية (دقة نحو 1 كم)؛ الحرارة والأمطار تقديرات من نموذج مبسط (تناقص الحرارة 6.5°س/كم، وزيادة المطر على السفوح الغربية وتناقصه شرق خط تقسيم المياه) تتفق تقريبًا مع المعدلات المعروفة، لا قياسات.', 'note');
    P.h('المياه في الأودية');
    P.check('شبكة الأودية', true, v => streamLines.visible = v, 'الأودية مستخرجة من بيانات الارتفاع: كل خلية يجري ماؤها نحو أشد جيرانها انحدارًا.');
    let flowing = true; P.check('حرّك المياه من الأعلى إلى الأسفل', true, v => { flowing = v; water.visible = v; }, 'لاحظ خط تقسيم المياه: ما يهطل غربه يجري إلى البحر المتوسط، وما يهطل شرقه يجري إلى نهر الأردن والبحر الميت.');
    P.h('أدوات الخريطة');
    const off = await mapControls(ctx, view);

    function setPos(v) {
      pos = v; if (Math.abs(sl.get() - v) > 0.001) sl.input.value = v;
      const t = eastward ? 1 - v : v, i = Math.round(t * (sec.pts.length - 1)), p = sec.pts[i];
      marker.position.copy(view.toWorld(p.lon, p.lat, 0.9));
      rd.set('zone', p.z[0]); rd.set('h', p.sea ? 'بحر' : Math.round(p.h) + ' م'); rd.set('T', p.c.T.toFixed(1) + '°س'); rd.set('rain', p.sea ? '—' : Math.round(p.c.rain / 10) * 10 + ' مم');
      desc.textContent = p.z[2] + '.'; mLabel.el.textContent = p.sea ? p.z[0] : p.z[0] + ' · ' + Math.round(p.h) + ' م'; mLabel.wpx = 0;
      if (p.z[0] !== setPos.last) { setPos.last = p.z[0]; if (playing) hint(p.z[0] + ': ' + p.z[2] + '.'); }
      const cur = svgBox.querySelector('#cur'); if (cur) { const X = t * svgW; cur.setAttribute('x1', X); cur.setAttribute('x2', X); svgBox.querySelector('#dot').setAttribute('cx', X); svgBox.querySelector('#dot').setAttribute('cy', yS(p.h)); }
      if (follow) { const c = stage.controls, d = marker.position.clone(); stage.camera.position.lerp(d.clone().add(new THREE.Vector3(0, 9, 16)), 0.15); c.target.lerp(d, 0.2); }
    }
    let svgW = 340, yS = h => 0;
    function drawSVG() {
      svgW = Math.max(260, svgBox.clientWidth || 330); const H = 190, pts = sec.pts, mx = 1250, mn = -450;
      yS = h => 30 + (mx - Math.max(mn, h)) / (mx - mn) * (H - 64);
      const X = i => i / (pts.length - 1) * svgW;
      const ord = eastward ? pts.slice().reverse() : pts;
      const path = ord.map((p, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)},${yS(p.sea ? 0 : p.h).toFixed(1)}`).join('') + `L${svgW},${H}L0,${H}Z`;
      // أشرطة المناطق
      let bands = '', s = 0, alt = 0;
      for (let i = 1; i <= ord.length; i++) if (i === ord.length || ord[i].z[0] !== ord[s].z[0]) { const x0 = X(s), x1 = X(i - 1); if (x1 - x0 > 18) { bands += `<text x="${Math.min(svgW - 30, Math.max(30, (x0 + x1) / 2))}" y="${H - 4 - (alt % 2) * 13}" font-size="10.5" text-anchor="middle" fill="#1d1a16" font-weight="600">${ord[s].z[0]}</text>`; alt++; } bands += `<rect x="${x0}" y="2" width="${Math.max(1, x1 - x0)}" height="6" fill="${ord[s].z[1]}"/>`; s = i; }
      const seaPts = ord.map((p, i) => p.sea ? X(i) : null).filter(v => v != null);
      const seaRect = seaPts.length ? `<rect x="${Math.min(...seaPts)}" y="${yS(0)}" width="${Math.max(...seaPts) - Math.min(...seaPts) + 2}" height="${H - yS(0)}" fill="#4a90c0"/>` : '';
      const ticks = [1000, 500, 0, -400].map(h => `<line x1="0" x2="${svgW}" y1="${yS(h)}" y2="${yS(h)}" stroke="#000" stroke-opacity=".12" ${h === 0 ? 'stroke-dasharray="4 3" stroke-opacity=".5"' : ''}/><text x="${svgW - 2}" y="${yS(h) - 2}" font-size="10" text-anchor="end" fill="#555">${h} م</text>`).join('');
      svgBox.innerHTML = `<svg viewBox="0 0 ${svgW} ${H}" style="direction:ltr" role="img" aria-label="المقطع التضاريسي">${ticks}${seaRect}<path d="${path}" fill="#c49a62" stroke="#6b4a22" stroke-width="1.2"/>${bands}<text x="4" y="22" font-size="11" font-weight="700" fill="#7a4b2a">${eastward ? 'شرق' : 'غرب'}</text><text x="${svgW - 4}" y="22" font-size="11" font-weight="700" fill="#7a4b2a" text-anchor="end">${eastward ? 'غرب' : 'شرق'}</text><text x="4" y="${yS(0) - 3}" font-size="10" fill="#1d5f9e">مستوى سطح البحر</text><line id="cur" y1="8" y2="${H}" stroke="#ff6b5a" stroke-width="2"/><circle id="dot" r="5" fill="#ff6b5a" stroke="#fff" stroke-width="2"/><text x="${svgW / 2}" y="22" font-size="10" text-anchor="middle" fill="#555">طول المقطع ${sec.km.toFixed(0)} كم · الارتفاع مضخّم</text></svg>`;
      svgBox.querySelector('svg').addEventListener('pointerdown', e => { const r = e.currentTarget.getBoundingClientRect(); playing = false; playB.textContent = 'شغّل الرحلة'; setPos(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width))); });
    }
    // ملاحظة: لوحة SVG ترسم الغرب يسارًا والشرق يمينًا كما في المقاطع الجغرافية المعتادة
    buildSection();
    ctx.hint('حرّك المؤشر على المقطع أو شغّل الرحلة. المقطع المرسوم داخل المجسم يطابق الشكل في الأسفل.');
    let spawnAcc = 0;
    return {
      update(dt) {
        if (playing) { pos = Math.min(1, pos + dt * 0.035); setPos(pos); if (pos >= 1) { playing = false; playB.textContent = 'شغّل الرحلة'; } }
        if (!flowing) return;
        spawnAcc += dt * 120;
        for (let k = 0; k < N && spawnAcc > 1; k++) if (wcell[k] < 0) { wcell[k] = highCells[(Math.random() * highCells.length) | 0]; wt[k] = 0; spawnAcc--; }
        for (let k = 0; k < N; k++) {
          const c = wcell[k]; if (c < 0) { wp[k * 3 + 1] = -999; continue; }
          const nx = dir[c]; if (nx < 0) { wcell[k] = -1; continue; }
          wt[k] += dt * (2.5 + Math.min(6, Math.log(acc[c]))); // يسرع في المجاري الكبيرة
          if (wt[k] >= 1) { wt[k] = 0; wcell[k] = nx; if (dir[nx] < 0 || g.ocean[nx]) wcell[k] = -1; continue; }
          tmpA.copy(cellPos(c)); tmpB.copy(cellPos(nx)); tmpA.lerp(tmpB, wt[k]); wp.set([tmpA.x, tmpA.y, tmpA.z], k * 3);
        }
        wg.attributes.position.needsUpdate = true;
      },
      dispose: off
    };
  }
};
