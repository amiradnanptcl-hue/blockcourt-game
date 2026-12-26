// The beach court's measurements, in metres, in the match's own axes: the origin is the centre spot
// and north, -z, is out to sea. Plain numbers and no Three.js, so that the scene, the people in it
// and the tests all work from one plan. tools/art/beach_set.py reads the same numbers from here.
import { HALF_LENGTH, HALF_WIDTH } from "../sim/match/court";

/** Half the size of the painted slab: the court and its border. */
export const SLAB_X = HALF_WIDTH + 2.4;
export const SLAB_Z = HALF_LENGTH + 2.4;
/** How far below the slab the sand lies. */
export const SAND_Y = -0.1;
/** Where the water's edge is, in the middle, between one wave and the next. */
export const SHORE = -22;
/** The bay bends round: this much further out for each metre squared to either side. */
export const BAY = 0.0036;
/** Sand on this side of here is always dry, and is drawn with the light and shade that fall on it. The rest is drawn with the sea. */
export const DRY = -16;

/** A place in the sky: degrees round from north, clockwise, and up from the horizon. */
export interface InSky {
  round: number;
  up: number;
}
/** Where the sun is seen. tools/art/beach_paint.py paints its glow at the same place. */
export const SUN: InSky = { round: -9, up: 4.2 };
/**
 * Where the lamp that stands in for it shines from. Real light at that hour would throw a player's
 * shadow thirty metres and leave a flat court; this gives them one a little longer than they are tall,
 * and falls across them, so that they have a lit side and a dark one.
 */
export const LAMP: InSky = { round: -30, up: 28 };

export function wayTo(place: InSky): [x: number, y: number, z: number] {
  const round = (place.round * Math.PI) / 180;
  const up = (place.up * Math.PI) / 180;
  return [Math.sin(round) * Math.cos(up), Math.sin(up), -Math.cos(round) * Math.cos(up)];
}

/** The z of the water's edge at `x`, between waves. The sea's shader works it out the same way. */
export function shoreAt(x: number): number {
  const far = Math.min(Math.abs(x), 150);
  return SHORE - BAY * far * far + 1.1 * Math.sin(x * 0.055 + 0.6) + 0.5 * Math.sin(x * 0.17 + 2);
}
