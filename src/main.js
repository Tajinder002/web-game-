import { soundscape } from "./audio.js";
import {
  snapshot,
  guestSync,
  remoteInput,
  expireInputs,
  readyForUpdate,
} from "./sync.js";
import {
  settings,
  modes,
  teams,
  sameTeam,
  exit,
  items,
  hint,
  count,
} from "./rules.js";
import * as T from "three";
import { avatar, ball, hands } from "./art.js";
import { scenery, beach, island } from "./world.js";
import { names, gear, newRound, tick, distance } from "./match.js";
import {
  props,
  houses,
  radius,
  clearLine,
  loopRadius,
  roadLength,
  riverHalfWidth,
  bridges,
} from "./map.js";
import { sight, pitchLimit } from "./aim.js";
const $ = (id) => document.getElementById(id);
const icons = {
  settings: "M3 6h10m4 0h4M3 12h4m4 0h10M3 18h10m4 0h4M14 4v4M9 10v4m6 2v4",
  full: "M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5",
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
const skyLight = new T.HemisphereLight(0xfffaff, 0xffe0cf, 1.83);
scene.add(skyLight);
const sun = new T.DirectionalLight(0xfff6de, 2.07);
sun.position.set(-6, 10, 6);
scene.add(sun, sun.target, camera);
const fp = hands(camera);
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
let safeBottom = 14;
function resize() {
  const w = innerWidth,
    h = innerHeight,
    tall = w <= h;
  renderer.setPixelRatio(
    Math.min(
      devicePixelRatio,
      [0.8, 1.25, 1.6, 2][$("quality").selectedIndex],
      [980, 1600, 1920, 2560][$("quality").selectedIndex] / Math.max(w, h),
    ),
  );
  renderer.setSize(w, h, false);
  $("hud").width = w;
  $("hud").height = h;
  safeBottom = Math.max(
    14,
    parseFloat(getComputedStyle($("touch")).paddingBottom) || 0,
  );
  camera.clearViewOffset();
  camera.aspect = w / h;
  camera.fov = playing ? 62 : 36;
  if (!playing || ending) {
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
  if (!playing || ending) {
    models[skin].root.rotation.y = 0.36 + 0.094 * Math.sin(t * 1.4);
    const model = ending ? models.find((m) => m.root.visible) : models[skin];
    model.animate(t, false, 0, ending);
    if (ending) model.root.rotation.y = t * 2;
    menuScene.update(t);
  } else frame(t, dt);
  const active = playing && !ending,
    weather = active ? round.rules.weather : "sun";
  const night =
    weather === "night"
      ? 1
      : weather === "cycle"
        ? 0.5 - 0.5 * Math.cos(Math.max(0, round.t) * 0.096)
        : 0;
  const rain = weather === "rain";
  skyLight.intensity = 1.83 - 0.79 * night;
  skyLight.color.set(0xfffaff).lerp(new T.Color(0x89a9ed), night);
  const focus = active ? camera.position : new T.Vector3();
  sun.target.position.copy(focus);
  sun.position.copy(focus).add(new T.Vector3(-18, 30, 18));
  sun.intensity = rain ? 1.24 : 2.07 - night * 1.06;
  sun.color.set(0xfff6de).lerp(new T.Color(0x98befd), night);
  scene.fog.color
    .set(rain ? 0xabc5d0 : 0x9eefff)
    .lerp(new T.Color(0x162d63), night);
  scene.fog.far = active ? (rain ? 85 : 175) : 147;
  sky(t, camera, active, night, rain);
  const owner = active && mine();
  fp(
    active &&
      first &&
      owner.hp > 0 &&
      !owner.air &&
      owner.ride < 0 &&
      !owner.down &&
      !owner.chick,
    gun,
    t,
    owner,
    zoom,
  );
  renderer.render(scene, camera);
  requestAnimationFrame(draw);
}
requestAnimationFrame(draw);

import { network, randomCode, relay } from "./net.js";
let sync, matchId, updateNo, sent;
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
  audio,
  master,
  fx;
let flareTime = -Infinity,
  flareGun = 0;
function fireFeedback(index) {
  flareTime = performance.now();
  flareGun = Number(index);
  if (sound && !pause) fx?.pop(index);
}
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
  o.connect(g).connect(master);
  o.start();
  o.stop(ts + d);
}
function enableAudio() {
  if (!window.AudioContext) return;
  if (!audio) {
    audio = new AudioContext({ latencyHint: "interactive" });
    master = audio.createGain();
    const limiter = audio.createDynamicsCompressor();
    limiter.threshold.value = -10;
    limiter.ratio.value = 6;
    limiter.knee.value = 6;
    master.connect(limiter).connect(audio.destination);
    fx = soundscape(audio, master);
  }
  if (audio.state === "suspended") audio.resume().catch(() => {});
}
addEventListener("keydown", enableAudio);
addEventListener("pointerdown", (e) => {
  enableAudio();
  if (e.target.closest("button") && !e.target.closest("#touch,#audio"))
    beep(480, 0.09, 0.045, 830);
});
$("audio").onclick = () => {
  sound = !sound;
  if (!sound) fx?.stop();
  if (master)
    master.gain.setTargetAtTime(sound ? 1 : 0, audio.currentTime, 0.012);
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
function profile(name, index, id, hat = 0) {
  return {
    hat: [0, 1, 2, 3].includes(hat) ? hat : 0,
    name:
      String(name || "")
        .trim()
        .slice(0, 15) || "Nugget",
    skin: Number.isInteger(index) && names[index] ? index : 0,
    id,
  };
}
function self() {
  return profile($("nick").value, skin, "0", $("hat").selectedIndex);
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
  fx?.stop();
  playing = false;
  ending = false;
  $("shade").classList.remove("celebrate");
  $("logo").hidden = false;
  choose(skin);
  models[skin].hat($("hat").selectedIndex);
  $("pack").hidden = $("board").hidden = true;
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
  const opts = hosting ? rules : remoteRules || rules;
  modeButton("lobbyMode", opts, hosting);
  $("lobbyMode").disabled = !hosting;
  for (const [i, p] of roster.entries())
    row(
      $("members"),
      p.name + (p.id === myId ? " (you)" : ""),
      opts.teams ? teams[i % 2] : p.id === "0" ? "Host" : names[p.skin],
    );
  $("fillLabel").hidden = $("start").hidden = !hosting;
  const enough =
    roster.length <= opts.capacity &&
    ($("fill").checked ||
      (opts.mode === "royale" || opts.tdm
        ? roster.length >= 2
        : roster.length === opts.capacity));
  $("start").disabled = !enough;
  $("waiting").textContent = hosting
    ? enough
      ? ""
      : "Invite more friends or fill with bots."
    : "Waiting for the host to start…";
}
function updateLobby() {
  showLobby();
  for (const [key, id] of peers)
    net.send(key, { kind: "lobby", roster, id, rules });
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
  $("code").blur();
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
    ? "Connecting to the game server…"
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
        if (p) {
          exit(round, p);
          p.left = true;
          p.hp = 0;
          p.down = 0;
        }
        toast("A player left the match.");
      }
    },
    data(key, m) {
      if (!m || typeof m !== "object") return;
      if (m.kind === "ping") {
        net.send(key, { kind: "pong", ts: m.ts });
        return;
      }
      if (m.kind === "pong") {
        ping = Math.max(0, Math.round(performance.now() - m.ts));
        return;
      }
      if (relay && key === "server" && m.kind === "retry") {
        showLobby();
        toast("Players changed. Check the room and start again.");
        return;
      }
      if (host && !(relay && key === "server")) {
        if (m.kind === "hello" && !peers.has(key)) {
          if (playing || roster.length >= rules.capacity) {
            net.send(key, { kind: "busy" });
            return;
          }
          const id = String(++counter);
          peers.set(key, id);
          roster.push(profile(m.name, m.skin, id, m.hat));
          updateLobby();
        } else if (
          m.kind === "move" &&
          peers.has(key) &&
          playing &&
          m.input &&
          m.matchId === matchId
        )
          commands[peers.get(key)] = remoteInput(m, performance.now());
      } else if (m.kind === "lobby") {
        roster = m.roster;
        remoteRules = m.rules;
        myId = m.id;
        showLobby();
      } else if (m.kind === "busy") leave("Room full or match in progress.");
      else if (m.kind === "start") {
        matchId = m.matchId;
        begin(m.state);
      } else if (
        m.kind === "state" &&
        playing &&
        !ending &&
        m.matchId === matchId
      ) {
        round = m.final ? m.state : sync.receive(round, m);
        if (round.over && !ending) finish();
      }
    },
  });
}
function broadcast(kind) {
  if (!net || !hosting) return;
  if (!peers.size) return;
  const now = performance.now();
  const final = round.over,
    full = kind === "start" || final;
  const keys = [];
  for (const [key, id] of peers) {
    if (full || readyForUpdate(sent.get(key), commands[id]?.seen || 0, now))
      keys.push(key);
  }
  if (!keys.length) return;
  const n = ++updateNo;
  if (
    net.send(keys, {
      kind,
      matchId,
      n,
      final,
      state: full ? round : snapshot(round),
    })
  ) {
    for (const key of keys) sent.set(key, { n, time: now });
  }
}
$("start").onclick = () => {
  if (hosting && relay && net) {
    $("start").disabled = true;
    net.send("server", {
      kind: "launch",
      roster,
      rules,
      fill: $("fill").checked,
    });
  } else if (hosting) {
    begin(newRound(roster, $("fill").checked, rules));
    broadcast("start");
  }
};
$("solo").onclick = () => {
  roster = [self()];
  begin(newRound(roster, true, rules));
};
$("again").onclick = () => {
  if (!net) $("solo").click();
  else if (hosting) updateLobby();
  else showLobby();
};
const mine = () => round.players.find((p) => p.id === myId);
function begin(state) {
  fx?.stop();
  if (!arena) arena = island(scene);
  round = state;
  flareTime = -Infinity;
  if (hosting && !(relay && net)) {
    matchId = randomCode();
    updateNo = 0;
    sent = new Map();
    sync = null;
  } else
    sync = guestSync(round, myId, (type, text) => {
      if (type === "fire") fireFeedback(text);
      if (type === "quack") honkSound();
    });
  $("shade").classList.remove("celebrate");
  $("pack").hidden = $("board").hidden = true;
  jumpPending = false;
  press = hop = lastLife = 0;
  first = false;
  seq = 0;
  action = "";
  news = [];
  ping = null;
  stickX = stickY = 0;
  $("guide").textContent = round.rules.plane
    ? "Space • Jump from plane　 WASD • Steer　 Shift • Fast descent"
    : "WASD Move　 •　 E Use　 •　 V View　 •　 I Bag　 •　 Tab Scores　 •　 Esc Menu";
  playing = true;
  ending = pause = false;
  gun = 0;
  yaw = round.rules.plane ? Math.PI : mine().a;
  pitch = round.rules.plane ? -0.36 : -0.085;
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
  resetTouch();
  menuScene.root.visible = false;
  arena.root.visible = true;
  prepare();
  resize();
  last = performance.now();
  if (hosting) lock();
}
function finish() {
  fx?.stop();
  ending = true;
  pause = false;
  document.exitPointerLock?.();
  const won = round.rules.teams
    ? mine().team === round.winningTeam
    : mine().hp > 0;
  $("game").hidden = true;
  arena.root.visible = false;
  menuScene.root.visible = true;
  const champion =
    round.players.find((p) =>
      round.rules.teams ? p.team === round.winningTeam : p.hp,
    ) || mine();
  models.forEach((m, i) => {
    m.root.visible = i === champion.skin;
    if (m.root.visible) m.hat(champion.hat);
  });
  $("shade").classList.add("celebrate");
  resize();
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
let locking = false,
  firstLockedMove = false;
function lock() {
  if ($("mobile").checked) return;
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
  fx?.stop();
  if (!playing || ending || pause) return;
  resetTouch();
  pause = true;
  $("pack").hidden = $("board").hidden = true;
  stickX = stickY = 0;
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
  firstLockedMove = !!document.pointerLockElement;
  if (!document.pointerLockElement && $("pack").hidden) openPause();
});
addEventListener("keydown", (e) => {
  if (e.code === "Escape") {
    if (!$("preferences").hidden) $("save").click();
    else if (!$("setup").hidden) $("apply").click();
    else if (!$("pack").hidden) keyAction("KeyI");
    else if (!$("instructions").hidden) $("got").click();
    else if (playing && !ending) {
      if (pause) $("resume").click();
      else openPause();
    } else if (!playing && $("menu").hidden) leave();
    return;
  }
  if (!playing || ending || pause) return;
  if (["Space", "Tab"].includes(e.code)) e.preventDefault();
  if (!e.repeat) keyAction(e.code);
  held[e.code] = true;
  if (/^Digit[123]$/.test(e.code)) gun = Number(e.code.at(-1)) - 1;
});
addEventListener("keyup", (e) => {
  held[e.code] = false;
  if (e.code === "Tab") $("board").hidden = true;
});
addEventListener("blur", () => {
  held = {};
  firing = false;
  zoom = false;
  if (!net) openPause();
});
$("world").oncontextmenu = (e) => e.preventDefault();
// Pointer events only announce the first pressed and last released mouse
// button. Mouse events also announce left-click while right-click stays held.
$("world").onmousedown = (e) => {
  if (
    !playing ||
    pause ||
    ending ||
    !$("pack").hidden ||
    e.sourceCapabilities?.firesTouchEvents
  )
    return;
  if (e.button === 0 || e.button === 2) lock();
  if (e.button === 0) {
    firing = true;
    keyAction("KeyF");
  }
  if (e.button === 2) zoom = true;
};
addEventListener("mouseup", (e) => {
  if (e.sourceCapabilities?.firesTouchEvents) return;
  if (e.button === 0) firing = false;
  if (e.button === 2) zoom = false;
});
$("world").onpointerdown = (e) => {
  if (
    e.pointerType === "mouse" ||
    !playing ||
    pause ||
    ending ||
    !$("pack").hidden
  )
    return;
  e.preventDefault();
  startLook(e);
};
addEventListener("mousemove", (e) => {
  if (
    playing &&
    !pause &&
    !ending &&
    !locking &&
    (document.pointerLockElement || firing || zoom)
  ) {
    if (firstLockedMove) {
      firstLockedMove = false;
      // Ignore Chromium warping the cursor to the window center on capture.
      if (
        Math.abs(Math.abs(e.movementX) - innerWidth / 2) <= 1 &&
        Math.abs(Math.abs(e.movementY) - innerHeight / 2) <= 1
      )
        return;
    }
    const scale = ((zoom ? 0.00167 : 0.00345) * $("sensitivity").value) / 100;
    yaw -= e.movementX * scale;
    pitch = pitchLimit(pitch - e.movementY * scale);
  }
});
let press = 0,
  hop = 0,
  lastLife = 0,
  jumpPending = false,
  first = false,
  seq = 0,
  action = "",
  stickX = 0,
  stickY = 0,
  remoteRules,
  ping,
  prevPing = 0,
  frameCount = 0,
  fps = 0,
  fpsTime = 0,
  news = [],
  touchLook = null;
