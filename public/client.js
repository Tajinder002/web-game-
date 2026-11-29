'use strict';
/* Snack Attack! client — Canvas 2D renderer + input + funny juice.
 * Skills applied: input-systems (named actions, edge vs held),
 * game-feel (trauma shake, squash, particles, hit-stop),
 * camera-systems (fixed arena framing), audio-design (SFX variation),
 * game-ui-ux (responsive HUD, safe areas, focusable controls).
 */
const WORLD_W = 1280, WORLD_H = 720;
const CHARACTERS = [
  { id: 'cat', emoji: '🐱', name: 'Cat', color: '#ff9f43' },
  { id: 'bunny', emoji: '🐰', name: 'Bunny', color: '#ff6b9d' },
  { id: 'panda', emoji: '🐼', name: 'Panda', color: '#a29bfe' },
  { id: 'fox', emoji: '🦊', name: 'Fox', color: '#ff7675' },
  { id: 'frog', emoji: '🐸', name: 'Frog', color: '#55efc4' },
  { id: 'unicorn', emoji: '🦄', name: 'Unicorn', color: '#74b9ff' },
  { id: 'penguin', emoji: '🐧', name: 'Penguin', color: '#81ecec' },
  { id: 'bear', emoji: '🐻', name: 'Bear', color: '#fab1a0' },
];
const HIT_WORDS = ['BOOP!', 'SPLAT!', 'YUM!', 'OUCH!', 'BONK!', 'POW!'];
const PICKUP_TEXT = { heal: '+40 HP! ❤️', speed: 'ZOOMIES! ⚡', rapid: 'RAPID FIRE! 💥', shield: 'SHIELD! 🛡️', mega: 'MEGA SNACK! 🍔' };

// ------------------------------------------------------------- DOM helpers --
const $ = (id) => document.getElementById(id);
const lobbyEl = $('lobby'), gameEl = $('game'), canvas = $('gameCanvas');
const ctx = canvas.getContext('2d');

// ------------------------------------------------------------------- state --
let socket = null;
let myId = null, roomCode = null, isHost = false;
let selectedChar = localStorage.getItem('sa_char') || 'cat';
let myName = localStorage.getItem('sa_name') || '';
let snapshot = null;          // latest server state
let lobby = null;             // latest lobby state
let started = false, over = false;
let muted = false;
let shakeEnabled = $('shakeToggle') ? $('shakeToggle').checked : true;

const keys = new Set();
const mouse = { x: WORLD_W / 2, y: WORLD_H / 2, down: false };
const rendered = new Map();   // id -> smoothed {x,y}
const particles = [];
const floaters = [];
const bubbles = new Map();    // playerId -> {text, until}
let seenBullets = new Set();
let trauma = 0, traumaT = 0, hitStopUntil = 0;
let lastInputSent = 0;
let touchMove = { x: 0, y: 0 }, touchAim = { x: 0, y: 0, active: false };
let dashQueued = false;

// -------------------------------------------------------------------- audio --
// WebAudio synth SFX (audio-design: variation via random pitch/volume).
let audioCtx = null, masterGain = null;
function ensureAudio() {
  if (audioCtx) { if (audioCtx.state === 'suspended') audioCtx.resume(); return; }
  try {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    masterGain = audioCtx.createGain();
    masterGain.gain.value = 0.5;
    masterGain.connect(audioCtx.destination);
  } catch (e) { /* no audio — game still works */ }
}
function tone(freq, dur, type = 'sine', vol = 0.3, slideTo = null, delay = 0) {
  if (!audioCtx || muted) return;
  const t0 = audioCtx.currentTime + delay;
  const o = audioCtx.createOscillator(), g = audioCtx.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t0);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t0 + dur);
  g.gain.setValueAtTime(vol, t0);
  g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  o.connect(g); g.connect(masterGain);
  o.start(t0); o.stop(t0 + dur + 0.02);
}
function noise(dur, vol = 0.25, freq = 1000, delay = 0) {
  if (!audioCtx || muted) return;
  const t0 = audioCtx.currentTime + delay;
  const len = Math.max(1, Math.floor(audioCtx.sampleRate * dur));
  const buf = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = audioCtx.createBufferSource(); src.buffer = buf;
  const f = audioCtx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = freq;
  const g = audioCtx.createGain(); g.gain.value = vol;
  src.connect(f); f.connect(g); g.connect(masterGain);
  src.start(t0);
}
const sfx = {
  shoot() { tone(rand(700, 900), 0.09, 'square', 0.08, 220); },
  hit() { noise(0.12, 0.3, 800); tone(rand(180, 240), 0.1, 'sine', 0.25, 90); },
  kill() { tone(500, 0.12, 'square', 0.2, 120); noise(0.25, 0.35, 600); tone(900, 0.15, 'sine', 0.2, 1400, 0.05); },
  pickup() { [523, 659, 784].forEach((f, i) => tone(f, 0.12, 'sine', 0.22, null, i * 0.07)); },
  dash() { noise(0.18, 0.18, 1800); },
  click() { tone(800, 0.06, 'sine', 0.15); },
  taunt() { tone(rand(600, 800), 0.08, 'sine', 0.2, 1000); tone(rand(700, 900), 0.08, 'sine', 0.2, 500, 0.09); },
  win() { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.22, 'triangle', 0.3, null, i * 0.13)); },
  lose() { [400, 350, 300, 200].forEach((f, i) => tone(f, 0.2, 'triangle', 0.25, null, i * 0.13)); },
};
function rand(a, b) { return a + Math.random() * (b - a); }

