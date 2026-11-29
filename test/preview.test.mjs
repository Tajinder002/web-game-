/**
 * Headless checks for the lobby 3D character preview + mobile support.
 * Uses a stubbed WebGL context, so no GPU is needed.
 */
const noop = () => {};
const glStub = new Proxy({}, {
  get(t, k) {
    if (k === 'canvas') return globalThis.__canvas;
    if (k === 'VERSION') return 7938;
    if (k === 'SHADING_LANGUAGE_VERSION') return 35724;
    if (k === 'VENDOR' || k === 'RENDERER') return 7936;
    if (k === 'getParameter') return (p) => (p === 7938 ? 'WebGL 2.0 (stub)' : 4096);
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

const listeners = new Map();
globalThis.document = {
  hidden: false,
  addEventListener: (ev, fn) => { (listeners.get(ev) || listeners.set(ev, []).get(ev)).push(fn); },
  removeEventListener: noop,
  createElement(tag) {
    const ctx = new Proxy({}, {
      get(t, k) {
        if (k === 'measureText') return (s) => ({ width: String(s).length * 30 });
        if (k === 'createLinearGradient') return () => ({ addColorStop: noop });
        if (k === 'createRadialGradient') return () => ({ addColorStop: noop });
        if (typeof k === 'string') return () => {};
        return undefined;
      },
      set() { return true; },
    });
    const canvas = {
      width: 300, height: 150, style: {}, clientWidth: 300, clientHeight: 300,
      addEventListener: noop, removeEventListener: noop,
      getContext: (kind) => (kind === '2d' ? ctx : glStub),
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 300, height: 300, right: 300, bottom: 300 }),
      setAttribute: noop,
    };
    globalThis.__canvas = canvas;
    return canvas;
  },
};
globalThis.window = {
  devicePixelRatio: 3, addEventListener: noop, removeEventListener: noop,
  matchMedia: () => ({ matches: true }), // pretend to be a phone
  innerWidth: 390, innerHeight: 844,
};
Object.defineProperty(globalThis, 'navigator', {
  value: { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile/15E148' },
  configurable: true,
});

const THREE = await import('../node_modules/three/build/three.module.js');
THREE.WebGLRenderer.prototype.render = function () { this.info.render.calls++; };
THREE.WebGLRenderer.prototype.compile = function () {};
if (THREE.WebGLPrograms) THREE.WebGLPrograms.prototype.getProgram = () => ({ program: {}, uniforms: {}, uniformsList: [] });

const { CharacterPreview } = await import('../public/charPreview.js');

let bad = 0;
const check = (c, l, extra = '') => { if (c) console.log('✅', l); else { bad++; console.log('❌', l, extra); } };

// --- build a fake container -------------------------------------------------
const container = {
  clientWidth: 260, clientHeight: 260, children: [],
  appendChild(el) { this.children.push(el); },
};

const p = new CharacterPreview(container);
check(container.children.length === 1, 'preview mounts a canvas into its container');
check(p.renderer.getPixelRatio() <= 2, 'pixel ratio is capped (no 3x phone DPR)', String(p.renderer.getPixelRatio()));

// first character
p.setCharacter({ emoji: '🐱', color: '#ff9f43', food: '🍔' });
check(!!p.model, 'selecting a character builds a 3D model');
p.frame();
let meshCount = 0;
p.model.traverse((o) => { if (o.isMesh) meshCount++; });
check(meshCount > 4, 'model has body/ears/feet/snack parts', String(meshCount));

// switching characters replaces the model (no leak of the old one)
const first = p.model;
p.setCharacter({ emoji: '🐰', color: '#ff6b9d', food: '🍩' });
check(p.model !== first, 'picking another cutie swaps the 3D model');
check(!p.scene.children.includes(first), 'the old model is removed from the scene');

// turntable actually animates
const r0 = p.model.rotation.y;
p.frame(); p.frame();
check(p.model.rotation.y > r0, 'model rotates on the turntable', `${r0} -> ${p.model.rotation.y}`);

// hidden lobby => no render work
let renders = 0;
const realRender = p.renderer.render.bind(p.renderer);
p.renderer.render = () => { renders++; };
p.visible = false;
p.frame();
check(renders === 0, 'preview stops rendering when hidden', String(renders));
p.visible = true;
p.frame();
check(renders === 1, 'preview resumes rendering when visible', String(renders));
p.renderer.render = realRender;

// layout: square on desktop, still square in the narrow box it gets on phones
p.resize();
check(p.camera.aspect > 0.5 && p.camera.aspect < 2, 'camera aspect follows the container', String(p.camera.aspect.toFixed(2)));

// dispose is clean
p.dispose();
check(true, 'dispose() runs without throwing');

// --- gameplay quality tiers ------------------------------------------------
globalThis.document.createElement = ((orig) => (tag) => {
  const el = orig(tag);
  el.parentElement = { clientWidth: 1280, clientHeight: 720 };
  return el;
})(globalThis.document.createElement);
const { Arena3D } = await import('../public/arena3d.js');
const arena = new Arena3D(globalThis.document.createElement('canvas'));
check(arena.isMobile === true, 'Arena3D detects a mobile device');
check(arena.renderer.shadowMap.enabled === false, 'mobile tier disables the shadow map (perf)');
check(arena.pixelCap === 1.5, 'mobile pixel cap is 1.5 instead of 2', String(arena.pixelCap));
check(Math.abs(arena.camera.fov - 46) < 0.01, 'landscape mobile keeps the default lens', String(arena.camera.fov));
// portrait: narrow container must get the wide lens
const portraitArena = new Arena3D(globalThis.document.createElement('canvas'));
portraitArena.canvas.parentElement = { clientWidth: 390, clientHeight: 844 };
portraitArena.resize();
check(Math.abs(portraitArena.camera.fov - 70) < 0.01, 'portrait phone gets the wide lens', String(portraitArena.camera.fov));
check(portraitArena.camera.aspect < 0.6, 'portrait aspect is detected', portraitArena.camera.aspect.toFixed(2));

console.log(bad ? `\n❌ ${bad} preview/mobile problem(s)` : '\n✅ lobby 3D preview + mobile tiers verified');
process.exit(bad ? 1 : 0);
