// The Weekly Cup: three set matches against the computer, each stronger than the last. Everybody plays
// the same three in the same week: the same rules, the same start, the same court and the same rivals. A
// match comes out of its start and of what the thumbs do, and of nothing else, so it can be tried as often
// as somebody likes, their best result in each counts, and a server can play it again and check it.
import { COURT_NAMES, type CourtName } from "../levels/courts";
import { fiveASide } from "../levels/fiveASide";
import { ALL_OPEN, type MatchRules } from "../match/rules";
import { TEAM_IDS, type TeamId } from "../match/teams";
import { createRng, nextU32 } from "../rng";
import type { Score } from "./points";

export interface WeekMatch {
  /** 0 Easy, 1 Medium, 2 Hard. */
  readonly level: number;
  readonly rival: TeamId;
  readonly seed: number;
  readonly rules: MatchRules;
}
export type WeekMatches = readonly [WeekMatch, WeekMatch, WeekMatch];
export type WeekScores = readonly [Score | null, Score | null, Score | null];
export const NO_SCORES: WeekScores = [null, null, null];

/**
 * The second of a level's five steps. Struck with the simulated players of the balance tests, fourteen
 * matches each: somebody new to the game wins the first nearly always and the second in six of fourteen,
 * a casual player the second in eleven and the third in three, and a good one the third in nine.
 */
const STEP = 1;

export const courtOfWeek = (week: number): CourtName => COURT_NAMES[((week % COURT_NAMES.length) + COURT_NAMES.length) % COURT_NAMES.length] as CourtName;

/** The computer gives way to nobody here, and both sides have every move, as it is online. */
function rulesAt(level: number): MatchRules {
  const rules = fiveASide[level]?.steps[STEP];
  if (!rules) throw new Error(`No level ${level}`);
  return { ...rules, give: 0, windows: 1, open: [ALL_OPEN, ALL_OPEN] };
}

/** The week's three matches for somebody who plays for `own`. Whoever would meet their own team meets the fourth that was drawn instead: all eight play alike. */
export function matchesOf(week: number, own: TeamId): WeekMatches {
  const r = createRng(Math.imul(week, 0x9e3779b1) ^ 0x5ca1ab1e);
  const teams = [...TEAM_IDS];
  for (let i = teams.length - 1; i > 0; i--) {
    const j = nextU32(r) % (i + 1);
    [teams[i], teams[j]] = [teams[j] as TeamId, teams[i] as TeamId];
  }
  const match = (level: number): WeekMatch => {
    const rival = teams[level] as TeamId;
    return { level, rival: rival === own ? (teams[3] as TeamId) : rival, seed: nextU32(r) || 1, rules: rulesAt(level) };
  };
  return [match(0), match(1), match(2)];
}

const margin = (s: Score): number => s[0] - s[1];

/** The one of two results that is kept: by how much, and then with how many points. */
export function better(was: Score | null, now: Score): Score {
  if (!was) return now;
  const more = margin(now) - margin(was) || now[0] - was[0];
  return more > 0 ? now : was;
}

/** What the week's table goes by: how much each was won by, added up. One that was lost takes nothing away, so there is never a reason not to try the next. */
export const totalOf = (scores: WeekScores): number => scores.reduce((sum: number, s) => sum + (s ? Math.max(0, margin(s)) : 0), 0);
export const wonAll = (scores: WeekScores): boolean => scores.every((s) => s !== null && margin(s) > 0);
/** The first that is not won yet, or the last once they all are. */
export function nextOf(scores: WeekScores): number {
  const at = scores.findIndex((s) => !s || margin(s) <= 0);
  return at < 0 ? scores.length - 1 : at;
}
