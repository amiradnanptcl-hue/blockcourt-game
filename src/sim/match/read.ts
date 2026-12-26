// Reading the floor: who is near whom, who is open, and who a pass would go to. The same
// answers serve the pass itself, the computer's choices and the hints drawn for the person.
import { clamp } from "../math";
import { attackSign, HOOP_Z } from "./court";
import type { MatchState } from "./state";
import { AIM_WEIGHT, LANE_NEED, NEAR_WEIGHT, OPEN_FROM, OPEN_FULL, THROW_EASY, THROW_FALL, THROW_LEAST, TRAILING } from "./tuning";

/** The opponent standing nearest to player `i`, or -1. */
export function nearestRival(s: MatchState, i: number): number {
  const p = s.players[i];
  if (!p) return -1;
  const from = p.team === 0 ? s.size : 0;
  let best = -1;
  let bestD = 0;
  for (let k = from; k < from + s.size; k++) {
    const q = s.players[k];
    if (!q) continue;
    const dx = q.x - p.x;
    const dz = q.z - p.z;
    const d = dx * dx + dz * dz;
    if (best < 0 || d < bestD) {
      best = k;
      bestD = d;
    }
  }
  return best;
}

/** How far off the nearest opponent in front of player `i` is, in metres. Far away with nobody there. */
export function ahead(s: MatchState, i: number): number {
  const p = s.players[i];
  if (!p) return 99;
  const from = p.team === 0 ? s.size : 0;
  let least = 99 * 99;
  for (let k = from; k < from + s.size; k++) {
    const q = s.players[k];
    if (!q) continue;
    const dx = q.x - p.x;
    const dz = q.z - p.z;
    if (dx * p.fx + dz * p.fz <= 0) continue;
    const d = dx * dx + dz * dz;
    if (d < least) least = d;
  }
  return Math.sqrt(least);
}

/** How near any opponent stands to the straight line from player `i` to team-mate `j`, in metres. */
export function laneGap(s: MatchState, i: number, j: number): number {
  const p = s.players[i];
  const q = s.players[j];
  if (!p || !q) return 0;
  const ax = q.x - p.x;
  const az = q.z - p.z;
  const len2 = ax * ax + az * az;
  const from = p.team === 0 ? s.size : 0;
  let least = 99;
  for (let k = from; k < from + s.size; k++) {
    const o = s.players[k];
    if (!o) continue;
    let t = len2 > 1e-9 ? ((o.x - p.x) * ax + (o.z - p.z) * az) / len2 : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const dx = o.x - (p.x + ax * t);
    const dz = o.z - (p.z + az * t);
    const d = Math.sqrt(dx * dx + dz * dz);
    if (d < least) least = d;
  }
  return least;
}

/**
 * How open player `j` is, from 0 with a defender on it to 1 with none near. A defender it has got
 * past, who trails on the far side of it from the basket, is much less in the way.
 */
export function openness(s: MatchState, j: number): number {
  const p = s.players[j];
  if (!p) return 1;
  const hx = -p.x;
  const hz = attackSign(p.team) * HOOP_Z - p.z;
  const h = Math.sqrt(hx * hx + hz * hz);
  const from = p.team === 0 ? s.size : 0;
  let least = 99;
  for (let k = from; k < from + s.size; k++) {
    const q = s.players[k];
    if (!q) continue;
    const dx = q.x - p.x;
    const dz = q.z - p.z;
    const d = Math.sqrt(dx * dx + dz * dz);
    const behind = d > 1e-6 && h > 1e-6 ? -(dx * hx + dz * hz) / (d * h) : 0;
    const gap = behind > 0 ? d + TRAILING * behind : d;
    if (gap < least) least = gap;
  }
  return clamp((least - OPEN_FROM) / (OPEN_FULL - OPEN_FROM), 0, 1);
}

/** How well placed a player is to score from where it stands, for its distance from the basket alone. Just behind the line is as good as inside it. */
export function reachOf(s: MatchState, j: number): number {
  const q = s.players[j];
  if (!q) return 0;
  const hz = attackSign(q.team) * HOOP_Z - q.z;
  const d = Math.sqrt(q.x * q.x + hz * hz);
  return d <= 3 ? 1.5 : d <= 8.2 ? 1 : d <= 9.5 ? 0.6 : 0.3;
}

/** What a pass from player `i` to team-mate `j` is worth for its length alone: 1 across a few metres, and less and less from there. */
function lengthOf(s: MatchState, i: number, j: number): number {
  const p = s.players[i];
  const q = s.players[j];
  if (!p || !q) return 0;
  const dx = q.x - p.x;
  const dz = q.z - p.z;
  return clamp(1 - (Math.sqrt(dx * dx + dz * dz) - THROW_EASY) / THROW_FALL, THROW_LEAST, 1);
}

/**
 * How good a place team-mate `j` is in to be given the ball by `i`: open, near the basket, and
 * not half the floor away. Below zero, a defender is in the way.
 */
export function placed(s: MatchState, i: number, j: number): number {
  const lane = laneGap(s, i, j);
  if (lane < LANE_NEED) return lane * 0.1 - 1;
  return (0.25 + openness(s, j)) * reachOf(s, j) * lengthOf(s, i, j);
}

/**
 * Who a pass by player `i` goes to with the stick at (`mx`, `mz`), or -1 with nobody to pass to.
 * A stick that points picks the team-mate most nearly that way. A stick at rest picks the best placed.
 */
export function pickReceiver(s: MatchState, i: number, mx: number, mz: number): number {
  const p = s.players[i];
  if (!p) return -1;
  const from = p.team * s.size;
  const len = Math.sqrt(mx * mx + mz * mz);
  let best = -1;
  let bestScore = 0;
  for (let j = from; j < from + s.size; j++) {
    const q = s.players[j];
    if (!q || j === i) continue;
    let score: number;
    if (len > 0) {
      const dx = q.x - p.x;
      const dz = q.z - p.z;
      const d = Math.sqrt(dx * dx + dz * dz);
      score = d > 1e-6 ? ((dx * mx + dz * mz) / (d * len)) * AIM_WEIGHT - d * NEAR_WEIGHT : -AIM_WEIGHT;
    } else score = placed(s, i, j);
    if (best < 0 || score > bestScore) {
      best = j;
      bestScore = score;
    }
  }
  return best;
}
