// Motion maths for the athlete proof: where a lap runner is, and the arc of a pass. No drawing
// code, so it can be tested.
import { GRAVITY } from "../sim/constants";

export interface Point {
  x: number;
  y: number;
  z: number;
}

export interface Lap {
  cx: number;
  cz: number;
  radius: number;
  /** Which way round. */
  turn: 1 | -1;
}

export interface LapPose {
  x: number;
  z: number;
  /** Turn about the upright axis that points the athlete's forward (+Z) along the lap. */
  heading: number;
  /** Roll about the athlete's forward axis that leans the body into the bend. */
  lean: number;
}

export function lapPose(lap: Lap, distance: number, speed: number, out: LapPose): void {
  const a = (lap.turn * distance) / lap.radius;
  const sin = Math.sin(a);
  const cos = Math.cos(a);
  out.x = lap.cx + lap.radius * cos;
  out.z = lap.cz + lap.radius * sin;
  out.heading = Math.atan2(-lap.turn * sin, lap.turn * cos);
  out.lean = lap.turn * Math.atan((speed * speed) / (GRAVITY * lap.radius));
}

/**
 * How fast to play a travelling clip so an athlete covers `groundSpeed` metres a second with
 * feet that match the floor. `clipSpeed` is what the clip covers at full size and full rate;
 * a bigger athlete strides further, so plays slower.
 */
export function strideRate(groundSpeed: number, clipSpeed: number, scale: number): number {
  return groundSpeed / (clipSpeed * scale);
}

/** A thrown ball `s` of the way (0 to 1) through a flight that takes `seconds`. */
export function passArc(from: Point, to: Point, s: number, seconds: number, out: Point): void {
  out.x = from.x + (to.x - from.x) * s;
  out.y = from.y + (to.y - from.y) * s + 0.5 * GRAVITY * seconds * seconds * s * (1 - s);
  out.z = from.z + (to.z - from.z) * s;
}
