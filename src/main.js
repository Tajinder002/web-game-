import * as T from "three";
import { avatar, ball } from "./art.js";
import { scenery, beach, island } from "./world.js";
import {
  names,
  gear,
  newRound,
  tick,
  safeControls,
  distance,
} from "./match.js";
import { props, houses, radius, clearLine } from "./map.js";
import { sight, pitchLimit } from "./aim.js";
const $ = (id) => document.getElementById(id);
const icons = {
  left: "M15 5l-7 7 7 7",
  right: "M9 5l7 7-7 7",
  plus: "M12 4v16M4 12h16",
  enter: "M13 4h6a2 2 0 012 2v12a2 2 0 01-2 2h-6M3 12h12M9 6l6 6-6 6",
  help: "M7 8a5 5 0 119 3c-1 1-4 2-4 4m0 4v.1",
  group:
    "M5 8a4 4 0 108 0 4 4 0 10-8 0M2 20v-1q0-4 7-4t7 4v1M17 5q5 3 0 6m2 4q3 1 3 5",
  bot: "M3 9q0-2 2-2h14q2 0 2 2v9q0 2-2 2H5q-2 0-2-2ZM12 7V3m-1 0h2M8 12v3m8-3v3M1 12v3m22-3v3",
  dice: "M4 3h16q1 0 1 1v16q0 1-1 1H4q-1 0-1-1V4q0-1 1-1ZM8 8h.1M16 8h.1M8 16h.1M16 16h.1M12 12h.1",
  sound: "M3 9h4l5-5v16l-5-5H3ZM16 9q3 3 0 6M19 5q6 7 0 14",
  mute: "M3 9h4l5-5v16l-5-5H3ZM17 9l5 6m-5 0 5-6",
  copy: "M9 9h12v12H9zM15 5V3H3v12h2",
};
function icon(el, key) {
  el.innerHTML =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="' +
    (["left", "right", "plus", "help"].includes(key) ? 3.6 : 2.5) +
    '" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' +
    icons[key] +
    '"/></svg>';
}
document
  .querySelectorAll("[data-icon]")
  .forEach((el) => icon(el, el.dataset.icon));
icon($("audio"), "sound");
let toastTimer;
function toast(s) {
  $("toast").textContent = s;
  $("toast").hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ($("toast").hidden = true), 4400);
}
let renderer;
try {
  renderer = new T.WebGLRenderer({
    canvas: $("world"),
    antialias: true,
    alpha: false,
  });
} catch (e) {
  toast(
    "WebGL 2 is unavailable. Enable graphics acceleration in Chrome and reload.",
  );
  throw e;
}
const scene = new T.Scene(),
  camera = new T.PerspectiveCamera(36, 1, 0.05, 220);
scene.fog = new T.Fog(0x9eefff, 30, 147);
scene.add(new T.HemisphereLight(0xfffaff, 0xffe0cf, 1.83));
const sun = new T.DirectionalLight(0xfff6de, 2.07);
sun.position.set(-6, 10, 6);
scene.add(sun);
const sky = scenery(scene),
  menuScene = beach(scene);
let skin = 0,
  playing = false,
  arena;
const models = names.map((_, i) => avatar(menuScene.root, i, true));
function choose(i) {
  skin = (i + names.length) % names.length;
  models.forEach((m, k) => (m.root.visible = k === skin));
  $("character").textContent = names[skin];
}
choose(0);
$("prev").onclick = () => choose(skin - 1);
$("next").onclick = () => choose(skin + 1);
function resize() {
  const w = innerWidth,
    h = innerHeight,
    tall = w <= h;
  renderer.setPixelRatio(
    Math.min(devicePixelRatio, 1.6, 1920 / Math.max(w, h)),
  );
  renderer.setSize(w, h, false);
  $("hud").width = w;
  $("hud").height = h;
  camera.clearViewOffset();
  camera.aspect = w / h;
  camera.fov = playing ? 62 : 36;
  if (!playing) {
    camera.position.set(0, 1.64, tall ? 14 : 8.3);
    camera.lookAt(0, 1.82, 0);
    camera.setViewOffset(w, h, tall ? 0 : w * 0.19, tall ? h * 0.25 : 0, w, h);
  }
  camera.updateProjectionMatrix();
}
addEventListener("resize", resize);
resize();
let last = performance.now();
function draw(now) {
  const t = now * 0.001,
    dt = Math.min(0.25, (now - last) * 0.001);
  last = now;
  if (!playing) {
    models[skin].root.rotation.y = 0.36 + 0.094 * Math.sin(t * 1.4);
    models[skin].animate(t, false);
    menuScene.update(t);
  } else frame(t, dt);
  sky(t, camera, playing);
  renderer.render(scene, camera);
  requestAnimationFrame(draw);
}
requestAnimationFrame(draw);

