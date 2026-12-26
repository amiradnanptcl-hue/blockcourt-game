// The moves that open as somebody plays. Each is a thumb's own doing, seen coming by whoever guards
// it, and decided by where people are and how fast they go: nothing here is ever drawn by lot.
// What a move costs or wins is the same for a person and for the computer. Only + - * / and Math.sqrt.
import { DT, SIM_HZ } from "../constants";
import { emit, EventType, type SimEvents } from "../events";
import { bodySpot, type Carry, carried, dunks, finishes, Kind, timing } from "../finish";
import { clamp, lerp } from "../math";
import { HOT_STREAK } from "../shot";
import { attackSign, HOOP_Z } from "./court";
import { room } from "./finishing";
import { Open } from "./rules";
import { Act, type Athlete, type MatchState, teamOf } from "./state";
import {
  ANKLE_NEAR,
  ANKLE_SPEED,
  ANKLE_STUN,
  BACK_COOL,
  BACK_TICKS,
  EURO_LAST,
  EURO_TICKS,
  FADE_PULL,
  LOB_FAR,
  LOB_FROM,
  LOB_LAND,
  LOB_NEAR,
  LOB_POINT,
  LOB_ROOM,
  LOB_WARY,
  OFFER_TICKS,
  ROUND_FIRST,
  ROUND_LAST,
  SPIN_COOL,
  SPIN_FROM,
  LEAP_FROM,
} from "./tuning";

/** What a player is in the middle of, over and above its act. */
export const Trick = {
  None: 0,
  /** Hopping back from the ring with the ball. */
  Back: 1,
  /** Turning all the way round past somebody, with the ball in the hand. */
  Spin: 2,
  /** A dunk with a whole turn in the air. */
  Round: 3,
  /** Wide to one side and back again on the way up to a lay-up. */
  Euro: 4,
  /** A jump shot that drifts away from the ring. */
  Fade: 5,
  /** On the way up to meet a ball that was thrown to the ring. */
  Lob: 6,
} as const;
export type Trick = (typeof Trick)[keyof typeof Trick];

/** Whether the team has a move open: a bit of `Open`. */
export function opened(s: MatchState, team: number, move: number): boolean {
  return ((s.open[team] ?? 0) & move) !== 0;
}

/** Three baskets in a row by a team, and it is on fire until it misses. */
export function onFire(s: MatchState, team: number): boolean {
  return (s.run[team] ?? 0) >= HOT_STREAK && opened(s, team, Open.Fire);
}

function begin(i: number, p: Athlete, trick: Trick, dir: number, ev: SimEvents): void {
  p.trick = trick;
  p.trickT = 0;
  p.trickDir = dir;
  emit(ev, EventType.Trick, p.x, 1, p.z, trick, i);
}

/** Whatever `p` was in the middle of is over. */
export function endTrick(p: Athlete): void {
  p.trick = Trick.None;
  p.trickT = 0;
  p.wants = false;
  p.tapped = -1;
}

// ---------------------------------------------------------------- on the floor

/**
 * Somebody who guards player `i` and is on the run the other way as the ball goes along (x, z) cannot
 * stop: they lose their feet for a moment. It is their own speed that does it. One who stands still,
 * or keeps in front, is never caught out.
 */
export function shake(s: MatchState, i: number, x: number, z: number, ev: SimEvents): void {
  const p = s.players[i];
  if (!p) return;
  const from = p.team === 0 ? s.size : 0;
  for (let k = from; k < from + s.size; k++) {
    const q = s.players[k];
    if (!q || (q.act !== Act.Free && q.act !== Act.Up)) continue;
    const dx = q.x - p.x;
    const dz = q.z - p.z;
    if (dx * dx + dz * dz > ANKLE_NEAR * ANKLE_NEAR) continue;
    if (q.vx * x + q.vz * z > -ANKLE_SPEED) continue;
    q.act = Act.Stun;
    q.stun = ANKLE_STUN;
    q.t = 0;
    q.armed = false;
    emit(ev, EventType.Shake, q.x, 0, q.z, k, i);
  }
}

