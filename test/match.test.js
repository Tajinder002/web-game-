import test from "node:test";
import assert from "node:assert/strict";
import { gear, props, tick, newRound, safeControls } from "../src/match.js";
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
  run(s, 6, { 0: { z: -1, a: Math.PI, fire: true } });
  assert.equal(s.winner, "Pip");
  assert.equal(s.players[0].kills, 1);
});
test("cover blocks eggs", () => {
  const s = newRound(players, false),
    cover = props.find((p) => p.type === "box");
  s.t = 1;
  Object.assign(s.players[0], { x: cover.x, z: cover.z - 3, a: 0 });
  Object.assign(s.players[1], { x: cover.x, z: cover.z + 3 });
  run(s, 1, { 0: { fire: true, a: 0 } });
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
  run(s, 93);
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
