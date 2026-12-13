import { motionBuffer } from "./motion.js";
import { safeControls, stepPlayer } from "./match.js";

// Each snapshot stands on its own relative to match start. Skipping a queued
// snapshot must never lose a door change, inventory item or player departure.
const fields =
  "x y z a pitch hp shield ground vy gun reload cd zoom first down revive respawn kills deaths left fallen quack emote hit moving stance slide slideWait scale slip chick guard air ride climb jumpLock press hop seq ack bagSize".split(
    " ",
  );
const q = (n) =>
  typeof n === "number" ? Math.round(n * 10000) / 10000 : (n ?? null);
export function snapshot(s) {
  return {
    t: q(s.t),
    radius: q(s.radius),
    score: s.score,
    plane: q(s.plane.z),
    players: s.players.map((p) => [
      fields.map((k) => q(p[k])),
      p.ammo,
      [p.bag.kit, p.bag.armor, p.bag.peel, p.bag.chick],
    ]),
    vehicles: s.vehicles.map((v) => [
      q(v.x),
      q(v.z),
      q(v.a),
      q(v.speed),
      v.driver,
    ]),
    drops: s.drops.map((d) => q(d.timer)),
    broken: s.broken.flatMap((v, i) => (v ? [i] : [])),
    shots: s.shots.map((b) => [
      q(b.x),
      q(b.y),
      q(b.z),
      q(b.vx),
      q(b.vy),
      q(b.vz),
      b.gun,
    ]),
    events: s.events.map((e) => [
      e.i,
      e.type,
      q(e.x),
      q(e.y),
      q(e.z),
      e.text,
      e.source,
    ]),
    traps: s.traps.map((d) => [q(d.x), q(d.y), q(d.z), d.owner, q(d.life)]),
    crates: s.crates.map((d) => [q(d.x), q(d.y), q(d.z), d.looted]),
  };
}
export function restore(base, m) {
  const s = {
    ...base,
    t: m.t,
    radius: m.radius,
    score: m.score,
    plane: { x: 0, z: m.plane },
  };
  s.players = m.players.map(([values, ammo, [kit, armor, peel, chick]], i) => {
    const p = {
      ...base.players[i],
      ammo: [...ammo],
      bag: { kit, armor, peel, chick },
    };
    fields.forEach((k, j) => (p[k] = values[j] ?? undefined));
    return p;
  });
  s.vehicles = m.vehicles.map(([x, z, a, speed, driver], i) => ({
    type: base.vehicles[i].type,
    x,
    z,
    a,
    speed,
    driver,
  }));
  s.drops = m.drops.map((timer, i) => ({ ...base.drops[i], timer }));
  s.broken = base.broken.map(() => false);
  for (const i of m.broken) s.broken[i] = true;
  s.shots = m.shots.map(([x, y, z, vx, vy, vz, gun]) => ({
    x,
    y,
    z,
    vx,
    vy,
    vz,
    gun,
  }));
  s.events = m.events.map(([i, type, x, y, z, text, source]) => ({
    i,
    type,
    x,
    y,
    z,
    text,
    source,
  }));
  s.traps = m.traps.map(([x, y, z, owner, life]) => ({ x, y, z, owner, life }));
  s.crates = m.crates.map(([x, y, z, looted]) => ({ x, y, z, looted }));
  return s;
}
const noop = () => {};
const step = 1 / 60;
function predict(s, p, input, feedback) {
  s.preview = feedback;
  stepPlayer(s, p, input, step, true);
  delete s.preview;
}
export function guestSync(start, id, feedback = noop) {
  const base = structuredClone(start);
  const motion = motionBuffer(id);
  let history = [],
    frame = 0,
    seen = 0,
    lastInput,
    previous;
  const local = (s) => s.players.find((p) => p.id === id);
  const offset = { x: 0, z: 0 };

  return {
    display: motion.sample,
    // Ease out small corrections only. Movement entered this frame is always
    // visible immediately. Never ease through a respawn or a vehicle change.
    correction(dt) {
      const decay = Math.exp(-dt * 14);
      offset.x *= decay;
      offset.z *= decay;
      return offset;
    },
    update(s, c, dt, send) {
      const p = local(s);
      // Send the leading edge of each button change without waiting for the
      // regular movement packet. Continuous analog changes use the heartbeat.
      const buttons = [
        c.seq,
        c.fire,
        c.press,
        c.deploy,
        c.hop,
        c.zoom,
        c.jump,
        c.gun,
        c.run,
        c.reload,
        c.quack,
        c.interact,
        c.first,
        c.crouch,
        c.prone,
        Math.sign(c.steer || 0),
        Math.sign(c.throttle || 0),
      ].join(",");
      if (previous !== buttons || frame - lastInput >= 3) {
        if (
          send({ kind: "move", frame: frame + 1, seen, input: c }) !== false
        ) {
          previous = buttons;
          lastInput = frame;
        }
      }
      while (dt >= step) {
        frame++;
        if (s.t >= 0 && p.hp) {
          history.push({ frame, c });
          if (history.length > 180) history.shift();
          predict(s, p, c, feedback);
        }
        dt -= step;
      }
      return dt;
    },
    receive(s, m) {
      if (m.n <= seen) return s;
      seen = m.n;
      const next = restore(base, m.state),
        p = local(next);
      motion.push(next);
      if (!p.hp || next.t < 0 || p.deaths !== local(s).deaths) history = [];
      // Roll back to the host's last confirmed tick, then replay only
      // unconfirmed input without duplicating sounds or awarding points.
      history = history.filter((h) => h.frame > (p.ack || 0));
      for (const h of history) predict(next, p, h.c, noop);
      const before = local(s);
      offset.x += before.x - p.x;
      offset.z += before.z - p.z;
      if (
        !p.hp ||
        p.air ||
        p.ride >= 0 ||
        before.air !== p.air ||
        before.ride !== p.ride ||
        before.deaths !== p.deaths ||
        Math.hypot(offset.x, offset.z) > 1.8
      )
        offset.x = offset.z = 0;
      return next;
    },
  };
}

// Guests never set positions or simulation speed. The host consumes the
// latest input on its own clock. Expire held keys if a connection stalls.
export function remoteInput(message, now) {
  const c = safeControls(message.input);
  c.frame =
    Number.isSafeInteger(message.frame) && message.frame > 0
      ? message.frame
      : 0;
  c.seen = Number.isSafeInteger(message.seen) ? message.seen : 0;
  c.received = now;
  return c;
}
export function expireInputs(commands, now) {
  for (const [id, c] of Object.entries(commands)) {
    if (c.received != null && now - c.received > 450) {
      commands[id] = {
        a: c.a,
        pitch: c.pitch,
        gun: c.gun,
        first: c.first,
        seen: c.seen,
      };
    }
  }
}
// Limit in-flight updates per guest. A slow guest still gets occasional
// fresh snapshots and cannot throttle the rest of the room.
export function readyForUpdate(last, seen, now) {
  if (!last || last.n - seen < 5) return true;
  return now - last.time >= (last.n - seen > 12 ? 600 : 180);
}
