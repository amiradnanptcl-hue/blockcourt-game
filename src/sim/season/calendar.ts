// Days, weeks and seasons. A day is the same day for everybody, wherever they are, so it goes by the
// world's common time, and a week begins on a Monday. Whoever asks brings the time along: nothing in
// this folder reads a clock, and no match knows that there are days.

const DAY = 86_400_000;
const HOUR = 3_600_000;

/** Days since 1 January 1970, from the milliseconds that a clock gives. */
export const dayOf = (ms: number): number => Math.floor(ms / DAY);

/** How many hours of the day are left. */
export const hoursLeft = (ms: number): number => (DAY - (ms % DAY)) / HOUR;

// 1 January 1970 was a Thursday, three days into its week.
const INTO = 3;
export const weekOf = (day: number): number => Math.floor((day + INTO) / 7);
/** 0 for Monday to 6 for Sunday. */
export const weekdayOf = (day: number): number => (((day + INTO) % 7) + 7) % 7;
/** The day a week begins on. */
export const mondayOf = (week: number): number => 7 * week - INTO;

export const SEASON_WEEKS = 8;
/** The Monday on which Season One began. */
export const SEASON_ONE = Date.UTC(2026, 11, 21);
const FIRST = weekOf(dayOf(SEASON_ONE));

/** How many weeks a season is old. On a phone whose clock is years behind it is the first week of the first. */
const since = (week: number): number => Math.max(0, week - FIRST);

/** Which season a week is in, from 1. */
export const seasonOf = (week: number): number => 1 + Math.floor(since(week) / SEASON_WEEKS);
/** Which of its weeks that is, from 0 to 7. */
export const weekInSeason = (week: number): number => since(week) % SEASON_WEEKS;
/** The last week of a season. */
export const lastWeekOf = (season: number): number => FIRST + season * SEASON_WEEKS - 1;
