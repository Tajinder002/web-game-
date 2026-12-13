import { landscape, stairs, extras } from "./expansion.js";
import * as T from "three";
import {
  group,
  mesh,
  ball,
  box,
  cylinder,
  bake,
  palm,
  shadow,
  crate,
} from "./art.js";
import { TAU } from "./match.js";
import { houses, props, radius, loot, loopRadius, roadLength } from "./map.js";
export function scenery(scene) {
  const sky = mesh(
    scene,
    new T.SphereGeometry(185, 32, 16),
    new T.ShaderMaterial({
      side: T.BackSide,
      uniforms: { night: { value: 0 }, rainy: { value: 0 } },
      depthWrite: false,
      vertexShader:
        "varying vec3 dir; void main(){dir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
      fragmentShader: `uniform float night;uniform float rainy;varying vec3 dir;
  void main(){float t=clamp(normalize(dir).y*2.45,0.,1.);
  gl_FragColor=vec4(mix(vec3(.62,.948,1.),mix(vec3(.18,.815,1.),vec3(.04,.53,.96),t),sqrt(t)),1.);
 vec2 tile=floor(normalize(dir).xy*320.);
 float spark=step(.998,fract(sin(dot(tile,vec2(32.7,62.53)))*12345.))*smoothstep(.1,.5,t);
 gl_FragColor.rgb=mix(gl_FragColor.rgb,vec3(.059,.082,.239)+vec3(.16,.12,.24)*(1.-t)+spark,night);
 gl_FragColor.rgb=mix(gl_FragColor.rgb,vec3(.34,.51,.68),rainy*.8);
 }`,
    }),
    0,
    0,
    0,
  );
  sky.renderOrder = -3;
  const sea = mesh(
    scene,
    new T.PlaneGeometry(620, 620),
    new T.ShaderMaterial({
      uniforms: { time: { value: 0 } },
      vertexShader:
        "varying vec3 p;void main(){p=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}",
      fragmentShader: `varying vec3 p;uniform float time;
  void main(){
   float d=length(cameraPosition-p);
   vec3 c=mix(vec3(.07,.91,.84),vec3(.015,.59,.88),smoothstep(8.,43.,d));
   c=mix(c,vec3(.55,.9,1.),smoothstep(54.,137.,d));
   float wave=sin(p.z*6.+sin(.8*p.x+time)+time)+cos(1.9*p.x+.6*p.z-time)+sin(2.4*p.z+time);
   gl_FragColor=vec4(mix(c,vec3(.93,1.,1.),smoothstep(2.25,2.6,wave)*.9),1.);
  }`,
    }),
    0,
    -0.38,
    0,
  );
  sea.rotation.x = -Math.PI / 2;
  const distant = group(scene);
  let seed = 259;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 28; i++) {
    const angle = (i * TAU) / 28,
      r = 80 + rnd() * 15;
    const cloud = group(
      distant,
      Math.sin(angle) * r,
      4 + rnd() * 14,
      -Math.cos(angle) * r,
    );
    cloud.rotation.y = -angle;
    const w = 2 + rnd() * 2;
    for (let j = -2; j <= 2; j++)
      ball(
        cloud,
        0xfaffff,
        j * w,
        0,
        0,
        w * 1.38,
        w * (1.5 - 0.48 * Math.abs(j)),
        w,
        true,
      );
  }
  for (let i = 0; i < 15; i++) {
    const angle = (i * TAU) / 15 + 0.09,
      r = 54 + rnd() * 16;
    const peak = group(distant, r * Math.sin(angle), -1, -r * Math.cos(angle));
    peak.rotation.y = -angle;
    for (let j = -1; j <= 1; j++) {
      const h = 2 + rnd() * 6;
      cylinder(peak, 0x439ebb, j * 4, h / 2, 0, 2.75, 5, h, 8);
      ball(peak, 0x42c583, j * 4, h, 0, 3.7, 1.6, 3.5, true);
    }
  }
  bake(distant);
  return (t, camera, playing, night = 0, rainy = false) => {
    sky.material.uniforms.night.value = night;
    sky.material.uniforms.rainy.value = Number(rainy);
    distant.scale.set(
      playing ? (radius + 20) / 54 : 1,
      playing ? 1.22 : 1,
      playing ? (radius + 20) / 54 : 1,
    );
    sky.position.copy(camera.position);
    sea.material.uniforms.time.value = t;
  };
}
function tuft(root, x, z, h) {
  for (let i = -2; i < 3; i++) {
    const leaf = ball(
      root,
      [0x159c62, 0x6dcc2b, 0x2eb548][(i + 3) % 3],
      x + i * h * 0.24,
      h * 0.27,
      z + Math.sin(i) * h * 0.19,
      h * 0.143,
      h * 0.56,
      h * 0.12,
      true,
    );
    leaf.rotation.z = -i * 0.54;
    leaf.rotation.x = 0.38 * Math.cos(i);
  }
}
function sand(root, r) {
  cylinder(root, 0xffdb88, 0, -0.4, 0, r, r + 1, 0.8, 64);
  cylinder(root, 0xfff3c7, 0, -0.485, 0, r + 0.82, r + 1.37, 0.22, 64);
}
export function beach(scene) {
  const root = group(scene),
    decor = group(root);
  sand(decor, 4.9);
  palm(decor, -3.9, -1, 0.94, -0.19);
  palm(decor, 7.87, -2, 1.04, 0.32);
  ball(decor, 0xffdb88, 7.8, -0.42, -2, 2.3, 0.52, 1.72);
  tuft(decor, 7.5, -1.45, 0.8);
  for (const s of [-1, 1]) {
    for (let j = 0; j < 5; j++)
      tuft(
        decor,
        s * (3.2 + j * 0.53),
        -1.8 + Math.sin(j * 6),
        0.55 + j * 0.18,
      );
    tuft(decor, s * 2.86, 2.25, 0.83);
    tuft(decor, s * 3.35, 2.38, 1.1);
  }
  for (let j = 0; j < 70; j++) {
    const a = j * 8.3,
      r = 1.18 + Math.sin(j * 3.12) * 2.86;
    ball(
      decor,
      j % 3 ? 0xf3bc6c : 0xffec9f,
      r * Math.sin(a),
      0.002,
      r * Math.cos(a),
      0.03 + (j % 4) * 0.021,
      0.009,
      0.047,
      true,
    );
  }
  const left = group(decor, -9, -13);
  sand(left, 4.5);
  palm(left, -1.7, 0, 0.78, -0.17);
  palm(left, 1.5, 0, 0.57, 0.3);
  for (let i = 0; i < 5; i++)
    ball(left, 0x659792, i - 2, 0.28, 1, 0.78, 0.75, 0.67, true);
  const right = group(decor, 8, -17);
  sand(right, 4.8);
  palm(right, 0, 0, 0.73, 0.26);
  palm(right, 2, 0, 0.65, -0.32);
  bake(decor);
  decor.children[0].material.side = T.DoubleSide;
  const drop = group(root, 5.3, 5, -12);
  for (let i = 0; i < 8; i++) {
    const seg = new T.SphereGeometry(
      1.36,
      6,
      8,
      (i * Math.PI) / 4,
      Math.PI / 4,
      0,
      1.52,
    );
    mesh(drop, seg, i % 2 ? 0xff553b : 0xfff8d5, 0, 0.2, 0).scale.y = 0.76;
  }
  for (const s of [-1, 1])
    cylinder(
      drop,
      0x354b74,
      s * 0.748,
      -0.59,
      0,
      0.019,
      0.019,
      1.91,
    ).rotation.z = -s * 0.56;
  crate(drop, 0, -2, 0, 0.435);
  bake(drop);
  return {
    root,
    update(t) {
      drop.rotation.z = 0.19 * Math.sin(t * 0.75);
      drop.position.y = 5.3 + Math.sin(t * 0.71) * 0.42;
    },
  };
}
const paint = [
  [0xff9a56, 0xc44e42, 0xffd95b],
  [0x49c8bf, 0x155980, 0x2a9bc8],
  [0xfed161, 0x99483b, 0xf96349],
  [0xf68b96, 0x954580, 0xf74b76],
  [0x8bb4ff, 0x494999, 0x654ab5],
];
function building(root, g) {
  const [stucco, edge, cloth] = paint[g.style],
    ivory = 0xfff1ca;
  const block = group(root, g.x, 0, g.z);
  shadow(root, g.w * 0.82, g.d * 0.8, g.x + 0.58, g.z - 0.54).position.y =
    0.028;
  for (const p of g.parts) {
    const tint = p.role === "roof" ? edge : p.role === "upper" ? ivory : stucco;
    box(block, tint, p.x - g.x, p.base + p.h / 2, p.z - g.z, p.w, p.h, p.d);
  }
  const walls = group(block);
  walls.rotation.y = g.turn ? Math.PI / 2 : 0;
  const tall = g.high;
  stairs(root, walls, g);
  box(walls, 0xb58564, 0, 0.018, 0, 12, 0.053, 10);
  box(walls, 0xe8ba87, 0, 0.05, 0, 11.6, 0.019, 9.6);
  for (let j = -4; j <= 4; j++)
    box(walls, 0xb78967, 0, 0.062, j, 11.6, 0.006, 0.027);
  box(walls, cloth, 0, 0.066, 0, 4, 0.007, 4);
  box(walls, ivory, 0, 0.071, 0, 3.68, 0.006, 3.68);
  box(walls, cloth, 0, 0.075, 0, 3.43, 0.003, 3.43);
  for (let i = 0; i < 4; i++) {
    const face = group(walls);
    face.rotation.y = (i * Math.PI) / 2;
    const front = i % 2 === 0,
      d = front ? 5 : 6,
      w = front ? 12 : 10;
    box(face, ivory, 0, 4.46, d + 0.185, w + 0.2, 0.211, 0.16);
    for (const s of [-1, 1]) {
      box(face, ivory, s * w * 0.5, 2.29, d, 0.45, 4.58, 0.478);
      if (front) {
        box(face, edge, 1.625 * s, 1.67, d, 0.164, 3.36, 0.496);
        box(face, edge, s * 3.8, 0.285, d, 4.36, 0.5, 0.393);
      }
    }
    if (front) {
      for (const s of [-1, 1]) {
        const x = s * 2.19;
        box(face, edge, x, 0.308, d + 0.413, 0.836, 0.56, 0.698);
        box(face, ivory, x, 0.601, d + 0.413, 0.921, 0.116, 0.762);
        tuft(face, x, d + 0.401, 0.95);
        for (const j of [-1, 1])
          ball(
            face,
            j > 0 ? 0xff5c63 : 0xffde3e,
            x + j * 0.192,
            0.995,
            d + 0.446,
            0.127,
            0.132,
            0.125,
            true,
          );
      }
      box(face, edge, 0, 3.38, d, 3.39, 0.14, 0.496);
      box(face, ivory, 0, 0.028, d + 0.55, 3.6, 0.069, 1.05);
      for (let j = -4; j <= 4; j++) {
        const col = j % 2 === 0 ? cloth : ivory;
        box(
          face,
          col,
          0.484 * j,
          3.65,
          d + 0.79,
          0.484,
          0.124,
          1.46,
        ).rotation.x = 0.262;
        box(face, col, 0.484 * j, 3.382, d + 1.48, 0.484, 0.211, 0.088);
      }
    } else box(face, edge, 0, 0.285, d, w, 0.5, 0.393);
    for (const x of front ? [-3.8, 3.8] : [0]) {
      const wide = front ? 2.2 : 2.64;
      for (const s of [-1, 1]) {
        box(face, ivory, x + s * wide * 0.5, 1.925, d, 0.153, 1.86, 0.526);
        box(face, ivory, x, 1.92 + s * 0.895, d, wide + 0.37, 0.131, 0.606);
      }
      box(face, edge, x, 0.914, d + 0.146, wide + 0.45, 0.126, 0.572);
    }
    if (!front) {
      for (const s of [-1, 1]) {
        const x = s * 3.48;
        for (let j = 0; j < 3; j++) {
          const y = 0.58 + j * 0.97;
          box(face, edge, x, y, d - 0.357, 2.21, 0.086, 0.49);
          for (let k = -2; k <= 2; k++)
            box(
              face,
              [cloth, ivory, edge][(k + j + 3) % 3],
              x + k * 0.367,
              y + 0.276,
              d - 0.359,
              0.327,
              0.471,
              0.35,
            );
        }
      }
    }
    if (tall)
      for (const x of front ? [-3.25, 3.25] : [-3.25, 0, 3.25]) {
        box(face, edge, x, 6.39, d - 0.07, 1.85, 1.93, 0.17);
        box(face, 0x4c93bb, x, 6.39, d + 0.04, 1.58, 1.65, 0.09);
        box(face, ivory, x, 6.39, d + 0.108, 0.098, 1.66, 0.043);
        box(face, edge, x, 5.36, d, 2.08, 0.18, 0.53);
      }
    const top = tall ? 8.45 : 4.98;
    box(face, ivory, 0, top - 0.042, d + 0.37, w + 0.88, 0.092, 0.27);
  }
  if (g.style === 2) {
    const top = tall ? 8.45 : 4.98;
    for (let j = 0; j < 4; j++)
      cylinder(
        walls,
        j % 2 ? ivory : cloth,
        -3.85,
        top + 0.33 + j * 0.64,
        1,
        1.09,
        1.09,
        0.645,
        12,
      );
    cylinder(walls, edge, -3.85, top + 2.74, 1, 0.36, 1.26, 0.43, 12);
  }
  bake(block);
}
function boulevards(decor) {
  for (const [r, width, color, y] of [
    [loopRadius, 8, 0x768796, 0.018],
    [loopRadius - 3.72, 0.15, 0xfff6dc, 0.024],
    [loopRadius + 3.72, 0.15, 0xfff6dc, 0.024],
  ]) {
    const strip = mesh(
      decor,
      new T.RingGeometry(r - width / 2, r + width / 2, 144),
      color,
      0,
      y,
      0,
    );
    strip.rotation.x = -Math.PI / 2;
  }
  for (let i = 0; i < 144; i++) {
    const a = (i * TAU) / 144;
    box(
      decor,
      0xffdf81,
      loopRadius * Math.sin(a),
      0.026,
      loopRadius * Math.cos(a),
      2.1,
      0.01,
      0.17,
    ).rotation.y = a;
  }
  for (const direction of [0, 1]) {
    const street = group(decor);
    street.rotation.y = (direction * Math.PI) / 2;
    const y = 0.012 + direction * 0.006;
    box(street, 0x8493a5, 0, y, 0, 8, 0.01, roadLength);
    for (const s of [-1, 1]) {
      box(street, 0xfce4ae, 4.95 * s, y, 0, 1.9, 0.022, roadLength - 2);
      box(
        street,
        0xfff6dc,
        3.72 * s,
        y + 0.01,
        0,
        0.104,
        0.012,
        roadLength - 1,
      );
      for (let j = 0; j < 28; j++)
        box(
          street,
          0xffdf81,
          0,
          y + 0.011,
          s * (7 + j * 4.1),
          0.155,
          0.012,
          2.12,
        );
      for (let j = -4; j < 5; j++)
        box(street, 0xfff9df, j * 0.773, y + 0.026, s * 6, 0.406, 0.014, 2.04);
    }
  }
}
export function island(scene) {
  const root = group(scene),
    decor = group(root);
  sand(decor, radius + 0.35);
  cylinder(decor, 0x93d764, 0, -0.095, 0, radius - 12, radius - 12, 0.2, 96);
  boulevards(decor);
  landscape(root);
  for (let i = 0; i < 980; i++) {
    const a = i * 2.4,
      r = Math.sqrt(i / 980) * (radius - 14),
      x = r * Math.sin(a),
      z = r * Math.cos(a);
    if (Math.min(Math.abs(x), Math.abs(z)) < 6.2) continue;
    ball(
      decor,
      i % 3 ? 0x83c652 : 0xb4e574,
      x,
      0.006,
      z,
      0.31 + (i % 5) * 0.195,
      0.006,
      0.46,
      true,
    );
  }
  for (const g of houses) building(root, g);
  const batches = new Map();
  for (const o of props) {
    const key = Math.floor(o.x / 36) + ":" + Math.floor(o.z / 36);
    if (!batches.has(key)) batches.set(key, group(root));
    const sector = batches.get(key);
    if (o.type === "palm") {
      palm(sector, o.x, o.z, 1.36, 0.045);
      tuft(sector, o.x, o.z, 0.64);
    }
    if (o.type === "rock") {
      ball(
        sector,
        0x8c9ba8,
        o.x,
        0.88,
        o.z,
        1.94,
        1.76,
        1.95,
        true,
      ).rotation.y = o.x;
      tuft(sector, o.x - 1.1, o.z + 0.91, 0.71);
    }
    if (o.type === "box") crate(sector, o.x, 0, o.z, 1.21);
    shadow(
      root,
      Math.max(1.43, o.r * 1.8),
      Math.max(1.06, o.r * 1.65),
      o.x,
      o.z,
    ).position.y = 0.032;
  }
  for (const batch of batches.values()) bake(batch);
  bake(decor);
  const ring = mesh(
    root,
    new T.CylinderGeometry(1, 1, 9, 100, 1, true),
    new T.MeshBasicMaterial({
      color: 0xfe548a,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
      side: T.DoubleSide,
    }),
    0,
    4.4,
    0,
  );
  const edge = mesh(
    root,
    new T.CylinderGeometry(1, 1, 0.17, 100, 1, true),
    new T.MeshBasicMaterial({ color: 0xff2e67, side: T.DoubleSide }),
    0,
    0.09,
    0,
  );
  const drops = loot.map(({ kind }) => {
    const g = group(root);
    box(
      g,
      { heal: 0xff425d, shield: 0x208cff, peel: 0xffc216, chick: 0x8e4bdd }[
        kind
      ],
      0,
      0,
      0,
      0.89,
      0.83,
      0.81,
      0.16,
    );
    for (let k = 0; k < 4; k++) {
      const face = group(g);
      face.rotation.y = (k * Math.PI) / 2;
      if (kind === "heal") {
        box(face, 0xffffff, 0, 0, 0.41, 0.17, 0.52, 0.027);
        box(face, 0xffffff, 0, 0, 0.41, 0.51, 0.16, 0.028);
      } else
        cylinder(face, 0xffffff, 0, 0, 0.41, 0.25, 0.25, 0.03, 6).rotation.x =
          Math.PI / 2;
    }
    return bake(g);
  });
  const dynamics = extras(root);
  root.traverse((m) => {
    if (m.isMesh && !m.material.transparent) {
      m.receiveShadow = true;
      m.castShadow = true;
    }
  });
  return {
    root,
    update(s, t, cam) {
      dynamics(s, t, cam);
      ring.scale.set(s.radius, 1, s.radius);
      edge.scale.copy(ring.scale);
      s.drops.forEach((d, i) => {
        drops[i].visible = !d.timer;
        drops[i].position.set(d.x, 0.81 + 0.16 * Math.sin(3 * t + i), d.z);
        drops[i].rotation.y = t;
      });
    },
  };
}
