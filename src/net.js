import { Peer } from "peerjs";
export const relay = !!document.documentElement.dataset.relay;
export function randomCode() {
  const abc = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return Array.from(
    crypto.getRandomValues(new Uint8Array(6)),
    (v) => abc[v % abc.length],
  ).join("");
}
// Both transports expose the same star topology. Guests only exchange
// messages with the host, who assigns their in-game identity.
export function network(code, host, hooks) {
  let stopped = false,
    peer,
    ws;
  const cons = new Map();
  const fail = (message) => {
    if (!stopped) hooks.fail(message);
  };
  const close = () => {
    stopped = true;
    ws?.close();
    peer?.destroy();
  };
  const send = (id, data) => {
    if (stopped) return false;
    const realtime =
      data?.kind === "move" || (data?.kind === "state" && !data.final);
    const limit = host ? 12288 : 2048;
    if (ws?.readyState === 1) {
      if (realtime && ws.bufferedAmount > limit) return false;
      // One upload per host tick, regardless of how many friends are playing.
      ws.send(JSON.stringify([id, data]));
      return true;
    }
    let sent = false;
    for (const key of Array.isArray(id) ? id : [id]) {
      const c = cons.get(key);
      if (c?.open && (!realtime || c.dataChannel.bufferedAmount <= limit)) {
        c.send(data);
        sent = true;
      }
    }
    return sent;
  };
  function attach(c) {
    const id = host ? c.connectionId : "host";
    c.on("open", () => {
      if (stopped) return c.close();
      cons.set(id, c);
      hooks.join(id);
    });
    c.on("data", (v) => {
      if (!stopped && cons.get(id) === c) hooks.data(id, v);
    });
    function gone() {
      if (!stopped && cons.delete(id)) hooks.leave(id);
    }
    c.on("close", gone);
    c.on("error", gone);
  }
  if (relay) {
    ws = new WebSocket(
      (location.protocol === "https:" ? "wss://" : "ws://") +
        location.host +
        (host ? "/open/" : "/join/") +
        code,
    );
    ws.onmessage = (e) => {
      if (stopped) return;
      const [type, id, data] = JSON.parse(e.data);
      if (type === "open") hooks.ready();
      if (type === "new") hooks.join(id);
      if (type === "gone") hooks.leave(id);
      if (type === "data") hooks.data(id, data);
    };
    ws.onclose = (e) => fail(e.reason || "Disconnected from room server.");
  } else {
    const room = "cluck-royale-v2-" + code;
    peer = new Peer(
      host
        ? room
        : "cluck-player-" + randomCode() + randomCode() + randomCode(),
      { secure: true },
    );
    peer.on("open", () => {
      if (stopped) return;
      if (host) hooks.ready();
      else
        attach(peer.connect(room, { serialization: "binary", reliable: true }));
    });
    peer.on("connection", (c) => (host ? attach(c) : c.close()));
    peer.on("error", (e) => {
      if (e.type === "peer-unavailable")
        fail("Room not found. Check the code and try again.");
      else if (e.type === "unavailable-id")
        fail("Room code in use. Create another room.");
      else if (!cons.size)
        fail(
          "Could not connect online. Check your connection or try the Wi-Fi server.",
        );
    });
  }
  return {
    close,
    send,
    drop(id) {
      if (ws) send(id, null);
      else cons.get(id)?.close();
    },
  };
}
