// Hosted matches run here. A room owner chooses settings, but no browser
// has to relay other players' input or keep rendering to advance the match.
import http from "node:http";
import os from "node:os";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { WebSocketServer } from "ws";
import { newRound, tick } from "./src/match.js";
import { settings, exit } from "./src/rules.js";
import { remoteInput, expireInputs, snapshot } from "./src/sync.js";

const page = readFileSync(
  new URL("./index.html", import.meta.url),
  "utf8",
).replace('<html lang="en">', '<html lang="en" data-relay="1">');
const app = http.createServer((req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Content-Type", "text/html; charset=UTF-8");
  res.end(page);
});
const ws = new WebSocketServer({
  server: app,
  maxPayload: 8192,
  perMessageDeflate: {
    threshold: 768,
    serverNoContextTakeover: true,
    clientNoContextTakeover: true,
  },
});
const rooms = new Map();
let next = 0;
function send(socket, ...parts) {
  if (socket.readyState === 1) socket.send(JSON.stringify(parts));
}
function stop(room) {
  clearInterval(room.clock);
  room.clock = null;
  room.match = null;
}
function launch(room, request) {
  if (room.match) return;
  const rules = settings(request.rules);
  const clients = [room.host, ...room.guests.values()].filter(
    (c) => c.playerId != null && c.readyState === 1,
  );
  const order = request.roster;
  if (
    !Array.isArray(order) ||
    order.length !== clients.length ||
    order.length > rules.capacity ||
    new Set(order.map((p) => p.id)).size !== order.length ||
    !clients.every((c) => order.some((p) => p.id === c.playerId)) ||
    (!request.fill &&
      order.length <
        (rules.tdm || rules.mode === "royale" ? 2 : rules.capacity))
  ) {
    return send(room.host, "data", "server", { kind: "retry" });
  }
  const profiles = order.map((p) => ({
    id: p.id,
    name: String(p.name).slice(0, 15),
    skin: [0, 1, 2, 3].includes(p.skin) ? p.skin : 0,
    hat: [0, 1, 2, 3].includes(p.hat) ? p.hat : 0,
  }));
  const state = newRound(profiles, !!request.fill, rules);
  const matchId = randomUUID(),
    commands = Object.create(null);
  room.match = { state, commands, matchId };
  let last = performance.now(),
    accumulator = 0,
    steps = 0,
    n = 0;
  function publish(start = false) {
    const final = state.over;
    const payload = JSON.stringify([
      "data",
      "server",
      {
        kind: start ? "start" : "state",
        matchId,
        n: ++n,
        final,
        state: start || final ? state : snapshot(state),
      },
    ]);
    for (const client of clients) {
      if (client.readyState !== 1) continue;
      // Avoid a long TCP backlog on slow links. Acks count only packets
      // actually sent to this player, never another player's updates.
      if (start) client.pending = [];
      if (!start && !final) {
        const ack = commands[client.playerId]?.seen || 0;
        while (client.pending.length && client.pending[0] <= ack)
          client.pending.shift();
        // Space updates out before the window fills. On high-ping links
        // this avoids alternating a burst of frames with a long freeze.
        const waiting = client.pending.length;
        const stride =
          waiting < 6 ? 1 : waiting < 10 ? 2 : waiting < 16 ? 3 : 4;
        if (
          client.bufferedAmount > 8192 ||
          n % stride !== 0 ||
          waiting >= (ack ? 24 : 12)
        )
          continue;
        client.pending.push(n);
      }
      client.send(payload);
    }
  }
  publish(true);
  // Simulate at 60 Hz, publish at 20 Hz. Catch up after a short timer delay
  // but send just the latest state, never a burst of overdue snapshots.
  room.clock = setInterval(() => {
    const now = performance.now();
    accumulator += Math.min(250, now - last);
    last = now;
    expireInputs(commands, now);
    while (accumulator >= 1000 / 60 && !state.over) {
      tick(state, commands, 1 / 60);
      accumulator -= 1000 / 60;
      steps++;
    }
    if (state.over || steps >= 3) {
      publish();
      steps %= 3;
    }
    if (state.over) stop(room);
  }, 1000 / 60);
}
ws.on("connection", (socket, req) => {
  const [, action, code] =
    req.url.match(/^\/(open|join)\/([A-Z0-9]{6})$/) || [];
  const id = String(++next);
  const reject = (msg) => socket.close(4001, msg);
  socket.on("error", () => socket.terminate());
  if (!action) return reject("Invalid code");
  if (action === "open") {
    if (rooms.has(code)) return reject("Room code already used. Try again.");
    socket.playerId = "0";
    rooms.set(code, { host: socket, guests: new Map() });
  }
  const room = rooms.get(code);
  if (!room) return reject("Room not found. Check the code.");
  const isHost = room.host === socket;
  if (isHost) send(socket, "open");
  else {
    if (room.match) return reject("Match in progress.");
    if (room.guests.size >= 7) return reject("Room full.");
    room.guests.set(id, socket);
    send(room.host, "new", id);
    send(socket, "new", "host");
  }
  socket.on("message", (buf) => {
    try {
      const [to, data] = JSON.parse(buf);
      if (data?.kind === "ping")
        return send(socket, "data", "server", { kind: "pong", ts: data.ts });
      if (data?.kind === "move") {
        const match = room.match;
        if (
          match &&
          socket.playerId != null &&
          match.matchId === data.matchId &&
          data.input
        )
          match.commands[socket.playerId] = remoteInput(
            data,
            performance.now(),
          );
        return;
      }
      if (isHost) {
        if (data?.kind === "launch") return launch(room, data);
        const guest = room.guests.get(to);
        if (!guest) return;
        if (!data || data.kind === "busy")
          return guest.close(4001, "Room unavailable.");
        if (
          data.kind === "lobby" &&
          !room.match &&
          typeof data.id === "string" &&
          /^[1-9]\d*$/.test(data.id)
        ) {
          guest.playerId = data.id;
          send(guest, "data", "host", data);
        }
      } else if (data?.kind === "hello" && !socket.playerId) {
        if (room.match) return reject("Match in progress.");
        send(room.host, "data", id, data);
      }
    } catch {
      socket.close(4001, "Please refresh the game.");
    }
  });
  socket.on("close", () => {
    if (isHost) {
      stop(room);
      rooms.delete(code);
      room.guests.forEach((g) => g.close(4001, "Host left the room."));
    } else {
      room.guests.delete(id);
      if (room.match) {
        const { commands, state } = room.match;
        delete commands[socket.playerId];
        const p = state.players.find((p) => p.id === socket.playerId);
        if (p) {
          exit(state, p);
          p.left = true;
          p.hp = 0;
          p.down = 0;
        }
      }
      send(room.host, "gone", id);
    }
  });
});
const port = Number(process.env.PORT ?? 8080);
app.listen(port, () => {
  const actual = app.address().port;
  console.log("Cluck Royale is running. Open http://localhost:" + actual);
  try {
    for (const net of Object.values(os.networkInterfaces()).flat())
      if (net.family === "IPv4" && !net.internal)
        console.log("Same Wi-Fi: http://" + net.address + ":" + actual);
  } catch {
    console.log("Use your local IP address to connect other devices.");
  }
});
