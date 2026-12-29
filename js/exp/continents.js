import * as THREE from 'three';
import { Globe, CONT_COLORS, llVec } from '../core/globe.js';
import { PLACES, LINES } from '../data/places.js';
import { rgbCss } from '../core/geo.js';

// مساحات تقريبية (مليون كم²) ومواقع نسبية للقارات
const CONT = {
  'آسيا': [44.6, 'أكبر القارات مساحة. يقع معظمها شمال خط الاستواء وشرق خط غرينتش، ويحدها المحيط المتجمد الشمالي شمالًا والهندي جنوبًا والهادي شرقًا.'],
  'إفريقيا': [30.4, 'يقطعها خط الاستواء في وسطها تقريبًا، ويمر بها خط غرينتش ومدارا السرطان والجدي. يحدها البحر المتوسط شمالًا والمحيط الأطلسي غربًا والهندي شرقًا.'],
  'أمريكا الشمالية': [24.7, 'تقع شمال خط الاستواء وغرب خط غرينتش، بين المحيط الأطلسي شرقًا والهادي غربًا.'],
  'أمريكا الجنوبية': [17.8, 'يقع معظمها جنوب خط الاستواء وغرب خط غرينتش، بين المحيطين الأطلسي والهادي.'],
  'القارة القطبية الجنوبية': [14.2, 'تحيط بالقطب الجنوبي، يغطيها الجليد، ولا يسكنها بشر بشكل دائم.'],
  'أوروبا': [10.2, 'تقع شمال خط الاستواء، ويمر بها خط غرينتش. يفصلها البحر المتوسط عن إفريقيا وتتصل بآسيا برًا.'],
  'أوقيانوسيا': [8.5, 'أصغر القارات، تضم أستراليا وجزرًا كثيرة في المحيط الهادي، ويقع معظمها جنوب خط الاستواء.']
};
function oceanAt(lon, lat) {
  if (lat > 66) return 'المحيط المتجمد الشمالي'; if (lat < -60) return 'المحيط المتجمد الجنوبي';
  if (lon > 20 && lon < 120 && lat < 25) return 'المحيط الهندي';
  if ((lon > -70 && lon < 20) || (lon > -100 && lon <= -70 && lat > 8)) return 'المحيط الأطلسي';
  return 'المحيط الهادي';
}

