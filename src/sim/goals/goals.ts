// Two small goals come with every match against the computer. Each that is done is a star, and so is
// winning. Which two they are goes by how many matches somebody has finished, and by nothing else: a
// match that is begun again asks for the same two, and nobody can go looking for easier ones. As long
// as moves are opening the first is about a move and the second about the game that everybody knows.
import { Open } from "../match/rules";

export type GoalId = "basket" | "pass" | "dunk" | "three" | "steal" | "gold" | "block" | "assist" | "rebound" | "layup" | "back" | "lob" | "fire" | "spin" | "round" | "euro" | "fade";

interface GoalKind {
  /** The move it cannot be done without: a bit of `Open`. */
  readonly bit?: number;
  /** How often, against the computer of Easy, Medium and Hard. Set so that whoever tries gets most of them, measured with the stand-ins of the balance tests. */
  readonly need: readonly [number, number, number];
  readonly words: (n: number) => string;
}

const N = ["no", "one", "two", "three", "four", "five", "six"];
const several = (n: number, one: string, more: string): string => (n === 1 ? one : more.replace("#", N[n] ?? String(n)));

export const KINDS: Readonly<Record<GoalId, GoalKind>> = {
  // For somebody's first match: they will do these anyway, and see what a goal is.
  basket: { need: [3, 3, 3], words: (n) => several(n, "Score a basket", "Score # baskets") },
  pass: { need: [3, 3, 3], words: (n) => several(n, "Make a pass", "Make # passes") },
  dunk: { need: [1, 2, 2], words: (n) => (n === 2 ? "Dunk twice" : several(n, "Dunk the ball", "Dunk # times")) },
  three: { need: [1, 2, 2], words: (n) => several(n, "Score a three", "Score # threes") },
  steal: { need: [1, 1, 2], words: (n) => (n === 1 ? "Steal the ball" : "Steal the ball twice") },
  gold: { need: [2, 3, 4], words: (n) => several(n, "Get a perfect release", "Get # perfect releases") },
  block: { need: [1, 2, 3], words: (n) => several(n, "Block a shot", "Block # shots") },
  assist: { need: [1, 2, 3], words: (n) => several(n, "Score off a pass", "Score off # passes") },
  rebound: { need: [3, 4, 5], words: (n) => several(n, "Win a rebound", "Win # rebounds") },
  layup: { need: [1, 1, 2], words: (n) => several(n, "Score a lay-up", "Score # lay-ups") },
  back: { bit: Open.StepBack, need: [1, 1, 1], words: () => "Score off a Step-Back" },
  lob: { bit: Open.AlleyOop, need: [1, 1, 1], words: () => "Score an Alley-Oop" },
  fire: { bit: Open.Fire, need: [1, 1, 1], words: () => "Score three in a row" },
  spin: { bit: Open.Spin, need: [1, 1, 1], words: () => "Score off a Spin Move" },
  round: { bit: Open.Round, need: [1, 1, 1], words: () => "Score a 360 Dunk" },
  euro: { bit: Open.Euro, need: [1, 1, 1], words: () => "Score with a Euro Step" },
  fade: { bit: Open.Fade, need: [1, 1, 1], words: () => "Score a Fadeaway" },
};

type Pair = readonly [GoalId, GoalId];
interface Course {
  /** While moves are opening, by matches finished before this one: whatever has just opened comes at once. */
  readonly first: readonly Pair[];
  /** From then on one of each, round and round. The two rounds are of different lengths, so the same two seldom meet. */
  readonly moves: readonly GoalId[];
  readonly basics: readonly GoalId[];
}

const TEAMS: Course = {
  first: [
    ["basket", "pass"], ["back", "dunk"], ["lob", "three"], ["fire", "steal"], ["back", "rebound"], ["spin", "gold"], ["lob", "block"],
    ["round", "assist"], ["fire", "layup"], ["euro", "dunk"], ["spin", "three"], ["back", "steal"], ["fade", "gold"],
  ],
  moves: ["round", "lob", "euro", "back", "fire", "spin", "fade"],
  basics: ["block", "dunk", "assist", "steal", "three", "rebound", "gold", "layup"],
};
/** One against one there is nobody to pass to. */
const ALONE: Course = {
  first: [
    ["basket", "rebound"], ["back", "dunk"], ["block", "three"], ["fire", "steal"], ["back", "rebound"], ["spin", "gold"], ["dunk", "block"],
    ["round", "three"], ["fire", "layup"], ["euro", "dunk"], ["spin", "three"], ["back", "steal"], ["fade", "gold"],
  ],
  moves: ["round", "euro", "back", "fire", "spin", "fade"],
  basics: ["block", "dunk", "steal", "three", "rebound", "gold", "layup"],
};

export interface Goal {
  readonly id: GoalId;
  /** How often it has to be done. */
  readonly need: number;
  /** The move it is about, as a bit of `Open`, or 0. */
  readonly bit: number;
}

/** The goals of somebody's next match: after so many finished, with so many players a side, against the computer of level 0, 1 or 2. */
export function goalsFor(played: number, size: number, level: number): readonly [Goal, Goal] {
  const course = size > 1 ? TEAMS : ALONE;
  const later = played - course.first.length;
  const [a, b] = course.first[played] ?? [course.moves[later % course.moves.length] ?? "dunk", course.basics[later % course.basics.length] ?? "three"];
  const goal = (id: GoalId): Goal => ({ id, need: KINDS[id].need[level] ?? 1, bit: KINDS[id].bit ?? 0 });
  return [goal(a), goal(b)];
}

/** What it asks for, in one short sentence. */
export const wordsOf = ({ id, need }: Goal): string => KINDS[id].words(need);