/** Player `i`, who has the ball, hops back from the ring, and a little to the side the stick is pushed. */
export function stepBack(s: MatchState, i: number, mx: number, mz: number, ev: SimEvents): void {
  const p = s.players[i];
  if (!p || !opened(s, p.team, Open.StepBack)) return;
  let x = p.x;
  let z = p.z - attackSign(p.team) * HOOP_Z;
  let d = Math.sqrt(x * x + z * z);
  if (d < 1e-6) return;
  x /= d;
  z /= d;
  const push = Math.sqrt(mx * mx + mz * mz);
  if (push > 0) {
    // Only what the stick has across the way back: this is never a hop at the ring.
    const across = (-z * mx + x * mz) / push;
    x += -z * across * 0.7;
    z += x * across * 0.7;
    d = Math.sqrt(x * x + z * z);
    x /= d;
    z /= d;
  }
  p.crossCool = BACK_COOL;
  p.burst = BACK_TICKS;
  p.burstDir = x;
  p.burstZ = z;
  // The foot that was in front is planted: whatever speed there was goes into it.
  p.vx *= 0.25;
  p.vz *= 0.25;
  begin(i, p, Trick.Back, p.side, ev);
  shake(s, i, x, z, ev);
}

/** Player `i`, who has the ball and is on the move, turns all the way round and goes past on the side away from the hand that has it. */
export function spin(s: MatchState, i: number, ev: SimEvents): void {
  const p = s.players[i];
  if (!p || !opened(s, p.team, Open.Spin)) return;
  const v = Math.sqrt(p.vx * p.vx + p.vz * p.vz);
  if (v < SPIN_FROM) return;
  const ux = p.vx / v;
  const uz = p.vz / v;
  // To its right is (-uz, ux). The back is turned to whoever is in the way, and the ball ends up in the hand they are not on.
  const way = -p.side;
  p.crossCool = SPIN_COOL;
  p.cross = 0;
  p.goX = ux;
  p.goZ = uz;
  p.burstDir = -uz * way;
  p.burstZ = ux * way;
  p.wants = false;
  begin(i, p, Trick.Spin, way, ev);
  shake(s, i, p.burstDir, p.burstZ, ev);
}

/** A whole turn in so many steps: slowly in, and slowly out of it. One slow step is a hundredth of it, and one of the others two. */
const SLOW = 10;
export const SPIN_TICKS = 60;
const SLOW_COS = 0.998026728428272;
const SLOW_SIN = 0.0627905195293134;
const FAST_COS = 0.992114701314478;
const FAST_SIN = 0.125333233564304;

/** Turns the body of `p` by one step of a spin, to its right (1) or its left (-1). */
export function whirl(p: Athlete, way: number): void {
  const slow = p.trickT < SLOW || p.trickT >= SPIN_TICKS - SLOW;
  const c = slow ? SLOW_COS : FAST_COS;
  const n = (slow ? SLOW_SIN : FAST_SIN) * way;
  // To the right of (fx, fz) is (-fz, fx).
  const fx = p.fx * c - p.fz * n;
  const fz = p.fz * c + p.fx * n;
  const d = Math.sqrt(fx * fx + fz * fz);
  p.fx = fx / d;
  p.fz = fz / d;
}

/** How far through a spin a body has turned, from 0 to 1, `t` steps into it. */
export function whirled(t: number): number {
  const slowIn = clamp(t, 0, SLOW);
  const fast = clamp(t - SLOW, 0, SPIN_TICKS - 2 * SLOW);
  const slowOut = clamp(t - (SPIN_TICKS - SLOW), 0, SLOW);
  return (slowIn + 2 * fast + slowOut) / 100;
}

/**
 * Where the ball is on the way round, seen from the body: across to the side it began on, ahead, and up.
 * The captured spin's own: at the hip, up in front of the chest as the back is to whoever guards, and down at the other hip.
 */
const SPIN_T = [0, 12, 24, 34, 44, 60] as const;
const SPIN_ACROSS = [0.34, 0.33, 0.24, 0.02, -0.26, -0.34] as const;
const SPIN_AHEAD = [0.12, 0.16, 0.26, 0.31, 0.24, 0.12] as const;
const SPIN_UP = [0.88, 0.94, 1.07, 1.14, 1.06, 0.86] as const;

function along(v: readonly number[], t: number): number {
  let k = 0;
  while (k < SPIN_T.length - 2 && t >= (SPIN_T[k + 1] ?? 0)) k++;
  const from = SPIN_T[k] ?? 0;
  const u = clamp((t - from) / ((SPIN_T[k + 1] ?? 1) - from), 0, 1);
  return lerp(v[k] ?? 0, v[k + 1] ?? 0, u * u * (3 - 2 * u));
}

