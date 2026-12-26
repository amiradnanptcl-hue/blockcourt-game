// The wide shots of the front page's film: each finds a real moment of a real match and moves a camera round it.
import { clamp, ease, held, mix, smooth } from "../ad/cine.js";
import { finest, jump, scout } from "./play.js";

/** Puts the match at a step of one of the matches the scout found, with everything on the court settled. */
function at(me, seed, tick) {
  jump(seed, tick, 520); let n = 0;
  while (blockcourt.tick < tick - 4 && n++ < 900) me.skip(1, 1000 / 120);
  finest(); me.fine(me.every > 1 ? 1024 : 4096);
}

/**
 * Goes through a take once unseen and writes down where everybody and the ball is at every picture of it. So the camera knows what is
 * coming and moves like one with a good operator: early, evenly, and never with the player's every step.
 */
function rehearse(me, { seed, tick, frames, speed = () => 1, gone = [] }) {
  me.gone = gone; at(me, seed, tick); const rows = [];
  for (let k = 0; k <= frames; k++) {
    rows.push([...blockcourt.players.map((_, i) => { const p = me.man(i); return [p.x, p.y, p.z]; }), [me.ball.x, me.ball.y, me.ball.z]]);
    me.skip(1, (1000 / me.fps) * speed(k / me.fps));
  }
  at(me, seed, tick);
  /** Where a player (or 10, the ball) is at a time, evened out over about `wide` seconds. */
  return (i, u, wide = 0.25) => {
    const mid = u * me.fps, w = Math.max(0.6, wide * me.fps), sum = [0, 0, 0]; let all = 0;
    for (let k = Math.max(0, Math.floor(mid - 3 * w)); k <= Math.min(rows.length - 1, Math.ceil(mid + 3 * w)); k++) { const g = Math.exp(-(((k - mid) / w) ** 2) / 2), p = rows[k][i]; all += g; for (let j = 0; j < 3; j++) sum[j] += g * p[j]; }
    return sum.map((v) => v / all);
  };
}

/** Films a take: `cam(u, where)` says where the camera is. */
async function take(me, name, o) {
  const where = rehearse(me, o), speed = o.speed ?? (() => 1);
  // Whoever would walk past right before the lens steps out of the picture for this take.
  if (o.who !== undefined) for (let i = 0; i < blockcourt.players.length; i++) {
    let near = 99; for (let k = 0; k <= o.frames; k += 2) { const u = k / me.fps, c = o.cam(u, where).at, p = where(i, u, 0.05); near = Math.min(near, Math.hypot(p[0] - c[0], p[2] - c[2])); }
    if (i !== o.who && near < (o.clear ?? 2.2) && !me.gone.includes(i)) me.gone.push(i);
  }
  return me.film(name, o.frames, (u) => { const c = o.cam(u, where); return { open: 0.006, focus: 4, ...c, speed: speed(u), dress: me.hide }; }, { S: o.S, lift: o.lift });
}
/** Round a point: `way` in degrees (0 on the side of the far basket, 90 on the right), so far away and so high. */
const round = (p, way, far, high) => [p[0] + Math.sin((way * Math.PI) / 180) * far, high, p[2] + Math.cos((way * Math.PI) / 180) * far];

/**
 * A camera that goes round a player: `way`, `far`, `high` (its own height), `look` (how high it looks), `fov` and `roll` each go from their
 * first to their second value between the seconds `from` and `till`, starting and stopping softly. `ring` (0 to 1) draws its eye to the basket
 * as well, for a shot that ends there: 1 is the near basket of the player's own attack.
 */
function orbit({ who, way, far, high, look, fov = [50, 50], roll = [0, 0], ring = [0, 0], from = 0, till = 2, wide = 0.3, open = 0.008, shake = 0.012 }) {
  return (u, w) => {
    const t = ease.both(clamp((u - from) / (till - from)), 1.7), p = w(who, u, wide), v = (r) => mix(r[0], r[1], t), end = who < 5 ? -10.3 : 10.3, k = v(ring), eye = round(p, v(way), v(far), v(high));
    return { at: [eye[0] + held(u, shake), eye[1] + held(u, shake, 2), eye[2] + held(u, shake, 4), mix(p[0], 0, k), v(look), mix(p[2], end, k), v(fov), v(roll)], open, focus: v(far) };
  };
}
/** A camera that goes from one place to another: two times eight numbers, as places are given. */
const glide = (a, b, seconds, { open = 0, focus = 12, power = 1.6 } = {}) => (u) => { const t = ease.both(clamp(u / seconds), power); return { at: a.map((v, i) => mix(v, b[i], t)), open, focus }; };
/** The speed of the match over time: pairs of a second and a speed, going over softly. */
const pace = (...list) => (u) => { let v = list[0][1]; for (let i = 1; i < list.length; i++) v = mix(v, list[i][1], smooth(list[i][0] - 0.1, list[i][0] + 0.1, u)); return v; };

