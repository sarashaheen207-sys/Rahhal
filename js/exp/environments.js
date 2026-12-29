import * as THREE from 'three';
import { Globe, llVec } from '../core/globe.js';

// قيم تقريبية لمعدلات محطات ممثلة (لغرض المقارنة فقط)
const ENV = {
  tropical: { name: 'الغابة الاستوائية', zone: 'بيئة حارة', lat: -3.1, lon: -60, st: 'ماناوس، حوض الأمازون', T: 27, rain: 2300, plants: 1, water: 1, sky: '#bfe0c8', ground: '#3f6b2e',
    act: 'جمع الثمار وصيد الأسماك والتنقل بالقوارب في الأنهار، وقطع الأخشاب.', note: 'حرارة مرتفعة طوال العام وأمطار يومية تقريبًا؛ أشجار عالية دائمة الخضرة متشابكة في طبقات.' },
  desert: { name: 'الصحراء الحارة', zone: 'بيئة حارة', lat: 27.2, lon: 2.5, st: 'عين صالح، الصحراء الكبرى', T: 25, rain: 15, plants: 0.06, water: 0.05, sky: '#f4d9a8', ground: '#d9b06a',
    act: 'الرعي والتنقل بالإبل، والزراعة في الواحات حول الآبار والعيون.', note: 'أمطار نادرة جدًا، ومدى حراري يومي كبير: نهار حار وليل بارد. النبات متباعد حول مصادر الماء.' },
  polar: { name: 'البيئة القطبية', zone: 'بيئة باردة', lat: 71.3, lon: -156.8, st: 'أوتكياغفيك، ألاسكا', T: -11, rain: 120, plants: 0.02, water: 0.3, sky: '#d8e6f0', ground: '#f4f8fb',
    act: 'صيد الأسماك والفقمات، والتنقل بالزلاجات، ومساكن تحمي من البرد.', note: 'برد شديد معظم العام، والماء متجمد ثلجًا وجليدًا؛ لا أشجار، ونبات قصير في صيف قصير.' },
  med: { name: 'البيئة المتوسطية', zone: 'بيئة معتدلة', lat: 31.78, lon: 35.2, st: 'القدس، فلسطين', T: 17, rain: 550, plants: 0.55, water: 0.45, sky: '#bcdcf2', ground: '#8a9a52',
    act: 'زراعة الزيتون والعنب والحمضيات على المدرجات، والرعي، والسياحة.', note: 'صيف حار جاف وشتاء معتدل ماطر. أشجار دائمة الخضرة تتحمل الجفاف كالزيتون والصنوبر.' }
};
const rnd = (a, b) => a + Math.random() * (b - a);

