import * as THREE from 'three';
import { loadGrid } from '../core/mapview.js';
import { profile } from '../core/geo.js';
import { dewPoint } from '../core/sun.js';

// مختبر مناخي على مقطع حقيقي: البحر المتوسط ← السهل الساحلي ← جبال القدس ← الغور والبحر الميت ← مرتفعات شرق الأردن.
// فيزياء مبسطة صحيحة الاتجاه: تبريد جاف 9.8°س/كم حتى التشبع، ثم رطب ~6°س/كم مع تكاثف وهطول، وتسخين جاف 9.8°س/كم عند الهبوط (ظل المطر).
const X0 = -46, X1 = 46, KM = 6; // وحدة رأسية: 1 كم = 6 وحدات (مضخمة)
const softDot = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 2, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();

export default {
  async mount(ctx) {
    const { stage, panel: P, hint } = ctx, S = stage.scene;
    const g = await loadGrid('pal');
    const sec = profile(g, [34.30, 31.86], [35.80, 31.70], 300);
    const NP = sec.pts.length, xs = i => X0 + i / (NP - 1) * (X1 - X0);
    const prof = sec.pts.map(p => p.h);
    const seaEnd = sec.pts.findIndex(p => p.lon > 34.62); // خط الساحل تقريبًا
    for (let i = 0; i < seaEnd; i++) prof[i] = Math.min(prof[i], -60);
    const hAt = x => { const f = (x - X0) / (X1 - X0) * (NP - 1), i = Math.max(0, Math.min(NP - 2, Math.floor(f))), t = f - i; return prof[i] * (1 - t) + prof[i + 1] * t; };
    const yOf = h => h / 1000 * KM;
    const ridgeI = prof.reduce((m, h, i) => (i < NP * 0.75 && h > prof[m]) ? i : m, 0), ridgeX = xs(ridgeI);
    S.background = new THREE.Color('#a8d4ee');
    S.add(new THREE.HemisphereLight('#eef6ff', '#6a5a4a', 1.15)); const sun = new THREE.DirectionalLight('#fff3dd', 2.1); sun.position.set(-20, 40, 30); S.add(sun);
    // لوح الأرض المقطعي
    const DZ = 18, shape = new THREE.Shape(); shape.moveTo(X0, -6);
    prof.forEach((h, i) => shape.lineTo(xs(i), yOf(h))); shape.lineTo(X1, -6); shape.lineTo(X0, -6);
    const slab = new THREE.ExtrudeGeometry(shape, { depth: DZ, bevelEnabled: false, steps: 1 }); slab.translate(0, 0, -DZ / 2);
    const cols = new Float32Array(slab.attributes.position.count * 3), pa = slab.attributes.position;
    for (let i = 0; i < pa.count; i++) { const x = pa.getX(i), y = pa.getY(i), top = Math.abs(y - yOf(hAt(x))) < 0.05; const c = new THREE.Color(top ? (x < ridgeX ? (y < 1 ? '#8fbf5a' : '#6f9a48') : (y < 0 ? '#c9b27a' : '#b99a62')) : (y < -3 ? '#5a4232' : '#7a5a42')); cols.set([c.r, c.g, c.b], i * 3); }
    slab.setAttribute('color', new THREE.BufferAttribute(cols, 3)); slab.computeVertexNormals();
    S.add(new THREE.Mesh(slab, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 })));
    const water = (x0, x1, y, yb, c) => { const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y - yb, DZ + 0.08), new THREE.MeshStandardMaterial({ color: c, transparent: true, opacity: 0.8, roughness: 0.2 })); m.position.set((x0 + x1) / 2, (y + yb) / 2, 0); S.add(m); };
    water(X0, xs(seaEnd), 0, -6, '#2f78a8');
    const dsI = sec.pts.findIndex(p => p.lon > 35.38 && p.h < -380), dsJ = dsI >= 0 ? sec.pts.findIndex((p, i) => i > dsI && p.h > -380) : -1;
    if (dsI > 0 && dsJ > dsI) water(xs(dsI), xs(dsJ), yOf(-415), -6, '#3f8fbf');
    // تسميات المقطع
    const L = (t, x, y, cls = 'tag', pr = 1) => stage.labels.add(t, new THREE.Vector3(x, y, DZ / 2 + 0.5), cls, pr);
    L('البحر المتوسط', -38, 1.2, 'sea'); L('السهل الساحلي', xs(seaEnd) + 6, yOf(hAt(xs(seaEnd) + 6)) + 1.5, 'plain', 2); L('جبال القدس', ridgeX, yOf(prof[ridgeI]) + 2, 'mount');
    L('الغور والبحر الميت', dsI > 0 ? xs(dsI) + 2 : 25, yOf(-415) + 2.5, 'valley'); L('مرتفعات شرق الأردن', 40, yOf(hAt(40)) + 2, 'mount', 3);
    const shadowLbl = L('منطقة ظل المطر', ridgeX + 14, yOf(hAt(ridgeX + 14)) + 6, 'dir', 0);
    const windLbl = L('رياح رطبة من البحر المتوسط ←', -36, 9, 'tag', 0);
    // خطوط مستوى التكاثف والتجمد
    const lvl = (c) => { const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(X0, 0, DZ / 2), new THREE.Vector3(X1, 0, DZ / 2)]), new THREE.LineDashedMaterial({ color: c, dashSize: 1, gapSize: 0.6 })); l.computeLineDistances(); S.add(l); return l; };
    const lclLine = lvl('#ffffff'), frzLine = lvl('#6ad0ff');
    const lclLbl = stage.labels.add('', () => new THREE.Vector3(X0 + 8, lclLine.position.y + 0.6, DZ / 2), 'tag', 1);
    const frzLbl = stage.labels.add('', () => new THREE.Vector3(X1 - 8, frzLine.position.y + 0.6, DZ / 2), 'tag', 1);
    // سحب (أنواع حسب الارتفاع) — معرض جانبي
    const typesG = new THREE.Group(); S.add(typesG); typesG.visible = false; const typeLbls = [];
    for (const [t, km, sx, sy] of [['سحب عالية رقيقة (ريشية)', 7.5, 10, 0.4], ['سحب متوسطة طبقية', 4.2, 10, 1], ['سحب ركامية', 1.4, 4, 3], ['سحب طبقية منخفضة', 0.6, 12, 0.6]]) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 10), new THREE.MeshStandardMaterial({ color: '#fff', transparent: true, opacity: 0.85 })); m.scale.set(sx, sy, 3); m.position.set(54, yOf(km * 1000), 0); typesG.add(m);
      typeLbls.push(stage.labels.add(t + ' ~' + km + ' كم', new THREE.Vector3(54, yOf(km * 1000) + sy + 1, 0), 'tag', 2, { group: 'types' }));
    }
    const cb = new THREE.Mesh(new THREE.CylinderGeometry(3, 5, yOf(9000) - yOf(800), 16, 1, true), new THREE.MeshStandardMaterial({ color: '#e8eef4', transparent: true, opacity: 0.8 })); cb.position.set(66, (yOf(9000) + yOf(800)) / 2, 0); typesG.add(cb);
    typeLbls.push(stage.labels.add('ركامية مزنية (رعدية) من 1 إلى 9 كم', new THREE.Vector3(66, yOf(9300), 0), 'tag', 2, { group: 'types' }));
    stage.labels.setGroup('types', false);
    // كتلة هوائية باردة (للمطر الجبهي)
    const wedgeShape = new THREE.Shape(); wedgeShape.moveTo(0, 0); wedgeShape.lineTo(-30, 0); wedgeShape.lineTo(-30, 10); wedgeShape.lineTo(0, 0);
    const wedge = new THREE.Mesh(new THREE.ExtrudeGeometry(wedgeShape, { depth: DZ, bevelEnabled: false }).translate(0, 0, -DZ / 2), new THREE.MeshStandardMaterial({ color: '#4a7ad0', transparent: true, opacity: 0.25, depthWrite: false })); S.add(wedge); wedge.visible = false;
    const wedgeLbl = stage.labels.add('كتلة هوائية باردة', () => wedge.visible ? new THREE.Vector3(wedge.position.x - 12, wedge.position.y + 4, DZ / 2) : null, 'tag', 0);
    // نسيم البر والبحر
    const breeze = new THREE.Group(); S.add(breeze); breeze.visible = false;
    const HL = [stage.labels.add('', new THREE.Vector3(-30, 14, 0), 'dir', 0, { group: 'breeze' }), stage.labels.add('', new THREE.Vector3(-6, 14, 0), 'dir', 0, { group: 'breeze' })];
    stage.labels.setGroup('breeze', false);
    const arrows = [0, 1, 2, 3].map(() => { const a = new THREE.ArrowHelper(new THREE.Vector3(1, 0, 0), new THREE.Vector3(), 10, 0xffffff, 2, 1.2); breeze.add(a); return a; });

    // جسيمات الهواء
    const N = 900, px = new Float32Array(N), pz = new Float32Array(N), pa0 = new Float32Array(N), py = new Float32Array(N), pT = new Float32Array(N), pTd = new Float32Array(N), pw = new Float32Array(N), live = new Uint8Array(N);
    const mkPts = (n, color, size, tex, op) => { const pos = new Float32Array(n * 3).fill(-999); const gm = new THREE.BufferGeometry(); gm.setAttribute('position', new THREE.BufferAttribute(pos, 3)); const o = new THREE.Points(gm, new THREE.PointsMaterial({ color, size, map: tex || null, transparent: true, opacity: op, depthWrite: false })); o.frustumCulled = false; S.add(o); return { pos, gm, o }; };
    const vapor = mkPts(N, '#ffffff', 0.35, null, 0.35), cloud = mkPts(N, '#ffffff', 4.2, softDot, 0.55), dark = mkPts(N, '#9aa4ae', 4.6, softDot, 0.45);
    const RN = 1400, rp = new Float32Array(RN * 3).fill(-999), rv = new Float32Array(RN), rk = new Uint8Array(RN); // 0 مطر 1 ثلج 2 برد
    const rainO = mkPts(RN, '#3a8fe0', 0.35, null, 0.9); rainO.pos.set(rp);
    const snowO = mkPts(RN, '#ffffff', 0.6, softDot, 0.95), hailO = mkPts(RN, '#e8f4ff', 0.55, null, 1);
    const bins = new Float32Array(60);
    const st = { mode: 'oro', wind: 2, T0: 14, RH: 75, day: true, play: true, sunH: 0.7 };
    const binOf = x => Math.max(0, Math.min(59, Math.floor((x - X0) / (X1 - X0) * 60)));
    function spawn(i) {
      live[i] = 1; pw[i] = 0; pz[i] = (Math.random() - 0.5) * (DZ - 2);
      if (st.mode === 'conv') { // تيارات صاعدة من سطح مسخّن
        px[i] = X0 + 10 + Math.random() * (X1 - X0 - 14); pa0[i] = 0.2; py[i] = yOf(Math.max(0, hAt(px[i]))) + 0.3;
      } else { px[i] = X0 + Math.random() * 3; pa0[i] = Math.random() * yOf(1600); py[i] = pa0[i] + 0.2; }
      const hkm = py[i] / KM, ground = Math.max(0, hAt(px[i])) / 1000;
      const Ts = st.T0 - 6.5 * ground + (st.mode === 'conv' ? 3 * st.sunH : 0);
      pT[i] = Ts - 9.8 * (hkm - ground); const Td0 = dewPoint(Ts, st.RH); pTd[i] = Td0 - 1.8 * (hkm - ground);
      if (pTd[i] > pT[i]) pTd[i] = pT[i];
    }
    let rk_ = 0;
    function drop(x, y, z, kind) { for (let t = 0; t < RN; t++) { const i = (rk_ + t) % RN; if (rp[i * 3 + 1] === -999) { rk_ = i + 1; rp.set([x, y, z], i * 3); rv[i] = kind === 1 ? 2 : kind === 2 ? 16 : 11; rk[i] = kind; return; } } }

    P.h('نوع المطر');
    const modeSeg = P.seg([['oro', 'تضاريسي'], ['conv', 'تصاعدي'], ['front', 'جبهي'], ['breeze', 'الضغط والرياح'], ['surf', 'ندى وصقيع وضباب']], st.mode, m => setMode(m));
    const box = P.div(); const sub = Object.create(P); sub.el = box;
    const rd = P.read([['west', 'أمطار السفوح الغربية'], ['east', 'أمطار شرق الجبال'], ['lcl', 'مستوى التكاثف'], ['type', 'نوع الهطول']]);
    const barsBox = P.div('svgbox');
    P.check('أنواع السحب حسب الارتفاع', false, v => { typesG.visible = v; stage.labels.setGroup('types', v); if (v) stage.fly(new THREE.Vector3(30, 30, 110), new THREE.Vector3(20, 18, 0), 1.2); }, 'تُصنّف السحب حسب ارتفاعها وشكلها: منخفضة، ومتوسطة، وعالية، ورعدية تمتد رأسيًا.');
    P.p('مقطع حقيقي من يافا إلى القدس فالبحر الميت (بيانات ارتفاع حقيقية، ارتفاع مضخم). معدلات التبريد والتسخين وقواعد الهطول تبسيط تعليمي لا تنبؤ جوي.', 'note');
    function buildSub() {
      box.innerHTML = '';
      if (st.mode === 'breeze') {
        sub.seg([[true, 'نهار'], [false, 'ليل']], st.day, v => { st.day = v; }, 'في النهار تسخن اليابسة أسرع من البحر فيقل ضغطها، فيهب النسيم من البحر إلى البر. وفي الليل ينعكس الاتجاه.');
        sub.slider('شدة الإشعاع الشمسي', 0.1, 1, 0.05, st.sunH, v => Math.round(v * 100) + '%', v => st.sunH = v, 'كلما زادت زاوية سقوط أشعة الشمس زاد التسخين وزاد فرق الضغط.');
        return;
      }
      if (st.mode === 'surf') {
        sub.slider('حرارة الليل قرب الساحل', -6, 20, 0.5, 8, v => v + '°س', v => { st.nightT = v; }, 'في الليالي الصافية الساكنة يبرد السطح بالإشعاع، فإذا بلغ نقطة الندى تكاثف البخار عليه.');
        sub.slider('الرطوبة النسبية مساءً', 30, 100, 1, st.RH, v => v + '%', v => st.RH = v);
        return;
      }
      sub.slider('حرارة الهواء عند الساحل', -2, 34, 0.5, st.T0, v => v + '°س', v => st.T0 = v, v => v < 6 ? 'هواء بارد: قد يهطل الثلج فوق المرتفعات حيث الحرارة دون الصفر.' : 'الحرارة تتناقص مع الارتفاع؛ وقمم الجبال أبرد من الساحل.');
        sub.slider('الرطوبة النسبية للهواء البحري', 20, 100, 1, st.RH, v => v + '%', v => st.RH = v, v => v > 80 ? 'هواء رطب جدًا: يتكاثف على ارتفاع منخفض، فتتكون السحب مبكرًا على السفوح الغربية.' : 'هواء أجف: يحتاج صعودًا أكبر ليبرد إلى نقطة الندى.');
      if (st.mode !== 'conv') sub.slider('سرعة الرياح الغربية', 0.5, 5, 0.1, st.wind, v => v.toFixed(1), v => st.wind = v, 'الرياح الغربية تحمل الرطوبة من البحر المتوسط نحو اليابسة.');
      else sub.slider('شدة التسخين الشمسي للسطح', 0.2, 1, 0.05, st.sunH, v => Math.round(v * 100) + '%', v => st.sunH = v, 'يسخن السطح فيتمدد الهواء الملامس له ويخف فيصعد في تيارات حمل.');
    }
    function setMode(m) {
      st.mode = m; modeSeg.set(m); buildSub(); live.fill(0); bins.fill(0);
      wedge.visible = m === 'front'; breeze.visible = m === 'breeze'; stage.labels.setGroup('breeze', m === 'breeze');
      windLbl.show = m === 'oro' || m === 'front'; shadowLbl.show = m === 'oro';
      if (m === 'front') wedge.position.set(X0 - 5, 0, 0);
      hint({ oro: 'المطر التضاريسي: تصطدم الرياح الرطبة بالجبل فتصعد على سفوحه الغربية، فتبرد وتتكاثف وتهطل، ثم تهبط شرقًا دافئة جافة.', conv: 'المطر التصاعدي: يسخن سطح الأرض فيصعد الهواء الرطب بسرعة، فتتكون سحب ركامية مزنية وأمطار غزيرة قصيرة، وقد يسقط البَرَد.', front: 'المطر الجبهي: تتقدم كتلة هوائية باردة ثقيلة فتندس تحت الهواء الدافئ الرطب وترفعه، فيتكاثف ويهطل على طول الجبهة.', breeze: 'الحرارة تصنع فروق الضغط، والرياح تهب من الضغط المرتفع إلى المنخفض.', surf: 'الندى والصقيع والضباب يتكونون قرب سطح الأرض بالتبريد الليلي، لا يهطلون من السحب.' }[m]);
    }
    setMode('oro');
    stage.camera.position.set(4, 22, 78); stage.controls.target.set(0, 6, 0);
    const surfMarks = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.35, 0), new THREE.MeshStandardMaterial({ color: '#dff4ff', roughness: 0.1 }), NP); S.add(surfMarks);
    const fogM = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: '#f2f4f6', transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide })); S.add(fogM);
    const m4 = new THREE.Matrix4(); st.nightT = 8;
    ctx.hint('الرياح الرطبة تهب من البحر المتوسط. راقبها تصعد السفوح الغربية فتتكاثف سحبًا وتمطر، ثم تهبط شرقًا.');
    let acc = 0, spawnAcc = 0;
    return {
      update(dt, time) {
        const sea = st.mode === 'breeze' || st.mode === 'surf';
        surfMarks.visible = st.mode === 'surf'; fogM.visible = st.mode === 'surf';
        // مستوى التكاثف والتجمد للهواء السطحي
        const Td0 = dewPoint(st.T0, st.RH), lcl = Math.max(0, 125 * (st.T0 - Td0)), frz = st.T0 / 6.5 * 1000;
        lclLine.position.y = yOf(lcl); frzLine.position.y = yOf(frz); lclLine.visible = lclLbl.show = !sea; frzLine.visible = frzLbl.show = !sea && frz < 9000;
        lclLbl.el.textContent = 'مستوى التكاثف ≈ ' + Math.round(lcl) + ' م'; frzLbl.el.textContent = 'مستوى التجمد 0°س ≈ ' + Math.round(frz) + ' م'; lclLbl.wpx = frzLbl.wpx = 0;
        if (st.mode === 'breeze') {
          const d = st.day, s = st.sunH; S.background = new THREE.Color(d ? '#a8d4ee' : '#1a2a44');
          HL[0].el.textContent = d ? 'ضغط مرتفع (بحر أبرد)' : 'ضغط منخفض (بحر أدفأ)'; HL[1].el.textContent = d ? 'ضغط منخفض (يابسة أسخن)' : 'ضغط مرتفع (يابسة أبرد)'; HL[0].wpx = HL[1].wpx = 0;
          const dir = d ? 1 : -1, len = 6 + 10 * s;
          arrows[0].position.set(d ? -32 : -6, 1.5, DZ / 2); arrows[0].setDirection(new THREE.Vector3(dir, 0, 0)); arrows[0].setLength(len, 2, 1.2);
          arrows[1].position.set(d ? -6 : -32, 12, DZ / 2); arrows[1].setDirection(new THREE.Vector3(-dir, 0, 0)); arrows[1].setLength(len, 2, 1.2);
          arrows[2].position.set(-4, 2, DZ / 2); arrows[2].setDirection(new THREE.Vector3(0, d ? 1 : -1, 0)); arrows[2].setLength(8, 1.6, 1); if (!d) arrows[2].position.y = 11;
          arrows[3].position.set(-34, 11, DZ / 2); arrows[3].setDirection(new THREE.Vector3(0, d ? -1 : 1, 0)); arrows[3].setLength(8, 1.6, 1); if (!d) arrows[3].position.y = 2;
          rd.set('west', '—'); rd.set('east', '—'); rd.set('lcl', '—'); rd.set('type', d ? 'نسيم البحر' : 'نسيم البر');
          for (const o of [vapor, cloud, dark, rainO, snowO, hailO]) o.o.visible = false; return;
        }
        if (st.mode === 'surf') {
          S.background = new THREE.Color('#14243a');
          for (const o of [vapor, cloud, dark, rainO, snowO, hailO]) o.o.visible = false;
          const Td = dewPoint(st.nightT + 4, st.RH); let fogMin = 1e9, fogMax = -1e9;
          for (let i = 0; i < NP; i++) {
            const h = prof[i], x = xs(i); if (i < seaEnd || h < -400) { m4.makeScale(0, 0, 0); surfMarks.setMatrixAt(i, m4); continue; }
            const ts = st.nightT - 6.5 * Math.max(0, h) / 1000 - 2.5; // سطح يبرد أكثر من الهواء
            const valley = h < (prof[Math.max(0, i - 10)] + prof[Math.min(NP - 1, i + 10)]) / 2 - 30 || h < 0;
            const s = ts <= Td ? 1 : 0; m4.makeScale(s, s, s).setPosition(x, yOf(h) + 0.4, DZ / 2 - 0.5 - (i % 3) * 3); surfMarks.setMatrixAt(i, m4);
            if (valley && ts + 1.5 <= Td) { fogMin = Math.min(fogMin, x); fogMax = Math.max(fogMax, x); }
            if (i === 0) surfMarks.material.color.set(ts <= 0 ? '#ffffff' : '#bfe6ff');
          }
          const anyFrost = st.nightT - 6.5 * prof[ridgeI] / 1000 - 2.5 <= 0;
          surfMarks.material.color.set(anyFrost ? '#ffffff' : '#bfe6ff'); surfMarks.instanceMatrix.needsUpdate = true;
          fogM.material.opacity = fogMax > fogMin ? 0.45 : 0; fogM.scale.set(Math.max(1, fogMax - fogMin + 6), 3, 1); fogM.position.set((fogMin + fogMax) / 2, yOf(hAt((fogMin + fogMax) / 2)) + 1.5, DZ / 2 - 0.2);
          const Tc = st.nightT - 2.5; rd.set('west', '—'); rd.set('east', '—'); rd.set('lcl', 'نقطة الندى ' + Td.toFixed(1) + '°');
          rd.set('type', Tc <= Td ? (anyFrost ? 'صقيع على القمم وندى أدنى' : 'ندى') + (fogMax > fogMin ? ' + ضباب' : '') : 'لا تكاثف'); return;
        }
        for (const o of [vapor, cloud, dark, rainO, snowO, hailO]) o.o.visible = true;
        S.background = new THREE.Color(st.mode === 'conv' ? '#9cc8e6' : '#a8d4ee');
        // جبهة باردة تتقدم
        let frontX = null; if (st.mode === 'front') { wedge.position.x += dt * st.wind * 1.2; if (wedge.position.x > X1 + 30) wedge.position.x = X0 - 5; frontX = wedge.position.x; }
        spawnAcc += dt * (st.mode === 'conv' ? 120 * st.sunH : 60 * st.wind);
        for (let i = 0; i < N && spawnAcc > 1; i++) if (!live[i]) { spawn(i); spawnAcc--; }
        const vp = vapor.pos, cp = cloud.pos, dp = dark.pos;
        for (let i = 0; i < N; i++) {
          vp[i * 3 + 1] = cp[i * 3 + 1] = dp[i * 3 + 1] = -999; if (!live[i]) continue;
          const yPrev = py[i];
          if (st.mode === 'conv') { const up = (2.5 + 5 * st.sunH) * (pw[i] > 0 ? 1.4 : 1); py[i] += up * dt; px[i] += Math.sin(time + i) * 0.3 * dt; if (py[i] > yOf(9000) * st.sunH + yOf(2000)) live[i] = 0; }
          else {
            px[i] += st.wind * 3 * dt;
            let target = yOf(Math.max(0, hAt(px[i]))) + pa0[i];
            if (frontX != null && px[i] > frontX - 30 && px[i] < frontX + 6) target = Math.max(target, (frontX + 6 - px[i]) / 36 * 10 + pa0[i] * 0.5);
            py[i] += (target - py[i]) * Math.min(1, dt * 2.2);
            if (px[i] > X1) live[i] = 0;
          }
          const dz = (py[i] - yPrev) / KM; // كم
          if (dz > 0) {
            if (pT[i] > pTd[i] + 0.01) { pT[i] -= 9.8 * dz; pTd[i] -= 1.8 * dz; if (pTd[i] > pT[i]) pTd[i] = pT[i]; }
            else { pT[i] -= 6 * dz; pTd[i] = pT[i]; pw[i] += dz * (2 + st.RH / 50); }
          } else if (dz < 0) {
            if (pw[i] > 0) { pw[i] = Math.max(0, pw[i] + dz * 3); pT[i] -= 6 * dz; pTd[i] = pT[i]; } // تبخر السحابة أولًا
            else { pT[i] -= 9.8 * dz; pTd[i] -= 1.8 * dz; }
          }
          const thr = st.mode === 'conv' ? 0.35 : 0.22;
          if (pw[i] > thr && Math.random() < dt * (st.mode === 'conv' ? 3 : 1.6)) {
            const gx = px[i], groundT = st.T0 - 6.5 * Math.max(0, hAt(gx)) / 1000;
            const kind = st.mode === 'conv' && st.sunH > 0.7 && pT[i] < -10 && Math.random() < 0.35 ? 2 : groundT <= 1 ? 1 : 0;
            drop(gx, py[i], pz[i], kind); pw[i] -= 0.08;
          }
          const o = pw[i] > 0.02 ? (pw[i] > 0.3 ? dp : cp) : vp; o[i * 3] = px[i]; o[i * 3 + 1] = py[i]; o[i * 3 + 2] = pz[i];
        }
        vapor.gm.attributes.position.needsUpdate = cloud.gm.attributes.position.needsUpdate = dark.gm.attributes.position.needsUpdate = true;
        // الهطول
        const R = rainO.pos, Sn = snowO.pos, Hl = hailO.pos; let anySnow = 0, anyHail = 0, anyRain = 0;
        for (let i = 0; i < RN; i++) {
          R[i * 3 + 1] = Sn[i * 3 + 1] = Hl[i * 3 + 1] = -999; if (rp[i * 3 + 1] === -999) continue;
          rp[i * 3 + 1] -= rv[i] * dt; if (rk[i] === 1) rp[i * 3] += Math.sin(time * 2 + i) * 0.6 * dt;
          const gy = yOf(Math.max(hAt(rp[i * 3]), rp[i * 3] < xs(seaEnd) ? 0 : -1e9));
          if (rp[i * 3 + 1] <= gy) { bins[binOf(rp[i * 3])] += 1; rp[i * 3 + 1] = -999; continue; }
          const o = rk[i] === 1 ? Sn : rk[i] === 2 ? Hl : R; o[i * 3] = rp[i * 3]; o[i * 3 + 1] = rp[i * 3 + 1]; o[i * 3 + 2] = rp[i * 3 + 2];
          if (rk[i] === 1) anySnow = 1; else if (rk[i] === 2) anyHail = 1; else anyRain = 1;
        }
        rainO.gm.attributes.position.needsUpdate = snowO.gm.attributes.position.needsUpdate = hailO.gm.attributes.position.needsUpdate = true;
        for (let b = 0; b < 60; b++) bins[b] *= Math.pow(0.5, dt / 12); // ذاكرة متناقصة
        acc += dt;
        if (acc > 0.4) {
          acc = 0;
          const rb = binOf(ridgeX); let w = 0, e = 0; for (let b = 0; b < 60; b++) { if (b <= rb) w += bins[b]; else e += bins[b]; }
          const tot = w + e || 1;
          rd.set('west', Math.round(w / tot * 100) + '%'); rd.set('east', Math.round(e / tot * 100) + '%'); rd.set('lcl', Math.round(lcl) + ' م');
          rd.set('type', [anyRain && 'مطر', anySnow && 'ثلج', anyHail && 'بَرَد'].filter(Boolean).join(' + ') || '—');
          const Wd = Math.max(260, barsBox.clientWidth || 320), Hd = 90, mx = Math.max(1, ...bins);
          barsBox.innerHTML = `<svg viewBox="0 0 ${Wd} ${Hd}" style="direction:ltr">${[...bins].map((v, b) => `<rect x="${b / 60 * Wd}" y="${Hd - 18 - v / mx * (Hd - 30)}" width="${Wd / 60 - 1}" height="${v / mx * (Hd - 30)}" fill="${b <= rb ? '#3a8fe0' : '#c9a46a'}"/>`).join('')}<path d="${prof.map((h, i) => `${i ? 'L' : 'M'}${(i / (NP - 1) * Wd).toFixed(1)},${(Hd - 18 - Math.max(-450, h) / 1300 * 22 - 6).toFixed(1)}`).join('')}" fill="none" stroke="#6b4a22"/><text x="4" y="${Hd - 4}" font-size="10">غرب (البحر)</text><text x="${Wd - 4}" y="${Hd - 4}" font-size="10" text-anchor="end">شرق</text><text x="${Wd / 2}" y="10" font-size="10" text-anchor="middle">كمية الهطول على امتداد المقطع</text></svg>`;
        }
      }
    };
  }
};