// ------------------------------------------------------------------- lobby --
function buildCharGrid() {
  const grid = $('charGrid');
  grid.innerHTML = '';
  for (const ch of CHARACTERS) {
    const b = document.createElement('button');
    b.className = 'char-btn' + (ch.id === selectedChar ? ' selected' : '');
    b.setAttribute('role', 'radio');
    b.setAttribute('aria-checked', ch.id === selectedChar ? 'true' : 'false');
    b.innerHTML = `<span class="face">${ch.emoji}</span>${ch.name}`;
    b.onclick = () => { ensureAudio(); sfx.click(); selectedChar = ch.id; localStorage.setItem('sa_char', ch.id); buildCharGrid(); };
    grid.appendChild(b);
  }
}
buildCharGrid();
$('nameInput').value = myName;

// Prefill room code from invite link ?room=XXXX
const urlRoom = new URLSearchParams(location.search).get('room');
if (urlRoom) { $('codeInput').value = urlRoom.toUpperCase(); toast(`🎉 Join room ${urlRoom.toUpperCase()} and press Join!`); }

function connect() {
  if (socket) return socket;
  socket = io({ transports: ['websocket', 'polling'] });

  socket.on('joined', ({ code, playerId }) => {
    roomCode = code; myId = playerId;
    localStorage.setItem('sa_name', $('nameInput').value.trim());
    lobbyEl.classList.add('hidden');
    gameEl.classList.remove('hidden');
    $('roomCode').textContent = code;
    $('bigCode').textContent = code;
    history.replaceState(null, '', `?room=${code}`);
    toast(`🎉 Room ${code} — share it with your friend!`);
    if ('ontouchstart' in window) $('touchUI').classList.remove('hidden');
  });

  socket.on('gameError', ({ message }) => {
    $('lobbyError').textContent = message || 'Oops! 😢';
    if (!gameEl.classList.contains('hidden') && !roomCode) $('lobbyError').textContent = message;
  });

  socket.on('lobby', (data) => {
    lobby = data;
    isHost = data.hostId === myId;
    started = data.started; over = data.over;
    renderLobbyList();
    $('waitingOverlay').classList.toggle('hidden', started || over);
    $('overOverlay').classList.toggle('hidden', !over);
    $('startBtn').style.display = isHost ? '' : 'none';
    $('waitingHint').textContent = isHost
      ? (data.players.length < 2 ? 'Tip: bots will join so you can test solo! 🤖' : 'Press Start when your friend is in! 👯')
      : 'Waiting for the host to press Start… ⏳';
    $('botsToggle2').checked = data.botsEnabled;
    $('botsToggle2').disabled = !isHost;
  });

  let lastAlive = true;
  socket.on('state', (s) => {
    snapshot = s;
    const me = s.players.find(p => p.id === myId);
    if (me && lastAlive && !me.alive) {
      // Local death feedback (the server also emits the kill fx).
      addTrauma(0.5); floater(me.x, me.y - 40, 'BONK! 💀', '#ff6b9d');
    }
    if (me) lastAlive = me.alive;
  });

  socket.on('fx', (e) => handleFx(e));

  socket.on('gameOver', ({ winner, scores }) => {
    over = true;
    const me = scores.find(s => s.id === myId);
    const iWon = winner && winner.id === myId;
    $('winnerTitle').textContent = iWon ? '🏆 YOU WIN! 🎉' : `🏆 ${winner ? winner.emoji + ' ' + winner.name : 'Nobody'} wins!`;
    $('finalScores').innerHTML = scores.map((s, i) =>
      `<li><span class="who"><span class="face">${s.emoji}</span> ${i + 1}. ${escapeHtml(s.name)}${s.id === myId ? ' (you!)' : ''}</span><b>${s.score} 🍔</b></li>`).join('');
    $('againBtn').style.display = isHost ? '' : 'none';
    if (iWon) { sfx.win(); confettiBurst(); } else sfx.lose();
  });

  socket.on('disconnect', () => toast('😢 Disconnected — check your internet!'));
  return socket;
}

