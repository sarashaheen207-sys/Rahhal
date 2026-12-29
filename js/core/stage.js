import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Labels } from './labels.js';

// مسرح واحد لكل الموقع: مُصيّر، كاميرا، تحكم مداري، طبقة تسميات، وتجربة حالية واحدة
export class Stage {
  constructor(el, labelEl) {
    this.el = el;
    const r = this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    r.setPixelRatio(Math.min(2, devicePixelRatio || 1));
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.05;
    el.appendChild(r.domElement);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(45, 1, 0.05, 5000);
    this.controls = new OrbitControls(this.camera, r.domElement);
    this.controls.enableDamping = true; this.controls.dampingFactor = 0.08;
    this.labels = new Labels(labelEl, this.camera);
    this.clock = new THREE.Clock();
    this.exp = null; this.tweens = [];
    this.resize(); addEventListener('resize', () => this.resize());
    new ResizeObserver(() => this.resize()).observe(el);
    r.setAnimationLoop(() => this.frame());
  }
  resize() {
    const w = this.el.clientWidth || innerWidth, h = this.el.clientHeight || innerHeight;
    this.renderer.setSize(w, h, false); this.camera.aspect = w / h;
    // إزاحة المشهد بعيدًا عن لوحة التحكم: يسارًا على الشاشات العريضة (اللوحة يسار)، وأعلى على الهاتف (اللوحة أسفل)
    const sx = this.shiftOn && w > 760 ? Math.min(200, w * 0.16) : 0, sy = this.shiftOn && w <= 760 ? h * 0.18 : 0;
    if (sx || sy) this.camera.setViewOffset(w, h, -sx, sy, w, h); else this.camera.clearViewOffset();
    this.camera.updateProjectionMatrix();
    this.labels.size(w, h);
  }
  clear() {
    if (this.exp?.dispose) try { this.exp.dispose(); } catch (e) { console.warn(e); }
    this.exp = null; this.tweens = [];
    this.labels.clear();
    this.scene.traverse(o => { o.geometry?.dispose?.(); const m = o.material; (Array.isArray(m) ? m : m ? [m] : []).forEach(x => { for (const k in x) x[k]?.isTexture && x[k].dispose(); x.dispose(); }); });
    this.scene.clear(); this.scene.fog = null; this.scene.background = new THREE.Color('#071d24');
    const c = this.controls; c.reset?.(); c.enabled = true; c.enableRotate = c.enablePan = c.enableZoom = true; c.autoRotate = false;
    c.minDistance = 0.1; c.maxDistance = 4000; c.minPolarAngle = 0; c.maxPolarAngle = Math.PI; c.target.set(0, 0, 0);
    c.screenSpacePanning = false;
    this.camera.fov = 45; this.camera.near = 0.05; this.camera.far = 5000; this.camera.updateProjectionMatrix();
  }
  setShift(on) { this.shiftOn = on; this.resize(); }
  async run(exp, ctx) { this.clear(); this.exp = await exp.mount(ctx); return this.exp; }
  // انتقال سلس للكاميرا
  fly(pos, target, dur = 1.6, done) {
    const p0 = this.camera.position.clone(), t0 = this.controls.target.clone(), P = pos.clone(), T = target.clone();
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) dur = 0.01;
    this.tweens = this.tweens.filter(t => t.kind !== 'cam');
    if (dur <= 0.05) { this.camera.position.copy(P); this.controls.target.copy(T); this.controls.update(); done?.(); return; }
    this.tweens.push({ kind: 'cam', t: 0, dur, step: k => { const e = k < .5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2; this.camera.position.lerpVectors(p0, P, e); this.controls.target.lerpVectors(t0, T, e); }, done });
  }
  tween(dur, step, done) { this.tweens.push({ t: 0, dur, step, done }); }
  frame() {
    const dt = Math.min(0.05, this.clock.getDelta());
    for (const tw of [...this.tweens]) { tw.t += dt / tw.dur; tw.step(Math.min(1, tw.t)); if (tw.t >= 1) { this.tweens.splice(this.tweens.indexOf(tw), 1); tw.done?.(); } }
    this.controls.update();
    if (this.exp?.update) try { this.exp.update(dt, this.clock.elapsedTime); } catch (e) { console.error(e); this.exp.update = null; }
    this.renderer.render(this.scene, this.camera);
    this.labels.update();
    this.onFrame?.();
  }
}
export { THREE };
