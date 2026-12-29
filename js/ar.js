import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { loadGrid, loadJSON } from './core/mapview.js';
import { heightAt } from './core/geo.js';
import { PLACES } from './data/places.js';
import { esc } from './core/ui.js';

// «أطلس على حائطك»
// المسار 1: WebXR (immersive-ar + hit-test + anchors + dom-overlay) — تتبع مكاني حقيقي: كشف السطح العمودي، مؤشر، لمس للتثبيت.
// المسار 2: model-viewer مع ar-placement="wall" → Scene Viewer (أندرويد) أو Quick Look/USDZ (iOS) — عناصر التحكم هنا هي عناصر العارض الأصلي.
// المسار 3: عند تعذر الكاميرا/التتبع: المجسم نفسه ثلاثي الأبعاد قابل للتدوير دون كاميرا.
// لا تُطلب صور الكاميرا ولا تُحفظ ولا تُرفع؛ WebXR لا يعطي الصفحة بكسلات الكاميرا أصلًا دون ميزة camera-access التي لا نطلبها.
const MAPS = [['pal', 'فلسطين'], ['arab', 'الوطن العربي'], ['world', 'العالم']];
const MV_URL = 'https://cdn.jsdelivr.net/npm/@google/model-viewer@3.5.0/dist/model-viewer.min.js';
const $ = s => document.querySelector(s);
let state = { map: 'pal', scale: 1 };

async function hotspots(id) {
  const g = await loadGrid(id), meta = (await loadJSON('models/models.json'))[id];
  const cosm = id === 'world' ? 1 : Math.cos(((g.lat0 + g.lat1) / 2) * Math.PI / 180);
  const mPerDeg = meta.widthM / ((g.lon1 - g.lon0) * cosm), zS = (mPerDeg / 111000) * meta.exag;
  return PLACES[id].filter(p => p[4] <= (id === 'pal' ? 1 : 1) && p[5] !== 's' || (p[3] === 'capital' && p[4] === 1)).slice(0, 14).map(([t, lon, lat, k]) => {
    const h = heightAt(g, lon, lat);
    return { t, k, x: ((lon - g.lon0) / (g.lon1 - g.lon0) - 0.5) * meta.widthM, y: ((lat - g.lat0) / (g.lat1 - g.lat0) - 0.5) * meta.heightM, z: 0.012 + Math.max(0, h) * zS + 0.004 };
  });
}

export async function openAR(mapId, stage) {
  state.map = mapId; const sec = $('#ar'); sec.hidden = false;
  $('#arClose').onclick = () => { sec.hidden = true; $('#arStage').innerHTML = ''; };
  $('#arMaps').innerHTML = MAPS.map(([id, t]) => `<button type="button" data-m="${id}" class="${id === state.map ? 'on' : ''}">${t}</button>`).join('');
  $('#arMaps').querySelectorAll('button').forEach(b => b.onclick = () => { state.map = b.dataset.m; $('#arMaps').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); mountViewer(); });
  // فحص القدرات الفعلي
  let xrOK = false, why = '';
  try { xrOK = !!navigator.xr && await navigator.xr.isSessionSupported('immersive-ar'); if (!navigator.xr) why = 'هذا المتصفح لا يوفر WebXR.'; else if (!xrOK) why = 'المتصفح يوفر WebXR لكن لا يدعم جلسات الواقع المعزز على هذا الجهاز.'; } catch (e) { why = 'WebXR محجوب في هذه الصفحة (' + e.name + ').'; }
  const framed = (() => { try { return window.top !== window.self; } catch { return true; } })();
  $('#arInfo').innerHTML = `
    <div class="row" style="margin-bottom:8px">${xrOK ? '<button type="button" class="btn coral" id="xrGo">ثبّتها على الحائط (WebXR)</button>' : ''}</div>
    <p style="margin:0 0 6px"><b>حالة هذا الجهاز:</b> ${xrOK ? 'الواقع المعزز عبر WebXR متاح. اضغط الزر، وامنح إذن الكاميرا، ثم وجّه الهاتف إلى حائط.' : esc(why)}
    ${framed && !xrOK ? ' الصفحة معروضة داخل إطار يمنع الكاميرا؛ افتح الموقع مباشرة من رابطه المستقل على الهاتف.' : ''}</p>
    <p class="note" id="mvState">يفحص دعم Scene Viewer / Quick Look…</p>
    <p class="note">في الأعلى مجسم ثلاثي الأبعاد كامل يعمل دون كاميرا: اسحب لتدويره وقرّب بإصبعين. لا تُلتقط أي صورة من الكاميرا ولا تُحفظ.</p>`;
  if (xrOK) $('#xrGo').onclick = () => startXR(stage).catch(e => { $('#mvState').textContent = 'تعذّر بدء الجلسة: ' + e.message; });
  await mountViewer();
}