function diorama(key, season) {
  const E = ENV[key], g = new THREE.Group(), R = 26;
  const summer = season === 'summer';
  const hf = (x, z) => key === 'desert' ? 1.4 * Math.sin(x * 0.35 + z * 0.12) * Math.sin(z * 0.2) + 0.8 * Math.sin(x * 0.12) : key === 'med' ? Math.max(0, (x + 4) * 0.35) + 0.6 * Math.sin(z * 0.4) : key === 'polar' ? 0.3 * Math.sin(x * 0.3) * Math.cos(z * 0.2) : 0.4 * Math.sin(x * 0.3) * Math.cos(z * 0.25);
  const plane = new THREE.PlaneGeometry(2 * R, 2 * R, 90, 90); plane.rotateX(-Math.PI / 2);
  const p = plane.attributes.position, col = new Float32Array(p.count * 3), base = new THREE.Color(key === 'med' && summer ? '#b4a467' : E.ground);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), r = Math.hypot(x, z); let y = r > R ? -3 : hf(x, z);
    if (key === 'med' && x < -10) y = -0.4; // البحر
    if (key === 'polar' && x < -8) y = -0.3;
    if (key === 'med' && x > -4) y = Math.round(y / 0.8) * 0.8 + 0.1 * Math.sin(z); // مدرجات
    p.setY(i, y); const c = base.clone().offsetHSL(0, 0, (Math.random() - 0.5) * 0.05 + y * 0.01); col.set([c.r, c.g, c.b], i * 3);
  }
  plane.setAttribute('color', new THREE.BufferAttribute(col, 3)); plane.computeVertexNormals();
  const ground = new THREE.Mesh(plane, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 })); g.add(ground);
  const water = (w, d, x, z, c = '#2f78a8') => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: c, roughness: 0.2, metalness: 0.1, transparent: true, opacity: 0.9 })); m.position.set(x, 0.02, z); g.add(m); return m; };
  const trunkM = new THREE.MeshStandardMaterial({ color: '#5a3d24' });
  const tree = (x, z, h, crown, color, n = 3) => { const y = hf(x, z); const t = new THREE.Mesh(new THREE.CylinderGeometry(0.12 * h / 3, 0.2 * h / 3, h, 6), trunkM); t.position.set(x, y + h / 2, z); g.add(t); const cm = new THREE.MeshStandardMaterial({ color, roughness: 0.9 }); for (let k = 0; k < n; k++) { const s = new THREE.Mesh(new THREE.IcosahedronGeometry(crown * rnd(0.7, 1), 1), cm); s.position.set(x + rnd(-0.6, 0.6) * crown, y + h + rnd(-0.3, 0.5) * crown, z + rnd(-0.6, 0.6) * crown); g.add(s); } };
  const box = (x, z, w, h, d, c, roof) => { const y = hf(x, z); const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color: c })); b.position.set(x, y + h / 2, z); g.add(b); if (roof) { const r = new THREE.Mesh(new THREE.ConeGeometry(w * 0.8, h * 0.6, 4), new THREE.MeshStandardMaterial({ color: roof })); r.rotation.y = Math.PI / 4; r.position.set(x, y + h + h * 0.3, z); g.add(r); } return b; };
  const labels = [];
  const L = (t, x, y, z) => labels.push([t, new THREE.Vector3(x, y, z)]);
  let fx = null;
  if (key === 'tropical') {
    water(5, 2 * R, -4, 0, '#6b8a4a'); // نهر عكر
    for (let i = 0; i < 160; i++) { const x = rnd(-R, R), z = rnd(-R, R); if (Math.hypot(x, z) > R - 1 || Math.abs(x + 4) < 3.5) continue; tree(x, z, rnd(4, 9), rnd(1.2, 2.2), ['#1f5a2e', '#2d6e35', '#174a26'][i % 3], 3); }
    box(-0.5, 6, 2, 1.2, 2, '#8a6a3a', '#6b4a22'); const boat = box(-4, -3, 0.7, 0.3, 2.6, '#6b4a22'); boat.position.y = 0.15;
    L('أشجار دائمة الخضرة في طبقات', 6, 10, -6); L('نهر غزير', -4, 1.5, 12); L('مسكن ونشاط بشري', -0.5, 3.5, 6);
    fx = { rain: 1 };
  } else if (key === 'desert') {
    water(3, 3, 6, 4, '#3a8fb0');
    for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI * 2, x = 6 + Math.cos(a) * rnd(2.5, 4), z = 4 + Math.sin(a) * rnd(2.5, 4); tree(x, z, rnd(3, 4.5), 1.1, '#4f7a2a', 1); }
    for (let i = 0; i < 6; i++) { const x = rnd(-20, 20), z = rnd(-20, 20); if (Math.hypot(x - 6, z - 4) < 6) continue; const s = new THREE.Mesh(new THREE.IcosahedronGeometry(0.35, 0), new THREE.MeshStandardMaterial({ color: '#7a7a3a' })); s.position.set(x, hf(x, z) + 0.2, z); g.add(s); }
    const tent = new THREE.Mesh(new THREE.ConeGeometry(1.6, 1.4, 4), new THREE.MeshStandardMaterial({ color: '#3a2a22' })); tent.position.set(1, hf(1, 8) + 0.7, 8); g.add(tent);
    L('كثبان رملية', -12, 4, -8); L('واحة حول الماء', 6, 6, 4); L('نبات متباعد', -6, 2, 12);
    fx = { heat: 1 };
  } else if (key === 'polar') {
    water(18, 2 * R, -17, 0, '#1d4a6a');
    for (let i = 0; i < 10; i++) { const f = new THREE.Mesh(new THREE.CylinderGeometry(rnd(1, 2.5), rnd(1, 2.5), 0.4, 7), new THREE.MeshStandardMaterial({ color: '#eef6fb' })); f.position.set(rnd(-24, -10), 0.15, rnd(-20, 20)); g.add(f); }
    const ig = new THREE.Mesh(new THREE.SphereGeometry(1.6, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.6 })); ig.position.set(4, hf(4, 4), 4); g.add(ig);
    const sled = box(7, 2, 0.8, 0.25, 2.2, '#6b4a22');
    L('غطاء جليدي ولا أشجار', 8, 3, -8); L('بحر تطفو فيه كتل الجليد', -16, 2, 10); L('مسكن يحمي من البرد', 4, 3.5, 4);
    fx = { snow: summer ? 0.15 : 1 };
  } else {
    water(16, 2 * R, -18, 0, '#2f78a8');
    for (let i = 0; i < 60; i++) { const x = rnd(-2, R), z = rnd(-R, R); if (Math.hypot(x, z) > R - 1) continue; tree(x, z, rnd(1.6, 2.6), rnd(0.9, 1.3), summer ? '#7d8a5a' : '#6f8a4a', 2); }
    for (let i = 0; i < 8; i++) { const x = rnd(-8, -2), z = rnd(-16, 16); box(x, z, rnd(1.4, 2.2), rnd(1.2, 2), rnd(1.4, 2.2), '#e6dcc4'); }
    for (let i = 0; i < 8; i++) { const x = rnd(8, 22), z = rnd(-14, 14); const s = new THREE.Mesh(new THREE.ConeGeometry(0.6, 3.6, 8), new THREE.MeshStandardMaterial({ color: '#2e5a30' })); s.position.set(x, hf(x, z) + 1.8, z); g.add(s); }
    L('مدرجات وأشجار زيتون', 10, 7, 6); L('بيوت من الحجر', -5, 4, -8); L('البحر المتوسط', -18, 1.5, 8);
    fx = { rain: summer ? 0 : 0.45 };
  }
  return { g, labels, fx, E };
}