let rules = readRules();
function readRules() {
  return settings({
    mode: $("mode").value,
    difficulty: +$("difficulty").value,
    weather: $("weather").value,
    plane: $("plane").checked,
    giant: $("giant").checked,
    target: +$("goal").value,
  });
}
function modeButton(id, r, change) {
  $(id).replaceChildren(document.createTextNode(modes[r.mode][0]));
  const tag = document.createElement("span");
  tag.textContent = change ? "Match setup ›" : r.capacity + " slots";
  $(id).append(tag);
}
function describe() {
  const r = readRules();
  $("description").textContent = r.tdm
    ? "Two teams race to the KO target. Respawn in 4 seconds. Three-minute limit."
    : r.mode === "royale"
      ? "Up to eight players. Last one inside the ring wins."
      : "Two teams. Last team standing wins. Fill spare places with bots or invite friends.";
  $("goalLabel").hidden = !r.tdm;
  $("planeLabel").hidden = r.tdm;
}
$("mode").onchange = describe;
$("configure").onclick = $("lobbyMode").onclick = () => {
  describe();
  modal("setup");
};
$("apply").onclick = () => {
  const next = readRules();
  if (roster.length > next.capacity)
    return toast("Choose a mode with room for everyone.");
  rules = next;
  modeButton("configure", rules, true);
  modal();
  if (net && hosting) updateLobby();
};
$("mobile").checked =
  matchMedia("(pointer:coarse)").matches || navigator.maxTouchPoints > 0;
