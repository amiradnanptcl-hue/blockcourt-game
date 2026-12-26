// Sets the floor for a scene of the Demo: a match as somebody will play it, with all ten on it. Places are
// given as whoever watches sees them, from behind the side with the ball: how far to the right, and how far
// out from the ring that side attacks. A lesson says where the few stand whom it is about. The others are
// put where a match would have them, wide of the way to the ring, each with somebody between them and it.
import { attackSign, HOOP_Z } from "../sim/match/court";
import { Act, handBall, matchupOf, type MatchState } from "../sim/match/state";
import { endTrick } from "../sim/match/tricks";

/** A player, and where they stand: to the right, and out from the ring under attack. */
export type Stands = readonly [player: number, right: number, out: number];

/** The wings and the corners, one after another, for whoever of the side with the ball has no place of their own. */
const WIDE: readonly (readonly [right: number, out: number])[] = [
  [-5.5, 6],
  [5.5, 6],
  [-6.4, 1.5],
  [6.4, 1.5],
];
/** How far from their own player somebody guards, towards the ring, and how much of a step towards the ball that takes them. */
const OFF = 1.35;
const SAG = 0.55;
/** Whoever has been got past is this far behind the ball, and this far to one side. */
const PAST_OUT = 1.7;
const PAST_ASIDE = 1.3;
/** Nobody has their feet nailed down: the others move over this far as it begins, the ones in front of them with them. */
const DRIFTS = 0.55;
/** Later than any lesson lasts. */
const NEVER = 1e9;

/** Stands player `i` still at a place, looking up the screen or down it, or at the ball. */
function stand(s: MatchState, way: number, i: number, right: number, out: number, fx: number, fz: number): void {
  const p = s.players[i];
  if (!p) return;
  p.x = p.px = -way * right;
  p.z = p.pz = way * (HOOP_Z - out);
  p.vx = p.vz = 0;
  p.fx = fx;
  p.fz = fz;
  p.act = Act.Free;
  p.t = 0;
  p.stun = 0;
  p.armed = p.held = p.poked = false;
  p.heldFor = 0;
  p.burst = p.cross = p.crossCool = 0;
  endTrick(p);
}

/**
 * Player `i`, of whom a lesson has nothing to say: at a place, and with an eye on the ball. They have nothing on
 * their mind but to move over by `drift`, or, where they are to `play`, whatever a match would have them do.
 */
function other(s: MatchState, way: number, i: number, right: number, out: number, drift: number, ball: Stands, play: boolean): void {
  const across = ball[1] - right;
  const up = out - ball[2];
  const d = Math.sqrt(across * across + up * up) || 1;
  stand(s, way, i, right, out, (-way * across) / d, (way * up) / d);
  const brain = s.brains[i];
  if (!brain) return;
  brain.tx = -way * right;
  brain.tz = way * (HOOP_Z - out - drift);
  // Otherwise they have made up their minds, and look no further.
  brain.until = play ? 0 : NEVER;
  brain.cutT = 0;
  brain.cutCool = play ? 0 : NEVER;
}

/**
 * Everybody in their places, and the ball in the hands of the first of them. `mine` and `theirs` are who
 * the two sides steer, and with `play` the others join in.
 */
export function setScene(s: MatchState, places: readonly Stands[], mine: number, theirs: number, play = false): void {
  const ball = places[0] ?? [0, 0, 7.6];
  const holder = ball[0];
  const team = holder < s.size ? 0 : 1;
  const way = attackSign(team);
  const placed = (i: number): Stands | undefined => places.find((at) => at[0] === i);
  let wide = 0;
  for (let k = 0; k < s.size; k++) {
    const i = team * s.size + k;
    const by = matchupOf(s, i);
    const at = placed(i);
    let right = at?.[1] ?? 0;
    let out = at?.[2] ?? 0;
    // On one side they go up the floor a little as it begins, and on the other down it.
    const drift = k % 2 === 0 ? DRIFTS : -DRIFTS;
    if (at) stand(s, way, i, right, out, 0, way);
    else {
      [right, out] = WIDE[wide++] ?? [0, 10.5];
      other(s, way, i, right, out, drift, ball, play);
    }
    if (placed(by)) continue;
    if (i === holder) {
      // Nobody is in front of the ball unless a lesson says so: whoever should be has just been got past.
      const side = right > 0 ? -1 : 1;
      other(s, way, by, right + side * PAST_ASIDE, out + PAST_OUT, 0, ball, play);
      continue;
    }
    // Between their own player and the ring, and a little over towards the ball.
    const h = Math.sqrt(right * right + out * out) || 1;
    const bx = ball[1] - right;
    const bz = ball[2] - out;
    const b = Math.sqrt(bx * bx + bz * bz) || 1;
    other(s, way, by, right - (right / h) * OFF + (bx / b) * SAG, out - (out / h) * OFF + (bz / b) * SAG, at ? 0 : drift, ball, play);
  }
  for (const [i, right, out] of places) if ((i < s.size ? 0 : 1) !== team) stand(s, way, i, right, out, 0, -way);
  s.offence = team;
  s.shooter = -1;
  s.lastTouch = holder;
  s.control[0] = mine;
  s.control[1] = theirs;
  handBall(s, holder);
}
