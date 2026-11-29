// Verifies the derived fog range keeps the whole arena fully visible for every
// supported aspect ratio, and that nothing clips against the near/far planes.
const THREE = await import('../node_modules/three/build/three.module.js');
const S = 0.02, hx = 1280 * S / 2, hz = 720 * S / 2;
const target = new THREE.Vector3(0, 0.35, 0);
const pitch = 58 * Math.PI / 180, dir = new THREE.Vector3(0, Math.sin(pitch), Math.cos(pitch));
const pts = [];
for (const sx of [-1, 1]) for (const sz of [-1, 1]) { pts.push(new THREE.Vector3(sx*hx,0,sz*hz)); pts.push(new THREE.Vector3(sx*hx,1.2,sz*hz)); }
function solve(aspect, fov) {
  const tanV = Math.tan(fov*Math.PI/360), tanH = tanV*aspect;
  const need = (dist) => {
    const pos = target.clone().addScaledVector(dir, dist);
    const F = target.clone().sub(pos).normalize();
    const R = F.clone().cross(new THREE.Vector3(0,1,0)).normalize();
    const U = R.clone().cross(F).normalize();
    let w = 0;
    for (const p of pts) { const d = p.clone().sub(pos); const depth = d.dot(F); if (depth <= 0.01) return Infinity;
      w = Math.max(w, Math.abs(d.dot(R))/depth/tanH, Math.abs(d.dot(U))/depth/tanV); }
    return w;
  };
  let lo = 6, hi = 300;
  for (let i = 0; i < 60; i++) { const m = (lo+hi)/2; if (need(m) > 0.94) lo = m; else hi = m; }
  return hi;
}
const fovFor = (a) => (a >= 1.6 ? 46 : a >= 1.1 ? 56 : 70);
let bad = 0;
for (const [label, aspect] of [['desktop 16:9', 16/9], ['laptop 16:10', 1.6], ['tablet 4:3', 4/3], ['square', 1], ['portrait phone', 9/16]]) {
  const fov = fovFor(aspect);
  const dist = solve(aspect, fov);
  const fogNear = dist * 1.35, fogFar = dist * 2.9;
  // Furthest arena point from the camera (camera sits above/behind the arena).
  const cam = target.clone().addScaledVector(dir, dist);
  let maxD = 0;
  for (const p of pts) maxD = Math.max(maxD, p.distanceTo(cam));
  const minD = Math.min(...pts.map(p => p.distanceTo(cam)));
  const okFog = maxD < fogNear;              // EVERYTHING must be inside fogNear
  const okNear = minD > 0.5;                 // no near-plane clipping
  const okFar = maxD < 400;
  if (!okFog || !okNear || !okFar) bad++;
  console.log(`${okFog && okNear && okFar ? '✅' : '❌'} ${label.padEnd(15)} fov=${fov} dist=${dist.toFixed(1)} arena depth ${minD.toFixed(1)}..${maxD.toFixed(1)}  fogNear=${fogNear.toFixed(1)}`);
}
console.log(bad ? `\n❌ ${bad} framing problem(s)` : '\n✅ arena fully inside fog range on all aspect ratios');
process.exit(bad ? 1 : 0);
