import test from "node:test";
import assert from "node:assert/strict";
import { gear, tick, newRound, safeControls } from "../src/match.js";
import {
  props,
  houses,
  spawns,
  loot,
  radius,
  move,
  clearLine,
  waypoint,
} from "../src/map.js";
import { view, sight } from "../src/aim.js";
const players = [
  { name: "Pip", id: "0", skin: 0 },
  { name: "Pea", id: "1", skin: 1 },
];
const run = (s, seconds, commands = {}) => {
  for (let i = 0; i < seconds * 60; i++) tick(s, commands, 1 / 60);
};
test("countdown and opposite spawns", () => {
  const s = newRound(players, false);
  run(s, 2, { 0: { x: 1, fire: true } });
  assert.equal(s.shots.length, 0);
  assert.equal(s.players[0].x, 0);
  assert.equal(s.players[0].z, -s.players[1].z);
});
test("duel, reload and winning player", () => {
  const s = newRound(players, false);
  run(s, 5, { 0: { fire: true, a: Math.PI } });
  assert(s.players[0].ammo[0] < gear[0].capacity);
  run(s, 1.5, { 0: { reload: true } });
  assert.equal(s.players[0].ammo[0], gear[0].capacity);
  // Move into range and line up the right shoulder view.
  s.players[1].z = 31;
  run(s, 6, {
    0: { a: Math.PI + 0.027, pitch: -0.03, zoom: true, fire: true },
  });
  assert.equal(s.winner, "Pip");
  assert.equal(s.players[0].kills, 1);
});
test("cover blocks eggs", () => {
  const s = newRound(players, false),
    cover = props.find((p) => p.type === "box");
  s.t = 1;
  Object.assign(s.players[0], { x: cover.x, z: cover.z - 3, a: 0 });
  Object.assign(s.players[1], { x: cover.x - 0.82, z: cover.z + 3 });
  run(s, 1, { 0: { fire: true, a: 0, zoom: true, pitch: -0.085 } });
  assert.equal(s.players[1].hp, 100);
});
test("pickups, switching, jumping and honking", () => {
  const s = newRound(players, false);
  s.t = 1;
  const p = s.players[0],
    d = s.drops[0];
  p.x = d.x;
  p.z = d.z;
  run(s, 0.2, { 0: { jump: true, gun: 2, fire: true, quack: true } });
  assert(p.y > 0);
  assert.equal(p.shield, 40);
  assert(p.emote > 0);
  assert.equal(p.ammo[2], 4);
  run(s, 1);
  assert.equal(p.y, 0);
});
test("bot rounds have eight players and end after the ring closes", () => {
  const s = newRound([players[0]], true);
  assert.equal(s.players.length, 8);
  run(s, 120);
  assert(s.over);
  assert(s.players.every((p) => Number.isFinite(p.x) && Number.isFinite(p.hp)));
});
test("remote controls only accept known actions, axes and gear", () => {
  const input = safeControls({ a: NaN, x: 10, z: Infinity, gun: 9, hp: 300 });
  assert.equal(input.x, 1);
  assert.equal(input.z, 0);
  assert.equal(input.gun, 0);
  assert.equal(input.a, 0);
  assert(!("hp" in input));
});
test("all thirty-six buildings have two accessible doors and a reachable pickup", () => {
  assert.equal(houses.length, 36);
  assert.equal(radius, 144);
  for (const g of houses) {
    const axis = g.turn ? "x" : "z",
      start = { x: g.x, z: g.z };
    start[axis] -= 7;
    let picked = false;
    for (let i = 0; i < 140; i++) {
      move(start, g.turn ? 0.1 : 0, g.turn ? 0 : 0.1);
      if (loot.some((d) => Math.hypot(start.x - d.x, start.z - d.z) < 0.5))
        picked = true;
    }
    assert(Math.abs(start[axis] - g[axis] - 7) < 0.01);
    assert(picked);
  }
  for (const point of [...loot, ...spawns]) {
    const p = { ...point };
    move(p, 0.01, 0.01);
    assert(Math.hypot(p.x - point.x, p.z - point.z) < 0.02);
  }
});
test("solid walls stop movement, while open windows allow a clear sight line", () => {
  const g = houses.find((g) => !g.turn);
  const p = { x: g.x + 3.8, z: g.z + 7 };
  for (let i = 0; i < 35; i++) move(p, 0, -0.1);
  assert(p.z > g.z + 5);
  const clear = (x, y) =>
    clearLine({ x: g.x + x, z: g.z + 7, y }, { x: g.x + x, z: g.z + 3, y });
  assert(clear(3.8, 1.6));
  assert(!clear(3.8, 0.7));
  assert(!clear(2, 1.6));
  assert(clear(0, 1.6));
});
test("pitch controls the vertical path, and the reticle follows a jumping target", () => {
  const s = newRound(players, false);
  s.t = 1;
  Object.assign(s.players[0], { x: 0, z: 0, a: 0, pitch: 0.11, zoom: true });
  Object.assign(s.players[1], { x: -0.82, z: 9, y: 1.7, vy: 0 });
  assert(sight(s.players[0], s.players).aimed);
  assert(!sight(s.players[0], s.players, 0, -0.2, true).aimed);
  tick(s, { 0: { fire: true, zoom: true, pitch: 0.11 } }, 1 / 60);
  assert(s.shots[0].vy > 0);
  run(s, 0.21);
  assert(s.players[1].hp < 100);
  const down = newRound(players, false);
  down.t = 1;
  tick(down, { 0: { fire: true, pitch: -0.45 } }, 1 / 60);
  assert(down.shots[0].vy < 0);
  run(down, 0.3);
  assert(!down.shots.length);
});
test("aim input is bounded and the camera shortens against the inside wall", () => {
  assert.equal(safeControls({ pitch: Infinity }).pitch, 0);
  assert.equal(safeControls({ pitch: -6 }).pitch, -1.28);
  assert(safeControls({ zoom: true }).zoom);
  const g = houses.find((g) => !g.turn);
  const cam = view({ x: g.x + 2, z: g.z - 4, y: 0 }, 0, 0, false);
  assert(cam.hide);
  assert(cam.origin.z > g.z - 5);
});
test("bots navigate around buildings instead of walking into the wall", () => {
  const g = houses.find((g) => !g.turn);
  const p = { x: g.x - 8, z: g.z },
    goal = { x: g.x + 8, z: g.z };
  for (
    let i = 0;
    i < 500 && Math.hypot(p.x - goal.x, p.z - goal.z) > 0.4;
    i++
  ) {
    const next = waypoint(p, goal, i / 60),
      a = Math.atan2(next.x - p.x, next.z - p.z);
    move(p, 0.09 * Math.sin(a), 0.09 * Math.cos(a));
  }
  assert(Math.hypot(p.x - goal.x, p.z - goal.z) < 0.5);
});