async function mountViewer() {
  const box = $('#arStage');
  box.innerHTML = '<div id="arStatus">يحمّل المجسم…</div>';
  try { if (!customElements.get('model-viewer')) await import(MV_URL); } catch (e) { box.innerHTML = `<p class="warn">تعذّر تحميل عارض المجسمات (${esc(e.message)}).</p>`; return; }
  const id = state.map, hs = await hotspots(id);
  const mv = document.createElement('model-viewer');
  Object.entries({ src: `models/${id}.glb`, ar: '', 'ar-modes': 'scene-viewer quick-look', 'ar-placement': 'wall', 'ar-scale': 'auto', 'camera-controls': '', 'touch-action': 'none', 'camera-orbit': '0deg 70deg auto', 'shadow-intensity': '0.7', exposure: '1.1', 'interaction-prompt': 'none', alt: 'مجسم تضاريس ' + MAPS.find(m => m[0] === id)[1] }).forEach(([k, v]) => mv.setAttribute(k, v));
  mv.innerHTML = hs.map((h, i) => `<button class="hot" slot="hotspot-${i}" data-position="${h.x.toFixed(4)} ${h.y.toFixed(4)} ${h.z.toFixed(4)}" data-normal="0 0 1">${esc(h.t)}</button>`).join('') +
    `<button slot="ar-button" class="arBtn" type="button">على الحائط (العارض الأصلي)</button>
     <div class="arCtl"><button type="button" class="btn small" data-s="1.25">أكبر</button><button type="button" class="btn small" data-s="0.8">أصغر</button></div>`;
  box.appendChild(mv);
  const st = box.querySelector('#arStatus');
  mv.querySelectorAll('.arCtl button').forEach(b => b.onclick = () => { state.scale = Math.max(0.25, Math.min(4, state.scale * +b.dataset.s)); mv.setAttribute('scale', `${state.scale} ${state.scale} ${state.scale}`); st.textContent = 'الحجم ×' + state.scale.toFixed(2); });
  mv.addEventListener('load', () => {
    st.textContent = 'المجسم جاهز';
    const ok = mv.canActivateAR;
    $('#mvState').textContent = ok ? 'العارض الأصلي متاح: زر «على الحائط» يفتح Scene Viewer أو Quick Look بوضع التثبيت على الحائط. داخل العارض الأصلي تكون عناصر التحكم عناصره هو (تحريك وتكبير بالإصبع)، ولا تظهر فيه أسماء الأماكن ولا أزرار الموقع.' : 'العارض الأصلي (Scene Viewer / Quick Look) غير متاح في هذا المتصفح.';
  });
  mv.addEventListener('ar-status', e => { st.textContent = { 'session-started': 'بدأت الجلسة: وجّه الهاتف إلى الحائط', 'object-placed': 'ثُبّت المجسم', failed: 'تعذّر الواقع المعزز في العارض الأصلي', 'not-presenting': 'انتهت الجلسة' }[e.detail.status] || e.detail.status; });
  mv.addEventListener('error', () => { st.textContent = 'تعذّر تحميل المجسم'; });
}

