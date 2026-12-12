import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

const geometries = new Map(),
  materials = new Map();
function cached(map, key, make) {
  if (!map.has(key)) map.set(key, make());
  return map.get(key);
}
export function group(parent, x = 0, y = 0, z = 0) {
  const g = new T.Group();
  parent.add(g);
  g.position.set(x, y, z);
  return g;
}
export function mesh(parent, geo, color, x, y, z) {
  const mat = color.isMaterial
    ? color
    : cached(materials, color, () => new T.MeshLambertMaterial({ color }));
  const m = new T.Mesh(geo, mat);
  parent.add(m);
  m.position.set(x, y, z);
  return m;
}
export function ball(parent, color, x, y, z, w, h = w, d = w, low = false) {
  const m = mesh(
    parent,
    cached(geometries, low ? "low" : "sphere", () =>
      low ? new T.DodecahedronGeometry(1, 0) : new T.SphereGeometry(1, 16, 12),
    ),
    color,
    x,
    y,
    z,
  );
  m.scale.set(w, h, d);
  return m;
}
export function box(parent, color, x, y, z, w, h, d, round = 0) {
  const geo = cached(geometries, [w, h, d, round].join(), () =>
    round
      ? new RoundedBoxGeometry(w, h, d, 2, round)
      : new T.BoxGeometry(w, h, d),
  );
  return mesh(parent, geo, color, x, y, z);
}
export function cylinder(parent, color, x, y, z, top, bottom, length, n = 12) {
  return mesh(
    parent,
    cached(
      geometries,
      "c" + [top, bottom, length, n].join(),
      () => new T.CylinderGeometry(top, bottom, length, n),
    ),
    color,
    x,
    y,
    z,
  );
}
// Bake fixed parts into a single vertex-colored draw call.
export function bake(parent) {
  const parts = [];
  parent.updateWorldMatrix(true, true);
  const inv = parent.matrixWorld.clone().invert();
  parent.traverse((m) => {
    if (!m.isMesh) return;
    const geo = m.geometry.index
      ? m.geometry.toNonIndexed()
      : m.geometry.clone();
    geo.applyMatrix4(new T.Matrix4().multiplyMatrices(inv, m.matrixWorld));
    geo.deleteAttribute("uv");
    const colors = new Float32Array(geo.attributes.position.count * 3);
    for (let i = 0; i < colors.length; i += 3)
      m.material.color.toArray(colors, i);
    geo.setAttribute("color", new T.BufferAttribute(colors, 3));
    parts.push(geo);
  });
  parent.clear();
  const geo = mergeGeometries(parts);
  mesh(
    parent,
    geo,
    cached(
      materials,
      "baked",
      () => new T.MeshLambertMaterial({ vertexColors: true }),
    ),
    0,
    0,
    0,
  );
  return parent;
}
export function shadow(root, w, d, x = 0, z = 0) {
  const mat = cached(materials, "shadow", () => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 128;
    const ctx = canvas.getContext("2d"),
      grad = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    grad.addColorStop(0, "#39243c99");
    grad.addColorStop(0.65, "#39243c55");
    grad.addColorStop(1, "#39243c00");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
    return new T.MeshBasicMaterial({
      map: new T.CanvasTexture(canvas),
      transparent: true,
      depthWrite: false,
    });
  });
  const m = mesh(
    root,
    cached(geometries, "plane", () => new T.PlaneGeometry(2, 2)),
    mat,
    x,
    0.013,
    z,
  );
  m.rotation.x = -Math.PI / 2;
  m.scale.set(w, d, 1);
  return m;
}
const ink = 0x15223b,
  orange = 0xff9114,
  red = 0xef253c,
  white = 0xfff9e7;
