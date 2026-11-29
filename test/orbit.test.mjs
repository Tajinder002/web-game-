/**
 * Third-person orbit camera checks.
 *
 * The naive orbit kept a fixed camera distance, which crops the arena corners
 * by ~1.9x as soon as you look along the diagonal of the wide rectangle. These
 * checks drive the real Arena3D.look()/frame loop and assert the whole play
 * area stays in frame at every angle, and that aim picking still round-trips.
 */
const noop = () => {};
const glStub = new Proxy({}, {
  get(t, k) {
    if (k === 'canvas') return globalThis.__canvas;
    if (k === 'VERSION') return 7938;
    if (k === 'SHADING_LANGUAGE_VERSION') return 35724;
    if (k === 'VENDOR' || k === 'RENDERER') return 7936;
    if (k === 'getParameter') return () => 'WebGL 2.0 (stub)';
    if (k === 'getShaderParameter' || k === 'getProgramParameter') return () => true;
    if (k === 'getShaderInfoLog' || k === 'getProgramInfoLog') return () => '';
    if (k === 'getUniformLocation') return () => ({});
    if (k === 'getAttribLocation') return () => 0;
    if (k === 'getActiveUniform' || k === 'getActiveAttrib') return () => ({ name: 'u', size: 1, type: 5126 });
    if (typeof k === 'string') return () => ({});
    return undefined;
  },
  set() { return true; },
});

globalThis.document = {
  hidden: false,
  addEventListener: noop,
  removeEventListener: noop,
  createElement(tag) {
    const ctx = new Proxy({}, {
      get(t, k) {
        if (k === 'measureText') return (s) => ({ width: String(s).length * 30 });
        if (k === 'createLinearGradient' || k === 'createRadialGradient') return () => ({ addColorStop: noop });
        if (typeof k === 'string') return () => {};
        return undefined;
      },
      set() { return true; },
    });
    const canvas = {
      width: 300, height: 150, style: {}, clientWidth: 1280, clientHeight: 720,
      addEventListener: noop, removeEventListener: noop,
      getContext: (kind) => (kind === '2d' ? ctx : glStub),
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 1280, height: 720, right: 1280, bottom: 720 }),
      setAttribute: noop,
    };
    globalThis.__canvas = canvas;
    return canvas;
  },
};
globalThis.window = {
  devicePixelRatio: 1, addEventListener: noop, removeEventListener: noop,
  matchMedia: () => ({ matches: false }), innerWidth: 1280, innerHeight: 720,
};
Object.defineProperty(globalThis, 'navigator', {
  value: { userAgent: 'Mozilla/5.0 (X11; Linux x86_64) Chrome/120' }, configurable: true,
});

const THREE = await import('../node_modules/three/build/three.module.js');
THREE.WebGLRenderer.prototype.render = function () { this.info.render.calls++; };
THREE.WebGLRenderer.prototype.compile = function () {};
if (THREE.WebGLPrograms) THREE.WebGLPrograms.prototype.getProgram = () => ({ program: {}, uniforms: {}, uniformsList: [] });

const { Arena3D, toX, toZ } = await import('../public/arena3d.js');

let bad = 0;
const check = (c, l, extra = '') => { if (c) console.log('✅', l); else { bad++; console.log('❌', l, extra); } };

const canvas = document.createElement('canvas');
canvas.parentElement = { clientWidth: 1280, clientHeight: 720 };
const arena = new Arena3D(canvas);

// --- 1. a full 360° orbit keeps the arena framed --------------------------
function worstNdc() {
  const cam = arena.camera;
  const tanV = Math.tan((cam.fov * Math.PI) / 360);
  const tanH = tanV * cam.aspect;
  const F = arena.camTarget.clone().sub(cam.position).normalize();
  let R = F.clone().cross(new THREE.Vector3(0, 1, 0));
  if (R.lengthSq() < 1e-6) R.set(1, 0, 0);
  R.normalize();
  const U = R.clone().cross(F).normalize();
  let worst = 0;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (const y of [0, 1.2]) {
    const p = new THREE.Vector3(sx * 12.8, y, sz * 7.2);
    const d = p.clone().sub(cam.position);
    const depth = d.dot(F);
    if (depth <= 0.01) return Infinity;
    worst = Math.max(worst, Math.abs(d.dot(R)) / depth / tanH, Math.abs(d.dot(U)) / depth / tanV);
  }
  return worst;
}