if ($("mobile").checked) $("quality").selectedIndex = 0;
const prefIds = ["sensitivity", "hat", "quality", "metrics", "mobile"];
try {
  const prefs = JSON.parse(localStorage.getItem("cluck2") || "{}");
  for (const id of prefIds)
    if (id in prefs)
      $(id)[$(id).type === "checkbox" ? "checked" : "value"] = prefs[id];
} catch {}
function applyPrefs() {
  const level = $("quality").selectedIndex;
  renderer.shadowMap.enabled = level >= 2;
  renderer.shadowMap.type = T.PCFShadowMap;
  sun.castShadow = level >= 2;
  const size = level === 3 ? 2048 : 1024;
  if (sun.shadow.map && sun.shadow.mapSize.width !== size) {
    sun.shadow.map.dispose();
    sun.shadow.map = null;
  }
  sun.shadow.mapSize.set(size, size);
  sun.shadow.normalBias = 0.04;
  Object.assign(sun.shadow.camera, {
    left: -26,
    right: 26,
    bottom: -26,
    top: 26,
    near: 0.1,
    far: 100,
  });
  sun.shadow.camera.updateProjectionMatrix();
  document.body.classList.toggle("touch", $("mobile").checked);
  $("touch").hidden = !$("mobile").checked;
  models.forEach((m) => m.hat($("hat").selectedIndex));
  $("sval").textContent = $("sensitivity").value + "%";
  resize();
}
$("settings").onclick = $("options").onclick = () => {
  $("hatLabel").hidden = playing || !!net;
  modal("preferences");
};
$("sensitivity").oninput = () =>
  ($("sval").textContent = $("sensitivity").value + "%");