function star(root, x, y, z) {
  const shape = new T.Shape();
  for (let i = 0; i < 10; i++) {
    const a = (i * Math.PI) / 5,
      r = i % 2 ? 0.075 : 0.16;
    if (!i) shape.moveTo(0, r);
    else shape.lineTo(Math.sin(a) * r, Math.cos(a) * r);
  }
  shape.closePath();
  mesh(
    root,
    new T.ExtrudeGeometry(shape, { depth: 0.025, bevelEnabled: false }),
    0xffc524,
    x,
    y,
    z,
  ).rotation.x = -0.33;
}
// Articulated vinyl adventurers. Shared baked pieces keep the draw count
// independent of the number of face, clothing and backpack details.
const looks = [
  [0xe96221, 0x4772d8, 0xfab072, 0x47283b, 0xffcb35],
  [0x9144e6, 0xf83a74, 0xbe7149, 0x321e48, 0x52eae2],
  [0x1a999d, 0xff4c48, 0x8a4938, 0x201f38, 0xffc53f],
  [0xe73773, 0x4946ba, 0xffbf92, 0x4c2867, 0x9ffceb],
];
function face(i) {
  const [coat, scarf, skin, hair, trim] = looks[i],
    g = new T.Group();
  box(g, skin, 0, 0.29, 0.03, 0.88, 0.78, 0.81, 0.33);
  ball(g, hair, 0, 0.42, -0.123, 0.49, 0.46, 0.4);
  for (const s of [-1, 1]) {
    ball(g, skin, s * 0.443, 0.24, 0.012, 0.09, 0.115, 0.086);
    ball(g, hair, s * 0.404, 0.429, 0.116, 0.07, 0.182, 0.142);
    const e = group(g, 0.184 * s, 0.258, 0.426);
    e.rotation.y = 0.16 * s;
    ball(e, 0x281932, 0, 0, 0, 0.062, 0.091, 0.029);
    ball(e, white, -0.015, 0.031, 0.026, 0.017, 0.022, 0.009);
    box(e, hair, 0, 0.132, 0, 0.15, 0.036, 0.031, 0.015).rotation.z = s * 0.24;
    ball(e, 0xed7469, 0.086 * s, -0.088, -0.007, 0.067, 0.027, 0.016);
    for (let j = 0; j < 2; j++)
      ball(e, 0x97493d, s * (0.062 + j * 0.043), -0.082, 0.01, 0.009);
  }
  ball(g, skin, 0, 0.188, 0.44, 0.045, 0.036, 0.037);
  for (let j = -2; j <= 2; j++)
    ball(
      g,
      0x822d37,
      0.032 * j,
      0.093 + j * j * 0.005,
      0.408 - j * j * 0.0008,
      0.023,
      0.014,
      0.014,
    );
  for (let j = -2; j <= 2; j++) {
    const lock = ball(
      g,
      hair,
      j * 0.165,
      0.583 - 0.017 * Math.abs(j),
      0.321 - 0.023 * j * j,
      0.141,
      0.134 + 0.029 * (j === -1),
      0.134,
    );
    lock.rotation.z = -0.52;
  }
  if (i === 0) {
    // Racing helmet with a star, raised turquoise goggles and ear pads.
    ball(g, coat, 0, 0.624, -0.035, 0.533, 0.334, 0.52);
    ball(g, trim, 0, 0.635, -0.03, 0.105, 0.335, 0.525);
    ball(g, ink, 0, 0.612, 0, 0.546, 0.075, 0.536);
    for (const s of [-1, 1]) {
      const lens = group(g, s * 0.183, 0.638, 0.462);
      lens.rotation.y = s * 0.3;
      box(lens, ink, 0, 0, 0, 0.359, 0.215, 0.105, 0.073);
      box(lens, 0x27b8db, 0, 0.013, 0.053, 0.3, 0.152, 0.059, 0.055);
      box(
        lens,
        0xaffaf6,
        -0.049,
        0.015,
        0.085,
        0.048,
        0.121,
        0.009,
      ).rotation.z = -0.48;
      cylinder(
        g,
        ink,
        s * 0.47,
        0.292,
        -0.044,
        0.137,
        0.137,
        0.105,
        18,
      ).rotation.z = Math.PI / 2;
      cylinder(
        g,
        trim,
        s * 0.53,
        0.292,
        -0.044,
        0.093,
        0.093,
        0.026,
        18,
      ).rotation.z = Math.PI / 2;
    }
    const badge = group(g, 0, 0.844, 0.363);
    badge.scale.setScalar(0.58);
    star(badge, 0, 0, 0);
  } else if (i === 1) {
    for (const s of [-1, 1]) {
      ball(g, hair, 0.4 * s, 0.687, -0.135, 0.225, 0.228, 0.243);
      ball(g, scarf, 0.337 * s, 0.647, -0.106, 0.194, 0.147, 0.191);
      ball(g, trim, 0.466 * s, 0.318, -0.06, 0.12, 0.185, 0.171);
      ball(g, coat, 0.533 * s, 0.318, -0.06, 0.08, 0.129, 0.12);
    }
    box(g, trim, 0.296, 0.55, 0.374, 0.142, 0.053, 0.034, 0.016).rotation.z =
      0.28;
  } else if (i === 2) {
    ball(g, coat, 0, 0.631, -0.03, 0.513, 0.314, 0.486);
    ball(g, trim, 0, 0.588, 0.29, 0.53, 0.046, 0.36);
    star(g, 0, 0.737, 0.436);
  } else {
    ball(g, scarf, 0, 0.601, -0.05, 0.536, 0.362, 0.506);
    for (const s of [-1, 1]) {
      cylinder(
        g,
        scarf,
        s * 0.349,
        0.877,
        -0.05,
        0.022,
        0.162,
        0.274,
      ).rotation.z = -s * 0.38;
      ball(g, coat, s * 0.375, 0.888, 0.018, 0.072, 0.093, 0.047);
    }
    ball(g, coat, 0, 0.58, 0, 0.532, 0.106, 0.478);
  }
  return bake(g);
}
function jacket(i) {
  const [coat, scarf, skin, hair, trim] = looks[i],
    g = new T.Group();
  box(g, coat, 0, 0.345, 0, 0.67, 0.747, 0.438, 0.159);
  box(g, ink, 0, 0.061, 0, 0.66, 0.148, 0.433, 0.059);
  box(g, trim, 0, 0.058, 0.226, 0.149, 0.099, 0.034, 0.012);
  for (const s of [-1, 1]) {
    box(
      g,
      ink,
      0.219 * s,
      0.388,
      0.193,
      0.086,
      0.516,
      0.074,
      0.031,
    ).rotation.z = -s * 0.08;
    box(g, trim, 0.212 * s, 0.414, 0.233, 0.09, 0.094, 0.032, 0.011);
  }
  box(g, white, 0, 0.339, 0.215, 0.032, 0.425, 0.017);
  cylinder(g, skin, 0, 0.716, 0, 0.161, 0.171, 0.159);
  ball(g, scarf, 0, 0.654, 0, 0.372, 0.125, 0.283);
  for (const j of [-1, 1])
    box(
      g,
      scarf,
      0.34,
      0.612 + j * 0.046,
      -0.231,
      0.53,
      0.109,
      0.073,
      0.034,
    ).rotation.set(0.13, 0.75, j * 0.17);
  box(g, ink, 0, 0.336, -0.273, 0.591, 0.632, 0.315, 0.119);
  box(g, scarf, 0, 0.35, -0.341, 0.54, 0.56, 0.26, 0.112);
  box(g, trim, 0, 0.231, -0.462, 0.445, 0.228, 0.106, 0.048);
  ball(g, 0xffd031, 0, 0.486, -0.472, 0.166, 0.135, 0.043);
  for (const s of [-1, 1])
    ball(g, ink, s * 0.061, 0.5, -0.516, 0.016, 0.025, 0.012);
  ball(g, orange, 0, 0.446, -0.521, 0.049, 0.027, 0.024);
  return bake(g);
}
function arms(i, n) {
  const [coat, scarf, skin, hair, trim] = looks[i],
    g = new T.Group();
  for (const s of [-1, 1]) {
    const arm = group(g, s * 0.368, 0, 0.074);
    ball(arm, coat, 0, -0.101, 0, 0.147, 0.201, 0.152).rotation.x = -0.48;
    ball(arm, skin, -s * 0.068, -0.189, 0.192, 0.105, 0.1, 0.191).rotation.y =
      -s * 0.5;
    ball(arm, ink, -s * 0.162, -0.154, 0.32, 0.116, 0.109, 0.114);
    ball(arm, trim, -s * 0.14, -0.145, 0.287, 0.116, 0.107, 0.051);
  }
  const toy = group(g, -0.116, -0.056, 0.54);
  const hue = [0x12b1ff, 0x6be337, 0xff42a3][n];
  box(toy, ink, 0, -0.072, -0.078, 0.226, 0.21, 0.639, 0.062);
  box(toy, hue, 0, 0.034, -0.052, 0.25, 0.193, 0.644, 0.049);
  for (const s of [-1, 1])
    for (let j = 0; j < 3; j++)
      box(
        toy,
        white,
        s * 0.127,
        0.03,
        -0.168 + 0.075 * j,
        0.012,
        0.105,
        0.032,
      ).rotation.x = -0.19;
  box(toy, ink, 0, 0.169, -0.144, 0.096, 0.092, 0.15, 0.02);
  cylinder(toy, ink, 0, 0, 0.258, 0.135, 0.135, 0.19).rotation.x = Math.PI / 2;
  const r = [0.153, 0.12, 0.197][n];
  cylinder(toy, orange, 0, 0, 0.394, r, r, 0.188, 18).rotation.x = Math.PI / 2;
  cylinder(toy, ink, 0, 0, 0.497, r * 0.69, r * 0.69, 0.031, 18).rotation.x =
    Math.PI / 2;
  cylinder(toy, hue, 0, 0, 0.516, r * 0.45, r * 0.45, 0.019, 18).rotation.x =
    Math.PI / 2;
  return bake(g);
}
function leg(i, s) {
  const [coat, scarf, skin, hair, trim] = looks[i],
    g = new T.Group();
  box(g, 0x273657, 0, -0.266, 0, 0.268, 0.585, 0.324, 0.086);
  box(g, 0x40517b, s * 0.105, -0.27, 0.022, 0.112, 0.217, 0.23, 0.041);
  box(g, coat, 0, -0.569, 0.045, 0.297, 0.222, 0.435, 0.069);
  box(g, white, 0, -0.673, 0.044, 0.315, 0.083, 0.454, 0.032);
  box(g, trim, 0, -0.523, 0.207, 0.23, 0.047, 0.088, 0.018);
  return bake(g);
}
function silhouette(i) {
  const [coat, scarf, skin, hair, trim] = looks[i],
    g = new T.Group();
  box(g, coat, 0, 1.08, 0, 0.75, 0.73, 0.46);
  box(g, scarf, 0, 1.38, 0, 0.77, 0.16, 0.54);
  box(g, scarf, 0, 1.04, -0.302, 0.51, 0.53, 0.25);
  box(g, trim, 0, 1.05, -0.439, 0.33, 0.23, 0.03);
  for (const s of [-1, 1]) {
    box(g, 0x273657, s * 0.186, 0.46, 0, 0.268, 0.55, 0.32);
    box(g, coat, s * 0.186, 0.136, 0.042, 0.31, 0.23, 0.46);
    box(g, coat, s * 0.37, 1.145, 0.244, 0.17, 0.288, 0.48);
  }
  ball(g, hair, 0, 1.9, -0.05, 0.54, 0.48, 0.49, true);
  ball(g, skin, 0, 1.782, 0.138, 0.5, 0.451, 0.39, true);
  ball(g, i === 3 ? scarf : coat, 0, 2.112, -0.047, 0.574, 0.307, 0.555, true);
  box(g, 0x1b4a6c, -0.105, 1.22, 0.55, 0.252, 0.273, 0.7);
  box(g, orange, -0.105, 1.22, 0.93, 0.303, 0.295, 0.14);
  return bake(g);
}
export function avatar(parent, i, lobby = false) {
  const root = group(parent),
    body = group(root, 0, 0.71),
    pivot = group(body, 0, 0.717),
    grip = group(body, 0, 0.534, 0);
  const part = (key, make) =>
    cached(geometries, "hero" + i + key, make).clone();
  const far = part("distant", () => silhouette(i));
  root.add(far);
  far.visible = false;
  pivot.add(part("head", () => face(i)));
  body.add(part("body", () => jacket(i)));
  const legs = [-1, 1].map((s) => {
    const m = part("foot" + s, () => leg(i, s));
    body.add(m);
    m.position.x = s * 0.167;
    return m;
  });
  const shade = shadow(root, 0.69, 0.51);
  let current = -1;
  function equip(n) {
    if (n === current) return;
    current = n;
    grip.clear();
    grip.add(part("arms" + n, () => arms(i, n)));
  }
  equip(0);
  function animate(
    t,
    moving,
    jump = 0,
    dance = false,
    hit = false,
    pitch = 0,
    zoom = false,
    distant = false,
  ) {
    far.visible = distant;
    body.visible = !distant;
    far.position.y = dance
      ? 0.22 * Math.abs(Math.sin(t * 11))
      : moving
        ? 0.07 * Math.abs(Math.sin(t * 15))
        : 0;

    const gait = moving ? Math.sin(t * 15) * 0.684 : 0;
    legs[0].rotation.x = jump ? -0.65 : gait;
    legs[1].rotation.x = jump ? 0.54 : -gait;
    root.position.y = jump;
    shade.position.y = 0.083 - jump;
    body.position.y =
      0.712 +
      0.046 * Math.abs(gait) +
      (dance ? 0.21 * Math.abs(Math.sin(t * 11)) : 0);
    body.rotation.z = dance ? 0.34 * Math.sin(t * 16) : gait * 0.048;
    body.rotation.x = hit ? -0.156 : Math.sin(t * 2.4) * 0.017;
    pivot.rotation.x = lobby ? 0.035 : -pitch * 0.68;
    pivot.rotation.y = lobby ? -0.36 + 0.082 * Math.sin(t * 1.25) : 0;
    grip.rotation.x = lobby ? 0.245 : -pitch * 0.84 + (zoom ? -0.102 : 0);
    grip.rotation.y = lobby ? 0.506 : 0;
    grip.position.y = zoom ? 0.643 : 0.534;
  }
  const accessories = group(pivot);
  const crown = group(accessories, 0, 0.88, 0);
  cylinder(crown, 0xffbf10, 0, 0, 0, 0.31, 0.273, 0.146);
  for (let i = 0; i < 6; i++)
    cylinder(
      crown,
      0xffe54e,
      0.236 * Math.sin(i * 1.047),
      0.117,
      0.236 * Math.cos(i * 1.047),
      0.009,
      0.113,
      0.183,
    );
  bake(crown);
  const ears = group(accessories);
  for (const d of [-1, 1]) {
    ball(ears, white, d * 0.217, 1.039, 0, 0.123, 0.32, 0.115).rotation.z =
      -d * 0.29;
    ball(
      ears,
      0xff81a3,
      d * 0.217,
      1.039,
      0.074,
      0.079,
      0.235,
      0.066,
    ).rotation.z = -d * 0.29;
  }
  bake(ears);
  const shades = group(accessories);
  for (const d of [-1, 1])
    box(shades, 0x102538, d * 0.187, 0.27, 0.474, 0.345, 0.184, 0.076, 0.059);
  box(shades, 0xffc224, 0, 0.31, 0.474, 0.112, 0.043, 0.031);
  bake(shades);
  const ch = group(root);
  ball(ch, white, 0, 0.64, 0, 0.597, 0.574, 0.48);
  ball(ch, white, 0, 1.117, 0.126, 0.493, 0.473, 0.438);
  for (const d of [-1, 1]) {
    ball(ch, ink, d * 0.183, 1.18, 0.541, 0.055, 0.081, 0.045);
    ball(ch, orange, d * 0.196, 0.093, 0.099, 0.18, 0.091, 0.241);
    ball(ch, 0xffce56, d * 0.497, 0.73, 0, 0.168, 0.277, 0.322);
  }
  ball(ch, orange, 0, 1.019, 0.567, 0.175, 0.087, 0.125);
  ball(ch, red, 0, 1.586, 0.126, 0.109, 0.168, 0.231);
  bake(ch);
  const vest = box(body, 0x42d5ff, 0, 0.365, -0.49, 0.628, 0.66, 0.121, 0.055);
  const hat = (n) => {
    crown.visible = n === 1;
    ears.visible = n === 2;
    shades.visible = n === 3;
  };
  hat(0);
  ch.visible = vest.visible = false;
  root.traverse((m) => {
    if (m.isMesh && !m.material.transparent) m.castShadow = true;
  });
  function pose(p, t, win) {
    hat(p.hat);
    pivot.scale.setScalar(p.giant ? 1.51 : 1);
    vest.visible = p.shield > 0;
    ch.visible = !!p.chick && !!p.hp;
    ch.position.y = 0.08 * Math.abs(Math.sin(13 * t));
    if (ch.visible) body.visible = far.visible = false;
    const crawl = p.stance === "prone";
    far.scale.y = p.scale;
    body.scale.y = p.stance === "duck" ? 0.7 : 1;
    body.rotation.y = p.slip ? t * 12 : win ? Math.sin(t * 5) * 0.935 : 0;
    if (crawl) {
      body.rotation.x = 1.37;
      body.position.y = 0.36;
      legs[0].rotation.x *= 0.25;
      legs[1].rotation.x *= 0.25;
    }
    if (p.climb === 1) {
      legs[0].rotation.x = Math.sin(t * 11) * 0.75;
      legs[1].rotation.x = -legs[0].rotation.x;
      grip.rotation.x = -1.36;
    }
    if (p.ride >= 0) {
      body.position.y = 1.11;
      legs[0].rotation.x = legs[1].rotation.x = -1.2;
    }
    if (p.fallen) {
      const k = 1.7 - p.fallen,
        fall = Math.min(1, k * 2.3);
      body.visible = true;
      far.visible = false;
      body.rotation.z = fall * 1.56 + Math.sin(k * 12) * Math.exp(-k * 3);
      body.position.y =
        0.53 +
        Math.max(0, 0.27 + 4 * k - 7 * k * k) +
        Math.abs(Math.sin(10 * k)) * Math.exp(-3 * k);
      body.rotation.y = k * 2.1;
      grip.rotation.x = -fall * 1.41;
      legs.forEach(
        (l, i) =>
          (l.rotation.x = (i ? 1 : -1) * Math.sin(k * 13) * Math.exp(-k * 1.7)),
      );
    }
    shade.position.y = 0.083 + (p.ground || 0) - p.y;
    shade.visible = !p.air && p.ride < 0;
  }
  return { root, animate, equip, pose, hat };
}
export function palm(parent, x, z, size = 1, lean = 0.22) {
  const root = group(parent, x, 0, z);
  root.scale.setScalar(size);
  const stalk = group(root);
  stalk.rotation.z = lean;
  for (let i = 0; i < 9; i++)
    cylinder(
      stalk,
      i % 2 ? 0xa96136 : 0xc88446,
      0,
      0.29 + 0.58 * i,
      0,
      0.274 - i * 0.012,
      0.336 - i * 0.012,
      0.61,
      9,
    );
  const top = group(stalk, 0, 5.12, 0);
  for (let i = 0; i < 10; i++) {
    const f = group(top);
    f.rotation.y = i * 2.4;
    f.rotation.x = i % 2 ? 0.26 : -0.23;
    const vertices = [];
    const point = (n, side) => [
      side * Math.sin(n * Math.PI) * 0.59,
      Math.sin(n * Math.PI) * 0.81 -
        n * n * 0.77 -
        (side ? 0.27 : 0) * Math.sin(n * Math.PI),
      n * 3.25,
    ];
    for (let j = 0; j < 6; j++)
      for (const s of [-1, 1]) {
        const a = j / 6,
          b = a + 1 / 6;
        vertices.push(
          ...point(a, 0),
          ...point(b, 0),
          ...point(a, s),
          ...point(b, 0),
          ...point(b, s),
          ...point(a, s),
        );
      }
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
    g.computeVertexNormals();
    mesh(f, g, [0x1eb756, 0x7bdc36, 0x24c65d, 0x57d239][i % 4], 0, 0, 0);
  }
  for (let j = 0; j < 3; j++)
    ball(
      top,
      0x8a4f2d,
      0.32 * Math.cos(j * 2),
      -0.27,
      0.33 * Math.sin(j * 2),
      0.262,
      0.3,
      0.266,
      true,
    );
  return root;
}
export function crate(root, x, y, z, r = 1) {
  const g = group(root, x, y, z);
  g.scale.setScalar(r);
  box(g, 0xc16332, 0, 0.9, 0, 1.8, 1.8, 1.8);
  for (let i = 0; i < 4; i++) {
    const side = group(g, 0, 0.9, 0);
    side.rotation.y = (i * Math.PI) / 2;
    for (let j of [-1, 1]) {
      box(side, 0xf2a04a, 0, 0.817 * j, 0.926, 1.8, 0.165, 0.08);
      box(side, 0xf59844, 0.817 * j, 0, 0.926, 0.165, 1.65, 0.08);
    }
    box(side, 0xffbf62, 0, 0, 0.926, 2.07, 0.19, 0.08).rotation.z = 0.785;
  }
  return g;
}

// A camera-local model for the first-person view.
export function hands(camera) {
  const handle = group(camera);
  const parts = [0, 1, 2].map((g) => {
    const model = arms(0, g);
    handle.add(model);
    return model;
  });
  handle.scale.setScalar(0.33);
  handle.rotation.y = Math.PI + 0.16;
  handle.visible = false;
  return (show, gun, t, p, zoom) => {
    handle.visible = show;
    if (!show) return;
    parts.forEach((m, i) => (m.visible = i === gun));
    handle.position.set(
      zoom ? 0.044 : 0.119,
      -(zoom ? 0.071 : 0.111) + (p.moving ? 0.006 * Math.sin(t * 15) : 0),
      -0.123 + p.cd * 0.04,
    );
    handle.rotation.x = (p.reload ? 0.42 : 0) - 0.08;
  };
}
