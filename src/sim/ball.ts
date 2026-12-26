// The ball: flight, spin, and contact with the rim, backboard and floor.
// Metres and seconds. Only + - * / and Math.sqrt, so every browser agrees to the last bit.
import {
  BACKBOARD_BOTTOM,
  BACKBOARD_BOUNCE,
  BACKBOARD_FACE_Z,
  BACKBOARD_FRICTION,
  BACKBOARD_HEIGHT,
  BACKBOARD_THICKNESS,
  BACKBOARD_WIDTH,
  BALL_RADIUS,
  DT,
  ENTRY_TAN,
  FLOOR_BOUNCE,
  FLOOR_FRICTION,
  GRAVITY,
  RIM_BOUNCE,
  RIM_FRICTION,
  RIM_HEIGHT,
  RIM_INNER_RADIUS,
  RIM_TUBE_RADIUS,
  SHOT_BACKSPIN,
} from "./constants";
import { emit, EventType, type SimEvents } from "./events";

/** A fast ball moves 7 cm in one 120 Hz step, more than half its radius, so contacts run finer. */
const SUBSTEPS = 4;
const H = DT / SUBSTEPS;
const RING_RADIUS = RIM_INNER_RADIUS + RIM_TUBE_RADIUS;
const RING_REACH = RIM_TUBE_RADIUS + BALL_RADIUS;
/** Below this impact speed a contact is a rest, not a bounce. */
const REST_SPEED = 0.35;
const ROLL_DAMPING = 0.9985;
/** The ball is through the net once its centre is this far under the ring. */
const NET_DEPTH = 0.12;
/**
 * What the net does to a ball that has gone in. The basket is counted by then, so none of it decides
 * anything. The net hangs this far down, and the middle of the ball can be this far off the middle of
 * it at the top and at the hem before it is against the cord.
 */
const NET_LENGTH = 0.43;
const NET_TOP = 0.11;
const NET_HEM = 0.03;
/** The drag of the cord on a falling ball, for each metre, and on one that swings about in it or spins, a second. */
const NET_DRAG = 3;
const NET_CALM = 14;
/** The cord gives before it holds: of a push against it this much is left each substep, and this much of a stretch taken back. */
const CORD_PUSH = 0.45;
const CORD_BACK = 0.09;
/** A miss is settled once the ball is this far under the ring. */
const MISS_DEPTH = 0.35;
const GIVE_UP_TICKS = 4 * 120;
const STUCK_TICKS = 36;
const STUCK_SPEED = 0.25;

export interface Ball {
  live: boolean;
  x: number;
  y: number;
  z: number;
  /** Position at the start of the last step, for drawing between steps. */
  px: number;
  py: number;
  pz: number;
  vx: number;
  vy: number;
  vz: number;
  /** Spin in radians a second. */
  wx: number;
  wy: number;
  wz: number;
  age: number;
  stuck: number;
  /** What this shot is worth. */
  points: number;
  entered: boolean;
  fromBelow: boolean;
  touchedRim: boolean;
  touchedBoard: boolean;
  scored: boolean;
  /** The make or miss is settled. The ball may still be bouncing. */
  done: boolean;
}

export function createBall(): Ball {
  return {
    live: false,
    x: 0,
    y: 0,
    z: 0,
    px: 0,
    py: 0,
    pz: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    wx: 0,
    wy: 0,
    wz: 0,
    age: 0,
    stuck: 0,
    points: 0,
    entered: false,
    fromBelow: false,
    touchedRim: false,
    touchedBoard: false,
    scored: false,
    done: false,
  };
}

/**
 * Throws the ball from (x, y, z) so that it comes down through (tx, rim height, tz) at the
 * standard entry angle. The aim point carries the timing error; physics does the rest.
 */
export function launchAt(b: Ball, x: number, y: number, z: number, tx: number, tz: number): void {
  const dx = tx - x;
  const dz = tz - z;
  const d = Math.sqrt(dx * dx + dz * dz);
  const ux = dx / d;
  const uz = dz / d;
  // Height gained h = k*d/2 - d*tan(entry), where k = g*d / vh^2.
  const k = 2 * ((RIM_HEIGHT - y) / d + ENTRY_TAN);
  const vh = Math.sqrt((GRAVITY * d) / k);
  b.live = true;
  b.x = b.px = x;
  b.y = b.py = y;
  b.z = b.pz = z;
  b.vx = ux * vh;
  b.vy = (k - ENTRY_TAN) * vh;
  b.vz = uz * vh;
  b.wx = -uz * SHOT_BACKSPIN;
  b.wy = 0;
  b.wz = ux * SHOT_BACKSPIN;
  b.age = 0;
  b.stuck = 0;
  b.entered = false;
  b.fromBelow = false;
  b.touchedRim = false;
  b.touchedBoard = false;
  b.scored = false;
  b.done = false;
}

