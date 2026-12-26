// The ten men of the game as people, and which of them play for whom. Nobody real is meant by any of
// them. Every one is the same athlete with a head of his own (tools/art/heads), and what is here (a
// number, a build, sleeves and shoes) is what the graphics chip changes about the rest of him
// (shirt.ts). The skin of the arms and legs follows from the face.
import { type Clubs, type Dress, kitsFor, UNDRESSED } from "../levels/matchUp";
import { type Kit, type Shade, type Team, TEAMS } from "../levels/teams";
import type { TeamId } from "../sim/match/teams";

/** A sleeve or a pair of tights, one limb at a time: where it starts and where it ends. */
export interface Cover {
  /** An arm is measured from shoulder, 0, to wrist, 1, with the elbow half way. A leg in metres up from the floor. */
  from: number;
  to: number;
  shade: Shade;
}

export interface Person {
  /** 0 to 99. */
  number: number;
  /** Which of the ten heads in the athlete file is theirs. */
  head: number;
  /** Metres added all round: a heavier or a leaner build. */
  bulk: number;
  arms: { l: Cover | null; r: Cover | null };
  legs: { l: Cover | null; r: Cover | null };
  /** One of the team's colours, or one of its own. */
  shoes: Shade | `#${string}`;
}

/** How many heads there are to choose from. */
export const HEADS = 10;

const SLEEVE = { from: 0.24, to: 0.93 } as const;
const WRIST = { from: 0.87, to: 0.96 } as const;
const KNEE = { from: 0.43, to: 0.7 } as const;
const TIGHTS = { from: 0.3, to: 0.8 } as const;

/** What a man is whoever he plays for: his build, and what he puts on his left and right arm and leg. The colours are the team's. */
interface Man {
  bulk: number;
  sleeve?: "l" | "r";
  bands?: "l" | "both";
  knees?: "r" | "both";
  tights?: true;
}

/** By head. */
const MEN: readonly Man[] = [
  { bulk: -0.003, sleeve: "r" },
  { bulk: 0, tights: true },
  { bulk: 0.002, bands: "l" },
  { bulk: 0.004, knees: "r" },
  { bulk: 0.009 },
  { bulk: -0.003 },
  { bulk: 0.001, sleeve: "l" },
  { bulk: 0.002, knees: "both" },
  { bulk: 0.005, bands: "both" },
  { bulk: 0.01 },
];

const WINGS = [1, 2, 6, 7] as const;
/** Who is built for each place: point player, two on the wings, forward, centre. */
export const PLACES: readonly (readonly number[])[] = [[0, 5], WINGS, WINGS, [3, 8], [4, 9]];

/** A man in the colours of a team, with the number he has there. */
function dressed(head: number, team: Team): Person {
  const { bulk, sleeve, bands, knees, tights } = MEN[head] as Man;
  const { gear } = team;
  const arm = (side: "l" | "r"): Cover | null =>
    sleeve === side ? { ...SLEEVE, shade: gear.sleeve } : bands === "both" || bands === side ? { ...WRIST, shade: gear.band } : null;
  const leg = (side: "l" | "r"): Cover | null => (tights ? { ...TIGHTS, shade: gear.tights } : knees === "both" || knees === side ? { ...KNEE, shade: gear.knee } : null);
  return {
    number: team.numbers[head] as number,
    head,
    bulk,
    arms: { l: arm("l"), r: arm("r") },
    legs: { l: leg("l"), r: leg("r") },
    shoes: gear.shoes[head % gear.shoes.length] as Shade,
  };
}

/**
 * The players of both sides, by place. There are ten men and eight teams, so they are shared out: each
 * captain plays for his own team, then the first side has whom it wants, and the second the rest. Every
 * phone works it out the same. One against one it is the two captains.
 */
export function squads(clubs: Clubs, size: number): readonly [readonly Person[], readonly Person[]] {
  const teams = [TEAMS[clubs[0]], TEAMS[clubs[1]]] as const;
  const sides: [Person[], Person[]] = [[], []];
  const taken = new Set<number>();
  const put = (side: 0 | 1, place: number, head: number): void => {
    taken.add(head);
    sides[side][place] = dressed(head, teams[side]);
  };
  const both = [0, 1] as const;
  for (const side of both) {
    const { captain, five } = teams[side];
    const place = five.indexOf(captain);
    // Where both sides are the same team, there is one captain between them.
    const head = taken.has(captain) ? ((PLACES[place] as readonly number[]).find((other) => !taken.has(other)) as number) : captain;
    if (size === 1) put(side, 0, head);
    else if (place < size) put(side, place, head);
  }
  for (const side of both) {
    const { five } = teams[side];
    for (let place = 0; place < size; place++) {
      if (sides[side][place]) continue;
      const wanted = five[place] as number;
      put(side, place, taken.has(wanted) ? ((PLACES[place] as readonly number[]).find((other) => !taken.has(other)) as number) : wanted);
    }
  }
  return sides;
}

/** Which two players of a match are the captains, by slot. Where one plays in a place that this match has not got, the first of his side stands in for him. */
export function captains(clubs: Clubs, size: number): readonly [number, number] {
  const place = (club: TeamId): number => {
    const { captain, five } = TEAMS[club];
    return Math.max(0, five.slice(0, size).indexOf(captain));
  };
  return [place(clubs[0]), size + place(clubs[1])];
}

/** The heads of everybody in a match of `size` players a side: the only ones whose pictures it has to fetch. */
export function headsOf(clubs: Clubs, size: number): number[] {
  return squads(clubs, size).flatMap((team) => team.map((p) => p.head));
}

/** One side of a match as it is drawn: whose shirts they are, which of that team's two, and the men in them, by place. */
export interface Lineup {
  club: TeamId;
  kit: Kit;
  men: readonly Person[];
}
export type Lineups = readonly [Lineup, Lineup];

/** Both sides, for the person on side `me`: their own team is in the kit it is known by, or in what they have put on. `rival` is what somebody online has put on. */
export function lineupsOf(clubs: Clubs, size: number, me: number, own: Dress = UNDRESSED, rival: Dress = UNDRESSED): Lineups {
  const kits = kitsFor(clubs, me, own.kit, rival.kit);
  const men = squads(clubs, size).map((side, i) => {
    const { shoes } = i === me ? own : rival;
    return shoes ? side.map((man) => ({ ...man, shoes })) : side;
  }) as unknown as ReturnType<typeof squads>;
  return [
    { club: clubs[0], kit: kits[0], men: men[0] },
    { club: clubs[1], kit: kits[1], men: men[1] },
  ];
}

/** The athlete just as he was made: number 7, nothing added. */
export const PLAIN: Person = { number: 7, head: 0, bulk: 0, arms: { l: null, r: null }, legs: { l: null, r: null }, shoes: "white" };
