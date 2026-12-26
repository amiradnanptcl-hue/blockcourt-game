import { THREE_POINT_CORNER_X, THREE_POINT_RADIUS } from "./constants";

/** Where the shooter stands. The basket is at (0, 0) and the court runs towards +z. */
export interface Spot {
  x: number;
  z: number;
}

/** The part of a level the simulation reads. */
export interface LevelRules {
  seconds: number;
  /** Points needed to clear the level. */
  target: number;
  /** Visited in order, for an equal share of the time each. */
  spots: readonly Spot[];
}

export function distanceToHoop(x: number, z: number): number {
  return Math.sqrt(x * x + z * z);
}

export function pointsFrom(x: number, z: number): number {
  const beyondCorner = x > THREE_POINT_CORNER_X || x < -THREE_POINT_CORNER_X;
  return beyondCorner || distanceToHoop(x, z) > THREE_POINT_RADIUS ? 3 : 2;
}