/**
 * Resolves a hit against a surface with unit normal (nx, ny, nz) pointing at the ball.
 * Returns the impact speed, or 0 if the ball is already leaving.
 */
function bounce(b: Ball, nx: number, ny: number, nz: number, restitution: number, friction: number): number {
  const vn = b.vx * nx + b.vy * ny + b.vz * nz;
  if (vn >= 0) return 0;
  const impact = -vn;
  const push = (impact > REST_SPEED ? 1 + restitution : 1) * impact;

  // Sliding speed at the contact point: v + w x (-r n), with the part along n removed.
  const r = BALL_RADIUS;
  let sx = b.vx - vn * nx - r * (b.wy * nz - b.wz * ny);
  let sy = b.vy - vn * ny - r * (b.wz * nx - b.wx * nz);
  let sz = b.vz - vn * nz - r * (b.wx * ny - b.wy * nx);
  const slide = Math.sqrt(sx * sx + sy * sy + sz * sz);

  b.vx += push * nx;
  b.vy += push * ny;
  b.vz += push * nz;

  if (slide > 1e-9) {
    sx /= slide;
    sy /= slide;
    sz /= slide;
    // Friction stops the slide or runs out of grip. 2/5 is the hollow sphere's share.
    const stop = 0.4 * slide;
    const grip = friction * push;
    const j = stop < grip ? stop : grip;
    b.vx -= j * sx;
    b.vy -= j * sy;
    b.vz -= j * sz;
    const s = (1.5 * j) / r;
    b.wx += s * (ny * sz - nz * sy);
    b.wy += s * (nz * sx - nx * sz);
    b.wz += s * (nx * sy - ny * sx);
  }
  return impact;
}

function hitFloor(b: Ball, ev: SimEvents): void {
  if (b.y >= BALL_RADIUS) return;
  b.y = BALL_RADIUS;
  const impact = bounce(b, 0, 1, 0, FLOOR_BOUNCE, FLOOR_FRICTION);
  if (impact > REST_SPEED) emit(ev, EventType.Floor, b.x, 0, b.z, impact);
  else {
    b.vx *= ROLL_DAMPING;
    b.vz *= ROLL_DAMPING;
    b.wx *= ROLL_DAMPING;
    b.wz *= ROLL_DAMPING;
  }
}

function hitBoard(b: Ball, ev: SimEvents): void {
  const half = BACKBOARD_WIDTH / 2;
  const top = BACKBOARD_BOTTOM + BACKBOARD_HEIGHT;
  const back = BACKBOARD_FACE_Z - BACKBOARD_THICKNESS;
  if (b.z > BACKBOARD_FACE_Z + BALL_RADIUS || b.z < back - BALL_RADIUS) return;
  // Nearest point of the box to the ball.
  const qx = b.x < -half ? -half : b.x > half ? half : b.x;
  const qy = b.y < BACKBOARD_BOTTOM ? BACKBOARD_BOTTOM : b.y > top ? top : b.y;
  const qz = b.z < back ? back : b.z > BACKBOARD_FACE_Z ? BACKBOARD_FACE_Z : b.z;
  const dx = b.x - qx;
  const dy = b.y - qy;
  const dz = b.z - qz;
  const d2 = dx * dx + dy * dy + dz * dz;
  if (d2 >= BALL_RADIUS * BALL_RADIUS || d2 < 1e-12) return;
  const d = Math.sqrt(d2);
  const nx = dx / d;
  const ny = dy / d;
  const nz = dz / d;
  b.x = qx + nx * BALL_RADIUS;
  b.y = qy + ny * BALL_RADIUS;
  b.z = qz + nz * BALL_RADIUS;
  const impact = bounce(b, nx, ny, nz, BACKBOARD_BOUNCE, BACKBOARD_FRICTION);
  b.touchedBoard = true;
  if (impact > REST_SPEED) emit(ev, EventType.Board, qx, qy, qz, impact);
}

