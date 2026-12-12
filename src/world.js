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
import { props, TAU } from "./match.js";
export function scenery(scene) {
  const sky = mesh(
    scene,
    new T.SphereGeometry(185, 32, 16),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      vertexShader:
        "varying vec3 dir; void main(){dir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
      fragmentShader: `varying vec3 dir;
  void main(){float t=clamp(normalize(dir).y*2.45,0.,1.);
  gl_FragColor=vec4(mix(vec3(.62,.948,1.),mix(vec3(.18,.815,1.),vec3(.04,.53,.96),t),sqrt(t)),1.);}`,
    }),
    0,
    0,
    0,
  );
  sky.renderOrder = -3;
  const sea = mesh(
    scene,
    new T.PlaneGeometry(300, 300),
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
  return (t, camera) => {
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
export function island(scene) {
  const root = group(scene),
    decor = group(root);
  sand(decor, 35.3);
  cylinder(decor, 0x98da56, 0, -0.095, 0, 31, 31, 0.2, 64);
  for (let i = 0; i < 240; i++) {
    const a = i * 2.4,
      r = Math.sqrt(i / 240) * 30;
    ball(
      decor,
      i % 3 ? 0x84d04c : 0xbbe85b,
      r * Math.sin(a),
      0.006,
      r * Math.cos(a),
      0.25 + (i % 5) * 0.19,
      0.007,
      0.32,
      true,
    );
  }
  for (const o of props) {
    if (o.type === "palm") palm(decor, o.x, o.z, 1.14, 0.096);
    if (o.type === "rock") {
      ball(decor, 0x8c9ba8, o.x, 0.88, o.z, 1.94, 1.76, 1.95, true).rotation.y =
        o.x;
      tuft(decor, o.x - 1.1, o.z + 0.91, 0.71);
    }
    if (o.type === "box") crate(decor, o.x, 0, o.z, 1.21);
    shadow(root, o.r * 1.8, o.r * 1.65, o.x, o.z);
  }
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
  const drops = Array.from({ length: 8 }, (_, i) => {
    const g = group(root);
    box(g, i % 2 ? 0xff425d : 0x208cff, 0, 0, 0, 0.89, 0.83, 0.81, 0.16);
    for (let k = 0; k < 4; k++) {
      const face = group(g);
      face.rotation.y = (k * Math.PI) / 2;
      if (i % 2) {
        box(face, 0xffffff, 0, 0, 0.41, 0.17, 0.52, 0.027);
        box(face, 0xffffff, 0, 0, 0.41, 0.51, 0.16, 0.028);
      } else
        cylinder(face, 0xffffff, 0, 0, 0.41, 0.25, 0.25, 0.03, 6).rotation.x =
          Math.PI / 2;
    }
    return bake(g);
  });
  return {
    root,
    update(s, t) {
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
