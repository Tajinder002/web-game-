// Procedural sound effects. Render short layers once and reuse the buffers.
// The browser generates these locally, so audio adds no multiplayer traffic.
import { atHouse, water, riverHalfWidth, loopRadius } from "./map.js";
const TAU = Math.PI * 2;
export function surface(p) {
  if (water(p)) return "water";
  if (
    atHouse(p) ||
    (Math.abs(Math.abs(p.z) - 58) < 3.35 && Math.abs(p.x) < riverHalfWidth)
  )
    return "wood";
  return Math.min(Math.abs(p.z), Math.abs(p.x)) < 5.8 ? "street" : "grass";
}
export function stereo(listener, source, yaw, reach = 45) {
  const x = source.x - listener.x,
    z = source.z - listener.z,
    y = (source.y || 0) - (listener.y || 0);
  const d = Math.hypot(x, y, z);
  return {
    pan: (0.9 * (z * Math.sin(yaw) - x * Math.cos(yaw))) / Math.max(2, d),
    gain: Math.max(0, 1 - d / reach) / (1 + d * 0.085),
  };
}

const pops = [
  // pitch, weight, decay, snap
  [164, 0.7, 0.064, 0.53],
  [212, 0.51, 0.042, 0.44],
  [108, 0.85, 0.11, 0.72],
];
export function sample(name, rate = 24000) {
  const loop = ["rain", "wind", "motor"].includes(name);
  const data = new Float32Array(Math.ceil(rate * (loop ? 2 : 0.62)));
  let seed = 19834;
  const random = () =>
    (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 2147483648 - 1;
  function layer(at, duration, fn) {
    const from = Math.round(at * rate);
    for (let i = from; i < data.length && i < from + duration * rate; i++) {
      const t = (i - from) / rate;
      data[i] += fn(t) * Math.min(1, t * 1600, (duration - t) * 100);
    }
  }
  function noise(at, gain, decay, cutoff, high = 0) {
    let lo = 0,
      base = 0;
    const k = 1 - Math.exp((-TAU * cutoff) / rate),
      h = 1 - Math.exp((-TAU * high) / rate);
    layer(at, decay * 6, (t) => {
      lo += k * (random() - lo);
      base += h * (lo - base);
      return (lo - base) * gain * Math.exp(-t / decay);
    });
  }
  function ring(at, gain, decay, hz, drop = 0) {
    layer(
      at,
      decay * 6,
      (t) =>
        gain *
        Math.exp(-t / decay) *
        Math.sin(TAU * (hz * t + drop * 0.016 * (1 - Math.exp(-t / 0.016)))),
    );
  }
  if (loop) {
    let x = 0,
      y = 0;
    for (let i = 0; i < data.length; i++) {
      const a = (TAU * i) / rate;
      x += 0.055 * (random() - x);
      y += 0.009 * (x - y);
      if (name === "motor")
        data[i] =
          0.44 * Math.sin(55 * a) +
          0.21 * Math.sin(110 * a + 0.6 * Math.sin(5 * a)) +
          0.16 * Math.sin(165 * a) +
          0.24 * x;
      else
        data[i] =
          (name === "wind"
            ? 2.4 * y
            : 0.23 * random() +
              0.55 * (x - y) +
              0.25 * (random() > 0.994 ? random() : 0)) *
          (0.84 + 0.14 * Math.sin(a * 0.5)) *
          Math.min(1, i / 240, (data.length - i) / 240);
    }
    return data;
  }
  if (name.startsWith("pop")) {
    const [pitch, body, decay, snap] = pops[Number(name.at(-1))];
    noise(0, snap, 0.017, 9600, 1100);
    noise(0.003, 1.25, decay, 1250, 100);
    ring(0.001, body, decay, pitch * 0.55, pitch * 1.5);
    ring(0.003, 0.24, 0.021, pitch * 1.4, pitch * 3);
    noise(0.031, 0.33, 0.014, 4200, 1350);
    noise(0.061, 0.46, decay * 1.18, 930, 120);
    noise(0.117, 0.22, 0.069, 1480, 220);
  } else if (name === "glass") {
    noise(0, 0.85, 0.025, 9200, 2000);
    for (let i = 0; i < 16; i++)
      ring(Math.abs(random()) ** 2 * 0.28, 0.19, 0.059, 3600 + random() * 2400);
  } else if (name === "water") {
    noise(0, 0.86, 0.038, 3600);
    noise(0.08, 0.55, 0.075, 6300, 700);
    for (let i = 0; i < 8; i++)
      ring(0.04 + i * 0.02, 0.085, 0.013, 920 + random() * 400, -310);
  } else if (name === "grass") {
    noise(0, 1.2, 0.055, 440, 50);
    noise(0.025, 0.5, 0.074, 7000, 2100);
    noise(0.09, 0.23, 0.025, 8800, 3200);
  } else if (name === "hit" || name === "thump") {
    noise(0, 1.4, 0.05, 940);
    noise(0.002, 0.7, 0.021, 4200, 950);
    ring(0, 0.68, 0.079, 73, 134);
    ring(0.026, 0.22, 0.055, 158);
  } else if (name === "reload") {
    for (const t of [0, 0.055, 0.38, 0.45]) {
      noise(t, 0.69, 0.018, 6700, 1200);
      ring(t, 0.22, 0.016, 490 + t * 670, 320);
      ring(t, 0.06, 0.029, 2300);
    }
  } else {
    const wood = name === "wood";
    noise(0, 0.8, 0.024, wood ? 1900 : 4900);
    noise(0.062, 0.6, 0.023, 2300, 170);
    ring(0, 0.43, 0.04, wood ? 141 : 92, 95);
    ring(0.054, 0.18, 0.04, wood ? 233 : 167);
  }
  for (let i = 0; i < data.length; i++) data[i] = Math.tanh(data[i]);
  return data;
}

export function soundscape(ctx, output) {
  const buffers = new Map(),
    tracks = new Map(),
    steps = new Map();
  function source(name) {
    if (!buffers.has(name)) {
      const pcm = sample(name);
      const buffer = ctx.createBuffer(1, pcm.length, 24000);
      buffer.copyToChannel(pcm, 0);
      buffers.set(name, buffer);
    }
    const node = ctx.createBufferSource();
    node.buffer = buffers.get(name);
    return node;
  }
  function play(name, level, pan = 0, pitch = 1) {
    if (level < 0.003) return;
    const node = source(name),
      g = ctx.createGain(),
      p = ctx.createStereoPanner();
    p.pan.value = pan;
    g.gain.value = level;
    node.playbackRate.value = pitch * (0.945 + Math.random() * 0.11);
    node.connect(g).connect(p).connect(output);
    node.start();
  }
  function loop(name, volume, pitch = 1, pan = 0) {
    let track = tracks.get(name);
    if (!track) {
      if (!volume) return;
      const node = source(name),
        g = ctx.createGain(),
        p = ctx.createStereoPanner();
      g.gain.value = 0;
      node.loop = true;
      node.connect(g).connect(p).connect(output);
      node.start();
      track = { node, g, p };
      tracks.set(name, track);
    }
    const t = ctx.currentTime;
    track.g.gain.setTargetAtTime(volume, t, 0.1);
    track.node.playbackRate.setTargetAtTime(pitch, t, 0.09);
    track.p.pan.setTargetAtTime(pan, t, 0.06);
  }
  let nextUpdate = 0;
  return {
    stop() {
      steps.clear();
      nextUpdate = 0;
      for (const { node, g } of tracks.values()) {
        g.gain.setTargetAtTime(0, ctx.currentTime, 0.02);
        node.stop(ctx.currentTime + 0.12);
      }
      tracks.clear();
    },
    pop(gun, gain = 1, pan = 0) {
      play("pop" + gun, 0.32 * gain, pan);
    },
    effect(event, target, yaw) {
      const { gain, pan } = stereo(
        target,
        event,
        yaw,
        event.type === "fire" ? 58 : 24,
      );
      if (event.type === "fire") this.pop(event.text, gain, pan);
      if (event.type === "hit") play("hit", gain * 0.23, pan);
      if (event.type === "break")
        play(event.text === "TINK!" ? "glass" : "wood", gain * 0.38, pan);
      if (["poof", "down", "slip"].includes(event.type))
        play("thump", gain * 0.24, pan);
    },
    update(s, target, yaw) {
      const t = ctx.currentTime;
      if (t < nextUpdate) return;
      nextUpdate = t + 0.032;
      const house = atHouse(target),
        inside = house && target.y < house.height - 0.1;
      loop(
        "wind",
        target.air ? 0.22 : inside ? 0.012 : 0.04,
        target.air ? 1.7 : 1,
      );
      loop("rain", s.rules.weather === "rain" ? (inside ? 0.035 : 0.13) : 0);
      let motor = 0,
        pitch = 1,
        pan = 0;
      for (const v of s.vehicles) {
        if (v.driver == null) continue;
        const mix = stereo(target, v, yaw, 40);
        if (mix.gain > motor) {
          motor = mix.gain;
          pan = mix.pan;
          pitch = (v.type === "Bike" ? 1.34 : 0.9) + Math.abs(v.speed) * 0.056;
        }
      }
      loop("motor", motor * 0.125, pitch, pan);
      for (const p of s.players) {
        const prev = steps.get(p.id);
        const grounded =
          !!p.hp && p.ride < 0 && !p.air && p.y - p.ground < 0.08;
        const { gain, pan } = stereo(target, p, yaw, 21);
        const stride = p.stance === "duck" ? 1.6 : 2.35;
        let path = 0;
        if (prev && grounded) {
          if (p.reload > 0 && !prev.reload) play("reload", gain * 0.17, pan);
          if (!prev.grounded && prev.above && prev.deaths === p.deaths)
            play(surface(p), gain * 0.28, pan, 0.8);
          if (p.moving && prev.grounded && p.stance !== "prone") {
            const delta = Math.hypot(p.x - prev.x, p.z - prev.z);
            path = prev.path + (delta < 4 ? delta : 0);
            if (path >= stride) {
              path %= stride;
              play(
                surface(p),
                gain * (p.stance === "duck" ? 0.065 : 0.15),
                pan,
              );
            }
          }
        }
        steps.set(p.id, {
          x: p.x,
          z: p.z,
          path,
          reload: p.reload,
          grounded,
          above: p.air === 1 || p.y - p.ground > 0.1,
          deaths: p.deaths,
        });
      }
    },
  };
}
