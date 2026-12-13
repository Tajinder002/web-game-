import test from "node:test";
import assert from "node:assert/strict";
import { newRound, safeControls, tick, gear } from "../src/match.js";
import {
  clearGround,
  clearLine,
  houses,
  landingSite,
  props,
  water,
} from "../src/map.js";
import { eliminate, teamStart } from "../src/rules.js";

const players = Array.from({ length: 8 }, (_, i) => ({
  id: String(i),
  name: "P" + i,
  skin: i % 4,
}));
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const visible = (a, b) => clearLine({ ...a, y: 1.9 }, { ...b, y: 1.9 });
function advance(s, frames, input = {}) {
  for (let i = 0; i < frames; i++) tick(s, input, 1 / 60);
}

test("two players can steer above obstacles throughout a parachute drop", () => {
  const s = newRound(players.slice(0, 2), false, { plane: true });
  s.t = 0.2;
  advance(s, 1, { 0: { deploy: true }, 1: { deploy: true } });
  advance(s, 200, { 0: { x: 1, z: -1 }, 1: { x: -1, z: -1 } });
  for (const p of s.players) {
    assert.equal(p.air, 1);
    assert(Math.abs(p.x) > 25);
  }
  advance(s, 40, { 0: { x: -1 }, 1: { x: 1 } });
  for (const p of s.players) assert(Math.abs(p.x) < 19);
  advance(s, 80);
  for (const p of s.players) {
    assert.equal(p.air, 0);
    assert.equal(p.y, p.ground);
  }
});
test("landing on scenery finds clear ground or a rooftop", () => {
  const box = props.find((p) => p.type === "box");
  assert(!clearGround(box));
  assert(clearGround(landingSite(box)));
  const roof = houses[0];
  assert.equal(landingSite(roof).y, roof.height);
});
test("both TDM formations start in cover from the other team", () => {
  for (const side of [1, -1]) {
    const starts = players.map((_, i) => teamStart(i, side));
    starts.forEach((a, i) => {
      assert(clearGround(a) && !water(a));
      starts.forEach((b, j) => {
        if (i % 2 !== j % 2) assert(!visible(a, b));
      });
    });
  }
});
test("TDM respawns after four seconds away from the last location and opponents", () => {
  const s = newRound(players, false, { mode: "tdm" });
  s.t = 0;
  const [p, ...others] = s.players;
  for (let i = 0; i < 6; i++) {
    const previous = { ...p };
    eliminate(s, p);
    advance(s, 239);
    assert.equal(p.hp, 0);
    advance(s, 2);
    assert.equal(p.hp, 100);
    assert(p.guard > 1.9);
    assert(distance(p, previous) >= 25);
    assert(distance(p, p.home) >= 16);
    assert(clearGround(p, 1.3) && !water(p));
    for (const q of others)
      if (p.team !== q.team) {
        assert(distance(p, q) >= 32);
        assert(!visible(p, q));
      }
  }
});
test("short taps while zoomed survive between frames and are consumed once", () => {
  const s = newRound(players.slice(0, 2), false, { mode: "tdm" });
  s.t = 0;
  const p = s.players[0];
  const c = safeControls({ zoom: true, press: 1, hop: 1 });
  advance(s, 25, { 0: c });
  assert(p.zoom && p.y > 0);
  assert.equal(p.ammo[0], gear[0].capacity - 1);
  advance(s, 50, { 0: { ...c, press: 2 } });
  assert.equal(p.ammo[0], gear[0].capacity - 2);
  assert.equal(p.y, 0);
});
