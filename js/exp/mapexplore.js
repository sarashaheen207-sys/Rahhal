import * as THREE from 'three';
import { MapView } from '../core/mapview.js';
import { Globe, llVec } from '../core/globe.js';
import { LINES } from '../data/places.js';
import { PLACES } from '../data/places.js';

// مستكشف الخرائط الثلاث: طبيعية/سياسية، طبقات، تضخيم رأسي، إمالة، نزول إلى الأرض، كرة (للعالم)، واقع معزز
export async function mapControls(ctx, view, extra = {}) {
  const { panel: P, hint, stage } = ctx;
  P.h('نوع الخريطة');
  P.seg([['physical', 'طبيعية', 'الخريطة الطبيعية تلوّن الأرض حسب ارتفاعها: الأخضر منخفض، والأصفر فالبني أعلى.'], ['political', 'سياسية', 'الخريطة السياسية تُظهر الدول والمدن والعواصم والحدود، لا الارتفاعات.']], view.mode, m => { view.setMode(m); ctx.legend(view.layers.legend ? view.legendHTML() : null); });
  P.h('الطبقات');
  P.check('الأسماء', true, v => view.setLayer('names', v));
  P.check('الحدود', true, v => view.setLayer('borders', v));
  P.check('الأنهار', true, v => view.setLayer('rivers', v), 'الأنهار تجري من المرتفعات نحو المنخفضات والبحار.');
  P.check('الاتجاهات', true, v => view.setLayer('dirs', v), 'الشمال أعلى الخريطة دائمًا؛ البوصلة تدور معك حين تدير المجسم.');
  P.check('مفتاح الألوان', true, v => { view.layers.legend = v; ctx.legend(v ? view.legendHTML() : null); });
  if (view.id === 'world') P.check('خط الاستواء والمداران والدائرتان القطبيتان', true, v => view.setLayer('lines', v), 'خط الاستواء يقسم الأرض إلى نصف شمالي ونصف جنوبي.');
  P.h('المجسم');
  P.slider('تضخيم الارتفاع', 1, view.id === 'pal' ? 15 : 60, 1, view.exag, v => '×' + v, (v, u) => { if (u) { view.setExag(v); ctx.legend(view.layers.legend ? view.legendHTML() : null); } }, 'التضخيم يبرز التضاريس للعين فقط؛ الأرض الحقيقية أكثر استواءً بكثير.');
  P.slider('الإمالة', 0, 80, 1, 40, v => v + '°', (v, u) => { if (!u) return; const c = stage.controls, d = stage.camera.position.distanceTo(c.target), az = c.getAzimuthalAngle(), pol = (v / 90) * Math.PI / 2 + 0.02; stage.camera.position.copy(c.target).add(new THREE.Vector3(Math.sin(az) * Math.sin(pol), Math.cos(pol), Math.cos(az) * Math.sin(pol)).multiplyScalar(d)); }, 'أمِل المشهد لترى الجبال من جانبها.');
  const r = P.row();
  r.button('تكبير', () => zoom(0.7)); r.button('تصغير', () => zoom(1.4)); r.button('الوضع الأصلي', () => view.home());
  function zoom(f) { const c = stage.controls; stage.fly(c.target.clone().add(stage.camera.position.clone().sub(c.target).multiplyScalar(f)), c.target.clone(), 0.5); }
  P.h('انزل إلى داخل البيئة');
  const gb = P.row();
  let picking = false;
  const pickBtn = gb.button('اختر مكانًا وانزل إليه', () => { picking = !picking; pickBtn.textContent = picking ? 'المس الخريطة الآن…' : 'اختر مكانًا وانزل إليه'; }, 'btn small coral', 'المس أي نقطة على الخريطة لتنزل إليها وتنظر حولك كأنك تقف هناك.');
  gb.button('عودة إلى الأعلى', () => view.home());
  const el = stage.renderer.domElement;
  let down = null;
  const pd = e => { down = [e.clientX, e.clientY]; };
  const pu = e => {
    if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) return;
    const hit = view.pick(e); if (!hit) return;
    const [lon, lat] = view.toLonLat(hit.point), { h, sea } = view.heightM(lon, lat);
    ctx.panelInfo?.(lon, lat, h, sea);
    if (picking) { picking = false; pickBtn.textContent = 'اختر مكانًا وانزل إليه'; view.enterGround(hit.point); hint(sea ? 'أنت فوق البحر الآن. أدر المشهد لترى الساحل.' : `تقف على ارتفاع نحو ${Math.round(h)} م ${h < 0 ? 'تحت' : 'فوق'} مستوى سطح البحر. اسحب لتنظر حولك.`); }
    else info.innerHTML = `<b>${sea ? 'بحر' : Math.round(h) + ' م'}</b> ${sea ? 'عمق تقريبي ' + Math.round(-h) + ' م' : h < 0 ? 'تحت مستوى سطح البحر' : 'فوق مستوى سطح البحر'} · ${lat.toFixed(2)}° ${lat >= 0 ? 'ش' : 'ج'}، ${Math.abs(lon).toFixed(2)}° ${lon >= 0 ? 'ق' : 'غ'}`;
  };
  el.addEventListener('pointerdown', pd); el.addEventListener('pointerup', pu);
  const info = P.p('المس الخريطة لتعرف ارتفاع أي نقطة وموقعها.', 'note');
  P.h('أطلس على حائطك');
  P.button('اعرضها على حائطك', () => ctx.openAR(view.id), 'btn coral');
  P.p('تحتاج هاتفًا يدعم الواقع المعزز (أندرويد مع Chrome، أو آيفون عبر Quick Look). لا تُحفظ أي صورة من الكاميرا.', 'note');
  extra.after?.(P);
  return () => { el.removeEventListener('pointerdown', pd); el.removeEventListener('pointerup', pu); };
}

