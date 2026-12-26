// Who is about at the street court: the people on the seats, the benches and the table, the ones who
// have stopped at the fence, and those who only live there and walk past. The ones who watch are the
// arena's people (arenaCrowd.ts), the others have pictures of their own (walkers.ts). Worked out once
// from the plan, always the same way. Plain numbers and no Three.js.
import { paintRandom } from "./canvas";
import { type Fan, picker, Side, Worn } from "./crowdSeats";
import type { Life, Line, Still } from "./passers";
import { BENCHES, LOT, ROAD_Y, SEATS, SIDE, TABLE } from "./streetPlan";

/** What people wear in the street in early autumn, and the team's colours here and there. */
const HOME_SHIRTS: readonly Fan["shirt"][] = [
  Worn.Main, "#2b2f36", "#e9e4da", "#6d727b", Worn.Main, "#8f3a34", "#43648c", Worn.Light, "#cbbfa8", "#566245",
  "#22252b", Worn.Deep, "#a98a5c", "#d9d4c8", "#3a3340", "#b7452e", Worn.Main, "#4b5b6e",
];
const AWAY_SHIRTS: readonly Fan["shirt"][] = [Worn.Main, Worn.Main, Worn.Light, Worn.Deep, Worn.Dark, Worn.Main];
const STAFF_SHIRTS = ["#23272e", "#f0c419"];

/** The ways to face, as the crowd's shader counts them: nought is towards +z. */
const NORTH = Math.PI;
const SOUTH = 0;
const EAST = Math.PI / 2;
const WEST = -Math.PI / 2;
/** How much of a row one person takes, the space left at each end of it, and from the front of a plank to its middle. */
const APART = 0.57;
const ENDS = 0.35;
const PLANK = 0.18;
/** The planks that the feet of the second row and the third stand on. */
const FEET = 0.055;
const FULL = 0.76;

/** In three lists, each drawn in one call: the seats by the wall, what is behind the two baskets, and the west side. */
export function planStreetCrowd(): Fan[][] {
  const rand = paintRandom(58);
  const pick = <T>(from: readonly T[]): T => from[Math.floor(rand() * from.length)] as T;
  const east: Fan[] = [];
  const ends: Fan[] = [];
  const west: Fan[] = [];
  const someone = picker(rand);
  const seat = (block: Fan[], x: number, y: number, z: number, facing: number, side: Side, shirt: Fan["shirt"], light: number): Fan => {
    const fan: Fan = { x, y, z, facing, person: someone(), side, shirt, light: light * (0.88 + 0.18 * rand()), turn: rand(), size: 0.94 + 0.12 * rand() };
    block.push(fan);
    return fan;
  };

  for (const b of SEATS.blocks) {
    const seats = Math.floor((b.wide - ENDS) / APART);
    for (let r = 0; r < SEATS.rows; r++) {
      for (let k = 0; k < seats; k++) {
        if (rand() > FULL) continue;
        const along = (k - (seats - 1) / 2) * APART + (rand() - 0.5) * 0.06;
        // The visitors have brought a few friends, who sit together at one end.
        const away = b.z < 0 && along < -1;
        seat(east, SEATS.x + r * SEATS.deep + PLANK, r * SEATS.rise + (r ? FEET : 0), b.z + along, WEST, away ? Side.Away : Side.Home, pick(away ? AWAY_SHIRTS : HOME_SHIRTS), 1);
      }
    }
  }

  // At the fence behind each basket, hanging on it.
  for (const [end, places] of [
    [-1, [-7.1, -1.4, 4.4]],
    [1, [6.2, 0.7, -4.8]],
  ] as const) {
    for (const x of places) seat(ends, x, 0, end * (LOT.z + 0.3), end > 0 ? NORTH : SOUTH, Side.Home, pick(HOME_SHIRTS), 0.8).stands = true;
  }

  // The substitutes, whoever keeps the score, and neighbours on the steps of two of the houses.
  for (const end of [1, -1]) {
    for (let k = 0; k < 4; k++) seat(west, BENCHES.x, 0, end * BENCHES.z + (k - 1.5) * 0.98, EAST, end > 0 ? Side.First : Side.Second, "#ffffff", 0.85);
  }
  for (const z of [-0.6, 0.6]) seat(west, TABLE.x - 0.7, 0, TABLE.z + z, EAST, Side.Staff, pick(STAFF_SHIRTS), 0.8);
  for (const [z, up] of [
    [-4.5, 1],
    [-4.0, 3],
    [8.6, 2],
  ] as const)
    seat(west, SIDE.fronts + 0.71 + 0.3 * (6.5 - up), (1.28 * up) / 7 - 0.3, z, EAST, Side.Home, pick(HOME_SHIRTS), 0.62);
  return [east, ends, west];
}

