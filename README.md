# 🍔 Snack Attack! 💥

A cute &amp; funny **multiplayer food-fight arena shooter** for the browser.
Create a room, send the 4-letter code (or the invite link) to your friend, pick a
cutie, and splat each other with burgers and donuts.

![genre](https://img.shields.io/badge/genre-arena%20shooter-ff6b9d) ![players](https://img.shields.io/badge/players-1--8%20%2B%20bots-a29bfe) ![stack](https://img.shields.io/badge/stack-Node%20%2B%20Socket.IO%20%2B%20Canvas-55efc4)

## ▶️ Run it

```bash
npm install
npm start
# open http://localhost:3000
```

Then:

1. Type a name, pick a cutie, press **🎉 Create Room**.
2. Send the room code (top-left) or press **🔗 Copy invite** and send the link.
3. Your friend opens the link, types their name, presses **Join Room**.
4. Host presses **▶️ Start Game** — first to **10 splats** wins. 🏆

Playing alone? Leave *"Add cute bots"* ticked and the room fills with silly bots
so you can test everything solo.

## 🎮 Controls

| Action | Keyboard / mouse | Phone |
| --- | --- | --- |
| Move | `WASD` / arrow keys | left stick |
| Aim | mouse | right stick |
| Fire (hold) | left click | right stick pushed out |
| Dash (zoomies) | `Space` / `Shift` | 💨 button |
| Taunt | `T` | 😜 button |

Powerups: ❤️ heal · ⚡ speed · 💥 rapid fire · 🛡️ shield · 🍔 mega snack.

## 🍩 What's inside

- **Authoritative server** — a 30 Hz Node simulation owns positions, bullets,
  HP, scores and powerups. Clients only send input, so nobody can cheat by
  editing the page.
- **Rooms by code** — 4-letter codes plus `?room=CODE` invite links, host
  promotion when the host leaves, up to 8 players.
- **Bots** — fill empty slots, chase, strafe, flee at low HP, and taunt you.
- **Juice** — trauma-based screen shake, squash & stretch, hit-stop on kills,
  confetti, emoji particles, floating "SPLAT!" text and a kill feed with
  randomised snack jokes.
- **Audio** — all SFX are synthesised with WebAudio (no asset downloads), with
  randomised pitch so shots don't sound identical.
- **Mobile** — dual-stick touch controls, safe-area aware HUD.

## 🗂 Layout

```
server/index.js      authoritative game loop, rooms, bots, netcode
public/index.html    lobby + HUD markup
public/style.css     cute picnic theme, responsive layout
public/client.js     Canvas 2D renderer, input, juice, synth audio
test/multiplayer.test.js  headless end-to-end multiplayer test
```

## ✅ Tests

```bash
npm test
```

Boots the real server, connects two clients, and checks room creation, joining
by code, bad-code errors, ~30 Hz snapshots, server-side movement, projectile
spawning, damage/splat scoring, and lobby updates when a player leaves.

## ⚠️ Note on hosting

The server keeps rooms in memory, so a single instance is required for friends
to find each other. To play over the internet, run it on one machine/box and
share the public URL. For a two-player session on one network, the invite link
works as-is.
