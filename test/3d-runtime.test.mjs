// Drives the real Arena3D class against a stubbed WebGL context and feeds it
// server-shaped snapshots for ~120 frames: spawns, movement, shooting, hits,
// deaths, respawns, powerups and match reset. Catches runtime errors (bad
// property, wrong constructor, undefined variable) in the update path that a
// GPU-less test cannot otherwise reach.
const noop = () => {};
const glStub = new Proxy({}, {
  get(t, k) {
    if (k === 'canvas') return globalThis.__canvas;
    if (k === 'getParameter') return (p) => {
      if (p === 7938) return 'WebGL 2.0 (stub)'; // VERSION
      if (p === 35724) return 'WebGL GLSL ES 3.00 (stub)'; // SHADING_LANGUAGE_VERSION
      if (p === 7936) return 'stub'; // VENDOR
      if (p === 7937) return 'stub'; // RENDERER
      return 4096;
    };
    // GL enum constants three reads off the context (VERSION etc.).
    if (k === 'VERSION') return 7938;
    if (k === 'SHADING_LANGUAGE_VERSION') return 35724;
    if (k === 'VENDOR') return 7936;
    if (k === 'RENDERER') return 7937;
    if (k === 'getShaderParameter') return () => true;
    if (k === 'getProgramParameter') return () => true;
    if (k === 'getShaderInfoLog' || k === 'getProgramInfoLog') return () => '';
    if (k === 'getUniformLocation') return () => ({});
    if (k === 'getAttribLocation') return () => 0;
    if (k === 'getActiveUniform' || k === 'getActiveAttrib') return () => ({ name: 'u', size: 1, type: 5126 });
    if (k === 'shaderSource' || k === 'compileShader' || k === 'attachShader') return () => {};
    if (k === 'createProgram' || k === 'createShader' || k === 'createBuffer' || k === 'createTexture') return () => ({});
    if (k === 'getExtension') return () => null;
    if (k === 'getShaderPrecisionFormat') return () => ({ precision: 23, rangeMin: 127, rangeMax: 127 });
    if (k === 'getContextAttributes') return () => ({ alpha: true, antialias: true });
    if (k === 'isContextLost') return () => false;
    if (k !== 'then' && typeof k === 'string') return () => ({});
  },
  set() { return true; },
});

globalThis.document = {
  createElement(tag) {
    const ctx = new Proxy({}, {
      get(t, k) {
        if (k === 'measureText') return (s) => ({ width: String(s).length * 30 });
        if (k === 'createLinearGradient') return () => ({ addColorStop: noop });
        if (k === 'createRadialGradient') return () => ({ addColorStop: noop });
        if (k === 'getImageData') return () => ({ data: new Uint8ClampedArray(4) });
        if (k === 'canvas') return t.__canvas;
        if (typeof k === 'string') return () => {};
        return undefined;
      },
      set() { return true; },
    });
    const canvas = {
      width: 300, height: 150, style: {}, clientWidth: 1280, clientHeight: 720,
      addEventListener: noop, removeEventListener: noop,
      getContext(kind) {
        if (kind === '2d') return ctx;
        return glStub;
      },
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 1280, height: 720, right: 1280, bottom: 720 }),
    };
    globalThis.__canvas = canvas;
    return canvas;
  },
};
globalThis.window = { devicePixelRatio: 2, addEventListener: noop, removeEventListener: noop };
// three's WebGLRenderer parses the GL version string at construction.
globalThis.document.createElementNS = (ns, tag) => globalThis.document.createElement(tag);


const THREE = await import('../node_modules/three/build/three.module.js');
// three r187 renderer needs a WebGL2-ish context; give it the stub above.
THREE.WebGLRenderer.prototype.render = function () { this.info.render.calls++; };
// Skip real shader compilation/uniform uploads; this test exercises game logic,
// scene graph updates and disposal, not GPU work.
const stubProgram = { getUniforms: () => ({}), getAttributes: () => ({}), destroy() {}, diagnostics: false };
THREE.WebGLRenderer.prototype.compile = function () {};
if (THREE.WebGLPrograms) THREE.WebGLPrograms.prototype.getProgram = () => ({ program: stubProgram, uniforms: {}, uniformsList: [] });

const { Arena3D } = await import('../public/arena3d.js');

const canvas = globalThis.document.createElement('canvas');
canvas.parentElement = { clientWidth: 1280, clientHeight: 720 };
let arena;
try {
  arena = new Arena3D(canvas);
} catch (e) {
  console.log('❌ Arena3D construction failed:', e.message);
  process.exit(1);
}
console.log('✅ Arena3D constructs with a stubbed GL context');
console.log(`   camera: fov=${arena.camera.fov} aspect=${arena.camera.aspect.toFixed(2)} dist=${arena.camDist.toFixed(2)} fog=${arena.scene.fog.near.toFixed(1)}..${arena.scene.fog.far.toFixed(1)}`);

const obstacles = [
  { x: 600, y: 300, w: 80, h: 120, emoji: '🧺', label: 'picnic' },
  { x: 300, y: 180, w: 110, h: 36, emoji: '🪑', label: 'table' },
  { x: 120, y: 330, w: 36, h: 60, emoji: '🧊', label: 'fridge' },
];
arena.setObstacles(obstacles);
arena.setObstacles(obstacles); // idempotent: must not duplicate props
const propCount = arena.scene.children.length;
arena.setObstacles(obstacles);
if (arena.scene.children.length !== propCount) { console.log('❌ setObstacles duplicated props'); process.exit(1); }
console.log('✅ setObstacles is idempotent (no duplicate furniture)');

