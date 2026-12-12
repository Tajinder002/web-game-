// Shared by the renderer and the host. Each wall section is also a solid.
export const radius = 96,
  panels = [],
  houses = [],
  props = [],
  spawns = [],
  loot = [];
export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const solids = [],
  colliders = [];
function solid(x, z, w, d, base, h, walkBlock = base === 0) {
  const b = {
    x,
    z,
    w,
    d,
    base,
    h,
    left: x - w / 2,
    right: x + w / 2,
    back: z - d / 2,
    front: z + d / 2,
    top: base + h,
  };
  solids.push(b);
  if (walkBlock) colliders.push(b);
  return b;
}
function house(x, z, turn) {
  const n = houses.length;
  const g = {
    x,
    z,
    turn,
    w: turn ? 10 : 12,
    d: turn ? 12 : 10,
    style: (n + Math.floor(n / 5)) % 5,
    parts: [],
  };
  g.high = g.style === 1 || g.style === 4;
  g.height = g.high ? 8.45 : 4.98;
  g.label = {
    2: "CLINIC",
    7: "SCHOOL",
    12: "MALL",
    17: "ARCADE",
    3: "AIRPORT",
    8: "HOSPITAL",
    13: "MARKET",
    18: "SURF CLUB",
  }[n];
  houses.push(g);
  const pane = (u, v, w, d, base, h, door = false) => {
    const b = turn
      ? solid(x + v, z - u, d, w, base, h, false)
      : solid(x + u, z + v, w, d, base, h, false);
    solids.pop();
    panels.push({ ...b, door });
  };
  pane(0, 5, 3.2, 0.16, 0, 3.35, true);
  for (const j of [-1, 1]) pane(3.8 * j, 5, 2.2, 0.09, 1.04, 1.78);
  const part = (u, v, w, d, y, h, role = "wall") => {
    const b = turn
      ? solid(x + v, z - u, d, w, y, h)
      : solid(x + u, z + v, w, d, y, h);
    g.parts.push({ ...b, role });
  };
  // Two walk-through entrances and open windows on all four sides.
  for (const side of [-1, 1]) {
    for (const sign of [-1, 1]) {
      part(sign * 2.15, side * 5, 1.1, 0.36, 0, 4.6);
      part(sign * 5.45, side * 5, 1.1, 0.36, 0, 4.6);
      part(sign * 3.8, side * 5, 2.2, 0.36, 0, 1.04);
      part(sign * 3.8, side * 5, 2.2, 0.36, 2.82, 1.78);
      part(6 * side, sign * 3.25, 0.36, 3.86, 0, 4.6);
    }
    part(0, side * 5, 3.2, 0.36, 3.35, 1.25);
    part(6 * side, 0, 0.36, 2.64, 0, 1.04);
    part(6 * side, 0, 0.36, 2.64, 2.82, 1.78);
  }
  // Leave a stairwell through each slab. Local coordinates rotate with the shop.
  function slab(sign, y, h) {
    part(-sign * 1.85, 0, 9.3, 11, y, h, "roof");
    for (const side of [-1, 1])
      part(sign * 4.65, side * 4.25, 3.7, 2.5, y, h, "roof");
  }
  slab(1, 4.6, 0.38);
  if (g.high) {
    for (const side of [-1, 1]) {
      for (const j of [-1, 1])
        part(3.9 * j, side * 5, 4.2, 0.32, 4.98, 3.1, "upper");
      part(0, side * 5, 3.6, 0.32, 4.98, 0.86, "upper");
      part(0, side * 5, 3.6, 0.32, 7.52, 0.56, "upper");
      part(6 * side, 0, 0.32, 10, 4.98, 3.1, "upper");
    }
    slab(-1, 8.08, 0.37);
  }
  loot.push({ x, z, kind: n % 2 ? "heal" : "shield" });
}
function prop(x, z, type) {
  const [r, h] =
    type === "box"
      ? [1.12, 2.18]
      : type === "rock"
        ? [1.65, 2.45]
        : [0.39, 5.95];
  const b = solid(x, z, r * 2, r * 2, 0, h);
  props.push({ ...b, r, type });
}
for (const sx of [-1, 1])
  for (const sz of [-1, 1]) {
    for (const m of [24, 46]) {
      house(sx * 12, sz * m, true);
      house(sx * m, sz * 12, false);
    }
    house(sx * 34, sz * 34, sx === sz);
    for (const [x, z] of [
      [5.4, 10],
      [5.4, 32],
      [5.4, 56],
      [10, 5.4],
      [32, 5.4],
      [56, 5.4],
      [23, 26],
      [46, 41],
      [24, 53],
      [52, 24],
      [40, 21],
    ])
      prop(sx * x, sz * z, "palm");
    for (const [x, z] of [
      [6, 6],
      [11, 34],
      [34, 11],
      [24, 36],
      [41, 46],
      [51, 20],
      [21, 51],
      [48, 30],
    ])
      prop(sx * x, sz * z, "box");
    for (const [x, z] of [
      [21, 21],
      [58, 14],
      [15, 60],
      [31, 56],
      [57, 35],
      [45, 54],
    ])
      prop(sx * x, sz * z, "rock");
  }
