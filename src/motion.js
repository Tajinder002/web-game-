// Play remote motion on a steady clock between server ticks. A short delay
// absorbs jitter without delaying controls, hit feedback or the local player.
const delay = 0.085;
const maxLead = 0.075;
const lerp = (a, b, f) => a + (b - a) * f;
const angle = (a, b, f) =>
  a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * Math.min(1, f);
function pose(current, a, b, f) {
  const result = {
    ...current,
    x: lerp(a.x, b.x, f),
    z: lerp(a.z, b.z, f),
    a: angle(a.a, b.a, f),
  };
  if (current.y != null) {
    result.y = Math.max(0, lerp(a.y, b.y, f));
    result.pitch = lerp(a.pitch, b.pitch, Math.min(1, f));
  }
  return result;
}
export function motionBuffer(id) {
  const queue = [];
  let time;
  return {
    push(state) {
      const last = queue.at(-1);
      if (last && last.t >= state.t) return;
      if (!last || state.t - time > 0.35) {
        queue.length = 0;
        time = state.t - delay;
      }
      // Prediction can mutate vehicles, items and player positions. Only keep
      // independent pose data from the server, never predicted transforms.
      queue.push({
        t: state.t,
        players: state.players.map(
          ({ x, y, z, a, pitch, ride, air, deaths, hp }) => ({
            x,
            y,
            z,
            a,
            pitch,
            ride,
            air,
            deaths,
            hp,
          }),
        ),
        vehicles: state.vehicles.map(({ x, z, a, driver }) => ({
          x,
          z,
          a,
          driver,
        })),
      });
      if (queue.length > 10) queue.shift();
    },
    sample(s, dt) {
      if (queue.length < 2) return s;
      const latest = queue.at(-1);
      // Nudge playback speed instead of resetting the clock on every arrival.
      const error = latest.t - time - delay;
      const speed = 1 + Math.max(-0.09, Math.min(0.12, 2 * error));
      time = Math.min(latest.t + maxLead, time + dt * speed);
      while (queue.length > 2 && queue[1].t <= time) queue.shift();
      const [a, b] = queue,
        span = b.t - a.t;
      const f = Math.max(0, Math.min(1 + maxLead / span, (time - a.t) / span));
      const vehicles = s.vehicles.map((v, i) => {
        const from = a.vehicles[i],
          to = b.vehicles[i];
        if (
          v.driver == null ||
          v.driver === id ||
          from.driver !== v.driver ||
          to.driver !== v.driver
        )
          return v;
        return pose(v, from, to, f);
      });
      const players = s.players.map((p, i) => {
        if (p.id === id || !p.hp || p.air === 2) return p;
        const from = a.players[i],
          to = b.players[i];
        if (
          !from.hp ||
          !to.hp ||
          from.deaths !== p.deaths ||
          to.deaths !== p.deaths ||
          from.ride !== p.ride ||
          to.ride !== p.ride ||
          from.air !== p.air ||
          to.air !== p.air ||
          Math.hypot(from.x - to.x, from.z - to.z) > span * 35 + 0.8
        )
          return p;
        const rendered = pose(p, from, to, f);
        if (p.ride >= 0) {
          const v = vehicles[p.ride];
          rendered.x = v.x;
          rendered.z = v.z;
          rendered.a = v.a;
        }
        return rendered;
      });
      return { ...s, players, vehicles };
    },
  };
}
