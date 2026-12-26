// The season's track: looks that open as its points come in. A look changes nothing in play. Every one
// says how many points it takes, none is drawn by lot, and once it is open it stays so, in the seasons
// after as well. Data only: what each of them looks like is where it is drawn.

export const KINDS = ["ball", "shoes", "kit", "joy"] as const;
/** What a look is worn as: the ball, the shoes, the kit, or what whoever has scored does about it. */
export type LookKind = (typeof KINDS)[number];

export interface Stop {
  /** So many of the season's points open it. */
  readonly at: number;
  readonly kind: LookKind;
  readonly id: string;
  readonly name: string;
}

const SEASON_ONE: readonly Stop[] = [
  { at: 20, kind: "shoes", id: "cherry", name: "Cherry" },
  { at: 50, kind: "joy", id: "salute", name: "Salute" },
  { at: 90, kind: "ball", id: "mint", name: "Mint" },
  { at: 140, kind: "kit", id: "blackout", name: "Blackout" },
  { at: 210, kind: "shoes", id: "ice", name: "Ice" },
  { at: 300, kind: "joy", id: "dustoff", name: "Dust Off" },
  { at: 410, kind: "ball", id: "candy", name: "Candy" },
  { at: 540, kind: "shoes", id: "volt", name: "Volt" },
  { at: 700, kind: "kit", id: "showtime", name: "Showtime" },
  { at: 880, kind: "joy", id: "wings", name: "Wings" },
  { at: 1090, kind: "ball", id: "aurora", name: "Aurora" },
  { at: 1330, kind: "shoes", id: "flamingo", name: "Hot Pink" },
  { at: 1600, kind: "joy", id: "crown", name: "Crown" },
  { at: 1900, kind: "ball", id: "plasma", name: "Plasma" },
  { at: 2240, kind: "shoes", id: "goldrush", name: "Gold Rush" },
  { at: 2600, kind: "kit", id: "champion", name: "Champion" },
];

/** By season. */
export const TRACKS: readonly (readonly Stop[])[] = [SEASON_ONE];

/** A season without a track of its own goes on with the last one there is, so nobody ever stands before an empty page. */
export const trackOf = (season: number): readonly Stop[] => TRACKS[Math.min(Math.max(season, 1), TRACKS.length) - 1] as readonly Stop[];

/** What has opened between so many points and so many. */
export const opened = (season: number, before: number, after: number): readonly Stop[] => trackOf(season).filter(({ at }) => at > before && at <= after);
/** What opens next, or nothing once everything has. */
export const nextStop = (season: number, points: number): Stop | null => trackOf(season).find(({ at }) => at > points) ?? null;
