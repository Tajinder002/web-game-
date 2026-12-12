// Shared by the renderer and the host. Each wall section is also a solid.
export const radius = 80,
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
  houses.push(g);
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
  part(0, 0, 13, 11, 4.6, 0.38, "roof");
  const high = g.style === 1 || g.style === 4;
  if (high) {
    part(0, 0, 11.8, 9.8, 4.98, 3.1, "upper");
    part(0, 0, 12.65, 10.65, 8.08, 0.37, "roof");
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
export function move(p, dx, dz) {
  // Resolve each axis separately so an oblique approach slides along the wall.
  for (const axis of ["x", "z"]) {
    const delta = axis === "x" ? dx : dz;
    if (!delta) continue;
    p[axis] += delta;
    for (const b of colliders) {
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
  }
  const d = Math.hypot(p.x, p.z);
  if (d > radius - 0.25) {
    p.x *= (radius - 0.25) / d;
    p.z *= (radius - 0.25) / d;
  }
}
export function ceiling(p) {
  for (const g of houses) {
    const dx = Math.abs(p.x - g.x),
      dz = Math.abs(p.z - g.z);
    if (dx > g.w / 2 + 0.65 || dz > g.d / 2 + 0.65) continue;
    if ((g.turn ? dx : dz) < 0.45 && (g.turn ? dz : dx) > 4.2) return 0.82;
  }
  return 1.82;
}
// Ray vs. axis-aligned bounds. Passing a segment as dir and 1 as limit
// prevents fast projectiles from skipping through thin walls between ticks.
export function trace(o, dir, limit = 200, pad = 0, walking = false) {
  const ix = 1 / (dir.x || 1e-10),
    iy = 1 / (dir.y || 1e-10),
    iz = 1 / (dir.z || 1e-10);
  const endX = o.x + dir.x * limit,
    endZ = o.z + dir.z * limit;
  const x0 = Math.min(o.x, endX) - pad,
    x1 = Math.max(o.x, endX) + pad,
    z0 = Math.min(o.z, endZ) - pad,
    z1 = Math.max(o.z, endZ) + pad;
  for (const b of walking ? colliders : solids) {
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
const side = 81,
  size = side * side,
  paths = new WeakMap();
const point = (i) => ({
  x: 2 * (i % side) - 80,
  z: 2 * Math.floor(i / side) - 80,
});
const at = (p) =>
  Math.round((p.z + 80) / 2) * side + Math.round((p.x + 80) / 2);
const canWalk = (a, b) =>
  trace(a, { x: b.x - a.x, z: b.z - a.z }, 1, 0.433, true) >= 1;
let grid;
function navigate(start, goal) {
  if (!grid) {
    grid = Array.from({ length: size }, (_, i) => {
      const p = point(i);
      if (Math.hypot(p.x, p.z) > 79) return [];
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
