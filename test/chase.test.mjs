/**
 * PUBG-style chase camera + audio engine checks (headless, no GPU/audio device).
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
  hidden: false, addEventListener: noop, removeEventListener: noop,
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

const { Arena3D } = await import('../public/arena3d.js');

let bad = 0;
const check = (c, l, extra = '') => { if (c) console.log('✅', l); else { bad++; console.log('❌', l, extra); } };

const canvas = document.createElement('canvas');
canvas.parentElement = { clientWidth: 1280, clientHeight: 720 };
const arena = new Arena3D(canvas);

const mkPlayer = (x, y, angle) => ({
  id: 'me', name: 'Me', emoji: '🐱', color: '#ff9f43', food: '🍔', isBot: false,
  x, y, angle, hp: 100, alive: true, score: 0, deaths: 0,
  shield: false, speed: false, rapid: false, mega: false, dashing: false,
  dashReady: true, protected: false, squash: 0,
});

// --- camera modes ---------------------------------------------------------
check(arena.mode === 'tactical', 'default camera is tactical (whole arena)');
check(arena.toggleMode() === 'chase', 'toggle switches to chase');
check(arena.toggleMode() === 'tactical', 'toggle switches back');

arena.setMode('chase');
arena.sync({ players: [mkPlayer(640, 360, 0)], bullets: [], powerups: [] }, 'me', 1 / 60);
let selfHidden = false;
for (let i = 0; i < 20; i++) {
  arena.sync({ players: [mkPlayer(640, 360, 0)], bullets: [], powerups: [] }, 'me', 1 / 60);
  arena.frame();
  if (arena._meModel && arena._meModel.visible === false) selfHidden = true;
}
check(selfHidden, 'in chase cam your own model is hidden (like first person)');

// camera should sit BEHIND the character: player faces +x (angle 0), so the
// camera must be at smaller x than the player.
const px = 640, py = 360;
const S = 0.02, halfX = 1280 * S / 2, halfZ = 720 * S / 2;
const worldX = px * S - halfX, worldZ = py * S - halfZ;
const camX = arena.chasePos.x, camZ = arena.chasePos.z;
check(camX < worldX, 'chase camera sits behind a critter facing +x', `cam ${camX.toFixed(2)} vs player ${worldX.toFixed(2)}`);
check(arena.chasePos.y > 1.5, 'chase camera rides above the floor', arena.chasePos.y.toFixed(2));
check(Math.abs(camZ - worldZ) < 2.5, 'chase camera stays roughly in line with the player', (camZ - worldZ).toFixed(2));

// facing the other way must flip the camera to the other side
for (let i = 0; i < 60; i++) {
  arena.sync({ players: [mkPlayer(640, 360, Math.PI)], bullets: [], powerups: [] }, 'me', 1 / 60);
  if (process.env.DBG && i % 10 === 0) console.log('    step', i, 'chasePos.x', arena.chasePos.x.toFixed(2));
  arena.frame();
  if (process.env.DBG && i % 10 === 0) console.log('      after frame', arena.chasePos.x.toFixed(2));
}
if (process.env.DBG) {
  console.log('   DBG me.angle', arena._me.angle.toFixed(3),
    'yaw', (-arena._me.angle).toFixed(3),
    'offset', (arena.chaseYawOffset || 0).toFixed(3),
    'pos.x', arena.chasePos.x.toFixed(2),
    'dist', arena.chaseDist.toFixed(2),
    'mode', arena.mode);
}
check(arena.chasePos.x > worldX, 'turning around swings the camera to the other side',
  `cam ${arena.chasePos.x.toFixed(2)} vs player ${worldX.toFixed(2)}`);

// --- camera must not leave the arena when you hug a wall -----------------
for (let i = 0; i < 90; i++) {
  arena.sync({ players: [mkPlayer(1260, 360, 0)], bullets: [], powerups: [] }, 'me', 1 / 60);
  arena.frame();
}
const insideX = Math.abs(arena.chasePos.x) <= halfX + 1.5;
const insideZ = Math.abs(arena.chasePos.z) <= halfZ + 1.5;
check(insideX && insideZ, 'chase camera is pulled in at the wall instead of leaving the arena',
  `x=${arena.chasePos.x.toFixed(1)} z=${arena.chasePos.z.toFixed(1)}`);

// --- back to tactical restores visibility + framing ----------------------
arena.setMode('tactical');
arena.sync({ players: [mkPlayer(640, 360, 0)], bullets: [], powerups: [] }, 'me', 1 / 60);
arena.frame();
check(arena._meModel.visible === true, 'switching back shows your model again');
check(arena.camDist > 10, 'tactical mode returns to the wide arena framing', arena.camDist.toFixed(1));

// --- audio engine --------------------------------------------------------
const calls = [];
const nodeLog = [];
globalThis.window.AudioContext = class {
  constructor() {
    this.currentTime = 0;
    this.sampleRate = 44100;
    this.state = 'running';
    this.destination = {};
  }
  createGain() {
    nodeLog.push('gain');
    return { gain: { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {} };
  }
  createOscillator() {
    return {
      type: '', frequency: { setValueAtTime() {}, exponentialRampToValueAtTime() {} },
      connect() {}, start() { calls.push('osc'); nodeLog.push('osc'); }, stop() {},
    };
  }
  createBiquadFilter() { return { type: '', frequency: { value: 0 }, connect() {} }; }
  createBufferSource() { return { buffer: null, connect() {}, start() { calls.push('buf'); nodeLog.push('buf'); } }; }
  createBuffer(ch, len) { return { getChannelData: () => new Float32Array(len), duration: len / 44100 }; }
  createDynamicsCompressor() {
    return {
      threshold: { value: 0 }, knee: { value: 0 }, ratio: { value: 0 }, attack: { value: 0 }, release: { value: 0 },
      connect() {},
    };
  }
  resume() {}
};
const { AudioEngine } = await import('../public/audio.js');
const audio = new AudioEngine();
audio.init();
check(!!audio.ctx && !!audio.master && !!audio.sfxBus && !!audio.musicBus, 'audio engine builds master + sfx + music buses');

for (const name of ['shoot', 'hit', 'splat', 'kill', 'pickup', 'dash', 'step', 'click', 'taunt', 'shieldPop', 'win', 'lose']) {
  if (typeof audio[name] !== 'function') { bad++; console.log('❌ missing sfx:', name); }
}
const voicesBefore = calls.length;
for (const name of ['shoot', 'hit', 'splat', 'kill', 'pickup', 'dash', 'step', 'taunt', 'win', 'lose']) audio[name]();
for (const n of [3, 2, 1, 0]) audio.countdown(n);
const played = calls.length - voicesBefore;
check(played >= 15, 'every sound schedules real audio voices', `${played} voices from 14 sounds`);
console.log('✅ every gameplay sound exists and fires without throwing');

audio.setMuted(true);
const before = calls.length;
audio.hit();
check(calls.length === before, 'muting really silences output');
audio.setMuted(false);

// music sequencer
audio.startMusic();
check(!!audio._musicTimer, 'music loop starts');
for (let i = 0; i < 24; i++) audio._musicStep();
console.log('✅ music sequencer runs 24 steps (bass, lead, kick, hat) without errors');
audio.stopMusic();
check(!audio._musicTimer, 'music loop stops cleanly');

console.log(bad ? `\n❌ ${bad} problem(s)` : '\n✅ chase camera + audio engine verified');
process.exit(bad ? 1 : 0);
