'use strict';
/**
 * Snack Attack! — multiplayer server
 * Authoritative simulation (30 ticks/sec) over Socket.IO.
 * Clients only send INPUT (move / aim / shoot / dash). The server owns
 * positions, bullets, health, scores and powerups — no client cheating.
 *
 * Engine note (gamedev router §7): custom Canvas2D + Node netcode.
 * No catalog skill covers Socket.IO, so netcode is bound from project
 * evidence; disciplines used: input-systems, game-feel, physics-tuning.
 */
const http = require('http');
const path = require('path');
const express = require('express');
const { Server } = require('socket.io');

// ---------------------------------------------------------------- tuning ---
const PORT = process.env.PORT || 3000;
const HOST = '0.0.0.0';
const WORLD_W = 1280;
const WORLD_H = 720;
const TICK_MS = 1000 / 30;
const PLAYER_R = 22;
const PLAYER_SPEED = 265;          // px/sec
const DASH_SPEED = 680;
const DASH_TIME = 0.18;            // sec
const DASH_COOLDOWN = 1.15;        // sec
const PLAYER_HP = 100;
const BULLET_SPEED = 640;
const BULLET_R = 11;
const BULLET_LIFE = 1.25;          // sec
const BULLET_DMG = 14;
const FIRE_INTERVAL = 0.16;        // sec between shots
const RAPID_INTERVAL = 0.07;
const RESPAWN_DELAY = 2.0;         // sec
const SPAWN_PROTECT = 1.0;         // sec
const KILL_TARGET = 10;
const MATCH_SECONDS = 300;         // 5 minutes
const MAX_PLAYERS = 8;
const POWERUP_EVERY = 6;           // sec
const POWERUP_LIFE = 15;           // sec

// Cute characters — emoji face + body colour. Stats are identical (fair!).
const CHARACTERS = [
  { id: 'cat',      emoji: '🐱', name: 'Cat',      color: '#ff9f43' },
  { id: 'bunny',    emoji: '🐰', name: 'Bunny',    color: '#ff6b9d' },
  { id: 'panda',    emoji: '🐼', name: 'Panda',    color: '#a29bfe' },
  { id: 'fox',      emoji: '🦊', name: 'Fox',      color: '#ff7675' },
  { id: 'frog',     emoji: '🐸', name: 'Frog',     color: '#55efc4' },
  { id: 'unicorn',  emoji: '🦄', name: 'Unicorn',  color: '#74b9ff' },
  { id: 'penguin',  emoji: '🐧', name: 'Penguin',  color: '#81ecec' },
  { id: 'bear',     emoji: '🐻', name: 'Bear',     color: '#fab1a0' },
];

// Funny food projectiles — each character shoots their own snack.
const FOODS = ['🍔', '🍩', '🍕', '🍟', '🧁', '🍦', '🌮', '🍪'];

const BOT_NAMES = ['Botty', 'Sir Snacks', 'Duchess Donut', 'Captain Crumb', 'Muffin Muncher', 'Waffle Wizard', 'Pudding Pal'];

const TAUNTS = [
  'Take that! 😜', 'Boop! 💥', 'You got served! 🍽️', 'Oopsie! 🙈',
  'Too slow! 🐌', 'Snack attack! 🍔', 'Nice try! 😂', 'Splat! 🎨',
  'Nom nom! 😋', 'Gotcha! 🎯', 'Oops — my bad! 🤭', 'Food fight! 🍟',
];

const KILL_LINES = [
  (k, v, f) => `${k} served ${v} a ${f}!`,
  (k, v, f) => `${v} got donut-holed by ${k}! 🍩`,
  (k, v, f) => `${k} splatted ${v} with a ${f}!`,
  (k, v, f) => `${v} was bonked by ${k}'s ${f}!`,
  (k, v, f) => `${k} sent ${v} flying with a ${f}!`,
  (k, v, f) => `${v} slipped on a ${f} thrown by ${k}!`,
];