function hitRim(b: Ball, ev: SimEvents): void {
  const dy = b.y - RIM_HEIGHT;
  if (dy > RING_REACH || dy < -RING_REACH) return;
  const flat = Math.sqrt(b.x * b.x + b.z * b.z);
  if (flat < 1e-6) return; // dead centre: equally far from the whole ring
  // Nearest point on the ring's centre line.
  const qx = (b.x / flat) * RING_RADIUS;
  const qz = (b.z / flat) * RING_RADIUS;
  const dx = b.x - qx;
  const dz = b.z - qz;
  const d2 = dx * dx + dy * dy + dz * dz;
  if (d2 >= RING_REACH * RING_REACH || d2 < 1e-12) return;
  const d = Math.sqrt(d2);
  const nx = dx / d;
  const ny = dy / d;
  const nz = dz / d;
  b.x = qx + nx * RING_REACH;
  b.y = RIM_HEIGHT + ny * RING_REACH;
  b.z = qz + nz * RING_REACH;
  const impact = bounce(b, nx, ny, nz, RIM_BOUNCE, RIM_FRICTION);
  b.touchedRim = true;
  if (impact > REST_SPEED) emit(ev, EventType.Rim, qx, RIM_HEIGHT, qz, impact);
}

function judge(b: Ball, y0: number, ev: SimEvents): void {
  if (b.done) return;
  const inside = b.x * b.x + b.z * b.z < RIM_INNER_RADIUS * RIM_INNER_RADIUS;
  if (y0 < RIM_HEIGHT && b.y >= RIM_HEIGHT) {
    b.entered = false;
    if (inside) b.fromBelow = true;
  }
  if (y0 >= RIM_HEIGHT && b.y < RIM_HEIGHT && inside && !b.fromBelow) b.entered = true;
  if (b.entered && inside && b.y < RIM_HEIGHT - NET_DEPTH) {
    b.scored = true;
    b.done = true;
    emit(ev, EventType.Score, b.x, b.y, b.z, b.points);
  } else if (b.vy < 0 && b.y < RIM_HEIGHT - MISS_DEPTH) {
    b.done = true;
    emit(ev, EventType.Miss, b.x, b.y, b.z, 0);
  }
}

/** The net draws a ball that has gone in to the middle, slows it, and lets it fall out under the ring. */
function catchInNet(b: Ball): void {
  const deep = (RIM_HEIGHT - b.y) / NET_LENGTH;
  if (deep < 0 || deep > 1) return;
  const off = Math.sqrt(b.x * b.x + b.z * b.z);
  if (off > RIM_INNER_RADIUS) return;
  if (b.vy < 0) b.vy += NET_DRAG * b.vy * b.vy * H;
  const calm = 1 - NET_CALM * H;
  b.vx *= calm;
  b.vz *= calm;
  b.wx *= calm;
  b.wy *= calm;
  b.wz *= calm;
  const slack = NET_TOP + (NET_HEM - NET_TOP) * deep;
  if (off <= slack) return;
  const nx = b.x / off;
  const nz = b.z / off;
  const out = b.vx * nx + b.vz * nz;
  if (out > 0) {
    b.vx -= nx * out * (1 - CORD_PUSH);
    b.vz -= nz * out * (1 - CORD_PUSH);
  }
  const back = (off - slack) * CORD_BACK;
  b.x -= nx * back;
  b.z -= nz * back;
}

/** Advances the ball by one 120 Hz step. */
export function stepBall(b: Ball, ev: SimEvents): void {
  b.px = b.x;
  b.py = b.y;
  b.pz = b.z;
  for (let i = 0; i < SUBSTEPS; i++) {
    const y0 = b.y;
    b.x += b.vx * H;
    b.y += b.vy * H - 0.5 * GRAVITY * H * H;
    b.z += b.vz * H;
    b.vy -= GRAVITY * H;
    hitBoard(b, ev);
    hitRim(b, ev);
    hitFloor(b, ev);
    judge(b, y0, ev);
    if (b.scored) catchInNet(b);
  }
  b.age++;

  // A ball resting between the rim and the board, or balanced on the iron, gets a nudge.
  const still = b.vx * b.vx + b.vy * b.vy + b.vz * b.vz < STUCK_SPEED * STUCK_SPEED;
  b.stuck = still && b.y > BACKBOARD_BOTTOM ? b.stuck + 1 : 0;
  if (b.stuck > STUCK_TICKS) {
    b.stuck = 0;
    b.vx += b.x < 0 ? -1.1 : 1.1;
    b.vy += 1.4;
    b.vz += 0.3;
  }
  if (!b.done && b.age > GIVE_UP_TICKS) {
    b.done = true;
    emit(ev, EventType.Miss, b.x, b.y, b.z, 0);
  }
}
