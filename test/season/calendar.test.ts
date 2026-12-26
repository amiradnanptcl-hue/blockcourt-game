// Days, weeks and seasons: the same for everybody, wherever they are.
import { describe, expect, it } from "vitest";
import { dayOf, hoursLeft, mondayOf, SEASON_WEEKS, seasonOf, weekdayOf, weekInSeason, weekOf } from "../../src/season/calendar";

const at = (y: number, m: number, d: number, h = 12, min = 0): number => Date.UTC(y, m - 1, d, h, min);

describe("the calendar", () => {
  it("counts days by the world's common time", () => {
    expect(dayOf(at(2026, 12, 26, 0))).toBe(dayOf(at(2026, 12, 26, 23, 59)));
    expect(dayOf(at(2026, 12, 27, 0))).toBe(dayOf(at(2026, 12, 26)) + 1);
  });

  it("begins its weeks on a Monday", () => {
    const saturday = dayOf(at(2026, 12, 26));
    expect(weekdayOf(saturday)).toBe(5);
    expect(weekdayOf(dayOf(at(2026, 12, 28)))).toBe(0);
    expect(weekOf(dayOf(at(2026, 12, 27)))).toBe(weekOf(saturday));
    expect(weekOf(dayOf(at(2026, 12, 28)))).toBe(weekOf(saturday) + 1);
    expect(mondayOf(weekOf(saturday))).toBe(dayOf(at(2026, 12, 21)));
  });

  it("has seasons of eight weeks, one after the other", () => {
    const first = weekOf(dayOf(at(2026, 12, 21)));
    expect(SEASON_WEEKS).toBe(8);
    expect(seasonOf(first)).toBe(1);
    expect(weekInSeason(first)).toBe(0);
    expect(seasonOf(first + 7)).toBe(1);
    expect(weekInSeason(first + 7)).toBe(7);
    expect(seasonOf(first + 8)).toBe(2);
    expect(weekInSeason(first + 8)).toBe(0);
  });

  it("is in its first season on a phone whose clock is behind", () => {
    const early = weekOf(dayOf(at(2020, 1, 1)));
    expect(seasonOf(early)).toBe(1);
    expect(weekInSeason(early)).toBe(0);
  });

  it("knows how long a day has left", () => {
    expect(hoursLeft(at(2026, 12, 26, 19, 0))).toBe(5);
    expect(hoursLeft(at(2026, 12, 26, 23, 30))).toBe(0.5);
  });
});