export default {
  async mount(ctx) {
    const { stage, panel: P, hint } = ctx;
    stage.scene.background = new THREE.Color('#06141b');
    const globe = new Globe(stage, { radius: 10, exag: 30 });
    await globe.build('continents');
    const sun = new THREE.DirectionalLight('#fff6ea', 2.3); sun.position.set(-20, 14, 30); stage.scene.add(sun, new THREE.AmbientLight('#a8c8e0', 0.75));
    const lines = {};
    LINES.forEach(l => { lines[l.name] = globe.addLatLine(l.lat, l.color); });
    lines['خط غرينتش'] = globe.addLonLine(0, '#ff6b5a');
    const lineLabels = [...LINES.map(l => globe.label(l.name, l.lat, -25, 'tag', 1, 'lines')), globe.label('خط غرينتش', 30, 0, 'tag', 1, 'lines')];
    for (const [t, lon, lat, k, pr] of PLACES.world) if (k === 'cont' || k === 'ocean') globe.label(t, lat, lon, k, pr);
    globe.label('القطب الشمالي', 90, 0, 'dir', 0, 'dirs'); globe.label('القطب الجنوبي', -90, 0, 'dir', 0, 'dirs');
    // علامة فلسطين
    const pin = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.6, 12), new THREE.MeshStandardMaterial({ color: '#ff3b2a', emissive: '#5a0000' }));
    const pp = llVec(31.9, 35.2, 10.32); pin.position.copy(pp); pin.lookAt(pp.clone().multiplyScalar(2)); pin.rotateX(-Math.PI / 2); globe.spin.add(pin);
    globe.label('فلسطين', 31.9, 35.2, 'tag', 0, 'names');
    stage.controls.enablePan = false; stage.controls.minDistance = 13; stage.controls.maxDistance = 60;
    stage.camera.position.set(0, 8, 34);
    let spinOn = true; globe.spin.rotation.y = -0.7;

    P.h('ما يظهر على الكرة');
    P.seg([['continents', 'القارات'], ['physical', 'التضاريس']], 'continents', m => { globe.paint(m, { focus }); }, '');
    P.check('خط الاستواء ودوائر العرض الرئيسة', true, v => { LINES.forEach(l => lines[l.name].visible = v); stage.labels.setGroup('lines', v); }, 'خط الاستواء دائرة العرض صفر؛ يقسم الأرض إلى نصفين شمالي وجنوبي.');
    P.check('خط غرينتش', true, v => { lines['خط غرينتش'].visible = v; }, 'خط غرينتش خط الطول صفر؛ يقسم الأرض إلى نصفين شرقي وغربي.');
    P.check('أسماء القارات والمحيطات', true, v => stage.labels.setGroup('names', v));
    P.check('القطبان', true, v => stage.labels.setGroup('dirs', v));
    const r = P.row();
    const sb = r.button('أوقف الدوران', () => { spinOn = !spinOn; sb.textContent = spinOn ? 'أوقف الدوران' : 'شغّل الدوران'; });
    r.button('أين فلسطين؟', () => { spinOn = false; sb.textContent = 'شغّل الدوران'; turnTo(31.9, 35.2); hint('فلسطين في قارة آسيا: شمال خط الاستواء وشرق خط غرينتش، على الساحل الشرقي للبحر المتوسط.'); }, 'btn small coral');
    P.h('القارة أو المحيط الذي لمسته');
    const card = P.div('', '<p class="note">المس قارة أو محيطًا على الكرة.</p>');
    P.h('مساحات القارات (مليون كم²، تقريبية)');
    const bars = P.bars(Object.entries(CONT).sort((a, b) => b[1][0] - a[1][0]).map(([n, [a]]) => [n, a / 44.6, a.toFixed(1), rgbCss(CONT_COLORS[n])]));
    let focus = null, tgt = null;
    function turnTo(lat, lon) {
      // الكاميرا على +Z تقابل خط الطول −90° في إطار الكرة، فندير الكرة حول محورها حتى يقابلنا خط الطول المطلوب
      const want = -(lon + 90) * Math.PI / 180, cur = globe.spin.rotation.y;
      let d = (want - cur) % (2 * Math.PI); if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI;
      tgt = { y: cur + d }; stage.fly(new THREE.Vector3(0, 34 * Math.sin(lat * Math.PI / 180), 34 * Math.cos(lat * Math.PI / 180)), new THREE.Vector3(), 1.4); }
    const el = stage.renderer.domElement; let down;
    const pd = e => down = [e.clientX, e.clientY];
    const pu = e => {
      if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) return;
      const hit = globe.pick(e); if (!hit) return;
      const c = globe.countryAt(hit.lon, hit.lat);
      if (c && CONT[c.cont]) {
        focus = c.cont; globe.paint(globe.mode, { focus });
        card.innerHTML = `<p style="margin:0"><b style="font-size:20px;color:${rgbCss(CONT_COLORS[c.cont])}">${c.cont}</b> · لمستَ ${c.name}</p><p style="margin:4px 0 0;font-size:14px">${CONT[c.cont][1]}</p>`;
        hint(`${c.cont}: ${hit.lat >= 0 ? 'هذه النقطة شمال' : 'هذه النقطة جنوب'} خط الاستواء، و${hit.lon >= 0 ? 'شرق' : 'غرب'} خط غرينتش.`);
      } else {
        focus = null; globe.paint(globe.mode, {});
        const o = oceanAt(hit.lon, hit.lat);
        card.innerHTML = `<p style="margin:0"><b style="font-size:20px;color:#9fd8ef">${o}</b></p><p class="note">دائرة العرض ${Math.abs(hit.lat).toFixed(0)}° ${hit.lat >= 0 ? 'شمالًا' : 'جنوبًا'}، خط الطول ${Math.abs(hit.lon).toFixed(0)}° ${hit.lon >= 0 ? 'شرقًا' : 'غربًا'}</p>`;
        hint('المحيطات تغطي نحو 71% من سطح الأرض.');
      }
    };
    el.addEventListener('pointerdown', pd); el.addEventListener('pointerup', pu);
    ctx.hint('اسحب الكرة لتديرها، والمس قارة لتضيء وتعرف موقعها.');
    return {
      update(dt) {
        if (tgt) { const d = tgt.y - globe.spin.rotation.y; globe.spin.rotation.y += d * Math.min(1, dt * 3); if (Math.abs(d) < 0.002) tgt = null; }
        else if (spinOn) globe.spin.rotation.y += dt * 0.12;
      },
      dispose() { el.removeEventListener('pointerdown', pd); el.removeEventListener('pointerup', pu); }
    };
  }
};
