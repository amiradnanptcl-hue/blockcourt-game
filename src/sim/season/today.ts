// The three goals of a day. They are the same for everybody, so they go by the day alone: one about the
// matches themselves, one about scoring and one about the team and its defence. Together they are three
// matches or so, a quarter of an hour, measured with the simulated players of the balance tests: a casual
// one wins 6 rebounds, scores 5 baskets and blocks 4 shots in a match. None asks for a move that somebody
// new has not opened yet. They count over all the day's matches against the computer.
import { type Goal, type GoalId, KINDS } from "../goals/goals";
import type { CourtName } from "../levels/courts";
import { createRng, nextU32 } from "../rng";
import type { Finished } from "./points";

/** What only the match as a whole can tell. */
type MatchGoal = "play" | "win" | "clear" | "alone" | "week" | CourtName;
export type DayGoalId = MatchGoal | GoalId;

export interface DayGoal {
  readonly id: DayGoalId;
  /** How often it has to be done in the day. */
  readonly need: number;
}

/** By so many points a win is a clear one. */
export const CLEAR = 6;

const MATCHES: readonly DayGoal[] = [
  { id: "play", need: 3 },
  { id: "win", need: 2 },
  { id: "clear", need: 1 },
  { id: "alone", need: 1 },
  { id: "week", need: 2 },
  { id: "street", need: 2 },
  { id: "beach", need: 2 },
  { id: "arena", need: 2 },
];
const SCORING: readonly DayGoal[] = [
  { id: "basket", need: 15 },
  { id: "three", need: 4 },
  { id: "dunk", need: 4 },
  { id: "gold", need: 7 },
  { id: "layup", need: 3 },
];
const TEAM: readonly DayGoal[] = [
  { id: "rebound", need: 15 },
  { id: "block", need: 10 },
  { id: "assist", need: 10 },
  { id: "steal", need: 2 },
  { id: "pass", need: 20 },
];

/** A list in the order of its `round`th time round: shuffled anew each time, and never beginning with what the last one ended on. */
function shuffled(list: readonly DayGoal[], round: number, salt: number): DayGoal[] {
  const r = createRng(Math.imul(round + 1, 0x9e3779b1) ^ salt);
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = nextU32(r) % (i + 1);
    [out[i], out[j]] = [out[j] as DayGoal, out[i] as DayGoal];
  }
  return out;
}

function drawn(list: readonly DayGoal[], day: number, salt: number): DayGoal {
  const n = list.length;
  const round = Math.floor(day / n);
  const order = shuffled(list, round, salt);
  // Only the first of a round can be the same as the day before, and then it changes places with the second.
  if (shuffled(list, round - 1, salt).at(-1) === order[0]) [order[0], order[1]] = [order[1] as DayGoal, order[0] as DayGoal];
  return order[day - round * n] as DayGoal;
}

export function goalsOf(day: number): readonly [DayGoal, DayGoal, DayGoal] {
  return [drawn(MATCHES, day, 0x51), drawn(SCORING, day, 0xb7), drawn(TEAM, day, 0xe3)];
}

const isCounted = (id: DayGoalId): id is GoalId => id in KINDS;

/** How much further a match has brought a goal. `counted` is what was counted for it while the match was on. */
export function reached({ id }: DayGoal, m: Finished, counted: number): number {
  if (isCounted(id)) return counted;
  switch (id) {
    case "play":
      return 1;
    case "win":
      return m.won ? 1 : 0;
    case "clear":
      return m.score[0] - m.score[1] >= CLEAR ? 1 : 0;
    case "alone":
      return m.won && m.size === 1 ? 1 : 0;
    case "week":
      return m.cup >= 0 ? 1 : 0;
    default:
      return m.court === id ? 1 : 0;
  }
}

/** What a match has to count for the day's second and third goal: as much as is still missing. */
export function countedOf(day: number, have: readonly number[]): readonly [Goal, Goal] {
  const [, a, b] = goalsOf(day);
  const left = (g: DayGoal, got: number): Goal => ({ id: g.id as GoalId, need: Math.max(0, g.need - got), bit: 0 });
  return [left(a, have[1] ?? 0), left(b, have[2] ?? 0)];
}

const N = ["no", "one", "two", "three", "four", "five", "six"];

/** What it asks for, in one short sentence. */
export function wordsOf({ id, need }: DayGoal): string {
  if (isCounted(id)) return KINDS[id].words(need);
  const n = N[need] ?? String(need);
  switch (id) {
    case "play":
      return `Finish ${n} matches`;
    case "win":
      return need === 1 ? "Win a match" : `Win ${n} matches`;
    case "clear":
      return `Win by ${N[CLEAR]} or more`;
    case "alone":
      return "Win a match one on one";
    case "week":
      return `Play ${n} Weekly Cup matches`;
    case "street":
      return `Finish ${n} matches on the street`;
    case "beach":
      return `Finish ${n} matches on the beach`;
    default:
      return `Finish ${n} matches in the arena`;
  }
}
