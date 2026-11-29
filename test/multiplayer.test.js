'use strict';
/**
 * Headless multiplayer smoke test.
 * Boots the real server in-process, connects two fake clients, creates a room,
 * has one join by code, starts a match, and asserts that:
 *   - the join-by-code handshake works and both players appear in the lobby
 *   - the server streams authoritative 'state' snapshots at ~30 Hz
 *   - inputs actually move the player (server-side movement, not client)
 *   - shooting creates bullets, and a hit eventually kills + scores a splat
 * Run with: npm test
 */
const { spawn } = require('child_process');
const { io } = require('socket.io-client');

const PORT = 4599;
const URL = `http://127.0.0.1:${PORT}`;
let failures = 0;
const check = (cond, label, extra = '') => {
  if (cond) console.log(`  ✅ ${label}`);
  else { failures++; console.log(`  ❌ ${label} ${extra}`); }
};
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

// Spawns are random, so tests must find *open* directions instead of assuming
// a free lane. Returns the first of 16 headings with a clear ray of `len`.
const WORLD = { w: 1280, h: 720 };
function freeRay(x, y, obstacles, len = 420) {
  for (let i = 0; i < 16; i++) {
    const ang = (i / 16) * Math.PI * 2;
    const dx = Math.cos(ang), dy = Math.sin(ang);
    let ok = true;
    for (let t = 20; t <= len; t += 20) {
      const px = x + dx * t, py = y + dy * t;
      if (px < 30 || px > WORLD.w - 30 || py < 30 || py > WORLD.h - 30) { ok = false; break; }
      if (obstacles.some(o => px > o.x - 18 && px < o.x + o.w + 18 && py > o.y - 18 && py < o.y + o.h + 18)) { ok = false; break; }
    }
    if (ok) return { x: dx, y: dy };
  }
  return null;
}
const myPlayer = (sock, state, id) => state.players.find(p => p.id === id);
const once = (sock, ev, ms = 4000) => new Promise((resolve, reject) => {
  const t = setTimeout(() => reject(new Error(`timeout waiting for "${ev}"`)), ms);
  sock.once(ev, (data) => { clearTimeout(t); resolve(data); });
});