const YAW_STEPS = 24;
let worstAll = 0;
let cropped = 0;
for (let i = 0; i < YAW_STEPS; i++) {
  // drag the look control the equivalent of 360/24 degrees
  const px = (360 / YAW_STEPS) * (Math.PI / 180) / 0.0032;
  arena.look(-px, 0);
  for (let f = 0; f < 30; f++) arena._applyOrbit(1 / 60); // settle the smoothing
  arena.camera.position.copy(arena.camBase);
  arena.camera.lookAt(arena.camTarget);
  arena.camera.updateMatrixWorld();
  const w = worstNdc();
  worstAll = Math.max(worstAll, w);
  if (w > 1.02) cropped++;
}
check(cropped === 0, `arena stays framed through ${YAW_STEPS} orbit angles`, `worst ndc ${worstAll.toFixed(2)}, ${cropped} cropped`);

// --- 2. pitch limits -------------------------------------------------------
arena.resetView();
for (let f = 0; f < 40; f++) arena._applyOrbit(1 / 60);
arena.look(0, 10000);            // look fully down
for (let f = 0; f < 40; f++) arena._applyOrbit(1 / 60);
const downPitch = arena._orbitPitchAngle;
arena.look(0, -20000);           // look fully up
for (let f = 0; f < 40; f++) arena._applyOrbit(1 / 60);
const upPitch = arena._orbitPitchAngle;
check(Math.abs(upPitch - downPitch) <= 1.12, 'pitch is clamped in both directions',
  `${downPitch.toFixed(2)} .. ${upPitch.toFixed(2)} rad`);
check(arena.camera.position.y > 0.5, 'camera never dives under the floor', arena.camera.position.y.toFixed(2));

// --- 3. aim picking still round-trips while orbited -----------------------
let worstErr = 0;
for (const yawTurns of [0, 1, 2]) {
  arena.resetView();
  for (let i = 0; i < yawTurns * 8; i++) arena.look(-300, 0);
  for (let f = 0; f < 40; f++) arena._applyOrbit(1 / 60);
  arena.camera.position.copy(arena.camBase);
  arena.camera.lookAt(arena.camTarget);
  arena.camera.updateMatrixWorld();

  for (const [px, py] of [[640, 360], [320, 240], [960, 500]]) {
    const v = new THREE.Vector3(toX(px), arena.aimHeight, toZ(py)).project(arena.camera);
    const sx = (v.x * 0.5 + 0.5) * 1280;
    const sy = (-v.y * 0.5 + 0.5) * 720;
    const back = arena.pickAim(sx, sy);
    if (!back) { worstErr = Infinity; continue; }
    worstErr = Math.max(worstErr, Math.hypot(back.x - px, back.y - py));
  }
}
check(worstErr < 2, 'mouse aim round-trips through the orbited camera', `${worstErr.toFixed(3)} sim px`);

// --- 4. resize keeps the orbit and the framing ---------------------------
arena.resetView();
arena.look(-500, 120);
for (let f = 0; f < 40; f++) arena._applyOrbit(1 / 60);
const yawBefore = arena.orbitYaw;
canvas.parentElement = { clientWidth: 390, clientHeight: 844 }; // portrait phone
arena.resize();
check(Math.abs(arena.orbitYaw - yawBefore) < 0.01, 'switching to portrait keeps your look angle');
const wPortrait = worstNdc();
check(wPortrait <= 1.02, 'portrait phone still frames the whole arena', wPortrait.toFixed(2));

// --- 5. reset view -------------------------------------------------------
arena.resetView();
for (let f = 0; f < 60; f++) arena._applyOrbit(1 / 60);
check(Math.abs(arena.orbitYaw) < 0.01 && Math.abs(arena.orbitPitch) < 0.01, 'resetView returns to the default angle');

console.log(bad ? `\n❌ ${bad} orbit problem(s)` : '\n✅ third-person orbit camera verified');
process.exit(bad ? 1 : 0);