$("save").onclick = () => {
  applyPrefs();
  modal(pause ? "paused" : "");
  try {
    localStorage.setItem(
      "cluck2",
      JSON.stringify(
        Object.fromEntries(
          prefIds.map((id) => [
            id,
            $(id).type === "checkbox" ? $(id).checked : $(id).value,
          ]),
        ),
      ),
    );
  } catch {}
};
$("full").onclick = $("full2").onclick = async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch {
    toast("Fullscreen is unavailable in this browser.");
  }
};
applyPrefs();
modeButton("configure", rules, true);
function keyAction(code) {
  if (!playing || ending || pause) return;
  if (code === "KeyV") first = !first;
  const me = mine();
  if (
    code === "KeyF" &&
    me.hp &&
    !me.air &&
    !me.down &&
    me.ride < 0 &&
    $("pack").hidden
  )
    press++;
  if (code === "Space") {
    if (me.air === 2) jumpPending = true;
    else if (!me.air && me.hp) hop++;
  }
  if (code === "KeyI") {
    $("pack").hidden = !$("pack").hidden;
    firing = zoom = false;
    held = {};
    if (!$("pack").hidden) {
      stickX = stickY = 0;
      document.exitPointerLock?.();
    } else lock();
  }
  if (code === "Tab") $("board").hidden = false;
  if (["BracketLeft", "BracketRight", "swap"].includes(code)) {
    if (mine().hp) {
      if (code === "swap") gun = (gun + 1) % 3;
      return;
    }
    const alive = round.players.filter((p) => p.hp);
    const i = alive.findIndex((p) => p.id === followId);
    followId =
      alive[
        (i + (code === "BracketLeft" ? -1 : 1) + alive.length) % alive.length
      ]?.id;
  }
  if (/^Digit[123]$/.test(code)) gun = +code.at(-1) - 1;
  const item = {
    KeyE: "interact",
    KeyQ: "quack",
    KeyR: "reload",
    Digit4: "kit",
    Digit5: "armor",
    Digit6: "peel",
    Digit7: "chick",
  }[code];
  if (item) {
    action = item;
    seq++;
  }
}
const stick = $("stick");
let stickId = null,
  touchStance = "";
