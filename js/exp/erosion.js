import * as THREE from 'three';

// محاكاة تعليمية: تجوية (تحويل الصخر الصلب إلى مفتتات) + تعرية مائية بقطرات تجري على السطح + ترسيب حين تقل سرعة الماء أو عند البحر.
// الأرض افتراضية مبسطة، والزمن تعليمي تقريبي: الأرقام توضح أن هذه العمليات تحتاج آلاف إلى ملايين السنين.
const N = 128, SIZE = 60;
export default {
  async mount(ctx) {
    const { stage, panel: P, hint } = ctx, S = stage.scene;
    S.background = new THREE.Color('#bcdff0');
    S.add(new THREE.HemisphereLight('#eef7ff', '#5a4a3a', 1.1)); const sun = new THREE.DirectionalLight('#fff4e0', 2.2); sun.position.set(-30, 40, 20); S.add(sun);
    stage.camera.position.set(38, 34, 46); stage.controls.target.set(0, 2, 0); stage.controls.maxPolarAngle = Math.PI * 0.48;
    const rock = new Float32Array(N * N), loose = new Float32Array(N * N), sed = new Float32Array(N * N), hard = new Float32Array(N * N);
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    function noise(x, y) { let v = 0, a = 1, f = 1; for (let o = 0; o < 5; o++) { v += a * Math.sin(x * f * 0.11 + o * 1.7) * Math.cos(y * f * 0.13 - o * 2.3); a *= 0.5; f *= 2.03; } return v; }
    function reset() {
      seed = 7; let years = 0;
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const i = y * N + x, u = x / (N - 1), v = y / (N - 1);
        const ridge = 15 * Math.exp(-(((u - 0.28) ** 2) / 0.03)) * (0.75 + 0.25 * Math.sin(v * 7));
        const slope = 9 * (1 - u) - 3.5; // ينحدر نحو البحر شرقًا
        rock[i] = Math.max(-4, ridge + slope + 1.6 * noise(x, y)); loose[i] = 0.2; sed[i] = 0;
        hard[i] = (Math.floor(rock[i] / 2.2) % 2) ? 1 : 0.35; // طبقات صلبة ولينة متعاقبة
      }
      st.years = 0; return years;
    }
    const H = i => rock[i] + loose[i] + sed[i];
    const geo = new THREE.PlaneGeometry(SIZE, SIZE, N - 1, N - 1); geo.rotateX(-Math.PI / 2);
    const col = new Float32Array(N * N * 3); geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 })); S.add(mesh);
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(SIZE + 20, SIZE + 20).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#2f78a8', transparent: true, opacity: 0.75, roughness: 0.3 })); sea.position.y = 0; S.add(sea);
    const st = { years: 0, rate: 1, weather: true, erode: true, deposit: true, climate: 1, play: true };
    reset();
    const rockC = new THREE.Color('#7d7268'), hardC = new THREE.Color('#5e5650'), looseC = new THREE.Color('#b38f62'), sedC = new THREE.Color('#e3cf8e'), tmp = new THREE.Color();
    function draw() {
      const p = geo.attributes.position;
      for (let i = 0; i < N * N; i++) {
        p.setY(i, H(i));
        tmp.copy(hard[i] > 0.5 ? hardC : rockC).lerp(looseC, Math.min(1, loose[i] / 0.6)).lerp(sedC, Math.min(1, sed[i] / 0.5));
        col[i * 3] = tmp.r; col[i * 3 + 1] = tmp.g; col[i * 3 + 2] = tmp.b;
      }
      p.needsUpdate = true; geo.attributes.color.needsUpdate = true; geo.computeVertexNormals();
    }
    // قطرة ماء (تعرية/ترسيب)
    function droplet() {
      let x = 2 + rnd() * (N * 0.55), y = 2 + rnd() * (N - 4), dx = 0, dy = 0, vel = 1, water = 1, s = 0;
      for (let k = 0; k < 70; k++) {
        const xi = x | 0, yi = y | 0; if (xi < 1 || yi < 1 || xi >= N - 2 || yi >= N - 2) return;
        const i = yi * N + xi, fx = x - xi, fy = y - yi;
        const h00 = H(i), h10 = H(i + 1), h01 = H(i + N), h11 = H(i + N + 1);
        const gx = (h10 - h00) * (1 - fy) + (h11 - h01) * fy, gy = (h01 - h00) * (1 - fx) + (h11 - h10) * fx;
        const hOld = h00 * (1 - fx) * (1 - fy) + h10 * fx * (1 - fy) + h01 * (1 - fx) * fy + h11 * fx * fy;
        dx = dx * 0.3 - gx * 0.7; dy = dy * 0.3 - gy * 0.7; const L = Math.hypot(dx, dy); if (L < 1e-6) return; dx /= L; dy /= L;
        x += dx; y += dy;
        const nx = x | 0, ny = y | 0; if (nx < 1 || ny < 1 || nx >= N - 2 || ny >= N - 2) return;
        const j = ny * N + nx, hNew = H(j), dh = hNew - hOld;
        const inSea = hNew < 0;
        const cap = Math.max(-dh, 0.01) * vel * water * 4 * (inSea ? 0.05 : 1);
        if (s > cap || dh > 0) {
          const dep = dh > 0 ? Math.min(dh, s) : (s - cap) * 0.3;
          if (st.deposit) { s -= dep; sed[i] += dep; } else s -= dep;
        } else if (st.erode) {
          const want = Math.min((cap - s) * 0.3, -dh);
          const fromLoose = Math.min(loose[i], want); loose[i] -= fromLoose;
          const fromSed = Math.min(sed[i], want - fromLoose); sed[i] -= fromSed;
          const fromRock = (want - fromLoose - fromSed) * (1 - hard[i] * 0.85) * 0.25; rock[i] -= fromRock;
          s += fromLoose + fromSed + fromRock;
        }
        vel = Math.sqrt(Math.max(0, vel * vel + (-dh) * 4)); water *= 0.985;
        if (inSea && st.deposit) { sed[j] += s * 0.5; s *= 0.5; if (s < 0.001) return; }
      }
      if (st.deposit) sed[(y | 0) * N + (x | 0)] += s;
    }
    function weather(dt) { // التجوية: يتفتت الصخر المكشوف إلى مفتتات، أسرع في الصخر اللين والمناخ الرطب
      const k = 0.0016 * dt * st.rate * [0.4, 1, 1.6][st.climate];
      for (let i = 0; i < N * N; i++) if (rock[i] > 0.2 && loose[i] < 0.9) { const d = k * (1.2 - hard[i]); rock[i] -= d; loose[i] += d; }
    }
    // جسيمات مطر للمشهد
    const rp = new Float32Array(600 * 3); for (let i = 0; i < 600; i++) rp.set([(Math.random() - .5) * SIZE, Math.random() * 40, (Math.random() - .5) * SIZE], i * 3);
    const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.BufferAttribute(rp, 3));
    const rain = new THREE.Points(rg, new THREE.PointsMaterial({ color: '#8fc4ee', size: 0.15, transparent: true, opacity: 0.6 })); S.add(rain);
    stage.labels.add('البحر', new THREE.Vector3(26, 1, 0), 'sea', 1);
    const tLbl = stage.labels.add('', new THREE.Vector3(-26, 22, -26), 'dir', 0);
    P.h('الزمن المتسارع');
    const yr = P.read([['y', 'زمن مضى (تقريبي)'], ['e', 'متوسط خفض القمم']]);
    P.seg([[0.5, 'بطيء'], [1, 'متوسط'], [3, 'سريع']], 1, v => st.rate = v);
    const r = P.row(); const pb = r.button('أوقف', () => { st.play = !st.play; pb.textContent = st.play ? 'أوقف' : 'شغّل'; }); r.button('ابدأ من جديد', () => { reset(); draw(); }, 'btn small coral');
    P.h('العمليات');
    P.check('تجوية', true, v => st.weather = v, 'التجوية تفتيت الصخور وتحللها في مكانها بفعل الحرارة والماء، دون نقلها. لاحظ اللون البني الفاتح للمفتتات.');
    P.check('تعرية مائية', true, v => st.erode = v, 'التعرية نقل المفتتات بعيدًا بفعل المياه الجارية، فتتعمق الأودية وتنخفض القمم.');
    P.check('ترسيب', true, v => st.deposit = v, 'الترسيب: حين تبطؤ المياه أو تصل إلى البحر تُلقي حمولتها، فتتكون السهول الفيضية والدلتا (اللون الرملي).');
    P.h('المناخ');
    P.seg([[0, 'جاف'], [1, 'معتدل'], [2, 'رطب']], 1, v => st.climate = v, 'كلما زادت الأمطار زادت التجوية الكيميائية والتعرية المائية.');
    P.p('الصخور الأصلب (الرمادي الداكن) تقاوم التعرية أكثر فتبقى بارزة. الأرض هنا افتراضية مبسطة، والزمن تقريبي للتوضيح فقط.', 'note');
    let peak0 = 0; for (let i = 0; i < N * N; i++) peak0 = Math.max(peak0, H(i));
    draw();
    ctx.hint('الزمن يجري: كل ثانية تمثل نحو 10 آلاف سنة. راقب الأودية تتعمق والرواسب الرملية تبني دلتا عند البحر.');
    let acc = 0;
    return {
      update(dt) {
        if (!st.play) return;
        const n = Math.round(260 * st.rate * [0.3, 1, 1.8][st.climate]);
        if (st.erode || st.deposit) for (let k = 0; k < n; k++) droplet();
        if (st.weather) weather(dt);
        st.years += dt * 10000 * st.rate;
        acc += dt; if (acc > 0.08) { acc = 0; draw(); let pk = 0; for (let i = 0; i < N * N; i++) pk = Math.max(pk, H(i)); yr.set('e', ((peak0 - pk) * 60).toFixed(0) + ' م'); }
        const y = st.years; yr.set('y', y >= 1e6 ? (y / 1e6).toFixed(2) + ' مليون سنة' : Math.round(y / 1000) + ' ألف سنة'); tLbl.el.textContent = 'بعد ' + (y >= 1e6 ? (y / 1e6).toFixed(1) + ' مليون سنة' : Math.round(y / 1000) + ' ألف سنة'); tLbl.wpx = 0;
        for (let i = 0; i < 600; i++) { rp[i * 3 + 1] -= dt * 30; if (rp[i * 3 + 1] < 0) rp[i * 3 + 1] = 40; } rg.attributes.position.needsUpdate = true; rain.visible = st.climate > 0;
      }
    };
  }
};