export default {
  async mount(ctx) {
    const { stage, panel: P, hint } = ctx, S = stage.scene;
    S.background = new THREE.Color('#06141b');
    const globe = new Globe(stage, { radius: 10, exag: 30 }); await globe.build('physical');
    const sunL = new THREE.DirectionalLight('#fff', 2.3); sunL.position.set(-20, 14, 30); S.add(sunL); const amb = new THREE.AmbientLight('#a8c8e0', 0.75); S.add(amb);
    globe.addLatLine(23.44, '#ffd166'); globe.addLatLine(-23.44, '#ffd166'); globe.addLatLine(66.56, '#9fd8ef'); globe.addLatLine(-66.56, '#9fd8ef'); globe.addLatLine(0, '#ff6b5a');
    const pins = [];
    for (const [k, e] of Object.entries(ENV)) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.35, 16, 12), new THREE.MeshStandardMaterial({ color: '#ff6b5a', emissive: '#7a1a10' }));
      m.position.copy(llVec(e.lat, e.lon, 10.4)); m.userData.k = k; globe.spin.add(m); pins.push(m);
      globe.label(e.name, e.lat, e.lon, 'tag', 0);
    }
    globe.spin.rotation.y = -(10 + 90) * Math.PI / 180; stage.camera.position.set(0, 10, 34); stage.controls.enablePan = false;
    let world = null, mode = 'globe', season = 'winter', curKey = null, parts = null, lbls = [];
    P.h('اختر بيئة');
    const seg = P.seg(Object.entries(ENV).map(([k, e]) => [k, e.name]), null, k => enter(k));
    const info = P.div('', '<p class="note">المس إحدى العلامات الحمراء على الكرة، أو اختر من الأزرار، لتنزل إلى داخل البيئة.</p>');
    P.h('الفصل');
    P.seg([['winter', 'شتاء'], ['summer', 'صيف']], season, s => { season = s; if (curKey) enter(curKey, true); }, 'في البيئة المتوسطية يهطل المطر شتاءً ويجف الصيف؛ وفي القطبية يطول النهار صيفًا ويطول الليل شتاءً.');
    P.h('قارن البيئات');
    const cmp = Object.entries(ENV);
    P.p('متوسط الحرارة السنوي (°س)', 'note'); P.bars(cmp.map(([k, e]) => [e.name, (e.T + 15) / 45, e.T + '°', e.T < 0 ? '#9fd8ef' : e.T > 22 ? '#ff8a5a' : '#63c7b2']));
    P.p('الأمطار السنوية (مم)', 'note'); P.bars(cmp.map(([k, e]) => [e.name, e.rain / 2300, String(e.rain), '#4aa3e0']));
    P.p('كثافة النبات', 'note'); P.bars(cmp.map(([k, e]) => [e.name, e.plants, e.plants > 0.8 ? 'كثيفة' : e.plants > 0.4 ? 'متوسطة' : 'قليلة', '#63c7b2']));
    P.p('قيم تقريبية لمحطات ممثلة (ماناوس، عين صالح، أوتكياغفيك، القدس) لغرض المقارنة؛ ليست قياسات حية.', 'note');
    const back = P.button('العودة إلى الكرة الأرضية', () => leave(), 'btn small'); back.hidden = true;

    function enter(k, keepCam) {
      curKey = k; seg.set(k); const e = ENV[k];
      if (world) { S.remove(world); lbls.forEach(l => stage.labels.remove(l)); lbls = []; }
      const d = diorama(k, season); world = d.g; parts = d; S.add(world);
      globe.group.visible = false; globe.stage.labels.items.forEach(it => { if (!lbls.includes(it)) it.show = false; });
      lbls = d.labels.map(([t, v]) => stage.labels.add(t, v, 'tag', 1));
      S.background = new THREE.Color(e.sky); S.fog = new THREE.Fog(e.sky, 30, k === 'tropical' ? 70 : 110);
      sunL.position.set(-20, k === 'polar' ? (season === 'summer' ? 8 : 3) : 30, 20); sunL.intensity = k === 'polar' && season === 'winter' ? 0.6 : 2.4; amb.intensity = 0.8;
      stage.controls.maxPolarAngle = Math.PI * 0.48; stage.controls.minDistance = 6; stage.controls.maxDistance = 70;
      if (!keepCam) { stage.camera.position.set(24, 14, 28); stage.controls.target.set(0, 2, 0); }
      mode = 'scene'; back.hidden = false;
      info.innerHTML = `<p style="margin:0"><b style="font-size:20px">${e.name}</b> · ${e.zone}</p><p style="margin:4px 0;font-size:14px">${e.note}</p><p style="margin:4px 0;font-size:14px"><b>النشاط البشري:</b> ${e.act}</p><p class="note">محطة ممثلة: ${e.st}</p>`;
      hint(e.note.split('؛')[0] + '.');
      makeFx(d.fx);
    }
    let fxObj = null, fxV = null;
    function makeFx(fx) {
      if (fxObj) { S.remove(fxObj); fxObj = null; }
      const amt = fx.rain || fx.snow || 0; if (!amt) return;
      const n = Math.round(1500 * amt), a = new Float32Array(n * 3); fxV = new Float32Array(n);
      for (let i = 0; i < n; i++) { a.set([rnd(-26, 26), rnd(0, 30), rnd(-26, 26)], i * 3); fxV[i] = fx.snow ? rnd(1, 2) : rnd(14, 20); }
      const gm = new THREE.BufferGeometry(); gm.setAttribute('position', new THREE.BufferAttribute(a, 3));
      fxObj = new THREE.Points(gm, new THREE.PointsMaterial({ color: fx.snow ? '#ffffff' : '#9cc8ee', size: fx.snow ? 0.25 : 0.12, transparent: true, opacity: 0.8 })); fxObj.userData.snow = !!fx.snow; S.add(fxObj);
    }
    function leave() {
      if (world) { S.remove(world); world = null; } if (fxObj) { S.remove(fxObj); fxObj = null; } lbls.forEach(l => stage.labels.remove(l)); lbls = [];
      globe.group.visible = true; stage.labels.items.forEach(it => it.show = true);
      S.background = new THREE.Color('#06141b'); S.fog = null; sunL.position.set(-20, 14, 30); sunL.intensity = 2.3;
      stage.controls.maxPolarAngle = Math.PI; stage.controls.minDistance = 13; stage.controls.maxDistance = 60; stage.controls.target.set(0, 0, 0);
      stage.camera.position.set(0, 10, 34); mode = 'globe'; back.hidden = true; curKey = null; seg.set(null);
    }
    const el = stage.renderer.domElement; let down;
    const pd = e => down = [e.clientX, e.clientY];
    const pu = e => {
      if (mode !== 'globe' || !down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) return;
      const r = el.getBoundingClientRect(), m = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      const rc = new THREE.Raycaster(); rc.setFromCamera(m, stage.camera); rc.params.Points = {}; const hit = rc.intersectObjects(pins)[0];
      if (hit) { const k = hit.object.userData.k; stage.fly(hit.object.getWorldPosition(new THREE.Vector3()).multiplyScalar(1.6), new THREE.Vector3(), 1.0, () => enter(k)); }
    };
    el.addEventListener('pointerdown', pd); el.addEventListener('pointerup', pu);
    ctx.hint('المس علامة حمراء على الكرة لتنزل إلى بيئتها.');
    return {
      update(dt, t) {
        if (mode === 'globe') globe.spin.rotation.y += dt * 0.08;
        if (fxObj) { const a = fxObj.geometry.attributes.position.array; for (let i = 0; i < fxV.length; i++) { a[i * 3 + 1] -= fxV[i] * dt; if (fxObj.userData.snow) a[i * 3] += Math.sin(t + i) * 0.5 * dt; if (a[i * 3 + 1] < 0) a[i * 3 + 1] = 30; } fxObj.geometry.attributes.position.needsUpdate = true; }
      },
      dispose() { el.removeEventListener('pointerdown', pd); el.removeEventListener('pointerup', pu); }
    };
  }
};
