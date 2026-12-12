import test from "node:test";
import assert from "node:assert/strict";
import { newRound, tick } from "../src/match.js";
import {
  snapshot,
  restore,
  guestSync,
  remoteInput,
  expireInputs,
  readyForUpdate,
} from "../src/sync.js";
const dt = 1 / 60;
function game(extra = false, options = {}) {
  const s = newRound(
    [
      { id: "0", name: "Host", skin: 0 },
      { id: "1", name: "Guest", skin: 1 },
    ],
    extra,
    options,
  );
  s.t = 0.1;
  return s;
}
const wire = (value) => JSON.parse(JSON.stringify(value));
test("compact updates are independent of missed snapshots and keep the baseline intact", () => {
  const base = game(true),
    s = structuredClone(base);
  for (let i = 0; i < 330; i++)
    tick(s, { 1: { x: 1, a: 1.1, fire: true } }, dt);
  s.broken[3] = true;
  s.players[1].bag.kit = 3;
  s.vehicles[4].driver = "1";
  s.players[1].ride = 4;
  s.players[0].left = true;
  const msg = wire(snapshot(s)),
    copy = restore(base, msg);
  assert.deepEqual(wire(snapshot(copy)), msg);
  assert.equal(copy.players[1].name, "Guest");
  assert.equal(copy.vehicles[4].type, s.vehicles[4].type);
  assert.equal(copy.players[1].bag.kit, 3);
  assert.equal(base.players[1].bag.kit, 1);
  assert.equal(base.broken[3], false);
  assert(JSON.stringify(msg).length < JSON.stringify(s).length * 0.5);
});
test("W takes effect in one tick under two seconds of latency and release stops immediately", () => {
  const host = game();
  let guest = structuredClone(host);
  const sync = guestSync(guest, "1"),
    transit = new Map(),
    inbound = new Map();
  const start = guest.players[1].z;
  let commands = {},
    end;
  for (let i = 0; i < 235; i++) {
    const active = i < 25;
    sync.update(
      guest,
      { z: active ? 1 : 0, throttle: active ? 1 : 0 },
      dt,
      (m) => transit.set(i + 60, m),
    );
    if (i === 0) assert(guest.players[1].z > start);
    if (i === 24) end = guest.players[1].z;
    if (i >= 25) assert(Math.abs(guest.players[1].z - end) < 0.001);
    if (transit.has(i))
      commands["1"] = remoteInput(transit.get(i), i * dt * 1000);
    tick(host, commands, dt);
    if (i < 60) assert.equal(host.players[1].z, start);
    if (i % 4 === 0)
      inbound.set(i + 60, { state: wire(snapshot(host)), n: i + 1 });
    if (inbound.has(i)) guest = sync.receive(guest, inbound.get(i));
  }
  assert(Math.abs(host.players[1].z - guest.players[1].z) < 0.001);
});
test("guest action replay never doubles sounds, consumes a second item, or invents hits", () => {
  const host = game(),
    events = [];
  let guest = structuredClone(host);
  const sync = guestSync(guest, "1", (type) => events.push(type));
  sync.update(
    guest,
    { seq: 1, action: "armor", jump: true, gun: 1, fire: true, quack: true },
    dt,
    () => {},
  );
  for (let n = 1; n <= 3; n++)
    guest = sync.receive(guest, { n, state: snapshot(host) });
  assert.deepEqual(events, ["quack", "fire"]);
  const p = guest.players[1];
  assert.equal(p.shield, 65);
  assert.equal(p.bag.armor, 0);
  assert(p.y > 0);
  assert.equal(p.gun, 1);
  assert.equal(p.ammo[1], 31);
  assert.equal(guest.shots.length, 0);
  assert.equal(host.players[1].shield, 0);
  host.players[1].hp = 0;
  guest = sync.receive(guest, { n: 4, state: snapshot(host) });
  assert.equal(guest.players[1].hp, 0);
  assert.equal(guest.players[1].y, 0);
  assert.equal(sync.receive(guest, { n: 3, state: {} }), guest);
});
test("host stops stale controls, keeps aim, and throttles a slow receiver independently", () => {
  const commands = {
    1: remoteInput(
      { input: { x: 1, fire: true, a: 2 }, frame: 9, seen: 10 },
      0,
    ),
  };
  expireInputs(commands, 200);
  assert(commands[1].fire);
  expireInputs(commands, 500);
  assert(!commands[1].fire && !commands[1].x);
  assert.equal(commands[1].a, 2);
  const last = { n: 15, time: 100 };
  assert(!readyForUpdate(last, 10, 167));
  assert(readyForUpdate(last, 14, 167));
  assert(readyForUpdate(last, 10, 300));
});
test("late position corrections ease out while fresh input remains immediate", () => {
  const host = game(),
    guest = structuredClone(host),
    sync = guestSync(guest, "1");
  const p = host.players[1];
  p.x += 0.5;
  const next = sync.receive(guest, { n: 2, state: snapshot(host) });
  const initial = sync.correction(0).x;
  assert(Math.abs(initial + 0.5) < 1e-8);
  sync.update(next, { x: 1, steer: 1 }, dt, () => {});
  assert(next.players[1].x > p.x);
  assert(Math.abs(sync.correction(0.25).x) < 0.02);
});