/** The takes: the match, the step, the player it is about, and the camera. */
const player = (who, seed, tick, frames, speed, cam, more = {}) => ({ who, seed, tick, frames, speed: pace(...speed), cam: orbit({ who, ...cam }), ...more });
const TAKES = {
  // The arena: Dragons and Riptide.
  arenaOpen: { seed: 132, tick: 14411 - 372, frames: 104, cam: glide([3, 13, 15.5, 0, 0, -3, 54, 0], [6.4, 1.3, -1.6, -0.5, 2.0, -9.8, 52, 0], 3.3) },
  arenaDunk: player(3, 143, 15113 - 118, 80, [[0, 1], [0.72, 0.5], [1.7, 0.8]], { way: [150, 118], far: [4.2, 3.3], high: [0.45, 1.15], look: [1.2, 2.2], fov: [54, 60], roll: [-5, 4], ring: [0, 0.35], till: 1.5 }),
  lob: player(9, 20, 5196 - 128, 78, [[0, 1], [1.0, 0.55], [1.9, 0.9]], { way: [-52, -78], far: [5.4, 4.2], high: [0.9, 1.2], look: [1.3, 2.2], fov: [54, 55], ring: [0, 0.3], till: 1.6 }),
  block: player(5, 2, 3529 - 92, 66, [[0, 1], [0.62, 0.5], [1.5, 0.95]], { way: [112, 134], far: [5.0, 3.9], high: [0.7, 1.1], look: [1.3, 1.9], fov: [52, 52], roll: [3, -3], till: 1.4 }),
  fade: player(5, 20, 23049 - 108, 84, [[0, 1], [0.8, 0.6], [1.5, 1]], { way: [-128, -98], far: [4.4, 3.7], high: [0.8, 1.0], look: [1.25, 1.9], fov: [50, 52], roll: [-3, 2], till: 2.0 }),
  // The same shot goes in: the ring from close by, then the hall.
  rim: { seed: 20, tick: 23207 - 44, frames: 60, speed: pace([0, 0.8], [0.35, 0.4], [1.3, 0.8]), cam: (u) => ({ at: [mix(0.95, 1.15, u / 2), mix(3.75, 3.35, ease.both(u / 1.6)), mix(9.35, 9.1, u / 2), 0, mix(3.2, 2.75, ease.both(u / 1.6)), 10.42, 56, mix(-6, 3, u / 2)], open: 0.006, focus: 1.6 }) },
  joy: player(5, 20, 23207 + 50, 84, [[0, 1]], { way: [34, -12], far: [3.6, 2.7], high: [0.8, 1.15], look: [1.3, 1.5], fov: [50, 48], roll: [3, -2], till: 2.6 }),
  // The street: Ninjas and Voltage.
  streetOpen: { seed: 57, tick: 17770 - 372, frames: 104, cam: glide([-10.2, 3.6, 11.5, 3, 2.6, -6, 54, 0], [-6.3, 0.95, -1.8, 0.9, 1.85, -9.4, 54, 0], 3.3) },
  spin: player(7, 11, 12025 - 196, 84, [[0, 0.9], [0.95, 1]], { way: [38, 74], far: [4.3, 3.9], high: [0.8, 1.1], look: [1.2, 1.75], fov: [50, 52], ring: [0, 0.25], till: 2.3 }),
  euro: player(5, 1, 4254 - 116, 72, [[0, 1], [0.35, 0.7], [1.5, 1]], { way: [146, 168], far: [4.5, 3.8], high: [0.7, 1.1], look: [1.25, 1.95], fov: [50, 52], ring: [0, 0.3], till: 1.9 }),
  cross: player(3, 57, 17770 - 186, 92, [[0, 0.95], [1.35, 0.6], [2.4, 0.9]], { way: [-124, -106], far: [4.7, 3.7], high: [0.8, 1.1], look: [1.2, 2.15], fov: [50, 55], roll: [3, -3], ring: [0, 0.35], till: 1.9 }),
  fire: player(7, 43, 15162 - 96, 84, [[0, 1], [0.7, 0.6], [1.5, 0.9]], { way: [60, 96], far: [4.3, 3.6], high: [0.8, 1.0], look: [1.25, 1.9], fov: [50, 52], till: 2.0 }),
  // The beach: Flamingos and Frost.
  beachOpen: { seed: 151, tick: 21279 - 372, frames: 104, cam: glide([12, 4.4, 14.5, -2, 2.6, -8, 52, 0], [7.0, 1.25, -0.6, -0.6, 2.1, -10, 50, 0], 3.3) },
  back: player(6, 9, 6046 - 130, 80, [[0, 1], [0.3, 0.75], [1.4, 1]], { way: [-68, -44], far: [4.2, 3.8], high: [0.75, 1.0], look: [1.2, 1.75], fov: [48, 50], till: 1.9 }),
  round: player(9, 12, 5595 - 104, 78, [[0, 1], [0.7, 0.5], [1.75, 0.9]], { way: [-50, -74], far: [4.9, 4.2], high: [0.6, 1.1], look: [1.2, 2.1], fov: [50, 54], ring: [0, 0.3], till: 1.6 }),
  steal: player(2, 151, 21279 - 168, 86, [[0, 1], [1.2, 0.55], [2.2, 0.9]], { way: [124, 102], far: [5.0, 4.0], high: [0.7, 1.1], look: [1.2, 2.05], fov: [50, 55], ring: [0, 0.35], till: 1.9 }),
  hotDunk: player(3, 36, 9728 - 118, 80, [[0, 1], [0.72, 0.5], [1.7, 0.8]], { way: [-150, -118], far: [4.2, 3.4], high: [0.5, 1.15], look: [1.2, 2.15], fov: [52, 58], roll: [4, -3], ring: [0, 0.35], till: 1.5 }),
};

