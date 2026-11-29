/* Snack Attack! client — 3D (three.js) renderer + netcode + funny juice.
 * Skills applied: input-systems (named actions, edge vs held),
 * game-feel (trauma shake, squash, particles, hit-stop),
 * camera-systems (fixed arena framing), audio-design (SFX variation),
 * game-ui-ux (responsive HUD, safe areas, focusable controls).
 */
import { Arena3D } from './arena3d.js';
import { CharacterPreview } from './charPreview.js';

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
// Same order as server/index.js so the preview shows the snack you'll throw.
const FOODS = ['🍔', '🍩', '🍕', '🍟', '🧁', '🍦', '🌮', '🍪'];
const HIT_WORDS = ['BOOP!', 'SPLAT!', 'YUM!', 'OUCH!', 'BONK!', 'POW!'];
const PICKUP_TEXT = { heal: '+40 HP! ❤️', speed: 'ZOOMIES! ⚡', rapid: 'RAPID FIRE! 💥', shield: 'SHIELD! 🛡️', mega: 'MEGA SNACK! 🍔' };

// ------------------------------------------------------------- DOM helpers --
const $ = (id) => document.getElementById(id);
const lobbyEl = $('lobby'), gameEl = $('game'), canvas = $('gameCanvas');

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

// Two-finger drag on the game area = look around (mobile PUBG-style).
const lookPointers = new Map();
function bindTouchLook() {
  const stage = $('stage');
  if (!stage) return;
  stage.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse') return;
    // Ignore fingers that landed on the sticks/buttons.
    if (e.target.closest && e.target.closest('#touchUI')) return;
    lookPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  });
  stage.addEventListener('pointermove', (e) => {
    if (!lookPointers.has(e.pointerId)) return;
    const prev = lookPointers.get(e.pointerId);
    if (arena && lookPointers.size >= 2) {
      // Only with two fingers down, so single-tap aiming still works.
      arena.look(e.clientX - prev.x, e.clientY - prev.y, 0.005);
    }
    lookPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  });
  const clear = (e) => lookPointers.delete(e.pointerId);
  stage.addEventListener('pointerup', clear);
  stage.addEventListener('pointercancel', clear);
  stage.addEventListener('pointerleave', clear);
}
bindTouchLook();

function isTouchDevice() {
  return window.matchMedia && window.matchMedia('(hover: none), (pointer: coarse)').matches;
}

const keys = new Set();
const mouse = { x: WORLD_W / 2, y: WORLD_H / 2, down: false };
let seenBullets = new Set();
let trauma = 0;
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
    b.onclick = () => selectCharacter(ch.id);
    grid.appendChild(b);
  }
}

// ---------------------------------------------------- lobby 3D preview ----
let preview = null;
function currentChar() {
  return CHARACTERS.find((c) => c.id === selectedChar) || CHARACTERS[0];
}
function updatePreviewCaption() {
  const ch = currentChar();
  const food = FOODS[CHARACTERS.indexOf(ch) % FOODS.length];
  const nameEl = $('previewName'), foodEl = $('previewFood');
  if (nameEl) nameEl.textContent = ch.emoji + ' ' + ch.name;
  if (foodEl) foodEl.textContent = 'throws ' + food;
}
function selectCharacter(id) {
  ensureAudio(); sfx.click();
  selectedChar = id;
  localStorage.setItem('sa_char', id);
  buildCharGrid();
  updatePreviewCaption();
  if (preview) preview.setCharacter({ emoji: currentChar().emoji, color: currentChar().color, food: FOODS[CHARACTERS.indexOf(currentChar()) % FOODS.length] });
}
function stepCharacter(dir) {
  const i = CHARACTERS.findIndex((c) => c.id === selectedChar);
  selectCharacter(CHARACTERS[(i + dir + CHARACTERS.length) % CHARACTERS.length].id);
}
function initPreview() {
  const host = $('charPreview');
  if (!host) return;
  try {
    preview = new CharacterPreview(host);
    preview.setCharacter({
      emoji: currentChar().emoji,
      color: currentChar().color,
      food: FOODS[CHARACTERS.indexOf(currentChar()) % FOODS.length],
    });
    const loading = $('previewLoading');
    if (loading) loading.remove();
  } catch (err) {
    // No WebGL (old phone / blocked GPU): show a friendly fallback, keep playing.
    console.warn('3D preview unavailable:', err);
    const loading = $('previewLoading');
    if (loading) loading.textContent = '😢 3D preview needs WebGL — you can still play!';
    preview = null;
  }
}
const prevBtn = $('previewPrev'), nextBtn = $('previewNext');
if (prevBtn) prevBtn.onclick = () => stepCharacter(-1);
if (nextBtn) nextBtn.onclick = () => stepCharacter(1);