(async () => {
  console.log('\n🍔 Snack Attack! multiplayer test\n');
  const server = spawn(process.execPath, ['server/index.js'], {
    env: { ...process.env, PORT: String(PORT) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  server.stderr.on('data', d => console.error('[server]', String(d).trim()));

  const waitForBoot = async () => {
    for (let i = 0; i < 60; i++) {
      try {
        const res = await fetch(`${URL}/health`);
        if (res.ok) return await res.json();
      } catch (_) { /* not up yet */ }
      await sleep(100);
    }
    throw new Error('server did not boot');
  };

  let a, b;
  try {
    const health = await waitForBoot();
    check(health.ok === true, 'server boots and answers /health', JSON.stringify(health));

    // --- client A creates a room -------------------------------------------
    a = io(URL, { transports: ['websocket'] });
    await once(a, 'connect');
    // Subscribe before emitting: the server sends 'joined' and 'lobby' back to
    // back, and waiting on the first can miss the second.
    const joinedAP = once(a, 'joined');
    const lobbyAP = once(a, 'lobby');
    a.emit('createRoom', { name: 'Alice', charId: 'cat', botsEnabled: false });
    const joinedA = await joinedAP;
    check(/^[A-Z0-9]{4}$/.test(joinedA.code), 'createRoom returns a 4-char room code', joinedA.code);
    const lobbyA = await lobbyAP;
    check(lobbyA.players.length === 1 && lobbyA.players[0].name === 'Alice', 'host is in the lobby alone');
    check(lobbyA.players[0].emoji === '🐱' && lobbyA.players[0].food === '🍔', 'character emoji + food are assigned');

    // --- client B joins by the code ---------------------------------------
    const wrong = io(URL, { transports: ['websocket'] });
    await once(wrong, 'connect');
    const errP = once(wrong, 'gameError');
    wrong.emit('joinRoom', { code: 'ZZZZ', name: 'Ghost', charId: 'fox' });
    const err = await errP;
    check(/not found/i.test(err.message), 'bad room code produces a friendly error', JSON.stringify(err));
    wrong.close();

    b = io(URL, { transports: ['websocket'] });
    await once(b, 'connect');
    const lobbyBoth = once(a, 'lobby');
    const joinedBP = once(b, 'joined');
    b.emit('joinRoom', { code: joinedA.code, name: 'Bob', charId: 'panda' });
    const joinedB = await joinedBP;
    check(joinedB.code === joinedA.code, 'friend joins the same room by code');
    check(joinedB.playerId !== joinedA.playerId, 'each player gets a distinct id');
    const lob = await lobbyBoth;
    check(lob.players.length === 2, 'both players listed in lobby', `got ${lob.players.length}`);
    check(lob.hostId === joinedA.playerId, 'first player stays host');

    // --- start the match ---------------------------------------------------
    const statePromise = once(a, 'state', 3000);
    a.emit('startGame');
    const s0 = await statePromise;
    check(Array.isArray(s0.bullets) && s0.players.length === 2, 'match starts and streams state');
    check(s0.players.every(p => p.hp === 100 && p.alive), 'players spawn at full HP');
    check(s0.obstacles.length > 0 && s0.world.w === 1280, 'arena + obstacle layout is sent');

    // Sample the tick rate over ~1s.
    let ticks = 0;
    const counter = () => { ticks++; };
    a.on('state', counter);
    await sleep(1000);
    a.off('state', counter);
    check(ticks >= 20 && ticks <= 45, 'server streams ~30 snapshots/sec', `got ${ticks}`);

    // --- server-authoritative movement -------------------------------------
    // Some spawns sit against a fridge, so pick a heading with open space.
    const before = await new Promise(res => a.once('state', s => res(myPlayer(a, s, joinedA.playerId))));
    const open = freeRay(before.x, before.y, s0.obstacles, 140);
    check(!!open, 'spawn had at least one open direction to walk');
    const dir = open || { x: 1, y: 0 };
    a.emit('input', { mx: dir.x, my: dir.y, aimX: dir.x, aimY: dir.y, shoot: false, dash: false });
    await sleep(700);
    const after = await new Promise(res => a.once('state', s => res(myPlayer(a, s, joinedA.playerId))));
    const moved = Math.hypot(after.x - before.x, after.y - before.y);
    check(moved > 25, 'movement input moves the player on the server', `moved ${moved.toFixed(1)}px`);

    // --- shooting creates bullets -----------------------------------------
    // Fire along open ground: a shot against a wall/table can be consumed on
    // the very tick it spawns, before any snapshot can report it.
    const cur = await new Promise(res => a.once('state', s => res(myPlayer(a, s, joinedA.playerId))));
    const shootDir = freeRay(cur.x, cur.y, s0.obstacles, 300)
      || freeRay(cur.x, cur.y, s0.obstacles, 180)
      || freeRay(cur.x, cur.y, s0.obstacles, 110);
    let sawBullet = false;
    const bulletWatcher = (s) => {
      if (s.bullets.some(bl => bl.ownerId === joinedA.playerId)) sawBullet = true;
    };
    a.on('state', bulletWatcher);
    a.emit('input', { mx: 0, my: 0, aimX: shootDir.x, aimY: shootDir.y, shoot: true, dash: false });
    await sleep(500);
    a.off('state', bulletWatcher);
    check(sawBullet, 'holding fire spawns authoritative food projectiles');
    a.emit('input', { mx: 0, my: 0, aimX: 1, aimY: 0, shoot: false });

    // --- a splat scores a point -------------------------------------------
    // Alice chases Bob and only fires with a clear line of sight; when a
    // picnic table is in the way she strafes around it like a real player.
    // Spawns are random, so the test must path around the arena obstacles.
    const segHitsRect = (x1, y1, x2, y2, r) => {
      const steps = 24;
      for (let i = 1; i < steps; i++) {
        const t = i / steps, x = x1 + (x2 - x1) * t, y = y1 + (y2 - y1) * t;
        if (x > r.x - 6 && x < r.x + r.w + 6 && y > r.y - 6 && y < r.y + r.h + 6) return true;
      }
      return false;
    };
    let latest = s0;
    const track = (s) => { latest = s; };
    a.on('state', track);
    let scored = false, bobHpDropped = false, strafeDir = 1;
    for (let i = 0; i < 220 && !scored; i++) {
      const me = latest.players.find(p => p.id === joinedA.playerId);
      const foe = latest.players.find(p => p.id === joinedB.playerId);
      if (!me || !foe) break;
      if (me.score > 0) { scored = true; break; }
      if (foe.hp < 100) bobHpDropped = true;
      const dx = foe.x - me.x, dy = foe.y - me.y;
      const len = Math.hypot(dx, dy) || 1;
      const ux = dx / len, uy = dy / len;
      const clear = !latest.obstacles.some(o => segHitsRect(me.x, me.y, foe.x, foe.y, o));
      let mx = 0, my = 0;
      if (len > 300) { mx = ux; my = uy; }
      if (!clear) {
        // Orbit around the blocking furniture instead of hugging it.
        mx = -uy * strafeDir + ux * 0.4;
        my = ux * strafeDir + uy * 0.4;
        if (i % 25 === 0) strafeDir *= -1;
      }
      const ml = Math.hypot(mx, my) || 1;
      a.emit('input', {
        mx: mx / ml, my: my / ml,
        aimX: ux, aimY: uy, shoot: clear && len < 620,
      });
      b.emit('input', { mx: 0, my: 0, aimX: -ux, aimY: -uy, shoot: false });
      await sleep(80);
    }
    a.off('state', track);
    a.emit('input', { mx: 0, my: 0, aimX: 1, aimY: 0, shoot: false });
    check(bobHpDropped || scored, 'food projectiles damage the target on hit');
    check(scored, 'landing hits damages and scores a splat (first to 10 logic active)');

    // --- lobby returns to non-started on leave -----------------------------
    const lobbyAfterLeave = once(a, 'lobby', 3000);
    b.emit('leaveRoom');
    const l2 = await lobbyAfterLeave;
    check(l2.players.length === 1, 'friend leaving updates the lobby for everyone', `got ${l2.players.length}`);
  } catch (e) {
    failures++;
    console.log('  ❌ fatal:', e.message);
  } finally {
    if (a) a.close();
    if (b) b.close();
    server.kill('SIGTERM');
  }

  console.log(failures === 0 ? '\n🎉 All multiplayer checks passed!\n' : `\n💥 ${failures} check(s) failed\n`);
  process.exit(failures === 0 ? 0 : 1);
})();