export function spinHold(t: number, out: { across: number; ahead: number; y: number }): void {
  out.across = along(SPIN_ACROSS, t);
  out.ahead = along(SPIN_AHEAD, t);
  out.y = along(SPIN_UP, t);
}

// ---------------------------------------------------------------- in the air

/** A flick to the side while the ball is being put up at the ring: a turn in a dunk, or a wide step in a lay-up. */
export function flourish(s: MatchState, i: number, dir: number, ev: SimEvents): void {
  const p = s.players[i];
  if (!p || p.trick !== Trick.None || !finishes(p.kind)) return;
  const hx = -p.x;
  const hz = attackSign(p.team) * HOOP_Z - p.z;
  const d = Math.sqrt(hx * hx + hz * hz);
  if (d < 1e-6) return;
  // The flick is along the court's x. Coming in along that, it goes to the side the ball is not on.
  const rightX = -hz / d;
  const way = rightX > 0.3 || rightX < -0.3 ? (rightX * dir > 0 ? 1 : -1) : -p.side;
  if (dunks(p.kind)) {
    if (p.t <= ROUND_LAST && opened(s, p.team, Open.Round)) begin(i, p, Trick.Round, way, ev);
  } else if (p.kind === Kind.Layup && p.t <= EURO_LAST && opened(s, p.team, Open.Euro)) {
    p.burstDir = rightX * way;
    p.burstZ = (hx / d) * way;
    begin(i, p, Trick.Euro, way, ev);
    shake(s, i, p.burstDir, p.burstZ, ev);
  }
}

/** A dunk's turn begins once it is off the floor, and is over as the ball is there. */
const ROUND_DONE = 88;

/** How far through its turn a dunk is, `t` steps into it, begun at step `from`. */
export function rounded(t: number, from: number): number {
  const first = from > ROUND_FIRST ? from : ROUND_FIRST;
  const u = clamp((t - first) / (ROUND_DONE - first), 0, 1);
  return u * u * (3 - 2 * u);
}

/** How fast a euro step carries the body to its side, `t` steps into it, as a share of the most. */
export function sideStep(t: number): number {
  if (t >= EURO_TICKS) return 0;
  const u = t / EURO_TICKS;
  return 4 * u * (1 - u);
}

/** Notes a jump shot whose stick is pulled away from the ring as it goes up. */
export function fading(s: MatchState, i: number, mx: number, mz: number, ev: SimEvents): void {
  const p = s.players[i];
  if (!p || p.trick !== Trick.None || p.kind !== Kind.Jumper || p.t >= timing(Kind.Jumper).takeoff) return;
  if (!opened(s, p.team, Open.Fade)) return;
  const x = p.x;
  const z = p.z - attackSign(p.team) * HOOP_Z;
  const d = Math.sqrt(x * x + z * z);
  if (d < 1e-6 || (mx * x + mz * z) / d < FADE_PULL) return;
  begin(i, p, Trick.Fade, 1, ev);
}

/** The direction a turn of so many rounds, from 0 to 1, points in: along the way it began (`c`), and to the right of that (`n`). */
export function around(turns: number, out: { c: number; n: number }): void {
  const u = turns <= 0 || turns >= 1 ? 0 : turns * 4;
  const quarter = Math.floor(u);
  const v = u - quarter;
  // The tangent of half the angle inside its quarter: all but exact, and what comes of it is a unit vector whatever it is.
  const t = v * (0.785398 + v * v * (0.161491 + v * v * (0.039846 + v * v * 0.0132)));
  const c = (1 - t * t) / (1 + t * t);
  const n = (2 * t) / (1 + t * t);
  out.c = quarter === 0 ? c : quarter === 1 ? -n : quarter === 2 ? -c : n;
  out.n = quarter === 0 ? n : quarter === 1 ? c : quarter === 2 ? -n : -c;
}

// ---------------------------------------------------------------- the alley-oop

/** The step of a dunk at which the ball meets the hands, and the best moment to throw it down. */
export const LOB_MEET = 70;
export const LOB_IDEAL = 74;