// Arena obstacles (cute picnic tables / fridges) — solid rects.
const OBSTACLES = [
  { x: 600, y: 300, w: 80,  h: 120, emoji: '🧺', label: 'picnic' },
  { x: 300, y: 180, w: 110, h: 36,  emoji: '🪑', label: 'table' },
  { x: 870, y: 180, w: 110, h: 36,  emoji: '🪑', label: 'table' },
  { x: 300, y: 500, w: 110, h: 36,  emoji: '🪑', label: 'table' },
  { x: 870, y: 500, w: 110, h: 36,  emoji: '🪑', label: 'table' },
  { x: 120, y: 330, w: 36,  h: 60,  emoji: '🧊', label: 'fridge' },
  { x: 1124, y: 330, w: 36, h: 60,  emoji: '🧊', label: 'fridge' },
];

const SPAWNS = [
  { x: 90, y: 90 }, { x: 1190, y: 90 }, { x: 90, y: 630 },
  { x: 1190, y: 630 }, { x: 640, y: 90 }, { x: 640, y: 630 },
  { x: 90, y: 360 }, { x: 1190, y: 360 },
];

const POWERUP_TYPES = ['heal', 'speed', 'rapid', 'shield', 'mega'];
const POWERUP_EMOJI = { heal: '❤️', speed: '⚡', rapid: '💥', shield: '🛡️', mega: '🍔' };

// ---------------------------------------------------------------- helpers --
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const dist = (ax, ay, bx, by) => Math.hypot(bx - ax, by - ay);
const now = () => Date.now() / 1000;

