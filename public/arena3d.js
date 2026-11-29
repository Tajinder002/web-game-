/**
 * Snack Attack! — 3D arena layer (three.js r187)
 * Skills: threejs-scene-setup (renderer/camera/loop), threejs-materials-lighting
 * (toon materials, hemisphere + key light, fitted shadow camera).
 *
 * Conventions
 *  - The authoritative sim is 2D: x right, y down, 1280x720 world units.
 *  - Convert with world3(vx, vy) -> (X, y, Z) so "up" stays +Y in three.
 *  - Everything visual is procedural geometry: no textures or models to load,
 *    which keeps the game instant-loading and works offline.
 */
import * as THREE from 'three';

export const W = 1280, H = 720, S = 0.02; // sim px -> world units
export const WORLD_HALF_X = (W * S) / 2;
export const WORLD_HALF_Z = (H * S) / 2;

export const toX = (px) => px * S - WORLD_HALF_X;
export const toZ = (py) => py * S - WORLD_HALF_Z;

// --------------------------------------------------------------- utilities --
// Powerup gem colours (matches the HUD emoji: heal/speed/rapid/shield/mega).
const PU_COLORS = { heal: 0xff6b6b, speed: 0xfeca57, rapid: 0xff9f43, shield: 0x74b9ff, mega: 0x55efc4 };

// One colour per snack so the carried item is identifiable at a glance.
const SNACK_COLORS = {
  '🍔': 0xe8a95c, '🍩': 0xff8fc0, '🍕': 0xf5b866, '🍟': 0xffd76a,
  '🧁': 0xffc2dd, '🍦': 0xfff0f5, '🌮': 0xf2c25c, '🍪': 0xc98a4b,
};

const CUTE_PALETTE = {
  table: 0xffc9d9, tableEdge: 0xff9fbb, leg: 0xd98ca6,
  fridge: 0xdff4ff, fridgeEdge: 0x9fd8ff, basket: 0xe8b464,
  grass: 0x9fe0a0, blanketA: 0xffd6e8, blanketB: 0xffeeee,
  syrup: 0xbf6b3f,
};

/** Cute toon material: banded shading + soft rim reads well at this scale. */
// A 3-step ramp. Without it, MeshToonMaterial falls back to a smooth ramp and
// strong key lights burn highlights into flat white blobs.
let TOON_RAMP = null;
function toonRamp() {
  if (TOON_RAMP) return TOON_RAMP;
  const c = document.createElement('canvas');
  c.width = 3; c.height = 1;
  const ctx = c.getContext('2d');
  const steps = ['#8f8f8f', '#d6d6d6', '#ffffff'];
  steps.forEach((col, i) => { ctx.fillStyle = col; ctx.fillRect(i, 0, 1, 1); });
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  TOON_RAMP = tex;
  return tex;
}

function toon(color, opts = {}) {
  return new THREE.MeshToonMaterial({ color, gradientMap: toonRamp(), ...opts });
}

// Soft radial glow, built once and shared by every powerup halo.
let GLOW_TEX = null;
function glowTexture() {
  if (GLOW_TEX) return GLOW_TEX;
  const size = 128;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  const grad = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.45, 'rgba(255,240,180,0.55)');
  grad.addColorStop(1, 'rgba(255,240,180,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  GLOW_TEX = tex;
  return tex;
}

/** Sky gradient as a big inverted sphere (cheap, no HDR needed). */
export function makeSky() {
  // Radius only has to clear the far plane's interesting range; the sphere
  // follows the camera, so the arena can never poke through it.
  const geo = new THREE.SphereGeometry(180, 32, 16);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      top: { value: new THREE.Color(0xffd9ec) },
      mid: { value: new THREE.Color(0xfff3d0) },
      bottom: { value: new THREE.Color(0xc9f2dc) },
    },
    vertexShader: `
      varying vec3 vPos;
      void main() { vPos = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
    `,
    fragmentShader: `
      uniform vec3 top, mid, bottom;
      varying vec3 vPos;
      void main() {
        float h = normalize(vPos).y * 0.5 + 0.5;
        vec3 c = h < 0.5 ? mix(bottom, mid, h * 2.0) : mix(mid, top, (h - 0.5) * 2.0);
        gl_FragColor = vec4(c, 1.0);
      }
    `,
  });
  return new THREE.Mesh(geo, mat);
}

/** Picnic blanket floor: checkerboard generated to a canvas texture. */
export function makeFloor() {
  const size = 512, cells = 8;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  for (let y = 0; y < cells; y++) {
    for (let x = 0; x < cells; x++) {
      ctx.fillStyle = (x + y) % 2 ? '#ffc2dd' : '#fff6fa';
      ctx.fillRect(x * (size / cells), y * (size / cells), size / cells, size / cells);
    }
  }
  // faint stitching lines
  ctx.strokeStyle = 'rgba(255,107,157,.25)';
  ctx.lineWidth = 2;
  for (let i = 1; i < cells; i++) {
    ctx.beginPath(); ctx.moveTo(i * size / cells, 0); ctx.lineTo(i * size / cells, size); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, i * size / cells); ctx.lineTo(size, i * size / cells); ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.anisotropy = 4;

  const group = new THREE.Group();
  // Grass apron around the blanket so the arena doesn't float in the void.
  const grass = new THREE.Mesh(
    new THREE.BoxGeometry(W * S + 9, 0.7, H * S + 9),
    toon(CUTE_PALETTE.grass),
  );
  grass.position.y = -0.42;
  grass.receiveShadow = true;
  group.add(grass);

  const blanket = new THREE.Mesh(
    new THREE.BoxGeometry(W * S + 2.4, 0.24, H * S + 2.4),
    new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95, metalness: 0 }),
  );
  blanket.position.y = -0.06;
  blanket.receiveShadow = true;
  group.add(blanket);

  // Rounded pink border around the play area (reads as the arena edge).
  const borderMat = toon(CUTE_PALETTE.blanketA);
  const bh = 0.35, bt = 0.22;
  const long = new THREE.BoxGeometry(W * S + bt * 2, bh, bt);
  const short = new THREE.BoxGeometry(bt, bh, H * S + bt * 2);
  const edges = [
    [long, 0, -WORLD_HALF_Z - bt / 2], [long, 0, WORLD_HALF_Z + bt / 2],
    [short, -WORLD_HALF_X - bt / 2, 0], [short, WORLD_HALF_X + bt / 2, 0],
  ];
  for (const [geo, x, z] of edges) {
    const m = new THREE.Mesh(geo, borderMat);
    m.position.set(x, bh / 2, z);
    m.castShadow = true; m.receiveShadow = true;
    group.add(m);
  }
  return group;
}

