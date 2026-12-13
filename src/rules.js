import {
  place,
  atHouse,
  houses,
  clearGround,
  landingSite,
  clearLine,
  resetPath,
  ladder,
  floorAt,
  ceiling,
  clamp,
  panels,
  move,
  water,
  trace,
  radius,
} from "./map.js";
export const modes = {
  royale: ["Battle Royale", 8],
  duel: ["1v1", 2],
  pairs: ["2v2", 4],
  squads: ["4v4", 8],
  tdm: ["Team Deathmatch", 8],
};
export const teams = ["Sun", "Wave"];
export const items = {
  kit: "Medkit",
  armor: "Armor",
  peel: "Banana",
  chick: "Chicken",
};
const distance = (p, o) => Math.hypot(p.x - o.x, p.z - o.z);
export function settings(o = {}) {
  const mode = Object.hasOwn(modes, o.mode) ? o.mode : "royale";
  return {
    mode,
    capacity: modes[mode][1],
    teams: mode !== "royale",
    tdm: mode === "tdm",
    target: [5, 10, 15].includes(o.target) ? o.target : 10,
    difficulty: [0, 1, 2].includes(o.difficulty) ? o.difficulty : 1,
    weather: ["cycle", "rain", "sun", "night"].includes(o.weather)
      ? o.weather
      : "cycle",
    plane: !!o.plane && mode !== "tdm",
    giant: !!o.giant,
  };
}
export const sameTeam = (a, b) => a.team != null && a.team === b.team;
export function event(s, type, p, text = "") {
  if (s.preview) {
    if (type === "fire" || type === "quack") s.preview(type, text);
    return;
  }
  s.events.push({
    i: ++s.serial,
    type,
    source: p.id || "",
    x: p.x,
    y: p.y || 0,
    z: p.z,
    text,
  });
  if (s.events.length > 16) s.events.shift();
}
export function reset(p, spawn) {
  Object.assign(p, spawn, {
    hp: 100,
    shield: 0,
    down: 0,
    revive: 0,
    respawn: 0,
    ride: -1,
    climb: -1,
    ground: 0,
    y: 0,
    vy: 0,
    slide: 0,
    scale: 1,
    slip: 0,
    chick: 0,
    stance: "stand",
    air: 0,
    guard: 2,
    bag: { kit: 1, armor: 1, peel: 2, chick: 1 },
    bagSize: 6,
    reload: 0,
    emote: 0,
    hit: 0,
    fallen: 0,
    jumpLock: false,
    slideWait: 0,
    moving: false,
    zoom: false,
    quack: 0,
    help: false,
    cd: 0,
  });
}
export function flight(s, p, c, dt) {
  if (p.air === 2) {
    p.x = s.plane.x;
    p.z = s.plane.z;
    p.y = 33;
    if (s.t >= 0 && (c.deploy || c.jump || s.t >= p.dropTime)) {
      p.air = 1;
      event(s, "jump", p, "Wheee!");
    }
    return;
  }
  const side = p.slot % 2 ? 1 : -1;
  const vx = p.bot ? side * Math.sin(p.slot + 1) * 0.75 : c.x || 0,
    vz = p.bot ? -Math.cos(p.slot + 1) * 0.8 : c.z || 0;
  const rate = (dt * 11) / Math.max(1, Math.hypot(vx, vz));
  // Test walls at foot height, never against the ground far below us.
  // Resolve both axes separately to preserve steering along an edge.
  for (const [axis, d] of [
    ["x", vx],
    ["z", vz],
  ]) {
    const pos = { x: p.x, z: p.z };
    pos[axis] += d * rate;
    const roof = atHouse(pos);
    if (!roof || p.y >= roof.height) p[axis] = pos[axis];
  }
  const dist = Math.hypot(p.x, p.z);
  if (dist >= radius - 1.2) {
    p.x *= (radius - 1.2) / dist;
    p.z *= (radius - 1.2) / dist;
  }
  p.moving = !!(vx || vz);
  p.y -= dt * (c.run ? 11 : 6.4);
  if (p.y <= (atHouse(p)?.height || 0)) {
    Object.assign(p, landingSite(p));
    p.air = 0;
    p.ground = p.y;
    p.guard = 1.4;
    p.vy = 0;
    p.jumpLock = !!c.jump;
  }
}

