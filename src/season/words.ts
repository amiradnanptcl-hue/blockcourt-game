// What the season's pages say. Names of things follow the rule of the buttons (ui/labels.ts), and
// everything else is one short sentence.
import type { Cups } from "../cup/cupStore";
import type { Score } from "../cup/table";
import type { Account } from "../platform/account";
import type { Progress } from "../progress/ladder";
import { hoursLeft, SEASON_WEEKS, weekdayOf, weekInSeason, weekOf } from "./calendar";
import { DIVISIONS, MARKS, sumOf } from "./league";
import { ALL_FORCE, FORCE, forceOf, type Rewards, VERIFYING } from "./rewards";
import { type After, DAYS_WANTED, daysDone, type Season } from "./season";
import { goalsOf } from "./today";
import { type LookKind, nextStop, type Stop, trackOf } from "./track";
import { wonAll } from "./weekly";

const NUMBERS = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"];
export const seasonTitle = (number: number): string => `Season ${NUMBERS[number] || number}`;

/** With a comma where thousands end. Not left to the phone, which would write them its own way. */
export const amountOf = (n: number): string => String(n).replace(/\B(?=(\d{3})+$)/g, ",");
export const pointsOf = (n: number): string => `${amountOf(n)} ${n === 1 ? "point" : "points"}`;

// ---- the head of the page

export function weekLine(day: number): string {
  const left = 7 - weekdayOf(day);
  return `Week ${weekInSeason(weekOf(day)) + 1} of ${SEASON_WEEKS}, ${left === 1 ? "last day" : `${left} days left`}`;
}

/** How long the day goes on, by the clock of all the world. */
export function timeLeft(ms: number): string {
  const hours = hoursLeft(ms);
  return hours >= 1 ? `${Math.floor(hours)} h left` : `${Math.max(1, Math.floor(hours * 60))} min left`;
}

// ---- today

export const goalsDone = (s: Season): number => goalsOf(s.day).filter((goal, k) => (s.goals[k] ?? 0) >= goal.need).length;
/** Under the button that leads here from the home screen, which is half as wide as a phone. */
export function homeLine(s: Season): string {
  const done = goalsDone(s);
  return done === 0 ? "3 new goals today" : done < 3 ? `${done} of 3 goals today` : "All 3 goals done";
}
export function daysLine(s: Season): string {
  const n = daysDone(s);
  return n < DAYS_WANTED ? `${n} of ${DAYS_WANTED}` : "Done";
}
export const playedToday = (s: Season): boolean => (s.days & (1 << weekdayOf(s.day))) !== 0;

/** What the first match of a day is to bring. */
export const boostLine = (s: Season, rewards: Rewards): string => (rewards === "hidden" || playedToday(s) ? "" : `First match today: ${amountOf(FORCE.boost.force)} force`);

/** On the button that begins a match. An amount is only named on a part of the page that also says that nothing is paid yet, which is `told`. */
export function playLine(s: Season, rewards: Rewards, told: boolean): string {
  const line = boostLine(s, rewards);
  return line === "" || told ? line : "Every match brings points";
}

// ---- the Weekly Cup

const won = (score: Score | null): boolean => score !== null && score[0] > score[1];
export function cupLine({ cup }: Season): string {
  if (wonAll(cup)) return "It is yours. Win by more";
  return cup.some((score) => score !== null) ? `${cup.filter(won).length} of 3 won` : "Three matches, the same for everybody";
}
const LEVELS = ["Easy", "Medium", "Hard"] as const;
export const weekLevel = (k: number): string => LEVELS[k] ?? "";
export const weekMatchLabel = (k: number): string => `Play ${weekLevel(k)}`;
export const resultLine = (score: Score | null): string => (score ? `${score[0]}:${score[1]}` : "Not played");

// ---- the league

export function leagueLine({ division, best }: Season): string {
  const points = sumOf(best);
  const mark = MARKS[division];
  const name = DIVISIONS[division] ?? "";
  const next = DIVISIONS[division + 1];
  if (!mark) return "";
  if (points < mark.down) return `${mark.down - points} more to stay in ${name}`;
  if (!next) return `Enough to stay in ${name}`;
  return points < mark.up ? `${mark.up - points} more to go up to ${next}` : `Enough for ${next} on Monday`;
}

// ---- the track