function escapeHtml(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

function renderLobbyList() {
  if (!lobby) return;
  $('lobbyList').innerHTML = lobby.players.map(p =>
    `<li><span class="who"><span class="face">${p.emoji}</span> ${escapeHtml(p.name)}${p.id === myId ? ' (you!)' : ''}${p.isBot ? ' 🤖' : ''}</span><span>${p.food}</span></li>`).join('')
    || '<li>Nobody here yet…</li>';
}

$('createBtn').onclick = () => {
  ensureAudio(); sfx.click();
  $('lobbyError').textContent = '';
  connect().emit('createRoom', {
    name: $('nameInput').value.trim() || 'Snacky',
    charId: selectedChar,
    botsEnabled: $('botsToggle').checked,
  });
};
$('joinBtn').onclick = () => {
  ensureAudio(); sfx.click();
  $('lobbyError').textContent = '';
  const code = $('codeInput').value.trim().toUpperCase();
  if (!code) { $('lobbyError').textContent = 'Type the 4-letter code first! 🔤'; return; }
  connect().emit('joinRoom', { name: $('nameInput').value.trim() || 'Snacky', charId: selectedChar, code });
};
$('startBtn').onclick = () => { ensureAudio(); sfx.click(); socket && socket.emit('startGame'); };
$('againBtn').onclick = () => { ensureAudio(); sfx.click(); socket && socket.emit('startGame'); };
$('lobbyBtn').onclick = () => { ensureAudio(); sfx.click(); if (socket) socket.emit('leaveRoom'); location.search = ''; location.reload(); };
$('leaveBtn').onclick = () => { if (socket) socket.emit('leaveRoom'); location.search = ''; location.reload(); };
$('botsToggle2').onchange = (e) => socket && socket.emit('setBots', { enabled: e.target.checked });
$('shakeToggle').onchange = (e) => { shakeEnabled = e.target.checked; };
$('muteBtn').onclick = () => { muted = !muted; $('muteBtn').textContent = muted ? '🔇' : '🔊'; if (!muted) { ensureAudio(); sfx.click(); } };
$('tauntBtn').onclick = () => { socket && socket.emit('taunt'); };
$('copyBtn').onclick = async () => {
  const link = `${location.origin}${location.pathname}?room=${roomCode}`;
  try { await navigator.clipboard.writeText(link); toast('🔗 Invite link copied! Send it to your friend!'); }
  catch (e) { toast(`🔗 Room code: ${roomCode}`); }
};

function toast(msg) {
  const t = $('toast');
  t.textContent = msg; t.classList.add('show');
  clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), 2600);
}

// --------------------------------------------------------------------- fx --
function addTrauma(n) { if (shakeEnabled) trauma = Math.min(1, trauma + n); }
function burst(x, y, n, colors, speed = 260, size = 5, emoji = null) {
  for (let i = 0; i < n; i++) {
    const a = rand(0, Math.PI * 2), v = rand(speed * 0.3, speed);
    particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 60, life: rand(0.4, 0.9), max: 0.9, color: colors[i % colors.length], size: rand(size * 0.6, size * 1.4), emoji, grav: 500 });
  }
}
function confettiBurst() {
  const colors = ['#ff6b9d', '#feca57', '#55efc4', '#74b9ff', '#a29bfe'];
  for (let i = 0; i < 90; i++) {
    particles.push({ x: rand(0, WORLD_W), y: rand(-40, -5), vx: rand(-60, 60), vy: rand(60, 200), life: rand(1.2, 2.2), max: 2.2, color: colors[i % colors.length], size: rand(4, 8), emoji: null, grav: 120 });
  }
}
function floater(x, y, text, color = '#fff') {
  floaters.push({ x, y, text, life: 1.1, max: 1.1, color });
}
function addKillFeed(text) {
  const feed = $('killFeed');
  const div = document.createElement('div');
  div.className = 'kill-item'; div.textContent = text;
  feed.appendChild(div);
  while (feed.children.length > 4) feed.removeChild(feed.firstChild);
  setTimeout(() => { div.style.opacity = '0'; setTimeout(() => div.remove(), 300); }, 3800);
}

