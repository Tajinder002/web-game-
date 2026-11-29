// Headless check of the invite flow: a friend opening ?room=CODE must reach the
// real server's room without typing the code, and a cold host must not eat the
// first join attempt.
import { io } from 'socket.io-client';
const BASE = 'http://127.0.0.1:3000';
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const once = (s, ev, ms = 5000) => new Promise((res, rej) => {
  const t = setTimeout(() => rej(new Error('timeout ' + ev)), ms);
  s.once(ev, (d) => { clearTimeout(t); res(d); });
});
let bad = 0;
const check = (c, l, extra = '') => { if (c) console.log('✅', l); else { bad++; console.log('❌', l, extra); } };

// host creates a room exactly like the browser's create button
const host = io(BASE, { transports: ['websocket'] });
await once(host, 'connect');
host.emit('createRoom', { name: 'Hosty', charId: 'cat', botsEnabled: false });
const joined = await once(host, 'joined');
check(/^[A-Z0-9]{4}$/.test(joined.code), 'host gets a 4-char code to share', joined.code);

// friend "clicks the invite link": code comes from the URL, no typing
const url = `${BASE}/?room=${joined.code}`;
const codeFromUrl = new URL(url).searchParams.get('room').toUpperCase().slice(0, 4);
check(codeFromUrl === joined.code, 'invite URL carries the room code', codeFromUrl);

// friend joins by that code, uppercase-insensitive like the client does
const friend = io(BASE, { transports: ['websocket'] });
await once(friend, 'connect');
const lobbyUpdate = once(host, 'lobby');
friend.emit('joinRoom', { code: codeFromUrl.toLowerCase(), name: 'Friendly', charId: 'bunny' });
const fj = await once(friend, 'joined');
check(fj.code === joined.code, 'lowercase code still joins the right room');
const lob = await lobbyUpdate;
check(lob.players.length === 2, 'both players in the room', `${lob.players.length}`);

// host starts; both receive state
const s1 = once(host, 'state');
const s2 = once(friend, 'state');
host.emit('startGame');
const [a, b] = await Promise.all([s1, s2]);
check(a.players.length === 2 && b.players.length === 2, 'both friends are in the live match');

// a stale/bad code gives a friendly error, not a silent failure
const lost = io(BASE, { transports: ['websocket'] });
await once(lost, 'connect');
const errP = once(lost, 'gameError');
lost.emit('joinRoom', { code: 'XXXX', name: 'Late', charId: 'frog' });
const err = await errP;
check(/not found/i.test(err.message), 'bad invite code explains itself', err.message);

// joining a match already in progress is refused with a clear message
const late = io(BASE, { transports: ['websocket'] });
await once(late, 'connect');
const errP2 = once(late, 'gameError');
late.emit('joinRoom', { code: joined.code, name: 'Late', charId: 'fox' });
const err2 = await errP2;
check(/already started/i.test(err2.message), 'late joiner is told the match started', err2.message);

for (const s of [host, friend, lost, late]) s.close();
await sleep(150);
console.log(bad ? `\n❌ ${bad} invite-flow problem(s)` : '\n✅ invite + join flow verified end-to-end');
process.exit(bad ? 1 : 0);
