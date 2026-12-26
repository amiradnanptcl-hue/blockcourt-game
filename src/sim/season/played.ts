// A match against the computer as a phone tells a server of it, and what the server makes of that. A match
// comes out of its start, its rules and the thumbs, and of nothing else. The start is handed out by the server
// and the rules are made here from a few numbers, so the thumbs are all that a phone brings: played again, they
// show how the match went, whatever the phone says of it.
import { type CourtName, COURT_NAMES } from "../levels/courts";
import { levelsFor } from "../levels/fiveASide";
import { rulesAtStep } from "../levels/oneOnOne";
import { openAfter, OPENS_AFTER } from "../levels/opening";
import { levelOf, STEPS } from "../levels/steps";
import { hashState } from "../hash";
import { AWAY, commandMove, commandMx, commandMz, type InputRecord, Move, STICK_MAX } from "../match/command";
import { Match } from "../match/match";
import type { MatchRules } from "../match/rules";
import { MatchPhase } from "../match/state";
import { Tally } from "../goals/tally";
import { type Finished, tookPart } from "./points";
import { countedOf } from "./today";
import { courtOfWeek, matchesOf, type WeekMatch } from "./weekly";

/** A match of a level, or of a championship, whose computer is that of the levels. */
export interface OfLevel {
  /** Players a side. */
  readonly size: number;
  /** The step it was really played at, counted through all three levels (levels/steps.ts). */
  readonly step: number;
  /** The moves that were open to the person, as bits of `Open`. */
  readonly open: number;
  readonly court: CourtName;
}
/** One of the three of a Weekly Cup, which are the same for everybody. */
export interface OfWeek {
  readonly week: number;
  readonly cup: number;
}
export type Played = OfLevel | OfWeek;

const SIZES: readonly number[] = [1, 3, 5];
/** Moves open one after another, so there are only these ways to have them. */
const OPEN: ReadonlySet<number> = new Set([0, ...OPENS_AFTER.map(([, after]) => openAfter(after))]);
const LAST_STEP = 3 * STEPS - 1;

const whole = (v: unknown, most: number): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= most;

/** What somebody says a match was played by, or null if there is no such match. */
export function readPlayed(said: unknown): Played | null {
  if (typeof said !== "object" || said === null) return null;
  const { size, step, open, court, week, cup } = said as Partial<Record<keyof OfLevel | keyof OfWeek, unknown>>;
  if (whole(week, 100_000) && whole(cup, 2)) return { week, cup };
  const known = COURT_NAMES.find((name) => name === court);
  return SIZES.includes(size as number) && whole(step, LAST_STEP) && OPEN.has(open as number) && known ? { size: size as number, step, open: open as number, court: known } : null;
}

/** Whoever plays for which team makes no difference to the rules or to the start. */
const setMatch = ({ week, cup }: OfWeek): WeekMatch => {
  const match = matchesOf(week, "dragons")[cup];
  if (!match) throw new Error(`No match ${cup} in a Weekly Cup`);
  return match;
};

export const rulesOf = (p: Played): MatchRules => ("week" in p ? setMatch(p).rules : rulesAtStep(levelsFor(p.size), p.step, p.open));

/** Where it begins: where the server said, unless it is one that begins in the same place for everybody. */
export const seedOf = (p: Played, handedOut: number): number => ("week" in p ? setMatch(p).seed : handedOut);

/** What a season wants to know of it before anybody has touched the ball. What counts is the computer it was really played against. */
export const kindOf = (p: Played): Pick<Finished, "level" | "size" | "court" | "cup"> =>
  "week" in p ? { level: p.cup, size: 5, court: courtOfWeek(p.week), cup: p.cup } : { level: levelOf(p.step), size: p.size, court: p.court, cup: -1 };

/** Whether a command is one that thumbs can give. */
const possible = (c: number): boolean => c < AWAY && commandMx(c) <= STICK_MAX && commandMz(c) <= STICK_MAX && commandMove(c) <= Move.Spin;

/** Whether a record can be one person's against the computer, who takes no orders. */
export const sound = (r: InputRecord): boolean => r.slots === 2 && r.count(1) === 0 && r.entries(0).commands.every(possible);

/** No match is longer than this, in steps: a quarter of an hour. */
export const LONGEST = 15 * 60 * 120;

export interface Again {
  readonly finished: Finished;
  readonly ticks: number;
  /**
   * What it is known by among those with the same start: how everything on the court stood at half time. A copy of
   * somebody's record can be changed after that and is still known. Changed before that, it is another match: the
   * least difference grows, and the rest of the thumbs miss. Of somebody who had hardly touched anything by then, it
   * is how everything stood at the end.
   */
  readonly mark: string;
}

const NOTHING_YET = [0, 0, 0] as const;
/** After so many steps, two seconds of play, somebody else can have a turn. That is a millisecond or two of work. */
const PIECE = 240;

/** Plays it again to its end, a little at a time, and counts what the goals of a day ask for. Null if it has no end. */
export function* playing(p: Played, handedOut: number, record: InputRecord, day: number): Generator<undefined, Again | null, undefined> {
  const m = new Match(seedOf(p, handedOut), rulesOf(p), record);
  const s = m.state;
  const counting = new Tally(countedOf(day, NOTHING_YET));
  const stands = (): string => `${s.tick}.${hashState(s)}`;
  let half = 1;
  let mark = "";
  while (s.phase !== MatchPhase.Over) {
    if (s.tick >= LONGEST) return null;
    if (s.tick % PIECE === 0) yield;
    if (s.half > half) {
      if (half === 1 && tookPart(record.entries(0).ticks.filter((tick) => tick < s.tick).length)) mark = stands();
      half = s.half;
    }
    m.events.count = 0;
    m.step();
    for (let i = 0; i < m.events.count; i++) {
      counting.onEvent(m.events.items[i]!, s);
      counting.look(s);
    }
  }
  const [a, b] = counting.rows;
  return { finished: { ...kindOf(p), won: s.winner === 0, score: [s.score[0] ?? 0, s.score[1] ?? 0], counts: [a.have, b.have] }, ticks: s.tick, mark: mark || stands() };
}

/** The same in one go. */
export function playAgain(...match: Parameters<typeof playing>): Again | null {
  const going = playing(...match);
  for (;;) {
    const at = going.next();
    if (at.done) return at.value;
  }
}
