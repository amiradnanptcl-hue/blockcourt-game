// A season as one person goes through it. It is kept as a few numbers, everything else is worked out from
// those, and there is no page, no storage and no clock in here: the day is brought along. Two things
// happen to it: a match is finished, or time goes by.
import { lastWeekOf, seasonOf, weekdayOf, weekOf } from "./calendar";
import { settled, sumOf, withMatch } from "./league";
import { CUP, type Finished, FIVE_DAYS, GOAL, worthOf } from "./points";
import { goalsOf, reached } from "./today";
import { trackOf } from "./track";
import { better, NO_SCORES, type WeekScores, wonAll } from "./weekly";

/** A season that is over. */
export interface Past {
  readonly number: number;
  readonly points: number;
  /** Where it was ended. */
  readonly division: number;
}

/** How a week came out, until that has been told. */
export interface Moved {
  readonly from: number;
  readonly to: number;
  /** What the ten best matches of the week had come to. */
  readonly points: number;
  /** Which season ended with that week, or 0 if it goes on. */
  readonly season: number;
}

export type Three = readonly [number, number, number];

export interface Season {
  /** Which season it is, from 1. */
  readonly number: number;
  /** The day its goals belong to, and the week that all the rest does (calendar.ts). */
  readonly day: number;
  readonly week: number;
  /** This season's points. They fill the track. */
  readonly points: number;
  /** How far each of the day's three goals has come. */
  readonly goals: Three;
  /** The week's match days, a bit for each, Monday first. */
  readonly days: number;
  /** What the week's ten best matches brought, the best first. */
  readonly best: readonly number[];
  readonly division: number;
  /** The best result in each of the Weekly Cup's three matches. */
  readonly cup: WeekScores;
  /** How many Weekly Cups they have won, in all seasons. */
  readonly cups: number;
  readonly past: readonly Past[];
  readonly moved: Moved | null;
}

export interface Gain {
  readonly why: "match" | "goal" | "days" | "cup";
  readonly points: number;
}

/** What a match has done to a season. */
export interface After {
  readonly season: Season;
  readonly gains: readonly Gain[];
  /** Which of the day's goals it has completed, whether that was the last of them, whether it was the week's fifth match day, and whether it won the Weekly Cup. */
  readonly done: readonly [boolean, boolean, boolean];
  readonly allGoals: boolean;
  readonly fiveDays: boolean;
  readonly cupWon: boolean;
}

/** So many match days make a week. Any five of the seven. */
export const DAYS_WANTED = 5;
/** Up to so many days a clock may be put back before it is taken to have been wrong all along. */
const PATIENCE = 7;

export function begun(day: number): Season {
  const week = weekOf(day);
  return { number: seasonOf(week), day, week, points: 0, goals: [0, 0, 0], days: 0, best: [], division: 0, cup: NO_SCORES, cups: 0, past: [], moved: null };
}

export function daysDone({ days }: Season): number {
  let n = 0;
  for (let bits = days; bits; bits &= bits - 1) n++;
  return n;
}

/** The season on a day: whatever is over by then is settled. */
export function asOf(s: Season, day: number): Season {
  if (day === s.day) return s;
  if (day < s.day) {
    if (s.day - day <= PATIENCE) return s;
    // The clock was years ahead. The day and the week begin afresh, and what was reached stays.
    const { number, week, goals, days, best, cup } = begun(day);
    return { ...s, number, day, week, goals, days, best, cup, past: s.past.filter((p) => p.number < number), moved: null };
  }
  const week = weekOf(day);
  if (week === s.week) return { ...s, day, goals: [0, 0, 0] };

  const points = sumOf(s.best);
  const number = seasonOf(week);
  const over = number !== s.number;
  // Whole weeks without a match cost one division together, and none is counted after the season's end.
  const away = Math.min(week, lastWeekOf(s.number) + 1) - s.week > 1;
  const to = Math.max(0, settled(s.division, points) - (away ? 1 : 0));
  const told = to !== s.division || (over && s.points > 0);
  const moved = told ? { from: s.division, to, points, season: over ? s.number : 0 } : null;
  const next: Season = { ...s, day, week, goals: [0, 0, 0], days: 0, best: [], cup: NO_SCORES, division: to, moved };
  if (!over) return next;
  const past = s.points > 0 ? [...s.past, { number: s.number, points: s.points, division: to }] : s.past;
  return { ...next, number, points: 0, division: 0, past };
}

/** A match has been finished on the season's day. */
export function finished(s: Season, m: Finished): After {
  const gains: Gain[] = [{ why: "match", points: worthOf(m) }];
  const done: [boolean, boolean, boolean] = [false, false, false];
  let next = s;
  let allGoals = false;
  let fiveDays = false;
  let cupWon = false;
  // Two friends could trade wins, so a match against another person fills the track and does nothing else.
  if (m.level >= 0) {
    const before = daysDone(s);
    const goals = goalsOf(s.day).map((goal, k) => {
      const had = s.goals[k] ?? 0;
      const has = Math.min(goal.need, had + reached(goal, m, k > 0 ? (m.counts[k - 1] ?? 0) : 0));
      done[k] = has >= goal.need && had < goal.need;
      return has;
    }) as unknown as Three;
    for (const one of done) if (one) gains.push({ why: "goal", points: GOAL });
    allGoals = done.some(Boolean) && goalsOf(s.day).every((goal, k) => (goals[k] ?? 0) >= goal.need);
    next = { ...s, goals, days: s.days | (1 << weekdayOf(s.day)), best: withMatch(s.best, worthOf(m)) };
    fiveDays = before < DAYS_WANTED && daysDone(next) >= DAYS_WANTED;
    if (fiveDays) gains.push({ why: "days", points: FIVE_DAYS });
    if (m.cup >= 0) {
      const cup = s.cup.map((was, k) => (k === m.cup ? better(was, m.score) : was)) as unknown as WeekScores;
      cupWon = wonAll(cup) && !wonAll(s.cup);
      next = { ...next, cup, cups: s.cups + (cupWon ? 1 : 0) };
      if (cupWon) gains.push({ why: "cup", points: CUP });
    }
  }
  next = { ...next, points: s.points + gains.reduce((sum, g) => sum + g.points, 0) };
  return { season: next, gains, done, allGoals, fiveDays, cupWon };
}

/** The looks of the track that are open to somebody, from this season and the ones before. */
export function owned(s: Season): string[] {
  const all = [...s.past, { number: s.number, points: s.points }];
  return [...new Set(all.flatMap(({ number, points }) => trackOf(number).filter((stop) => stop.at <= points).map((stop) => stop.id)))];
}

/** How a week came out has been told. */
export const told = (s: Season): Season => (s.moved ? { ...s, moved: null } : s);
