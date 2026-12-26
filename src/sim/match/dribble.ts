// Where a dribble has the ball: off the floor, up into the hand, carried, pushed back down.
// Between the hand and the floor it is only a falling ball. The places are the captured
// dribble's: beside the foot of a player who stands, and pushed out ahead of one who runs, to
// come up by the hip as the runner gets there. Only + - * / so every machine agrees.
import { BALL_RADIUS, GRAVITY, SIM_HZ } from "../constants";
import { lerp } from "../math";
import { DRIBBLE_TICKS } from "./tuning";

/** A place beside the body: to the side of the dribbling hand, ahead of the feet, and above the floor. */
export interface Spot {
  across: number;
  ahead: number;
  y: number;
}

/** How a change of hands is made: out in front, or back between the legs. */
export const Style = { Front: 0, Legs: 1 } as const;
export type Style = (typeof Style)[keyof typeof Style];

/** The hand meets the ball at this step after it left the floor, and pushes it away at this one. */
export const CATCH_TICK = 20;
export const PUSH_TICK = 52;
/** How fast the ball comes off the floor, in metres a second, and how high the hand lets it go. */
const OFF_FLOOR = 5.4;
const PUSH_HEIGHT = 0.9;

const UP = CATCH_TICK / SIM_HZ;
const CARRY = (PUSH_TICK - CATCH_TICK) / SIM_HZ;
const DOWN = (DRIBBLE_TICKS - PUSH_TICK) / SIM_HZ;
const CATCH_HEIGHT = BALL_RADIUS + OFF_FLOOR * UP - (GRAVITY * UP * UP) / 2;
const CATCH_SPEED = OFF_FLOOR - GRAVITY * UP;
/** Pushed so that it is on the floor again just as the bounce is over. */
const PUSH_SPEED = (BALL_RADIUS - PUSH_HEIGHT + (GRAVITY * DOWN * DOWN) / 2) / DOWN;

/** To the side and ahead, in metres: on the floor, as the hand meets it, and as the hand lets it go. */
interface Places {
  floor: readonly [number, number];
  caught: readonly [number, number];
  pushed: readonly [number, number];
}
const STANDING: Places = { floor: [0.4, 0.1], caught: [0.5, 0.1], pushed: [0.54, 0.02] };
const RUNNING: Places = { floor: [0.28, 0.6], caught: [0.31, 0.2], pushed: [0.3, 0.5] };

/** Where a ball that changes hands meets the floor: in front of the feet, or in under the body. */
const FRONT_STANDING = 0.36;
const FRONT_RUNNING = 0.66;
const UNDER = 0.04;
/** Steps from the swipe to the floor: for a ball that is down there already, and for each metre above it. */
const CROSS_LOW = 8;
const CROSS_FALL = 10.5;

/** A curve from `a` to `b` over `time` seconds that leaves at speed `va` and arrives at speed `vb`. */
function carried(a: number, va: number, b: number, vb: number, time: number, u: number): number {
  const w = u * u * (3 - 2 * u);
  return a + (b - a) * w + time * u * (1 - u) * ((1 - u) * va - u * vb);
}

/** One of the two level directions of a bounce: straight lines in the air, a curve in the hand. */
function level(p: Places, k: 0 | 1, bounce: number): number {
  const floor = p.floor[k];
  const caught = p.caught[k];
  const pushed = p.pushed[k];
  if (bounce <= CATCH_TICK) return lerp(floor, caught, bounce / CATCH_TICK);
  if (bounce >= PUSH_TICK) return lerp(pushed, floor, (bounce - PUSH_TICK) / (DRIBBLE_TICKS - PUSH_TICK));
  return carried(caught, (caught - floor) / UP, pushed, (floor - pushed) / DOWN, CARRY, (bounce - CATCH_TICK) / (PUSH_TICK - CATCH_TICK));
}

/**
 * Where the ball is, `bounce` steps after it was last on the floor. `run` is how far into a run
 * the player is: 0 standing, 1 flat out.
 */
export function dribbleAt(bounce: number, run: number, out: Spot): void {
  out.across = lerp(level(STANDING, 0, bounce), level(RUNNING, 0, bounce), run);
  out.ahead = lerp(level(STANDING, 1, bounce), level(RUNNING, 1, bounce), run);
  if (bounce <= CATCH_TICK) {
    const t = bounce / SIM_HZ;
    out.y = BALL_RADIUS + t * (OFF_FLOOR - (GRAVITY * t) / 2);
  } else if (bounce >= PUSH_TICK) {
    const t = (bounce - PUSH_TICK) / SIM_HZ;
    out.y = PUSH_HEIGHT + t * (PUSH_SPEED - (GRAVITY * t) / 2);
  } else out.y = carried(CATCH_HEIGHT, CATCH_SPEED, PUSH_HEIGHT, PUSH_SPEED, CARRY, (bounce - CATCH_TICK) / (PUSH_TICK - CATCH_TICK));
}

const from: Spot = { across: 0, ahead: 0, y: 0 };

/** Steps from the swipe to the floor, for a change of hands that starts `bounce` steps into a bounce. */
export function crossFloor(bounce: number): number {
  dribbleAt(bounce, 0, from);
  return CROSS_LOW + Math.round((from.y - BALL_RADIUS) * CROSS_FALL);
}

/** Steps from the swipe to the other hand. After them the bounce goes on from `CATCH_TICK`. */
export function crossTicks(bounce: number): number {
  return crossFloor(bounce) + CATCH_TICK;
}

/** Steps until the ball is next on the floor, `bounce` steps into a bounce or with `cross` steps left of a change of hands. */
export function toFloor(bounce: number, cross: number): number {
  if (cross === 0) return (DRIBBLE_TICKS - bounce) % DRIBBLE_TICKS;
  return cross >= CATCH_TICK ? cross - CATCH_TICK : cross + DRIBBLE_TICKS - CATCH_TICK;
}

/**
 * Where the ball is `step` steps into a change of hands that started `bounce` steps into a
 * bounce. It goes down from wherever it was, across the floor between the hands, and up into the
 * other one. `across` is still counted from the hand it left.
 */
export function crossAt(bounce: number, step: number, run: number, style: number, out: Spot): void {
  const floor = crossFloor(bounce);
  const ahead = style === Style.Legs ? UNDER : lerp(FRONT_STANDING, FRONT_RUNNING, run);
  if (step <= floor) {
    dribbleAt(bounce, run, out);
    const k = step / floor;
    out.across = lerp(out.across, 0, k);
    out.ahead = lerp(out.ahead, ahead, k);
    out.y = lerp(out.y, BALL_RADIUS, k) + (GRAVITY * step * (floor - step)) / (2 * SIM_HZ * SIM_HZ);
    return;
  }
  const k = (step - floor) / CATCH_TICK;
  dribbleAt(CATCH_TICK, run, out);
  out.across = lerp(0, -out.across, k);
  out.ahead = lerp(ahead, out.ahead, k);
  const t = (step - floor) / SIM_HZ;
  out.y = BALL_RADIUS + t * (OFF_FLOOR - (GRAVITY * t) / 2);
}
