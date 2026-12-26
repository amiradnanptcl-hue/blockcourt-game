// Which moment of a captured clip goes with each step of the simulation. The simulation says when
// the feet leave the floor, when the hand meets the ball and when the ball goes. A clip has its own
// times for the same things. Each function here takes a step and gives the seconds into the clip that
// match it, so the body does what the simulation says, when it says it.
import { SIM_HZ } from "../sim/constants";
import { type Kind, timing } from "../sim/finish";
import { clamp, lerp } from "../sim/math";
import { CATCH_TICK, crossFloor, PUSH_TICK } from "../sim/match/dribble";
import { DRIBBLE_TICKS, JUMP_CROUCH, JUMP_RISE } from "../sim/match/tuning";
import type { ClipInfo } from "./athlete";

/** Seconds of the crouch before a jump shot off the dribble that there is time for: the step in is left out. */
const PULL_UP_LOAD = 0.42;
/** The same for a leap at a ball, which the simulation gives hardly any crouch. */
const LEAP_LOAD = 0.1;

/** A clip with a jump in it, stretched so that it leaves the floor, turns over and lands on these steps. */
function hop(clip: ClipInfo, t: number, takeoff: number, top: number, land: number, load: number): number {
  const j = clip.jump;
  if (!j) return t / SIM_HZ;
  if (t <= takeoff) return lerp(j.takeoff - load, j.takeoff, Math.max(0, t) / takeoff);
  if (t <= top) return lerp(j.takeoff, j.apex, (t - takeoff) / (top - takeoff));
  if (t <= land) return lerp(j.apex, j.land, (t - top) / (land - top));
  return j.land + (t - land) / SIM_HZ;
}

/** Step `t` of a jump shot or a free throw. */
export function shotTime(clip: ClipInfo, kind: Kind, t: number): number {
  const { takeoff, top, land, ideal } = timing(kind);
  // A free throw never leaves the floor: it only has to let go on time.
  if (!clip.jump) return Math.max(0, (clip.ball?.release?.time ?? 0) + (t - ideal) / SIM_HZ);
  return hop(clip, t, takeoff, top, land, clip.jump.dip > 0.2 ? PULL_UP_LOAD : takeoff / SIM_HZ);
}

/** Step `t` of a lay-up or a dunk. Those clips were made to the simulation's own numbers. */
export function finishTime(t: number): number {
  return Math.max(0, t) / SIM_HZ;
}

/** Step `t` of a jump at a shot or a rebound. */
export function jumpTime(clip: ClipInfo, t: number): number {
  const top = JUMP_CROUCH + JUMP_RISE;
  return hop(clip, t, JUMP_CROUCH, top, top + JUMP_RISE, LEAP_LOAD);
}

/** The moment of a spin at which its body had got as far round as `share`, from 0 to 1: its feet turn with the simulation's turn. */
export function spinTime(clip: ClipInfo, share: number): number {
  const { turn } = clip;
  if (!turn || turn.length < 2) return 0;
  let k = 0;
  while (k < turn.length - 2 && (turn[k + 1] as number) <= share) k++;
  const from = turn[k] as number;
  const to = turn[k + 1] as number;
  return ((k + (to > from ? clamp((share - from) / (to - from), 0, 1) : 0)) / (turn.length - 1)) * clip.duration;
}

/** `bounce` steps after the ball was last on the floor. */
export function dribbleTime(clip: ClipInfo, bounce: number): number {
  const b = clip.ball?.bounces[0];
  if (!b) return 0;
  if (bounce <= CATCH_TICK) return lerp(0, b.catch, Math.max(0, bounce) / CATCH_TICK);
  if (bounce <= PUSH_TICK) return lerp(b.catch, b.release, (bounce - CATCH_TICK) / (PUSH_TICK - CATCH_TICK));
  return lerp(b.release, clip.duration, (bounce - PUSH_TICK) / (DRIBBLE_TICKS - PUSH_TICK));
}

/** `step` steps into a change of hands that began `bounce` steps into a bounce. */
export function crossTime(clip: ClipInfo, bounce: number, step: number): number {
  const b = clip.ball?.bounces[0];
  if (!b) return 0;
  const floor = crossFloor(bounce);
  // Up to the floor it runs at its own pace, so a ball that starts high starts the clip sooner.
  if (step <= floor) return Math.max(0, b.floor - (floor - step) / SIM_HZ);
  if (step <= floor + CATCH_TICK) return lerp(b.floor, b.catch, (step - floor) / CATCH_TICK);
  return b.catch + (step - floor - CATCH_TICK) / SIM_HZ;
}
