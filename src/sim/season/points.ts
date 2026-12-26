// What a match is worth. Every match that is finished brings points, won or lost, and all of them fill
// the season's track. A win on Hard is worth three on Easy, so that nobody gets on by staying where it
// is easy. Data, and one small sum.
import type { CourtName } from "../levels/courts";

/** The points of one side, and those of the other. */
export type Score = readonly [number, number];

/** All that a season wants to know about a match that has been finished. */
export interface Finished {
  /** How strong the computer was: 0 Easy, 1 Medium, 2 Hard. -1 for a match against another person. */
  readonly level: number;
  readonly won: boolean;
  /** Players a side. */
  readonly size: number;
  readonly court: CourtName;
  /** Which of the three matches of the Weekly Cup it was, or -1. */
  readonly cup: number;
  /** The person's points, and then the other side's. */
  readonly score: Score;
  /** How often it did what the day's second and third goal ask for. */
  readonly counts: readonly [number, number];
}

/** For a win against the computer of Easy, Medium and Hard. */
export const WIN = [10, 20, 30] as const;
/** For one that was lost. */
export const LOST = 5;
/** For one against another person, won or lost, since two friends could take turns at winning. */
export const ONLINE = 10;
/** For each of the day's goals. */
export const GOAL = 10;
/** For five match days in a week. */
export const FIVE_DAYS = 50;
/** For the Weekly Cup. */
export const CUP = 50;

export const worthOf = ({ level, won }: Pick<Finished, "level" | "won">): number => (level < 0 ? ONLINE : won ? (WIN[level] ?? WIN[0]) : LOST);

/** Somebody who plays moves a thumb some hundreds of times in a match. A phone that was left lying there does not, and it is paid nothing for the time. */
const PRESENT = 30;
export const tookPart = (changes: number): boolean => changes >= PRESENT;
