# 🍔 Snack Attack! 💥 — now in 3D

A cute &amp; funny **multiplayer 3D food-fight arena shooter** for the browser.
High-angle diorama camera, chunky toon critters, real depth to dodge around —
and the same 4-letter room codes.
Create a room, send the 4-letter code (or the invite link) to your friend, pick a
cutie, and splat each other with burgers and donuts.

![genre](https://img.shields.io/badge/genre-3D%20arena%20shooter-ff6b9d) ![players](https://img.shields.io/badge/players-1--8%20%2B%20bots-a29bfe) ![stack](https://img.shields.io/badge/stack-Node%20%2B%20Socket.IO%20%2B%20three.js-55efc4)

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
| Aim | mouse (ray-cast onto the floor) | right stick |
| Fire (hold) | left click | right stick pushed out |
| Dash (zoomies) | `Space` / `Shift` | 💨 button |
| Look around | right-drag / `Q` `E` / `R` reset | two-finger drag |
| Camera mode | `V` | 🗺️ button in the HUD |
| Taunt | `T` | 😜 button |

Powerups: ❤️ heal · ⚡ speed · 💥 rapid fire · 🛡️ shield · 🍔 mega snack.

## 🍩 What's inside

- **True 3D (three.js r187)** — procedural toon critters (no model downloads),
  a picnic-blanket arena with a woven basket, benched picnic tables and fridges
  you can duck behind, toon shading, soft shadow map, a gradient sky, dynamic
  fog and colour-graded tone mapping. Everything is built from primitives, so
  the whole game still loads instantly.
- **3D-aware aim** — the cursor is ray-cast onto the floor plane at the height
  snacks fly from, so the crosshair matches the real projectile path.
  Your critter always faces your aim, and a ground ring marks you in the pack.
- **Authoritative server** — a 30 Hz Node simulation owns positions, bullets,
  HP, scores and powerups. Clients only send input, so nobody can cheat by
  editing the page. The sim stays 2D (x/y); the client maps it onto the ground
  plane, which is why the netcode is tiny and the tests fast.
- **Rooms by code** — 4-letter codes plus `?room=CODE` invite links, host
  promotion when the host leaves, up to 8 players.
- **Bots** — fill empty slots, chase, strafe, flee at low HP, and taunt you.
- **Juice** — trauma-based screen shake, squash & stretch, hit-stop on kills,
  confetti, emoji particles, floating "SPLAT!" text and a kill feed with
  randomised snack jokes.
- **Audio** — all SFX are synthesised with WebAudio (no asset downloads), with
  randomised pitch so shots don't sound identical.
- **Mobile** — dual-stick touch controls plus dash/taunt buttons, safe-area aware
  HUD, responsive lobby/HUD breakpoints, and an automatic performance tier on
  phones (no shadow map, capped pixel ratio) with WebGL context-loss recovery.
- **Sound**: every action has a synthesised voice — snack throws, splats, kills,
  pickups, dash whooshes, footsteps that speed up when you dash, shield pops, a
  3-2-1-FIGHT countdown, and a generated funky music loop (bass + pluck + kick +
  hat). Toggle music 🎵 and all sound 🔊 separately in the HUD.
- **Two cameras**: 🗺️ **tactical** (whole arena, default) and 👁️ **chase**
  (behind your critter, PUBG/Free-Fire style — camera swings round as you aim
  and is pulled in at walls). Press **V** or the camera button to switch.
- **Look around in 3D** — third-person orbit camera: **right-drag** or **Q/E** to
  swing the view, **R** to reset, **two fingers** on a phone. The camera
  re-solves its distance for the new angle, so the arena never gets cropped.
- **Live 3D character preview** — pick a cutie in the lobby and it spins on a
  turntable on the right exactly as it looks in the match, snack included.
  Arrow buttons step through the roster; it pauses when hidden to save battery.

## 🗂 Layout

```
server/index.js          authoritative game loop, rooms, bots, netcode
public/index.html        lobby + HUD markup, three.js import map
public/style.css         cute picnic theme, responsive layout
public/arena3d.js        three.js scene: models, lights, camera, particles
public/client.js         netcode, input, HUD, sfx — drives the 3D arena
public/config.js         where the multiplayer server lives (Pages hosting)
public/charPreview.js    lobby turntable that previews your 3D character
public/audio.js          synth SFX engine + generated music loop
test/multiplayer.test.js headless end-to-end multiplayer test
test/3d-scene.test.mjs   builds every 3D model headlessly
test/3d-framing.test.mjs camera framing + fog across aspect ratios
test/3d-runtime.test.mjs 120 simulated frames of the real update path
test/preview.test.mjs    lobby preview swaps models + mobile quality tiers
test/perf.test.mjs       guards against the costs that caused frame hitches
test/orbit.test.mjs      orbit camera keeps the arena framed at every angle
test/chase.test.mjs      PUBG-style chase camera + audio engine
```

## ✅ Tests

```bash
npm test        # multiplayer netcode (boots the real server, 2 clients)
npm run test:3d # 3D scene builders, camera framing, 120-frame update path
npm run test:all
```

The multiplayer suite boots the real server, connects two clients and checks
room creation, joining by code, bad-code errors, ~30 Hz snapshots, server-side
movement, projectile spawning, damage/splat scoring, and lobby updates when a
player leaves.

The 3D suite needs no GPU: it builds every model (all 8 critters + each prop
type), solves the camera framing for desktop/tablet/portrait aspect ratios so
the arena is never cropped or fogged out, and drives the real `Arena3D` class
through 120 frames of spawns, deaths, respawns, powerups and round resets
against a stubbed WebGL context — asserting nothing leaks.

Note: `three` is served from `node_modules` by our own Express server (see the
import map in `public/index.html`), so the game needs no CDN at runtime.

## 🔗 Playing with a friend (over the internet)

Room codes only work if you and your friend open **the same running server**.
A dev sandbox preview dies when the session sleeps, so for a link that keeps
working, deploy the repo once (free tiers work fine):

| Host | How |
| --- | --- |
| **Render** | New → Blueprint → pick this repo → Apply. `render.yaml` is included. Free tier sleeps when idle; first load takes ~30s. |
| **Railway / Koyeb / Fly.io / Cloud Run** | Point it at this repo — the included `Dockerfile` runs `npm ci --omit=dev` and `npm start` on `$PORT`. |

### Deploying on Render, step by step (easiest permanent link)

1. Go to **render.com** and sign in with GitHub.
2. Click **New** (top right) → **Blueprint**.
3. Choose the repo `Tajinder002/web-game-` → **Connect**. (If Render asks for
   permission to see your repos, allow it — public repos only need read access.)
4. It reads `render.yaml` and shows one service called **snack-attack**:
   build command `npm ci`, start command `npm start`, plan **Free**. Click
   **Apply** / **Create**.
5. Wait ~2–3 minutes. The log ends with
   `🍔 Snack Attack! server listening on http://0.0.0.0:10000`.
6. Copy the URL at the top, e.g. `https://snack-attack-abcd.onrender.com`.
   Open it — the game should load. Test with `/health`: it should show
   `{"ok":true,...}`.
7. That URL **is** your game. Send it, or press **🔗 Copy invite** inside the game
   to send a link with the room code already inside.

Free-tier notes: the service sleeps after ~15 minutes of no visitors, and the
next visit takes ~30 s to wake (the game shows "waking up the snack server").
Rooms live in memory, so a sleep/restart clears open rooms — just make a new one.

### Can I host the page on GitHub Pages?
Yes for the **page**, no for the **game server** — Pages only serves static
files, and multiplayer needs Node + WebSockets. The split is supported:

1. Deploy `server/` somewhere that runs Node (Render, Railway, Fly…) → you get
   e.g. `https://snack-attack.onrender.com`.
2. Put that URL in `public/config.js`:
   ```js
   window.SNACK_CONFIG = { serverUrl: 'https://snack-attack.onrender.com' };
   ```
3. Settings → Pages → Source: **GitHub Actions**. The included
   `.github/workflows/pages.yml` publishes the client (with three.js vendored)
   to `https://<you>.github.io/web-game-/`.

Your shareable link is then the Pages URL + `?room=CODE`, and the browser talks
to the hosted server for the match. `npm run test:external` proves this split
works (static origin + remote server).

Then:
1. Open `https://your-app.onrender.com` → type a name → pick a cutie → **Create Room**.
2. Press **🔗 Copy invite** and send the link (`…/?room=ABCD`). It carries the code,
   so your friend just types a name and presses **Join room ABCD**.
3. Host presses **▶️ Start Game**. Bots fill empty slots, so you can practise solo.

Rooms live in server memory: one instance, and a restart clears running rooms
(scores are per-match anyway).

## ⚠️ Note on hosting

The server keeps rooms in memory, so a single instance is required for friends
to find each other. To play over the internet, run it on one machine/box and
share the public URL. For a two-player session on one network, the invite link
works as-is.