export const shots = {
  ...Object.fromEntries(Object.entries(TAKES).map(([name, o]) => [name, (me) => take(me, name, o)])),
  /** One picture from each of some places, to choose from: seed, step, then eight numbers a place. */
  async places(me) {
    const [seed, tick, ...list] = window.wanted; at(me, seed, tick);
    for (let i = 0; i * 8 < list.length; i++) await me.look(`places-${String(i).padStart(2, "0")}`, { at: list.slice(i * 8, i * 8 + 8), open: 0, dress: me.hide }, 4);
  },
  /** The same moment from several sides, to choose from: seed, step, who, pictures, how far, how high, the lens, then the sides. */
  async angles(me) {
    const [seed, tick, who, frames, far, high, fov, ...ways] = window.wanted, out = [];
    for (const way of ways) out.push(await take(me, `a${seed}-${tick}-${String(way).replace("-", "m")}`, { seed, tick, frames, cam: (u, w) => { const p = w(who, u, 0.35); return { at: [...round(p, way, far, high), p[0], 1.25, p[2], fov, 0], open: 0 }; } }));
    return out.join("\n");
  },
  /** Goes through takes without filming them and writes down everything that happens in them, by the picture it happens at: for the film's sound. */
  async heard(me) {
    const out = {};
    for (const [name, o] of Object.entries(TAKES)) {
      at(me, o.seed, o.tick); const m = blockcourtReplay.match, own = Object.getPrototypeOf(m).step, speed = o.speed ?? (() => 1), list = []; let k = 0;
      m.step = function () { own.call(this); for (let i = 0; i < this.events.count; i++) { const e = this.events.items[i]; list.push([k, e.type, e.by, +e.x.toFixed(1), +e.y.toFixed(1), +e.z.toFixed(1), +(e.strength ?? 0).toFixed(2)]); } };
      for (; k < o.frames; k++) me.skip(1, (1000 / me.fps) * speed(k / me.fps)); delete m.step;
      out[name] = { seed: o.seed, end: blockcourt.tick, frames: o.frames, speed: Array.from({ length: o.frames }, (_, i) => +speed(i / me.fps).toFixed(2)), list };
    }
    return JSON.stringify(out);
  },
  /** Says where the good moments are: which match, which step, who, and what came before. */
  async scout() {
    const [from = 1, many = 40, side = -1, most = 7] = window.wanted, all = scout(from, many).filter((x) => side < 0 || (x.by < 5 ? 0 : 1) === side), by = new Map();
    for (const x of all) { const k = x.what === "block" ? "block" : `${x.what} > ${x.kind}`; by.set(k, [...(by.get(k) ?? []), x]); }
    return [...by].sort((a, b) => a[0].localeCompare(b[0])).map(([k, list]) => `${k}: ${list.length}\n` + list.slice(0, most).map(({ what, kind, ...x }) => "  " + JSON.stringify(x).replace(/"/g, "")).join("\n")).join("\n");
  },
};