function handleFx(e) {
  const me = snapshot && snapshot.players.find(p => p.id === myId);
  const distToMe = (x, y) => me ? Math.hypot(x - me.x, y - me.y) : 9999;
  switch (e.type) {
    case 'hit': {
      burst(e.x, e.y, 8, ['#feca57', '#ff9f43', '#fff'], 220, 4);
      floater(e.x, e.y - 18, HIT_WORDS[Math.floor(Math.random() * HIT_WORDS.length)], '#ffe066');
      if (e.victimId === myId) { addTrauma(0.35); sfx.hit(); }
      else if (e.attackerId === myId) sfx.hit();
      break;
    }
    case 'kill': {
      burst(e.x, e.y, 26, ['#ff6b9d', '#feca57', '#55efc4', '#74b9ff'], 340, 6);
      floater(e.x, e.y - 30, 'SPLAT! 💥', '#ff6b9d');
      addKillFeed(e.text);
      if (e.victimId === myId || e.killerId === myId) { addTrauma(0.6); sfx.kill(); hitStopUntil = performance.now() + 55; }
      else if (distToMe(e.x, e.y) < 500) sfx.kill();
      break;
    }
    case 'pickup': {
      burst(e.x, e.y, 12, ['#55efc4', '#feca57', '#fff'], 200, 4);
      if (e.playerId === myId) { floater(e.x, e.y - 24, PICKUP_TEXT[e.puType] || 'YUM!', '#55efc4'); sfx.pickup(); }
      break;
    }
    case 'splat': burst(e.x, e.y, 5, ['#feca57', '#ff9f43'], 140, 3); break;
    case 'shieldPop': burst(e.x, e.y, 10, ['#74b9ff', '#fff'], 220, 4); floater(e.x, e.y - 20, 'POP! 🛡️', '#74b9ff'); break;
    case 'dash': burst(e.x, e.y, 6, ['#dfe6e9', '#fff'], 120, 3); if (e.playerId === myId) sfx.dash(); break;
    case 'respawn': burst(e.x, e.y, 10, ['#55efc4', '#fff'], 180, 4); break;
    case 'powerupSpawn': burst(e.x, e.y, 6, ['#feca57', '#fff'], 120, 3); break;
    case 'taunt': {
      bubbles.set(e.playerId, { text: e.text, until: performance.now() + 2200 });
      if (e.playerId === myId) sfx.taunt();
      break;
    }
    case 'matchStart':
      particles.length = 0; floaters.length = 0; bubbles.clear(); seenBullets.clear();
      rendered.clear(); trauma = 0; hitStopUntil = 0;
      $('killFeed').innerHTML = '';
      toast('🍔 FIGHT! First to 10 splats!'); sfx.pickup();
      break;
  }
}

// ------------------------------------------------------------------ input --
// Named actions (input-systems): move / aim / shoot / dash / taunt.
window.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT') return;
  keys.add(e.code);
  if (e.code === 'Space' || e.code === 'ShiftLeft' || e.code === 'ShiftRight') { dashQueued = true; e.preventDefault(); }
  if (e.code === 'KeyT') socket && socket.emit('taunt');
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
// Keys/buttons can get stuck "held" if the player alt-tabs mid-press.
window.addEventListener('blur', () => { keys.clear(); mouse.down = false; touchMove = { x: 0, y: 0 }; touchAim = { x: 0, y: 0, active: false }; });
// Size the 1280x720 canvas buffer to the biggest 16:9 box that fits the stage,
// so the drawing is never letterboxed and aim stays 1:1 with the cursor.
function fitCanvas() {
  const stage = $('stage');
  if (!stage) return;
  const availW = stage.clientWidth - 8;
  const availH = stage.clientHeight - 8;
  if (availW <= 0 || availH <= 0) return;
  const scale = Math.min(availW / WORLD_W, availH / WORLD_H);
  canvas.style.width = `${Math.floor(WORLD_W * scale)}px`;
  canvas.style.height = `${Math.floor(WORLD_H * scale)}px`;
}
window.addEventListener('resize', fitCanvas);
if (window.ResizeObserver) new ResizeObserver(fitCanvas).observe($('stage'));
fitCanvas();

