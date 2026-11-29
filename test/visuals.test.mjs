/**
 * Visual regressions from the user's screenshots:
 *   1. black squares flying around  -> emoji textures missing an emoji font
 *   2. faceless critters            -> faces were billboards losing the depth test
 *   3. washed out / washed-white    -> ACES tone mapping on a pastel palette
 *   4. weak contrast props          -> white-on-white fridges and basket
 * These are locked down here.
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
    if (typeof k === 'string') return () => ({});
    return undefined;
  },
  set() { return true; },
});
let canvasCount = 0;
const drawnText = [];
globalThis.document = {
  hidden: false, addEventListener: noop, removeEventListener: noop,
  createElement(tag) {
    const ctx = new Proxy({}, {
      get(t, k) {
        if (k === 'measureText') return (s) => ({ width: String(s).length * 30 });
        if (k === 'createLinearGradient' || k === 'createRadialGradient') return () => ({ addColorStop: noop });
        if (k === 'fillText' || k === 'strokeText') return (txt) => drawnText.push(String(txt));
        if (typeof k === 'string') return () => {};
        return undefined;
      },
      set() { return true; },
    });
    if (tag === 'canvas') canvasCount++;
    const canvas = {
      width: 1, height: 1, style: {}, clientWidth: 1280, clientHeight: 720,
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

const mod = await import('../public/arena3d.js');
const { Arena3D, buildFighter, buildObstacle, faceTexture } = mod;

let bad = 0;
const check = (c, l, extra = '') => { if (c) console.log('✅', l); else { bad++; console.log('❌', l, extra); } };

// --- 1. no emoji glyphs are ever drawn into a texture ---------------------
check(typeof faceTexture === 'undefined', 'the emoji-texture helper is gone (it produced black squares)');
const canvas = document.createElement('canvas');
canvas.parentElement = { clientWidth: 1280, clientHeight: 720 };
const arena = new Arena3D(canvas);
const drawnBefore = drawnText.length;

// every snack type the server can send
const FOODS = ['🍔', '🍩', '🍕', '🍟', '🧁', '🍦', '🌮', '🍪'];
for (const f of FOODS) {
  const mesh = arena._snackMesh(f, false);
  let meshes = 0;
  mesh.traverse((o) => { if (o.isMesh) meshes++; });
  if (meshes < 1) { bad++; console.log('❌ snack has no geometry:', f); }
}
console.log(`✅ all ${FOODS.length} snacks are real 3D geometry`);
check(!drawnText.slice(drawnBefore).some((t) => /\p{Extended_Pictographic}/u.test(t)),
  'no emoji characters are drawn into any canvas texture during a match',
  JSON.stringify(drawnText.slice(drawnBefore).slice(0, 5)));

// --- 2. critters have a geometric face -----------------------------------
const fighter = buildFighter({ color: '#ff9f43', emoji: '🐱', food: '🍔', name: 'Test', isBot: false, isMe: true });
const face = fighter.userData.faceGroup;
check(!!face, 'fighter exposes a face group');
let eyes = 0, pupils = 0, cheeks = 0;
face.traverse((o) => {
  if (!o.isMesh) return;
  const col = o.material && o.material.color ? o.material.color.getHex() : 0;
  if (col === 0xffffff) eyes++;
  if (col === 0x2b2320) pupils++;
  if (col === 0xff9bb5) cheeks++;
});
check(eyes === 2, 'two white eyes', String(eyes));
check(pupils >= 3, 'dark pupils + nose + smile', String(pupils));
check(cheeks === 2, 'two rosy cheeks', String(cheeks));
const faceZ = [];
face.traverse((o) => { if (o.isMesh) faceZ.push(o.position.z); });
check(Math.max(...faceZ) > 0.1, 'face parts sit proud of the body (not z-fighting inside it)');

// --- 3. tone mapping stays off -----------------------------------------
check(arena.renderer.toneMapping === THREE.NoToneMapping, 'ACES tone mapping stays off (pastel palette)');

// --- 4. props have distinguishable colours -----------------------------
const seen = new Set();
for (const o of [
  { x: 10, y: 10, w: 80, h: 120, label: 'picnic' },
  { x: 10, y: 10, w: 110, h: 36, label: 'table' },
  { x: 10, y: 10, w: 36, h: 60, label: 'fridge' },
]) {
  const g = buildObstacle(o);
  let hexes = [];
  g.traverse((m) => { if (m.isMesh && m.material && m.material.color) hexes.push(m.material.color.getHex()); });
  seen.add(`${o.label}:${hexes[0] || 0}`);
  check(hexes.length > 0, `${o.label} prop has coloured meshes`);
}
check(seen.size === 3, 'the three prop types use different colours', [...seen].join(', '));

// --- 5. powerup gems, not emoji planes ---------------------------------
arena.sync({
  players: [{ id: 'me', name: 'Me', emoji: '🐱', color: '#ff9f43', food: '🍔', isBot: false,
    x: 100, y: 100, angle: 0, hp: 100, alive: true, score: 0, deaths: 0, shield: false,
    speed: false, rapid: false, mega: false, dashing: false, dashReady: true, protected: false, squash: 0 }],
  bullets: [],
  powerups: [{ id: 1, type: 'heal', emoji: '❤️', x: 300, y: 300 }],
}, 'me', 1 / 60);
const puGroup = arena.powerups.get(1);
let octa = false;
puGroup.traverse((o) => { if (o.isMesh && o.geometry && o.geometry.type === 'OctahedronGeometry') octa = true; });
check(octa, 'powerups render as coloured gems');

console.log(bad ? `\n❌ ${bad} visual regression(s)` : '\n✅ all visual regressions covered');
process.exit(bad ? 1 : 0);
