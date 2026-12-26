// The league: five divisions, and eight weeks to go through them. The ten best matches of a week count.
// When it is over somebody goes one division up, one down, or stays. Nobody is drawn against anybody:
// the marks are the same for all, and the computer is never made out to be another player.

export const DIVISIONS = ["Bronze", "Silver", "Gold", "Platinum", "Legend"] as const;

/** So many matches of a week count, the best ones: it is a matter of playing well, and not of playing all day. */
export const BEST = 10;

export interface Mark {
  /** From so many points in a week it goes up. */
  readonly up: number;
  /** Below so many it goes down. */
  readonly down: number;
}

/**
 * Ten matches are enough to leave Bronze, won or lost. Out of Silver it takes ten wins on Easy, or five on
 * Medium and a few besides. Out of Gold most of the ten have to be won on Medium, and into Legend it takes
 * wins on Hard. The last has nothing above it.
 */
export const MARKS: readonly Mark[] = [
  { up: 50, down: 0 },
  { up: 100, down: 20 },
  { up: 170, down: 50 },
  { up: 240, down: 80 },
  { up: Infinity, down: 120 },
];

export const sumOf = (best: readonly number[]): number => best.reduce((sum, p) => sum + p, 0);

/** The week's best matches with one more. */
export const withMatch = (best: readonly number[], points: number): readonly number[] => [...best, points].sort((a, b) => b - a).slice(0, BEST);

/** Where somebody is once a week with so many points is over. */
export function settled(division: number, points: number): number {
  const mark = MARKS[division];
  if (!mark) return 0;
  if (points >= mark.up) return Math.min(division + 1, DIVISIONS.length - 1);
  return points < mark.down ? Math.max(division - 1, 0) : division;
}
