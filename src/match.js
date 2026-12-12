import {
  move,
  ceiling,
  trace,
  clearLine,
  waypoint,
  radius,
  loot,
  spawns,
} from "./map.js";
import { firstPlayer, sight, direction, pitchLimit } from "./aim.js";
export const TAU = Math.PI * 2,
  distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
export const gear = [
  {
    name: "Egg Blaster",
    color: 0xffa020,
    delay: 0.19,
    power: 16,
    capacity: 16,
    speed: 58,
    spread: 0,
  },
  {
    name: "Pea Popper",
    color: 0x61dd49,
    delay: 0.092,
    power: 8,
    capacity: 32,
    speed: 49,
    spread: 0.052,
  },
  {
    name: "Corn Cannon",
    color: 0xfc5b94,
    delay: 0.77,
    power: 11,
    capacity: 5,
    speed: 37,
    spread: 0.105,
  },
];
export const names = ["Captain Rio", "Nova Pop", "Ace Dash", "Mochi"];
export function newRound(roster, fill) {
  const list = roster.map((p) => ({ ...p }));
  const bots = [
    "Egg Sheeran",
    "Cluck Norris",
    "Hen Solo",
    "Beakoncé",
    "Sir Pecks",
    "Darth Waddle",
    "Chick Jagger",
  ];
  while (fill && list.length < 8)
    list.push({
      id: "bot" + list.length,
      name: bots[list.length - 1],
      skin: list.length % 4,
      bot: true,
      phase: Math.random() * TAU,
    });
  const players = list.map((p, i) => ({
    ...p,
    ...spawns[[0, 4, 2, 6, 1, 5, 3, 7][i]],
    pitch: 0,
    zoom: false,
    hp: 100,
    kills: 0,
    shield: 0,
    gun: 0,
    ammo: gear.map((g) => g.capacity),
    reload: 0,
    cd: 0,
    y: 0,
    vy: 0,
    emote: 0,
    quack: 0,
    hit: 0,
    moving: false,
  }));
  const drops = loot.map((d) => ({ ...d, timer: 0 }));
  return {
    players,
    drops,
    t: -3,
    radius,
    shots: [],
    serial: 0,
    events: [],
    over: false,
  };
}
export function safeControls(v = {}) {
  const axis = (n) => (Number.isFinite(n) ? Math.max(-1, Math.min(1, n)) : 0);
  return {
    x: axis(v.x),
    z: axis(v.z),
    a: Number.isFinite(v.a) ? v.a % TAU : 0,
    pitch: pitchLimit(v.pitch),
    zoom: !!v.zoom,
    fire: !!v.fire,
    jump: !!v.jump,
    run: !!v.run,
    reload: !!v.reload,
    quack: !!v.quack,
    gun: [0, 1, 2].includes(v.gun) ? v.gun : 0,
  };
}
function botInput(s, p) {
  const t = s.t + p.phase;
  const enemy = s.players
    .filter((e) => e.hp && p !== e)
    .sort((a, b) => distance(a, p) - distance(b, p))[0];
  if (!enemy) return {};
  const d = distance(p, enemy),
    outside = Math.hypot(p.x, p.z) > s.radius - 3;
  const aim = Math.atan2(enemy.x - p.x, enemy.z - p.z);
  let a = aim + 0.15 * Math.sin(3 * t) + 0.13 * Math.cos(t * 1.5);
  const goal = outside ? { x: 0, z: 0 } : enemy;
  const dest = waypoint(p, goal, s.t);
  const walk = Math.atan2(dest.x - p.x, dest.z - p.z);
  const direct = dest === goal && !outside;
  const go = !direct || d > 13 ? 1 : d < 6 ? -0.5 : 0.12;
  const side = direct && d < 18 ? Math.sin(1.5 * t) * 0.8 : 0;
  const visible =
    d < 35 && clearLine({ ...p, y: p.y + 1.5 }, { ...enemy, y: enemy.y + 1.5 });
  return {
    x: Math.sin(walk) * go + Math.cos(walk) * side,
    z: Math.cos(walk) * go - Math.sin(walk) * side,
    a: visible ? a : walk,
    pitch: visible ? Math.atan2(enemy.y - p.y, d) : 0,
    fire: visible && s.t > 3 && Math.sin(2 * t) > 0.35,
    gun: p.skin % 3,
    jump: Math.sin(2 * t) > 0.99,
    quack: Math.cos(t * 0.5) > 0.998,
  };
}
function event(s, type, p, text = "") {
  s.events.push({ i: ++s.serial, type, x: p.x, y: p.y || 0, z: p.z, text });
  if (s.events.length > 10) s.events.shift();
}
function hurt(s, p, n, attacker) {
  const loss = attacker ? Math.min(p.shield, n) : 0;
  p.shield -= loss;
  p.hp = Math.max(0, p.hp - n + loss);
  p.hit = 0.16;
  event(s, "hit", p, String(Math.ceil(n)));
  if (!p.hp) {
    if (attacker) attacker.kills++;
    event(
      s,
      "poof",
      p,
      attacker
        ? attacker.name + " scrambled " + p.name
        : p.name + " got fried by the ring",
    );
  }
}
export function tick(s, commands, dt) {
  if (s.over) return;
  s.t += dt;
  if (s.t < 0) return;
  s.radius = Math.max(0, radius - Math.max(0, s.t - 18) * 0.86);
  for (const d of s.drops) d.timer = Math.max(0, d.timer - dt);
  for (const p of s.players) {
    if (!p.hp) continue;
    const c = p.bot ? botInput(s, p) : commands[p.id] || {};
    if (c.a != null) p.a = c.a;
    if (c.pitch != null) p.pitch = pitchLimit(c.pitch);
    p.zoom = !!c.zoom;
    const vx = c.x || 0,
      vz = c.z || 0,
      len = Math.hypot(vx, vz),
      step =
        (dt * (p.bot ? 5.6 : p.zoom ? 4.2 : c.run ? 11.4 : 7.4)) /
        Math.max(1, len);
    p.moving = len > 0.02;
    move(p, vx * step, vz * step);
    const dist = Math.hypot(p.x, p.z);
    if (dist > s.radius || !s.radius) {
      p.hp = Math.max(0, p.hp - dt * (s.radius ? 10 : 35));
      if (!p.hp) {
        event(s, "poof", p, p.name + " became popcorn");
        continue;
      }
    }
    for (const d of s.drops) {
      if (d.timer || distance(p, d) > 1.6) continue;
      if (d.kind === "heal" && p.hp < 100) p.hp = Math.min(100, p.hp + 40);
      else if (d.kind === "shield" && p.shield < 40) p.shield = 40;
      else continue;
      d.timer = 17;
      event(s, "pickup", p, d.kind === "heal" ? "Fresh HP!" : "Bubble shield!");
    }
    if (c.jump && !p.y) p.vy = 9;
    p.vy -= 23 * dt;
    p.y = Math.max(0, p.y + p.vy * dt);
    const max = ceiling(p);
    if (p.y >= max) {
      p.y = max;
      p.vy = Math.min(0, p.vy);
    }
    for (const k of ["cd", "hit", "quack", "emote"])
      p[k] = Math.max(0, p[k] - dt);
    if (c.quack && !p.quack) {
      p.quack = 3;
      p.emote = 1.6;
      event(s, "quack", p, "HONK!");
    }
    if (c.gun != null && c.gun !== p.gun) {
      p.gun = c.gun;
      p.reload = 0;
    }
    const g = gear[p.gun];
    if (p.reload > 0) {
      p.reload = Math.max(0, p.reload - dt);
      if (!p.reload) p.ammo[p.gun] = g.capacity;
    } else if (!p.ammo[p.gun] || (c.reload && p.ammo[p.gun] < g.capacity))
      p.reload = 1.25;
    else if (c.fire && !p.cd) {
      p.ammo[p.gun]--;
      p.cd = g.delay;
      event(s, "fire", p, String(p.gun));
      const spread = p.gun === 2 ? [-2, -1, 0, 1, 2] : [Math.random() * 2 - 1];
      const aim = p.bot
        ? { angle: p.a, elevation: p.pitch }
        : sight(p, s.players);
      for (const mult of spread) {
        const dir = direction(aim.angle + mult * g.spread, aim.elevation);
        s.shots.push({
          id: ++s.serial,
          owner: p.id,
          gun: p.gun,
          x: p.x,
          z: p.z,
          y: 1.48 + p.y,
          vx: dir.x * g.speed,
          vy: dir.y * g.speed,
          vz: dir.z * g.speed,
          ttl: p.gun === 2 ? 0.65 : 1.5,
        });
      }
    }
  }
  s.shots = s.shots.filter((b) => {
    b.ttl -= dt;
    if (b.ttl < 0) return false;
    const delta = { x: b.vx * dt, y: b.vy * dt, z: b.vz * dt };
    const wall = trace(b, delta, 1, 0.05);
    const { player: victim } = firstPlayer(b, delta, wall, s.players, b.owner);
    if (!victim) {
      b.x += delta.x;
      b.y += delta.y;
      b.z += delta.z;
      return wall === 1 && b.y > 0.04;
    }
    const owner = s.players.find((p) => p.id === b.owner);
    hurt(
      s,
      victim,
      Math.round(gear[b.gun].power * (owner.bot ? 0.64 : 1)),
      owner,
    );
    return false;
  });
  const alive = s.players.filter((p) => p.hp);
  if (alive.length <= 1) {
    s.over = true;
    s.winner = alive[0]?.name || "";
  }
}