for (let i = 0; i < 8; i++) {
  const a = (i * Math.PI) / 4;
  spawns.push({ x: Math.sin(a) * 61, z: Math.cos(a) * 61, a: a + Math.PI });
  loot.push({
    x: Math.sin(a) * 39,
    z: Math.cos(a) * 39,
    kind: i % 2 ? "heal" : "shield",
  });
  for (let j = 0; j < 3; j++) {
    const t = a + 0.12 + j * 0.245;
    prop(Math.sin(t) * 74, Math.cos(t) * 74, j === 1 ? "rock" : "palm");
  }
}
for (const sx of [-1, 1])
  for (const sz of [-1, 1]) {
    loot.push(
      { x: sx * 4, z: sz * 18, kind: "chick" },
      { x: sx * 18, z: sz * 4, kind: "peel" },
    );
  }
export const bridges = [-30, 0, 30];
export function water(p) {
  return (
    Math.abs(Math.abs(p.z) - 58) < 3.35 &&
    Math.abs(p.x) < 79 &&
    !bridges.some((x) => Math.abs(p.x - x) < 4.5)
  );
}
export const woods = [];
for (const sx of [-1, 1])
  for (const sz of [-1, 1]) {
    for (let i = 0; i < 16; i++) {
      const x = sx * (39 + (i % 4) * 5 + Math.sin(i) * 1.2),
        z = sz * (61.9 + Math.floor(i / 4) * 4.3 + Math.cos(i) * 0.9);
      if (
        Math.hypot(x, z) > 91 ||
        props.some((o) => Math.hypot(o.x - x, o.z - z) < 2.6)
      )
        continue;
      woods.push({ x, z, h: 5 + ((i * 7) % 5) });
      solid(x, z, 0.62, 0.62, 0, 5.2);
    }
  }
export function local(g, p) {
  return g.turn
    ? { u: g.z - p.z, v: p.x - g.x }
    : { u: p.x - g.x, v: p.z - g.z };
}
export function place(g, u, v) {
  return g.turn ? { x: g.x + v, z: g.z - u } : { x: g.x + u, z: g.z + v };
}
export function atHouse(p) {
  return houses.find(
    (g) =>
      Math.abs(g.x - p.x) < g.w / 2 + 0.5 &&
      Math.abs(g.z - p.z) < g.d / 2 + 0.5,
  );
}
export function floorAt(p) {
  const g = atHouse(p);
  if (!g) return 0;
  const { u, v } = local(g, p),
    y = p.y || 0;
  if (g.high && y > 8.46) return 8.45;
  if (!g.high && y > 5) return 4.98;
  const inside = Math.abs(v) < 3;
  const stairs = inside && Math.abs(u) > 2.8;
  if (g.high && stairs && u < 0 && y > 4.6)
    return Math.min(8.45, 4.98 + ((3 - v) * 3.47) / 6);
  if (g.high && y >= 8.04) return 8.45;
  if (stairs && u > 0) return ((v + 3) * 4.98) / 6;
  return y >= 4.56 ? 4.98 : 0;
}
export function ladder(p) {
  return houses.find((g) => {
    const { u, v } = local(g, p);
    return (
      Math.abs(u + 6.65) < 0.88 &&
      Math.abs(v + 3.62) < 1.18 &&
      p.y < g.height - 0.1
    );
  });
}
export function move(p, dx, dz, broken = []) {
  // Resolve each axis separately so an oblique approach slides along the wall.
  for (const axis of ["x", "z"]) {
    const delta = axis === "x" ? dx : dz;
    if (!delta) continue;
    const old = p[axis];
    p[axis] += delta;
    const y = p.y || 0;
    for (const b of y >= 4.55 ? solids : colliders) {
      if (b.top <= y + 0.02 || b.base > y + 2.26 || b.h < 0.5) continue;
      if (
        p.x <= b.left - 0.44 ||
        p.x >= b.right + 0.44 ||
        p.z <= b.back - 0.44 ||
        p.z >= b.front + 0.44
      )
        continue;
      p[axis] =
        axis === "x"
          ? delta > 0
            ? b.left - 0.44
            : b.right + 0.44
          : delta > 0
            ? b.back - 0.44
            : b.front + 0.44;
    }
    if (broken.length)
      for (let i = 0; i < panels.length; i++) {
        const b = panels[i];
        if (
          b.door &&
          !broken[i] &&
          y < 3.3 &&
          p.x > b.left - 0.4 &&
          p.x < b.right + 0.4 &&
          p.z > b.back - 0.4 &&
          p.z < b.front + 0.4
        )
          p[axis] = old;
      }
    if (y < 8 && floorAt(p) > y + 0.53) p[axis] = old;
  }
  const d = Math.hypot(p.x, p.z);
  if (d > radius - 0.25) {
    p.x *= (radius - 0.25) / d;
    p.z *= (radius - 0.25) / d;
  }
}
export function ceiling(p) {
  const g0 = atHouse(p);
  if (g0) {
    const { u, v } = local(g0, p);
    if (Math.abs(u) > 2.8 && Math.abs(v) < 3) return 90;
    if (p.y >= g0.height - 0.43) return 90;
    if (p.y >= 4.54) return 5.65;
  }
  for (const g of houses) {
    const dx = Math.abs(p.x - g.x),
      dz = Math.abs(p.z - g.z);
    if (dx > g.w / 2 + 0.65 || dz > g.d / 2 + 0.65) continue;
    if ((g.turn ? dx : dz) < 0.45 && (g.turn ? dz : dx) > 4.2) return 0.82;
  }
  return g0 ? 2.16 : 90;
}
// Ray vs. axis-aligned bounds. Passing a segment as dir and 1 as limit
// prevents fast projectiles from skipping through thin walls between ticks.
export function trace(
  o,
  dir,
  limit = 200,
  pad = 0,
  walking = false,
  surfaces = null,
) {
  const ix = 1 / (dir.x || 1e-10),
    iy = 1 / (dir.y || 1e-10),
    iz = 1 / (dir.z || 1e-10);
  const endX = o.x + dir.x * limit,
    endZ = o.z + dir.z * limit;
  const x0 = Math.min(o.x, endX) - pad,
    x1 = Math.max(o.x, endX) + pad,
    z0 = Math.min(o.z, endZ) - pad,
    z1 = Math.max(o.z, endZ) + pad;
  for (const b of surfaces || (walking ? colliders : solids)) {
    if (b.left > x1 || b.right < x0 || b.back > z1 || b.front < z0) continue;
    const xa = (b.left - pad - o.x) * ix,
      xb = (b.right + pad - o.x) * ix,
      za = (b.back - pad - o.z) * iz,
      zb = (b.front + pad - o.z) * iz;
    let enter = Math.max(Math.min(xa, xb), Math.min(za, zb), 0),
      exit = Math.min(Math.max(xa, xb), Math.max(za, zb), limit);
    if (enter > exit) continue;
    if (!walking) {
      const ya = (b.base - pad - o.y) * iy,
        yb = (b.top + pad - o.y) * iy;
      enter = Math.max(enter, Math.min(ya, yb));
      exit = Math.min(exit, Math.max(ya, yb));
    }
    if (enter <= exit) limit = enter;
  }
  return limit;
}
export function clearLine(a, b) {
  return trace(a, { x: b.x - a.x, z: b.z - a.z, y: b.y - a.y }, 1) >= 1;
}
// Shortest path on a 2-unit grid when a building cuts off a bot's route.
const side = radius + 1,
  size = side * side,
  paths = new WeakMap();
