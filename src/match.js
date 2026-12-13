import {
  settings,
  initExtras,
  respawn,
  teamStart,
  flight,
  sameTeam,
  hurt,
  eliminate,
  movePlayer,
  worldStep,
  event,
  finishRound,
} from "./rules.js";
import {
  panels,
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
    speed: 232,
    range: 87,
    spread: 0,
  },
  {
    name: "Pea Popper",
    color: 0x61dd49,
    delay: 0.092,
    power: 8,
    capacity: 32,
    speed: 196,
    range: 73.5,
    spread: 0.052,
  },
  {
    name: "Corn Cannon",
    color: 0xfc5b94,
    delay: 0.77,
    power: 11,
    capacity: 5,
    speed: 148,
    range: 24.05,
    spread: 0.105,
  },
];
export const names = ["Captain Rio", "Nova Pop", "Ace Dash", "Mochi"];
export function newRound(roster, fill, options = {}) {
  const rules = settings(options);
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
  while (fill && list.length < rules.capacity)
    list.push({
      id: "bot" + list.length,
      name: bots[list.length - 1],
      skin: list.length % 4,
      bot: true,
      phase: Math.random() * TAU,
    });
  const side = rules.tdm && Math.random() < 0.5 ? -1 : 1;
  const players = list.map((p, i) => ({
    ...p,
    home: rules.tdm
      ? teamStart(i, side)
      : rules.teams
        ? {
            x: ((i >> 1) - (Math.ceil(list.length / 2) - 1) * 0.5) * 1.57,
            z: (i % 2 ? -1 : 1) * 48,
            a: i % 2 ? 0 : Math.PI,
          }
        : spawns[[0, 4, 2, 6, 1, 5, 3, 7][i]],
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
  const s = {
    rules,
    players,
    drops,
    t: -3,
    radius,
    shots: [],
    serial: 0,
    events: [],
    over: false,
  };
  initExtras(s);
  return s;
}
export function safeControls(v = {}) {
  const axis = (n) => (Number.isFinite(n) ? Math.max(-1, Math.min(1, n)) : 0);
  return {
    x: axis(v.x),
    z: axis(v.z),
    a: Number.isFinite(v.a) ? v.a % TAU : 0,
    pitch: pitchLimit(v.pitch),
    zoom: !!v.zoom,
    first: !!v.first,
    steer: axis(v.steer),
    throttle: axis(v.throttle),
    prone: !!v.prone,
    crouch: !!v.crouch,
    interact: !!v.interact,
    action: typeof v.action === "string" ? v.action.slice(0, 12) : "",
    seq: Number.isSafeInteger(v.seq) ? v.seq : 0,
    fire: !!v.fire,
    jump: !!v.jump,
    deploy: !!v.deploy,
    hop: Number.isSafeInteger(v.hop) && v.hop > 0 ? v.hop : 0,
    press: Number.isSafeInteger(v.press) && v.press > 0 ? v.press : 0,
    run: !!v.run,
    reload: !!v.reload,
    quack: !!v.quack,
    gun: [0, 1, 2].includes(v.gun) ? v.gun : 0,
  };
}
function botInput(s, p) {
  const t = s.t + p.phase;
  const enemy = s.players
    .filter((e) => e.hp && !e.down && p !== e && !sameTeam(p, e) && !e.air)
    .sort((a, b) => distance(a, p) - distance(b, p))[0];
  if (!enemy) return {};
  const d = distance(p, enemy),
    outside = Math.hypot(p.x, p.z) > s.radius - 3;
  const aim = Math.atan2(enemy.x - p.x, enemy.z - p.z);
  const error = [1.65, 1, 0.55][s.rules.difficulty];
  let a = aim + (0.15 * Math.sin(3 * t) + 0.13 * Math.cos(t * 1.5)) * error;
  const rescue = s.players.find(
    (q) => q.down && sameTeam(q, p) && distance(q, p) < 22,
  );
  const goal = outside ? { x: 0, z: 0 } : rescue || enemy;
  const dest = waypoint(p, goal, s.t);
  const walk = Math.atan2(dest.x - p.x, dest.z - p.z);
  const direct = dest === goal && !outside;
  const go =
    rescue && !outside ? 1 : !direct || d > 13 ? 1 : d < 6 ? -0.5 : 0.12;
  const side = direct && d < 18 ? Math.sin(1.5 * t) * 0.8 : 0;
  const visible =
    d < 35 && clearLine({ ...p, y: p.y + 1.5 }, { ...enemy, y: enemy.y + 1.5 });
  return {
    x: Math.sin(walk) * go + Math.cos(walk) * side,
    z: Math.cos(walk) * go - Math.sin(walk) * side,
    a: visible ? a : walk,
    pitch: visible ? Math.atan2(enemy.y - p.y, d) : 0,
    fire:
      visible &&
      s.t > 3 &&
      Math.sin(2 * t) > [0.55, 0.35, 0.12][s.rules.difficulty],
    gun: p.skin % 3,
    jump: Math.sin(2 * t) > 0.99,
    quack: Math.cos(t * 0.5) > 0.998,
  };
}
export function tick(s, commands, dt) {
  if (s.over) return;
  s.t += dt;
  worldStep(s, dt);
  if (s.t < 0) return;
  s.radius = s.rules.tdm
    ? radius
    : Math.max(0, radius - Math.max(0, s.t - 18) * (radius / 96) * 1.05);
  for (const d of s.drops) d.timer = Math.max(0, d.timer - dt);
  for (const p of s.players) {
    if (p.left) continue;
    if (!p.hp) {
      p.fallen = Math.max(0, p.fallen - dt);
      if (s.rules.tdm && (p.respawn -= dt) <= 0) {
        respawn(s, p);
        p.ammo = gear.map((g) => g.capacity);
      }
      continue;
    }
    const c = p.bot ? (p.air ? {} : botInput(s, p)) : commands[p.id] || {};
    if (c.frame) {
      // Acknowledge only inputs that were actually simulated.
      p.ack = p.commandFrame === c.frame ? p.ack + 1 : c.frame;
      p.commandFrame = c.frame;
    }
    stepPlayer(s, p, c, dt);
  }
  for (const p of s.players) {
    if (!p.help) p.revive = 0;
    p.help = false;
  }
  s.shots = s.shots.filter((b) => {
    // Trace the entire step including the last fraction before expiry.
    const travel = Math.min(dt, b.ttl);
    b.ttl -= travel;
    const delta = { x: b.vx * travel, y: b.vy * travel, z: b.vz * travel };
    const endX = b.x + delta.x,
      endZ = b.z + delta.z;
    const x0 = Math.min(b.x, endX) - 0.05,
      x1 = Math.max(b.x, endX) + 0.05;
    const z0 = Math.min(b.z, endZ) - 0.05,
      z1 = Math.max(b.z, endZ) + 0.05;
    let wall = trace(b, delta, 1, 0.05),
      index = -1;
    for (let i = 0; i < panels.length; i++) {
      const pane = panels[i];
      if (
        s.broken[i] ||
        pane.left > x1 ||
        pane.right < x0 ||
        pane.back > z1 ||
        pane.front < z0
      )
        continue;
      const d = trace(b, delta, wall, 0.05, false, [pane]);
      if (d < wall) {
        wall = d;
        index = i;
      }
    }
    const { player: victim } = firstPlayer(b, delta, wall, s.players, b.owner);
    if (!victim && index >= 0) {
      s.broken[index] = true;
      event(
        s,
        "break",
        {
          x: b.x + delta.x * wall,
          y: b.y + delta.y * wall,
          z: b.z + delta.z * wall,
        },
        panels[index].door ? "CRACK!" : "TINK!",
      );
      return false;
    }
    if (!victim) {
      b.x += delta.x;
      b.y += delta.y;
      b.z += delta.z;
      return b.ttl > 0 && wall === 1 && b.y > 0.04;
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
  finishRound(s);
}

// Guests use the same collision, flight, driving and animation rules immediately.
// Only the match simulation advances projectiles, damage, eliminations and scores.
export function stepPlayer(s, p, c, dt, predict = false) {
  if (c.a != null) p.a = c.a;
  if (c.pitch != null) p.pitch = pitchLimit(c.pitch);
  p.zoom = !!c.zoom;
  p.first = !!c.first;
  // A brief click may begin and end between simulation ticks.
  const tapped = c.press && c.press !== p.press;
  if (tapped) p.press = c.press;
  if (p.air) {
    flight(s, p, c, dt);
    return;
  }
  if (p.down && !predict) {
    p.down -= dt;
    if (p.down <= 0) {
      eliminate(
        s,
        p,
        s.players.find((q) => q.id === p.by),
      );
      return;
    }
  }
  if (c.hop && p.hop !== c.hop) {
    p.hop = c.hop;
    c = { ...c, jump: true };
  }
  const tapAction = c.seq && c.seq !== p.seq ? c.action : "";
  const blocked = movePlayer(s, p, c, dt);
  if (!predict && (Math.hypot(p.x, p.z) > s.radius || !s.radius)) {
    p.hp = Math.max(0, p.hp - dt * (s.radius ? 10 : 35));
    if (!p.hp) {
      p.hp = 1;
      eliminate(s, p);
      return;
    }
  }
  if (p.down || blocked) return;
  if ((c.quack || tapAction === "quack") && !p.quack) {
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
  } else if (
    !p.ammo[p.gun] ||
    ((c.reload || tapAction === "reload") && p.ammo[p.gun] < g.capacity)
  )
    p.reload = 1.25;
  else if ((c.fire || tapped) && !p.cd) {
    p.ammo[p.gun]--;
    p.cd = g.delay;
    event(s, "fire", p, String(p.gun));
    if (predict) return;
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
        y: (p.first ? 1.88 : 1.48) * p.scale + p.y,
        vx: dir.x * g.speed,
        vy: dir.y * g.speed,
        vz: dir.z * g.speed,
        ttl: g.range / g.speed,
      });
    }
  }
}
