// Fixed-step pacing: turns variable frame times into a whole number of 120 Hz steps.
// Pure: the caller passes the frame time in. Only the tick count reaches the simulation,
// so float rounding here can never change a score.
import { SIM_HZ } from "./constants";

const STEP_MS = 1000 / SIM_HZ;
// Absorbs float rounding so that, for example, 60 frames of 1000/60 ms give exactly 120 steps.
const EPSILON_MS = 1e-6;

export interface FixedStepClock {
  /** Time banked towards the next step, in milliseconds. */
  acc: number;
  /** Fraction of a step left over, for render interpolation. 0 <= alpha < 1. */
  alpha: number;
  /** Longest frame we honour. Anything longer (tab switch, hitch) is clamped. */
  maxFrameMs: number;
}

export function createClock(maxFrameMs = 250): FixedStepClock {
  return { acc: 0, alpha: 0, maxFrameMs };
}

/** Returns how many simulation steps to run for a frame of `frameMs` milliseconds. */
export function advanceClock(c: FixedStepClock, frameMs: number): number {
  let ms = frameMs > 0 ? frameMs : 0;
  if (ms > c.maxFrameMs) ms = c.maxFrameMs;
  c.acc += ms;
  const steps = Math.floor((c.acc + EPSILON_MS) / STEP_MS);
  c.acc -= steps * STEP_MS;
  if (c.acc < 0) c.acc = 0;
  const a = c.acc / STEP_MS;
  c.alpha = a < 1 ? a : 0;
  return steps;
}