/** The team-mate player `i` could throw the ball up to now, or -1. */
export function lobTo(s: MatchState, i: number): number {
  const p = s.players[i];
  if (!p || !opened(s, p.team, Open.AlleyOop) || s.tick - (s.lobbed[p.team] ?? 0) < LOB_WARY) return -1;
  const sign = attackSign(p.team);
  const from = p.team * s.size;
  let best = -1;
  let least = LOB_FROM;
  for (let j = from; j < from + s.size; j++) {
    const q = s.players[j];
    if (!q || j === i || q.act !== Act.Free) continue;
    const hx = -q.x;
    const hz = sign * HOOP_Z - q.z;
    const d = Math.sqrt(hx * hx + hz * hz);
    if (d < LOB_LAND || d >= least) continue;
    const px = q.x - p.x;
    const pz = q.z - p.z;
    const far = Math.sqrt(px * px + pz * pz);
    if (far < LOB_NEAR || far > LOB_FAR) continue;
    // Not to somebody on their way out again.
    if ((q.vx * hx + q.vz * hz) / d < -1) continue;
    if (room(s, j, hx / d, hz / d, d) < LOB_ROOM) continue;
    best = j;
    least = d;
  }
  return best;
}

/** What is still on offer to player `i`: a way up that was there a moment ago is there still, as long as a thumb needs. */
export function lobOffered(s: MatchState, i: number): number {
  const now = lobTo(s, i);
  if (now >= 0) return now;
  const q = s.players[s.lobOn];
  if (!q || !opened(s, q.team, Open.AlleyOop) || s.tick - s.lobAt > OFFER_TICKS || q.act !== Act.Free || teamOf(s, s.lobOn) !== teamOf(s, i) || s.lobOn === i) return -1;
  return s.lobOn;
}

/**
 * Whom a tap on Pass throws the ball up to, with the stick pushed (mx, mz), or -1 for an ordinary pass. The button
 * says the same. A stick that points at neither the ring nor whoever is on the way there means somebody else.
 */
export function lobCall(s: MatchState, i: number, mx: number, mz: number): number {
  const j = lobOffered(s, i);
  const p = s.players[i];
  const q = s.players[j];
  const push = Math.sqrt(mx * mx + mz * mz);
  if (!p || !q || push === 0) return j;
  const along = (x: number, z: number): number => (x * mx + z * mz) / (push * Math.sqrt(x * x + z * z) + 1e-6);
  return along(q.x - p.x, q.z - p.z) > LOB_POINT || along(-p.x, attackSign(p.team) * HOOP_Z - p.z) > LOB_POINT ? j : -1;
}

/** How fast somebody has to go to be a leap away from the ring in `left` steps. */
export function runUp(p: Athlete, left: number): number {
  const z = attackSign(p.team) * HOOP_Z - p.z;
  const d = Math.sqrt(p.x * p.x + z * z);
  return clamp(((d - LEAP_FROM) / Math.max(left, 1)) * SIM_HZ, 0, 5);
}

const place = { x: 0, z: 0 };
const hold: Carry = { f: 0, s: 0, y: 0 };

/** Where the hands of `p`, on the way up to a lob, will be when the ball gets to them, `left` steps from now. */
export function meeting(p: Athlete, left: number, out: { x: number; y: number; z: number }): void {
  const sign = attackSign(p.team);
  carried(Kind.Dunk, LOB_MEET, hold);
  // The body as the basket sees it, and where it will be: as far on as its steady way there takes it.
  const x = -sign * p.x;
  const z = HOOP_Z - sign * p.z;
  bodySpot(Kind.Dunk, x, z, place);
  const all = timing(Kind.Dunk).ideal - (LOB_MEET - left);
  const u = clamp(left / all, 0, 1);
  const bx = lerp(x, place.x, u);
  const bz = lerp(z, place.z, u);
  const d = Math.sqrt(bx * bx + bz * bz);
  const ux = d > 1e-6 ? -bx / d : 0;
  const uz = d > 1e-6 ? -bz / d : -1;
  const to = hold.s * p.side;
  const hx = bx + ux * hold.f - uz * to;
  const hz = bz + uz * hold.f + ux * to;
  out.x = -sign * hx;
  out.y = hold.y;
  out.z = sign * (HOOP_Z - hz);
}

/** The speed a thing needs now to be somewhere in `left` steps. */
export function speedTo(from: number, to: number, left: number): number {
  return (to - from) / (left * DT);
}