function screenToWorld(clientX, clientY) {
  const r = canvas.getBoundingClientRect();
  const scale = r.width / WORLD_W;
  return { x: (clientX - r.left) / scale, y: (clientY - r.top) / scale };
}
canvas.addEventListener('mousemove', (e) => {
  const p = screenToWorld(e.clientX, e.clientY);
  mouse.x = p.x; mouse.y = p.y;
});
canvas.addEventListener('mousedown', (e) => { ensureAudio(); if (e.button === 0) mouse.down = true; });
window.addEventListener('mouseup', () => { mouse.down = false; });
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

function readMoveInput() {
  let mx = 0, my = 0;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) mx -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) mx += 1;
  if (keys.has('KeyW') || keys.has('ArrowUp')) my -= 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) my += 1;
  if (touchMove.x || touchMove.y) { mx = touchMove.x; my = touchMove.y; }
  const len = Math.hypot(mx, my);
  if (len > 1) { mx /= len; my /= len; }
  return { mx, my };
}

function sendInput() {
  if (!socket || !started || over || !myId) return;
  const me = snapshot && snapshot.players.find(p => p.id === myId);
  if (!me) return;
  const { mx, my } = readMoveInput();
  let aimX, aimY, shoot;
  if (touchAim.active) {
    aimX = touchAim.x; aimY = touchAim.y; shoot = Math.hypot(touchAim.x, touchAim.y) > 0.25;
  } else {
    aimX = mouse.x - me.x; aimY = mouse.y - me.y;
    const l = Math.hypot(aimX, aimY) || 1;
    aimX /= l; aimY /= l;
    shoot = mouse.down;
  }
  socket.emit('input', { mx, my, aimX, aimY, shoot, dash: dashQueued });
  dashQueued = false;
}
setInterval(sendInput, 33);

