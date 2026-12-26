// A season as it goes: matches, days, weeks and the end of it.
import { describe, expect, it } from "vitest";
import { mondayOf, SEASON_WEEKS, weekOf } from "../../src/season/calendar";
import { MARKS } from "../../src/season/league";
import { CUP, type Finished, FIVE_DAYS, GOAL, LOST, ONLINE, WIN } from "../../src/season/points";
import { asOf, begun, daysDone, finished, owned, type Season } from "../../src/season/season";
import { goalsOf } from "../../src/season/today";
import { trackOf } from "../../src/season/track";

const MONDAY = 20808; // 21 December 2026, the first day of Season One
const win: Finished = { level: 0, won: true, size: 5, court: "arena", cup: -1, score: [12, 8], counts: [0, 0] };
const loss: Finished = { ...win, won: false, score: [8, 12] };
/** Plays these one after the other on one day. */
const play = (s: Season, ...matches: Finished[]): Season => matches.reduce((at, m) => finished(at, m).season, s);
/** A match that does everything the day's goals ask for. */
const perfect = (day: number): Finished => {
  const [, a, b] = goalsOf(day);
  return { ...win, counts: [a.need, b.need] };
};

describe("a match in a season", () => {
  it("brings points, won or lost, and more against a stronger computer", () => {
    const s = begun(MONDAY);
    expect(s.points).toBe(0);
    expect(finished(s, win).season.points).toBe(WIN[0]);
    expect(finished(s, { ...win, level: 2 }).season.points).toBe(WIN[2]);
    expect(finished(s, loss).season.points).toBe(LOST);
  });

  it("makes its day a match day, once", () => {
    const s = play(begun(MONDAY + 2), win, win);
    expect(daysDone(s)).toBe(1);
    expect(s.days).toBe(1 << 2);
  });

  it("counts for the week's ten best", () => {
    expect(play(begun(MONDAY), loss, { ...win, level: 1 }).best).toEqual([WIN[1], LOST]);
  });

  it("against another person fills the track, and nothing that is ever paid for", () => {
    const { season, gains } = finished(begun(MONDAY), { ...win, level: -1, counts: [99, 99] });
    expect(season.points).toBe(ONLINE);
    expect(gains).toEqual([{ why: "match", points: ONLINE }]);
    expect(season.days).toBe(0);
    expect(season.best).toEqual([]);
    expect(season.goals).toEqual([0, 0, 0]);
  });
});

describe("the goals of the day", () => {
  it("come nearer from match to match, and never go past what they ask for", () => {
    const day = MONDAY;
    const [, a] = goalsOf(day);
    const one = finished(begun(day), { ...win, counts: [1, 0] });
    expect(one.season.goals[1]).toBe(1);
    expect(one.done).toEqual([false, false, false]);
    const two = finished(one.season, { ...win, counts: [a.need + 5, 0] });
    expect(two.season.goals[1]).toBe(a.need);
    expect(two.done[1]).toBe(true);
    expect(two.gains).toContainEqual({ why: "goal", points: GOAL });
    // It is told once.
    expect(finished(two.season, { ...win, counts: [3, 0] }).done[1]).toBe(false);
  });

  it("are all done at some point, and that is said once as well", () => {
    // A day whose first goal is to finish three matches.
    const day = Array.from({ length: 30 }, (_, i) => MONDAY + i).find((d) => goalsOf(d)[0].id === "play")!;
    const one = finished(begun(day), perfect(day));
    const two = finished(one.season, win);
    const three = finished(two.season, win);
    expect([one.allGoals, two.allGoals, three.allGoals]).toEqual([false, false, true]);
    expect(finished(three.season, win).allGoals).toBe(false);
  });

  it("begin anew the next day", () => {
    const s = play(begun(MONDAY), perfect(MONDAY));
    expect(s.goals.some((n) => n > 0)).toBe(true);
    expect(asOf(s, MONDAY + 1).goals).toEqual([0, 0, 0]);
    expect(asOf(s, MONDAY + 1).points).toBe(s.points);
  });
});