import { network, randomCode, relay } from "./net.js";
let net = null,
  hosting = true,
  roster = [],
  myId = "0",
  room = "",
  pending,
  round = null,
  commands = {},
  peers = new Map(),
  counter = 0;
let yaw = 0,
  pitch = 0,
  zoom = false,
  gun = 0,
  firing = false,
  held = {},
  pause = false,
  ending = false,
  elapsed = 0,
  packet = 0;
let sound = true,
  audio;
function beep(f, d = 0.08, v = 0.045, to = f, type = "sine") {
  if (!sound || !audio) return;
  const o = audio.createOscillator(),
    g = audio.createGain(),
    ts = audio.currentTime;
  o.type = type;
  o.frequency.setValueAtTime(f, ts);
  o.frequency.exponentialRampToValueAtTime(to, ts + d);
  g.gain.setValueAtTime(v, ts);
  g.gain.exponentialRampToValueAtTime(0.0001, ts + d);
  o.connect(g).connect(audio.destination);
  o.start();
  o.stop(ts + d);
}
addEventListener("pointerdown", (e) => {
  if (!audio) audio = new AudioContext();
  if (audio.state === "suspended") audio.resume();
  if (e.target.closest("button")) beep(480, 0.09, 0.055, 830);
});
$("audio").onclick = () => {
  sound = !sound;
  icon($("audio"), sound ? "sound" : "mute");
};
function page(id) {
  for (const el of $("panel").children) el.hidden = el.id !== id;
  $("choose").hidden = id !== "menu";
}
function modal(id = "") {
  $("shade").hidden = !id;
  for (const el of $("shade").children) el.hidden = id !== el.id;
}
$("help").onclick = () => modal("instructions");
$("got").onclick = () => modal(pause ? "paused" : "");
$("how").onclick = () => modal("instructions");
$("dice").onclick = () => {
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  $("nick").value =
    pick(["Disco", "Spicy", "Goofy", "Turbo", "Lord", "Chilli"]) +
    pick(["Egg", "Nugget", "Waffle", "Beak", "Pickle", "Paneer"]);
};
function profile(name, index, id) {
  return {
    name:
      String(name || "")
        .trim()
        .slice(0, 15) || "Nugget",
    skin: Number.isInteger(index) && names[index] ? index : 0,
    id,
  };
}
function self() {
  return profile($("nick").value, skin, "0");
}
function row(parent, left, right) {
  const r = document.createElement("div");
  r.className = "row";
  for (const text of [left, right]) {
    const el = document.createElement("span");
    el.textContent = text;
    r.append(el);
  }
  parent.append(r);
}
function home() {
  playing = false;
  ending = false;
  pause = false;
  round = null;
  held = {};
  firing = false;
  zoom = false;
  modal();
  document.exitPointerLock?.();
  if (arena) arena.root.visible = false;
  menuScene.root.visible = true;
  $("home").hidden = false;
  $("tools").hidden = false;
  $("game").hidden = true;
  resize();
}
function leave(msg) {
  clearTimeout(pending);
  net?.close();
  net = null;
  peers.clear();
  roster = [];
  hosting = true;
  myId = "0";
  room = "";
  home();
  page("menu");
  if (msg) toast(msg);
}
document
  .querySelectorAll(".back")
  .forEach((btn) => (btn.onclick = () => leave()));
