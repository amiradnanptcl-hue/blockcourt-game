// The league: ten best matches of a week, and up, down or on the spot when it is over.
import { describe, expect, it } from "vitest";
import { BEST, DIVISIONS, MARKS, settled, sumOf, withMatch } from "../../src/season/league";

describe("a week in the league", () => {
  it("keeps the ten best matches, the best first", () => {
    let best: readonly number[] = [];
    for (const p of [5, 10, 30, 5, 20, 5, 5, 5, 5, 5, 10, 5]) best = withMatch(best, p);
    expect(best).toHaveLength(BEST);
    expect(best).toEqual([30, 20, 10, 10, 5, 5, 5, 5, 5, 5]);
    expect(sumOf(best)).toBe(100);
  });

  it("goes up at the mark, down below the other, and by one at a time", () => {
    for (const [i, { up, down }] of MARKS.entries()) {
      if (i < MARKS.length - 1) {
        expect(settled(i, up)).toBe(i + 1);
        expect(settled(i, 9999)).toBe(i + 1);
        expect(settled(i, up - 1)).toBe(i);
      }
      expect(settled(i, down)).toBe(up === down ? i + 1 : i);
      if (i > 0) expect(settled(i, down - 1)).toBe(i - 1);
    }
  });

  it("never leaves the first or passes the last", () => {
    expect(settled(0, 0)).toBe(0);
    expect(settled(DIVISIONS.length - 1, 9999)).toBe(DIVISIONS.length - 1);
  });

  it("gets harder with every division", () => {
    for (let i = 1; i < MARKS.length; i++) {
      expect(MARKS[i]!.down).toBeGreaterThan(MARKS[i - 1]!.down);
      if (i < MARKS.length - 1) expect(MARKS[i]!.up).toBeGreaterThan(MARKS[i - 1]!.up);
    }
  });

  it("lets somebody who only ever loses out of Bronze, and nobody into Legend on Easy", () => {
    // Ten matches lost are five points each, and ten won on Easy ten each.
    expect(settled(0, 10 * 5)).toBe(1);
    expect(settled(3, 10 * 10)).toBe(3);
    expect(settled(2, 10 * 10)).toBe(2);
  });
});
