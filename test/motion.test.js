import test from "node:test";
import assert from "node:assert/strict";
import { motionBuffer } from "../src/motion.js";
function state(t) {
  const player = {
    x: t * 7,
    y: 0,
    z: 2,
    ride: -1,
    hp: 100,
    air: 0,
    pitch: 0,
    a: t,
    deaths: 0,
  };
  return {
    t,
    players: [
      { ...player, id: "other" },
      { ...player, id: "me" },
    ],
    vehicles: [{ driver: null, x: 0, z: 0, a: 0 }],
  };
}
test("bursts and late packets still deliver smooth remote motion while local prediction stays live", () => {
  const buffer = motionBuffer("me");
  let s = state(0),
    previous,
    deltas = [];
  // Simulate a 60 Hz client with 20 Hz server updates. Some updates
  // arrive in pairs after gaps of up to 100 ms.
  for (let frame = 0; frame < 300; frame++) {
    if (frame % 3 === 0) {
      if (frame % 15 === 9) buffer.push(state((frame - 3) / 60));
      if (frame % 15 !== 6) {
        s = state(frame / 60);
        buffer.push(s);
      }
    }
    s.players[1].x = 500 + frame;
    const view = buffer.sample(s, 1 / 60);
    assert.equal(view.players[1], s.players[1]);
    const x = view.players[0].x;
    if (frame > 30) deltas.push(x - previous);
    previous = x;
  }
  assert(Math.min(...deltas) > 0.09);
  assert(Math.max(...deltas) < 0.15);
  assert(Math.abs(previous - 7 * (299 / 60 - 0.085)) < 0.5);
});
test("extrapolation stops during an outage and respawns never slide across the map", () => {
  const b = motionBuffer("me");
  b.push(state(0));
  const last = state(0.05);
  b.push(last);
  let view;
  for (let i = 0; i < 90; i++) view = b.sample(last, 1 / 60);
  assert(view.players[0].x <= 0.125 * 7 + 0.001);
  const fresh = state(2);
  fresh.players[0].x = -30;
  fresh.players[0].deaths++;
  b.push(fresh);
  assert.equal(b.sample(fresh, 1 / 60).players[0].x, -30);
  const spawn = state(2.05);
  spawn.players[0].deaths = 2;
  spawn.players[0].x = 60;
  b.push(spawn);
  assert.equal(b.sample(spawn, 1 / 60).players[0].x, 60);
});
test("remote riders stay attached to their moving vehicle across angle wraparound", () => {
  const b = motionBuffer("me");
  let s;
  for (let i = 0; i < 4; i++) {
    s = state(i / 20);
    s.players[0].ride = 0;
    s.vehicles[0] = { driver: "other", x: i, z: 0, a: i < 2 ? 3.1 : -3.1 };
    b.push(s);
  }
  const v = b.sample(s, 0.16),
    actor = v.players[0],
    vehicle = v.vehicles[0];
  assert.equal(actor.x, vehicle.x);
  assert.equal(actor.a, vehicle.a);
  assert(Math.abs(actor.a) > 3);
  assert(vehicle.x > 0 && vehicle.x < 3);
});