// ---------------------------------------------------------------- the snack --
/** Tiny procedural picnic prop for each obstacle type. */
export function buildObstacle(o) {
  const g = new THREE.Group();
  const w = o.w * S, d = o.h * S;

  if (o.label === 'picnic') {
    // Woven basket with a handle + a baguette poking out.
    const body = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.46, w * 0.4, 0.75, 8, 1), toon(0xd9963f));
    body.position.y = 0.38; body.castShadow = true; body.receiveShadow = true;
    g.add(body);
    const rim = new THREE.Mesh(new THREE.BoxGeometry(w + 0.08, 0.1, d + 0.08), toon(0xc98f3f));
    rim.position.y = 0.78; rim.castShadow = true;
    g.add(rim);
    const handle = new THREE.Mesh(new THREE.TorusGeometry(w * 0.45, 0.045, 8, 24, Math.PI), toon(0xb87a33));
    handle.position.y = 0.8; handle.rotation.y = Math.PI / 2;
    handle.castShadow = true;
    g.add(handle);
    const bread = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.42, 4, 8), toon(0xe8b464));
    bread.position.set(-w * 0.15, 1.0, 0); bread.rotation.z = 0.5; bread.castShadow = true;
    g.add(bread);
  } else if (o.label === 'table') {
    // Low picnic table: tabletop + two benches.
    const top = new THREE.Mesh(new THREE.BoxGeometry(w, 0.12, d), toon(CUTE_PALETTE.table));
    top.position.y = 0.62; top.castShadow = true; top.receiveShadow = true;
    g.add(top);
    const apron = new THREE.Mesh(new THREE.BoxGeometry(w * 0.9, 0.1, d * 0.6), toon(CUTE_PALETTE.tableEdge));
    apron.position.y = 0.53; g.add(apron);
    for (const sx of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.6, 0.09), toon(CUTE_PALETTE.leg));
      leg.position.set(sx * (w / 2 - 0.12), 0.3, 0); leg.castShadow = true;
      g.add(leg);
    }
  } else {
    // Fridge: tall mint box with a blue door seam and a treat on top.
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, 1.5, d), toon(0xbfe9f5));
    body.position.y = 0.75; body.castShadow = true; body.receiveShadow = true;
    g.add(body);
    const seam = new THREE.Mesh(new THREE.BoxGeometry(w * 1.02, 0.05, d * 1.02), toon(0x6fc3e0));
    seam.position.y = 0.98; g.add(seam);
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.36, 8), toon(0x8fb8d8));
    handle.position.set(w * 0.32, 0.82, d / 2 + 0.02);
    g.add(handle);
    const magnet = new THREE.Mesh(
      new THREE.TorusGeometry(0.075, 0.035, 6, 12),
      toon(0xff8fc0),
    );
    magnet.position.set(-w * 0.2, 1.15, d / 2 + 0.03);
    g.add(magnet);
  }
  g.position.set(toX(o.x + o.w / 2), 0, toZ(o.y + o.h / 2));
  return g;
}