// ---------- جلسة WebXR خاصة: تتبع، كشف حائط، مؤشر، تثبيت بمرساة ----------
async function startXR(stage) {
  const overlay = document.createElement('div');
  overlay.id = 'xrOverlay';
  overlay.style.cssText = 'position:fixed;inset:0;pointer-events:none;font-family:inherit;color:#fff;direction:rtl';
  overlay.innerHTML = `<div id="xrMsg" style="position:absolute;top:max(14px,env(safe-area-inset-top));left:50%;transform:translateX(-50%);background:rgba(7,29,36,.85);padding:8px 14px;border-radius:12px;font-size:15px;max-width:90%;text-align:center">حرّك الهاتف ببطء نحو حائط…</div>
   <div id="xrBtns" style="position:absolute;bottom:max(16px,env(safe-area-inset-bottom));left:8px;right:8px;display:flex;flex-wrap:wrap;gap:6px;justify-content:center;pointer-events:auto">
    ${MAPS.map(([id, t]) => `<button type="button" class="btn small" data-m="${id}">${t}</button>`).join('')}
    <button type="button" class="btn small" data-s="1.25">أكبر</button><button type="button" class="btn small" data-s="0.8">أصغر</button>
    <button type="button" class="btn small" data-a="repin">إعادة التثبيت</button><button type="button" class="btn small" data-a="names">الأسماء</button><button type="button" class="btn small coral" data-a="exit">خروج</button></div>`;
  document.body.appendChild(overlay);
  const msg = t => { overlay.querySelector('#xrMsg').textContent = t; };
  const btns = overlay.querySelector('#xrBtns');
  btns.addEventListener('beforexrselect', e => e.preventDefault()); // لمس الأزرار لا يُحسب لمسًا للحائط

  const session = await navigator.xr.requestSession('immersive-ar', { requiredFeatures: ['hit-test'], optionalFeatures: ['dom-overlay', 'anchors', 'light-estimation'], domOverlay: { root: overlay } });
  stage.renderer.setAnimationLoop(null); // أوقف المشهد الرئيس أثناء الجلسة
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.xr.enabled = true; renderer.xr.setReferenceSpaceType('local');
  renderer.domElement.style.display = 'none'; document.body.appendChild(renderer.domElement);
  await renderer.xr.setSession(session);
  const viewer = await session.requestReferenceSpace('viewer');
  const hitSrc = await session.requestHitTestSource({ space: viewer });
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera();
  scene.add(new THREE.HemisphereLight('#ffffff', '#776655', 2.2)); const dl = new THREE.DirectionalLight('#fff', 1.6); dl.position.set(0.3, 1, 0.6); scene.add(dl);
  const reticle = new THREE.Mesh(new THREE.RingGeometry(0.07, 0.09, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#9fd8ef', transparent: true, opacity: 0.9 }));
  reticle.add(new THREE.Mesh(new THREE.CircleGeometry(0.015, 20).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ff6b5a' })));
  reticle.matrixAutoUpdate = false; reticle.visible = false; scene.add(reticle);
  const root = new THREE.Group(); root.matrixAutoUpdate = false; root.visible = false; scene.add(root);
  const holder = new THREE.Group(); root.add(holder);
  const loader = new GLTFLoader();
  let placing = true, lastHit = null, vertical = false, anchor = null, offset = new THREE.Matrix4(), scale = 1, noHit = 0, showNames = true, labels = new THREE.Group();
  holder.add(labels);
  async function loadMap(id) {
    msg('يحمّل خريطة ' + MAPS.find(m => m[0] === id)[1] + '…');
    const gl = await loader.loadAsync(`models/${id}.glb`);
    holder.children.filter(c => c !== labels).forEach(c => holder.remove(c));
    holder.add(gl.scene);
    labels.clear();
    for (const h of await hotspots(id)) labels.add(textSprite(h.t, h.x, h.y, h.z, id));
    msg(placing ? 'وجّه الهاتف إلى حائط حتى يصبح المؤشر برتقاليًا، ثم المس الشاشة' : 'ثُبّتت الخريطة. تحرّك حولها بحرية.');
  }
  await loadMap(state.map);
  btns.querySelectorAll('button').forEach(b => b.addEventListener('click', async () => {
    if (b.dataset.m) { state.map = b.dataset.m; await loadMap(state.map); }
    if (b.dataset.s) { scale = Math.max(0.25, Math.min(4, scale * +b.dataset.s)); holder.scale.setScalar(scale); }
    if (b.dataset.a === 'repin') { placing = true; root.visible = false; try { anchor?.delete(); } catch { } anchor = null; msg('وجّه الهاتف إلى حائط ثم المس الشاشة'); }
    if (b.dataset.a === 'names') { showNames = !showNames; labels.visible = showNames; }
    if (b.dataset.a === 'exit') session.end();
  }));
  session.addEventListener('select', async () => {
    if (!placing || !lastHit) return;
    if (!vertical) { msg('هذا سطح أفقي. وجّه الكاميرا إلى حائط (سطح عمودي).'); return; }
    const ref = renderer.xr.getReferenceSpace();
    const pose = lastHit.getPose(ref); if (!pose) return;
    const hitM = new THREE.Matrix4().fromArray(pose.transform.matrix);
    const p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3(); hitM.decompose(p, q, s);
    const n = new THREE.Vector3(0, 1, 0).applyQuaternion(q).normalize(); // ناظم السطح
    const up = new THREE.Vector3(0, 1, 0).addScaledVector(n, -n.y).normalize(); // الشمال إلى أعلى الحائط
    const x = new THREE.Vector3().crossVectors(up, n).normalize();
    const want = new THREE.Matrix4().makeBasis(x, up, n).setPosition(p.addScaledVector(n, 0.004));
    root.matrix.copy(want); root.visible = true; placing = false; reticle.visible = false;
    offset = new THREE.Matrix4().copy(hitM).invert().multiply(want);
    anchor = null;
    if (lastHit.createAnchor) { try { anchor = await lastHit.createAnchor(); } catch { anchor = null; } }
    msg(anchor ? 'ثُبّتت الخريطة بمرساة مكانية. تحرّك حولها؛ ستبقى في مكانها.' : 'ثُبّتت الخريطة (دون مرساة: قد تنزاح قليلًا مع الحركة).');
  });
  renderer.setAnimationLoop((t, frame) => {
    if (!frame) return;
    const ref = renderer.xr.getReferenceSpace();
    if (placing) {
      const res = frame.getHitTestResults(hitSrc);
      if (res.length) {
        noHit = 0; lastHit = res[0];
        const pose = res[0].getPose(ref);
        reticle.visible = true; reticle.matrix.fromArray(pose.transform.matrix);
        const q = new THREE.Quaternion().setFromRotationMatrix(reticle.matrix), n = new THREE.Vector3(0, 1, 0).applyQuaternion(q);
        vertical = Math.abs(n.y) < 0.35;
        reticle.material.color.set(vertical ? '#ff6b5a' : '#9fd8ef');
        msg(vertical ? 'حائط! المس الشاشة لتثبيت الخريطة هنا' : 'هذا سطح أفقي — وجّه الهاتف إلى حائط');
      } else { reticle.visible = false; lastHit = null; if (++noHit === 90) msg('لم يُكتشف سطح بعد. حرّك الهاتف ببطء؛ الحوائط الملساء البيضاء صعبة التتبع، جرّب حائطًا فيه تفاصيل أو إضاءة أفضل.'); }
    } else if (anchor) {
      const ap = frame.getPose(anchor.anchorSpace, ref);
      if (ap) root.matrix.fromArray(ap.transform.matrix).multiply(offset);
    }
    renderer.render(scene, camera);
  });
  session.addEventListener('end', () => {
    renderer.setAnimationLoop(null); renderer.dispose(); renderer.domElement.remove(); overlay.remove();
    stage.renderer.setAnimationLoop(() => stage.frame());
  });
}

function textSprite(text, x, y, z, id) {
  const c = document.createElement('canvas'), ctx = c.getContext('2d'), fs = 44;
  ctx.font = `600 ${fs}px "IBM Plex Sans Arabic", Tahoma, sans-serif`;
  const w = Math.ceil(ctx.measureText(text).width) + 28; c.width = w; c.height = fs + 22;
  ctx.font = `600 ${fs}px "IBM Plex Sans Arabic", Tahoma, sans-serif`; ctx.direction = 'rtl';
  ctx.fillStyle = 'rgba(255,255,255,.92)'; ctx.beginPath(); ctx.roundRect(0, 0, w, c.height, 14); ctx.fill();
  ctx.fillStyle = '#1d2a2c'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(text, w / 2, c.height / 2 + 2);
  const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tx, depthTest: false }));
  const hgt = id === 'pal' ? 0.018 : 0.03; sp.scale.set(hgt * w / c.height, hgt, 1); sp.position.set(x, y, z + 0.02); sp.renderOrder = 5;
  return sp;
}
