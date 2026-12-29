import * as THREE from 'three';
import { dewPoint } from '../core/sun.js';

// رحلة قطرة ماء: تبخر ← تكاثف عند قاعدة السحاب ← هطول ← جريان إلى البحر. وفي الليل: ندى/صقيع/ضباب يتكون على السطح وقرب الأرض، لا من السحب.
// مقياس رأسي: وحدة واحدة = 250 م. قاعدة السحاب ≈ 125 × (T − Td) م (تقريب معروف لمستوى التكاثف).
const U = 250;
function H(x, z) {
  if (x < -6) return -0.6 + 0.4 * Math.max(0, (x + 12) / 6);
  const land = 0.25 + 1.2 * smooth(-6, 6, x);
  const mt = 10.5 * Math.exp(-(((x - 20) ** 2) / 70 + (z ** 2) / 160)) + 3.5 * Math.exp(-(((x - 12) ** 2) / 30 + ((z + 6) ** 2) / 40));
  const east = -1.2 * smooth(26, 40, x);
  return land + mt + east + 0.25 * Math.sin(x * 0.7) * Math.cos(z * 0.9);
}
function smooth(a, b, x) { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); }

class Pool {
  constructor(scene, n, color, size, opacity = 1) {
    this.n = n; this.p = new Float32Array(n * 3).fill(-999); this.v = new Float32Array(n * 3); this.a = new Uint8Array(n); this.k = 0; this.tag = new Int32Array(n).fill(-1);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.p, 3));
    this.obj = new THREE.Points(g, new THREE.PointsMaterial({ color, size, transparent: opacity < 1, opacity, depthWrite: false }));
    this.obj.frustumCulled = false; scene.add(this.obj);
  }
  spawn(x, y, z, vx, vy, vz) { for (let t = 0; t < this.n; t++) { const i = (this.k + t) % this.n; if (!this.a[i]) { this.k = i + 1; this.a[i] = 1; this.p.set([x, y, z], i * 3); this.v.set([vx, vy, vz], i * 3); this.tag[i] = -1; return i; } } return -1; }
  kill(i) { this.a[i] = 0; this.p[i * 3 + 1] = -999; }
  done() { this.obj.geometry.attributes.position.needsUpdate = true; }
}

