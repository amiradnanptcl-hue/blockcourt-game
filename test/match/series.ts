// Runs of whole matches of one against one, for the balance tests: how a stand-in for a person does
// against a level.
import { oneOnOne } from "../../src/levels/oneOnOne";
import type { MatchRules } from "../../src/sim/match/rules";
import { type Person, playAsPerson } from "./person";

/** Their defence runs 0.4 s behind the play, as a thumb's does. A stand-in that answers at once wins far more. */
export const CASUAL: Person = { spread: 10, late: 45, blindTaps: false };
export const GOOD: Person = { spread: 6, late: 45, blindTaps: false };
/** Somebody who has never played: a fifth of a second out on a shot, and two thirds of a second behind the play. */
export const BEGINNER: Person = { spread: 22, late: 80, blindTaps: false };
export const [EASY_LEVEL, MEDIUM_LEVEL, HARD_LEVEL] = oneOnOne.map((l) => l.rules) as [MatchRules, MatchRules, MatchRules];
export const FIRST_STEP = oneOnOne[0]?.steps[0] as MatchRules;

export interface Series {
  /** Share of the matches the person won, from 0 to 1. */
  won: number;
  /** Points a match they were ahead by. */
  margin: number;
  steals: number;
  reaches: number;
}
const done = new Map<string, Series>();

/** A run of matches, played once however many tests of a file ask about it. */
export function series(rules: MatchRules, person: Person, matches: number): Series {
  const key = JSON.stringify([rules, person, matches]);
  const before = done.get(key);
  if (before) return before;
  let wins = 0;
  let margin = 0;
  let steals = 0;
  let reaches = 0;
  for (let seed = 1; seed <= matches; seed++) {
    const { s, reaches: tried } = playAsPerson(rules, seed, person);
    if (s.winner === 0) wins++;
    margin += (s.score[0] ?? 0) - (s.score[1] ?? 0);
    steals += s.stats[0]?.steals ?? 0;
    reaches += tried;
  }
  const r = { won: wins / matches, margin: margin / matches, steals, reaches };
  done.set(key, r);
  return r;
}