function steer(e) {
  if (stickId !== e.pointerId) return;
  const rect = stick.getBoundingClientRect();
  const dx = e.clientX - rect.x - rect.width / 2,
    dy = e.clientY - rect.y - rect.height / 2;
  const mag = Math.max(0.42 * rect.width, Math.hypot(dx, dy));
  stickX = dx / mag;
  stickY = -dy / mag;
  stick.firstElementChild.style.transform =
    "translate(" + stickX * 66 + "%," + -stickY * 66 + "%)";
}
stick.onpointerdown = (e) => {
  if (stickId !== null || !$("pack").hidden) return;
  e.preventDefault();
  stickId = e.pointerId;
  stick.setPointerCapture(stickId);
  steer(e);
};
stick.onpointermove = steer;
stick.onlostpointercapture = () => {
  stickId = null;
  stickX = stickY = 0;
  stick.firstElementChild.style.transform = "";
};
for (const b of $("touch").querySelectorAll("button")) {
  const key = b.dataset.key;
  b.onpointerdown = (e) => {
    e.preventDefault();
    if (!$("pack").hidden) return;
    b.setPointerCapture(e.pointerId);
    if (key === "KeyF") startLook(e);
    if (key === "Escape") {
      openPause();
      return;
    }
    if (key === "zoom") {
      zoom = !zoom;
      return;
    }
    if (key === "KeyC" || key === "KeyZ") {
      touchStance = touchStance === key ? "" : key;
      return;
    }
    if (key === "Space") touchStance = "";
    held[key] = true;
    keyAction(key);
  };
  b.onlostpointercapture = (e) => {
    stopLook(e);
    held[key] = false;
    if (key === "Tab") $("board").hidden = true;
  };
}
function startLook(e) {
  if (touchLook) return;
  touchLook = { id: e.pointerId, x: e.clientX, y: e.clientY };
  e.currentTarget.setPointerCapture(e.pointerId);
}
function stopLook(e) {
  if (touchLook?.id === e.pointerId) touchLook = null;
}
function swipe(e) {
  if (touchLook?.id !== e.pointerId || pause || !$("pack").hidden) return;
  const k = ((zoom ? 0.0028 : 0.006) * $("sensitivity").value) / 100;
  yaw -= (e.clientX - touchLook.x) * k;
  pitch = pitchLimit(pitch - (e.clientY - touchLook.y) * k);
  touchLook.x = e.clientX;
  touchLook.y = e.clientY;
}
for (const node of [$("world"), $("shoot")]) {
  node.addEventListener("pointermove", swipe);
  node.addEventListener("lostpointercapture", stopLook);
}
function resetTouch() {
  stickId = null;
  touchLook = null;
  stickX = stickY = 0;
  touchStance = "";
  $("board").hidden = true;
  stick.firstElementChild.style.transform = "";
  for (const node of $("touch").querySelectorAll("button"))
    held[node.dataset.key] = false;
}
addEventListener("blur", resetTouch);
addEventListener("orientationchange", resetTouch);
const touchToggles = Object.fromEntries(
  ["KeyC", "KeyZ", "zoom"].map((key) => [
    key,
    $("touch").querySelector('[data-key="' + key + '"]'),
  ]),
);
function touchHud(me) {
  const air = me.air;
  $("touch").classList.toggle("flight", !!air);
  for (const key of ["KeyC", "KeyZ", "zoom"]) {
    const b = touchToggles[key];
    const state = String(key === "zoom" ? zoom : touchStance === key);
    if (b.getAttribute("aria-pressed") !== state)
      b.setAttribute("aria-pressed", state);
  }
  const update = (id, label) => {
    if ($(id).textContent !== label) $(id).textContent = label;
  };
  update("jumpTouch", air === 2 ? "Drop" : air === 1 ? "Dive" : "Jump");
  update("swapTouch", me.hp ? "Swap" : "Next");
  update("useTouch", me.ride >= 0 ? "Exit" : "Use");
}
function dashboard(t, me, alive) {
  if ($("mobile").checked) touchHud(me);
  frameCount++;
  if (t - fpsTime >= 0.65) {
    fps = Math.round(frameCount / (t - fpsTime));
    frameCount = 0;
    fpsTime = t;
  }
  if (net && t - prevPing > 1.5) {
    const msg = { kind: "ping", ts: performance.now() };
    prevPing = t;
    if (relay) net.send("server", msg);
    else if (hosting) {
      const key = peers.keys().next().value;
      if (key) net.send(key, msg);
    } else net.send("host", msg);
  }
  $("perf").hidden = !$("metrics").checked;
  $("perf").textContent =
    fps +
    " FPS  •  " +
    (net
      ? (relay ? "Server " : "") + (ping == null ? "…" : ping + " ms")
      : "Offline");
  const context =
    $("mobile").checked && me.air
      ? me.air === 2
        ? "Tap Drop to jump"
        : "Steer with the stick · Hold Dive"
      : hint(round, me);

  $("hint").textContent = !me.hp
    ? ""
    : me.slip
      ? "Slipped!"
      : me.revive
        ? "Reviving " + Math.round((me.revive / 1.65) * 100) + "%"
        : context
          ? (me.down || me.air === 1
              ? ""
              : me.air === 2
                ? $("mobile").checked
                  ? ""
                  : "Space · "
                : $("mobile").checked
                  ? "Use · "
                  : "E · ") + context
          : me.chick
            ? "Chicken dash · " + Math.ceil(me.chick)
            : "";
  if (!$("board").hidden) {
    $("board").innerHTML = "<h1>Leaderboard</h1>";
    for (const p of [...round.players].sort((a, b) => b.kills - a.kills))
      row(
        $("board"),
        (p.team == null ? "" : teams[p.team] + " • ") + p.name,
        p.kills + " KO · " + p.deaths + " out",
      );
  }
  if (!$("pack").hidden) {
    const hash = JSON.stringify([me.bag, me.bagSize]);
    if ($("pack").dataset.hash !== hash) {
      $("pack").dataset.hash = hash;
      $("pack").innerHTML =
        "<h1>Backpack · " + count(me) + " / " + me.bagSize + "</h1>";
      const keys = Object.keys(items);
      for (const [i, k] of [...keys, "close"].entries()) {
        const b = document.createElement("button");
        b.textContent =
          k === "close"
            ? "Back to match"
            : i + 4 + "  " + items[k] + " × " + me.bag[k];
        b.disabled = k !== "close" && !me.bag[k];
        b.onclick = () => {
          if (k !== "close") keyAction("Digit" + (i + 4));
          keyAction("KeyI");
        };
        $("pack").append(b);
      }
    }
  }
  news = news.filter((n) => n.until > t);
  $("feed").textContent = news
    .slice(-3)
    .map((n) => n.text)
    .join("\n");
}