function showLobby() {
  clearTimeout(pending);
  if (playing) home();
  page("lobby");
  $("roomCode").textContent = room;
  $("members").replaceChildren();
  for (const p of roster)
    row(
      $("members"),
      p.name + (p.id === myId ? " (you)" : ""),
      p.id === "0" ? "Host" : names[p.skin],
    );
  $("fillLabel").hidden = $("start").hidden = !hosting;
  const enough = roster.length > 1 || $("fill").checked;
  $("start").disabled = !enough;
  $("waiting").textContent = hosting
    ? enough
      ? ""
      : "Invite a friend or add bots."
    : "Waiting for the host to start…";
}
function updateLobby() {
  showLobby();
  for (const [key, id] of peers) net.send(key, { kind: "lobby", roster, id });
}
$("fill").onchange = updateLobby;
$("copy").onclick = async () => {
  try {
    await navigator.clipboard.writeText(room);
    toast("Room code copied!");
  } catch {
    toast("Share this code with friends — " + room);
  }
};
$("join").onclick = () => {
  page("joinPage");
  $("code").focus();
};
$("code").onkeydown = (e) => {
  if (e.key === "Enter") $("connect").click();
};
$("connect").onclick = () => {
  const code = $("code").value.toUpperCase().trim();
  if (!/^[A-Z0-9]{6}$/.test(code))
    return toast("Enter the six-character room code.");
  connect(false, code);
};
$("create").onclick = () => connect(true, randomCode());
function connect(host, code) {
  hosting = host;
  room = code;
  roster = [self()];
  myId = "0";
  $("wait").textContent = relay
    ? "Connecting to the local room server…"
    : "Keep this tab open during the match.";
  $("toast").hidden = true;
  page("loading");
  pending = setTimeout(
    () =>
      leave("Connection timed out. Try again or use the same Wi-Fi server."),
    18000,
  );
  net = network(code, host, {
    ready: showLobby,
    fail: leave,
    join(key) {
      if (!host) net.send("host", { kind: "hello", ...self() });
    },
    leave(key) {
      if (!host) return leave("The host left the room.");
      const id = peers.get(key);
      if (!id) return;
      peers.delete(key);
      roster = roster.filter((p) => p.id !== id);
      delete commands[id];
      if (!playing) updateLobby();
      else if (!round.over) {
        const p = round.players.find((p) => p.id === id);
        if (p) p.hp = 0;
        toast("A player left the match.");
      }
    },
    data(key, m) {
      if (!m || typeof m !== "object") return;
      if (host) {
        if (m.kind === "hello" && !peers.has(key)) {
          if (playing || roster.length >= 8) {
            net.send(key, { kind: "busy" });
            return;
          }
          const id = String(++counter);
          peers.set(key, id);
          roster.push(profile(m.name, m.skin, id));
          updateLobby();
        } else if (m.kind === "move" && peers.has(key) && playing && m.input)
          commands[peers.get(key)] = safeControls(m.input);
      } else if (m.kind === "lobby") {
        roster = m.roster;
        myId = m.id;
        showLobby();
      } else if (m.kind === "busy") leave("Room full or match in progress.");
      else if (m.kind === "start") begin(m.state);
      else if (m.kind === "state" && playing) {
        round = m.state;
        if (round.over && !ending) finish();
      }
    },
  });
}
function broadcast(kind) {
  if (!net || !hosting) return;
  for (const key of peers.keys()) net.send(key, { kind, state: round });
}
$("start").onclick = () => {
  if (hosting) {
    begin(newRound(roster, $("fill").checked));
    broadcast("start");
  }
};
$("solo").onclick = () => {
  roster = [self()];
  begin(newRound(roster, true));
};
$("again").onclick = () => {
  if (!net) $("solo").click();
  else if (hosting) updateLobby();
  else showLobby();
};
const mine = () => round.players.find((p) => p.id === myId);
function begin(state) {
  if (!arena) arena = island(scene);
  round = state;
  playing = true;
  ending = pause = false;
  gun = 0;
  yaw = mine().a;
  pitch = -0.085;
  commands = {};
  held = {};
  firing = false;
  zoom = false;
  elapsed = packet = 0;
  modal();
  $("home").hidden = $("tools").hidden = true;
  $("game").hidden = false;
  $("toast").hidden = true;
  $("notice").textContent = "";
  menuScene.root.visible = false;
  arena.root.visible = true;
  prepare();
  resize();
  last = performance.now();
  if (hosting) lock();
}
function finish() {
  ending = true;
  pause = false;
  document.exitPointerLock?.();
  const won = mine().hp > 0;
  $("outcome").textContent = won
    ? "Winner Winner!"
    : round.winner
      ? "You got scrambled!"
      : "Eggs-aequo!";
  $("win").textContent = round.winner
    ? round.winner + " rules the roost!"
    : "The ring got everyone. Draw!";
  $("leaderboard").replaceChildren();
  for (const p of [...round.players].sort(
    (a, b) => Number(!!b.hp) - Number(!!a.hp) || b.kills - a.kills,
  )) {
    row(
      $("leaderboard"),
      p.name + (p.id === myId ? " (you)" : ""),
      p.kills + " KO",
    );
  }
  $("again").textContent = net ? "Back to Room" : "Play Again";
  modal("result");
  beep(won ? 430 : 255, 0.56, 0.12, won ? 970 : 95);
}
// Chromium can report the pointer warp as a large movement before capture.
let locking = false;
function lock() {
  const surface = $("world");
  if (document.pointerLockElement || locking || !surface.requestPointerLock)
    return;
  locking = true;
  try {
    surface.requestPointerLock()?.catch(() => {
      locking = false;
    });
  } catch {
    locking = false;
  }
}
document.addEventListener("pointerlockerror", () => {
  locking = false;
});
function openPause() {
  if (!playing || ending || pause) return;
  pause = true;
  firing = false;
  zoom = false;
  held = {};
  document.exitPointerLock?.();
  $("pauseText").textContent = net
    ? "The online match continues while this menu is open."
    : "Your bot match is paused.";
  modal("paused");
}
$("resume").onclick = () => {
  pause = false;
  modal();
  lock();
};
document.addEventListener("pointerlockchange", () => {
  locking = false;
  if (!document.pointerLockElement) openPause();
});
addEventListener("keydown", (e) => {
  if (e.code === "Escape") {
    if (!$("instructions").hidden) $("got").click();
    else if (playing && !ending) {
      if (pause) $("resume").click();
      else openPause();
    } else if (!playing && $("menu").hidden) leave();
    return;
  }
  if (!playing || ending || pause) return;
  if (e.code === "Space") e.preventDefault();
  held[e.code] = true;
  if (/^Digit[123]$/.test(e.code)) gun = Number(e.code.at(-1)) - 1;
});
addEventListener("keyup", (e) => (held[e.code] = false));
addEventListener("blur", () => {
  held = {};
  firing = false;
  zoom = false;
  if (!net) openPause();
});
$("world").oncontextmenu = (e) => e.preventDefault();
$("world").onpointerdown = (e) => {
  if (!playing || pause || ending) return;
  if (e.button === 0 || e.button === 2) lock();
  if (e.button === 0) firing = true;
  if (e.button === 2) zoom = true;
};
addEventListener("pointerup", (e) => {
  if (e.button === 0) firing = false;
  if (e.button === 2) zoom = false;
});
addEventListener("mousemove", (e) => {
  if (
    playing &&
    !pause &&
    !ending &&
    !locking &&
    (document.pointerLockElement || firing || zoom)
  ) {
    const scale = zoom ? 0.00167 : 0.00345;
    yaw -= e.movementX * scale;
    pitch = pitchLimit(pitch - e.movementY * scale);
  }
});
function controls(dt) {
  if (pause) return { a: yaw, pitch, gun };
  const key = (k) => Number(!!held[k]);
  yaw += (key("ArrowLeft") - key("ArrowRight")) * dt * 2.65;
  pitch = pitchLimit(
    pitch + (key("ArrowUp") - key("ArrowDown")) * dt * (zoom ? 0.62 : 1.44),
  );
  const f = key("KeyW") - key("KeyS"),
    r = key("KeyD") - key("KeyA");
  return {
    x: Math.sin(yaw) * f - Math.cos(yaw) * r,
    z: Math.cos(yaw) * f + Math.sin(yaw) * r,
    a: yaw,
    pitch,
    zoom,
    fire: firing || !!held.KeyF,
    quack: !!held.KeyQ,
    jump: !!held.Space,
    run: !!(held.ShiftLeft || held.ShiftRight),
    reload: !!held.KeyR,
    gun,
  };
}
function frame(t, dt) {
  if (ending || (pause && !net)) return;
  const input = controls(dt);
  packet += dt;
  if (hosting) {
    commands[myId] = input;
    elapsed += dt;
    while (elapsed >= 1 / 60) {
      tick(round, commands, 1 / 60);
      elapsed -= 1 / 60;
    }
    if (packet >= 0.05 || round.over) {
      broadcast("state");
      packet = 0;
    }
    if (round.over) finish();
  } else if (packet >= 1 / 30) {
    net.send("host", { kind: "move", input });
    packet = 0;
  }
  paint(t, dt);
}

