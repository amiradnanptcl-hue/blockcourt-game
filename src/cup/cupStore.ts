// What a phone keeps of the championships: the one that is on, the cups that have been won, and for which
// team. Winning the Bronze Cup opens the Silver, and that the Gold. After one that was not won the computer
// holds back a step in the next, and two at the most, until a cup is won.
import { STEPS } from "../levels/steps";
import { isTeam, TEAM_IDS, type TeamId } from "../sim/match/teams";
import { type Cup, CUPS, MATCHES, newCup, placeOf, play, ROUNDS, roundOf } from "./cup";
import type { Score } from "./table";

export interface Cups {
  /** The championship that is on, or the last one, until another is drawn. */
  cup: Cup | null;
  /** The teams each of the three has been won with. */
  won: readonly [readonly TeamId[], readonly TeamId[], readonly TeamId[]];
  /** Championships in a row that were not won. */
  missed: number;
}

/** Somebody who has never been in one. */
export const NO_CUPS: Cups = { cup: null, won: [[], [], []], missed: 0 };

export function isOpen(s: Cups, rank: number): boolean {
  return rank === 0 || (s.won[rank - 1]?.length ?? 0) > 0;
}

/** The computer never holds back by more steps than this: a cup is to mean something. */
const MOST = 2;
export const easing = (s: Cups): number => Math.min(s.missed, MOST);

/** Another championship is drawn. */
export function started(s: Cups, rank: number, team: TeamId, seed: number): Cups {
  return { ...stopped(s), cup: newCup(rank, team, seed) };
}

const over = (cup: Cup): boolean => roundOf(cup) >= ROUNDS;

/** Whatever is on is given up. If it had begun, it was not won. */
export function stopped(s: Cups): Cups {
  if (!s.cup) return s;
  return { ...s, cup: null, missed: over(s.cup) || s.cup.scores.length === 0 ? s.missed : s.missed + 1 };
}

/** The person's match came out `[theirs, the other side's]`. */
export function took(s: Cups, own: Score): Cups {
  if (!s.cup || over(s.cup)) return s;
  const cup = play(s.cup, own);
  if (!over(cup)) return { ...s, cup };
  if (placeOf(cup, cup.team) !== 1) return { ...s, cup, missed: s.missed + 1 };
  const won = s.won.map((teams, rank) => (rank === cup.rank && !teams.includes(cup.team) ? [...teams, cup.team] : teams));
  return { cup, won: won as unknown as Cups["won"], missed: 0 };
}

/** The step at which the person's next match is played, counted through all three levels: one up with every round, and less after cups that were not won. */
export function stepOf(s: Cups): number {
  const { rank, round } = s.cup ? { rank: s.cup.rank, round: Math.min(roundOf(s.cup), ROUNDS - 1) } : { rank: 0, round: 0 };
  return Math.max(0, rank * STEPS + round - easing(s));
}

// ---- kept as text

const isCount = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0;
const isScore = (v: unknown): v is Score => Array.isArray(v) && v.length === 2 && v.every(isCount) && v[0] !== v[1];

/** The championship as it was kept, or null if any of it does not add up. */
function readCup(kept: unknown): Cup | null {
  if (typeof kept !== "object" || kept === null) return null;
  const { rank, team, seed, groups, scores } = kept as Partial<Record<keyof Cup, unknown>>;
  if (!isCount(rank) || rank >= CUPS.length || !isTeam(team) || !isCount(seed)) return null;
  if (!Array.isArray(groups) || groups.length !== 2 || !groups.every((g) => Array.isArray(g) && g.length === TEAM_IDS.length / 2)) return null;
  const [a, b] = groups as [unknown[], unknown[]];
  if (!TEAM_IDS.every((t) => a.includes(t) || b.includes(t))) return null;
  if (!Array.isArray(scores) || scores.length > MATCHES || !scores.every(isScore)) return null;
  const cup: Cup = { rank, team, seed, groups: [a as TeamId[], b as TeamId[]], scores };
  return wholeRounds(scores.length) ? cup : null;
}

/** Matches are only ever kept a round at a time. */
const wholeRounds = (n: number): boolean => [0, 4, 8, 12, 14, MATCHES].includes(n);

export function readCups(text: string): Cups {
  let kept: unknown = null;
  try {
    kept = JSON.parse(text);
  } catch {
    return NO_CUPS;
  }
  if (typeof kept !== "object" || kept === null || Array.isArray(kept)) return NO_CUPS;
  const { cup, won, missed } = kept as Partial<Record<keyof Cups, unknown>>;
  const teams = (rank: number): TeamId[] => {
    const list: unknown = Array.isArray(won) ? won[rank] : null;
    return Array.isArray(list) ? [...new Set(list.filter(isTeam))] : [];
  };
  return { cup: readCup(cup), won: [teams(0), teams(1), teams(2)], missed: isCount(missed) ? missed : 0 };
}

export function writeCups(s: Cups): string {
  return JSON.stringify(s);
}