describe("a week", () => {
  it("is done with five match days, whichever they are, and that brings points once", () => {
    let s = begun(MONDAY);
    const got: number[] = [];
    for (const d of [0, 1, 3, 4, 6]) {
      const after = finished(asOf(s, MONDAY + d), loss);
      got.push(after.gains.filter((g) => g.why === "days").length);
      expect(after.fiveDays).toBe(d === 6);
      s = after.season;
    }
    expect(got).toEqual([0, 0, 0, 0, 1]);
    expect(s.points).toBe(5 * LOST + FIVE_DAYS);
    expect(daysDone(s)).toBe(5);
  });

  it("moves somebody up on Monday if they have reached the mark", () => {
    const s = play(begun(MONDAY), ...Array.from({ length: 5 }, () => win));
    const next = asOf(s, MONDAY + 7);
    expect(next.division).toBe(1);
    expect(next.moved).toEqual({ from: 0, to: 1, points: 50, season: 0 });
    expect(next.best).toEqual([]);
    expect(next.days).toBe(0);
    expect(next.points).toBe(s.points);
  });

  it("moves them down if they have hardly played, and by one only, however long they were away", () => {
    const s: Season = { ...begun(MONDAY), division: 3, best: [10] };
    expect(asOf(s, MONDAY + 7).division).toBe(2);
    expect(asOf(s, MONDAY + 7 * 4).division).toBe(1);
    // Whoever had done enough before they went away loses one for being away, and not one a week.
    const good: Season = { ...begun(MONDAY), division: 3, best: [MARKS[3]!.down] };
    expect(asOf(good, MONDAY + 7).division).toBe(3);
    expect(asOf(good, MONDAY + 7 * 5).division).toBe(2);
  });

  it("has nothing to tell of a week in which nothing moved", () => {
    expect(asOf(begun(MONDAY), MONDAY + 7).moved).toBeNull();
    const s: Season = { ...begun(MONDAY), division: 1, best: [30, 30] };
    expect(asOf(s, MONDAY + 7).moved).toBeNull();
  });
});

describe("the Weekly Cup in it", () => {
  const cup = (n: number, us: number, them: number): Finished => ({ ...win, level: n, cup: n, won: us > them, score: [us, them] });

  it("keeps the best of each of its matches", () => {
    let s = play(begun(MONDAY), cup(0, 12, 8), cup(0, 10, 9), cup(1, 8, 12));
    expect(s.cup).toEqual([[12, 8], [8, 12], null]);
    s = play(s, cup(1, 9, 11));
    expect(s.cup[1]).toEqual([9, 11]);
  });

  it("is won once a week, with the third win", () => {
    const two = play(begun(MONDAY), cup(0, 12, 8), cup(1, 12, 8));
    const three = finished(two, cup(2, 12, 11));
    expect(three.cupWon).toBe(true);
    expect(three.gains).toContainEqual({ why: "cup", points: CUP });
    expect(three.season.cups).toBe(1);
    const again = finished(three.season, cup(2, 20, 4));
    expect(again.cupWon).toBe(false);
    expect(again.season.cups).toBe(1);
  });

  it("is a new one on Monday", () => {
    const s = asOf(play(begun(MONDAY), cup(0, 12, 8)), MONDAY + 7);
    expect(s.cup).toEqual([null, null, null]);
  });
});

describe("the end of a season", () => {
  const end = MONDAY + 7 * SEASON_WEEKS;

  it("puts it away, and the next one begins in the first division with an empty track", () => {
    const s: Season = { ...asOf(begun(MONDAY), end - 1), division: 3, points: 900, best: Array.from({ length: 10 }, () => 30) };
    const next = asOf(s, end);
    expect(next.number).toBe(2);
    expect(next.points).toBe(0);
    expect(next.division).toBe(0);
    expect(next.past).toEqual([{ number: 1, points: 900, division: 4 }]);
    expect(next.moved).toEqual({ from: 3, to: 4, points: 300, season: 1 });
  });

  it("holds nobody's absence after it against them", () => {
    const s: Season = { ...asOf(begun(MONDAY), end - 1), division: 2, points: 300, best: [30, 30] };
    expect(asOf(s, end + 30).past[0]!.division).toBe(2);
    // But they were gone for the last three weeks of this one.
    const gone: Season = { ...asOf(begun(MONDAY), end - 25), division: 2, points: 300, best: [30, 30] };
    expect(asOf(gone, end).past[0]!.division).toBe(1);
  });

  it("leaves what was opened open", () => {
    const [first] = trackOf(1);
    const s: Season = { ...begun(MONDAY), points: first!.at };
    expect(owned(s)).toEqual([first!.id]);
    expect(owned(asOf(s, end))).toEqual([first!.id]);
    expect(owned(begun(MONDAY))).toEqual([]);
  });
});

describe("a phone whose clock is wrong", () => {
  it("stands still until the clock has caught up, if it is a few days", () => {
    const s = play(begun(MONDAY + 5), win);
    expect(asOf(s, MONDAY + 3)).toBe(s);
  });

  it("begins the day afresh and keeps the rest, if it was years", () => {
    const wrong = play(asOf(begun(MONDAY), MONDAY + 2000), win);
    const right = asOf(wrong, MONDAY + 1);
    expect(right.day).toBe(MONDAY + 1);
    expect(right.week).toBe(weekOf(MONDAY));
    expect(right.number).toBe(1);
    expect(right.points).toBe(wrong.points);
    expect(right.best).toEqual([]);
    expect(right.past).toEqual([]);
  });
});

it("knows that 21 December 2026 was a Monday", () => {
  expect(mondayOf(weekOf(MONDAY))).toBe(MONDAY);
  expect(MONDAY * 86_400_000).toBe(Date.UTC(2026, 11, 21));
});
