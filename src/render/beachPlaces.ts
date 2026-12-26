// What stands round the beach court, and where: metres, in the match's own axes (x across, z along,
// north is -z and out to sea). It is only numbers, and it asks for no other file, because three
// things read it: the game, the tests that keep every camera clear of it, and the script that builds
// it all in Blender (tools/art/beach_set.py), which has Node read this file aloud.
//
// Where things are put follows from what a match shows. Behind the south basket is in the picture
// more than half of the time and the water behind the north one two fifths of it, while the sides are
// hardly seen but from the menu and in replays. So the crowd and the bar are south.

/** The three palms there are: how tall to the crown, how far it leans out, and how far its leaves reach. */
export const PALM_SHAPES = [
  { tall: 9.2, lean: 1.7, reach: 3.0 },
  { tall: 6.9, lean: 2.7, reach: 2.9 },
  { tall: 3.3, lean: 0.4, reach: 2.4 },
] as const;

/** Each palm: its shape, where it stands, which way it leans in degrees round from north, and its size. */
export const PALMS: readonly (readonly [shape: 0 | 1 | 2, x: number, z: number, way: number, size: number])[] = [
  // by the water. The two low ones are under the camera when it goes round behind the basket.
  [2, -9.3, -17.6, 318, 1.0],
  [2, -11.4, -18.9, 262, 1.24],
  [1, -14.8, -17.4, 322, 1.0],
  [0, -18.0, -15.6, 296, 1.0],
  [0, 14.2, -19.0, 44, 0.94],
  [1, 17.4, -16.6, 78, 1.02],
  // down the east side, behind the seats
  [0, 19.2, -8.4, 104, 1.04],
  [1, 18.6, -1.2, 66, 1.05],
  [0, 20.2, 5.6, 122, 0.96],
  [1, 18.8, 12.2, 92, 1.0],
  // down the west side: their shade falls towards the court, and stops at its edge
  [0, -20.4, -8.8, 274, 0.98],
  [1, -19.6, -1.6, 246, 1.0],
  [0, -21.4, 4.8, 286, 1.06],
  [1, -19.4, 12.4, 236, 1.04],
  // at the two ends of the seats behind the south basket
  [0, -13.9, 18.7, 244, 0.95],
  [1, 14.1, 18.5, 112, 1.06],
  // on the promenade
  [0, -3.9, 31.0, 206, 0.93],
  [1, 4.3, 30.2, 148, 1.08],
  [0, 9.7, 29.6, 108, 1.08],
  [0, -10.4, 30.8, 262, 1.1],
  [1, -15.2, 29.8, 214, 1.06],
  [0, 15.9, 30.6, 156, 0.98],
  [0, 23.4, 29.6, 70, 1.02],
  [0, -21.8, 30.0, 288, 1.0],
  // and across the road
  [0, -16.4, 45.6, 250, 0.98],
  [0, 0.4, 45.8, 96, 1.04],
  [0, 16.8, 45.6, 40, 0.95],
];

/** Rows of planks to sit on: how deep a row is, how much higher each is than the one before, and how high a seat is over its own feet. */
export const ROW = { deep: 0.86, rise: 0.34, seat: 0.44, apart: 0.57 } as const;
/** Each block of seats: the middle of the foot of its front row, which way it faces (0 is north, 90 is west), how wide it is, and its rows. */
export interface Stand {
  x: number;
  z: number;
  turn: 0 | 90;
  wide: number;
  rows: number;
}
export const STANDS: readonly Stand[] = [
  { x: -5.05, z: 16.9, turn: 0, wide: 7.7, rows: 4 },
  { x: 5.05, z: 16.9, turn: 0, wide: 7.7, rows: 4 },
  { x: 12.55, z: 0, turn: 90, wide: 13.6, rows: 3 },
];

/** The boardwalk runs all the way along behind the seats: from here to there, and this high. */
export const WALK = { from: 20.4, to: 28.2, up: 0.35, x: 62 } as const;
/** The way through to the street, with the name over it: high enough to be read over the backboard in front of it. */
export const ARCH = { x: 4.25, z: 20.85, foot: 4.5, top: 6.08 } as const;
/** The bar, the ice cream stand and the huts: the left and right of each, and its front and back. */
export const BAR = { x0: -12.6, x1: -5.2, z0: 23.8, z1: 27.6 } as const;
export const KIOSK = { x0: 5.1, x1: 7.9, z0: 23.9, z1: 26.2 } as const;
export const HUT = { wide: 2.15, deep: 2.4, z: 24.0 } as const;
export const HUTS: readonly number[] = [9.95, 12.4, 14.85, 17.3, 19.75, -14.75, -17.2, -19.65, -22.1];

/** The two benches and the table on the west side: the middle of each. */
export const BENCHES = { x: -12.95, z: 5.2, long: 4.4 } as const;
export const TABLE = { x: -12.9, z: 0, long: 3.0 } as const;

/** Where the lifeguard's tower stands, how far it reaches each way, and how high it is with its flag. */
export const TOWER = { x: 9.7, z: -18.1, half: 1.35, top: 5.5 } as const;
/** Boards stood up in the sand beside the north basket, and the boat pulled up on the other side of it. */
export const BOARDS: readonly (readonly [x: number, z: number, kind: 0 | 1 | 2 | 3])[] = [
  [4.55, -16.7, 0],
  [5.35, -16.95, 2],
  [6.15, -16.75, 1],
];
export const BOAT = { x: -5.9, z: -17.3 } as const;

/** Parasols, each with two loungers under it, and which of the four colours it is. */
export const PARASOLS: readonly (readonly [x: number, z: number, colour: 0 | 1 | 2 | 3])[] = [
  [-16.6, -11.2, 0],
  [-16.2, -5.6, 1],
  [-16.4, 0.4, 2],
  [-16.1, 6.4, 3],
  [-16.7, 11.6, 0],
  [-24.6, -6.2, 3],
  [-24.2, 0.6, 0],
  [-24.8, 8.2, 1],
  [22.6, -4.8, 2],
  [23.4, 1.8, 0],
  [22.8, 9.0, 1],
  [16.8, -11.4, 3],
];

/** Lamp posts along the front of the boardwalk. */
export const LAMPS = { z: 20.75, tall: 3.75, x: [-24.6, -17.2, -9.6, 9.6, 17.2, 24.6] } as const;
/** Lights on a string, from one place to another: how many, and how far the string hangs down. */
export const STRINGS: readonly (readonly [from: readonly [number, number, number], to: readonly [number, number, number], lights: number, sag: number])[] = [
  [[-4.25, 5.6, 20.75], [-9.6, 4.0, 20.75], 13, 0.8],
  [[4.25, 5.6, 20.75], [9.6, 4.0, 20.75], 13, 0.8],
  [[-9.6, 4.0, 20.75], [-17.2, 4.0, 20.75], 17, 0.95],
  [[9.6, 4.0, 20.75], [17.2, 4.0, 20.75], 17, 0.95],
  [[-17.2, 4.0, 20.75], [-24.6, 4.0, 20.75], 17, 0.95],
  [[17.2, 4.0, 20.75], [24.6, 4.0, 20.75], 17, 0.95],
];

/** How tall a flag's pole is, how wide and how high its cloth, and which way the wind blows it, in degrees round from north. */
export const FLAG = { pole: 4.45, wide: 0.92, high: 3.4, blow: 82 } as const;
/** The four tall flags just off the corners of the court. */
export const FLAGS: readonly (readonly [x: number, z: number])[] = [
  [-10.7, -15.3],
  [10.7, -15.3],
  [-10.7, 15.3],
  [10.7, 15.3],
];
