import * as THREE from 'three';

// مقطع بركان مركّب (طبقي) + حركة الصفائح. رسم تعليمي أصلي مبسّط، ليس بمقياس رسم.
const C = { lava: '#5a3a30', ash: '#8f8579', crust: '#8a6a4a', crust2: '#6f5238', mantle: '#c0502a', magma: '#ff5a1f', glow: '#ffb347' };

function volcanoScene(S, labels) {
  const g = new THREE.Group(); S.add(g);
  const clip = [new THREE.Plane(new THREE.Vector3(0, 0, -1), 0)]; // أبقِ النصف الخلفي z<0
  const R = 14, Hh = 10, crater = 1.3;
  const prof = [new THREE.Vector2(0.01, Hh - 0.8), new THREE.Vector2(crater, Hh), new THREE.Vector2(R * 0.35, Hh * 0.62), new THREE.Vector2(R * 0.7, Hh * 0.22), new THREE.Vector2(R, 0)];
  const cone = new THREE.Mesh(new THREE.LatheGeometry(prof, 72), new THREE.MeshStandardMaterial({ color: '#6b5546', roughness: 1, clippingPlanes: clip, side: THREE.DoubleSide }));
  g.add(cone);
  // أرض وكتلة القشرة (مقطوعة أيضًا)
  const ground = new THREE.Mesh(new THREE.BoxGeometry(44, 14, 24), [C.crust, C.crust, '#7a8a4a', C.crust, C.crust, C.crust].map(c => new THREE.MeshStandardMaterial({ color: c, roughness: 1, clippingPlanes: clip })));
  ground.position.set(0, -7, -12 + 12); g.add(ground);
  const mantle = new THREE.Mesh(new THREE.BoxGeometry(44, 4, 24), new THREE.MeshStandardMaterial({ color: C.mantle, roughness: 1, clippingPlanes: clip })); mantle.position.set(0, -16, 0); g.add(mantle);
  // وجه المقطع (z = 0): طبقات متوازية مع سطح المخروط
  const face = new THREE.Group(); face.position.z = 0.02; g.add(face);
  const tri = (h, r, col) => { const s = new THREE.Shape(); s.moveTo(-r, 0); s.lineTo(-crater * h / Hh, h); s.lineTo(crater * h / Hh, h); s.lineTo(r, 0); s.lineTo(-r, 0); const m = new THREE.Mesh(new THREE.ShapeGeometry(s), new THREE.MeshStandardMaterial({ color: col, roughness: 1 })); face.add(m); return m; };
  for (let k = 0; k < 6; k++) { const f = 1 - k * 0.14; const m = tri(Hh * f, R * f, k % 2 ? C.ash : C.lava); m.position.z = k * 0.003; }
  const rect = (x, y, w, h, col, z = 0.02) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ color: col, roughness: 1 })); m.position.set(x, y, z); face.add(m); return m; };
  rect(0, -7, 44, 14, C.crust, -0.01); rect(0, -4, 44, 0.6, C.crust2); rect(0, -9.5, 44, 0.6, C.crust2); rect(0, -16, 44, 4, C.mantle);
  // حجرة الصهارة والقصبة
  const chamberM = new THREE.MeshStandardMaterial({ color: C.magma, emissive: '#a02800', emissiveIntensity: 0.8 });
  const chamber = new THREE.Mesh(new THREE.CircleGeometry(1, 40), chamberM); chamber.scale.set(6, 2.4, 1); chamber.position.set(0, -10.5, 0.06); face.add(chamber);
  const conduitBg = rect(0, (Hh - 8.5) / 2 - 0.4, 1.4, Hh + 8.5 - 0.8, '#3a2a24', 0.05);
  const conduit = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1), chamberM); conduit.position.set(0, -8, 0.07); face.add(conduit);
  const dike = rect(5, -1, 0.5, 6, C.magma, 0.06); dike.rotation.z = 0.5; dike.material = chamberM; dike.visible = false;
  // جسيمات الثوران
  const mk = (n, col, size, op = 1) => { const p = new Float32Array(n * 3).fill(-999), v = new Float32Array(n * 3), a = new Float32Array(n); const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(p, 3)); const o = new THREE.Points(geo, new THREE.PointsMaterial({ color: col, size, transparent: true, opacity: op, depthWrite: false })); o.frustumCulled = false; g.add(o); return { p, v, a, o, n }; };
  const lava = mk(500, '#ff6a1a', 0.45), ash = mk(700, '#6b6b6b', 1.4, 0.55), flow = mk(400, '#ff4a10', 0.55);
  const L = (t, v, cls = 'tag', pr = 1) => labels.push([t, v, cls, pr]);
  L('فوهة البركان', new THREE.Vector3(0, Hh + 1.2, 0)); L('مخروط بركاني من طبقات الحمم والرماد', new THREE.Vector3(-8.5, 4.5, 0.5));
  L('قصبة البركان (المدخنة)', new THREE.Vector3(2.8, 2.5, 0.5)); L('حجرة الصهارة', new THREE.Vector3(0, -10.5, 0.5)); L('القشرة الأرضية', new THREE.Vector3(-17, -6, 0.5)); L('الستار', new THREE.Vector3(-17, -16, 0.5));
  return { g, chamber, conduit, Hh, lava, ash, flow, dike, chamberM };
}

