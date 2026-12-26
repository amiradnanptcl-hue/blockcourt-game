// Which of its two kits each side wears, and in which of its two colours it is lit. The person's own
// team always wears the kit it is known by, or one of the season's that they have put on. The other side
// wears the one it is known by as well, unless the two could be mixed up: then it changes, as a visiting
// team does. Whether they could is measured the way eyes work, and for the two common kinds of colour
// blindness too, in which red and green are much the same.
import type { TeamId } from "../sim/match/teams";
import { type Glow, type Kit, type Team, TEAMS } from "./teams";

/** The team that is the first side of a match, and the one that is the second. */
export type Clubs = readonly [TeamId, TeamId];

/** What a side has on besides what is the team's: a kit and shoes of the season's, and what whoever scores for them does. */
export interface Dress {
  readonly kit: Kit | null;
  readonly shoes: `#${string}` | null;
  readonly joy: string;
}
export const UNDRESSED: Dress = { kit: null, shoes: null, joy: "" };

/** Two shirts at least this far apart are never mistaken for each other: see `unlike`. */
export const LEAST_APART = 0.24;
/** Lights have a name and a crest beside them, so less will do. */
const LIGHTS_APART = 0.08;

type Three = readonly [number, number, number];
type Eyes = readonly [Three, Three, Three];

/** What is left of red, green and blue for eyes without the red cones, and without the green ones (Machado, Oliveira and Fernandes, 2009). */
const BLIND: readonly Eyes[] = [
  [
    [0.152286, 1.052583, -0.204868],
    [0.114503, 0.786281, 0.099216],
    [-0.003882, -0.048116, 1.051998],
  ],
  [
    [0.367322, 0.860646, -0.227968],
    [0.280085, 0.672501, 0.047413],
    [-0.01182, 0.04294, 0.968881],
  ],
];

function linear(colour: string, at: number): number {
  const c = Number.parseInt(colour.slice(at, at + 2), 16) / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function seen(by: Eyes, [r, g, b]: Three): Three {
  const row = ([x, y, z]: Three): number => Math.max(0, x * r + y * g + z * b);
  return [row(by[0]), row(by[1]), row(by[2])];
}

/** A colour by how light it is, how red against green and how yellow against blue, evenly spaced to the eye (Oklab, Björn Ottosson). */
function lab([r, g, b]: Three): Three {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

const apart = (a: Three, b: Three): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** How far apart two colours look, to whoever finds them the most alike. Black and white are 1 apart. */
export function unlike(a: string, b: string): number {
  const p: Three = [linear(a, 1), linear(a, 3), linear(a, 5)];
  const q: Three = [linear(b, 1), linear(b, 3), linear(b, 5)];
  return BLIND.reduce((least, eyes) => Math.min(least, apart(lab(seen(eyes, p)), lab(seen(eyes, q)))), apart(lab(p), lab(q)));
}

/** The first of the two if it is far enough from what the person's own side has, and otherwise whichever is further. */
function change<T>([first, second]: readonly [T, T], far: (one: T) => number, enough: number): T {
  return far(first) >= enough || far(first) >= far(second) ? first : second;
}

/**
 * What the first side wears and what the second does, with the person on side `me`, who may have put on a kit
 * of their own. The scoreboard goes on showing their team in its colour, so the others wear what they would
 * against that, and only something else if it could be mixed up with what is on. Somebody online may have put
 * on a kit as well, `rival`: they are seen in it unless it could be mixed up with either of the two.
 */
export function kitsFor(clubs: Clubs, me: number, special: Kit | null = null, rival: Kit | null = null): [Kit, Kit] {
  const [own, other] = me === 0 ? clubs : [clubs[1], clubs[0]];
  const known = TEAMS[own].kits[0];
  const mine = special ?? known;
  const [first, second] = TEAMS[other].kits;
  const usual = change([first, second], (kit) => unlike(known.cloth, kit.cloth), LEAST_APART);
  const clear = rival !== null && Math.min(unlike(known.cloth, rival.cloth), unlike(mine.cloth, rival.cloth)) >= LEAST_APART;
  const theirs = clear ? rival : change([usual, usual === first ? second : first], (kit) => unlike(mine.cloth, kit.cloth), LEAST_APART);
  return me === 0 ? [mine, theirs] : [theirs, mine];
}

/** How far apart two lights look, where they look the most alike. */
const between = (a: Glow, b: Glow): number => Math.min(unlike(a.light, b.light), unlike(a.top, b.top), unlike(a.foot, b.foot));

/** The lights of each side, on the scoreboard and round the hall: the ones that go with the kit it has on, unless those could be mixed up. */
export function glowsFor(clubs: Clubs, me: number, special: Kit | null = null, rival: Kit | null = null): [Glow, Glow] {
  const [own, other] = me === 0 ? clubs : [clubs[1], clubs[0]];
  const [main, second] = TEAMS[other].glow;
  const on = kitsFor(clubs, me, special, rival)[me === 0 ? 1 : 0];
  // With one team on both sides there are two lights for the two of them, and if the others are in the team's own shirts they have the one that goes with those.
  const mine = TEAMS[own].glow[own === other && on === TEAMS[other].kits[0] ? 1 : 0];
  const theirs = change(on === TEAMS[other].kits[1] ? [second, main] : [main, second], (glow) => between(mine, glow), LIGHTS_APART);
  return me === 0 ? [mine, theirs] : [theirs, mine];
}

/** What shows whose side is whose besides the shirts: a name, its lights, and what its followers wear. */
export interface Banner {
  club: TeamId;
  name: string;
  glow: Glow;
  fans: Team["fans"];
}

/** The person's own side first, and then the other. */
export function bannersFor(clubs: Clubs, me: number, special: Kit | null = null, rival: Kit | null = null): [mine: Banner, theirs: Banner] {
  const glows = glowsFor(clubs, me, special, rival);
  const of = (side: 0 | 1): Banner => {
    const club = clubs[side];
    const { name, fans } = TEAMS[club];
    return { club, name, glow: glows[side], fans };
  };
  const mine = of(me === 0 ? 0 : 1);
  const theirs = of(me === 0 ? 1 : 0);
  // Both sides may be the same team. Its followers at the far end then come in whichever other shade of it looks the least like the first.
  if (mine.club === theirs.club) {
    const [main, deep, light, pale, dark] = theirs.fans;
    theirs.fans = unlike(main, pale) > unlike(main, dark) ? [pale, light, deep, main, dark] : [dark, light, deep, pale, main];
  }
  return [mine, theirs];
}
