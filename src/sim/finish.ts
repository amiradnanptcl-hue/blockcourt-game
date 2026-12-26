// Every way the ball is put up: the jump shot, the free throw, and the ways of finishing at the
// basket. Each has its own clock, its own leap and its own path for the ball in the hands. As with
// the jump shot, the moment of letting go sets the launch and physics decides the rest: a lay-up
// or a dunk let go at the wrong moment goes wrong. Only + - * / and Math.sqrt.
//
// tools/art/finishes.mjs hands these clocks, leaps and paths to Blender, where moves.py builds the
// lay-up and the dunks to them. A change to any of them needs `npm run art:motion`.
import { type Ball, launchAt } from "./ball";
import { BACKBOARD_BOUNCE, BACKBOARD_FACE_Z, BALL_RADIUS, GRAVITY, RIM_HEIGHT, SIM_HZ } from "./constants";
import { clamp } from "./math";
import { type AimError, AUTO_RELEASE_TICK, type HeldBall, heldBall, IDEAL_TICK, jumpHeight, TAKEOFF_TICK } from "./shot";

export const Kind = {
  Jumper: 0,
  /** A free throw: the hands of a jump shot, the feet on the floor. */
  Set: 1,
  /** Off one foot on the way past, laid up softly. */
  Layup: 2,
  /** On the run, off one foot, one hand. */
  Dunk: 3,
  /** Under the basket, off both feet, two hands. */
  Slam: 4,
  /** A dunk that never got to the ring, or lost the ball on the way: the same leap, and nothing to hang from. */
  Short: 5,
} as const;
export type Kind = (typeof Kind)[keyof typeof Kind];

/** In steps from the press. */
export interface Timing {
  /** The feet leave the floor. Let go before this and it was only a fake. */
  takeoff: number;
  top: number;
  /** The moment to let go. */
  ideal: number;
  /** Held longer than this, the ball goes by itself, late. */
  auto: number;
  land: number;
  /** The shooter is free to move again. */
  end: number;
}

export const LAYUP_TAKEOFF = 50;
export const LAYUP_TOP = 84;
export const LAYUP_IDEAL = 78;
export const LAYUP_AUTO = 100;

export const DUNK_TAKEOFF = 45;
export const DUNK_IDEAL = 92;
export const DUNK_TOP = 97;
export const DUNK_AUTO = 112;
/** The ball is over the ring. Let go before this, it still stays in the hand until now: the moment sets the aim. */
export const DUNK_OVER = 89;
/** The hand has the ring, and takes the weight until it lets go again. */
export const DUNK_GRAB = 114;
export const DUNK_DROP = 134;

const LANDING = 8;

/** Height of a leap that leaves the floor at `takeoff` and turns over at `top`, `t` steps after the press. */
function hop(takeoff: number, top: number, t: number): number {
  const s = (t - takeoff) / SIM_HZ;
  const up = (top - takeoff) / SIM_HZ;
  return s <= 0 || s >= 2 * up ? 0 : GRAVITY * s * (up - s / 2);
}

const GRAB_HEIGHT = hop(DUNK_TAKEOFF, DUNK_TOP, DUNK_GRAB);
const GRAB_FALL = (GRAVITY * (DUNK_GRAB - DUNK_TOP)) / SIM_HZ;
const HANG = (DUNK_DROP - DUNK_GRAB) / SIM_HZ;
const DROP_HEIGHT = GRAB_HEIGHT - (GRAB_FALL * HANG) / 2;
const DUNK_LAND = DUNK_DROP + Math.sqrt((2 * DROP_HEIGHT) / GRAVITY) * SIM_HZ;

/** The leap of a dunk: up freely, caught by the ring on the way down, held, and dropped. */
function dunkRise(t: number): number {
  if (t <= DUNK_GRAB) return hop(DUNK_TAKEOFF, DUNK_TOP, t);
  if (t <= DUNK_DROP) {
    const s = (t - DUNK_GRAB) / SIM_HZ;
    return GRAB_HEIGHT - GRAB_FALL * s * (1 - s / (2 * HANG));
  }
  const s = (t - DUNK_DROP) / SIM_HZ;
  const h = DROP_HEIGHT - (GRAVITY * s * s) / 2;
  return h > 0 ? h : 0;
}

