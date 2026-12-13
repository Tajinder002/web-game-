import * as T from "three";
import {
  group,
  mesh,
  ball,
  box,
  cylinder,
  bake,
  shadow,
  crate,
} from "./art.js";
import {
  panels,
  woods,
  bridges,
  houses,
  atHouse,
  radius,
  riverHalfWidth,
} from "./map.js";
const white = 0xfff6d5,
  navy = 0x182d51,
  red = 0xf54938,
  gold = 0xffc326,
  teal = 0x18c1b8;
function sign(parent, text, x, y, z, width, height, angle, color = "#143762") {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 112;
  const ctx = c.getContext("2d");
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.strokeStyle = "#fff1ac";
  ctx.lineWidth = 6;
  ctx.strokeRect(5, 5, 502, 102);
  ctx.fillStyle = "white";
  ctx.font = "70px pop, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(text, 256, 81, 485);
  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  mesh(
    parent,
    new T.PlaneGeometry(width, height),
    new T.MeshBasicMaterial({ map: tex, side: T.DoubleSide }),
    x,
    y,
    z,
  ).rotation.y = angle;
}
export function stairs(parent, walls, g) {
  for (const second of g.high ? [false, true] : [false]) {
    const sign = second ? -1 : 1,
      base = second ? 4.98 : 0,
      height = second ? 3.47 : 4.98;
    for (let j = 0; j < 20; j++) {
      const v = (j * 0.3 - 2.85) * sign;
      box(
        walls,
        j % 2 ? 0xcc7939 : 0xdd9353,
        4.24 * sign,
        base + ((j + 0.5) * height) / 20,
        v,
        2.8,
        height / 20 + 0.04,
        0.32,
      );
      box(
        walls,
        white,
        4.24 * sign,
        base + ((j + 1) * height) / 20,
        v - 0.13 * sign,
        2.8,
        0.035,
        0.043,
      );
    }
    for (let j = 0; j <= 5; j++)
      box(
        walls,
        navy,
        2.86 * sign,
        base + 0.45 + (height * j) / 5,
        (1.2 * j - 3) * sign,
        0.067,
        0.94,
        0.068,
      );
    box(
      walls,
      gold,
      2.86 * sign,
      base + 0.94 + height / 2,
      0,
      0.135,
      0.112,
      Math.hypot(6, height),
    ).rotation.x = -sign * Math.atan(height / 6);
  }
  for (const j of [-1, 1])
    box(
      walls,
      navy,
      -6.36,
      g.height / 2,
      j * 0.6 - 3.62,
      0.12,
      g.height + 0.7,
      0.115,
    );
  for (let y = 0.25; y < g.height + 0.3; y += 0.38)
    box(walls, gold, -6.42, y, -3.62, 0.11, 0.099, 1.25);
  if (g.label) {
    const frame = group(parent, g.x, 0, g.z);
    const top = g.height;
    if (g.label === "CLINIC" || g.label === "HOSPITAL") {
      cylinder(walls, 0x295477, 0, top + 0.031, 0, 2.67, 2.67, 0.062, 32);
      for (const dir of [-1, 1])
        box(walls, white, dir * 0.79, top + 0.07, 0, 0.38, 0.045, 2.63);
      box(walls, white, 0, top + 0.071, 0, 1.6, 0.048, 0.41);
      for (const s of [-1, 1]) {
        box(walls, white, 0, 3.74, 6.24 * s, 1.22, 1.18, 0.18);
        box(walls, teal, 0, 3.74, 6.24 * s, 0.32, 0.96, 0.22);
        box(walls, teal, 0, 3.74, 6.24 * s, 0.97, 0.32, 0.23);
      }
    } else if (g.label === "SCHOOL") {
      for (const dir of [-1, 1]) {
        const dial = group(walls, 0, top + 1.24, dir * 4.77);
        dial.rotation.y = dir === 1 ? 0 : Math.PI;
        box(dial, navy, 0, -0.3, 0, 2.14, 2.1, 0.31);
        for (const [r, c, z] of [
          [1.22, gold, 0.05],
          [1.057, white, 0.14],
        ])
          cylinder(dial, c, 0, 0, z, r, r, 0.178, 28).rotation.x = Math.PI / 2;
        box(dial, navy, 0, 0.34, 0.27, 0.113, 0.77, 0.074);
        box(dial, navy, 0.28, 0, 0.267, 0.656, 0.109, 0.077);
        cylinder(dial, red, 0, 1.233, 0, 0, 1.79, 0.908, 4).rotation.y =
          Math.PI / 4;
      }
    } else if (g.label === "MALL" || g.label === "MARKET") {
      for (const s of [-1, 1])
        for (let j = -7; j <= 7; j++) {
          box(
            walls,
            j % 2 ? teal : white,
            j * 0.765,
            3.894,
            s * 5.86,
            0.771,
            0.194,
            1.72,
          ).rotation.x = 0.13 * s;
          box(
            walls,
            j % 2 ? teal : white,
            j * 0.765,
            3.614,
            s * 6.64,
            0.771,
            0.385,
            0.111,
          );
        }
    } else if (g.label === "AIRPORT") {
      cylinder(walls, white, 0, top + 2, 0, 1, 1.22, 4, 8);
      cylinder(walls, 0x20588c, 0, top + 4.55, 0, 2.29, 1.51, 1.56, 8);
      cylinder(walls, red, 0, top + 5.42, 0, 2.41, 2.41, 0.25, 8);
      cylinder(walls, white, 0, top + 6.13, 0, 0.055, 0.144, 1.6);
      ball(walls, red, 0, top + 6.95, 0, 0.24);
    }
    frame.rotation.y = g.turn ? Math.PI / 2 : 0;
    for (const dir of [-1, 1]) {
      box(walls, navy, 0, 4.62, dir * 5.52, 6.34, 1.36, 0.18);
      sign(
        frame,
        g.label,
        0,
        4.62,
        dir * 5.63,
        6.25,
        1.3,
        dir === 1 ? 0 : Math.PI,
        /CLINIC|HOSPITAL/.test(g.label) ? "#d53152" : "#183e6a",
      );
    }
  }
}
export function aircraft(parent) {
  const g = group(parent);
  ball(g, white, 0, 0, 0, 1.12, 1.08, 4.3);
  ball(g, 0x1d8cce, 0, 0.41, -2.34, 0.992, 0.784, 1.44);
  box(g, gold, 0, 0, 0, 12.8, 0.25, 1.58, 0.102);
  box(g, red, 0, 0.16, 3.36, 4.5, 0.216, 0.95, 0.08);
  box(g, red, 0, 0.87, 3.46, 0.25, 1.8, 1.2, 0.074).rotation.x = 0.37;
  for (const s of [-1, 1]) {
    box(g, red, 6.13 * s, 0.1, 0, 0.65, 0.34, 1.62);
    cylinder(g, red, 3.45 * s, -0.19, -0.37, 0.59, 0.59, 1.82, 16).rotation.x =
      Math.PI / 2;
    cylinder(g, navy, 3.45 * s, -0.19, -1.32, 0.44, 0.44, 0.13).rotation.x =
      Math.PI / 2;
    for (let j = 0; j < 5; j++)
      ball(g, navy, 0.99 * s, 0.26, j * 0.52 - 1.05, 0.133, 0.208, 0.187);
  }
  return bake(g);
}
function parachute(parent) {
  const g = group(parent);
  for (let i = 0; i < 10; i++)
    mesh(
      g,
      new T.SphereGeometry(2.4, 5, 7, (i * Math.PI) / 5, Math.PI / 5, 0, 1.54),
      i % 2 ? red : white,
      0,
      4.52,
      0,
    ).scale.y = 0.54;
  for (const a of [-1, 1])
    for (const b of [-1, 1]) {
      const cord = cylinder(g, navy, 1.03 * a, 3.04, 1.03 * b, 0.023, 0.023, 4);
      cord.quaternion.setFromUnitVectors(
        new T.Vector3(0, 1, 0),
        new T.Vector3(1.31 * a, 3, 1.31 * b).normalize(),
      );
    }
  return bake(g);
}
function ride(parent, type) {
  const g = group(parent),
    bike = type === "Bike",
    car = type === "Car",
    tint = bike ? teal : car ? 0xff5256 : gold;
  const shell = group(g);
  if (bike) {
    box(shell, navy, 0, 0.69, 0, 0.46, 0.38, 1.74, 0.08);
    box(shell, tint, 0, 0.96, 0.35, 0.56, 0.511, 1.07, 0.16);
    box(shell, navy, 0, 1.29, 0.83, 1.29, 0.094, 0.12);
    ball(shell, white, 0, 1.05, 0.979, 0.175);
  } else {
    box(shell, tint, 0, 0.72, 0, 2.12, 0.83, 3.78, 0.186);
    box(shell, navy, 0, 0.47, 0, 2.18, 0.22, 3.87, 0.07);
    for (const j of [-1, 1]) {
      box(shell, white, j * 0.698, 0.84, 1.882, 0.47, 0.213, 0.101, 0.04);
      box(shell, red, j * 0.685, 0.812, -1.892, 0.46, 0.224, 0.079);
      for (const k of [-1, 1])
        box(shell, navy, j * 0.907, 1.52, k * 1.04, 0.105, 0.985, 0.12);
    }
    if (car) {
      box(shell, 0x306489, 0, 1.52, 0, 1.92, 0.874, 2.16, 0.194);
      box(shell, white, 0, 2.009, 0, 2.05, 0.162, 2.2, 0.055);
    } else {
      box(shell, navy, 0, 2.01, 0, 1.92, 0.1, 2.16);
      box(shell, tint, 0, 1.3, -1.72, 2.42, 0.118, 0.45);
    }
  }
  const wheels = [];
  for (const j of bike ? [0] : [-1, 1])
    for (const k of [-1, 1]) {
      const wheel = group(g, j * 1.023, 0.488, k * (bike ? 1.05 : 1.232));
      for (const [r, w, col] of [
        [0.481, 0.374, navy],
        [0.287, 0.39, white],
        [0.119, 0.404, tint],
      ])
        cylinder(wheel, col, 0, 0, 0, r, r, w, 14).rotation.z = Math.PI / 2;
      box(wheel, navy, 0, 0, 0, 0.415, 0.068, 0.44);
      wheels.push(bake(wheel));
    }
  bake(shell);
  shadow(g, bike ? 0.8 : 1.86, 2.74);
  return { g, wheels };
}
export function landscape(root) {
  const park = group(root);
  for (const { x, z, h } of woods) {
    cylinder(park, 0x854a36, x, 2.44, z, 0.245, 0.39, 4.88, 8);
    for (let i = 0; i < 3; i++)
      cylinder(
        park,
        [0x185a52, 0x168357, 0x40b456][i],
        x,
        h * (0.42 + i * 0.197),
        z,
        0,
        h * (0.276 - i * 0.043),
        h * 0.57,
        7,
      );
  }
  for (let i = 0; i < 24; i++) {
    const x = (radius + 18) * Math.cos(i * 0.262),
      z = (radius + 18) * Math.sin(i * 0.262),
      h = 13 + 11 * Math.cos(i * 3.7) ** 2;
    cylinder(
      park,
      i % 2 ? 0x51788c : 0x648e99,
      x,
      h * 0.43,
      z,
      0.53,
      13,
      h * 0.94,
      7,
    );
    cylinder(park, 0xdaefff, x, h * 0.835, z, 0, 3.54, h * 0.226, 7);
  }
  for (const j of [-1, 1]) {
    const z = j * 58;
    box(park, 0x16b7d5, 0, 0.035, z, riverHalfWidth * 2, 0.052, 6.72);
    for (
      let i = -Math.floor(riverHalfWidth / 2);
      i <= Math.floor(riverHalfWidth / 2);
      i++
    )
      box(
        park,
        0x6ce9eb,
        i * 2,
        0.069,
        z + Math.sin(i * 3) * 2.63,
        0.83,
        0.014,
        0.106,
      );
    for (const x of bridges) {
      box(park, 0x945e3c, x, 0.055, z, 9, 0.043, 8);
      for (let n = -6; n <= 6; n++)
        box(
          park,
          n % 2 ? 0xe9ab63 : 0xe19d51,
          x,
          0.082,
          z + n * 0.595,
          9,
          0.018,
          0.546,
        );
      for (const k of [-1, 1]) {
        box(park, white, x + 4.41 * k, 0.787, z, 0.103, 0.128, 8);
        for (let n = -2; n <= 2; n++)
          box(park, navy, x + 4.41 * k, 0.43, z + n * 1.88, 0.19, 0.86, 0.18);
      }
    }
  }
  box(park, 0x52637d, -66, 0.025, 0, 10, 0.05, 79);
  for (let j = -8; j <= 8; j++)
    box(park, white, -66, 0.058, j * 4.4, 0.176, 0.014, 2.46);
  for (const k of [-1, 1]) {
    for (let i = -3; i <= 3; i++)
      box(park, white, -66 + i, 0.061, 35 * k, 0.6, 0.021, 3.1);
    box(park, white, -66 + k * 4.5, 0.066, 0, 0.16, 0.013, 78);
  }
  const plane = aircraft(root);
  plane.position.set(-76, 1.54, -13);
  for (const s of [-1, 1])
    box(park, navy, -76 + s * 0.81, 0.33, -13, 0.66, 0.66, 2.86);
  bake(park);
}
function peel(parent) {
  const b = group(parent);
  for (let i = 0; i < 3; i++) {
    const f = group(b);
    f.rotation.y = (i * Math.PI * 2) / 3;
    ball(f, gold, 0, 0.13, 0.34, 0.158, 0.118, 0.465).rotation.x = 0.163;
  }
  cylinder(b, gold, 0, 0.312, 0, 0.087, 0.235, 0.55);
  return bake(b);
}
export function extras(root) {
  const panels3 = panels.map((b) => {
    const frame = group(root, b.x, b.base + b.h / 2, b.z);
    if (b.w < b.d) frame.rotation.y = Math.PI / 2;
    const w = Math.max(b.w, b.d);
    if (b.door) {
      box(frame, 0x734334, 0, 0, 0, w, b.h, 0.174);
      for (const k of [-1, 1]) {
        box(frame, 0xac6540, k * 0.784, 0, 0, 1.44, 3.22, 0.215);
        for (const v of [-1, 1])
          box(frame, gold, k * 0.166, -0.116, v * 0.148, 0.146, 0.362, 0.095);
      }
      return bake(frame);
    }
    box(
      frame,
      new T.MeshPhongMaterial({
        color: 0x54ceff,
        transparent: true,
        opacity: 0.43,
        depthWrite: false,
      }),
      0,
      0,
      0,
      w,
      b.h,
      0.09,
    );
    box(frame, white, 0, 0, 0, 0.052, b.h, 0.1);
    return frame;
  });
  const plane = aircraft(root),
    cars = [],
    chutes = [],
    boxes = [],
    peels = [];
  const umbrella = parachute(root);
  umbrella.visible = false;
  function canopy() {
    const g = umbrella.clone();
    root.add(g);
    return g;
  }
  const stars = new T.BufferGeometry();
  const rain = new Float32Array(6 * 420);
  for (let i = 0; i < rain.length; i++) rain[i] = Math.random() * 32 - 16;
  stars.setAttribute("position", new T.BufferAttribute(rain, 3));
  const shower = new T.LineSegments(
    stars,
    new T.LineBasicMaterial({
      color: 0xc2e5ff,
      transparent: true,
      opacity: 0.63,
    }),
  );
  root.add(shower);
  return (s, t, cam) => {
    plane.visible = s.rules.plane && s.t < 12;
    plane.position.set(s.plane.x, 33.6, s.plane.z);
    panels3.forEach((m, i) => (m.visible = !s.broken[i]));
    s.vehicles.forEach((v, i) => {
      const { g, wheels } = (cars[i] ??= ride(root, v.type));
      g.position.set(v.x, 0.062, v.z);
      g.rotation.y = v.a;
      for (const wheel of wheels) wheel.rotation.x = t * v.speed * 2;
    });
    while (chutes.length < s.players.length) chutes.push(canopy());
    chutes.forEach((g, i) => {
      const p = s.players[i];
      g.visible = p?.air === 1;
      if (g.visible) {
        g.position.set(p.x, p.y, p.z);
        g.rotation.z = 0.11 * Math.sin(3 * t + i);
      }
    });
    while (boxes.length < s.crates.length) {
      const g = group(root);
      crate(g, 0, 0, 0, 1);
      box(g, 0xf9424a, 0, 1, 0, 0.32, 2.07, 2);
      box(g, 0xf9424a, 0, 1, 0, 2, 2.01, 0.32);
      const chute = canopy();
      g.add(chute);
      const glow = cylinder(
        g,
        new T.MeshBasicMaterial({
          color: 0xffbb25,
          transparent: true,
          opacity: 0.42,
          depthWrite: false,
        }),
        0,
        6.9,
        0,
        0.16,
        0.16,
        13,
      );
      boxes.push({ g, chute, glow });
    }
    boxes.forEach(({ g, chute, glow }, i) => {
      const d = s.crates[i];
      g.visible = !!d && !d.looted;
      if (g.visible) {
        g.position.set(d.x, d.y, d.z);
        chute.visible = d.y > 0;
        glow.visible = !d.y;
      }
    });
    while (peels.length < s.traps.length) peels.push(peel(root));
    peels.forEach((m, i) => {
      const p = s.traps[i];
      m.visible = !!p;
      if (p) m.position.set(p.x, p.y + 0.06, p.z);
    });
    shower.visible = s.rules.weather === "rain" && !atHouse(cam.position);
    if (shower.visible) {
      shower.position.copy(cam.position);
      for (let i = 0; i < rain.length; i += 6) {
        rain[i + 1] = ((((i * 11.743 - t * 19) % 32) + 32) % 32) - 16;
        rain[i + 3] = rain[i] + 0.069;
        rain[i + 4] = rain[i + 1] - 0.41;
        rain[i + 5] = rain[i + 2];
      }
      stars.attributes.position.needsUpdate = true;
    }
  };
}
