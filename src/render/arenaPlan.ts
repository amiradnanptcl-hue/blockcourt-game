// The arena's measurements, in metres, in the match's own axes: the origin is the centre spot,
// z runs along the court. Plain numbers and no Three.js, so the stands, the crowd that sits in
// them and the camera that has to stay clear of them all work from one plan, and it can be
// tested without drawing anything.
import { HALF_LENGTH, HALF_WIDTH } from "../sim/match/court";

/** Half the size of the wooden floor: the court and its painted border. */
export const FLOOR_X = HALF_WIDTH + 2.4;
export const FLOOR_Z = HALF_LENGTH + 2.4;

/**
 * The line of the wall in front of the first row: a rectangle with round corners. Everything in
 * the stands is measured by how far out from this line it is, its `outset`.
 */
const WALL_X = 13.2;
const WALL_Z = 18;
const CORNER = 4.5;
const CORE_X = WALL_X - CORNER;
const CORE_Z = WALL_Z - CORNER;
export const WALL_TOP = 1.05;

/** One tier of seats. Each row is a step `tread` deep. Each step up is a little higher than the last. */
export interface Deck {
  rows: number;
  /** Outset of the front edge of the first row. */
  front: number;
  /** Height of the first row's step. */
  base: number;
  tread: number;
  rise: number;
  /** How much more each step up rises than the one before it. */
  steeper: number;
}

export const LOWER: Deck = { rows: 17, front: 0.35, base: 0.8, tread: 0.82, rise: 0.41, steeper: 0.006 };
export const UPPER: Deck = { rows: 12, front: 13, base: 12.4, tread: 0.8, rise: 0.67, steeper: 0.006 };

/** From the seat's step to the top of a sitting person's head. */
export const HEAD_ROOM = 1.35;

export function rowAt(deck: Deck, row: number): { out: number; y: number } {
  return { out: deck.front + deck.tread * row, y: deck.base + deck.rise * row + (deck.steeper * row * (row - 1)) / 2 };
}

/** How far outside the wall a place is. Under nought is inside it, on the floor. */
export function outset(x: number, z: number): number {
  const ax = Math.abs(x) - CORE_X;
  const az = Math.abs(z) - CORE_Z;
  if (ax <= 0 && az <= 0) return Math.max(ax, az) - CORNER;
  return Math.hypot(Math.max(ax, 0), Math.max(az, 0)) - CORNER;
}

/** How high the stands reach at a place, sitting people included. The floor is nought. */
export function standTop(x: number, z: number): number {
  const out = outset(x, z);
  if (out < 0) return 0;
  let top = WALL_TOP;
  for (const deck of [LOWER, UPPER]) {
    const row = Math.min(Math.floor((out - deck.front) / deck.tread + 1e-6), deck.rows - 1);
    if (row >= 0) top = Math.max(top, rowAt(deck, row).y + HEAD_ROOM);
  }
  return top;
}

/**
 * The light that reaches a place in the hall from the court, as a share of what falls on the
 * court itself. `up` is how far the surface looks up, 0 to 1, and `to` how squarely it faces the court.
 */
export function hallLight(out: number, y: number, up: number, to: number): number {
  const away = Math.max(0, out + 3);
  const spill = 0.62 / (1 + (away / 7.5) ** 2);
  const lamps = 0.34 * up * Math.exp(-Math.max(0, out) / 9);
  return 0.035 + spill * (0.25 + 0.75 * Math.max(0, to)) + lamps + 0.02 * Math.max(0, 1 - y / 20);
}

/** A piece of the way round the bowl: straight along one side, or a quarter turn at a corner. */
interface Piece {
  /** The middle of the turn, or where the straight begins on the inner rectangle. */
  x: number;
  z: number;
  /** Straights: the way along it and how long it is. */
  dx: number;
  dz: number;
  length: number;
  /** The way out from the court at the start and at the end: nought is towards +z, a quarter turn towards +x. */
  from: number;
  to: number;
  /** How many blocks of seats it holds, with an aisle at each end of each. */
  blocks: number;
}

const Q = Math.PI / 2;
/** Round the bowl once, from the end at +z by the side at +x. Straight, corner, straight, corner... */
export const PIECES: readonly Piece[] = [
  { x: -CORE_X, z: CORE_Z, dx: 1, dz: 0, length: 2 * CORE_X, from: 0, to: 0, blocks: 3 },
  { x: CORE_X, z: CORE_Z, dx: 0, dz: 0, length: 0, from: 0, to: Q, blocks: 2 },
  { x: CORE_X, z: CORE_Z, dx: 0, dz: -1, length: 2 * CORE_Z, from: Q, to: Q, blocks: 5 },
  { x: CORE_X, z: -CORE_Z, dx: 0, dz: 0, length: 0, from: Q, to: 2 * Q, blocks: 2 },
  { x: CORE_X, z: -CORE_Z, dx: -1, dz: 0, length: 2 * CORE_X, from: 2 * Q, to: 2 * Q, blocks: 3 },
  { x: -CORE_X, z: -CORE_Z, dx: 0, dz: 0, length: 0, from: 2 * Q, to: 3 * Q, blocks: 2 },
  { x: -CORE_X, z: -CORE_Z, dx: 0, dz: 1, length: 2 * CORE_Z, from: 3 * Q, to: 3 * Q, blocks: 5 },
  { x: -CORE_X, z: CORE_Z, dx: 0, dz: 0, length: 0, from: 3 * Q, to: 4 * Q, blocks: 2 },
];