function controls(dt) {
  if (pause || !$("pack").hidden)
    return { a: yaw, pitch, gun, first, seq, action, press, hop };
  const key = (k) => Number(!!held[k]);
  yaw += (key("ArrowLeft") - key("ArrowRight")) * dt * 2.65;
  pitch = pitchLimit(
    pitch + (key("ArrowUp") - key("ArrowDown")) * dt * (zoom ? 0.62 : 1.44),
  );
  const me = mine();
  if (me.hp && me.deaths !== lastLife) {
    lastLife = me.deaths;
    yaw = Math.atan2(-me.x, -me.z);
    pitch = -0.085;
    zoom = firing = false;
    held = {};
    resetTouch();
  }
  const f = key("KeyW") - key("KeyS") + stickY,
    r = key("KeyD") - key("KeyA") + stickX;
  if (me.ride >= 0) yaw = round.vehicles[me.ride].a;
  if (
    me.air === 0 &&
    round.rules.plane &&
    $("guide").textContent.includes("Steer")
  )
    $("guide").textContent =
      "E Use　 •　 V View　 •　 I Bag　 •　 C Crouch　 •　 Tab Scores　 •　 Esc Menu";
  return {
    seq,
    action,
    first,
    steer: r,
    throttle: f,
    crouch: !!held.KeyC || touchStance === "KeyC",
    prone: !!held.KeyZ || touchStance === "KeyZ",
    interact: !!held.KeyE,
    x: Math.sin(yaw) * f - Math.cos(yaw) * r,
    z: Math.cos(yaw) * f + Math.sin(yaw) * r,
    a: yaw,
    pitch,
    zoom,
    fire: firing || !!held.KeyF,
    quack: !!held.KeyQ,
    press,
    hop,
    deploy: me.air === 2 && jumpPending,
    jump: !!held.Space && me.air !== 1,
    run: !!(
      held.ShiftLeft ||
      held.ShiftRight ||
      (me.air === 1
        ? held.Space && $("mobile").checked
        : Math.hypot(stickX, stickY) > 0.9)
    ),
    reload: !!held.KeyR,
    gun,
  };
}
function frame(t, dt) {
  if (ending || (pause && !net)) return;
  const input = controls(dt);
  if (!sync) {
    packet += dt;
    commands[myId] = input;
    if (net) expireInputs(commands, performance.now());
    elapsed += dt;
    while (elapsed >= 1 / 60) {
      tick(round, commands, 1 / 60);
      elapsed -= 1 / 60;
    }
    if (packet >= 1 / 15 || round.over) {
      broadcast("state");
      packet %= 1 / 15;
    }
    if (round.over) return finish();
  } else {
    elapsed = sync.update(round, input, elapsed + dt, (m) =>
      net.send(relay ? "server" : "host", { ...m, matchId }),
    );
  }
  paint(t, dt, sync ? sync.display(round, dt) : round);
}