/** A chunky cute critter: body sphere, ears, eyes, feet + snack it carries. */
export function buildFighter({ color, emoji, food, name, isBot, isMe }) {
  const root = new THREE.Group();
  const body = new THREE.Group();      // squashes/stretches, tumbles on death
  root.add(body);

  const skin = toon(color);
  const skinDark = toon(new THREE.Color(color).multiplyScalar(0.82).getHex());

  const torso = new THREE.Mesh(new THREE.SphereGeometry(0.42, 24, 18), skin);
  torso.position.y = 0.46;
  torso.scale.set(1, 0.94, 0.95);
  torso.castShadow = true;
  body.add(torso);

  // Belly patch.
  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.24, 18, 14), toon(0xfff6ef));
  belly.position.set(0, 0.4, 0.3); belly.scale.set(1, 0.9, 0.45);
  body.add(belly);

  // Ears (two small spheres) — instantly reads as a critter.
  for (const sx of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.13, 14, 10), skinDark);
    ear.position.set(sx * 0.22, 0.82, -0.02);
    ear.castShadow = true;
    body.add(ear);
  }

  // Feet.
  for (const sx of [-1, 1]) {
    const foot = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 10), skinDark);
    foot.position.set(sx * 0.19, 0.07, 0.04);
    foot.scale.set(1, 0.7, 1.25);
    foot.castShadow = true;
    body.add(foot);
  }

  // ---------------- face ----------------
  // Built from geometry, not an emoji texture: emoji glyphs render as black
  // squares/dots on machines without a canvas-usable emoji font (that is what
  // the screenshot showed), and a fixed face also reads better at this scale.
  const faceGroup = new THREE.Group();
  faceGroup.position.set(0, 0.52, 0.30);
  body.add(faceGroup);

  const eyeWhiteMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  const pupilMat = new THREE.MeshBasicMaterial({ color: 0x2b2320, toneMapped: false });
  const eyeGeo = new THREE.SphereGeometry(0.085, 10, 8);
  const pupilGeo = new THREE.SphereGeometry(0.045, 8, 6);
  for (const sx of [-1, 1]) {
    const white = new THREE.Mesh(eyeGeo, eyeWhiteMat);
    white.position.set(sx * 0.13, 0.03, 0.09);
    white.scale.set(1, 1.05, 0.7);
    faceGroup.add(white);
    const pupil = new THREE.Mesh(pupilGeo, pupilMat);
    pupil.position.set(sx * 0.13, 0.02, 0.155);
    pupil.scale.set(1, 1, 0.6);
    faceGroup.add(pupil);
    // rosy cheek
    const cheek = new THREE.Mesh(
      new THREE.SphereGeometry(0.055, 8, 6),
      new THREE.MeshBasicMaterial({ color: 0xff9bb5, transparent: true, opacity: 0.75, toneMapped: false }),
    );
    cheek.position.set(sx * 0.235, -0.07, 0.06);
    cheek.scale.set(1, 0.7, 0.4);
    faceGroup.add(cheek);
  }
  // little smile: a squashed torus arc
  const smile = new THREE.Mesh(
    new THREE.TorusGeometry(0.055, 0.018, 6, 10, Math.PI),
    new THREE.MeshBasicMaterial({ color: 0x2b2320, toneMapped: false }),
  );
  smile.position.set(0, -0.06, 0.14);
  smile.rotation.z = Math.PI;
  faceGroup.add(smile);

  // Snout/nose for a bit of personality.
  const nose = new THREE.Mesh(
    new THREE.SphereGeometry(0.038, 8, 6),
    new THREE.MeshBasicMaterial({ color: 0x3d2c29, toneMapped: false }),
  );
  nose.position.set(0, -0.005, 0.16);
  nose.scale.set(1.2, 0.9, 0.8);
  faceGroup.add(nose);

  // Held snack: sticks out along +X, parented to the aiming group.
  const aim = new THREE.Group();
  aim.position.set(0, 0.5, 0);
  body.add(aim);
  // The snack you carry: a simple coloured ball (real geometry, never an emoji
  // texture). The full food models fly as projectiles.
  const snack = new THREE.Mesh(
    new THREE.SphereGeometry(0.12, 10, 8),
    toon(SNACK_COLORS[food] || 0xf0b866),
  );
  snack.position.set(0.46, 0, 0);
  snack.castShadow = !isBot;
  aim.add(snack);

  // Name tag (canvas sprite, always faces camera). Optional: the lobby turntable
  // renders a clean character with no labels, ring or aim laser.
  let tag = null;
  if (name) {
    tag = makeNameSprite(name, isBot, isMe);
    tag.position.set(0, 1.14, 0);
    root.add(tag);
  }

  // Shield bubble, hidden unless the powerup is active.
  const shield = new THREE.Mesh(
    new THREE.SphereGeometry(0.62, 20, 14),
    new THREE.MeshBasicMaterial({ color: 0x74b9ff, transparent: true, opacity: 0.22, depthWrite: false }),
  );
  shield.position.y = 0.52;
  shield.visible = false;
  root.add(shield);

  // Blob shadow: a dark ellipse pinned to the floor. With the shadow map off on
  // phones this is what actually grounds the character (and sells height).
  const blob = new THREE.Mesh(
    new THREE.CircleGeometry(0.34, 18),
    new THREE.MeshBasicMaterial({ color: 0x5a3b46, transparent: true, opacity: 0.22, depthWrite: false }),
  );
  blob.rotation.x = -Math.PI / 2;
  blob.position.y = 0.012;
  root.add(blob);

  // Ground ring so you always know which critter is you.
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.42, 0.5, 28),
    new THREE.MeshBasicMaterial({ color: isMe ? 0xff3f86 : 0xffffff, transparent: true, opacity: isMe ? 0.95 : 0.35 }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.02;
  root.add(ring);

  // Aim laser: thin flat quad from the snack outward (helps aiming in 3D).
  const laser = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({ color: 0xff2d74, transparent: true, opacity: 0.5, depthWrite: false, toneMapped: false }),
  );
  laser.rotation.x = -Math.PI / 2;
  laser.position.y = 0.02;
  laser.visible = isMe;
  root.add(laser);

  root.userData = { body, aim, shield, tag, ring, laser, torso, blob, faceGroup };
  // Exposed for the lobby preview so it can hide gameplay-only decorations.
  root.userData.setDecorations = (visible) => {
    ring.visible = visible;
    laser.visible = visible && isMe;
    if (tag) tag.visible = visible;
  };
  return root;
}

function makeNameSprite(name, isBot, isMe) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 128;
  const ctx = c.getContext('2d');
  ctx.font = 'bold 56px "Comic Sans MS","Segoe UI",system-ui,sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const label = `${name}${isBot ? ' 🤖' : ''}`;
  const w = Math.min(500, ctx.measureText(label).width + 44);
  ctx.fillStyle = isMe ? 'rgba(255,63,134,.92)' : 'rgba(61,44,41,.72)';
  const r = 34;
  ctx.beginPath();
  ctx.moveTo(256 - w / 2 + r, 24);
  ctx.arcTo(256 + w / 2, 24, 256 + w / 2, 104, r);
  ctx.arcTo(256 + w / 2, 104, 256 - w / 2, 104, r);
  ctx.arcTo(256 - w / 2, 104, 256 - w / 2, 24, r);
  ctx.arcTo(256 - w / 2, 24, 256 + w / 2, 24, r);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.fillText(label, 256, 66);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  sprite.scale.set(2.3, 0.58, 1);
  sprite.material.toneMapped = false;
  return sprite;
}

// ------------------------------------------------------------------- public --
export class Arena3D {
  constructor(canvas) {
    this.canvas = canvas;
    this.fighters = new Map();
    this.projectiles = new Map();
    this.powerups = new Map();
    this.particles = [];
    this.texts = [];
    this.MAX_TEXTS = 10;
    this._textMats = new Map(); // text+colour -> SpriteMaterial (texture cached)
    this.trauma = 0;
    this.punchT = 0;
    this.punchAmp = 0;
    this._baseFov = 46;
    this.shakeEnabled = true;
    // THREE.Clock is deprecated since r183 — Timer handles tab-visibility gaps.
    this.timer = new THREE.Timer();
    this.timer.connect(document);

    // Quality tiers: phones get a lower pixel budget and no shadow map. A shadow
    // map on a 400px-wide screen costs more than it adds, and mobile GPUs share
    // memory with the rest of the OS.
    const isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent)
      || (window.matchMedia && window.matchMedia('(pointer: coarse)').matches)
      || Math.min(window.innerWidth, window.innerHeight) < 700;
    this.isMobile = isMobile;
    this.pixelCap = isMobile ? 1.5 : 2;
    this.MAX_PARTICLES = isMobile ? 90 : 220;

