import * as THREE from 'three';
import { MapView } from '../core/mapview.js';
import { mapControls } from './mapexplore.js';
import { sampleH, lonLatToGrid } from '../core/geo.js';

// محطات الرحلة: [الاسم، خط الطول، دائرة العرض، بُعد الكاميرا، الإمالة، الاتجاه، نصف قطر البحث (درجات)، النص]
const STOPS = [
  ['جبال الأطلس', -5.5, 31.6, 22, 0.95, -0.5, 3, 'سلاسل جبلية التوائية في شمال غرب الوطن العربي، تمتد في المغرب والجزائر وتونس موازية للساحل. أعلى قممها جبل توبقال (نحو 4167 م).'],
  ['الصحراء الكبرى', 8, 24, 40, 0.8, 0.3, 8, 'أكبر صحراء حارة في العالم، تمتد عبر شمال إفريقيا من المحيط الأطلسي إلى البحر الأحمر، وتبرز فيها كتل جبلية مثل الهقار وتيبستي.'],
  ['وادي النيل', 32.2, 26.5, 22, 0.9, 0.6, 2, 'شريط أخضر خصب يشق الصحراء؛ يجري النيل من الجنوب إلى الشمال ويصب في البحر المتوسط مكوّنًا الدلتا.'],
  ['شبه الجزيرة العربية', 46, 22.5, 38, 0.85, 0.2, 7, 'هضبة تميل من الغرب حيث جبال الحجاز والسراة نحو الشرق حتى الخليج العربي، وفيها الربع الخالي وصحراء النفود.'],
  ['بلاد الرافدين', 44.5, 33, 22, 0.9, -0.4, 3, 'سهل فيضي واسع كوّنته رواسب دجلة والفرات، يلتقي النهران في شط العرب قبل أن يصبا في الخليج العربي.'],
  ['بلاد الشام وفلسطين', 36, 32.8, 16, 1.0, -0.8, 2, 'من الغرب إلى الشرق: سهل ساحلي، ثم مرتفعات جبلية، ثم غور منخفض (غور الأردن)، ثم هضبة وبادية.']
];
const TYPES = [['mount', 'الجبال'], ['plateau', 'الهضاب'], ['plain', 'السهول والأودية'], ['desert', 'الصحاري'], ['river', 'الأنهار']];

export default {
  async mount(ctx) {
    const { stage, panel: P, hint } = ctx;
    const view = new MapView(stage, 'arab');
    await view.build(f => ctx.progress('يبني الوطن العربي…', f));
    ctx.compass(true); ctx.legend(view.legendHTML());
    // علامة المحطة
    const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.0, 0.5, 1.6, 16), new THREE.MeshStandardMaterial({ color: '#ff6b5a', emissive: '#661a10' })); pin.rotation.x = Math.PI; stage.scene.add(pin); pin.visible = false;
    P.h('محطات الرحلة');
    const seg = P.seg(STOPS.map((s, i) => [i, s[0]]), -1, i => go(i));
    const card = P.div('', '<p class="note">اختر محطة لتطير إليها.</p>');
    const nav = P.row(); nav.button('السابقة', () => go((cur - 1 + STOPS.length) % STOPS.length)); nav.button('التالية', () => go((cur + 1) % STOPS.length), 'btn small coral'); nav.button('الخريطة كاملة', () => { view.home(); seg.set(-1); pin.visible = false; });
    P.h('أظهر أشكال سطح الأرض');
    const on = Object.fromEntries(TYPES.map(([k]) => [k, true]));
    const apply = () => view.labelItems.forEach(it => { const k = it.el.classList[1]; if (k in on && view.mode === 'physical') it.show = on[k] && (it.layer !== 's'); else if (view.mode === 'physical' && (k === 'valley')) it.show = on.plain; });
    TYPES.forEach(([k, t]) => P.check(t, true, v => { on[k] = v; apply(); }, { mount: 'الجبال: مرتفعات شديدة الانحدار، كجبال الأطلس والحجاز.', plateau: 'الهضبة: أرض مرتفعة مستوية السطح نسبيًا، كهضبة نجد.', plain: 'السهول: أراضٍ منبسطة منخفضة، أخصبها ما كوّنته رواسب الأنهار.', desert: 'الصحاري: أراضٍ قليلة الأمطار والنبات، تغطي معظم مساحة الوطن العربي.', river: 'الأنهار تجري من المنابع المرتفعة إلى المصبات.' }[k]));
    let cur = -1;
    function go(i) {
      cur = i; seg.set(i); const [n, lon, lat, d, pol, az, rad, txt] = STOPS[i];
      view.flyTo(lon, lat, d, pol, az, 2.2);
      // أعلى وأخفض نقطة ضمن نطاق المحطة من بيانات الارتفاع
      let mx = -1e9, mn = 1e9; const g = view.g;
      for (let a = lon - rad; a <= lon + rad; a += 0.1) for (let b = lat - rad; b <= lat + rad; b += 0.1) { const [x, y] = lonLatToGrid(g, a, b); const k = Math.round(y) * g.w + Math.round(x); if (x < 0 || y < 0 || x >= g.w || y >= g.h || g.ocean[k]) continue; const h = sampleH(g, x, y); mx = Math.max(mx, h); mn = Math.min(mn, h); }
      card.innerHTML = `<p style="margin:0"><b style="font-size:20px">${n}</b></p><p style="margin:4px 0;font-size:14px">${txt}</p><div class="read"><div><b>${Math.round(mx)} م</b>أعلى ارتفاع في البيانات هنا</div><div><b>${Math.round(mn)} م</b>أخفض ارتفاع على اليابسة</div></div><p class="note">بيانات منعّمة على شبكة نحو 14 كم، فالقمم الحادة تظهر أقل من ارتفاعها الحقيقي.</p>`;
      pin.position.copy(view.toWorld(lon, lat, 3.5)); pin.visible = true;
      hint(txt.split('،')[0] + '.');
    }
    P.h('أدوات الخريطة');
    const off = await mapControls(ctx, view);
    // إبقاء تصفية الأنواع بعد تبديل الخريطة
    const _sm = view.setMode.bind(view); view.setMode = m => { _sm(m); apply(); };
    ctx.hint('اختر محطة من «محطات الرحلة» لتطير إليها، أو أدر الخريطة بنفسك.');
    return { update(dt, t) { if (pin.visible) pin.position.y += Math.sin(t * 3) * 0.01; }, dispose: off };
  }
};
