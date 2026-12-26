// The street court's measurements, in metres, in the match's own axes: the origin is the centre spot,
// north is -z and east is +x. Plain numbers with nothing to import, so that the scene, the people in
// it, the tests and tools/art/street_set.py (which has Node read this file) all work from one plan.
//
// It is a corner playground in an invented New York neighbourhood. Behind the north basket an avenue
// runs straight away between tall fronts; behind the south one a railway crosses on iron legs, with
// shops under it; to the west, where the sun is, are brownstones with stoops; and to the east a
// brick wall five storeys high with a painting on it.
//
// How far the camera goes decides how near things may stand. With five a side it is never further
// out than z = 18.0, 7.1 m up; with three it reaches 24.9, 13 m up, and looks down over the fence.

/** Half of the lot inside the cage. The pavement outside it is as high as the court. */
export const LOT = { x: 12, z: 16.5 } as const;
/** The cage: how tall, and how far one post is from the next. */
export const FENCE = { tall: 5, every: 3 } as const;
/** The roads lie this far under the pavements. */
export const ROAD_Y = -0.14;

/** The streets behind the two baskets, alike: the kerb on the court's side, the far kerb, the line of the fronts, and how far each runs to either side. */
export const CROSS = { kerb: 19.3, far: 27.3, fronts: 30.3, x: 84 } as const;
/** The avenue that runs north from the middle of the one behind the north basket: half its road, half the way from front to front, and where it ends. */
export const AVENUE = { road: 4.9, fronts: 8, end: -236 } as const;
/** The street to the west: its near kerb, its far kerb, where the stoops begin and the line of the fronts. */
export const SIDE = { kerb: -14.8, far: -22.8, stoops: -26.4, fronts: -28.9 } as const;
/** The brick wall to the east, and the painting on it. */
export const WALL = { x: 12.32, tall: 16.2, z: 17.2, deep: 14 } as const;
export const MURAL = { wide: 26.6, foot: 0.62, tall: 15.04 } as const;

/** The railway over the south street: its two sides, the underside of its girders, the top of its rails, its columns and how far it goes. */
export const RAILWAY = { z0: 19.95, z1: 26.95, under: 5.55, top: 6.8, every: 10, first: 5, x: 78 } as const;
/** When the camera is further south than this it looks north from among the railway's girders, and they are not drawn. */
export const RAILWAY_HIDES = 15.5;

/** Blocks of seats at the foot of the wall: the middle of each along the court, how wide, and the rows. */
export const SEATS = { x: 9.62, rows: 3, deep: 0.8, rise: 0.38, blocks: [{ z: -6.6, wide: 8.2 }, { z: 6.6, wide: 8.2 }] } as const;
/** The two benches and the table on the west side of the court. */
export const BENCHES = { x: -10.15, z: 5.2, long: 4.2 } as const;
export const TABLE = { x: -10.2, z: 0, long: 2.6 } as const;

/** The two corners of the avenue with a signal on an arm out over the road: which way the arm reaches (degrees round from north), how far and how high. The end of each street's name is on it. */
export const SIGNALS = [
  { x: 6.6, z: -28.1, way: 270, reach: 5.7, up: 6.3, name: "street0" },
  { x: -6.6, z: -18.7, way: 0, reach: 5.4, up: 6.3, name: "street1" },
] as const;

/** The tall orange pipe that lets steam out of the road. */
export const STACK = { x: 4.3, z: -19.8, tall: 3.1 } as const;
/** Lids in the road that a little steam comes up through. */
export const LIDS: readonly (readonly [x: number, z: number])[] = [
  [-7.6, -23.4],
  [9.8, 23.2],
];

/** Lamps on tall posts: where each stands, and which way its arm reaches out, in degrees round from north. */
export const LAMPS: readonly (readonly [x: number, z: number, way: number])[] = [
  [-13.9, -18.6, 180 + 135],
  [13.9, -18.6, 0],
  [-13.9, 18.6, 180 + 45],
  [13.9, 18.6, 180],
  [-23.4, 0, 90],
  [-7.3, -46, 90],
  [7.3, -62, 270],
  [-7.3, -78, 90],
  [7.3, -94, 270],
];
export const LAMP_TALL = 8.2;

/** Street trees: where, how tall, and which of the shapes. */
export const TREES: readonly (readonly [x: number, z: number, tall: number, kind: 0 | 1 | 2])[] = [
  [-23.8, -12.6, 7.4, 0],
  [-23.8, -5.2, 6.7, 1],
  [-23.8, 5.6, 7.1, 2],
  [-23.8, 12.9, 7.6, 0],
  [-16.8, -28.4, 6.2, 1],
  [16.6, -28.4, 6.4, 2],
  [-6.9, -39.5, 6.0, 2],
  [6.9, -52, 6.3, 0],
  [-6.9, -66, 6.6, 1],
  [6.9, -80, 6.2, 2],
];

/** The kinds of car. The sizes are what tools/art/street_parts.py builds them to. */
export const CARS = { cab: 0, car: 1, van: 2 } as const;
/** Cars left at the kerb: where, which way they point (degrees round from north) and which kind, and a colour for the family car. */
export const PARKED: readonly (readonly [x: number, z: number, way: number, kind: 0 | 1 | 2, colour: string])[] = [
  [-21.7, -13.4, 180, 1, "#7c1f1f"],
  [-21.7, -7.2, 180, 2, "#ffffff"],
  [-21.7, 1.8, 180, 1, "#24485c"],
  [-21.7, 8.4, 180, 0, "#ffffff"],
  [-21.7, 14.6, 180, 1, "#c9c2b4"],
  [-15.9, -11.0, 0, 1, "#2f5b3f"],
  [-15.9, 6.6, 0, 1, "#26272b"],
  [-3.85, -44, 180, 1, "#8a8f96"],
  [3.85, -58, 0, 2, "#ffffff"],
  [-3.85, -72, 180, 0, "#ffffff"],
  [3.85, -88, 0, 1, "#7c1f1f"],
  [22.0, -26.25, 270, 1, "#24485c"],
  [-30.4, -26.25, 270, 2, "#ffffff"],
  [21.4, 26.25, 90, 1, "#c9c2b4"],
  [-19.4, 26.25, 90, 1, "#7c1f1f"],
];

/** The lanes cars drive in on the two streets, and on the avenue: the middle of each, and which way they go. */
export const LANES = { north: { east: -21.4, west: -24.2 }, south: { east: 24.2, west: 21.4 }, avenue: { north: 1.6, south: -1.6 } } as const;
/** How wide a car is, with its mirrors. Whatever stands closer than this to the middle of a lane is run into. */
export const CAR_WIDE = 1.94;

/** What the plan of light and shade covers on the ground. Near the court it is drawn finer: `fine` metres each way take up `share` of the picture. */
export const SHADE = { x: { fine: 16, share: 0.62, far: 60 }, z: { fine: 20, share: 0.62, far: 76 } } as const;
