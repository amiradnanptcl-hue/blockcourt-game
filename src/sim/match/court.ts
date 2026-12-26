// The full court for a match. The origin is the centre spot. Team 0 attacks towards -z, which
// is up the screen for the person in slot 0, and team 1 attacks towards +z.
import type { Ball } from "../ball";
import { BASELINE_Z, COURT_WIDTH, FREE_THROW_FROM_BASELINE } from "../constants";

export const COURT_LENGTH = 24;
export const HALF_LENGTH = COURT_LENGTH / 2;
export const HALF_WIDTH = COURT_WIDTH / 2;
/** How far each basket's centre is from the centre spot. */
export const HOOP_Z = HALF_LENGTH + BASELINE_Z;
export const PLAYER_RADIUS = 0.36;
/** How far the free throw line is from the middle of the ring, along the floor. */
export const FREE_THROW_OUT = FREE_THROW_FROM_BASELINE + BASELINE_Z;

/** The sign of z at the basket a team shoots at. */
export function attackSign(team: number): number {
  return team === 0 ? -1 : 1;
}

/**
 * The ball physics knows one basket, at the origin, with the court running towards +z.
 * These two turn the ball round so that the basket at z = sign * HOOP_Z is that basket,
 * and back again. Turning is a half turn about the upright axis, so nothing is stretched.
 */
export function toHoop(b: Ball, sign: number): void {
  b.x = -sign * b.x;
  b.z = HOOP_Z - sign * b.z;
  b.px = -sign * b.px;
  b.pz = HOOP_Z - sign * b.pz;
  b.vx = -sign * b.vx;
  b.vz = -sign * b.vz;
  b.wx = -sign * b.wx;
  b.wz = -sign * b.wz;
}

export function toWorld(b: Ball, sign: number): void {
  b.x = -sign * b.x;
  b.z = sign * (HOOP_Z - b.z);
  b.px = -sign * b.px;
  b.pz = sign * (HOOP_Z - b.pz);
  b.vx = -sign * b.vx;
  b.vz = -sign * b.vz;
  b.wx = -sign * b.wx;
  b.wz = -sign * b.wz;
}