buildCharGrid();
updatePreviewCaption();
initPreview();
$('nameInput').value = myName;

// ---- Invite links -----------------------------------------------------------
// Opened from an invite (?room=CODE)? Then show exactly one obvious action:
// "join this room", and auto-connect so the friend only types a name.
const params = new URLSearchParams(location.search);
const urlRoom = (params.get('room') || '').trim().toUpperCase().slice(0, 4);
let invitedRoom = /^[A-Z0-9]{4}$/.test(urlRoom) ? urlRoom : null;

if (invitedRoom) {
  $('codeInput').value = invitedRoom;
  const hint = $('inviteHint');
  hint.classList.remove('hidden');
  hint.innerHTML = `🎉 You've been invited to room <b>${escapeHtml(invitedRoom)}</b> — type a name and press <b>Join Room</b>.`;
  $('joinBtn').textContent = `Join room ${invitedRoom}`;
  $('createBtn').classList.remove('btn-primary');
  $('createBtn').classList.add('btn-ghost');
  $('createBtn').textContent = 'or start your own room';
  $('nameInput').focus();
}

// Where the multiplayer server lives. Empty = same origin (normal hosting).
const SERVER_URL = ((window.SNACK_CONFIG && window.SNACK_CONFIG.serverUrl) || '').replace(/\/$/, '');