function platesScene(S, labels) {
  const g = new THREE.Group(); S.add(g);
  const asth = new THREE.Mesh(new THREE.BoxGeometry(50, 6, 20), new THREE.MeshStandardMaterial({ color: C.mantle, roughness: 1 })); asth.position.y = -6; g.add(asth);
  const plate = (w, col, top) => { const grp = new THREE.Group(); const b = new THREE.Mesh(new THREE.BoxGeometry(w, 3, 20), new THREE.MeshStandardMaterial({ color: col, roughness: 1 })); grp.add(b); const t = new THREE.Mesh(new THREE.BoxGeometry(w, 0.3, 20), new THREE.MeshStandardMaterial({ color: top, roughness: 1 })); t.position.y = 1.6; grp.add(t); g.add(grp); return grp; };
  const A = plate(24, '#6a5a4a', '#2f78a8'), B = plate(24, '#7a6a52', '#2f78a8');
  const magma = new THREE.Mesh(new THREE.BoxGeometry(1, 4, 20), new THREE.MeshStandardMaterial({ color: C.magma, emissive: '#a02800' })); g.add(magma);
  const ridge = new THREE.Mesh(new THREE.ConeGeometry(1.6, 1.6, 4), new THREE.MeshStandardMaterial({ color: '#4a3a30' })); ridge.scale.set(1, 1, 8); g.add(ridge);
  const volc = new THREE.Mesh(new THREE.ConeGeometry(3, 4, 24), new THREE.MeshStandardMaterial({ color: '#6b5546' })); g.add(volc);
  const quake = new THREE.Mesh(new THREE.RingGeometry(0.6, 0.9, 30), new THREE.MeshBasicMaterial({ color: '#ffef5a', transparent: true, side: THREE.DoubleSide })); quake.rotation.x = -Math.PI / 2; g.add(quake);
  const arrows = [new THREE.ArrowHelper(new THREE.Vector3(1, 0, 0), new THREE.Vector3(), 5, 0xffffff, 1.2, 0.8), new THREE.ArrowHelper(new THREE.Vector3(-1, 0, 0), new THREE.Vector3(), 5, 0xffffff, 1.2, 0.8)]; arrows.forEach(a => g.add(a));
  return { g, A, B, magma, ridge, volc, quake, arrows };
}

