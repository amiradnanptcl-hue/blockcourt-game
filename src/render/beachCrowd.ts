// Who is about at the beach: the people on the seats, the two benches, the table and the bar, and
// those who are only there for the evening. The ones who watch are the arena's people (arenaCrowd.ts)
// in summer colours, and there are far fewer of them. The others have pictures of their own
// (walkers.ts). Worked out once from the plan, always the same way. Plain numbers and no Three.js.
import { BAR, BENCHES, ROW, STANDS, TABLE, WALK } from "./beachPlaces";
import { SAND_Y, shoreAt } from "./beachPlan";
import { paintRandom } from "./canvas";
import { type Fan, picker, Side, Worn } from "./crowdSeats";
import type { Life, Line } from "./passers";

/** Mostly what people wear to the beach, and the team's colours here and there. */
const HOME_SHIRTS: readonly Fan["shirt"][] = [
  Worn.Light, Worn.Main, "#fff4e4", "#fbeee0", "#fff4e4", "#ff6f8f", "#ffb04a", "#ffd45c", Worn.Main, "#7fd0e0",
  "#fff4e4", "#b58cf0", Worn.Main, "#ff9fb8", "#5f86c9", "#8fd6b4", "#e8485e", "#f6e3c4",
];
const AWAY_SHIRTS: readonly Fan["shirt"][] = [Worn.Main, Worn.Main, Worn.Light, Worn.Deep, Worn.Pale, Worn.Dark, Worn.Light];
const STAFF_SHIRTS = ["#fff4e4", "#5a30e0"];

/** The ways to face, as the crowd's shader counts them: nought is towards +z. */
const NORTH = Math.PI;
const EAST = Math.PI / 2;
const WEST = -Math.PI / 2;
/** From the front of a row to the middle of its plank, and the space left at each end of it. */
const SEAT_BACK = 0.43;
const ENDS = 0.35;
/** How high the bar's stools are, over a seat in the stands: whoever sits there has their feet on the rail. */
const STOOL = 0.79 - ROW.seat;
/** How full each block of seats is, in the order they are laid out: the two behind the basket, and the one at the side. */
const FULL = [0.9, 0.9, 0.76] as const;

/** In three lists, each drawn in one call: behind the south basket, the east side and the west side. */
export function planBeachCrowd(): Fan[][] {
  const rand = paintRandom(41);
  const pick = <T>(from: readonly T[]): T => from[Math.floor(rand() * from.length)] as T;
  const south: Fan[] = [];
  const east: Fan[] = [];
  const west: Fan[] = [];
  const someone = picker(rand);
  const seat = (block: Fan[], x: number, y: number, z: number, facing: number, side: Side, person: number, shirt: Fan["shirt"], light: number): void => {
    block.push({ x, y, z, facing, person, side, shirt, light: light * (0.88 + 0.16 * rand()), turn: rand(), size: 0.94 + 0.12 * rand() });
  };

  STANDS.forEach((s, i) => {
    const seats = Math.floor((s.wide - ENDS) / ROW.apart);
    for (let r = 0; r < s.rows; r++) {
      const back = r * ROW.deep + SEAT_BACK;
      const y = SAND_Y + r * ROW.rise;
      for (let k = 0; k < seats; k++) {
        if (rand() > FULL[i]!) continue;
        const along = (k - (seats - 1) / 2) * ROW.apart + (rand() - 0.5) * 0.06;
        // The visitors' friends sit together, at the end of the west block nearest the way in and on the shore half of the side.
        const away = i === 0 ? along > 0.6 : i === 2 ? along < -2.4 : false;
        const side = away ? Side.Away : Side.Home;
        const shirt = pick(away ? AWAY_SHIRTS : HOME_SHIRTS);
        if (s.turn === 0) seat(south, s.x + along, y, s.z + back, NORTH, side, someone(), shirt, 1);
        else seat(east, s.x + back, y, s.z + along, WEST, side, someone(), shirt, 0.82);
      }
    }
  });

  // At the bar, turned round on their stools to watch, and whoever serves them.
  const from = BAR.x0 + 1;
  const step = (BAR.x1 - BAR.x0 - 2) / 5;
  for (const k of [0, 1, 3, 5]) seat(south, from + k * step, WALK.up + STOOL, BAR.z0 - 0.28, NORTH, Side.Home, someone(), pick(HOME_SHIRTS), 0.92);
  seat(south, BAR.x0 + 2.1, WALK.up, BAR.z0 + 1.7, NORTH, Side.Home, someone(), "#ffffff", 0.8);
  south[south.length - 1]!.stands = true;

  // The substitutes, with the sun behind them, and two at the table under its parasol.
  for (const end of [1, -1]) {
    for (let k = 0; k < 4; k++) {
      const along = (k - 1.5) * 0.98;
      seat(west, BENCHES.x - 0.16, SAND_Y, end * BENCHES.z + along, EAST, end > 0 ? Side.First : Side.Second, someone(), "#ffffff", 0.7);
    }
  }
  for (const z of [-0.62, 0.62]) seat(west, TABLE.x - 0.85, SAND_Y, TABLE.z + z, EAST, Side.Staff, someone(), pick(STAFF_SHIRTS), 0.55);
  return [south, east, west];
}

// ---- those who are only there for the evening ------------------------------------------------

/** Far enough to either side that nobody sees them come and go. */
const OUT = 58;
/** Along the water's edge, so far up from it. */
const along = (up: number): [number, number][] => Array.from({ length: 21 }, (_, i) => -OUT + (i * OUT) / 10).map((x) => [x, shoreAt(x) + up]);

const LINES: readonly Line[] = [
  // Barefoot along the water, one line each way.
  { through: along(0.8), pace: 1.12, people: 12, friends: 4, on: "left" },
  { through: along(1.45).reverse(), pace: 1.22, people: 11 },
  // On the boardwalk behind the seats, past the bar and the huts.
  { through: [[-OUT, 21.55], [OUT, 21.55]], pace: 1.2, people: 9 },
  { through: [[OUT, 22.1], [-OUT, 22.1]], pace: 1.08, people: 9 },
];

export const BEACH_LIFE: Life = {
  place: "beach",
  lines: LINES,
  stills: [
    // Two who wait for an ice cream, and one who has one.
    { x: 6.1, z: 23.4, faces: 0, who: 0 },
    { x: 7.0, z: 23.25, faces: 0, who: 1 },
    { x: 8.6, z: 23.1, faces: NORTH, who: 2 },
    // On the sand, with their back to the sunset for as long as somebody plays.
    { x: -2.3, z: -18.9, faces: 0, who: 5, sits: true },
    { x: -1.1, z: -18.6, faces: 0, who: 3, sits: true },
    { x: 2.6, z: -18.2, faces: 0, who: 2, sits: true },
    { x: 12.6, z: -16.6, faces: 0, who: 0, sits: true },
    { x: 13.6, z: -16.2, faces: 0, who: 1, sits: true },
    { x: -13.4, z: -15.2, faces: 0, who: 4, sits: true },
    { x: -14.9, z: -8.4, faces: EAST, who: 2, sits: true },
    { x: -14.7, z: 2.4, faces: EAST, who: 0, sits: true },
  ],
  shirts: ["#fff4e4", "#ff6f8f", "#ffb04a", "#ffd45c", "#7fd0e0", "#f6e3c4", "#5f86c9", "#8fd6b4", "#e8485e", "#b58cf0", "#2f6f8f", "#f2efe6", "#e07a4a", "#3f8f7a"],
  up: (_x, z) => (z > WALK.from && z < WALK.to ? WALK.up : SAND_Y),
  seed: 31,
};
