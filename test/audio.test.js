import test from "node:test";
import assert from "node:assert/strict";
import { sample, stereo, surface } from "../src/audio.js";
import { houses } from "../src/map.js";

test("cartoon blasters have distinct, bounded waveforms without clipped peaks", () => {
  const sounds = [
    "pop0",
    "pop1",
    "pop2",
    "wood",
    "glass",
    "water",
    "street",
    "grass",
    "wind",
    "rain",
    "motor",
    "reload",
    "hit",
  ].map((name) => {
    const samples = sample(name);
    assert(
      samples.every((n) => Number.isFinite(n) && Math.abs(n) <= 1),
      name,
    );
    assert(
      samples.some((n) => Math.abs(n) > 0.03),
      name,
    );
    return samples;
  });
  assert.notDeepEqual(sounds[0], sounds[1]);
  assert.notDeepEqual(sounds[2], sounds[1]);
});
test("stereo follows turns and falls off with distance", () => {
  const origin = { x: 0, z: 0 },
    source = { x: 6, z: 0 };
  assert(stereo(origin, source, 0).pan < 0);
  assert(stereo(origin, source, Math.PI).pan > 0);
  assert(
    stereo(origin, source, 0).gain > stereo(origin, { x: 25, z: 0 }, 0).gain,
  );
  assert.equal(stereo(origin, { x: 90, z: 0 }, 0).gain, 0);
  assert.equal(stereo(origin, origin, 0).pan, 0);
});
test("steps distinguish river, bridge, roads, grass and indoor floors", () => {
  assert.equal(surface({ x: 14, z: 58 }), "water");
  assert.equal(surface({ x: 0, z: 58 }), "wood");
  assert.equal(surface(houses[0]), "wood");
  assert.equal(surface({ x: 0, z: 0 }), "street");
  assert.equal(surface({ x: 20, z: 72 }), "grass");
});