export default {
  async mount(ctx) {
    const { stage, panel: P, hint } = ctx, S = stage.scene;
    stage.renderer.localClippingEnabled = true;
    S.background = new THREE.Color('#9fc6dc');
    S.add(new THREE.HemisphereLight('#e8f4ff', '#5a4030', 1.2)); const d = new THREE.DirectionalLight('#fff', 1.8); d.position.set(10, 20, 18); S.add(d);
    stage.camera.position.set(6, 6, 40); stage.controls.target.set(0, -2, 0);
    let labelItems = [];
    const setLabels = list => { labelItems.forEach(l => stage.labels.remove(l)); labelItems = list.map(([t, v, c, p]) => stage.labels.add(t, v, c, p)); };
    let vl = [], V = volcanoScene(S, vl), pl = [], Pl = platesScene(S, pl); Pl.g.visible = false;
    setLabels(vl);
    let tab = 'volcano', pressure = 20, erupting = 0, ptype = 'div', t = 0.3, play = true, qTimer = 0;
    P.seg([['volcano', 'داخل البركان'], ['plates', 'حركة الصفائح']], tab, v => { tab = v; V.g.visible = v === 'volcano'; Pl.g.visible = v === 'plates'; buildPanel(); if (v === 'plates') { stage.camera.position.set(0, 16, 38); stage.controls.target.set(0, -2, 0); setPlateLabels(); } else { stage.camera.position.set(6, 6, 40); stage.controls.target.set(0, -2, 0); setLabels(vl); } });
    const box = P.div();
    const sub = Object.create(P); sub.el = box;
    let pS, rd;
    function buildPanel() {
      box.innerHTML = '';
      if (tab === 'volcano') {
        sub.h('ضغط الغازات في حجرة الصهارة');
        pS = sub.slider('الضغط', 0, 100, 1, pressure, v => v + '%', v => pressure = v, v => v < 40 ? 'الصهارة صخور منصهرة تحت سطح الأرض، تحمل غازات ذائبة.' : v < 70 ? 'يزداد الضغط فتصعد الصهارة في القصبة نحو الفوهة.' : 'تجاوز الضغط مقاومة الصخور: ثوران! الصهارة التي تخرج إلى السطح تسمى «لابة» أو حممًا.');
        sub.check('أظهر الطبقات والأسماء', true, v => labelItems.forEach(l => l.show = v));
        sub.check('اندساس صهارة جانبي (قاطع)', false, v => V.dike.visible = v, 'قد تشق الصهارة طريقها في شقوق جانبية داخل المخروط.');
        rd = sub.read([['st', 'الحالة'], ['lv', 'مستوى الصهارة']]);
        sub.p('البراكين الحقيقية تتوزع على حدود الصفائح وبعض البقع الساخنة؛ انظر «مخاطر تهدد الأرض» لمواقعها على الخريطة.', 'note');
      } else {
        sub.h('نوع الحركة');
        sub.seg([['div', 'تباعد'], ['conv', 'تقارب'], ['tr', 'انزلاق جانبي']], ptype, v => { ptype = v; t = 0; setPlateLabels(); }, '');
        sub.slider('الزمن (ملايين السنين، تقريبي)', 0, 1, 0.01, t, v => (v * 20).toFixed(1) + ' م.س', (v, u) => { if (u) { t = v; play = false; } });
        const r = sub.row(); r.button('شغّل/أوقف', () => play = !play, 'btn small coral');
        sub.p('السرعات الحقيقية بضعة سنتيمترات في السنة؛ الزمن هنا مسرّع جدًا للتوضيح.', 'note');
      }
    }
    function setPlateLabels() {
      const L = { div: [['صفيحتان تتباعدان', new THREE.Vector3(0, 5, 0)], ['صهارة تصعد وتبني قشرة جديدة', new THREE.Vector3(0, -3, 4)], ['حافة وسط المحيط', new THREE.Vector3(0, 2.5, -6)]],
        conv: [['صفيحة محيطية تندس تحت القارية', new THREE.Vector3(-8, 3, 0)], ['أخدود محيطي', new THREE.Vector3(0, 0.5, 6)], ['بركان على الصفيحة القارية', new THREE.Vector3(6, 7, 0)], ['زلازل عند منطقة الاندساس', new THREE.Vector3(2, -4, 6)]],
        tr: [['صفيحتان تنزلقان جنبًا إلى جنب', new THREE.Vector3(0, 5, 0)], ['صدع تحويلي: زلازل دون براكين', new THREE.Vector3(0, 2.4, 8)]] }[ptype];
      setLabels(L.map(([a, b]) => [a, b, 'tag', 1]));
      hint({ div: 'تباعد: تبتعد الصفيحتان فتصعد الصهارة من الستار وتتصلب قشرة جديدة، كما في حافة وسط المحيط الأطلسي.', conv: 'تقارب: تندس الصفيحة المحيطية الأثقل تحت القارية، فتتكون الأخاديد والبراكين والزلازل.', tr: 'انزلاق: تتحرك الصفيحتان جنبًا إلى جنب على طول صدع، فتحدث الزلازل، كما في صدع البحر الميت.' }[ptype]);
    }
    buildPanel();
    ctx.hint('ارفع ضغط الغازات وشاهد الصهارة تصعد في القصبة حتى تثور.');
    return {
      update(dt, time) {
        if (tab === 'volcano') {
          const lvl = Math.min(1, pressure / 70), top = -8 + lvl * (V.Hh + 7.5);
          V.conduit.scale.y = Math.max(0.01, top + 8); V.conduit.position.y = -8 + V.conduit.scale.y / 2;
          V.chamber.scale.set(6 + pressure * 0.01, 2.4 + pressure * 0.006, 1);
          V.chamberM.emissiveIntensity = 0.5 + 0.5 * Math.sin(time * 3) * 0.3 + pressure / 200;
          erupting = pressure >= 70 ? Math.min(1, erupting + dt) : Math.max(0, erupting - dt * 0.5);
          rd?.set('st', pressure >= 70 ? 'ثوران' : pressure >= 40 ? 'الصهارة تصعد' : 'هادئ'); rd?.set('lv', Math.round(lvl * 100) + '%');
          const spawn = (sys, k, f) => { for (let i = 0; i < sys.n && k > 0; i++) if (sys.a[i] <= 0) { f(i); k--; } };
          if (erupting > 0.1) {
            spawn(V.lava, Math.round(12 * erupting * (pressure / 70)), i => { V.lava.a[i] = 1; V.lava.p.set([(Math.random() - .5) * 0.8, V.Hh, (Math.random() - .5) * 0.8 - 0.4], i * 3); V.lava.v.set([(Math.random() - .5) * 4, 7 + Math.random() * 6 * pressure / 100, -Math.random() * 2], i * 3); });
            spawn(V.ash, Math.round(6 * erupting), i => { V.ash.a[i] = 1; V.ash.p.set([(Math.random() - .5), V.Hh + 1, -0.5], i * 3); V.ash.v.set([(Math.random() - .5) * 1.5 + 0.6, 4 + Math.random() * 3, -Math.random()], i * 3); });
            spawn(V.flow, Math.round(3 * erupting), i => { V.flow.a[i] = 1; const s = Math.random() < .5 ? -1 : 1; V.flow.p.set([s * 1.4, V.Hh - 0.2, -0.6 - Math.random()], i * 3); V.flow.v.set([s, 0, 0], i * 3); });
          }
          for (const [sys, grav, life] of [[V.lava, -9, 2.2], [V.ash, 0.2, 6], [V.flow, 0, 9]]) {
            const p = sys.p, v = sys.v;
            for (let i = 0; i < sys.n; i++) {
              if (sys.a[i] <= 0) { p[i * 3 + 1] = -999; continue; }
              sys.a[i] -= dt / life;
              if (sys === V.flow) { const x = Math.abs(p[i * 3]); const y = x < 1.3 ? V.Hh : x < 4.9 ? V.Hh - (x - 1.3) / (4.9 - 1.3) * (V.Hh - 6.2) : x < 9.8 ? 6.2 - (x - 4.9) / 4.9 * 4 : Math.max(0.1, 2.2 - (x - 9.8) / 4.2 * 2.2); p[i * 3] += v[i * 3] * dt * 1.2; p[i * 3 + 1] = y + 0.25; if (x > 15) sys.a[i] = 0; }
              else { v[i * 3 + 1] += grav * dt; p[i * 3] += v[i * 3] * dt; p[i * 3 + 1] += v[i * 3 + 1] * dt; p[i * 3 + 2] += v[i * 3 + 2] * dt; if (sys === V.ash) { v[i * 3] *= 0.99; } if (p[i * 3 + 1] < 0) sys.a[i] = 0; }
            }
            sys.o.geometry.attributes.position.needsUpdate = true;
          }
        } else {
          if (play) t = (t + dt * 0.05) % 1;
          const { A, B, magma, ridge, volc, quake, arrows } = Pl;
          A.rotation.set(0, 0, 0); B.rotation.set(0, 0, 0); A.position.set(0, 0, 0); B.position.set(0, 0, 0);
          magma.visible = ridge.visible = volc.visible = false; quake.visible = false;
          if (ptype === 'div') {
            const gap = 0.5 + t * 6; A.position.x = -12 - gap / 2; B.position.x = 12 + gap / 2;
            magma.visible = true; magma.scale.x = gap; magma.position.set(0, -1 + Math.sin(time * 2) * 0.1, 0); ridge.visible = true; ridge.position.set(0, 1.4 + t * 0.6, 0);
            arrows[0].position.set(-14, 4, 6); arrows[0].setDirection(new THREE.Vector3(-1, 0, 0)); arrows[1].position.set(14, 4, 6); arrows[1].setDirection(new THREE.Vector3(1, 0, 0));
            B.children[1].material.color.set('#2f78a8'); A.children[1].material.color.set('#2f78a8');
          } else if (ptype === 'conv') {
            B.children[1].material.color.set('#8a7a4a');
            const push = t * 10; A.position.x = -12 + push; A.rotation.z = -Math.min(0.5, push * 0.06); A.position.y = -Math.min(5, push * 0.4); B.position.x = 12;
            volc.visible = true; volc.position.set(6, 1.6 + 2 * Math.min(1, t * 2) - 2, 0); volc.scale.setScalar(Math.max(0.05, Math.min(1, t * 2)));
            arrows[0].position.set(-16, 4, 6); arrows[0].setDirection(new THREE.Vector3(1, 0, 0)); arrows[1].position.set(16, 4, 6); arrows[1].setDirection(new THREE.Vector3(-1, 0, 0));
          } else {
            B.children[1].material.color.set('#8a7a4a'); A.children[1].material.color.set('#8a7a4a');
            const s = (t - 0.5) * 12; A.position.set(-12.2, 0, s); B.position.set(12.2, 0, -s);
            arrows[0].position.set(-8, 4, 4); arrows[0].setDirection(new THREE.Vector3(0, 0, 1)); arrows[1].position.set(8, 4, -4); arrows[1].setDirection(new THREE.Vector3(0, 0, -1));
          }
          if (ptype !== 'div') { qTimer -= dt; if (qTimer < 0) qTimer = 2.5; quake.visible = qTimer > 1.7; if (quake.visible) { const k = (2.5 - qTimer) / 0.8; quake.scale.setScalar(1 + k * 6); quake.material.opacity = 1 - k; quake.position.set(ptype === 'conv' ? 1 : 0, 1.9, 0); Pl.g.position.x = Math.sin(time * 60) * 0.08 * (1 - k); } else Pl.g.position.x = 0; }
        }
      },
      dispose() { stage.renderer.localClippingEnabled = false; }
    };
  }
};