export interface Place {
  x: number;
  z: number;
  /** The way out from the court here. */
  way: number;
}

/** The place a share `u` of the way along a piece, `out` metres outside the wall. */
export function along(piece: Piece, u: number, out: number): Place {
  const way = piece.from + (piece.to - piece.from) * u;
  const r = CORNER + out;
  return { x: piece.x + piece.dx * piece.length * u + Math.sin(way) * r, z: piece.z + piece.dz * piece.length * u + Math.cos(way) * r, way };
}

/** How long a piece is at this outset. */
export function lengthAt(piece: Piece, out: number): number {
  return piece.length > 0 ? piece.length : (piece.to - piece.from) * (CORNER + out);
}

export interface Seat {
  x: number;
  /** The step it stands on. */
  y: number;
  z: number;
  /** The turn about the upright axis that points a sitter's front, +z, at the court. */
  facing: number;
  row: number;
  /** Which piece of the bowl it is in, for drawing only what is in view. */
  piece: number;
}

const PITCH = 0.55;
const AISLE = 1.15;
/** How far back on its step a person sits. */
const SEAT_IN = 0.44;

/** Every seat of a deck, row by row, each row in order round the bowl. */
export function planSeats(deck: Deck): Seat[] {
  const seats: Seat[] = [];
  for (let row = 0; row < deck.rows; row++) {
    const { out, y } = rowAt(deck, row);
    const at = out + SEAT_IN;
    PIECES.forEach((piece, n) => {
      const length = lengthAt(piece, at);
      const block = length / piece.blocks;
      const count = Math.floor((block - AISLE) / PITCH) + 1;
      const first = (block - (count - 1) * PITCH) / 2;
      for (let b = 0; b < piece.blocks; b++) {
        for (let i = 0; i < count; i++) {
          const place = along(piece, (b * block + first + i * PITCH) / length, at);
          seats.push({ x: place.x, y, z: place.z, facing: place.way + Math.PI, row, piece: n });
        }
      }
    });
  }
  return seats;
}

/** A chair on the floor itself. */
export interface Chair {
  x: number;
  z: number;
  facing: number;
  who: "fan" | "team" | "official";
  /** Whose bench it is, for a team chair: 0 or 1. */
  team: number;
}

const TABLE_HALF = 4.6;

/**
 * The floor seats. Two rows of fans behind the screens at each end and down the side at +x. On
 * the other side the scorer's table is in the middle, with a team's bench either side of it.
 */
export const COURTSIDE: readonly Chair[] = (() => {
  const chairs: Chair[] = [];
  for (const end of [-1, 1]) {
    for (const z of [15.95, 16.95]) {
      for (let i = 0; i < 24; i++) {
        const x = (i - 11.5) * 0.7;
        // The base of the basket stands in the middle of the first row.
        if (z < 16.5 && Math.abs(x) < 1.7) continue;
        chairs.push({ x, z: z * end, facing: end > 0 ? Math.PI : 0, who: "fan", team: 0 });
      }
    }
  }
  for (const x of [11.4, 12.4]) {
    for (let i = 0; i < 34; i++) chairs.push({ x, z: (i - 16.5) * 0.7, facing: -Q, who: "fan", team: 0 });
  }
  for (let i = 0; i < 9; i++) {
    chairs.push({ x: -11.3, z: 5.9 + i * 0.75, facing: Q, who: "team", team: 0 });
    chairs.push({ x: -11.3, z: -5.9 - i * 0.75, facing: Q, who: "team", team: 1 });
  }
  for (let i = 0; i < 8; i++) chairs.push({ x: -11.15, z: (i - 3.5) * 1.05, facing: Q, who: "official", team: 0 });
  return chairs;
})();

/** A screen on the floor, standing up from the line between two places, its face to the court. */
export interface Board {
  from: readonly [number, number];
  to: readonly [number, number];
  height: number;
}

const END_BOARD_Z = FLOOR_Z + 0.55;
const SIDE_BOARD_X = FLOOR_X + 0.5;

/** Each runs left to right as it is read from the court. */
export const BOARDS: readonly Board[] = [
  { from: [-9.2, -END_BOARD_Z], to: [-1.5, -END_BOARD_Z], height: 0.9 },
  { from: [1.5, -END_BOARD_Z], to: [9.2, -END_BOARD_Z], height: 0.9 },
  { from: [9.2, END_BOARD_Z], to: [1.5, END_BOARD_Z], height: 0.9 },
  { from: [-1.5, END_BOARD_Z], to: [-9.2, END_BOARD_Z], height: 0.9 },
  { from: [SIDE_BOARD_X, -12.6], to: [SIDE_BOARD_X, 12.6], height: 0.9 },
  { from: [-SIDE_BOARD_X, TABLE_HALF], to: [-SIDE_BOARD_X, -TABLE_HALF], height: 0.95 },
];

/** The ring of light round the front of the upper deck. */
export const RIBBON = { out: UPPER.front - 0.02, low: 11.15, high: 12.15 };
/** The roof. */
export const ROOF = 25;
/** The big screen over the centre spot: half its width across and along, and its foot and top. */
export const CUBE = { x: 2.9, z: 2.9, low: 14.6, high: 18 };