export default {
  async mount(ctx) {
    const { stage, opts } = ctx;
    const view = new MapView(stage, opts.map);
    await view.build((f) => ctx.progress('يبني مجسم التضاريس…', f));
    ctx.compass(true); ctx.legend(view.legendHTML());
    let off = await mapControls(ctx, view, {
      after: P => {
        if (view.id !== 'world') return;
        P.h('شكل العرض');
        P.seg([['flat', 'خريطة مسطحة'], ['globe', 'كرة أرضية']], 'flat', async m => {
          if (m === 'globe') await showGlobe(); else hideGlobe();
        }, '');
      }
    });
    ctx.hint(view.id === 'pal' ? 'اسحب لتدوير فلسطين، وقرّب بإصبعين. لاحظ انخفاض الأغوار والبحر الميت شرقًا.' : view.id === 'arab' ? 'اسحب لتدوير الوطن العربي. لاحظ امتداد الصحراء الكبرى وجبال الأطلس في الشمال الغربي.' : 'اسحب لتدوير العالم. بدّل إلى الكرة الأرضية من لوحة التحكم.');
    let globe = null, gLabels = [];
    async function showGlobe() {
      view.group.visible = false; view.labelItems.forEach(l => l.show = false); stage.labels.setGroup('dirs', false); stage.labels.setGroup('lines', false);
      if (!globe) {
        globe = new Globe(stage, { radius: 30, exag: 25 }); await globe.build(view.mode);
        LINES.forEach(l => globe.addLatLine(l.lat, l.color)); globe.addLonLine(0, '#ff6b5a');
        for (const [t, lon, lat, k, pr, layer] of PLACES.world) if (layer !== 's') gLabels.push(globe.label(t, lat, lon, k, pr));
        const s = new THREE.DirectionalLight('#fff', 2.2); s.position.set(-50, 40, 80); globe.group.add(s, new THREE.AmbientLight('#9bb', 0.7));
      } else { globe.group.visible = true; globe.paint(view.mode); gLabels.forEach(l => l.show = true); }
      stage.controls.maxPolarAngle = Math.PI; stage.fly(new THREE.Vector3(0, 20, 90), new THREE.Vector3(), 1.4);
    }
    function hideGlobe() { if (globe) { globe.group.visible = false; gLabels.forEach(l => l.show = false); } view.group.visible = true; view.refreshLabels(); stage.labels.setGroup('dirs', view.layers.dirs); stage.labels.setGroup('lines', view.layers.lines); view.home(); }
    return { dispose: () => { off(); } };
  }
};