const LAYUP_LAND = 2 * LAYUP_TOP - LAYUP_TAKEOFF;
const JUMPER: Timing = {
  takeoff: TAKEOFF_TICK,
  top: IDEAL_TICK,
  ideal: IDEAL_TICK,
  auto: AUTO_RELEASE_TICK,
  land: 2 * IDEAL_TICK - TAKEOFF_TICK,
  end: 2 * IDEAL_TICK - TAKEOFF_TICK + LANDING,
};
const LAYUP: Timing = { takeoff: LAYUP_TAKEOFF, top: LAYUP_TOP, ideal: LAYUP_IDEAL, auto: LAYUP_AUTO, land: LAYUP_LAND, end: LAYUP_LAND + LANDING };
const DUNK: Timing = { takeoff: DUNK_TAKEOFF, top: DUNK_TOP, ideal: DUNK_IDEAL, auto: DUNK_AUTO, land: Math.ceil(DUNK_LAND), end: Math.ceil(DUNK_LAND) + LANDING + 2 };
const SHORT_LAND = 2 * DUNK_TOP - DUNK_TAKEOFF;
const FELL: Timing = { takeoff: DUNK_TAKEOFF, top: DUNK_TOP, ideal: DUNK_IDEAL, auto: DUNK_AUTO, land: SHORT_LAND, end: SHORT_LAND + LANDING };
const TIMES: readonly Timing[] = [JUMPER, JUMPER, LAYUP, DUNK, DUNK, FELL];

export function timing(kind: number): Timing {
  return TIMES[kind] ?? JUMPER;
}

/** Whether a kind is one of the ways of finishing at the basket, and not a shot from a stand. */
export function finishes(kind: number): boolean {
  return kind >= Kind.Layup;
}

/** Whether a kind ends with the hand on the ring. */
export function dunks(kind: number): boolean {
  return kind === Kind.Dunk || kind === Kind.Slam;
}

/** The step at which a ball let go at step `t` leaves the hand. */
export function leaves(kind: number, t: number): number {
  return dunks(kind) && t < DUNK_OVER ? DUNK_OVER : t;
}

/** Height of the feet above the floor, `t` steps after the press. */
export function rise(kind: number, t: number): number {
  if (kind === Kind.Jumper) return jumpHeight(t);
  if (kind === Kind.Layup) return hop(LAYUP_TAKEOFF, LAYUP_TOP, t);
  if (dunks(kind)) return dunkRise(t);
  if (kind === Kind.Short) return hop(DUNK_TAKEOFF, DUNK_TOP, t);
  return 0;
}

// ---------------------------------------------------------------- the ball in the hands

export interface Carry extends HeldBall {
  /** Distance to the side of the hand that finishes. */
  s: number;
}

/** Where the ball is at a few steps of a finish, its height measured from the feet, joined by smooth curves. */
interface Path {
  t: readonly number[];
  f: readonly number[];
  s: readonly number[];
  y: readonly number[];
}

