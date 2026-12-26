// The Weekly Cup: three set matches, the same for everybody.
import { describe, expect, it } from "vitest";
import { ALL_OPEN } from "../../src/sim/match/rules";
import { TEAM_IDS } from "../../src/sim/match/teams";
import { better, courtOfWeek, matchesOf, NO_SCORES, totalOf, wonAll } from "../../src/season/weekly";

const WEEKS = Array.from({ length: 60 }, (_, i) => 2973 + i);

describe("the matches of a week", () => {
  it("are three, each against a stronger computer", () => {
    for (const week of WEEKS) expect(matchesOf(week, "dragons").map((m) => m.level)).toEqual([0, 1, 2]);
  });

  it("are the same for everybody, down to the start", () => {
    for (const week of WEEKS) {
      const mine = matchesOf(week, "dragons");
      const theirs = matchesOf(week, "ninjas");
      for (const k of [0, 1, 2] as const) {
        expect(mine[k].seed).toBe(theirs[k].seed);
        expect(mine[k].rules).toEqual(theirs[k].rules);
      }
    }
  });

  it("have a start of their own each", () => {
    const seeds = WEEKS.flatMap((week) => matchesOf(week, "dragons").map((m) => m.seed));
    expect(new Set(seeds).size).toBe(seeds.length);
    for (const seed of seeds) expect(Number.isInteger(seed) && seed > 0 && seed < 2 ** 32).toBe(true);
  });

  it("are against three teams, and never somebody's own", () => {
    for (const week of WEEKS) for (const own of TEAM_IDS) {
      const rivals = matchesOf(week, own).map((m) => m.rival);
      expect(new Set(rivals).size).toBe(3);
      expect(rivals).not.toContain(own);
    }
  });

  it("change somebody's rival only where that would be their own team", () => {
    for (const week of WEEKS) {
      const seen = TEAM_IDS.map((own) => matchesOf(week, own).map((m) => m.rival).join());
      // Three teams would meet themselves, so there are at most four lists in all.
      expect(new Set(seen).size).toBeLessThanOrEqual(4);
    }
  });

  it("have every move open for both sides, and a computer that gives way to nobody", () => {
    for (const { rules } of matchesOf(WEEKS[0]!, "dragons")) {
      expect(rules.open).toEqual([ALL_OPEN, ALL_OPEN]);
      expect(rules.give).toBe(0);
      expect(rules.windows).toBe(1);
      expect(rules.teamSize).toBe(5);
    }
  });

  it("go from court to court with the weeks", () => {
    expect(new Set(WEEKS.slice(0, 3).map(courtOfWeek)).size).toBe(3);
    for (const week of WEEKS) expect(courtOfWeek(week)).not.toBe(courtOfWeek(week + 1));
  });
});

describe("what somebody has reached in it", () => {
  it("keeps the better of two results: by the margin, and then by the points", () => {
    expect(better(null, [8, 12])).toEqual([8, 12]);
    expect(better([8, 12], [10, 9])).toEqual([10, 9]);
    expect(better([15, 9], [10, 9])).toEqual([15, 9]);
    expect(better([15, 9], [16, 10])).toEqual([16, 10]);
  });

  it("adds up by how much each was won, and takes nothing away for one that was lost: a try never costs anything", () => {
    expect(totalOf(NO_SCORES)).toBe(0);
    expect(totalOf([[21, 12], null, [12, 9]])).toBe(12);
    expect(totalOf([[21, 12], [9, 21], [9, 12]])).toBe(9);
  });

  it("is won when all three are", () => {
    expect(wonAll([[21, 12], null, [12, 9]])).toBe(false);
    expect(wonAll([[21, 12], [11, 12], [12, 9]])).toBe(false);
    expect(wonAll([[21, 12], [13, 12], [12, 9]])).toBe(true);
  });
});
