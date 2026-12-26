// A championship: eight teams in two groups of four, everybody against everybody in their group on three
// match days, then the semi-finals, the match for third place and the final. The person plays for one of
// the teams, one match a round, and the rest of the round is played beside theirs (scores.ts). It is kept
// as the draw and the scores so far, and everything else is worked out from those: no page, no storage and
// no clock in here.
import type { CourtName } from "../levels/courts";
import type { Clubs } from "../levels/matchUp";
import { createRng, nextU32 } from "../sim/rng";
import { TEAM_IDS, type TeamId } from "../sim/match/teams";
import { drawScore } from "./scores";
import { type Played, type Row, type Score, standings } from "./table";

/** The three there are, each played at the level of its number: Easy, Medium and Hard. */
export const CUPS = ["bronze", "silver", "gold"] as const;
export type CupName = (typeof CUPS)[number];

export enum Stage {
  Group = 0,
  Semi = 1,
  Third = 2,
  Final = 3,
}

export interface Cup {
  /** Which of the three it is. */
  rank: number;
  /** The person's team. */
  team: TeamId;
  seed: number;
  /** In the order they were drawn. */
  groups: readonly [readonly TeamId[], readonly TeamId[]];
  /** Every match so far, in the order of the programme. Whole rounds only. */
  scores: readonly Score[];
}

export interface Fixture {
  /** Its place in the programme, from 0 to 15. */
  id: number;
  round: number;
  stage: Stage;
  /** Which group it is in, or -1 after the groups. */
  group: number;
  /** The team named first and the one named second, or null for as long as nobody knows. */
  home: TeamId | null;
  away: TeamId | null;
  score: Score | null;
}

/** Three match days, the semi-finals and the last day. */
export const ROUNDS = 5;
export const LAST_ROUND = ROUNDS - 1;
/** Days on which the groups are played. */
export const DAYS = 3;
const GROUP_SIZE = 4;
/** Who meets whom on each match day, by their place in the draw. */
const PAIRS: readonly (readonly (readonly [number, number])[])[] = [
  [[0, 1], [2, 3]],
  [[0, 2], [3, 1]],
  [[3, 0], [1, 2]],
];
/** So many matches are over once a round is. */
const DONE_BY = [4, 8, 12, 14, 16] as const;
export const MATCHES = 16;

/** It goes from court to court, and ends in the arena. */
const COURTS: readonly CourtName[] = ["street", "beach", "arena", "arena", "arena"];
export const courtOf = (round: number): CourtName => COURTS[round] ?? "arena";

/** Draws the groups. */
export function newCup(rank: number, team: TeamId, seed: number): Cup {
  const r = createRng(seed);
  const teams: TeamId[] = [...TEAM_IDS];
  for (let i = teams.length - 1; i > 0; i--) {
    const j = nextU32(r) % (i + 1);
    [teams[i], teams[j]] = [teams[j]!, teams[i]!];
  }
  return { rank, team, seed, groups: [teams.slice(0, GROUP_SIZE), teams.slice(GROUP_SIZE)], scores: [] };
}

/** The matches of the groups. They are known from the draw on. */
function groupMatches(cup: Cup): Fixture[] {
  const out: Fixture[] = [];
  for (let round = 0; round < DAYS; round++) {
    for (const [group, teams] of cup.groups.entries()) {
      for (const [h, a] of PAIRS[round]!) {
        out.push({ id: out.length, round, stage: Stage.Group, group, home: teams[h]!, away: teams[a]!, score: cup.scores[out.length] ?? null });
      }
    }
  }
  return out;
}

const played = (matches: readonly Fixture[]): Played[] =>
  matches.flatMap(({ home, away, score }) => (home && away && score ? [{ home, away, score }] : []));

/** The table of a group, first to last. */
export function groupTable(cup: Cup, group: number): Row[] {
  return standings(cup.groups[group as 0 | 1], played(groupMatches(cup).filter((f) => f.group === group)));
}

const winner = (f: Fixture | undefined): TeamId | null => (f?.score ? (f.score[0] > f.score[1] ? f.home : f.away) : null);
const loser = (f: Fixture | undefined): TeamId | null => (f?.score ? (f.score[0] > f.score[1] ? f.away : f.home) : null);

/** All sixteen matches in the order they are played, as far as they are known. */
export function programme(cup: Cup): Fixture[] {
  const all = groupMatches(cup);
  const add = (round: number, stage: Stage, home: TeamId | null, away: TeamId | null): Fixture => {
    const f: Fixture = { id: all.length, round, stage, group: -1, home, away, score: cup.scores[all.length] ?? null };
    all.push(f);
    return f;
  };
  // The first of each group meets the second of the other.
  const known = cup.scores.length >= DONE_BY[DAYS - 1]!;
  const [a, b] = known ? [groupTable(cup, 0), groupTable(cup, 1)] : [[], []];
  const one = add(DAYS, Stage.Semi, a[0]?.team ?? null, b[1]?.team ?? null);
  const two = add(DAYS, Stage.Semi, b[0]?.team ?? null, a[1]?.team ?? null);
  add(LAST_ROUND, Stage.Third, loser(one), loser(two));
  add(LAST_ROUND, Stage.Final, winner(one), winner(two));
  return all;
}

/** The round that is next, or one past the last when it is all over. */
export function roundOf(cup: Cup): number {
  const at = DONE_BY.findIndex((done) => cup.scores.length < done);
  return at < 0 ? ROUNDS : at;
}

/** The person's next match, or null when they have none. */
export function nextMatch(cup: Cup): Fixture | null {
  const round = roundOf(cup);
  return programme(cup).find((f) => f.round === round && (f.home === cup.team || f.away === cup.team)) ?? null;
}

/** The two teams of the person's next match, theirs first, as they stand on the court. */
export function clubsOf(cup: Cup): Clubs | null {
  const next = nextMatch(cup);
  const other = next?.home === cup.team ? next.away : next?.home;
  return other ? [cup.team, other] : null;
}

/** Everything that is played in the next round, with the person's own match as they played it if they have one. */
function playRound(cup: Cup, own: Score | null): Cup {
  const round = roundOf(cup);
  const scores = programme(cup)
    .filter((f) => f.round === round)
    .map((f): Score => {
      if (own && f.home === cup.team) return [own[0], own[1]];
      if (own && f.away === cup.team) return [own[1], own[0]];
      return drawScore(cup.rank, cup.seed, f.id);
    });
  return { ...cup, scores: [...cup.scores, ...scores] };
}

/** The person's match came out `[theirs, the other side's]`. When they have no more to play, the others play on to the end. */
export function play(cup: Cup, own: Score): Cup {
  if (!nextMatch(cup)) return cup;
  let next = playRound(cup, own);
  while (roundOf(next) < ROUNDS && !nextMatch(next)) next = playRound(next, null);
  return next;
}

export function champion(cup: Cup): TeamId | null {
  return winner(programme(cup)[MATCHES - 1]);
}

/** Where a team has ended, from 1 to 4, or 0 while nobody knows or if it did not get past its group. */
export function placeOf(cup: Cup, team: TeamId): number {
  const all = programme(cup);
  const [third, final] = [all[MATCHES - 2], all[MATCHES - 1]];
  return [winner(final), loser(final), winner(third), loser(third)].indexOf(team) + 1;
}

/** The person's team did not get past its group. */
export function out(cup: Cup): boolean {
  if (cup.scores.length < DONE_BY[DAYS - 1]!) return false;
  return !programme(cup).some((f) => f.stage === Stage.Semi && (f.home === cup.team || f.away === cup.team));
}
