import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import WebSocket from "ws";
import { restore } from "../src/sync.js";

test(
  "a hosted room advances for seven guests when the creator stops rendering",
  { timeout: 12000 },
  async (t) => {
    const server = spawn(process.execPath, ["server.js"], {
      env: { ...process.env, PORT: "0" },
    });
    const sockets = [];
    t.after(() => {
      for (const s of sockets) s.terminate();
      server.kill();
    });
    const [text] = await once(server.stdout, "data");
    const port = String(text).match(/localhost:(\d+)/)[1];
    const address = "ws://127.0.0.1:" + port;
    const join = async (role) => {
      const ws = new WebSocket(address + "/" + role + "/ABCDEF");
      sockets.push(ws);
      const messages = [];
      ws.on("message", (data) => messages.push(JSON.parse(data)));
      await once(ws, "open");
      return {
        ws,
        messages,
        send: (to, m) => ws.send(JSON.stringify([to, m])),
        async get(kind) {
          for (;;) {
            const i = messages.findIndex(([type, , item]) =>
              type === "data" ? item.kind === kind : type === kind,
            );
            if (i !== -1) return messages.splice(i, 1)[0];
            await once(ws, "message");
          }
        },
      };
    };
    const host = await join("open");
    await host.get("open");
    const roster = Array.from({ length: 8 }, (_, i) => ({
      id: String(i),
      name: "P" + i,
      skin: i % 4,
      hat: 0,
    }));
    const guests = [];
    for (let i = 1; i <= 7; i++) {
      const g = await join("join");
      guests.push(g);
      const [, key] = await host.get("new");
      g.send("host", { kind: "hello", ...roster[i] });
      await host.get("hello");
      host.send(key, { kind: "lobby", roster, id: String(i) });
      await g.get("lobby");
    }
    host.send("server", {
      kind: "launch",
      roster,
      rules: { mode: "tdm", plane: false },
      fill: false,
    });
    const starts = await Promise.all(guests.map((g) => g.get("start")));
    const { state, matchId } = starts[0][2];
    assert.equal(state.players.length, 8);
    // The creator sends no inputs or acknowledgements after launch. All
    // seven guests must still receive updates through and past countdown.
    await Promise.all(
      guests.map(async (g, i) => {
        let n = 0,
          steps = 0,
          game;
        do {
          const [, , m] = await g.get("state");
          assert.equal(m.matchId, matchId);
          assert(m.n > n);
          n = m.n;
          game = restore(state, m.state);
          g.send("server", {
            kind: "move",
            input: { z: i === 0 ? 1 : 0 },
            frame: ++steps * 3,
            matchId,
            seen: n,
          });
        } while (game.t < 0.4);
        assert(steps > 30);
        assert(game.players[1].z > state.players[1].z + 1.5);
        assert.equal(game.players[0].z, state.players[0].z);
      }),
    );
    assert(host.messages.filter((m) => m[2]?.kind === "state").length <= 12);
    // A paused player comes straight back to the current match.
    const last = host.messages.filter((m) => m[2]?.kind === "state").at(-1)[2];
    host.messages.length = 0;
    host.send("server", {
      kind: "move",
      matchId,
      seen: last.n,
      input: {},
      frame: 1,
    });
    const [, , fresh] = await host.get("state");
    assert(fresh.state.t > 0.4);
    guests[0].ws.close();
    let game;
    do {
      game = restore(state, (await guests[1].get("state"))[2].state);
    } while (!game.players[1].left);
    assert.equal(game.players[1].hp, 0);
  },
);
