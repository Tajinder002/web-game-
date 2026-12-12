import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { gear, TAU } from "./match.js";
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
      low ? new T.DodecahedronGeometry(1, 0) : new T.SphereGeometry(1, 24, 16),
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
function birdBody(skin, gun) {
  const root = new T.Group(),
    head = group(root, 0, 1.49, 0),
    plume = [white, 0xffd02f, 0x233655, 0xffa343][skin];
  const scarf = [red, 0xd02ae6, 0x19d5d6, 0x5531af][skin];
  ball(root, plume, 0, 0.78, 0, 0.615, 0.62, 0.51);
  ball(root, white, 0, 0.75, 0.155, 0.54, 0.5, 0.43);
  for (let i = -1; i <= 1; i++)
    ball(root, plume, i * 0.16, 0.91, -0.51, 0.15, 0.31, 0.17).rotation.x =
      -0.7;
  ball(head, plume, 0, 0, 0, 0.72, 0.68, 0.66);
  if (skin === 2)
    for (const s of [-1, 1])
      ball(head, white, 0.21 * s, -0.04, 0.45, 0.34, 0.38, 0.2);
  ball(root, scarf, 0, 1.105, 0, 0.624, 0.188, 0.55);
  ball(root, scarf, 0.5, 1.06, -0.19, 0.2, 0.2, 0.17);
  for (const s of [-1, 1])
    box(
      root,
      scarf,
      0.78,
      1.07 + s * 0.115,
      -0.37,
      0.73,
      0.16,
      0.11,
      0.05,
    ).rotation.set(0.25, 0.6, s * 0.25);
  for (const s of [-1, 1]) {
    const eye = group(head, s * 0.282, 0.046, 0.594);
    eye.rotation.y = s * 0.32;
    ball(eye, ink, 0, 0, 0, 0.099, 0.151, 0.058);
    ball(eye, 0xffffff, -0.027, 0.055, 0.053, 0.028, 0.037, 0.013);
    ball(
      head,
      0xff9585,
      0.46 * s,
      -0.115,
      0.493,
      0.105,
      0.047,
      0.031,
    ).rotation.y = s * 0.55;
    box(eye, ink, 0, 0.183, 0.014, 0.274, 0.072, 0.07, 0.033).rotation.z =
      s * 0.31;
  }
  ball(head, 0xc84b12, 0, -0.154, 0.674, 0.2, 0.085, 0.16);
  ball(head, 0xffad16, 0, -0.09, 0.688, skin === 1 ? 0.29 : 0.224, 0.102, 0.2);
  if (skin === 0) {
    ball(head, red, 0, -0.31, 0.602, 0.112, 0.143, 0.085);
    ball(head, 0x459051, 0, 0.315, -0.03, 0.765, 0.547, 0.735);
    ball(head, 0x214e45, 0, 0.305, 0, 0.805, 0.083, 0.79);
    ball(head, 0x5d9951, 0, 0.357, 0, 0.817, 0.094, 0.806);
    ball(head, 0x32704a, 0, 0.56, 0.59, 0.206, 0.2, 0.083);
    star(head, 0, 0.567, 0.675);
    for (let i = -1; i <= 1; i++)
      ball(
        head,
        red,
        0,
        0.883 - i * i * 0.072,
        i * 0.205,
        0.106,
        0.219,
        0.159,
      ).rotation.x = i * 0.37;
  } else if (skin === 1) {
    ball(head, 0xaf37e0, 0, 0.48, 0, 0.69, 0.34, 0.64);
    box(head, 0xea48cf, 0.32, 0.406, 0.465, 1, 0.099, 0.65, 0.047).rotation.y =
      0.4;
    for (const s of [-1, 1])
      ball(head, 0x634de5, 0.673 * s, -0.021, 0, 0.147, 0.28, 0.25);
  } else if (skin === 2) {
    for (let i = -2; i <= 2; i++)
      ball(
        head,
        0xff317a,
        0,
        0.71 - i * i * 0.04,
        i * 0.15,
        0.088,
        0.231,
        0.13,
      ).rotation.x = i * 0.41;
  } else {
    ball(head, 0x4b3292, 0, 0.31, 0, 0.75, 0.158, 0.706);
    box(head, 0x94b6d5, 0, 0.333, 0.693, 0.45, 0.184, 0.055, 0.026);
    ball(head, ink, 0, 0.336, 0.733, 0.062, 0.062, 0.014);
    for (const s of [-1, 1])
      cylinder(head, plume, 0.4 * s, 0.603, 0, 0.04, 0.21, 0.43).rotation.z =
        -s * 0.37;
  }
  // A chunky toy blaster across the chest.
  const blaster = group(root, 0, 0.81, 0.675);
  blaster.rotation.set(-0.09, -0.93, 0);
  blaster.scale.x = -1;
  box(blaster, ink, 0.04, -0.21, 0, 0.26, 0.42, 0.235, 0.05).rotation.z = -0.3;
  box(blaster, 0x1263aa, 0.04, 0.02, 0, 0.89, 0.358, 0.337, 0.088);
  box(
    blaster,
    [0x38c6ff, 0x6fed22, 0xff669c][gun],
    0.02,
    0.094,
    0,
    0.786,
    0.233,
    0.374,
    0.07,
  );
  box(blaster, 0xffac16, 0.36, 0.012, 0, 0.192, 0.383, 0.385, 0.061);
  box(blaster, ink, 0.046, 0.254, 0, 0.239, 0.093, 0.16, 0.023);
  for (let i = 0; i < 3; i++)
    box(
      blaster,
      white,
      -0.19 + i * 0.102,
      0.068,
      0.191,
      0.048,
      0.135,
      0.014,
      0.006,
    ).rotation.z = -0.27;
  for (const [x, r, w, color] of [
    [-0.482, 0.157, 0.25, ink],
    [-0.615, [0.223, 0.16, 0.29][gun], 0.22, gear[gun].color],
    [-0.737, 0.167, 0.04, ink],
    [-0.757, 0.093, 0.042, 0x26597b],
  ]) {
    cylinder(blaster, color, x, 0, 0, r, r, w, 18).rotation.z = Math.PI / 2;
  }
  for (const s of [-1, 1])
    ball(
      root,
      plume,
      s * 0.502,
      0.79,
      s > 0 ? 0.275 : 0.415,
      0.207,
      0.222,
      0.328,
    ).rotation.y = -s * 0.55;
  return bake(root);
}
export function bird(parent, skin) {
  const root = group(parent),
    body = group(root);
  let current = -1;
  function equip(n) {
    if (current === n) return;
    current = n;
    body.clear();
    body.add(
      cached(geometries, "bird" + skin + "-" + n, () =>
        birdBody(skin, n),
      ).clone(),
    );
  }
  equip(0);

  const feet = [-1, 1].map((s) => {
    const foot = group(root, s * 0.256, 0.29, 0);
    cylinder(foot, orange, 0, -0.086, 0, 0.068, 0.069, 0.231);
    for (let i = -1; i <= 1; i++)
      ball(
        foot,
        orange,
        i * 0.112,
        -0.203,
        0.084,
        0.09,
        0.087,
        0.2,
      ).rotation.y = i * 0.43;
    return bake(foot);
  });
  const shade = shadow(root, 0.95, 0.67);
  function animate(t, moving, jump = 0, dance = false, hit = false) {
    const stride = moving ? Math.sin(t * 17) * 0.53 : 0;
    feet[0].rotation.x = stride;
    feet[1].rotation.x = -stride;
    body.position.y =
      Math.sin(t * 3) * 0.018 +
      Math.abs(stride) * 0.082 +
      (dance ? Math.abs(Math.sin(t * 12)) * 0.29 : 0);
    body.rotation.z = dance ? Math.sin(t * 16) * 0.32 : stride * 0.085;
    body.rotation.x = hit ? -0.19 : Math.sin(t * 2) * 0.022;
    root.position.y = jump;
    shade.position.y = 0.013 - jump;
  }
  return { root, body, animate, equip };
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