// ---- those who only live here ---------------------------------------------------------------

/** How far from the middle the two lines on the pavement round the court are, and the two by the shops: before the crates they have out, and behind. */
const NEAR = LOT.z + 1.05;
const BESIDE = 0.5;
const SHOPS = 28.8;
const DOORS = 29.85;
/** Far enough to either side that nobody sees them come and go. */
const OUT = 56;

/** The lines go this much nearer the court where a cart stands on the pavement: from here to there, on the side of `way`. */
const roundCart = (z: number, sign: number, x0: number, x1: number): readonly (readonly [number, number])[] => [
  [x0 - 0.9, sign * z],
  [x0, sign * (z - 0.5)],
  [x1, sign * (z - 0.5)],
  [x1 + 0.9, sign * z],
];
const back = (places: readonly (readonly [number, number])[]): readonly (readonly [number, number])[] => [...places].reverse();

const INNER = 13.0;
const LINES: readonly Line[] = [
  // Past the court: round three sides of it, one line each way.
  {
    through: [[OUT, NEAR], ...back(roundCart(NEAR, 1, -10.3, -7.7)), [-INNER, NEAR], [-INNER, -NEAR], ...roundCart(NEAR, -1, 9.3, 12.1), [OUT, -NEAR]],
    pace: 1.34,
    people: 11,
    friends: 3,
    on: "right",
  },
  {
    through: [
      [OUT, -NEAR - BESIDE],
      ...back(roundCart(NEAR + BESIDE, -1, 9.3, 12.1)),
      [-INNER - BESIDE, -NEAR - BESIDE],
      [-INNER - BESIDE, NEAR + BESIDE],
      ...roundCart(NEAR + BESIDE, 1, -10.3, -7.7),
      [OUT, NEAR + BESIDE],
    ],
    pace: 1.22,
    people: 11,
  },
  // Along the shops to the avenue and up it, and down it and home, on both sides of it.
  { through: [[-OUT, -SHOPS], [-5.65, -SHOPS], [-5.65, -150]], pace: 1.3, people: 8 },
  { through: [[-6.2, -150], [-6.2, -DOORS], [-OUT, -DOORS]], pace: 1.4, people: 7 },
  { through: [[OUT, -SHOPS], [5.65, -SHOPS], [5.65, -150]], pace: 1.26, people: 8, friends: 2, on: "left" },
  { through: [[6.2, -150], [6.2, -DOORS], [OUT, -DOORS]], pace: 1.36, people: 7 },
  // Past the shops under the railway.
  { through: [[-OUT, SHOPS], [OUT, SHOPS]], pace: 1.31, people: 7 },
  { through: [[OUT, DOORS], [-OUT, DOORS]], pace: 1.24, people: 6 },
  // And by the brownstones, across the street to the west.
  { through: [[-OUT, -NEAR], [-25.1, -NEAR], [-25.1, NEAR], [-OUT, NEAR]], pace: 1.2, people: 4 },
];

/** Some have stopped at the fence to see how it goes, and somebody stands behind each cart. */
const STILLS: readonly Still[] = [
  { x: -9.9, z: -LOT.z - 0.32, faces: SOUTH, who: 0 },
  { x: -4.1, z: -LOT.z - 0.36, faces: SOUTH, who: 1 },
  { x: 2.3, z: -LOT.z - 0.3, faces: SOUTH, who: 2 },
  { x: 8.6, z: LOT.z + 0.34, faces: NORTH, who: 1 },
  { x: 3.6, z: LOT.z + 0.3, faces: NORTH, who: 0 },
  { x: -2.2, z: LOT.z + 0.36, faces: NORTH, who: 2 },
  { x: 10.6, z: -19.0, faces: SOUTH, who: 0 },
  { x: -9.1, z: 19.0, faces: NORTH, who: 2 },
];

export const STREET_LIFE: Life = {
  place: "street",
  lines: LINES,
  stills: STILLS,
  shirts: ["#2b2f36", "#5a4a3c", "#8f3a34", "#33506e", "#c9b893", "#4d5a41", "#e6e0d4", "#6d727b", "#b98a3e", "#3d3548", "#a34a2c", "#1f2a38", "#7a8794", "#94603a", "#c9a24a", "#50697d"],
  up: (x) => (x < SIDE.kerb && x > SIDE.far ? ROAD_Y : 0),
  seed: 23,
};
