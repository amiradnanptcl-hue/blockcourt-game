// The way up against the computer: five steps in each of Easy, Medium and Hard. The first is for
// somebody's first match ever, and no step is easier than the one before it.
import { describe, expect, it } from "vitest";
import { TEAM_EASY, TEAM_HARD, TEAM_MEDIUM, teamLevels } from "../../src/levels/fiveASide";
import { EASY, HARD, MEDIUM, type OneOnOne, oneOnOne } from "../../src/levels/oneOnOne";
import { STEPS } from "../../src/levels/steps";
import { formatRules } from "../../src/sim/match/online";
import type { MatchRules, Skill } from "../../src/sim/match/rules";

const kinds: readonly (readonly [string, readonly OneOnOne[], readonly Skill[]])[] = [
  ["five a side", teamLevels(5), [TEAM_EASY, TEAM_MEDIUM, TEAM_HARD]],
  ["one on one", oneOnOne, [EASY, MEDIUM, HARD]],
];

/** For each of the things a computer player is: whether more of it makes it better. */
const BETTER: Partial<Record<keyof Skill, 1 | -1>> = {
  react: -1,
  aimSpread: -1,
  guardGap: -1,
  positionError: -1,
  stealRate: 1,
  blockRate: 1,
  fakeBite: -1,
  pace: 1,
  care: 1,
  pass: 1,
};

describe.each(kinds)("the steps of %s", (_, levels, tops) => {
  const all: MatchRules[] = levels.flatMap((l) => [...l.steps]);
  const skillOf = (r: MatchRules): Skill => r.skills[1] as Skill;

  it("there are five in each level, and the last is the level itself", () => {
    expect(STEPS).toBe(5);
    levels.forEach((l, i) => {
      expect(l.steps).toHaveLength(STEPS);
      expect(l.steps[STEPS - 1]).toBe(l.rules);
      expect(skillOf(l.rules)).toEqual(tops[i]);
    });
  });

  it("no step is easier than the one before it in anything, from the first of Easy to the last of Hard", () => {
    for (let i = 1; i < all.length; i++) {
      const before = skillOf(all[i - 1]!);
      const now = skillOf(all[i]!);
      for (const [key, way] of Object.entries(BETTER) as [keyof Skill, 1 | -1][]) {
        expect((now[key] - before[key]) * way, `${key} at step ${i}`).toBeGreaterThanOrEqual(-1e-9);
      }
      // It has to be told apart from the last one by something.
      expect(now).not.toEqual(before);
    }
  });

  it("the timing is kinder at first, for both sides, and as ever from the end of Easy on", () => {
    const windows = all.map((r) => r.windows ?? 1);
    expect(windows[0]).toBeGreaterThanOrEqual(1.25);
    expect(windows[0]).toBeLessThanOrEqual(1.5);
    for (let i = 1; i < windows.length; i++) expect(windows[i]!).toBeLessThanOrEqual(windows[i - 1]!);
    expect(windows.slice(STEPS - 1).every((w) => w === 1)).toBe(true);
  });

  it("the computer gives way less and less, and never stops altogether against a person", () => {
    const give = all.map((r) => r.give ?? 0);
    for (let i = 1; i < give.length; i++) expect(give[i]!).toBeLessThan(give[i - 1]!);
    expect(give[0]).toBe(1);
    expect(give[STEPS - 1]).toBeGreaterThanOrEqual(0.5);
    expect(give[2 * STEPS]).toBeLessThan(0.4);
    expect(give.at(-1)).toBeGreaterThan(0);
  });

  it("everything else about a match is the same at every step", () => {
    for (const r of all) {
      expect({ ...r, skills: [], mates: [], windows: 1, give: 0 }).toEqual({ ...all[0]!, skills: [], mates: [], windows: 1, give: 0 });
      expect(r.skills[0]).toBeNull();
      expect(r.mates[0]).toBe(all[0]!.mates[0]);
      expect(r.mates[1]).toBe(r.skills[1]);
    }
  });
});

describe("two people online", () => {
  it("play with the usual timing, and nobody gives way to anybody", () => {
    const rules = formatRules("five")!;
    expect(rules.windows ?? 1).toBe(1);
    expect(rules.give ?? 0).toBe(0);
  });
});