const point = (i) => ({
  x: 2 * (i % side) - radius,
  z: 2 * Math.floor(i / side) - radius,
});
const at = (p) =>
  Math.round((p.z + radius) / 2) * side + Math.round((p.x + radius) / 2);
const canWalk = (a, b) =>
  trace(a, { x: b.x - a.x, z: b.z - a.z }, 1, 0.433, true) >= 1;
let grid;
function navigate(start, goal) {
  if (!grid) {
    grid = Array.from({ length: size }, (_, i) => {
      const p = point(i);
      if (Math.hypot(p.x, p.z) > 95) return [];
      return [-1, 1, side, -side]
        .map((k) => i + k)
        .filter((j) => canWalk(p, point(j)));
    });
  }
  const queue = new Int16Array(size),
    parent = new Int16Array(size).fill(-1);
  const base = at(start);
  let head = 0,
    tail = 0,
    best = -1,
    score = Infinity;
  for (const k of [
    0,
    1,
    -1,
    side,
    -side,
    side + 1,
    side - 1,
    -side + 1,
    -side - 1,
  ]) {
    const i = base + k;
    if (grid[i]?.length && canWalk(start, point(i))) {
      parent[i] = i;
      queue[tail++] = i;
    }
  }
  while (head < tail) {
    const i = queue[head++],
      p = point(i),
      d = (p.x - goal.x) ** 2 + (p.z - goal.z) ** 2;
    if (d < score) {
      score = d;
      best = i;
      if (d < 2) break;
    }
    for (const j of grid[i])
      if (parent[j] === -1) {
        parent[j] = i;
        queue[tail++] = j;
      }
  }
  if (best < 0) return goal;
  while (parent[best] !== best && !canWalk(start, point(best)))
    best = parent[best];
  return point(best);
}
export function waypoint(p, goal, t) {
  if (canWalk(p, goal)) return goal;
  let cache = paths.get(p);
  if (!cache || t >= cache.next) {
    cache = { next: t + 0.38, dest: navigate(p, goal) };
    paths.set(p, cache);
  }
  return cache.dest;
}
