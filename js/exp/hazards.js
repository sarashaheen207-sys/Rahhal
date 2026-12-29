import * as THREE from 'three';
import { MapView, loadJSON } from '../core/mapview.js';
import { mapControls } from './mapexplore.js';

// براكين نشطة أو حديثة النشاط بمواقعها الحقيقية [الاسم، دائرة العرض، خط الطول]
const VOLC = [['إتنا', 37.75, 14.99], ['فيزوف', 40.82, 14.43], ['سترومبولي', 38.79, 15.21], ['سانتوريني', 36.40, 25.40], ['فوجي', 35.36, 138.73], ['كراكاتوا', -6.10, 105.42], ['ميرابي', -7.54, 110.44], ['بيناتوبو', 15.13, 120.35], ['ماونا لوا', 19.48, -155.61], ['سانت هيلينز', 46.20, -122.18], ['بوبوكاتبتل', 19.02, -98.62], ['كوتوباكسي', -0.68, -78.44], ['فياريكا', -39.42, -71.93], ['هيكلا', 63.98, -19.70], ['كليمنجارو', -3.07, 37.35], ['نيراغونغو', -1.52, 29.25], ['إرتا علي', 13.60, 40.67], ['جبل الكاميرون', 4.20, 9.17], ['دماوند', 35.95, 52.11], ['جبل الطير (اليمن)', 15.55, 41.83], ['حرة رهط (المدينة المنورة)', 23.08, 39.78], ['تامبورا', -8.25, 118.0], ['كليوتشفسكوي', 56.06, 160.64], ['إريبس', -77.53, 167.15], ['تيدي', 28.27, -16.64], ['روابيهو', -39.28, 175.57]];
// زلازل كبرى [الاسم، العرض، الطول، القوة]
const QUAKES = [['تشيلي 1960', -38.24, -73.05, 9.5], ['ألاسكا 1964', 61.02, -147.65, 9.2], ['سومطرة 2004', 3.32, 95.85, 9.1], ['اليابان 2011', 38.30, 142.37, 9.1], ['كامتشاتكا 1952', 52.76, 160.06, 9.0], ['تركيا وسوريا 2023', 37.17, 37.03, 7.8], ['نيبال 2015', 28.23, 84.73, 7.8], ['خليج العقبة 1995', 28.8, 34.8, 7.3], ['هاييتي 2010', 18.45, -72.53, 7.0], ['المغرب (الحوز) 2023', 31.06, -8.39, 6.8], ['الجزائر (بومرداس) 2003', 36.83, 3.65, 6.8], ['فلسطين (أريحا) 1927', 32.0, 35.5, 6.2], ['المغرب (أغادير) 1960', 30.4, -9.6, 5.8]];
// مسارات تقريبية للأعاصير المدارية
const CYCLONES = [['الأطلسي (هاريكين)', [[13, -35], [17, -55], [24, -72], [31, -80], [38, -72]]], ['شمال غرب الهادي (تايفون)', [[12, 150], [16, 138], [21, 128], [28, 124], [34, 130]]], ['خليج البنغال', [[11, 88], [15, 87], [19, 88], [22, 90]]], ['بحر العرب', [[13, 66], [17, 62], [21, 59], [23, 57.5]]], ['جنوب المحيط الهندي', [[-12, 75], [-15, 64], [-19, 55], [-24, 48]]], ['شمال أستراليا', [[-12, 125], [-15, 118], [-19, 114], [-23, 113]]]];

