/**
 * Proves the "GitHub Pages front-end + hosted game server" split works:
 * the page is served from one origin, the Socket.IO server from another, and
 * two players still create/join/play across that boundary.
 *
 * Run against a live server:  node test/external.test.mjs [serverUrl]
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { io } from 'socket.io-client';

const here = path.dirname(fileURLToPath(import.meta.url));
const SERVER = process.argv[2] || 'http://127.0.0.1:3000';
const PAGE_PORT = 4598;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const once = (s, ev, ms = 6000) => new Promise((res, rej) => {
  const t = setTimeout(() => rej(new Error(`timeout waiting for "${ev}"`)), ms);
  s.once(ev, (d) => { clearTimeout(t); res(d); });
});

let bad = 0;
const check = (c, l, extra = '') => { if (c) console.log('✅', l); else { bad++; console.log('❌', l, extra); } };

// --- 1. a plain static server standing in for GitHub Pages ------------------
const MIME = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css' };
const staticServer = http.createServer((req, res) => {
  const rel = decodeURIComponent(req.url.split('?')[0]);
  const file = path.join(here, '..', 'public', rel === '/' ? 'index.html' : rel);
  if (!file.startsWith(path.join(here, '..', 'public')) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404); res.end('not found'); return;
  }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => staticServer.listen(PAGE_PORT, '127.0.0.1', r));
const PAGE = `http://127.0.0.1:${PAGE_PORT}`;
console.log(`page origin: ${PAGE}\nserver origin: ${SERVER}\n`);

try {
  // the static page must not try to reach the server on its own origin
  const html = await (await fetch(`${PAGE}/`)).text();
  check(html.includes('config.js'), 'page loads config.js (serverUrl hook)');
  check(!html.includes('<script src="/socket.io/socket.io.js"></script>'),
    'socket.io client is loaded from the configured server, not the page origin');
  const cfg = await (await fetch(`${PAGE}/config.js`)).text();
  check(/serverUrl/.test(cfg), 'config.js exposes serverUrl');

  // socket.io client must be downloadable cross-origin from the game server
  const sockJs = await fetch(`${SERVER}/socket.io/socket.io.js`, { headers: { Origin: PAGE } });
  check(sockJs.ok, 'socket.io client is served cross-origin by the game server', `${sockJs.status}`);
  check(sockJs.headers.get('access-control-allow-origin') === '*', 'server sends permissive CORS for the client script');

  // --- 2. two players across origins, with an Origin header like a browser --
  const host = io(SERVER, { transports: ['websocket'], extraHeaders: { Origin: PAGE } });
  await once(host, 'connect');
  host.emit('createRoom', { name: 'PagesHost', charId: 'cat', botsEnabled: false });
  const joined = await once(host, 'joined');
  check(/^[A-Z0-9]{4}$/.test(joined.code), 'room created from a cross-origin client', joined.code);

  const friend = io(SERVER, { transports: ['websocket'], extraHeaders: { Origin: PAGE } });
  await once(friend, 'connect');
  const lobbyP = once(host, 'lobby');
  friend.emit('joinRoom', { code: joined.code, name: 'PagesFriend', charId: 'panda' });
  const fj = await once(friend, 'joined');
  check(fj.code === joined.code, 'friend joins from the static page origin');
  const lob = await lobbyP;
  check(lob.players.length === 2, 'both players share the room across origins');

  // --- 3. the invite URL a Pages user would copy ----------------------------
  const invite = `${PAGE}/?room=${joined.code}`;
  const parsed = new URL(invite);
  check(parsed.searchParams.get('room') === joined.code, 'Pages invite link carries the code', invite);
  check(parsed.origin === PAGE, 'invite link points at the page origin (not the API origin)');

  // --- 4. play a bit to prove the stream works cross-origin ----------------
  const stateP = once(friend, 'state');
  host.emit('startGame');
  const st = await stateP;
  check(st.players.length === 2 && st.bullets !== undefined, 'live match state reaches the cross-origin client');
  let ticks = 0;
  const c = () => { ticks++; };
  friend.on('state', c);
  await sleep(700);
  friend.off('state', c);
  check(ticks > 10, 'sustained snapshot stream over the cross-origin socket', `${ticks} in 700ms`);

  host.close(); friend.close();
} catch (e) {
  bad++;
  console.log('❌ fatal:', e.message);
} finally {
  staticServer.close();
}

await sleep(100);
console.log(bad ? `\n❌ ${bad} problem(s)\n` : '\n✅ static front-end + remote server verified\n');
process.exit(bad ? 1 : 0);
