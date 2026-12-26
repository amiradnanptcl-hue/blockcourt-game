// Units: metres, seconds. Shared by the simulation and the renderer.
// The renderer may import from here; nothing in src/sim may import from the renderer.

export const SIM_HZ = 120;
export const DT = 1 / SIM_HZ;
export const GRAVITY = 9.81;

// Hoop. The basket centre sits on the world origin (x = 0, z = 0); the player shoots towards -z.
export const RIM_HEIGHT = 3.05;
export const RIM_INNER_RADIUS = 0.457 / 2;
export const RIM_TUBE_RADIUS = 0.0095;
export const BALL_RADIUS = 0.12;
export const BACKBOARD_WIDTH = 1.8;
export const BACKBOARD_HEIGHT = 1.05;
export const BACKBOARD_THICKNESS = 0.03;
export const BACKBOARD_BOTTOM = 2.9;
export const BACKBOARD_FACE_Z = -0.375;

// Half court, standard international markings.
export const BASELINE_Z = -1.575;
export const HALF_COURT_LENGTH = 14;
export const COURT_WIDTH = 15;
export const KEY_WIDTH = 4.9;
export const FREE_THROW_FROM_BASELINE = 5.8;
export const CIRCLE_RADIUS = 1.8;
export const THREE_POINT_RADIUS = 6.75;
export const THREE_POINT_CORNER_X = 6.6;
export const RESTRICTED_RADIUS = 1.25;

// Bounce: the share of speed kept along the line of contact.
export const FLOOR_BOUNCE = 0.82;
export const BACKBOARD_BOUNCE = 0.7;
export const RIM_BOUNCE = 0.6;

// Friction: how strongly each surface grips a spinning ball.
export const FLOOR_FRICTION = 0.6;
export const BACKBOARD_FRICTION = 0.35;
export const RIM_FRICTION = 0.4;

/** Steepness of the ball as it meets the rim: tan(47 degrees). */
export const ENTRY_TAN = 1.0723687;
/** Backspin on a normal jump shot, in radians a second (about 2.5 turns a second). */
export const SHOT_BACKSPIN = 16;
