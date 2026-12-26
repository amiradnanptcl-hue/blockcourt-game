// How the drawn ball turns. Shot, or nobody's, it has the spin the match gives it. Held or passed, the
// match only says where it is, so the turn is made up here: off the fingers in a dribble, none while
// a hand has hold of it, and backwards along its way in a pass and when it is thrown to somebody
// between plays.
import type { Vector3 } from "three";
import { SIM_HZ } from "../sim/constants";
import { CATCH_TICK, PUSH_TICK } from "../sim/match/dribble";
import { Act, BallMode, type MatchState } from "../sim/match/state";
import { LOWER_TICKS } from "../sim/match/tuning";

/** Steps left of a ball's way into the hands above which it is still being thrown to them. A shot that is not taken comes down again in fewer. */
export const TOSSED = LOWER_TICKS;
/** Radians a second, pushed at the floor and thrown. */
const FINGERS = 5;
const THROWN = 9;
const PASSED = 13;

/** Backwards along the way (x, z), at `rate`. */
function back(x: number, z: number, rate: number, out: Vector3): Vector3 {
  const fast = Math.hypot(x, z);
  return out.set(-z, 0, x).multiplyScalar(fast > 0.2 ? rate / fast : 0);
}

/** The turn of the ball: the way of `out` is what it turns about, and its length how fast. */
export function spin(s: MatchState, out: Vector3): Vector3 {
  const b = s.ball;
  if (s.ballMode === BallMode.Pass) return back(b.vx, b.vz, PASSED, out);
  if (s.ballMode !== BallMode.Held) return out.set(b.wx, b.wy, b.wz);
  if (s.catchT > TOSSED) return back((b.x - b.px) * SIM_HZ, (b.z - b.pz) * SIM_HZ, THROWN, out);
  const p = s.players[s.holder];
  const carried = p?.cross === 0 && s.bounce >= CATCH_TICK && s.bounce <= PUSH_TICK;
  if (!p || carried || s.catchT > 0 || p.act === Act.Shoot || p.act === Act.Jump) return out.set(0, 0, 0);
  return out.set(-p.fz, 0, p.fx).multiplyScalar(FINGERS);
}