export default {
  async mount(ctx) {
    const { stage, panel: P, hint } = ctx, S = stage.scene;
    const cam = stage.camera; cam.position.set(-4, 20, 62); stage.controls.target.set(0, 6, 0);
    stage.controls.maxPolarAngle = Math.PI * 0.49; stage.controls.minDistance = 15; stage.controls.maxDistance = 110;
    // تضاريس
    const geo = new THREE.PlaneGeometry(84, 30, 168, 60); geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position, col = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) { const x = pos.getX(i), z = pos.getZ(i), h = H(x, z); pos.setY(i, h); const c = x < -6 ? [0.78, 0.72, 0.55] : h > 8 ? [0.55, 0.5, 0.46] : h > 4 ? [0.45, 0.52, 0.3] : [0.36, 0.58, 0.28]; col.set(c, i * 3); }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.computeVertexNormals();
    const land = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 })); S.add(land);
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(36, 30).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#2f78a8', roughness: 0.25, metalness: 0.1, transparent: true, opacity: 0.88 }));
    sea.position.set(-24, 0, 0); S.add(sea);
    // غطاء ثلجي للقمة (يظهر حين تكون الحرارة عند القمة تحت الصفر)
    const snowCap = new THREE.Mesh(new THREE.SphereGeometry(4.2, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2.6), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.6, transparent: true, opacity: 0 }));
    snowCap.position.set(20, H(20, 0) - 3.2, 0); snowCap.scale.set(1.3, 0.85, 1.5); S.add(snowCap);
    // شمس وسماء
    const sunL = new THREE.DirectionalLight('#fff3dd', 2.4), amb = new THREE.HemisphereLight('#cfe8ff', '#5a4a3a', 0.9); S.add(sunL, amb);
    const sunM = new THREE.Mesh(new THREE.SphereGeometry(2.2, 24, 16), new THREE.MeshBasicMaterial({ color: '#ffd166' })); S.add(sunM);
    const stars = (() => { const a = []; for (let i = 0; i < 500; i++) a.push((Math.random() - 0.5) * 300, 30 + Math.random() * 80, -60 - Math.random() * 40); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(a, 3)); return new THREE.Points(g, new THREE.PointsMaterial({ color: '#fff', size: 0.5, transparent: true, opacity: 0 })); })(); S.add(stars);
    // سحب: خلايا على امتداد x
    const cells = []; const puffG = new THREE.SphereGeometry(1, 14, 10);
    for (let x = -30; x <= 34; x += 4) {
      const g = new THREE.Group(), m = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1, transparent: true, opacity: 0, depthWrite: false });
      for (let k = 0; k < 5; k++) { const s = new THREE.Mesh(puffG, m); s.position.set((Math.random() - 0.5) * 3.5, Math.random() * 1.2, (Math.random() - 0.5) * 8); s.scale.setScalar(1.4 + Math.random() * 1.2); g.add(s); }
      g.position.x = x; S.add(g); cells.push({ x, w: 0, g, m });
    }
    // جسيمات
    const vap = new Pool(S, 700, '#2f8fd8', 0.55, 0.6), rain = new Pool(S, 900, '#4aa3e0', 0.3), snow = new Pool(S, 500, '#ffffff', 0.38), run = new Pool(S, 500, '#3a8fd0', 0.35);
    // ندى/صقيع: نقاط صغيرة على الأعشاب
    const dewN = 520, dewG = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.09, 1), new THREE.MeshStandardMaterial({ color: '#dff4ff', roughness: 0.05, metalness: 0.3, transparent: true, opacity: 0.95 }), dewN);
    const m4 = new THREE.Matrix4(), dewPts = [];
    for (let i = 0; i < dewN; i++) { const x = -5 + Math.random() * 30, z = (Math.random() - 0.5) * 26; if (H(x, z) > 6) { i--; continue; } dewPts.push([x, H(x, z) + 0.08, z]); }
    S.add(dewG);
    // ضباب: طبقات شفافة قرب الأرض المنخفضة
    const fogM = new THREE.MeshBasicMaterial({ color: '#e9eef2', transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
    const fogG = new THREE.Group(); for (let k = 0; k < 6; k++) { const f = new THREE.Mesh(new THREE.PlaneGeometry(40, 28), fogM); f.rotation.x = -Math.PI / 2; f.position.set(6, 0.9 + k * 0.45, 0); fogG.add(f); } S.add(fogG);
    // تتبّع قطرة
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.7, 0.08, 8, 30), new THREE.MeshBasicMaterial({ color: '#ff6b5a' })); ring.visible = false; S.add(ring);
    const tagLabel = stage.labels.add('', () => ring.visible ? ring.position.clone().add(new THREE.Vector3(0, 1.6, 0)) : null, 'tag', 0);
    // لافتات ثابتة
    stage.labels.add('البحر', new THREE.Vector3(-26, 0.6, 8), 'sea', 2);
    const baseLbl = stage.labels.add('قاعدة السحاب', null, 'tag', 1);

    // حالة
    const st = { T: 24, RH: 70, wind: 1, hour: 13, cloudBase: 0, Td: 0, dew: 0, frost: 0, fog: 0, rainAcc: 0, track: null, stage: '', speed: 1, play: true };
    P.h('اضبط الجو');
    P.slider('حرارة الهواء وقت الظهيرة', -5, 40, 1, st.T, v => v + '°س', v => st.T = v, v => v > 30 ? 'كلما ارتفعت الحرارة زاد التبخر من سطح البحر.' : v < 5 ? 'في البرد يقل التبخر، وقد يهطل الماء ثلجًا فوق المرتفعات.' : 'الحرارة تحدد كمية بخار الماء التي يستطيع الهواء حملها.');
    P.slider('الرطوبة النسبية وقت الظهيرة', 10, 100, 1, st.RH, v => v + '%', v => st.RH = v, v => v > 85 ? 'هواء قريب من التشبع: يكفيه أن يبرد قليلًا ليتكاثف.' : v < 35 ? 'هواء جاف: يحتاج أن يبرد كثيرًا حتى يتكاثف، فترتفع قاعدة السحاب.' : 'الرطوبة النسبية نسبة بخار الماء في الهواء إلى أقصى ما يستطيع حمله عند الحرارة نفسها.');
    P.h('الرياح');
    P.seg([[0, 'ساكنة', 'الرياح الساكنة مع سماء صافية ليلًا تسمح بتبريد السطح بقوة، فيتكون الندى أو الضباب.'], [1, 'معتدلة', 'الرياح تنقل بخار الماء من البحر نحو اليابسة والجبل.'], [2, 'قوية', 'الرياح القوية تخلط الهواء فتمنع تبريد السطح وتكوّن الندى والضباب.']], st.wind, v => st.wind = v);
    P.h('الوقت');
    const hourS = P.slider('الساعة', 0, 23.9, 0.1, st.hour, v => { const h = Math.floor(v), m = Math.round((v - h) * 60); return `${String(h).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; }, v => st.hour = v, v => (v < 5.5 || v > 19) ? 'في الليل يفقد سطح الأرض حرارته بالإشعاع، فيبرد الهواء الملامس له.' : v < 9 ? 'بعد الشروق يسخن السطح فيتبخر الندى ويتلاشى الضباب.' : 'في النهار تسخن الشمس سطح البحر فيزداد التبخر.');
    const pr = P.row();
    const playB = pr.button('أوقف الزمن', () => { st.play = !st.play; playB.textContent = st.play ? 'أوقف الزمن' : 'شغّل الزمن'; });
    pr.button('تتبّع قطرة', () => startTrack(), 'btn small coral', 'تابع الحلقة الحمراء: إنها قطرة واحدة في رحلتها.');
    const rd = P.read([['td', 'نقطة الندى'], ['rh', 'الرطوبة الآن'], ['base', 'قاعدة السحاب'], ['form', 'على السطح']]);
    const story = P.p('', 'note');
    P.p('تمثيل تعليمي مبسط: الأحجام والسرعات مضخمة لتُرى، والمقياس الرأسي: 1 وحدة = 250 م.', 'note');

    function airT(h) { // حرارة الهواء قرب السطح في ساعة h
      const amp = 10 * [1, 0.6, 0.35][st.wind] * (1 - 0.4 * st.RH / 100);
      const ph = Math.cos(((h - 14) / 24) * 2 * Math.PI); return st.T - amp * (1 - ph) / 2 * 1.15;
    }
    function startTrack() {
      const x = -30 + Math.random() * 18, z = (Math.random() - 0.5) * 10, i = vap.spawn(x, 0.1, z, 0, 1, 0);
      st.track = { pool: 'vap', i }; vap.tag[i] = 1; ring.visible = true; setStory('تبخّر: سخّنت الشمس سطح البحر فتحوّل الماء إلى بخار غير مرئي (نمثّله بنقطة) يرتفع مع الهواء.');
    }
    function setStory(t) { story.textContent = t; tagLabel.el.textContent = t.split(':')[0]; tagLabel.wpx = 0; }

    let spawnAcc = 0, prAcc = 0;
    return {
      update(dt, time) {
        if (st.play) { st.hour = (st.hour + dt * 0.25) % 24; hourS.set(st.hour); }
        const h = st.hour, Ta = airT(h), Td = Math.min(dewPoint(st.T, st.RH), Ta), RHnow = Math.min(100, 100 * Math.exp(17.62 * Td / (243.12 + Td)) / Math.exp(17.62 * Ta / (243.12 + Ta)));
        const sunUp = Math.sin(((h - 6) / 12) * Math.PI), day = Math.max(0, sunUp);
        st.Td = Td; st.cloudBase = Math.max(0, 125 * (Ta - Td));
        const baseY = Math.max(1.2, st.cloudBase / U + 0.6);
        // سماء
        const sky = new THREE.Color().setHSL(0.57, 0.55, 0.08 + 0.6 * day); if (sunUp > -0.2 && sunUp < 0.25) sky.lerp(new THREE.Color('#f2a36b'), 0.45 * (1 - Math.abs(sunUp - 0.02) / 0.25));
        S.background = sky; stars.material.opacity = Math.max(0, -sunUp) * 1.2;
        const ang = ((h - 6) / 12) * Math.PI; sunM.position.set(-60 * Math.cos(ang), 55 * Math.sin(ang), -40); sunM.visible = sunUp > -0.1;
        sunL.position.copy(sunM.position); sunL.intensity = 2.6 * day; amb.intensity = 0.25 + 0.75 * day;
        // تبخر: يزيد مع الحرارة والشمس والرياح ونقص الرطوبة
        const es = 6.11 * Math.exp(17.62 * Ta / (243.12 + Ta));
        const evap = Math.max(0, es * (1 - RHnow / 100) * (0.4 + 0.6 * day) * (1 + 0.6 * st.wind)) * 2.4;
        spawnAcc += evap * dt;
        while (spawnAcc > 1) { spawnAcc--; vap.spawn(-34 + Math.random() * 27, 0.1, (Math.random() - 0.5) * 24, 0, 0.9 + Math.random() * 0.6, 0); }
        const wx = [0.15, 1.3, 2.6][st.wind];
        for (let i = 0; i < vap.n; i++) if (vap.a[i]) {
          const p = vap.p; p[i * 3] += wx * dt; p[i * 3 + 1] += vap.v[i * 3 + 1] * dt; p[i * 3 + 2] += Math.sin(time + i) * 0.2 * dt;
          const g = H(p[i * 3], p[i * 3 + 2]) + 0.4; if (p[i * 3 + 1] < g) p[i * 3 + 1] = g; // رفع تضاريسي
          if (p[i * 3 + 1] >= baseY || p[i * 3] > 40) {
            const c = cells.reduce((a, b) => Math.abs(b.x - p[i * 3]) < Math.abs(a.x - p[i * 3]) ? b : a); if (p[i * 3] <= 40) c.w += 1;
            if (st.track?.pool === 'vap' && st.track.i === i) { st.track = { pool: 'cloud', c }; setStory(`تكاثف: برد الهواء الصاعد إلى نقطة الندى عند ارتفاع نحو ${Math.round(st.cloudBase)} م، فتحوّل البخار إلى قطيرة ماء صغيرة في الغيمة.`); }
            vap.kill(i);
          }
        }
        vap.done();
        // السحب: تنجرف مع الرياح وتهطل حين تمتلئ
        const thr = 9 + (100 - st.RH) * 0.12;
        for (let k = cells.length - 1; k >= 0; k--) {
          const c = cells[k]; c.g.position.y = baseY; c.m.opacity = Math.min(0.95, c.w / 6);
          c.g.visible = c.w > 0.5;
          const move = c.w * wx * 0.05 * dt; if (k < cells.length - 1) { cells[k + 1].w += move; c.w -= move; } else c.w -= move;
          if (c.w > thr) {
            c.w -= 1; const x = c.x + (Math.random() - 0.5) * 4, z = (Math.random() - 0.5) * 12;
            const groundT = Ta - 6.5 * (H(x, z) * U / 1000), cold = groundT <= 0.5;
            const pool = cold ? snow : rain, i = pool.spawn(x, baseY - 0.2, z, wx * 0.3, cold ? -1.6 : -7, 0);
            if (st.track?.pool === 'cloud' && st.track.c === c && i >= 0) { st.track = { pool: cold ? 'snow' : 'rain', i }; setStory(cold ? 'هطول ثلجي: فوق المرتفعات الباردة تهطل القطرات بلورات ثلج.' : 'هطول: كبرت القطيرات واتحدت حتى ثقلت فسقطت مطرًا.'); }
          }
        }
        // الهطول
        for (const [pool, isSnow] of [[rain, false], [snow, true]]) {
          for (let i = 0; i < pool.n; i++) if (pool.a[i]) {
            const p = pool.p; p[i * 3] += pool.v[i * 3] * dt + (isSnow ? Math.sin(time * 2 + i) * 0.4 * dt : 0); p[i * 3 + 1] += pool.v[i * 3 + 1] * dt;
            const g = H(p[i * 3], p[i * 3 + 2]);
            if (p[i * 3 + 1] <= Math.max(g, 0)) {
              const tracked = st.track && st.track.pool === (isSnow ? 'snow' : 'rain') && st.track.i === i;
              if (isSnow) snowCap.material.opacity = Math.min(0.95, snowCap.material.opacity + 0.004);
              if (g > 0.2 && !isSnow) { const j = run.spawn(p[i * 3], g + 0.1, p[i * 3 + 2], 0, 0, 0); if (tracked && j >= 0) { st.track = { pool: 'run', i: j }; setStory('جريان: وصلت القطرة إلى الأرض فجرت على السطح نحو الأسفل، من الجبل إلى السهل ثم إلى البحر.'); } }
              else if (tracked) { st.track = null; ring.visible = false; setStory(isSnow ? 'استقرت القطرة ثلجًا على القمة؛ ستذوب لاحقًا وتجري إلى البحر.' : 'عادت القطرة إلى البحر. اضغط «تتبّع قطرة» لرحلة جديدة.'); }
              pool.kill(i);
            }
          }
          pool.done();
        }
        // الجريان السطحي: ينحدر مع الميل
        for (let i = 0; i < run.n; i++) if (run.a[i]) {
          const p = run.p, x = p[i * 3], z = p[i * 3 + 2], e = 0.3;
          const gx = (H(x + e, z) - H(x - e, z)) / (2 * e), gz = (H(x, z + e) - H(x, z - e)) / (2 * e), L = Math.hypot(gx, gz) || 1;
          p[i * 3] -= (gx / L) * 3.5 * dt; p[i * 3 + 2] -= (gz / L) * 3.5 * dt; p[i * 3 + 1] = H(p[i * 3], p[i * 3 + 2]) + 0.12;
          if (p[i * 3] < -7 || p[i * 3] > 41 || Math.abs(p[i * 3 + 2]) > 15 || (L < 0.02)) {
            if (st.track?.pool === 'run' && st.track.i === i) { st.track = null; ring.visible = false; setStory(p[i * 3] < -7 ? 'عادت القطرة إلى البحر: اكتملت الدورة. اضغط «تتبّع قطرة» لرحلة جديدة.' : 'تسربت القطرة في التربة أو جرت خارج المشهد.'); }
            run.kill(i);
          }
        }
        run.done();
        // ندى/صقيع/ضباب: بالتبريد الإشعاعي ليلًا (يتكون على السطح وفي الهواء الملامس له، لا يهطل)
        const clear = 1 - Math.min(1, cells.reduce((a, c) => a + c.w, 0) / 120);
        const surfT = Ta - (1 - day) * 2.5 * [1, 0.5, 0.15][st.wind] * clear;
        const condense = surfT <= Td;
        const tgtDew = condense && surfT > 0 ? 1 : 0, tgtFrost = condense && surfT <= 0 ? 1 : 0;
        st.dew += (tgtDew - st.dew) * Math.min(1, dt * (tgtDew ? 0.6 : 0.9)); st.frost += (tgtFrost - st.frost) * Math.min(1, dt * (tgtFrost ? 0.6 : 0.9));
        const tgtFog = (Ta - Td < 0.6 && st.wind < 2 && day < 0.35) ? 1 : 0; st.fog += (tgtFog - st.fog) * Math.min(1, dt * 0.5);
        fogM.opacity = 0.16 * st.fog;
        const amt = Math.max(st.dew, st.frost);
        dewG.material.color.set(st.frost > st.dew ? '#ffffff' : '#cdeeff'); dewG.material.roughness = st.frost > st.dew ? 0.8 : 0.05;
        dewPts.forEach(([x, y, z], i) => { const s = amt * (0.6 + (i % 5) * 0.12); m4.makeScale(s, st.frost > st.dew ? s * 0.5 : s, s).setPosition(x, y, z); dewG.setMatrixAt(i, m4); });
        dewG.instanceMatrix.needsUpdate = true;
        if (Ta - 6.5 * (H(20, 0) * U / 1000) > 3) snowCap.material.opacity = Math.max(0, snowCap.material.opacity - dt * 0.02);
        // قراءات
        rd.set('td', Td.toFixed(1) + '°س'); rd.set('rh', Math.round(RHnow) + '%'); rd.set('base', Math.round(st.cloudBase) + ' م');
        rd.set('form', st.frost > 0.3 ? 'صقيع' : st.dew > 0.3 ? 'ندى' : st.fog > 0.3 ? 'ضباب' : 'لا تكاثف');
        baseLbl.pos = new THREE.Vector3(-30, baseY, 10); baseLbl.el.textContent = 'قاعدة السحاب ≈ ' + Math.round(st.cloudBase) + ' م';
        if (st.track) {
          let p = null; const t = st.track;
          if (t.pool === 'cloud') p = new THREE.Vector3(t.c.x, baseY + 1, 0); else { const pl = { vap, rain, snow, run }[t.pool]; if (pl.a[t.i]) p = new THREE.Vector3(pl.p[t.i * 3], pl.p[t.i * 3 + 1], pl.p[t.i * 3 + 2]); }
          if (p) { ring.position.copy(p); ring.lookAt(cam.position); }
        }
        if (!this._fx && (st.dew > 0.5 || st.frost > 0.5 || st.fog > 0.5)) { this._fx = true; hint(st.frost > 0.5 ? 'صقيع: برد السطح تحت نقطة الندى وتحت الصفر، فتحوّل بخار الماء مباشرة إلى بلورات جليد على الأعشاب.' : st.dew > 0.5 ? 'ندى: برد سطح الأعشاب ليلًا حتى نقطة الندى، فتكاثف بخار الهواء الملامس لها قطرات. لم يسقط من السحاب.' : 'ضباب: برد الهواء قرب سطح الأرض حتى نقطة الندى، فتكاثف فيه بخار الماء قطيرات معلقة.'); }
        if (st.dew < 0.2 && st.frost < 0.2 && st.fog < 0.2) this._fx = false;
      }
    };
  }
};
