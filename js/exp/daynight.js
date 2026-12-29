import * as THREE from 'three';
import { Globe, llVec } from '../core/globe.js';
import { sunTimes, subsolar, sunAltitude, hm, solar } from '../core/sun.js';

// الشمس ثابتة في المشهد (يسارًا)، والأرض تدور حول محورها المائل 23.44°. ميل المحور بالنسبة لخط الشمس يتغير مع التاريخ (موقع الأرض في مدارها).
const CITIES = [['القدس', 31.78, 35.23, 2], ['غزة', 31.50, 34.47, 2], ['القاهرة', 30.04, 31.24, 2], ['الرياض', 24.71, 46.68, 3], ['بغداد', 33.31, 44.36, 3], ['الرباط', 34.02, -6.84, 1], ['لندن', 51.51, -0.13, 0], ['موسكو', 55.76, 37.62, 3], ['ريكيافيك', 64.15, -21.94, 0], ['ترومسو (شمال الدائرة القطبية)', 69.65, 18.96, 1], ['كيتو (على خط الاستواء)', -0.18, -78.47, -5], ['سيدني', -33.87, 151.21, 10]];
const MONTHS = ['كانون الثاني', 'شباط', 'آذار', 'نيسان', 'أيار', 'حزيران', 'تموز', 'آب', 'أيلول', 'تشرين الأول', 'تشرين الثاني', 'كانون الأول'];
const EPS = 23.44 * Math.PI / 180;
function dateOf(doy) { const d = new Date(Date.UTC(2025, 0, doy)); return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`; }

export default {
  async mount(ctx) {
    const { stage, panel: P, hint, opts } = ctx, S = stage.scene, sunTimesMode = opts.mode === 'suntimes';
    S.background = new THREE.Color('#030a10');
    const globe = new Globe(stage, { radius: 10, exag: 20 }); await globe.build('physical');
    globe.addLatLine(0, '#ff6b5a'); globe.addLatLine(23.44, '#ffd166'); globe.addLatLine(-23.44, '#ffd166'); globe.addLatLine(66.56, '#9fd8ef'); globe.addLatLine(-66.56, '#9fd8ef');
    // الشمس الثابتة
    const sunDir = new THREE.Vector3(-1, 0, 0);
    const sunMesh = new THREE.Mesh(new THREE.SphereGeometry(7, 32, 20), new THREE.MeshBasicMaterial({ color: '#ffd166' })); sunMesh.position.set(-70, 0, 0); S.add(sunMesh);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'), gr = x.createRadialGradient(64, 64, 10, 64, 64, 64); gr.addColorStop(0, 'rgba(255,220,120,1)'); gr.addColorStop(1, 'rgba(255,180,60,0)'); x.fillStyle = gr; x.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c); })(), transparent: true, depthWrite: false })); glow.scale.set(40, 40, 1); glow.position.copy(sunMesh.position); S.add(glow);
    const light = new THREE.DirectionalLight('#fff6e8', 3.2); light.position.copy(sunDir).multiplyScalar(-1).multiplyScalar(-50); S.add(light); light.position.set(-50, 0, 0);
    S.add(new THREE.AmbientLight('#203040', 0.22));
    // أشعة الشمس المتوازية
    const rays = new THREE.Group(); for (let i = -2; i <= 2; i++) for (let j = -1; j <= 1; j++) { const l = new THREE.ArrowHelper(new THREE.Vector3(1, 0, 0), new THREE.Vector3(-58, i * 4, j * 6), 30, 0xffd166, 1.4, 0.8); rays.add(l); } S.add(rays);
    // دائرة الفجر والشفق (حدّ الضوء والظل) ثابتة في الفضاء
    const term = new THREE.Mesh(new THREE.TorusGeometry(10.25, 0.06, 6, 120), new THREE.MeshBasicMaterial({ color: '#ffb46b' })); term.rotation.y = Math.PI / 2; S.add(term);
    stage.labels.add('الشمس (ثابتة)', new THREE.Vector3(-70, 10, 0), 'tag', 0);
    stage.labels.add('نهار', new THREE.Vector3(-8, 12, 0), 'dir', 0); stage.labels.add('ليل', new THREE.Vector3(9, 12, 0), 'tag', 0);
    // محور الدوران
    const axis = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 26, 8), new THREE.MeshBasicMaterial({ color: '#cfe8ff' })); globe.group.add(axis);
    const pin = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.8, 12), new THREE.MeshStandardMaterial({ color: '#ff3b2a', emissive: '#550000' })); globe.spin.add(pin);
    let city = CITIES[0];
    const pinLbl = stage.labels.add(city[0], () => globe.world(city[1], city[2], 0.09), 'tag', 0, { facing: () => globe.normal(city[1], city[2]) });
    stage.camera.position.set(-18, 10, 34); stage.controls.target.set(-3, 0, 0); stage.controls.minDistance = 16; stage.controls.maxDistance = 140;

    const st = { doy: 80, utc: 6, speed: 1, play: true };
    P.h('اختر مكانًا');
    const sel = document.createElement('select'); sel.id = 'citySel'; sel.style.cssText = 'width:100%;min-height:44px;border-radius:10px;background:#f3ead7;color:#1d2a2c;border:0;padding:0 10px;font-size:16px';
    sel.innerHTML = CITIES.map((c, i) => `<option value="${i}">${c[0]}</option>`).join(''); P.el.appendChild(sel);
    sel.onchange = () => { city = CITIES[+sel.value]; placePin(); pinLbl.el.textContent = city[0]; pinLbl.wpx = 0; const t = sunTimes(city[1], city[2], st.doy, city[3]); hint(t.polar ? (t.polar === 'day' ? 'شمس منتصف الليل: في هذا التاريخ لا تغيب الشمس هنا لأن القطب مائل نحوها.' : 'ليل قطبي: لا تشرق الشمس هنا في هذا التاريخ.') : `في ${city[0]} يطول النهار ${hm(t.len)} ساعة في هذا التاريخ.`); };
    P.h('التاريخ');
    const dS = P.slider('اليوم من السنة', 1, 365, 1, st.doy, v => dateOf(v), v => { st.doy = v; }, v => { const d = solar(v).decl * 180 / Math.PI; return Math.abs(d) < 1.5 ? 'اعتدال: الشمس عمودية على خط الاستواء، والليل يساوي النهار تقريبًا في كل مكان.' : d > 0 ? 'النصف الشمالي مائل نحو الشمس: نهاره أطول وشمسه أعلى (صيف شمالي).' : 'النصف الشمالي مائل بعيدًا عن الشمس: نهاره أقصر (شتاء شمالي).'; });
    const quick = P.row(); [['21 آذار', 80], ['21 حزيران', 172], ['23 أيلول', 266], ['21 كانون الأول', 355]].forEach(([t, d]) => quick.button(t, () => { st.doy = d; dS.set(d); }));
    P.h('الوقت');
    const tS = P.slider('الساعة المحلية في المكان المختار', 0, 23.98, 0.02, 0, v => hm(v), (v, u) => { if (u) { st.utc = ((v - city[3]) % 24 + 24) % 24; } }, 'حين تدور الأرض من الغرب إلى الشرق يدخل المكان إلى جهة الشمس فيكون الشروق، ويخرج منها فيكون الغروب.');
    P.seg([[0, 'إيقاف'], [1, 'ساعة/ث'], [4, '4 ساعات/ث']], 1, v => st.speed = v);
    const rd = P.read([['state', 'الحالة الآن'], ['alt', 'ارتفاع الشمس'], ['rise', 'الشروق'], ['set', 'الغروب'], ['len', 'طول النهار'], ['noon', 'ارتفاع الشمس ظهرًا']]);
    const dayBar = P.div('svgbox');
    let cmpBars = null;
    if (sunTimesMode) { P.h('قارن طول النهار في هذا التاريخ'); cmpBars = P.bars([]); P.h('زاوية الشمس ظهرًا (تحدد شدة الإشعاع)'); var altBars = P.bars([]); }
    P.p('حساب فلكي مبسط (معادلات NOAA): الأوقات بالتوقيت الرسمي الشتوي لكل مدينة دون التوقيت الصيفي، والخطأ نحو دقيقة أو دقيقتين.', 'note');

    function placePin() { const p = llVec(city[1], city[2], 10.42); pin.position.copy(p); pin.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), p.clone().normalize()); }
    placePin();
    const qT = new THREE.Quaternion(), qS = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0);
    let lastDoy = -1, lastState = '';
    function orient() {
      const th = 2 * Math.PI * (st.doy - 172) / 365.25;
      const A = new THREE.Vector3(-Math.sin(EPS) * Math.cos(th), Math.cos(EPS), -Math.sin(EPS) * Math.sin(th)).normalize();
      qT.setFromUnitVectors(Y, A);
      const ss = subsolar(st.doy, st.utc);
      const v = sunDir.clone().applyQuaternion(qT.clone().invert());
      const lonT = Math.atan2(-v.z, v.x);
      const phi = lonT - ss.lon * Math.PI / 180;
      qS.setFromAxisAngle(Y, phi);
      globe.spin.quaternion.copy(qT).multiply(qS);
      axis.quaternion.copy(qT);
    }
    function daySVG(t, local) {
      const W = Math.max(240, dayBar.clientWidth || 320), H = 46, x = h => h / 24 * W;
      let seg = '';
      if (t.polar === 'day') seg = `<rect x="0" y="10" width="${W}" height="18" fill="#ffd166"/>`;
      else if (t.polar === 'night') seg = `<rect x="0" y="10" width="${W}" height="18" fill="#1b2a44"/>`;
      else seg = `<rect x="0" y="10" width="${W}" height="18" fill="#1b2a44"/><rect x="${x(t.rise)}" y="10" width="${x(t.set) - x(t.rise)}" height="18" fill="#ffd166"/>`;
      return `<svg viewBox="0 0 ${W} ${H}" style="direction:ltr">${seg}${[0, 6, 12, 18, 24].map(h => `<text x="${Math.min(W - 10, Math.max(8, x(h)))}" y="42" font-size="10" text-anchor="middle" fill="#333">${h}:00</text>`).join('')}<line x1="${x(local)}" x2="${x(local)}" y1="4" y2="32" stroke="#ff3b2a" stroke-width="3"/></svg>`;
    }
    ctx.hint(sunTimesMode ? 'اختر مدينة وتاريخًا: الشروق والغروب يُحسبان لموقعها، والأرض تدور أمام شمس ثابتة.' : 'الشمس ثابتة على اليسار، والأرض تدور حول محورها. راقب المدينة الحمراء وهي تدخل النهار وتخرج منه.');
    return {
      update(dt) {
        st.utc = (st.utc + dt * st.speed) % 24;
        orient();
        const local = ((st.utc + city[3]) % 24 + 24) % 24; tS.set(local);
        const t = sunTimes(city[1], city[2], st.doy, city[3]), alt = sunAltitude(city[1], city[2], st.doy, st.utc);
        const state = alt > 6 ? 'نهار' : alt > -0.83 ? (local < 12 ? 'شروق' : 'غروب') : alt > -6 ? (local < 12 ? 'فجر' : 'شفق') : 'ليل';
        rd.set('state', state); rd.set('alt', alt.toFixed(0) + '°'); rd.set('rise', t.polar ? (t.polar === 'day' ? 'لا تغيب' : 'لا تشرق') : hm(t.rise)); rd.set('set', t.polar ? '—' : hm(t.set));
        rd.set('len', t.polar === 'day' ? '24:00' : t.polar === 'night' ? '00:00' : hm(t.len)); rd.set('noon', Math.max(0, 90 - Math.abs(city[1] - t.decl)).toFixed(0) + '°');
        if (state !== lastState && st.speed && (state === 'شروق' || state === 'غروب')) hint(state === 'شروق' ? `شروق في ${city[0]}: دوران الأرض نحو الشرق أدخل المدينة إلى الجهة المقابلة للشمس.` : `غروب في ${city[0]}: دوران الأرض أخرج المدينة من الجهة المضاءة.`);
        lastState = state;
        if (Math.floor(st.utc * 10) !== this._u || lastDoy !== st.doy) { this._u = Math.floor(st.utc * 10); dayBar.innerHTML = daySVG(t, local); }
        if (cmpBars && lastDoy !== st.doy) {
          const rows = CITIES.filter((c, i) => [0, 3, 6, 9, 10, 11].includes(i)).map(c => { const r = sunTimes(c[1], c[2], st.doy, c[3]); const len = r.polar === 'day' ? 24 : r.polar === 'night' ? 0 : r.len; return [c[0].split(' ')[0], len / 24, hm(len), '#ffd166']; });
          cmpBars.draw(rows);
          altBars.draw(CITIES.filter((c, i) => [0, 3, 6, 9, 10, 11].includes(i)).map(c => { const a = Math.max(0, 90 - Math.abs(c[1] - solar(st.doy).decl * 180 / Math.PI)); return [c[0].split(' ')[0], a / 90, a.toFixed(0) + '°', '#ff8a5a']; }));
        }
        lastDoy = st.doy;
      }
    };
  }
};