function genCode() {
  const chars = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  let code;
  do {
    code = Array.from({ length: 4 }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
  } while (rooms.has(code));
  return code;
}

function sanitizeName(raw) {
  const clean = String(raw || '').replace(/[<>]/g, '').trim().slice(0, 14);
  return clean || `Snack${Math.floor(rand(100, 999))}`;
}

function randomSpawn() {
  const s = SPAWNS[Math.floor(Math.random() * SPAWNS.length)];
  return { x: s.x + rand(-20, 20), y: s.y + rand(-20, 20) };
}

function randomPowerupPos() {
  for (let i = 0; i < 20; i++) {
    const x = rand(70, WORLD_W - 70);
    const y = rand(70, WORLD_H - 70);
    if (!OBSTACLES.some(o => x > o.x - 30 && x < o.x + o.w + 30 && y > o.y - 30 && y < o.y + o.h + 30)) {
      return { x, y };
    }
  }
  return { x: WORLD_W / 2, y: WORLD_H / 2 };
}

// Circle vs rect: push the circle out of the rect. Returns true if collided.
function collideCircleRect(p, r, o) {
  const cx = clamp(p.x, o.x, o.x + o.w);
  const cy = clamp(p.y, o.y, o.y + o.h);
  const dx = p.x - cx;
  const dy = p.y - cy;
  const d2 = dx * dx + dy * dy;
  if (d2 >= r * r) return false;
  if (d2 > 0.0001) {
    const d = Math.sqrt(d2);
    p.x = cx + (dx / d) * r;
    p.y = cy + (dy / d) * r;
  } else {
    // Centre inside rect — push out along smallest penetration axis.
    const left = p.x - o.x, right = o.x + o.w - p.x;
    const top = p.y - o.y, bottom = o.y + o.h - p.y;
    const m = Math.min(left, right, top, bottom);
    if (m === left) p.x = o.x - r;
    else if (m === right) p.x = o.x + o.w + r;
    else if (m === top) p.y = o.y - r;
    else p.y = o.y + o.h + r;
  }
  return true;
}

function pointInObstacle(x, y, pad = 0) {
  return OBSTACLES.some(o => x > o.x - pad && x < o.x + o.w + pad && y > o.y - pad && y < o.y + o.h + pad);
}

// ------------------------------------------------------------------- state -
const rooms = new Map();
let nextId = 1;

function makePlayer(socketId, name, charId, isBot = false) {
  const ci = Math.max(0, CHARACTERS.findIndex(c => c.id === charId));
  const ch = CHARACTERS[ci] || CHARACTERS[0];
  const spawn = randomSpawn();
  return {
    id: socketId || `bot-${nextId++}`,
    name,
    charId: ch.id,
    emoji: ch.emoji,
    color: ch.color,
    food: FOODS[ci % FOODS.length],
    isBot,
    x: spawn.x, y: spawn.y, vx: 0, vy: 0,
    angle: 0,
    hp: PLAYER_HP,
    alive: true,
    respawnAt: 0,
    score: 0,
    deaths: 0,
    shieldUntil: 0,
    speedUntil: 0,
    rapidUntil: 0,
    mega: false,
    dashUntil: 0,
    dashCooldownUntil: 0,
    spawnProtectUntil: now() + SPAWN_PROTECT,
    lastShot: 0,
    input: { mx: 0, my: 0, aimX: 1, aimY: 0, shoot: false, dash: false },
    bot: { thinkAt: 0, tx: spawn.x, ty: spawn.y, strafe: 1 },
    squash: 0, // 0..1 hit squash, decays (game-feel)
  };
}

function publicPlayer(p) {
  return {
    id: p.id, name: p.name, charId: p.charId, emoji: p.emoji, color: p.color,
    food: p.food, isBot: p.isBot,
    x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10,
    angle: Math.round(p.angle * 100) / 100,
    hp: Math.max(0, Math.round(p.hp)), alive: p.alive,
    score: p.score, deaths: p.deaths,
    shield: p.shieldUntil > now(), speed: p.speedUntil > now(),
    rapid: p.rapidUntil > now(), mega: p.mega,
    dashing: p.dashUntil > now(),
    dashReady: p.dashCooldownUntil <= now(),
    protected: p.spawnProtectUntil > now(),
    squash: Math.round(p.squash * 100) / 100,
  };
}

function lobbyPayload(room) {
  return {
    code: room.code,
    hostId: room.hostId,
    started: room.started,
    over: room.over,
    botsEnabled: room.botsEnabled,
    killTarget: KILL_TARGET,
    matchSeconds: MATCH_SECONDS,
    players: [...room.players.values()].map(p => ({
      id: p.id, name: p.name, charId: p.charId, emoji: p.emoji,
      color: p.color, food: p.food, isBot: p.isBot, score: p.score,
    })),
  };
}

function broadcastLobby(room) {
  io.to(room.code).emit('lobby', lobbyPayload(room));
}

function broadcastSnapshot(room) {
  io.to(room.code).emit('state', {
    t: Date.now(),
    players: [...room.players.values()].map(publicPlayer),
    bullets: room.bullets.map(b => ({
      id: b.id, x: Math.round(b.x), y: Math.round(b.y),
      // Velocity lets the 3D client orient food models along their flight path.
      vx: Math.round(b.vx), vy: Math.round(b.vy),
      food: b.food, mega: b.mega, ownerId: b.ownerId,
    })),
    powerups: room.powerups.map(p => ({ id: p.id, type: p.type, emoji: POWERUP_EMOJI[p.type], x: Math.round(p.x), y: Math.round(p.y) })),
    timeLeft: room.started ? Math.max(0, Math.ceil(room.endsAt - now())) : 0,
    killTarget: KILL_TARGET,
    obstacles: OBSTACLES,
    world: { w: WORLD_W, h: WORLD_H },
  });
}

function fx(room, data) {
  io.to(room.code).emit('fx', data);
}

// ------------------------------------------------------------------- bots --
function botThink(room, bot) {
  const t = now();
  if (t < bot.bot.thinkAt) return;
  bot.bot.thinkAt = t + rand(0.2, 0.45); // human-ish reaction time

  // Nearest living enemy.
  let target = null, best = Infinity;
  for (const p of room.players.values()) {
    if (p.id === bot.id || !p.alive) continue;
    const d = dist(bot.x, bot.y, p.x, p.y);
    if (d < best) { best = d; target = p; }
  }
  if (!target) { bot.input.shoot = false; bot.input.mx = 0; bot.input.my = 0; return; }

  // Bots aim with a wobble so they're silly, not laser-accurate.
  const ang = Math.atan2(target.y - bot.y, target.x - bot.x);
  const wobble = rand(-0.13, 0.13);
  bot.input.aimX = Math.cos(ang + wobble);
  bot.input.aimY = Math.sin(ang + wobble);

  // Move: approach to mid-range, strafe, flee when hurt.
  let mx = 0, my = 0;
  if (bot.hp < 30 && best < 220) {
    mx = -Math.cos(ang); my = -Math.sin(ang);
    if (Math.random() < 0.3) bot.input.dash = true;
  } else {
    const want = best > 380 ? 1 : best < 180 ? -0.6 : 0.25;
    mx = Math.cos(ang) * want - Math.sin(ang) * bot.bot.strafe * 0.7;
    my = Math.sin(ang) * want + Math.cos(ang) * bot.bot.strafe * 0.7;
    if (Math.random() < 0.05) bot.bot.strafe *= -1;
    if (Math.random() < 0.02) bot.input.dash = true;
  }
  const len = Math.hypot(mx, my) || 1;
  bot.input.mx = mx / len; bot.input.my = my / len;
  bot.input.shoot = best < 520
    && Math.random() < 0.85
    && !pointInObstacle((bot.x + target.x) / 2, (bot.y + target.y) / 2, 0);
}

// Sync the bot roster to the room's intent: fill up to 4 players for solo
// testing, and drop bots again if the host turned them off.
function syncBots(room) {
  const humans = [...room.players.values()].filter(p => !p.isBot).length;
  const wantBots = room.botsEnabled
    ? Math.max(0, Math.min(4 - humans, MAX_PLAYERS - humans))
    : 0;
  let bots = [...room.players.values()].filter(p => p.isBot);

  if (bots.length > wantBots) {
    for (const b of bots.slice(wantBots)) room.players.delete(b.id);
    bots = bots.slice(0, wantBots);
  }
  const used = new Set([...room.players.values()].map(p => p.name));
  let added = 0;
  for (const name of BOT_NAMES) {
    if (bots.length + added >= wantBots) break;
    if (used.has(name)) continue;
    const ch = CHARACTERS[Math.floor(Math.random() * CHARACTERS.length)];
    const bot = makePlayer(null, name, ch.id, true);
    room.players.set(bot.id, bot);
    added++;
  }
}

// -------------------------------------------------------------- simulation -
function spawnPowerup(room) {
  const pos = randomPowerupPos();
  const type = POWERUP_TYPES[Math.floor(Math.random() * POWERUP_TYPES.length)];
  const pu = { id: nextId++, type, x: pos.x, y: pos.y, expiresAt: now() + POWERUP_LIFE };
  room.powerups.push(pu);
  fx(room, { type: 'powerupSpawn', x: pu.x, y: pu.y, emoji: POWERUP_EMOJI[type] });
}

function killPlayer(room, victim, killer) {
  victim.alive = false;
  victim.deaths++;
  victim.respawnAt = now() + RESPAWN_DELAY;
  victim.squash = 1;
  if (killer && killer.id !== victim.id) killer.score++;

  const line = killer && killer.id !== victim.id
    ? KILL_LINES[Math.floor(Math.random() * KILL_LINES.length)](killer.name, victim.name, killer.food)
    : `${victim.name} bonked themselves! 🤕`;
  fx(room, {
    type: 'kill', x: victim.x, y: victim.y,
    killerId: killer ? killer.id : null, victimId: victim.id,
    text: line, killerScore: killer ? killer.score : 0,
  });

  // Bots taunt after a kill (funny!).
  if (killer && killer.isBot && Math.random() < 0.5) {
    fx(room, { type: 'taunt', playerId: killer.id, text: TAUNTS[Math.floor(Math.random() * TAUNTS.length)] });
  }

  if (killer && killer.score >= KILL_TARGET) endGame(room, killer);
}

function endGame(room, winner) {
  if (room.over) return;
  room.over = true;
  room.started = false;
  const scores = [...room.players.values()]
    .map(p => ({ id: p.id, name: p.name, emoji: p.emoji, color: p.color, score: p.score, deaths: p.deaths }))
    .sort((a, b) => b.score - a.score);
  io.to(room.code).emit('gameOver', {
    winner: winner ? { id: winner.id, name: winner.name, emoji: winner.emoji } : (scores[0] || null),
    scores,
  });
  broadcastLobby(room);
}

function startMatch(room) {
  syncBots(room);
  room.started = true;
  room.over = false;
  room.endsAt = now() + MATCH_SECONDS;
  room.bullets = [];
  room.powerups = [];
  room.lastPowerupAt = now();
  for (const p of room.players.values()) {
    const s = randomSpawn();
    p.x = s.x; p.y = s.y; p.vx = 0; p.vy = 0;
    p.hp = PLAYER_HP; p.alive = true; p.score = 0; p.deaths = 0;
    p.shieldUntil = 0; p.speedUntil = 0; p.rapidUntil = 0; p.mega = false;
    p.dashUntil = 0; p.dashCooldownUntil = 0;
    p.spawnProtectUntil = now() + SPAWN_PROTECT;
    p.input = { mx: 0, my: 0, aimX: 1, aimY: 0, shoot: false, dash: false };
  }
  for (let i = 0; i < 3; i++) spawnPowerup(room);
  broadcastLobby(room);
  broadcastSnapshot(room);
  fx(room, { type: 'matchStart' });
}

function step(room, dt) {
  const t = now();

  // Match timer.
  if (room.started && t >= room.endsAt) {
    const sorted = [...room.players.values()].sort((a, b) => b.score - a.score);
    endGame(room, sorted[0] || null);
    return;
  }

  // Powerup spawner.
  if (room.started && t - room.lastPowerupAt >= POWERUP_EVERY) {
    room.lastPowerupAt = t;
    if (room.powerups.length < 5) spawnPowerup(room);
  }
  room.powerups = room.powerups.filter(p => p.expiresAt > t);

  for (const p of room.players.values()) {
    if (p.isBot) botThink(room, p);

    // Respawn.
    if (!p.alive) {
      if (t >= p.respawnAt) {
        const s = randomSpawn();
        p.x = s.x; p.y = s.y; p.hp = PLAYER_HP; p.alive = true;
        p.spawnProtectUntil = t + SPAWN_PROTECT;
        p.shieldUntil = 0; p.speedUntil = 0; p.rapidUntil = 0; p.mega = false;
        fx(room, { type: 'respawn', playerId: p.id, x: p.x, y: p.y });
      }
      continue;
    }

    p.squash = Math.max(0, p.squash - dt * 4);

    const inp = p.input;
    // Aim angle from input vector (mouse direction sent by client).
    if (Math.abs(inp.aimX) > 0.01 || Math.abs(inp.aimY) > 0.01) {
      p.angle = Math.atan2(inp.aimY, inp.aimX);
    }

    // Movement (named actions: move / dash — input-systems).
    let speed = PLAYER_SPEED * (p.speedUntil > t ? 1.45 : 1);
    let mx = inp.mx, my = inp.my;
    const mlen = Math.hypot(mx, my);
    if (mlen > 1) { mx /= mlen; my /= mlen; }

    if (inp.dash && p.dashCooldownUntil <= t && mlen > 0.1) {
      p.dashUntil = t + DASH_TIME;
      p.dashCooldownUntil = t + DASH_COOLDOWN;
      p.dashDirX = mx / (mlen || 1); p.dashDirY = my / (mlen || 1);
      fx(room, { type: 'dash', playerId: p.id, x: p.x, y: p.y });
    }
    inp.dash = false; // consume edge-triggered dash

    if (p.dashUntil > t) {
      p.x += (p.dashDirX || mx) * DASH_SPEED * dt;
      p.y += (p.dashDirY || my) * DASH_SPEED * dt;
    } else {
      p.x += mx * speed * dt;
      p.y += my * speed * dt;
    }

    // World bounds + obstacles.
    p.x = clamp(p.x, PLAYER_R, WORLD_W - PLAYER_R);
    p.y = clamp(p.y, PLAYER_R, WORLD_H - PLAYER_R);
    for (const o of OBSTACLES) collideCircleRect(p, PLAYER_R, o);

    // Soft body separation so players can't stack into one blob.
    for (const q of room.players.values()) {
      if (q.id === p.id || !q.alive) continue;
      const dx = p.x - q.x, dy = p.y - q.y;
      const d = Math.hypot(dx, dy) || 0.001;
      const minD = PLAYER_R * 1.7;
      if (d < minD) {
        const push = (minD - d) / 2;
        p.x += (dx / d) * push; p.y += (dy / d) * push;
        q.x -= (dx / d) * push; q.y -= (dy / d) * push;
        q.x = clamp(q.x, PLAYER_R, WORLD_W - PLAYER_R);
        q.y = clamp(q.y, PLAYER_R, WORLD_H - PLAYER_R);
        for (const o of OBSTACLES) collideCircleRect(q, PLAYER_R, o);
      }
    }
    p.x = clamp(p.x, PLAYER_R, WORLD_W - PLAYER_R);
    p.y = clamp(p.y, PLAYER_R, WORLD_H - PLAYER_R);
    for (const o of OBSTACLES) collideCircleRect(p, PLAYER_R, o);

    // Shooting.
    const interval = p.rapidUntil > t ? RAPID_INTERVAL : FIRE_INTERVAL;
    if (inp.shoot && t - p.lastShot >= interval) {
      p.lastShot = t;
      const mega = p.mega;
      p.mega = false;
      const gx = p.x + Math.cos(p.angle) * (PLAYER_R + 8);
      const gy = p.y + Math.sin(p.angle) * (PLAYER_R + 8);
      room.bullets.push({
        id: nextId++, ownerId: p.id,
        x: gx, y: gy,
        vx: Math.cos(p.angle) * BULLET_SPEED,
        vy: Math.sin(p.angle) * BULLET_SPEED,
        life: BULLET_LIFE, dmg: mega ? 34 : BULLET_DMG,
        food: p.food, mega, r: mega ? 18 : BULLET_R,
      });
    }

    // Powerup pickup.
    for (let i = room.powerups.length - 1; i >= 0; i--) {
      const pu = room.powerups[i];
      if (dist(p.x, p.y, pu.x, pu.y) < PLAYER_R + 16) {
        if (pu.type === 'heal') p.hp = Math.min(PLAYER_HP, p.hp + 40);
        else if (pu.type === 'speed') p.speedUntil = t + 8;
        else if (pu.type === 'rapid') p.rapidUntil = t + 8;
        else if (pu.type === 'shield') p.shieldUntil = t + 10;
        else if (pu.type === 'mega') p.mega = true;
        room.powerups.splice(i, 1);
        fx(room, { type: 'pickup', playerId: p.id, x: pu.x, y: pu.y, puType: pu.type, emoji: POWERUP_EMOJI[pu.type] });
      }
    }
  }

  // Bullets.
  for (let i = room.bullets.length - 1; i >= 0; i--) {
    const b = room.bullets[i];
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.life -= dt;
    let dead = b.life <= 0 || b.x < -20 || b.x > WORLD_W + 20 || b.y < -20 || b.y > WORLD_H + 20;

    if (!dead && pointInObstacle(b.x, b.y, 0)) {
      dead = true;
      fx(room, { type: 'splat', x: b.x, y: b.y, food: b.food });
    }

    if (!dead) {
      for (const p of room.players.values()) {
        if (p.id === b.ownerId || !p.alive) continue;
        if (p.spawnProtectUntil > t) continue;
        if (dist(b.x, b.y, p.x, p.y) < b.r + PLAYER_R) {
          dead = true;
          const owner = room.players.get(b.ownerId);
          if (p.shieldUntil > t) {
            p.shieldUntil = 0;
            fx(room, { type: 'shieldPop', x: b.x, y: b.y, victimId: p.id });
          } else {
            p.hp -= b.dmg;
            p.squash = 1;
            // Knockback (game-feel).
            const ka = Math.atan2(b.vy, b.vx);
            p.x += Math.cos(ka) * 14; p.y += Math.sin(ka) * 14;
            for (const o of OBSTACLES) collideCircleRect(p, PLAYER_R, o);
            p.x = clamp(p.x, PLAYER_R, WORLD_W - PLAYER_R);
            p.y = clamp(p.y, PLAYER_R, WORLD_H - PLAYER_R);
            fx(room, { type: 'hit', x: b.x, y: b.y, victimId: p.id, attackerId: b.ownerId, dmg: b.dmg, food: b.food });
            if (p.hp <= 0) killPlayer(room, p, owner);
          }
          break;
        }
      }
    }
    if (dead) room.bullets.splice(i, 1);
  }
}

// ------------------------------------------------------------------- http --
const app = express();
const server = http.createServer(app);
// `origin: '*'` is deliberate: the page may be served from GitHub Pages (or any
// static host) while this server runs elsewhere. Auth is per-room-code, and the
// server is authoritative, so a permissive origin does not weaken the game.
const io = new Server(server, {
  cors: { origin: '*', methods: ['GET', 'POST'] },
  transports: ['websocket', 'polling'],
});

app.use(express.static(path.join(__dirname, '..', 'public')));
// Serve three.js from node_modules so the client never depends on a CDN
// (sandboxed/preview browsers can only reach our own origin).
const THREE_DIR = path.join(__dirname, '..', 'node_modules', 'three');
app.use('/vendor/three/build', express.static(path.join(THREE_DIR, 'build')));
app.use('/vendor/three/addons', express.static(path.join(THREE_DIR, 'examples', 'jsm')));
app.get('/health', (_req, res) => res.json({ ok: true, rooms: rooms.size, players: [...rooms.values()].reduce((n, r) => n + r.players.size, 0) }));

// ---------------------------------------------------------------- sockets --
io.on('connection', (socket) => {
  let myRoom = null;
  let myPlayerId = null;

  socket.on('createRoom', ({ name, charId, botsEnabled } = {}) => {
    const code = genCode();
    const room = {
      code, hostId: socket.id, players: new Map(),
      bullets: [], powerups: [], started: false, over: false,
      botsEnabled: botsEnabled !== false, endsAt: 0, lastPowerupAt: 0,
    };
    rooms.set(code, room);
    const player = makePlayer(socket.id, sanitizeName(name), charId, false);
    room.players.set(player.id, player);
    myRoom = room; myPlayerId = player.id;
    socket.join(code);
    socket.emit('joined', { code, playerId: player.id });
    broadcastLobby(room);
  });

  socket.on('joinRoom', ({ code, name, charId } = {}) => {
    const room = rooms.get(String(code || '').trim().toUpperCase());
    if (!room) return socket.emit('gameError', { message: 'Room not found 😢 Check the code and try again!' });
    if (room.players.size >= MAX_PLAYERS) return socket.emit('gameError', { message: 'Room is full! 🐷' });
    if (room.started) return socket.emit('gameError', { message: 'Match already started — wait for the next round! ⏳' });
    const player = makePlayer(socket.id, sanitizeName(name), charId, false);
    room.players.set(player.id, player);
    myRoom = room; myPlayerId = player.id;
    socket.join(room.code);
    socket.emit('joined', { code: room.code, playerId: player.id });
    broadcastLobby(room);
  });

  socket.on('setBots', ({ enabled } = {}) => {
    if (!myRoom || socket.id !== myRoom.hostId) return;
    myRoom.botsEnabled = !!enabled;
    // Bots only pad the pre-match lobby; mid-match roster changes stay put.
    if (!myRoom.started) syncBots(myRoom);
    broadcastLobby(myRoom);
  });

  socket.on('startGame', () => {
    if (!myRoom || socket.id !== myRoom.hostId) return;
    if (myRoom.players.size < 1) return;
    startMatch(myRoom);
  });

  socket.on('input', (data = {}) => {
    if (!myRoom || !myPlayerId) return;
    const p = myRoom.players.get(myPlayerId);
    if (!p || p.isBot) return;
    p.input.mx = clamp(Number(data.mx) || 0, -1, 1);
    p.input.my = clamp(Number(data.my) || 0, -1, 1);
    p.input.aimX = clamp(Number(data.aimX) || 0, -1, 1);
    p.input.aimY = clamp(Number(data.aimY) || 0, -1, 1);
    p.input.shoot = !!data.shoot;
    if (data.dash) p.input.dash = true;
  });

  socket.on('taunt', () => {
    if (!myRoom || !myPlayerId) return;
    const p = myRoom.players.get(myPlayerId);
    if (!p || !p.alive) return;
    fx(myRoom, { type: 'taunt', playerId: p.id, text: TAUNTS[Math.floor(Math.random() * TAUNTS.length)] });
  });

  socket.on('leaveRoom', () => leaveRoom());

  socket.on('disconnect', () => leaveRoom());

  function leaveRoom() {
    if (!myRoom || !myPlayerId) return;
    const room = myRoom;
    room.players.delete(myPlayerId);
    socket.leave(room.code);
    myRoom = null; myPlayerId = null;

    // A room with no humans left is dead weight — drop it (and its bots)
    // instead of letting an empty bot party linger forever.
    const humans = [...room.players.values()].filter(p => !p.isBot);
    if (humans.length === 0) {
      rooms.delete(room.code);
      return;
    }
    // Promote next human to host.
    if (room.hostId && !room.players.has(room.hostId)) {
      room.hostId = humans[0].id;
    }
    if (room.started) room.started = false; // back to the lobby for the next round
    syncBots(room);
    broadcastLobby(room);
  }
});

// Main loop — one interval drives every room.
setInterval(() => {
  for (const room of rooms.values()) {
    if (!room.started) continue;
    step(room, TICK_MS / 1000);
    broadcastSnapshot(room);
  }
}, TICK_MS);

server.listen(PORT, HOST, () => {
  console.log(`🍔 Snack Attack! server listening on http://${HOST}:${PORT}`);
});