    const renderer = new THREE.WebGLRenderer({
      canvas, antialias: !isMobile, powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.pixelCap));
    renderer.shadowMap.enabled = !isMobile;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    // ACES crushes pastel toy colours toward white — exactly the washed-out
    // look this game should avoid. Linear output keeps the palette punchy.
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer = renderer;

    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0xffe6f0, 34, 74); // refined by updateAtmosphere()
    this.sky = makeSky();
    scene.add(this.sky);
    scene.add(makeFloor());
    this.scene = scene;

    // Camera: high-angle 3/4 view, like a cute tabletop diorama.
    this.camera = new THREE.PerspectiveCamera(46, 16 / 9, 0.1, 400);
    this.camTarget = new THREE.Vector3(0, 0.35, 0);
    this.camPitch = 58 * Math.PI / 180; // above the horizon: high angle, still 3D
    // Player-controlled orbit (PUBG/Free Fire style look-around). Held as an
    // offset from the framing solution so auto-fit still works.
    this.orbitYaw = 0;
    this.orbitPitch = 0;
    // 'tactical' = whole arena in view (default), 'chase' = PUBG/Free-Fire style
    // camera riding behind your own critter.
    this.mode = 'tactical';
    this.chaseDist = 6.4;
    this.chaseHeight = 2.9;
    this.chasePos = new THREE.Vector3();
    this.chaseLook = new THREE.Vector3();
    this._chaseInit = false;
    this._orbitTarget = { yaw: 0, pitch: 0 };
    this.camDist = 26;
    this.baseCamPos = new THREE.Vector3();
    this.camBase = new THREE.Vector3(); // un-shaken pose
    this._cornerPts = [];
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      this._cornerPts.push(new THREE.Vector3(sx * WORLD_HALF_X, 0, sz * WORLD_HALF_Z));
      this._cornerPts.push(new THREE.Vector3(sx * WORLD_HALF_X, 1.2, sz * WORLD_HALF_Z)); // obstacle height
    }
    this.frameCamera();

    // Lighting: hemisphere fill + warm key with fitted shadows + cool rim.
    // Physically-based intensities since r155: 1.0 is plenty with a hemisphere.
    scene.add(new THREE.HemisphereLight(0xfff6fa, 0x8fd49a, 1.15));
    const key = new THREE.DirectionalLight(0xfff4e0, 1.55);
    key.position.set(7, 14, 8);
    key.castShadow = !isMobile;
    // 1024 is indistinguishable at this camera distance and 4x cheaper than 2048.
    key.shadow.mapSize.set(1024, 1024);
    const sc = key.shadow.camera;
    sc.near = 1; sc.far = 46;
    sc.left = -16; sc.right = 16; sc.top = 12; sc.bottom = -12;
    key.shadow.bias = -0.0008;
    key.shadow.normalBias = 0.02;
    scene.add(key);
    scene.add(key.target);

    const rim = new THREE.DirectionalLight(0xbfd8ff, 0.55);
    rim.position.set(-9, 6, -10);
    scene.add(rim);

    // Shared geometries/materials for thrown snacks (cheap to instance).
    this.snackProtos = new Map(); // food key -> prototype Group (cloned per shot)
    this.particleGeo = new THREE.SphereGeometry(0.09, 8, 6);

    this.resize();
    window.addEventListener('resize', () => this.resize());
    if (window.ResizeObserver) new ResizeObserver(() => this.resize()).observe(canvas.parentElement || canvas);

    // Mobile browsers evict WebGL contexts (backgrounded tab, memory pressure).
    // Without this the canvas freezes forever; three can rebuild its state.
    this._onContextLost = (e) => {
      e.preventDefault();
      console.warn('WebGL context lost — recovering');
    };
    this._onContextRestored = () => {
      console.warn('WebGL context restored');
      this.resize();
    };
    canvas.addEventListener('webglcontextlost', this._onContextLost, false);
    canvas.addEventListener('webglcontextrestored', this._onContextRestored, false);

    renderer.setAnimationLoop(() => this.frame());
    window.__arena = this; // handy for debugging / smoke tests
  }

  resize() {
    const parent = this.canvas.parentElement;
    const w = Math.max(1, parent ? parent.clientWidth : window.innerWidth);
    const h = Math.max(1, parent ? parent.clientHeight : window.innerHeight);
    this._w = w; this._h = h;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.pixelCap * (this.currentScale || 1)));
    this.renderer.setSize(w, h, false);
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
    this.camera.aspect = w / h;
    // On narrow/portrait screens widen the FOV instead of backing away: pulling
    // the camera back would push the arena beyond the fog wall.
    const aspect = w / h;
    this.camera.fov = aspect >= 1.6 ? 46 : aspect >= 1.1 ? 56 : 70;
    this._baseFov = this.camera.fov;
    this.camera.updateProjectionMatrix();
    this.frameCamera();
    this.updateAtmosphere();
  }

  /**
   * Pull the camera back along its fixed pitch until every arena corner is
   * inside the frustum (with a little breathing room). This replaces magic
   * camera constants — they get the framing wrong on other aspect ratios and
   * crop the corners of the play area.
   */
  frameCamera() {
    const cam = this.camera;
    cam.updateProjectionMatrix();
    const dir = new THREE.Vector3(0, Math.sin(this.camPitch), Math.cos(this.camPitch));
    this._frameMARGIN = this._frameMARGIN || 0.94;
    this.camDist = this._solveDistance(dir, this.camPitch);
    this.baseCamPos.copy(this.camTarget).addScaledVector(dir, this.camDist);
    this.camBase.copy(this.baseCamPos);
    // Preserve any active orbit when the aspect ratio changes.
    this._applyOrbit(1); // dt=1 => snap straight to the target angle
    cam.position.copy(this.camBase);
    cam.lookAt(this.camTarget);
    cam.updateMatrixWorld();
  }

  /** Height above the floor where shots are aimed (lets aim converge nicely). */
  get aimHeight() { return 0.55; }

  /**
   * Rotate the view, PUBG/Free-Fire style. `dx`/`dy` are in screen pixels.
   * Yaw wraps freely; pitch is clamped so the camera can never flip over or
   * dive under the floor. The camera keeps the same distance from the arena
   * centre, so the whole play area stays visible while you look around.
   */
  look(dx, dy, sensitivity = 0.0032) {
    if (this.mode === 'chase') {
      // In chase mode, dragging swings the rig around you (like free-look).
      this.chaseYawOffset = (this.chaseYawOffset || 0) - dx * sensitivity;
      this.chasePitchOffset = Math.max(-0.5, Math.min(1.1, (this.chasePitchOffset || 0) + dy * sensitivity * 0.6));
      return;
    }
    this._orbitTarget.yaw -= dx * sensitivity;
    this._orbitTarget.pitch = Math.max(-0.55, Math.min(0.55, this._orbitTarget.pitch - dy * sensitivity));
  }

  /** Snap the view back behind the default angle. */
  resetView() {
    this._orbitTarget = { yaw: 0, pitch: 0 };
  }

  /** 'chase' follows your critter from behind; 'tactical' shows the arena. */
  setMode(mode) {
    this.mode = mode === 'chase' ? 'chase' : 'tactical';
    this._chaseInit = false;
    if (this._meModel) this._meModel.visible = true;
    if (this.mode === 'tactical') {
      this.frameCamera();
    } else {
      this.updateAtmosphere();
    }
    return this.mode;
  }

  toggleMode() {
    return this.setMode(this.mode === 'chase' ? 'tactical' : 'chase');
  }

  /**
   * Chase camera: sits behind and above your critter, looking where you aim.
   * Position is eased (never snapped) and pulled in when walls/furniture are in
   * the way so the camera never ends up inside the picnic basket.
   */
  _applyChase(dt, me) {
    if (!me) return;
    // Follow the character's facing: the rig sits opposite it. (three's yaw is
    // the negated sim angle because the ground plane uses z = sim.y.)
    const yaw = -me.angle + (this.chaseYawOffset || 0);
    const facing = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
    // Facing +x (angle 0) -> behind means smaller x.
    // Facing -x (angle π) -> behind means larger x.
    // (The z sign follows the same negation so the rig sweeps correctly.)
    // 9/s made a 180° turnaround take ~1.5s of visible drift, which read as a
    // bug. 16/s swings round in ~0.25s while still hiding snapshot jitter.
    const k = 1 - Math.exp(-16 * dt);

    // Desired rig position: behind the character along its facing.
    let dist = this.chaseDist;
    // Keep the camera inside the arena bounds (with a margin).
    const target = new THREE.Vector3(toX(me.x), 0.55, toZ(me.y));
    // Camera sits opposite the facing direction => behind the character.
    let desired = target.clone().addScaledVector(facing, -dist);
    desired.y = this.chaseHeight + (this.chasePitchOffset || 0) * 2.2;

    const inArena = (v) => Math.abs(v.x) < WORLD_HALF_X + 1.2 && Math.abs(v.z) < WORLD_HALF_Z + 1.2;
    while (dist > 2.2 && !inArena(desired)) {
      dist -= 0.5;
      desired = target.clone().addScaledVector(facing, -dist);
      desired.y = this.chaseHeight + (this.chasePitchOffset || 0) * 2.2;
    }

    if (!this._chaseInit) {
      this.chasePos.copy(desired);
      this.chaseLook.copy(target);
      this._chaseInit = true;
    } else {
      this.chasePos.lerp(desired, k);
      this.chaseLook.lerp(target, 1 - Math.exp(-14 * dt));
    }

    this.camBase.copy(this.chasePos);
    if (this.sky) this.sky.position.copy(this.camBase);
    this.updateAtmosphere();
  }

  /**
   * Apply orbit smoothing + rebuild the camera pose.
   *
   * Distance is re-solved for the current view angle: the arena is a wide
   * rectangle, so looking down its diagonal needs a noticeably further camera
   * than looking down the long axis. Keeping one fixed distance (the naive
   * approach) crops the corners away by ~1.9x — verified in test/orbit.test.mjs.
   */
  _applyOrbit(dt) {
    const k = 1 - Math.exp(-12 * dt);
    this.orbitYaw += (this._orbitTarget.yaw - this.orbitYaw) * k;
    this.orbitPitch += (this._orbitTarget.pitch - this.orbitPitch) * k;

    const yaw = this.orbitYaw;
    const pitch = Math.max(0.22, this.camPitch + this.orbitPitch); // never graze the floor
    const dir = new THREE.Vector3(
      Math.sin(yaw) * Math.cos(pitch),
      Math.sin(pitch),
      Math.cos(yaw) * Math.cos(pitch),
    );
    this._orbitDir = dir;
    this._orbitPitchAngle = pitch;
    this.camDist = this._solveDistance(dir, pitch);
    this.camBase.copy(this.camTarget).addScaledVector(dir, this.camDist);

    // Keep the sky centred on the camera while orbiting.
    if (this.sky) this.sky.position.copy(this.camBase);
    // Fog follows the solved distance, or the far corner would fade out.
    this.updateAtmosphere();
  }

  /** Smallest camera distance along `dir` that keeps the whole arena in frame. */
  _solveDistance(dir, pitch) {
    const cam = this.camera;
    cam.updateProjectionMatrix();
    const tanV = Math.tan((cam.fov * Math.PI / 180) / 2);
    const tanH = tanV * cam.aspect;
    const MARGIN = this._frameMARGIN || 0.94;
    const UP = new THREE.Vector3(0, 1, 0);
    const F = new THREE.Vector3(), R = new THREE.Vector3(), U = new THREE.Vector3(), d = new THREE.Vector3();
    const needed = (dist) => {
      const pos = this.camTarget.clone().addScaledVector(dir, dist);
      F.copy(this.camTarget).sub(pos).normalize();
      R.copy(F).cross(UP);
      if (R.lengthSq() < 1e-6) R.set(1, 0, 0); // straight-down guard
      R.normalize();
      U.copy(R).cross(F).normalize();
      let worst = 0;
      for (const p of this._cornerPts) {
        d.copy(p).sub(pos);
        const depth = d.dot(F);
        if (depth <= 0.01) return Infinity;
        worst = Math.max(worst, Math.abs(d.dot(R)) / depth / tanH, Math.abs(d.dot(U)) / depth / tanV);
      }
      return worst;
    };
    let lo = 4, hi = 140;
    for (let i = 0; i < 40; i++) {
      const mid = (lo + hi) / 2;
      if (needed(mid) > MARGIN) lo = mid; else hi = mid;
    }
    return hi;
  }

  /**
   * Fog is tied to the solved camera distance: on a wide screen the camera sits
   * ~21 units away, on a phone it may sit ~30. Fixed fog constants would either
   * wash out the scene or swallow it whole, so derive them here.
   */
  updateAtmosphere() {
    const d = this.camDist;
    this.scene.fog = new THREE.Fog(0xffe6f0, Math.max(d * 1.6, 30), d * 3.4);
    if (this.sky) this.sky.position.copy(this.camera.position);
  }

  setShake(on) { this.shakeEnabled = on; }

  /** Brief FOV punch — the 3D stand-in for hit-stop, felt on every splat. */
  punch(strength = 1) {
    this.punchT = 0;
    this.punchAmp = strength;
  }

  /** Wipe transient visuals at the start of a new match. */
  resetRound() {
    this.trauma = 0;
    for (const p of this.particles) {
      this.scene.remove(p.mesh);
      if (p.noGrav) {
        if (p.mesh.material.map) p.mesh.material.map.dispose();
        p.mesh.material.dispose();
      } else {
        p.mesh.material.dispose();
      }
    }
    this.particles.length = 0;
  }
  addTrauma(n) { this.trauma = Math.min(1, this.trauma + n); }
  /**
   * Thrown snacks are built from primitives, NOT emoji textures.
   * Canvas-rendered emoji come out as black squares on machines whose emoji
   * font is missing in the canvas context (that's exactly what the screenshot
   * showed), so every projectile is real geometry now.
   */
  _snackMesh(food, mega) {
    const key = food + (mega ? ':big' : '');
    if (this.snackProtos.has(key)) return this.snackProtos.get(key).clone();

    let mesh;
    const bun = 0xf0b866, bunDark = 0xd9942f, meat = 0x8e4b32, cheese = 0xffcf3d;
    if (food === '🍔') {
      mesh = new THREE.Group();
      const bottom = new THREE.Mesh(new THREE.SphereGeometry(0.19, 12, 8), toon(bun));
      bottom.scale.set(1, 0.55, 1); bottom.position.y = -0.08;
      const patty = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.07, 12), toon(meat));
      const cheeseSlice = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.02, 0.4), toon(cheese));
      cheeseSlice.position.y = 0.03; cheeseSlice.rotation.y = 0.4;
      const top = new THREE.Mesh(new THREE.SphereGeometry(0.21, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), toon(bunDark));
      top.position.y = 0.06;
      mesh.add(bottom, patty, cheeseSlice, top);
    } else if (food === '🍩') {
      mesh = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.085, 8, 14), toon(0xf9a8c4));
      const icing = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.086, 8, 14, Math.PI * 1.3), toon(0xff8fc0));
      icing.rotation.y = 0.5;
      const g = new THREE.Group(); g.add(mesh, icing); mesh = g;
    } else if (food === '🍕') {
      mesh = new THREE.Group();
      const slice = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.04, 3), toon(0xf5b866));
      slice.rotation.z = Math.PI / 2; slice.rotation.y = Math.PI / 6;
      const pep = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.02, 8), toon(0xd94f4f));
      pep.position.set(0.04, 0.05, 0);
      mesh.add(slice, pep);
    } else if (food === '🍟') {
      mesh = new THREE.Group();
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.2, 0.14), toon(0xe23a3a));
      box.position.y = -0.06;
      for (let i = -1; i <= 1; i++) {
        const fry = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.26, 0.05), toon(0xffd76a));
        fry.position.set(i * 0.07, 0.06, (i % 2) * 0.03);
        fry.rotation.z = i * 0.2;
        mesh.add(fry);
      }
      mesh.add(box);
    } else if (food === '🧁') {
      mesh = new THREE.Group();
      const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.1, 0.16, 10), toon(0xd8a26a));
      cup.position.y = -0.06;
      const frost = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8), toon(0xffc2dd));
      frost.position.y = 0.08; frost.scale.y = 0.8;
      const cherry = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), toon(0xe23a5a));
      cherry.position.y = 0.2;
      mesh.add(cup, frost, cherry);
    } else if (food === '🍦') {
      mesh = new THREE.Group();
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.25, 10), toon(0xe0b074));
      cone.position.y = -0.08; cone.rotation.x = Math.PI;
      const scoopA = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), toon(0xfff0f5));
      scoopA.position.y = 0.08;
      const scoopB = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), toon(0xb7e7c9));
      scoopB.position.set(0.02, 0.2, 0);
      mesh.add(cone, scoopA, scoopB);
    } else if (food === '🌮') {
      mesh = new THREE.Group();
      const shell = new THREE.Mesh(new THREE.SphereGeometry(0.19, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), toon(0xf2c25c));
      shell.rotation.z = Math.PI;
      const fill = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.07, 0.16), toon(0x6fb84a));
      fill.position.y = 0.03;
      mesh.add(shell, fill);
    } else {
      // default cookie
      mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.06, 12), toon(0xc98a4b));
      const chipGeo = new THREE.SphereGeometry(0.03, 6, 5);
      const chipMat = toon(0x5a3520);
      for (let i = 0; i < 5; i++) {
        const chip = new THREE.Mesh(chipGeo, chipMat);
        const a = (i / 5) * Math.PI * 2;
        chip.position.set(Math.cos(a) * 0.1, 0.03, Math.sin(a) * 0.1);
        mesh.add(chip);
      }
    }

    mesh.traverse((o) => { if (o.isMesh) o.castShadow = !this.isMobile; });
    if (mega) mesh.scale.setScalar(1.7);
    this.snackProtos.set(key, mesh);
    return mesh.clone();
  }

  /** Screen pixel -> arena sim coords, for mouse aiming. */
  pickAim(clientX, clientY) {
    const r = this.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((clientX - r.left) / r.width) * 2 - 1,
      -((clientY - r.top) / r.height) * 2 + 1,
    );
    const ray = new THREE.Raycaster();
    ray.setFromCamera(ndc, this.camera);
    // Aim plane sits at the height food is thrown from, so the crosshair and
    // the actual projectile path agree.
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -this.aimHeight);
    const hit = new THREE.Vector3();
    if (!ray.ray.intersectPlane(plane, hit)) return null;
    return { x: (hit.x + WORLD_HALF_X) / S, y: (hit.z + WORLD_HALF_Z) / S };
  }

  /** Build (or rebuild) arena props from the server's obstacle list. */
  setObstacles(list) {
    if (this._obstaclesBuilt) return;
    this._obstaclesBuilt = true;
    for (const o of list) this.scene.add(buildObstacle(o));
  }

  sync({ players, bullets, powerups }, myId, dt) {
    // --- fighters ---------------------------------------------------------
    const seen = new Set();
    for (const p of players) {
      seen.add(p.id);
      let f = this.fighters.get(p.id);
      if (!f) {
        const model = buildFighter({
          color: p.color, emoji: p.emoji, food: p.food,
          name: p.name, isBot: p.isBot, isMe: p.id === myId,
        });
        model.position.set(toX(p.x), 0, toZ(p.y));
        this.scene.add(model);
        f = { model, x: p.x, y: p.y, angle: p.angle, deadAt: 0 };
        this.fighters.set(p.id, f);
      }
      // Frame-rate independent smoothing (same curve as the 2D client).
      const k = 1 - Math.exp(-16 * dt);
      f.x += (p.x - f.x) * k;
      f.y += (p.y - f.y) * k;

      // Shortest-arc angle lerp so critters don't spin the long way round.
      let da = p.angle - f.angle;
      da = Math.atan2(Math.sin(da), Math.cos(da));
      f.angle += da * (1 - Math.exp(-20 * dt));

      f.model.position.set(toX(f.x), 0, toZ(f.y));
      // Sim angle (0 = +x, y is down) -> three yaw (0 = +x, z is depth).
      f.model.rotation.y = -f.angle;

      if (p.id === myId) {
        this._me = { x: f.x, y: f.y, angle: f.angle, alive: p.alive };
        this._meModel = f.model;
      }

      const ud = f.model.userData;
      ud.aim.rotation.y = 0; // aim is baked into model yaw
      ud.shield.visible = !!p.shield;
      ud.shield.scale.setScalar(1 + Math.sin(performance.now() / 220) * 0.03);
      ud.tag.visible = p.alive;

      // Squash & stretch: hits squish, dashes stretch along travel (game-feel).
      const sq = p.squash || 0;
      const breathe = 1 + Math.sin(performance.now() / 420 + f.x) * 0.015;
      const stretch = p.dashing ? 1.22 : 1;
      ud.body.scale.set(
        (1 + sq * 0.35) / stretch * breathe,
        (1 - sq * 0.3) * stretch * breathe,
        (1 + sq * 0.35) / stretch * breathe,
      );

      // Death: topple over and sink, then vanish; respawn pops back up.
      if (!p.alive) {
        ud.body.rotation.z = Math.min(Math.PI / 2, ud.body.rotation.z + dt * 6);
        ud.body.position.y = Math.max(-0.35, ud.body.position.y - dt * 0.9);
        ud.tag.visible = false;
      } else {
        ud.body.rotation.z = Math.max(0, ud.body.rotation.z - dt * 8);
        ud.body.position.y += (0 - ud.body.position.y) * (1 - Math.exp(-10 * dt));
      }

      // Spawn blink: flicker opacity-free by bobbing lightly.
      if (p.protected) {
        f.model.position.y = Math.abs(Math.sin(performance.now() / 160)) * 0.06;
      } else {
        f.model.position.y += (0 - f.model.position.y) * (1 - Math.exp(-12 * dt));
      }

      // Me: aim laser + ground ring pulse.
      if (p.id === myId) {
        ud.ring.material.opacity = 0.65 + Math.sin(performance.now() / 200) * 0.3;
        // Plane is rotated flat; its local X runs along the model's +X (aim).
        const len = 6;
        ud.laser.scale.set(len, 0.035, 1);
        ud.laser.position.set(0.5 + len / 2, 0.02, 0);
      }
    }
    for (const [id, f] of this.fighters) {
      if (!seen.has(id)) {
        this.scene.remove(f.model);
        this.fighters.delete(id);
      }
    }

    // --- thrown snacks ----------------------------------------------------
    const seenB = new Set();
    for (const b of bullets) {
      seenB.add(b.id);
      let m = this.projectiles.get(b.id);
      if (!m) {
        m = this._snackMesh(b.food, b.mega);
        this.scene.add(m);
        this.projectiles.set(b.id, m);
      }
      // Bullets are fast; snap them and orient along the flight path.
      m.position.set(toX(b.x), this.aimHeight, toZ(b.y));
      // Tumble from the id so each snack spins differently, bounded per frame.
      const t = performance.now() / 1000 + b.id;
      m.rotation.set(t * 4, t * 5.5, t * 3.2);
    }
    for (const [id, m] of this.projectiles) {
      if (!seenB.has(id)) {
        this.scene.remove(m);
        this.projectiles.delete(id); // geometry + material are shared, keep them
      }
    }

    // --- powerups ---------------------------------------------------------
    const seenP = new Set();
    for (const p of powerups) {
      seenP.add(p.id);
      let g = this.powerups.get(p.id);
      if (!g) {
        g = new THREE.Group();
        const bubble = new THREE.Mesh(
          new THREE.SphereGeometry(0.3, 18, 14),
          new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5 }),
        );
        g.add(bubble);
        // Coloured gem per powerup type (no emoji textures — see _snackMesh).
        const icon = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.17, 0),
          new THREE.MeshBasicMaterial({ color: PU_COLORS[p.type] || 0xffffff, toneMapped: false }),
        );
        g.add(icon);
        // A PointLight per pickup forces three to recompile every material in
        // the scene whenever one spawns or expires — that was the visible hitch.
        // A cheap additive sprite gives the same "glow" for free.
        const halo = new THREE.Sprite(new THREE.SpriteMaterial({
          map: glowTexture(), color: 0xfff0a0, transparent: true,
          opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
        }));
        halo.scale.set(1.5, 1.5, 1);
        g.add(halo);
        this.scene.add(g);
        this.powerups.set(p.id, g);
      }
      g.position.set(toX(p.x), 0.45 + Math.sin(performance.now() / 320 + p.id) * 0.08, toZ(p.y));
      g.rotation.y += dt * 1.2;
    }
    for (const [id, g] of this.powerups) {
      if (!seenP.has(id)) {
        this.scene.remove(g);
        g.traverse((o) => {
          if (o.geometry) o.geometry.dispose();
          if (o.material) { if (o.material.map) o.material.map.dispose(); o.material.dispose(); }
        });
        this.powerups.delete(id);
      }
    }
  }

  /** Emoji confetti burst in 3D at sim coords. */
  burst(x, y, count = 12, color = 0xff6b9d, force = 3) {
    // Budget: skip entirely when we are already at the cap (a busy 8-player
    // fight can fire hundreds of these per second).
    if (this.particles.length >= this.MAX_PARTICLES) return;
    count = Math.min(count, this.MAX_PARTICLES - this.particles.length);
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(
        this.particleGeo,
        new THREE.MeshBasicMaterial({ color: i % 3 === 0 ? 0xffffff : color }),
      );
      mesh.position.set(toX(x), 0.5, toZ(y));
      mesh.scale.setScalar(0.8 + Math.random());
      this.scene.add(mesh);
      this.particles.push({
        mesh,
        vx: (Math.random() - 0.5) * force,
        vy: Math.random() * force * 0.9 + 1.2,
        vz: (Math.random() - 0.5) * force,
        life: 0.55 + Math.random() * 0.4,
        max: 1,
      });
    }
  }

  /** Rising, fading combat text ("SPLAT!", "+40 HP") as a billboard sprite. */
  floatText(x, y, text, color = '#ffffff') {
    // Cache by text+colour: building a 512x128 canvas and uploading a texture
    // per hit was the biggest per-frame cost in a busy fight.
    const key = `${text}|${color}`;
    let mat = this._textMats.get(key);
    if (!mat) {
      const c = document.createElement('canvas');
      c.width = 512; c.height = 128;
      const ctx = c.getContext('2d');
      ctx.font = 'bold 74px "Comic Sans MS","Segoe UI",system-ui,sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.lineWidth = 12; ctx.strokeStyle = 'rgba(61,44,41,.9)';
      ctx.strokeText(text, 256, 64);
      ctx.fillStyle = color;
      ctx.fillText(text, 256, 64);
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false });
      this._textMats.set(key, mat);
    }
    // Enforce the cap at creation time too: several kills can land between two
    // frames, and the per-frame trim alone would let a burst overshoot.
    while (this.texts.length >= this.MAX_TEXTS) {
      const old = this.texts.shift();
      this.scene.remove(old.sprite);
      old.sprite.material.dispose();
    }
    const sprite = new THREE.Sprite(mat.clone());
    sprite.scale.set(2.4, 0.6, 1);
    sprite.position.set(toX(x), 1.5, toZ(y));
    this.scene.add(sprite);
    this.texts.push({ sprite, life: 1.1, max: 1.1 });
  }

  /** Float texts are pooled and culled: at most MAX_TEXTS on screen. */
  _tickTexts(dt) {
    for (let i = this.texts.length - 1; i >= 0; i--) {
      const t = this.texts[i];
      t.life -= dt;
      t.sprite.position.y += 2.6 * dt;
      t.sprite.material.opacity = Math.max(0, t.life / t.max);
      if (t.life <= 0) {
        this.scene.remove(t.sprite);
        t.sprite.material.dispose(); // cloned material; the texture is cached
        this.texts.splice(i, 1);
      }
    }
    // Hard cap: never let a kill streak set up hundreds of sprites.
    while (this.texts.length > this.MAX_TEXTS) {
      const t = this.texts.shift();
      this.scene.remove(t.sprite);
      t.sprite.material.dispose();
    }
  }

  /**
   * Dynamic resolution scaling.
   * Measures real frame times and moves the render resolution between 0.6x and
   * the device cap. Cheap and smooth beats sharp and stuttery on a phone; on a
   * desktop it usually climbs straight back to full quality.
   */
  _adaptQuality(dt) {
    if (!this._fps) this._fps = { acc: 0, frames: 0, scale: 1, cooldown: 0 };
    const q = this._fps;
    q.acc += dt;
    q.frames++;
    if (q.cooldown > 0) q.cooldown -= dt;
    if (q.acc < 0.75) return;
    const fps = q.frames / q.acc;
    q.acc = 0;
    q.frames = 0;
    if (q.cooldown > 0) return;

    let next = q.scale;
    if (fps < 45) next = Math.max(0.6, q.scale - 0.15);
    else if (fps > 58 && q.scale < 1) next = Math.min(1, q.scale + 0.1);
    if (next === q.scale) return;

    q.scale = next;
    q.cooldown = 1.2; // settle before reacting again, avoids oscillation
    const cap = this.pixelCap * q.scale;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, cap));
    this.renderer.setSize(this._w || 1, this._h || 1, false);
    this.currentScale = q.scale;
  }

  frame() {
    this.timer.update();
    // Clamp stalls and negative deltas (e.g. returning from a hidden tab).
    const dt = Math.min(Math.max(this.timer.getDelta(), 0), 0.05);
    if (this.sky) this.sky.position.copy(this.camera.position);
    const t = performance.now();

    // Particles.
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      p.vy -= 9.5 * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      if (!p.noGrav) p.mesh.scale.multiplyScalar(1 - dt * 1.4);
      if (p.life <= 0 || p.mesh.position.y < 0) {
        this.scene.remove(p.mesh);
        p.mesh.material.dispose();
        this.particles.splice(i, 1);
      }
    }

    // Trauma shake on the camera (game-feel): sum of sines, never random buzz.
    // Camera punch: quick FOV kick that eases back (game-feel).
    if (this.punchAmp > 0) {
      this.punchT += dt;
      const k = Math.max(0, 1 - this.punchT / 0.22);
      const fov = this._baseFov + this.punchAmp * 3.2 * k * k;
      if (Math.abs(this.camera.fov - fov) > 0.01) {
        this.camera.fov = fov;
        this.camera.updateProjectionMatrix();
      }
      if (k <= 0) {
        this.punchAmp = 0;
        this.camera.fov = this._baseFov;
        this.camera.updateProjectionMatrix();
      }
    }

    this._adaptQuality(dt);
    this._tickTexts(dt);
    if (this.mode === 'chase' && this._me) {
      this._applyChase(dt, this._me);
    } else {
      this._applyOrbit(dt);
    }
    this.trauma = Math.max(0, this.trauma - dt * 1.5);
    const shake = this.shakeEnabled ? this.trauma * this.trauma : 0;
    // Offset from the stored base pose — never from the current pose, or the
    // shake would integrate into a permanent camera drift.
    this.camera.position.set(
      this.camBase.x + Math.sin(t * 0.045) * 0.28 * shake,
      this.camBase.y + Math.sin(t * 0.06) * 0.22 * shake,
      this.camBase.z + Math.sin(t * 0.052) * 0.2 * shake,
    );
    // In chase mode look at your critter; in tactical mode look at the arena.
    this.camera.lookAt(this.mode === 'chase' ? this.chaseLook : this.camTarget);

    // Hide your own model in chase mode (you'd be staring at the back of its
    // head and it would block the view), like first-person does.
    if (this._meModel) this._meModel.visible = this.mode !== 'chase';

    this.renderer.render(this.scene, this.camera);
  }
}
