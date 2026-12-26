import { SIM_HZ } from "../sim/constants";

const STEP_MS = 1000 / SIM_HZ;
const BELIEVABLE_MS = 500;

/**
 * The simulation time, in ticks, at which a touch really happened. Frames are up to 33 ms
 * apart and the Perfect window is 35 ms, so a touch must never be rounded to a frame.
 *
 * `tick` and `bankedMs` describe the simulation as of the frame at `frameAt`. `pace` is how fast time
 * goes by in it, for the Demo, which slows down at the moments that matter.
 */
export function eventTick(tick: number, bankedMs: number, frameAt: number, eventAt: number, now: number, pace = 1): number {
  // Some web views stamp events with a different clock. Then the best guess is now.
  const at = Math.abs(now - eventAt) < BELIEVABLE_MS ? eventAt : now;
  return tick + (bankedMs + (at - frameAt) * pace) / STEP_MS;
}