// Start behind different city blocks instead of facing down the same street.
export function teamStart(slot, side) {
  const sign = slot % 2 ? -1 : 1;
  const x = sign * side * (30 + 3 * ((slot >> 1) % 2)),
    z = sign * (44 + 3 * (slot >> 2));
  return { x, z, a: Math.atan2(-x, -z) };
}

function spawnSpot(s, p) {
  const others = s.players.filter((q) => q !== p && q.hp && !q.left);
  const enemies = others.filter((q) => !sameTeam(p, q));
  let best,
    score = -Infinity;
  // Sample across the island, then try sheltered corners near each building.
  // Score only open, dry ground. Prefer cover from every living opponent.
  function consider(spot) {
    if (
      distance(spot, p) < 25 ||
      distance(spot, p.home) < 16 ||
      (p.lastSpawn && distance(spot, p.lastSpawn) < 16) ||
      water(spot) ||
      (Math.abs(spot.x + 76) < 7 && Math.abs(spot.z + 13) < 5) ||
      !clearGround(spot, 1.3) ||
      s.vehicles.some((v) => distance(spot, v) < 4) ||
      s.traps.some((t) => distance(spot, t) < 4) ||
      others.some((q) => distance(spot, q) < 6)
    )
      return;
    const nearest = Math.min(...enemies.map((q) => distance(q, spot)));
    if (nearest < 32) return;
    const visible = enemies.filter((q) =>
      clearLine({ x: q.x, y: q.y + 1.9, z: q.z }, { ...spot, y: 1.9 }),
    ).length;
    const value = -visible * 100 + (nearest <= 100 ? 1 : 0) + Math.random();
    if (value > score) {
      best = spot;
      score = value;
    }
  }
  for (let i = 0; i < 90; i++) {
    const angle = Math.random() * Math.PI * 2,
      r = Math.sqrt(Math.random()) * (radius - 7);
    consider({ x: r * Math.sin(angle), z: r * Math.cos(angle) });
  }
  for (const g of houses) {
    for (const side of [-1, 1]) {
      consider(place(g, side * 8.5, 3.1));
      consider(place(g, 3.5, side * 8.3));
    }
  }
  // A map-wide fallback for a crowded corner or an unlucky random sample.
  if (!best)
    for (let x = -120; x <= 120; x += 12)
      for (let z = -120; z <= 120; z += 12) consider({ x, z });
  return { ...best, a: Math.atan2(-best.x, -best.z) };
}
export function respawn(s, p) {
  const spot = spawnSpot(s, p);
  resetPath(p);
  reset(p, spot);
  p.lastSpawn = spot;
}

