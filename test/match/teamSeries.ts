// A run of whole five-a-side matches between a scripted stand-in for a person, with four
// team-mates, and the computer. Close matches swing a lot, so one run is enough of them to tell
// a level that is off from a bad day. The stand-in is a rough guide: the real test is a thumb on
// a phone. The tests that use this are split over a few files so that they run side by side.
import { fiveASide } from "../../src/levels/fiveASide";
import type { MatchRules } from "../../src/sim/match/rules";
import { playInTeam, type TeamPerson } from "./teamPerson";

/**
 * Their shots are off by so many steps, as a standard deviation, and their defence runs so many
 * steps behind the play. Nobody's thumb answers at once: 45 steps is 0.4 s, 60 is half a second.
 * The first balance was struck against stand-ins who did, and it was far too hard for people.
 * The beginner has never played: a fifth of a second out on a shot, and it does not pass.
 */
export const BEGINNER: TeamPerson = { spread: 22, late: 80, passes: false };
export const NEWCOMER: TeamPerson = { spread: 16, late: 60, passes: true };
export const CASUAL: TeamPerson = { spread: 10, late: 45, passes: true };
export const GOOD: TeamPerson = { spread: 6, late: 45, passes: true };
/** Runs at the basket every time. */
export const DRIVER: TeamPerson = { spread: 8, late: 45, passes: true, drives: true };
/** Takes the thumb off the stick when the other side has the ball, and leaves it to the player's own feet. */
export const RESTING: TeamPerson = { spread: 10, idle: true, passes: true };
export const MATCHES = 24;
/** Each level as hard as it gets, and the first step of all. */
export const [EASY_LEVEL, MEDIUM_LEVEL, HARD_LEVEL] = fiveASide.map((l) => l.rules) as [MatchRules, MatchRules, MatchRules];
export const FIRST_STEP = fiveASide[0]?.steps[0] as MatchRules;

export interface Series {
  wins: number;
  /** Means over a match. */
  margin: number;
  passes: number;
  against: number;
}

export function series(rules: MatchRules, person: TeamPerson): Series {
  const r: Series = { wins: 0, margin: 0, passes: 0, against: 0 };
  for (let seed = 1; seed <= MATCHES; seed++) {
    const s = playInTeam(rules, seed, person);
    if (s.winner === 0) r.wins++;
    r.margin += ((s.score[0] ?? 0) - (s.score[1] ?? 0)) / MATCHES;
    r.passes += (s.stats[0]?.passes ?? 0) / MATCHES;
    r.against += (s.score[1] ?? 0) / MATCHES;
  }
  return r;
}
