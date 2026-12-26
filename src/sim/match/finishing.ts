// Finishing at the basket: which way of putting the ball up a press gives, which hand does it,
// and how the run-up carries the body there. What a press gives depends on where the player is,
// how it is moving and who is in the way, and on nothing else: a person can see it coming, and
// the computer picks its moment by the same rule. Only + - * / and Math.sqrt.
import { DT } from "../constants";
import { bodySpot, DUNK_DROP, dunks, finishes, Kind, timing } from "../finish";
import { attackSign, HOOP_Z } from "./court";
import { MatchPhase, type MatchState } from "./state";
import {
  AIR_DRAG,
  DUNK_FROM,
  DUNK_ROOM,
  DUNK_SPEED,
  FINISH_ACCEL,
  FINISH_SPEED,
  HAND_SIDE,
  HANG_PULL,
  LAYUP_DRIFT,
  LAYUP_FROM,
  LAYUP_SPEED,
  LAYUP_STAND,
  OFFER_TICKS,
  ROUND,
  ROUND_SPEED,
  SLAM_FROM,
  SLAM_PLANT,
} from "./tuning";

/** How near any opponent in front of player `i` is to its straight way to the ring, in metres. */
export function room(s: MatchState, i: number, ux: number, uz: number, d: number): number {
  const p = s.players[i];
  if (!p) return 0;
  const from = p.team === 0 ? s.size : 0;
  let least = 99;
  for (let k = from; k < from + s.size; k++) {
    const q = s.players[k];
    if (!q) continue;
    const dx = q.x - p.x;
    const dz = q.z - p.z;
    const on = dx * ux + dz * uz;
    if (on <= 0) continue;
    const at = on < d ? on : d;
    const ox = dx - ux * at;
    const oz = dz - uz * at;
    const off = Math.sqrt(ox * ox + oz * oz);
    if (off < least) least = off;
  }
  return least;
}

/** The way the ball would be put up if player `i` pressed now. */
export function kindFor(s: MatchState, i: number): Kind {
  const p = s.players[i];
  if (!p) return Kind.Jumper;
  if (s.phase === MatchPhase.FreeThrow) return Kind.Set;
  const hx = -p.x;
  const hz = attackSign(p.team) * HOOP_Z - p.z;
  const d = Math.sqrt(hx * hx + hz * hz);
  if (d > LAYUP_FROM) return Kind.Jumper;
  const ux = d > 1e-6 ? hx / d : p.fx;
  const uz = d > 1e-6 ? hz / d : p.fz;
  const closing = p.vx * ux + p.vz * uz;
  if (d <= DUNK_FROM && (d <= SLAM_FROM || closing >= DUNK_SPEED) && room(s, i, ux, uz, d) >= DUNK_ROOM) return d <= SLAM_FROM ? Kind.Slam : Kind.Dunk;
  return closing >= LAYUP_SPEED || d <= LAYUP_STAND ? Kind.Layup : Kind.Jumper;
}

/** Notes what is on offer to player `i`, who has the ball, at this step. */
export function offer(s: MatchState, i: number): void {
  const p = s.players[i];
  if (!p) return;
  const kind = kindFor(s, i);
  if (finishes(kind)) p.layAt = s.tick;
  if (dunks(kind)) p.dunkAt = s.tick;
}

/**
 * What a press gives that the game hears of now, `lag` steps after the thumb came down: what was on offer then,
 * when that was better than what is left of it. So a button that said Dunk is a dunk, though the thumb that did
 * the running is off the screen by now.
 */
export function kindGiven(s: MatchState, i: number, lag: number): Kind {
  const kind = kindFor(s, i);
  const p = s.players[i];
  if (!p || dunks(kind) || kind === Kind.Set) return kind;
  const since = s.tick - lag - OFFER_TICKS;
  if (p.dunkAt >= since) {
    const z = attackSign(p.team) * HOOP_Z - p.z;
    return p.x * p.x + z * z <= SLAM_FROM * SLAM_FROM ? Kind.Slam : Kind.Dunk;
  }
  return p.layAt >= since ? Kind.Layup : kind;
}