const ctx = $("hud").getContext("2d"),
  units = [],
  bullets = [],
  particles = [];
let lastEvent = 0,
  followId;
function prepare() {
  for (const m of units) arena.root.remove(m.root);
  units.length = 0;
  particles.length = 0;
  lastEvent = 0;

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
function honkSound() {
  beep(345, 0.24, 0.085, 540, "sawtooth");
  setTimeout(() => beep(411, 0.23, 0.074, 262, "sawtooth"), 162);
}
function paint(t, dt, round) {
  const me = mine(),
    alive = round.players.filter((p) => p.hp),
    target = me.hp
      ? me
      : alive.find((p) => p.id === followId) || alive[0] || me;
  followId = target.id;
  const a = me.hp ? yaw : target.a;

  const correction = sync?.correction(dt);
  arena.update(round, t, camera);
  dashboard(t, me, alive);
  if (sound && !pause) fx?.update(round, target, a);
  round.players.forEach((p, i) => {
    const m = units[i];
    m.root.visible = !!(p.hp || p.fallen) && p.air !== 2 && !p.left;
    if (p.ride >= 0 && round.vehicles[p.ride].type === "Car")
      m.root.visible = false;
    m.root.position.x = p.x;
    m.root.position.z = p.z;
    if (p === me && correction) {
      m.root.position.x += correction.x;
      m.root.position.z += correction.z;
    }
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
      distance(target, p) >
        (zoom ? 54 : $("quality").selectedIndex === 0 ? 15 : 30),
    );
    m.pose(p, t, false);
  });
  const focus = units[round.players.indexOf(target)].root.position;
  const cam = sight(
    { ...target, first: me.hp ? first : target.first, x: focus.x, z: focus.z },
    alive,
    a,
    me.hp ? pitch : target.pitch,
    me.hp ? zoom : target.zoom,
  );
  if (target.air === 2 || target.ride >= 0 || target.air === 1) {
    const back = target.air === 2 ? 15 : target.air ? 10 : 7.6;
    const v = cam.dir;
    cam.origin = {
      x: target.x - v.x * back,
      y: Math.max(1.2, target.y + (target.air === 2 ? 1 : 2.2) - v.y * back),
      z: target.z - v.z * back,
    };
    cam.hide = false;
  }
  if (cam.hide) units[round.players.indexOf(target)].root.visible = false;
  // Preserve more horizontal visibility on a narrow phone in portrait.
  const portrait = Math.max(0, 1 - camera.aspect);
  const fov = (me.hp ? zoom : target.zoom)
    ? 36 + 14 * portrait
    : 65 + 30 * portrait;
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
      0.105,
      0.105,
      0.93,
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
    const predicted = sync && e.source === myId;
    if (e.type === "fire" && e.source === myId) {
      if (!predicted) fireFeedback(e.text);
      continue;
    }
    if (sound && !pause) fx?.effect(e, target, a);
    if (e.type === "fire") continue;
    if (e.type === "poof") {
      news.push({ text: e.text, until: t + 5 });

      for (let j = 0; j < 24; j++)
        particles.push({
          ...e,
          y: e.y + 1.2,
          dx: Math.random() * 6 - 3,
          dz: Math.random() * 6 - 3,
          dy: Math.random() * 5 + 2,
          age: 0,
        });
    } else {
      if (["break", "slip", "down", "drop"].includes(e.type)) {
        if (near && e.type === "drop") beep(110, 0.31, 0.069, 940, "triangle");
        if (e.type === "drop" || e.type === "down")
          news.push({ text: e.text, until: t + 5 });
      }

      if (e.type === "quack" && near && !predicted) honkSound();
      if (e.type === "pickup" && near) beep(540, 0.24, 0.061, 1030);
      particles.push({ ...e, y: e.y + 2.5, age: 0 });
    }
  }
  const w = innerWidth,
    h = innerHeight,
    u = Math.min(
      w / ($("mobile").checked ? 560 : 1100),
      h / ($("mobile").checked ? 600 : 640),
      1.55,
    );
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
      p.air === 2 ||
      p === target ||
      distance(p, target) > 38 ||
      !clearLine(o, { x: p.x, z: p.z, y: p.y + 1.8 })
    )
      continue;
    const proj = project(p.x, p.y + (p.giant ? 3.23 : 2.78) * p.scale, p.z);
    if (!proj) continue;
    const [x, y] = proj;
    label(
      (p.down ? "✚ " : "") + p.name,
      x,
      y - 9 * u,
      15,
      sameTeam(p, me) ? "#6affff" : "white",
    );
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
  if (me.hp && !me.air && me.ride < 0 && !me.down) {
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
    const flash = Math.max(0, 1 - (performance.now() - flareTime) / 90);
    const kick = flash * 5;
    if (flash > 0) {
      ctx.save();
      ctx.globalAlpha = flash * 0.93;
      ctx.strokeStyle =
        "#" + gear[flareGun].color.toString(16).padStart(6, "0");
      ctx.lineWidth = 2.3 * u;
      ctx.beginPath();
      ctx.arc(0, 0, (10 + 12 * (1 - flash)) * u, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    for (let i = 0; i < 4; i++) {
      ctx.rotate(Math.PI / 2);
      panel(
        -1.8 * u,
        (6 + kick) * u,
        3.6 * u,
        9 * u,
        aimed ? "#ff305c" : "#fff",
      );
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
  const road = roadLength * scale;
  ctx.fillRect(87, 89 - road / 2, 4, road);
  ctx.fillRect(89 - road / 2, 87, road, 4);
  ctx.strokeStyle = "#738998";
  ctx.lineWidth = 8 * scale;
  ctx.beginPath();
  ctx.arc(89, 89, loopRadius * scale, 0, Math.PI * 2);
  ctx.stroke();
  for (const g of houses) {
    ctx.fillStyle = "#ffdaa4";
    ctx.fillRect(
      89 + (g.x - g.w / 2) * scale,
      89 + (g.z - g.d / 2) * scale,
      g.w * scale,
      g.d * scale,
    );
  }
  for (const z of [-58, 58]) {
    ctx.fillStyle = "#61ddff";
    ctx.fillRect(
      89 - riverHalfWidth * scale,
      87.5 + z * scale,
      2 * riverHalfWidth * scale,
      3,
    );
    ctx.fillStyle = "#fcba65";
    for (const x of bridges)
      ctx.fillRect(89 + (x - 4.5) * scale, 87 + z * scale, 9 * scale, 4);
  }
  for (const c of round.crates) if (!c.looted) radar(c.x, c.z, 4, "#ffbe1c");
  for (const v of round.vehicles) radar(v.x, v.z, 1.95, "#fff");
  for (const p of alive)
    if (p !== target)
      radar(p.x, p.z, 3.55, sameTeam(p, me) ? "#43eeff" : "#ff5252");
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
  const bottom = h - ($("mobile").checked ? safeBottom : 59 * u);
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
      : target.ammo[target.gun] +
          " / " +
          g.capacity +
          ($("mobile").checked ? "" : "    [R] Reload"),
    w - 240 * u,
    bottom - 12 * u,
    16,
    "#fff",
    "left",
  );

  $("stats").textContent =
    alive.length +
    " Alive    •    " +
    me.kills +
    " KO    •    " +
    (round.t < 18
      ? "Ring in " + Math.ceil(18 - Math.max(0, round.t)) + "s"
      : "Ring closing");
  if (round.rules.teams) {
    const label = teams[me.team] + " • " + me.kills + " KO";
    $("stats").textContent = round.rules.tdm
      ? label +
        "  |  " +
        round.score.join(" – ") +
        "  |  " +
        Math.ceil(180 - round.t) +
        "s"
      : label + "  |  " + alive.length + " alive";
  }
  $("notice").textContent =
    round.t < 0
      ? "Get ready… " + Math.ceil(-round.t)
      : !me.hp
        ? round.rules.tdm
          ? "Respawn in " + Math.ceil(me.respawn) + "s"
          : "Spectating " +
            target.name +
            ($("mobile").checked ? " · Tap Next" : "  [ / ]")
        : me.down
          ? "Downed · " + Math.ceil(me.down) + "s"
          : outside
            ? "Get inside the ring!"
            : !$("mobile").checked &&
                $("pack").hidden &&
                !document.pointerLockElement &&
                !firing &&
                !zoom
              ? "Click to aim"
              : round.t < 1
                ? "Go!"
                : "";
}
