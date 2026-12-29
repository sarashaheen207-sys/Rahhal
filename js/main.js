import * as THREE from 'three';
import { Stage } from './core/stage.js';
import { Panel, esc } from './core/ui.js';
import { GRADES, MAPS, DATA_SOURCES } from './data/curriculum.js';
import { Globe } from './core/globe.js';

const $ = s => document.querySelector(s);
const store = { get: k => { try { return localStorage.getItem('rahhal.' + k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem('rahhal.' + k, v); } catch { } } };
const stage = new Stage($('#stage'), $('#labels'));
window.__rahhal = { stage }; // للاختبار الآلي فقط

// ---------- التحميل ----------
function progress(msg, f) { $('#loadMsg').textContent = msg; $('#loadBar').style.width = Math.round(f * 100) + '%'; }
function busy(on, msg = 'يجهّز المشهد…') { const L = $('#loading'); if (on) { L.classList.remove('done'); progress(msg, 0.15); } else { progress('', 1); L.classList.add('done'); } }

// ---------- التلميحات التعليمية ----------
let hintTimer;
function hint(text) {
  if (!text || store.get('hints') === 'off') return;
  $('#hintText').textContent = text; $('#hint').hidden = false;
  clearTimeout(hintTimer); hintTimer = setTimeout(() => $('#hint').hidden = true, 6500);
}
$('#hintOff').onclick = () => { store.set('hints', 'off'); $('#hint').hidden = true; };

// ---------- الصفوف ----------
function gradeButtons(el, onPick) {
  el.innerHTML = GRADES.map(g => `<button type="button" data-g="${g.id}" class="${store.get('grade') === g.id ? 'on' : ''}">${esc(g.name)}<small>${esc(g.sub)}</small></button>`).join('');
  el.querySelectorAll('button').forEach(b => b.onclick = () => onPick(b.dataset.g));
}
const pickGrade = id => { store.set('grade', id); $('#gradeDlg').open && $('#gradeDlg').close(); location.hash = id; };
gradeButtons($('#grades'), pickGrade);
$('#gradeBtn').onclick = () => { gradeButtons($('#gradeList'), pickGrade); $('#gradeDlg').showModal(); };
function setGradeBtn() { const g = GRADES.find(x => x.id === store.get('grade')); $('#gradeBtn').textContent = g ? 'الصف ' + g.name : 'اختر الصف'; }

// ---------- رسوم مصغرة للبطاقات ----------
const ART = {
  continents: '<circle cx="80" cy="60" r="44" fill="#2f78a8"/><path d="M52 40c10-8 26-6 30 4s-6 12-2 20-8 18-18 14-14-20-10-38zM92 30c12 2 22 12 20 24s-10 6-16 14-10-4-8-14 0-20 4-24z" fill="#e8c46a"/><path d="M36 60h88" stroke="#ff6b5a" stroke-width="2" stroke-dasharray="4 3"/>',
  waterdrop: '<rect width="160" height="120" fill="#9fd8ef"/><path d="M0 92h70l20-40 24 22 16-12 30 30v28H0z" fill="#6a9a5a"/><rect y="92" width="70" height="28" fill="#2f78a8"/><ellipse cx="96" cy="30" rx="26" ry="10" fill="#fff"/><path d="M40 84q4-30 40-46" stroke="#fff" stroke-dasharray="3 4" fill="none" stroke-width="2"/><path d="M100 44l-4 10M110 44l-4 10" stroke="#2f78a8" stroke-width="2"/>',
  arabtour: '<rect width="160" height="120" fill="#2f78a8"/><path d="M8 40c20-14 50-10 64-2s28 0 40 10 30 6 40 20-10 30-30 26-30 10-50 0-40-4-54-20-18-24-10-34z" fill="#d9b36a"/><path d="M30 38l8-8 8 8 8-10 10 10" stroke="#8a5a2a" stroke-width="3" fill="none"/><path d="M92 40q4 30 2 60" stroke="#2f9ee0" stroke-width="3" fill="none"/>',
  environments: '<rect width="40" height="120" fill="#2e7d4f"/><rect x="40" width="40" height="120" fill="#e3b862"/><rect x="80" width="40" height="120" fill="#e6f2fb"/><rect x="120" width="40" height="120" fill="#8db36a"/><circle cx="20" cy="50" r="14" fill="#1e5a36"/><path d="M50 90q10-16 20 0z" fill="#c99540"/><path d="M92 90l8-14 8 14z" fill="#fff" stroke="#9cc"/><circle cx="140" cy="62" r="10" fill="#5d7a3a"/>',
  palprofile: '<rect width="160" height="120" fill="#f3ead7"/><path d="M0 70h30l14-4 20-30 14-6 12 10 10 14 10 34 14 4 36 0v28H0z" fill="#b98c56"/><path d="M0 70h30v50H0z" fill="#2f78a8"/><path d="M120 94h20v26h-20z" fill="#3f8fbf"/><circle cx="78" cy="30" r="5" fill="#ff6b5a"/>',
  daynight: '<rect width="160" height="120" fill="#081520"/><circle cx="20" cy="60" r="16" fill="#ffd166"/><circle cx="100" cy="60" r="38" fill="#2f78a8"/><path d="M100 22a38 38 0 0 1 0 76z" fill="#0a2236" opacity=".85"/>',
  volcano: '<rect width="160" height="120" fill="#3a2a24"/><path d="M20 120l50-70h20l50 70z" fill="#7a5a48"/><path d="M76 50h8l4 70h-16z" fill="#ff6b2a"/><ellipse cx="80" cy="112" rx="26" ry="8" fill="#ff8a3a"/><circle cx="80" cy="30" r="12" fill="#888"/>',
  erosion: '<rect width="160" height="120" fill="#bfe1f0"/><path d="M0 50l30-26 30 20 30-10 30 30 40 10v56H0z" fill="#9b7a58"/><path d="M60 46q20 30 60 54" stroke="#2f78a8" stroke-width="4" fill="none"/><path d="M110 100l40-2v22h-50z" fill="#e3cf8e"/>',
  contour: '<rect width="160" height="120" fill="#f3ead7"/><g fill="none" stroke="#8a5a2a" stroke-width="2"><ellipse cx="60" cy="60" rx="46" ry="34"/><ellipse cx="56" cy="60" rx="30" ry="22"/><ellipse cx="52" cy="58" rx="14" ry="10"/><ellipse cx="120" cy="64" rx="30" ry="24"/><ellipse cx="122" cy="64" rx="14" ry="10"/></g>',
  climatelab: '<rect width="160" height="120" fill="#9fd8ef"/><path d="M0 96h40l30-50 20 10 20 40 50 4v20H0z" fill="#8a7a5a"/><rect y="96" width="40" height="24" fill="#2f78a8"/><ellipse cx="66" cy="34" rx="22" ry="10" fill="#fff"/><path d="M56 46l-3 8M66 46l-3 8M76 46l-3 8" stroke="#2f78a8" stroke-width="2"/><path d="M6 70h26" stroke="#ff6b5a" stroke-width="3" marker-end="url(#a)"/>',
  hazards: '<rect width="160" height="120" fill="#2f78a8"/><path d="M10 40c20-10 40 0 50-6s30 4 40 0 40 6 50 20-20 30-40 26-50 6-70 0-40-26-30-40z" fill="#c9b27a"/><path d="M0 70q40-20 80 0t80 0" stroke="#ff3b2a" stroke-width="3" fill="none"/><path d="M60 52l6-10 6 10z" fill="#ff3b2a"/>'
};
const art = k => `<svg class="art" viewBox="0 0 160 120" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${ART[k] || ''}</svg>`;

// ---------- المصدر ----------
const REVIEW = { pdf: 'روجعت صفحات الكتاب نفسها', index: 'روجع فهرس الكتاب وأرقام الصفحات فقط؛ لم تُراجع رسوم الكتاب بعد', none: 'لم تُراجع بعد' };
function showSource(j) {
  const s = j?.src;
  $('#srcBody').innerHTML = s ? `<h3>الربط بالمنهاج</h3><dl class="cite">
    <dt>المبحث</dt><dd>${esc(s.subject)}</dd><dt>الكتاب</dt><dd>${esc(s.book)}</dd><dt>الوحدة</dt><dd>${esc(s.unit)}</dd><dt>الدرس</dt><dd>${esc(s.lesson)}</dd>
    <dt>الصفحات</dt><dd>${esc(s.pages)}</dd><dt>الطبعة</dt><dd>${esc(s.edition)}</dd><dt>حالة المراجعة</dt><dd>${esc(REVIEW[s.review])}</dd>
    <dt>ملاحظة</dt><dd>${esc(s.note || '')}</dd><dt>رابط المصدر</dt><dd><a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.url)}</a></dd></dl>
    <p class="note" style="color:#555">الرسومات ثلاثية الأبعاد هنا إعادة بناء أصلية مستوحاة من أشكال الكتاب ومصطلحاته؛ لا تُنسب إلى الوزارة.</p>`
    : `<h3>مصادر البيانات</h3><p class="cite">${esc(DATA_SOURCES)}</p>`;
  $('#srcBody').insertAdjacentHTML('beforeend', `<p class="cite">${esc(DATA_SOURCES)}</p>${store.get('hints') === 'off' ? '<button type="button" class="btn small" id="hintsOn">إعادة إظهار التلميحات</button>' : ''}`);
  const on = $('#hintsOn'); if (on) on.onclick = () => { store.set('hints', 'on'); on.remove(); };
  $('#srcDlg').showModal();
}

// ---------- الشاشات ----------
let splashGlobe = null, current = null;
function screens(which) {
  stage.setShift(which === 'exp');
  $('#splash').hidden = which !== 'home'; $('#journeys').hidden = which !== 'grade'; $('#hud').hidden = which !== 'exp';
  document.querySelectorAll('#maps a').forEach(a => a.classList.toggle('on', location.hash === a.getAttribute('href')));
}
async function showGlobeBackdrop(offset) {
  if (!splashGlobe || !stage.scene.children.includes(splashGlobe.group)) {
    stage.clear();
    splashGlobe = new Globe(stage, { radius: 10, exag: 30 });
    await splashGlobe.build('physical', innerWidth < 700 ? 1536 : 2048);
    const sun = new THREE.DirectionalLight('#fff5e6', 2.6); sun.position.set(-30, 18, 30); stage.scene.add(sun, new THREE.AmbientLight('#8fb8d8', 0.55));
    // نجوم
    const sp = []; for (let i = 0; i < 1500; i++) { const v = new THREE.Vector3().randomDirection().multiplyScalar(400 + Math.random() * 300); sp.push(v.x, v.y, v.z); }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
    stage.scene.add(new THREE.Points(sg, new THREE.PointsMaterial({ color: '#cfe8ff', size: 1.2, sizeAttenuation: false })));
    splashGlobe.spin.rotation.y = -0.6;
    stage.exp = { update: dt => { splashGlobe.spin.rotation.y += dt * 0.05; } };
    stage.controls.enablePan = false; stage.controls.minDistance = 14; stage.controls.maxDistance = 60;
  }
  const wide = innerWidth > 800;
  stage.fly(new THREE.Vector3(wide ? 9 * offset : 0, wide ? 2 : -7, 34), new THREE.Vector3(wide ? 9 * offset : 0, wide ? 0 : -6, 0), 1.6);
  $('#legend').hidden = true;
}

async function route() {
  const h = (location.hash || '#home').slice(1);
  setGradeBtn();
  if (h === 'home' || h === '') { screens('home'); await showGlobeBackdrop(1); busy(false); return; }
  const grade = GRADES.find(g => g.id === h);
  if (grade) {
    store.set('grade', grade.id); setGradeBtn(); screens('grade'); await showGlobeBackdrop(-1); busy(false);
    $('#jTitle').textContent = 'رحلات الصف ' + grade.name; $('#jSub').textContent = grade.intro;
    $('#jList').innerHTML = grade.journeys.map(j => `<button type="button" class="jCard" data-j="${j.id}">${art(j.exp)}<span class="badge">${j.src.review === 'pdf' ? 'روجعت صفحات الكتاب' : 'روجع الفهرس'}</span><div class="tx"><h3>${esc(j.title)}</h3><p>${esc(j.blurb)}</p><div class="meta">${esc(j.src.subject)} · ص ${esc(j.src.pages.split(' ')[0])}</div></div></button>`).join('');
    $('#jList').querySelectorAll('.jCard').forEach(b => b.onclick = () => location.hash = 'x-' + b.dataset.j);
    return;
  }
  let journey = null, expName, opts = {}, title, sub;
  if (h.startsWith('map-') && MAPS[h.slice(4)]) { const m = MAPS[h.slice(4)]; expName = 'mapexplore'; opts = { map: m.id }; title = m.title; sub = m.sub; }
  else if (h.startsWith('x-')) {
    for (const g of GRADES) for (const j of g.journeys) if (j.id === h.slice(2)) { journey = j; current = g; }
    if (!journey) { location.hash = 'home'; return; }
    expName = journey.exp; opts = journey.opts || {}; title = journey.title; sub = `الصف ${current.name} · ${journey.src.subject}`;
  } else { location.hash = 'home'; return; }
  screens('exp'); busy(true, 'يجهّز «' + title + '»…');
  $('#expTitle').textContent = title; $('#expSub').textContent = sub;
  $('#srcBtn').onclick = () => showSource(journey);
  $('#backBtn').onclick = () => { location.hash = journey ? current.id : (store.get('grade') || 'home'); };
  $('#compass').hidden = true; $('#legend').hidden = true;
  splashGlobe = null;
  const panel = new Panel($('#panel'), hint);
  const ctx = {
    stage, THREE, panel, hint, opts, journey, progress: (m, f) => progress(m, f),
    legend: html => { const L = $('#legend'); if (html == null) { L.hidden = true; return; } L.innerHTML = html; L.hidden = false; L.classList.toggle("mini", innerWidth < 700); L.onclick = () => { if (innerWidth < 700) L.classList.toggle("mini"); }; },
    compass: on => { $('#compass').hidden = !on; },
    openAR: async map => (await import('./ar.js')).openAR(map, stage)
  };
  try {
    const mod = await import(`./exp/${expName}.js`);
    await stage.run(mod.default, ctx);
  } catch (e) {
    console.error(e);
    $('#panel').innerHTML = `<p class="warn">تعذّر تحميل التجربة: ${esc(e.message)}</p>`;
  }
  busy(false);
}

// البوصلة: تدور مع الكاميرا، والنقر يعيد الشمال إلى الأعلى
stage.onFrame = () => {
  if ($('#compass').hidden) return;
  const az = stage.controls.getAzimuthalAngle();
  $('#compass svg').style.transform = `rotate(${(az * 180 / Math.PI).toFixed(1)}deg)`;
};
$('#compass').onclick = () => {
  const c = stage.controls, d = stage.camera.position.distanceTo(c.target), pol = c.getPolarAngle();
  stage.fly(c.target.clone().add(new THREE.Vector3(0, d * Math.cos(pol), d * Math.sin(pol))), c.target.clone(), 0.8);
};

addEventListener('hashchange', route);
progress('يجهّز الأطلس…', 0.2);
if (!location.hash && store.get('grade')) location.hash = 'home';
route();