export default {
  async mount(ctx) {
    const { stage, panel: P, hint } = ctx;
    const view = new MapView(stage, 'world', { exag: 25 });
    await view.build(f => ctx.progress('يبني خريطة العالم…', f));
    view.setLayer('lines', false);
    ctx.compass(true); ctx.legend(view.legendHTML());
    const G = { plates: new THREE.Group(), volc: new THREE.Group(), quake: new THREE.Group(), cyc: new THREE.Group(), desert: new THREE.Group() };
    Object.values(G).forEach(g => view.group.add(g));
    const plates = await loadJSON('data/plates.json');
    const segs = [];
    for (const p of plates) for (let i = 0; i < p.c.length - 1; i++) { const [a, b] = [p.c[i], p.c[i + 1]]; if (Math.abs(a[0] - b[0]) > 180) continue; const A = view.toWorld(a[0], a[1], 0.35), B = view.toWorld(b[0], b[1], 0.35); A.y = Math.max(A.y, 0.35); B.y = Math.max(B.y, 0.35); segs.push(A.x, A.y, A.z, B.x, B.y, B.z); }
    const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.Float32BufferAttribute(segs, 3));
    G.plates.add(new THREE.LineSegments(pg, new THREE.LineBasicMaterial({ color: '#ff2a1a' })));
    const coneG = new THREE.ConeGeometry(0.45, 1.3, 10), vm = new THREE.MeshStandardMaterial({ color: '#d2301a', emissive: '#5a0a00' });
    const pickables = [];
    for (const [n, lat, lon] of VOLC) { const m = new THREE.Mesh(coneG, vm); const p = view.toWorld(lon, lat, 0.65); p.y = Math.max(p.y, 0.65); m.position.copy(p); m.userData = { kind: 'volc', n, lat, lon }; G.volc.add(m); pickables.push(m); }
    const rings = [];
    for (const [n, lat, lon, M] of QUAKES) {
      const r = new THREE.Mesh(new THREE.RingGeometry(0.2, 0.42, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffd166', transparent: true, side: THREE.DoubleSide, depthWrite: false }));
      const p = view.toWorld(lon, lat, 0.5); p.y = Math.max(p.y, 0.5); r.position.copy(p); r.userData = { kind: 'quake', n, lat, lon, M, ph: Math.random() * 3 }; G.quake.add(r); rings.push(r);
      const dot = new THREE.Mesh(new THREE.SphereGeometry(0.12 + (M - 5.5) * 0.09, 12, 8), new THREE.MeshBasicMaterial({ color: '#ffb000' })); dot.position.copy(p); dot.userData = r.userData; G.quake.add(dot); pickables.push(dot);
    }
    for (const [n, path] of CYCLONES) {
      const pts = path.map(([lat, lon]) => { const v = view.toWorld(lon, lat, 1.2); v.y = Math.max(v.y, 1.2); return v; });
      const curve = new THREE.CatmullRomCurve3(pts); G.cyc.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 40, 0.18, 6), new THREE.MeshBasicMaterial({ color: '#b04cff' })));
      const end = pts[pts.length - 1], prev = pts[pts.length - 2]; const ar = new THREE.Mesh(new THREE.ConeGeometry(0.5, 1.2, 10), new THREE.MeshBasicMaterial({ color: '#b04cff' })); ar.position.copy(end); ar.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), end.clone().sub(prev).normalize()); G.cyc.add(ar);
      stage.labels.add(n, pts[1].clone().add(new THREE.Vector3(0, 1, 0)), 'tag', 3, { group: 'cyc' });
    }
    // نطاق التصحر في الساحل الإفريقي (تقريبي)
    const dz = view.toWorld(-16, 18), dz2 = view.toWorld(38, 12);
    const band = new THREE.Mesh(new THREE.PlaneGeometry(Math.abs(dz2.x - dz.x), Math.abs(dz2.z - dz.z)).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#c88a2a', transparent: true, opacity: 0.35, depthWrite: false }));
    band.position.set((dz.x + dz2.x) / 2, 1.0, (dz.z + dz2.z) / 2); G.desert.add(band);
    stage.labels.add('نطاق مهدد بالتصحر (الساحل الإفريقي، تقريبي)', band.position.clone().add(new THREE.Vector3(0, 0.6, 0)), 'tag', 2, { group: 'desert' });
    stage.labels.add('صدع البحر الميت التحويلي', view.toWorld(35.5, 31, 1.5), 'tag', 1, { group: 'plates' });
    const lay = { plates: true, volc: true, quake: true, cyc: false, desert: false };
    const apply = () => { for (const k in G) { G[k].visible = lay[k]; stage.labels.setGroup(k, lay[k]); } };
    P.h('طبقات المخاطر');
    P.check('حدود الصفائح التكتونية', true, v => { lay.plates = v; apply(); }, 'معظم الزلازل والبراكين تقع على حدود الصفائح، كحلقة النار حول المحيط الهادي.');
    P.check('البراكين', true, v => { lay.volc = v; apply(); });
    P.check('زلازل كبرى', true, v => { lay.quake = v; apply(); }, 'حجم الدائرة يزداد مع قوة الزلزال.');
    P.check('مسارات الأعاصير المدارية (تقريبية)', false, v => { lay.cyc = v; apply(); }, 'الأعاصير المدارية تنشأ فوق مياه المحيطات الدافئة قرب المدارين وتتحرك غربًا ثم تنحرف نحو القطب.');
    P.check('التصحر', false, v => { lay.desert = v; apply(); }, 'التصحر تدهور الأرض في المناطق الجافة بفعل الجفاف والرعي الجائر وإزالة الغطاء النباتي.');
    apply();
    P.h('انتقل إلى');
    const r = P.row();
    r.button('حلقة النار', () => view.flyTo(150, 10, 55, 0.7, 0), 'btn small');
    r.button('الوطن العربي وصدع البحر الميت', () => view.flyTo(37, 28, 30, 0.8, 0), 'btn small');
    r.button('آيسلندا: حافة وسط الأطلسي', () => view.flyTo(-20, 62, 22, 0.8, 0), 'btn small');
    const info = P.div('', '<p class="note">المس بركانًا أو زلزالًا لمعرفة اسمه.</p>');
    P.p('حدود الصفائح: نموذج PB2002 (Bird 2003). مواقع البراكين والزلازل حقيقية؛ مسارات الأعاصير ونطاق التصحر تمثيل تقريبي.', 'note');
    const el = stage.renderer.domElement; let down;
    const pd = e => down = [e.clientX, e.clientY];
    const pu = e => {
      if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) return;
      const rr = el.getBoundingClientRect(), m = new THREE.Vector2(((e.clientX - rr.left) / rr.width) * 2 - 1, -((e.clientY - rr.top) / rr.height) * 2 + 1);
      const rc = new THREE.Raycaster(); rc.setFromCamera(m, stage.camera);
      const hit = rc.intersectObjects(pickables.filter(o => o.parent.visible))[0]; if (!hit) return;
      const u = hit.object.userData;
      info.innerHTML = u.kind === 'volc' ? `<p style="margin:0"><b style="font-size:18px">بركان ${u.n}</b></p><p class="note">${u.lat.toFixed(2)}°، ${u.lon.toFixed(2)}°</p>` : `<p style="margin:0"><b style="font-size:18px">زلزال ${u.n}</b> · قوة ${u.M}</p><p class="note">${u.lat.toFixed(2)}°، ${u.lon.toFixed(2)}° (موقع تقريبي للمركز)</p>`;
      hint(u.kind === 'volc' ? 'لاحظ قرب هذا البركان من حدود صفيحة أو من بقعة ساخنة.' : 'تقع معظم الزلازل الكبرى في مناطق اندساس الصفائح.');
    };
    el.addEventListener('pointerdown', pd); el.addEventListener('pointerup', pu);
    P.h('أدوات الخريطة');
    const off = await mapControls(ctx, view);
    ctx.hint('الخطوط الحمراء حدود الصفائح. لاحظ كيف تصطف البراكين (المخاريط) والزلازل (الدوائر الصفراء) على امتدادها.');
    return {
      update(dt, t) { for (const r of rings) { const k = ((t + r.userData.ph) % 2.5) / 2.5; r.scale.setScalar(1 + k * (r.userData.M - 5) * 1.4); r.material.opacity = 1 - k; } },
      dispose() { off(); el.removeEventListener('pointerdown', pd); el.removeEventListener('pointerup', pu); }
    };
  }
};
