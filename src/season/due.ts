// What a season has earned somebody in ATOS and force, worked out from nothing but the season itself. So it
// can be asked at any time, and comes out the same wherever it is asked. Everything has a name of its own, and
// whoever gives it goes by that: never twice.
import { weekdayOf } from "./calendar";
import { FORCE, VERIFYING } from "./rewards";
import { DAYS_WANTED, daysDone, type Season } from "./season";
import { goalsOf } from "./today";

export interface Due {
  /** What it is for: "goals:" and the day, "days:" and the week, "league:" and the season. */
  readonly id: string;
  /** So many ATOS, still to be verified. */
  readonly atos: number;
  /** So much force, for a day. */
  readonly boost: number;
}

export function dueOf(s: Season): readonly Due[] {
  const due: Due[] = [];
  if (s.days & (1 << weekdayOf(s.day))) due.push({ id: `boost:${s.day}`, atos: 0, boost: FORCE.boost.force });
  if (goalsOf(s.day).every((goal, k) => (s.goals[k] ?? 0) >= goal.need)) due.push({ id: `goals:${s.day}`, atos: VERIFYING.goals, boost: 0 });
  if (daysDone(s) >= DAYS_WANTED) due.push({ id: `days:${s.week}`, atos: VERIFYING.days, boost: 0 });
  for (const { number, division } of s.past) {
    const atos = VERIFYING.league[division] ?? 0;
    if (atos > 0) due.push({ id: `league:${number}`, atos, boost: 0 });
  }
  return due;
}