/** The hand that finishes: the one away from the middle of the court, or from straight in front whichever has the ball. */
export function handFor(s: MatchState, i: number): number {
  const p = s.players[i];
  if (!p) return 1;
  const off = -attackSign(p.team) * p.x;
  return off > HAND_SIDE ? 1 : off < -HAND_SIDE ? -1 : p.side;
}

/** The speed the body is to have, and how hard it may push to get it. */
export interface Glide {
  vx: number;
  vz: number;
  rate: number;
}

const place = { x: 0, z: 0 };

/**
 * How fast the run-up of player `i`, going at `v` along (ux, uz) with `d` to go, has to move to
 * its right to miss the nearest opponent in its way: on the side they leave more room, or with
 * nothing to choose, on the side of the hand that finishes.
 */
function round(s: MatchState, i: number, ux: number, uz: number, d: number, v: number): number {
  const p = s.players[i];
  if (!p) return 0;
  const from = p.team === 0 ? s.size : 0;
  let near = d;
  let off = ROUND;
  for (let k = from; k < from + s.size; k++) {
    const q = s.players[k];
    if (!q) continue;
    const dx = q.x - p.x;
    const dz = q.z - p.z;
    const on = dx * ux + dz * uz;
    if (on <= 0 || on >= near) continue;
    const to = -dx * uz + dz * ux;
    if (to >= ROUND || to <= -ROUND) continue;
    near = on;
    off = to;
  }
  if (off >= ROUND) return 0;
  const way = off > 1e-3 ? -1 : off < -1e-3 ? 1 : p.side;
  const need = (ROUND + way * off) * (v > 1 ? v : 1);
  const most = ROUND_SPEED * near;
  return way * (need < most ? need / near : ROUND_SPEED);
}

/**
 * How a finish carries player `i`: to its place at the ring by the moment to let go, at a steady
 * pace, then on past the basket after a lay-up, or held at the ring after a dunk.
 */
export function glide(s: MatchState, i: number, out: Glide): void {
  out.vx = 0;
  out.vz = 0;
  out.rate = AIR_DRAG;
  const p = s.players[i];
  if (!p || !finishes(p.kind)) return;
  const sign = attackSign(p.team);
  const clock = timing(p.kind);
  // The body as the basket sees it: basket at the origin, court towards +z.
  const x = -sign * p.x;
  const z = HOOP_Z - sign * p.z;
  if (p.t < clock.ideal) {
    if (p.kind === Kind.Slam && p.t < SLAM_PLANT) return;
    bodySpot(p.kind, x, z, place);
    const left = (clock.ideal - p.t) * DT;
    let vx = (-sign * (place.x - x)) / left;
    let vz = (-sign * (place.z - z)) / left;
    let v = Math.sqrt(vx * vx + vz * vz);
    if (p.t < clock.takeoff && v > 1e-6) {
      // The last strides can still bend. Once off the floor, the way is the way.
      const ux = vx / v;
      const uz = vz / v;
      const aside = round(s, i, ux, uz, v * left, v);
      vx -= uz * aside;
      vz += ux * aside;
      v = Math.sqrt(vx * vx + vz * vz);
    }
    const k = v > FINISH_SPEED ? FINISH_SPEED / v : 1;
    out.vx = vx * k;
    out.vz = vz * k;
    out.rate = FINISH_ACCEL;
  } else if (p.kind === Kind.Layup) {
    if (p.t >= clock.land) return;
    const v = Math.sqrt(p.vx * p.vx + p.vz * p.vz);
    const k = v > LAYUP_DRIFT ? LAYUP_DRIFT / v : 1;
    out.vx = p.vx * k;
    out.vz = p.vz * k;
  } else if (dunks(p.kind) && p.t < DUNK_DROP) {
    // The hand has the ring, and the ring has the body.
    bodySpot(p.kind, x, z, place);
    out.vx = -sign * (place.x - x) * HANG_PULL;
    out.vz = -sign * (place.z - z) * HANG_PULL;
    out.rate = FINISH_ACCEL;
  }
}