function connect() {
  if (socket) return socket;
  $('connecting').classList.remove('hidden');
  if (!window.io) {
    // The socket.io client script failed to load (bad serverUrl / server down).
    $('connecting').classList.add('hidden');
    $('lobbyError').textContent = SERVER_URL
      ? `😢 Can't reach the game server at ${SERVER_URL}. Is it running?`
      : '😢 Game server not configured — set serverUrl in config.js.';
    return null;
  }
  socket = io(SERVER_URL || undefined, { transports: ['websocket', 'polling'] });

  socket.io.on('reconnect_attempt', () => $('connecting').classList.remove('hidden'));
  socket.on('connect', () => {
    $('connecting').classList.add('hidden');
    clearLobbyError();
    if (pendingJoin) { const p = pendingJoin; pendingJoin = null; doJoin(p); }
  });
  socket.on('connect_error', () => {
    $('connecting').classList.add('hidden');
    $('lobbyError').textContent = '😢 Could not reach the game server. Check your connection, then try again.';
  });

  socket.on('joined', ({ code, playerId }) => {
    roomCode = code; myId = playerId;
    if (preview) preview.visible = false; // free the GPU for the match
    localStorage.setItem('sa_name', $('nameInput').value.trim());
    lobbyEl.classList.add('hidden');
    gameEl.classList.remove('hidden');
    ensureArena(); // warm up WebGL before the first snapshot arrives
    setTimeout(() => { if (arena) arena.resize(); }, 60);
    $('roomCode').textContent = code;
    $('bigCode').textContent = code;
    history.replaceState(null, '', `?room=${code}`);
    invitedRoom = null; // now it's our own room, not an invite banner
    toast(`🎉 Room ${code} — share it with your friend!`);
    // Sticks appear for coarse pointers (phone/tablet) — checked with matchMedia
    // rather than 'ontouchstart', which is also true on touch-screen laptops.
    if (isTouchDevice()) $('touchUI').classList.remove('hidden');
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
  clearLobbyError();
  const c = connect();
  if (c) c.emit('createRoom', {
    name: $('nameInput').value.trim() || 'Snacky',
    charId: selectedChar,
    botsEnabled: $('botsToggle').checked,
  });
};
let pendingJoin = null;
function clearLobbyError() { const el = $('lobbyError'); if (el) el.textContent = ''; }

function doJoin({ name, charId, code }) {
  // If the socket isn't open yet (cold-starting host), remember the intent and
  // fire it from the 'connect' handler instead of dropping it.
  if (!socket || !socket.connected) {
    if (!connect()) return; // serverUrl misconfigured; error already shown
    pendingJoin = { name, charId, code };
    return;
  }
  socket.emit('joinRoom', { name, charId, code });
}

$('joinBtn').onclick = () => {
  ensureAudio(); sfx.click();
  clearLobbyError();
  const code = $('codeInput').value.trim().toUpperCase();
  if (!code) { $('lobbyError').textContent = 'Type the 4-letter code first! 🔤'; return; }
  if (code.length !== 4) { $('lobbyError').textContent = 'Room codes are 4 characters (letters and numbers). 🔤'; return; }
  doJoin({ name: $('nameInput').value.trim() || 'Snacky', charId: selectedChar, code });
};

// Pressing Enter in the code field joins.
$('codeInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('joinBtn').click(); });
$('nameInput').addEventListener('keydown', (e) => {
  if (e.key !== 'Enter') return;
  if (invitedRoom) $('joinBtn').click(); else $('createBtn').click();
});
$('startBtn').onclick = () => { ensureAudio(); sfx.click(); socket && socket.emit('startGame'); };
$('againBtn').onclick = () => { ensureAudio(); sfx.click(); socket && socket.emit('startGame'); };
$('lobbyBtn').onclick = () => { ensureAudio(); sfx.click(); if (socket) socket.emit('leaveRoom'); location.search = ''; location.reload(); };
$('leaveBtn').onclick = () => { if (socket) socket.emit('leaveRoom'); location.search = ''; location.reload(); };
$('botsToggle2').onchange = (e) => socket && socket.emit('setBots', { enabled: e.target.checked });
$('shakeToggle').onchange = (e) => { shakeEnabled = e.target.checked; if (arena) arena.setShake(shakeEnabled); };
$('muteBtn').onclick = () => { muted = !muted; $('muteBtn').textContent = muted ? '🔇' : '🔊'; if (!muted) { ensureAudio(); sfx.click(); } };
$('tauntBtn').onclick = () => { socket && socket.emit('taunt'); };
function inviteLink() {
  // Points at this page (GitHub Pages or self-hosted), with the code inside.
  // The friend's browser then talks to SERVER_URL from config.js.
  return `${location.origin}${location.pathname}?room=${roomCode}`;
}
$('copyBtn').onclick = async () => {
  const link = inviteLink();
  try {
    await navigator.clipboard.writeText(link);
    toast('🔗 Invite link copied — send it to your friend!');
  } catch (e) {
    // Clipboard is blocked on insecure origins / some mobile browsers.
    window.prompt('Copy this invite link and send it to your friend:', link);
  }
};

function toast(msg) {
  const t = $('toast');
  t.textContent = msg; t.classList.add('show');
  clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), 2600);
}

// --------------------------------------------------------------------- fx --
// Visual effects are delegated to the 3D arena; only HUD-side feedback
// (kill feed, sounds, screen shake) stays here.
function addTrauma(n) { if (shakeEnabled) trauma = Math.min(1, trauma + n); }

function burst(x, y, n, colors, speed = 260) {
  if (!arena) return;
  const hex = parseInt(String(colors[0]).replace('#', ''), 16);
  arena.burst(x, y, n, hex, 2.2 + (speed / 260));
}
function confettiBurst() {
  if (!arena) return;
  const palette = [0xff6b9d, 0xfeca57, 0x55efc4, 0x74b9ff, 0xa29bfe];
  for (let i = 0; i < 14; i++) {
    arena.burst(rand(80, WORLD_W - 80), rand(60, WORLD_H - 60), 4, palette[i % palette.length], 4);
  }
}
function floater(x, y, text, color = '#fff') {
  if (arena) arena.floatText(x, y, text, color);
}
function addKillFeed(text) {
  const feed = $('killFeed');
  if (!feed) return;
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
      burst(e.x, e.y, 8, ['#feca57', '#ff9f43', '#fff'], 220);
      floater(e.x, e.y - 18, HIT_WORDS[Math.floor(Math.random() * HIT_WORDS.length)], '#ffe066');
      if (e.victimId === myId) { addTrauma(0.35); sfx.hit(); }
      else if (e.attackerId === myId) sfx.hit();
      break;
    }
    case 'kill': {
      burst(e.x, e.y, 26, ['#ff6b9d', '#feca57', '#55efc4', '#74b9ff'], 340);
      floater(e.x, e.y - 30, 'SPLAT! 💥', '#ff6b9d');
      addKillFeed(e.text);
      if (e.victimId === myId || e.killerId === myId) {
        addTrauma(0.6); sfx.kill();
        if (arena) arena.punch(e.killerId === myId ? 1 : 0.7);
      }
      else if (distToMe(e.x, e.y) < 500) sfx.kill();
      break;
    }
    case 'pickup': {
      burst(e.x, e.y, 12, ['#55efc4', '#feca57', '#fff'], 200);
      if (e.playerId === myId) { floater(e.x, e.y - 24, PICKUP_TEXT[e.puType] || 'YUM!', '#55efc4'); sfx.pickup(); }
      break;
    }
    case 'splat': burst(e.x, e.y, 5, ['#feca57'], 140); break;
    case 'shieldPop': burst(e.x, e.y, 10, ['#74b9ff'], 220); floater(e.x, e.y - 20, 'POP! 🛡️', '#74b9ff'); break;
    case 'dash': burst(e.x, e.y, 6, ['#dfe6e9'], 120); if (e.playerId === myId) sfx.dash(); break;
    case 'respawn': burst(e.x, e.y, 10, ['#55efc4'], 180); break;
    case 'powerupSpawn': burst(e.x, e.y, 6, ['#feca57'], 120); break;
    case 'taunt': {
      const who = snapshot && snapshot.players.find(p => p.id === e.playerId);
      if (who) floater(who.x, who.y - 46, e.text, '#ffffff');
      if (e.playerId === myId) sfx.taunt();
      break;
    }
    case 'matchStart':
      trauma = 0; seenBullets.clear();
      if (arena) { arena.trauma = 0; if (arena.resetRound) arena.resetRound(); }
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
  if (e.code === 'KeyR' && arena) arena.resetView();
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
// Keys/buttons can get stuck "held" if the player alt-tabs mid-press.
window.addEventListener('blur', () => { keys.clear(); mouse.down = false; touchMove = { x: 0, y: 0 }; touchAim = { x: 0, y: 0, active: false }; });
// In 3D the renderer sizes the canvas itself; the canvas fills the stage.
window.addEventListener('resize', () => { if (arena) arena.resize(); });

// Mouse aiming: raycast through the cursor onto the play plane, which gives
// real 3D aim (screenToWorld lives in the 3D renderer section below).
let looking = false;
let lastLook = { x: 0, y: 0 };

canvas.addEventListener('mousemove', (e) => {
  if (looking && arena) {
    // Right-drag (or middle-drag) orbits the view, PUBG style.
    arena.look(e.clientX - lastLook.x, e.clientY - lastLook.y);
    lastLook = { x: e.clientX, y: e.clientY };
    return;
  }
  const p = screenToWorld(e.clientX, e.clientY);
  if (p) { mouse.x = p.x; mouse.y = p.y; }
});

canvas.addEventListener('mousedown', (e) => {
  ensureAudio();
  if (e.button === 0) mouse.down = true;
  if (e.button === 2 || e.button === 1) {
    looking = true;
    lastLook = { x: e.clientX, y: e.clientY };
    canvas.style.cursor = 'grabbing';
    e.preventDefault();
  }
});
window.addEventListener('mouseup', (e) => {
  if (e.button === 0) mouse.down = false;
  if (looking) { looking = false; canvas.style.cursor = ''; }
});
canvas.addEventListener('mousedown', (e) => { ensureAudio(); if (e.button === 0) mouse.down = true; });
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
// Mouse aiming needs the pointer to stay inside the stage.
canvas.addEventListener('mouseleave', () => { mouse.down = false; });

// Camera turn keys (Q/E) run continuously, like a look stick.
function applyCameraKeys(dt) {
  if (!arena) return;
  let turn = 0;
  if (keys.has('KeyQ')) turn += 1;
  if (keys.has('KeyE')) turn -= 1;
  if (turn !== 0) arena.look(turn * 620 * dt, 0);
}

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
$('dashBtn').addEventListener('pointerdown', (e) => { e.preventDefault(); ensureAudio(); dashQueued = true; });
const tauntTouch = $('tauntTouch');
if (tauntTouch) {
  tauntTouch.addEventListener('pointerdown', (e) => {
    e.preventDefault(); ensureAudio();
    if (socket) socket.emit('taunt');
    tauntTouch.classList.add('bump');
    setTimeout(() => tauntTouch.classList.remove('bump'), 140);
  });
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
// --------------------------------------------------------------- 3D renderer --
// The heavy lifting lives in arena3d.js (three.js). This file keeps the netcode,
// input and HUD and just drives the scene.
let arena = null;
function ensureArena() {
  if (arena) return arena;
  try {
    arena = new Arena3D(canvas);
    arena.setShake(shakeEnabled);
    window.__arena = arena;
  } catch (err) {
    console.error('3D init failed:', err);
    showWebGLProblem(err);
  }
  return arena;
}

function showWebGLProblem(err) {
  const stage = $('stage');
  if (!stage || $('glFallback')) return;
  const box = document.createElement('div');
  box.id = 'glFallback';
  box.className = 'gl-fallback';
  box.innerHTML = `<b>😢 Your browser couldn't start 3D graphics.</b>
    <p>Try Chrome/Firefox/Safari on a device with hardware acceleration on.</p>
    <small>${escapeHtml(String(err && err.message || err))}</small>`;
  stage.appendChild(box);
}

// Particles/floaters are owned by the 3D scene now; keep the arrays harmless.
function burst3d(x, y, n, color, force) {
  if (!arena) return;
  const cols = Array.isArray(color) ? color : [color];
  const hex = cols.map(c => (typeof c === 'string' ? parseInt(c.replace('#', ''), 16) : c))[0];
  arena.burst(x, y, n, hex, force);
}

// Map the 2D fx palette to three colours.
const FX_COLOR = { hit: 0xffe066, kill: 0xff6b9d, pickup: 0x55efc4, shield: 0x74b9ff, splat: 0xff9f43, dash: 0xdfe6e9 };
const FX_LABEL = { hit: ['BOOP!', 'SPLAT!', 'YUM!', 'OUCH!', 'BONK!', 'POW!'], kill: 'SPLAT! 💥', shield: 'POP! 🛡️' };

function screenToWorld(clientX, clientY) {
  if (arena) {
    const hit = arena.pickAim(clientX, clientY);
    // Ignore hits outside the arena (the ray always meets the infinite plane,
    // so clamp instead of letting the camera aim at empty grass).
    if (hit && hit.x > -60 && hit.x < WORLD_W + 60 && hit.y > -60 && hit.y < WORLD_H + 60) return hit;
    if (hit) {
      return {
        x: Math.max(0, Math.min(WORLD_W, hit.x)),
        y: Math.max(0, Math.min(WORLD_H, hit.y)),
      };
    }
  }
  return { x: WORLD_W / 2, y: WORLD_H / 2 };
}

// One render loop for the whole client: in 3D the renderer has its own
// setAnimationLoop, so this only pushes server state + refreshes the HUD.
let lastT = performance.now();
let reducedFxUntil = 0;
function loop(t) {
  const dt = Math.min(0.05, (t - lastT) / 1000);
  lastT = t;
  const inGame = !gameEl.classList.contains('hidden');
  if (inGame) applyCameraKeys(dt);
  if (inGame && snapshot) {
    if (!arena) ensureArena();
    if (arena) {
      if (snapshot.obstacles) arena.setObstacles(snapshot.obstacles);
      arena.trauma = Math.max(arena.trauma, shakeEnabled ? trauma : 0);
      trauma = 0;
      arena.sync(snapshot, myId, dt);
      updateHud();
    }
  }
  requestAnimationFrame(loop);

// Debug/QA hook (also used by the headless mobile test).
window.__snack = {
  get selectedChar() { return selectedChar; },
  get preview() { return preview; },
  isTouchDevice,
  selectCharacter,
  stepCharacter,
};
}
requestAnimationFrame(loop);

// Debug/QA hook (also used by the headless mobile test).
window.__snack = {
  get selectedChar() { return selectedChar; },
  get preview() { return preview; },
  isTouchDevice,
  selectCharacter,
  stepCharacter,
};