export function initExtras(s) {
  s.score = [0, 0];
  s.broken = panels.map(() => false);
  s.traps = [];
  s.crates = [];
  s.plane = { x: 0, z: 72 };
  s.vehicles = Array.from({ length: 20 }, (_, i) => {
    const pos = [
      [-2, 52],
      [2, -52],
      [52, 2],
      [-52, -2],
      [3, 26],
      [-3, -26],
      [25, -2],
      [-25, 2],
      [13, 3],
      [-13, -3],
      [2, -12],
      [-2, 12],
      [-2, 103],
      [2, -103],
      [103, 2],
      [-103, -2],
      [66, 67],
      [-66, 67],
      [-66, -67],
      [66, -67],
    ][i];
    return {
      x: pos[0],
      z: pos[1],
      a: Math.atan2(-pos[0], -pos[1]),
      type: ["Buggy", "Bike", "Car"][i % 3],
      driver: null,
      speed: 0,
    };
  });
  s.nextDrop = 11;
  s.players.forEach((p, i) => {
    p.slot = i;
    p.team = s.rules.teams ? i % 2 : null;
    p.deaths = 0;
    p.giant = s.rules.giant;
    reset(p, p.home);
    p.guard = 0;
    p.dropTime = p.bot ? 1.1 + i * 0.65 : 4.7;
    if (s.rules.plane) {
      p.air = 2;
      p.y = 33;
      p.x = 0;
      p.z = 72;
    }
  });
}
export function worldStep(s, dt) {
  s.plane.z = 72 - 18 * Math.max(0, s.t);
  if (s.t >= s.nextDrop) {
    const a = s.nextDrop * 1.7,
      r = Math.min(s.radius * 0.56, 31);
    const x = s.crates.length % 2 ? Math.sign(Math.cos(a)) * r : 0,
      z = x ? 0 : Math.sign(Math.sin(a)) * r;
    s.crates.push({ x, z, y: 31, looted: false });
    s.nextDrop += 24;
    event(s, "drop", { x, z }, "Supply drop!");
  }
  for (const d of s.crates) d.y = Math.max(0, d.y - 6 * dt);
  s.traps = s.traps.filter((t) => (t.life -= dt) > 0);
}
export function exit(s, p) {
  if (p.ride >= 0) {
    const v = s.vehicles[p.ride];
    v.driver = null;
    v.speed = 0;
    p.ride = -1;
  }
}
export function eliminate(s, p, attacker) {
  if (!p.hp) return;
  exit(s, p);
  p.hp = 0;
  p.deaths++;
  p.down = 0;
  p.revive = 0;
  p.fallen = 1.7;
  if (attacker) {
    attacker.kills++;
    if (s.rules.teams) s.score[attacker.team]++;
  }
  if (s.rules.tdm) p.respawn = 4;
  event(
    s,
    "poof",
    p,
    attacker
      ? attacker.name + " scrambled " + p.name
      : p.name + " became popcorn",
  );
}
export function hurt(s, p, n, attacker) {
  if (!p.hp || p.down || p.guard > 0 || sameTeam(p, attacker)) return;
  const loss = Math.min(p.shield, n);
  p.shield -= loss;
  p.hit = 0.16;
  event(s, "hit", p, String(Math.ceil(n)));
  if (p.hp > n - loss) {
    p.hp -= n - loss;
    return;
  }
  if (s.players.some((q) => q !== p && sameTeam(q, p) && q.hp && !q.down)) {
    exit(s, p);
    p.down = s.rules.tdm ? 6 : 12;
    p.hp = 1;
    p.by = attacker.id;
    event(s, "down", p, p.name + " needs help");
    return;
  }
  eliminate(s, p, attacker);
}
export function closeMate(s, p) {
  return s.players.find(
    (q) =>
      q !== p &&
      sameTeam(q, p) &&
      q.down > 0 &&
      distance(q, p) < 3 &&
      Math.abs(q.y - p.y) < 2,
  );
}
export function nearestVehicle(s, p) {
  return s.vehicles.findIndex(
    (v) => v.driver === null && distance(v, p) < 3.4 && p.y < 1,
  );
}
function nearbyDoor(s, p) {
  return panels.findIndex(
    (b, i) => b.door && !s.broken[i] && distance(p, b) < 2.65 && p.y < 2,
  );
}
export function hint(s, p) {
  if (p.air === 2) return "Jump to deploy parachute";
  if (p.air === 1) return "Steer to land";
  if (p.down) return "Waiting for revive · " + Math.ceil(p.down);
  if (p.ride >= 0) return "Exit " + s.vehicles[p.ride].type;
  if (closeMate(s, p)) return "Hold to revive";
  if (nearbyDoor(s, p) >= 0) return "Open door";
  if (ladder(p)) return "Climb ladder";
  const i = nearestVehicle(s, p);
  return i < 0 ? "" : "Drive " + s.vehicles[i].type;
}
function drive(s, p, c, dt) {
  const v = s.vehicles[p.ride],
    max = { Bike: 27, Buggy: 23, Car: 21 }[v.type];
  const throttle = c.throttle || 0;
  v.speed +=
    ((throttle > 0 ? max : max * 0.52) * throttle - v.speed) *
    Math.min(1, dt * 4);
  v.a -= (c.steer || 0) * dt * 2.25;
  const dx = Math.sin(v.a) * v.speed * dt,
    dz = Math.cos(v.a) * v.speed * dt;
  const next = { x: v.x + dx, z: v.z + dz };
  if (
    Math.hypot(next.x, next.z) < radius - 2 &&
    !atHouse(next) &&
    !water(next) &&
    trace(
      { x: next.x, z: next.z, y: 1.32 },
      { x: 0, y: 0.1, z: 0 },
      1,
      v.type === "Bike" ? 0.58 : 1.04,
    ) === 1 &&
    !s.vehicles.some((other) => other !== v && distance(next, other) < 2.35)
  ) {
    v.x = next.x;
    v.z = next.z;
  } else v.speed = 0;
  p.a = v.a;
  p.x = v.x;
  p.z = v.z;
}
export function use(s, p, which) {
  const bag = p.bag;
  if (!bag[which] || p.down || p.air || !p.hp) return;
  if (which === "kit" && p.hp < 100) p.hp = Math.min(100, p.hp + 55);
  else if (which === "armor" && p.shield < 65) p.shield = 65;
  else if (which === "peel")
    s.traps.push({ x: p.x, z: p.z, y: p.y, owner: p.id, life: 25 });
  else if (which === "chick" && !p.chick) p.chick = 9;
  else return;
  bag[which]--;
  event(s, "pickup", p, items[which] + "!");
}
export function collect(s, p) {
  for (const d of s.crates)
    if (!d.looted && !d.y && p.y < 2 && distance(d, p) < 2.4) {
      d.looted = true;
      p.bagSize = 12;
      p.shield = 65;
      for (const item in p.bag) if (count(p) < p.bagSize) p.bag[item]++;
      event(s, "pickup", p, "Big backpack!");
    }
  for (const d of s.drops) {
    if (d.timer || distance(p, d) > 1.6 || p.y > 2) continue;
    const k =
      d.kind === "heal" ? "kit" : d.kind === "shield" ? "armor" : d.kind;
    if (k === "kit" && p.hp < 100) p.hp = Math.min(100, p.hp + 40);
    else if (k === "armor" && p.shield < 40) p.shield = 40;
    else if (count(p) < p.bagSize) p.bag[k]++;
    else continue;
    d.timer = 17;
    event(s, "pickup", p, items[k] + "!");
  }
  for (const t of s.traps)
    if (
      t.life > 0 &&
      distance(t, p) < 1.1 &&
      Math.abs(t.y - p.y) < 1.8 &&
      p.id !== t.owner
    ) {
      t.life = 0;
      p.slip = 1.22;
      event(s, "slip", p, "SPLAT!");
    }
}
export const count = (p) => Object.values(p.bag).reduce((a, b) => a + b, 0);
export function movePlayer(s, p, c, dt) {
  for (const key of [
    "slide",
    "slip",
    "chick",
    "guard",
    "cd",
    "hit",
    "quack",
    "emote",
    "slideWait",
  ])
    p[key] = Math.max(0, (p[key] || 0) - dt);
  const fresh = c.seq && c.seq !== p.seq;
  if (fresh) p.seq = c.seq;
  const mate = closeMate(s, p);
  if (mate && (c.interact || p.bot)) {
    mate.help = true;
    mate.revive += dt;
    if (mate.revive >= 1.65) {
      mate.hp = 55;
      mate.down = 0;
      mate.guard = 2;
      mate.revive = 0;
      event(s, "pickup", mate, "Revived!");
    }
    return true;
  }
  const door = nearbyDoor(s, p);
  if (door >= 0 && (p.bot || c.interact)) s.broken[door] = true;
  if (fresh && !p.down) {
    if (c.action === "interact") {
      if (p.ride >= 0) exit(s, p);
      else if (door >= 0) s.broken[door] = true;
      else if (ladder(p)) p.climb = 1;
      else {
        p.ride = nearestVehicle(s, p);
        if (p.ride >= 0) s.vehicles[p.ride].driver = p.id;
      }
    } else if (Object.hasOwn(items, c.action)) use(s, p, c.action);
  }
  if (p.ride >= 0) {
    drive(s, p, c, dt);
    return true;
  }
  const climb = ladder(p);
  if (climb && (c.jump || p.climb > 0)) {
    p.climb = 1;
    p.y = Math.min(climb.height, p.y + 5.7 * dt);
    p.vy = 0;
    Object.assign(p, place(climb, -6.57, -3.62));
    if (p.y >= climb.height - 0.1) {
      p.y = p.ground = climb.height;
      Object.assign(p, place(climb, -5.34, -3.62));
      p.climb = -1;
    }
    return true;
  }
  p.climb = -1;
  if (c.crouch && c.run && !p.slideWait && p.moving) {
    p.slide = 0.69;
    p.slideWait = 1.9;
  }
  p.stance =
    p.slide || p.slip || c.prone || p.down
      ? "prone"
      : c.crouch
        ? "duck"
        : "stand";
  p.scale = p.chick
    ? 0.59
    : p.stance === "prone"
      ? 0.37
      : p.stance === "duck"
        ? 0.68
        : 1;
  const vx = c.x || 0,
    vz = c.z || 0,
    len = Math.hypot(vx, vz);
  let speed = p.slip
    ? 0
    : p.slide
      ? 14
      : p.stance === "prone"
        ? 2.7
        : p.stance === "duck"
          ? 4.3
          : p.chick
            ? 15
            : p.bot
              ? 5.6
              : p.zoom
                ? 4.2
                : c.run
                  ? 11.4
                  : 7.4;
  if (water(p)) speed *= 0.54;
  p.moving = len > 0.02;
  const step = (dt * speed) / Math.max(1, len);
  move(p, vx * step, vz * step, s.broken);
  const floor = floorAt(p),
    grounded = p.y <= p.ground + 0.06;
  if (grounded && Math.abs(p.y - floor) < 0.58) p.y = floor;
  p.ground = floor;
  if (c.jump && grounded && p.stance === "stand" && !p.jumpLock) p.vy = 9;
  p.jumpLock = !!c.jump;
  p.vy -= 23 * dt;
  p.y = clamp(p.y + p.vy * dt, floor, Math.max(floor, ceiling(p)));
  if (p.y === floor || p.y >= ceiling(p)) p.vy = 0;
  collect(s, p);
  return p.slip > 0;
}
export function finishRound(s) {
  for (const p of s.players) {
    if (
      p.down &&
      !s.players.some((q) => q !== p && sameTeam(p, q) && q.hp && !q.down)
    )
      eliminate(
        s,
        p,
        s.players.find((q) => q.id === p.by),
      );
  }
  const active = s.players.filter((p) => !p.left);
  const alive = active.filter((p) => p.hp);
  if (s.rules.tdm) {
    const lastTeam = new Set(active.map((p) => p.team)).size < 2;
    if (!lastTeam && s.t < 180 && Math.max(...s.score) < s.rules.target) return;
    s.winningTeam = lastTeam
      ? active[0]?.team
      : s.score[0] === s.score[1]
        ? null
        : s.score[0] > s.score[1]
          ? 0
          : 1;
  } else {
    if (
      (s.rules.teams ? new Set(alive.map((p) => p.team)).size : alive.length) >
      1
    )
      return;
    s.winningTeam = alive[0]?.team;
  }
  s.over = true;
  s.winner = s.rules.teams
    ? s.winningTeam == null
      ? ""
      : "Team " + teams[s.winningTeam]
    : alive[0]?.name || "";
}