// Measured from the captured lay-up: in both hands at the belt, up the front in one, and off the
// fingers with the arm out straight. The body drifts on under the ring and the hand stays where it was.
const LAY: Path = {
  t: [0, 14, 26, 38, 50, 64, 78, 100],
  f: [0.34, 0.44, 0.56, 0.64, 0.66, 0.64, 0.6, 0.38],
  s: [0.2, 0.05, 0, -0.02, -0.03, -0.03, -0.03, -0.03],
  y: [1.02, 1.22, 1.66, 1.98, 2.2, 2.33, 2.4, 2.42],
};
// Up past the ear, back behind the head, and over the ring, where it stays until it is let go.
const TOMAHAWK: Path = {
  t: [0, 18, 34, 45, 58, 68, 76, 84, 92, 112],
  f: [0.34, 0.34, 0.38, 0.38, 0.28, 0.1, -0.06, 0.1, 0.45, 0.45],
  s: [0.2, 0.08, 0.05, 0.06, 0.14, 0.22, 0.24, 0.16, 0.03, 0],
  y: [1.02, 1.1, 1.28, 1.48, 1.92, 2.22, 2.36, 2.44, 2.3, 2.36],
};
const HAMMER: Path = {
  t: [0, 18, 34, 45, 58, 68, 76, 84, 92, 112],
  f: [0.34, 0.36, 0.4, 0.38, 0.24, 0.06, -0.04, 0.12, 0.45, 0.45],
  s: [0.12, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  y: [1.02, 1.05, 1.3, 1.62, 2.08, 2.3, 2.38, 2.44, 2.3, 2.36],
};

/** The slope of a curve through the keys at each of them: level at both ends, and along its neighbours between. */
function slopes(t: readonly number[], v: readonly number[]): number[] {
  return v.map((_, i) => {
    const before = i - 1;
    const after = i + 1;
    if (before < 0 || after >= v.length) return 0;
    return ((v[after] ?? 0) - (v[before] ?? 0)) / ((t[after] ?? 1) - (t[before] ?? 0));
  });
}
const withSlopes = (p: Path) => ({ ...p, df: slopes(p.t, p.f), ds: slopes(p.t, p.s), dy: slopes(p.t, p.y) });
const PATHS = [null, null, withSlopes(LAY), withSlopes(TOMAHAWK), withSlopes(HAMMER), withSlopes(TOMAHAWK)] as const;

function along(v: readonly number[], d: readonly number[], i: number, h: number, u: number): number {
  const a = v[i] ?? 0;
  const b = v[i + 1] ?? a;
  const w = u * u * (3 - 2 * u);
  return a + (b - a) * w + h * u * (1 - u) * ((1 - u) * (d[i] ?? 0) - u * (d[i + 1] ?? 0));
}

/** Where the hands have the ball, `t` steps after the press: ahead of the body, to its side, and above the floor. */
export function carried(kind: number, t: number, out: Carry): void {
  const p = PATHS[kind];
  if (!p) {
    heldBall(t, out);
    out.s = 0;
    if (kind === Kind.Set) out.y -= jumpHeight(t);
    return;
  }
  const last = p.t.length - 1;
  let i = 0;
  while (i < last - 1 && t >= (p.t[i + 1] ?? 0)) i++;
  const from = p.t[i] ?? 0;
  const h = (p.t[i + 1] ?? 1) - from;
  const u = clamp((t - from) / h, 0, 1);
  out.f = along(p.f, p.df, i, h, u);
  out.s = along(p.s, p.ds, i, h, u);
  out.y = along(p.y, p.dy, i, h, u) + rise(kind, t);
}

// ---------------------------------------------------------------- where the body goes

/** How far from the middle of the ring the hips are as the ball goes. */
export const LAYUP_SPOT = 1.2;
export const DUNK_SPOT = 0.45;
/** The least room between the hips and the line of the ring, away from the board. */
const LAYUP_CLEAR = 0.3;
const DUNK_CLEAR = 0.1;

/**
 * Where the body should be when the ball goes, seen from the ring (the court is towards +z), for a
 * drive from (x, z). Nobody backs away from the ring for it: one who is nearer already stays there.
 */
export function bodySpot(kind: number, x: number, z: number, out: { x: number; z: number }): void {
  const clear = kind === Kind.Layup ? LAYUP_CLEAR : DUNK_CLEAR;
  const d = Math.sqrt(x * x + z * z);
  const most = kind === Kind.Layup ? LAYUP_SPOT : DUNK_SPOT;
  const reach = d > most ? most : d > clear ? d : clear;
  const uz = d > 1e-6 ? z / d : 1;
  if (uz * reach >= clear) {
    out.x = (x / d) * reach;
    out.z = uz * reach;
    return;
  }
  // From along the baseline or behind the glass, the body still comes round to the front of it.
  out.z = clear;
  out.x = (x < 0 ? -1 : 1) * Math.sqrt(reach * reach - clear * clear);
}

// ---------------------------------------------------------------- the launch

/** The least room between the ball and the middle of the ring for it to go up past the iron. */
const ROOM: readonly number[] = [0.35, 0.35, 0.62, 0, 0, 0.35];
/**
 * Up close nobody misses by a metre: a bad moment puts the ball on the iron. A dunk let go too soon
 * catches the front of the ring, and one held too long is slammed into the back of it. A lay-up falls
 * short both ways: held too long, the body has gone under the ring.
 */
const SHORT = 0.32;
const LONG = 0.4;
/** How far over the ring a lay-up turns over. */
const LOFT = 0.4;
/** Further out than this, a lay-up is thrown as a shot is: it would come in too flat. */
const FLOATER = 1.7;
/** How long a dunk takes from the hand to the ring, right over it, and more for every metre it has to go. */
const SLAM_TIME = 0.04;
const SLAM_MORE = 0.3;
/** Further from the middle than this, or no higher than the iron, there is no dunking it: it goes up as a lay-up. */
const SLAM_REACH = 0.24;
/** A lay-up goes off the glass from the side: where the line to the ring is this steep to the board. */
const GLASS_MIN = 0.5;
const GLASS_MAX = 2.1;
const GLASS_TIME = 0.66;
/** The plane the middle of the ball is in as it touches the glass. */
const GLASS = BACKBOARD_FACE_Z + BALL_RADIUS;

/** How far ahead of the body the ball may be, with the body `distance` from the middle of the ring. */
export function reachAhead(kind: number, ahead: number, distance: number): number {
  const most = distance - (ROOM[kind] ?? 0);
  return ahead < most ? ahead : most;
}

/** Whether a ball at (x, y, z), seen from the ring, can be thrown down through it. */
export function overRing(x: number, y: number, z: number): boolean {
  return x * x + z * z < SLAM_REACH * SLAM_REACH && y > RIM_HEIGHT + BALL_RADIUS / 2;
}

/**
 * Lets the ball go from (x, y, z), aimed `along` metres past the middle of the ring and `across` to
 * the right of it, as the shooter sees it. The aim carries the timing error, as for a jump shot.
 */
export function launchFinish(b: Ball, kind: number, x: number, y: number, z: number, aim: AimError): void {
  const out = Math.sqrt(x * x + z * z);
  const ux = out > 1e-6 ? -x / out : 0;
  const uz = out > 1e-6 ? -z / out : -1;
  const finish = finishes(kind);
  // A dunk that never got to the ring is let go as a lay-up would be.
  const slam = dunks(kind) && overRing(x, y, z);
  let along = aim.along;
  if (finish && !slam && along > 0) along = -along;
  if (finish) along = clamp(along, -SHORT, LONG);
  const tx = ux * along - uz * aim.across;
  const tz = uz * along + ux * aim.across;
  // Sets everything a launch sets. Only the speeds and the spin are different below.
  launchAt(b, x, y, z, tx, tz);
  if (!finish) return;
  const dx = tx - x;
  const dz = tz - z;
  const d = Math.sqrt(dx * dx + dz * dz);

  if (slam) {
    // Over the ring: thrown down through it, hard. A bad aim is thrown just as hard, at the iron.
    const time = SLAM_TIME + SLAM_MORE * out;
    b.vx = dx / time;
    b.vz = dz / time;
    b.vy = (RIM_HEIGHT - y) / time + (GRAVITY * time) / 2;
    b.wx = b.wy = b.wz = 0;
    return;
  }
  if (d > FLOATER) return;

  const steep = z > 1e-6 ? (x < 0 ? -x : x) / z : GLASS_MAX;
  if (kind === Kind.Layup && steep > GLASS_MIN && steep < GLASS_MAX) {
    // Off the glass: it loses some speed there, so the way in and the way out are timed apart.
    const time = GLASS_TIME;
    const speed = (z - GLASS + (tz - GLASS) / BACKBOARD_BOUNCE) / time;
    const hit = (z - GLASS) / speed;
    b.vx = dx / time;
    b.vz = -speed;
    b.vy = (RIM_HEIGHT - y) / time + (GRAVITY * time) / 2;
    // Spun so that it rolls off the glass rather than skidding on it.
    b.wx = -(b.vy - GRAVITY * hit) / BALL_RADIUS;
    b.wy = b.vx / BALL_RADIUS;
    b.wz = 0;
    return;
  }
  // Up over the front of the ring and down into it.
  const top = Math.max(RIM_HEIGHT + LOFT, y + 0.1);
  b.vy = Math.sqrt(2 * GRAVITY * (top - y));
  const time = b.vy / GRAVITY + Math.sqrt((2 * (top - RIM_HEIGHT)) / GRAVITY);
  b.vx = dx / time;
  b.vz = dz / time;
  b.wx *= 0.4;
  b.wz *= 0.4;
}