// Touch sticks.
function bindStick(el, onMove) {
  const nub = el.querySelector('.nub');
  let pid = null;
  const setNub = (dx, dy) => { nub.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`; };
  el.addEventListener('pointerdown', (e) => { pid = e.pointerId; el.setPointerCapture(pid); ensureAudio(); });
  el.addEventListener('pointermove', (e) => {
    if (e.pointerId !== pid) return;
    const r = el.getBoundingClientRect();
    let dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
    const max = r.width / 2 - 10, l = Math.hypot(dx, dy);
    if (l > max) { dx = dx / l * max; dy = dy / l * max; }
    setNub(dx, dy);
    onMove(dx / max, dy / max, true);
  });
  const end = (e) => { if (e.pointerId !== pid) return; pid = null; setNub(0, 0); onMove(0, 0, false); };
  el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
}
bindStick($('stickMove'), (x, y) => { touchMove = { x, y }; });
bindStick($('stickAim'), (x, y, active) => { touchAim = { x, y, active: active && Math.hypot(x, y) > 0.2 }; });
$('dashBtn').addEventListener('pointerdown', (e) => { e.preventDefault(); dashQueued = true; });

// ---------------------------------------------------------------- rendering -
function drawBackground() {
  // Picnic blanket checker + grass edge (cute, no assets needed).
  const s = 64;
  for (let y = 0; y < WORLD_H / s; y++) {
    for (let x = 0; x < WORLD_W / s; x++) {
      ctx.fillStyle = (x + y) % 2 ? '#ffd6e8' : '#ffeef5';
      ctx.fillRect(x * s, y * s, s, s);
    }
  }
  ctx.strokeStyle = '#ff6b9d'; ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, WORLD_W - 10, WORLD_H - 10);
  // Scattered picnic dots.
  ctx.font = '22px serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const dots = [[80, 200, '🧺'], [1200, 200, '🍓'], [80, 520, '🍋'], [1200, 520, '🍇'], [640, 640, '🧁'], [640, 80, '🍪']];
  for (const [x, y, e] of dots) ctx.fillText(e, x, y);
}

function drawObstacle(o) {
  ctx.fillStyle = '#fff';
  ctx.strokeStyle = '#ffb3c9'; ctx.lineWidth = 3;
  roundRect(o.x, o.y, o.w, o.h, 10); ctx.fill(); ctx.stroke();
  ctx.font = `${Math.min(o.w, o.h) * 0.7}px serif`;
  ctx.fillText(o.emoji, o.x + o.w / 2, o.y + o.h / 2);
}
function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

function drawPlayer(p, rp) {
  if (!p.alive) return;
  const blink = p.protected && Math.floor(performance.now() / 120) % 2 === 0;
  ctx.save();
  ctx.translate(rp.x, rp.y);
  if (blink) ctx.globalAlpha = 0.45;

  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,.18)';
  ctx.beginPath(); ctx.ellipse(0, 18, 20, 7, 0, 0, Math.PI * 2); ctx.fill();

  // Squash & stretch (game-feel): hit = squashed, dash = stretched.
  const sq = p.squash || 0;
  const dashStretch = p.dashing ? 1.25 : 1;
  ctx.scale(1 + sq * 0.25 - (dashStretch - 1) * 0.4, 1 - sq * 0.3 + (dashStretch - 1) * 0.6);

  // Body.
  ctx.fillStyle = p.color;
  ctx.strokeStyle = '#3d2c29'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(0, 0, 22, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  // Belly.
  ctx.fillStyle = 'rgba(255,255,255,.75)';
  ctx.beginPath(); ctx.ellipse(0, 8, 12, 9, 0, 0, Math.PI * 2); ctx.fill();

  // Snack gun pointing at aim.
  ctx.save();
  ctx.rotate(p.angle);
  ctx.font = '20px serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(p.food, 30, 0);
  ctx.restore();

  // Face.
  ctx.font = '26px serif';
  ctx.fillText(p.emoji, 0, -2);

  // Shield ring.
  if (p.shield) {
    ctx.strokeStyle = '#74b9ff'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(0, 0, 28, 0, Math.PI * 2); ctx.stroke();
  }
  if (p.mega) { ctx.font = '16px serif'; ctx.fillText('🍔', 18, -20); }
  ctx.restore();

  // Name + HP bar.
  ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center';
  ctx.fillStyle = '#3d2c29';
  ctx.fillText(`${p.name}${p.isBot ? ' 🤖' : ''}`, rp.x, rp.y - 36);
  const bw = 46;
  ctx.fillStyle = '#fff'; ctx.fillRect(rp.x - bw / 2 - 1, rp.y - 32, bw + 2, 8);
  ctx.fillStyle = p.hp > 35 ? '#55efc4' : '#ff6b6b';
  ctx.fillRect(rp.x - bw / 2, rp.y - 31, bw * Math.max(0, p.hp) / 100, 6);

  // Taunt bubble.
  const bub = bubbles.get(p.id);
  if (bub && performance.now() < bub.until) {
    ctx.font = '13px sans-serif';
    const w = ctx.measureText(bub.text).width + 16;
    ctx.fillStyle = '#fff'; ctx.strokeStyle = '#3d2c29'; ctx.lineWidth = 2;
    roundRect(rp.x - w / 2, rp.y - 78, w, 24, 10); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#3d2c29'; ctx.fillText(bub.text, rp.x, rp.y - 66);
  }
}

function drawBullet(b) {
  ctx.save();
  ctx.translate(b.x, b.y);
  ctx.rotate(performance.now() / 130 + b.id);
  ctx.font = `${b.mega ? 34 : 24}px serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(b.food, 0, 0);
  ctx.restore();
}

function drawPowerup(pu) {
  const bob = Math.sin(performance.now() / 300 + pu.id) * 4;
  ctx.save();
  ctx.translate(pu.x, pu.y + bob);
  ctx.fillStyle = 'rgba(255,255,255,.9)';
  ctx.strokeStyle = '#feca57'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(0, 0, 18, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.font = '22px serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(pu.emoji, 0, 1);
  ctx.restore();
}

function render(dt) {
  // Hit-stop (game-feel): brief local freeze on kills.
  const frozen = performance.now() < hitStopUntil;
  const gdt = frozen ? dt * 0.05 : dt;

  // Trauma shake: offset = trauma^2 * summed sines (never random buzz).
  trauma = Math.max(0, trauma - dt * 1.4);
  const shake = trauma * trauma * (shakeEnabled ? 1 : 0);
  traumaT += dt * 30;
  const shX = 14 * shake * Math.sin(traumaT * 1.7);
  const shY = 10 * shake * Math.sin(traumaT * 2.3);

  ctx.save();
  ctx.clearRect(0, 0, WORLD_W, WORLD_H);
  ctx.translate(shX, shY);
  drawBackground();

  if (!snapshot) {
    ctx.font = '28px sans-serif'; ctx.fillStyle = '#3d2c29'; ctx.textAlign = 'center';
    ctx.fillText('Waiting for snacks… 🍔', WORLD_W / 2, WORLD_H / 2);
    ctx.restore(); return;
  }

  for (const o of snapshot.obstacles) drawObstacle(o);
  for (const pu of snapshot.powerups) drawPowerup(pu);

  // Smooth entity positions toward server snapshots (frame-rate independent).
  const k = 1 - Math.exp(-14 * gdt);
  for (const p of snapshot.players) {
    let rp = rendered.get(p.id);
    if (!rp) { rp = { x: p.x, y: p.y }; rendered.set(p.id, rp); }
    rp.x += (p.x - rp.x) * k; rp.y += (p.y - rp.y) * k;
    drawPlayer(p, rp);
  }

  // Bullets + shoot sounds for new ones.
  for (const b of snapshot.bullets) {
    if (!seenBullets.has(b.id)) {
      seenBullets.add(b.id);
      const owner = snapshot.players.find(p => p.id === b.ownerId);
      if (owner && owner.id === myId) sfx.shoot();
      burst(b.x, b.y, 2, ['#fff'], 80, 2);
    }
    drawBullet(b);
  }
  if (seenBullets.size > 400) seenBullets.clear();

  // Particles.
  for (let i = particles.length - 1; i >= 0; i--) {
    const pt = particles[i];
    pt.life -= gdt;
    if (pt.life <= 0) { particles.splice(i, 1); continue; }
    pt.vy += (pt.grav || 0) * gdt;
    pt.x += pt.vx * gdt; pt.y += pt.vy * gdt;
    ctx.globalAlpha = Math.max(0, pt.life / pt.max);
    ctx.fillStyle = pt.color;
    ctx.beginPath(); ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
  }

  // Floating texts.
  ctx.font = 'bold 20px sans-serif'; ctx.textAlign = 'center';
  for (let i = floaters.length - 1; i >= 0; i--) {
    const f = floaters[i];
    f.life -= gdt; f.y -= 42 * gdt;
    if (f.life <= 0) { floaters.splice(i, 1); continue; }
    ctx.globalAlpha = Math.min(1, f.life / f.max * 1.5);
    ctx.strokeStyle = '#3d2c29'; ctx.lineWidth = 4;
    ctx.strokeText(f.text, f.x, f.y);
    ctx.fillStyle = f.color; ctx.fillText(f.text, f.x, f.y);
    ctx.globalAlpha = 1;
  }
  ctx.restore();
  updateHud();
}

// --------------------------------------------------------------------- HUD --
let lastHud = '';
function updateHud() {
  if (!snapshot) return;
  const me = snapshot.players.find(p => p.id === myId);
  if (me) {
    $('myFace').textContent = me.emoji;
    $('hpFill').style.width = `${Math.max(0, me.hp)}%`;
    $('hpText').textContent = me.alive ? String(me.hp) : '💀';
    $('dashFill').style.width = me.dashReady ? '100%' : '20%';
    const icons = [];
    if (me.shield) icons.push('🛡️');
    if (me.speed) icons.push('⚡');
    if (me.rapid) icons.push('💥');
    if (me.mega) icons.push('🍔');
    $('powerIcons').textContent = icons.join(' ');
  }
  const t = snapshot.timeLeft || 0;
  $('timer').textContent = `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
  $('target').textContent = `First to ${snapshot.killTarget} 🍔`;
  const sorted = [...snapshot.players].sort((a, b) => b.score - a.score);
  const key = sorted.map(p => `${p.id}:${p.score}:${p.alive}`).join('|');
  if (key !== lastHud) {
    lastHud = key;
    $('scoreboard').innerHTML = sorted.map(p =>
      `<span class="score-chip ${p.id === myId ? 'me' : ''} ${p.alive ? '' : 'dead'}">${p.emoji} ${escapeHtml(p.name)} ${p.score}</span>`).join('');
  }
}

// -------------------------------------------------------------------- loop --
let lastT = performance.now();
function loop(t) {
  const dt = Math.min(0.05, (t - lastT) / 1000);
  lastT = t;
  if (!gameEl.classList.contains('hidden')) render(dt);
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