const ctx = $("hud").getContext("2d"),
  units = [],
  bullets = [],
  particles = [];
let lastEvent = 0,
  feed = "",
  feedEnd = 0,
  followId;
function prepare() {
  for (const m of units) arena.root.remove(m.root);
  units.length = 0;
  particles.length = 0;
  lastEvent = 0;
  feedEnd = 0;
  followId = myId;
  for (const p of round.players) {
    const m = avatar(arena.root, p.skin);
    m.root.position.set(p.x, 0, p.z);
    units.push(m);
  }
}
const pos = new T.Vector3();
function project(x, y, z) {
  pos.set(x, y, z).project(camera);
  if (pos.z > 1 || pos.z < 0) return null;
  return [((pos.x + 1) * innerWidth) / 2, ((1 - pos.y) * innerHeight) / 2];
}
function paint(t, dt) {
  const me = mine(),
    alive = round.players.filter((p) => p.hp),
    target = me.hp
      ? me
      : alive.find((p) => p.id === followId) || alive[0] || me;
  followId = target.id;
  const a = me.hp ? yaw : target.a;
  const blend = hosting ? 1 : 1 - Math.exp(-dt * 27);
  arena.update(round, t);
  round.players.forEach((p, i) => {
    const m = units[i];
    m.root.visible = !!p.hp;
    m.root.position.x += (p.x - m.root.position.x) * blend;
    m.root.position.z += (p.z - m.root.position.z) * blend;
    m.root.rotation.y = p === me ? yaw : p.a;
    m.equip(p.gun);
    m.animate(
      t,
      p.moving,
      p.y,
      p.emote > 0,
      p.hit > 0,
      p === me ? pitch : p.pitch,
      p === me ? zoom : p.zoom,
      distance(target, p) > (zoom ? 54 : 32),
    );
  });
  const focus = units[round.players.indexOf(target)].root.position;
  const cam = sight(
    { ...target, x: focus.x, z: focus.z },
    alive,
    a,
    me.hp ? pitch : target.pitch,
    me.hp ? zoom : target.zoom,
  );
  if (cam.hide) units[round.players.indexOf(target)].root.visible = false;
  const fov = (me.hp ? zoom : target.zoom) ? 36 : 65;
  camera.fov += (fov - camera.fov) * (1 - Math.exp(-23 * dt));
  camera.updateProjectionMatrix();
  const { origin: o, dir: v } = cam;
  camera.position.set(o.x, o.y, o.z);
  camera.lookAt(o.x + v.x, o.y + v.y, o.z + v.z);
  camera.updateMatrixWorld();
  while (bullets.length < round.shots.length) {
    const b = ball(
      arena.root,
      new T.MeshBasicMaterial({ color: 0xffee82 }),
      0,
      0,
      0,
      0.147,
      0.147,
      0.31,
    );
    bullets.push(b);
  }
  bullets.forEach((m, i) => {
    const b = round.shots[i];
    m.visible = !!b;
    if (b) {
      m.position.set(b.x, b.y, b.z);
      m.lookAt(b.x + b.vx, b.y + b.vy, b.z + b.vz);
      m.material.color.set(gear[b.gun].color);
    }
  });
  for (const e of round.events) {
    if (e.i <= lastEvent) continue;
    lastEvent = e.i;
    const near = distance(e, target) < 17;
    if (e.type === "fire") {
      if (near) beep([615, 990, 271][e.text], 0.105, 0.042, 110, "triangle");
      continue;
    }
    if (e.type === "poof") {
      feed = e.text;
      feedEnd = t + 2.9;
      if (near) beep(455, 0.31, 0.065, 79, "triangle");
      for (let j = 0; j < 24; j++)
        particles.push({
          ...e,
          y: 1.2,
          dx: Math.random() * 6 - 3,
          dz: Math.random() * 6 - 3,
          dy: Math.random() * 5 + 2,
          age: 0,
        });
    } else {
      if (e.type === "hit" && near) beep(147, 0.1, 0.04, 65, "square");
      if (e.type === "quack" && near) {
        beep(345, 0.24, 0.085, 540, "sawtooth");
        setTimeout(() => beep(411, 0.23, 0.074, 262, "sawtooth"), 162);
      }
      if (e.type === "pickup" && near) beep(540, 0.24, 0.061, 1030);
      particles.push({ ...e, y: e.y + 2.5, age: 0 });
    }
  }
  const w = innerWidth,
    h = innerHeight,
    u = Math.min(w / 1100, h / 640, 1.55);
  ctx.clearRect(0, 0, w, h);
  function panel(x, y, width, height, color = "#102342dc", r = 15 * u) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(x, y, width, height, r);
    ctx.fill();
  }
  function label(str, x, y, size = 18, color = "white", align = "center") {
    ctx.textAlign = align;
    ctx.font = size * u + "px pop";
    ctx.fillStyle = color;
    ctx.lineWidth = 4 * u;
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#0f2240";
    ctx.strokeText(str, x, y);
    ctx.fillText(str, x, y);
  }
  const aimed = cam.aimed;
  for (const p of alive) {
    if (
      p === target ||
      distance(p, target) > 38 ||
      !clearLine(o, { x: p.x, z: p.z, y: p.y + 1.8 })
    )
      continue;
    const proj = project(p.x, p.y + 2.78, p.z);
    if (!proj) continue;
    const [x, y] = proj;
    label(p.name, x, y - 9 * u, 15);
    panel(x - 24 * u, y - 5 * u, 48 * u, 6 * u, "#0d2347");
    panel(x - 23 * u, y - 4 * u, (46 * u * p.hp) / 100, 4 * u, "#ff547c");
  }
  for (let i = particles.length - 1; i >= 0; i--) {
    const f = particles[i];
    f.age += dt;
    if (f.age > 0.86) {
      particles.splice(i, 1);
      continue;
    }
    const age = f.age,
      d = f.type === "poof";
    const loc = project(
      f.x + (f.dx || 0) * age,
      f.y + (d ? age * (f.dy - 6 * age) : age * 2),
      f.z + (f.dz || 0) * age,
    );
    if (!loc) continue;
    const [x, y] = loc;
    if (d) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(age * 7 + i);
      panel(-3 * u, -7 * u, 6 * u, 14 * u, i % 3 ? "#fff" : "#ffb400");
      ctx.restore();
    } else label(f.text, x, y, 24, f.type === "hit" ? "#ffbd38" : "#fcfa75");
  }
  if (me.hp) {
    ctx.save();
    ctx.translate(w / 2, h / 2);
    if (zoom) {
      ctx.beginPath();
      ctx.arc(0, 0, 21 * u, 0, 2 * Math.PI);
      ctx.lineWidth = 1.75 * u;
      ctx.strokeStyle = "#102443ba";
      ctx.stroke();
    }
    ctx.shadowColor = "#102342";
    ctx.shadowBlur = 5;
    for (let i = 0; i < 4; i++) {
      ctx.rotate(Math.PI / 2);
      panel(-1.8 * u, 6 * u, 3.6 * u, 9 * u, aimed ? "#ff305c" : "#fff");
    }
    panel(-1.8 * u, -1.8 * u, 3.6 * u, 3.6 * u, "#fff");
    ctx.restore();
  }
  const outside = Math.hypot(target.x, target.z) > round.radius;
  if (outside || me.hit) {
    const v = ctx.createRadialGradient(
      w / 2,
      h / 2,
      h * 0.24,
      w / 2,
      h / 2,
      w * 0.54,
    );
    v.addColorStop(0, "transparent");
    v.addColorStop(1, "#ff174f9e");
    ctx.fillStyle = v;
    ctx.fillRect(0, 0, w, h);
  }
  // North-up radar with a heading marker.
  ctx.save();
  ctx.scale(u, u);
  const scale = 64 / radius;
  const radar = (x, z, r, color) => {
    ctx.beginPath();
    ctx.fillStyle = color;
    ctx.arc(89 + x * scale, 89 + z * scale, r, 0, Math.PI * 2);
    ctx.fill();
  };
  radar(0, 0, 72, "#102444");
  radar(0, 0, 68, "#e55487");
  radar(0, 0, round.radius * scale, "#4f9b64");
  for (const o of props) radar(o.x, o.z, o.r * scale, "#335761");
  ctx.fillStyle = "#738998";
  ctx.fillRect(86, 36, 6, 106);
  ctx.fillRect(36, 86, 106, 6);
  for (const g of houses) {
    ctx.fillStyle = "#ffdaa4";
    ctx.fillRect(
      89 + (g.x - g.w / 2) * scale,
      89 + (g.z - g.d / 2) * scale,
      g.w * scale,
      g.d * scale,
    );
  }
  for (const p of alive) if (p !== target) radar(p.x, p.z, 3.55, "#ff5252");
  ctx.translate(89 + target.x * scale, 89 + target.z * scale);
  ctx.rotate(-a);
  ctx.beginPath();
  ctx.moveTo(0, 9);
  ctx.lineTo(-6, -6);
  ctx.lineTo(0, -3);
  ctx.lineTo(6, -6);
  ctx.closePath();
  ctx.fillStyle = "#ffed4c";
  ctx.strokeStyle = "#101f39";
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fill();
  ctx.restore();
  const bottom = h - 59 * u;
  panel(22 * u, bottom - 61 * u, 235 * u, 61 * u);
  label(
    Math.ceil(target.hp) + " HP",
    38 * u,
    bottom - 34 * u,
    20,
    "white",
    "left",
  );
  label(
    target.shield + " Shield",
    241 * u,
    bottom - 34 * u,
    17,
    "#77e6ff",
    "right",
  );
  panel(38 * u, bottom - 23 * u, 202 * u, 11 * u, "#081831");
  panel(38 * u, bottom - 23 * u, 2.02 * target.hp * u, 11 * u, "#67ec79");
  panel(w - 259 * u, bottom - 61 * u, 237 * u, 61 * u);
  const g = gear[target.gun];
  label(
    target.gun + 1 + "   " + g.name,
    w - 240 * u,
    bottom - 35 * u,
    21,
    "#ffda44",
    "left",
  );
  label(
    target.reload
      ? "Reloading…"
      : target.ammo[target.gun] + " / " + g.capacity + "    [R] Reload",
    w - 240 * u,
    bottom - 12 * u,
    16,
    "#fff",
    "left",
  );
  if (t < feedEnd) label(feed, w / 2, 96 * u, 18, "#fff4b2");
  $("stats").textContent =
    alive.length +
    " Alive    •    " +
    me.kills +
    " KO    •    " +
    (round.t < 18
      ? "Ring in " + Math.ceil(18 - Math.max(0, round.t)) + "s"
      : "Ring closing");
  $("notice").textContent =
    round.t < 0
      ? "Get ready… " + Math.ceil(-round.t)
      : !me.hp
        ? "Spectating " + target.name
        : outside
          ? "Get inside the ring!"
          : !document.pointerLockElement && !firing && !zoom
            ? "Click to aim"
            : round.t < 1
              ? "Go!"
              : "";
}
