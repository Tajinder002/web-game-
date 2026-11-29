// Builds every arena prop + fighter model headlessly. This runs the real drawing
// code paths (canvas textures, geometry builders, groups) without a GPU, which
// is where typos like a bad constructor arg or a missing variable show up.
globalThis.document = {
  createElement(tag) {
    if (tag !== 'canvas') throw new Error('unexpected element ' + tag);
    const ctx = {
      canvas: null, font: '', textAlign: '', textBaseline: '', fillStyle: '', strokeStyle: '',
      lineWidth: 1, globalAlpha: 1,
      fillRect() {}, strokeRect() {}, fillText() {}, strokeText() {}, beginPath() {},
      moveTo() {}, lineTo() {}, arcTo() {}, arc() {}, closePath() {}, fill() {}, stroke() {},
      ellipse() {}, save() {}, restore() {}, translate() {}, rotate() {}, scale() {},
      clearRect() {}, measureText(t) { return { width: String(t).length * 30 }; },
      createLinearGradient() { return { addColorStop() {} }; },
    };
    const canvas = { width: 0, height: 0, style: {}, getContext: () => ctx, addEventListener() {} };
    ctx.canvas = canvas;
    return canvas;
  },
};
globalThis.window = { devicePixelRatio: 1, addEventListener() {}, ResizeObserver: undefined };

const THREE = await import('../node_modules/three/build/three.module.js');
const { buildObstacle, buildFighter, makeFloor, makeSky, toX, toZ, WORLD_HALF_X, WORLD_HALF_Z } =
  await import('../public/arena3d.js');

let bad = 0;
const expect = (cond, label, extra = '') => {
  if (cond) console.log('✅', label);
  else { bad++; console.log('❌', label, extra); }
};

// --- 1. floor + sky ---------------------------------------------------------
const floor = makeFloor();
expect(floor.children.length >= 4, 'floor group builds (grass + blanket + 4 rails)', `children=${floor.children.length}`);
const sky = makeSky();
expect(sky.geometry.type === 'SphereGeometry', 'sky sphere builds', sky.geometry.type);

// --- 2. props for every obstacle type the server sends ----------------------
const obstacles = [
  { x: 600, y: 300, w: 80, h: 120, emoji: '🧺', label: 'picnic' },
  { x: 300, y: 180, w: 110, h: 36, emoji: '🪑', label: 'table' },
  { x: 120, y: 330, w: 36, h: 60, emoji: '🧊', label: 'fridge' },
];
const built = obstacles.map(buildObstacle);
expect(built.every((g) => g.children.length >= 4), 'all 3 prop types build meshes', built.map((g) => g.children.length));
const fridge = built[2];
expect(Math.abs(fridge.position.x - toX(120 + 18)) < 0.001, 'props are positioned in sim space');
expect(Math.abs(fridge.position.z - toZ(330 + 30)) < 0.001, 'prop depth mapping matches toZ');

// --- 3. fighters: every character, plus me/bot variants --------------------
const chars = [
  ['cat', '🐱', '#ff9f43', '🍔'], ['bunny', '🐰', '#ff6b9d', '🍩'],
  ['panda', '🐼', '#a29bfe', '🍕'], ['fox', '🦊', '#ff7675', '🍟'],
  ['frog', '🐸', '#55efc4', '🧁'], ['unicorn', '🦄', '#74b9ff', '🍦'],
  ['penguin', '🐧', '#81ecec', '🌮'], ['bear', '🐻', '#fab1a0', '🍪'],
];
for (const [id, emoji, color, food] of chars) {
  const f = buildFighter({ color, emoji, food, name: 'Tester', isBot: false, isMe: true });
  const ud = f.userData;
  const ok = ud.body && ud.aim && ud.shield && ud.tag && ud.ring && ud.laser;
  if (!ok) { bad++; console.log('❌ fighter missing parts for', id, Object.keys(ud)); }
  else if (ud.shield.visible !== false) { bad++; console.log('❌ shield should start hidden for', id); }
}
console.log('✅ all 8 fighter models build with body/aim/shield/tag/ring/laser');

// me vs bot differ in the ground ring (how you find yourself in 3D)
const me = buildFighter({ color: '#ff9f43', emoji: '🐱', food: '🍔', name: 'Me', isBot: false, isMe: true });
const bot = buildFighter({ color: '#ff9f43', emoji: '🐱', food: '🍔', name: 'Bot', isBot: true, isMe: false });
expect(me.userData.ring.material.color.getHex() !== bot.userData.ring.material.color.getHex(), 'my ring is colour-coded differently from bots');
expect(me.userData.laser.visible === true && bot.userData.laser.visible === false, 'only the local player gets the aim laser');

// --- 4. no leaked nulls in the aim/positioning convention ------------------
// The sim's +y (down) must map to three's +z so critters face their targets.
expect(toX(0) === -WORLD_HALF_X && toX(1280) === WORLD_HALF_X, 'toX maps 0..1280 onto the arena width');
expect(toZ(0) === -WORLD_HALF_Z && toZ(720) === WORLD_HALF_Z, 'toZ maps 0..720 onto the arena depth');
// A fighter at sim (640,360) must sit at the arena centre.
const centre = buildFighter({ color: '#ff9f43', emoji: '🐱', food: '🍔', name: 'C', isBot: false, isMe: false });
centre.position.set(toX(640), 0, toZ(360));
expect(Math.abs(centre.position.x) < 1e-9 && Math.abs(centre.position.z) < 1e-9, 'arena centre maps to world origin');

console.log(bad ? `\n❌ ${bad} scene problem(s)` : '\n✅ all 3D scene builders execute cleanly');
process.exit(bad ? 1 : 0);