test("all three cartoon projectiles travel four times faster at their original range", () => {
  for (const [gun, oldSpeed] of [58, 49, 37].entries()) {
    const s = newRound(players, false);
    s.t = 1;
    Object.assign(s.players[0], { x: 0, z: 0, a: 0 });
    tick(s, { 0: { first: true, a: 0, pitch: 0, fire: true, gun } }, 1 / 60);
    const b = s.shots[0];
    const speed = Math.hypot(b.vx, b.vy, b.vz);
    assert(Math.abs(speed - 4 * oldSpeed) < 1e-6);
    assert(
      Math.abs(speed * (b.ttl + 1 / 60) - oldSpeed * (gun === 2 ? 0.65 : 1.5)) <
        1e-6,
    );
    assert.equal(s.players[0].cd, gear[gun].delay);
  }
});
test("a fast egg crosses a player between frames and registers exactly once", () => {
  const s = newRound(players, false);
  s.t = 1;
  Object.assign(s.players[0], { x: 0, z: 0, a: 0 });
  Object.assign(s.players[1], { x: 0, z: 2 });
  tick(s, { 0: { first: true, a: 0, fire: true } }, 1 / 60);
  assert.equal(s.players[1].hp, 84);
  assert.equal(s.shots.length, 0);
  run(s, 0.1);
  assert.equal(s.players[1].hp, 84);
});
