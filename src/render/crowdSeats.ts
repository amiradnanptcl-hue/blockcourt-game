// Who sits where in the arena: which of the sheet's people, in what shirt, for which side. It is
// worked out once from the plan of the seats, always the same way. Plain numbers and no Three.js.
import { COURTSIDE, type Deck, hallLight, LOWER, outset, PIECES, planSeats, UPPER } from "./arenaPlan";
import { paintRandom } from "./canvas";
import { FANS, MAN_IN_SUIT, WOMAN_IN_SUIT } from "./crowdSheet";

export const Side = {
  /** Fans of the person's own team, and of the other. */
  Home: 0,
  Away: 1,
  /** The bench of the first team, and of the second. Which of them is home depends on who is watching. */
  First: 2,
  Second: 3,
  /** At the table: they never cheer. */
  Staff: 4,
  /** On their feet from start to end, and they never cheer either. */
  Coach: 5,
} as const;
export type Side = (typeof Side)[keyof typeof Side];

/** The shades a team's followers come in, by their place in `Team.fans`. */
export const Worn = { Main: 0, Deep: 1, Light: 2, Pale: 3, Dark: 4 } as const;
export type Worn = (typeof Worn)[keyof typeof Worn];

export interface Fan {
  x: number;
  y: number;
  z: number;
  facing: number;
  /** Which of the sheet's people. */
  person: number;
  side: Side;
  /** A colour of their own, or one of the shades of whichever team they are here for tonight. */
  shirt: string | Worn;
  /** The light on them, as a share of what falls on the court. */
  light: number;
  /** Their place in the order they get up: when this share of their side is on its feet, so are they. */
  turn: number;
  size: number;
  /** They never sit down: there is no seat where they are. */
  stands?: true;
}

/** Picks somebody for the next seat: anyone but the last few, so that nobody sits near themselves. */
export function picker(rand: () => number): () => number {
  const last: number[] = [];
  return () => {
    let who = Math.floor(rand() * FANS);
    while (last.includes(who)) who = (who + 1) % FANS;
    last.push(who);
    if (last.length > 5) last.shift();
    return who;
  };
}

/** Near half of them in the team's colours, and the rest in whatever people wear. */
const HOME_SHIRTS: readonly Fan["shirt"][] = [
  Worn.Main, Worn.Main, Worn.Deep, Worn.Light, Worn.Main, Worn.Deep, Worn.Pale, Worn.Pale, "#e9e4da", Worn.Dark,
  "#2b2f36", "#6d727b", "#8f3a34", "#43648c", "#cbbfa8", "#566245", "#22252b", "#a98a5c", "#7f8da0", "#4b3a34",
];
const AWAY_SHIRTS: readonly Fan["shirt"][] = [Worn.Main, Worn.Main, Worn.Deep, Worn.Light, Worn.Main, Worn.Dark, Worn.Pale];
const STAFF_SHIRTS = ["#23272e", "#2b3038", "#1e2b3a"];

/** The visitors have the lower deck in one corner to themselves. */
const AWAY_PIECE = 3;
/** How full each deck is. */
const FULL: readonly (readonly [Deck, number])[] = [
  [LOWER, 0.965],
  [UPPER, 0.87],
];

/** Everyone in the arena, in one list for each piece of the bowl, nearest the court first. */
export function planCrowd(): Fan[][] {
  const rand = paintRandom(77);
  const pick = <T>(from: readonly T[]): T => from[Math.floor(rand() * from.length)] as T;
  const blocks: Fan[][] = PIECES.map(() => []);
  const someone = picker(rand);
  const seat = (block: number, x: number, y: number, z: number, facing: number, side: Side, person: number, shirt: Fan["shirt"]): void => {
    const light = hallLight(outset(x, z), y + 1, 0.45, 0.85) * (0.88 + 0.24 * rand());
    blocks[block]?.push({ x, y, z, facing, person, side, shirt, light: Math.min(1, light), turn: rand(), size: 0.94 + 0.12 * rand() });
  };

  let atTable = 0;
  for (const c of COURTSIDE) {
    // The straights at +z, +x, -z and -x are pieces 0, 2, 4 and 6.
    const block = Math.abs(c.z) > 15 ? (c.z > 0 ? 0 : 4) : c.x > 0 ? 2 : 6;
    if (c.who === "fan") seat(block, c.x, 0, c.z, c.facing, Side.Home, someone(), pick(HOME_SHIRTS));
    else if (c.who === "team") seat(block, c.x, 0, c.z, c.facing, c.team === 0 ? Side.First : Side.Second, someone(), "#ffffff");
    // One of those at the table has come in a suit.
    else seat(block, c.x, 0, c.z, c.facing, Side.Staff, atTable++ === 1 ? WOMAN_IN_SUIT : someone(), pick(STAFF_SHIRTS));
  }
  // Each coach stands at the end of the bench nearest the middle, by the side line.
  for (const z of [5.3, -5.3]) seat(6, -9.35, 0, z, Math.PI / 2, Side.Coach, z > 0 ? MAN_IN_SUIT : WOMAN_IN_SUIT, "#23272e");

  for (const [deck, full] of FULL) {
    for (const s of planSeats(deck)) {
      if (rand() > full) continue;
      const away = deck === LOWER && s.piece === AWAY_PIECE;
      seat(s.piece, s.x, s.y, s.z, s.facing, away ? Side.Away : Side.Home, someone(), pick(away ? AWAY_SHIRTS : HOME_SHIRTS));
    }
  }
  return blocks;
}
