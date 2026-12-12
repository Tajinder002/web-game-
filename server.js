// Optional same-network server. The browser that creates a room runs the match.
import http from "node:http";
import os from "node:os";
import { readFileSync } from "node:fs";
import { WebSocketServer } from "ws";
const page = readFileSync(
  new URL("./index.html", import.meta.url),
  "utf8",
).replace('<html lang="en">', '<html lang="en" data-relay="1">');
const app = http.createServer((req, res) => {
  res.setHeader("Content-Type", "text/html; charset=UTF-8");
  res.end(page);
});
const ws = new WebSocketServer({
    server: app,
    maxPayload: 65536,
    perMessageDeflate: {
      threshold: 1024,
      serverNoContextTakeover: true,
      clientNoContextTakeover: true,
    },
  }),
  rooms = new Map();
let next = 0;
ws.on("connection", (socket, req) => {
  const [, action, code] =
    req.url.match(/^\/(open|join)\/([A-Z0-9]{6})$/) || [];
  const id = String(++next);
  const reject = (msg) => socket.close(4001, msg);
  if (!action) return reject("Invalid code");
  if (action === "open") {
    if (rooms.has(code)) return reject("Room code already used. Try again.");
    const guests = new Map();
    rooms.set(code, { host: socket, guests });
    socket.on("close", () => {
      rooms.delete(code);
      guests.forEach((c) => c.close(4001, "Host left the room."));
    });
    socket.on("message", (buf) => {
      try {
        const [to, data] = JSON.parse(buf);
        const payload = JSON.stringify(["data", "host", data]);
        const realtime = data?.kind === "state" && !data.final;
        for (const key of new Set(Array.isArray(to) ? to : [to])) {
          const guest = guests.get(key);
          if (!guest || guest.readyState !== 1) continue;
          if (data === null) guest.close(4001, "Room unavailable.");
          else if (!realtime || guest.bufferedAmount < 12288)
            guest.send(payload);
        }
      } catch {
        socket.close();
      }
    });
    socket.send('["open"]');
  } else {
    const room = rooms.get(code);
    if (!room) return reject("Room not found. Check the code.");
    if (room.guests.size >= 7) return reject("Room full.");
    room.guests.set(id, socket);
    function notify(type, data) {
      if (room.host.readyState !== 1) return;
      if (data?.kind === "move" && room.host.bufferedAmount > 8192) return;
      room.host.send(JSON.stringify([type, id, data]));
    }
    notify("new");
    socket.send('["new","host"]');
    socket.on("message", (buf) => {
      try {
        if (buf.length > 1024) socket.close();
        else notify("data", JSON.parse(buf)[1]);
      } catch {
        socket.close();
      }
    });
    socket.on("close", () => {
      room.guests.delete(id);
      notify("gone");
    });
  }
});
const port = Number(process.env.PORT) || 8080;
app.listen(port, () => {
  console.log("Cluck Royale is running. Open http://localhost:" + port);
  try {
    for (const net of Object.values(os.networkInterfaces()).flat())
      if (net.family === "IPv4" && !net.internal)
        console.log("Same Wi-Fi: http://" + net.address + ":" + port);
  } catch {
    console.log("Use your local IP address to connect other devices.");
  }
});
