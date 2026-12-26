// The jump shot: how the body and ball move while the button is held, and what the moment
// of release does to the ball. There is no luck here: the same timing always gives the same shot.
import { GRAVITY, SIM_HZ } from "./constants";
import { clamp, lerp, smoothstep } from "./math";

// In steps from the moment the button goes down. The best moment to let go is the top of the jump.
export const TAKEOFF_TICK = 37;
export const IDEAL_TICK = 72;
/** Held longer than this, the ball goes by itself, late, just before landing. */
export const AUTO_RELEASE_TICK = 100;

const RISE_TICKS = IDEAL_TICK - TAKEOFF_TICK;
const MS_PER_TICK = 1000 / SIM_HZ;

const PERFECT_MS = 35;
const GOOD_MS = 90;

const NEAR = 4.3;
const FAR = 7;
const NEAR_SCALE = 1.1;
const FAR_SCALE = 0.88;
export const HOT_STREAK = 3;
const HOT_SCALE = 1.12;

/** Further out than anybody usually takes a three from. Past it a shot gets harder with every step back. */
const LONG = 7.8;
/** As far as anybody can throw it: a step behind halfway. From further back it comes down short. */
export const REACH = 10.6;
/** From here back it comes down so short that it cannot even drop in off the front of the ring. */
const NEVER = 11;
/** At the end of that reach this much is left of the timing windows, and a slip of the hand counts this many times over. */
const LEAST = 0.06;
const STRAY = 2;

/** Range error in metres at the edge of the Good window, and how fast it grows after that. */
const EDGE_ALONG = 0.13;
const ALONG_PER_WINDOW = 0.42;
const MAX_ALONG = 1.6;
const EDGE_ACROSS = 0.035;
const MAX_ACROSS = 0.12;

/** `Far` is a shot nobody could have made from there, whenever it was let go. */
export const Grade = { None: 0, Perfect: 1, Good: 2, Early: 3, Late: 4, Far: 5 } as const;
export type Grade = (typeof Grade)[keyof typeof Grade];

/** Height of the feet above the ground, `t` ticks after the press. A true ballistic hop. */
export function jumpHeight(t: number): number {
  const s = (t - TAKEOFF_TICK) / SIM_HZ;
  const rise = RISE_TICKS / SIM_HZ;
  if (s <= 0 || s >= 2 * rise) return 0;
  return GRAVITY * s * (rise - s / 2);
}

export interface HeldBall {
  /** Distance in front of the body, towards the hoop. */
  f: number;
  /** Height of the ball's centre above the ground. */
  y: number;
}

/** Where the hands carry the ball: dip, lift to the forehead, extend at the top. */
export function heldBall(t: number, out: HeldBall): void {
  const dip = smoothstep(0, 20, t);
  const lift = smoothstep(18, 56, t);
  const extend = smoothstep(50, IDEAL_TICK, t);
  out.f = lerp(lerp(lerp(0.36, 0.32, dip), 0.17, lift), 0.33, extend);
  out.y = lerp(lerp(lerp(1.14, 0.98, dip), 2.05, lift), 2.3, extend) + jumpHeight(t);
}

/** How far into long range a shot is: 0 up to where it begins, 1 as far out as anybody can throw. */
function stretch(distance: number): number {
  return clamp((distance - LONG) / (REACH - LONG), 0, 1);
}

/** Whether a shot from there is a long one, with less room for error than any other. */
export function longShot(distance: number): boolean {
  return distance > LONG;
}

/** Whether nobody could score from there, however well it was let go. */
export function tooFar(distance: number): boolean {
  return distance > NEVER;
}

/** How many times as far off the ball goes for the same slip of the hand. */
export function strayFrom(distance: number): number {
  return lerp(1, STRAY, stretch(distance));
}

/** Shrinks the timing windows with distance and widens them slightly on a hot streak. */
export function windowScale(distance: number, streak: number): number {
  const s = lerp(NEAR_SCALE, FAR_SCALE, clamp((distance - NEAR) / (FAR - NEAR), 0, 1));
  const left = 1 - stretch(distance);
  return (streak >= HOT_STREAK ? s * HOT_SCALE : s) * lerp(LEAST, 1, left * left * left);
}

/** Half-width of the Perfect and Good windows in ticks, for the meter. */
export function perfectTicks(scale: number): number {
  return (PERFECT_MS * scale) / MS_PER_TICK;
}
export function goodTicks(scale: number): number {
  return (GOOD_MS * scale) / MS_PER_TICK;
}

/** `error` is in ticks: negative is early, positive is late. */
export function gradeRelease(error: number, scale: number): Grade {
  const off = error < 0 ? -error : error;
  if (off <= perfectTicks(scale)) return Grade.Perfect;
  if (off <= goodTicks(scale)) return Grade.Good;
  return error < 0 ? Grade.Early : Grade.Late;
}

export interface AimError {
  /** Metres past the centre of the ring, along the line of the shot. Negative is short. */
  along: number;
  /** Metres to the right of that line. */
  across: number;
}

/** Turns a timing error into an aim error. Perfect has none; the rest grows without a step. */
export function aimError(error: number, scale: number, out: AimError): void {
  const sign = error < 0 ? -1 : 1;
  const off = error * sign;
  const p = perfectTicks(scale);
  const g = goodTicks(scale);
  if (off <= p) {
    out.along = 0;
    out.across = 0;
    return;
  }
  const along = off <= g ? (EDGE_ALONG * (off - p)) / (g - p) : EDGE_ALONG + ALONG_PER_WINDOW * (off / g - 1);
  out.along = sign * clamp(along, 0, MAX_ALONG);
  out.across = sign * clamp((EDGE_ACROSS * (off - p)) / (g - p), 0, MAX_ACROSS);
}
