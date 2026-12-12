import { clamp, trace } from "./map.js";
export const pitchLimit = (p) => clamp(Number.isFinite(p) ? p : 0, -1.28, 1.2);
export function direction(a, pitch = 0) {
  const k = Math.cos(pitch);
  return { x: k * Math.sin(a), y: Math.sin(pitch), z: k * Math.cos(a) };
}
export function view(p, a, pitch, zoom) {
  const dir = direction(a, pitch),
    back = zoom ? 2.8 : 4.45,
    side = zoom ? 0.82 : 1.04;
  const eye = { x: p.x, y: p.y + 1.88 * (p.scale || 1), z: p.z };
  if (p.first && !p.air && !(p.ride >= 0))
    return { origin: eye, dir, hide: true };
  const offset = {
    x: -dir.x * back - Math.cos(a) * side,
    y: clamp(
      -dir.y * back + (zoom ? 0.12 : 0.44),
      (p.ground || 0) + 0.28 - eye.y,
      3.4,
    ),
    z: -dir.z * back + Math.sin(a) * side,
  };
  const fraction = trace(eye, offset, 1, 0.19);
  const origin = {
    x: eye.x + offset.x * fraction,
    y: eye.y + offset.y * fraction,
    z: eye.z + offset.z * fraction,
  };
  return { origin, dir, hide: fraction * back < 1.52 };
}
export function firstPlayer(o, dir, limit, players, ignore) {
  let player = null;
  for (const p of players) {
    if (!p.hp || p.air || p.id === ignore) continue;
    const x = p.x - o.x,
      z = p.z - o.z,
      k = dir.x * dir.x + dir.z * dir.z || 1e-12;
    const d = x * dir.x + z * dir.z,
      disc = d * d - k * (x * x + z * z - (p.giant ? 0.72 : 0.53) ** 2);
    if (disc < 0) continue;
    const root = Math.sqrt(disc),
      lo = (p.y - o.y) / (dir.y || 1e-10),
      hi =
        (p.y + (p.giant ? 2.85 : 2.42) * (p.scale || 1) - o.y) /
        (dir.y || 1e-10);
    const start = Math.max(0, (d - root) / k, Math.min(lo, hi));
    if (start < limit && start <= Math.min((d + root) / k, Math.max(lo, hi))) {
      limit = start;
      player = p;
    }
  }
  return { player, limit };
}
// The center of the screen selects a world point. The host traces the shot
// from the avatar so peeking the camera around a corner never bypasses cover.
export function sight(p, players, a = p.a, pitch = p.pitch, zoom = p.zoom) {
  const cam = view(p, a, pitch, zoom);
  const { origin: o, dir: v } = cam;
  const far = trace(o, v, v.y < 0 ? Math.min(160, -o.y / v.y) : 160);
  const { player, limit } = firstPlayer(o, v, far, players, p.id);
  const dx = o.x + limit * v.x - p.x,
    dy = o.y + limit * v.y - p.y - (p.first ? 1.88 : 1.48) * (p.scale || 1),
    dz = o.z + limit * v.z - p.z;
  const front = dx * v.x + dy * v.y + dz * v.z;
  const clear =
    player &&
    trace(
      { x: p.x, y: p.y + (p.first ? 1.88 : 1.48) * (p.scale || 1), z: p.z },
      { x: dx, y: dy, z: dz },
      1,
      0.05,
    ) >= 1;
  return {
    ...cam,
    aimed: !!clear,
    angle: front > 0.1 ? Math.atan2(dx, dz) : a,
    elevation: front > 0.1 ? Math.atan2(dy, Math.hypot(dx, dz)) : pitch,
  };
}
