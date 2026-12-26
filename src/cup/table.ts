// The table of a group. A win is worth two points and a loss one. Teams level on points are split by the
// matches between them: points won there, then points difference, then points scored. If that says nothing,
// by points difference and points scored in the whole group. Whatever tells them apart puts them all in
// order at once, and those who are still level after it begin again from the first of these. This is how
// basketball does it everywhere.
import type { TeamId } from "../sim/match/teams";
import type { Score } from "../sim/season/points";

/** The side named first, and the other. */
export type { Score };

export interface Played {
  home: TeamId;
  away: TeamId;
  score: Score;
}

export interface Row {
  team: TeamId;
  played: number;
  won: number;
  lost: number;
  scored: number;
  against: number;
  points: number;
}

const WIN = 2;
const LOSS = 1;

/** What each of `teams` did in the matches where both sides are one of them. */
function rowsOf(teams: readonly TeamId[], played: readonly Played[]): Row[] {
  const rows = teams.map((team): Row => ({ team, played: 0, won: 0, lost: 0, scored: 0, against: 0, points: 0 }));
  for (const { home, away, score } of played) {
    const h = rows.find((r) => r.team === home);
    const a = rows.find((r) => r.team === away);
    if (!h || !a) continue;
    const homeWon = score[0] > score[1];
    count(h, score[0], score[1], homeWon);
    count(a, score[1], score[0], !homeWon);
  }
  return rows;
}

function count(row: Row, scored: number, against: number, won: boolean): void {
  row.played++;
  row.scored += scored;
  row.against += against;
  if (won) row.won++;
  else row.lost++;
  row.points += won ? WIN : LOSS;
}

/** What those who are level are split by, one after another: first between themselves, then in the whole group. */
const BETWEEN: readonly ((row: Row) => number)[] = [(r) => r.points, (r) => r.scored - r.against, (r) => r.scored];
const WHOLE: readonly ((row: Row) => number)[] = [(r) => r.scored - r.against, (r) => r.scored];

/** `teams` in as many parts as the first thing that tells them apart makes of them, the best part first, or null if nothing does. */
function split(teams: readonly TeamId[], rows: readonly Row[], by: readonly ((row: Row) => number)[]): TeamId[][] | null {
  for (const value of by) {
    const values = new Map(rows.map((r) => [r.team, value(r)]));
    const marks = [...new Set(teams.map((t) => values.get(t) ?? 0))].sort((a, b) => b - a);
    if (marks.length > 1) return marks.map((mark) => teams.filter((t) => values.get(t) === mark));
  }
  return null;
}

/** Puts teams that are level on points in order. Those who are still level after it begin again. */
function settle(level: readonly TeamId[], whole: readonly Row[], played: readonly Played[]): TeamId[] {
  if (level.length < 2) return [...level];
  const parts = split(level, rowsOf(level, played), BETWEEN) ?? split(level, whole, WHOLE);
  // Nothing tells them apart: as they were drawn.
  return parts ? parts.flatMap((part) => settle(part, whole, played)) : [...level];
}

/** The table, first to last. `teams` are in the order they were drawn, which is what counts when nothing else does. */
export function standings(teams: readonly TeamId[], played: readonly Played[]): Row[] {
  const rows = rowsOf(teams, played);
  const points = [...new Set(rows.map((r) => r.points))].sort((a, b) => b - a);
  const order = points.flatMap((p) => settle(rows.filter((r) => r.points === p).map((r) => r.team), rows, played));
  return order.map((team) => rows.find((r) => r.team === team)!);
}
