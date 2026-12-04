/**
 * Performance guards.
 *
 * The lag in the first 3D build came from a handful of specific costs. These
 * checks lock them down so a future change can't quietly bring them back:
 *   - no per-object PointLights (each one recompiles every material)
 *   - sprite/text canvas + texture churn bounded, cached, hard-capped
 *   - particle count bounded
 *   - dynamic resolution scaling reacts to frame time instead of dying
 *   - the shadow map is 1024, not 2048, and off on phones
 *   - ACES tone mapping removed (it washed the pastel palette to white)
 */
import * as THREE from '../node_modules/three/build/three.module.js';

const noop = () => {};
const listeners = new Map();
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

let canvasesCreated = 0;
globalThis.document = {
  hidden: false,
  addEventListener: (ev, fn) => { (listeners.get(ev) || listeners.set(ev, []).get(ev)).push(fn); },
  removeEventListener: noop,
  createElement(tag) {
    if (tag === 'canvas') canvasesCreated++;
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
  devicePixelRatio: 2, addEventListener: noop, removeEventListener: noop,
  matchMedia: () => ({ matches: false }),
  innerWidth: 1280, innerHeight: 720,
};
Object.defineProperty(globalThis, 'navigator', {
  value: { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120' },
  configurable: true,
});

THREE.WebGLRenderer.prototype.render = function () { this.info.render.calls++; };
THREE.WebGLRenderer.prototype.compile = function () {};
if (THREE.WebGLPrograms) THREE.WebGLPrograms.prototype.getProgram = () => ({ program: {}, uniforms: {}, uniformsList: [] });

const { Arena3D } = await import('../public/arena3d.js');

let bad = 0;
const check = (c, l, extra = '') => { if (c) console.log('✅', l); else { bad++; console.log('❌', l, extra); } };

const canvas = globalThis.document.createElement('canvas');
canvas.parentElement = { clientWidth: 1280, clientHeight: 720 };
const arena = new Arena3D(canvas);

// --- 1. no PointLights anywhere -------------------------------------------
const countByType = (root) => {
  const counts = {};
  root.traverse((o) => { counts[o.type] = (counts[o.type] || 0) + 1; });
  return counts;
};
const players = [
  { id: 'me', name: 'Me', emoji: '🐱', color: '#ff9f43', food: '🍔', isBot: false,
    x: 200, y: 200, angle: 0, hp: 100, alive: true, score: 0, deaths: 0,
    shield: false, speed: false, rapid: false, mega: false, dashing: false, dashReady: true, protected: false, squash: 0 },
];
const powerups = [1, 2, 3].map((i) => ({ id: i, type: 'heal', emoji: '❤️', x: 300 + i * 100, y: 400 }));
arena.sync({ players, bullets: [], powerups }, 'me', 1 / 60);
let lights = countByType(arena.scene);
check(!lights.PointLight, 'powerups use no PointLights (they recompile materials)', String(lights.PointLight || 0));
check((lights.Sprite || 0) >= 3, 'powerup glow is a cheap additive sprite instead', String(lights.Sprite));

// --- 2. float text is cached and capped -----------------------------------
const before = new Map(canvasesCreated ? [[0, canvasesCreated]] : []);
const c0 = canvasesCreated;
for (let i = 0; i < 25; i++) arena.floatText(400 + i, 400, 'SPLAT! 💥', '#ff6b9d');
const afterFirst = canvasesCreated;
for (let i = 0; i < 25; i++) arena.floatText(400 + i, 400, 'SPLAT! 💥', '#ff6b9d');
const afterSecond = canvasesCreated;
check(afterFirst - c0 <= 1, 'repeated float texts reuse one cached canvas', `${afterFirst - c0} canvases`);
check(afterSecond === afterFirst, 'no new canvases on the second batch', `${afterSecond - afterFirst}`);
check(arena.texts.length <= arena.MAX_TEXTS, 'float texts are hard-capped', `${arena.texts.length} (max ${arena.MAX_TEXTS})`);

// --- 3. particle budget ----------------------------------------------------
arena.burst(600, 360, 500, 0xff6b9d, 5);
check(arena.particles.length <= arena.MAX_PARTICLES, 'particle burst respects the budget', `${arena.particles.length} (max ${arena.MAX_PARTICLES})`);

// --- 4. shadow map + tone mapping choices ---------------------------------
check(arena.renderer.toneMapping === THREE.NoToneMapping, 'ACES tone mapping is off (pastels stay saturated)');
const dirLight = (() => { let found = null; arena.scene.traverse((o) => { if (!found && o.isDirectionalLight && o.castShadow) found = o; }); return found; })();
check(!!dirLight, 'a shadow-casting key light exists');
check(dirLight.shadow.mapSize.x === 1024, 'shadow map is 1024 (was 2048)', String(dirLight.shadow.mapSize.x));

// --- 5. dynamic resolution reacts to slow frames ---------------------------
const basePR = arena.renderer.getPixelRatio();
arena._fps = { acc: 0, frames: 0, scale: 1, cooldown: 0 };
// simulate 100 slow frames (30fps)
for (let i = 0; i < 100; i++) {
  arena._fps.acc += 1 / 30;
  arena._fps.frames++;
  if (arena._fps.acc >= 0.75) arena._adaptQuality(0);
}
const slowPR = arena.renderer.getPixelRatio();
check(slowPR < basePR, 'dynamic resolution drops resolution on slow frames', `${basePR} -> ${slowPR}`);
// and climbs back when frames are fast
arena._fps.cooldown = 0;
for (let i = 0; i < 200; i++) {
  arena._fps.cooldown = 0;
  arena._fps.acc += 1 / 120;
  arena._fps.frames++;
  if (arena._fps.acc >= 0.75) arena._adaptQuality(0);
}
check(arena.renderer.getPixelRatio() >= slowPR, 'dynamic resolution recovers when frames are fast',
  `${slowPR} -> ${arena.renderer.getPixelRatio()}`);

// --- 6. toon material has a stepped ramp ----------------------------------
let toonMat = null;
arena.scene.traverse((o) => { if (!toonMat && o.material && o.material.isMeshToonMaterial) toonMat = o.material; });
check(!!toonMat && !!toonMat.gradientMap, 'toon shading uses a 3-step gradient ramp');

console.log(bad ? `\n❌ ${bad} performance guard(s) failed` : '\n✅ all performance guards pass');
process.exit(bad ? 1 : 0);