export const KIND_LABELS: Readonly<Record<LookKind, string>> = { ball: "Ball", shoes: "Shoes", kit: "Kit", joy: "Celebration" };
const it = (kind: LookKind): string => (kind === "shoes" ? "them" : "it");

/** Under the name of a look, for somebody with so many of the season's points. */
export function stopLine({ kind, at }: Stop, points: number, on: boolean): string {
  const left = at - points;
  if (left > 0) return `${left} more ${left === 1 ? "point opens" : "points open"} ${it(kind)}`;
  if (!on) return `Tap ${it(kind)} to put ${it(kind)} on`;
  return kind === "ball" ? "You play with this one" : kind === "joy" ? "Whoever scores for you does it" : `Your team has ${it(kind)} on`;
}

/** How far it is to the next look. */
export function nextLine({ number, points }: Season): string {
  const next = nextStop(number, points);
  return next ? `${next.at - points} to ${next.name}` : "Every look is open";
}

// ---- after a match

/** Beside the points it has brought. `boosted` says that it has started the day's boost. */
export const gainLine = ({ season, done }: After, boosted = false): string =>
  boosted ? `${amountOf(FORCE.boost.force)} force for ${FORCE.boost.hours} hours` : done.some(Boolean) ? `${goalsDone(season)} of 3 goals today` : nextLine(season);

/** How far the bar to the next look stands, and how far it stood before the match. Past a look it begins anew. */
export function barOf(number: number, was: number, now: number): readonly [number, number] {
  const next = nextStop(number, now);
  if (!next) return [1, 1];
  const from = trackOf(number).filter((stop) => stop.at <= now).at(-1)?.at ?? 0;
  const far = (points: number): number => Math.max(0, points - from) / (next.at - from);
  return [far(was), far(now)];
}

// ---- what the Atoshi app is to give for it

export interface RewardRow {
  readonly kind: "force" | "atos";
  readonly what: string;
  readonly how: string;
  readonly amount: string;
  /** It has come in, and there is no more of it today or this week. */
  readonly done: boolean;
}

/** All there is to be had. In the `test` it is given, so a row also says what has come in. */
export function rewardRows(s: Season, progress: Progress, cups: Cups, test = false): readonly RewardRow[] {
  const { league, first } = VERIFYING;
  const [played, goals, days] = [test && playedToday(s), test && goalsDone(s) === goalsOf(s.day).length, test && daysDone(s) >= DAYS_WANTED];
  return [
    { kind: "force", what: "First Match Today", how: played ? "The boost is on. Again tomorrow" : `Mine faster for ${FORCE.boost.hours} hours, every day`, amount: amountOf(FORCE.boost.force), done: played },
    { kind: "atos", what: "Today's Goals", how: goals ? "In your balance. New ones tomorrow" : `All three, every day. ${goalsDone(s)} of 3 done`, amount: amountOf(VERIFYING.goals), done: goals },
    { kind: "atos", what: "Five Match Days", how: days ? "In your balance. Again from Monday" : `Any five of a week. ${daysLine(s)}`, amount: amountOf(VERIFYING.days), done: days },
    { kind: "atos", what: "The League", how: "By division, once a season", amount: `Up to ${amountOf(league.at(-1) ?? 0)}`, done: false },
    { kind: "force", what: "Steps and Cups", how: `${forceOf(progress, cups)} of ${ALL_FORCE} reached, for good`, amount: `Up to ${ALL_FORCE}`, done: false },
    { kind: "atos", what: `The First ${first.places}`, how: "Your own ATOS get verified", amount: `Up to ${amountOf(first.unlocked)}`, done: false },
  ];
}

/** What has come in by now, in the test. */
export interface Balance {
  readonly atos: string;
  readonly force: string;
  /** What the force is, and how long the day's boost still goes on. */
  readonly how: string;
}

/** `lasting` is the force for good that somebody has reached (rewards.ts). */
export function balanceOf({ atos, boostUntil }: Pick<Account, "atos" | "boostUntil">, lasting: number, now: number): Balance {
  const minutes = Math.max(0, (boostUntil - now) / 60_000);
  if (minutes === 0) return { atos: amountOf(atos), force: amountOf(lasting), how: "Force for your mining" };
  const left = minutes >= 60 ? `${Math.floor(minutes / 60)} h` : `${Math.max(1, Math.floor(minutes))} min`;
  return { atos: amountOf(atos), force: amountOf(lasting + FORCE.boost.force), how: `Force, boosted for ${left}` };
}