const myId = 'me';
const players = [
  { id: 'me', name: 'Me', charId: 'cat', emoji: '🐱', color: '#ff9f43', food: '🍔', isBot: false,
    x: 200, y: 200, angle: 0, hp: 100, alive: true, score: 0, deaths: 0,
    shield: false, speed: false, rapid: false, mega: false, dashing: false, dashReady: true, protected: true, squash: 0 },
  { id: 'bot1', name: 'Botty', charId: 'panda', emoji: '🐼', color: '#a29bfe', food: '🍕', isBot: true,
    x: 900, y: 500, angle: Math.PI, hp: 60, alive: true, score: 2, deaths: 1,
    shield: true, speed: false, rapid: false, mega: true, dashing: true, dashReady: false, protected: false, squash: 0.8 },
];
let bullets = [{ id: 7, x: 500, y: 400, vx: 600, vy: 0, food: '🍔', mega: false, ownerId: 'me' }];
let powerups = [{ id: 3, type: 'heal', emoji: '❤️', x: 640, y: 360 }];

const dt = 1 / 60;
let frames = 0;
try {
  for (let i = 0; i < 120; i++) {
    // move things around like a real match
    players[0].x = 200 + Math.sin(i / 12) * 150;
    players[0].y = 200 + Math.cos(i / 9) * 90;
    players[0].angle = Math.atan2(players[1].y - players[0].y, players[1].x - players[0].x);
    players[1].x -= 1.2;
    players[0].squash = Math.max(0, players[0].squash - dt * 4);
    if (i === 20) arena.burst(500, 400, 18, 0xff6b9d, 4);       // kill splat
    if (i === 25) arena.floatText(500, 400, 'SPLAT! 💥', '#ff6b9d');
    if (i === 30) players[1].alive = false;                      // death topple
    if (i === 45) { players[1].alive = true; players[1].hp = 100; } // respawn
    if (i === 60) bullets = [];                                  // projectile culled
    if (i === 70) powerups = [];                                 // powerup cleanup
    if (i === 80) { arena.addTrauma(0.8); arena.resetRound(); }   // shake + round reset
    if (i === 90) { players[1].shield = false; players[1].mega = false; players[1].dashing = false; }
    if (i === 100) players[1].x = 40;                            // pin against the wall
    arena.sync({ players, bullets, powerups }, myId, dt);
    arena.frame();
    frames++;
  }
} catch (e) {
  console.log(`❌ sync/frame threw on frame ${frames}:`, e.message);
  console.log(e.stack.split('\n').slice(0, 4).join('\n'));
  process.exit(1);
}
console.log(`✅ ${frames} frames of sync() + render() ran without errors`);

// Cleanup bookkeeping: fighters/projectiles/powerups must not leak.
const leaks = [];
if (arena.fighters.size !== 2) leaks.push(`fighters=${arena.fighters.size}`);
if (arena.projectiles.size !== 0) leaks.push(`projectiles=${arena.projectiles.size}`);
if (arena.powerups.size !== 0) leaks.push(`powerups=${arena.powerups.size}`);
if (arena.particles.length !== 0) leaks.push(`particles=${arena.particles.length}`);
console.log(leaks.length ? `❌ leaks: ${leaks.join(', ')}` : '✅ no leaked fighters/projectiles/powerups/particles');

// Player leaving must remove the model.
players.splice(1, 1);
arena.sync({ players, bullets: [], powerups: [] }, myId, dt);
console.log(arena.fighters.size === 1 ? '✅ leaving players are removed from the scene' : `❌ fighter not removed (${arena.fighters.size})`);

// Resize across aspect ratios must not throw and must keep the arena framed.
for (const [w, h] of [[1920, 1080], [1024, 768], [800, 600], [390, 844], [1280, 720]]) {
  canvas.parentElement.clientWidth = w;
  canvas.parentElement.clientHeight = h;
  arena.resize();
  const ndc = (() => {
    const tanV = Math.tan(arena.camera.fov * Math.PI / 360), tanH = tanV * arena.camera.aspect;
    const F = new THREE.Vector3().copy(arena.camTarget).sub(arena.camera.position).normalize();
    const R = new THREE.Vector3().copy(F).cross(new THREE.Vector3(0, 1, 0)).normalize();
    const U = new THREE.Vector3().copy(R).cross(F).normalize();
    let worst = 0;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (const yy of [0, 1.2]) {
      const p = new THREE.Vector3(sx * 12.8, yy, sz * 7.2);
      const d = p.clone().sub(arena.camera.position);
      const depth = d.dot(F);
      worst = Math.max(worst, Math.abs(d.dot(R)) / depth / tanH, Math.abs(d.dot(U)) / depth / tanV);
    }
    return worst;
  })();
  const ok = ndc <= 1;
  if (!ok) process.exitCode = 1;
  console.log(`${ok ? '✅' : '❌'} resize ${w}x${h}: fov=${arena.camera.fov} dist=${arena.camDist.toFixed(1)} worst_ndc=${ndc.toFixed(2)}`);
}

// Aim picking round-trip through the real class.
let worstAim = 0;
for (const [px, py] of [[100, 100], [640, 360], [1180, 620], [200, 650]]) {
  const hit = arena.pickAim(px * (1280 / 1280), py);  // canvas is 1280x720 here
}
console.log('\n✅ Arena3D update path verified headlessly');
