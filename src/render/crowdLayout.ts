// Where the test crowd sits: stepped stands along both sidelines and behind the hoop.
// Plain numbers only, so the plan can be tested without a renderer.
import { BASELINE_Z, COURT_WIDTH, HALF_COURT_LENGTH } from "../sim/constants";

export interface Seat {
  x: number;
  /** Height of the step sat on. */
  y: number;
  z: number;
  /** Turn about the upright axis that points the sitter's forward (+Z) at the court. */
  facing: number;
}

/** One step of a stand: a block from the ground up to `height`. */
export interface Step {
  x: number;
  z: number;
  width: number;
  depth: number;
  height: number;
}

export interface StandPlan {
  steps: Step[];
  seats: Seat[];
}

const ROWS = 5;
const STEP_DEPTH = 0.8;
const FIRST_STEP = 0.45;
const STEP_RISE = 0.4;
const SEAT_PITCH = 0.56;
/** How far back from a step's front edge the hips sit, so the knees clear it. */
const SEAT_BACK = 0.3;
const SIDE_GAP = 1.6;
const END_GAP = 3.2;

export function planStands(): StandPlan {
  const steps: Step[] = [];
  const seats: Seat[] = [];
  const zFrom = BASELINE_Z + 0.5;
  const zTo = BASELINE_Z + HALF_COURT_LENGTH - 0.3;
  const half = COURT_WIDTH / 2;

  for (let r = 0; r < ROWS; r++) {
    const height = FIRST_STEP + STEP_RISE * r;
    for (const side of [-1, 1]) {
      const front = half + SIDE_GAP + STEP_DEPTH * r;
      steps.push({ x: side * (front + STEP_DEPTH / 2), z: (zFrom + zTo) / 2, width: STEP_DEPTH, depth: zTo - zFrom, height });
      const count = Math.floor((zTo - zFrom) / SEAT_PITCH);
      const start = (zFrom + zTo) / 2 - ((count - 1) * SEAT_PITCH) / 2;
      for (let i = 0; i < count; i++)
        seats.push({ x: side * (front + SEAT_BACK), y: height, z: start + i * SEAT_PITCH, facing: (-side * Math.PI) / 2 });
    }
    // Behind the hoop.
    const front = BASELINE_Z - END_GAP - STEP_DEPTH * r;
    const width = COURT_WIDTH - 0.4;
    steps.push({ x: 0, z: front - STEP_DEPTH / 2, width, depth: STEP_DEPTH, height });
    const count = Math.floor(width / SEAT_PITCH);
    for (let i = 0; i < count; i++) seats.push({ x: (i - (count - 1) / 2) * SEAT_PITCH, y: height, z: front - SEAT_BACK, facing: 0 });
  }
  return { steps, seats };
}
