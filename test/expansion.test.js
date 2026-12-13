import test from "node:test";
import assert from "node:assert/strict";
import { newRound, tick, safeControls } from "../src/match.js";
import { panels, houses, place, local, radius, water } from "../src/map.js";
import {
  hurt,
  movePlayer,
  finishRound,
  collect,
  worldStep,
  settings,
} from "../src/rules.js";
import { view } from "../src/aim.js";
const roster = Array.from({ length: 8 }, (_, i) => ({
  id: String(i),
  skin: i % 4,
  name: "Guest " + i,
}));
function round(n = 2, options = {}) {
  const s = newRound(roster.slice(0, n), false, options);
  s.t = 1;
  return s;
}
function play(s, n, input = {}) {
  for (let i = 0; i < n; i++) tick(s, input, 1 / 60);
}
test("all team modes fill to capacity and prevent friendly damage", () => {
  for (const [mode, n] of Object.entries({
    duel: 2,
    pairs: 4,
    squads: 8,
    tdm: 8,
  })) {
    const s = newRound(roster.slice(0, 1), true, { mode });
    assert.equal(s.players.length, n);
    assert.equal(s.players.filter((p) => p.team === 1).length, n / 2);
    if (n > 2) {
      hurt(s, s.players[0], 100, s.players[2]);
      assert.equal(s.players[0].hp, 100);
    }
  }
  assert.equal(settings({ mode: "tdm", plane: true }).plane, false);
});
test("revive requires proximity and sustained interaction, squad wipe ends round", () => {
  const s = round(4, { mode: "pairs" }),
    [a, b, c, d] = s.players;
  hurt(s, a, 200, b);
  assert(a.down);
  play(s, 60, { 2: { interact: true } });
  assert(a.revive > 0.9);
  play(s, 4);
  assert.equal(a.revive, 0);
  play(s, 110, { 2: { interact: true } });
  assert(!a.down && a.hp === 55);
  hurt(s, b, 101, a);
  hurt(s, d, 101, c);
  finishRound(s);
  assert(s.over);
  assert.equal(s.winningTeam, 0);
});
test("deathmatch respawns, spawn protection and score limit", () => {
  const s = round(2, { mode: "tdm", target: 5 }),
    [p, q] = s.players;
  hurt(s, p, 110, q);
  assert(!p.hp && p.respawn);
  play(s, 245);
  assert.equal(p.hp, 100);
  assert.equal(q.kills, 1);
  hurt(s, p, 110, q);
  assert.equal(p.hp, 100);
  s.score[1] = 4;
  p.guard = 0;
  hurt(s, p, 110, q);
  finishRound(s);
  assert.equal(s.winner, "Team Wave");
});
test("airplane, manual parachute and automatic landing", () => {
  const s = round(2, { plane: true }),
    [p, q] = s.players;
  assert.equal(p.air, 2);
  tick(s, { 0: { jump: true } }, 1 / 60);
  assert.equal(p.air, 1);
  play(s, 400, { 0: { x: 0.5 } });
  assert.equal(p.air, 0);
  assert(p.x > 10);
  play(s, 420);
  assert.equal(q.air, 0);
});
test("stairways and ladders allow access to every roof", () => {
  for (const g of houses) {
    const s = round(),
      p = s.players[0];
    Object.assign(p, place(g, 4.1, -3.25));
    const step = (u, v, n) => {
      for (let i = 0; i < n; i++)
        movePlayer(s, p, g.turn ? { x: v, z: -u } : { x: u, z: v }, 1 / 60);
    };
    step(0, 1, 55);
    assert(
      Math.abs(p.y - 4.98) < 0.1,
      JSON.stringify([g.x, g.z, p.y, local(g, p)]),
    );
    if (g.high) {
      step(-1, 0, 66);
      step(0, -1, 55);
    }
    assert(
      Math.abs(p.y - g.height) < 0.1,
      JSON.stringify([g.x, g.z, g.height, p.y, local(g, p)]),
    );
    Object.assign(p, place(g, -6.73, -3.62), { y: 0, ground: 0 });
    for (let i = 0; i < 99; i++)
      movePlayer(s, p, { seq: 1, action: "interact" }, 1 / 60);
    assert.equal(p.y, g.height);
  }
});
test("all vehicle types allow driving and dismount, bridges span both rivers", () => {
  for (let i = 0; i < 3; i++) {
    const s = round(),
      p = s.players[0],
      v = s.vehicles[i],
      start = { ...v };
    Object.assign(p, { x: v.x, z: v.z });
    play(s, 60, {
      0: { seq: 1, action: "interact", throttle: 1, steer: 0.15 },
    });
    assert.equal(p.ride, i);
    assert(Math.hypot(p.x - start.x, p.z - start.z) > 6);
    tick(s, { 0: { seq: 2, action: "interact" } }, 1 / 60);
    assert.equal(v.driver, null);
    assert.equal(p.ride, -1);
  }
  for (const z of [-58, 58]) {
    assert(water({ x: 10, z }));
    assert(!water({ x: 0, z }));
  }
});
test("backpack, armor, traps, transformation and periodic supplies", () => {
  const s = round(),
    [p, q] = s.players;
  const use = (action, seq) => tick(s, { 0: { seq, action } }, 1 / 60);
  p.hp = 20;
  use("kit", 1);
  assert.equal(p.hp, 75);
  use("armor", 2);
  assert.equal(p.shield, 65);
  use("peel", 3);
  assert.equal(s.traps.length, 1);
  q.z = p.z;
  q.x = p.x;
  collect(s, q);
  assert(q.slip);
  use("chick", 4);
  assert(p.chick > 8);
  s.t = 12;
  worldStep(s, 1 / 60);
  assert(s.crates[0].y > 0);
  worldStep(s, 7);
  p.x = s.crates[0].x;
  p.z = s.crates[0].z;
  collect(s, p);
  assert.equal(p.bagSize, 12);
  assert(s.crates[0].looted);
});
test("first person, slides, crouching and crawling synchronize", () => {
  const s = round(),
    p = s.players[0];
  const c = safeControls({ z: -1, first: true, run: true });
  tick(s, { 0: c }, 1 / 60);
  assert(view(p, 0, 0, false).hide);
  tick(s, { 0: { ...c, crouch: true } }, 1 / 60);
  assert(p.slide);
  play(s, 50, { 0: { prone: true } });
  assert.equal(p.stance, "prone");
  play(s, 10, { 0: { crouch: true } });
  assert.equal(p.stance, "duck");
});
test("cartoon eggs break windows and doors and stop on impact", () => {
  for (const speed of [40, 232])
    for (const i of [0, 1]) {
      const s = round(),
        b = panels[i];
      const vx = b.w < b.d ? -speed : 0,
        vz = vx ? 0 : -speed;
      s.shots.push({
        x: b.x - vx * (speed === 232 ? 0.015 : 1 / 30),
        z: b.z - vz * (speed === 232 ? 0.015 : 1 / 30),
        y: 1.61,
        owner: "0",
        gun: 0,
        ttl: 1,
        vx,
        vy: 0,
        vz,
      });
      play(s, 4);
      assert(s.broken[i]);
      assert.equal(s.shots.length, 0);
    }
});
test("snapshots for all modes remain within relay size", () => {
  for (const mode of ["tdm", "royale", "pairs", "squads", "duel"]) {
    const s = newRound(roster.slice(0, 1), true, {
      mode,
      plane: true,
      giant: true,
    });
    play(s, 1150);
    assert(s.players.every((p) => Number.isFinite(p.y + p.x + p.z)));
    assert(JSON.stringify(s).length < 60000);
  }
});
